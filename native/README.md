# IP 检测浮层

请在运行 Orca 桌面客户端的工作站上，从底部状态栏打开「IP 检测」。插件依赖 Orca 进程所在的图形桌面会话，暂不支持无头环境（headless）。Linux 下，若 Orca 进程没有 `DISPLAY`、`WAYLAND_DISPLAY`，且无法识别桌面会话，启动窗口会被拦截。请在图形桌面中启动 Orca。

## 维护者构建

市场版只包含源码和网页，不包含原生可执行文件。需要原生浮窗时，在本地开发目录的插件根目录运行 `./native/build.sh`。脚本使用 TypeScript 5.9、Node.js 和 Swift 6，分别编译 arm64 与 x86_64，合并并验证两个架构的本地签名后替换 `native/IPPopover`。原生目标系统为 macOS 14 及以上。将可执行文件和 `native/web/index.html` 保留在默认相对位置。运行 `./native/build.sh --web-only` 可以单独更新两种运行页面和离线预览。

构建后可在插件根目录执行以下离线检查。

```sh
orca plugin types . --json
tsc -p .
orca plugin inspect . --json
orca plugin validate . --json
orca plugin test . --json
orca plugin check . --json
```

## 跨平台浏览器窗口

`native/web/portable.html` 内嵌脚本、样式和图标，安装包直接携带该文件即可。运行时由 worker 在用户点击入口后从临时回环服务的 `GET /` 返回页面。支持 CSS 容器查询与 `color-mix()` 的浏览器可使用约 530 × 740 的应用窗口，普通标签页中面板居中且最大宽度为 530 px。

页面从 `http://127.0.0.1:<port>/#<hex>` 提取令牌，立即移除地址栏片段，仅在内存中保存。请求统一发送至同源 `POST /api`，使用 `Content-Type: application/json` 和 `X-IP-Inspector` 请求头。正文包含 `method` 及可选的 `input`。响应使用 `result` 或 `error`。CSP 仅允许同源连接，脚本按哈希校验。

页面初始化读取 `ip.get`，可见时每 3 秒读取一次 `ip.theme`，恢复可见时立即刷新主题。解除遮罩后可点击复制地址。Esc、关闭按钮和离开页面通过 keepalive 发送 `ip.close`，同时清除报告、选区和令牌。浏览器拒绝关闭标签页时页面显示“已关闭”。失联或鉴权失败时清空报告，需从 Orca 重新打开。

## 常驻预热

worker 用绝对路径启动 `IPPopover --prewarm`，保留 stdin/stdout 管道，双方每行发送一个 JSON 对象。

- 启动时隐藏面板，加载本地 WKWebView，主动请求一次 `ip.get`。worker 从启动起就需处理请求。页面载入并提供初始布局后输出 `{"ready":true}`。若缓存读取较慢，页面载入 250 ms 后即可打开等待中的页面。
- 发送 `{"toggle":true}` 切换显隐。预热期间按收到的次数切换目标状态。显示和收起分别输出 `{"visible":true}` 和 `{"visible":false}`，可用来测量原生窗口切换耗时。
- 显示时按命令到达时的鼠标位置定位，展示预热页面并刷新 `ip.get`。若扫描或重测尚未结束，等它完成后再刷新。只有用户点击检测或重测才会发起探测。
- Esc、关闭键和外部点击收起窗口，移除事件监听，恢复遮罩并清除复制权限。外部左键按下后 300 ms 内，若左键计数没有变化，helper 忽略一次同次点击带来的切换命令。
- 发送 `{"close":true}` 或关闭 stdin 结束进程并释放面板。无参数启动沿用单次模式，加载后自动显示，收起即退出，外部点击退出前输出 `{"dismissed":"outside"}`。单次模式只发送请求和外部关闭通知。

## 外观同步

worker 可在启动后立即发送一行主题消息，也可在窗口打开或隐藏时更新。每条消息替换上次的完整配色，独立于请求 id，无需等待回执。

```json
{"theme":{"mode":"system","light":{"--background":"#fcfcfc","--primary":"#f29718"},"dark":{"--background":"#242936","--primary":"#ffcc66"}}}
```

`mode` 支持 `light`、`dark` 和 `system`。默认跟随系统，WKWebView 通过 `prefers-color-scheme` 监听实时变化。Swift 缓存启动期的主题，在首次展示前应用。更新只替换页面颜色变量，保留窗口、滚动位置、展开项和请求状态。

两套色板可以为空。Swift 只接收 3、4、6 或 8 位十六进制 CSS 颜色以及以下变量名，缺少的颜色使用 Ayu Light / Mirage 默认值。

```text
--background --card --popover --foreground --muted-foreground --primary
--primary-foreground --border --accent --secondary --ring --sidebar --popover-foreground
```

## 请求与本地资源

请求用正整数 `id` 和原有 worker 方法名，空输入省略 `input`。回复用等值 `id` 和 `result` 或 `error`。未匹配的响应会被忽略。面板采用非激活的 AppKit accessory 窗口，宽度为 530 pt，高度随内容变化且最高 714 pt，屏幕空间不足时缩小。面板优先向上，极靠近屏幕顶部时改向下以保留入口。

WKWebView 仅打开随可执行文件提供的本地页面。页面采用内置资源、脚本哈希 CSP 和临时 WebKit 数据存储。原生桥接受五个检测请求与面板关闭、复制、尺寸调整操作。隐藏期间仅允许读取缓存和布局通信。复制以字段名定位当前显示期间 worker 响应中的地址，只有响应明确关闭遮罩时才会写入剪贴板。

用浏览器打开 [preview.html](preview.html) 即可离线查看合成报告和交互。默认跟随系统。在本地预览地址末尾添加 `?theme=light` 或 `?theme=dark` 固定配色，可组合 `?theme=light&mode=score-95` 查看双环扣分样例。helper 运行时只读取 `web/index.html`。
