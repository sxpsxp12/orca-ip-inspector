import './appearance.ts'
import type { Theme } from './appearance.ts'
import type { DashboardBridge } from './bridge.ts'
import type { State } from '../protocol'
import { mountDashboard } from './view.ts'

function mountPortable(root: HTMLElement) {
  let token = location.hash.slice(1)
  if (location.hash) history.replaceState(null, '', location.pathname)
  if (location.protocol === 'file:') {
    token = ''
    root.textContent = '请在 Orca 桌面客户端的底部状态栏点击「IP 检测」。暂不支持无头环境。'
    return
  }
  if (location.protocol !== 'http:' || location.hostname !== '127.0.0.1' ||
      window !== window.top || !/^[a-f0-9]+$/i.test(token)) {
    token = ''
    root.textContent = '连接已失效，请从 Orca 桌面客户端的状态栏重新打开。'
    return
  }

  const lifetime = new AbortController()
  let dispose: (() => void) | undefined
  let timer: number | undefined
  let checkingTheme = false

  function post(method: string, input?: unknown, keepalive = false) {
    return fetch('/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-IP-Inspector': token },
      body: JSON.stringify({ method, input }),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'same-origin',
      redirect: 'error',
      mode: 'same-origin',
      keepalive,
      signal: keepalive ? undefined : lifetime.signal,
    })
  }

  function finish(reason: 'close' | 'pagehide' | 'lost') {
    if (!token) return
    if (reason !== 'lost') void post('ip.close', undefined, true).catch(() => {})
    token = ''
    lifetime.abort()
    window.clearTimeout(timer)
    dispose?.()
    dispose = undefined
    root.textContent = reason === 'lost' ? '连接已失效，请从 Orca 桌面客户端的状态栏重新打开。' : '已关闭'
    if (reason === 'close') window.close()
  }

  async function request<T>(method: string, input?: unknown): Promise<T> {
    if (!token) throw Error('已关闭')
    const timeout = window.setTimeout(() => finish('lost'), method === 'ip.theme' ? 8000 : 45000)
    let reply: { result?: T; error?: string }
    try {
      const response = await post(method, input)
      if (!response.ok && response.status !== 400) throw Error()
      reply = await response.json()
      if (!token || !reply || typeof reply !== 'object') throw Error()
      if (response.ok && reply.result != null) return reply.result
      if (typeof reply.error !== 'string' || method === 'ip.theme') throw Error()
    } catch {
      finish('lost')
      throw Error('连接已失效')
    } finally {
      window.clearTimeout(timeout)
    }
    throw Error('操作失败')
  }

  async function refreshTheme() {
    window.clearTimeout(timer)
    if (!token || document.hidden || checkingTheme) return
    checkingTheme = true
    try {
      const theme = await request<Theme>('ip.theme')
      if (!['system', 'light', 'dark'].includes(theme.mode)) throw Error()
      window.applyOrcaTheme(theme)
    } catch {
      finish('lost')
    } finally {
      checkingTheme = false
      if (token && !document.hidden) timer = window.setTimeout(refreshTheme, 3000)
    }
  }

  const bridge: DashboardBridge = {
    async request(method, ...[input]) {
      const state = await request<State>(method, input)
      if (typeof state.masked !== 'boolean' || !Array.isArray(state.history)) {
        finish('lost')
        throw Error('无效的检测记录')
      }
      return state
    },
    async copy(_name, address) {
      if (!token || document.hidden) throw Error('无法复制')
      await navigator.clipboard.writeText(address)
    },
    async close() { finish('close') },
    async resize(height) { root.style.maxHeight = height + 'px' },
  }
  window.addEventListener('pagehide', () => finish('pagehide'), { signal: lifetime.signal })
  document.addEventListener('visibilitychange', refreshTheme, { signal: lifetime.signal })
  void refreshTheme()
  dispose = mountDashboard(root, bridge)
}

mountPortable(document.querySelector<HTMLElement>('#dashboard')!)
