import { describe, it, expect } from 'vitest'
import { extractFeatures } from './extract.ts'
import { scoreJob } from './scoring.ts'
import type { RawJob } from './types.ts'
import { resetConfig, setConfigOverride, weights } from '../config.ts'

function job(p: Partial<RawJob>): RawJob {
  return {
    source: 'test', sourceId: Math.random().toString(), title: 'Mid-level React Native Engineer', company: 'Acme',
    location: 'Remote', url: 'https://example.com/job', description: '', postedAt: '2026-12-01', ...p,
  }
}
const score = (p: Partial<RawJob>) => scoreJob(extractFeatures(job(p)))

describe('extractFeatures', () => {
  it('detects remote, currency and monthly salary from yearly USD', () => {
    const f = extractFeatures(job({ description: 'Fully remote (LatAm). Salary: $48,000 - $60,000 per year. React Native, TypeScript.' }))
    expect(f.workMode).toBe('remote')
    expect(f.currency).toBe('USD')
    expect(Math.round(f.monthlyUsd!)).toBe(4500)
    expect(f.stack).toEqual(expect.arrayContaining(['React Native', 'TypeScript']))
  })
  it('detects BRL salaries and Campinas', () => {
    const f = extractFeatures(job({ location: 'Campinas, SP', description: 'Presencial. Salário: R$ 6.500,00 por mês.' }))
    expect(f.workMode).toBe('onsite')
    expect(f.inHomeCity).toBe(true)
    expect(f.currency).toBe('BRL')
    expect(f.monthlyBrl).toBe(6500)
  })
  it('detects relocation and seniority', () => {
    const f = extractFeatures(job({ title: 'Mobile Engineer (Flutter)', location: 'Berlin, Germany', description: 'We offer relocation support and visa sponsorship. Mid-Senior level.' }))
    expect(f.relocation).toBe(true)
    expect(f.workMode).toBe('onsite')
    expect(f.seniority).toBe('senior')
  })
  it('detects country restrictions', () => {
    expect(extractFeatures(job({ description: 'Remote, US only. Must be authorized to work in the United States.' })).restricted).toBe(true)
  })
})

