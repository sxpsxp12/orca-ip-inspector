import { assert, test } from 'orca/testing'
import { desktop, windowsProxy, proxyUrl } from './platform'
import { createPortable } from './portable'
import { get } from './probe'
import type { Actions } from './open'

test('desktop paths respect Windows and Linux settings', () => {
  const win = desktop('win32', { APPDATA: 'D:\\Roaming', ProgramFiles: 'C:\\Program Files' }, 'D:\\User')
  assert.equal(win.profile, 'D:\\Roaming\\orca')
  assert.equal(win.curl, 'C:\\Windows\\System32\\curl.exe')
  assert.equal(win.browsers[0], 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe')
  assert.equal(desktop('linux', { XDG_CONFIG_HOME: '/config', DISPLAY: ':0' }, '/home/test').profile, '/config/orca')
  assert.equal(desktop('linux', { XDG_CONFIG_HOME: '/config' }, '/home/test').hasDesktop, false)
  assert.equal(desktop('linux', { XDG_CURRENT_DESKTOP: 'GNOME' }, '/home/test').hasDesktop, true)
  assert.equal(desktop('darwin', {}, '/Users/test').profile, '/Users/test/Library/Application Support/orca')
})

test('Windows proxy preferences and environment proxy parsing', () => {
  const list = 'ProxyServer REG_SZ http=localhost:3128;https=localhost:8080'
  assert.equal(windowsProxy('ProxyEnable REG_DWORD 0x1\n' + list), 'http://localhost:8080')
  assert.equal(windowsProxy('ProxyEnable REG_DWORD 0x0\n' + list), '')
  assert.equal(proxyUrl('socks5h://localhost:1080'), 'socks5h://localhost:1080')
  assert.equal(proxyUrl('file:///tmp/example'), '')
})

test('portable window opens locally, reads cached state, follows theme and closes cleanly', async () => {
  let address = ''
  const state = { masked: true, history: [], report: null }
  const actions: Actions = {
    'ip.get': async () => state,
    'ip.mask': async ({ masked }) => ({ ...state, masked }),
    'ip.scan': async () => { throw Error('unexpected scan') },
    'ip.clear': async () => state,
    'ip.retest': async () => state,
  }
  const panel = createPortable(actions, async url => { address = url })
  try {
    await panel.toggle()
    const url = new URL(address)
    assert.equal(url.hostname, '127.0.0.1')
    const html = await (await fetch(url.origin)).text()
    assert.equal(html.includes('X-IP-Inspector'), true)
    const post = (method: string, input?: unknown) => fetch(url.origin + '/api', {
      method: 'POST',
      headers: {
        'Origin': url.origin,
        'Content-Type': 'application/json',
        'X-IP-Inspector': url.hash.slice(1),
      },
      body: JSON.stringify({ method, input }),
    })
    assert.deepEqual(await (await post('ip.get')).json(), { result: state })
    const theme = { mode: 'light', light: {}, dark: {} } as const
    panel.setTheme(theme)
    assert.deepEqual(await (await post('ip.theme')).json(), { result: theme })
    assert.deepEqual(await (await post('ip.mask', { masked: false })).json(),
      { result: { ...state, masked: false } })
    assert.equal((await post('ip.close')).status, 200)
    await panel.toggle()
    assert.equal(address !== url.href, true)
  } finally {
    panel.close()
  }
})

test('direct requests fall back to fetch when curl is missing and never follow redirects', async () => {
  let url = ''
  let redirect = ''
  const result = await get('https://example.invalid/data', '', async () => ({
    out: '', timeout: false, missing: true,
  }), async (target, options) => {
    url = typeof target === 'string' ? target : target.toString()
    redirect = options?.redirect ?? ''
    return new Response('body', { status: 302 })
  })
  assert.equal(url, 'https://example.invalid/data')
  assert.equal(redirect, 'manual')
  assert.equal(result.code, 302)
  assert.equal(result.body, 'body')
  await assert.rejects(get('https://example.invalid/data', 'http://127.0.0.1:8',
    async () => ({ out: '', timeout: false, missing: true })), /curl/)
})
