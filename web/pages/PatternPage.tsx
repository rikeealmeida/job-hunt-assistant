import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, gained } from '../api.ts'
import { Bar, Loading, Markdown, useFetch } from '../components/ui.tsx'

function TraceView({ trace }: { trace: any }) {
  const [i, setI] = useState(0)
  const [play, setPlay] = useState(false)
  useEffect(() => {
    if (!play) return
    const t = setInterval(() => setI((x) => {
      if (x >= trace.steps.length - 1) {
        setPlay(false)
        return x
      }
      return x + 1
    }), 1300)
    return () => clearInterval(t)
  }, [play])
  const step = trace.steps[i]
  const ptrAt = (idx: number) => Object.entries(step.pointers ?? {}).filter(([, v]) => v === idx).map(([k]) => k).join(',')
  return (
    <div className="box">
      <div className="row"><h2 className="t" style={{ margin: 0 }}>Passo a passo · {trace.title}</h2><span className="sp" />
        <button className="btn sm" onClick={() => { setI(0); setPlay(false) }}>⟲</button>
        <button className="btn sm" disabled={i === 0} onClick={() => setI(i - 1)}>←</button>
        <button className="btn sm" onClick={() => { if (i >= trace.steps.length - 1) setI(0); setPlay(!play) }}>{play ? '❚❚' : '▶'}</button>
        <button className="btn sm" disabled={i >= trace.steps.length - 1} onClick={() => setI(i + 1)}>→</button>
        <span className="mono muted" style={{ fontSize: 12 }}>{i + 1}/{trace.steps.length}</span>
      </div>
      <div className="trace-arr" style={{ marginTop: 26 }}>
        {trace.array.map((v: any, idx: number) => {
          const inRange = step.range && idx >= step.range[0] && idx <= step.range[1]
          const p = ptrAt(idx)
          return <div key={idx} className={`cell ${inRange ? 'in' : ''}`}><span className="idx">{idx}</span>{String(v)}{p && <span className="ptr">↑{p}</span>}</div>
        })}
      </div>
      <div style={{ minHeight: 44 }}><Markdown text={step.note} /></div>
    </div>
  )
}

function Quiz({ pattern, quiz }: { pattern: string; quiz: any[] }) {
  const [ans, setAns] = useState<(number | null)[]>(quiz.map(() => null))
  const [done, setDone] = useState(false)
  const score = ans.filter((a, i) => a === quiz[i].answer).length
  async function submit() {
    setDone(true)
    const r = await api('/quiz', { body: { pattern, score } })
    gained(r.xp, `quiz ${score}/3`)
  }
  return (
    <div className="box">
      <h2 className="t">Mini quiz</h2>
      {quiz.map((q, qi) => (
        <div key={qi} style={{ marginBottom: 16 }}>
          <Markdown text={`**${qi + 1}.** ${q.q}`} />
          <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
            {q.options.map((o: string, oi: number) => {
              const cls = done ? (oi === q.answer ? 'right' : ans[qi] === oi ? 'wrong' : '') : ans[qi] === oi ? 'right' : ''
              return <button key={oi} disabled={done} className={`opt ${cls}`} style={{ fontWeight: 500 }} onClick={() => setAns(ans.map((a, i) => (i === qi ? oi : a)))}><Markdown text={o} /></button>
            })}
          </div>
          {done && <div className="guide" style={{ marginTop: 8 }}><Markdown text={q.why} /></div>}
        </div>
      ))}
      {done ? <div className="row"><b className={score === 3 ? 'green' : 'amber'}>{score}/3</b><button className="btn sm" onClick={() => { setDone(false); setAns(quiz.map(() => null)) }}>refazer</button></div>
        : <button className="btn primary" disabled={ans.some((a) => a === null)} onClick={submit}>Conferir</button>}
    </div>
  )
}

export default function PatternPage() {
  const { id } = useParams()
  const { data: p, error } = useFetch<any>(`/patterns/${id}`, [id])
  const [lang, setLang] = useState<'ts' | 'dart' | 'cs'>('ts')
  if (!p) return <Loading error={error} />
  return (
    <div className="page">
      <div className="crumb"><Link to="/padroes">padrões</Link> / {p.id}</div>
      <div className="hdr">
        <h1>{p.title}</h1>
        {p.core && <span className="pill a">★ núcleo</span>}
        <span className="pill mono">{p.bigO}</span>
        <span className="sp grow" />
        <div style={{ width: 160 }}><Bar value={p.mastery} /></div>
        <span className="mono muted">{p.mastery === null ? '—' : `${p.mastery}%`}</span>
      </div>
      <div className="grid2">
        <div>
          <div className="box"><Markdown text={p.lesson} /></div>
          {p.trace && <TraceView trace={p.trace} />}
          <div className="box">
            <div className="row" style={{ marginBottom: 6 }}><h2 className="t" style={{ margin: 0 }}>Template</h2><span className="sp" />
              <div className="seg">{(['ts', 'dart', 'cs'] as const).map((l) => <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>{({ ts: 'TypeScript', dart: 'Dart', cs: 'C#' } as const)[l]}</button>)}</div>
            </div>
            <pre><code>{p.template[lang]}</code></pre>
          </div>
        </div>
        <div style={{ position: 'sticky', top: 20 }}>
          <div className="box">
            <h2 className="t">🔎 Pistas no enunciado</h2>
            <Markdown text={p.clues.map((c: string) => `- ${c}`).join('\n')} />
          </div>
          <div className="box">
            <h2 className="t">Big O</h2>
            <div className="mono" style={{ color: 'var(--bright)', marginBottom: 6 }}>{p.bigO}</div>
            <Markdown text={p.bigOWhy} className="muted" />
          </div>
          <Quiz pattern={p.id} quiz={p.quiz} />
          <div className="box">
            <h2 className="t">Problemas deste padrão</h2>
            {p.problems.map((x: any) => (
              <Link key={x.id} to={`/problemas/${x.id}`} className="list-item">
                <span className={x.solved ? 'green' : 'dim'}>{x.solved ? '✔' : '○'}</span>
                <span>{x.title}</span><span className="sp" /><span className={`mono diff-${x.difficulty}`} style={{ fontSize: 12 }}>{x.difficulty}</span>
              </Link>
            ))}
            <Link className="btn" to={`/reconhecer?foco=${p.id}`} style={{ marginTop: 6 }}>◎ Treinar reconhecimento deste padrão</Link>
          </div>
        </div>
      </div>
    </div>
  )
}
