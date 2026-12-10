// Player do visualizador de execução: passo a passo, variáveis, ponteiros sobre arrays, pilha de chamadas.
import { useEffect, useMemo, useState } from 'react'
import type { Snap, TraceResult, TraceStep } from '../../shared/trace.ts'

const POINTER = /^(i|j|k|l|r|lo|hi|mid|left|right|start|end|slow|fast|p|q|head|tail|idx|index|pos|ptr)$/i
const isObj = (v: Snap | undefined): v is Exclude<Snap, null | boolean | number | string | Snap[]> => !!v && typeof v === 'object' && !Array.isArray(v)
const isPrim = (v: Snap) => v === null || ['number', 'string', 'boolean'].includes(typeof v)
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

function text(v: Snap): string {
  if (v === null) return 'null'
  if (typeof v === 'string') return JSON.stringify(v)
  if (typeof v !== 'object') return String(v)
  if (Array.isArray(v)) return `[${v.map(text).join(', ')}]`
  switch (v.$t) {
    case 'map': return `{${v.entries.map(([k, x]) => `${text(k)}: ${text(x)}`).join(', ')}${v.more ? `, +${v.more}` : ''}}`
    case 'set': return `{${v.items.map(text).join(', ')}${v.more ? `, +${v.more}` : ''}}`
    case 'obj': return `${v.name}(${Object.entries(v.fields).map(([k, x]) => (k === 'toString' ? String(x) : `${k}: ${text(x)}`)).join(', ')})`
    case 'more': return `+${v.n}`
    case 'undef': return 'undefined'
    case 'text': return v.text
  }
}

function Cells({ items, pointers, prev }: { items: Snap[]; pointers: Record<number, string[]>; prev?: Snap[] }) {
  return (
    <div className="cells">
      {items.map((x, i) => (
        <div key={i} className="cell-col">
          <div className="ptrs">{(pointers[i] ?? []).map((p) => <span key={p}>{p}↓</span>)}</div>
          <div className={`cell ${prev && !same(prev[i], x) ? 'chg' : ''} ${pointers[i] ? 'pt' : ''}`}>{isObj(x) && x.$t === 'more' ? `+${x.n}` : text(x).replace(/^"(.*)"$/, '$1')}</div>
          <div className="idx">{i}</div>
        </div>
      ))}
    </div>
  )
}

function Value({ name, v, prev, pointers }: { name: string; v: Snap; prev: Snap | undefined; pointers: Record<string, Record<number, string[]>> }) {
  const changed = prev !== undefined && !same(prev, v)
  const isNew = prev === undefined
  if (Array.isArray(v) && v.length && v.every(Array.isArray) && v.length <= 30) {
    return (
      <div className={`var ${changed ? 'chg' : ''}`}><div className="vn">{name}</div>
        <table className="grid-snap"><tbody>{(v as Snap[][]).map((row, r) => (
          <tr key={r}>{row.map((x, c) => <td key={c} className={Array.isArray(prev) && !same((prev as Snap[][])[r]?.[c], x) ? 'chg' : ''}>{text(x).replace(/^"(.*)"$/, '$1')}</td>)}</tr>
        ))}</tbody></table>
      </div>
    )
  }
  if (Array.isArray(v) && v.every((x) => isPrim(x) || (isObj(x) && x.$t === 'more'))) {
    return <div className={`var ${changed ? 'chg' : ''}`}><div className="vn">{name} <span className="dim">len {v.length}</span></div><Cells items={v} pointers={pointers[name] ?? {}} prev={Array.isArray(prev) ? prev : undefined} /></div>
  }
  if (typeof v === 'string' && v.length <= 40 && pointers[name]) {
    return <div className={`var ${changed ? 'chg' : ''}`}><div className="vn">{name}</div><Cells items={[...v]} pointers={pointers[name]} prev={typeof prev === 'string' ? [...prev] : undefined} /></div>
  }
  if (isObj(v) && v.$t === 'map') {
    const pm = new Map(isObj(prev) && prev.$t === 'map' ? prev.entries.map(([k, x]) => [JSON.stringify(k), x]) : [])
    return (
      <div className={`var ${changed ? 'chg' : ''}`}><div className="vn">{name} <span className="dim">map · {v.entries.length + (v.more ?? 0)}</span></div>
        <table className="map-snap"><tbody>{v.entries.map(([k, x], i) => {
          const pk = JSON.stringify(k)
          return <tr key={i} className={!pm.has(pk) || !same(pm.get(pk), x) ? 'chg' : ''}><td>{text(k)}</td><td>→</td><td>{text(x)}</td></tr>
        })}</tbody></table>
        {v.more ? <div className="dim">+{v.more} entradas</div> : null}
      </div>
    )
  }
  if (isObj(v) && v.$t === 'set') {
    const ps = new Set(isObj(prev) && prev.$t === 'set' ? prev.items.map((x) => JSON.stringify(x)) : [])
    return <div className={`var ${changed ? 'chg' : ''}`}><div className="vn">{name} <span className="dim">set · {v.items.length + (v.more ?? 0)}</span></div><div className="set-snap">{v.items.map((x, i) => <span key={i} className={ps.has(JSON.stringify(x)) ? '' : 'chg'}>{text(x)}</span>)}</div></div>
  }
  return <div className={`var inline ${changed ? 'chg' : ''} ${isNew ? 'new' : ''}`}><span className="vn">{name}</span> = <span className="mono">{text(v)}</span></div>
}

