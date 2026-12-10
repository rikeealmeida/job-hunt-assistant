import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, gained } from '../api.ts'
import { ClaudeAction, FeedbackList, Loading, Markdown } from '../components/ui.tsx'
import { MetricsLine, SpeechBox, SpeechUnsupported, speechSupported, uploadAudio, useSpeech, type SpeechResult } from '../components/Speech.tsx'

/** Mini-lição de fundamento da vaga: explicação → código → quiz → explicar em voz alta. */
export default function Lesson() {
  const { id, taskId } = useParams()
  const [d, setD] = useState<any>()
  const [answers, setAnswers] = useState<(number | null)[]>([])
  const [graded, setGraded] = useState<any>()
  const [said, setSaid] = useState<any>()
  const [fb, setFb] = useState<any[]>([])
  const [shownAt, setShownAt] = useState(Date.now())
  const speech = useSpeech()
  const load = () => api(`/study-plans/lesson/${taskId}`).then((r) => { setD(r); setAnswers(r.lesson ? r.lesson.quiz.map(() => null) : []) })
  useEffect(() => { load() }, [taskId])
  if (!d) return <Loading />
  const l = d.lesson

  async function grade() {
    const r = await api(`/study-plans/lesson/${taskId}/grade`, { body: { answers } })
    setGraded(r)
    gained(0, `${r.correct}/${r.total} no quiz${r.correct < r.total ? ' · as erradas voltam na revisão' : ''}`)
  }
  async function spoke(r: SpeechResult) {
    const out = await api(`/study-plans/lesson/${taskId}/speak`, { body: { transcript: r.transcript, marks: r.marks } })
    await uploadAudio(out.id, r.audio)
    setSaid({ ...out, transcript: r.transcript })
    if (!out.counted) gained(0, 'Fala muito curta: tente explicar por uns 60 s')
  }

  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <div className="muted" style={{ fontSize: 13 }}><Link to={`/planos/${id}`}>← plano de estudos</Link></div>
      <h1 style={{ marginTop: 4 }}>{d.task.title}</h1>
      <div className="muted" style={{ fontSize: 13, margin: '4px 0 16px' }}>{d.task.why}{d.task.status === 'done' ? ' · ✔ feita' : ''}</div>

      {!l && (
        <div className="box">
          <p>A mini-lição é escrita pelo Claude na primeira vez que você abre: explicação curta, exemplo de código, quiz e uma pergunta para explicar em voz alta. Ele confere a documentação oficial na web.</p>
          <ClaudeAction label="Gerar mini-lição" path={`/study-plans/lesson/${taskId}/generate`} defaultModel="sonnet" body={() => ({})} onDone={(r) => r.ok && load()} />
        </div>
      )}

      {l && <>
        <div className="box"><Markdown text={l.explanation} />
          {l.code && <pre className="code-block"><code>{l.code.src}</code></pre>}
          {l.links.length > 0 && <div style={{ fontSize: 13, marginTop: 8 }}>Documentação: {l.links.map((x: any, i: number) => <span key={i}>{i ? ' · ' : ''}<a href={x.url} target="_blank" rel="noreferrer">{x.title} ↗</a></span>)}</div>}
        </div>

        <div className="box">
          <h3>Quiz {d.quizDone && !graded ? '· ✔ já respondido' : ''}</h3>
          {l.quiz.map((q: any, i: number) => (
            <div key={i} style={{ marginBottom: 12 }}>
              <div style={{ marginBottom: 6 }}><b>{i + 1}.</b> {q.q}</div>
              <div className="quiz-opts">{q.options.map((o: string, k: number) => {
                const res = graded?.results[i]
                const cls = res ? (k === res.answer ? 'ok' : answers[i] === k ? 'bad' : '') : answers[i] === k ? 'on' : ''
                return <button key={k} disabled={!!graded} className={`btn ${cls}`} onClick={() => setAnswers(answers.map((a, j) => (j === i ? k : a)))}>{o}</button>
              })}</div>
              {graded && <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>{graded.results[i].explain}</div>}
            </div>
          ))}
          {!graded && <button className="btn primary" disabled={answers.some((a) => a === null)} onClick={grade}>Corrigir</button>}
          {graded && <button className="btn ghost sm" onClick={() => { setGraded(undefined); setAnswers(l.quiz.map(() => null)) }}>refazer</button>}
        </div>

        <div className="box">
          <h3>Explique em voz alta, em inglês (~60 s) {d.spoken && !said ? '· ✔ já feito' : ''}</h3>
          <h2 style={{ fontSize: 18, margin: '6px 0 12px', color: 'var(--bright)' }}>{l.speak}</h2>
          {!speechSupported() ? <SpeechUnsupported /> : !said ? <SpeechBox key={shownAt} speech={speech} startedAt={shownAt} maxSeconds={90} onDone={spoke} /> : (
            <div>
              <div className="live">{said.transcript || <span className="dim">(nada reconhecido)</span>}</div>
              <MetricsLine m={said.metrics} />
              <div className="row" style={{ marginTop: 10 }}>
                <ClaudeAction label="Feedback da fala" path={`/speech/${said.id}/feedback`} defaultModel="sonnet" disabled={!said.transcript} body={() => ({})} onDone={(r) => r.ok && setFb([{ body: r.text, model: r.model, ts: 'agora' }])} />
                <button className="btn" onClick={() => { setSaid(undefined); setFb([]); setShownAt(Date.now()) }}>Falar de novo</button>
              </div>
              <FeedbackList items={fb} />
            </div>
          )}
        </div>
        {d.quizDone && d.spoken && <div className="muted">✔ Lição concluída. <Link to={`/planos/${id}`}>Voltar ao plano →</Link></div>}
        {(graded || said) && <button className="btn ghost sm" onClick={load}>atualizar estado</button>}
      </>}
    </div>
  )
}
