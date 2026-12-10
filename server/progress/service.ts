import { getDb, today } from '../db.ts'
import { loadPatterns, loadProblems } from '../content.ts'
import { XP, levelFromXp, computeStreak, srsNext, patternMastery, addDays } from './logic.ts'
import { weakestPlanPattern } from './leva1.ts'
import { followupsDue } from '../jobs/funnel.ts'
import { nextTasks } from '../studyplans/service.ts'
import { lessonReviewDue } from '../studyplans/lessons.ts'
import { taskHref, TASK_LABEL } from '../../shared/studyplan.ts'
import type { Difficulty } from '../../shared/types.ts'

const db = () => getDb()

export function recordEvent(kind: string, ref: string | null, xp: number, meta?: unknown) {
  db().prepare('INSERT INTO events(kind, ref, xp, meta) VALUES (?, ?, ?, ?)').run(kind, ref, xp, meta ? JSON.stringify(meta) : null)
}

function eventToday(kind: string, ref?: string): boolean {
  const q = ref
    ? db().prepare('SELECT 1 FROM events WHERE kind = ? AND ref = ? AND day = ? LIMIT 1').get(kind, ref, today())
    : db().prepare('SELECT 1 FROM events WHERE kind = ? AND day = ? LIMIT 1').get(kind, today())
  return !!q
}

// ---------- SRS ----------
export function srsUpdate(cardId: string, kind: string, correct: boolean, addIfMissing = true) {
  const cur = db().prepare('SELECT box FROM srs WHERE card_id = ?').get(cardId) as { box: number } | undefined
  if (!cur) {
    if (correct || !addIfMissing) return
    const n = srsNext({ box: 1 }, false, today())
    db().prepare('INSERT INTO srs(card_id, kind, box, due) VALUES (?, ?, ?, ?)').run(cardId, kind, n.box, n.due)
    return
  }
  const n = srsNext(cur, correct, today())
  db().prepare('UPDATE srs SET box = ?, due = ? WHERE card_id = ?').run(n.box, n.due, cardId)
}

export function dueCards(): { card_id: string; kind: string; box: number }[] {
  return db().prepare("SELECT card_id, kind, box FROM srs WHERE due <= ? AND kind NOT IN ('phrase', 'lesson') ORDER BY due LIMIT 30").all(today()) as any
}

// ---------- reconhecimento / complexidade ----------
export function recordRecognition(itemId: string, kind: 'pattern' | 'complexity', pattern: string | null, correct: boolean, review: boolean) {
  db().prepare('INSERT INTO recognition_attempts(item_id, kind, pattern, correct) VALUES (?, ?, ?, ?)').run(itemId, kind, pattern, correct ? 1 : 0)
  srsUpdate(`${kind === 'pattern' ? 'rec' : 'cx'}:${itemId}`, kind, correct, true)
  if (review) return
}

export function finishRound(kind: 'recognition' | 'complexity' | 'review', correct: number, total: number) {
  const xp = kind === 'recognition' ? XP.recognitionRound : kind === 'complexity' ? XP.complexityRound : XP.reviewSession
  const earned = Math.round(xp * (total ? Math.max(0.25, correct / total) : 0))
  recordEvent(kind, null, earned, { correct, total })
  return earned
}

// ---------- quiz ----------
export function recordQuiz(pattern: string, score: number) {
  db().prepare('INSERT INTO quiz_results(pattern, best) VALUES (?, ?) ON CONFLICT(pattern) DO UPDATE SET best = MAX(best, excluded.best)').run(pattern, score)
  const xp = eventToday('quiz', pattern) ? 0 : Math.round((XP.quiz * score) / 3)
  recordEvent('quiz', pattern, xp, { score })
  return xp
}

// ---------- problemas ----------
export function getCode(problemId: string, lang: string): string | undefined {
  return (db().prepare('SELECT code FROM code WHERE problem_id = ? AND lang = ?').get(problemId, lang) as { code: string } | undefined)?.code
}
export function saveCode(problemId: string, lang: string, code: string) {
  db().prepare(`INSERT INTO code(problem_id, lang, code) VALUES (?, ?, ?) ON CONFLICT(problem_id, lang) DO UPDATE SET code = excluded.code, updated = datetime('now','localtime')`).run(problemId, lang, code)
}

