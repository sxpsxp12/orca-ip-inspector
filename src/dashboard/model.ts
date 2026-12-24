export const networks = [
  ['国内直连 IP', 'pin'], ['海外出口 IP', 'globe'], ['局域网 IP', 'laptop'],
  ['IPv6', 'network'], ['DNS 解析 IP', 'server'], ['系统代理', 'route'],
] as const

export const sources = ['ipapi.is', 'IPinfo', 'proxycheck.io', 'Scamalytics']

export const groups = [
  { name: '海外常用', sites: [['google', 'Google'], ['youtube', 'YouTube'], ['github', 'GitHub'], ['cloudflare', 'Cloudflare']] },
  { name: '海外 AI', sites: [['antigravity', 'Antigravity'], ['codex', 'Codex'], ['claude', 'Claude'], ['grok', 'Grok']] },
] as const

// Labels match Report.deductions from risk.ts, including for cached reports.
export const scoreRules = [
  ['机房', 15, 'IP 被标记为机房'],
  ['代理或 VPN', 18, 'IP 被标记为代理或 VPN'],
  ['滥用或高风险', 35, 'Tor、滥用或风险源评分达到 75/100'],
  ['Google 地区不同', 7, 'Google 识区与出口归属地不同'],
  ['Google 验证', 8, 'Google 要求验证'],
  ['DNS 地区不同', 8, 'DNS 地区与出口归属地不同'],
  ['IPv6 路由', 12, 'IPv6 可能绕过代理'],
  ['响应偏慢', 5, '海外出口响应超过 300 ms'],
  ['线路抖动', 4, '同一出口有效样本的耗时极差超过 100 ms'],
  ['海外服务超时', 5, '至少一个海外服务超时'],
] as const

export const riskFlags = [
  ['代理', 'route'], ['VPN', 'lock'], ['Tor', 'eyeOff'], ['机房', 'server'], ['滥用', 'warning'],
] as const

// Worker address values are canonical literals. Mask address substrings in other
// report fields too, including compressed IPv6 and IPv4-embedded IPv6.
const addressPattern = /(?=[\da-f:.]*:[\da-f:.]*:)[\da-f:.]*:[\da-f:.]+|(?:\d{1,3}\.){3}\d{1,3}/gi

export function redact(text: string) {
  return text.replace(addressPattern, '••••')
}

export function isAddress(text: string) {
  return text !== '••••' && redact(text) === '••••'
}
