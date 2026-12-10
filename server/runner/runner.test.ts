import { describe, it, expect } from 'vitest'
import { runProblem } from './index.ts'
import type { Problem } from '../../shared/types.ts'

const twoSum: Problem = {
  id: 'two-sum',
  title: 'Two Sum',
  difficulty: 'easy',
  pattern: 'hashmap',
  statement: '',
  examples: [],
  constraints: [],
  hints: ['a', 'b', 'c'],
  fn: { name: 'twoSum', params: [{ name: 'nums', type: 'int[]' }, { name: 'target', type: 'int' }], returns: 'int[]' },
  compare: 'unordered',
  tests: [
    { input: [[2, 7, 11, 15], 9], expected: [0, 1] },
    { input: [[3, 2, 4], 6], expected: [1, 2] },
    { input: [[3, 3], 6], expected: [0, 1], hidden: true },
  ],
  solutions: { ts: '', dart: '', cs: '' },
  bigO: 'O(n)',
  bigOWhy: '',
  plan: {} as Problem['plan'],
  socratic: ['a', 'b', 'c'],
}

const TS_OK = `function twoSum(nums: number[], target: number): number[] {
  const seen = new Map<number, number>()
  for (let i = 0; i < nums.length; i++) {
    const j = seen.get(target - nums[i])
    if (j !== undefined) return [j, i]
    seen.set(nums[i], i)
  }
  return []
}`

const DART_OK = `import 'dart:collection';
List<int> twoSum(List<int> nums, int target) {
  final seen = HashMap<int, int>();
  for (var i = 0; i < nums.length; i++) {
    final j = seen[target - nums[i]];
    if (j != null) return [j, i];
    seen[nums[i]] = i;
  }
  return [];
}`

describe('runProblem - TypeScript', () => {
  it('runs visible cases only unless includeHidden', async () => {
    const r = await runProblem({ problem: twoSum, lang: 'ts', code: TS_OK, includeHidden: false })
    expect(r.status).toBe('ok')
    expect(r.total).toBe(2)
    expect(r.passed).toBe(2)
    const all = await runProblem({ problem: twoSum, lang: 'ts', code: TS_OK, includeHidden: true })
    expect(all.total).toBe(3)
    expect(all.passed).toBe(3)
  })

  it('reports wrong answers per case', async () => {
    const r = await runProblem({ problem: twoSum, lang: 'ts', code: 'function twoSum(n: number[], t: number) { return [0, 1] }', includeHidden: true })
    expect(r.status).toBe('ok')
    expect(r.cases.map((c) => c.pass)).toEqual([true, false, true])
    expect(r.cases[1].actual).toEqual([0, 1])
  })

  it('captures runtime errors per case and console output', async () => {
    const code = `function twoSum(n: number[], t: number): number[] { console.log('dbg', t); if (t === 6) throw new Error('boom'); return [0,1] }`
    const r = await runProblem({ problem: twoSum, lang: 'ts', code, includeHidden: false })
    expect(r.cases[1].pass).toBe(false)
    expect(r.cases[1].error).toContain('boom')
    expect(r.stdout).toContain('dbg 9')
  })

  it('reports compile errors', async () => {
    const r = await runProblem({ problem: twoSum, lang: 'ts', code: 'function twoSum( {', includeHidden: false })
    expect(r.status).toBe('compile_error')
    expect(r.stderr.length).toBeGreaterThan(0)
  })

  it('reports missing function', async () => {
    const r = await runProblem({ problem: twoSum, lang: 'ts', code: 'const x = 1', includeHidden: false })
    expect(r.status).toBe('compile_error')
    expect(r.stderr).toContain('twoSum')
  })

  it('times out infinite loops', async () => {
    const r = await runProblem({ problem: twoSum, lang: 'ts', code: 'function twoSum(){ while(true){} }', includeHidden: false, timeoutMs: 1500 })
    expect(r.status).toBe('timeout')
    expect(r.passed).toBe(0)
  })

  it('does not let the user mutate shared inputs across comparisons', async () => {
    const code = 'function twoSum(n: number[], t: number) { n.length = 0; return [0, 1] }'
    const r = await runProblem({ problem: twoSum, lang: 'ts', code, includeHidden: false })
    expect(r.cases[0].input).toEqual([[2, 7, 11, 15], 9])
  })
})

