import { execFile } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { isIP } from 'node:net'
import { env } from 'node:process'
import { join } from 'node:path'
import { device, windowsProxy, proxyUrl } from './platform'
import type { Service } from './protocol'

function run(file: string, args: string[]) {
  return new Promise<{ out: string; timeout: boolean; missing: boolean }>((resolve) =>
    execFile(
      file,
      args,
      { windowsHide: true, timeout: 5500, maxBuffer: 3 * 1024 * 1024, encoding: 'utf8' },
      (err, out) => resolve({ out: err ? '' : out, timeout: err?.code === 28, missing: err?.code === 'ENOENT' }),
    ),
  )
}

function macProxy(out: string) {
  const kv = Object.fromEntries(
    [...out.matchAll(/^\s*(\w+) : (\S+)\s*$/gm)].map((m) => [m[1], m[2]]),
  )
  let proxy = '',
    label =
      kv.ProxyAutoConfigEnable === '1' ? 'PAC 未解析，使用默认路由' : '默认路由'
  for (const key of ['HTTPS', 'HTTP', 'SOCKS']) {
    const host = kv[key + 'Proxy'],
      port = Number(kv[key + 'Port'])
    if (
      kv[key + 'Enable'] === '1' &&
      /^[a-z0-9._-]+$/i.test(host) &&
      port > 0 &&
      port <= 65535
    ) {
      proxy = (key === 'SOCKS' ? 'socks5h' : 'http') + '://' + host + ':' + port
      label = '系统 ' + key + ' 代理'
      break
    }
  }
  return { proxy, label }
}

async function systemProxy() {
  if (device.mac) return macProxy((await run('/usr/sbin/scutil', ['--proxy'])).out)
  const setting = env.https_proxy || env.HTTPS_PROXY || env.all_proxy || env.ALL_PROXY ||
    env.http_proxy || env.HTTP_PROXY
  if (setting) {
    const proxy = proxyUrl(setting)
    return { proxy, label: proxy ? '环境变量代理' : '代理配置不支持，使用默认路由' }
  }
  if (device.windows) {
    const { out } = await run(join(device.system, 'reg.exe'), [
      'query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings',
    ])
    const proxy = windowsProxy(out)
    if (proxy) return { proxy, label: '系统代理' }
    if (/AutoConfigURL\s+REG_SZ/i.test(out)) return { proxy, label: 'PAC 未解析，使用默认路由' }
  }
  return { proxy: '', label: '默认路由' }
}

export async function routing() {
  const { proxy, label } = await systemProxy()
  const nets = Object.entries(networkInterfaces())
  const lan =
    nets
      .filter(([k]) => !/^(utun|tun|tap|bridge|awdl|llw|wg|docker|veth|br-|virbr|vEthernet|VMware|VirtualBox|WireGuard)/i.test(k))
      .flatMap(([, a]) => a || [])
      .find((a) => !a.internal && a.family === 'IPv4')?.address || ''
  return {
    proxy,
    label,
    lan,
    tunnel: nets.some(([k]) => /^(utun|tun|tap|wg|WireGuard|Wintun)/i.test(k)),
  }
}

