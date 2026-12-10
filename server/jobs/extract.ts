import type { Currency, JobFeatures, RawJob, Seniority, WorkMode } from './types.ts'
import { homeCityMatcher, profile, weights, type HomeCity } from '../config.ts'

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** "6.500,00" → 6500 · "48,000" → 48000 · "4.5" → 4.5 */
export function parseAmount(s: string): number {
  const t = s.trim().replace(/\s/g, '')
  const dec = /[.,](\d{1,2})$/.exec(t)
  if (dec) {
    const int = t.slice(0, dec.index).replace(/[.,]/g, '')
    return Number(`${int}.${dec[1]}`)
  }
  return Number(t.replace(/[.,]/g, ''))
}

const FX_TO_USD: Record<Exclude<Currency, 'BRL'>, number> = { USD: 1, EUR: 1.08, GBP: 1.27, CAD: 0.73 }

const NUM = String.raw`(\d[\d.,]*)\s?(k)?`
const MONEY: { cur: Currency; re: RegExp }[] = [
  { cur: 'BRL', re: new RegExp(String.raw`(?:r\$|brl)\s?${NUM}`, 'gi') },
  { cur: 'CAD', re: new RegExp(String.raw`(?:c\$|cad\s?\$?)\s?${NUM}`, 'gi') },
  { cur: 'EUR', re: new RegExp(String.raw`(?:€|eur\s)\s?${NUM}`, 'gi') },
  { cur: 'GBP', re: new RegExp(String.raw`£\s?${NUM}`, 'gi') },
  { cur: 'USD', re: new RegExp(String.raw`(?:us\$|usd\s?\$?|\$)\s?${NUM}`, 'gi') },
]

function detectPeriod(after: string, amount: number, cur: Currency): 'year' | 'month' | 'hour' {
  const a = fold(after)
  if (/(\/\s?h(ou)?r|per hour|an hour|hourly|\/hora|por hora)/.test(a)) return 'hour'
  if (/(year|\/\s?yr|annual|annum|\bano\b|anual|\/\s?y\b|\bpa\b)/.test(a)) return 'year'
  if (/(month|\/\s?mo\b|\bmes\b|mensal|\/\s?m\b)/.test(a)) return 'month'
  if (amount < 200) return 'hour'
  if (cur === 'BRL') return amount >= 60000 ? 'year' : 'month'
  return amount >= 20000 ? 'year' : 'month'
}

function extractSalary(text: string): { currency?: Currency; monthly?: number } {
  let rest = text
  for (const { cur, re } of MONEY) {
    const amounts: number[] = []
    let lastEnd = 0
    let found = false
    for (const m of rest.matchAll(re)) {
      found = true
      let v = parseAmount(m[1])
      if (m[2]) v *= 1000
      // descarta números implausíveis para salário (rodadas de investimento, lixo de formatação)
      if (!Number.isFinite(v) || v < 10 || v > 1_000_000) continue
      amounts.push(v)
      lastEnd = (m.index ?? 0) + m[0].length
      if (amounts.length === 2) break
    }
    if (amounts.length) {
      const lo = amounts[0]
      const hi = amounts.length > 1 && amounts[1] >= lo ? amounts[1] : lo
      const mid = (lo + hi) / 2
      const period = detectPeriod(rest.slice(lastEnd, lastEnd + 40), lo, cur)
      const monthly = period === 'year' ? mid / 12 : period === 'hour' ? mid * 160 : mid
      const max = cur === 'BRL' ? 200_000 : 60_000
      return { currency: cur, monthly: monthly >= 300 && monthly <= max ? monthly : undefined }
    }
    if (found) return { currency: cur }
    rest = rest.replace(re, ' ') // evita que "R$" seja lido como "$"
  }
  return {}
}

