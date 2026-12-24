import { get, ip } from './probe'
import type { Source, Report } from './protocol'
export const names = ['ipapi.is', 'IPinfo', 'proxycheck.io', 'Scamalytics']
export function parse(
  i: number,
  address: string,
  { data: d, code, body }: Awaited<ReturnType<typeof get>>,
): Source {
  const name = names[i],
    row = d[address] || {},
    p = d.privacy || {}
  const missing = {
    name,
    type: '—',
    verdict: code === 429 ? '限流' : code ? '无有效数据' : '不可达',
    flags: [],
    location: '',
    available: false,
  }
  if (code !== 200) return missing
  let type = '',
    location = '',
    risk: unknown,
    signals: unknown[] = []
  if (i === 0 && d.ip === address && !d.error) {
    type = d.company?.type || d.asn?.type
    location = [d.location?.country_code, d.location?.city]
      .filter(Boolean)
      .join(' · ')
    signals = [d.is_proxy, d.is_vpn, d.is_tor, d.is_datacenter, d.is_abuser]
  } else if (i === 1 && d.ip === address) {
    type = d.company?.type || d.asn?.type || d.org
    location = [d.country, d.city].filter(Boolean).join(' · ')
    signals = [p.proxy, p.vpn, p.tor, p.hosting]
  } else if (i === 2 && typeof row.proxy === 'string') {
    type = row.type
    location = [row.isocode, row.city].filter(Boolean).join(' · ')
    signals = [
      row.proxy === 'yes',
      /vpn/i.test(type),
      /tor/i.test(type),
      /hosting/i.test(type),
    ]
    risk = row.risk
  } else if (i === 3) {
    risk =
      body.match(/class=["']score["'][^>]*>\s*(\d{1,3})\s*</i)?.[1] ??
      body.match(/Fraud Score:\s*(\d+)/i)?.[1]
    if (risk === undefined || !body.includes(address)) return missing
  } else return missing
  const flags = ['代理', 'VPN', 'Tor', '机房', '滥用'].filter(
    (_, j) => signals[j] === true,
  )
  const valid =
    risk != null && /^\d{1,3}$/.test(String(risk)) && Number(risk) <= 100
  if (valid && Number(risk) >= 75) flags.push('高风险')
  const available = valid || signals.some((s) => typeof s === 'boolean')
  return {
    name,
    type: String(type || '—').slice(0, 55),
    location: location.slice(0, 65),
    flags,
    available,
    verdict:
      (flags.join(' / ') || (available ? '未标记' : '仅归属信息')) +
      (valid ? ' · ' + risk + '/100' : ''),
  }
}
const cooldown = new Map<number, number>()
export async function lookup(address: string, proxy: string, request = get) {
  const urls = [
    'api.ipapi.is?q=' + address,
    'ipinfo.io/' + address + '/json',
    'proxycheck.io/v2/' + address + '?vpn=1&asn=1&risk=1',
    'scamalytics.com/ip/' + address,
  ]
  return Promise.all(
    urls.map(async (url, i) => {
      const remaining = (cooldown.get(i) || 0) - Date.now()
      const empty = { code: 0, data: {}, body: '', timeout: false, ms: null }
      if (remaining > 0)
        return {
          ...parse(i, address, empty),
          verdict: '限流冷却 ' + Math.ceil(remaining / 1000) + ' 秒',
        }
      const response = ip(address)
        ? await request('https://' + url, proxy)
        : empty
      if (response.code === 429) cooldown.set(i, Date.now() + 60000)
      return parse(i, address, response)
    }),
  )
}
export function score(r: Report) {
  const n = r.sources.filter((s) => s.available).length
  const google = r.services.find((s) => s.id === 'google')
  r.google = google?.region || '未知'
  r.flags = [...new Set(r.sources.flatMap((s) => s.flags))]
  const cc = r.location.split(' ')[0]
  r.badges = r.badges.filter((x) => !x.startsWith('Google'))
  if (google?.region && cc.length === 2)
    r.badges.push(
      google.region === cc
        ? 'Google 地区一致'
        : 'Google 地区不同 · ' + google.region,
    )
  let value = 100
  r.deductions = []
  function deduct(reason: string, points: number) {
    value -= points
    r.deductions.push(reason + ' −' + points)
  }
  if (r.flags.includes('机房')) deduct('机房', 15)
  if (r.flags.some((x) => ['代理', 'VPN'].includes(x))) deduct('代理或 VPN', 18)
  if (r.flags.some((x) => ['Tor', '滥用', '高风险'].includes(x)))
    deduct('滥用或高风险', 35)
  if (r.badges.some((x) => x.startsWith('Google 地区不同')))
    deduct('Google 地区不同', 7)
  if (google?.status === '需要验证') deduct('Google 验证', 8)
  if (r.badges.includes('DNS 地区不同')) deduct('DNS 地区不同', 8)
  if (r.badges.includes('IPv6 可能绕过代理')) deduct('IPv6 路由', 12)
  if ((r.network[1]?.ms || 0) > 300) deduct('响应偏慢', 5)
  if (r.badges.includes('线路抖动')) deduct('线路抖动', 4)
  if (r.services.some((s) => s.group !== '国内常用' && s.status === '超时'))
    deduct('海外服务超时', 5)
  r.score = r.ip && n >= 2 ? Math.max(0, value) : null
  r.grade = !r.ip
    ? '未获取出口'
    : n < 2
      ? '风险数据不足'
      : value >= 85
        ? '出口质量良好'
        : value >= 65
          ? '出口质量一般'
          : '出口风险较高'
  return r
}
