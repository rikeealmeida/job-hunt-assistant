import { describe, it, expect, beforeAll } from 'vitest'
import { getDb } from '../db.ts'
import type { RuralData } from './rural.ts'
import type { RawJob } from './types.ts'

const DATA: RuralData = {
  checkedAt: '2026-12-06',
  communities: [{
    id: 'north-bay', name: 'North Bay', province: 'ON', localities: ['North Bay'],
    techOccupations: [{ noc: '21232', title: 'Software developers and programmers', year: 2026 }],
    employers: [{ name: 'Nipissing Software Inc.' }], employersComplete: true, links: {}, status: 'ok', checkedAt: '2026-12-06',
  }],
}
const today = new Date().toISOString().slice(0, 10)
const job = (p: Partial<RawJob>): RawJob => ({
  source: 'Job Bank', sourceId: Math.random().toString(), title: 'software developer', company: 'Nipissing Software', location: 'North Bay (ON)',
  url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/1', description: '', postedAt: today, tags: ['noc:21232'], ...p,
})

beforeAll(() => { getDb(':memory:') })
const S = () => import('./service.ts')

describe('vagas do programa rural no banco', () => {
  it('grava o resultado rural e lista agrupado por comunidade', async () => {
    const { upsertJobs, listRural } = await S()
    upsertJobs([job({}), job({ company: 'Random Corp', title: 'Java Developer' }), job({ location: 'Toronto (ON)', company: 'Toronto Co', title: 'Cook' })], DATA)
    const r = listRural()
    expect(r).toHaveLength(2)
    expect(r[0].rural.status).toBe('eligible')
    expect(r[0].rural.communityName).toBe('North Bay')
    expect(r[0].score).toBeGreaterThanOrEqual(85)
    expect(r[1].rural.status).toBe('almost')
    expect(r.every((j: any) => Array.isArray(j.reasons))).toBe(true)
  })

  it('reavalia tudo quando a lista muda', async () => {
    const { rescoreAll, listRural } = await S()
    const none = { ...DATA, communities: [{ ...DATA.communities[0], employers: [] as any[], status: 'sem-lista-publicada' as const }] }
    rescoreAll(none)
    expect(listRural().every((j: any) => j.rural.status === 'almost')).toBe(true)
    rescoreAll(DATA)
    expect(listRural()[0].rural.status).toBe('eligible')
  })
})
