import type { DashboardBridge } from './bridge.ts'
import type { Report, Service, State, Summary } from '../protocol'
import { brand, icon } from './icons.ts'
import { mountScrollbar } from './scrollbar.ts'
import { groups, isAddress, networks, redact, riskFlags, scoreRules, sources } from './model.ts'

type Screen = {
  state: State
  task: string
  error: string
  notice: string
  riskOpen: boolean
  historyOpen: boolean
  scoreOpen: boolean
  confirming: boolean
}

const unknown = '未知'
const date = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
const html = (value: string) => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char] ?? char))
const text = (value: string | undefined, masked: boolean) =>
  html(masked ? redact(value || unknown) : value || unknown)
const ms = (value: number | null | undefined) =>
  value != null && Number.isFinite(value) && value >= 0 ? Math.round(value) : null
const disable = (condition: boolean) => condition ? ' disabled' : ''
const toggle = (opened: boolean) => `aria-expanded="${opened}"`
const time = (value: number) => Number.isFinite(value) ? date.format(value) : unknown

function scoreDetails(report: Report, masked: boolean) {
  const deductions = report.score == null ? [] : report.deductions
  return `<section id="score-details" class="score-details" aria-labelledby="score-details-title">
    <div class="score-summary">
      <h2 id="score-details-title">本次扣分</h2>
      ${report.score == null ? '<span class="muted">本次未出分</span>' : `<strong>${report.score}<span> / 100</span></strong>`}
      ${deductions.length ? `<ul>${deductions.map(item => {
        const match = /^(.*?)\s+[−-]\s*(\d+)$/.exec(item)
        return `<li><span>${text(match?.[1] ?? item, masked)}</span>${match ? `<strong>−${match[2]} 分</strong>` : ''}</li>`
      }).join('')}</ul>` : `<p class="muted">${report.score == null ? '出分条件见下方评分标准。' : '本次未触发扣分项。'}</p>`}
    </div>
    <div class="score-rules">
      <h3>评分标准</h3>
      <p>获取海外出口 IP，且至少 2 个数据源提供有效风险信息后出分。满分 100，命中的扣分项累加，最低 0 分。</p>
      <ul>${scoreRules.map(([reason, points, label]) => {
        const hit = deductions.includes(reason + ' −' + points) || deductions.includes(reason + ' -' + points)
        return `<li class="${hit ? 'score-hit' : ''}"><span>${label}${hit ? '<span class="sr-only">，本次命中</span>' : ''}</span><span>−${points}</span></li>`
      }).join('')}</ul>
      <p class="score-grades">85–100 良好 · 65–84 一般 · 0–64 风险较高</p>
    </div>
  </section>`
}

