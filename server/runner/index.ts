import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { transform } from 'esbuild'
import type { Lang, Problem, RunResult, CaseResult } from '../../shared/types.ts'
import { compareResult } from './compare.ts'
import { csMethodName, dartConvert } from './signature.ts'
import { csRequest } from './cs-host.ts'
import { exec } from './exec.ts'

export interface RunRequest {
  problem: Problem
  lang: Lang
  code: string
  includeHidden: boolean
  timeoutMs?: number
}

const MARK = '\n__RESULT__'
const MISSING = '__MISSING__'

interface RawCase {
  ok: boolean
  actual?: unknown
  error?: string
  ms?: number
}

function tsHarness(userJs: string, fnName: string): string {
  return `${userJs}
;(async () => {
  const __input = await new Promise((r) => { let d = ''; process.stdin.on('data', (c) => (d += c)); process.stdin.on('end', () => r(d)) })
  if (typeof ${fnName} !== 'function') { process.stdout.write('\\n${MISSING}\\n'); return }
  const __cases = JSON.parse(__input)
  const __out = []
  for (const __args of __cases) {
    const __t = performance.now()
    try {
      const __a = await ${fnName}(...__args)
      __out.push({ ok: true, actual: __a === undefined ? null : __a, ms: performance.now() - __t })
    } catch (e) {
      __out.push({ ok: false, error: e && e.message ? e.message : String(e), ms: performance.now() - __t })
    }
  }
  process.stdout.write(${JSON.stringify(MARK)} + JSON.stringify(__out) + '\\n')
})()
`
}

function dartHarness(code: string, problem: Problem): string {
  const lines = code.split('\n')
  const imports = lines.filter((l) => /^\s*(import|export)\s+['"]/.test(l))
  const body = lines.filter((l) => !/^\s*(import|export)\s+['"]/.test(l)).join('\n')
  const args = problem.fn.params.map((p, i) => dartConvert(p.type, `__a[${i}]`)).join(', ')
  return `${imports.join('\n')}
import 'dart:convert' as __c;
import 'dart:io' as __io;

${body}

Future<void> main() async {
  final __input = await __io.stdin.transform(__c.utf8.decoder).join();
  final __cases = __c.jsonDecode(__input) as List;
  final __out = <Object?>[];
  for (final __case in __cases) {
    final __a = __case as List;
    final __sw = Stopwatch()..start();
    try {
      final __r = ${problem.fn.name}(${args});
      __out.add({'ok': true, 'actual': __r, 'ms': __sw.elapsedMicroseconds / 1000});
    } catch (e) {
      __out.add({'ok': false, 'error': e.toString(), 'ms': __sw.elapsedMicroseconds / 1000});
    }
  }
  __io.stdout.write(${JSON.stringify(MARK)} + __c.jsonEncode(__out, toEncodable: (o) => o is Set ? o.toList() : o.toString()) + '\\n');
}
`
}

function fail(status: RunResult['status'], cases: CaseResult[], stdout: string, stderr: string, ms: number): RunResult {
  return { status, cases, passed: 0, total: cases.length, stdout, stderr, ms }
}

export async function runProblem(req: RunRequest): Promise<RunResult> {
  const { problem, lang, code } = req
  const tests = problem.tests.filter((t) => req.includeHidden || !t.hidden)
  const pending: CaseResult[] = tests.map((t, index) => ({ index, input: t.input, expected: t.expected, pass: false, hidden: !!t.hidden }))
  const stdin = JSON.stringify(tests.map((t) => t.input))
  if (lang === 'cs') return runCs(req, pending, tests.map((t) => t.input))
  const dir = await mkdtemp(join(tmpdir(), 'estudos-run-'))
  try {
    let res
    if (lang === 'ts') {
      let js: string
      try {
        js = (await transform(code, { loader: 'ts', target: 'es2022' })).code
      } catch (e: any) {
        return fail('compile_error', pending, '', e.message ?? String(e), 0)
      }
      const file = join(dir, 'main.mjs')
      await writeFile(file, tsHarness(js, problem.fn.name))
      res = await exec(process.execPath, [file], { cwd: dir, stdin, timeoutMs: req.timeoutMs })
    } else {
      const file = join(dir, 'main.dart')
      await writeFile(file, dartHarness(code, problem))
      res = await exec('dart', ['run', '--no-serve-devtools', file], { cwd: dir, stdin, timeoutMs: req.timeoutMs ?? 20_000 })
    }

    const stderr = res.stderr.replaceAll(dir + '/', '')
    if (res.timedOut) {
      return fail('timeout', pending.map((c) => ({ ...c, error: 'Tempo esgotado (loop infinito ou solução lenta demais?)' })), res.stdout, stderr, res.ms)
    }
    if (res.stdout.includes(MISSING)) {
      return fail('compile_error', pending, '', `Função "${problem.fn.name}" não encontrada. Mantenha o nome e a assinatura.`, res.ms)
    }
    const at = res.stdout.lastIndexOf(MARK)
    if (at === -1) {
      const status = lang === 'dart' && res.code !== 0 && /Error:/.test(stderr) ? 'compile_error' : 'runtime_error'
      return fail(status, pending, res.stdout, stderr, res.ms)
    }
    const userOut = res.stdout.slice(0, at)
    const raw = JSON.parse(res.stdout.slice(at + MARK.length)) as RawCase[]
    const cases = pending.map((c, i) => {
      const r = raw[i]
      if (!r) return { ...c, error: 'sem resultado' }
      if (!r.ok) return { ...c, error: r.error, ms: r.ms }
      return { ...c, actual: r.actual, ms: r.ms, pass: compareResult(problem.compare, r.actual, c.expected) }
    })
    return { status: 'ok', cases, passed: cases.filter((c) => c.pass).length, total: cases.length, stdout: userOut, stderr, ms: res.ms }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

async function runCs(req: RunRequest, pending: CaseResult[], inputs: unknown[][]): Promise<RunResult> {
  const t0 = Date.now()
  const timeoutMs = req.timeoutMs ?? 10_000
  const r = await csRequest({ mode: 'run', code: req.code, method: csMethodName(req.problem.fn.name), cases: inputs }, timeoutMs)
  const ms = Date.now() - t0
  if (r.status === 'timeout') return fail('timeout', pending.map((c) => ({ ...c, error: 'Tempo esgotado (loop infinito ou solução lenta demais?)' })), '', '', ms)
  if (r.status === 'compile_error' || r.status === 'missing') return fail('compile_error', pending, '', r.stderr ?? '', ms)
  if (r.status !== 'ok') return fail('runtime_error', pending, '', r.stderr ?? 'erro no host C#', ms)
  const raw = r.cases ?? []
  const cases = pending.map((c, i) => {
    const x = raw[i]
    if (!x) return { ...c, error: 'sem resultado' }
    if (!x.ok) return { ...c, error: x.error, ms: x.ms }
    return { ...c, actual: x.actual, ms: x.ms, pass: compareResult(req.problem.compare, x.actual, c.expected) }
  })
  return { status: 'ok', cases, passed: cases.filter((c) => c.pass).length, total: cases.length, stdout: r.stdout ?? '', stderr: '', ms }
}
