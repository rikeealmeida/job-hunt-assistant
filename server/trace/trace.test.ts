import { describe, it, expect } from 'vitest'
import { traceProblem } from './index.ts'
import type { Problem, Lang } from '../../shared/types.ts'
import { TRACE_MAX_STEPS, type TraceStep } from '../../shared/trace.ts'

const prob = (name: string, params: [string, string][], returns: string): Problem => ({
  id: name, title: name, difficulty: 'easy', pattern: 'two-pointers', statement: '', examples: [], constraints: [],
  hints: ['a', 'b', 'c'], fn: { name, params: params.map(([n, t]) => ({ name: n, type: t })), returns }, compare: 'exact',
  tests: [], solutions: { ts: '', dart: '', cs: '' }, bigO: '', bigOWhy: '', plan: {} as Problem['plan'], socratic: ['a', 'b', 'c'],
})

const pairSum = prob('pairSum', [['nums', 'int[]'], ['target', 'int']], 'int[]')
const firstDup = prob('firstDup', [['nums', 'int[]']], 'int')
const fact = prob('fact', [['n', 'int']], 'int')
const spin = prob('spin', [['n', 'int']], 'int')
const gridSum = prob('gridSum', [['grid', 'int[][]']], 'int')
const boom = prob('boom', [['n', 'int']], 'int')

// Mesmos programas nas 3 linguagens. As linhas citadas nos testes são as mesmas em todas.
const CODE: Record<Lang, Record<string, string>> = {
  ts: {
    pairSum: `function pairSum(nums: number[], target: number): number[] {
  let l = 0
  let r = nums.length - 1
  while (l < r) {
    const s = nums[l] + nums[r]
    if (s === target) return [l, r]
    if (s < target) l++
    else r--
  }
  return []
}`,
    firstDup: `function firstDup(nums: number[]): number {
  const seen = new Map<number, number>()
  for (let i = 0; i < nums.length; i++) {
    if (seen.has(nums[i])) return nums[i]
    seen.set(nums[i], i)
  }
  return -1
}`,
    fact: `function fact(n: number): number {
  if (n <= 1) return 1
  return n * fact(n - 1)
}`,
    spin: `function spin(n: number): number {
  let c = 0
  for (let i = 0; i < n; i++) {
    c += i % 3
  }
  return c
}`,
    gridSum: `function gridSum(grid: number[][]): number {
  let total = 0
  for (const row of grid) {
    for (const v of row) total += v
  }
  return total
}`,
    boom: `function boom(n: number): number {
  const a: number[] = []
  return a[5]!.toFixed(n) as any
}`,
  },
  dart: {
    pairSum: `List<int> pairSum(List<int> nums, int target) {
  var l = 0;
  var r = nums.length - 1;
  while (l < r) {
    final s = nums[l] + nums[r];
    if (s == target) return [l, r];
    if (s < target) l++;
    else r--;
  }
  return [];
}`,
    firstDup: `int firstDup(List<int> nums) {
  final seen = <int, int>{};
  for (var i = 0; i < nums.length; i++) {
    if (seen.containsKey(nums[i])) return nums[i];
    seen[nums[i]] = i;
  }
  return -1;
}`,
    fact: `int fact(int n) {
  if (n <= 1) return 1;
  return n * fact(n - 1);
}`,
    spin: `int spin(int n) {
  var c = 0;
  for (var i = 0; i < n; i++) {
    c += i % 3;
  }
  return c;
}`,
    gridSum: `int gridSum(List<List<int>> grid) {
  var total = 0;
  for (final row in grid) {
    for (final v in row) total += v;
  }
  return total;
}`,
    boom: `int boom(int n) {
  final a = <int>[];
  return a[5] + n;
}`,
  },
  cs: {
    pairSum: `public class Solution { public int[] PairSum(int[] nums, int target) {
  int l = 0;
  int r = nums.Length - 1;
  while (l < r) {
    int s = nums[l] + nums[r];
    if (s == target) return new[] { l, r };
    if (s < target) l++;
    else r--;
  }
  return new int[0];
} }`,
    firstDup: `public class Solution { public int FirstDup(int[] nums) {
  var seen = new Dictionary<int, int>();
  for (int i = 0; i < nums.Length; i++) {
    if (seen.ContainsKey(nums[i])) return nums[i];
    seen[nums[i]] = i;
  }
  return -1;
} }`,
    fact: `public class Solution { public int Fact(int n) {
  if (n <= 1) return 1;
  return n * Fact(n - 1);
} }`,
    spin: `public class Solution { public int Spin(int n) {
  int c = 0;
  for (int i = 0; i < n; i++) {
    c += i % 3;
  }
  return c;
} }`,
    gridSum: `public class Solution { public int GridSum(int[][] grid) {
  int total = 0;
  foreach (var row in grid) {
    foreach (var v in row) total += v;
  }
  return total;
} }`,
    boom: `public class Solution { public int Boom(int n) {
  var a = new List<int>();
  return a[5] + n;
} }`,
  },
}

