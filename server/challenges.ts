import { existsSync, readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { join, resolve, relative, isAbsolute, extname } from 'node:path'
import { CHALLENGES } from './paths.ts'
import type { Lang as AnyLang } from '../shared/types.ts'

/** Desafios continuam só em TS e Dart (fora do escopo da Leva 1). */
type Lang = Exclude<AnyLang, 'cs'>
import { exec } from './runner/exec.ts'

const ID_RE = /^\d{2}-[a-z0-9-]+$/
const EDITABLE = new Set(['.ts', '.dart', '.md', '.json', '.yaml'])
const LANG_DIRS: Record<Lang, string[]> = { ts: ['src', 'test'], dart: ['lib', 'test'] }

export interface ChallengeSummary { id: string; number: number; title: string; langs: Lang[]; hasReview: boolean }
export interface Challenge extends ChallengeSummary { readme: string; files: Partial<Record<Lang, string[]>>; review?: string }

function dirOf(id: string, root: string): string {
  if (!ID_RE.test(id)) throw new Error('id de desafio inválido')
  const d = join(root, id)
  if (!existsSync(d)) throw new Error('desafio não encontrado')
  return d
}

function safePath(id: string, rel: string, root: string): string {
  const base = dirOf(id, root)
  if (isAbsolute(rel)) throw new Error('caminho absoluto não permitido')
  const full = resolve(base, rel)
  const r = relative(base, full)
  if (r.startsWith('..') || isAbsolute(r) || r.split(/[\\/]/).includes('node_modules')) throw new Error('caminho fora do desafio')
  if (!EDITABLE.has(extname(full))) throw new Error('tipo de arquivo não permitido')
  return full
}

function titleOf(readme: string, id: string): string {
  const h = /^#\s+(.+)$/m.exec(readme)?.[1] ?? id
  return h.replace(/^Challenge\s*#?\d+\s*[—–-]\s*/i, '').trim()
}

function walk(dir: string, prefix: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith('.') || e.name === 'node_modules') return []
    const p = `${prefix}/${e.name}`
    return e.isDirectory() ? walk(join(dir, e.name), p) : [p]
  })
}

function summary(id: string, root: string): ChallengeSummary {
  const d = join(root, id)
  const readme = existsSync(join(d, 'README.md')) ? readFileSync(join(d, 'README.md'), 'utf8') : ''
  const langs = (['ts', 'dart'] as Lang[]).filter((l) => existsSync(join(d, l)))
  return { id, number: Number(id.slice(0, 2)), title: titleOf(readme, id), langs, hasReview: existsSync(join(d, 'REVIEW.md')) }
}

export function listChallenges(root = CHALLENGES): ChallengeSummary[] {
  if (!existsSync(root)) return []
  return readdirSync(root).filter((n) => ID_RE.test(n) && statSync(join(root, n)).isDirectory()).sort().map((id) => summary(id, root))
}

export function getChallenge(id: string, root = CHALLENGES): Challenge | undefined {
  if (!ID_RE.test(id) || !existsSync(join(root, id))) return undefined
  const s = summary(id, root)
  const d = join(root, id)
  const files: Challenge['files'] = {}
  for (const l of s.langs) {
    files[l] = LANG_DIRS[l].flatMap((sub) => walk(join(d, l, sub), `${l}/${sub}`)).filter((f) => EDITABLE.has(extname(f)))
  }
  const readme = existsSync(join(d, 'README.md')) ? readFileSync(join(d, 'README.md'), 'utf8') : ''
  const review = existsSync(join(d, 'REVIEW.md')) ? readFileSync(join(d, 'REVIEW.md'), 'utf8') : undefined
  return { ...s, readme, files, review }
}

export function answersPath(id: string, lang: Lang, root = CHALLENGES): string {
  const d = dirOf(id, root)
  return existsSync(join(d, lang, 'ANSWERS.md')) ? `${lang}/ANSWERS.md` : 'ANSWERS.md'
}

export function allAnswersPaths(id: string, root = CHALLENGES): string[] {
  const d = dirOf(id, root)
  return ['ANSWERS.md', 'ts/ANSWERS.md', 'dart/ANSWERS.md'].filter((p) => existsSync(join(d, p)))
}

export function readChallengeFile(id: string, rel: string, root = CHALLENGES): string {
  const p = safePath(id, rel, root)
  return existsSync(p) ? readFileSync(p, 'utf8') : ''
}

export function writeChallengeFile(id: string, rel: string, content: string, root = CHALLENGES): void {
  writeFileSync(safePath(id, rel, root), content)
}

export function challengeDir(id: string, root = CHALLENGES): string {
  return dirOf(id, root)
}

/** Roda a suíte nativa do desafio (vitest / dart test), instalando dependências se faltarem. */
export async function runChallengeTests(id: string, lang: Lang, root = CHALLENGES) {
  const d = join(dirOf(id, root), lang)
  if (!existsSync(d)) throw new Error('linguagem não disponível neste desafio')
  let setup = ''
  if (lang === 'ts') {
    if (!existsSync(join(d, 'node_modules'))) {
      const r = await exec('npm', ['install', '--no-audit', '--no-fund'], { cwd: d, timeoutMs: 180_000 })
      setup = r.stdout + r.stderr
    }
    const r = await exec('npx', ['vitest', 'run', '--color=false'], { cwd: d, timeoutMs: 120_000, env: { ...process.env, FORCE_COLOR: '0', CI: '1' } })
    return { ok: r.code === 0, output: (setup + r.stdout + r.stderr).trim(), timedOut: r.timedOut }
  }
  if (!existsSync(join(d, '.dart_tool'))) {
    const r = await exec('dart', ['pub', 'get'], { cwd: d, timeoutMs: 180_000 })
    setup = r.stdout + r.stderr
  }
  const r = await exec('dart', ['test', '--reporter', 'expanded', '--no-color'], { cwd: d, timeoutMs: 180_000 })
  return { ok: r.code === 0, output: (setup + r.stdout + r.stderr).trim(), timedOut: r.timedOut }
}
