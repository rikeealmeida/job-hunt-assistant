import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import * as content from './content.ts'
import * as progress from './progress/service.ts'
import { runProblem } from './runner/index.ts'
import { tsSignature, dartSignature, csSignature } from './runner/signature.ts'
import { warmCsHost } from './runner/cs-host.ts'
import { traceProblem } from './trace/index.ts'
import * as attempts from './progress/attempts.ts'
import { TARGET_MIN, planComment } from './progress/leva1.ts'
import { claudeApi, hasDesignPng } from './api-claude.ts'
import { speechApi, storiesApi, mocksApi } from './speech/routes.ts'
import { applicationsApi, alertsApi, prepApi } from './jobs/routes.ts'
import { ruralApi } from './jobs/rural-routes.ts'
import { studyPlansApi } from './studyplans/routes.ts'
import * as sponsors from './jobs/sponsors.ts'
import * as funnel from './jobs/funnel.ts'
import { weeklySummary } from './progress/weekly.ts'
import { weights, profile } from './config.ts'
import * as challenges from './challenges.ts'
import * as jobs from './jobs/service.ts'
import { browseJobs, parseBrowseQuery } from './jobs/browse.ts'
import { refreshLinkedIn, lastLinkedIn, linkedinRunning } from './jobs/linkedin.ts'
import { refreshBrowser, lastBrowser, browserRunning, BROWSER_SITES, type SiteId } from './jobs/browser.ts'
import { getDb, kvGet, kvSet } from './db.ts'
import { APP_DIR } from './paths.ts'
import type { Lang, Problem } from '../shared/types.ts'
import { PATTERN_IDS, PLAN_ASK, PLAN_COMPLEXITY, PLAN_INPUT } from '../shared/content.ts'

const app = new Hono()
const api = new Hono()

const shuffle = <T,>(a: T[]): T[] => {
  const r = [...a]
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[r[i], r[j]] = [r[j], r[i]]
  }
  return r
}

api.onError((e, c) => c.json({ ok: false, error: e.message }, 500))

// ---------- painel ----------
// só o que a interface mostra (nome na saudação, cidade-base nos filtros)
api.get('/profile', (c) => c.json({ name: profile().name, homeCity: profile().homeCity?.name ?? '' }))
api.get('/summary', (c) => c.json({ ...progress.summary(), newJobs: jobs.countNewTop(80) }))
api.get('/today', (c) => c.json(progress.todayPlan()))

// ---------- padrões ----------
api.get('/patterns', (c) => {
  const mastery = progress.masteryByPattern()
  const problems = content.loadProblems()
  return c.json(content.loadPatterns().map(({ lesson, template, quiz, trace, ...p }) => ({
    ...p, mastery: mastery[p.id], problems: problems.filter((x) => x.pattern === p.id).length,
  })))
})
api.get('/patterns/:id', (c) => {
  const p = content.loadPatterns().find((x) => x.id === c.req.param('id'))
  if (!p) return c.json({ error: 'não encontrado' }, 404)
  const problems = content.loadProblems().filter((x) => x.pattern === p.id).map((x) => ({ id: x.id, title: x.title, difficulty: x.difficulty, solved: !!progress.problemState(x.id).solved }))
  return c.json({ ...p, problems, mastery: progress.masteryByPattern()[p.id] })
})
api.post('/quiz', async (c) => {
  const b = await c.req.json()
  return c.json({ xp: progress.recordQuiz(b.pattern, b.score) })
})

// ---------- reconhecimento ----------
const titles = () => Object.fromEntries(content.loadPatterns().map((p) => [p.id, p.title]))

