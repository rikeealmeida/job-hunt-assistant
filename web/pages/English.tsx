// Inglês falado (Leva 2): frases de entrevista, fala com tempo crescente e progresso.
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, gained } from '../api.ts'
import { ClaudeAction, FeedbackList, Loading, useFetch } from '../components/ui.tsx'
import { MetricsLine, SpeechBox, SpeechUnsupported, uploadAudio, useSpeech, type SpeechResult } from '../components/Speech.tsx'

export default function English() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('aba') ?? 'frases'
  const set = (a: string) => setParams({ aba: a })
  return (
    <div className="page">
      <div className="hdr"><div><h1>Inglês falado</h1><div className="muted" style={{ marginTop: 4 }}>Fale em voz alta todo dia. A meta é as frases saírem sem você precisar montar na cabeça.</div></div></div>
      <SpeechUnsupported />
      <div className="tabs">
        {[['frases', 'Frases de entrevista'], ['fala', 'Fala com tempo'], ['progresso', 'Progresso']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => set(k)}>{l}</button>)}
      </div>
      {tab === 'frases' && <Phrases />}
      {tab === 'fala' && <Talk />}
      {tab === 'progresso' && <Progress />}
    </div>
  )
}

// ---------- frases ----------
type Phrase = { id: string; moment: string; pt: string; accept: string[]; example: string }