export interface ProblemState { hints_used: number; solved: number; solved_no_hints: number; attempts: number; big_o: string | null; last_lang: string | null }

export function problemState(problemId: string): ProblemState {
  return (db().prepare('SELECT * FROM problem_state WHERE problem_id = ?').get(problemId) as unknown as ProblemState) ?? { hints_used: 0, solved: 0, solved_no_hints: 0, attempts: 0, big_o: null, last_lang: null }
}

function ensureState(problemId: string) {
  db().prepare('INSERT OR IGNORE INTO problem_state(problem_id) VALUES (?)').run(problemId)
}

export function revealHint(problemId: string, level: number) {
  ensureState(problemId)
  db().prepare('UPDATE problem_state SET hints_used = MAX(hints_used, ?) WHERE problem_id = ?').run(level, problemId)
}

export function saveBigO(problemId: string, text: string) {
  ensureState(problemId)
  db().prepare('UPDATE problem_state SET big_o = ? WHERE problem_id = ?').run(text, problemId)
}

// ---------- respostas e feedback ----------
export function getAnswer(kind: string, ref: string): string {
  return (db().prepare('SELECT body FROM answers WHERE kind = ? AND ref = ?').get(kind, ref) as { body: string } | undefined)?.body ?? ''
}
export function saveAnswer(kind: string, ref: string, body: string, snapshot = false) {
  db().prepare(`INSERT INTO answers(kind, ref, body) VALUES (?, ?, ?) ON CONFLICT(kind, ref) DO UPDATE SET body = excluded.body, updated = datetime('now','localtime')`).run(kind, ref, body)
  if (snapshot) db().prepare('INSERT INTO answer_history(kind, ref, body) VALUES (?, ?, ?)').run(kind, ref, body)
}
export function answerHistory(kind: string, ref: string) {
  return db().prepare('SELECT body, ts FROM answer_history WHERE kind = ? AND ref = ? ORDER BY id DESC LIMIT 20').all(kind, ref)
}
export function saveFeedback(kind: string, ref: string, model: string, body: string) {
  db().prepare('INSERT INTO feedback(kind, ref, model, body) VALUES (?, ?, ?, ?)').run(kind, ref, model, body)
}
export function listFeedback(kind: string, ref: string) {
  return db().prepare('SELECT id, model, body, ts FROM feedback WHERE kind = ? AND ref = ? ORDER BY id DESC LIMIT 10').all(kind, ref)
}

export function awardOnce(kind: string, ref: string, xp: number): number {
  const done = db().prepare('SELECT 1 FROM events WHERE kind = ? AND ref = ? AND xp > 0 LIMIT 1').get(kind, ref)
  const earned = done ? 0 : xp
  recordEvent(kind, ref, earned)
  return earned
}

// ---------- resumo / dashboard ----------
export function masteryByPattern(): Record<string, number | null> {
  const problems = loadProblems()
  const out: Record<string, number | null> = {}
  const rec = db().prepare(`SELECT pattern, correct FROM recognition_attempts WHERE kind = 'pattern' ORDER BY id`).all() as { pattern: string; correct: number }[]
  const states = db().prepare('SELECT problem_id, solved, mastered FROM problem_state').all() as { problem_id: string; solved: number; mastered: number }[]
  const quiz = db().prepare('SELECT pattern, best FROM quiz_results').all() as { pattern: string; best: number }[]
  for (const p of loadPatterns()) {
    const ids = new Set(problems.filter((x) => x.pattern === p.id).map((x) => x.id))
    const st = states.filter((s) => ids.has(s.problem_id))
    out[p.id] = patternMastery({
      recognition: rec.filter((r) => r.pattern === p.id).map((r) => !!r.correct),
      problemsTotal: ids.size,
      // Leva 1: dominado conta cheio; resolvido sem dominar conta 60%
      solvedNoHints: st.filter((s) => s.solved && s.mastered).length,
      solvedWithHints: st.filter((s) => s.solved && !s.mastered).length,
      quizBest: quiz.find((q) => q.pattern === p.id)?.best ?? null,
    })
  }
  return out
}

