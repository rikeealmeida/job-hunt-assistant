import { describe, it, expect, beforeAll } from 'vitest'
import { getDb } from '../db.ts'
import type { SponsorLists } from './sponsors.ts'

const LISTS: SponsorLists = { updatedAt: '2026-12-06', countries: { NL: { url: 'https://ind.nl/x', fetchedAt: '2026-12-06', entries: [{ name: 'Adyen N.V.', id: '1' }] } } }
const today = new Date().toISOString().slice(0, 10)
beforeAll(() => { getDb(':memory:') })

describe('patrocinadoras no banco', () => {
  it('grava o selo e reavalia quando a lista muda', async () => {
    const { upsertJobs, listJobs, rescoreAll } = await import('./service.ts')
    upsertJobs([{ source: 'LinkedIn', sourceId: '1', title: 'Senior React Native Engineer', company: 'Adyen', location: 'Amsterdam, Netherlands', url: 'https://x/1', description: 'On-site.', postedAt: today }], { checkedAt: '', communities: [] }, LISTS)
    const j = listJobs('new')[0] as any
    expect(j.sponsor).toMatchObject({ country: 'NL' })
    expect(j.reasons.some((r: any) => /patrocinadora IND/.test(r.label))).toBe(true)
    rescoreAll({ checkedAt: '', communities: [] }, { updatedAt: '', countries: {} })
    expect((listJobs('new')[0] as any).sponsor).toBeNull()
  })
})