describe('scoreJob', () => {
  it('ranks remote USD in target range with stack match high', () => {
    const s = score({ description: 'Fully remote, LatAm friendly. $4,000 - $5,000/month USD. Flutter, TypeScript, Node.js. Health insurance, PTO.' })
    expect(s.score).toBeGreaterThanOrEqual(85)
    expect(s.discard).toBe(false)
    expect(s.reasons.map((r) => r.label).join(' ')).toMatch(/remoto/i)
  })

  it('relocation (dream job) ranks at least as high as remote USD', () => {
    const remote = score({ description: 'Fully remote. $4,000/month USD. React Native, TypeScript.' })
    const reloc = score({ title: 'Mid-level Mobile Engineer (Flutter)', location: 'Amsterdam, Netherlands', description: 'Hybrid. Full relocation package and visa sponsorship. Flutter, Dart. €70,000 per year.' })
    expect(reloc.score).toBeGreaterThanOrEqual(remote.score)
    expect(reloc.discard).toBe(false)
  })

  it('on-site outside Campinas is heavily penalized', () => {
    const s = score({ location: 'São Paulo, SP', description: 'Presencial, 5x na semana. React Native.' })
    expect(s.score).toBeLessThan(30)
  })

  it('on-site in Campinas paying >= R$5k is acceptable (middle score, no BRL penalty)', () => {
    const s = score({ location: 'Campinas - SP', description: 'Híbrido. Salário R$ 7.000/mês. React, TypeScript. Vale refeição, plano de saúde.' })
    expect(s.discard).toBe(false)
    expect(s.score).toBeGreaterThanOrEqual(45)
    expect(s.score).toBeLessThan(80)
  })

  it('on-site in Campinas with unknown salary shows with a warning', () => {
    const s = score({ location: 'Campinas', description: 'Presencial. React Native, TypeScript.' })
    expect(s.discard).toBe(false)
    expect(s.reasons.some((r) => /não informado/.test(r.label))).toBe(true)
  })

  it('on-site in Campinas paying below R$5k is discarded', () => {
    expect(score({ location: 'Campinas', description: 'Presencial. Salário: R$ 3.500 mensal.' }).discard).toBe(true)
  })

  it('home city comes from the profile: another city behaves exactly the same', () => {
    const recife = { name: 'Recife', aliases: ['recife', 'rec'], minMonthlyBrl: 6000 }
    const s = (p: Partial<RawJob>) => scoreJob(extractFeatures(job(p), recife), undefined, recife)
    const ok = s({ location: 'Recife - PE', description: 'Híbrido. Salário R$ 7.000/mês. React, TypeScript. Vale refeição, plano de saúde.' })
    const same = score({ location: 'Campinas - SP', description: 'Híbrido. Salário R$ 7.000/mês. React, TypeScript. Vale refeição, plano de saúde.' })
    expect(ok.score).toBe(same.score)
    expect(ok.reasons.some((r) => /híbrido em Recife/.test(r.label))).toBe(true)
    // o mínimo também é do perfil: R$5.500 passa em Campinas (mín. 5k) e é descartado em Recife (mín. 6k)
    expect(s({ location: 'REC', description: 'Presencial. Salário: R$ 5.500 mensal.' }).discard).toBe(true)
    expect(score({ location: 'Campinas', description: 'Presencial. Salário: R$ 5.500 mensal.' }).discard).toBe(false)
    // Campinas não é a cidade-base nesse perfil
    expect(s({ location: 'Campinas', description: 'Presencial. React.' }).reasons.some((r) => /fora de Recife/.test(r.label))).toBe(true)
  })

  it('extraStack (config/jobs.json) adds technologies to detect and weigh', () => {
    const w = { ...weights(), extraStack: { Python: '\\bpython\\b' }, stackWeights: { Python: 15 } } as any
    setConfigOverride({ weights: w })
    try {
      const f = extractFeatures(job({ title: 'Python Developer', description: 'Remote. Python, Django.' }))
      expect(f.stack).toContain('Python')
      expect(scoreJob(f, w).reasons.find((r) => /Python ✔/.test(r.label))?.delta).toBe(15)
    } finally { resetConfig() }
  })

  it('without a home city every on-site job is "outside"', () => {
    const none = { name: '', aliases: [], minMonthlyBrl: 0 }
    const f = extractFeatures(job({ location: 'Campinas', description: 'Presencial. React.' }), none)
    expect(f.inHomeCity).toBe(false)
    expect(scoreJob(f, undefined, none).reasons.some((r) => /fora de sua cidade/.test(r.label))).toBe(true)
  })

  it('remote paid in BRL is heavily penalized', () => {
    const usd = score({ description: 'Remote. $4,000/month. React Native.' })
    const brl = score({ description: 'Remoto. Salário R$ 9.000 CLT. React Native.' })
    expect(usd.score - brl.score).toBeGreaterThanOrEqual(30)
  })

  it('alvo é pleno e júnior: pleno > júnior > sênior > staff (com os pesos de teste)', () => {
    const d = 'Remote, $4,000/month. Flutter.'
    const mid = score({ title: 'Mid-level Flutter Developer', description: d }).score
    const jr = score({ title: 'Junior Flutter Developer', description: d }).score
    const sr = score({ title: 'Senior Flutter Developer', description: d }).score
    const staff = score({ title: 'Staff Flutter Engineer', description: d }).score
    expect(mid).toBeGreaterThan(jr)
    expect(jr).toBeGreaterThan(sr)
    expect(sr).toBeGreaterThan(staff)
    expect(jr).toBeGreaterThanOrEqual(65)
  })

  it('reconhece níveis por número e termos comuns', () => {
    const lv = (title: string) => extractFeatures(job({ title, description: '' })).seniority
    expect(lv('Software Engineer II - Full Stack')).toBe('mid')
    expect(lv('Mobile Developer 2')).toBe('mid')
    expect(lv('Software Engineer I')).toBe('junior')
    expect(lv('Associate Software Engineer')).toBe('junior')
    expect(lv('Entry-level React Developer')).toBe('junior')
    expect(lv('Sr. Software Engineer II')).toBe('senior')
    expect(lv('Software Engineer III')).toBe('senior')
  })

  it('US-only roles are penalized', () => {
    expect(score({ description: 'Remote, US only, no visa sponsorship. $8,000/month. React Native.' }).score).toBeLessThan(50)
  })

  it('"USA Only" location wins over US-internal relocation assistance', () => {
    const f = extractFeatures(job({ location: 'USA Only', description: 'Remote. We offer relocation assistance. $10,000/month. TypeScript.' }))
    expect(f.restricted).toBe(true)
    expect(f.relocation).toBe(false)
    expect(scoreJob(f).score).toBeLessThan(60)
  })

  it('explicit visa sponsorship still counts as relocation', () => {
    const f = extractFeatures(job({ location: 'United States', description: 'On-site in Austin. We provide visa sponsorship and relocation.' }))
    expect(f.relocation).toBe(true)
    expect(f.restricted).toBe(false)
  })

  it('ignores implausible salary numbers (funding, ranges mangled)', () => {
    const f = extractFeatures(job({ description: 'We raised $250,000,000. Remote. Pay: $90,000 - $120,000 per year.' }))
    expect(Math.round(f.monthlyUsd!)).toBe(8750)
    const g = extractFeatures(job({ description: 'Remote. Compensation $17,604,000k.' }))
    expect(g.monthlyUsd).toBeUndefined()
  })

  it('penalizes management roles (not IC)', () => {
    const ic = score({ title: 'Mobile Engineer', description: 'Remote. $6,000/month. React Native.' })
    const mgr = score({ title: 'Engineering Manager - Mobile', description: 'Remote. $6,000/month. React Native.' })
    expect(ic.score - mgr.score).toBeGreaterThanOrEqual(20)
  })

  it('pesos de stack (teste): Flutter e C#/.NET > TS/React/Node > Swift/Kotlin > React Native', () => {
    const pts = (tech: string) => score({ title: 'Engineer', description: `Remote. $5,000/month. ${tech}.` }).reasons.find((r) => /✔/.test(r.label) && !/remoto|pleno|sal/.test(r.label))?.delta ?? 0
    expect(pts('Flutter')).toBe(12)
    expect(pts('C#')).toBe(12)
    expect(pts('.NET')).toBe(12)
    expect(pts('TypeScript')).toBe(6)
    expect(pts('Node.js')).toBe(6)
    expect(pts('React')).toBe(6)
    expect(pts('Kotlin')).toBe(3)
    expect(pts('React Native')).toBe(2)
    expect(pts('Angular')).toBe(2) // secundária, como RN (09/12/2026)
    expect(pts('Flutter, Dart, C#, TypeScript')).toBe(25) // teto
  })
  it('Flutter como principal e React Native como desejável é boa vaga: soma os dois', () => {
    const r = score({ title: 'Mid-level Flutter Developer', description: 'Remote. $5,000/month. Flutter required; React Native is a plus.' })
    expect(r.reasons.find((x) => /Flutter/.test(x.label))?.delta).toBe(14)
    const flutter = score({ title: 'Mid-level Flutter Developer', description: 'Remote. $5,000/month. Flutter required.' })
    const rn = score({ title: 'Mid-level React Native Developer', description: 'Remote. $5,000/month. React Native required.' })
    expect(r.score).toBeGreaterThan(flutter.score)
    expect(r.score - rn.score).toBeGreaterThanOrEqual(10)
  })
  it('vaga só de Angular não é "stack não bate": é secundária', () => {
    const r = score({ title: 'Angular Developer', description: 'Remote. $5,000/month. We build our SPA with Angular and RxJS. '.repeat(5) })
    expect(r.reasons.find((x) => /stack não bate/.test(x.label))).toBeUndefined()
    expect(r.reasons.find((x) => /Angular ✔/.test(x.label))?.delta).toBe(2)
  })
  it('Dart junto com Flutter não conta duas vezes', () => {
    const r = score({ title: 'Engineer', description: 'Remote. $5,000/month. Flutter and Dart.' })
    expect(r.reasons.find((x) => /Flutter/.test(x.label))?.delta).toBe(12)
  })

  it('penalizes jobs with none of his stack', () => {
    const s = score({ title: 'Senior C++ Engineer', description: 'Remote. $6,000/month. C++, CUDA.' })
    expect(s.reasons.some((r) => /stack/.test(r.label))).toBe(true)
    expect(s.score).toBeLessThan(score({ title: 'Senior Engineer', description: 'Remote. $6,000/month. TypeScript.' }).score - 10)
  })

  it('real-world negations do not count as relocation', () => {
    const neg = [
      'We don’t sponsor visas. Base salary is localized.',
      'Visa sponsorship is not available for this role.',
      'At this time, we are not able to offer new non-immigrant visa sponsorship or OPT hiring for this position.',
      'We do not offer a relocation with this position, you must be based in the Netherlands or can relocate yourself.',
      'Please note that visa sponsorship is not available for this position.',
    ]
    for (const d of neg) expect(extractFeatures(job({ location: 'Remote', description: d })).relocation, d).toBe(false)
  })

  it('requiring US work authorization without sponsorship is a restriction', () => {
    const f = extractFeatures(job({ location: 'Remote', description: 'Candidates must be able to work in the United States without requiring employment-based visa sponsorship now or in the future.' }))
    expect(f.restricted).toBe(true)
    expect(f.relocation).toBe(false)
  })

  it('positive relocation sentences still count even if another sentence is negative', () => {
    const f = extractFeatures(job({ location: 'Berlin, Germany', description: 'We offer full relocation support to Berlin. We do not hire contractors.' }))
    expect(f.relocation).toBe(true)
  })

  it('ignores sponsor/visa substrings that are not about mobility', () => {
    const texts = [
      'US employees are automatically covered under Smartsheet-sponsored life insurance.',
      'Our program delivers cost savings for plan sponsors.',
      'Enjoy a sponsored gym membership.',
      'Supervisando la ejecucion de agentes de IA.',
    ]
    for (const d of texts) expect(extractFeatures(job({ location: 'Anywhere in the World', description: d })).relocation, d).toBe(false)
  })

  it('does not split sentences at "U.S." abbreviations', () => {
    const f = extractFeatures(job({ location: 'USA Only', description: 'Hyertek will not sponsor applicants for a U.S. work visa status for this opportunity.' }))
    expect(f.relocation).toBe(false)
  })

  it('score is always clamped to 0..100', () => {
    const s = score({ title: 'Junior Intern', location: 'Recife', description: 'Presencial. R$ 1.500. US only.' })
    expect(s.score).toBeGreaterThanOrEqual(0)
    const top = score({ location: 'Toronto, Canada', description: 'Remote or relocation with visa sponsorship. $9,000/month USD. React Native, Flutter, TypeScript, Node, .NET, Swift, Kotlin. Health, equity, PTO.' })
    expect(top.score).toBeLessThanOrEqual(100)
  })
})