/** ponteiros: variáveis inteiras com nome de ponteiro que caem dentro de um array/string visível */
function pointerMap(vars: Record<string, Snap>) {
  const seqs = Object.entries(vars).filter(([, v]) => (Array.isArray(v) && v.every(isPrim)) || (typeof v === 'string' && v.length <= 40)) as [string, Snap[] | string][]
  const out: Record<string, Record<number, string[]>> = {}
  for (const [n, v] of Object.entries(vars)) {
    if (typeof v !== 'number' || !Number.isInteger(v) || !POINTER.test(n)) continue
    const target = seqs.find(([, s]) => v >= 0 && v < s.length)
    if (!target) continue
    ;((out[target[0]] ??= {})[v] ??= []).push(n)
  }
  return out
}

export function TracePlayer({ trace, onLine, onClose, cases, caseIndex, onCase }: {
  trace: TraceResult & { input?: unknown[]; expected?: unknown; paramNames?: string[] }
  onLine: (line?: number) => void
  onClose: () => void
  cases: number
  caseIndex: number
  onCase: (i: number) => void
}) {
  const steps = trace.steps
  const [i, setI] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(400)
  const step: TraceStep | undefined = steps[i]
  const prevVars = useMemo(() => {
    // valores anteriores do mesmo frame (mesma profundidade de pilha)
    for (let k = i - 1; k >= 0; k--) if (steps[k].kind === 'line' && steps[k].stack.length === step?.stack.length) return steps[k].vars
    return {}
  }, [i, steps])

  useEffect(() => { setI(0); setPlaying(false) }, [trace])
  useEffect(() => { onLine(step?.line) }, [step])
  useEffect(() => () => onLine(undefined), [])
  useEffect(() => {
    if (!playing) return
    if (i >= steps.length - 1) { setPlaying(false); return }
    const t = setTimeout(() => setI((x) => Math.min(steps.length - 1, x + 1)), speed)
    return () => clearTimeout(t)
  }, [playing, i, speed, steps.length])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('.monaco-editor, input, textarea')) return
      if (e.key === 'ArrowRight') { setI((x) => Math.min(steps.length - 1, x + 1)); e.preventDefault() }
      if (e.key === 'ArrowLeft') { setI((x) => Math.max(0, x - 1)); e.preventDefault() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [steps.length])

  const ok = trace.status === 'ok' && !trace.truncated && same(trace.returned, trace.expected)
  const pointers = step ? pointerMap(step.vars) : {}

  return (
    <div className="trace">
      <div className="row trace-bar">
        <b style={{ color: 'var(--bright)' }}>▶ execução</b>
        <select value={caseIndex} onChange={(e) => onCase(Number(e.target.value))} style={{ width: 'auto', padding: '2px 6px', fontSize: 12 }}>
          {Array.from({ length: cases }, (_, k) => <option key={k} value={k}>caso {k + 1}</option>)}
        </select>
        <button className="btn sm" onClick={() => setI(0)} title="início">⏮</button>
        <button className="btn sm" onClick={() => setI((x) => Math.max(0, x - 1))} title="← passo anterior">◀</button>
        <button className="btn sm" onClick={() => setPlaying((p) => !p)}>{playing ? '❚❚' : '▶'}</button>
        <button className="btn sm" onClick={() => setI((x) => Math.min(steps.length - 1, x + 1))} title="→ próximo passo">▶|</button>
        <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} style={{ width: 'auto', padding: '2px 6px', fontSize: 12 }}>
          <option value={800}>0,5×</option><option value={400}>1×</option><option value={150}>2×</option><option value={50}>4×</option>
        </select>
        <span className="mono muted" style={{ fontSize: 12 }}>{steps.length ? `${i + 1}/${steps.length}` : '0'}</span>
        <span className="sp" />
        <span className="mono dim" style={{ fontSize: 11 }}>{trace.ms} ms</span>
        <button className="btn ghost sm" onClick={onClose}>fechar</button>
      </div>
      {steps.length > 1 && <input type="range" min={0} max={steps.length - 1} value={i} onChange={(e) => setI(Number(e.target.value))} className="trace-range" />}
      {trace.truncated && <div className="amber" style={{ fontSize: 12 }}>Execução longa: mostrando os primeiros {steps.length} passos.</div>}
      {trace.status === 'compile_error' && <pre className="red">{trace.error}</pre>}
      {trace.status === 'timeout' && <div className="red">{trace.error}</div>}
      {step && (
        <div className="trace-body">
          <div className="stack">{step.stack.map((f, k) => <span key={k} className={k === step.stack.length - 1 ? 'cur' : ''}>{f}</span>)}<span className="dim">linha {step.line}</span></div>
          {step.kind === 'return'
            ? <div className="ret">↩ <b>{step.stack.at(-1)}</b> retorna <span className="mono">{text(step.ret ?? null)}</span></div>
            : <div className="vars">{Object.entries(step.vars).map(([n, v]) => <Value key={n} name={n} v={v} prev={prevVars[n]} pointers={pointers} />)}</div>}
        </div>
      )}
      {(i === steps.length - 1 || !steps.length) && trace.status !== 'compile_error' && (
        <div className={`trace-end ${ok ? 'green' : 'red'}`}>
          {trace.status === 'runtime_error' ? <>✘ erro: {trace.error}</> : trace.truncated ? <>⏸ gravação cortada antes do fim</> : <>{ok ? '✔' : '✘'} retornou <span className="mono">{text((trace.returned ?? null) as Snap)}</span> · esperado <span className="mono">{JSON.stringify(trace.expected)}</span></>}
        </div>
      )}
      {trace.stdout ? <pre style={{ maxHeight: 80 }}><span className="muted">stdout:</span>{'\n'}{trace.stdout}</pre> : null}
    </div>
  )
}
