import { describe, it, expect } from 'vitest'
import { compareResult } from './compare.ts'

describe('compareResult', () => {
  it('exact: deep equality of nested arrays', () => {
    expect(compareResult('exact', [[1, 2], [3]], [[1, 2], [3]])).toBe(true)
    expect(compareResult('exact', [1, 2], [2, 1])).toBe(false)
    expect(compareResult('exact', 'abc', 'abc')).toBe(true)
    expect(compareResult('exact', null, null)).toBe(true)
    expect(compareResult('exact', 3, null)).toBe(false)
  })

  it('exact: treats 1 and 1.0 as equal (Dart encodes doubles as 1.0)', () => {
    expect(compareResult('exact', 1, 1.0)).toBe(true)
  })

  it('unordered: top-level order does not matter', () => {
    expect(compareResult('unordered', [1, 2, 3], [3, 1, 2])).toBe(true)
    expect(compareResult('unordered', [1, 2, 2], [2, 1, 1])).toBe(false)
    expect(compareResult('unordered', [[1, 2], [3]], [[3], [1, 2]])).toBe(true)
    expect(compareResult('unordered', [[1, 2]], [[2, 1]])).toBe(false)
  })

  it('unorderedDeep: order does not matter at any level (subsets, combinations)', () => {
    expect(compareResult('unorderedDeep', [[1, 2], [3]], [[3], [2, 1]])).toBe(true)
    expect(compareResult('unorderedDeep', [[1, 2]], [[1, 3]])).toBe(false)
  })

  it('float: tolerance 1e-5, also inside arrays', () => {
    expect(compareResult('float', 0.1 + 0.2, 0.3)).toBe(true)
    expect(compareResult('float', [1.000001, 2], [1, 2])).toBe(true)
    expect(compareResult('float', 1.1, 1)).toBe(false)
  })

  it('returns false for non-array actual when array expected', () => {
    expect(compareResult('unordered', 5, [5])).toBe(false)
    expect(compareResult('exact', undefined, [1])).toBe(false)
  })
})
