import { describe, it, expect } from 'vitest'
import { techNocsFor, findCommunity, normCompany, isDesignated, excludesForeigners, ruralMatch, isRuralCandidate, parseJobBank, type RuralData } from './rural.ts'
import { extractFeatures } from './extract.ts'
import { scoreJob } from './scoring.ts'
import type { RawJob } from './types.ts'

const DATA: RuralData = {
  checkedAt: '2026-12-06',
  communities: [
    {
      id: 'north-bay', name: 'North Bay', province: 'ON', localities: ['North Bay', 'Callander', 'Powassan'],
      techOccupations: [{ noc: '21232', title: 'Software developers and programmers', year: 2026 }],
      employers: [{ name: 'Nipissing Software Inc.', aliases: ['NipSoft'] }, { name: 'Gateway Casinos' }],
      employersComplete: true, links: { program: 'https://x', occupations: 'https://x', employers: 'https://x' },
      status: 'ok', checkedAt: '2026-12-06',
    },
    {
      id: 'sudbury', name: 'Sudbury', province: 'ON', localities: ['Sudbury', 'Greater Sudbury'],
      techOccupations: [{ noc: '21232', title: 'Software developers and programmers', year: 2026, caveat: 'situações limitadas' }],
      employers: [{ name: 'Nickel City Apps Ltd' }], employersComplete: true,
      links: { program: 'https://x' }, status: 'ok', checkedAt: '2026-12-06',
    },
    {
      id: 'claresholm', name: 'Claresholm', province: 'AB', localities: ['Claresholm'],
      techOccupations: [], employers: [{ name: 'Prairie Tech' }], employersComplete: true,
      links: { program: 'https://x' }, status: 'sem-ti', checkedAt: '2026-12-06',
    },
    {
      id: 'moose-jaw', name: 'Moose Jaw', province: 'SK', localities: ['Moose Jaw'],
      techOccupations: [{ noc: '21232', title: 'Software developers and programmers', year: 2026 }],
      employers: [], employersComplete: false, links: { program: 'https://x' }, status: 'sem-lista-publicada', checkedAt: '2026-12-06',
    },
    {
      id: 'thunder-bay', name: 'Thunder Bay', province: 'ON', localities: ['Thunder Bay'],
      techOccupations: [], employers: [], employersComplete: false, links: {}, status: 'nao-confirmado', checkedAt: '2026-12-06',
    },
  ],
}

function job(p: Partial<RawJob>): RawJob {
  return {
    source: 'test', sourceId: '1', title: 'Software Developer', company: 'Nipissing Software', location: 'North Bay, ON, Canada',
    url: 'https://example.com', description: 'Full-time, on-site.', postedAt: '2026-12-01', ...p,
  }
}
const DEC = new Date('2026-12-06T12:00:00')
const JAN = new Date('2027-01-05T12:00:00')

describe('techNocsFor', () => {
  it('mapeia títulos de TI para códigos NOC', () => {
    expect(techNocsFor('Senior Software Developer')).toContain('21232')
    expect(techNocsFor('Flutter Mobile Developer')).toContain('21232')
    expect(techNocsFor('Software Engineer')).toContain('21231')
    expect(techNocsFor('Front-End Web Developer')).toContain('21234')
    expect(techNocsFor('Programmer Analyst')).toContain('21232')
  })
  it('não marca cargos fora de TI', () => {
    expect(techNocsFor('Cook')).toEqual([])
    expect(techNocsFor('Heavy Duty Mechanic')).toEqual([])
    expect(techNocsFor('Food Service Supervisor')).toEqual([])
  })
  it('usa o NOC exato da fonte quando vem na etiqueta', () => {
    expect(techNocsFor('software developer', ['noc:21231'])).toEqual(['21231'])
  })
})

