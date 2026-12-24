import { get, ip, routing, service, sites } from './probe'
import { lookup, score } from './risk'
import type { Report, Summary } from './protocol'

export function summary({
  at,
  score,
  ip,
  location,
  nature,
  route,
}: Report): Summary {
  return { at, score, ip, location, nature, route }
}
function join(...values: unknown[]) {
  return values
    .filter((v) => typeof v === 'string' && v)
    .join(' ')
    .slice(0, 120)
}
function country(value: unknown) {
  return typeof value === 'string' && /^[a-z]{2}$/i.test(value)
    ? value.toUpperCase()
    : ''
}
function dnsCountry(dns: any) {
  const geo = typeof dns?.geo === 'string' ? dns.geo.split(' - ')[0].trim() : ''
  const known: Record<string, string> = {
    China: 'CN',
    'Hong Kong': 'HK',
    Taiwan: 'TW',
    Japan: 'JP',
    Singapore: 'SG',
    'United States': 'US',
    'South Korea': 'KR',
    Germany: 'DE',
    'United Kingdom': 'GB',
    Canada: 'CA',
    France: 'FR',
    Australia: 'AU',
    Netherlands: 'NL',
    India: 'IN',
  }
  return country(dns?.countryCode) || country(geo) || country(known[geo])
}
export async function scan(request = get, route = routing) {
  const { proxy, label, lan, tunnel } = await route()
  const via = (host: string) => request('https://' + host, proxy)
  const direct = (host: string) => request('https://' + host, '')
  const trace = 'speed.cloudflare.com/cdn-cgi/trace'
  const v6 = 'api6.ipify.org?format=json'
  const dnsHost = Math.random().toString(36).slice(2) + '.edns.ip-api.com/json'
  const services = Promise.all(sites.map(([id]) => service(id, proxy, request)))
  const [cn, bili, meta, info, samples, dns, v6a, v6b] = await Promise.all([
    direct('myip.ipip.net/json'),
    direct('api.live.bilibili.com/xlive/web-room/v1/index/getIpInfo'),
    via('speed.cloudflare.com/meta'),
    via('ipinfo.io/json'),
    Promise.all([via(trace), via(trace), via(trace)]),
    via(dnsHost),
    direct(v6),
    proxy ? via(v6) : null,
  ])
  const domestic = ip(cn.data.data?.ip) || ip(cn.data.ip)
  const home = domestic || ip(bili.data.data?.addr)
  const city = domestic ? cn.data.data?.location : bili.data.data
  const homeDetail = Array.isArray(city)
    ? join(...city)
    : join(city?.country, city?.province, city?.city, city?.isp)
  const cf = meta.data,
    geo = info.data
  const sample = samples.find(
    (s) => s.code === 200 && ip(s.body.match(/^ip=(.+)$/m)?.[1]),
  )
  const address =
    ip(cf.clientIp) || ip(geo.ip) || ip(sample?.body.match(/^ip=(.+)$/m)?.[1])
  const cc =
    country(cf.clientIp === address && cf.country) ||
    country(geo.ip === address && geo.country) ||
    country(
      sample?.body.includes('ip=' + address + '\n') &&
        sample.body.match(/^loc=(.+)$/m)?.[1],
    )
  const location =
    join(
      cc,
      cf.clientIp === address
        ? join(cf.city, cf.asOrganization)
        : geo.ip === address
          ? join(geo.city, geo.org)
          : '',
    ) || '地区未知'
  const times = samples
    .filter(
      (s) =>
        s.code === 200 &&
        s.ms !== null &&
        s.body.match(/^ip=(.+)$/m)?.[1] === address,
    )
    .map((s) => s.ms!)
  const spread =
    times.length >= 2 ? Math.max(...times) - Math.min(...times) : null
  const badges: string[] = []
  if (spread !== null && spread > 100) badges.push('线路抖动')
  const split = !!home && !!address && home !== address
  if (home && address)
    badges.push(split ? '两地出口 IP 不同' : '两地出口 IP 相同')
  const routeText = !proxy && split && tunnel ? '疑似透明分流' : label
  const resolver = ip(dns.data.dns?.ip)
  const resolverCountry = dnsCountry(dns.data.dns)
  if (resolver && resolverCountry && cc)
    badges.push(resolverCountry === cc ? 'DNS 地区一致' : 'DNS 地区不同')
  const a = ip(v6a.data.ip, 6),
    b = ip(v6b?.data.ip, 6)
  const bypass = !!proxy && !!a && a === b && split
  if (bypass) badges.push('IPv6 可能绕过代理')
  const sources = address ? await lookup(address, proxy, request) : []
  const kinds = sources.map((s) => s.type).join(' ')
  const nature =
    /hosting|datacenter|data center/i.test(kinds) ||
    sources.some((s) => s.flags.includes('机房'))
      ? '机房'
      : /mobile|cellular/i.test(kinds)
        ? '移动网络'
        : /\bisp\b|residential/i.test(kinds)
          ? '疑似住宅宽带'
          : /business|commercial/i.test(kinds)
            ? '商业网络'
            : '用途未知'
  const report: Report = {
    at: Date.now(),
    ip: address,
    location,
    route: routeText,
    nature,
    network: [
      {
        name: '国内直连 IP',
        value: home || '未获取',
        detail: homeDetail || '未指定代理',
        ms: home ? (domestic ? cn : bili).ms : null,
      },
      {
        name: '海外出口 IP',
        value: address || '未获取',
        detail: join(
          location,
          spread === null ? '' : '· 耗时极差 ' + spread + ' ms',
        ),
        ms: address
          ? ((cf.clientIp === address
              ? meta
              : geo.ip === address
                ? info
                : sample
            )?.ms ?? null)
          : null,
      },
      {
        name: '局域网 IP',
        value: lan || '未获取',
        detail: '本机网卡 IPv4',
        ms: null,
      },
      {
        name: 'IPv6',
        value: b || a || '未检出',
        detail: !proxy
          ? '默认路由'
          : !b
            ? '代理路径未检出'
            : !a
              ? '仅代理可达'
              : a === b
                ? '两路地址相同'
                : '两路地址不同',
        ms: null,
      },
      {
        name: 'DNS 解析 IP',
        value: resolver || '未获取',
        detail: join(resolverCountry, dns.data.dns?.geo) || '地区未知',
        ms: null,
      },
      {
        name: '系统代理',
        value: routeText,
        detail:
          routeText !== label ? '出口不同且存在隧道网卡' : '国内探测不指定代理',
        ms: null,
      },
    ],
    services: await services,
    sources,
    score: null,
    grade: '',
    deductions: [],
    flags: [],
    badges,
    google: '',
  }
  return score(report)
}
