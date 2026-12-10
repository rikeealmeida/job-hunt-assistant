import { describe, it, expect } from 'vitest'
import { profile, resetConfig, setConfigOverride } from '../config.ts'
import { BROWSER_SITES, indeedUrl, glassdoorUrl, googleJobsUrl, toRawJobs } from './browser.ts'

describe('links das buscas pelo Chrome', () => {
  it('Indeed: país, termo, local, dias e ordem por data', () => {
    const u = new URL(indeedUrl({ country: 'br', q: 'react native OR flutter', l: 'Remoto', days: 7 }))
    expect(u.origin).toBe('https://br.indeed.com')
    expect(u.pathname).toBe('/jobs')
    expect(u.searchParams.get('q')).toBe('react native OR flutter')
    expect(u.searchParams.get('l')).toBe('Remoto')
    expect(u.searchParams.get('fromage')).toBe('7')
    expect(u.searchParams.get('sort')).toBe('date')
  })
  it('Glassdoor: as posições do termo no endereço batem com o texto', () => {
    const u = glassdoorUrl('react native', 7)
    expect(u).toBe('https://www.glassdoor.com.br/Vaga/brasil-react-native-vagas-SRCH_IL.0,6_IN36_KO7,19.htm?fromAge=7')
  })
  it('Google Vagas: aba de vagas (udm=8)', () => {
    const u = new URL(googleJobsUrl('vagas desenvolvedor flutter remoto'))
    expect(u.searchParams.get('udm')).toBe('8')
    expect(u.searchParams.get('q')).toBe('vagas desenvolvedor flutter remoto')
  })
  it('cada site tem buscas, todas https e sem dado pessoal', () => {
    for (const s of Object.values(BROWSER_SITES)) {
      expect(s.searches.length).toBeGreaterThan(2)
      for (const x of s.searches) {
        expect(x.url.startsWith('https://')).toBe(true)
        expect(x.url).not.toMatch(/@/)
      }
    }
  })
  it('as buscas vêm do perfil (config/profile.json → searches)', () => {
    const hosts = BROWSER_SITES.indeed.searches.map((s) => new URL(s.url).host)
    for (const c of ['br', 'ie', 'nl', 'pt']) expect(hosts).toContain(`${c}.indeed.com`)
    expect(BROWSER_SITES.indeed.searches.some((s) => new URL(s.url).searchParams.get('l') === 'Campinas, SP')).toBe(true)
    setConfigOverride({ profile: { ...profile(), searches: { ...profile().searches, google: [{ label: 'Recife', q: 'vagas python Recife' }] } } })
    expect(BROWSER_SITES.google.searches).toEqual([{ label: 'Recife', url: googleJobsUrl('vagas python Recife') }])
    resetConfig()
  })
})

describe('resposta do Claude → vagas', () => {
  it('Indeed usa o jk do link como id; descarta itens sem título ou link', () => {
    const out = toRawJobs('indeed', [
      { title: 'Desenvolvedor React Native', company: 'Acme', location: 'Remoto', url: 'https://br.indeed.com/viewjob?jk=abc123', workplace: 'Remote', salary: 'R$ 8.000 por mês', postedAt: '2026-12-05', description: 'RN e TS' },
      { title: '', url: 'https://x' },
      { title: 'Sem link' },
    ])
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ source: 'Indeed', sourceId: 'abc123', title: 'Desenvolvedor React Native', company: 'Acme', location: 'Remoto (Remote)', remoteHint: true, salaryText: 'R$ 8.000 por mês' })
    expect(out[0].postedAt.slice(0, 10)).toBe('2026-12-05')
  })
  it('Google Vagas e Glassdoor usam o próprio link como id; data inválida vira agora', () => {
    const [g] = toRawJobs('google', [{ title: 'Dev Flutter', company: 'B', location: 'Campinas, SP', url: 'https://empresa.gupy.io/job/1', postedAt: 'há 3 dias' }])
    expect(g).toMatchObject({ source: 'Google Vagas', sourceId: 'https://empresa.gupy.io/job/1' })
    expect(Date.now() - new Date(g.postedAt).getTime()).toBeLessThan(5 * 86400_000)
    const [d] = toRawJobs('glassdoor', [{ title: 'Dev', company: 'C', url: 'https://www.glassdoor.com.br/job-listing/x?jl=999' }])
    expect(d).toMatchObject({ source: 'Glassdoor', sourceId: '999' })
  })
  it('Google Vagas: link que aponta para a própria busca do Google não serve e é descartado', () => {
    const out = toRawJobs('google', [
      { title: 'Dev React', company: 'A', url: 'https://www.google.com/search?q=vagas+react&udm=8' },
      { title: 'Dev Flutter', company: 'B', url: 'https://empresa.gupy.io/jobs/9' },
    ])
    expect(out.map((j) => j.company)).toEqual(['B'])
  })
  it('Indeed: prompt pede para não abrir as páginas de vaga (evita a verificação do Cloudflare)', () => {
    expect(BROWSER_SITES.indeed.notes).toMatch(/não abra as páginas de vaga/)
  })
  it('"há N dias" vira a data certa', () => {
    const [g] = toRawJobs('google', [{ title: 'Dev', company: 'B', url: 'https://x.dev/1', postedAt: 'há 3 dias' }], new Date('2026-12-06T12:00:00Z'))
    expect(g.postedAt.slice(0, 10)).toBe('2026-12-03')
  })
})