api.get('/recognition', (c) => {
  const foco = c.req.query('foco')
  const modo = c.req.query('modo')
  const n = Number(c.req.query('n') ?? 8)
  const all = content.loadRecognition()
  const cx = content.loadComplexity()
  const t = titles()
  const recItem = (it: (typeof all)[number]) => ({ type: 'pattern' as const, ...it, options: shuffle([it.pattern, ...shuffle(PATTERN_IDS.filter((p) => p !== it.pattern)).slice(0, 5)]).map((id) => ({ id, label: t[id] ?? id })) })
  const cxItem = (it: (typeof cx)[number]) => ({ type: 'complexity' as const, ...it, options: shuffle(it.options).map((o) => ({ id: o, label: o })) })

  if (modo === 'revisao') {
    const due = progress.dueCards()
    const items = due.flatMap((d): any[] => {
      const [k, id] = [d.card_id.split(':')[0], d.card_id.slice(d.card_id.indexOf(':') + 1)]
      if (k === 'rec') { const it = all.find((x) => x.id === id); return it ? [recItem(it)] : [] }
      if (k === 'cx') { const it = cx.find((x) => x.id === id); return it ? [cxItem(it)] : [] }
      return []
    })
    return c.json({ items: items.slice(0, 15), mode: 'review' })
  }
  if (modo === 'bigo') return c.json({ items: shuffle(cx).slice(0, Number(c.req.query('n') ?? 6)).map(cxItem), mode: 'complexity' })

  let pool = shuffle(all)
  if (foco && PATTERN_IDS.includes(foco as any)) {
    const focused = pool.filter((x) => x.pattern === foco).slice(0, Math.ceil(n / 2))
    pool = shuffle([...focused, ...pool.filter((x) => x.pattern !== foco).slice(0, n - focused.length)])
  }
  return c.json({ items: pool.slice(0, n).map(recItem), mode: 'recognition' })
})
api.post('/recognition/answer', async (c) => {
  const b = await c.req.json()
  progress.recordRecognition(b.itemId, b.type, b.pattern ?? null, !!b.correct, b.mode === 'review')
  return c.json({ ok: true })
})
api.post('/rounds/finish', async (c) => {
  const b = await c.req.json()
  const kind = b.mode === 'review' ? 'review' : b.mode === 'complexity' ? 'complexity' : 'recognition'
  return c.json({ xp: progress.finishRound(kind, b.correct, b.total) })
})

// ---------- problemas ----------
const LANGS: Lang[] = ['ts', 'dart', 'cs']

/** Escada de 5 degraus: 3 perguntas socráticas (entrada, pedido, restrição) + estratégia + pseudocódigo. */
const ladder = (p: Problem) => [...p.socratic, p.hints[1], p.hints[2]]

