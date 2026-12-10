// Valida todo o conteúdo em content/. Uso: pnpm validate [filtro]
// filtro: prefixo como "problems/two-sum", "patterns", "recognition", "system-design", "behavioral", "complexity"
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CONTENT } from '../server/paths.ts'
import { PATTERN_IDS, PHRASE_MOMENTS, PLAN_ASK, PLAN_COMPLEXITY, PLAN_INPUT, forbiddenHits, type PatternId } from '../shared/content.ts'
import type { Problem } from '../shared/types.ts'
import { parseType } from '../server/runner/signature.ts'
import { runProblem } from '../server/runner/index.ts'
import { stopCsHost } from '../server/runner/cs-host.ts'
import { parseFrontmatter } from '../server/content.ts'
import { validateRural } from '../server/jobs/rural.ts'

const filter = process.argv[2] ?? ''
const errors: string[] = []
const warn: string[] = []
const want = (area: string) => !filter || filter.startsWith(area) || area.startsWith(filter)
const err = (where: string, msg: string) => errors.push(`✗ ${where}: ${msg}`)

function readJson(path: string): any {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (e: any) {
    err(path.replace(CONTENT + '/', ''), `JSON inválido: ${e.message}`)
    return undefined
  }
}
const isStr = (v: unknown) => typeof v === 'string' && v.trim().length > 0
const isPattern = (v: unknown) => (PATTERN_IDS as readonly string[]).includes(v as string)

// ---------- patterns ----------
if (want('patterns')) {
  const dir = join(CONTENT, 'patterns')
  const ids = existsSync(dir) ? readdirSync(dir).filter((d) => !d.startsWith('.')) : []
  for (const id of ids) {
    const w = `patterns/${id}`
    if (!filter.startsWith('patterns/') || filter === w || w.startsWith(filter)) {
      const m = readJson(join(dir, id, 'meta.json'))
      if (!m) continue
      if (m.id !== id || !isPattern(id)) err(w, 'id inválido ou diferente da pasta')
      for (const k of ['title', 'summary', 'bigO', 'bigOWhy']) if (!isStr(m[k])) err(w, `campo ${k} faltando`)
      if (typeof m.order !== 'number') err(w, 'order faltando')
      if (!Array.isArray(m.clues) || m.clues.length < 3) err(w, 'clues: mínimo 3')
      if (!isStr(m.template?.ts) || !isStr(m.template?.dart) || !isStr(m.template?.cs)) err(w, 'template.ts/dart/cs faltando')
      if (!Array.isArray(m.quiz) || m.quiz.length !== 3) err(w, 'quiz: exatamente 3')
      else m.quiz.forEach((q: any, i: number) => {
        if (!isStr(q.q) || !Array.isArray(q.options) || q.options.length < 2 || typeof q.answer !== 'number' || q.answer < 0 || q.answer >= q.options.length || !isStr(q.why)) err(w, `quiz[${i}] inválido`)
      })
      if (m.trace) {
        const t = m.trace
        if (!Array.isArray(t.array) || !Array.isArray(t.steps) || !t.steps.length) err(w, 'trace inválido')
        else t.steps.forEach((s: any, i: number) => {
          if (!isStr(s.note)) err(w, `trace.steps[${i}].note faltando`)
          for (const v of Object.values(s.pointers ?? {})) if (typeof v !== 'number' || v < -1 || v > t.array.length) err(w, `trace.steps[${i}] ponteiro fora do array`)
        })
      }
      const lp = join(dir, id, 'lesson.md')
      if (!existsSync(lp)) err(w, 'lesson.md faltando')
      else if (readFileSync(lp, 'utf8').split(/\s+/).length < 250) warn.push(`! ${w}: lesson.md curta`)
    }
  }
}

// ---------- recognition ----------
if (want('recognition')) {
  const dir = join(CONTENT, 'recognition')
  const seen = new Set<string>()
  const per: Record<string, number> = {}
  for (const f of existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : []) {
    const arr = readJson(join(dir, f))
    if (!Array.isArray(arr)) { err(`recognition/${f}`, 'deve ser array'); continue }
    arr.forEach((it: any, i: number) => {
      const w = `recognition/${f}[${i}]`
      if (!isStr(it.id) || seen.has(it.id)) err(w, `id vazio ou duplicado (${it.id})`)
      seen.add(it.id)
      if (!isPattern(it.pattern)) err(w, `pattern inválido: ${it.pattern}`)
      if (!isStr(it.prompt) || !isStr(it.clue)) err(w, 'prompt/clue faltando')
      per[it.pattern] = (per[it.pattern] ?? 0) + 1
    })
  }
  for (const p of PATTERN_IDS) if ((per[p] ?? 0) < 10) warn.push(`! recognition: ${p} tem ${per[p] ?? 0} itens (meta ≥ 10)`)
}

