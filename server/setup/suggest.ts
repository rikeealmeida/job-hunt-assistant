// Configuração a partir do currículo: monta o pedido ao Claude e valida o que ele sugere
// (o mesmo validador roda de novo quando a pessoa salva o formulário revisado).
import type { Profile, Weights } from '../config.ts'
import { BUILTIN_STACK_NAMES } from '../jobs/extract.ts'

export const SENIORITY_KEYS = ['junior', 'mid', 'senior', 'staff', 'management'] as const

/** Parte de config/jobs.json que a configuração guiada controla; o resto continua como está. */
export interface SetupWeights {
  stackWeights: Record<string, number>
  extraStack: Record<string, string>
  relevantTechPattern: string
  relevantDescPattern: string
  otherStackPattern: string
  junior: number
  mid: number
  senior: number
  staff: number
  management: number
}

export interface SetupResult {
  profile: Profile
  weights: SetupWeights
  resumeMarkdown: string | null
  warnings: string[]
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const isObj = (x: unknown): x is Record<string, any> => !!x && typeof x === 'object' && !Array.isArray(x)
const noComment = <T extends Record<string, any>>(o: T | undefined): T => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => k !== '_comment')) as T
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)))
const num = (x: unknown): number | undefined => (typeof x === 'number' && Number.isFinite(x) ? x : undefined)
const text = (x: unknown, max = 600): string | undefined => (typeof x === 'string' && x.trim() ? x.trim().slice(0, max) : undefined)

/** Regex (sobre o texto em minúsculas e sem acento) que acha a tecnologia como palavra inteira. */
export function stackRegex(name: string): string {
  return `(^|[^a-z0-9])${esc(fold(name).trim())}(?![a-z0-9])`
}

function compiles(re: unknown): re is string {
  if (typeof re !== 'string' || !re.trim()) return false
  try {
    new RegExp(re)
    return true
  } catch {
    return false
  }
}

/** Lê o JSON da resposta: puro, num bloco ```json``` ou entre o primeiro "{" e o último "}". */
export function extractJson(s: string): any | null {
  const tries = [s.trim(), /```(?:json)?\s*([\s\S]*?)```/.exec(s)?.[1], s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)]
  for (const t of tries) {
    if (!t) continue
    try {
      return JSON.parse(t)
    } catch { /* tenta o próximo formato */ }
  }
  return null
}

const ALIASES: Record<string, string> = { 'node.js': 'Node', nodejs: 'Node', 'react.js': 'React', reactjs: 'React', 'c#': '.NET', dotnet: '.NET', 'asp.net': '.NET', ts: 'TypeScript' }
function canonical(name: string): string {
  const k = name.trim().toLowerCase()
  return ALIASES[k] ?? BUILTIN_STACK_NAMES.find((b) => b.toLowerCase() === k) ?? name.trim()
}

/** Divide "(a|b|c)" nas alternativas de primeiro nível. */
function alternatives(pattern: string): string[] {
  let p = pattern.trim()
  const wrapped = () => {
    if (!p.startsWith('(') || !p.endsWith(')')) return false
    let depth = 0
    for (let i = 0; i < p.length; i++) {
      if (p[i] === '\\') { i++; continue }
      if (p[i] === '(') depth++
      else if (p[i] === ')' && --depth === 0 && i < p.length - 1) return false
    }
    return true
  }
  if (wrapped()) p = p.slice(1, -1)
  const out: string[] = []
  let depth = 0, cls = false, cur = ''
  for (let i = 0; i < p.length; i++) {
    const ch = p[i]
    if (ch === '\\') { cur += ch + (p[i + 1] ?? ''); i++; continue }
    if (cls) { if (ch === ']') cls = false }
    else if (ch === '[') cls = true
    else if (ch === '(') depth++
    else if (ch === ')') depth--
    else if (ch === '|' && depth === 0) { out.push(cur); cur = ''; continue }
    cur += ch
  }
  out.push(cur)
  return out.filter((a) => a.trim())
}

