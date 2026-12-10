// Programa rural de imigração do Canadá (RCIP → Rural Community Immigration Program em 2027).
// Uma vaga só recebe ✔ se: está numa comunidade participante, o empregador é designado por ela,
// o cargo de TI está na lista da comunidade, a vaga não exclui estrangeiros e a lista está em dia.
// Na dúvida, "~" com o motivo (falso positivo é o pior erro aqui).
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CONTENT } from '../paths.ts'
import type { RawJob } from './types.ts'

export interface TechOccupation { noc: string; title: string; year: number; caveat?: string; note?: string }
export interface RuralCommunity {
  id: string; name: string; province: string; localities: string[]
  techOccupations: TechOccupation[]
  employers: { name: string; aliases?: string[] }[]
  employersComplete: boolean
  links: { program?: string; occupations?: string; employers?: string }
  status: 'ok' | 'sem-lista-publicada' | 'sem-ti' | 'nao-confirmado'
  checkedAt: string
  notes?: string
}
export interface RuralData { checkedAt: string; communities: RuralCommunity[] }
export interface RuralMatch {
  status: 'eligible' | 'almost'
  community: string; communityName: string; province: string
  nocs: string[]
  missing: string[]
}

export const RURAL_FILE = join(CONTENT, 'rural-canada.json')
let cache: RuralData | undefined
export function loadRural(reload = false): RuralData {
  if (cache && !reload) return cache
  cache = existsSync(RURAL_FILE) ? JSON.parse(readFileSync(RURAL_FILE, 'utf8')) : { checkedAt: '', communities: [] }
  return cache!
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

// ---------- cargo de TI → códigos NOC 2021 ----------
const NOT_TECH = /(business develop|real estate|land develop|property develop|cnc|plc|machin|nc programmer|program (manager|coordinator|director|assistant)|programming coordinator)/
const NOC_RULES: [RegExp, string[]][] = [
  [/software (engineer|architect)|application architect|engineer,? software/, ['21231']],
  [/front[- ]?end|web (developer|programmer|designer)|wordpress|shopify developer/, ['21234']],
  [/full[- ]?stack/, ['21232', '21234']],
  [/(developer|programmer|software dev|app(lication)? dev|mobile dev|ios|android|programmer analyst|coder)\b/, ['21232']],
  [/data scientist|machine learning|\bml engineer/, ['21211']],
  [/cyber ?security|security analyst|information security/, ['21220']],
  [/business systems analyst|business analyst,? (it|systems)/, ['21221']],
  [/systems analyst|information systems (analyst|specialist)|it analyst/, ['21222']],
  [/database (analyst|administrator|developer)|\bdba\b/, ['21223']],
  [/network (administrator|technician|analyst)|web technician|systems administrator/, ['22220']],
  [/help ?desk|it support|technical support|desktop support|computer technician|user support/, ['22221']],
  [/software tester|qa (analyst|tester)|quality assurance analyst|test analyst/, ['22222']],
]

export function techNocsFor(title: string, tags: string[] = []): string[] {
  const exact = tags.map((t) => /^noc:(\d{5})$/.exec(t)?.[1]).filter(Boolean) as string[]
  if (exact.length) return exact
  const t = fold(title)
  if (NOT_TECH.test(t)) return []
  const out = new Set<string>()
  for (const [re, nocs] of NOC_RULES) if (re.test(t)) nocs.forEach((n) => out.add(n))
  // "web developer" já é 21234: não somar o 21232 genérico
  if (out.has('21234') && !/full[- ]?stack/.test(t)) out.delete('21232')
  if (out.has('21231')) out.delete('21232')
  return [...out]
}

// ---------- comunidade ----------
const PROVINCES: Record<string, string> = {
  ON: 'ontario', BC: 'british columbia', AB: 'alberta', SK: 'saskatchewan', MB: 'manitoba', NS: 'nova scotia',
  QC: 'quebec', NB: 'new brunswick', NL: 'newfoundland', PE: 'prince edward island', YT: 'yukon', NT: 'northwest territories', NU: 'nunavut',
}
const word = (needle: string) => new RegExp(`(^|[^a-z])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`)

function provincesIn(location: string): string[] {
  const f = fold(location)
  return Object.entries(PROVINCES).filter(([code, name]) => new RegExp(`(^|[^A-Za-z])${code}([^A-Za-z]|$)`).test(location) || word(name).test(f)).map(([c]) => c)
}

export function findCommunity(j: RawJob, data: RuralData): RuralCommunity | null {
  const loc = j.location ?? ''
  const f = fold(loc)
  if (!f.trim()) return null
  const provs = provincesIn(loc)
  const canada = /canada/.test(f) || j.source === 'Job Bank'
  for (const c of data.communities) {
    if (!c.localities.some((l) => word(fold(l)).test(f))) continue
    if (provs.length ? provs.includes(c.province) : canada) return c
  }
  return null
}

// ---------- empregador ----------
const SUFFIX = /\b(inc|incorporated|ltd|ltee|limited|corp|corporation|co|company|llc|llp|lp|ulc|the)\b/g
export function normCompany(s: string): string {
  return fold(s).replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').replace(SUFFIX, ' ').replace(/\s+/g, ' ').trim()
}
export function isDesignated(company: string, c: RuralCommunity): boolean {
  const n = normCompany(company)
  if (!n) return false
  return c.employers.some((e) => [e.name, ...(e.aliases ?? [])].some((a) => normCompany(a) === n))
}

// ---------- restrições ----------
const EXCLUDES = [
  /do not apply if you are not (authorized|legally entitled|eligible) to work in canada/,
  /employer will not respond to (your application|applicants) (if|from) (you are )?(not authorized|without)/,
  /citizens? (and|or|\/) permanent residents? only/,
  /(canadian )?citizens?(, | or | and )?(permanent residents?)? only\b/,
  /only (canadian )?citizens( and permanent residents)?/,
  /must be (a )?(canadian )?citizen/,
  /\bno lmia\b/,
  /(unable|not able|cannot|can ?not|will not|won'?t|do not|does not|not) (to )?(provide|offer|support|apply for)( an?| any)? (visa|lmia|work permit|sponsorship|immigration)/,
  /(unable|not able|cannot|can ?not|will not|won'?t|do not|does not) (to )?sponsor\b/,
  /lmia (is )?not (available|provided|supported|offered)/,
  /no (visa |work permit )?sponsorship/,
  /not eligible for (visa |work permit )?sponsorship/,
  /without (the need for )?(visa |work permit )?sponsorship/,
]
export function excludesForeigners(text: string): boolean {
  const t = fold(text).replace(/\s+/g, ' ')
  if (/temporary residents|with or without a valid canadian work permit/.test(t) && !/no lmia|no (visa )?sponsorship/.test(t)) return false
  return EXCLUDES.some((re) => re.test(t))
}

// ---------- correspondência ----------
export const PERMANENT_FROM = '2027-01-01'
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function ruralMatch(j: RawJob, data: RuralData, today: Date = new Date()): RuralMatch | null {
  const c = findCommunity(j, data)
  if (!c) return null
  const nocs = techNocsFor(j.title, j.tags)
  if (!nocs.length) return null
  const base = { community: c.id, communityName: c.name, province: c.province, nocs }
  if (c.status === 'nao-confirmado') return { ...base, status: 'almost', missing: ['listas desta comunidade não conferidas: confira na página oficial'] }
  if (c.status === 'sem-ti' || !c.techOccupations.length) return null
  const occ = c.techOccupations.filter((o) => nocs.includes(o.noc))
  const empOk = isDesignated(j.company ?? '', c)
  const empUnknown = !empOk && (c.status === 'sem-lista-publicada' || !c.employers.length)
  if (!occ.length && !empOk) return null
  const missing: string[] = []
  if (!occ.length) missing.push(`cargo não está na lista desta comunidade (aceita ${c.techOccupations.map((o) => o.noc).join(', ')})`)
  if (!empOk) missing.push(empUnknown ? 'lista de empregadores designados não publicada: confirme com a comunidade' : 'empresa não está na lista de designados')
  for (const o of occ) if (o.caveat) missing.push(`cargo aceito com ressalva: ${o.caveat}`)
  if (excludesForeigners(`${j.title}\n${j.description}`)) missing.push('a vaga exclui estrangeiros')
  if (ymd(today) >= PERMANENT_FROM && (c.checkedAt || data.checkedAt) < PERMANENT_FROM) missing.push('lista de 2026, reconfirme')
  return { status: missing.length ? 'almost' : 'eligible', community: c.id, communityName: c.name, province: c.province, nocs: occ.length ? occ.map((o) => o.noc) : nocs, missing }
}

/** Vaga de TI numa comunidade: entra mesmo fora da stack, para ser avaliada pelo programa. */
export function isRuralCandidate(j: RawJob, data: RuralData = loadRural()): boolean {
  return !!findCommunity(j, data) && techNocsFor(j.title, j.tags).length > 0
}

/** Lembrete: o programa virou permanente e há lista conferida antes disso. */
export function needsRecheck(data: RuralData, today: Date = new Date()): boolean {
  return ymd(today) >= PERMANENT_FROM && data.communities.some((c) => (c.checkedAt || data.checkedAt) < PERMANENT_FROM)
}

// ---------- Job Bank (jobbank.gc.ca, busca pública, sem login) ----------
const JB = 'https://www.jobbank.gc.ca'
const strip = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim()
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

export function parseJobBank(html: string, noc: string): RawJob[] {
  const out: RawJob[] = []
  for (const m of html.matchAll(/<article id="article-(\d+)"[\s\S]*?<\/article>/g)) {
    const a = m[0]
    const li = (cls: string) => strip(new RegExp(`<li class="${cls}">([\\s\\S]*?)</li>`).exec(a)?.[1] ?? '')
    const title = strip(/<span class="noctitle">([\s\S]*?)<\/span>/.exec(a)?.[1] ?? '')
    const location = li('location').replace(/^Location\s*/, '')
    const salary = li('salary').replace(/^Salary\s*/, '')
    const dm = /([A-Za-z]+) (\d{1,2}), (\d{4})/.exec(li('date'))
    const mi = dm ? MONTHS.indexOf(dm[1].toLowerCase()) : -1
    const postedAt = dm && mi >= 0 ? `${dm[3]}-${String(mi + 1).padStart(2, '0')}-${dm[2].padStart(2, '0')}T12:00:00.000Z` : new Date().toISOString()
    if (!title) continue
    out.push({
      source: 'Job Bank', sourceId: m[1], title, company: li('business'), location,
      url: `${JB}/jobsearch/jobposting/${m[1]}`, description: '', postedAt, salaryText: salary ? `CAD ${salary}` : undefined, tags: [`noc:${noc}`],
    })
  }
  return out
}

/** Texto da página da vaga (para achar "citizens only", "no LMIA" etc.). */
export function jobBankPostingText(html: string): string {
  const i = html.indexOf('Job details')
  const body = i >= 0 ? html.slice(i, i + 60000) : html
  return strip(body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<(br|\/p|\/li|\/h\d)[^>]*>/gi, '\n')).slice(0, 8000)
}

const DEFAULT_NOCS = ['21232', '21231', '21234']

/** Busca no Job Bank por província × código de TI e fica só com as vagas nas cidades das comunidades. */
export async function fetchJobBank(get: (url: string) => Promise<string>, data: RuralData = loadRural(), maxPages = 6): Promise<RawJob[]> {
  const byProv = new Map<string, Set<string>>()
  for (const c of data.communities) {
    if (c.status === 'sem-ti') continue
    const s = byProv.get(c.province) ?? new Set(DEFAULT_NOCS)
    c.techOccupations.forEach((o) => s.add(o.noc))
    byProv.set(c.province, s)
  }
  const found = new Map<string, RawJob>()
  // o Job Bank às vezes demora mais que o limite numa página: pula aquela busca e segue; só falha se nenhuma responder
  let okCount = 0
  let lastErr: unknown
  for (const [prov, nocs] of byProv) {
    for (const noc of nocs) {
      for (let page = 1; page <= maxPages; page++) {
        let html: string
        try { html = await get(`${JB}/jobsearch/jobsearch?fprov=${prov}&fn21=${noc}&sort=D&page=${page}`); okCount++ } catch (e) { lastErr = e; break }
        const jobs = parseJobBank(html, noc)
        for (const j of jobs) if (findCommunity(j, data) && !found.has(j.sourceId)) found.set(j.sourceId, j)
        if (jobs.length < 25) break
      }
    }
  }
  if (!okCount && lastErr) throw lastErr
  for (const j of [...found.values()].slice(0, 40)) {
    try { j.description = jobBankPostingText(await get(j.url)) } catch { /* fica sem descrição */ }
  }
  return [...found.values()]
}

// ---------- "Atualizar listas": diferenças antes de gravar ----------
export interface CommunityDiff {
  id: string
  occupations: { added: string[]; removed: string[] }
  employers: { added: string[]; removed: string[] }
  status?: { from: string; to: string }
  changed: boolean
}

export function diffCommunity(old: RuralCommunity, neu: RuralCommunity): CommunityDiff {
  const oc = new Set(old.techOccupations.map((o) => o.noc)), nc = new Set(neu.techOccupations.map((o) => o.noc))
  const key = (e: { name: string }) => normCompany(e.name)
  const oe = new Map(old.employers.map((e) => [key(e), e.name])), ne = new Map(neu.employers.map((e) => [key(e), e.name]))
  const d: CommunityDiff = {
    id: neu.id,
    occupations: { added: [...nc].filter((n) => !oc.has(n)), removed: [...oc].filter((n) => !nc.has(n)) },
    employers: { added: [...ne].filter(([k]) => !oe.has(k)).map(([, v]) => v), removed: [...oe].filter(([k]) => !ne.has(k)).map(([, v]) => v) },
    changed: false,
  }
  if (old.status !== neu.status) d.status = { from: old.status, to: neu.status }
  d.changed = !!(d.occupations.added.length || d.occupations.removed.length || d.employers.added.length || d.employers.removed.length || d.status)
  return d
}

export function applyCommunity(data: RuralData, neu: RuralCommunity, checkedAt: string): RuralData {
  return { ...data, communities: data.communities.map((c) => (c.id === neu.id ? { ...neu, checkedAt } : c)) }
}

// ---------- validação (pnpm validate e proposta do "Atualizar listas") ----------
const STATUSES = ['ok', 'sem-lista-publicada', 'sem-ti', 'nao-confirmado']
export function validateRural(d: RuralData): string[] {
  const e: string[] = []
  if (!d || !Array.isArray(d.communities)) return ['communities precisa ser uma lista']
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.checkedAt ?? '')) e.push('checkedAt precisa ser AAAA-MM-DD')
  const ids = new Set<string>()
  d.communities.forEach((c, i) => {
    const w = `communities[${i}] ${c?.id ?? ''}`
    if (!c?.id || !/^[a-z0-9-]+$/.test(c.id)) e.push(`${w}: id inválido`)
    else if (ids.has(c.id)) e.push(`${w}: id repetido`)
    else ids.add(c.id)
    if (!c?.name) e.push(`${w}: sem nome`)
    if (!PROVINCES[c?.province]) e.push(`${w}: província inválida (${c?.province})`)
    if (!STATUSES.includes(c?.status)) e.push(`${w}: status inválido (${c?.status})`)
    if (!Array.isArray(c?.localities) || !c.localities.length || c.localities.some((l) => typeof l !== 'string' || !l.trim())) e.push(`${w}: localidades vazias`)
    if (!Array.isArray(c?.techOccupations)) e.push(`${w}: techOccupations precisa ser lista`)
    else c.techOccupations.forEach((o, k) => { if (!/^\d{5}$/.test(String(o?.noc)) || !o?.title) e.push(`${w}: techOccupations[${k}] NOC/título inválido`) })
    if (c?.status === 'ok' && !c.techOccupations?.length) e.push(`${w}: status ok sem profissão de TI (use sem-ti)`)
    if (!Array.isArray(c?.employers)) e.push(`${w}: employers precisa ser lista`)
    else c.employers.forEach((x, k) => { if (!x?.name?.trim()) e.push(`${w}: empregador[${k}] sem nome`) })
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c?.checkedAt ?? '')) e.push(`${w}: checkedAt inválido`)
    for (const [k, u] of Object.entries(c?.links ?? {})) if (u && !/^https:\/\//.test(u)) e.push(`${w}: link ${k} não é https`)
  })
  return e
}
