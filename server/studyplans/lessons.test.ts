import { describe, it, expect, beforeAll } from 'vitest'
import { getDb } from '../db.ts'
import { parseLesson, checkLinks } from './lessons.ts'

const RAW = '```json\n' + JSON.stringify({
  explanation: '## O que é\nGraphQL é uma linguagem de consulta...',
  code: { lang: 'tsx', src: 'const { data } = useQuery(GET_USER)' },
  quiz: [
    { q: 'O que o useQuery devolve?', options: ['data, loading, error', 'só data', 'uma Promise', 'nada'], answer: 0, explain: 'Devolve estado' },
    { q: 'Mutation serve para?', options: ['ler', 'escrever', 'cache', 'rota'], answer: 1, explain: 'Escrever' },
    { q: 'inválida', options: ['a'], answer: 3 },
  ],
  speak: 'Explain how you would fetch a user with Apollo in React Native.',
  links: [{ title: 'Apollo docs', url: 'https://www.apollographql.com/docs/react/' }, { title: 'ruim', url: 'javascript:alert(1)' }],
}) + '\n```'

describe('mini-lição', () => {
  it('lê a resposta do Claude e descarta pergunta ou link inválido', () => {
    const l = parseLesson(RAW)!
    expect(l.explanation).toMatch(/GraphQL/)
    expect(l.code?.src).toContain('useQuery')
    expect(l.quiz).toHaveLength(2)
    expect(l.quiz[1].answer).toBe(1)
    expect(l.speak).toMatch(/Apollo/)
    expect(l.links).toEqual([{ title: 'Apollo docs', url: 'https://www.apollographql.com/docs/react/' }])
    expect(parseLesson('sem json')).toBeNull()
  })

  it('confere os links e tira os quebrados (nunca link inventado)', async () => {
    const fake = async (u: string) => (u.includes('ok') ? 200 : 404)
    const r = await checkLinks([{ title: 'a', url: 'https://ok.dev/x' }, { title: 'b', url: 'https://dead.dev/y' }], fake)
    expect(r).toEqual([{ title: 'a', url: 'https://ok.dev/x' }])
    const boom = async () => { throw new Error('timeout') }
    expect(await checkLinks([{ title: 'a', url: 'https://ok.dev/x' }], boom)).toEqual([])
  })
})

describe('quiz e fala da lição', () => {
  beforeAll(() => {
    getDb(':memory:')
    getDb().prepare(`INSERT INTO study_plans (id, job_key) VALUES (1, 'k')`).run()
    getDb().prepare(`INSERT INTO plan_tasks (id, plan_id, step, ord, kind, ref, title) VALUES (10, 1, 0, 0, 'lesson', 'GraphQL', 'GraphQL')`).run()
  })
  it('responder o quiz: erradas viram revisão espaçada; com a fala, a tarefa fica feita', async () => {
    const { saveLesson, gradeLesson, markSpoken, lessonReviewDue } = await import('./lessons.ts')
    const { getPlan } = await import('./service.ts')
    saveLesson(10, 'GraphQL', parseLesson(RAW)!, 'sonnet')
    const g = gradeLesson(10, [0, 2])
    expect(g).toMatchObject({ correct: 1, total: 2 })
    const card = getDb().prepare(`SELECT card_id, kind FROM srs WHERE card_id = 'ls:10:1'`).get() as any
    expect(card.kind).toBe('lesson')
    expect(getPlan(1)!.steps[0].tasks[0].status).toBe('todo')
    markSpoken(10)
    expect(getPlan(1)!.steps[0].tasks[0].status).toBe('done')
    expect(lessonReviewDue('2999-01-01').map((c) => c.cardId)).toEqual(['ls:10:1'])
  })
  it('as perguntas da lição não entram na revisão geral (que espera enunciados)', async () => {
    const { dueCards } = await import('../progress/service.ts')
    getDb().prepare(`UPDATE srs SET due = '2000-01-01' WHERE card_id = 'ls:10:1'`).run()
    expect(dueCards().some((c) => c.kind === 'lesson')).toBe(false)
  })
})
