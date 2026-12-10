// Configuração do usuário: config/profile.json e config/jobs.json (ambos no .gitignore).
// Se não existirem, valem os modelos config/*.example.json. Chaves que faltam no arquivo do usuário
// vêm do modelo (merge raso; homeCity e searches são mesclados um nível abaixo).
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { APP_DIR } from './paths.ts'
import jobsExample from '../config/jobs.example.json' with { type: 'json' }
import profileExample from '../config/profile.example.json' with { type: 'json' }

export type Weights = typeof jobsExample

export interface HomeCity {
  name: string
  /** UF (ex.: "SP"): Catho e InfoJobs buscam por cidade + UF. Vazio: sem busca por cidade nesses sites. */
  state?: string
  aliases: string[]
  minMonthlyBrl: number
}
export interface LinkedInSearch { query: string; place: string; days: number; remote?: boolean }
export interface IndeedSearch { label: string; country: string; q: string; l: string; days: number }
export interface GoogleSearch { label: string; q: string }
export interface GlassdoorSearch { label: string; keyword: string; days: number }
/** Site extra lido no Chrome: nome e o endereço de uma busca já filtrada nesse site. */
export interface CustomSearch { name: string; url: string }
export interface Profile {
  name: string
  /** Quem é você, em uma frase (vai para o prompt base do tutor). */
  stackSummary: string
  /** Para que você está se preparando. */
  goal: string
  /** Dificuldades a considerar no feedback (ex.: fala em inglês). */
  learningNotes: string
  /** Que vagas o agente de navegador deve considerar relevantes. */
  jobFocus: string
  homeCity: HomeCity
  searches: { linkedin: LinkedInSearch[]; indeed: IndeedSearch[]; google: GoogleSearch[]; glassdoor: GlassdoorSearch[]; custom: CustomSearch[] }
}

export const CONFIG_DIR = process.env.JHA_CONFIG_DIR ? resolve(process.env.JHA_CONFIG_DIR) : join(APP_DIR, 'config')

const strip = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([k]) => k !== '_comment')) as T

function readConfig(dir: string, name: string): { user: any | null; example: any } {
  const exampleFile = join(dir, `${name}.example.json`)
  const example = existsSync(exampleFile) ? JSON.parse(readFileSync(exampleFile, 'utf8')) : name === 'jobs' ? jobsExample : profileExample
  const userFile = join(dir, `${name}.json`)
  if (!existsSync(userFile)) return { user: null, example }
  try {
    return { user: JSON.parse(readFileSync(userFile, 'utf8')), example }
  } catch (e: any) {
    throw new Error(`config/${name}.json inválido: ${e?.message ?? e}`)
  }
}

export function loadProfile(dir = CONFIG_DIR): { value: Profile; source: 'user' | 'example' } {
  const { user, example } = readConfig(dir, 'profile')
  const u = user ?? {}
  const value: Profile = {
    ...strip(example), ...strip(u),
    homeCity: strip({ ...example.homeCity, ...(u.homeCity ?? {}) }),
    searches: strip({ ...example.searches, ...(u.searches ?? {}) }),
  }
  return { value, source: user ? 'user' : 'example' }
}

export function loadWeights(dir = CONFIG_DIR): { value: Weights; source: 'user' | 'example' } {
  const { user, example } = readConfig(dir, 'jobs')
  return { value: strip({ ...example, ...(user ?? {}) }), source: user ? 'user' : 'example' }
}

let cached: { profile?: Profile; weights?: Weights } = {}
let override: { profile?: Profile; weights?: Weights } = {}

export const profile = (): Profile => override.profile ?? (cached.profile ??= loadProfile().value)
export const weights = (): Weights => override.weights ?? (cached.weights ??= loadWeights().value)

/** Para testes: fixa perfil/pesos sem depender dos arquivos do usuário. */
export function setConfigOverride(o: { profile?: Profile; weights?: Weights }) {
  override = { ...override, ...o }
}
export function resetConfig() {
  override = {}
  cached = {}
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Testa se um texto cita a cidade-base (aliases como palavras inteiras, sem caixa/acentos). */
export function homeCityMatcher(hc: HomeCity | undefined): (text: string) => boolean {
  const aliases = (hc?.aliases ?? []).map((a) => fold(a).trim()).filter(Boolean)
  if (!hc?.name?.trim() || !aliases.length) return () => false
  const re = new RegExp(`(^|[^a-z0-9])(${aliases.map(esc).join('|')})(?![a-z0-9])`)
  return (text) => re.test(fold(text))
}

/** Variáveis do perfil disponíveis em todos os prompts ({{name}}, {{stackSummary}}...). */
export function profilePromptVars(): Record<string, string> {
  const p = profile()
  return {
    name: p.name, stackSummary: p.stackSummary, goal: p.goal, learningNotes: p.learningNotes, jobFocus: p.jobFocus,
    homeCity: p.homeCity?.name || '(nenhuma)',
  }
}