const BUILTIN_STACK: [string, RegExp][] = [
  ['React Native', /react[ -]?native/],
  ['Flutter', /\bflutter\b/],
  ['Dart', /\bdart\b/],
  ['React', /\breact(\.js|js)?\b(?![ -]?native)/],
  ['TypeScript', /\btypescript\b/],
  ['Node', /\bnode(\.js|js)?\b/],
  ['.NET', /\.net\b|dotnet|\bc#/],
  ['Swift', /\bswift\b/],
  ['Kotlin', /\bkotlin\b/],
  ['Angular', /\bangular(js)?\b/],
]

/** Nomes que o detector embutido já reconhece (não precisam de regex em `extraStack`). */
export const BUILTIN_STACK_NAMES = BUILTIN_STACK.map(([n]) => n)

/** Detector embutido + `extraStack` de config/jobs.json (nome → regex). */
let stackCache: { src: unknown; list: [string, RegExp][] } | undefined
function stackDetectors(): [string, RegExp][] {
  const extra = ((weights() as any).extraStack ?? {}) as Record<string, string>
  if (stackCache?.src === extra) return stackCache.list
  const list = [...BUILTIN_STACK, ...Object.entries(extra).filter(([k]) => k !== '_comment').map(([k, re]) => [k, new RegExp(re)] as [string, RegExp])]
  stackCache = { src: extra, list }
  return list
}

let homeCache: { src: HomeCity | undefined; test: (t: string) => boolean } | undefined
function inHomeCityTest(hc: HomeCity | undefined) {
  if (homeCache?.src !== hc) homeCache = { src: hc, test: homeCityMatcher(hc) }
  return homeCache!.test
}

const MOBILITY = /\b(relocation|relocate|relocating|realocacao|relocacao|visas?)\b/
const NEGATION = /(\bno\b|\bnot\b|n't|n’t|\bwithout\b|\bunable\b|\bcannot\b|unavailable|\bnao\b|\bsem\b|nenhum|must be based|must reside|yourself)/
const VISA = /\bvisas?\b/

/** Classifica as frases que falam de relocação/visto em positivas e negativas. */
function mobilitySentences(t: string) {
  const sentences = t.replace(/\bu\.s\.(a\.)?/g, 'us').replace(/\be\.g\.|\bi\.e\./g, 'eg').split(/(?<=[.!?;])\s+|\n+/).filter((x) => MOBILITY.test(x))
  return {
    positive: sentences.filter((x) => !NEGATION.test(x)),
    negative: sentences.filter((x) => NEGATION.test(x)),
  }
}

export function extractFeatures(job: RawJob, homeCity: HomeCity | undefined = profile().homeCity): JobFeatures {
  const raw = `${job.title}\n${job.location}\n${job.salaryText ?? ''}\n${job.description}`
  const t = fold(raw)
  const title = fold(job.title)
  const loc = fold(job.location)

  let workMode: WorkMode = 'unknown'
  if (/\b(hybrid|hibrido)\b/.test(t)) workMode = 'hybrid'
  else if (/\b(presencial|on-?site|in-office|in office|office-based)\b/.test(t)) workMode = 'onsite'
  else if (job.remoteHint || /\b(remote|remoto|home office|anywhere|work from home|wfh|distributed)\b/.test(t)) workMode = 'remote'
  else if (loc.trim()) workMode = 'onsite'

  const { currency, monthly } = extractSalary(raw)
  const monthlyUsd = currency && currency !== 'BRL' && monthly !== undefined ? monthly * FX_TO_USD[currency] : undefined
  const monthlyBrl = currency === 'BRL' ? monthly : undefined

  // "bandeira Visa" / "Visa card" é cartão, não visto
  const mob = mobilitySentences(t.replace(/(bandeira|cartao( de credito)?|cards?)\s+visa|visa\s+(card|vale|electron|debito|debit|credito|credit)/g, ' '))
  const explicitVisa = mob.positive.some((x) => VISA.test(x))
  const relocationWord = mob.positive.length > 0
  const countryOnly =
    /\b(us|usa|u\.s\.|united states|uk|canada|eu|europe|americas)[ -]only\b/.test(t) ||
    /(authorized to work in the (us|u\.s\.|united states)|eligible to work in the (us|united states)|\bus citizens?\b|citizenship required|security clearance|must (be based|reside|live) in (the )?(us|usa|united states|uk|canada|eu)|no visa sponsorship|unable to sponsor|not able to sponsor|cannot sponsor|without sponsorship|work in the (us|u\.s\.|united states) without requiring)/.test(t)
  // "Candidates based in the Netherlands only": restrição dura, vale mesmo se falar em visto
  const hardOnly = /\b(candidates|applicants|people|persons)?\s*(based|located|residing|living) in (the )?[a-z ]{2,30} only\b|\bonly (for )?(candidates|applicants) (based|located|residing|living) in\b/.test(t)
  // "relocation assistance" numa vaga "US only" é relocação dentro dos EUA: não serve para quem está fora
  // relocação para uma vaga no Brasil não leva para fora: não conta
  const inBrazil = /\b(brasil|brazil)\b/.test(loc) || /(?:^|[,\-–/(]\s*)(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b/.test(job.location)
  const relocation = !hardOnly && !inBrazil && (explicitVisa || (relocationWord && !countryOnly))
  // vaga remota cujo local só cita países/regiões de fora (ex.: "Canada (Remote)", "Asia Only") exige morar lá
  const openPlace = /\b(brazil|brasil|latam|latin america|south america|americas|worldwide|anywhere|global|world)\b/.test(loc)
  const foreignPlace = /\b(us|usa|u\.s\.|united states|canada|uk|united kingdom|england|london|ireland|europe|eu|emea|asia|apac|india|philippines|pakistan|australia|new zealand|germany|deutschland|france|spain|portugal|netherlands|poland|romania|ukraine|mexico|argentina|colombia|chile|peru|uruguay|singapore|japan|israel|south africa|nigeria|kenya|moldova|serbia|croatia|bulgaria|hungary|czech|czechia|slovakia|slovenia|greece|turkey|egypt|morocco|vietnam|thailand|indonesia|malaysia|korea|taiwan|hong kong|uae|dubai|saudi|qatar|estonia|latvia|lithuania|belgium|sweden|norway|denmark|finland|switzerland|austria|italy|luxembourg|cyprus|malta|armenia|scotland|wales|berlin|munich|munchen|hamburg|frankfurt|cologne|koln|stuttgart|dusseldorf|leipzig|dresden|nuremberg|nurnberg|wurzburg|bonn|hannover|bremen|karlsruhe|mannheim|heidelberg|potsdam|amsterdam|rotterdam|utrecht|eindhoven|dublin|cork|lisbon|lisboa|porto|madrid|barcelona|paris|vienna|zurich|warsaw|krakow|prague|stockholm|copenhagen|oslo|helsinki|brussels|milan|rome|toronto|vancouver|montreal|new york|san francisco|seattle|austin|boston|chicago)\b/.test(loc) ||
    // como o LinkedIn mostra em português
    /\b(eua|estados unidos|reino unido|irlanda|alemanha|holanda|paises baixos|espanha|franca|italia|uniao europeia|europa|polonia|suica|suecia|austria|belgica|dinamarca|noruega|finlandia|japao|china|cingapura)\b/.test(loc) ||
    // estados dos EUA (por nome, ou sigla depois de vírgula; fora as que coincidem com UFs do Brasil)
    /\b(florida|california|texas|new york|washington|massachusetts|illinois|colorado|oregon|arizona|virginia|north carolina|ohio|michigan|pennsylvania|new jersey|utah|minnesota|tennessee)\b/.test(loc) ||
    /,\s*(AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MI|MN|MO|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|RI|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b/.test(job.location)
  const placeOnly = workMode === 'remote' && foreignPlace && !openPlace
  const restricted = hardOnly || ((countryOnly || placeOnly) && !explicitVisa)

  let seniority: Seniority = 'unknown'
  const lvl = /(engineer|developer|programmer|dev)\s+(iv|iii|ii|i|[1-4])(?![a-z0-9])/.exec(title)?.[2]
  if (/(staff|principal|distinguished)/.test(title)) seniority = 'staff'
  else if (/(senior|\bsr\b)/.test(title)) seniority = 'senior' // "Sr. Software Engineer I": o "I" é o degrau dentro do sênior
  else if (/(junior|\bjr\b|intern\b|internship|estagi|trainee|associate|entry[- ]level|graduate)/.test(title) || lvl === 'i' || lvl === '1') seniority = 'junior'
  else if (/(senior|\bsr\b|mid[- ]senior|lead\b)/.test(t) || ['iii', 'iv', '3', '4'].includes(lvl ?? '')) seniority = 'senior'
  else if (/(\bmid\b|pleno|mid-level|intermediate)/.test(t) || lvl === 'ii' || lvl === '2') seniority = 'mid'

  const stack = stackDetectors().filter(([, re]) => re.test(t)).map(([n]) => n)
  const benefits = /(health|insurance|\bpto\b|paid time off|vacation|equity|stock options|401k|plano de saude|vale (refeicao|alimentacao)|beneficios|bonus|gympass|wellhub|stipend|parental leave)/.test(t)
  const inHomeCity = inHomeCityTest(homeCity)(t)
  const management = /(manager|head of|director|\bvp\b|vice president|chief|\bcto\b)/.test(title)

  return { job, workMode, currency, monthlyUsd, monthlyBrl, relocation, restricted, seniority, stack, benefits, inHomeCity, management }
}
