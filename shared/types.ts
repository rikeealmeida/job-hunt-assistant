// Tipos compartilhados entre servidor e front.

export type Lang = 'ts' | 'dart' | 'cs'

/** Tipos neutros de assinatura. Sufixo `[]` = lista, `?` = anulável. Ex.: `int[][]`, `string?` */
export type NeutralType = string

export type Comparator = 'exact' | 'unordered' | 'unorderedDeep' | 'float'

export interface Param {
  name: string
  type: NeutralType
}

export interface TestCase {
  input: unknown[]
  expected: unknown
  hidden?: boolean
}

export type Difficulty = 'easy' | 'medium' | 'hard'

export interface Problem {
  id: string
  title: string
  difficulty: Difficulty
  pattern: string
  /** Markdown, em inglês */
  statement: string
  examples: { input: string; output: string; explanation?: string }[]
  constraints: string[]
  /** Exatamente 3: qual padrão, estratégia, pseudocódigo */
  hints: [string, string, string]
  fn: { name: string; params: Param[]; returns: NeutralType }
  compare: Comparator
  tests: TestCase[]
  solutions: Record<Lang, string>
  /** Leva 1: gabarito do roteiro de 3 perguntas + padrão */
  plan: import('./content.ts').ProblemPlanKey
  /** Leva 1: 3 perguntas socráticas em PT (entrada, o que pedem, restrição), sem nomear a estrutura */
  socratic: [string, string, string]
  /** Big O de referência, ex.: "O(n) time, O(k) space" */
  bigO: string
  bigOWhy: string
}

export type RunStatus = 'ok' | 'compile_error' | 'runtime_error' | 'timeout'

export interface CaseResult {
  index: number
  input: unknown[]
  expected: unknown
  actual?: unknown
  pass: boolean
  error?: string
  ms?: number
  hidden?: boolean
}

export interface RunResult {
  status: RunStatus
  cases: CaseResult[]
  passed: number
  total: number
  stdout: string
  stderr: string
  ms: number
}