export function summary() {
  const xp = (db().prepare('SELECT COALESCE(SUM(xp), 0) AS xp FROM events').get() as { xp: number }).xp
  const days = (db().prepare('SELECT DISTINCT day FROM events').all() as { day: string }[]).map((d) => d.day)
  const start = addDays(today(), -7 * 21 + 1)
  const heat = db().prepare('SELECT day, COUNT(*) AS n, SUM(xp) AS xp FROM events WHERE day >= ? GROUP BY day').all(start) as { day: string; n: number; xp: number }[]
  const solved = (db().prepare('SELECT COUNT(*) AS n FROM problem_state WHERE solved = 1').get() as { n: number }).n
  const mastered = (db().prepare('SELECT COUNT(*) AS n FROM problem_state WHERE mastered = 1').get() as { n: number }).n
  const xpToday = (db().prepare('SELECT COALESCE(SUM(xp), 0) AS xp FROM events WHERE day = ?').get(today()) as { xp: number }).xp
  return {
    xp, xpToday, ...levelFromXp(xp), streak: computeStreak(days, today()), solved, mastered, heat, heatStart: start,
    due: dueCards().length, mastery: masteryByPattern(), achievements: achievements(), phrasesDue: phrasesDueCount(),
  }
}

function phrasesDueCount(): number {
  return (db().prepare("SELECT COUNT(*) AS n FROM srs WHERE kind = 'phrase' AND due <= ?").get(today()) as { n: number }).n
}

function achievements() {
  const n = (sql: string, ...a: unknown[]) => (db().prepare(sql).get(...(a as any[])) as { n: number }).n
  const days = (db().prepare('SELECT DISTINCT day FROM events').all() as { day: string }[]).map((d) => d.day)
  const list = [
    { id: 'first-solve', label: 'Primeiro problema resolvido', done: n('SELECT COUNT(*) AS n FROM problem_state WHERE solved = 1') >= 1 },
    { id: 'mastered-5', label: '5 problemas dominados', done: n('SELECT COUNT(*) AS n FROM problem_state WHERE mastered = 1') >= 5 },
    { id: 'medium-10', label: '10 problemas resolvidos', done: n('SELECT COUNT(*) AS n FROM problem_state WHERE solved = 1') >= 10 },
    { id: 'recognize-100', label: '100 enunciados reconhecidos', done: n(`SELECT COUNT(*) AS n FROM recognition_attempts WHERE correct = 1 AND kind = 'pattern'`) >= 100 },
    { id: 'streak-7', label: '7 dias seguidos', done: computeStreak(days, today()) >= 7 },
    { id: 'design-1', label: 'Primeiro System Design revisado', done: n(`SELECT COUNT(*) AS n FROM feedback WHERE kind = 'design'`) >= 1 },
    { id: 'interview-1', label: 'Primeira mock interview', done: n(`SELECT COUNT(*) AS n FROM chats`) >= 1 },
    { id: 'star-5', label: '5 respostas STAR', done: n(`SELECT COUNT(*) AS n FROM answers WHERE kind = 'behavioral'`) >= 5 },
    { id: 'stories-5', label: '5 histórias STAR no banco', done: n('SELECT COUNT(*) AS n FROM stories') >= 5 },
    { id: 'speak-30', label: '30 minutos falando inglês', done: n(`SELECT COALESCE(SUM(speaking_ms), 0) / 60000 AS n FROM speech`) >= 30 },
    { id: 'mock-1', label: 'Primeiro simulado completo', done: n('SELECT COUNT(*) AS n FROM mocks WHERE finished_at IS NOT NULL') >= 1 },
  ]
  return list
}

