import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import type { State } from './protocol'
import type { Appearance } from './theme'

export type Actions = {
  'ip.get': () => Promise<State>
  'ip.scan': () => Promise<State>
  'ip.retest': (input: { id: string }) => Promise<State>
  'ip.mask': (input: { masked: boolean }) => Promise<State>
  'ip.clear': () => Promise<State>
}

export async function dispatch(actions: Actions, method: unknown, input: unknown) {
  switch (method) {
    case 'ip.get':
    case 'ip.scan':
    case 'ip.clear':
      return actions[method]()
    case 'ip.mask':
      if (input && typeof input === 'object' && 'masked' in input && typeof input.masked === 'boolean') {
        return actions[method]({ masked: input.masked })
      }
      break
    case 'ip.retest':
      if (input && typeof input === 'object' && 'id' in input && typeof input.id === 'string') {
        return actions[method]({ id: input.id })
      }
  }
  throw Error('无效的检测请求')
}

const executable = fileURLToPath(new URL('../native/IPPopover', import.meta.url))

export function localPopover(actions: Actions) {
  return existsSync(executable) ? createPopover(actions) : undefined
}

function launchPopover() {
  return spawn(executable, ['--prewarm'], { stdio: ['pipe', 'pipe', 'ignore'] })
}

export function createPopover(actions: Actions, launch = launchPopover) {
  let active: ReturnType<typeof start> | undefined
  let themeLine = ''

  function setTheme(theme: Appearance) {
    themeLine = JSON.stringify({ theme }) + '\n'
    if (active?.child.stdin.writable) active.child.stdin.write(themeLine)
  }

  function start() {
    const child = launch()
    let ready = false
    let signalReady!: (ok: boolean) => void
    const started = new Promise<boolean>(resolve => { signalReady = resolve })
    const timer = setTimeout(fail, 10000)

    function detach() {
      clearTimeout(timer)
      signalReady(false)
      if (active?.child === child) active = undefined
    }

    function fail() {
      detach()
      child.kill()
    }

    child.once('error', detach)
    child.once('close', detach)
    child.stdin.on('error', fail)
    child.stdout.setEncoding('utf8')
    let buffer = ''
    child.stdout.on('data', chunk => {
      const lines = (buffer + chunk).split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        if (active?.child !== child) return
        let message
        try {
          message = JSON.parse(line)
        } catch {
          continue
        }
        if (message?.ready === true && !ready) {
          ready = true
          clearTimeout(timer)
          signalReady(true)
          continue
        }
        if (!Number.isSafeInteger(message?.id) || message.id < 1) continue
        const { id, method, input } = message
        const reply = (body: { result: State } | { error: string }) => {
          if (active?.child === child && child.stdin.writable) {
            child.stdin.write(JSON.stringify({ id, ...body }) + '\n')
          }
        }
        void dispatch(actions, method, input).then(
          result => reply({ result }),
          () => reply({ error: '操作失败，请稍后重试' }),
        )
      }
    })
    if (themeLine) child.stdin.write(themeLine)
    return { child, started, detach }
  }

  function warm() {
    return active ??= start()
  }

  async function toggle() {
    const session = warm()
    // Send immediately, even during startup. The helper owns visibility,
    // including outside clicks and Esc that never pass through Orca.
    session.child.stdin.write('{"toggle":true}\n')
    if (!await session.started) throw Error('无法启动 IP 检测浮窗，请检查 native/IPPopover 是否已构建。')
  }

  function close() {
    if (!active) return
    const session = active
    session.detach()
    const fallback = setTimeout(() => session.child.kill(), 1000)
    session.child.once('close', () => clearTimeout(fallback))
    session.child.stdin.end('{"close":true}\n')
  }

  return { warm, toggle, close, setTheme }
}