function publicProblem(p: Problem) {
  const st = progress.problemState(p.id)
  const attempt = attempts.attemptView(p.id, p.pattern)
  const unlocked = attempts.solutionUnlocked(p.id)
  return {
    id: p.id, title: p.title, difficulty: p.difficulty, pattern: p.pattern, statement: p.statement, examples: p.examples,
    constraints: p.constraints, fn: p.fn, compare: p.compare,
    tests: p.tests.filter((t) => !t.hidden), hiddenCount: p.tests.filter((t) => t.hidden).length,
    hints: ladder(p).slice(0, attempt.steps), hintsTotal: 5,
    starter: { ts: tsSignature(p.fn.name, p.fn.params, p.fn.returns), dart: dartSignature(p.fn.name, p.fn.params, p.fn.returns), cs: csSignature(p.fn.name, p.fn.params, p.fn.returns) },
    code: Object.fromEntries(LANGS.map((l) => [l, progress.getCode(p.id, l)])),
    state: st, attempt: { ...attempt, targetMin: TARGET_MIN[p.difficulty], planComment: attempt.planAnswers ? planComment(attempt.planAnswers, 'ts') : null }, solutionUnlocked: unlocked,
    solution: unlocked ? { ...p.solutions, bigO: p.bigO, bigOWhy: p.bigOWhy } : undefined,
  }
}
api.get('/problems', (c) => {
  const t = titles()
  return c.json(content.loadProblems().map((p) => {
    const st = progress.problemState(p.id)
    const x = st as any
    return { id: p.id, title: p.title, difficulty: p.difficulty, pattern: p.pattern, patternTitle: t[p.pattern], solved: !!st.solved, noHints: !!st.solved_no_hints, attempts: st.attempts, mastered: !!x.mastered, redoDue: x.redo_due ?? null }
  }))
})
api.get('/problems/:id', (c) => {
  const p = content.loadProblem(c.req.param('id'))
  return p ? c.json(publicProblem(p)) : c.json({ error: 'não encontrado' }, 404)
})
api.put('/problems/:id/code', async (c) => {
  const b = await c.req.json()
  if (!LANGS.includes(b.lang)) return c.json({ error: 'lang' }, 400)
  progress.saveCode(c.req.param('id'), b.lang, String(b.code ?? ''))
  return c.json({ ok: true })
})
api.put('/problems/:id/bigo', async (c) => {
  const b = await c.req.json()
  progress.saveBigO(c.req.param('id'), String(b.text ?? ''))
  return c.json({ ok: true })
})
api.post('/problems/:id/hint', async (c) => {
  const p = content.loadProblem(c.req.param('id'))
  if (!p) return c.json({ error: 'não encontrado' }, 404)
  const b = await c.req.json()
  attempts.revealStep(p.id, Number(b.level))
  return c.json(publicProblem(p))
})
api.get('/plan-options', (c) => c.json({ input: PLAN_INPUT, ask: PLAN_ASK, complexity: PLAN_COMPLEXITY, patterns: titles() }))
api.get('/plans/stats', (c) => c.json(attempts.planStats()))
api.post('/problems/:id/plan', async (c) => {
  const p = content.loadProblem(c.req.param('id'))
  if (!p) return c.json({ error: 'não encontrado' }, 404)
  const b = await c.req.json()
  const r = attempts.submitPlan(p.id, b.answers, !!b.force)
  return c.json({ ...r, comment: planComment(b.answers, 'ts'), problem: publicProblem(p) })
})
api.post('/problems/:id/plan/skip', async (c) => {
  const p = content.loadProblem(c.req.param('id'))
  if (!p) return c.json({ error: 'não encontrado' }, 404)
  const ok = attempts.skipPlan(p.id, p.pattern)
  return c.json({ ok, problem: publicProblem(p) })
})
api.post('/problems/:id/beat', (c) => {
  attempts.heartbeat(c.req.param('id'))
  return c.json({ ok: true })
})
api.post('/problems/:id/trace', async (c) => {
  const p = content.loadProblem(c.req.param('id'))
  if (!p) return c.json({ error: 'não encontrado' }, 404)
  const b = await c.req.json()
  const lang = b.lang as Lang
  if (!LANGS.includes(lang)) return c.json({ error: 'lang' }, 400)
  const visible = p.tests.filter((t) => !t.hidden)
  const idx = Math.max(0, Math.min(visible.length - 1, Number(b.caseIndex ?? 0)))
  const tc = visible[idx]
  const r = await traceProblem({ problem: p, lang, code: String(b.code ?? ''), input: tc.input })
  return c.json({ ...r, caseIndex: idx, input: tc.input, expected: tc.expected, paramNames: p.fn.params.map((x) => x.name) })
})
api.post('/problems/:id/solution-seen', (c) => {
  attempts.markSolutionSeen(c.req.param('id'))
  return c.json({ ok: true })
})
api.post('/problems/:id/run', async (c) => {
  const p = content.loadProblem(c.req.param('id'))
  if (!p) return c.json({ error: 'não encontrado' }, 404)
  const b = await c.req.json()
  const lang = b.lang as Lang
  if (!LANGS.includes(lang)) return c.json({ error: 'lang' }, 400)
  progress.saveCode(p.id, lang, b.code)
  const result = await runProblem({ problem: p, lang, code: b.code, includeHidden: !!b.submit })
  let award: Record<string, unknown> = { xp: 0, firstSolve: false }
  if (b.submit) award = attempts.finishSubmit(p.id, p.difficulty, lang, result.status === 'ok' && result.passed === result.total, !!b.interview)
  // não expõe o input/expected dos testes ocultos, só se passou
  result.cases = result.cases.map((cs) => (cs.hidden ? { ...cs, input: [], expected: cs.pass ? cs.expected : '(oculto)', actual: cs.pass ? cs.actual : '(oculto)' } : cs))
  return c.json({ result, ...award, problem: publicProblem(p) })
})

