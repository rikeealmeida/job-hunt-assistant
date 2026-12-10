// Visualizador em C#: a instrumentação (Roslyn) e a execução acontecem no host .NET (modo "trace").
import type { TraceResult } from '../../shared/trace.ts'
import { csRequest } from '../runner/cs-host.ts'
import { csMethodName } from '../runner/signature.ts'
import type { TraceRequest } from './index.ts'

export async function traceCs(req: TraceRequest): Promise<TraceResult> {
  const t0 = Date.now()
  const r = await csRequest({ mode: 'trace', code: req.code, method: csMethodName(req.problem.fn.name), args: req.input }, req.timeoutMs ?? 15_000)
  const ms = Date.now() - t0
  if (r.status === 'timeout') return { status: 'timeout', steps: [], truncated: false, error: 'Tempo esgotado ao gravar a execução', ms }
  if (r.status === 'error') return { status: 'runtime_error', steps: [], truncated: false, error: r.stderr ?? 'erro no host C#', ms }
  return { ...(r as unknown as TraceResult), ms }
}
