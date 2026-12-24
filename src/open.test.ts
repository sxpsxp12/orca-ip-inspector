import { assert, test } from 'orca/testing'
import { createPopover, dispatch, type Actions } from './open'
import { redact } from './dashboard/model'
import { themeColors } from './theme'

test('only known theme colors reach the popover', () => {
  assert.deepEqual(themeColors({
    '--background': '#fcfcfc',
    '--border': '#6b7d8f1f',
    '--primary': 'url(example)',
    '--extra': '#fff',
  }), { '--background': '#fcfcfc', '--border': '#6b7d8f1f' })
})

test('popover only runs explicit requests and validates mask and retest inputs', async () => {
  const calls: unknown[] = []
  const read = async () => ({ history: [], report: null, masked: true })
  const actions: Actions = {
    'ip.get': read,
    'ip.scan': async () => { calls.push('scan'); return read() },
    'ip.clear': async () => { calls.push('clear'); return read() },
    'ip.retest': async ({ id }) => { calls.push(id); return read() },
    'ip.mask': async ({ masked }) => { calls.push(masked); return read() },
  }
  assert.deepEqual(await dispatch(actions, 'ip.get', {}), await read())
  for (const method of ['constructor', 'ip.retest', 'ip.mask', 'ip.ready']) {
    const rejected = await dispatch(actions, method, {}).then(() => false, () => true)
    assert.equal(rejected, true)
  }
  assert.deepEqual(calls, [])
  await dispatch(actions, 'ip.mask', { masked: false })
  await dispatch(actions, 'ip.retest', { id: 'github' })
  assert.deepEqual(calls, [false, 'github'])
})

test('mask removes IPv4, IPv6 and IPv4-embedded IPv6 from display text', () => {
  assert.equal(redact('出口 192.0.2.11 · DNS 2001:db8::21 · ::ffff:192.0.2.44'), '出口 •••• · DNS •••• · ••••')
  assert.equal(redact('AS64496 · 92 ms'), 'AS64496 · 92 ms')
})

test('warmup and repeated clicks share a helper, restart after exit, and stop on unload', async () => {
  const writes: string[] = []
  let launches = 0
  let emit!: (text: string) => void
  let exited!: () => void
  function launch() {
    launches++
    return {
      stdin: {
        writable: true,
        write(data: string) { writes.push(data.trim()); return true },
        end(data: string) {
          writes.push(data.trim())
          exited()
        },
        on() {},
      },
      stdout: {
        setEncoding() {},
        on(_event: 'data', callback: typeof emit) { emit = callback },
      },
      once(event: 'close' | 'error', callback: () => void) {
        if (event === 'close') exited = callback
      },
      kill() { return true },
    }
  }
  const popup = createPopover({} as Actions, launch)
  popup.warm()
  assert.deepEqual(writes, [])
  const theme = { mode: 'light', light: { '--background': '#fff' }, dark: {} } as const
  popup.setTheme(theme)
  const themeLine = JSON.stringify({ theme })
  const first = popup.toggle()
  emit('{"rea')
  emit('dy":true}\n{"visible":true}\n')
  await first
  await popup.toggle()
  assert.equal(launches, 1)
  exited()
  const reopened = popup.toggle()
  emit('{"ready":true}\n')
  await reopened
  assert.equal(launches, 2)
  popup.close()
  assert.deepEqual(writes, [themeLine, '{"toggle":true}', '{"toggle":true}', themeLine, '{"toggle":true}', '{"close":true}'])
})
