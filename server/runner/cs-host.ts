// Ponte com o host C# (app/runner-cs): processo .NET de longa duração que compila com Roslyn em memória.
// Requisições são serializadas (uma por vez). Em timeout o processo é morto e recriado na próxima chamada.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { APP_DIR } from '../paths.ts'
import { exec } from './exec.ts'

const DIR = join(APP_DIR, 'runner-cs')
const DLL = join(DIR, 'bin', 'Release', 'net10.0', 'RunnerHost.dll')

export interface CsResponse {
  status: 'ok' | 'compile_error' | 'missing' | 'error' | 'timeout'
  stderr?: string
  stdout?: string
  cases?: { ok: boolean; actual?: unknown; error?: string; ms?: number }[]
  [k: string]: unknown
}

let proc: ChildProcessWithoutNullStreams | null = null
let ready: Promise<void> | null = null
let buffer = ''
let waiter: ((line: string) => void) | null = null
let queue: Promise<unknown> = Promise.resolve()
let building: Promise<void> | null = null

function needsBuild(): boolean {
  if (!existsSync(DLL)) return true
  const built = statSync(DLL).mtimeMs
  return readdirSync(DIR).some((f) => /\.(cs|csproj)$/.test(f) && statSync(join(DIR, f)).mtimeMs > built)
}

async function ensureBuilt() {
  if (!needsBuild()) return
  building ??= (async () => {
    const r = await exec('dotnet', ['build', '-c', 'Release', '-nologo', '-v', 'q'], { cwd: DIR, timeoutMs: 300_000 })
    if (r.code !== 0) throw new Error(`Falha ao compilar o host C#:\n${r.stdout}\n${r.stderr}`)
  })().finally(() => { building = null })
  await building
}

function kill() {
  proc?.kill('SIGKILL')
  proc = null
  ready = null
  buffer = ''
  waiter = null
}

function start(): Promise<void> {
  if (ready) return ready
  ready = (async () => {
    await ensureBuilt()
    const p = spawn('dotnet', [DLL], { cwd: DIR, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_TieredPGO: '1' } })
    proc = p
    p.stdout.setEncoding('utf8')
    p.stdout.on('data', (d: string) => {
      buffer += d
      let i
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, i)
        buffer = buffer.slice(i + 1)
        const w = waiter
        waiter = null
        w?.(line)
      }
    })
    p.stderr.on('data', () => {})
    p.on('exit', () => { if (proc === p) { proc = null; ready = null; const w = waiter; waiter = null; w?.('{"status":"error","stderr":"host C# encerrou inesperadamente"}') } })
    p.stdin.on('error', () => {})
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('host C# não respondeu ao iniciar')), 60_000)
      waiter = () => { clearTimeout(t); resolve() }
    })
  })()
  ready.catch(() => kill())
  return ready
}

/** Envia uma requisição ao host. Fila serial; timeout mata o host. */
export function csRequest(req: Record<string, unknown>, timeoutMs = 10_000): Promise<CsResponse> {
  const job = queue.then(async (): Promise<CsResponse> => {
    try {
      await start()
    } catch (e: any) {
      return { status: 'error', stderr: String(e?.message ?? e) }
    }
    return new Promise<CsResponse>((resolve) => {
      const t = setTimeout(() => { kill(); resolve({ status: 'timeout' }) }, timeoutMs)
      waiter = (line) => {
        clearTimeout(t)
        try { resolve(JSON.parse(line)) } catch { resolve({ status: 'error', stderr: line }) }
      }
      proc!.stdin.write(JSON.stringify(req) + '\n')
    })
  })
  queue = job.catch(() => {})
  return job
}

/** Aquece o host em segundo plano (chamado ao subir o servidor). */
export function warmCsHost() {
  void csRequest({ mode: 'ping' }, 120_000).catch(() => {})
}

export async function csAvailable(): Promise<boolean> {
  const r = await exec('dotnet', ['--list-sdks'], { timeoutMs: 10_000 })
  return r.code === 0 && /^10\./m.test(r.stdout)
}

export function stopCsHost() { kill() }
