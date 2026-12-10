// Simulado completo (Leva 2): comportamental falado → coding com entrevistador → mini System Design → relatório.
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, gained, put } from '../api.ts'
import { ClaudeAction, Loading, Markdown, useFetch } from '../components/ui.tsx'
import { CodeEditor } from '../components/CodeEditor.tsx'
import { MetricsLine, SpeechBox, SpeechUnsupported, uploadAudio, useSpeech, type SpeechResult } from '../components/Speech.tsx'

const STAGES = [
  { id: 'behavioral', label: 'Comportamental', min: 15, desc: '2 perguntas, respondidas falando' },
  { id: 'coding', label: 'Coding', min: 40, desc: '1 problema médio com o entrevistador; você fala, o código é digitado' },
  { id: 'design', label: 'Mini System Design', min: 15, desc: '1 pergunta de design, falada em 3 blocos' },
] as const
const DECISION_CLASS: Record<string, string> = { Hire: 'green', 'Lean hire': 'green', 'Lean no hire': 'amber', 'No hire': 'red' }

export function MockList() {
  const list = useFetch<any[]>('/mocks')
  const nav = useNavigate()
  const [stages, setStages] = useState<string[]>(['behavioral'])
  if (!list.data) return <Loading error={list.error} />
  const total = STAGES.filter((s) => stages.includes(s.id)).reduce((a, s) => a + s.min, 0)
  async function start() {
    const r = await api('/mocks', { body: { stages } })
    nav(`/simulado/${r.id}`)
  }
  return (
    <div className="page">
      <div className="hdr"><div><h1>Simulado</h1><div className="muted" style={{ marginTop: 4 }}>Entrevista em inglês do começo ao fim. As perguntas aparecem escritas e você responde falando. No fim sai um relatório com notas e decisão.</div></div></div>
      <SpeechUnsupported />
      <div className="box">
        <h2 className="t">Novo simulado</h2>
        {STAGES.map((s) => (
          <label key={s.id} className="stage-pick">
            <input type="checkbox" checked={stages.includes(s.id)} onChange={(e) => setStages(e.target.checked ? [...stages, s.id] : stages.filter((x) => x !== s.id))} />
            <b>{s.label}</b> <span className="mono dim">~{s.min} min</span> <span className="muted">· {s.desc}</span>
          </label>
        ))}
        <div className="muted" style={{ fontSize: 12.5, margin: '8px 0 12px' }}>Primeira vez? Comece só pela comportamental: é a etapa mais tranquila para quem nunca fez entrevista em inglês.</div>
        <button className="btn primary" disabled={!stages.length} onClick={start}>Começar · ~{total} min</button>
      </div>
      <div className="box" style={{ padding: 0 }}>
        <table className="t">
          <thead><tr><th>Data</th><th>Etapas</th><th>Decisão</th><th></th></tr></thead>
          <tbody>
            {list.data.map((m) => (
              <tr key={m.id}>
                <td className="mono" style={{ fontSize: 12 }}>{m.started_at.slice(0, 16)}</td>
                <td style={{ fontSize: 12.5 }}>{m.stages.map((s: string) => STAGES.find((x) => x.id === s)?.label).join(' · ')}</td>
                <td className={DECISION_CLASS[m.decision] ?? 'dim'}>{m.decision ?? (m.finished_at ? '—' : 'em andamento')}</td>
                <td><Link to={`/simulado/${m.id}`}>{m.finished_at ? 'ver relatório' : 'continuar'} →</Link></td>
              </tr>
            ))}
            {!list.data.length && <tr><td colSpan={4} className="muted">Nenhum simulado ainda.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default function MockRun() {
  const { id } = useParams()
  const m = useFetch<any>(`/mocks/${id}`)
  if (!m.data) return <Loading error={m.error} />
  const d = m.data
  const stages: string[] = d.data.stages
  const current = d.finished_at ? 'report' : (d.data.current ?? stages[0])
  const goto = async (st: string) => { await api(`/mocks/${id}/stage`, { body: { current: st } }); m.reload() }
  const nextOf = (st: string) => stages[stages.indexOf(st) + 1] ?? 'report'
  return (
    <div className="page">
      <div className="hdr">
        <Link to="/simulado" className="muted">← simulados</Link>
        <h1 style={{ margin: 0 }}>Simulado #{d.id}</h1>
        <div className="stepper">
          {[...stages, 'report'].map((s) => <span key={s} className={s === current ? 'on' : [...stages, 'report'].indexOf(s) < [...stages, 'report'].indexOf(current) ? 'done' : ''}>{s === 'report' ? 'Relatório' : STAGES.find((x) => x.id === s)?.label}</span>)}
        </div>
      </div>
      <SpeechUnsupported />
      {current === 'behavioral' && <BehavioralStage mock={d} reload={m.reload} next={() => goto(nextOf('behavioral'))} />}
      {current === 'coding' && <CodingStage mock={d} next={() => goto(nextOf('coding'))} />}
      {current === 'design' && <DesignStage mock={d} reload={m.reload} next={() => goto(nextOf('design'))} />}
      {current === 'report' && <Report mock={d} reload={m.reload} />}
    </div>
  )
}

function SpokenAnswer({ prompt, answer, save, maxSeconds, label }: { prompt: string; answer: any; save: (r: SpeechResult) => Promise<void>; maxSeconds: number; label?: string }) {
  const speech = useSpeech()
  const [shownAt, setShownAt] = useState(Date.now())
  const [redo, setRedo] = useState(false)
  useEffect(() => { setShownAt(Date.now()); setRedo(false) }, [prompt])
  return (
    <div>
      <h2 style={{ fontSize: 19, margin: '6px 0 14px', color: 'var(--bright)' }}>{prompt}</h2>
      {answer && !redo ? (
        <div>
          <div className="live">{answer.transcript || <span className="dim">(nada reconhecido)</span>}</div>
          <MetricsLine m={{ latencyMs: answer.latency_ms, wpm: answer.wpm, longPauses: answer.long_pauses, words: answer.words }} />
          <button className="btn ghost sm" style={{ marginTop: 6 }} onClick={() => { setRedo(true); setShownAt(Date.now()) }}>responder de novo</button>
        </div>
      ) : (
        <SpeechBox speech={speech} startedAt={shownAt} maxSeconds={maxSeconds} restart={false} label={label} onDone={async (r) => { await save(r); setRedo(false) }} />
      )}
    </div>
  )
}

function BehavioralStage({ mock, reload, next }: { mock: any; reload: () => void; next: () => void }) {
  const [i, setI] = useState(0)
  const qs = mock.behavioral as any[]
  const q = qs[i]
  async function save(r: SpeechResult) {
    const out = await api(`/mocks/${mock.id}/behavioral/${q.id}`, { body: { transcript: r.transcript, marks: r.marks } })
    await uploadAudio(out.id, r.audio)
    reload()
  }
  return (
    <div className="box">
      <div className="row"><span className="label" style={{ margin: 0 }}>Pergunta {i + 1} de {qs.length}</span><span className="sp" /><span className="muted" style={{ fontSize: 12.5 }}>até 2 min por resposta · use STAR</span></div>
      <SpokenAnswer prompt={q.question} answer={q.answer} save={save} maxSeconds={120} label="Responder" />
      <div className="row" style={{ marginTop: 16 }}>
        {i > 0 && <button className="btn ghost" onClick={() => setI(i - 1)}>← anterior</button>}
        <span className="sp" />
        {i + 1 < qs.length ? <button className="btn primary" disabled={!q.answer} onClick={() => setI(i + 1)}>Próxima pergunta →</button>
          : <button className="btn primary" disabled={!qs.every((x) => x.answer)} onClick={next}>Terminar etapa →</button>}
      </div>
    </div>
  )
}

function CodingStage({ mock, next }: { mock: any; next: () => void }) {
  const p = mock.problem
  const co = mock.data.coding
  const [lang, setLang] = useState<string>(co.lang ?? 'ts')
  const [code, setCode] = useState<string>(co.code || p.starter[co.lang ?? 'ts'])
  const [chat, setChat] = useState<any[]>(co.chat ?? [])
  const [draft, setDraft] = useState('')
  const [spoken, setSpoken] = useState<SpeechResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [run, setRun] = useState<any>()
  const [elapsed, setElapsed] = useState<number>(co.elapsedSec ?? 0)
  const speech = useSpeech({ record: false })
  const saveT = useRef<any>(undefined)
  const lastClaudeAt = useRef(Date.now())
  const chatEnd = useRef<HTMLDivElement>(null)

  useEffect(() => { const t = setInterval(() => setElapsed((x) => x + 1), 1000); return () => clearInterval(t) }, [])
  useEffect(() => { chatEnd.current?.scrollIntoView({ block: 'end' }) }, [chat.length, busy])
  const started = useRef(false)
  useEffect(() => { if (!chat.length && !started.current) { started.current = true; send(true) } }, [])
  useEffect(() => { clearTimeout(saveT.current); saveT.current = setTimeout(() => put(`/mocks/${mock.id}/code`, { code, lang, elapsedSec: elapsed }), 1500) }, [code, lang])

  async function send(first = false) {
    setBusy(true)
    try {
      const body: any = { text: first ? '' : draft, code, model: 'opus' }
      if (spoken && !first) { body.transcript = spoken.transcript; body.marks = spoken.marks }
      const r = await api(`/mocks/${mock.id}/chat`, { body })
      if (!r.ok) gained(0, `Claude: ${String(r.text).slice(0, 200)}`)
      else { setChat(r.chat); setDraft(''); setSpoken(null); lastClaudeAt.current = Date.now() }
    } finally { setBusy(false) }
  }
  async function doRun() {
    const r = await api(`/mocks/${mock.id}/run`, { body: { code, lang } })
    setRun(r.result)
  }
  const mm = Math.floor(elapsed / 60)

  return (
    <div className="mock-coding">
      <div className="box mock-statement">
        <div className="row"><b style={{ color: 'var(--bright)' }}>{p.title}</b><span className={`mono diff-${p.difficulty}`} style={{ fontSize: 12 }}>{p.difficulty}</span><span className="sp" /><span className={`timer ${mm >= 40 ? 'red' : ''}`}>⏱ {String(mm).padStart(2, '0')}:{String(elapsed % 60).padStart(2, '0')} / 40:00</span></div>
        <Markdown text={p.statement} />
        {p.examples.map((e: any, i: number) => <pre key={i} style={{ fontSize: 12 }}>Input: {e.input}{'\n'}Output: {e.output}</pre>)}
      </div>
      <div className="mock-editor">
        <div className="row" style={{ marginBottom: 6 }}>
          <div className="seg">{['ts', 'dart', 'cs'].map((l) => <button key={l} className={lang === l ? 'on' : ''} onClick={() => { setLang(l); if (!code.trim() || code === p.starter[lang]) setCode(p.starter[l]) }}>{l === 'ts' ? 'TS' : l === 'dart' ? 'Dart' : 'C#'}</button>)}</div>
          <span className="sp" />
          <button className="btn sm" onClick={doRun}>▶ Rodar testes</button>
          <button className="btn primary sm" onClick={async () => { await put(`/mocks/${mock.id}/code`, { code, lang, elapsedSec: elapsed }); next() }}>Terminar etapa →</button>
        </div>
        <div style={{ height: 380, border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}><CodeEditor value={code} onChange={setCode} lang={lang} /></div>
        {run && <div className={`mono ${run.status === 'ok' && run.passed === run.total ? 'green' : 'red'}`} style={{ fontSize: 12.5, marginTop: 6 }}>{run.status === 'ok' ? `${run.passed}/${run.total} testes visíveis` : run.status}{run.stderr ? ` · ${run.stderr.slice(0, 200)}` : ''}</div>}
      </div>
      <div className="box mock-chat">
        <div className="label">Entrevistador</div>
        <div className="chat-log">
          {chat.map((x, i) => <div key={i} className={`msg ${x.role}`}>{x.role === 'claude' ? <Markdown text={x.text} /> : x.text}</div>)}
          {busy && <div className="thinking">entrevistador digitando…</div>}
          <div ref={chatEnd} />
        </div>
        <SpeechBox speech={speech} startedAt={lastClaudeAt.current} restart onDone={(r) => { setSpoken(r); setDraft((d) => (d ? d + ' ' : '') + r.transcript) }} label="Falar" disabled={busy} liveOnly />
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Fale no microfone; corrija aqui só se o reconhecedor errou uma palavra." style={{ minHeight: 60, marginTop: 8 }} />
        <div className="row" style={{ marginTop: 6 }}><span className="sp" /><button className="btn primary sm" disabled={busy || !draft.trim()} onClick={() => send()}>Enviar</button></div>
      </div>
    </div>
  )
}

const BLOCKS = [
  ['requirements', 'Requisitos: o que o sistema precisa fazer, escala, o que fica de fora', 180],
  ['approach', 'Abordagem: componentes principais e como os dados fluem', 300],
  ['tradeoffs', 'Trade-offs: gargalos, o que você mudaria com mais escala', 180],
] as const

function DesignStage({ mock, reload, next }: { mock: any; reload: () => void; next: () => void }) {
  const ds = mock.design
  const [i, setI] = useState(0)
  const [k, label, secs] = BLOCKS[i]
  async function save(r: SpeechResult) {
    const out = await api(`/mocks/${mock.id}/design/${k}`, { body: { transcript: r.transcript, marks: r.marks } })
    await uploadAudio(out.id, r.audio)
    reload()
  }
  return (
    <div className="box">
      <div className="label">{ds.title} · {ds.track}</div>
      <Markdown text={ds.prompt} />
      <div className="row" style={{ marginTop: 14 }}><span className="label" style={{ margin: 0 }}>Bloco {i + 1} de 3</span><span className="sp" /><span className="muted" style={{ fontSize: 12.5 }}>até {Math.round(secs / 60)} min</span></div>
      <SpokenAnswer prompt={label} answer={ds.blocks[k]} save={save} maxSeconds={secs} />
      <div className="row" style={{ marginTop: 16 }}>
        {i > 0 && <button className="btn ghost" onClick={() => setI(i - 1)}>← anterior</button>}
        <span className="sp" />
        {i < 2 ? <button className="btn primary" disabled={!ds.blocks[k]} onClick={() => setI(i + 1)}>Próximo bloco →</button>
          : <button className="btn primary" disabled={!BLOCKS.every(([b]) => ds.blocks[b])} onClick={next}>Terminar etapa →</button>}
      </div>
    </div>
  )
}

function Report({ mock, reload }: { mock: any; reload: () => void }) {
  if (!mock.finished_at) return (
    <div className="box">
      <h2 style={{ marginTop: 0 }}>Etapas concluídas</h2>
      <div className="muted" style={{ marginBottom: 12 }}>O Claude lê suas respostas, o código e a conversa, e escreve o relatório como um entrevistador real. Leva cerca de 1 minuto.</div>
      <ClaudeAction label="Gerar relatório" path={`/mocks/${mock.id}/report`} defaultModel="opus" body={() => ({})} onDone={(r) => r.ok && reload()} />
    </div>
  )
  const crit = mock.criteria as Record<string, string>
  return (
    <>
      <div className="box">
        <div className="row" style={{ gap: 16 }}>
          <div><div className="label">Decisão</div><div className={`big ${DECISION_CLASS[mock.decision] ?? ''}`}>{mock.decision ?? '—'}</div></div>
          <span className="sp" />
          {Object.entries(crit).map(([k, l]) => mock.scores?.[k] ? (
            <div key={k} className="score-cell"><div className="dim" style={{ fontSize: 11 }}>{l}</div><div className="mono"><b>{mock.scores[k]}</b>/4</div></div>
          ) : null)}
        </div>
      </div>
      <div className="box"><Markdown text={mock.report} /></div>
      <div className="row"><Link className="btn" to="/simulado">Voltar aos simulados</Link><Link className="btn" to="/ingles?aba=progresso">Ver progresso da fala</Link></div>
    </>
  )
}
