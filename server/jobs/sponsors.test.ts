import { describe, it, expect } from 'vitest'
import { parseNL, parseIE, parsePT, countryOf, sponsorMatch, type SponsorLists } from './sponsors.ts'
import { extractFeatures } from './extract.ts'
import { scoreJob } from './scoring.ts'
import type { RawJob } from './types.ts'

const NL_HTML = `<table><thead><tr><th scope="col">Organisation</th><th scope="col">KVK (Chamber of Commerce) number</th></tr></thead><tbody>
<tr><th scope="row">Adyen N.V.</th><td>34259528</td></tr><tr><th scope="row">&quot;AAE&quot; Advanced Automated Equipment B.V.</th><td>17037842</td></tr>
<tr><th scope="row">Booking.com B.V.</th><td>31047344</td></tr></tbody></table>`

const IE_SS = `<sst><si><t>Total</t></si><si><t>Stripe Payments Europe Limited</t></si><si><t>2020 Window &amp; Glazing Systems Ltd</t></si><si><t>Employer Name</t></si></sst>`
const IE_SHEET = `<sheetData><row r="1"><c r="A1" t="s"><v>3</v></c><c r="M1" t="s"><v>0</v></c></row>
<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>4</v></c><c r="M2"><v>37</v></c></row>
<row r="3"><c r="A3" t="s"><v>2</v></c><c r="M3"><v>2</v></c></row>
<row r="4"><c r="A4" t="s"><v>0</v></c><c r="M4"><v>36794</v></c></row></sheetData>`

const PT_TEXT = `Empresa Certificada
NIF Designação social
Data de
certificação Data de validade
514970138 25FRIDAY, UNIPESSOAL LDA 26-11-2022 26-11-2027
515755370 ABP IMPEX UNIPESSOAL, LDA 29-09-2020 29-09-2025
502443855 Accenture Technology Solutions - Informáticas Integradas, SA 07-01-2022 07-01-2027
502443855 Accenture Technology Solutions - Informáticas Integradas, SA 07-01-2022 07-01-2027`

describe('leitura das listas oficiais', () => {
  it('Holanda: registro do IND (HTML)', () => {
    const l = parseNL(NL_HTML)
    expect(l.map((x) => x.name)).toEqual(['Adyen N.V.', '"AAE" Advanced Automated Equipment B.V.', 'Booking.com B.V.'])
    expect(l[0].id).toBe('34259528')
  })
  it('Irlanda: planilha de permits por empresa (XLSX), sem cabeçalho nem total', () => {
    const l = parseIE(IE_SS, IE_SHEET)
    expect(l).toEqual([{ name: 'Stripe Payments Europe Limited', count: 37 }, { name: '2020 Window & Glazing Systems Ltd', count: 2 }])
  })
  it('Portugal: certificadas Tech Visa, só as válidas e sem repetidas', () => {
    const l = parsePT(PT_TEXT, new Date('2026-12-06'))
    expect(l.map((x) => x.name)).toEqual(['25FRIDAY, UNIPESSOAL LDA', 'Accenture Technology Solutions - Informáticas Integradas, SA'])
    expect(l[0]).toMatchObject({ id: '514970138', until: '2027-11-26' })
  })
})

describe('país da vaga', () => {
  it('reconhece cidades e nomes dos países', () => {
    expect(countryOf('Amsterdam, North Holland, Netherlands')).toBe('NL')
    expect(countryOf('Eindhoven (Hybrid)')).toBe('NL')
    expect(countryOf('Dublin, County Dublin, Ireland')).toBe('IE')
    expect(countryOf('Lisboa, Portugal (Remote)')).toBe('PT')
    expect(countryOf('Porto')).toBe('PT')
    expect(countryOf('São Paulo, SP')).toBeNull()
    expect(countryOf('Remote')).toBeNull()
    expect(countryOf('Cork, Ireland')).toBe('IE')
  })
})

const LISTS: SponsorLists = {
  updatedAt: '2026-12-06',
  countries: {
    NL: { url: 'https://ind.nl/x', fetchedAt: '2026-12-06', entries: parseNL(NL_HTML) },
    IE: { url: 'https://enterprise.gov.ie/x', fetchedAt: '2026-12-06', entries: parseIE(IE_SS, IE_SHEET) },
    PT: { url: 'https://iapmei.pt/x', fetchedAt: '2026-12-06', entries: parsePT(PT_TEXT, new Date('2026-12-06')) },
  },
}
const job = (p: Partial<RawJob>): RawJob => ({ source: 'LinkedIn', sourceId: '1', title: 'Senior React Native Engineer', company: 'Adyen', location: 'Amsterdam, Netherlands (On-site)', url: 'https://x', description: 'On-site in Amsterdam.', postedAt: '2026-12-01', ...p })

describe('sponsorMatch', () => {
  it('casa empresa da vaga com a lista do país da vaga (estrito, sem B.V./Ltd/Lda)', () => {
    expect(sponsorMatch(job({}), LISTS)).toMatchObject({ country: 'NL', kind: 'ind' })
    expect(sponsorMatch(job({ company: 'Booking.com', location: 'Amsterdam' }), LISTS)?.country).toBe('NL')
    expect(sponsorMatch(job({ company: 'Stripe Payments Europe', location: 'Dublin, Ireland' }), LISTS)).toMatchObject({ country: 'IE', kind: 'permits', count: 37 })
    expect(sponsorMatch(job({ company: '25Friday', location: 'Lisbon, Portugal' }), LISTS)).toMatchObject({ country: 'PT', kind: 'techvisa' })
  })
  it('usa o nome antes do " - " da razão social como variação', () => {
    expect(sponsorMatch(job({ company: 'Accenture Technology Solutions', location: 'Lisboa, Portugal' }), LISTS)?.country).toBe('PT')
  })
  it('não casa em outro país, nome parecido ou certificação vencida', () => {
    expect(sponsorMatch(job({ location: 'Dublin, Ireland' }), LISTS)).toBeNull()
    expect(sponsorMatch(job({ company: 'Adyen Labs' }), LISTS)).toBeNull()
    expect(sponsorMatch(job({ company: 'ABP Impex', location: 'Porto, Portugal' }), LISTS)).toBeNull()
    expect(sponsorMatch(job({ company: 'Accenture', location: 'Lisboa, Portugal' }), LISTS)).toBeNull()
  })
})

describe('pontuação com patrocinadora', () => {
  it('ganha bônus e não leva a penalidade de presencial fora de Campinas', () => {
    const j = job({})
    const f = extractFeatures(j)
    const plain = scoreJob(f)
    const s = scoreJob(f, undefined, null, sponsorMatch(j, LISTS))
    expect(plain.reasons.some((r) => /fora de Campinas/.test(r.label))).toBe(true)
    expect(s.reasons.some((r) => /fora de Campinas/.test(r.label))).toBe(false)
    expect(s.reasons.some((r) => /patrocinadora IND/.test(r.label) && r.delta > 0)).toBe(true)
    expect(s.score).toBeGreaterThan(plain.score)
  })
})
