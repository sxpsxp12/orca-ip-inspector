const glyphs: Record<string, string> = {
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="m12 12 7-7m-1-2v3h3"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  eye: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
  eyeOff: '<path d="m3 3 18 18M8 7a11 11 0 0 1 4-1c6 0 10 6 10 6a17 17 0 0 1-3 3M6 8a19 19 0 0 0-4 4s4 6 10 6a11 11 0 0 0 4-1"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2 7m2-13v6h-6"/>',
  history: '<path d="M3 12a9 9 0 1 1 3 6m-3-2v-5h5m4-4v5l3 2"/>',
  pin: '<path d="M19 9c0 5-7 12-7 12S5 14 5 9a7 7 0 1 1 14 0Z"/><circle cx="12" cy="9" r="2.5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  laptop: '<rect x="5" y="4" width="14" height="12" rx="2"/><path d="m5 16-3 4h20l-3-4"/>',
  network: '<rect x="9" y="2" width="6" height="5" rx="1"/><rect x="2" y="16" width="6" height="5" rx="1"/><rect x="16" y="16" width="6" height="5" rx="1"/><path d="M12 7v4m7 5v-5H5v5"/>',
  server: '<rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.01M7 17.5h.01M11 6.5h6m-6 11h6"/>',
  route: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="19" r="3"/><path d="M15 5H7a3.5 3.5 0 0 0 0 7h10a3.5 3.5 0 0 1 0 7H9"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 4H6a2 2 0 0 0-2 2v10"/>',
  shield: '<path d="M12 2 4 6v5c0 5 4 9 8 11 4-2 8-6 8-11V6l-8-4Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  warning: '<path d="M12 3 2.5 20h19L12 3Zm0 6v4m0 3v.5"/>',
  activity: '<path d="M2 12h5l3-7 4 14 3-7h5"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
}

export function icon(name: string) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyphs[name] ?? ''}</svg>`
}

const brands: Record<string, string> = {
  google: '<path fill="#4285f4" d="M21.6 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.4a4.8 4.8 0 0 1-2 3v2.5h3.3c1.9-1.8 2.9-4.3 2.9-7.4Z"/><path fill="#34a853" d="M12 22c2.7 0 5-.9 6.7-2.4l-3.3-2.5c-.9.6-2 .9-3.4.9-2.6 0-4.8-1.8-5.6-4.1H3v2.6A10 10 0 0 0 12 22Z"/><path fill="#fbbc05" d="M6.4 13.9a6 6 0 0 1 0-3.8V7.5H3a10 10 0 0 0 0 9l3.4-2.6Z"/><path fill="#ea4335" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A9.6 9.6 0 0 0 12 2a10 10 0 0 0-9 5.5l3.4 2.6A6 6 0 0 1 12 6Z"/>',
  youtube: '<rect x="1" y="4.5" width="22" height="15" rx="4" fill="#ff003c"/><path d="m10 8.5 6 3.5-6 3.5Z" fill="#fff"/>',
  github: '<path fill="currentColor" d="M12 1a11 11 0 0 0-3.5 21.4c.55.1.75-.24.75-.53v-2c-3.06.66-3.71-1.3-3.71-1.3-.5-1.27-1.22-1.61-1.22-1.61-1-.68.08-.67.08-.67 1.11.08 1.7 1.14 1.7 1.14.98 1.69 2.59 1.2 3.22.92.1-.71.38-1.2.7-1.48-2.44-.28-5.01-1.22-5.01-5.44 0-1.2.43-2.18 1.13-2.95-.11-.28-.49-1.4.1-2.91 0 0 .93-.3 3.03 1.13a10.5 10.5 0 0 1 5.51 0c2.1-1.43 3.03-1.13 3.03-1.13.6 1.51.22 2.63.1 2.91.7.77 1.13 1.75 1.13 2.95 0 4.23-2.57 5.16-5.02 5.43.4.34.75 1.01.75 2.04v2.99c0 .3.2.64.76.53A11 11 0 0 0 12 1Z"/>',
  cloudflare: '<path fill="#ff8726" d="M2 17a3 3 0 0 1 2.7-3 4.2 4.2 0 0 1 3.8-3 5.8 5.8 0 0 1 11.3 2.1L18 17H2Z"/><path fill="#ffab52" d="M19 17l1.3-3.8a3.5 3.5 0 0 1 3.2 3.8H19Z"/>',
  antigravity: '<defs><linearGradient id="ag" x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#ff766c"/><stop offset=".25" stop-color="#ffba62"/><stop offset=".52" stop-color="#5dd9a7"/><stop offset=".8" stop-color="#50a4ff"/><stop offset="1" stop-color="#7578ff"/></linearGradient></defs><path fill="url(#ag)" d="M1 22c4-2 5-11 7-17 1.7-5 6.3-5 8 0 2 6 3 15 7 17-4 .5-7-3.5-9-8-1.3-3-2.7-3-4 0-2 4.5-5 8.5-9 8Z"/>',
  codex: '<g fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><path id="knot" d="M11.8 9.3V5.5l5.3-3a4.7 4.7 0 0 1 2.9 6.8l-4.8 2.8"/><use href="#knot" transform="rotate(60 12 12)"/><use href="#knot" transform="rotate(120 12 12)"/><use href="#knot" transform="rotate(180 12 12)"/><use href="#knot" transform="rotate(240 12 12)"/><use href="#knot" transform="rotate(300 12 12)"/></g>',
  claude: '<path stroke="#f18a6b" stroke-width="1.9" stroke-linecap="round" d="M12 2v20M2 12h20M5 5l14 14M5 19 19 5M8 3l8 18M3 16l18-8"/>',
  grok: '<path fill="currentColor" d="M22 2 10 12l4 1 8-11ZM2 22l12-10-4-1-8 11Z"/><path d="M6 17a8 8 0 0 1 11-11m1 1A8 8 0 0 1 7 18" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  qq: '<path fill="#53abff" d="M12 1.6c-4.2 0-6.6 3.5-6.5 8.5-1.2 1.6-2.8 5.9-1.7 7.2.5.5 1.1-.1 1.7-.8.6 1.6 1.3 2.4 2 3.1-1.6.6-2.3 1.3-1.7 2 .8.8 3.7.6 6.2.6s5.4.2 6.2-.6c.6-.7-.1-1.4-1.7-2 .7-.7 1.4-1.5 2-3.1.6.7 1.2 1.3 1.7.8 1.1-1.3-.5-5.6-1.7-7.2C18.6 5.1 16.2 1.6 12 1.6Z"/>',
  aliyun: '<path d="M8 6H5a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h3m8-12h3a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-3m-7-6h6" fill="none" stroke="#ff8a39" stroke-width="2.5" stroke-linecap="round"/>',
  bili: '<rect x="2.5" y="7" width="19" height="14" rx="4" fill="none" stroke="#f579a3" stroke-width="2"/><path d="m7 3 4 4m6-4-4 4m-5 6v2m8-2v2" fill="none" stroke="#f579a3" stroke-width="2" stroke-linecap="round"/>',
  kimi: '<path fill="currentColor" d="M2 3h4v8l9-8h5l-9.5 9L20 21h-5l-9-8v8H2Z"/><circle fill="#57b5ff" cx="22" cy="3" r="2"/>',
}

export function brand(name: string) {
  return `<svg class="brand" viewBox="0 0 24 24" aria-hidden="true">${brands[name] ?? ''}</svg>`
}