// ---------- complexity ----------
if (want('complexity')) {
  const p = join(CONTENT, 'complexity.json')
  if (existsSync(p)) {
    const arr = readJson(p) ?? []
    const seen = new Set<string>()
    arr.forEach((it: any, i: number) => {
      const w = `complexity[${i}]`
      if (!isStr(it.id) || seen.has(it.id)) err(w, 'id vazio ou duplicado')
      seen.add(it.id)
      if (!['ts', 'dart', 'cs'].includes(it.lang)) err(w, 'lang inválido')
      if (!isStr(it.code) || !isStr(it.why)) err(w, 'code/why faltando')
      if (!Array.isArray(it.options) || it.options.length !== 4 || !it.options.includes(it.answer)) err(w, 'options deve ter 4 itens incluindo answer')
    })
    if (arr.length < 30) warn.push(`! complexity: ${arr.length} itens (meta ≥ 30)`)
  } else warn.push('! complexity.json não existe')
}

// ---------- system design ----------
if (want('system-design')) {
  const dir = join(CONTENT, 'system-design')
  for (const f of existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : []) {
    const w = `system-design/${f}`
    const c = readJson(join(dir, f))
    if (!c) continue
    if (c.id + '.json' !== f) err(w, 'id diferente do nome do arquivo')
    if (!['mobile', 'backend'].includes(c.track)) err(w, 'track inválido')
    for (const k of ['title', 'prompt']) if (!isStr(c[k])) err(w, `${k} faltando`)
    for (const k of ['requirements', 'estimates', 'api', 'data', 'diagram', 'bottlenecks']) if (!isStr(c.steps?.[k])) err(w, `steps.${k} faltando`)
    if (!Array.isArray(c.keyPoints) || !c.keyPoints.length) err(w, 'keyPoints faltando')
    if (!Array.isArray(c.followUps) || !c.followUps.length) err(w, 'followUps faltando')
  }
  const fd = join(dir, 'fundamentals')
  for (const f of existsSync(fd) ? readdirSync(fd).filter((f) => f.endsWith('.md')) : []) {
    const { data } = parseFrontmatter(readFileSync(join(fd, f), 'utf8'))
    if (!data.title || !data.order) err(`system-design/fundamentals/${f}`, 'frontmatter title/order faltando')
  }
}

// ---------- behavioral ----------
if (want('behavioral')) {
  const p = join(CONTENT, 'behavioral.json')
  if (existsSync(p)) {
    const seen = new Set<string>()
    ;(readJson(p) ?? []).forEach((q: any, i: number) => {
      const w = `behavioral[${i}]`
      if (!isStr(q.id) || seen.has(q.id)) err(w, 'id vazio ou duplicado')
      seen.add(q.id)
      for (const k of ['theme', 'question', 'evaluates', 'resumeHook']) if (!isStr(q[k])) err(w, `${k} faltando`)
      if (!Array.isArray(q.tips)) err(w, 'tips deve ser array')
    })
  }
}

