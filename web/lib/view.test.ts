import { describe, expect, it } from 'vitest'
import { activeFilters, avatarColor, planStats } from './view.ts'

const base = { q: '', sort: 'score' as const, sen: [], place: [], area: [], lang: [], source: [], salary: false, recent: false, plan: false }
const LABELS = { sen: { mid: 'Pleno' }, place: { 'remote-world': 'Remoto mundo' }, area: {}, lang: { '.NET': '.NET / C#' }, source: {} }

describe('activeFilters', () => {
  it('lista vazia sem filtros', () => {
    expect(activeFilters(base, LABELS)).toEqual([])
  })

  it('usa o rótulo amigável e cai no valor cru quando não há rótulo', () => {
    const f = { ...base, place: ['remote-world'], lang: ['.NET'], source: ['Indeed'] }
    expect(activeFilters(f, LABELS).map((x) => x.label)).toEqual(['Remoto mundo', '.NET / C#', 'Indeed'])
  })

  it('inclui os booleanos de "Mais"', () => {
    const f = { ...base, salary: true, recent: true, plan: true }
    expect(activeFilters(f, LABELS).map((x) => x.label)).toEqual(['Com salário', 'Últimos 7 dias', 'Com plano de estudo'])
  })

  it('remove devolve os filtros sem aquele item', () => {
    const f = { ...base, sen: ['mid', 'senior'], salary: true }
    const chips = activeFilters(f, LABELS)
    expect(chips[0].remove(f)).toEqual({ ...f, sen: ['senior'] })
    expect(chips[2].remove(f)).toEqual({ ...f, salary: false })
  })
})

describe('planStats', () => {
  const now = new Date('2026-12-10T12:00:00')
  it('soma tarefas dos planos ativos e acha a próxima entrevista futura', () => {
    const plans = [
      { status: 'active', done: 2, total: 27, interviewDate: '2026-12-20' },
      { status: 'active', done: 1, total: 26, interviewDate: '2026-12-15' },
      { status: 'active', done: 0, total: 5, interviewDate: '2026-12-01' },
      { status: 'archived', done: 9, total: 9, interviewDate: '2026-12-11' },
    ]
    expect(planStats(plans, now)).toEqual({ active: 3, done: 3, total: 58, nextInterview: '2026-12-15' })
  })

  it('sem planos ativos nem datas', () => {
    expect(planStats([], now)).toEqual({ active: 0, done: 0, total: 0, nextInterview: null })
  })
})

describe('avatarColor', () => {
  it('é determinístico e varia entre nomes', () => {
    expect(avatarColor('Arc.dev')).toBe(avatarColor('Arc.dev'))
    const set = new Set(['Arc.dev', 'Grupo Oncar', 'Reddit', 'DPG Media', 'Bridge 351', 'Smartsheet'].map(avatarColor))
    expect(set.size).toBeGreaterThan(2)
  })
})
