import { useEffect, useRef, useState } from 'react'
import { api, put } from '../api.ts'
import { useSearchParams } from 'react-router-dom'
import { ClaudeAction, FeedbackList, Loading, Markdown, useFetch } from '../components/ui.tsx'
import { SpeakStar, StoryBank } from './Stories.tsx'

export default function Behavioral() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('aba') ?? 'falar'
  return (
    <div className="page">
      <div className="hdr"><div><h1>Comportamental</h1><div className="muted" style={{ marginTop: 4 }}>Perguntas STAR em inglês, ligadas ao seu currículo. Cadastre suas histórias reais uma vez e treine contando em voz alta.</div></div></div>
      <div className="tabs">
        {[['falar', 'Treinar falando'], ['historias', 'Minhas histórias'], ['escrever', 'Escrever resposta']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setParams({ aba: k })}>{l}</button>)}
      </div>
      {tab === 'falar' && <SpeakStar />}
      {tab === 'historias' && <StoryBank />}
      {tab === 'escrever' && <WriteAnswers />}
    </div>
  )
}

function WriteAnswers() {
  const list = useFetch<any[]>('/behavioral')
  const [sel, setSel] = useState<string>()
  const [answer, setAnswer] = useState('')
  const [feedback, setFeedback] = useState<any[]>([])
  const saveT = useRef<any>(undefined)

  useEffect(() => { if (list.data && !sel) { const want = new URLSearchParams(location.search).get('q'); setSel(list.data.find((x: any) => x.id === want)?.id ?? list.data[0]?.id) } }, [list.data])
  useEffect(() => {
    if (!sel) return
    api(`/answers/behavioral/${sel}`).then((r) => setAnswer(r.body))
    api(`/claude/feedback/behavioral/${sel}`).then(setFeedback)
  }, [sel])

  if (!list.data) return <Loading error={list.error} />
  const q = list.data.find((x) => x.id === sel)
  const words = answer.trim() ? answer.trim().split(/\s+/).length : 0

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 20, alignItems: 'start' }}>
        <div>
          {list.data.map((x) => (
            <button key={x.id} className={`list-item ${x.id === sel ? 'on' : ''}`} style={{ width: '100%', textAlign: 'left', cursor: 'pointer', font: 'inherit' }} onClick={() => setSel(x.id)}>
              <span className={x.reviewed ? 'green' : x.answered ? 'amber' : 'dim'}>{x.reviewed ? '✔' : x.answered ? '●' : '○'}</span>
              <span style={{ fontSize: 13 }}>{x.question.length > 70 ? x.question.slice(0, 70) + '…' : x.question}</span>
            </button>
          ))}
        </div>
        {q && (
          <div>
            <div className="box">
              <span className="pill b">{q.theme}</span>
              <h2 style={{ fontSize: 18, margin: '10px 0' }}>{q.question}</h2>
              <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div><div className="label">O que avaliam</div><Markdown text={q.evaluates} /></div>
                <div><div className="label">História do seu currículo</div><Markdown text={q.resumeHook} /></div>
              </div>
              <div className="label" style={{ marginTop: 10 }}>Dicas</div>
              <Markdown text={q.tips.map((t: string) => `- ${t}`).join('\n')} />
            </div>
            <div className="box">
              <div className="row" style={{ marginBottom: 8 }}><span className="label" style={{ margin: 0 }}>Sua resposta (in English)</span><span className="sp" /><span className="mono muted" style={{ fontSize: 12 }}>{words} palavras · ideal 150–300</span></div>
              <textarea style={{ minHeight: 240 }} value={answer} placeholder="Situation… Task… Action… Result…"
                onChange={(e) => { setAnswer(e.target.value); clearTimeout(saveT.current); const v = e.target.value; saveT.current = setTimeout(() => put(`/answers/behavioral/${sel}`, { body: v }), 800) }} />
              <div className="row" style={{ marginTop: 10 }}>
                <ClaudeAction label="Pedir feedback" path="/claude/behavioral" defaultModel="sonnet" disabled={words < 20} body={() => ({ id: sel, answer })}
                  onDone={(r) => { if (r.ok) { setFeedback([{ body: r.text, model: r.model, ts: 'agora' }, ...feedback]); list.reload() } }} />
              </div>
              <FeedbackList items={feedback} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