export function todayPlan() {
  const mastery = masteryByPattern()
  const patterns = loadPatterns()
  const problems = loadProblems()
  const solved = new Set((db().prepare('SELECT problem_id FROM problem_state WHERE solved = 1').all() as { problem_id: string }[]).map((r) => r.problem_id))
  const due = dueCards().length

  // padrão atual: primeiro da trilha com domínio < 70
  const current = patterns.find((p) => (mastery[p.id] ?? 0) < 70) ?? patterns[0]
  const started = patterns.filter((p) => mastery[p.id] !== null)
  const byMastery = started.length ? started.reduce((a, b) => ((mastery[a.id] ?? 0) <= (mastery[b.id] ?? 0) ? a : b)) : current
  // Leva 1: foco do Reconhecer = padrão com pior acerto no roteiro (mín. 3 planos)
  const planRows = db().prepare('SELECT pattern, per_question FROM plans ORDER BY id').all() as { pattern: string; per_question: string }[]
  const weakPlan = weakestPlanPattern(planRows.map((r) => ({ pattern: r.pattern, patternOk: !!JSON.parse(r.per_question).pattern })))
  const weakest = patterns.find((p) => p.id === weakPlan) ?? byMastery
  const order = { easy: 0, medium: 1, hard: 2 }
  const pool = problems.filter((p) => !solved.has(p.id)).sort((a, b) => order[a.difficulty] - order[b.difficulty])
  const problem = pool.find((p) => p.pattern === current?.id) ?? pool[0]

  const tasks = []
  const redos = db().prepare('SELECT problem_id, last_attempt_reason, mastered FROM problem_state WHERE redo_due IS NOT NULL AND redo_due <= ? ORDER BY redo_due, problem_id LIMIT 2').all(today()) as { problem_id: string; last_attempt_reason: string | null; mastered: number }[]
  const byId = new Map(problems.map((p) => [p.id, p]))
  if (due > 0) tasks.push({ id: 'review', label: `Revisar ${due} card${due > 1 ? 's' : ''}`, meta: 'repetição espaçada', xp: XP.reviewSession, href: '/reconhecer?modo=revisao', done: eventToday('review') })
  tasks.push({ id: 'recognition', label: 'Reconhecer 8 enunciados', meta: `foco: ${weakest?.title ?? 'misto'}`, xp: XP.recognitionRound, href: `/reconhecer?foco=${weakest?.id ?? ''}`, done: eventToday('recognition') })
  for (const r of redos) {
    const p = byId.get(r.problem_id)
    if (!p) continue
    tasks.push({ id: `redo:${p.id}`, label: `${r.mastered ? 'Confirmar' : 'Refazer'}: ${p.title}`, meta: r.last_attempt_reason ?? 'do zero, com cronômetro', xp: XP.problem[p.difficulty], href: `/problemas/${p.id}`, done: false })
  }
  if (problem) tasks.push({ id: 'problem', label: problem.title, meta: `${problem.difficulty} · ${problem.pattern}${redos.length >= 2 ? ' · opcional hoje' : ''}`, xp: XP.problem[problem.difficulty], href: `/problemas/${problem.id}`, done: eventToday('problem_solved') })
  const fu = followupsDue()
  if (fu.length) tasks.push({ id: 'followups', label: `Fazer follow-up de ${fu.length} candidatura${fu.length > 1 ? 's' : ''}`, meta: fu.slice(0, 2).map((a) => a.company).join(', '), xp: 0, href: '/vagas?aba=funil', done: false })
  const pdue = phrasesDueCount()
  tasks.push({ id: 'speak', label: pdue ? `Falar em inglês: ${pdue} frase${pdue > 1 ? 's' : ''} para revisar` : 'Falar em inglês: frases + 1 resposta', meta: 'em voz alta · ~5 min', xp: 30, href: '/ingles', done: eventToday('phrases') || eventToday('talk') })
  if (due === 0) tasks.push({ id: 'complexity', label: 'Drill: qual a complexidade? (6)', meta: 'Big O', xp: XP.complexityRound, href: '/reconhecer?modo=bigo', done: eventToday('complexity') })
  // plano de estudos da vaga: as próximas tarefas do plano ativo (entrevista mais próxima)
  for (const t of nextTasks(3)) tasks.push({ id: `plan:${t.taskId}`, label: `${TASK_LABEL[t.kind] ?? t.kind}: ${t.title}`, meta: `plano · ${t.job}`, xp: 0, href: taskHref(t), done: false })
  const ldue = lessonReviewDue().length
  if (ldue) tasks.push({ id: 'lesson-review', label: `Revisar ${ldue} pergunta${ldue > 1 ? 's' : ''} das mini-lições`, meta: 'repetição espaçada', xp: 0, href: '/planos?revisar=1', done: false })
  return { current: current?.id, tasks }
}
