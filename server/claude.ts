import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawn, type ChildProcess } from 'node:child_process'
import config from '../config/claude.json' with { type: 'json' }
import { APP_DIR, ROOT } from './paths.ts'
import { profilePromptVars } from './config.ts'

export type Feature = keyof typeof config.models
export type Model = 'sonnet' | 'opus' | 'haiku'

export interface ClaudeCall {
  feature: Feature
  prompt: string
  system: string
  model: string
  session?: { id: string; resume: boolean }
  tools?: string[]
  addDirs?: string[]
  chrome?: boolean
}

/** O agente do Chrome lê páginas de terceiros (texto que pode tentar dar ordens a ele). Só recebe o que a
 * leitura precisa: abrir, ler, procurar, rolar e clicar (o Indeed e o Glassdoor abrem os detalhes por clique).
 * JavaScript, formulários e envio de arquivos ficam proibidos explicitamente. */
const CHROME = 'mcp__claude-in-chrome__'
export const CHROME_READ_TOOLS = ['tabs_context_mcp', 'tabs_create_mcp', 'tabs_close_mcp', 'navigate', 'read_page', 'get_page_text', 'find', 'computer'].map((t) => CHROME + t)
export const CHROME_BLOCKED_TOOLS = ['javascript_tool', 'form_input', 'file_upload', 'upload_image'].map((t) => CHROME + t)

export function buildArgs(c: ClaudeCall): string[] {
  const a = ['-p', c.prompt, '--output-format', 'json', '--model', c.model, '--system-prompt', c.system]
  if (c.chrome) {
    a.push('--chrome', '--tools', '', '--allowedTools', ...CHROME_READ_TOOLS, '--disallowedTools', ...CHROME_BLOCKED_TOOLS)
  } else {
    a.push('--strict-mcp-config', '--tools', (c.tools ?? []).join(','))
    if (c.tools?.length) a.push('--allowedTools', ...c.tools)
  }
  for (const d of c.addDirs ?? []) a.push('--add-dir', d)
  if (c.session) a.push(c.session.resume ? '--resume' : '--session-id', c.session.id)
  else a.push('--no-session-persistence')
  return a
}

export function parseOutput(stdout: string): { ok: boolean; text: string; sessionId?: string } {
  try {
    const j = JSON.parse(stdout.trim().split('\n').filter(Boolean).pop() ?? '')
    return { ok: !j.is_error, text: String(j.result ?? ''), sessionId: j.session_id }
  } catch {
    return { ok: false, text: stdout.slice(0, 2000) }
  }
}

export function modelFor(feature: Feature, override?: string): string {
  return override && ['sonnet', 'opus', 'haiku'].includes(override) ? override : config.models[feature]
}

export function loadPrompt(name: string, vars: Record<string, string> = {}): string {
  const read = (n: string) => readFileSync(join(APP_DIR, 'prompts', `${n}.md`), 'utf8')
  let s = read(name).replaceAll('{{base}}', read('_base'))
  for (const [k, v] of Object.entries({ ...profilePromptVars(), ...vars })) s = s.replaceAll(`{{${k}}}`, v)
  return s
}

const running = new Map<string, ChildProcess>()

/** Executa o Claude Code headless. `jobId` permite cancelar. */
export function runClaude(c: ClaudeCall, jobId?: string): Promise<{ ok: boolean; text: string; sessionId?: string; ms: number }> {
  return new Promise((resolve) => {
    const start = Date.now()
    const env = { ...process.env }
    // CLAUDE_CONFIG_DIR do usuário é respeitado; CLAUDECODE sai para o CLI não achar que está aninhado
    delete env.CLAUDECODE
    const child = spawn('claude', buildArgs(c), { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] })
    if (jobId) running.set(jobId, child)
    let out = ''
    let err = ''
    const secs = (config.timeoutSeconds as Record<string, number>)[c.feature] ?? config.timeoutSeconds.default
    const timer = setTimeout(() => child.kill('SIGTERM'), secs * 1000)
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    child.on('error', (e) => {
      err += String(e)
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      if (jobId) running.delete(jobId)
      const ms = Date.now() - start
      if (signal) return resolve({ ok: false, text: signal === 'SIGTERM' ? 'Cancelado ou tempo esgotado.' : `Interrompido (${signal}).`, ms })
      const r = parseOutput(out)
      if (!r.ok && !r.text) r.text = err.slice(0, 2000) || `claude saiu com código ${code}`
      if (!r.ok && /ENOENT/.test(err)) r.text = 'Não encontrei o comando `claude` no PATH. Rode o app a partir de um terminal onde o Claude Code funcione.'
      resolve({ ...r, ms })
    })
  })
}

export function cancelClaude(jobId: string): boolean {
  const c = running.get(jobId)
  if (!c) return false
  c.kill('SIGTERM')
  return true
}