export function PhraseDrill({ n = 8, onFinish, compact }: { n?: number; onFinish?: (r: { correct: number; total: number }) => void; compact?: boolean }) {
  const [mode, setMode] = useState<'recall' | 'read'>('recall')
  const [moment, setMoment] = useState('')
  const [items, setItems] = useState<Phrase[]>()
  const [moments, setMoments] = useState<Record<string, string>>({})
  const [i, setI] = useState(0)
  const [shownAt, setShownAt] = useState(Date.now())
  const [res, setRes] = useState<any>()
  const [score, setScore] = useState({ correct: 0, total: 0 })
  const [done, setDone] = useState(false)
  const speech = useSpeech({ record: false })

  const load = () => api(`/speech/phrases?n=${n}${moment ? `&moment=${moment}` : ''}`).then((d) => { setItems(d.items); setMoments(d.moments); setI(0); setRes(undefined); setScore({ correct: 0, total: 0 }); setDone(false); setShownAt(Date.now()) })
  useEffect(() => { load() }, [moment])

  if (!items) return <Loading />
  const p = items[i]

  async function finishSpeech(r: SpeechResult) {
    const out = await api(`/speech/phrases/${p.id}/attempt`, { body: { mode, transcript: r.transcript, marks: r.marks } })
    setRes({ ...out, said: r.transcript })
    setScore((s) => ({ correct: s.correct + (out.correct ? 1 : 0), total: s.total + 1 }))
  }
  async function next() {
    if (i + 1 >= items!.length) {
      setDone(true)
      if (mode === 'recall') {
        const r = await api('/speech/phrases/finish', { body: score })
        gained(r.xp, 'frases')
      }
      onFinish?.(score)
      return
    }
    setI(i + 1)
    setRes(undefined)
    setShownAt(Date.now())
  }

  if (done) return (
    <div className="box">
      <h2 style={{ marginTop: 0 }}>{mode === 'recall' ? `${score.correct}/${score.total} certas e rápidas` : 'Leitura concluída'}</h2>
      <div className="muted">As que você errou ou demorou mais de 4 s para começar voltam amanhã.</div>
      {!compact && <button className="btn primary" style={{ marginTop: 12 }} onClick={load}>Outra rodada</button>}
    </div>
  )

  return (
    <div className="box">
      {!compact && (
        <div className="row" style={{ marginBottom: 12 }}>
          <div className="seg">
            <button className={mode === 'recall' ? 'on' : ''} onClick={() => setMode('recall')}>lembrar</button>
            <button className={mode === 'read' ? 'on' : ''} onClick={() => setMode('read')}>ler em voz alta</button>
          </div>
          <select value={moment} onChange={(e) => setMoment(e.target.value)} style={{ width: 'auto' }}>
            <option value="">todos os momentos</option>
            {Object.entries(moments).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <span className="sp" />
          <span className="mono muted" style={{ fontSize: 12 }}>{i + 1}/{items.length}</span>
        </div>
      )}
      {p && (
        <>
          <div className="label">{moments[p.moment]}</div>
          {mode === 'recall'
            ? <div className="phrase-card"><div className="muted" style={{ fontSize: 12 }}>Diga em inglês:</div><div className="pt">{p.pt}</div></div>
            : <div className="phrase-card"><div className="muted" style={{ fontSize: 12 }}>Leia em voz alta:</div><div className="en">{p.accept[0]}</div></div>}
          {!res && <SpeechBox key={p.id + i} speech={speech} startedAt={shownAt} maxSeconds={12} showTimer={false} restart={false} onDone={finishSpeech} />}
          {res && (
            <div className={`phrase-res ${res.correct || (mode === 'read' && res.ok) ? 'ok' : 'bad'}`}>
              <div>{res.ok ? (res.correct || mode === 'read' ? '✔ ' : '✔ certo, mas demorou para começar · ') : '✘ '}<span className="muted">você disse:</span> <i>{res.said || '(nada reconhecido)'}</i></div>
              <div style={{ marginTop: 6 }}><span className="muted">frase:</span> <b>{res.best}</b>{p.accept.length > 1 && <span className="dim"> · também: {p.accept.filter((a) => a !== res.best).join(' / ')}</span>}</div>
              <div className="dim" style={{ marginTop: 4, fontSize: 12.5 }}>ex.: {p.example}</div>
              <MetricsLine m={res.metrics} compact />
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn primary" onClick={next} autoFocus>{i + 1 >= items.length ? 'Terminar' : 'Próxima →'}</button>
                {!res.ok && <button className="btn ghost sm" onClick={() => { setRes(undefined); setShownAt(Date.now()) }}>tentar de novo</button>}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Phrases() {
  const all = useFetch<any>('/speech/phrases/all')
  const [show, setShow] = useState(false)
  return (
    <>
      <PhraseDrill />
      <div className="box">
        <div className="row"><h2 className="t" style={{ margin: 0 }}>Todas as frases ({all.data?.items.length ?? '…'})</h2><span className="sp" /><button className="btn ghost sm" onClick={() => setShow(!show)}>{show ? 'esconder' : 'mostrar'}</button></div>
        {show && all.data && Object.entries(all.data.moments as Record<string, string>).map(([k, l]) => (
          <div key={k} style={{ marginTop: 14 }}>
            <div className="label">{l}</div>
            {all.data.items.filter((p: Phrase) => p.moment === k).map((p: Phrase) => {
              const st = all.data.stats[p.id]
              return <div key={p.id} className="phrase-row"><span className={st ? (st.box >= 3 ? 'green' : 'amber') : 'dim'} title={st ? `caixa ${st.box}, revisa em ${st.due}` : 'nunca treinada'}>{st ? '●' : '○'}</span><b>{p.accept[0]}</b><span className="muted">{p.pt}</span></div>
            })}
          </div>
        ))}
      </div>
    </>
  )
}

// ---------- fala com tempo crescente ----------
function Talk() {
  const info = useFetch<any>('/speech/talk')
  const [group, setGroup] = useState('')
  const [ref, setRef] = useState<string>()
  const [shownAt, setShownAt] = useState(Date.now())
  const [res, setRes] = useState<any>()
  const [feedback, setFeedback] = useState<any[]>([])
  const speech = useSpeech()

  const prompts = useMemo(() => (info.data?.prompts ?? []).filter((p: any) => !group || p.group === group), [info.data, group])
  const pickRandom = () => {
    if (!prompts.length) return
    setRef(prompts[Math.floor(Math.random() * prompts.length)].id)
    setRes(undefined); setFeedback([]); setShownAt(Date.now())
  }
  useEffect(() => { if (info.data && !ref) pickRandom() }, [info.data])

  if (!info.data) return <Loading error={info.error} />
  const cfg = info.data.cfg
  const prompt = info.data.prompts.find((p: any) => p.id === ref)

  async function done(r: SpeechResult) {
    const out = await api('/speech/talk', { body: { ref, transcript: r.transcript, marks: r.marks } })
    await uploadAudio(out.id, r.audio)
    setRes({ ...out, transcript: r.transcript, hasAudio: !!r.audio })
    if (out.levelUp) gained(out.xp, `subiu para o nível ${out.newLevel}!`)
    else gained(out.xp)
    info.reload()
  }

  return (
    <>
      <div className="box">
        <div className="row">
          <span className="pill b mono">nível {info.data.level}/3</span>
          <span className="muted" style={{ fontSize: 13 }}>{cfg.label}</span>
          <span className="sp" />
          <span className="mono muted" style={{ fontSize: 12 }} title={`sem travar = começar em até ${cfg.maxLatencyMs / 1000} s e no máximo ${cfg.maxPauses} pausas longas`}>
            {info.data.level < 3 ? `${info.data.fluentInRow}/3 respostas seguidas sem travar para subir` : 'nível máximo'}
          </span>
        </div>
      </div>
      <div className="box">
        <div className="row" style={{ marginBottom: 10 }}>
          <select value={group} onChange={(e) => setGroup(e.target.value)} style={{ width: 'auto' }}>
            <option value="">todos os temas</option><option>Geral</option><option>Padrões</option><option>Problemas</option>
          </select>
          <select value={ref ?? ''} onChange={(e) => { setRef(e.target.value); setRes(undefined); setFeedback([]); setShownAt(Date.now()) }} style={{ flex: 1, minWidth: 200 }}>
            {prompts.map((p: any) => <option key={p.id} value={p.id}>{p.prompt.slice(0, 90)}</option>)}
          </select>
          <button className="btn sm" onClick={pickRandom}>🎲 outra</button>
        </div>
        {prompt && <h2 style={{ fontSize: 19, margin: '6px 0 14px', color: 'var(--bright)' }}>{prompt.prompt}</h2>}
        {!res && <SpeechBox key={ref} speech={speech} startedAt={shownAt} maxSeconds={cfg.seconds} showTimer={cfg.timer} restart={cfg.restart} onDone={done} />}
        {res && (
          <div>
            <div className="live">{res.transcript || <span className="dim">(nada reconhecido)</span>}</div>
            <MetricsLine m={res.metrics} />
            {res.hasAudio && <audio controls src={`/api/speech/${res.id}/audio`} style={{ marginTop: 8, height: 32 }} />}
            <div className="row" style={{ marginTop: 12 }}>
              <ClaudeAction label="Feedback da fala" path={`/speech/${res.id}/feedback`} defaultModel="sonnet" disabled={!res.transcript} body={() => ({})} onDone={(r) => r.ok && setFeedback([{ body: r.text, model: r.model, ts: 'agora' }])} />
              <button className="btn" onClick={() => { setRes(undefined); setFeedback([]); setShownAt(Date.now()) }}>Falar de novo</button>
              <button className="btn primary" onClick={pickRandom}>Próxima pergunta →</button>
            </div>
            <FeedbackList items={feedback} />
          </div>
        )}
      </div>
    </>
  )
}

// ---------- progresso ----------
function Spark({ values, better }: { values: (number | null)[]; better: 'up' | 'down' }) {
  const vs = values.map((v) => v ?? NaN)
  const ok = vs.filter((v) => !isNaN(v))
  if (ok.length < 2) return <span className="dim">—</span>
  const min = Math.min(...ok), max = Math.max(...ok)
  const W = 120, H = 28
  const pts = vs.map((v, i) => (isNaN(v) ? null : [(i / (vs.length - 1)) * W, H - 3 - ((v - min) / (max - min || 1)) * (H - 6)])).filter(Boolean) as number[][]
  const first = ok[0], last = ok.at(-1)!
  const good = better === 'up' ? last >= first : last <= first
  return <svg width={W} height={H} className="spark"><polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={good ? 'var(--green)' : 'var(--amber)'} strokeWidth="2" /></svg>
}

function Progress() {
  const p = useFetch<any>('/speech/progress')
  if (!p.data) return <Loading error={p.error} />
  const W = p.data.weeks as any[]
  const PW = p.data.phraseWeeks as any[]
  const fmt = (w: string) => w.slice(5).split('-').reverse().join('/')
  return (
    <>
      <div className="box">
        <div className="row" style={{ gap: 24 }}>
          <div><div className="label">Minutos falados</div><div className="big mono">{p.data.totalMinutes}</div></div>
          <div><div className="label">Respostas faladas</div><div className="big mono">{p.data.answers}</div></div>
          <div><div className="label">Tempo até começar</div><Spark values={W.map((w) => w.latencyMs)} better="down" /></div>
          <div><div className="label">Palavras/min</div><Spark values={W.map((w) => w.wpm)} better="up" /></div>
          <div><div className="label">Pausas longas</div><Spark values={W.map((w) => w.longPauses)} better="down" /></div>
        </div>
        <div className="muted" style={{ fontSize: 12.5, marginTop: 10 }}>Responder com mais facilidade = começar mais rápido, menos pausas longas e mais palavras por minuto (até ~120–150). Mediana por semana, contando fala com tempo, histórias STAR e simulados.</div>
      </div>
      <div className="box" style={{ padding: 0 }}>
        <table className="t">
          <thead><tr><th>Semana</th><th>Respostas</th><th>Até começar</th><th>Palavras/min</th><th>Pausas longas</th><th>Minutos</th></tr></thead>
          <tbody>
            {[...W].reverse().map((w) => <tr key={w.week}><td className="mono">{fmt(w.week)}</td><td className="mono">{w.n}</td><td className="mono">{w.latencyMs === null ? '—' : `${(w.latencyMs / 1000).toFixed(1)} s`}</td><td className="mono">{w.wpm ?? '—'}</td><td className="mono">{w.longPauses ?? '—'}</td><td className="mono">{w.minutes}</td></tr>)}
            {!W.length && <tr><td colSpan={6} className="muted">Ainda sem respostas faladas. Comece pela aba "Fala com tempo".</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="box" style={{ padding: 0 }}>
        <table className="t">
          <thead><tr><th>Semana</th><th>Frases (lembrar)</th><th>Acerto rápido</th><th>Até começar (mediana)</th></tr></thead>
          <tbody>
            {[...PW].reverse().map((w) => <tr key={w.week}><td className="mono">{fmt(w.week)}</td><td className="mono">{w.n}</td><td className="mono">{w.accuracy}%</td><td className="mono">{w.latencyMs === null ? '—' : `${(w.latencyMs / 1000).toFixed(1)} s`}</td></tr>)}
            {!PW.length && <tr><td colSpan={4} className="muted">Ainda sem frases treinadas.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}
