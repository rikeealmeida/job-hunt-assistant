// Instrumentação de TypeScript para o visualizador.
// 1) node:module.stripTypeScriptTypes remove os tipos preservando posições (linhas batem com o original).
// 2) acorn faz o parse do JS; inserimos chamadas de registro antes de cada statement dentro de funções.
import { stripTypeScriptTypes } from 'node:module'
import { parse } from 'acorn'
import { TRACE_MAX_DEPTH, TRACE_MAX_ITEMS, TRACE_MAX_STEPS } from '../../shared/trace.ts'

type Node = any
interface Edit { pos: number; text: string; order: number }
interface Decl { name: string; pos: number }

const STATEMENT_LISTS = new Set(['BlockStatement', 'StaticBlock'])
const SKIP_TRACE = new Set(['FunctionDeclaration', 'EmptyStatement', 'BlockStatement', 'ClassDeclaration'])

function patternNames(p: Node, out: string[] = []): string[] {
  if (!p) return out
  switch (p.type) {
    case 'Identifier': out.push(p.name); break
    case 'ObjectPattern': for (const q of p.properties) patternNames(q.type === 'RestElement' ? q.argument : q.value, out); break
    case 'ArrayPattern': for (const q of p.elements) patternNames(q, out); break
    case 'RestElement': patternNames(p.argument, out); break
    case 'AssignmentPattern': patternNames(p.left, out); break
  }
  return out
}

export function instrumentTs(tsCode: string): { js: string } | { error: string } {
  let src: string
  try {
    src = stripTypeScriptTypes(tsCode, { mode: 'strip' })
  } catch (e: any) {
    return { error: String(e?.message ?? e) }
  }
  let ast: Node
  try {
    ast = parse(src, { ecmaVersion: 'latest', sourceType: 'script', locations: true, preserveParens: true })
  } catch (e: any) {
    return { error: `${e.message}` }
  }
  const edits: Edit[] = []
  let order = 0
  const ins = (pos: number, text: string) => edits.push({ pos, text, order: order++ })

  // pilha de escopos: cada escopo guarda declarações com posição
  const scopes: Decl[][] = []
  const declare = (names: string[], pos: number, fnScope = false) => {
    const target = fnScope ? findFnScope() : scopes[scopes.length - 1]
    for (const n of names) target?.push({ name: n, pos })
  }
  const fnScopeIdx: number[] = []
  const findFnScope = () => scopes[fnScopeIdx[fnScopeIdx.length - 1]] ?? scopes[0]
  let inFunction = 0

  function visible(at: number): string[] {
    const seen = new Set<string>()
    const out: string[] = []
    for (let i = scopes.length - 1; i >= 0; i--) {
      for (const d of scopes[i]) if (d.pos < at && !seen.has(d.name)) { seen.add(d.name); out.push(d.name) }
    }
    return out.reverse()
  }

  function traceCall(stmt: Node): string {
    const names = visible(stmt.start).filter((n) => !n.startsWith('__'))
    return `__t(${stmt.loc.start.line}, {${names.map((n) => `${JSON.stringify(n)}: () => ${n}`).join(', ')}});`
  }

  // pré-declara (hoisting) funções e var do bloco/função
  function hoist(body: Node[], fnLevel: boolean) {
    for (const s of body) {
      if (s.type === 'FunctionDeclaration' && s.id) declare([s.id.name], -1)
      if (fnLevel) collectVars(s)
    }
  }
  function collectVars(n: Node) {
    if (!n || typeof n !== 'object') return
    if (n.type === 'VariableDeclaration' && n.kind === 'var') for (const d of n.declarations) declare(patternNames(d.id), -1, true)
    if (/Function/.test(n.type)) return
    for (const k of Object.keys(n)) {
      const v = n[k]
      if (k === 'loc') continue
      if (Array.isArray(v)) v.forEach(collectVars)
      else if (v && typeof v.type === 'string') collectVars(v)
    }
  }

  function statementList(list: Node[]) {
    for (const s of list) {
      if (inFunction && !SKIP_TRACE.has(s.type)) ins(s.start, traceCall(s))
      visit(s)
      if (s.type === 'VariableDeclaration' && s.kind !== 'var') for (const d of s.declarations) declare(patternNames(d.id), s.start)
      if (s.type === 'ClassDeclaration' && s.id) declare([s.id.name], s.start)
    }
  }

  /** corpo único (if/for/while sem chaves): vira bloco */
  function single(s: Node, parentLine?: number) {
    if (!s) return
    if (s.type === 'BlockStatement') return visit(s)
    if (inFunction && !SKIP_TRACE.has(s.type) && s.loc.start.line !== parentLine) {
      ins(s.start, `{ ${traceCall(s)} `)
      visit(s)
      ins(s.end, ' }')
    } else visit(s)
  }

  function fn(n: Node, name: string) {
    scopes.push([])
    fnScopeIdx.push(scopes.length - 1)
    inFunction++
    const params = n.params.flatMap((p: Node) => patternNames(p))
    declare(params, -1)
    if (n.body.type === 'BlockStatement') {
      const argsObj = `{${params.map((p: string) => `${JSON.stringify(p)}: () => ${p}`).join(', ')}}`
      ins(n.body.start + 1, ` __enter(${JSON.stringify(name)}); try {`)
      hoist(n.body.body, true)
      scopes.push([])
      statementList(n.body.body)
      scopes.pop()
      ins(n.body.end - 1, `} finally { __leave() } `)
      void argsObj
    } else {
      // arrow com expressão (ex.: comparadores de sort): não instrumenta, evita ruído
      const saved = inFunction
      inFunction = 0
      visit(n.body)
      inFunction = saved
    }
    inFunction--
    fnScopeIdx.pop()
    scopes.pop()
  }

  function visit(n: Node): void {
    if (!n || typeof n !== 'object') return
    switch (n.type) {
      case 'Program':
        scopes.push([])
        fnScopeIdx.push(0)
        hoist(n.body, true)
        statementList(n.body)
        return
      case 'FunctionDeclaration':
        return fn(n, n.id?.name ?? 'anon')
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        return fn(n, n.id?.name ?? (n as any).__name ?? 'λ')
      case 'VariableDeclarator':
        if (n.init && /Function/.test(n.init.type) && n.id.type === 'Identifier') n.init.__name = n.id.name
        visit(n.init)
        return
      case 'MethodDefinition':
      case 'PropertyDefinition':
        if (n.value && /Function/.test(n.value.type)) n.value.__name = n.key?.name ?? 'method'
        visit(n.value)
        return
      case 'BlockStatement':
        scopes.push([])
        hoist(n.body, false)
        statementList(n.body)
        scopes.pop()
        return
      case 'ReturnStatement':
        if (inFunction && n.argument) {
          ins(n.argument.start, `__r(${n.loc.start.line}, (`)
          visit(n.argument)
          ins(n.argument.end, '))')
        } else visit(n.argument)
        return
      case 'IfStatement':
        visit(n.test)
        single(n.consequent, n.loc.start.line)
        single(n.alternate, n.alternate?.type === 'IfStatement' ? undefined : n.alternate?.loc.start.line)
        return
      case 'ForStatement':
      case 'ForInStatement':
      case 'ForOfStatement': {
        scopes.push([])
        const init = n.init ?? n.left
        visit(init)
        if (init?.type === 'VariableDeclaration') for (const d of init.declarations) declare(patternNames(d.id), -1)
        visit(n.test); visit(n.update); visit(n.right)
        single(n.body, n.loc.start.line)
        scopes.pop()
        return
      }
      case 'WhileStatement':
      case 'DoWhileStatement':
        visit(n.test)
        single(n.body, n.loc.start.line)
        return
      case 'CatchClause':
        scopes.push([])
        declare(patternNames(n.param), -1)
        visit(n.body)
        scopes.pop()
        return
      case 'SwitchCase':
        visit(n.test)
        statementList(n.consequent)
        return
      case 'LabeledStatement':
        single(n.body)
        return
    }
    for (const k of Object.keys(n)) {
      if (k === 'loc' || k === '__name') continue
      const v = n[k]
      if (Array.isArray(v)) v.forEach((x) => x && typeof x.type === 'string' && visit(x))
      else if (v && typeof v.type === 'string') visit(v)
    }
  }

  visit(ast)
  // aplica do fim para o começo; na mesma posição, a inserção mais antiga fica mais à esquerda
  edits.sort((a, b) => b.pos - a.pos || b.order - a.order)
  let out = src
  for (const e of edits) out = out.slice(0, e.pos) + e.text + out.slice(e.pos)
  return { js: out }
}

