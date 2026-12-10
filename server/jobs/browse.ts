import { getDb } from '../db.ts'
import { extractFeatures } from './extract.ts'
import { rowToApi } from './service.ts'
import type { RawJob } from './types.ts'

// Lista "Melhores" sem limite: as mesmas vagas de antes (novas, não descartadas, até 45 dias),
// com filtros, contagem por opção e páginas de 50.

export const SEN = ['junior', 'mid', 'senior', 'unknown'] as const
export const PLACES = ['remote-br', 'remote-world', 'home-city', 'abroad-visa', 'br-onsite'] as const
export const AREAS = ['mobile', 'frontend', 'backend', 'fullstack'] as const
export const LANGS = ['React Native', 'Flutter', 'React', 'TypeScript', 'Node', '.NET', 'Swift', 'Kotlin', 'Angular'] as const
const PAGE = 50

type Sen = (typeof SEN)[number]
type Place = (typeof PLACES)[number]
type Area = (typeof AREAS)[number]
export interface Cls { sen: Sen; place: Place[]; area: Area[]; lang: string[]; salary: boolean }

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const BR_SOURCES = new Set(['Catho', 'Sólides', 'InfoJobs', 'Glassdoor', 'Google Vagas'])
const UF = /(?:^|[,\-–/(]\s*)(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b/
const BR_PLACE = /\b(brazil|brasil|latam|latin america|south america|americas|america latina)\b/

/** O título manda; a descrição só conta quando é explícita ("senior role", "5+ years", "pleno"). */
function seniority(title: string, desc: string): Sen {
  const lvl = /(engineer|developer|programmer|dev)\s+(iv|iii|ii|i|[1-4])(?![a-z0-9])/.exec(title)?.[2]
  if (/(senior|\bsr\b|staff|principal|\blead\b|especialista)/.test(title) || ['iii', 'iv', '3', '4'].includes(lvl ?? '')) return 'senior'
  if (/(\bmid\b|pleno|mid-level|intermediate|\bpl\b)/.test(title) || lvl === 'ii' || lvl === '2') return 'mid'
  if (/(junior|\bjr\b|entry[- ]level|trainee|associate|graduate)/.test(title) || lvl === 'i' || lvl === '1') return 'junior'
  if (/senior (role|position|level|developer|engineer|software engineer)\b|\b([5-9]|1[0-9])\+? (years|anos)/.test(desc)) return 'senior'
  if (/\b(pleno|mid-level|mid level)\b/.test(desc)) return 'mid'
  if (/\b(junior|entry[- ]level)\b/.test(desc)) return 'junior'
  return 'unknown'
}

export function classify(j: RawJob): Cls {
  const f = extractFeatures(j)
  const title = fold(j.title)
  const loc = fold(j.location)

  const sen = seniority(title, fold(j.description))

  const brazil = BR_SOURCES.has(j.source) || BR_PLACE.test(loc) || UF.test(j.location) || /\b(brasil|brazil)\b/.test(loc)
  const place: Place[] = []
  if (f.workMode === 'remote') {
    if (!f.restricted) place.push(brazil ? 'remote-br' : 'remote-world')
  } else if (f.inHomeCity) place.push('home-city')
  else if (f.relocation && !brazil) place.push('abroad-visa')
  else if (brazil) place.push('br-onsite')

  const area: Area[] = []
  if (/mobile|\bios\b|android|react[ -]?native|flutter/.test(title)) area.push('mobile')
  if (/full[ -]?stack/.test(title)) area.push('fullstack')
  if (/front[ -]?end/.test(title)) area.push('frontend')
  if (/back[ -]?end/.test(title)) area.push('backend')
  if (!area.length) {
    const has = (n: string) => f.stack.includes(n)
    const back = has('Node') || has('.NET')
    if (['React Native', 'Flutter', 'Dart', 'Swift', 'Kotlin'].some(has)) area.push('mobile')
    else if ((has('React') || has('Angular')) && back) area.push('fullstack')
    else if (has('React') || has('Angular')) area.push('frontend')
    else if (back) area.push('backend')
  }

  const lang = [...new Set(f.stack.map((s) => (s === 'Dart' ? 'Flutter' : s)))].filter((s) => (LANGS as readonly string[]).includes(s))
  const salary = !!j.salaryText?.trim() || f.currency !== undefined

  return { sen, place, area, lang, salary }
}

export interface BrowseQuery {
  q: string; sort: 'score' | 'recent'
  sen: Sen[]; place: Place[]; area: Area[]; lang: string[]; source: string[]
  salary: boolean; recent: boolean; plan: boolean
  offset: number; limit: number
}

const list = <T extends string>(v: string | undefined, allowed?: readonly T[]): T[] =>
  (v ?? '').split(',').map((s) => s.trim()).filter((s) => s && (!allowed || allowed.includes(s as T))) as T[]
const flag = (v: string | undefined) => v === '1' || v === 'true'
const int = (v: string | undefined, def: number) => (Number.isFinite(Number(v)) && v !== undefined && v !== '' ? Math.max(0, Math.floor(Number(v))) : def)

export function parseBrowseQuery(p: Record<string, string | undefined>): BrowseQuery {
  return {
    q: (p.q ?? '').trim(), sort: p.sort === 'recent' ? 'recent' : 'score',
    sen: list(p.sen, SEN), place: list(p.place, PLACES), area: list(p.area, AREAS), lang: list(p.lang, LANGS), source: list(p.source),
    salary: flag(p.salary), recent: flag(p.recent), plan: flag(p.plan),
    offset: int(p.offset, 0), limit: Math.min(PAGE, int(p.limit, PAGE) || PAGE),
  }
}

interface Item { row: any; cls: Cls; hay: string; plan: boolean; recent: boolean }

const cache = new Map<string, { sig: string; cls: Cls }>()
function cached(r: any): Cls {
  const sig = `${r.last_seen}|${r.score}|${r.description?.length ?? 0}`
  const hit = cache.get(r.key)
  if (hit && hit.sig === sig) return hit.cls
  const cls = classify({ source: r.source, sourceId: r.source_id ?? '', title: r.title, company: r.company ?? '', location: r.location ?? '', url: r.url,
    description: r.description ?? '', postedAt: r.posted_at ?? '', tags: r.tags ? JSON.parse(r.tags) : undefined, salaryText: r.salary_text ?? undefined })
  cache.set(r.key, { sig, cls })
  return cls
}

type Dim = 'sen' | 'place' | 'area' | 'lang' | 'source' | 'salary' | 'recent' | 'plan' | 'q'
const anyOf = (sel: string[], vals: string[]) => !sel.length || vals.some((v) => sel.includes(v))

function passes(it: Item, q: BrowseQuery, skip?: Dim): boolean {
  if (skip !== 'q' && q.q && !fold(q.q).split(/\s+/).every((w) => it.hay.includes(w))) return false
  if (skip !== 'sen' && !anyOf(q.sen, [it.cls.sen])) return false
  if (skip !== 'place' && !anyOf(q.place, it.cls.place)) return false
  if (skip !== 'area' && !anyOf(q.area, it.cls.area)) return false
  if (skip !== 'lang' && !anyOf(q.lang, it.cls.lang)) return false
  if (skip !== 'source' && !anyOf(q.source, [it.row.source])) return false
  if (skip !== 'salary' && q.salary && !it.cls.salary) return false
  if (skip !== 'recent' && q.recent && !it.recent) return false
  if (skip !== 'plan' && q.plan && !it.plan) return false
  return true
}

export function browseJobs(q: BrowseQuery) {
  const db = getDb()
  const rows = db.prepare(`SELECT * FROM jobs WHERE status = 'new' AND discard = 0 AND date(posted_at) >= date('now','-45 days')`).all() as any[]
  const plans = new Set((db.prepare(`SELECT DISTINCT job_key FROM study_plans WHERE status IN ('active','done')`).all() as any[]).map((r) => r.job_key))
  const weekAgo = Date.now() - 7 * 86400_000
  // repetidas: mesmo link, ou mesma empresa e título sem o "REF#..." (a BairesDev publica a mesma vaga várias vezes); fica a de maior nota
  const seen = new Set<string>()
  const unique = [...rows].sort((a, b) => b.score - a.score).filter((r) => {
    const ids = [`u:${r.url}`, `t:${fold(r.company ?? '')}|${fold(r.title).replace(/\|?\s*ref\s*#?\s*\d+/g, '').replace(/[^a-z0-9]+/g, ' ').trim()}`]
    if (ids.some((x) => seen.has(x))) return false
    ids.forEach((x) => seen.add(x))
    return true
  })
  const items: Item[] = unique.map((row) => ({
    row, cls: cached(row), hay: fold(`${row.title} ${row.company ?? ''}`), plan: plans.has(row.key), recent: new Date(row.posted_at).getTime() >= weekAgo,
  }))

  const tally = (dim: Dim, values: (it: Item) => string[]) => {
    const out: Record<string, number> = {}
    for (const it of items) if (passes(it, q, dim)) for (const v of values(it)) out[v] = (out[v] ?? 0) + 1
    return out
  }
  const count = (dim: Dim, test: (it: Item) => boolean) => items.filter((it) => passes(it, q, dim) && test(it)).length
  const facets = {
    sen: tally('sen', (it) => [it.cls.sen]),
    place: tally('place', (it) => it.cls.place),
    area: tally('area', (it) => it.cls.area),
    lang: tally('lang', (it) => it.cls.lang),
    source: tally('source', (it) => [it.row.source]),
    extra: { salary: count('salary', (it) => it.cls.salary), recent: count('recent', (it) => it.recent), plan: count('plan', (it) => it.plan) },
  }

  const hits = items.filter((it) => passes(it, q))
  const byDate = (a: Item, b: Item) => String(b.row.posted_at).localeCompare(String(a.row.posted_at))
  hits.sort(q.sort === 'recent' ? (a, b) => byDate(a, b) || b.row.score - a.row.score : (a, b) => b.row.score - a.row.score || byDate(a, b))

  return { total: hits.length, offset: q.offset, jobs: hits.slice(q.offset, q.offset + q.limit).map((it) => rowToApi(it.row)), facets }
}
