import { afterEach, describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { searchUrl, searches } from './linkedin.ts'
import { loadProfile, profile, resetConfig, setConfigOverride } from '../config.ts'
import { APP_DIR } from '../paths.ts'

afterEach(() => resetConfig())

// O LinkedIn agora tem busca por IA ("Descreva a vaga"): /jobs/search vira /jobs/search-results e
// descarta location/geoId do link. O local precisa estar dentro da frase de busca.
describe('buscas do LinkedIn', () => {
  it('põe o local dentro da frase e usa a busca nova', () => {
    const u = new URL(searchUrl({ query: '"React Native" developer', place: 'Brazil', days: 7, remote: true }))
    expect(u.origin + u.pathname).toBe('https://www.linkedin.com/jobs/search-results/')
    expect(u.searchParams.get('keywords')).toBe('"React Native" developer remote jobs in Brazil posted in the last 7 days')
  })
  it('sem remoto não diz remote', () => {
    const u = new URL(searchUrl({ query: 'software developer', place: 'North Bay, Ontario, Canada', days: 30 }))
    expect(u.searchParams.get('keywords')).toBe('software developer jobs in North Bay, Ontario, Canada posted in the last 30 days')
  })
  it('as buscas vêm do perfil (config/profile.json → searches.linkedin)', () => {
    const mine = [{ query: 'Python developer', place: 'Recife, Brazil', days: 7 }]
    setConfigOverride({ profile: { ...profile(), searches: { ...profile().searches, linkedin: mine } } })
    expect(searches()).toEqual(mine)
  })
  it('o perfil de exemplo tem buscas com local e sem sênior', () => {
    const { value } = loadProfile(join(APP_DIR, 'config', '__none__'))
    expect(value.searches.linkedin.length).toBeGreaterThan(0)
    for (const s of value.searches.linkedin) {
      expect(s.place).toBeTruthy()
      expect(s.query).not.toMatch(/senior/i)
    }
  })
})