/** Runtime injetado no programa instrumentado. */
export const TS_RUNTIME = `
const __MAX = ${TRACE_MAX_STEPS}, __ITEMS = ${TRACE_MAX_ITEMS}, __DEPTH = ${TRACE_MAX_DEPTH};
const __steps = []; const __stack = [];
class __Limit extends Error {}
function __snap(v, d = 0) {
  if (v === null) return null;
  if (v === undefined) return { $t: 'undef' };
  const t = typeof v;
  if (t === 'number') return Number.isFinite(v) ? v : { $t: 'text', text: String(v) };
  if (t === 'string' || t === 'boolean') return v;
  if (t === 'bigint') return { $t: 'text', text: v.toString() + 'n' };
  if (t === 'function') return undefined;
  if (d >= __DEPTH) return { $t: 'text', text: '…' };
  if (Array.isArray(v)) { const a = v.slice(0, __ITEMS).map((x) => __snap(x, d + 1)); if (v.length > __ITEMS) a.push({ $t: 'more', n: v.length - __ITEMS }); return a; }
  if (v instanceof Map) { const e = []; let i = 0; for (const [k, x] of v) { if (i++ >= __ITEMS) break; e.push([__snap(k, d + 1), __snap(x, d + 1)]); } const r = { $t: 'map', entries: e }; if (v.size > __ITEMS) r.more = v.size - __ITEMS; return r; }
  if (v instanceof Set) { const e = []; let i = 0; for (const x of v) { if (i++ >= __ITEMS) break; e.push(__snap(x, d + 1)); } const r = { $t: 'set', items: e }; if (v.size > __ITEMS) r.more = v.size - __ITEMS; return r; }
  const f = {}; let i = 0;
  for (const k of Object.keys(v)) { if (i++ >= 30) break; const s = __snap(v[k], d + 1); if (s !== undefined) f[k] = s; }
  return { $t: 'obj', name: v.constructor && v.constructor !== Object ? v.constructor.name : '', fields: f };
}
function __vars(g) { const o = {}; for (const k in g) { try { const s = __snap(g[k]()); if (s !== undefined) o[k] = s; } catch {} } return o; }
function __push(step) { if (__steps.length >= __MAX) throw new __Limit(); __steps.push(step); }
function __t(line, g) { __push({ line, kind: 'line', stack: __stack.slice(), vars: __vars(g) }); }
function __r(line, v) { if (__stack.length && __steps.length < __MAX) __steps.push({ line, kind: 'return', stack: __stack.slice(), vars: {}, ret: __snap(v) }); return v; }
function __enter(name) { __stack.push(name); }
function __leave() { __stack.pop(); }
`
