import { describe, it, expect } from 'vitest'
import {
  gradePlan, hintMultiplier, planStreak, canSkipPlan, weakestPlanPattern, activeMs, TARGET_MIN,
  attemptMasters, nextRedo, problemXp, spreadDue, planComment,
} from './leva1.ts'
import type { ProblemPlanKey } from '../../shared/content.ts'

const key: ProblemPlanKey = {
  input: { accept: ['array'], nudge: 'A entrada vem ordenada?' },
  ask: { accept: ['pair'], nudge: 'Quantos elementos compõem a resposta?' },
  complexity: { accept: ['O(n)'], nudge: 'Com n = 10^4, quanto custa comparar todos com todos?' },
  pattern: { accept: ['hashmap', 'two-pointers'], nudge: 'O que você precisa lembrar enquanto percorre?' },
}

describe('gradePlan', () => {
  it('is correct only when all four answers are accepted', () => {
    const g = gradePlan(key, { input: 'array', ask: 'pair', complexity: 'O(n)', pattern: 'two-pointers' })
    expect(g.correct).toBe(true)
    expect(g.wrong).toEqual([])
  })
  it('returns the nudge (never the answer) for each wrong question', () => {
    const g = gradePlan(key, { input: 'string', ask: 'pair', complexity: 'O(n²)', pattern: 'hashmap' })
    expect(g.correct).toBe(false)
    expect(g.perQuestion).toEqual({ input: false, ask: true, complexity: false, pattern: true })
    expect(g.wrong).toEqual([
      { q: 'input', nudge: 'A entrada vem ordenada?' },
      { q: 'complexity', nudge: 'Com n = 10^4, quanto custa comparar todos com todos?' },
    ])
  })
  it('treats missing answers as wrong', () => {
    expect(gradePlan(key, { input: 'array', ask: 'pair', complexity: 'O(n)' } as any).correct).toBe(false)
  })
})

describe('hintMultiplier', () => {
  it('follows the 0 / 1-2 / 3-4 / 5+ bands', () => {
    expect(hintMultiplier(0)).toBe(2)
    expect(hintMultiplier(1)).toBe(1.5)
    expect(hintMultiplier(2)).toBe(1.5)
    expect(hintMultiplier(3)).toBe(1)
    expect(hintMultiplier(4)).toBe(1)
    expect(hintMultiplier(5)).toBe(0.6)
    expect(hintMultiplier(9)).toBe(0.6)
  })
})

describe('plan streak / skip', () => {
  it('counts trailing correct plans (oldest first)', () => {
    expect(planStreak([true, false, true, true])).toBe(2)
    expect(planStreak([])).toBe(0)
  })
  it('allows skipping after 5 correct in a row', () => {
    expect(canSkipPlan([true, true, true, true])).toBe(false)
    expect(canSkipPlan([false, true, true, true, true, true])).toBe(true)
  })
})

describe('weakestPlanPattern', () => {
  it('needs at least 3 plans for a pattern to count', () => {
    expect(weakestPlanPattern([{ pattern: 'dfs', patternOk: false }, { pattern: 'dfs', patternOk: false }])).toBeNull()
  })
  it('returns the pattern with the lowest pattern accuracy', () => {
    const plans = [
      ...Array(3).fill({ pattern: 'dfs', patternOk: true }),
      { pattern: 'bfs', patternOk: false }, { pattern: 'bfs', patternOk: true }, { pattern: 'bfs', patternOk: false },
      { pattern: 'dp', patternOk: false }, { pattern: 'dp', patternOk: false },
    ]
    expect(weakestPlanPattern(plans)).toBe('bfs')
  })
})

describe('activeMs', () => {
  it('sums heartbeat gaps, capping each gap at 30s (tab hidden / closed)', () => {
    const t0 = 1_000_000
    expect(activeMs([t0, t0 + 15_000, t0 + 30_000, t0 + 3_600_000, t0 + 3_615_000])).toBe(15_000 + 15_000 + 30_000 + 15_000)
  })
  it('is 0 with fewer than 2 beats', () => {
    expect(activeMs([])).toBe(0)
    expect(activeMs([5])).toBe(0)
  })
})

