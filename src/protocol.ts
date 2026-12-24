export type Service = {
  id: string
  name: string
  group: string
  status: string
  ms: number | null
  code: number
  region: string
  route: string
  level: 'ok' | 'warn' | 'bad'
}
export type Source = {
  name: string
  type: string
  verdict: string
  location: string
  flags: string[]
  available: boolean
}
export type Summary = {
  at: number
  score: number | null
  ip: string
  location: string
  nature: string
  route: string
}
export type Report = Summary & {
  grade: string
  deductions: string[]
  badges: string[]
  network: { name: string; value: string; detail: string; ms: number | null }[]
  sources: Source[]
  services: Service[]
  google: string
  flags: string[]
}
export type State = {
  report: Report | null
  history: Summary[]
  masked: boolean
}
declare module 'orca' {
  interface PluginRequests {
    'ip.get': { output: State }
    'ip.scan': { output: State }
    'ip.retest': { input: { id: string }; output: State }
    'ip.mask': { input: { masked: boolean }; output: State }
    'ip.clear': { output: State }
  }
}
