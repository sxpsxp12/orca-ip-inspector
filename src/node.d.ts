declare module 'node:child_process' {
  export function spawn(
    file: string,
    args: string[],
    options: { stdio: ['pipe', 'pipe', 'ignore'] },
  ): {
    stdin: {
      writable: boolean
      write(data: string): boolean
      end(data: string): void
      on(event: 'error', callback: () => void): void
    }
    stdout: {
      setEncoding(encoding: 'utf8'): void
      on(event: 'data', callback: (text: string) => void): void
    }
    once(event: 'close' | 'error', callback: () => void): void
    kill(): boolean
  }
  export function execFile(
    file: string,
    args: string[],
    options: { timeout: number; windowsHide?: boolean; maxBuffer: number; encoding: 'utf8' },
    callback: (
      error: { code?: number | string } | null,
      stdout: string,
    ) => void,
  ): void
}
declare module 'node:url' {
  export function fileURLToPath(url: URL): string
  export function pathToFileURL(path: string): URL
}
declare module 'node:fs' {
  export function existsSync(path: string): boolean
  export function watchFile(path: string, options: { interval: number; persistent: boolean }, callback: () => void): void
  export function unwatchFile(path: string, callback: () => void): void
}
declare module 'node:fs/promises' {
  export function readFile(path: string, encoding: 'utf8'): Promise<string>
  export function realpath(path: string): Promise<string>
  export function stat(path: string): Promise<{ size: number }>
}
declare module 'node:os' {
  export function homedir(): string
  export function networkInterfaces(): Record<
    string,
    { internal: boolean; family: string; address: string }[] | undefined
  >
}
declare module 'node:net' {
  export function isIP(input: string): number
}

declare module 'node:process' {
  export const env: Record<string, string | undefined>
}
declare module 'node:os' {
  export function platform(): string
}
declare module 'node:path' {
  type Paths = { join(...parts: string[]): string }
  export const win32: Paths
  export const posix: Paths
  export const sep: string
  export function join(...parts: string[]): string
}
declare module 'node:crypto' {
  export function randomBytes(size: number): { toString(format: 'hex'): string }
}
declare module 'node:fs/promises' {
  export function readFile(file: URL, encoding: 'utf8'): Promise<string>
}
declare module 'node:child_process' {
  export function spawn(file: string, args: string[], options: { stdio: 'ignore'; windowsHide: boolean }): {
    once(event: 'error', callback: (error: Error) => void): void
    once(event: 'spawn', callback: () => void): void
    unref(): void
  }
}
declare module 'node:http' {
  export interface IncomingMessage extends AsyncIterable<Uint8Array> {
    method?: string
    url?: string
    headers: Record<string, string | undefined>
  }
  export interface ServerResponse {
    setHeader(key: string, value: string): void
    statusCode: number
    end(body?: string): void
  }
  export function createServer(fn: (req: IncomingMessage, res: ServerResponse) => void): {
    listen(port: number, host: string, fn: () => void): void
    once(event: 'error', callback: (error: Error) => void): void
    address(): { port: number } | string | null
    close(): void
  }
}
declare module 'node:sqlite' {
  export class DatabaseSync {
    constructor(file: string, options: {readOnly: boolean})
    prepare(sql: string): { get(): Record<string, unknown> | undefined }
    close(): void
  }
}
declare module 'bun:sqlite' {
  export class Database {
    constructor(file: string, options: { readonly: boolean })
    query(sql: string): { get(): Record<string, unknown> | undefined }
    close(): void
  }
}
