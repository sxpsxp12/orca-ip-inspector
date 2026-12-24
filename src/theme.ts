import { execFile } from 'node:child_process'
import { watchFile, unwatchFile } from 'node:fs'
import { readFile, realpath, stat } from 'node:fs/promises'
import { device } from './platform'
import { join, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

type Colors = Record<string, string>
export type Appearance = { mode: 'dark' | 'light' | 'system'; dark: Colors; light: Colors }
const root = device.profile
const indexPath = root + '/orca-profile-index.json'
const colorKeys = [
  '--background', '--card', '--popover', '--foreground', '--muted-foreground',
  '--primary', '--primary-foreground', '--border', '--accent', '--secondary',
  '--ring', '--sidebar', '--popover-foreground',
]

export function themeColors(tokens: Record<string, unknown>): Colors {
  const colors: Colors = {}
  for (const key of colorKeys) {
    const value = tokens[key]
    if (typeof value === 'string' && /^#(?:[a-f0-9]{3,4}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(value)) {
      colors[key] = value
    }
  }
  return colors
}

const safeName = /^[a-z0-9_-][a-z0-9_.-]*$/i

async function palette(id: unknown, mode: 'light' | 'dark'): Promise<Colors> {
  if (typeof id !== 'string' || !id.startsWith('plugin:')) return {}
  const parts = id.slice(7).split('/')
  if (parts.length !== 2 || !parts.every(name => safeName.test(name))) return {}
  const [plugin, name] = parts
  try {
    const folder = root + '/plugins/' + plugin
    const version = (await readFile(folder + '/current', 'utf8')).trim()
    if (!/^[a-f0-9]{64}$/i.test(version)) return {}
    const base = await realpath(join(folder, version))
    const manifest = JSON.parse(await readFile(base + '/orca-plugin.json', 'utf8'))
    const entry = manifest.contributes.themes.find((item: {id: string}) => item.id === name)
    if (!entry || typeof entry.path !== 'string') return {}
    const file = await realpath(base + '/' + entry.path)
    if (!file.startsWith(base + sep) || !file.endsWith('.json')) return {}
    const theme = JSON.parse(await readFile(file, 'utf8'))
    return theme.base === mode ? themeColors(theme.tokens) : {}
  } catch {
    return {}
  }
}

// Orca 1.4.321 exposes only a revision to workers. Query just the three
// appearance fields, without requesting the appearance:write capability.
const query = `SELECT json_array(json_extract(payload,'$.theme'),
  json_extract(payload,'$.pluginAppThemeLight'),json_extract(payload,'$.pluginAppThemeDark'))
  FROM profile_state_documents WHERE domain='settings'`

async function preferences(db: string): Promise<unknown[]> {
  // A checkpointed WAL database without sidecars needs immutable mode to
  // prevent SQLite from creating them. A live WAL requires ordinary mode=ro.
  const wal = await stat(db + '-wal').catch(() => null)
  const url = pathToFileURL(db)
  url.search = wal ? 'mode=ro' : 'mode=ro&immutable=1'
  if (!device.mac) {
    try {
      const { DatabaseSync } = await import('node:sqlite')
      const connection = new DatabaseSync(db, { readOnly: true })
      try {
        const row = connection.prepare(query).get()
        if (row) return JSON.parse(String(Object.values(row)[0]))
      } finally {
        connection.close()
      }
    } catch {
    // Bun and Node expose SQLite under different module names.
  }
  try {
    const { Database } = await import('bun:sqlite')
    const connection = new Database(db, { readonly: true })
    try {
      const row = connection.query(query).get()
      if (row) return JSON.parse(String(Object.values(row)[0]))
    } finally {
      connection.close()
    }
  } catch {
    // Fall back to a system sqlite3 executable when the runtime has no SQLite module.
    }
  }
  return new Promise((resolve, reject) => {
    execFile(device.mac ? '/usr/bin/sqlite3' : 'sqlite3', ['-batch', '-init', device.windows ? 'NUL' : '/dev/null', url.href, query],
      { windowsHide: true, timeout: 1500, maxBuffer: 4096, encoding: 'utf8' }, (error, output) => {
        if (error) return reject(error)
        try {
          resolve(JSON.parse(output))
        } catch (parseError) {
          reject(parseError)
        }
      })
  })
}

export function observeAppearance(send: (appearance: Appearance) => void) {
  let stopped = false
  let previous = ''
  let db = ''
  let running = false
  let queued = false
  const options = { persistent: false, interval: 1200 }

  function unwatchDatabase() {
    if (!db) return
    unwatchFile(db, refresh)
    unwatchFile(db + '-wal', refresh)
  }

  async function refresh() {
    if (stopped) return
    if (running) {
      queued = true
      return
    }
    running = true
    try {
      const { activeProfileId } = JSON.parse(await readFile(indexPath, 'utf8'))
      if (stopped || typeof activeProfileId !== 'string' || !safeName.test(activeProfileId)) return
      const path = root + '/profiles/' + activeProfileId + '/profile-state.db'
      if (db !== path) {
        unwatchDatabase()
        db = path
        watchFile(db, options, refresh)
        watchFile(db + '-wal', options, refresh)
      }
      const [setting, lightId, darkId] = await preferences(db)
      const key = JSON.stringify([setting, lightId, darkId])
      if (stopped || key === previous) return
      const mode = setting === 'dark' || setting === 'light' ? setting : 'system'
      const [light, dark] = await Promise.all([palette(lightId, 'light'), palette(darkId, 'dark')])
      if (stopped) return
      send({ mode, light, dark })
      previous = key
    } catch {
      // Keep the last theme across profile switches and transient database locks.
    } finally {
      running = false
      if (queued) {
        queued = false
        void refresh()
      }
    }
  }

  watchFile(indexPath, options, refresh)
  void refresh()
  return {
    refresh,
    stop() {
      stopped = true
      unwatchFile(indexPath, refresh)
      unwatchDatabase()
    },
  }
}
