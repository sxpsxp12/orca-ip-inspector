(() => {
const appearance = new URLSearchParams(location.search).get('theme');
if (appearance === 'light' || appearance === 'dark') {
  document.addEventListener('DOMContentLoaded', () => window.applyOrcaTheme({ mode: appearance }));
}
const mode = new URLSearchParams(location.search).get('mode');
const slowExit = mode === 'score-95';
const perfect = mode === 'perfect';
const insufficient = mode === 'insufficient';
const at = Date.UTC(2026, 11, 24, 9, 50);
const sample = {
  at, score: insufficient ? null : perfect ? 100 : slowExit ? 95 : 93, ip: '203.0.113.28', location: mode === 'dotted'
    ? 'CN · Shanghai · AS64496 263 Example Global Communications Limited'
    : 'CN Shanghai AS64496 263 Example Global Communications Limited',
  nature: '疑似住宅宽带', route: '疑似透明分流',
};
const report = {
  ...sample, grade: insufficient ? '风险数据不足' : '出口质量良好',
  deductions: perfect ? [] : slowExit ? ['响应偏慢 −5'] : ['Google 地区不同 −7'],
  badges: ['DNS 地区一致', ...(slowExit || perfect ? [] : ['Google 地区不同 · JP']), '两地出口 IP 不同'],
  flags: [], google: slowExit ? '未知' : perfect ? 'CN' : 'JP',
  network: [
    { name: '国内直连 IP', value: '192.0.2.62', detail: 'CN · 北京 · 测试网络', ms: 87 },
    { name: '海外出口 IP', value: sample.ip, detail: sample.location, ms: slowExit ? 391 : 72 },
    { name: '局域网 IP', value: mode === 'ipv4-max' ? '192.168.100.100' : '198.51.100.23', detail: '本机网卡 IPv4', ms: null },
    { name: 'IPv6', value: '未检出', detail: '默认路由', ms: null },
    { name: 'DNS 解析 IP', value: '192.0.2.53', detail: 'CN · 北京 · 测试解析器', ms: null },
    { name: '系统代理', value: sample.route, detail: '出口不同且存在隧道网卡', ms: null },
  ],
  sources: [
    { name: 'ipapi.is', type: '—', verdict: '不可达', location: '', flags: [], available: false },
    { name: 'IPinfo', type: '住宅', verdict: '未标记', location: 'CN · Shanghai', flags: [], available: true },
    { name: 'proxycheck.io', type: '商宽', verdict: '未标记 · 0/100', location: 'CN · Shanghai', flags: [], available: true },
    { name: 'Scamalytics', type: '—', verdict: '限流冷却 42 秒', location: '', flags: [], available: false },
  ],
  services: [
    ['google', 'Google', 62, '正常', slowExit ? '' : perfect ? 'CN' : 'JP'],
    ['youtube', 'YouTube', 69, '正常', 'US'],
    ['github', 'GitHub', 89, '正常'],
    ['cloudflare', 'Cloudflare', 73, '正常'],
    ['antigravity', 'Antigravity', 82, '正常'],
    ['codex', 'Codex', 77, '403 受限'],
    ['claude', 'Claude', 83, '地区受限'],
    ['grok', 'Grok', 228, '可达·需要登录账号并完成身份验证'],
    ['qq', '腾讯', 26, '403 受限'],
    ['aliyun', '阿里', 36, '正常'],
    ['bili', 'B 站', 59, '正常'],
    ['kimi', 'Kimi', 328, '可达·需认证'],
  ].map(([id, name, ms, status, region], i) => ({
    id, name, ms, status, region: region || '', level: [5, 6, 8].includes(i) ? 'bad' : 'ok',
    group: ['海外常用', '海外 AI', '国内常用'][Math.floor(i / 4)],
    route: i < 8 ? '代理' : '默认', code: [5, 6, 8].includes(i) ? 403 : status === '正常' ? 200 : 401,
  })),
};
if (mode === 'redirect' || mode === 'redirect-no-time') {
  Object.assign(report.services[0], {
    status: '重定向', code: 302, ms: mode === 'redirect' ? 428 : null, level: 'warn', region: '',
  });
  report.google = '未知';
  report.badges = ['DNS 地区一致', '两地出口 IP 不同'];
  report.deductions = [];
  report.score = 100;
}
if (mode === 'scanning') report.network.splice(4, 1);
if (insufficient) report.sources[2].available = false;

let state = {
  report: mode === 'empty' ? null : report,
  masked: mode === 'masked',
  history: mode === 'empty' ? [] : Array.from({ length: 4 }, (_, i) => ({
    ...sample, at: at - i * 3200000, score: i ? 92 : report.score,
  })),
};
window.webkit = { messageHandlers: { ipPopover: { postMessage: async ({ action, method, input, height }) => {
  if (action === 'close') {
    document.querySelector('#dashboard').innerHTML = '<p style="padding:24px">预览已关闭。刷新页面可重新打开。</p>';
    return null;
  }
  if (action === 'copy') return null;
  if (action === 'layout') {
    document.documentElement.dataset.preferredHeight = String(height);
    return null;
  }
  if (method === 'ip.get' && mode === 'loading') await new Promise(() => {});
  if (method === 'ip.get' && mode === 'error') throw Error('模拟读取失败');
  if (method === 'ip.scan') {
    await new Promise(resolve => setTimeout(resolve, 1300));
    state = { ...state, report, history: state.history.length ? state.history : [sample] };
  }
  if (method === 'ip.mask') state = { ...state, masked: input.masked };
  if (method === 'ip.clear') state = { ...state, report: null, history: [] };
  if (method === 'ip.retest' && state.report) {
    await new Promise(resolve => setTimeout(resolve, 650));
    const services = state.report.services.map(item => item.id === input.id
      ? { ...item, status: '正常', ms: 33, code: 200, level: 'ok' }
      : item);
    state = { ...state, report: { ...state.report, services } };
  }
  return structuredClone(state);
} } } };
})();