/** Só endereço http(s) válido (o agente abre esse link no Chrome). */
function webUrl(x: unknown): string | undefined {
  if (typeof x !== 'string') return undefined
  try {
    const u = new URL(x.trim())
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined
  } catch { return undefined }
}

function profileOf(input: any, base: Profile, warnings: string[]): Profile {
  const p = isObj(input) ? input : {}
  const hcIn = isObj(p.homeCity) ? p.homeCity : undefined
  let homeCity = base.homeCity
  if (hcIn) {
    const name = typeof hcIn.name === 'string' ? hcIn.name.trim() : base.homeCity.name
    const given = Array.isArray(hcIn.aliases) ? hcIn.aliases.filter((a: unknown) => typeof a === 'string' && a.trim()).map((a: string) => a.trim()) : []
    const min = num(hcIn.minMonthlyBrl)
    const uf = typeof hcIn.state === 'string' ? hcIn.state.trim().toUpperCase() : ''
    homeCity = {
      name, ...(name && /^[A-Z]{2}$/.test(uf) ? { state: uf } : {}),
      aliases: name ? (given.length ? given : [fold(name)]) : [], minMonthlyBrl: min === undefined ? base.homeCity.minMonthlyBrl : Math.max(0, Math.round(min)),
    }
  }
  const days = (x: unknown, d = 7) => clamp(num(x) ?? d, 1, 30)
  const list = <T>(x: unknown, fallback: T[], map: (o: Record<string, any>) => T | '' | undefined): T[] => {
    if (x === undefined) return fallback
    if (!Array.isArray(x)) return []
    return x.filter(isObj).map(map).filter((v): v is T => !!v).slice(0, 8)
  }
  const s = isObj(p.searches) ? p.searches : undefined
  const bs = base.searches
  const searches = !s ? bs : {
    linkedin: list(s.linkedin, bs.linkedin, (o) => text(o.query, 200) && { query: text(o.query, 200)!, place: text(o.place, 120) ?? '', days: days(o.days), ...(typeof o.remote === 'boolean' ? { remote: o.remote } : {}) }),
    indeed: list(s.indeed, bs.indeed, (o) => text(o.q, 200) && { label: text(o.label, 80) ?? text(o.q, 80)!, country: /^[a-z]{2}$/i.test(String(o.country ?? '')) ? String(o.country).toLowerCase() : 'br', q: text(o.q, 200)!, l: text(o.l, 120) ?? '', days: days(o.days) }),
    google: list(s.google, bs.google, (o) => text(o.q, 300) && { label: text(o.label, 80) ?? text(o.q, 80)!, q: text(o.q, 300)! }),
    custom: list(s.custom, bs.custom ?? [], (o) => {
      const url = webUrl(o.url)
      return url && { name: text(o.name, 40) ?? new URL(url).host, url }
    }),
    glassdoor: list(s.glassdoor, bs.glassdoor, (o) => text(o.keyword, 120) && { label: text(o.label, 80) ?? text(o.keyword, 80)!, keyword: text(o.keyword, 120)!, days: days(o.days) }),
  }
  if (p.searches !== undefined && !s) warnings.push('searches ignorado (formato inválido)')
  return {
    name: text(p.name, 120) ?? base.name,
    stackSummary: text(p.stackSummary) ?? base.stackSummary,
    goal: text(p.goal) ?? base.goal,
    learningNotes: text(p.learningNotes) ?? base.learningNotes,
    jobFocus: text(p.jobFocus) ?? base.jobFocus,
    homeCity,
    searches,
  }
}

