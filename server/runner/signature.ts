import type { NeutralType, Param } from '../../shared/types.ts'

const BASES = ['int', 'double', 'bool', 'string'] as const
type Base = (typeof BASES)[number]

export interface ParsedType {
  base: Base
  depth: number
  nullable: boolean
}

export function parseType(t: NeutralType): ParsedType {
  let s = t.trim()
  const nullable = s.endsWith('?')
  if (nullable) s = s.slice(0, -1)
  let depth = 0
  while (s.endsWith('[]')) {
    depth++
    s = s.slice(0, -2)
  }
  if (!(BASES as readonly string[]).includes(s)) throw new Error(`Tipo desconhecido: ${t}`)
  return { base: s as Base, depth, nullable }
}

const TS_BASE: Record<Base, string> = { int: 'number', double: 'number', bool: 'boolean', string: 'string' }
const DART_BASE: Record<Base, string> = { int: 'int', double: 'double', bool: 'bool', string: 'String' }

export function toTsType(t: NeutralType): string {
  const p = parseType(t)
  const core = TS_BASE[p.base] + '[]'.repeat(p.depth)
  return p.nullable ? `${core} | null` : core
}

function dartCore(base: Base, depth: number): string {
  let s = DART_BASE[base]
  for (let i = 0; i < depth; i++) s = `List<${s}>`
  return s
}

export function toDartType(t: NeutralType): string {
  const p = parseType(t)
  return dartCore(p.base, p.depth) + (p.nullable ? '?' : '')
}

function convertCore(base: Base, depth: number, v: string, level: number): string {
  if (depth === 0) {
    switch (base) {
      case 'int':
        return `(${v} as num).toInt()`
      case 'double':
        return `(${v} as num).toDouble()`
      case 'bool':
        return `(${v} as bool)`
      case 'string':
        return `(${v} as String)`
    }
  }
  const e = `e${level}`
  return `(${v} as List).map<${dartCore(base, depth - 1)}>((${e}) => ${convertCore(base, depth - 1, e, level + 1)}).toList()`
}

/** Expressão Dart que converte um valor `dynamic` (vindo de jsonDecode) para o tipo tipado. */
export function dartConvert(t: NeutralType, v: string): string {
  const p = parseType(t)
  const core = convertCore(p.base, p.depth, v, 0)
  return p.nullable ? `(${v} == null ? null : ${core})` : core
}

export function tsSignature(name: string, params: Param[], returns: NeutralType): string {
  const ps = params.map((p) => `${p.name}: ${toTsType(p.type)}`).join(', ')
  return `function ${name}(${ps}): ${toTsType(returns)} {\n  \n}\n`
}

export function dartSignature(name: string, params: Param[], returns: NeutralType): string {
  const ps = params.map((p) => `${toDartType(p.type)} ${p.name}`).join(', ')
  return `${toDartType(returns)} ${name}(${ps}) {\n  \n}\n`
}

const CS_BASE: Record<Base, string> = { int: 'int', double: 'double', bool: 'bool', string: 'string' }

export function toCsType(t: NeutralType): string {
  const p = parseType(t)
  return CS_BASE[p.base] + '[]'.repeat(p.depth) + (p.nullable ? '?' : '')
}

export const csMethodName = (name: string) => name.charAt(0).toUpperCase() + name.slice(1)

export function csSignature(name: string, params: Param[], returns: NeutralType): string {
  const ps = params.map((p) => `${toCsType(p.type)} ${p.name}`).join(', ')
  return `public class Solution\n{\n    public ${toCsType(returns)} ${csMethodName(name)}(${ps})\n    {\n        \n    }\n}\n`
}
