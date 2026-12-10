import { profile, weights, type HomeCity, type Weights } from '../config.ts'
import type { JobFeatures, JobScore, Reason } from './types.ts'
import type { RuralMatch } from './rural.ts'
import type { SponsorMatch } from './sponsors.ts'

export type { Weights }

const SHORT: Record<string, string> = { 'React Native': 'RN', TypeScript: 'TS' }

/** Linguagens fora da sua stack (config/jobs.json → otherStackPattern): com elas, uma descrição curta já diz que a stack não bate. */
let otherCache: { src: string; re: RegExp } | undefined
const otherStack = (src: string) => (otherCache?.src === src ? otherCache.re : (otherCache = { src, re: new RegExp(src || '(?!)') }).re)

/** rural: resultado do programa rural do Canadá. No ✔ ignora salário baixo, júnior, fora da stack,
 * presencial e restrição de país; no "~" ignora só presencial e fora da stack.
 * homeCity: cidade-base do perfil, onde presencial/híbrido é aceitável acima do salário mínimo dela. */
export function scoreJob(f: JobFeatures, w: Weights = weights(), rural?: RuralMatch | null, sponsor?: SponsorMatch | null, homeCity: HomeCity = profile().homeCity): JobScore {
  const reasons: Reason[] = []
  let discard = false
  const add = (label: string, delta: number) => reasons.push({ label, delta })
  const eligible = rural?.status === 'eligible'
  const skip = new Set<string>(eligible ? ['salaryBelow3k', 'junior', 'noStack', 'onsite', 'restricted'] : rural ? ['noStack', 'onsite'] : [])

  // empresa que patrocina visto no país da vaga: conta como caminho de relocação (sem a penalidade de presencial)
  if (sponsor) {
    skip.add('onsite')
    add(sponsor.label, sponsor.country === 'NL' ? w.sponsorNL : sponsor.country === 'IE' ? w.sponsorIE : w.sponsorPT)
  }

  if (rural) {
    if (eligible) add(`✔ programa rural · ${rural.communityName}`, w.ruralEligible)
    else add(`~ quase programa rural · ${rural.communityName}: ${rural.missing.join('; ')}`, w.ruralAlmost)
  }

  const foreign = f.currency && f.currency !== 'BRL'
  const onsiteLike = f.workMode === 'onsite' || f.workMode === 'hybrid'

  if (f.workMode === 'remote') {
    if (foreign) add(`remoto ${f.currency} ✔`, w.remoteForeignCurrency)
    else if (f.currency === 'BRL') add('remoto pago em BRL', w.remoteBrl)
    else add('remoto (moeda não informada)', w.remoteUnknownCurrency)
  }

  if (f.relocation) add('relocação ✔✔', w.relocation)

  if (f.monthlyUsd !== undefined) {
    const k = (f.monthlyUsd / 1000).toFixed(1).replace(/\.0$/, '')
    if (f.monthlyUsd >= 4000) add(`~US$${k}k/mês`, w.salaryAtOrAbove4k)
    else if (f.monthlyUsd >= 3000) add(`~US$${k}k/mês (na faixa)`, w.salaryInRange3to4k)
    else if (!skip.has('salaryBelow3k')) add(`~US$${k}k/mês (abaixo de 3k)`, w.salaryBelow3k)
  }

  if (f.stack.length) {
    // Dart junto com Flutter é a mesma coisa: conta uma vez só
    const techs = f.stack.includes('Flutter') ? f.stack.filter((s) => s !== 'Dart') : f.stack
    const sw = w.stackWeights as unknown as Record<string, number>
    const pts = techs.reduce((sum, s) => sum + (sw[s] ?? 0), 0)
    add(techs.map((s) => `${SHORT[s] ?? s} ✔`).join(' '), Math.min(w.stackMax, pts))
  } else if (f.job.description.trim().length < 200 && !otherStack(w.otherStackPattern).test(`${f.job.title} ${f.job.description}`.toLowerCase())) add('stack não informada (vaga sem descrição)', 0)
  else if (!skip.has('noStack')) add('stack não bate com a sua', w.noStack)

  // os pesos de nível (config/jobs.json) definem o alvo; no exemplo: pleno e júnior, sênior e staff acima do alvo
  const lvl = (label: string, d: number) => add(`${label}${d > 0 ? ' ✔' : d < 0 ? ' (acima do alvo)' : ''}`, d)
  if (f.seniority === 'senior') lvl('sênior', w.senior)
  else if (f.seniority === 'mid') lvl('pleno', w.mid)
  else if (f.seniority === 'staff') lvl('staff/principal', w.staff)
  else if (f.seniority === 'junior' && !(skip.has('junior') && w.junior < 0)) add(`júnior/estágio${w.junior > 0 ? ' ✔' : ''}`, w.junior)

  if (f.management) add('gestão (não é IC)', w.management)

  // estágio fica fora do alvo
  if (/\bintern(ship)?\b|internship|est[aá]gi|werkstudent|working student/i.test(f.job.title)) { add('estágio (fora do alvo)', 0); discard = true }

  if (f.benefits) add('benefícios ✔', w.benefits)
  else if (f.job.description.length > 200) add('sem benefícios mencionados', w.noBenefits)

  if (onsiteLike && !skip.has('onsite')) {
    const mode = f.workMode === 'hybrid' ? 'híbrido' : 'presencial'
    const city = homeCity?.name || 'sua cidade'
    const min = homeCity?.minMonthlyBrl ?? 0
    if (f.inHomeCity) {
      if (f.monthlyBrl !== undefined && f.monthlyBrl < min) {
        add(`${mode} ${city} abaixo de R$${min / 1000}k`, 0)
        discard = true
      } else if (f.monthlyBrl !== undefined) {
        add(`${mode} em ${city}, R$${Math.round(f.monthlyBrl).toLocaleString('pt-BR')} ✔`, w.homeCitySalaryOk)
      } else if (!foreign) {
        add(`${mode} em ${city}: salário não informado (mín. R$${min / 1000}k)`, w.homeCitySalaryUnknown)
      }
    } else if (!f.relocation) {
      add(`${mode} fora de ${city}`, w.onsiteOutsideHomeCity)
    }
  }

  if (f.restricted && !skip.has('restricted')) add('restrito a país/visto', w.restricted)

  const total = w.base + reasons.reduce((s, r) => s + r.delta, 0)
  return { score: Math.max(0, Math.min(100, Math.round(total))), discard, reasons }
}
