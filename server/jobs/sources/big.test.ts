import { describe, it, expect } from 'vitest'
import { parseRocketship, parseEures, parseCatho, parseSolides, parseInfoJobs, parseArc } from './big.ts'
import { isRelevant, arbeitnowLocation } from './index.ts'
import { extractFeatures } from '../extract.ts'

const nextData = (pageProps: any) => `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps } })}</script></html>`
const flight = (obj: any) => {
  const s = `1:["$","div",null,${JSON.stringify(obj)}]`
  return `<html><script>self.__next_f.push([1,${JSON.stringify(s.slice(0, 40))}])</script><script>self.__next_f.push([1,${JSON.stringify(s.slice(40))}])</script></html>`
}

describe('Remote Rocketship', () => {
  const html = nextData({ initialTotalJobCount: 103, initialJobOpenings: [{
    id: 21017678, created_at: '2026-12-06T02:01:39.003+00:00', roleTitle: 'Mid-level React Native Developer',
    twoLineJobDescriptionSummary: 'Build the mobile app for US clients.', url: 'https://jobs.lever.co/acme/123', slug: 'mid-rn-dev',
    isEntryLevel: false, isJunior: false, isMidLevel: true, isSenior: false, isLead: false, salaryRange: { min: 40000, max: 60000, currency: 'USD' },
    techStack: ['React Native', 'TypeScript'], employmentType: 'full-time', location: 'Brazil', locationCountries: ['Brazil'], locationType: 'remote',
    company: { name: 'Acme', slug: 'acme' },
  }, {
    id: 2, created_at: '2026-12-05T00:00:00Z', roleTitle: 'Frontend Engineer', url: null, slug: 'fe', isMidLevel: false, isSenior: true,
    techStack: [], location: 'Latin America', locationType: 'remote', company: { name: 'Beta', slug: 'beta' },
  }] })
  it('lê vagas, empresa, nível, stack e salário', () => {
    const [a, b] = parseRocketship(html)
    expect(a).toMatchObject({ source: 'Remote Rocketship', sourceId: '21017678', title: 'Mid-level React Native Developer', company: 'Acme', location: 'Brazil (Remote)', url: 'https://jobs.lever.co/acme/123', remoteHint: true, tags: ['React Native', 'TypeScript'], salaryText: '$40000 - $60000 per year' })
    expect(a.description).toContain('Build the mobile app')
    expect(a.description).toContain('Mid-level')
    expect(extractFeatures(a).seniority).toBe('mid')
    expect(b.url).toBe('https://www.remoterocketship.com/company/beta/jobs/fe')
  })
  it('página sem dados → lista vazia', () => expect(parseRocketship('<html/>')).toEqual([]))
})

describe('EURES', () => {
  it('lê título, empregador, países, idioma e link do portal', () => {
    const [j] = parseEures({ numberRecords: 1, jvs: [{ id: 'MTIx', title: 'Frontend Developer (React)', description: 'htmlWe build <b>React</b> apps. Visa sponsorship available.', creationDate: 1796423119199, locationMap: { NL: [null], DE: [null] }, employer: { name: 'Epassi' }, availableLanguages: ['en'] }] })
    expect(j).toMatchObject({ source: 'EURES', sourceId: 'MTIx', title: 'Frontend Developer (React)', company: 'Epassi', location: 'Netherlands, Germany', url: 'https://europa.eu/eures/portal/jv-se/jv-details/MTIx?lang=en' })
    expect(j.description.startsWith('We build React apps')).toBe(true)
    expect(j.postedAt.slice(0, 4)).toBe('2026')
  })
  it('anúncio em outro idioma ganha um aviso na descrição', () => {
    const [j] = parseEures({ jvs: [{ id: 'x', title: 'Softwareentwickler React', description: 'Wir suchen', creationDate: 1796423119199, locationMap: { DE: [null] }, employer: { name: 'Y' }, availableLanguages: ['de'] }] })
    expect(j.description).toContain('Anúncio em: de')
  })
})