// ---------- problems ----------
async function validateProblem(file: string) {
  const w = `problems/${file}`
  const p = readJson(join(CONTENT, 'problems', file)) as Problem | undefined
  if (!p) return
  if (p.id + '.json' !== file) err(w, 'id diferente do nome do arquivo')
  if (!isPattern(p.pattern)) err(w, `pattern inválido: ${p.pattern}`)
  if (!['easy', 'medium', 'hard'].includes(p.difficulty)) err(w, 'difficulty inválida')
  for (const k of ['title', 'statement', 'bigO', 'bigOWhy'] as const) if (!isStr(p[k])) err(w, `${k} faltando`)
  if (!Array.isArray(p.hints) || p.hints.length !== 3 || !p.hints.every(isStr)) err(w, 'hints: exatamente 3')
  if (!Array.isArray(p.examples) || !p.examples.length) err(w, 'examples faltando')
  if (!['exact', 'unordered', 'unorderedDeep', 'float'].includes(p.compare)) err(w, 'compare inválido')
  try {
    p.fn.params.forEach((x) => parseType(x.type))
    parseType(p.fn.returns)
  } catch (e: any) {
    err(w, e.message)
    return
  }
  if (!Array.isArray(p.tests) || p.tests.length < 8) err(w, `tests: mínimo 8 (tem ${p.tests?.length ?? 0})`)
  if ((p.tests ?? []).filter((t) => t.hidden).length < 3) err(w, 'tests: mínimo 3 hidden')
  ;(p.tests ?? []).forEach((t, i) => {
    if (!Array.isArray(t.input) || t.input.length !== p.fn.params.length) err(w, `tests[${i}].input deve ter ${p.fn.params.length} argumentos`)
  })
  const plan = (p as any).plan
  const opts: Record<string, readonly string[]> = { input: Object.keys(PLAN_INPUT), ask: Object.keys(PLAN_ASK), complexity: PLAN_COMPLEXITY, pattern: PATTERN_IDS }
  if (!plan) err(w, 'plan faltando')
  else for (const q of Object.keys(opts)) {
    const k = plan[q]
    if (!k || !Array.isArray(k.accept) || !k.accept.length || !isStr(k.nudge)) { err(w, `plan.${q} inválido`); continue }
    for (const a of k.accept) if (!opts[q].includes(a)) err(w, `plan.${q}.accept: "${a}" não é opção válida`)
    const leak = forbiddenHits(k.nudge, p.pattern as PatternId)
    if (leak.length) err(w, `plan.${q}.nudge entrega a resposta (${leak.join(', ')})`)
  }
  if (plan && !plan.pattern?.accept?.includes(p.pattern)) err(w, 'plan.pattern.accept deve incluir o pattern do problema')
  const soc = (p as any).socratic
  if (!Array.isArray(soc) || soc.length !== 3 || !soc.every(isStr)) err(w, 'socratic: exatamente 3 perguntas')
  else soc.forEach((q: string, i: number) => {
    const leak = forbiddenHits(q, p.pattern as PatternId)
    if (leak.length) err(w, `socratic[${i}] entrega a resposta (${leak.join(', ')})`)
  })
  for (const lang of ['ts', 'dart', 'cs'] as const) {
    const code = p.solutions?.[lang]
    if (!isStr(code)) { err(w, `solutions.${lang} faltando`); continue }
    if (lang === 'ts' && /^\s*export\s/m.test(code)) err(w, 'solutions.ts não deve usar export')
    const r = await runProblem({ problem: p, lang, code, includeHidden: true, timeoutMs: 30_000 })
    if (r.status !== 'ok') err(w, `solução ${lang}: ${r.status}\n    ${(r.stderr || r.stdout).split('\n').slice(0, 6).join('\n    ')}`)
    else if (r.passed !== r.total) {
      const bad = r.cases.filter((c) => !c.pass).slice(0, 3)
      err(w, `solução ${lang} falhou ${r.total - r.passed}/${r.total}: ` + bad.map((c) => `#${c.index} input=${JSON.stringify(c.input).slice(0, 80)} esperado=${JSON.stringify(c.expected)} recebido=${JSON.stringify(c.actual)}${c.error ? ' erro=' + c.error : ''}`).join(' | '))
    }
  }
}

if (want('phrases')) {
  const p = join(CONTENT, 'phrases.json')
  const list = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : []
  if (!Array.isArray(list) || list.length < 30) err('phrases.json', 'precisa de pelo menos 30 frases')
  const ids = new Set<string>()
  for (const [i, x] of (list as any[]).entries()) {
    const w = `phrases.json[${i}] ${x?.id ?? ''}`
    if (!isStr(x?.id) || ids.has(x.id)) err(w, 'id ausente ou repetido')
    ids.add(x?.id)
    if (!(x?.moment in PHRASE_MOMENTS)) err(w, `moment inválido: ${x?.moment}`)
    if (!isStr(x?.pt)) err(w, 'pt vazio')
    if (!Array.isArray(x?.accept) || !x.accept.length || !x.accept.every(isStr)) err(w, 'accept vazio')
    else for (const a of x.accept) if (/[\[\]()]/.test(a)) err(w, `accept não pode ter colchetes/parênteses (é falado): ${a}`)
  }
  console.log(`frases verificadas: ${list.length}`)
}

if (want('rural')) {
  const p = join(CONTENT, 'rural-canada.json')
  if (existsSync(p)) {
    const d = JSON.parse(readFileSync(p, 'utf8'))
    for (const e of validateRural(d)) err('rural-canada.json', e)
    const n = d.communities?.length ?? 0
    if (n !== 14) warn.push(`⚠ rural-canada.json: ${n} de 14 comunidades`)
    console.log(`comunidades rurais verificadas: ${n}`)
  }
}

if (want('problems')) {
  const dir = join(CONTENT, 'problems')
  const files = (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : [])
    .filter((f) => !filter.startsWith('problems/') || `problems/${f}`.startsWith(filter))
  const queue = [...files]
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) await validateProblem(queue.shift()!)
  }))
  console.log(`problemas verificados: ${files.length}`)
}

stopCsHost()
for (const w of warn) console.log(w)
if (errors.length) {
  for (const e of errors) console.log(e)
  console.log(`\n${errors.length} erro(s)`)
  process.exit(1)
}
console.log('✔ conteúdo válido')
process.exit(0)