function hero(screen: Screen) {
  const { report, history, masked } = screen.state
  const scanning = screen.task === 'scan'
  const loading = screen.task === 'load'
  const score = !scanning && report?.score != null ? report.score : null
  const canShowScore = Boolean(report && !scanning)
  const available = canShowScore ? report?.sources.filter(item => item.available).length ?? 0 : 0
  const coverage = Math.min(100, 100 * available / sources.length)
  const gaugeLabel = score == null ? '暂无评分' : '评分 ' + score + ' 分'
  const gaugeDetail = canShowScore ? `，${available}/${sources.length} 个风险数据源可用，查看评分明细` : ''
  const tone = score == null ? 'neutral' : score >= 85 ? 'good' : score >= 65 ? 'warn' : 'bad'
  const previous = report && history.find(item => item.at < report.at)
  const delta = score != null && previous && previous.score != null ? score - previous.score : null
  const title = scanning ? '正在检测 IP…' : loading ? '正在读取记录…' : report?.grade || '检查网络出口'
  const sub = scanning ? '正在检查出口、风险数据和服务连通性。'
    : report ? '外环评分 · 内环风险源覆盖 · 点击查看明细'
      : '检查公网出口、DNS、IPv6、IP 风险和服务连通性。点击检测才会访问外部服务。'
  const scanLabel = scanning ? '检测中' : report ? '重新检测' : '开始检测'
  const retry = screen.error && !report && !scanning && !loading
  return `<section class="hero ${tone}" aria-labelledby="grade">
    <button type="button" class="gauge" data-action="score" ${toggle(screen.scoreOpen)}
      aria-controls="score-details" title="${gaugeLabel + gaugeDetail}" aria-label="${gaugeLabel + gaugeDetail}"${disable(!canShowScore)}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle class="track" cx="60" cy="60" r="52"/>
        <circle class="track coverage-track" cx="60" cy="60" r="42"/>
        ${score != null && score > 0 ? `<circle class="arc" cx="60" cy="60" r="52" pathLength="100" stroke-dasharray="${score} 100"/>` : ''}
        ${coverage > 0 ? `<circle class="arc coverage-arc" cx="60" cy="60" r="42" pathLength="100" stroke-dasharray="${coverage} 100"/>` : ''}
      </svg>
      <span class="gauge-value">${score ?? '—'}</span><span class="gauge-unit">/ 100</span>
    </button>
    <div class="hero-copy" aria-live="polite">
      <div class="grade-row"><h1 id="grade">${html(title)}</h1>
        ${delta != null && previous ? `<span class="delta ${delta < 0 ? 'warn' : 'good'}" title="上次检测于 ${html(time(previous.at))}">${icon('history')} 较上次 ${delta >= 0 ? '+' : ''}${delta} 分</span>` : ''}
      </div>
      <p>${html(sub)}</p>
      ${report?.badges.length ? `<div class="badges">${report.badges.map(badge => {
        const tone = /一致|出口 IP 相同/.test(badge) ? 'good' : /Google 地区不同|DNS 地区不同|抖动|绕过/.test(badge) ? 'warn' : ''
        return `<span class="${tone}">${tone ? icon(tone === 'good' ? 'check' : 'warning') : '<i class="dot"></i>'}${text(badge, masked)}</span>`
      }).join('')}</div>` : ''}
    </div>
    <div class="hero-actions">
      <button type="button" class="icon-button mask" data-action="mask" aria-label="${masked ? '显示 IP' : '隐藏 IP'}"
        title="${masked ? '显示 IP' : '隐藏 IP'}" aria-pressed="${masked}"${disable(Boolean(screen.task))}>${icon(masked ? 'eyeOff' : 'eye')}</button>
      <button type="button" class="primary" data-action="${retry ? 'load' : 'scan'}"${disable(Boolean(screen.task))}>
        ${icon('refresh')}${retry ? '重试读取' : scanLabel}
      </button>
    </div>
  </section>`
}

function networkGrid(report: Report | null, masked: boolean, scanning: boolean) {
  return `<section class="network-grid" aria-label="出口与路由">
    ${networks.map(([name, symbol]) => {
      const record = report?.network.find(item => item.name === name || (name === '系统代理' && item.name === '代理'))
      const latency = ms(record?.ms)
      const dns = name === 'DNS 解析 IP' ? report?.badges.find(item => item.startsWith('DNS 地区')) : ''
      const possibleTunnel = name === '系统代理' && record?.value === '疑似透明分流'
      const address = record?.value || ''
      const isIp = isAddress(address)
      const family = isIp ? (address.includes(':') ? 'mono' : 'mono ipv4') : ''
      const detail = text(record?.detail, masked)
      const value = text(record?.value, masked)
      const waiting = scanning && (!record || /^(未获取|未知)$/.test(record.value))
      return `<article class="network-cell">
        <div class="cell-head"><span>${icon(symbol)}${name}</span>
          ${latency != null ? `<strong class="mono ${latency > 300 ? 'warn' : 'good'}">${latency} ms</strong>`
          : dns ? `<strong class="${dns.endsWith('一致') ? 'good' : 'warn'}">${text(dns.replace('DNS ', ''), masked)}</strong>`
          : possibleTunnel ? '<strong class="warn">疑似 TUN</strong>' : ''}
        </div>
        ${waiting ? '<div class="skeleton" aria-label="检测中"></div><div class="skeleton short"></div>' :
        `<div class="cell-value ${family}"><span>${value}</span>
          ${isIp && !masked ? `<button type="button" class="icon-button copy" data-action="copy" data-id="${name}" title="复制 ${name}" aria-label="复制 ${name}">${icon('copy')}</button>` : ''}
        </div><p title="${detail}">${detail}</p>`}
      </article>`
    }).join('')}
  </section>`
}

