// Formato de gravação do visualizador de execução (igual para TS, Dart e C#).

/** Valor capturado. Primitivos vão como JSON; coleções e objetos usam marcadores. */
export type Snap =
  | null | boolean | number | string
  | Snap[]
  | { $t: 'map'; entries: [Snap, Snap][]; more?: number }
  | { $t: 'set'; items: Snap[]; more?: number }
  | { $t: 'obj'; name: string; fields: Record<string, Snap> }
  | { $t: 'more'; n: number }
  | { $t: 'undef' }
  | { $t: 'text'; text: string }

export interface TraceStep {
  /** linha (1-based) no código do usuário */
  line: number
  /** 'line' = antes de executar a linha; 'return' = valor retornado por uma função */
  kind: 'line' | 'return'
  /** pilha de chamadas, do mais externo ao atual (nomes de função) */
  stack: string[]
  /** variáveis visíveis no frame atual */
  vars: Record<string, Snap>
  /** só em kind === 'return' */
  ret?: Snap
}

export interface TraceResult {
  status: 'ok' | 'compile_error' | 'runtime_error' | 'timeout' | 'unsupported'
  steps: TraceStep[]
  /** parou no limite de passos */
  truncated: boolean
  returned?: Snap
  error?: string
  stdout?: string
  ms: number
}

export const TRACE_MAX_STEPS = 2000
export const TRACE_MAX_ITEMS = 200
export const TRACE_MAX_DEPTH = 4