function weightsOf(input: any, base: Weights, warnings: string[]): SetupWeights {
  const w = isObj(input) ? input : {}
  let stackWeights: Record<string, number> = noComment(base.stackWeights as unknown as Record<string, number>)
  if (isObj(w.stackWeights)) {
    stackWeights = {}
    for (const [k, v] of Object.entries(w.stackWeights)) {
      const n = num(v)
      if (k === '_comment' || !k.trim() || n === undefined) continue
      stackWeights[canonical(k)] = clamp(n, 0, 15)
    }
  }
  const givenExtra = isObj(w.extraStack) ? noComment(w.extraStack) : noComment((base as any).extraStack)
  const extraStack: Record<string, string> = {}
  for (const name of Object.keys(stackWeights)) {
    if (BUILTIN_STACK_NAMES.includes(name)) continue
    const re = givenExtra[name] ?? Object.entries(givenExtra).find(([k]) => canonical(k) === name)?.[1]
    if (re !== undefined && !compiles(re)) warnings.push(`extraStack.${name}: regex inválida, usei uma gerada`)
    extraStack[name] = compiles(re) ? re : stackRegex(name)
  }
  const pattern = (key: 'relevantTechPattern' | 'relevantDescPattern' | 'otherStackPattern') => {
    if (w[key] === undefined) return base[key]
    if (compiles(w[key])) return w[key] as string
    warnings.push(`${key}: regex inválida, mantive a atual`)
    return base[key]
  }
  // "outras stacks" (penalidade) não pode conter as tecnologias da própria pessoa
  let otherStackPattern = pattern('otherStackPattern')
  const mine = Object.entries(stackWeights).filter(([, v]) => v > 0).map(([k]) => fold(k))
  const kept = alternatives(otherStackPattern).filter((a) => {
    try {
      const re = new RegExp(a)
      return !mine.some((m) => re.test(m))
    } catch {
      return true
    }
  })
  otherStackPattern = kept.length ? `(${kept.join('|')})` : '(?!)'
  const sen = Object.fromEntries(SENIORITY_KEYS.map((k) => {
    const n = num(w[k])
    return [k, n === undefined ? (base as any)[k] as number : clamp(n, -60, 30)]
  })) as Record<(typeof SENIORITY_KEYS)[number], number>
  return { stackWeights, extraStack, relevantTechPattern: pattern('relevantTechPattern'), relevantDescPattern: pattern('relevantDescPattern'), otherStackPattern, ...sen }
}

/** Valida e completa uma sugestão (ou o formulário revisado) usando os valores atuais como reserva. */
export function normalizeSetup(input: any, base: { profile: Profile; weights: Weights }): SetupResult {
  const i = isObj(input) ? input : {}
  const warnings: string[] = []
  const resume = typeof i.resumeMarkdown === 'string' && i.resumeMarkdown.trim().startsWith('# ') ? i.resumeMarkdown.trim().slice(0, 30000) + '\n' : null
  return { profile: profileOf(i.profile, base.profile, warnings), weights: weightsOf(i.weights, base.weights, warnings), resumeMarkdown: resume, warnings }
}

/** Mensagem do usuário para o prompt `setupSuggest` (o formato da resposta está no prompt de sistema). */
export function buildSuggestPrompt(o: { resumeText?: string; resumeFile?: string; wishes?: string; city?: string }): string {
  const resume = o.resumeText?.trim()
    ? `## Currículo\n\n${o.resumeText.trim().slice(0, 30000)}`
    : `## Currículo\n\nO currículo está no arquivo ${o.resumeFile}. Leia esse arquivo com a ferramenta Read antes de responder.`
  return [
    resume,
    `## O que a pessoa procura (nas palavras dela)\n\n${o.wishes?.trim() || '(não informou: deduza do currículo e seja conservador)'}`,
    `## Cidade onde aceita vaga presencial ou híbrida\n\n${o.city?.trim() || '(não informou: deduza do currículo; se não der, deixe homeCity.name vazio)'}`,
    `## Tecnologias que o detector já reconhece (use exatamente estes nomes quando se aplicarem)\n\n${BUILTIN_STACK_NAMES.join(', ')}`,
  ].join('\n\n')
}