describe('Catho', () => {
  const card = (id: string, pub: string, extra = '') => `<li data-offer-item="${id}" data-blind="false" class="mb-5"><article class="offer"><span class="tag pub_ontem mb-2">${pub}</span><h2 class="title_offer"><a href="/vagas/desenvolvedora-react/${id}" title="Desenvolvedor(a) React Pleno">Desenvolvedor(a) React Pleno</a></h2><p class="mb-2"><span class="text-12">ADVISORH TALENT</span></p><p><span class="icon i_job_location"></span><strong>5 vagas</strong> - Belo Horizonte</p><p><span class="icon i_salary"></span><strong>A partir de R$ 3.000,00</strong></p>${extra}<button>Quero me candidatar</button></article></li>`
  it('lê os cartões: título, link, empresa, cidade, salário e data', () => {
    const [j] = parseCatho(`<ul>${card('38606135', 'Publicada em 28/11')}</ul>`, new Date('2026-12-06T12:00:00'))
    expect(j).toMatchObject({ source: 'Catho', sourceId: '38606135', title: 'Desenvolvedor(a) React Pleno', company: 'ADVISORH TALENT', location: 'Belo Horizonte', url: 'https://www.catho.com.br/vagas/desenvolvedora-react/38606135', salaryText: 'A partir de R$ 3.000,00' })
    expect(j.postedAt.slice(0, 10)).toBe('2026-11-28')
  })
  it('data sem ano no futuro é do ano passado; "hoje" e "ontem"', () => {
    const today = new Date('2026-01-05T12:00:00')
    expect(parseCatho(card('1', 'Publicada em 28/12'), today)[0].postedAt.slice(0, 10)).toBe('2025-12-28')
    expect(parseCatho(card('2', 'Publicada hoje'), today)[0].postedAt.slice(0, 10)).toBe('2026-01-05')
    expect(parseCatho(card('3', 'Publicada ontem'), today)[0].postedAt.slice(0, 10)).toBe('2026-01-04')
  })
  it('home office no cartão marca remoto', () => {
    const [j] = parseCatho(card('4', 'Publicada hoje').replace('Belo Horizonte', 'Home Office'), new Date())
    expect(j.remoteHint).toBe(true)
  })
})

describe('Sólides', () => {
  const html = flight({ children: ['$', '$L1d', null, { initialData: { totalPages: 7, currentPage: 1, count: 93, data: [
    { id: 953147, title: 'Desenvolvedor Fullstack Pleno', description: 'React e Node', companyName: 'DYNAMOX SA', slug: 'dynamox', city: { name: 'Florianópolis' }, state: { code: 'SC' }, homeOffice: false, jobType: 'presencial', seniority: [{ name: 'Pleno' }], createdAt: '2026-11-12', salary: { initialRange: 0, finalRange: 0 } },
    { id: 'O8ZlRF1664', title: 'Dev React Native', description: 'RN', companyName: 'X', slug: 'xco', city: null, state: null, homeOffice: true, jobType: 'remoto', seniority: [], createdAt: '2026-11-20', salary: { initialRange: 6000, finalRange: 8000 } },
  ] } }] })
  it('lê o JSON embutido (Next) e monta link, cidade, modo e salário', () => {
    const [a, b] = parseSolides(html)
    expect(a).toMatchObject({ source: 'Sólides', sourceId: '953147', title: 'Desenvolvedor Fullstack Pleno', company: 'DYNAMOX SA', location: 'Florianópolis, SC (Presencial)', url: 'https://vagas.solides.com.br/vaga/953147', remoteHint: false })
    expect(a.description).toContain('Pleno')
    expect(b).toMatchObject({ location: 'Remoto (Brasil)', remoteHint: true, url: 'https://xco.vagas.solides.com.br/vaga/O8ZlRF1664', salaryText: 'R$6000 - R$8000 por mês' })
  })
  it('página sem dados → lista vazia', () => expect(parseSolides('<html/>')).toEqual([]))
  it('descrição que vem como referência ("$1e") é buscada no bloco de texto da página', () => {
    const body = '<p>Vaga de Flutter com acentuação: café</p>'
    const obj = { initialData: { data: [{ id: 7, title: 'Dev Flutter', description: '$1e', companyName: 'Z', slug: 'z', jobType: 'remoto', homeOffice: true, createdAt: '2026-12-01' }] } }
    const stream = `1:["$","div",null,${JSON.stringify(obj)}]\n1d:T5,abcde1e:T${Buffer.byteLength(body).toString(16)},${body}2:["x"]\n`
    const html = `<script>self.__next_f.push([1,${JSON.stringify(stream.slice(0, 50))}])</script><script>self.__next_f.push([1,${JSON.stringify(stream.slice(50))}])</script>`
    const [j] = parseSolides(html)
    expect(j.description).toBe('Vaga de Flutter com acentuação: café')
  })
})

describe('InfoJobs', () => {
  const html = `<div class="js_vacanciesGridFragment"><div class="card js_rowCard active"><div id="vacancy12228390" data-id="12228390" class="pt-24 js_vacancyLoad js_cardLink" data-href="/vaga-de-desenvolvedora-fullstack-react__12228390.aspx"><div hidden class="js_date" data-value="2026/11/17 03:50:00"></div><a href="/vaga-de-desenvolvedora-fullstack-react__12228390.aspx"><h2 class="h3 js_vacancyTitle"> Desenvolvedor(A) Fullstack (React | Node.Js) </h2></a><div class="text-body"><a class="text-body" href="https://www.infojobs.com.br/empresa-d2w__698226.aspx"><span class="text-nowrap"> D2W <span class="cursor-pointer" data-bs-title="<div>selo</div>"><svg><use xlink:href="#verified" /></svg></span></span></a></div><div class="mb-8"> Todo Brasil </div><div class="d-inline-flex flex-wrap mb-8 text-medium"><div> A combinar </div><div> Ensino Superior </div><div> Home office </div></div><div class="text-medium"> Sobre a Oportunidade: buscamos dev fullstack... </div></div></div></div>`
  it('lê os cartões', () => {
    const [j] = parseInfoJobs(html)
    expect(j).toMatchObject({ source: 'InfoJobs', sourceId: '12228390', title: 'Desenvolvedor(A) Fullstack (React | Node.Js)', company: 'D2W', location: 'Todo Brasil (Home office)', url: 'https://www.infojobs.com.br/vaga-de-desenvolvedora-fullstack-react__12228390.aspx', remoteHint: true })
    expect(j.postedAt.slice(0, 10)).toBe('2026-11-17')
    expect(j.description).toContain('buscamos dev fullstack')
  })
})

