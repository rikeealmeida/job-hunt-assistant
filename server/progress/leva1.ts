// Lógica pura da Leva 1: roteiro de 3 perguntas, escada de dicas, domínio e fila de refazer.
import { PLAN_ASK, PLAN_INPUT, PLAN_QUESTIONS, type PlanQuestion, type ProblemPlanKey } from '../../shared/content.ts'
import { addDays, XP } from './logic.ts'

type Difficulty = 'easy' | 'medium' | 'hard'
export type PlanAnswers = Record<PlanQuestion, string> & { bigO?: string; inputNote?: string; askNote?: string }

export function gradePlan(key: ProblemPlanKey, answers: Partial<PlanAnswers>) {
  const perQuestion = Object.fromEntries(PLAN_QUESTIONS.map((q) => [q, !!answers[q] && key[q].accept.includes(answers[q]!)])) as Record<PlanQuestion, boolean>
  const wrong = PLAN_QUESTIONS.filter((q) => !perQuestion[q]).map((q) => ({ q, nudge: key[q].nudge }))
  return { correct: wrong.length === 0, perQuestion, wrong }
}

/** Multiplicador de XP pelo total de dicas da tentativa (degraus fixos + Dica inteligente). */
export function hintMultiplier(hints: number): number {
  if (hints <= 0) return 2
  if (hints <= 2) return 1.5
  if (hints <= 4) return 1
  return 0.6
}

export function planStreak(history: boolean[]): number {
  let n = 0
  for (let i = history.length - 1; i >= 0 && history[i]; i--) n++
  return n
}

export const canSkipPlan = (history: boolean[]) => planStreak(history) >= 5

export function weakestPlanPattern(plans: { pattern: string; patternOk: boolean }[], min = 3): string | null {
  const by = new Map<string, { ok: number; n: number }>()
  for (const p of plans) {
    const s = by.get(p.pattern) ?? { ok: 0, n: 0 }
    s.n++
    if (p.patternOk) s.ok++
    by.set(p.pattern, s)
  }
  let best: string | null = null
  let rate = Infinity
  for (const [pattern, s] of by) {
    if (s.n < min) continue
    const r = s.ok / s.n
    if (r < rate) { rate = r; best = pattern }
  }
  return best
}

const MAX_GAP = 30_000

/** Tempo ativo a partir dos heartbeats (ms epoch, em ordem). Intervalos maiores que 30s contam 30s. */
export function activeMs(beats: number[]): number {
  let total = 0
  for (let i = 1; i < beats.length; i++) total += Math.min(MAX_GAP, Math.max(0, beats[i] - beats[i - 1]))
  return total
}

export const TARGET_MIN: Record<Difficulty, number> = { easy: 15, medium: 25, hard: 40 }

export type PlanOutcome = 'correct' | 'wrong' | 'skipped' | 'none'

export function attemptMasters(a: { difficulty: Difficulty; hints: number; solutionSeen: boolean; plan: PlanOutcome; activeMs: number }): boolean {
  return a.hints === 0 && !a.solutionSeen && (a.plan === 'correct' || a.plan === 'skipped') && a.activeMs <= TARGET_MIN[a.difficulty] * 60_000
}

export interface RedoState { mastered: boolean; redoStep: number }

export function nextRedo(s: RedoState, masteredNow: boolean, today: string): RedoState & { redoDue: string | null } {
  if (masteredNow) return s.mastered ? { mastered: true, redoStep: 0, redoDue: null } : { mastered: true, redoStep: 0, redoDue: addDays(today, 25) }
  if (s.mastered || s.redoStep === 0) return { mastered: false, redoStep: 1, redoDue: addDays(today, 3) }
  return { mastered: false, redoStep: s.redoStep + 1, redoDue: addDays(today, 7) }
}

export function problemXp(a: { difficulty: Difficulty; hints: number; solutionSeen: boolean; isRedo: boolean; masteredNow: boolean }): number {
  if (a.solutionSeen) return 0
  const base = XP.problem[a.difficulty]
  let xp = base * hintMultiplier(a.hints)
  if (a.isRedo) xp *= 0.5
  if (a.masteredNow) xp += base
  return Math.round(xp)
}

export function spreadDue(ids: string[], today: string, perDay = 2): Record<string, string> {
  return Object.fromEntries(ids.map((id, i) => [id, addDays(today, Math.floor(i / perDay))]))
}

export function planComment(a: Partial<PlanAnswers>, _lang: 'ts' | 'dart' | 'cs'): string {
  // as três linguagens usam // para comentário de linha
  const label = <T extends Record<string, string>>(m: T, k?: string) => (k && (m as Record<string, string>)[k]) || k || '?'
  const lines = [
    'PLANO',
    `recebo: ${label(PLAN_INPUT, a.input)}${a.inputNote ? ` (${a.inputNote})` : ''}`,
    `pedem: ${label(PLAN_ASK, a.ask)}${a.askNote ? ` (${a.askNote})` : ''}`,
    `complexidade-alvo: ${a.complexity ?? '?'}`,
    `padrão: ${a.pattern ?? '?'}`,
    `Big O: ${a.bigO || '?'}`,
  ]
  return lines.map((l) => `// ${l}`).join('\n')
}
