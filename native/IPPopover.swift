import AppKit
import CoreFoundation
import Darwin
import Network
import WebKit

private let maxLine = 1024 * 1024
private let maxPanelHeight: CGFloat = 714

private func isJSONBool(_ value: Any?) -> Bool {
    guard let number = value as? NSNumber else { return false }
    return CFGetTypeID(number) == CFBooleanGetTypeID()
}

private struct DashboardTheme: Equatable {
    private static let keys: Set<String> = [
        "--background", "--card", "--popover", "--foreground", "--muted-foreground",
        "--primary", "--primary-foreground", "--border", "--accent", "--secondary",
        "--ring", "--sidebar", "--popover-foreground",
    ]

    let mode: String
    let light: [String: String]
    let dark: [String: String]

    init?(_ object: [String: Any]) {
        guard let mode = object["mode"] as? String, ["system", "light", "dark"].contains(mode) else { return nil }
        self.mode = mode
        light = Self.palette(object["light"])
        dark = Self.palette(object["dark"])
    }

    private static func palette(_ value: Any?) -> [String: String] {
        guard let tokens = value as? [String: Any] else { return [:] }
        var result: [String: String] = [:]
        for key in keys {
            guard let color = tokens[key] as? String, color.first == "#",
                  [4, 5, 7, 9].contains(color.utf8.count),
                  color.dropFirst().allSatisfy({ $0.isASCII && $0.isHexDigit }) else { continue }
            result[key] = color
        }
        return result
    }
}

private final class PopoverPanel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
}

