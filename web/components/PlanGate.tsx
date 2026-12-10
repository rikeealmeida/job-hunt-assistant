// Roteiro "planeje antes de codar": 3 perguntas + padrão + Big O. Bloqueia o editor até haver um plano.
import { useState } from 'react'
import { api, gained } from '../api.ts'
import { useFetch } from './ui.tsx'

type Q = 'input' | 'ask' | 'complexity' | 'pattern'
interface Options { input: Record<string, string>; ask: Record<string, string>; complexity: string[]; patterns: Record<string, string> }

function Chips({ options, value, onPick, bad }: { options: [string, string][]; value?: string; onPick: (v: string) => void; bad?: boolean }) {
  return (
    <div className={`chips ${bad ? 'bad' : ''}`}>
      {options.map(([k, label]) => (
        <button type="button" key={k} className={value === k ? 'on' : ''} onClick={() => onPick(k)}>{label}</button>
      ))}
    </div>
  )
}

export function PlanGate({ problem, onDone }: { problem: any; onDone: (problem: any, comment: string) => void }) {
  const opts = useFetch<Options>('/plan-options')
  const [a, setA] = useState<Record<string, string>>(() => problem.attempt.planAnswers ?? {})
  const [wrong, setWrong] = useState<{ q: Q; nudge: string }[]>([])
  const [busy, setBusy] = useState(false)
  const set = (k: string) => (v: string) => { setA((x) => ({ ...x, [k]: v })); setWrong((w) => w.filter((x) => x.q !== k)) }
  const bad = (q: Q) => wrong.some((w) => w.q === q)
  const ready = a.input && a.ask && a.complexity && a.pattern

  async function send(force: boolean) {
    setBusy(true)
    try {
      const r = await api(`/problems/${problem.id}/plan`, { body: { answers: a, force } })
      if (r.correct || force) {
        if (r.xp) gained(r.xp, 'plano no alvo')
        else if (!r.correct) gained(0, 'plano registrado (fora do gabarito)')
        onDone(r.problem, r.comment)
      } else setWrong(r.wrong)
    } finally { setBusy(false) }
  }
  async function skip() {
    const r = await api(`/problems/${problem.id}/plan/skip`, { body: {} })
    if (r.ok) onDone(r.problem, '')
  }

  if (!opts.data) return <div className="plan-gate"><div className="muted">carregando…</div></div>
  const O = opts.data
  const nudge = (q: Q) => wrong.find((w) => w.q === q)?.nudge

  return (
    <div className="plan-gate">
      <div className="plan-card">
        <div className="row" style={{ marginBottom: 4 }}>
          <h2 style={{ margin: 0 }}>Planeje antes de codar</h2>
          <span className="sp" />
          {problem.attempt.isRedo && <span className="pill a">refazer · roteiro obrigatório</span>}
        </div>
        <div className="muted" style={{ fontSize: 13, marginBottom: 14 }}>A estrutura de dados é o <b>resultado</b> dessas perguntas, não o ponto de partida.</div>

        <div className="plan-q">
          <div className="label">1 · O que você recebe?</div>
          <Chips options={Object.entries(O.input)} value={a.input} onPick={set('input')} bad={bad('input')} />
          <input className="note" placeholder="algo especial na entrada? (opcional)" value={a.inputNote ?? ''} onChange={(e) => setA({ ...a, inputNote: e.target.value })} />
          {nudge('input') && <div className="nudge">🤔 {nudge('input')}</div>}
        </div>

        <div className="plan-q">
          <div className="label">2 · O que pedem?</div>
          <Chips options={Object.entries(O.ask)} value={a.ask} onPick={set('ask')} bad={bad('ask')} />
          <input className="note" placeholder="em uma frase, o que a resposta precisa ser? (opcional)" value={a.askNote ?? ''} onChange={(e) => setA({ ...a, askNote: e.target.value })} />
          {nudge('ask') && <div className="nudge">🤔 {nudge('ask')}</div>}
        </div>

        <div className="plan-q">
          <div className="label">3 · Quanto vale n → que complexidade cabe?</div>
          {problem.constraints?.length > 0 && <div className="constraints mono">{problem.constraints.join('  ·  ')}</div>}
          <Chips options={O.complexity.map((c) => [c, c])} value={a.complexity} onPick={set('complexity')} bad={bad('complexity')} />
          {nudge('complexity') && <div className="nudge">🤔 {nudge('complexity')}</div>}
        </div>

        <div className="plan-q">
          <div className="label">→ Então, qual padrão?</div>
          <Chips options={Object.entries(O.patterns).map(([k, t]) => [k, t.replace(/ \(.*\)/, '').replace(/:.*/, '').replace(/ \/ .*/, '')])} value={a.pattern} onPick={set('pattern')} bad={bad('pattern')} />
          {nudge('pattern') && <div className="nudge">🤔 {nudge('pattern')}</div>}
          <input className="note" placeholder="Big O esperado, in English (ex.: O(n) time, O(n) space)" value={a.bigO ?? ''} onChange={(e) => setA({ ...a, bigO: e.target.value })} style={{ marginTop: 10 }} />
        </div>

        <div className="row" style={{ marginTop: 16 }}>
          <button className="btn primary" disabled={!ready || busy} onClick={() => send(false)}>{wrong.length ? 'Conferir de novo' : 'Confirmar plano'}</button>
          {wrong.length > 0 && <button className="btn ghost" disabled={busy} onClick={() => send(true)}>seguir mesmo assim</button>}
          <span className="sp" />
          {problem.attempt.canSkip && !wrong.length && <button className="btn ghost sm" onClick={skip}>pular, já sei</button>}
        </div>
        {wrong.length > 0 && <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>Releia o enunciado e ajuste. O primeiro envio é o que conta para o domínio, mas acertar agora ainda te ensina.</div>}
      </div>
    </div>
  )
}

export function PlanStrip({ answers, options, onEdit }: { answers: any; options?: Options; onEdit?: () => void }) {
  if (!answers) return null
  const lbl = (m: Record<string, string> | undefined, k: string) => m?.[k] ?? k
  return (
    <div className="plan-strip">
      <span className="dim">plano</span>
      <span>{lbl(options?.input, answers.input)}</span><span className="dim">→</span>
      <span>{lbl(options?.ask, answers.ask)}</span><span className="dim">→</span>
      <span className="mono">{answers.complexity}</span><span className="dim">→</span>
      <b>{answers.pattern}</b>
      {answers.bigO && <span className="mono dim">· {answers.bigO}</span>}
      <span className="sp" />
      {onEdit && <button className="btn ghost sm" onClick={onEdit}>editar</button>}
    </div>
  )
}
