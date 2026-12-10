import { describe, it, expect, beforeAll } from 'vitest'
import { getDb } from '../db.ts'
import { addDays } from './logic.ts'

// banco em memória: precisa ser criado antes de qualquer módulo usar getDb()
beforeAll(() => { getDb(':memory:') })

const A = () => import('./attempts.ts')
const S = () => import('./service.ts')
const T0 = Date.parse('2026-12-04T10:00:00')
const DAY = '2026-12-04'

const okPlan = { input: 'array', ask: 'pair', complexity: 'O(n)', pattern: 'hashmap', bigO: 'O(n) time' }

describe('attempts (two-sum, easy)', () => {
  it('a new problem starts a counted attempt that needs a plan', async () => {
    const { attemptView } = await A()
    const v = attemptView('two-sum', 'hashmap', T0, DAY)
    expect(v.counted).toBe(true)
    expect(v.isRedo).toBe(false)
    expect(v.needsPlan).toBe(true)
    expect(v.canSkip).toBe(false)
  })

  it('a wrong first plan returns nudges and stays wrong even after fixing it', async () => {
    const { submitPlan, attemptView } = await A()
    const r1 = submitPlan('two-sum', { ...okPlan, input: 'grid' }, false, T0, DAY)
    expect(r1.correct).toBe(false)
    expect(r1.wrong.map((w) => w.q)).toEqual(['input'])
    expect(r1.wrong[0].nudge.length).toBeGreaterThan(5)
    expect(attemptView('two-sum', 'hashmap', T0, DAY).needsPlan).toBe(true)
    const r2 = submitPlan('two-sum', okPlan, false, T0, DAY)
    expect(r2.correct).toBe(true)
    const v = attemptView('two-sum', 'hashmap', T0, DAY)
    expect(v.needsPlan).toBe(false)
    expect(v.plan).toBe('wrong')
  })

  it('proceeding anyway with a wrong plan unlocks the editor as wrong', async () => {
    const { submitPlan, attemptView } = await A()
    submitPlan('valid-palindrome', { input: 'grid', ask: 'pair', complexity: 'O(n²)', pattern: 'dp' }, true, T0, DAY)
    const v = attemptView('valid-palindrome', 'two-pointers', T0, DAY)
    expect(v.needsPlan).toBe(false)
    expect(v.plan).toBe('wrong')
  })

  it('a non-mastered solve schedules a redo in 3 days and the redo attempt starts blank', async () => {
    const { finishSubmit, attemptView } = await A()
    const { saveCode, getCode, problemState } = await S()
    saveCode('two-sum', 'ts', 'function twoSum() { return [0,1] }')
    const r = finishSubmit('two-sum', 'easy', 'ts', true, false, T0 + 60_000, DAY)
    expect(r.mastered).toBe(false)
    expect(r.xp).toBe(80) // 40 * 2 (sem dicas), plano errado → não domina
    const st = problemState('two-sum') as any
    expect(st.solved).toBe(1)
    expect(st.redo_due).toBe(addDays(DAY, 3))
    expect(st.last_attempt_reason).toContain('plano')
    // antes do vencimento: prática livre, não conta
    expect(attemptView('two-sum', 'hashmap', T0 + 86_400_000, addDays(DAY, 1)).counted).toBe(false)
    // no vencimento: tentativa de refazer, editor em branco
    const v = attemptView('two-sum', 'hashmap', T0 + 3 * 86_400_000, addDays(DAY, 3))
    expect(v.isRedo).toBe(true)
    expect(v.counted).toBe(true)
    expect(v.needsPlan).toBe(true)
    expect(getCode('two-sum', 'ts')).toBeUndefined()
  })

  it('a perfect redo masters the problem and schedules a confirmation', async () => {
    const { submitPlan, heartbeat, finishSubmit } = await A()
    const { problemState } = await S()
    const t = T0 + 3 * 86_400_000
    const day = addDays(DAY, 3)
    submitPlan('two-sum', okPlan, false, t, day)
    for (let i = 1; i <= 20; i++) heartbeat('two-sum', t + i * 15_000)
    const r = finishSubmit('two-sum', 'easy', 'ts', true, false, t + 20 * 15_000, day)
    expect(r.mastered).toBe(true)
    expect(r.xp).toBe(80) // redo: 40*2*0.5 + bônus 40
    const st = problemState('two-sum') as any
    expect(st.mastered).toBe(1)
    expect(st.redo_due).toBe(addDays(day, 25))
  })

  it('hints count per attempt and 5 fixed steps unlock the solution', async () => {
    const { revealStep, claudeHint, attemptView, solutionUnlocked } = await A()
    attemptView('house-robber', 'dp', T0, DAY)
    revealStep('house-robber', 2, T0)
    claudeHint('house-robber', T0)
    let v = attemptView('house-robber', 'dp', T0, DAY)
    expect(v.steps).toBe(2)
    expect(v.hints).toBe(3)
    expect(solutionUnlocked('house-robber')).toBe(false)
    revealStep('house-robber', 5, T0)
    v = attemptView('house-robber', 'dp', T0, DAY)
    expect(v.steps).toBe(5)
    expect(solutionUnlocked('house-robber')).toBe(true)
  })

  it('an attempt idle for 12h is abandoned and a new one starts', async () => {
    const { attemptView } = await A()
    const a = attemptView('flood-fill', 'dfs', T0, DAY).id
    expect(attemptView('flood-fill', 'dfs', T0 + 11 * 3_600_000, DAY).id).toBe(a)
    expect(attemptView('flood-fill', 'dfs', T0 + 24 * 3_600_000, DAY).id).not.toBe(a)
  })

  it('migrates previously solved problems into the redo queue, 2 per day', async () => {
    const { migrateLeva1 } = await A()
    const db = getDb()
    for (const id of ['subsets', 'permutations', 'three-sum']) db.prepare('INSERT OR REPLACE INTO problem_state(problem_id, solved) VALUES (?, 1)').run(id)
    migrateLeva1(DAY)
    const due = (id: string) => (db.prepare('SELECT redo_due FROM problem_state WHERE problem_id = ?').get(id) as any).redo_due
    expect([due('permutations'), due('subsets'), due('three-sum')].sort()).toEqual([DAY, DAY, addDays(DAY, 1)])
    // idempotente
    migrateLeva1(addDays(DAY, 5))
    expect(due('three-sum') <= addDays(DAY, 1)).toBe(true)
  })
})