// ---------- respostas genéricas ----------
api.get('/answers/:kind/:ref', (c) => c.json({ body: progress.getAnswer(c.req.param('kind'), c.req.param('ref')), history: progress.answerHistory(c.req.param('kind'), c.req.param('ref')) }))
api.put('/answers/:kind/:ref', async (c) => {
  const b = await c.req.json()
  progress.saveAnswer(c.req.param('kind'), c.req.param('ref'), String(b.body ?? ''), !!b.snapshot)
  return c.json({ ok: true })
})

// ---------- desafios ----------
api.get('/challenges', (c) => c.json(challenges.listChallenges()))
api.get('/challenges/:id', (c) => {
  const ch = challenges.getChallenge(c.req.param('id'))
  if (!ch) return c.json({ error: 'não encontrado' }, 404)
  const answers = Object.fromEntries(ch.langs.map((l) => [l, challenges.answersPath(ch.id, l)]))
  return c.json({ ...ch, answers, rootAnswers: 'ANSWERS.md' })
})
api.get('/challenges/:id/file', (c) => c.json({ content: challenges.readChallengeFile(c.req.param('id'), c.req.query('path') ?? '') }))
api.put('/challenges/:id/file', async (c) => {
  const b = await c.req.json()
  challenges.writeChallengeFile(c.req.param('id'), b.path, String(b.content ?? ''))
  return c.json({ ok: true })
})
api.post('/challenges/:id/test', async (c) => {
  const b = await c.req.json()
  return c.json(await challenges.runChallengeTests(c.req.param('id'), b.lang))
})

// ---------- system design ----------
api.get('/system-design', (c) => c.json({
  challenges: content.loadSystemDesign().map((s) => ({ id: s.id, title: s.title, track: s.track, difficulty: s.difficulty, reviewed: progress.listFeedback('design', s.id).length > 0 })),
  fundamentals: content.loadFundamentals().map(({ body, ...f }) => f),
}))
api.get('/system-design/fundamentals/:id', (c) => {
  const f = content.loadFundamentals().find((x) => x.id === c.req.param('id'))
  return f ? c.json(f) : c.json({ error: 'não encontrado' }, 404)
})
api.get('/system-design/:id', (c) => {
  const s = content.loadSystemDesign().find((x) => x.id === c.req.param('id'))
  if (!s) return c.json({ error: 'não encontrado' }, 404)
  const saved = kvGet(`design.${s.id}`)
  return c.json({ ...s, saved: saved ? JSON.parse(saved) : null, hasPng: hasDesignPng(s.id) })
})
api.put('/system-design/:id', async (c) => {
  const b = await c.req.json()
  kvSet(`design.${c.req.param('id')}`, JSON.stringify({ steps: b.steps ?? {}, scene: b.scene ?? null, elapsed: b.elapsed ?? 0 }))
  return c.json({ ok: true })
})

// ---------- comportamental ----------
api.get('/behavioral', (c) => c.json(content.loadBehavioral().map((q) => ({ ...q, answered: !!progress.getAnswer('behavioral', q.id), reviewed: progress.listFeedback('behavioral', q.id).length > 0 }))))

