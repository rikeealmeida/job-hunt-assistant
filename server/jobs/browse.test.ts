import { describe, it, expect, beforeAll } from 'vitest'
import { getDb } from '../db.ts'
import { classify, parseBrowseQuery } from './browse.ts'
import type { RawJob } from './types.ts'

const today = new Date().toISOString().slice(0, 10)
let n = 0
const job = (p: Partial<RawJob>): RawJob => ({
  source: 'Teste', sourceId: String(++n), title: 'Developer', company: `Empresa ${n}`, location: 'Remote', url: `https://x.dev/${n}`,
  description: 'React and TypeScript', postedAt: today, ...p,
})

describe('classificação para os filtros', () => {
  it('senioridade: júnior, pleno, sênior (staff conta como sênior) e não informado', () => {
    expect(classify(job({ title: 'Desenvolvedor React Júnior' })).sen).toBe('junior')
    expect(classify(job({ title: 'Mid-level React Native Developer' })).sen).toBe('mid')
    expect(classify(job({ title: 'Staff Engineer' })).sen).toBe('senior')
    expect(classify(job({ title: 'React Developer' })).sen).toBe('unknown')
  })
  it('o título manda: "senior" só na descrição não faz a vaga sênior', () => {
    expect(classify(job({ title: 'Desenvolvedor React Pleno', description: 'Você vai trabalhar com devs senior. React.' })).sen).toBe('mid')
    expect(classify(job({ title: 'React Developer', description: 'Work alongside senior engineers. React.' })).sen).toBe('unknown')
    expect(classify(job({ title: 'React Developer', description: 'This is a senior role. 6+ years. React.' })).sen).toBe('senior')
    expect(classify(job({ title: 'Sr. Frontend Engineer' })).sen).toBe('senior')
  })
  it('localidade: remoto Brasil/LATAM, remoto mundo, Campinas, exterior com visto, Brasil presencial', () => {
    expect(classify(job({ location: 'Brazil (Remote)' })).place).toContain('remote-br')
    expect(classify(job({ location: 'LATAM · Remote' })).place).toContain('remote-br')
    expect(classify(job({ location: 'Remote (Worldwide)' })).place).toEqual(['remote-world'])
    expect(classify(job({ location: 'Campinas, SP (Híbrido)', description: 'Vaga híbrida com React' })).place).toEqual(['home-city'])
    expect(classify(job({ location: 'Amsterdam, Netherlands', description: 'On-site. We offer visa sponsorship and relocation. React.' })).place).toEqual(['abroad-visa'])
    expect(classify(job({ source: 'Catho', location: 'Belo Horizonte', description: 'presencial, React' })).place).toEqual(['br-onsite'])
    expect(classify(job({ location: 'Curitiba, PR (Presencial)', description: 'React' })).place).toEqual(['br-onsite'])
  })
  it('área pelo título; sem pista no título, pela stack', () => {
    expect(classify(job({ title: 'Desenvolvedor Mobile Flutter' })).area).toContain('mobile')
    expect(classify(job({ title: 'Full Stack Engineer' })).area).toEqual(['fullstack'])
    expect(classify(job({ title: 'Frontend Developer' })).area).toEqual(['frontend'])
    expect(classify(job({ title: 'Back-end Developer (.NET)' })).area).toEqual(['backend'])
    expect(classify(job({ title: 'Software Engineer', description: 'React Native app' })).area).toEqual(['mobile'])
    expect(classify(job({ title: 'Software Engineer', description: 'React and Node.js' })).area).toEqual(['fullstack'])
    expect(classify(job({ title: 'Software Engineer', description: 'React' })).area).toEqual(['frontend'])
    expect(classify(job({ title: 'Software Engineer', description: 'C# .NET APIs' })).area).toEqual(['backend'])
  })
  it('linguagens: Dart conta como Flutter; C# como .NET', () => {
    expect(classify(job({ description: 'Dart, React Native, C#' })).lang.sort()).toEqual(['.NET', 'Flutter', 'React Native'])
    expect(classify(job({ description: 'Angular and RxJS' })).lang).toEqual(['Angular'])
  })
  it('salário: texto de salário ou valor na descrição', () => {
    expect(classify(job({ salaryText: 'R$ 8.000' })).salary).toBe(true)
    expect(classify(job({ description: 'Pay: $5,000/month. React' })).salary).toBe(true)
    expect(classify(job({})).salary).toBe(false)
  })
})