const lineSteps = (steps: TraceStep[]) => steps.filter((s) => s.kind === 'line')

describe.each(['ts', 'cs', 'dart'] as Lang[])('trace (%s)', (lang) => {
  const T = 120_000
  const run = (p: Problem, input: unknown[]) => traceProblem({ problem: p, lang, code: CODE[lang][p.fn.name], input })

  it('records two pointers moving, with original line numbers', async () => {
    const r = await run(pairSum, [[1, 2, 4, 7, 11], 9])
    expect(r.status).toBe('ok')
    expect(r.returned).toEqual([1, 3])
    const atLine5 = lineSteps(r.steps).filter((s) => s.line === 5)
    expect(atLine5.map((s) => [s.vars.l, s.vars.r])).toEqual([[0, 4], [0, 3], [1, 3]])
    expect(atLine5[0].vars.nums).toEqual([1, 2, 4, 7, 11])
    expect(atLine5[0].vars.target).toBe(9)
    expect(lineSteps(r.steps)[0].line).toBe(2)
  }, T)

  it('snapshots maps as key/value entries', async () => {
    const r = await run(firstDup, [[3, 1, 3]])
    expect(r.returned).toBe(3)
    const last = lineSteps(r.steps).filter((s) => s.line === 4).at(-1)!
    expect(last.vars.seen).toEqual({ $t: 'map', entries: [[3, 0], [1, 1]] })
    expect(last.vars.i).toBe(2)
  }, T)

  it('tracks the call stack in recursion', async () => {
    const r = await run(fact, [4])
    expect(r.returned).toBe(24)
    const deepest = Math.max(...r.steps.map((s) => s.stack.length))
    expect(deepest).toBe(4)
    const atDepth4 = r.steps.find((s) => s.stack.length === 4 && s.kind === 'line')!
    expect(atDepth4.vars.n).toBe(1)
    expect(r.steps.filter((s) => s.kind === 'return').map((s) => s.ret)).toEqual([1, 2, 6, 24])
  }, T)

  it('does not duplicate a step for a one-line if body', async () => {
    const r = await run(fact, [1])
    expect(lineSteps(r.steps).map((s) => s.line)).toEqual([2])
  }, T)

  it('snapshots matrices as nested arrays', async () => {
    const r = await run(gridSum, [[[1, 2], [3, 4]]])
    expect(r.returned).toBe(10)
    expect(lineSteps(r.steps)[0].vars.grid).toEqual([[1, 2], [3, 4]])
  }, T)

  it(`stops at ${TRACE_MAX_STEPS} steps`, async () => {
    const r = await run(spin, [1_000_000])
    expect(r.status).toBe('ok')
    expect(r.truncated).toBe(true)
    expect(r.steps.length).toBe(TRACE_MAX_STEPS)
  }, T)

  it('reports runtime errors with the steps so far', async () => {
    const r = await run(boom, [2])
    expect(r.status).toBe('runtime_error')
    expect(r.error).toBeTruthy()
    expect(r.steps.length).toBeGreaterThan(0)
  }, T)

  it('reports compile errors', async () => {
    const r = await traceProblem({ problem: fact, lang, code: CODE[lang].fact.replace('n - 1', 'n - '), input: [3] })
    expect(r.status).toBe('compile_error')
  }, T)
})
