import { describe, it, expect } from 'vitest'
import { toTsType, toDartType, dartConvert, parseType, toCsType, csMethodName, csSignature } from './signature.ts'

describe('parseType', () => {
  it('parses base, list depth and nullability', () => {
    expect(parseType('int')).toEqual({ base: 'int', depth: 0, nullable: false })
    expect(parseType('string[][]')).toEqual({ base: 'string', depth: 2, nullable: false })
    expect(parseType('int[]?')).toEqual({ base: 'int', depth: 1, nullable: true })
  })
  it('rejects unknown base types', () => {
    expect(() => parseType('foo')).toThrow()
  })
})

describe('type mapping', () => {
  it('maps to TypeScript', () => {
    expect(toTsType('int')).toBe('number')
    expect(toTsType('double[]')).toBe('number[]')
    expect(toTsType('string[][]')).toBe('string[][]')
    expect(toTsType('bool')).toBe('boolean')
    expect(toTsType('int[]?')).toBe('number[] | null')
  })
  it('maps to Dart', () => {
    expect(toDartType('int')).toBe('int')
    expect(toDartType('string')).toBe('String')
    expect(toDartType('int[][]')).toBe('List<List<int>>')
    expect(toDartType('int?')).toBe('int?')
    expect(toDartType('string[]?')).toBe('List<String>?')
  })
})

describe('dartConvert', () => {
  it('generates a typed conversion expression from dynamic', () => {
    expect(dartConvert('int', 'v')).toBe('(v as num).toInt()')
    expect(dartConvert('string', 'x')).toBe('(x as String)')
    expect(dartConvert('int[]', 'v')).toBe('(v as List).map<int>((e0) => (e0 as num).toInt()).toList()')
    expect(dartConvert('int?', 'v')).toBe('(v == null ? null : (v as num).toInt())')
  })
})

describe('C#', () => {
  it('maps neutral types to C#', () => {
    expect(toCsType('int')).toBe('int')
    expect(toCsType('string')).toBe('string')
    expect(toCsType('double[]')).toBe('double[]')
    expect(toCsType('int[][]')).toBe('int[][]')
    expect(toCsType('bool')).toBe('bool')
    expect(toCsType('int?')).toBe('int?')
    expect(toCsType('string[]?')).toBe('string[]?')
  })
  it('uses PascalCase method names', () => {
    expect(csMethodName('twoSum')).toBe('TwoSum')
    expect(csMethodName('maxSubArray')).toBe('MaxSubArray')
  })
  it('generates a Solution class skeleton', () => {
    const s = csSignature('twoSum', [{ name: 'nums', type: 'int[]' }, { name: 'target', type: 'int' }], 'int[]')
    expect(s).toContain('public class Solution')
    expect(s).toContain('public int[] TwoSum(int[] nums, int target)')
  })
})