describe('runProblem - Dart', () => {
  it('runs a correct solution with imports hoisted', async () => {
    const r = await runProblem({ problem: twoSum, lang: 'dart', code: DART_OK, includeHidden: true })
    expect(r.stderr).toBe('')
    expect(r.status).toBe('ok')
    expect(r.passed).toBe(3)
  })

  it('reports compile errors', async () => {
    const r = await runProblem({ problem: twoSum, lang: 'dart', code: 'List<int> twoSum(List<int> nums, int target) { return "x" }', includeHidden: false })
    expect(r.status).toBe('compile_error')
    expect(r.stderr).toMatch(/Error/)
  })

  it('captures runtime errors per case', async () => {
    const code = `List<int> twoSum(List<int> nums, int target) { if (target == 6) throw StateError('boom'); print('dbg'); return [0, 1]; }`
    const r = await runProblem({ problem: twoSum, lang: 'dart', code, includeHidden: false })
    expect(r.status).toBe('ok')
    expect(r.cases[0].pass).toBe(true)
    expect(r.cases[1].error).toContain('boom')
    expect(r.stdout).toContain('dbg')
  })
})

const CS_OK = `public class Solution
{
    public int[] TwoSum(int[] nums, int target)
    {
        var seen = new Dictionary<int, int>();
        for (int i = 0; i < nums.Length; i++)
        {
            if (seen.TryGetValue(target - nums[i], out var j)) return new[] { j, i };
            seen[nums[i]] = i;
        }
        return Array.Empty<int>();
    }
}`

describe('runProblem - C#', () => {
  it('runs a correct solution (all cases)', async () => {
    const r = await runProblem({ problem: twoSum, lang: 'cs', code: CS_OK, includeHidden: true })
    expect(r.stderr).toBe('')
    expect(r.status).toBe('ok')
    expect(r.passed).toBe(3)
  }, 120_000)

  it('reports compile errors with the user line number', async () => {
    const code = 'public class Solution\n{\n    public int[] TwoSum(int[] nums, int target)\n    {\n        return "x";\n    }\n}'
    const r = await runProblem({ problem: twoSum, lang: 'cs', code, includeHidden: false })
    expect(r.status).toBe('compile_error')
    expect(r.stderr).toMatch(/\(5,/)
  }, 60_000)

  it('captures runtime errors per case and Console output', async () => {
    const code = `public class Solution { public int[] TwoSum(int[] nums, int target) { Console.WriteLine("dbg " + target); if (target == 6) throw new InvalidOperationException("boom"); return new[] {0, 1}; } }`
    const r = await runProblem({ problem: twoSum, lang: 'cs', code, includeHidden: false })
    expect(r.status).toBe('ok')
    expect(r.cases[0].pass).toBe(true)
    expect(r.cases[1].error).toContain('boom')
    expect(r.stdout).toContain('dbg 9')
  }, 60_000)

  it('reports a missing method', async () => {
    const r = await runProblem({ problem: twoSum, lang: 'cs', code: 'public class Solution { }', includeHidden: false })
    expect(r.status).toBe('compile_error')
    expect(r.stderr).toContain('TwoSum')
  }, 60_000)

  it('times out infinite loops and keeps working afterwards', async () => {
    const r = await runProblem({ problem: twoSum, lang: 'cs', code: 'public class Solution { public int[] TwoSum(int[] n, int t) { while (true) {} } }', includeHidden: false, timeoutMs: 1500 })
    expect(r.status).toBe('timeout')
    const again = await runProblem({ problem: twoSum, lang: 'cs', code: CS_OK, includeHidden: false })
    expect(again.status).toBe('ok')
    expect(again.passed).toBe(2)
  }, 120_000)

  it('is fast once warm', async () => {
    await runProblem({ problem: twoSum, lang: 'cs', code: CS_OK, includeHidden: false })
    const t = Date.now()
    await runProblem({ problem: twoSum, lang: 'cs', code: CS_OK, includeHidden: false })
    expect(Date.now() - t).toBeLessThan(1500)
  }, 120_000)
})