describe('Arc.dev', () => {
  const html = nextData({ totalExternalJobCount: 158,
    arcJobs: [{ randomKey: 'q3mv', title: 'React Native Developer', jobType: 'contract', requiredCountries: [], minAnnualSalary: 50000, maxAnnualSalary: 70000, experienceLevel: 'mid-level', urlString: 'react-native-developer', postedAt: 1796119603, company: { randomKey: null }, categories: [{ name: 'React Native' }] }],
    externalJobs: [
      { randomKey: 'pzh7', title: 'Senior Software Engineer', requiredCountries: ['DE'], experienceLevels: ['senior'], urlString: 'avenit-ag-senior-software-engineer', postedAt: 1794679695, company: { name: 'avenit AG' }, categories: [{ name: 'React' }] },
      { randomKey: 'k9', title: 'Full Stack Developer (LATAM)', requiredCountries: ['BR', 'AR'], experienceLevels: ['mid-level'], urlString: 'foo-full-stack-developer', postedAt: 1794679695, company: { name: 'Foo' }, categories: [{ name: 'React' }, { name: 'Node.js' }] },
    ] })
  it('lê as duas listas, monta os links e só fica com vagas abertas ao Brasil', () => {
    const out = parseArc(html)
    expect(out.map((j) => j.sourceId)).toEqual(['q3mv', 'k9'])
    expect(out[0]).toMatchObject({ source: 'Arc.dev', company: 'Arc.dev (cliente)', url: 'https://arc.dev/remote-jobs/details/react-native-developer-q3mv', location: 'Remote (Worldwide)', salaryText: '$50000 - $70000 per year', remoteHint: true })
    expect(out[1]).toMatchObject({ company: 'Foo', url: 'https://arc.dev/remote-jobs/j/foo-full-stack-developer-k9', location: 'Remote (BR, AR)' })
  })
})

describe('isRelevant', () => {
  const j = (title: string) => ({ source: 't', sourceId: '1', title, company: 'X', location: 'Remote', url: 'https://x', description: 'React', postedAt: '2026-12-01' })
  it('aceita vagas de dev com a stack do perfil, também em português', () => {
    expect(isRelevant(j('Mid-level React Native Engineer'))).toBe(true)
    expect(isRelevant(j('Pessoa Desenvolvedora Fullstack Java/React'))).toBe(true)
  })
  it('descarta estágio (o alvo é pleno ou júnior, não estágio)', () => {
    expect(isRelevant(j('Software Engineering Intern, Frontend'))).toBe(false)
    expect(isRelevant(j('Estágio em Desenvolvimento Front-end React'))).toBe(false)
    expect(isRelevant(j('Frontend Engineer - Internship'))).toBe(false)
    expect(isRelevant(j('Werkstudent (m/w/d) Frontend'))).toBe(false)
  })
  it('descarta vagas de arte e design mesmo com "Mobile" no título', () => {
    expect(isRelevant(j('Game UI/UX Artist – Stylized, Mobile F2P'))).toBe(false)
  })
})

describe('Arbeitnow', () => {
  it('é um site de vagas na Alemanha: local sem país ganha "Germany"', () => {
    expect(arbeitnowLocation('Remote', true)).toBe('Remote, Germany (Remote)')
    expect(arbeitnowLocation('Munich', false)).toBe('Munich, Germany')
    expect(arbeitnowLocation('Vienna, Austria', true)).toBe('Vienna, Austria (Remote)')
    expect(arbeitnowLocation('Berlin, Deutschland', false)).toBe('Berlin, Deutschland')
    expect(arbeitnowLocation('Hilversum, Noord-Holland, Nederland', false)).toBe('Hilversum, Noord-Holland, Nederland')
    expect(extractFeatures({ source: 'Arbeitnow', sourceId: '1', title: 'Frontend Engineer', company: 'X', location: arbeitnowLocation('Remote', true), url: 'https://x', description: 'React', postedAt: '2026-12-01', remoteHint: true }).restricted).toBe(true)
  })
})
