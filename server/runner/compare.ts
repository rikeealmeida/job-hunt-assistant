import type { Comparator } from '../../shared/types.ts'

const EPS = 1e-5

function canon(v: unknown): string {
  return JSON.stringify(v)
}

function deepEqual(a: unknown, b: unknown, float: boolean): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    return float ? Math.abs(a - b) <= EPS : a === b
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((x, i) => deepEqual(x, b[i], float))
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a as object).sort()
    const kb = Object.keys(b as object).sort()
    if (canon(ka) !== canon(kb)) return false
    return ka.every((k) => deepEqual((a as any)[k], (b as any)[k], float))
  }
  return a === b
}

function sortDeep(v: unknown): unknown {
  if (!Array.isArray(v)) return v
  return v.map(sortDeep).sort((x, y) => (canon(x) < canon(y) ? -1 : canon(x) > canon(y) ? 1 : 0))
}

function sortTop(v: unknown[]): unknown[] {
  return [...v].sort((x, y) => (canon(x) < canon(y) ? -1 : canon(x) > canon(y) ? 1 : 0))
}

export function compareResult(cmp: Comparator, actual: unknown, expected: unknown): boolean {
  switch (cmp) {
    case 'exact':
      return deepEqual(actual, expected, false)
    case 'float':
      return deepEqual(actual, expected, true)
    case 'unordered':
      if (!Array.isArray(actual) || !Array.isArray(expected)) return false
      return deepEqual(sortTop(actual), sortTop(expected), false)
    case 'unorderedDeep':
      if (!Array.isArray(actual) || !Array.isArray(expected)) return false
      return deepEqual(sortDeep(actual), sortDeep(expected), false)
  }
}
