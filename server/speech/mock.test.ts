import { describe, it, expect, beforeAll } from 'vitest'
import { getDb } from '../db.ts'

beforeAll(() => { getDb(':memory:') })
const M = () => import('./mock.ts')
const S = () => import('./service.ts')

describe('simulado', () => {
  it('comportamental: 2 perguntas, preferindo as que têm história ligada', async () => {
    const { createMock, getMock } = await M()
    const { saveStory, linkStory } = await S()
    const sid = saveStory({ title: 'x', situation: '', task: '', action: '', result: '', metrics: '', themes: [] })
    linkStory('bh-05', sid, 'me')
    linkStory('bh-09', sid, 'me')
    const id = createMock(['behavioral'], () => 0.5)
    const m = getMock(id)!
    expect(m.data.stages).toEqual(['behavioral'])
    expect(m.data.behavioral!.questions.sort()).toEqual(['bh-05', 'bh-09'])
    expect(m.data.coding).toBeUndefined()
  })

  it('coding: problema medium, preferindo os não resolvidos', async () => {
    const { createMock, getMock } = await M()
    getDb().prepare("INSERT INTO problem_state(problem_id, solved) VALUES ('group-anagrams', 1)").run()
    const id = createMock(['coding', 'design'], () => 0)
    const m = getMock(id)!
    expect(m.data.coding!.problemId).not.toBe('group-anagrams')
    const { loadProblem } = await import('../content.ts')
    expect(loadProblem(m.data.coding!.problemId)!.difficulty).toBe('medium')
    expect(m.data.design!.id).toBeTruthy()
    expect(m.data.stages).toEqual(['coding', 'design'])
  })

  it('ordem fixa das etapas e rejeita etapa inválida', async () => {
    const { createMock, getMock } = await M()
    const id = createMock(['design', 'behavioral', 'x' as any])
    expect(getMock(id)!.data.stages).toEqual(['behavioral', 'design'])
    expect(() => createMock([])).toThrow()
  })
})

describe('normalizeReport', () => {
  it('limita notas a 1–4, zera critérios de etapas não feitas e valida a decisão', async () => {
    const { normalizeReport } = await M()
    const r = normalizeReport({ scores: { communication: 5, problemSolving: 2.4, code: 0, testing: 3, complexity: '3', star: 4, fluency: 2 }, decision: 'Lean hire' }, ['behavioral'])
    expect(r.scores).toEqual({ communication: 4, problemSolving: null, code: null, testing: null, complexity: null, star: 4, fluency: 2 })
    expect(r.decision).toBe('Lean hire')
    expect(normalizeReport({ decision: 'Strong hire!!' }, ['coding']).decision).toBeNull()
    expect(normalizeReport(null, ['coding']).scores.code).toBeNull()
  })
})
