import type { RawJob } from '../types.ts'
import { htmlToText, decodeEntities, get, postJson, iso, sleep } from './util.ts'
import { profile, weights } from '../../config.ts'
import { stackTerms, siteTerms, cityPaths, type Site } from './queries.ts'

// Fontes de maior volume: Remote Rocketship, EURES,
// Catho, Sólides, InfoJobs e Arc.dev. Todas por página pública ou API pública, sem login, permitidas no
// robots.txt. Indeed, Google Vagas e Glassdoor bloqueiam robôs: vão pelo Chrome do usuário (browser.ts).

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const place = (...parts: unknown[]) => parts.map(str).filter(Boolean).join(', ')
const usd = (min: unknown, max: unknown, per: 'month' | 'year') => (Number(min) ? `$${min} - $${Number(max) || min} per ${per}` : undefined)
const text = (html: string) => htmlToText(html).replace(/\s+/g, ' ').trim()

function nextData(html: string): any {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)
  if (!m) return null
  try { return JSON.parse(m[1])?.props?.pageProps ?? null } catch { return null }
}

/** Páginas do Next com App Router: os dados vêm em pedaços em self.__next_f.push([1,"..."]). */
function flightStream(html: string): string {
  return [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].map((m) => { try { return JSON.parse(m[1]) } catch { return '' } }).join('')
}

/** Textos longos vêm à parte como "<id>:T<tamanho em bytes, hex>,<texto>" (sem \n no fim: a próxima linha vem colada)
 * e o objeto só guarda "$<id>". Lê as linhas em sequência, em bytes. */
function flightTexts(stream: string): Map<string, string> {
  const buf = Buffer.from(stream, 'utf8')
  const out = new Map<string, string>()
  let i = 0
  while (i < buf.length) {
    const head = /^([0-9a-f]+):(T([0-9a-f]+),)?/.exec(buf.subarray(i, i + 40).toString('latin1'))
    if (head?.[2]) {
      const start = i + head[0].length, len = parseInt(head[3], 16)
      out.set(head[1], buf.subarray(start, start + len).toString('utf8'))
      i = start + len
      continue
    }
    const nl = buf.indexOf(10, i)
    if (nl < 0) break
    i = nl + 1
  }
  return out
}

function flightObject(html: string, key: string, s = flightStream(html)): any {
  const i = s.indexOf(`{"${key}":`)
  if (i < 0) return null
  // acha o fim do objeto contando chaves (fora de strings)
  let depth = 0, inStr = false
  for (let k = i; k < s.length; k++) {
    const c = s[k]
    if (inStr) { if (c === '\\') k++; else if (c === '"') inStr = false; continue }
    if (c === '"') inStr = true
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) { try { return JSON.parse(s.slice(i, k + 1))[key] } catch { return null } }
  }
  return null
}

// ---------------- parsers ----------------

export function parseRocketship(html: string): RawJob[] {
  const pp = nextData(html)
  return (pp?.initialJobOpenings ?? []).map((j: any) => {
    const levels = [j.isEntryLevel && 'Entry level', j.isJunior && 'Junior', j.isMidLevel && 'Mid-level', j.isSenior && 'Senior', j.isLead && 'Lead'].filter(Boolean)
    const s = j.salaryRange
    const remote = j.locationType === 'remote'
    return {
      source: 'Remote Rocketship', sourceId: str(j.id), title: str(j.roleTitle), company: str(j.company?.name),
      location: `${str(j.location) || 'Worldwide'}${remote ? ' (Remote)' : j.locationType ? ` (${j.locationType})` : ''}`,
      url: str(j.url) || `https://www.remoterocketship.com/company/${j.company?.slug}/jobs/${j.slug}`,
      description: [j.twoLineJobDescriptionSummary || j.jobDescriptionSummary, j.roleDescription, j.roleRequirements, j.benefits,
        levels.length ? `Level: ${levels.join(', ')}` : '', j.employmentType ? `Type: ${j.employmentType}` : ''].filter(Boolean).map(str).join('\n'),
      postedAt: iso(j.created_at), remoteHint: remote, tags: j.techStack ?? [],
      salaryText: s && typeof s === 'object' && Number(s.min) && /usd/i.test(str(s.currency || 'USD')) ? usd(s.min, s.max, 'year') : undefined,
    }
  })
}

