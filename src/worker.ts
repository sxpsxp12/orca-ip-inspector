import type { OrcaWorkerApi } from 'orca/worker'
import type { State } from './protocol'
import { scan, summary } from './scan'
import { routing, service } from './probe'
import { score } from './risk'
import { createPopover, type Actions } from './open'
import { observeAppearance } from './theme'
import { device } from './platform'
import { createPortable } from './portable'

let popover: { close(): void } | undefined
let appearance: ReturnType<typeof observeAppearance> | undefined

export function deactivate() {
  appearance?.stop()
  appearance = undefined
  popover?.close()
  popover = undefined
}

export default function activate(orca: OrcaWorkerApi) {
  const actions = registerRequests(orca)
  let native = device.mac ? createPopover(actions) : undefined
  const browser = createPortable(actions)
  popover = { close() {
    native?.close()
    browser.close()
  } }
  native?.warm()
  const themes = observeAppearance(theme => {
    native?.setTheme(theme)
    browser.setTheme(theme)
    orca.log(`IP 检测主题：${theme.mode}，浅色 ${Object.keys(theme.light).length} 项，深色 ${Object.keys(theme.dark).length} 项`)
  })
  appearance = themes
  orca.commands.register('open', async () => {
    void themes.refresh()
    const panel = native
    if (panel) {
      try {
        return await panel.toggle()
      } catch {
        if (panel !== native) return
        panel.close()
        native = undefined
        orca.log('原生浮窗不可用，已切换到本机浏览器。')
      }
    }
    if (!device.hasDesktop) throw Error('当前 Orca 没有可用的桌面窗口，无法打开 IP 检测。')
    return browser.toggle()
  })
}

export function registerRequests(orca: OrcaWorkerApi): Actions {
  const read = async (): Promise<State> =>
    ((await orca.storage.get('state')) as State | null) ?? {
      masked: true,
      history: [],
      report: null,
    }
  let busy = false
  async function change(edit: (state: State) => Promise<void>) {
    if (busy) throw Error('正在检测，请稍后重试')
    busy = true
    try {
      const state = await read()
      await edit(state)
      await orca.storage.set('state', state)
      return state
    } finally {
      busy = false
    }
  }
  const actions: Actions = {
    'ip.get': read,
    'ip.scan': () => change(async (state) => {
      state.report = await scan()
      state.history = [summary(state.report), ...state.history].slice(0, 20)
    }),
    'ip.retest': ({ id }) => change(async (state) => {
      const report = state.report
      if (!report) throw Error('请先检测')
      const index = report.services.findIndex((s) => s.id === id)
      if (index < 0) throw Error('未知服务')
      report.services[index] = await service(id, (await routing()).proxy)
      score(report)
      state.history[0] = summary(report)
    }),
    'ip.mask': ({ masked }) => change(async (state) => {
      state.masked = masked !== false
    }),
    'ip.clear': () => change(async (state) => {
      state.report = null
      state.history = []
    }),
  }
  orca.panels.handle('ip.get', actions['ip.get'])
  orca.panels.handle('ip.scan', actions['ip.scan'])
  orca.panels.handle('ip.retest', actions['ip.retest'])
  orca.panels.handle('ip.mask', actions['ip.mask'])
  orca.panels.handle('ip.clear', actions['ip.clear'])
  return actions
}
