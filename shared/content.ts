// Tipos do conteúdo (ver content/README.md)

export const PATTERN_IDS = [
  'hashmap', 'two-pointers', 'sliding-window', 'binary-search', 'stack', 'dfs',
  'bfs', 'backtracking', 'heap', 'intervals', 'graphs', 'dp',
] as const
export type PatternId = (typeof PATTERN_IDS)[number]

export interface QuizItem { q: string; options: string[]; answer: number; why: string }

export interface Trace {
  title: string
  array: (number | string)[]
  steps: { pointers?: Record<string, number>; range?: [number, number]; note: string }[]
}

export interface PatternMeta {
  id: PatternId
  title: string
  order: number
  core: boolean
  summary: string
  clues: string[]
  template: { ts: string; dart: string; cs: string }
  bigO: string
  bigOWhy: string
  quiz: QuizItem[]
  trace?: Trace
}

export interface Pattern extends PatternMeta { lesson: string }

export interface RecognitionItem { id: string; pattern: PatternId; prompt: string; clue: string }

export interface ComplexityItem { id: string; lang: 'ts' | 'dart' | 'cs'; code: string; answer: string; options: string[]; why: string }

export interface SystemDesignChallenge {
  id: string
  track: 'mobile' | 'backend'
  title: string
  difficulty: 'easy' | 'medium' | 'hard'
  prompt: string
  steps: Record<'requirements' | 'estimates' | 'api' | 'data' | 'diagram' | 'bottlenecks', string>
  keyPoints: string[]
  followUps: string[]
}

export interface Fundamental { id: string; title: string; order: number; body: string }

export interface BehavioralQuestion { id: string; theme: string; question: string; evaluates: string; resumeHook: string; tips: string[] }

// ---------- Roteiro "planeje antes de codar" (Leva 1) ----------

export const PLAN_INPUT = {
  array: 'array / lista',
  'sorted-array': 'array ordenado',
  string: 'string',
  'string-array': 'lista de strings',
  grid: 'grid / matriz',
  graph: 'grafo (n + arestas)',
  intervals: 'intervalos',
  number: 'número(s)',
} as const

export const PLAN_ASK = {
  pair: 'um par / índices',
  contiguous: 'subarray ou substring contíguo',
  combinations: 'todas as combinações / subconjuntos / permutações',
  path: 'caminho / distância / alcançável',
  'top-k': 'k-ésimo / top-k / mínimo ou máximo corrente',
  'count-exists': 'contar / existe? / é válido?',
  optimal: 'valor ótimo (máx/mín, nº de jeitos)',
  build: 'construir / transformar uma estrutura',
} as const

export const PLAN_COMPLEXITY = ['O(log n)', 'O(n)', 'O(n log n)', 'O(n²)', 'O(2^n)'] as const

export type PlanQuestion = 'input' | 'ask' | 'complexity' | 'pattern'
export const PLAN_QUESTIONS: PlanQuestion[] = ['input', 'ask', 'complexity', 'pattern']

/** Gabarito de um problema: respostas aceitas e uma pergunta de volta (sem entregar a resposta). */
export type ProblemPlanKey = Record<PlanQuestion, { accept: string[]; nudge: string }>

/** Termos que uma pergunta socrática não pode conter, por padrão (entregariam a resposta). */
export const FORBIDDEN_TERMS: Record<PatternId, string[]> = {
  hashmap: ['hashmap', 'hash map', 'map', 'mapa', 'dicionário', 'dictionary', 'hashset', 'set'],
  'two-pointers': ['two pointers', 'two-pointers', 'dois ponteiros', 'ponteiro', 'ponteiros'],
  'sliding-window': ['sliding window', 'janela'],
  'binary-search': ['binary search', 'busca binária'],
  stack: ['stack', 'pilha'],
  dfs: ['dfs', 'busca em profundidade', 'depth-first'],
  bfs: ['bfs', 'busca em largura', 'breadth-first', 'fila', 'queue'],
  backtracking: ['backtracking'],
  heap: ['heap', 'priority queue', 'fila de prioridade'],
  intervals: ['sweep line', 'merge intervals'],
  graphs: ['union-find', 'union find', 'topological', 'topológica', 'dijkstra'],
  dp: ['dp', 'programação dinâmica', 'dynamic programming', 'memo', 'memoização', 'tabulação'],
}

export function forbiddenHits(text: string, pattern: PatternId): string[] {
  const t = text.toLowerCase()
  return FORBIDDEN_TERMS[pattern].filter((w) => new RegExp(`(^|[^\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'u').test(t))
}

// ---------- Inglês falado (Leva 2) ----------
export const PHRASE_MOMENTS = {
  clarify: 'Esclarecer o problema',
  think: 'Pensar em voz alta',
  approach: 'Propor a abordagem',
  complexity: 'Falar de complexidade',
  test: 'Testar com exemplo',
  stuck: 'Travou / pedir dica',
  star: 'Contar uma história (STAR)',
  close: 'Encerrar e perguntar',
} as const
export type PhraseMoment = keyof typeof PHRASE_MOMENTS
export interface Phrase { id: string; moment: PhraseMoment; pt: string; accept: string[]; example: string }