function riskSection(report: Report | null, masked: boolean, open: boolean) {
  const available = report?.sources.filter(item => item.available).length ?? 0
  const flags = report?.flags ?? []
  const unmarked = available > 0 && flags.length === 0
  const highRisk = flags.includes('高风险')
  const fullLocation = report?.location
  const shortLocation = fullLocation?.split(/(?:[\s·,]+)?\bAS\d+\b/i, 1)[0].trim()
  const normalizedLocation = shortLocation?.replace(/^([A-Z]{2})(?:\s*·\s*|\s+)(?=\S)/, '$1 · ')
  const location = text(normalizedLocation || fullLocation, masked)
  const locationDetail = text(fullLocation, masked)
  const google = report?.google || unknown
  const offset = report?.badges.some(item => item.startsWith('Google 地区不同'))
  return `<section class="risk" aria-labelledby="risk-title">
    <div class="section-head">
      <h2 id="risk-title">${icon('shield')} IP 类型与风险标记</h2>
      <button type="button" data-action="risk" class="link-button disclosure" ${toggle(open)} aria-controls="risk-details">
        ${open ? '收起' : available + '/' + sources.length + ' 个数据源可用'}${icon('chevron')}
      </button>
    </div>
    <div class="risk-cols">
      <article><p>${icon('layers')}网络类型</p><strong class="${report?.nature.includes('住宅') ? 'good' : ''}">${text(report?.nature, masked)}</strong></article>
      <article class="risk-location"><p>${icon('pin')}注册地与定位</p>
        <strong title="${locationDetail}">${location}</strong>
        <span class="registration">注册地未知</span>
      </article>
      <article><p>${icon('globe')}Google 识区</p><strong class="${offset ? 'warn' : ''}">${text(google, masked)}${offset ? ' · 地区偏移' : ''}</strong></article>
    </div>
    <ul class="risk-flags" aria-label="风险标记">
      <li class="${unmarked ? 'good active' : highRisk ? 'warn active' : ''}">${icon(highRisk ? 'warning' : 'check')}${unmarked ? '未标记' : highRisk ? '高风险' : flags.length ? '已标记' : '风险未知'}</li>
      ${riskFlags.map(([label, symbol]) => {
        const marked = flags.includes(label)
        return `<li class="${marked ? 'warn active' : ''}">${icon(symbol)}${label}${marked ? '<span class="sr-only">，已标记</span>' : ''}</li>`
      }).join('')}
    </ul>
    ${open ? `<table id="risk-details" class="risk-table"><thead><tr><th scope="col">数据源</th><th scope="col">类型</th><th scope="col">判定</th><th scope="col">归属</th></tr></thead>
      <tbody>${sources.map(name => {
        const item = report?.sources.find(source => source.name === name)
        const tone = item?.flags.length ? 'bad' : item?.available ? 'good' : item ? 'warn' : ''
        return `<tr><th scope="row" class="mono">${name}</th><td>${text(item?.type === '—' ? undefined : item?.type, masked)}</td>
          <td class="${tone}">${text(item?.verdict, masked)}</td><td>${text(item?.location, masked)}</td></tr>`
      }).join('')}</tbody></table>` : ''}
  </section>`
}

function serviceCard(id: string, name: string, item: Service | undefined, screen: Screen) {
  const elapsed = ms(item?.ms)
  const pending = screen.task === id
  const tone = item?.level === 'bad' ? 'bad' : item?.level === 'warn' || (elapsed != null && elapsed > 300) ? 'warn' : item ? 'ok' : 'neutral'
  const redirected = item?.status === '重定向'
  const showTime = !pending && elapsed != null && (item?.status === '正常' || redirected)
  const headline = pending || (!item && screen.task === 'scan') ? '检测中…'
    : showTime ? elapsed + ' ms' : item?.status || unknown
  const { masked } = screen.state
  const details = [`重测 ${name}`, item?.status || unknown, elapsed == null ? '' : elapsed + ' ms',
    redirected && item.code >= 300 && item.code < 400 && 'HTTP ' + item.code,
    redirected && '仅检测首次响应，未继续跳转',
    item?.region && '地区 ' + item.region, item?.route && '路径 ' + item.route].filter(Boolean).join(' · ')
  return `<button type="button" class="service-card ${tone}" data-action="retest" data-id="${id}"
      aria-label="${text(details, masked)}" title="${text(details, masked)}"${disable(Boolean(screen.task) || !item)}>
    ${brand(id)}
    <span class="service-content"><span class="service-top"><strong>${name}</strong>
      ${item?.region ? `<small class="pill region">地区 ${text(item.region, masked)}</small>` : ''}</span>
      <span class="service-bottom"><span class="service-status">${showTime ? `<span class="mono">${headline}</span>` : text(headline, masked)}${showTime && redirected ? ' · 重定向' : ''}</span>
      ${item ? `<small class="pill">${text(item.route, masked)}</small>` : ''}</span>
    </span>
    ${elapsed != null && !pending && tone !== 'bad' ? `<span class="latency-bar" style="--latency:${Math.max(14, Math.min(100, 100 * elapsed / 500))}%"></span>` : ''}
  </button>`
}