describe('salário pesa pouco (a maioria das vagas boas não informa)', () => {
  it('vaga remota internacional sem salário fica no máximo 10 pontos atrás da mesma vaga com salário alto', () => {
    const desc = 'Fully remote, work from anywhere. React Native and TypeScript. Health insurance.'
    const withSalary = score({ description: `${desc} Salary: $90,000 - $110,000 per year.` }).score
    const without = score({ description: desc }).score
    expect(withSalary - without).toBeLessThanOrEqual(10)
  })
  it('vaga em Campinas sem salário perde pouco', () => {
    const r = score({ location: 'Campinas, SP', description: 'Híbrido em Campinas. React, TypeScript.' })
    const sal = r.reasons.find((x) => /Campinas/.test(x.label))
    expect(sal?.delta ?? 0).toBeGreaterThanOrEqual(-3)
  })
})

describe('restrição pelo local da vaga remota', () => {
  const r = (location: string, description = 'Fully remote. React, TypeScript.') => extractFeatures(job({ location, description, remoteHint: true })).restricted
  it('remota só num país ou região de fora conta como restrita', () => {
    for (const l of ['Canada (Remote)', 'Asia Only', 'Remote - US', 'India (Remote)', 'Remote, Canada; Remote, United States', 'Poland', 'EMEA (Remote)', 'Argentina']) expect(r(l), l).toBe(true)
  })
  it('Brasil, LATAM, Américas, mundo e cidades brasileiras continuam abertas', () => {
    for (const l of ['Remote', 'Remoto', 'Remoto (Brasil)', 'Brazil, Argentina', 'Remote (LATAM)', 'Anywhere in the World', 'Worldwide', 'Americas', 'Valinhos/SP', 'Remote (Remote)', '']) expect(r(l), l).toBe(false)
  })
  it('vaga com visto explícito não conta como restrita', () => {
    expect(r('Canada (Remote)', 'Remote. We offer visa sponsorship and relocation.')).toBe(false)
  })
})

