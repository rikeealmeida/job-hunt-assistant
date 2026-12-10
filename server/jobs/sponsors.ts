// Empresas que patrocinam visto na Europa, a partir de listas oficiais:
// - Holanda: registro público de "erkende referenten" do IND (exigido para o visto Highly Skilled Migrant);
// - Irlanda: planilha do governo com os employment permits emitidos por empresa no ano;
// - Portugal: empresas certificadas para o Tech Visa (IAPMEI).
// Comparação estrita de nomes (como no programa rural): nome parecido não conta.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { APP_DIR, DATA } from '../paths.ts'
import { normCompany } from './rural.ts'
import type { RawJob } from './types.ts'

export type Country = 'NL' | 'IE' | 'PT'
export interface SponsorEntry { name: string; id?: string; count?: number; until?: string }
export interface SponsorList { url: string; fetchedAt: string; entries: SponsorEntry[]; error?: string }
export interface SponsorLists { updatedAt: string; countries: Partial<Record<Country, SponsorList>> }
export interface SponsorMatch { country: Country; kind: 'ind' | 'permits' | 'techvisa'; name: string; count?: number; label: string }

const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim()

// ---------- leitura ----------
export function parseNL(html: string): SponsorEntry[] {
  return [...html.matchAll(/<tr><th scope="row">([\s\S]*?)<\/th><td>(\d*)<\/td><\/tr>/g)].map((m) => ({ name: decode(m[1]), id: m[2] || undefined })).filter((e) => e.name)
}

export function parseIE(sharedStrings: string, sheet: string): SponsorEntry[] {
  const ss = [...sharedStrings.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => decode([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')))
  const out: SponsorEntry[] = []
  for (const r of sheet.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)) {
    const a = /<c r="A\d+"[^>]*t="s"[^>]*><v>(\d+)<\/v><\/c>/.exec(r[1])
    if (!a) continue
    const name = ss[Number(a[1])]
    if (!name || /^(total|employer name)$/i.test(name)) continue
    const m = /<c r="M\d+"[^>]*><v>([\d.]+)<\/v><\/c>/.exec(r[1])
    out.push({ name, count: m ? Number(m[1]) : undefined })
  }
  return out
}

export function parsePT(text: string, today: Date = new Date()): SponsorEntry[] {
  const day = today.toISOString().slice(0, 10)
  const seen = new Map<string, SponsorEntry>()
  for (const m of text.matchAll(/^(\d{9})\s+(.+?)\s+(\d{2})-(\d{2})-(\d{4})\s+(\d{2})-(\d{2})-(\d{4})\s*$/gm)) {
    const until = `${m[8]}-${m[7]}-${m[6]}`
    if (until < day) continue
    const prev = seen.get(m[1])
    if (!prev || prev.until! < until) seen.set(m[1], { name: m[2].trim(), id: m[1], until })
  }
  return [...seen.values()]
}

// ---------- país da vaga ----------
const COUNTRY_RE: [Country, RegExp][] = [
  ['NL', /\b(netherlands|nederland|holland|amsterdam|rotterdam|utrecht|eindhoven|the hague|den haag|haarlem|leiden|delft|groningen|amstelveen|hoofddorp)\b/],
  ['IE', /\b(ireland|dublin|cork|galway|limerick|waterford|kilkenny|athlone)\b/],
  ['PT', /\b(portugal|lisboa|lisbon|porto|braga|aveiro|coimbra|faro|leiria|setubal|funchal)\b/],
]
export function countryOf(location: string): Country | null {
  const f = location.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  for (const [c, re] of COUNTRY_RE) if (re.test(f)) return c
  return null
}

// ---------- correspondência ----------
const EXTRA_SUFFIX = /\b(bv|nv|vof|lda|sa|unipessoal|sociedade|sgps|gmbh|ag|plc|dac|clg|uc|teoranta|sl|slu)\b/g
const norm = (s: string) => normCompany(s.replace(/\./g, '')).replace(EXTRA_SUFFIX, ' ').replace(/\s+/g, ' ').trim()
/** Razão social e variações: "X - Y, SA" → "X"; "X (Ireland) Limited" → "X". */
const variants = (name: string) => {
  const v = new Set([norm(name)])
  const dash = name.split(/\s[-–]\s/)[0]
  if (dash !== name) v.add(norm(dash))
  const paren = name.replace(/\([^)]*\)/g, ' ')
  if (paren !== name) v.add(norm(paren))
  v.delete('')
  return [...v]
}

const indexCache = new WeakMap<SponsorLists, Map<Country, Map<string, SponsorEntry>>>()
function index(lists: SponsorLists) {
  let idx = indexCache.get(lists)
  if (idx) return idx
  idx = new Map()
  for (const [c, l] of Object.entries(lists.countries) as [Country, SponsorList][]) {
    const m = new Map<string, SponsorEntry>()
    for (const e of l?.entries ?? []) for (const k of variants(e.name)) if (k.length >= 3 && !m.has(k)) m.set(k, e)
    idx.set(c, m)
  }
  indexCache.set(lists, idx)
  return idx
}

const KIND: Record<Country, SponsorMatch['kind']> = { NL: 'ind', IE: 'permits', PT: 'techvisa' }
export function sponsorMatch(j: RawJob, lists: SponsorLists = loadSponsors()): SponsorMatch | null {
  const c = countryOf(j.location ?? '')
  if (!c || !j.company) return null
  const e = index(lists).get(c)?.get(norm(j.company))
  if (!e) return null
  const label = c === 'NL' ? '✔ patrocinadora IND (Holanda)' : c === 'IE' ? `patrocinou visto na Irlanda em ${lists.countries.IE?.fetchedAt.slice(0, 4)}${e.count ? ` (${e.count} permits)` : ''}` : '✔ certificada Tech Visa (Portugal)'
  return { country: c, kind: KIND[c], name: e.name, count: e.count, label }
}

// ---------- armazenamento e atualização (mensal) ----------
export const SPONSORS_FILE = join(DATA, 'sponsors.json')
let cache: SponsorLists | undefined
export function loadSponsors(reload = false): SponsorLists {
  if (cache && !reload) return cache
  cache = existsSync(SPONSORS_FILE) ? JSON.parse(readFileSync(SPONSORS_FILE, 'utf8')) : { updatedAt: '', countries: {} }
  return cache!
}

export const SOURCES_URL = {
  NL: 'https://ind.nl/en/public-register-recognised-sponsors/public-register-work',
  IE: (year: number) => `https://enterprise.gov.ie/en/publications/publication-files/employment-permits-issued-to-companies-${year}.xlsx`,
  PT: 'https://www.iapmei.pt/pt/saber-mais/empreendedorismo-e-inovacao/empreendedorismo/tech-visa/',
}
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X) estudos-job-scout'
async function fetchBuf(url: string): Promise<Buffer> {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60_000) })
  if (!r.ok) throw new Error(`${url} → HTTP ${r.status}`)
  return Buffer.from(await r.arrayBuffer())
}

