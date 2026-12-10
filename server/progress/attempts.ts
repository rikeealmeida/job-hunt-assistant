// Tentativas, roteiro, escada de dicas, domínio e fila de refazer (Leva 1). Usa o SQLite.
import { getDb, kvGet, kvSet, today } from '../db.ts'
import { loadProblem } from '../content.ts'
import type { Difficulty } from '../../shared/types.ts'
import { recordEvent } from './service.ts'
import { attemptMasters, canSkipPlan, gradePlan, nextRedo, problemXp, spreadDue, TARGET_MIN, type PlanAnswers, type PlanOutcome } from './leva1.ts'

const db = () => getDb()
const IDLE_MS = 12 * 3_600_000
const MAX_GAP = 30_000
export const PLAN_XP = 10

interface AttemptRow {
  id: number; problem_id: string; lang: string | null; started_at: number; last_beat: number; active_ms: number
  steps: number; claude_hints: number; solution_seen: number; plan: PlanOutcome; plan_answers: string | null
  counted: number; is_redo: number; finished_at: number | null; passed: number; mastered: number
}
interface StateRow { solved: number; mastered: number; redo_due: string | null; redo_step: number; last_attempt_reason: string | null; steps_opened: number; solved_no_hints: number }

function ensureState(id: string) {
  db().prepare('INSERT OR IGNORE INTO problem_state(problem_id) VALUES (?)').run(id)
}
function state(id: string): StateRow {
  ensureState(id)
  return db().prepare('SELECT * FROM problem_state WHERE problem_id = ?').get(id) as unknown as StateRow
}

function openAttempt(id: string, now: number): AttemptRow | undefined {
  return db().prepare('SELECT * FROM attempts WHERE problem_id = ? AND finished_at IS NULL AND last_beat >= ? ORDER BY id DESC LIMIT 1')
    .get(id, now - IDLE_MS) as unknown as AttemptRow | undefined
}

const isDue = (s: StateRow, day: string) => !!s.redo_due && s.redo_due <= day

/** Tentativa atual (cria uma nova se não houver aberta). */
function current(id: string, now: number, day: string): AttemptRow {
  const open = openAttempt(id, now)
  if (open) return open
  const s = state(id)
  const isRedo = !!s.solved && isDue(s, day)
  const counted = !s.solved || isRedo
  if (isRedo) {
    // editor em branco: guarda o código anterior e tira do editor
    for (const r of db().prepare('SELECT lang, code FROM code WHERE problem_id = ?').all(id) as { lang: string; code: string }[]) kvSet(`prevcode:${id}:${r.lang}`, r.code)
    db().prepare('DELETE FROM code WHERE problem_id = ?').run(id)
  }
  const r = db().prepare('INSERT INTO attempts(problem_id, started_at, last_beat, counted, is_redo) VALUES (?, ?, ?, ?, ?)').run(id, now, now, counted ? 1 : 0, isRedo ? 1 : 0)
  return db().prepare('SELECT * FROM attempts WHERE id = ?').get(r.lastInsertRowid) as unknown as AttemptRow
}

export function heartbeat(id: string, now = Date.now()) {
  const a = openAttempt(id, now)
  if (!a) return
  const add = Math.min(MAX_GAP, Math.max(0, now - a.last_beat))
  db().prepare('UPDATE attempts SET active_ms = active_ms + ?, last_beat = ? WHERE id = ?').run(add, Math.max(now, a.last_beat), a.id)
}

function planHistory(pattern: string): boolean[] {
  return (db().prepare('SELECT correct FROM plans WHERE pattern = ? ORDER BY id').all(pattern) as { correct: number }[]).map((r) => !!r.correct)
}

export function attemptView(id: string, pattern: string, now = Date.now(), day = today()) {
  const existing = openAttempt(id, now)
  if (existing) heartbeat(id, now)
  const a = existing ? (db().prepare('SELECT * FROM attempts WHERE id = ?').get(existing.id) as unknown as AttemptRow) : current(id, now, day)
  const s = state(id)
  return {
    id: a.id,
    counted: !!a.counted,
    isRedo: !!a.is_redo,
    plan: a.plan,
    planAnswers: a.plan_answers ? (JSON.parse(a.plan_answers) as PlanAnswers) : null,
    needsPlan: !!a.counted && a.plan === 'none',
    canSkip: !a.is_redo && canSkipPlan(planHistory(pattern)),
    steps: a.steps,
    hints: a.steps + a.claude_hints,
    solutionSeen: !!a.solution_seen,
    activeMs: a.active_ms,
    reason: s.last_attempt_reason,
    redoDue: s.redo_due,
    mastered: !!s.mastered,
  }
}

