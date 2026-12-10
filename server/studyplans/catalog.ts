// O que o app tem (para o Opus escolher) e a validação do plano que ele devolve.
// O Claude nunca inventa problema/pergunta: tarefa com id fora do catálogo é descartada.
import { loadBehavioral, loadFundamentals, loadPatterns, loadProblems, loadSystemDesign } from '../content.ts'
import { PHRASE_MOMENTS } from '../../shared/content.ts'

export const TASK_KINDS = ['pattern', 'problem', 'design', 'fundamental', 'behavioral', 'star', 'phrases', 'recognition', 'complexity', 'talk', 'mock'] as const
export type CatalogKind = (typeof TASK_KINDS)[number]
export type TaskKind = CatalogKind | 'lesson'
export type Catalog = Record<CatalogKind, Record<string, string>>

export interface PlanTask { type: TaskKind; ref: string; title: string; why: string }
export interface PlanStep { title: string; goal: string; tasks: PlanTask[] }
export interface PlanSummary { asks: string[]; strengths: string[]; gaps: string[] }
export interface Plan { summary: PlanSummary; steps: PlanStep[] }

export const MAX_TASKS = 30
export const MAX_LESSONS = 8

export function buildCatalog(): Catalog {
  const behavioral = Object.fromEntries(loadBehavioral().map((q) => [q.id, q.question]))
  return {
    pattern: Object.fromEntries(loadPatterns().map((p: any) => [p.id, p.title ?? p.id])),
    problem: Object.fromEntries(loadProblems().map((p) => [p.id, `${p.title} (${p.difficulty}, ${p.pattern})`])),
    design: Object.fromEntries(loadSystemDesign().map((d: any) => [d.id, d.title])),
    fundamental: Object.fromEntries(loadFundamentals().map((f: any) => [f.id, f.title])),
    behavioral,
    star: behavioral,
    phrases: { ...PHRASE_MOMENTS },
    recognition: { '': 'Reconhecer o padrão em enunciados (8)' },
    complexity: { '': 'Drill de Big O (6)' },
    talk: { '': 'Fala com tempo em inglês (explicar um tema)' },
    mock: { full: 'Simulado completo', behavioral: 'Simulado: etapa comportamental', coding: 'Simulado: etapa de coding', design: 'Simulado: etapa de System Design' },
  }
}

const KIND_HELP: Record<CatalogKind, string> = {
  pattern: 'estudar o padrão e fazer o quiz dele',
  problem: 'resolver no editor (TS/Dart/C#)',
  design: 'pergunta de System Design com quadro e revisão do Claude',
  fundamental: 'ler um fundamento de System Design',
  behavioral: 'escrever a resposta STAR para a pergunta',
  star: 'contar a história STAR em voz alta, em inglês',
  phrases: 'treinar frases de entrevista de um momento (ref = momento)',
  recognition: 'rodada de reconhecer padrão (ref vazio)',
  complexity: 'rodada de Big O (ref vazio)',
  talk: 'explicar um tema em voz alta com tempo (ref vazio)',
  mock: 'simulado (ref = full | behavioral | coding | design)',
}

export function catalogText(c: Catalog): string {
  return TASK_KINDS.map((k) => `## ${k} — ${KIND_HELP[k]}\n${Object.entries(c[k]).map(([id, t]) => `${k}: ${id} = ${t.slice(0, 70)}`).join('\n')}`).join('\n\n')
}

const str = (v: unknown, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const strs = (v: unknown) => (Array.isArray(v) ? v.map((x) => str(x, 160)).filter(Boolean).slice(0, 10) : [])

export interface Dropped { type: string; ref?: string; why?: string }

export function validatePlan(raw: any, c: Catalog): { plan: Plan; dropped: Dropped[] } {
  const dropped: Dropped[] = []
  const seen = new Set<string>()
  let total = 0, lessons = 0
  const steps: PlanStep[] = []
  for (const s of Array.isArray(raw?.steps) ? raw.steps : []) {
    const tasks: PlanTask[] = []
    for (const t of Array.isArray(s?.tasks) ? s.tasks : []) {
      const type = str(t?.type, 20) as TaskKind
      const ref = type === 'lesson' ? str(t?.topic ?? t?.ref, 120) : str(t?.ref, 80)
      const why = str(t?.why, 240)
      let title = ''
      if (type === 'lesson') { if (!ref || lessons >= MAX_LESSONS) { dropped.push({ type, ref, why }); continue } title = ref }
      else if ((TASK_KINDS as readonly string[]).includes(type) && ref in c[type as CatalogKind]) title = c[type as CatalogKind][ref]
      else { dropped.push({ type, ref: ref || undefined, why }); continue }
      const key = `${type}:${ref.toLowerCase()}`
      if (seen.has(key) || total >= MAX_TASKS) continue
      seen.add(key)
      if (type === 'lesson') lessons++
      total++
      tasks.push({ type, ref, title, why })
    }
    if (tasks.length) steps.push({ title: str(s?.title, 120) || `Etapa ${steps.length + 1}`, goal: str(s?.goal, 300), tasks })
  }
  const sm = raw?.summary ?? {}
  return { plan: { summary: { asks: strs(sm.asks), strengths: strs(sm.strengths), gaps: strs(sm.gaps) }, steps }, dropped }
}