function services(screen: Screen) {
  const cached = screen.state.report?.services ?? []
  const visible = groups.map(group => ({
    name: group.name,
    sites: group.sites.map(([id, name]) => ({ id, name, item: cached.find(service => service.id === id) })),
  }))
  const items = visible.flatMap(group => group.sites.flatMap(({ item }) => item ? [item] : []))
  const bad = items.filter(item => item.level === 'bad').length
  const warn = items.filter(item => item.level === 'warn' || (item.level === 'ok' && (ms(item.ms) ?? 0) > 300)).length
  const scanning = screen.task === 'scan'
  const testing = visible.some(group => group.sites.some(({ id }) => id === screen.task))
  const count = [bad ? bad + ' 项未通过' : '', warn ? warn + ' 项需留意' : ''].filter(Boolean).join(' · ')
  return `<section class="services" aria-labelledby="services-title">
    <div class="section-head wrap">
      <div class="services-title"><h2 id="services-title">${icon('activity')} 服务连通性</h2><p>点击服务可单独重测</p></div>
      <span role="status" class="${scanning || testing ? 'muted' : bad ? 'bad' : warn ? 'warn' : ''}">${scanning ? '检测中…' : testing ? '正在重测…' : count}</span>
    </div>
    ${visible.map(group => `<div class="service-group"><h3>${group.name}</h3><div class="service-grid">
      ${group.sites.map(({ id, name, item }) => serviceCard(id, name, item, screen)).join('')}
    </div></div>`).join('')}
  </section>`
}

function historyRow(item: Summary, masked: boolean) {
  return `<li><time>${html(time(item.at))}</time><strong>${item.score ?? '无评分'}${item.score == null ? '' : ' 分'}</strong>
    <span class="mono">${text(item.ip, masked)}</span><span>${text([item.location, item.nature, item.route].filter(Boolean).join(' · '), masked)}</span></li>`
}

function history(screen: Screen) {
  const { history, masked } = screen.state
  const disabled = disable(Boolean(screen.task))
  return `<footer class="history">
    <div class="history-head">
      <button type="button" data-action="history" class="disclosure" ${toggle(screen.historyOpen)} aria-controls="history-details">历史对比 · ${history.length}${icon('chevron')}</button>
      <button type="button" class="icon-button close" data-action="close" aria-label="关闭 IP 检测" title="关闭（Esc）">${icon('close')}</button>
    </div>
    ${screen.historyOpen ? `<div id="history-details">${history.length ? `<ul>${history.map(item => historyRow(item, masked)).join('')}</ul>
      <div class="history-actions">${screen.confirming
        ? `<span>清空检测报告和历史记录？</span><button data-action="cancel" type="button">取消</button><button class="bad" data-action="clear" type="button"${disabled}>确认清空</button>`
        : `<button data-action="confirm" type="button"${disabled}>清空记录</button>`}</div>` : '<p>暂无检测记录</p>'}</div>` : ''}
  </footer>`
}

function renderContent(screen: Screen) {
  const { masked, report } = screen.state
  const scan = screen.task === 'scan'
  return `${hero(screen)}
  ${screen.scoreOpen && report && !scan ? scoreDetails(report, masked) : ''}
  ${screen.error ? `<p class="error" role="alert">${html(screen.error)}</p>` : ''}
  ${screen.notice ? `<p class="notice" role="status">${html(screen.notice)}</p>` : ''}
  ${report || scan ? networkGrid(report, masked, scan) + riskSection(report, masked, screen.riskOpen) + services(screen) : ''}
  ${history(screen)}`
}

