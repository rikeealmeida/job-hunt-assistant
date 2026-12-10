// Visualizador em Dart: o instrumentador (package:analyzer, app/runner-dart-trace) é compilado
// uma vez para executável nativo; o código instrumentado roda com `dart run`.
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { APP_DIR } from '../paths.ts'
import { exec } from '../runner/exec.ts'
import { dartConvert } from '../runner/signature.ts'
import { TRACE_MAX_DEPTH, TRACE_MAX_ITEMS, TRACE_MAX_STEPS, type TraceResult } from '../../shared/trace.ts'
import { parseTraceOutput, TRACE_MAX_OUT, type TraceRequest } from './index.ts'

const DIR = join(APP_DIR, 'runner-dart-trace')
const SRC = join(DIR, 'bin', 'instrument.dart')
const EXE = join(DIR, 'build', 'instrument')
let building: Promise<void> | null = null

async function ensureInstrumenter() {
  if (existsSync(EXE) && statSync(EXE).mtimeMs >= statSync(SRC).mtimeMs) return
  building ??= (async () => {
    if (!existsSync(join(DIR, '.dart_tool'))) {
      const g = await exec('dart', ['pub', 'get'], { cwd: DIR, timeoutMs: 180_000 })
      if (g.code !== 0) throw new Error(`dart pub get falhou:\n${g.stderr || g.stdout}`)
    }
    mkdirSync(join(DIR, 'build'), { recursive: true })
    const c = await exec('dart', ['compile', 'exe', SRC, '-o', EXE], { cwd: DIR, timeoutMs: 300_000 })
    if (c.code !== 0) throw new Error(`não consegui compilar o instrumentador Dart:\n${c.stderr || c.stdout}`)
  })().finally(() => { building = null })
  await building
}

const RUNTIME = `
const __max = ${TRACE_MAX_STEPS}, __items = ${TRACE_MAX_ITEMS}, __depth = ${TRACE_MAX_DEPTH};
final __steps = <Map<String, Object?>>[];
final __stack = <String>[];
class __Limit implements Exception {}
Object? __snap(Object? v, [int d = 0]) {
  if (v == null) return null;
  if (v is bool || v is String || v is int) return v;
  if (v is double) return v.isFinite ? v : {r'$t': 'text', 'text': v.toString()};
  if (v is BigInt) return {r'$t': 'text', 'text': v.toString()};
  if (v is Function) return const _Skip();
  if (d >= __depth) return {r'$t': 'text', 'text': '…'};
  if (v is Map) {
    final e = <Object?>[];
    for (final k in v.keys.take(__items)) e.add([__snap(k, d + 1), __snap(v[k], d + 1)]);
    final r = <String, Object?>{r'$t': 'map', 'entries': e};
    if (v.length > __items) r['more'] = v.length - __items;
    return r;
  }
  if (v is Set) {
    final r = <String, Object?>{r'$t': 'set', 'items': v.take(__items).map((x) => __snap(x, d + 1)).toList()};
    if (v.length > __items) r['more'] = v.length - __items;
    return r;
  }
  if (v is Iterable) {
    final l = v.toList();
    final a = l.take(__items).map((x) => __snap(x, d + 1)).toList();
    if (l.length > __items) a.add({r'$t': 'more', 'n': l.length - __items});
    return a;
  }
  if (v is StringBuffer) return v.toString();
  return {r'$t': 'obj', 'name': v.runtimeType.toString(), 'fields': {'toString': v.toString()}};
}
class _Skip { const _Skip(); }
void __t(int line, Map<String, Object? Function()> g) {
  if (__steps.length >= __max) throw __Limit();
  final vars = <String, Object?>{};
  g.forEach((k, f) { try { final s = __snap(f()); if (s is! _Skip) vars[k] = s; } catch (_) {} });
  __steps.add({'line': line, 'kind': 'line', 'stack': List.of(__stack), 'vars': vars});
}
T __r<T>(int line, T v) {
  if (__stack.isNotEmpty && __steps.length < __max) __steps.add({'line': line, 'kind': 'return', 'stack': List.of(__stack), 'vars': <String, Object?>{}, 'ret': __snap(v)});
  return v;
}
void __enter(String name) => __stack.add(name);
void __leave() { if (__stack.isNotEmpty) __stack.removeLast(); }
`

export async function traceDart(req: TraceRequest): Promise<TraceResult> {
  const t0 = Date.now()
  try {
    await ensureInstrumenter()
  } catch (e: any) {
    return { status: 'runtime_error', steps: [], truncated: false, error: String(e?.message ?? e), ms: Date.now() - t0 }
  }
  const inst = await exec(EXE, [], { stdin: req.code, timeoutMs: 20_000, maxOut: 5_000_000 })
  let parsed: { code?: string; error?: string }
  try {
    parsed = JSON.parse(inst.stdout)
  } catch {
    return { status: 'runtime_error', steps: [], truncated: false, error: inst.stderr || 'falha no instrumentador', ms: Date.now() - t0 }
  }
  if (parsed.error) return { status: 'compile_error', steps: [], truncated: false, error: parsed.error, ms: Date.now() - t0 }

  const lines = parsed.code!.split('\n')
  const isDirective = (l: string) => /^\s*(import|export)\s+['"]/.test(l)
  const imports = lines.filter(isDirective)
  // mantém as linhas no lugar (diretivas viram linhas vazias) para erros de compilação baterem
  const body = lines.map((l) => (isDirective(l) ? '' : l)).join('\n')
  const p = req.problem
  const args = p.fn.params.map((x, i) => dartConvert(x.type, `__a[${i}]`)).join(', ')
  const program = `${imports.join(' ')}import 'dart:convert' as __c; import 'dart:io' as __io;
${body}
${RUNTIME}
Future<void> main() async {
  final __a = __c.jsonDecode(await __io.stdin.transform(__c.utf8.decoder).join()) as List;
  final __out = StringBuffer();
  final res = <String, Object?>{'status': 'ok', 'truncated': false};
  try {
    final __v = ${p.fn.name}(${args});
    res['returned'] = __snap(__v);
  } on __Limit {
    res['truncated'] = true;
  } catch (e) {
    res['status'] = 'runtime_error';
    res['error'] = e.toString();
  }
  res['steps'] = __steps;
  res['stdout'] = __out.toString();
  __io.stdout.write('\\n__TRACE__' + __c.jsonEncode(res));
}
`
  const dir = await mkdtemp(join(tmpdir(), 'estudos-trace-dart-'))
  try {
    const file = join(dir, 'main.dart')
    await writeFile(file, program)
    const r = await exec('dart', ['run', '--no-serve-devtools', file], { cwd: dir, stdin: JSON.stringify(req.input), timeoutMs: req.timeoutMs ?? 25_000, maxOut: TRACE_MAX_OUT })
    if (!r.stdout.includes('__TRACE__') && /Error:/.test(r.stderr)) {
      return { status: 'compile_error', steps: [], truncated: false, error: r.stderr.replaceAll(dir + '/', '').slice(0, 3000), ms: Date.now() - t0 }
    }
    return parseTraceOutput(r, t0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
