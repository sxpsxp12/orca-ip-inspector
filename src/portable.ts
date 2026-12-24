import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { device } from './platform'
import { dispatch, type Actions } from './open'
import type { Appearance } from './theme'

function openFile(file: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(file, args, { stdio: 'ignore', windowsHide: true })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}

async function openWindow(url: string) {
  for (const browser of device.browsers) {
    try {
      await openFile(browser, ['--app=' + url, '--window-size=530,740'])
      return
    } catch {
      // The desktop might use another installed browser.
    }
  }
  try {
    await openFile(device.opener, device.windows ? ['url.dll,FileProtocolHandler', url] : [url])
  } catch {
    throw Error('无法打开 IP 检测，请检查默认浏览器和桌面环境。')
  }
}

export function createPortable(actions: Actions, launch = openWindow) {
  let theme: Appearance = { mode: 'system', light: {}, dark: {} }
  let current: ReturnType<typeof start> | undefined

  function start() {
    const token = randomBytes(32).toString('hex')
    let origin = ''
    let closed = false
    const server = createServer((req, res) => {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('X-Frame-Options', 'DENY')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
      void handle(req, res).catch(() => {
        res.statusCode = 400
        res.end(JSON.stringify({ error: '操作失败，请稍后重试' }))
      })
    })
    let timer = setTimeout(stop, 60000)
    function stop() {
      if (closed) return
      closed = true
      clearTimeout(timer)
      if (current?.stop === stop) current = undefined
      server.close()
    }

    async function handle(req: IncomingMessage, res: ServerResponse) {
      if (closed || 'http://' + req.headers.host !== origin) {
        res.statusCode = 403
        return res.end()
      }
      if (req.method === 'GET' && req.url === '/') {
        const html = await readFile(new URL('../native/web/portable.html', import.meta.url), 'utf8')
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        return res.end(html)
      }
      if (req.method !== 'POST' || req.url !== '/api' || req.headers.origin !== origin ||
          req.headers['x-ip-inspector'] !== token || !req.headers['content-type']?.startsWith('application/json')) {
        res.statusCode = 403
        return res.end()
      }
      let body = ''
      for await (const chunk of req) {
        body += chunk
        if (body.length > 4096) throw Error('请求过长')
      }
      if (closed) throw Error('已关闭')
      const { method, input } = JSON.parse(body)
      clearTimeout(timer)
      timer = setTimeout(stop, 15 * 60_000)
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      if (method === 'ip.close') {
        res.end('{"result":true}')
        stop()
        return
      }
      const result = method === 'ip.theme' ? theme : await dispatch(actions, method, input)
      res.end(JSON.stringify({ result }))
    }

    const opened = new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => {
        const address = server.address()
        if (closed || !address || typeof address === 'string') {
          server.close()
          resolve()
          return
        }
        origin = 'http://127.0.0.1:' + address.port
        launch(origin + '/#' + token).then(resolve, reject)
      })
    }).catch(error => {
      stop()
      throw error
    })
    return { opened, stop }
  }

  return {
    setTheme(value: Appearance) { theme = value },
    close() { current?.stop() },
    async toggle() {
      if (current) return current.stop()
      current = start()
      await current.opened
    },
  }
}