async function fetchNL(): Promise<SponsorList> {
  const entries = parseNL((await fetchBuf(SOURCES_URL.NL)).toString('utf8'))
  if (entries.length < 1000) throw new Error(`registro do IND veio com ${entries.length} empresas`)
  return { url: SOURCES_URL.NL, fetchedAt: today(), entries }
}

async function fetchIE(): Promise<SponsorList> {
  const dir = mkdtempSync(join(tmpdir(), 'sponsors-ie-'))
  try {
    const y = new Date().getFullYear()
    let url = SOURCES_URL.IE(y), buf: Buffer
    try { buf = await fetchBuf(url) } catch { url = SOURCES_URL.IE(y - 1); buf = await fetchBuf(url) } // em janeiro, o ano novo ainda não saiu
    const f = join(dir, 'x.xlsx')
    writeFileSync(f, buf)
    const unzip = (p: string) => execFileSync('unzip', ['-p', f, p], { maxBuffer: 50 * 1024 * 1024 }).toString('utf8')
    const entries = parseIE(unzip('xl/sharedStrings.xml'), unzip('xl/worksheets/sheet1.xml'))
    if (entries.length < 500) throw new Error(`planilha da Irlanda veio com ${entries.length} empresas`)
    return { url, fetchedAt: today(), entries }
  } finally { rmSync(dir, { recursive: true, force: true }) }
}

async function fetchPT(): Promise<SponsorList> {
  const page = (await fetchBuf(SOURCES_URL.PT)).toString('utf8')
  const href = /href="([^"]*EmpresasCertificadas[^"]*\.pdf)"/i.exec(page)?.[1]
  if (!href) throw new Error('não achei o PDF de empresas certificadas na página do IAPMEI')
  const url = new URL(href, SOURCES_URL.PT).toString()
  const dir = mkdtempSync(join(tmpdir(), 'sponsors-pt-'))
  try {
    const f = join(dir, 'x.pdf')
    writeFileSync(f, await fetchBuf(url))
    const text = execFileSync('swift', [join(APP_DIR, 'scripts', 'pdf-text.swift'), f], { maxBuffer: 50 * 1024 * 1024, timeout: 120_000 }).toString('utf8')
    const entries = parsePT(text)
    if (entries.length < 50) throw new Error(`lista Tech Visa veio com ${entries.length} empresas válidas`)
    return { url, fetchedAt: today(), entries }
  } finally { rmSync(dir, { recursive: true, force: true }) }
}

const today = () => new Date().toLocaleDateString('sv-SE')

/** Baixa as 3 listas; a que falhar mantém a versão anterior (com o erro anotado). */
export async function refreshSponsors(): Promise<SponsorLists> {
  const prev = loadSponsors()
  const next: SponsorLists = { updatedAt: today(), countries: { ...prev.countries } }
  const fetchers: Record<Country, () => Promise<SponsorList>> = { NL: fetchNL, IE: fetchIE, PT: fetchPT }
  await Promise.all((Object.keys(fetchers) as Country[]).map(async (c) => {
    try { next.countries[c] = await fetchers[c]() } catch (e: any) {
      next.countries[c] = { ...(prev.countries[c] ?? { url: '', fetchedAt: '', entries: [] }), error: String(e?.message ?? e).slice(0, 300) }
    }
  }))
  writeFileSync(SPONSORS_FILE, JSON.stringify(next))
  return loadSponsors(true)
}

export function sponsorsStale(days = 30): boolean {
  const u = loadSponsors().updatedAt
  return !u || Date.now() - new Date(u).getTime() > days * 86400_000
}

export function sponsorsSummary() {
  const l = loadSponsors()
  return { updatedAt: l.updatedAt, countries: Object.fromEntries(Object.entries(l.countries).map(([c, x]) => [c, { url: x!.url, fetchedAt: x!.fetchedAt, count: x!.entries.length, error: x!.error }])) }
}
