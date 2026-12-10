import { describe, it, expect, beforeAll } from 'vitest'
import { getDb } from '../db.ts'
import type { Plan } from './catalog.ts'

const PLAN: Plan = {
  summary: { asks: ['React Native'], strengths: ['RN'], gaps: ['GraphQL'] },
  steps: [
    { title: 'Base', goal: 'algoritmos', tasks: [
      { type: 'problem', ref: 'two-sum', title: 'Two Sum', why: 'hashmap' },
      { type: 'pattern', ref: 'graphs', title: 'Grafos', why: 'grafos' },
      { type: 'fundamental', ref: 'caching', title: 'Caching', why: 'cache' },
    ] },
    { title: 'Stack', goal: 'GraphQL', tasks: [
      { type: 'lesson', ref: 'GraphQL com Apollo', title: 'GraphQL com Apollo', why: 'requisito' },
      { type: 'star', ref: 'conflict', title: 'Conflito', why: 'comportamental' },
    ] },
  ],
}

beforeAll(() => {
  getDb(':memory:')
  getDb().prepare(`INSERT INTO jobs (key, source, title, company, location, url, description, posted_at, score, reasons) VALUES ('acme|rn', 'x', 'Mid RN Dev', 'Acme', 'Remote', 'https://e.com/j', 'desc', '2026-12-01', 80, '[]')`).run()
})
const S = () => import('./service.ts')
const ev = (kind: string, ref: string | null, ts = '2999-01-01 10:00:00') => getDb().prepare('INSERT INTO events(kind, ref, xp, ts) VALUES (?, ?, 0, ?)').run(kind, ref, ts)

describe('planos de estudo', () => {
  let id = 0
  it('cria o plano com etapas e tarefas, e lista com progresso', async () => {
    const { createPlan, getPlan, listPlans } = await S()
    id = createPlan('acme|rn', PLAN, { titleOnly: false, model: 'opus', dropped: [] })
    const p = getPlan(id)!
    expect(p.job.company).toBe('Acme')
    expect(p.steps).toHaveLength(2)
    expect(p.steps[0].tasks.map((t: any) => t.status)).toEqual(['todo', 'todo', 'todo'])
    const l = listPlans()
    expect(l[0]).toMatchObject({ id, status: 'active', done: 0, total: 5 })
    expect(l[0].next?.title).toBe('Two Sum')
  })

  it('marca como feita pelo que ele faz nas telas (eventos depois da criação)', async () => {
    const { getPlan, syncDone } = await S()
    ev('problem_solved', 'two-sum', '2000-01-01 10:00:00') // antes do plano: não conta
    syncDone(id)
    expect(getPlan(id)!.steps[0].tasks[0].status).toBe('todo')
    ev('problem_solved', 'two-sum')
    ev('star_spoken', 'conflict:2999-01-01')
    syncDone(id)
    const p = getPlan(id)!
    expect(p.steps[0].tasks[0].status).toBe('done')
    expect(p.steps[1].tasks[1].status).toBe('done')
    expect(p.steps[0].tasks[1].status).toBe('todo')
  })

  it('pular, desfazer e marcar manualmente; pulada sai da contagem', async () => {
    const { getPlan, setTaskStatus, listPlans } = await S()
    const t = getPlan(id)!.steps[0].tasks
    setTaskStatus(t[1].id, 'skipped')
    setTaskStatus(t[2].id, 'done')
    expect(listPlans()[0]).toMatchObject({ done: 3, total: 4 })
    setTaskStatus(t[1].id, 'todo')
    expect(listPlans()[0]).toMatchObject({ done: 3, total: 5 })
  })

  it('gerar de novo: nova versão, anterior arquivada, feitas continuam feitas', async () => {
    const { createPlan, getPlan, listPlans } = await S()
    const id2 = createPlan('acme|rn', PLAN, { titleOnly: false, model: 'opus', dropped: [] })
    expect(getPlan(id)!.status).toBe('archived')
    const p2 = getPlan(id2)!
    expect(p2.version).toBe(2)
    expect(p2.steps[0].tasks[0].status).toBe('done')
    expect(p2.steps[0].tasks[1].status).toBe('todo')
    expect(listPlans().filter((p: any) => p.status === 'active')).toHaveLength(1)
    id = id2
  })

  it('próximas tarefas para a tela Hoje', async () => {
    const { nextTasks } = await S()
    const n = nextTasks(3)
    expect(n.length).toBeGreaterThan(0)
    expect(n[0]).toMatchObject({ planId: id, title: 'Grafos' })
  })

  it('as próximas tarefas aparecem na tela Hoje com link para a tela certa', async () => {
    const { todayPlan } = await import('../progress/service.ts')
    const t = (todayPlan() as any).tasks ?? todayPlan()
    const mine = (Array.isArray(t) ? t : []).filter((x: any) => String(x.id).startsWith('plan:'))
    expect(mine.length).toBeGreaterThan(0)
    expect(mine[0]).toMatchObject({ label: expect.stringContaining('Grafos'), href: '/padroes/graphs' })
  })

  it('reorganizar até a entrevista: aplica ordem e corta (oculta) as secundárias', async () => {
    const { getPlan, setInterviewDate, applyReorg, listPlans, setTaskStatus } = await S()
    setTaskStatus(getPlan(id)!.steps[0].tasks[2].id, 'todo')
    setInterviewDate(id, '2999-02-01')
    const todo = getPlan(id)!.steps.flatMap((s: any) => s.tasks).filter((t: any) => t.status === 'todo')
    applyReorg(id, { order: [todo[1].id, todo[0].id], cut: [todo[2].id] })
    const p = getPlan(id)!
    expect(p.interviewDate).toBe('2999-02-01')
    const flat = p.steps.flatMap((s: any) => s.tasks)
    expect(flat.find((t: any) => t.id === todo[2].id).status).toBe('cut')
    const order = flat.filter((t: any) => t.status === 'todo').map((t: any) => t.id)
    expect(order.slice(0, 2)).toEqual([todo[1].id, todo[0].id])
    expect(listPlans()[0].total).toBe(4)
  })

  it('terminar todas as tarefas conclui o plano com bônus de XP (uma vez)', async () => {
    const { getPlan, setTaskStatus } = await S()
    for (const t of getPlan(id)!.steps.flatMap((s: any) => s.tasks)) if (t.status === 'todo') setTaskStatus(t.id, 'done')
    expect(getPlan(id)!.status).toBe('done')
    const xp = getDb().prepare(`SELECT COUNT(*) AS n FROM events WHERE kind = 'study_plan_done' AND xp > 0`).get() as { n: number }
    expect(xp.n).toBe(1)
  })
})

describe('proposta de reorganização', () => {
  it('só aceita ids de tarefas a fazer; o que não veio em order nem cut vai para o fim', async () => {
    const { parseReorg } = await import('./service.ts')
    const r = parseReorg('```json\n{"order":[3,1,99],"cut":[2,77],"note":"corte do secundário"}\n```', [1, 2, 3, 4])
    expect(r).toEqual({ order: [3, 1, 4], cut: [2], note: 'corte do secundário' })
    expect(parseReorg('lixo', [1, 2])).toBeNull()
  })
})
