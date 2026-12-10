export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const r = await fetch(`/api${path}`, {
    method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
    headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    signal: opts.signal,
  })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(data.error ?? `HTTP ${r.status}`)
  return data as T
}

export const put = (path: string, body: unknown) => api(path, { method: 'PUT', body })

// eventos globais simples
type Listener = (detail?: any) => void
const listeners: Record<string, Set<Listener>> = {}
export function on(ev: string, fn: Listener) {
  ;(listeners[ev] ??= new Set()).add(fn)
  return () => {
    listeners[ev].delete(fn)
  }
}
export function emit(ev: string, detail?: any) {
  listeners[ev]?.forEach((f) => f(detail))
}

/** Avisa o app que houve progresso (atualiza XP/nível) e mostra um toast de XP. */
export function gained(xp?: number, msg?: string) {
  if (xp && xp > 0) emit('toast', { kind: 'xp', text: `+${xp} XP${msg ? ` · ${msg}` : ''}` })
  else if (msg) emit('toast', { kind: 'info', text: msg })
  emit('progress')
}

export const PATTERN_SHORT: Record<string, string> = {
  hashmap: 'hashmap', 'two-pointers': 'two-pointers', 'sliding-window': 'sliding-window', 'binary-search': 'binary-search',
  stack: 'stack', dfs: 'dfs', bfs: 'bfs', backtracking: 'backtracking', heap: 'heap', intervals: 'intervals', graphs: 'graphs', dp: 'dp',
}