export function mountDashboard(root: HTMLElement, bridge: DashboardBridge) {
  const screen: Screen = {
    state: { masked: true, report: null, history: [] }, task: '', error: '', notice: '',
    riskOpen: false, historyOpen: false, scoreOpen: false, confirming: false,
  }
  let focus: { action: string; id?: string } | undefined
  root.innerHTML = `<div class="scroll-shell">
      <div class="dashboard-scroll" role="region" aria-label="IP 检测报告">
        <div class="dashboard-content"></div>
      </div>
      <div class="scroll-rail" aria-hidden="true" hidden><div class="scroll-thumb"></div></div>
    </div>`
  const viewport = root.querySelector<HTMLElement>('.dashboard-scroll')!
  const content = root.querySelector<HTMLElement>('.dashboard-content')!
  const rail = root.querySelector<HTMLElement>('.scroll-rail')!
  const thumb = root.querySelector<HTMLElement>('.scroll-thumb')!
  mountScrollbar(viewport, content, rail, thumb)
  let disposed = false
  let visible = !window.ipPrewarm
  let session = 0
  let refreshQueued = false
  let preferredHeight = 0
  function measure() {
    if (!visible && screen.task === 'load') return
    const height = Math.ceil(content.getBoundingClientRect().height)
    if (height <= 0 || height === preferredHeight) return
    preferredHeight = height
    void bridge.resize(height).catch(() => {})
  }
  const sizeObserver = new ResizeObserver(measure)
  sizeObserver.observe(content)

  function paint() {
    if (disposed) return
    content.innerHTML = renderContent(screen)
    if (window.ipPrewarm) measure()
    if (!visible || !focus) return
    Array.from(root.querySelectorAll<HTMLButtonElement>('button[data-action]'))
      .find(button => button.dataset.action === focus?.action && button.dataset.id === focus?.id && !button.disabled)
      ?.focus({ preventScroll: true })
  }

  async function run(task: string, failure: string, request: () => Promise<State>) {
    if (screen.task) return
    const started = session
    screen.task = task
    screen.error = ''
    screen.notice = ''
    paint()
    try {
      const state = await request()
      if (disposed) return
      screen.state = visible && started === session ? state : { ...state, masked: true }
      screen.confirming = false
    } catch {
      if (visible && started === session) screen.error = failure
    } finally {
      screen.task = ''
      if (refreshQueued) refresh()
      else paint()
    }
  }

  function load() {
    void run('load', '读取检测记录失败，请重试。', () => bridge.request('ip.get'))
  }

  // Keep a single worker request in flight, even across hide/show during a scan.
  function refresh() {
    refreshQueued = Boolean(screen.task)
    if (!refreshQueued) void run('refresh', '读取检测记录失败，请重试。', () => bridge.request('ip.get'))
  }

  if (window.ipPrewarm) {
    window.addEventListener('ip-hide', () => {
      visible = false
      session++
      refreshQueued = false
      focus = undefined
      screen.state.masked = true
      screen.scoreOpen = screen.riskOpen = screen.historyOpen = screen.confirming = false
      screen.notice = screen.error = ''
      window.getSelection()?.removeAllRanges()
      viewport.scrollTop = 0
      paint()
    })
    window.addEventListener('ip-show', () => {
      visible = true
      session++
      refresh()
    })
  }

  async function copy(id: string) {
    const started = session
    const entry = screen.state.report?.network.find(item => item.name === id)
    if (screen.task || screen.state.masked !== false || !entry || !isAddress(entry.value)) return
    try {
      await bridge.copy(id, entry.value)
      if (started !== session) return
      screen.notice = '已复制 ' + id
    } catch {
      if (started !== session) return
      screen.notice = '宿主未允许写入剪贴板，可按系统复制快捷键复制选中的地址。'
      paint()
      const value = Array.from(root.querySelectorAll<HTMLElement>('.copy'))
        .find(button => button.dataset.id === id)?.previousElementSibling
      const selection = window.getSelection()
      if (value && selection && !screen.state.masked) {
        const range = document.createRange()
        range.selectNodeContents(value)
        selection.removeAllRanges()
        selection.addRange(range)
      }
      return
    }
    paint()
  }

  root.addEventListener('click', event => {
    if (!visible || !(event.target instanceof Element)) return
    const button = event.target.closest<HTMLButtonElement>('button[data-action]')
    if (!button || button.disabled) return
    const { action, id } = button.dataset
    if (!action) return
    focus = { action, id }
    switch (action) {
      case 'close': void bridge.close(); return
      case 'risk': screen.riskOpen = !screen.riskOpen; break
      case 'history': screen.historyOpen = !screen.historyOpen; screen.confirming = false; break
      case 'score': screen.scoreOpen = !screen.scoreOpen; break
      case 'confirm': screen.confirming = true; focus = { action: 'cancel' }; break
      case 'cancel': screen.confirming = false; focus = { action: 'confirm' }; break
      case 'copy': if (id) void copy(id); return
      case 'load': focus = { action: 'scan' }; load(); return
      case 'mask': void run('mask', '更新遮罩失败，请重试。', () => bridge.request('ip.mask', { masked: !screen.state.masked })); return
      case 'scan': void run('scan', '检测失败，请稍后重试。', () => bridge.request('ip.scan')); return
      case 'clear': focus = { action: 'history' }; void run('clear', '清空记录失败，请重试。', () => bridge.request('ip.clear')); return
      case 'retest': if (id) void run(id, '服务重测失败，请稍后重试。', () => bridge.request('ip.retest', { id })); return
    }
    paint()
  })

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault()
      void bridge.close()
    }
  }
  document.addEventListener('keydown', onKeyDown)
  load()

  return () => {
    disposed = true
    visible = false
    session++
    screen.state = { masked: true, report: null, history: [] }
    sizeObserver.disconnect()
    document.removeEventListener('keydown', onKeyDown)
    window.getSelection()?.removeAllRanges()
    content.replaceChildren()
  }
}
