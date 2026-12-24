export type Theme = {
  mode: 'light' | 'dark' | 'system'
  light?: Record<string, string>
  dark?: Record<string, string>
}

declare global {
  interface Window {
    applyOrcaTheme(theme: Theme): void
  }
}

const systemDark = window.matchMedia('(prefers-color-scheme: dark)')
const page = document.documentElement
let theme: Theme = { mode: 'system' }
let applied: string[] = []

function updatePalette() {
  const mode = theme.mode === 'system' ? (systemDark.matches ? 'dark' : 'light') : theme.mode
  page.dataset.theme = mode
  // Remove overrides omitted in the next palette.
  const palette = theme[mode] ?? {}
  for (const key of applied) page.style.removeProperty(key)
  applied = Object.keys(palette)
  for (const key of applied) page.style.setProperty(key, palette[key])
}

window.applyOrcaTheme = next => {
  theme = next
  updatePalette()
}
systemDark.addEventListener('change', () => {
  if (theme.mode === 'system') updatePalette()
})
updatePalette()