describe('vaga sem descrição (só título)', () => {
  it('não perde pontos por stack: a stack é desconhecida, não errada', () => {
    const r = score({ title: 'Desenvolvedor(a) Pleno Fullstack Híbrido Campinas', location: 'Campinas', description: 'Desenvolvedor(a) Pleno Fullstack Híbrido Campinas · Empresa X · 1 vaga - Campinas · A Combinar' })
    expect(r.reasons.find((x) => /stack não bate/.test(x.label))).toBeUndefined()
  })
  it('com descrição de verdade e sem a stack do perfil, continua perdendo', () => {
    const r = score({ title: 'Backend Developer', description: 'We are looking for a Go and Rust engineer to build distributed systems with Kafka, gRPC and Kubernetes. '.repeat(4) })
    expect(r.reasons.find((x) => /stack não bate/.test(x.label))).toBeDefined()
  })
})

describe('auditoria da lista (09/12/2026)', () => {
  const f = (p: Partial<RawJob>) => extractFeatures(job(p))
  it('"sem informação de visto ou relocação" (resumo do Claude) não é relocação', () => {
    expect(f({ location: 'Rio de Janeiro/RJ (On-site)', description: 'React. Benefício: vale-transporte. Sem informação de visto ou relocação.' }).relocation).toBe(false)
    expect(f({ location: 'Belo Horizonte (Remote)', description: '100% remoto. Sem menção a visto ou relocação.' }).relocation).toBe(false)
  })
  it('"Sr. Software Engineer I" é sênior, não júnior', () => {
    expect(f({ title: 'Sr. Software Engineer I (Remote Eligible)' }).seniority).toBe('senior')
    expect(f({ title: 'Software Engineer I' }).seniority).toBe('junior')
  })
  it('"candidates based in X only" e "Remote, Florida" são restritas', () => {
    expect(f({ title: 'Mobile Developer (Candidates Based in the Netherlands Only)', location: 'Amsterdam', description: 'Visa and relocation for the right person. Swift.' }).restricted).toBe(true)
    expect(f({ location: 'Remote, Florida', description: 'Remote. React.', remoteHint: true }).restricted).toBe(true)
    expect(f({ location: 'Austin, TX (Remote)', description: 'Remote. React.', remoteHint: true }).restricted).toBe(true)
  })
  it('país em português (como o LinkedIn mostra) também conta', () => {
    for (const l of ['Irlanda (Remote)', 'Alemanha (Remote)', 'União Europeia (Remote)', 'Estados Unidos (Remote)', 'Reino Unido (Remote)', 'Países Baixos (Remote)'])
      expect(f({ location: l, description: 'Remote. React.', remoteHint: true }).restricted, l).toBe(true)
    expect(f({ location: 'Natal e Região, Brasil (Remote)', description: 'Remote. React.', remoteHint: true }).restricted).toBe(false)
  })
  it('"bandeira Visa" (cartão) não é visto', () => {
    expect(f({ location: 'Remote, Ireland', description: 'Benefício flexível - cartão de crédito, bandeira visa, você recebe o valor.' }).relocation).toBe(false)
  })
  it('relocação para vaga no Brasil não conta (não leva para fora)', () => {
    expect(f({ location: 'Florianópolis, SC', description: 'Relocation package available for candidates from other states.' }).relocation).toBe(false)
    expect(f({ location: 'Brazil', description: 'We offer relocation support.' }).relocation).toBe(false)
    expect(f({ location: 'Amsterdam, Netherlands', description: 'We offer relocation support.' }).relocation).toBe(true)
  })
  it('cidades alemãs e outros países da Europa contam como lugar de fora', () => {
    for (const l of ['Munich (Remote)', 'Berlin (Remote)', 'Würzburg, Germany', 'Moldova', 'Serbia (Remote)'])
      expect(f({ location: l, description: 'Remote. React.', remoteHint: true }).restricted, l).toBe(true)
  })
  it('estágio e Werkstudent são descartados', () => {
    expect(score({ title: 'Mandatory/Voluntary Internship(Unpaid): Agentic Backend', description: 'Remote. Node.' }).discard).toBe(true)
    expect(score({ title: 'Werkstudent (m/w/d) – Softwaretest', description: 'Remote. TypeScript.' }).discard).toBe(true)
    expect(score({ title: 'Estágio em Desenvolvimento', description: 'Remoto. React.' }).discard).toBe(true)
    expect(score({ title: 'Desenvolvedor Júnior', description: 'Remoto. React.' }).discard).toBe(false)
  })
})

describe('stack de quem configurou outra área (configuração guiada)', () => {
  it('tecnologia reconhecida mas com peso 0 não conta como "stack bate"', () => {
    const w = { ...weights(), stackWeights: { Python: 12, Flutter: 0 } as any, extraStack: { Python: '\\bpython\\b' } as any }
    setConfigOverride({ weights: w })
    try {
      const desc = 'We build mobile apps with Flutter and Dart. '.repeat(10)
      const r = scoreJob(extractFeatures(job({ title: 'Flutter Developer', description: desc })), w)
      expect(r.reasons.find((x) => /stack não bate/.test(x.label))).toBeDefined()
      const ok = scoreJob(extractFeatures(job({ title: 'Backend Developer', description: `Python and Flutter. ${desc}` })), w)
      expect(ok.reasons.find((x) => /Python ✔/.test(x.label))?.delta).toBe(12)
      expect(ok.reasons.find((x) => /Flutter ✔/.test(x.label))).toBeUndefined()
    } finally {
      resetConfig()
    }
  })
})
