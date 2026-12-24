import type { State } from '../protocol'

type Inputs = {
  'ip.get': undefined
  'ip.scan': undefined
  'ip.retest': { id: string }
  'ip.mask': { masked: boolean }
  'ip.clear': undefined
}

export type DashboardBridge = {
  request<K extends keyof Inputs>(method: K, ...args: Inputs[K] extends undefined ? [] : [Inputs[K]]): Promise<State>
  copy(name: string, address: string): Promise<void>
  close(): Promise<void>
  resize(height: number): Promise<void>
}

declare global {
  interface Window {
    ipPrewarm?: boolean
    webkit?: {
      messageHandlers?: {
        ipPopover?: { postMessage(message: unknown): Promise<unknown> }
      }
    }
  }
}

async function post(message: unknown) {
  const handler = window.webkit?.messageHandlers?.ipPopover
  if (!handler) throw Error('原生面板连接不可用')
  return handler.postMessage(message)
}

export const nativeBridge: DashboardBridge = {
  async request(method, ...[input]) {
    return await post(input === undefined ? { method } : { method, input }) as State
  },
  async copy(name) { await post({ action: 'copy', name }) },
  async close() { await post({ action: 'close' }) },
  async resize(height) { await post({ action: 'layout', height }) },
}
