// Visualizador de execução: grava os passos de uma execução num caso de teste.
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Lang, Problem } from '../../shared/types.ts'
import type { TraceResult } from '../../shared/trace.ts'
import { exec } from '../runner/exec.ts'
import { instrumentTs, TS_RUNTIME } from './ts.ts'
import { traceCs } from './cs.ts'
import { traceDart } from './dart.ts'

export interface TraceRequest { problem: Problem; lang: Lang; code: string; input: unknown[]; timeoutMs?: number }

const MARK = '\n__TRACE__'
export const TRACE_MAX_OUT = 40_000_000

export async function traceProblem(req: TraceRequest): Promise<TraceResult> {
  if (req.lang === 'cs') return traceCs(req)
  if (req.lang === 'dart') return traceDart(req)
  return traceTs(req)
}

async function traceTs(req: TraceRequest): Promise<TraceResult> {
  const t0 = Date.now()
  const inst = instrumentTs(req.code)
  if ('error' in inst) return { status: 'compile_error', steps: [], truncated: false, error: inst.error, ms: 0 }
  const fn = req.problem.fn.name
  const program = `${TS_RUNTIME}
${inst.js}
;(() => {
  const __out = []; const __log = console.log;
  console.log = (...a) => __out.push(a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' '));
  const __input = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
  const res = { status: 'ok', truncated: false };
  try {
    if (typeof ${fn} !== 'function') throw new Error('Função "${fn}" não encontrada');
    res.returned = __snap(${fn}(...__input));
  } catch (e) {
    if (e instanceof __Limit) res.truncated = true;
    else { res.status = 'runtime_error'; res.error = e && e.message ? e.message : String(e); }
  }
  res.steps = __steps; res.stdout = __out.join('\\n');
  process.stdout.write(${JSON.stringify(MARK)} + JSON.stringify(res));
})();
`
  const dir = await mkdtemp(join(tmpdir(), 'estudos-trace-'))
  try {
    const file = join(dir, 'main.cjs')
    await writeFile(file, program)
    const r = await exec(process.execPath, [file], { cwd: dir, stdin: JSON.stringify(req.input), timeoutMs: req.timeoutMs ?? 10_000, maxOut: TRACE_MAX_OUT })
    return parseTraceOutput(r, t0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

export function parseTraceOutput(r: { stdout: string; stderr: string; timedOut: boolean }, t0: number): TraceResult {
  const ms = Date.now() - t0
  if (r.timedOut) return { status: 'timeout', steps: [], truncated: false, error: 'Tempo esgotado ao gravar a execução', ms }
  const at = r.stdout.lastIndexOf(MARK)
  if (at === -1) return { status: 'runtime_error', steps: [], truncated: false, error: (r.stderr || r.stdout).slice(0, 2000), ms }
  const res = JSON.parse(r.stdout.slice(at + MARK.length))
  return { ...res, ms }
}