const COUNTRY: Record<string, string> = { NL: 'Netherlands', DE: 'Germany', IE: 'Ireland', PT: 'Portugal', ES: 'Spain', BE: 'Belgium', FR: 'France', AT: 'Austria', LU: 'Luxembourg' }

export function parseEures(d: any): RawJob[] {
  return (d?.jvs ?? []).map((j: any) => {
    const langs: string[] = j.availableLanguages ?? []
    const body = text(str(j.description).replace(/^html/, ''))
    return {
      source: 'EURES', sourceId: str(j.id), title: str(j.title), company: str(j.employer?.name) || 'EURES',
      location: Object.keys(j.locationMap ?? {}).map((c) => COUNTRY[c] ?? c).join(', '),
      url: `https://europa.eu/eures/portal/jv-se/jv-details/${encodeURIComponent(str(j.id))}?lang=en`,
      description: body + (langs.length && !langs.includes('en') ? `\nAnúncio em: ${langs.join(', ')} (pode exigir o idioma local).` : ''),
      postedAt: iso(j.creationDate),
    }
  })
}

const ymd = (d: Date) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12)).toISOString()

export function parseCatho(html: string, today = new Date()): RawJob[] {
  const out: RawJob[] = []
  for (const m of html.matchAll(/<li data-offer-item="(\d+)"[\s\S]*?<\/li>/g)) {
    const c = m[0]
    const a = /<h2 class="title_offer">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(c)
    if (!a) continue
    const pub = text(/<span class="tag[^"]*">([\s\S]*?)<\/span>/.exec(c)?.[1] ?? '').toLowerCase()
    let posted = new Date(today)
    const dm = /(\d{1,2})\/(\d{1,2})/.exec(pub)
    if (/ontem/.test(pub)) posted.setDate(posted.getDate() - 1)
    else if (dm) {
      posted = new Date(today.getFullYear(), Number(dm[2]) - 1, Number(dm[1]))
      if (posted.getTime() > today.getTime() + 86400_000) posted.setFullYear(today.getFullYear() - 1)
    }
    const loc = text(/i_job_location"><\/span>([\s\S]*?)<\/p>/.exec(c)?.[1] ?? '').replace(/^\d+\s+vagas?\s*-\s*/i, '')
    const salary = text(/i_salary"><\/span>([\s\S]*?)<\/p>/.exec(c)?.[1] ?? '')
    const remote = /home office|remoto/i.test(loc)
    out.push({
      source: 'Catho', sourceId: m[1], title: text(a[2]), company: text(/<p class="mb-2">\s*<span class="text-12">([\s\S]*?)<\/span>/.exec(c)?.[1] ?? ''),
      location: loc, url: new URL(decodeEntities(a[1]), 'https://www.catho.com.br').toString(),
      description: text(c.replace(/<button[\s\S]*?<\/button>|<div data-near-alert[\s\S]*?<\/div>|<div class="box_alerts[\s\S]*?<\/div>/g, '')), postedAt: ymd(posted), remoteHint: remote,
      salaryText: salary && !/combinar/i.test(salary) ? salary : undefined,
    })
  }
  return out
}

const MODE: Record<string, string> = { presencial: 'Presencial', remoto: 'Remoto', hibrido: 'Híbrido', 'híbrido': 'Híbrido' }

export function parseSolides(html: string): RawJob[] {
  const stream = flightStream(html)
  const d = flightObject(html, 'initialData', stream)
  const texts = flightTexts(stream)
  const resolve = (v: string) => { const ref = /^\$([0-9a-f]+)$/.exec(v)?.[1]; return ref ? texts.get(ref) ?? '' : v }
  return (d?.data ?? []).map((j: any) => {
    const remote = j.jobType === 'remoto' || (j.homeOffice && j.jobType !== 'presencial')
    const lv = (j.seniority ?? []).map((s: any) => str(s.name)).filter(Boolean)
    const s = j.salary ?? {}
    const numeric = /^\d+$/.test(str(j.id))
    return {
      source: 'Sólides', sourceId: str(j.id), title: str(j.title).trim(), company: str(j.companyName),
      location: remote ? 'Remoto (Brasil)' : `${place(j.city?.name, j.state?.code) || 'Brasil'}${MODE[str(j.jobType)] ? ` (${MODE[str(j.jobType)]})` : ''}`,
      url: numeric ? `https://vagas.solides.com.br/vaga/${j.id}` : `https://${j.slug}.vagas.solides.com.br/vaga/${j.id}`,
      description: text(resolve(str(j.description))) + (lv.length ? `\nNível: ${lv.join(', ')}` : ''),
      postedAt: iso(j.createdAt), remoteHint: !!remote,
      salaryText: Number(s.initialRange) ? `R$${s.initialRange} - R$${Number(s.finalRange) || s.initialRange} por mês` : undefined,
    }
  })
}

export function parseInfoJobs(html: string): RawJob[] {
  const parts = html.split(/<div id="vacancy(?=\d)/).slice(1)
  return parts.map((p) => {
    const id = /^(\d+)/.exec(p)?.[1] ?? ''
    const href = /data-href="([^"]+)"/.exec(p)?.[1] ?? ''
    const date = /class="js_date" data-value="(\d{4})\/(\d{2})\/(\d{2})/.exec(p)
    const companyHtml = /href="[^"]*\/empresa-[^"]*"[^>]*>([\s\S]*?)<\/a>/.exec(p)?.[1] ?? ''
    const company = text(companyHtml.replace(/<span[^>]*data-bs-title[\s\S]*$/, ''))
    const loc = text(/<div class="mb-8">([\s\S]*?)<\/div>/.exec(p)?.[1] ?? '').replace(/\s*,\s*[\d.,]+\s*Km de você\.?/i, '')
    const tags = [...(/<div class="d-inline-flex[^"]*"[^>]*>((?:\s*<div>[\s\S]*?<\/div>)*)/.exec(p)?.[1] ?? '').matchAll(/<div>([\s\S]*?)<\/div>/g)].map((m) => text(m[1])).filter(Boolean)
    const mode = tags.find((t) => /home office|remoto|h[ií]brido|presencial/i.test(t))
    const desc = [...p.matchAll(/<div class="text-medium">([\s\S]*?)<\/div>/g)].map((m) => text(m[1])).pop() ?? ''
    return {
      source: 'InfoJobs', sourceId: id, title: text(/js_vacancyTitle">([\s\S]*?)<\/h2>/.exec(p)?.[1] ?? ''), company,
      location: `${loc}${mode ? ` (${mode})` : ''}`, url: new URL(href, 'https://www.infojobs.com.br').toString(),
      description: [desc, tags.length ? `Tags: ${tags.join(', ')}` : ''].filter(Boolean).join('\n'),
      postedAt: date ? `${date[1]}-${date[2]}-${date[3]}T12:00:00.000Z` : new Date().toISOString(),
      remoteHint: !!mode && /home office|remoto/i.test(mode), tags,
    }
  }).filter((j) => j.sourceId && j.title)
}

/** Arc.dev: fica com as vagas sem restrição de país ou que aceitam o Brasil. */
export function parseArc(html: string): RawJob[] {
  const pp = nextData(html)
  if (!pp) return []
  const map = (j: any, own: boolean): RawJob => {
    const countries: string[] = j.requiredCountries ?? []
    const levels = own ? [j.experienceLevel] : j.experienceLevels ?? []
    return {
      source: 'Arc.dev', sourceId: str(j.randomKey), title: str(j.title), company: own ? 'Arc.dev (cliente)' : str(j.company?.name),
      location: `Remote (${countries.length ? countries.join(', ') : 'Worldwide'})`,
      url: `https://arc.dev/remote-jobs/${own ? 'details' : 'j'}/${j.urlString}-${j.randomKey}`,
      description: [`Stack: ${(j.categories ?? []).map((c: any) => c.name).join(', ')}`, levels.filter(Boolean).length ? `Level: ${levels.filter(Boolean).join(', ')}` : '', j.jobType ? `Type: ${j.jobType}` : ''].filter(Boolean).join('\n'),
      postedAt: iso(j.postedAt), remoteHint: true, tags: (j.categories ?? []).map((c: any) => str(c.name)),
      salaryText: usd(j.minAnnualSalary, j.maxAnnualSalary, 'year'),
    }
  }
  const all = [...(pp.arcJobs ?? []).map((j: any) => map(j, true)), ...(pp.externalJobs ?? []).map((j: any) => map(j, false))]
  return all.filter((j) => /Worldwide|\bBR\b/.test(j.location))
}

// ---------------- coletores ----------------

const enc = encodeURIComponent
const dedupe = (jobs: RawJob[]) => [...new Map(jobs.map((j) => [j.sourceId, j])).values()]
/** Consultas uma a uma, com pausa; uma que falha não derruba as outras. */
async function each<T>(items: T[], fn: (x: T) => Promise<RawJob[]>, pauseMs = 800): Promise<RawJob[]> {
  const out: RawJob[] = []
  let ok = 0, last: unknown
  for (const [i, x] of items.entries()) {
    if (i) await sleep(pauseMs)
    try { out.push(...(await fn(x))); ok++ } catch (e) { last = e }
  }
  if (!ok && items.length) throw last
  return dedupe(out)
}
const html = (url: string) => get(url, { Accept: 'text/html' })

/** Sua stack (config/jobs.json → stackWeights) no formato do site, mais as buscas gerais de cada um. */
const terms = (site: Site, extra: string[] = []) => [...new Set([...siteTerms(site, stackTerms(weights())), ...extra])]

const rocketship = () => each(
  terms('rocketship', ['full stack']).flatMap((t) => [1, 2].map((p) => `jobTitle=${enc(t)}&locations=Brazil${p > 1 ? `&page=${p}` : ''}`)),
  async (qs) => parseRocketship(await html(`https://www.remoterocketship.com/remote-jobs/?${qs}`)))

// robots.txt do europa.eu pede 10 s entre requisições
const eures = () => each(['nl', 'de', 'ie', 'pt', 'es'].flatMap((c) => ['developer', 'software engineer'].map((k) => [c, k] as const)), async ([country, keyword]) =>
  parseEures(await postJson('https://europa.eu/eures/api/jv-searchengine/public/jv-search/search', {
    resultsPerPage: 50, page: 1, sortSearch: 'MOST_RECENT', keywords: [{ keyword, specificSearchCode: 'TITLE' }], publicationPeriod: 'LAST_WEEK',
    occupationUris: [], skillUris: [], requiredExperienceCodes: [], positionScheduleCodes: [], sectorCodes: [], educationAndQualificationLevelCodes: [],
    positionOfferingCodes: [], locationCodes: [country], euresFlagCodes: [], otherBenefitsCodes: [], requiredLanguages: [], minNumberPost: null, sessionId: 'estudos',
  })), 10_000)

const catho = () => each(terms('catho', ['desenvolvedor-full-stack', ...[cityPaths(profile().homeCity)?.catho ?? []].flat()]),
  async (path) => parseCatho(await html(`https://www.catho.com.br/vagas/${path}/`)))

const solides = () => each(terms('solides', ['full-stack']).flatMap((t) => [1, 2].map((p) => `${t}${p > 1 ? `?page=${p}` : ''}`)),
  async (path) => parseSolides(await html(`https://vagas.solides.com.br/vagas/${path}`)))

const infojobs = () => each(terms('infojobs', ['desenvolvedor-full-stack', ...[cityPaths(profile().homeCity)?.infojobs ?? []].flat()]),
  async (slug) => parseInfoJobs(await html(`https://www.infojobs.com.br/vagas-de-emprego-${slug}.aspx?campo=griddate&orden=desc`)))

const arc = () => each(terms('arc'), async (c) => parseArc(await html(`https://arc.dev/remote-jobs/${c}`)))

export const BIG_SOURCES: Record<string, () => Promise<RawJob[]>> = {
  'Remote Rocketship': rocketship,
  EURES: eures,
  Catho: catho,
  'Sólides': solides,
  InfoJobs: infojobs,
  'Arc.dev': arc,
}
