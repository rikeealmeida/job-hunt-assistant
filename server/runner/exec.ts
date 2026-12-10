import { spawn } from 'node:child_process'

export interface ExecResult {
  code: number | null
  stdout: string
  stderr: string
  timedOut: boolean
  ms: number
}

const MAX_OUT = 1_000_000

export function exec(
  cmd: string,
  args: string[],
  opts: { cwd?: string; stdin?: string; timeoutMs?: number; env?: NodeJS.ProcessEnv; maxOut?: number } = {},
): Promise<ExecResult> {
  return new Promise((resolve) => {
    const start = Date.now()
    const child = spawn(cmd, args, { cwd: opts.cwd, env: opts.env ?? process.env, stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, opts.timeoutMs ?? 10_000)
    child.stdout.on('data', (d) => {
      if (stdout.length < (opts.maxOut ?? MAX_OUT)) stdout += d
    })
    child.stderr.on('data', (d) => {
      if (stderr.length < MAX_OUT) stderr += d
    })
    child.on('error', (e) => {
      stderr += String(e)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code, stdout, stderr, timedOut, ms: Date.now() - start })
    })
    child.stdin.on('error', () => {})
    child.stdin.end(opts.stdin ?? '')
  })
}
