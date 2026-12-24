import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { registerRequests } from './worker'
import { scan } from './scan'
import { classify, service } from './probe'
import { parse, score } from './risk'

const addr = '203.0.113.8'
const route = async () => ({
  proxy: '',
  lan: '192.168.1.1',
  label: '默认路由',
  tunnel: false,
})
function result(data: any = {}, body = '', code = 200) {
  return { data, body, code, ms: 52, timeout: false }
}
async function request(url: string) {
  const host = new URL(url).hostname
  if (host === 'myip.ipip.net')
    return result({ data: { ip: '198.51.100.8', location: ['中国', '北京'] } })
  if (host === 'speed.cloudflare.com')
    return url.endsWith('meta')
      ? result({ clientIp: addr, country: 'CN', city: 'Shanghai' })
      : result({}, 'ip=' + addr + '\nloc=CN\n')
  if (host === 'www.google.com') return result({}, '"gl":"HK"')
  if (host === 'api.ipapi.is')
    return result({ ip: addr, company: { type: 'isp' }, is_vpn: false })
  if (host === 'proxycheck.io')
    return result({ [addr]: { proxy: 'no', risk: 0 } })
  if (host === 'api.openai.com' || host === 'api.anthropic.com')
    return result({}, '', 403)
  if (host.endsWith('edns.ip-api.com'))
    return result({ dns: { ip: '192.0.2.1', countryCode: 'CN' } })
  return result()
}
test('history and mask stay local until a manual scan', async () => {
  const worker = await mountWorker({ default: (orca) => { registerRequests(orca) } }, {
    host: mockHost({
      storage: { state: { history: [{ at: 1 }], masked: false, report: null } },
    }),
  })
  assert.deepEqual(await worker.request('ip.get'), {
    history: [{ at: 1 }],
    masked: false,
    report: null,
  })
  await worker.request('ip.mask', { masked: true })
  assert.deepEqual(await worker.request('ip.clear'), {
    history: [],
    masked: true,
    report: null,
  })
  await worker.deactivate()
})
test('two blocked services do not imply poor IP reputation', async () => {
  const r = await scan(request, route)
  assert.deepEqual(
    [r.ip, r.score, r.route, r.nature],
    [addr, 93, '默认路由', '疑似住宅宽带'],
  )
  assert.deepEqual(
    r.services.filter((s) => s.level === 'bad').map((s) => s.id),
    ['codex', 'claude'],
  )
  assert.deepEqual(r.badges.includes('DNS 地区一致'), true)
  r.services[0].region = 'CN'
  assert.deepEqual(score(r).score, 100)
  r.sources = r.sources.slice(0, 1)
  assert.deepEqual(score(r).score, null)
})
test('unavailable sources and no exit produce no score', async () => {
  const r = await scan(async () => result({}, '', 0), route)
  assert.deepEqual(
    [r.score, r.ip, r.services.length, r.sources.length],
    [null, '', 12, 0],
  )
  assert.deepEqual(parse(3, addr, result({}, '', 429)).verdict, '限流')
  assert.deepEqual(
    parse(1, addr, result({ ip: addr, org: 'AS123' })).available,
    false,
  )
})
test('classify auth, restrictions, timeout and reject unknown destinations', async () => {
  assert.deepEqual(
    [
      classify(401, '', false).level,
      classify(403, 'unsupported_country', false).status,
      classify(0, '', true).status,
    ],
    ['ok', '地区受限', '超时'],
  )
  let rejected = false
  try {
    await service('invalid', '', request)
  } catch {
    rejected = true
  }
  assert.deepEqual(rejected, true)
})
test('proxy routing and DNS region use independent evidence', async () => {
  const paths = new Map<string, string>()
  const r = await scan(
    async (url, proxy = '') => {
      paths.set(new URL(url).hostname, proxy)
      if (url.includes('edns.ip-api.com'))
        return result({ dns: { ip: '192.0.2.2', geo: 'Japan - Tokyo' } })
      if (url.includes('api6.ipify.org')) return result({ ip: '2001:db8::1' })
      return request(url)
    },
    async () => ({
      ...(await route()),
      proxy: 'http://localhost:9000',
      label: '系统 HTTPS 代理',
    }),
  )
  assert.deepEqual(
    [paths.get('myip.ipip.net'), paths.get('api.openai.com')],
    ['', 'http://localhost:9000'],
  )
  assert.deepEqual(
    [
      r.badges.includes('DNS 地区不同'),
      r.badges.includes('IPv6 可能绕过代理'),
      r.score,
    ],
    [true, true, 73],
  )
})