export function submitPlan(id: string, answers: PlanAnswers, force: boolean, now = Date.now(), day = today()) {
  const p = loadProblem(id)
  if (!p?.plan) throw new Error(`problema ${id} sem gabarito`)
  const a = current(id, now, day)
  const g = gradePlan(p.plan, answers)
  const first = db().prepare('SELECT correct FROM plans WHERE attempt_id = ? ORDER BY id LIMIT 1').get(a.id) as { correct: number } | undefined
  let firstCorrect: boolean
  if (!first) {
    firstCorrect = g.correct
    db().prepare('INSERT INTO plans(problem_id, pattern, attempt_id, answers, correct, per_question) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, p.pattern, a.id, JSON.stringify(answers), g.correct ? 1 : 0, JSON.stringify(g.perQuestion))
    if (g.correct && a.counted) recordEvent('plan_ok', id, PLAN_XP)
  } else firstCorrect = !!first.correct
  let outcome: PlanOutcome = a.plan
  if (g.correct || force) outcome = g.correct && firstCorrect ? 'correct' : 'wrong'
  db().prepare('UPDATE attempts SET plan = ?, plan_answers = ? WHERE id = ?').run(outcome, JSON.stringify(answers), a.id)
  return { ...g, outcome, xp: !first && g.correct && a.counted ? PLAN_XP : 0 }
}

export function skipPlan(id: string, pattern: string, now = Date.now(), day = today()): boolean {
  const v = attemptView(id, pattern, now, day)
  if (!v.canSkip || v.isRedo) return false
  db().prepare(`UPDATE attempts SET plan = 'skipped' WHERE id = ?`).run(v.id)
  return true
}

export function revealStep(id: string, level: number, now = Date.now(), day = today()) {
  const lv = Math.max(0, Math.min(5, Math.floor(level)))
  const a = current(id, now, day)
  db().prepare('UPDATE attempts SET steps = MAX(steps, ?) WHERE id = ?').run(lv, a.id)
  db().prepare('UPDATE problem_state SET steps_opened = MAX(steps_opened, ?), hints_used = MAX(hints_used, ?) WHERE problem_id = ?').run(lv, lv, id)
}

export function claudeHint(id: string, now = Date.now(), day = today()) {
  const a = current(id, now, day)
  db().prepare('UPDATE attempts SET claude_hints = claude_hints + 1 WHERE id = ?').run(a.id)
}

export function markSolutionSeen(id: string, now = Date.now(), day = today()) {
  const a = current(id, now, day)
  db().prepare('UPDATE attempts SET solution_seen = 1 WHERE id = ?').run(a.id)
}

export function solutionUnlocked(id: string): boolean {
  const s = state(id)
  return !!s.solved || s.steps_opened >= 5
}

function reasonText(a: AttemptRow, difficulty: Difficulty, mastered: boolean): string {
  const min = Math.round(a.active_ms / 60_000)
  if (mastered) return `dominado em ${min} min, sem dicas`
  const parts: string[] = []
  const hints = a.steps + a.claude_hints
  if (hints) parts.push(`usou ${hints} dica${hints > 1 ? 's' : ''}`)
  if (a.solution_seen) parts.push('viu a solução')
  if (a.plan === 'wrong') parts.push('plano fora do gabarito')
  if (a.plan === 'none') parts.push('sem plano')
  if (a.active_ms > TARGET_MIN[difficulty] * 60_000) parts.push(`levou ${min} min (alvo ${TARGET_MIN[difficulty]})`)
  return parts.join(' · ') || `levou ${min} min`
}

export function finishSubmit(id: string, difficulty: Difficulty, lang: string, allPassed: boolean, interview = false, now = Date.now(), day = today()) {
  const s0 = state(id)
  db().prepare('UPDATE problem_state SET attempts = attempts + 1, last_lang = ? WHERE problem_id = ?').run(lang, id)
  const none = { xp: 0, firstSolve: false, mastered: false }
  if (!allPassed) return none
  heartbeat(id, now)
  const a = current(id, now, day)
  db().prepare('UPDATE attempts SET finished_at = ?, passed = 1, lang = ? WHERE id = ?').run(now, lang, a.id)
  if (!a.counted) {
    recordEvent('problem_resolved', id, 0)
    return none
  }
  const hints = a.steps + a.claude_hints
  const masteredNow = attemptMasters({ difficulty, hints, solutionSeen: !!a.solution_seen, plan: a.plan, activeMs: a.active_ms })
  const xp = Math.round(problemXp({ difficulty, hints, solutionSeen: !!a.solution_seen, isRedo: !!a.is_redo, masteredNow }) * (interview ? 1.25 : 1))
  const next = nextRedo({ mastered: !!s0.mastered, redoStep: s0.redo_step }, masteredNow, day)
  db().prepare(`UPDATE problem_state SET solved = 1, solved_no_hints = MAX(solved_no_hints, ?), solved_at = COALESCE(solved_at, datetime('now','localtime')),
    mastered = ?, mastered_at = CASE WHEN ? THEN datetime('now','localtime') ELSE mastered_at END, redo_due = ?, redo_step = ?, last_attempt_reason = ? WHERE problem_id = ?`)
    .run(hints === 0 ? 1 : 0, next.mastered ? 1 : 0, masteredNow ? 1 : 0, next.redoDue, next.redoStep, reasonText(a, difficulty, masteredNow), id)
  db().prepare('UPDATE attempts SET mastered = ? WHERE id = ?').run(masteredNow ? 1 : 0, a.id)
  recordEvent('problem_solved', id, xp, { lang, hints, interview, redo: !!a.is_redo, mastered: masteredNow, activeMs: a.active_ms })
  return { xp, firstSolve: !s0.solved, mastered: masteredNow, redo: !!a.is_redo, lostSeal: !!s0.mastered && !masteredNow }
}

/** Problemas resolvidos antes da Leva 1 entram na fila de refazer, no máximo 2 por dia. Idempotente. */
export function migrateLeva1(day = today()) {
  if (kvGet('leva1.migrated')) return
  const ids = (db().prepare('SELECT problem_id FROM problem_state WHERE solved = 1 AND mastered = 0 AND redo_due IS NULL ORDER BY problem_id').all() as { problem_id: string }[]).map((r) => r.problem_id)
  const due = spreadDue(ids, day, 2)
  for (const [id, d] of Object.entries(due)) db().prepare('UPDATE problem_state SET redo_due = ?, redo_step = 1, last_attempt_reason = ? WHERE problem_id = ?').run(d, 'resolvido antes do roteiro: refaça do zero', id)
  kvSet('leva1.migrated', day)
}

export function dueRedos(day = today(), limit = 2) {
  return db().prepare('SELECT problem_id, last_attempt_reason, mastered FROM problem_state WHERE redo_due IS NOT NULL AND redo_due <= ? ORDER BY redo_due, problem_id LIMIT ?').all(day, limit) as { problem_id: string; last_attempt_reason: string | null; mastered: number }[]
}

export function planStats() {
  const rows = db().prepare('SELECT pattern, correct, per_question FROM plans ORDER BY id').all() as { pattern: string; correct: number; per_question: string }[]
  const q = { input: [0, 0], ask: [0, 0], complexity: [0, 0], pattern: [0, 0] } as Record<string, [number, number]>
  for (const r of rows) for (const [k, ok] of Object.entries(JSON.parse(r.per_question) as Record<string, boolean>)) { q[k][1]++; if (ok) q[k][0]++ }
  return {
    total: rows.length,
    correct: rows.filter((r) => r.correct).length,
    perQuestion: Object.fromEntries(Object.entries(q).map(([k, [ok, n]]) => [k, n ? Math.round((ok / n) * 100) : null])),
    byPattern: rows.map((r) => ({ pattern: r.pattern, patternOk: !!(JSON.parse(r.per_question) as Record<string, boolean>).pattern })),
  }
}