@MainActor
private final class Popover: NSObject, NSApplicationDelegate, NSWindowDelegate,
    WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply
{
    private var anchor: NSPoint
    private let prewarm = CommandLine.arguments.dropFirst().first == "--prewarm"
    private var wantsVisible = false
    private var ready = false
    private var preferredHeight = maxPanelHeight
    private var outsideClick: (time: TimeInterval, count: UInt32)?
    private var session = 0
    private var timeout: DispatchWorkItem?
    private let page: URL
    private var panel: PopoverPanel!
    private var web: WKWebView!
    private var globalMouse: Any?
    private var localEvents: Any?
    private var nextID = 1
    private var placementScreen: NSScreen?
    private var receivedLayout = false
    private var pending: (id: Int, session: Int, reply: (Any?, String?) -> Void)?
    private var lastState: [String: Any]?
    private var finishing = false
    private var theme: DashboardTheme?
    private var pageAvailable = false
    private var loaded = false
    private var reloadAfterRequest = false

    private let mouseEvents: NSEvent.EventTypeMask = [.leftMouseDown, .rightMouseDown, .otherMouseDown]
    private let sites: Set<String> = [
        "google", "youtube", "github", "cloudflare", "antigravity", "codex",
        "claude", "grok", "qq", "aliyun", "bili", "kimi",
    ]
    private let copyFields: Set<String> = ["国内直连 IP", "海外出口 IP", "局域网 IP", "IPv6", "DNS 解析 IP"]

    init(anchor: NSPoint, page: URL) {
        self.anchor = anchor
        self.page = page
    }

    private func frame(on screen: NSScreen, preferredHeight: CGFloat = maxPanelHeight) -> NSRect {
        let safe = screen.visibleFrame.insetBy(dx: 6, dy: 6)
        let width = min(530, safe.width)
        let x = min(max(anchor.x - width + 28, safe.minX), safe.maxX - width)
        let aboveStart = min(max(anchor.y + 10, safe.minY), safe.maxY)
        let belowEnd = min(max(anchor.y - 10, safe.minY), safe.maxY)
        let above = safe.maxY - aboveStart
        let below = belowEnd - safe.minY
        // Keep the launcher uncovered when the Orca window is not maximized.
        let opensAbove = above >= 280 || above >= below
        let height = min(preferredHeight, maxPanelHeight, opensAbove ? above : below)
        let y = opensAbove ? aboveStart : belowEnd - height
        return NSRect(x: x, y: y, width: width, height: height)
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        guard let screen = NSScreen.screens.first(where: { $0.frame.contains(anchor) }) ?? NSScreen.main else {
            finish()
        }
        placementScreen = screen
        let bounds = frame(on: screen)
        let config = WKWebViewConfiguration()
        if prewarm {
            config.userContentController.addUserScript(WKUserScript(
                source: "window.ipPrewarm = true", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "ipPopover")
        web = WKWebView(frame: NSRect(origin: .zero, size: bounds.size), configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = false
        web.focusRingType = .none
        web.autoresizingMask = [.width, .height]
        web.wantsLayer = true
        web.layer?.cornerRadius = 11
        web.layer?.masksToBounds = true

        panel = PopoverPanel(contentRect: bounds, styleMask: [.borderless, .nonactivatingPanel],
                             backing: .buffered, defer: false, screen: screen)
        panel.setFrame(bounds, display: false)
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = true
        panel.isFloatingPanel = true
        panel.becomesKeyOnlyIfNeeded = false
        panel.level = .floating
        panel.hidesOnDeactivate = false
        panel.collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary, .transient]
        panel.delegate = self
        panel.contentView = web

        wantsVisible = !prewarm
        readInput()
        web.loadFileURL(page, allowingReadAccessTo: page)
    }

    private func monitorEvents() {
        // Mouse events can be observed without the accessibility trust required
        // for a global keyboard monitor. The key panel handles Esc locally.
        globalMouse = NSEvent.addGlobalMonitorForEvents(matching: mouseEvents) { [weak self] event in
            MainActor.assumeIsolated { self?.dismiss(outside: event) }
        }
        localEvents = NSEvent.addLocalMonitorForEvents(matching: mouseEvents.union(.keyDown)) { [weak self] event in
            let escape = event.type == .keyDown && event.keyCode == 53
            MainActor.assumeIsolated {
                guard let self else { return }
                if escape {
                    self.dismiss()
                } else if event.type != .keyDown && event.window !== self.panel {
                    self.dismiss(outside: event)
                }
            }
            return escape ? nil : event
        }
    }

    private func stopMonitoring() {
        if let globalMouse { NSEvent.removeMonitor(globalMouse) }
        if let localEvents { NSEvent.removeMonitor(localEvents) }
        globalMouse = nil
        localEvents = nil
    }

    private var clickCount: UInt32 {
        CGEventSource.counterForEventType(.combinedSessionState, eventType: .leftMouseDown)
    }

    private func toggle() {
        // Orca sends its command on mouse-up, after our outside mouse-down.
        let click = outsideClick
        outsideClick = nil
        if let click, ProcessInfo.processInfo.systemUptime - click.time < 0.30,
           click.count == clickCount { return }
        if wantsVisible {
            dismiss()
        } else {
            anchor = NSEvent.mouseLocation
            wantsVisible = true
            presentPanel()
        }
    }

    private func dismiss(outside event: NSEvent? = nil) {
        guard prewarm else { finish(outside: event != nil) }
        wantsVisible = false
        guard panel.isVisible else { return }
        if let event, event.type == .leftMouseDown {
            outsideClick = (event.timestamp, clickCount)
        }
        panel.orderOut(nil)
        stopMonitoring()
        session += 1
        lastState = nil
        guard write(["visible": false]) else { finish() }
        // Prevent a rapid reopen from displaying the previous unmasked frame.
        web.isHidden = true
        let hiddenSession = session
        web.evaluateJavaScript("window.dispatchEvent(new Event('ip-hide'))") { [weak self] _, error in
            guard let self, self.session == hiddenSession, error == nil else { return }
            self.web.isHidden = false
        }
    }

    private func clearRequest() {
        timeout?.cancel()
        timeout = nil
        pending = nil
        if reloadAfterRequest && !finishing {
            reloadAfterRequest = false
            web.loadFileURL(page, allowingReadAccessTo: page)
        }
    }

    private func finish(outside: Bool = false) -> Never {
        if !finishing {
            finishing = true
            if outside { _ = write(["dismissed": "outside"]) }
            stopMonitoring()
            pending?.reply(nil, "Panel closed")
            clearRequest()
            web?.configuration.userContentController.removeScriptMessageHandler(forName: "ipPopover", contentWorld: .page)
            panel?.orderOut(nil)
        }
        exit(EXIT_SUCCESS)
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        dismiss()
        return false
    }

    private func isPage(_ url: URL?) -> Bool {
        guard let url, url.isFileURL, url.query == nil, url.fragment == nil else { return false }
        return url.standardizedFileURL == page
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        let initialPage = !loaded && action.targetFrame?.isMainFrame == true
            && action.navigationType == .other && isPage(action.request.url)
        decisionHandler(initialPage ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping @MainActor (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(response.isForMainFrame && isPage(response.response.url) ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pageAvailable = true
        if let theme {
            applyTheme(theme) { [weak self] in self?.pageLoaded() }
        } else {
            pageLoaded()
        }
    }

    private func applyTheme(_ theme: DashboardTheme, completion: (() -> Void)? = nil) {
        let payload: [String: Any] = ["mode": theme.mode, "light": theme.light, "dark": theme.dark]
        web.callAsyncJavaScript("window.applyOrcaTheme(theme)", arguments: ["theme": payload],
                                in: nil, in: .page) { _ in completion?() }
    }

    private func pageLoaded() {
        loaded = true
        if receivedLayout {
            markReady()
        } else {
            // A slow cache read must not block the first open.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
                if self?.loaded == true { self?.markReady() }
            }
        }
    }

    private func markReady() {
        guard !ready else { return }
        ready = true
        if prewarm && !write(["ready": true]) { finish() }
        presentPanel()
    }

    private func presentPanel() {
        guard ready, wantsVisible, !panel.isVisible,
              let screen = NSScreen.screens.first(where: { $0.frame.contains(anchor) }) ?? NSScreen.main else { return }
        placementScreen = screen
        panel.setFrame(frame(on: screen, preferredHeight: preferredHeight), display: false)
        panel.makeKeyAndOrderFront(nil)
        panel.orderFrontRegardless()
        monitorEvents()
        if prewarm {
            guard write(["visible": true]) else { finish() }
            web.evaluateJavaScript("window.dispatchEvent(new Event('ip-show'))", completionHandler: nil)
        }
    }

    private func resizePanel(to height: CGFloat) {
        preferredHeight = height
        receivedLayout = true
        if loaded && !ready { markReady() }
        guard panel.isVisible, let screen = placementScreen else { return }
        let bounds = frame(on: screen, preferredHeight: height)
        if panel.frame != bounds {
            panel.setFrame(bounds, display: true, animate: false)
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if !loaded { failLoad() }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if !loaded { failLoad() }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        guard prewarm, loaded else { failLoad() }
        if panel.isVisible {
            panel.orderOut(nil)
            stopMonitoring()
            if !write(["visible": false]) { finish() }
        }
        session += 1
        lastState = nil
        pageAvailable = false
        loaded = false
        ready = false
        receivedLayout = false
        web.isHidden = false
        // Let the old worker operation settle before the new page reads state.
        reloadAfterRequest = pending != nil
        if !reloadAfterRequest { web.loadFileURL(page, allowingReadAccessTo: page) }
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        nil
    }

    private func failLoad() -> Never {
        FileHandle.standardError.write(Data("IPPopover: cannot load the bundled dashboard\n".utf8))
        exit(EXIT_FAILURE)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler reply: @escaping @MainActor (Any?, String?) -> Void) {
        guard message.name == "ipPopover", message.webView === web, message.frameInfo.isMainFrame,
              isPage(message.frameInfo.request.url), let object = message.body as? [String: Any] else {
            return reply(nil, "Invalid dashboard request")
        }
        if let action = object["action"] as? String {
            switch action {
            case "close" where object.count == 1:
                reply(NSNull(), nil)
                dismiss()
                return
            case "layout" where object.count == 2:
                guard let height = object["height"] as? NSNumber, !isJSONBool(height),
                      (1...16_384).contains(height.doubleValue),
                      height.doubleValue.rounded() == height.doubleValue else {
                    return reply(nil, "Invalid dashboard height")
                }
                resizePanel(to: CGFloat(height.doubleValue))
                return reply(NSNull(), nil)
            case "copy" where object.count == 2:
                guard let name = object["name"] as? String, copy(name) else {
                    return reply(nil, "Clipboard unavailable")
                }
                return reply(NSNull(), nil)
            default:
                return reply(nil, "Unknown dashboard action")
            }
        }

        guard pending == nil, let method = object["method"] as? String,
              method == "ip.get" || panel.isVisible,
              let input = validatedInput(method: method, object: object) else {
            return reply(nil, "Invalid or busy worker request")
        }
        let id = nextID
        nextID += 1
        pending = (id, session, reply)
        var line: [String: Any] = ["id": id, "method": method]
        if !input.isEmpty { line["input"] = input }
        guard write(line) else { finish() }
        let deadline = DispatchWorkItem { [weak self] in
            guard let self, let request = self.pending, request.id == id else { return }
            self.clearRequest()
            self.lastState = nil
            request.reply(nil, "Worker request timed out")
        }
        timeout = deadline
        DispatchQueue.main.asyncAfter(deadline: .now() + 45, execute: deadline)
    }

    private func validatedInput(method: String, object: [String: Any]) -> [String: Any]? {
        guard object.count == (object["input"] == nil ? 1 : 2) else { return nil }
        let input = object["input"] as? [String: Any]
        switch method {
        case "ip.get", "ip.scan", "ip.clear":
            return object["input"] == nil || input?.isEmpty == true ? [:] : nil
        case "ip.retest":
            guard input?.count == 1, let site = input?["id"] as? String, sites.contains(site) else { return nil }
            return ["id": site]
        case "ip.mask":
            guard input?.count == 1, isJSONBool(input?["masked"]), let masked = input?["masked"] as? Bool else { return nil }
            // Fail closed while the worker persists the change.
            lastState = nil
            return ["masked": masked]
        default:
            return nil
        }
    }

    private func copy(_ name: String) -> Bool {
        guard panel.isVisible, panel.isKeyWindow, pending == nil, copyFields.contains(name),
              let state = lastState, state["masked"] as? Bool == false,
              let report = state["report"] as? [String: Any],
              let cells = report["network"] as? [[String: Any]],
              let address = cells.first(where: { $0["name"] as? String == name })?["value"] as? String,
              address.utf8.count <= 64, IPv4Address(address) != nil || IPv6Address(address) != nil else { return false }
        let clipboard = NSPasteboard.general
        clipboard.clearContents()
        return clipboard.setString(address, forType: .string)
    }

    private func write(_ object: [String: Any]) -> Bool {
        do {
            var line = try JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
            line.append(10)
            try FileHandle.standardOutput.write(contentsOf: line)
            return true
        } catch {
            return false
        }
    }

    private func readInput() {
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            var buffer = [UInt8](repeating: 0, count: 8192)
            var line = Data()
            while true {
                let count = buffer.withUnsafeMutableBytes { read(STDIN_FILENO, $0.baseAddress, $0.count) }
                if count < 0 && errno == EINTR { continue }
                if count <= 0 {
                    DispatchQueue.main.async { self?.finish() }
                    return
                }
                for byte in buffer.prefix(count) {
                    if byte == 10 {
                        let message = line
                        line.removeAll(keepingCapacity: true)
                        DispatchQueue.main.async { self?.receive(message) }
                    } else {
                        if line.count == maxLine {
                            DispatchQueue.main.async { self?.finish() }
                            return
                        }
                        line.append(byte)
                    }
                }
            }
        }
    }

    private func receive(_ line: Data) {
        guard let object = (try? JSONSerialization.jsonObject(with: line)) as? [String: Any] else { return }
        if object.count == 1, isJSONBool(object["close"]), object["close"] as? Bool == true { finish() }
        if object.count == 1, let data = object["theme"] as? [String: Any] {
            guard let next = DashboardTheme(data), next != theme else { return }
            theme = next
            if pageAvailable { applyTheme(next) }
            return
        }
        if prewarm, object.count == 1, isJSONBool(object["toggle"]), object["toggle"] as? Bool == true {
            toggle()
            return
        }
        guard let request = pending, object.count == 2, let number = object["id"] as? NSNumber,
              !isJSONBool(number), number.doubleValue == Double(request.id) else { return }

        if let state = object["result"] as? [String: Any], isJSONBool(state["masked"]),
           state["history"] is [Any], state["report"] is NSNull || state["report"] is [String: Any] {
            clearRequest()
            lastState = !prewarm || (panel.isVisible && session == request.session) ? state : nil
            request.reply(state, nil)
        } else if object["error"] is String {
            clearRequest()
            lastState = nil
            request.reply(nil, "Worker request failed")
        }
    }
}

signal(SIGPIPE, SIG_IGN)
let executable = URL(fileURLWithPath: CommandLine.arguments[0]).resolvingSymlinksInPath()
let page = executable.deletingLastPathComponent().appendingPathComponent("web", isDirectory: true)
    .appendingPathComponent("index.html").standardizedFileURL
guard FileManager.default.isReadableFile(atPath: page.path) else {
    FileHandle.standardError.write(Data("IPPopover: bundled web/index.html is missing\n".utf8))
    exit(EXIT_FAILURE)
}
let anchor = NSEvent.mouseLocation
private let popover = Popover(anchor: anchor, page: page)
let application = NSApplication.shared
application.setActivationPolicy(.accessory)
application.delegate = popover
application.run()