describe('attemptMasters', () => {
  const base = { difficulty: 'medium' as const, hints: 0, solutionSeen: false, plan: 'correct' as const, activeMs: 20 * 60_000 }
  it('requires no hints, no solution, a correct (or earned-skip) plan and the time target', () => {
    expect(TARGET_MIN).toEqual({ easy: 15, medium: 25, hard: 40 })
    expect(attemptMasters(base)).toBe(true)
    expect(attemptMasters({ ...base, plan: 'skipped' })).toBe(true)
    expect(attemptMasters({ ...base, hints: 1 })).toBe(false)
    expect(attemptMasters({ ...base, solutionSeen: true })).toBe(false)
    expect(attemptMasters({ ...base, plan: 'wrong' })).toBe(false)
    expect(attemptMasters({ ...base, plan: 'none' })).toBe(false)
    expect(attemptMasters({ ...base, activeMs: 26 * 60_000 })).toBe(false)
  })
})

describe('nextRedo', () => {
  const today = '2026-12-04'
  it('first non-mastered solve → redo in 3 days', () => {
    expect(nextRedo({ mastered: false, redoStep: 0 }, false, today)).toEqual({ mastered: false, redoStep: 1, redoDue: '2026-12-07' })
  })
  it('subsequent misses → every 7 days', () => {
    expect(nextRedo({ mastered: false, redoStep: 1 }, false, today)).toEqual({ mastered: false, redoStep: 2, redoDue: '2026-12-11' })
    expect(nextRedo({ mastered: false, redoStep: 4 }, false, today)).toEqual({ mastered: false, redoStep: 5, redoDue: '2026-12-11' })
  })
  it('mastering schedules one confirmation in 25 days', () => {
    expect(nextRedo({ mastered: false, redoStep: 2 }, true, today)).toEqual({ mastered: true, redoStep: 0, redoDue: '2026-12-29' })
  })
  it('passing the confirmation ends the queue', () => {
    expect(nextRedo({ mastered: true, redoStep: 0 }, true, today)).toEqual({ mastered: true, redoStep: 0, redoDue: null })
  })
  it('failing the confirmation loses the seal and restarts at 3 days', () => {
    expect(nextRedo({ mastered: true, redoStep: 0 }, false, today)).toEqual({ mastered: false, redoStep: 1, redoDue: '2026-12-07' })
  })
})

describe('problemXp', () => {
  it('applies the hint multiplier to the base', () => {
    expect(problemXp({ difficulty: 'easy', hints: 0, solutionSeen: false, isRedo: false, masteredNow: false })).toBe(80)
    expect(problemXp({ difficulty: 'medium', hints: 3, solutionSeen: false, isRedo: false, masteredNow: false })).toBe(80)
  })
  it('gives 0 if the solution was seen', () => {
    expect(problemXp({ difficulty: 'hard', hints: 0, solutionSeen: true, isRedo: false, masteredNow: false })).toBe(0)
  })
  it('halves on a redo and adds the base as a mastery bonus', () => {
    // medium: 80 * 2 * 0.5 + 80
    expect(problemXp({ difficulty: 'medium', hints: 0, solutionSeen: false, isRedo: true, masteredNow: true })).toBe(160)
    // first-attempt mastery: 40 * 2 + 40
    expect(problemXp({ difficulty: 'easy', hints: 0, solutionSeen: false, isRedo: false, masteredNow: true })).toBe(120)
  })
})

describe('spreadDue', () => {
  it('spreads items at most N per day starting today', () => {
    expect(spreadDue(['a', 'b', 'c', 'd', 'e'], '2026-12-04', 2)).toEqual({
      a: '2026-12-04', b: '2026-12-04', c: '2026-12-05', d: '2026-12-05', e: '2026-12-06',
    })
  })
})

describe('planComment', () => {
  const answers = { input: 'array', ask: 'pair', complexity: 'O(n)', pattern: 'hashmap', bigO: 'O(n) time, O(n) space' }
  it('renders a comment block in the language syntax', () => {
    const ts = planComment(answers, 'ts')
    expect(ts.split('\n')[0]).toBe('// PLANO')
    expect(ts).toContain('// recebo: array / lista')
    expect(ts).toContain('// padrão: hashmap')
    expect(ts).toContain('// Big O: O(n) time, O(n) space')
    expect(planComment(answers, 'cs').startsWith('// PLANO')).toBe(true)
    expect(planComment(answers, 'dart').startsWith('// PLANO')).toBe(true)
  })
})
