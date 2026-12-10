// O que a pessoa precisa para usar a IA do app: o Claude Code instalado e logado (o app não tem chave
// própria; usa a conta dela) e, para os sites lidos no navegador, o Google Chrome com a extensão Claude in Chrome.
// A extensão não dá para conferir daqui: a tela só explica.
import { execFile } from 'node:child_process'

export type Exec = (cmd: string, args: string[]) => Promise<{ ok: boolean; stdout?: string }>

export interface Requirements {
  claude: { installed: boolean; version: string | null; loggedIn: boolean | null }
  chrome: { found: boolean }
}

export const execCommand: Exec = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { timeout: 10_000 }, (err, stdout) => resolve({ ok: !err, stdout: String(stdout ?? '') }))
})

export async function checkRequirements(exec: Exec, chromePath: () => string | null): Promise<Requirements> {
  const v = await exec('claude', ['--version'])
  const version = v.ok ? /\d+\.\d+\.\d+/.exec(v.stdout ?? '')?.[0] ?? null : null
  let loggedIn: boolean | null = null
  if (v.ok) {
    const a = await exec('claude', ['auth', 'status'])
    if (a.ok) {
      try { const j = JSON.parse(a.stdout ?? ''); if (typeof j.loggedIn === 'boolean') loggedIn = j.loggedIn } catch { /* formato desconhecido: fica null */ }
    }
  }
  return { claude: { installed: v.ok, version, loggedIn }, chrome: { found: !!chromePath() } }
}