describe('findCommunity', () => {
  it('acha a comunidade pela cidade com província ou Canadá', () => {
    expect(findCommunity(job({ location: 'North Bay, ON' }), DATA)?.id).toBe('north-bay')
    expect(findCommunity(job({ location: 'Callander, Ontario, Canada' }), DATA)?.id).toBe('north-bay')
    expect(findCommunity(job({ location: 'Greater Sudbury (ON)' }), DATA)?.id).toBe('sudbury')
  })
  it('não confunde cidade homônima fora do Canadá nem cidade fora da lista', () => {
    expect(findCommunity(job({ location: 'Sudbury, Suffolk, UK' }), DATA)).toBeNull()
    expect(findCommunity(job({ location: 'Toronto, ON' }), DATA)).toBeNull()
    expect(findCommunity(job({ location: 'Remote' }), DATA)).toBeNull()
  })
  it('cidade com província errada não conta', () => {
    expect(findCommunity(job({ location: 'North Bay, BC' }), DATA)).toBeNull()
  })
})

describe('empregador designado', () => {
  it('compara nomes ignorando Inc/Ltd, acentos, pontuação e caixa', () => {
    expect(normCompany('Nipissing Software Inc.')).toBe(normCompany('NIPISSING SOFTWARE'))
    expect(normCompany('Café & Co. Ltd')).toBe('cafe and')
    expect(isDesignated('nipissing software', DATA.communities[0])).toBe(true)
    expect(isDesignated('NipSoft Inc', DATA.communities[0])).toBe(true)
  })
  it('é estrito: nome parecido não basta', () => {
    expect(isDesignated('Nipissing Software Consulting', DATA.communities[0])).toBe(false)
    expect(isDesignated('Software', DATA.communities[0])).toBe(false)
  })
})

describe('excludesForeigners', () => {
  it('detecta vagas que excluem estrangeiros', () => {
    expect(excludesForeigners('Canadian citizens and permanent residents only')).toBe(true)
    expect(excludesForeigners('We are unable to provide LMIA.')).toBe(true)
    expect(excludesForeigners('No sponsorship available')).toBe(true)
    expect(excludesForeigners('This position is not eligible for visa sponsorship')).toBe(true)
  })
  it('entende o bloco "Who can apply" do Job Bank', () => {
    expect(excludesForeigners('Who can apply for this job? You can apply if you are: a Canadian citizen a permanent resident of Canada a temporary resident of Canada with a valid work permit Do not apply if you are not authorized to work in Canada . The employer will not respond to your application.')).toBe(true)
    expect(excludesForeigners('Who can apply for this job? The employer accepts applications from: Canadian citizens and permanent or temporary residents of Canada other candidates, with or without a valid Canadian work permit')).toBe(false)
  })
  it('não marca vaga aberta a estrangeiros', () => {
    expect(excludesForeigners('Canadian citizens and permanent or temporary residents of Canada. Other candidates with or without a valid Canadian work permit.')).toBe(false)
    expect(excludesForeigners('Great team, React and Node.')).toBe(false)
  })
})

