import { describe, it, expect, beforeAll } from 'vitest'
import { getDb } from '../db.ts'

beforeAll(() => {
  getDb(':memory:')
  const ins = getDb().prepare(`INSERT INTO jobs (key, source, title, company, location, url, description, posted_at, score, reasons) VALUES (?, 'x', ?, 'Acme', 'Remote', 'https://example.com/j', 'desc', '2026-12-01', ?, '[]')`)
  ins.run('acme|rn', 'Senior React Native', 92)
  ins.run('acme|flutter', 'Senior Flutter', 85)
})
const F = () => import('./funnel.ts')

describe('funil', () => {
  it('follow-up: 7 dias nas etapas ativas, nenhum nas finais', async () => {
    const { nextFollowup } = await F()
    expect(nextFollowup('applied', '2026-12-04')).toBe('2026-12-11')
    expect(nextFollowup('interview', '2026-12-04')).toBe('2026-12-11')
    expect(nextFollowup('offer', '2026-12-04')).toBeNull()
    expect(nextFollowup('rejected', '2026-12-04')).toBeNull()
  })

  it('aplicar cria a candidatura, muda o status da vaga e agenda follow-up', async () => {
    const { apply, listApplications, followupsDue } = await F()
    apply('acme|rn', '2026-12-04')
    const a = listApplications()
    expect(a).toHaveLength(1)
    expect(a[0]).toMatchObject({ job_key: 'acme|rn', stage: 'applied', next_followup: '2026-12-11', title: 'Senior React Native', url: 'https://example.com/j' })
    expect((getDb().prepare(`SELECT status FROM jobs WHERE key = 'acme|rn'`).get() as any).status).toBe('applied')
    expect(followupsDue('2026-12-10')).toHaveLength(0)
    expect(followupsDue('2026-12-11').map((x) => x.job_key)).toEqual(['acme|rn'])
  })

  it('mudar etapa registra histórico; follow-up feito adia 7 dias; oferta encerra lembretes', async () => {
    const { setStage, followedUp, listApplications, followupsDue } = await F()
    followedUp('acme|rn', '2026-12-11')
    expect(listApplications()[0].next_followup).toBe('2026-12-18')
    setStage('acme|rn', 'interview', '2026-12-15')
    let a = listApplications()[0]
    expect(a.stage).toBe('interview')
    expect(a.next_followup).toBe('2026-12-22')
    expect(a.history.map((h: any) => h.stage)).toEqual(['applied', 'followup', 'interview'])
    setStage('acme|rn', 'offer', '2026-12-20')
    a = listApplications()[0]
    expect(a.next_followup).toBeNull()
    expect(followupsDue('2027-01-30')).toHaveLength(0)
    expect(() => setStage('acme|rn', 'banana' as any, '2026-12-20')).toThrow()
  })

  it('anotações e voltar para "novas" remove do funil', async () => {
    const { apply, saveNotes, listApplications, unapply } = await F()
    apply('acme|flutter', '2026-12-05')
    saveNotes('acme|flutter', 'recrutadora: Ana; próxima conversa sexta')
    expect(listApplications().find((x) => x.job_key === 'acme|flutter')!.notes).toMatch(/Ana/)
    unapply('acme|flutter')
    expect(listApplications().find((x) => x.job_key === 'acme|flutter')).toBeUndefined()
    expect((getDb().prepare(`SELECT status FROM jobs WHERE key = 'acme|flutter'`).get() as any).status).toBe('new')
  })
})

describe('alertas', () => {
  it('avisa só vagas novas acima do mínimo, uma única vez', async () => {
    const { pickAlerts, markAlerted } = await import('./alerts.ts')
    const rows = [{ key: 'a', title: 'A', company: 'X', score: 95 }, { key: 'b', title: 'B', company: 'Y', score: 89 }, { key: 'c', title: 'C', company: 'Z', score: 90 }]
    expect(pickAlerts(rows, 90).map((r) => r.key)).toEqual(['a', 'c'])
    markAlerted(['a'])
    expect(pickAlerts(rows, 90).map((r) => r.key)).toEqual(['c'])
  })
  it('a notificação passa os textos como argumentos (sem shell)', async () => {
    const { notifyArgs } = await import('./alerts.ts')
    const a = notifyArgs('Vaga 95: "Senior" $(rm -rf ~)', 'Acme')
    expect(a[0]).toBe('-e')
    expect(a.join(' ')).not.toContain('rm -rf ~)"')
    expect(a.slice(-2)).toEqual(['Vaga 95: "Senior" $(rm -rf ~)', 'Acme'])
  })
})

describe('checkAlerts', () => {
  it('vagas que já existiam não avisam; uma nova ≥ 90 avisa uma vez e entra na fila do app', async () => {
    const { checkAlerts } = await import('./service.ts')
    const { takePendingAlerts } = await import('./alerts.ts')
    getDb().prepare(`UPDATE jobs SET status = 'new', posted_at = date('now') WHERE key = 'acme|rn'`).run()
    expect(checkAlerts()).toEqual([]) // primeira vez: só registra as existentes
    getDb().prepare(`INSERT INTO jobs (key, source, title, company, location, url, description, posted_at, score, reasons) VALUES ('globex|rn', 'x', 'Staff RN', 'Globex', 'Remote', 'https://example.com/g', '', date('now'), 96, '[]')`).run()
    expect(checkAlerts().map((r) => r.key)).toEqual(['globex|rn'])
    expect(checkAlerts()).toEqual([])
    expect(takePendingAlerts().map((r) => r.key)).toEqual(['globex|rn'])
    expect(takePendingAlerts()).toEqual([])
  })
})

describe('Hoje: follow-ups', () => {
  it('follow-ups vencidos viram tarefa na sessão de hoje', async () => {
    const { apply } = await F()
    const { addDays } = await import('../progress/logic.ts')
    const { today } = await import('../db.ts')
    getDb().prepare(`UPDATE jobs SET status = 'new' WHERE key = 'globex|rn'`).run()
    apply('globex|rn', addDays(today(), -8))
    const { todayPlan } = await import('../progress/service.ts')
    const t = todayPlan().tasks.find((x: any) => x.id === 'followups')
    expect(t?.label).toMatch(/follow-up/i)
    expect(t?.href).toBe('/vagas?aba=funil')
  })
})