// ---------- vagas ----------
api.get('/jobs', (c) => {
  const status = (c.req.query('status') ?? 'new') as 'new' | 'applied' | 'discarded'
  return c.json({ jobs: jobs.listJobs(status), last: jobs.lastRefresh(), refreshing: jobs.isRefreshing(), linkedin: lastLinkedIn(), linkedinRunning: linkedinRunning(), browser: lastBrowser(), browserRunning: browserRunning() })
})
api.get('/jobs/browse', (c) => c.json(browseJobs(parseBrowseQuery(c.req.query()))))
api.post('/jobs/refresh', async (c) => c.json(await jobs.refreshOpenSources()))
api.post('/jobs/linkedin', async (c) => {
  const b = await c.req.json().catch(() => ({}))
  return c.json(await refreshLinkedIn(b.jobId))
})
api.post('/jobs/browser/:site', async (c) => {
  const site = c.req.param('site') as SiteId
  if (!(site in BROWSER_SITES)) return c.json({ ok: false, text: 'site desconhecido' }, 400)
  const b = await c.req.json().catch(() => ({}))
  return c.json(await refreshBrowser(site, b.jobId))
})
api.post('/jobs/:key/status', async (c) => {
  const b = await c.req.json()
  if (!['new', 'applied', 'discarded'].includes(b.status)) return c.json({ error: 'status' }, 400)
  const key = decodeURIComponent(c.req.param('key'))
  if (b.status === 'applied') funnel.apply(key)
  else {
    getDb().prepare('DELETE FROM applications WHERE job_key = ?').run(key)
    jobs.setJobStatus(key, b.status)
  }
  return c.json({ ok: true })
})

api.route('/claude', claudeApi)
api.route('/speech', speechApi)
api.route('/stories', storiesApi)
api.route('/mocks', mocksApi)
api.route('/applications', applicationsApi)
api.route('/alerts', alertsApi)
api.route('/prep', prepApi)
api.route('/rural', ruralApi)
api.route('/study-plans', studyPlansApi)
// patrocinadoras na Europa (listas oficiais NL/IE/PT)
let sponsorsRunning: Promise<unknown> | null = null
const refreshSponsors = () => (sponsorsRunning ??= sponsors.refreshSponsors().then(() => jobs.rescoreAll()).finally(() => { sponsorsRunning = null }))
api.get('/sponsors', (c) => c.json({ ...sponsors.sponsorsSummary(), running: !!sponsorsRunning }))
api.post('/sponsors/refresh', async (c) => { await refreshSponsors(); return c.json({ ok: true, ...sponsors.sponsorsSummary() }) })
api.get('/weekly', (c) => c.json(weeklySummary(new Date().toLocaleDateString('sv-SE'))))
app.route('/api', api)

// produção: serve o build do front
if (process.argv.includes('--serve-dist')) {
  const dist = join(APP_DIR, 'dist')
  const root = relative(process.cwd(), dist)
  app.use('/*', serveStatic({ root }))
  app.get('*', (c) => c.html(readFileSync(join(dist, 'index.html'), 'utf8')))
}

getDb()
const port = Number(process.env.PORT ?? 4317)
serve({ fetch: app.fetch, hostname: '127.0.0.1', port }, () => {
  console.log(`[job-hunt-assistant] API em http://127.0.0.1:${port}${process.argv.includes('--serve-dist') ? ' (servindo o app)' : ''}`)
  funnel.migrateApplied()
  jobs.rescoreAll() // aplica a lista atual das comunidades do programa rural
  if (!process.argv.includes('--no-refresh')) {
    jobs.refreshIfStale(12)
    if (sponsors.sponsorsStale(30)) void refreshSponsors() // listas oficiais mudam ~1x por mês
    // Leva 3: com o app aberto, busca de novo a cada N horas e avisa vagas novas ≥ alertMin
    setInterval(() => void jobs.refreshOpenSources(), Number((weights() as any).alertEveryHours ?? 3) * 3600_000).unref()
  }
  attempts.migrateLeva1()
  warmCsHost()
})