describe('ruralMatch', () => {
  it('✔ quando comunidade, empregador designado e cargo aceito batem', () => {
    const m = ruralMatch(job({}), DATA, DEC)!
    expect(m.status).toBe('eligible')
    expect(m.community).toBe('north-bay')
    expect(m.missing).toEqual([])
  })
  it('~ quando falta o empregador, com o motivo', () => {
    const m = ruralMatch(job({ company: 'Random Corp' }), DATA, DEC)!
    expect(m.status).toBe('almost')
    expect(m.missing.join(' ')).toMatch(/designad/)
  })
  it('~ quando o cargo não está na lista da comunidade', () => {
    const m = ruralMatch(job({ title: 'Software Engineer' }), DATA, DEC)!
    expect(m.status).toBe('almost')
    expect(m.missing.join(' ')).toMatch(/cargo/)
  })
  it('nada quando faltam empregador e cargo, fora de TI ou fora das comunidades', () => {
    expect(ruralMatch(job({ company: 'Random', title: 'Software Engineer' }), DATA, DEC)).toBeNull()
    expect(ruralMatch(job({ title: 'Cook' }), DATA, DEC)).toBeNull()
    expect(ruralMatch(job({ location: 'Toronto, ON' }), DATA, DEC)).toBeNull()
    expect(ruralMatch(job({ location: 'Claresholm, AB', company: 'Prairie Tech' }), DATA, DEC)).toBeNull()
  })
  it('vaga que exclui estrangeiros nunca é ✔', () => {
    const m = ruralMatch(job({ description: 'Canadian citizens and permanent residents only.' }), DATA, DEC)!
    expect(m.status).toBe('almost')
    expect(m.missing.join(' ')).toMatch(/exclui estrangeiros/)
  })
  it('cargo com ressalva da comunidade fica ~ com a ressalva', () => {
    const m = ruralMatch(job({ location: 'Sudbury, ON', company: 'Nickel City Apps' }), DATA, DEC)!
    expect(m.status).toBe('almost')
    expect(m.missing.join(' ')).toMatch(/situações limitadas/)
  })
  it('lista de empregadores não publicada vira ~', () => {
    const m = ruralMatch(job({ location: 'Moose Jaw, SK', company: 'Whoever' }), DATA, DEC)!
    expect(m.status).toBe('almost')
    expect(m.missing.join(' ')).toMatch(/não publicada/)
  })
  it('comunidade não conferida: vaga de TI vira ~ para investigar', () => {
    const m = ruralMatch(job({ location: 'Thunder Bay, ON', company: 'X' }), DATA, DEC)!
    expect(m.status).toBe('almost')
    expect(m.missing.join(' ')).toMatch(/não conferid/)
    expect(ruralMatch(job({ location: 'Thunder Bay, ON', title: 'Cook' }), DATA, DEC)).toBeNull()
  })
  it('a partir de 2027, lista conferida em 2026 cai para ~', () => {
    const m = ruralMatch(job({}), DATA, JAN)!
    expect(m.status).toBe('almost')
    expect(m.missing.join(' ')).toMatch(/lista de 2026, reconfirme/)
    const fresh = { ...DATA, communities: DATA.communities.map((c) => ({ ...c, checkedAt: '2027-01-03' })) }
    expect(ruralMatch(job({}), fresh, JAN)!.status).toBe('eligible')
  })
})

describe('isRuralCandidate', () => {
  it('vaga de TI numa comunidade passa no filtro mesmo fora da stack', () => {
    expect(isRuralCandidate(job({ title: 'Java Developer' }), DATA)).toBe(true)
    expect(isRuralCandidate(job({ title: 'Cook' }), DATA)).toBe(false)
    expect(isRuralCandidate(job({ location: 'Toronto, ON' }), DATA)).toBe(false)
  })
})

describe('pontuação com o programa rural', () => {
  const junior = job({ title: 'Junior Java Developer', description: 'On-site in North Bay. Salary $40,000 per year.' })
  it('✔ ignora salário baixo, júnior, fora da stack e presencial', () => {
    const f = extractFeatures(junior)
    const plain = scoreJob(f)
    const s = scoreJob(f, undefined, ruralMatch(junior, DATA, DEC))
    expect(s.score).toBeGreaterThanOrEqual(85)
    expect(s.score).toBeGreaterThan(plain.score)
    const labels = s.reasons.map((r) => r.label).join(' | ')
    expect(labels).toMatch(/programa rural/i)
    expect(s.reasons.some((r) => r.delta < 0)).toBe(false)
  })
  it('~ recebe bônus menor e ignora só presencial e fora da stack', () => {
    const j = { ...junior, company: 'Random Corp', description: 'On-site in North Bay. Salary $30,000 per year.' }
    const s = scoreJob(extractFeatures(j), undefined, ruralMatch(j, DATA, DEC))
    const neg = s.reasons.filter((r) => r.delta < 0).map((r) => r.label).join(' | ')
    expect(neg).toMatch(/abaixo de 3k/)
    expect(neg).not.toMatch(/presencial|stack/)
    expect(s.reasons.some((r) => /quase/i.test(r.label) && r.delta > 0)).toBe(true)
  })
})

