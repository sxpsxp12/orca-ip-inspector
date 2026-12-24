import { homedir, platform } from 'node:os'
import { env } from 'node:process'
import { win32, posix } from 'node:path'

export function desktop(os = platform(), vars = env, home = homedir()) {
  const windows = os === 'win32'
  const mac = os === 'darwin'
  const { join } = windows ? win32 : posix
  const system = join(vars.SystemRoot || 'C:\\Windows', 'System32')
  const config = windows
    ? vars.APPDATA || join(home, 'AppData', 'Roaming')
    : mac ? join(home, 'Library', 'Application Support') : vars.XDG_CONFIG_HOME || join(home, '.config')
  const browsers: string[] = []
  const xdg = vars.XDG_CURRENT_DESKTOP || vars.DESKTOP_SESSION || ''
  const hasDesktop = !mac && !windows && (Boolean(vars.DISPLAY || vars.WAYLAND_DISPLAY) || /gnome|kde|xfce|cinnamon|mate|lxqt/i.test(xdg))
  if (windows) {
    for (const folder of [vars['ProgramFiles(x86)'], vars.ProgramFiles, vars.LOCALAPPDATA]) {
      if (folder) {
        browsers.push(join(folder, 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
        browsers.push(join(folder, 'Google', 'Chrome', 'Application', 'chrome.exe'))
      }
    }
  } else if (!mac) {
    browsers.push('google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge')
  }
  return {
    mac, windows, browsers, hasDesktop: mac || windows || hasDesktop, system,
    profile: join(config, 'orca'),
    curl: windows ? join(system, 'curl.exe') : mac ? '/usr/bin/curl' : 'curl',
    opener: windows ? join(system, 'rundll32.exe') : mac ? '/usr/bin/open' : 'xdg-open',
  }
}

export const device = desktop()

export function proxyUrl(value: string, scheme = 'http') {
  try {
    const url = new URL(value.includes('://') ? value : scheme + '://' + value)
    if (!['http:', 'https:', 'socks5:', 'socks5h:', 'socks4:'].includes(url.protocol) ||
        !url.hostname || url.username || url.password || url.search || url.hash ||
        (url.pathname && url.pathname !== '/')) return ''
    return url.protocol + '//' + url.host
  } catch {
    return ''
  }
}

export function windowsProxy(settings: string) {
  if (!/ProxyEnable\s+REG_DWORD\s+0x1\b/i.test(settings)) return ''
  const value = settings.match(/ProxyServer\s+REG_SZ\s+([^\r\n]+)/i)?.[1]?.trim()
  if (!value) return ''
  if (!value.includes('=')) return proxyUrl(value)
  const entries = value.split(';').map(part => part.trim().split('='))
  for (const kind of ['https', 'http', 'socks']) {
    const target = entries.find(([name]) => name.toLowerCase() === kind)?.[1]
    if (target) return proxyUrl(target, kind === 'socks' ? 'socks5h' : 'http')
  }
  return ''
}