describe('parâmetros da URL', () => {
  it('lê listas separadas por vírgula, ignora valores desconhecidos e limita a página', () => {
    const q = parseBrowseQuery({ sen: 'mid,junior,xyz', place: 'remote-br', lang: 'Flutter,.NET', offset: '50', limit: '999', sort: 'recent', salary: '1', q: ' flutter ' })
    expect(q).toMatchObject({ sen: ['mid', 'junior'], place: ['remote-br'], lang: ['Flutter', '.NET'], offset: 50, limit: 50, sort: 'recent', salary: true, q: 'flutter' })
    expect(parseBrowseQuery({})).toMatchObject({ sen: [], offset: 0, limit: 50, sort: 'score', salary: false, recent: false, plan: false })
  })
})

describe('busca paginada com filtros', () => {
  beforeAll(async () => {
    getDb(':memory:')
    const { upsertJobs } = await import('./service.ts')
    const jobs: RawJob[] = []
    for (let i = 0; i < 60; i++) jobs.push(job({ title: `React Developer ${i}`, company: `Front ${i}`, location: 'Remote (Worldwide)' }))
    jobs.push(job({ title: 'Desenvolvedor Flutter Pleno', company: 'Beta', location: 'Brasil (Remoto)', description: 'Flutter e Dart' }))
    jobs.push(job({ title: 'Senior React Native Engineer', company: 'Gamma', location: 'LATAM (Remote)', description: 'React Native' }))
    jobs.push(job({ title: 'Flutter Developer', company: 'Velha', location: 'Brasil (Remoto)', description: 'Flutter', postedAt: '2020-01-01' }))
    upsertJobs(jobs)
  })
  const B = async () => (await import('./browse.ts')).browseJobs

  it('sem filtros: total sem limite e 50 por página, por nota', async () => {
    const browse = await B()
    const p1 = browse(parseBrowseQuery({}))
    expect(p1.total).toBe(62) // a vaga de 2020 fica de fora (mais de 45 dias), como hoje
    expect(p1.jobs).toHaveLength(50)
    for (let i = 1; i < p1.jobs.length; i++) expect(p1.jobs[i - 1].score).toBeGreaterThanOrEqual(p1.jobs[i].score)
    const p2 = browse(parseBrowseQuery({ offset: '50' }))
    expect(p2.jobs).toHaveLength(12)
    expect(new Set([...p1.jobs, ...p2.jobs].map((j) => j.key)).size).toBe(62)
  })
  it('filtros na mesma linha somam (OU); linhas diferentes cruzam (E)', async () => {
    const browse = await B()
    expect(browse(parseBrowseQuery({ lang: 'Flutter' })).jobs.map((j) => j.company)).toEqual(['Beta'])
    expect(browse(parseBrowseQuery({ lang: 'Flutter,React Native' })).total).toBe(2)
    expect(browse(parseBrowseQuery({ lang: 'Flutter,React Native', sen: 'senior' })).jobs.map((j) => j.company)).toEqual(['Gamma'])
  })
  it('busca por texto no título ou empresa, sem acento', async () => {
    const browse = await B()
    expect(browse(parseBrowseQuery({ q: 'gamma' })).total).toBe(1)
    expect(browse(parseBrowseQuery({ q: 'desenvolvedor flutter' })).total).toBe(1)
  })
  it('repetidas aparecem uma vez só: mesmo link, ou mesmo título sem o "REF#"', async () => {
    const { upsertJobs } = await import('./service.ts')
    upsertJobs([
      job({ title: 'Kotlin Developer - Remote Work | REF#1', company: 'Dup', url: 'https://d/1', description: 'Kotlin' }),
      job({ title: 'Kotlin Developer - Remote Work | REF#2', company: 'Dup', url: 'https://d/2', description: 'Kotlin' }),
      job({ title: 'Kotlin Developer - Remote Work', company: 'Dup', url: 'https://d/3', description: 'Kotlin' }),
      job({ title: 'Swift Dev Pleno (iOS e', company: 'Corte', url: 'https://c/1', description: 'Swift' }),
      job({ title: 'Swift Dev Pleno (iOS e Android)', company: 'Corte', url: 'https://c/1', description: 'Swift' }),
    ])
    const browse = await B()
    expect(browse(parseBrowseQuery({ lang: 'Kotlin' })).total).toBe(1)
    expect(browse(parseBrowseQuery({ lang: 'Swift' })).total).toBe(1)
  })
  it('contagens por opção consideram os outros filtros, não o da própria linha', async () => {
    const browse = await B()
    const r = browse(parseBrowseQuery({ lang: 'Flutter' }))
    expect(r.facets.lang.Flutter).toBe(1)
    expect(r.facets.lang['React Native']).toBe(1) // ligar RN somaria 1
    expect(r.facets.place['remote-br']).toBe(1) // só a Beta, dentro de Flutter
    expect(r.facets.source.Teste).toBe(1)
  })
})