describe('parseJobBank', () => {
  it('lê os cartões da busca do Job Bank', () => {
    const html = `<article id="article-50868351" class="action-buttons"><a href="/jobsearch/jobposting/50868351;jsessionid=AB.jobsearch75?source=searchresults" class="resultJobItem">
<h3 class="title"><span class="noctitle"> software developer
</span></h3><ul class="list-unstyled"><li class="date">December 05, 2026
</li><li class="business">Nipissing Software Inc.</li><li class="location"><span class="wb-inv">Location</span>
North Bay (ON)
</li><li class="salary">
Salary
$40.00 hourly</li></ul></a></article>`
    const [j] = parseJobBank(html, '21232')
    expect(j).toMatchObject({ source: 'Job Bank', sourceId: '50868351', title: 'software developer', company: 'Nipissing Software Inc.', location: 'North Bay (ON)', url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/50868351', salaryText: 'CAD $40.00 hourly', tags: ['noc:21232'] })
    expect(extractFeatures(j).currency).toBe('CAD')
    expect(j.postedAt.startsWith('2026-12-05')).toBe(true)
  })
})

describe('fetchJobBank', () => {
  const card = (id: string) => `<article id="article-${id}"><a href="/jobsearch/jobposting/${id}?source=searchresults" class="resultJobItem"><h3 class="title"><span class="noctitle">software developer</span></h3><ul><li class="date">December 05, 2026</li><li class="business">Nipissing Software Inc.</li><li class="location">North Bay (ON)</li></ul></a></article>`
  it('uma busca lenta (timeout) é pulada; as outras continuam', async () => {
    const { fetchJobBank } = await import('./rural.ts')
    const data: RuralData = { ...DATA, communities: [{ ...DATA.communities[0], techOccupations: [{ noc: '21232', title: 'x', year: 2026 }, { noc: '21234', title: 'y', year: 2026 }] }] }
    const get = async (url: string) => {
      if (url.includes('fn21=21232')) throw new Error('The operation was aborted due to timeout')
      if (url.includes('jobsearch?')) return card('777')
      return '<p>detalhe</p>'
    }
    const out = await fetchJobBank(get, data)
    expect(out.map((j) => j.sourceId)).toEqual(['777'])
  })
  it('se todas as buscas falharem, avisa o erro', async () => {
    const { fetchJobBank } = await import('./rural.ts')
    await expect(fetchJobBank(async () => { throw new Error('fora do ar') }, DATA)).rejects.toThrow('fora do ar')
  })
})

describe('atualizar listas', () => {
  it('mostra o que mudou entre a lista atual e a proposta', async () => {
    const { diffCommunity, applyCommunity } = await import('./rural.ts')
    const old = DATA.communities[0]
    const neu = { ...old, techOccupations: [{ noc: '21234', title: 'Web developers', year: 2027 }], employers: [{ name: 'Gateway Casinos Inc.' }, { name: 'New Co' }], status: 'ok' as const }
    const d = diffCommunity(old, neu)
    expect(d.occupations).toEqual({ added: ['21234'], removed: ['21232'] })
    expect(d.employers.added).toEqual(['New Co'])
    expect(d.employers.removed).toEqual(['Nipissing Software Inc.'])
    expect(d.changed).toBe(true)
    expect(diffCommunity(old, old).changed).toBe(false)
    const saved = applyCommunity(DATA, neu, '2027-01-03')
    expect(saved.communities[0].checkedAt).toBe('2027-01-03')
    expect(saved.communities[0].techOccupations[0].noc).toBe('21234')
    expect(saved.communities[1]).toBe(DATA.communities[1])
  })
  it('lembrete de 2027 quando há lista conferida antes', async () => {
    const { needsRecheck } = await import('./rural.ts')
    expect(needsRecheck(DATA, DEC)).toBe(false)
    expect(needsRecheck(DATA, JAN)).toBe(true)
  })
})

describe('validateRural', () => {
  it('aceita o formato certo e aponta erros', async () => {
    const { validateRural } = await import('./rural.ts')
    expect(validateRural(DATA)).toEqual([])
    const bad = { checkedAt: '2026-12-06', communities: [{ ...DATA.communities[0], id: '', province: 'XX', status: 'talvez', techOccupations: [{ noc: '2123', title: '', year: 2026 }], employers: [{ name: '' }] }] }
    const errs = validateRural(bad as any).join('\n')
    expect(errs).toMatch(/id/)
    expect(errs).toMatch(/província/)
    expect(errs).toMatch(/status/)
    expect(errs).toMatch(/NOC/)
    expect(errs).toMatch(/empregador/)
  })
})
