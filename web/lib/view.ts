// Helpers puros da interface (testados em view.test.ts).

type ListKey = 'sen' | 'place' | 'area' | 'lang' | 'source'
export interface FilterState {
  q: string; sort: 'score' | 'recent'
  sen: string[]; place: string[]; area: string[]; lang: string[]; source: string[]
  salary: boolean; recent: boolean; plan: boolean
}
export type FilterLabels = Record<ListKey, Record<string, string>>
export interface ActiveFilter<F extends FilterState> { key: string; label: string; remove: (f: F) => F }

const LIST_KEYS: ListKey[] = ['sen', 'place', 'area', 'lang', 'source']
const BOOLS: [('salary' | 'recent' | 'plan'), string][] = [['salary', 'Com salário'], ['recent', 'Últimos 7 dias'], ['plan', 'Com plano de estudo']]

/** Filtros ligados, na ordem dos grupos, cada um com rótulo e como removê-lo. */
export function activeFilters<F extends FilterState>(f: F, labels: FilterLabels): ActiveFilter<F>[] {
  const out: ActiveFilter<F>[] = []
  for (const k of LIST_KEYS) for (const v of f[k]) {
    out.push({ key: `${k}:${v}`, label: labels[k]?.[v] ?? v, remove: (x) => ({ ...x, [k]: x[k].filter((y) => y !== v) }) })
  }
  for (const [k, label] of BOOLS) if (f[k]) out.push({ key: k, label, remove: (x) => ({ ...x, [k]: false }) })
  return out
}

/** Números do topo da lista de planos. */
export function planStats(plans: { status: string; done: number; total: number; interviewDate?: string | null }[], now = new Date()) {
  const active = plans.filter((p) => p.status === 'active')
  const today = now.toISOString().slice(0, 10)
  const future = active.map((p) => p.interviewDate).filter((d): d is string => !!d && d >= today).sort()
  return {
    active: active.length,
    done: active.reduce((s, p) => s + p.done, 0),
    total: active.reduce((s, p) => s + p.total, 0),
    nextInterview: future[0] ?? null,
  }
}

const GRADIENTS = [
  ['#3b82f6', '#5e6ad2'], ['#10b981', '#0ea5e9'], ['#f59e0b', '#ef4444'], ['#8b5cf6', '#ec4899'],
  ['#14b8a6', '#22c55e'], ['#6366f1', '#06b6d4'], ['#f97316', '#eab308'],
]
/** Gradiente estável por nome (avatar com a inicial da empresa). */
export function avatarColor(name: string): string {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const [a, b] = GRADIENTS[h % GRADIENTS.length]
  return `linear-gradient(135deg, ${a}, ${b})`
}
