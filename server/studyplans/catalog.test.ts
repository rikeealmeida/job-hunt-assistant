import { describe, it, expect } from 'vitest'
import { buildCatalog, catalogText, validatePlan, type Catalog } from './catalog.ts'

const CAT: Catalog = {
  pattern: { 'two-pointers': 'Two pointers', graphs: 'Grafos' },
  problem: { 'two-sum': 'Two Sum (easy, hashmap)', 'number-of-islands': 'Number of Islands (medium, graphs)' },
  design: { 'mobile-chat-app': 'Mobile chat app' },
  fundamental: { caching: 'Caching' },
  behavioral: { conflict: 'Tell me about a conflict' },
  star: { conflict: 'Tell me about a conflict' },
  phrases: { clarify: 'Esclarecer o problema' },
  recognition: { '': 'Reconhecer padrões' },
  complexity: { '': 'Big O' },
  talk: { '': 'Fala com tempo' },
  mock: { full: 'Simulado completo', behavioral: 'Etapa comportamental', coding: 'Etapa de coding', design: 'Etapa de design' },
}

describe('catálogo', () => {
  it('monta a partir do conteúdo real do app', () => {
    const c = buildCatalog()
    expect(Object.keys(c.pattern).length).toBeGreaterThanOrEqual(10)
    expect(c.problem['two-sum']).toMatch(/Two Sum/)
    expect(Object.keys(c.design).length).toBeGreaterThan(0)
    expect(c.fundamental.caching).toBe('Caching')
    expect(Object.keys(c.behavioral).length).toBeGreaterThan(5)
    expect(c.phrases.clarify).toBeTruthy()
  })
  it('vira texto compacto com tipo e id para o Opus', () => {
    const t = catalogText(CAT)
    expect(t).toContain('problem: two-sum = Two Sum (easy, hashmap)')
    expect(t).toContain('mock: full = Simulado completo')
    expect(t.length).toBeLessThan(6000)
  })
})

const RAW = {
  summary: { asks: ['React Native', 'GraphQL'], strengths: ['RN 5 anos'], gaps: ['GraphQL'] },
  steps: [
    { title: 'Base', goal: 'Algoritmos que caem', tasks: [
      { type: 'problem', ref: 'two-sum', why: 'hashmap aparece muito' },
      { type: 'problem', ref: 'lru-cache', why: 'não existe no app' },
      { type: 'pattern', ref: 'graphs', why: 'vaga cita grafos' },
      { type: 'recognition', why: 'aquecer' },
    ] },
    { title: 'Stack da vaga', goal: 'GraphQL', tasks: [
      { type: 'lesson', topic: 'GraphQL no React Native com Apollo', why: 'requisito: GraphQL' },
      { type: 'design', ref: 'mobile-chat-app', why: 'app em tempo real' },
      { type: 'video', ref: 'x', why: 'tipo inexistente' },
      { type: 'star', ref: 'conflict', why: 'comportamental' },
      { type: 'mock', ref: 'full', why: 'ensaio final' },
    ] },
    { title: 'Vazia', goal: '', tasks: [{ type: 'problem', ref: 'nope', why: '' }] },
  ],
}

describe('validatePlan', () => {
  it('mantém só tarefas que existem no app (ou mini-lições) e mostra o que caiu', () => {
    const { plan, dropped } = validatePlan(RAW, CAT)
    expect(plan.steps.map((s) => s.title)).toEqual(['Base', 'Stack da vaga'])
    expect(plan.steps[0].tasks.map((t) => `${t.type}:${t.ref}`)).toEqual(['problem:two-sum', 'pattern:graphs', 'recognition:'])
    expect(plan.steps[1].tasks[0]).toMatchObject({ type: 'lesson', ref: 'GraphQL no React Native com Apollo', title: 'GraphQL no React Native com Apollo' })
    expect(plan.steps[0].tasks[0].title).toBe('Two Sum (easy, hashmap)')
    expect(dropped.map((d) => `${d.type}:${d.ref}`)).toEqual(['problem:lru-cache', 'video:x', 'problem:nope'])
    expect(plan.summary.gaps).toEqual(['GraphQL'])
  })
  it('limita o tamanho (anti-objetivo: plano gigante) e remove repetidas', () => {
    const many = { summary: {}, steps: [{ title: 'S', goal: '', tasks: [...Array(50)].map((): any => ({ type: 'problem', ref: 'two-sum', why: 'x' })).concat([...Array(40)].map((_, i) => ({ type: 'lesson', topic: `Tema ${i}`, why: 'x' }))) }] }
    const { plan } = validatePlan(many, CAT)
    const all = plan.steps.flatMap((s) => s.tasks)
    expect(all.length).toBeLessThanOrEqual(30)
    expect(all.filter((t) => t.ref === 'two-sum')).toHaveLength(1)
  })
  it('aceita JSON ruim sem quebrar', () => {
    expect(validatePlan(null, CAT).plan.steps).toEqual([])
    expect(validatePlan({ steps: 'x' }, CAT).plan.steps).toEqual([])
  })
})