export async function get(
  url: string,
  proxy = '',
  execute?: typeof run,
  fetchUrl: typeof fetch = fetch,
) {
  const { out, timeout, missing } = await (execute ?? run)(device.curl, [
    '-q',
    '-gsS',
    '--proto',
    '=https',
    '--connect-timeout',
    '3',
    '--max-time',
    '5',
    '--proxy',
    proxy,
    '--noproxy',
    proxy ? '' : '*',
    '-A',
    'Orca-IP-Inspector/0.1',
    '-w',
    '\n%{http_code} %{time_total}',
    url,
  ])
  if (missing) {
    if (proxy) throw Error('使用代理检测需要安装 curl')
    return directRequest(url, fetchUrl)
  }
  const pos = out.lastIndexOf('\n')
  const [code, time] = out
    .slice(pos + 1)
    .split(' ')
    .map(Number)
  const body = out.slice(0, pos)
  let data: any = {}
  if (code === 200)
    try {
      data = JSON.parse(body) ?? {}
    } catch {}
  return {
    code: code || 0,
    ms: code ? Math.round(time * 1000) : null,
    body,
    data,
    timeout,
  }
}
async function directRequest(url: string, fetchUrl: typeof fetch) {
  const start = Date.now()
  const signal = AbortSignal.timeout(5000)
  try {
    const response = await fetchUrl(url, { redirect: 'manual', signal })
    const reader = response.body?.getReader()
    const decoder = new TextDecoder()
    let body = ''
    while (reader) {
      const { done, value } = await reader.read()
      if (done) break
      body += decoder.decode(value, { stream: true })
      if (body.length > 3 * 1024 * 1024) {
        await reader.cancel()
        break
      }
    }
    body += decoder.decode()
    let data: any = {}
    if (response.status === 200) {
      try { data = JSON.parse(body) ?? {} } catch {}
    }
    return { code: response.status, ms: Date.now() - start, body, data, timeout: false }
  } catch {
    return { code: 0, ms: null, body: '', data: {}, timeout: signal.aborted }
  }
}

export function ip(x: unknown, family = 0) {
  return typeof x === 'string' && isIP(x) && (!family || isIP(x) === family)
    ? x
    : ''
}
export const sites = [
  ['google', 'Google', 'www.google.com/'],
  ['youtube', 'YouTube', 'www.youtube.com/'],
  ['github', 'GitHub', 'github.com/robots.txt'],
  ['cloudflare', 'Cloudflare', 'www.cloudflare.com/cdn-cgi/trace'],
  ['antigravity', 'Antigravity', 'cloudcode-pa.googleapis.com/'],
  ['codex', 'Codex', 'api.openai.com/v1/models'],
  ['claude', 'Claude', 'api.anthropic.com/v1/models'],
  ['grok', 'Grok', 'api.x.ai/v1/models'],
  ['qq', '腾讯', 'www.qq.com/robots.txt'],
  ['aliyun', '阿里', 'www.aliyun.com/robots.txt'],
  ['bili', 'B站', 'www.bilibili.com/robots.txt'],
  ['kimi', 'Kimi', 'api.moonshot.cn/v1/models'],
]
export function classify(
  code: number,
  body: string,
  timeout: boolean,
): Pick<Service, 'level' | 'status' | 'region'> {
  const region =
    body.match(
      /"(?:INNERTUBE_CONTEXT_GL|countryCode|GL|gl)"\s*:\s*"([A-Z]{2})"/,
    )?.[1] || ''
  const status = timeout
    ? '超时'
    : !code
      ? '不可达'
      : /unsupported_country|not available in your (region|country)|unsupported region/i.test(
            body,
          )
        ? '地区受限'
        : /just a moment|confirm you.re not a bot|\/sorry\/index/i.test(body)
          ? '需要验证'
          : code === 403
            ? '403 受限'
            : code === 429
              ? '限流'
              : code === 401
                ? '可达·需认证'
                : code >= 400
                  ? 'HTTP ' + code
                  : code >= 300
                    ? '重定向'
                    : '正常'
  return {
    status,
    region,
    level:
      status === '正常' || (code === 401 && status === '可达·需认证')
        ? 'ok'
        : ['限流', '重定向', '需要验证'].includes(status)
          ? 'warn'
          : 'bad',
  }
}
export async function service(
  id: string,
  proxy: string,
  request = get,
): Promise<Service> {
  const i = sites.findIndex((s) => s[0] === id)
  if (i < 0) throw Error('未知服务')
  const [, name, url] = sites[i],
    route = i >= 8 ? '' : proxy
  const { ms, body, code, timeout } = await request('https://' + url, route)
  return {
    id,
    name,
    group: ['海外常用', '海外 AI', '国内常用'][Math.floor(i / 4)],
    ms,
    code,
    route: route ? '代理' : '默认',
    ...classify(code, body, timeout),
  }
}
