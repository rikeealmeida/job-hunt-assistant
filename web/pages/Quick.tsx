// Modo de 10 minutos (Leva 2): 5 enunciados, 2 de Big O, 1 revisão e 3 frases faladas.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, gained } from '../api.ts'
import { Loading, Markdown } from '../components/ui.tsx'
import { PhraseDrill } from './English.tsx'
import { SpeechUnsupported } from '../components/Speech.tsx'

type Item = any & { _mode: string }

export default function Quick() {
  const [items, setItems] = useState<Item[]>()
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [results, setResults] = useState<boolean[]>([])
  const [phase, setPhase] = useState<'quiz' | 'speak' | 'done'>('quiz')
  const [xp, setXp] = useState(0)
  const [t0] = useState(Date.now())

  useEffect(() => {
    Promise.all([api('/recognition?n=5'), api('/recognition?modo=bigo&n=2'), api('/recognition?modo=revisao')]).then(([r, c, v]) => {
      setItems([
        ...r.items.map((x: any) => ({ ...x, _mode: 'recognition' })),
        ...c.items.map((x: any) => ({ ...x, _mode: 'complexity' })),
        ...v.items.slice(0, 1).map((x: any) => ({ ...x, _mode: 'review' })),
      ])
    })
  }, [])

  if (!items) return <Loading />
  const item = items[i]
  const correctId = item ? (item.type === 'pattern' ? item.pattern : item.answer) : ''

  function choose(id: string) {
    if (picked) return
    setPicked(id)
    const ok = id === correctId
    setResults((r) => [...r, ok])
    api('/recognition/answer', { body: { itemId: item.id, type: item.type, pattern: item.pattern, correct: ok, mode: item._mode } })
  }
  async function next() {
    if (i + 1 < items!.length) { setI(i + 1); setPicked(null); return }
    const correct = results.filter(Boolean).length
    const r = await api('/rounds/finish', { body: { mode: 'recognition', correct, total: items!.length } })
    setXp((x) => x + r.xp)
    setPhase('speak')
  }
  async function finish(s: { correct: number; total: number }) {
    const r = await api('/speech/quick/finish', { body: { correct: results.filter(Boolean).length + s.correct, total: items!.length + s.total } })
    setXp((x) => x + r.xp)
    gained(r.xp, 'modo 10 min')
    setPhase('done')
  }
  const label = item?._mode === 'review' ? 'Revisão' : item?.type === 'pattern' ? 'Qual padrão?' : 'Qual a complexidade?'

  return (
    <div className="page">
      <div className="drill">
        <div className="hdr"><h1>⚡ Modo 10 minutos</h1><span className="sp grow" /><span className="mono muted">{phase === 'quiz' ? `${i + 1}/${items.length}` : phase === 'speak' ? 'falar' : 'fim'}</span></div>
        <div className="progress-dots">{[...items, 0, 0, 0].map((_, k) => <i key={k} className={k < results.length ? (results[k] ? 'ok' : 'no') : (phase === 'quiz' && k === i) || (phase === 'speak' && k === items.length) ? 'cur' : phase === 'done' || (phase === 'speak' && k < items.length) ? 'ok' : ''} />)}</div>
        {phase === 'quiz' && item && (
          <>
            <div className="label" style={{ marginTop: 10 }}>{label}</div>
            <div className="prompt-card">
              {item.type === 'pattern' ? item.prompt : <pre style={{ fontSize: 13.5, margin: 0 }}><code>{item.code}</code></pre>}
            </div>
            <div className="opts">
              {item.options.map((o: any, k: number) => {
                const cls = picked ? (o.id === correctId ? 'right' : o.id === picked ? 'wrong' : '') : ''
                return <button key={o.id} className={`opt ${cls}`} disabled={!!picked} onClick={() => choose(o.id)}><kbd>{k + 1}</kbd>{o.label}</button>
              })}
            </div>
            {picked && (
              <div className={`verdict ${picked === correctId ? 'ok' : 'no'}`}>
                <b className={picked === correctId ? 'green' : 'red'}>{picked === correctId ? '✔ Correto.' : `✘ Era ${item.options.find((o: any) => o.id === correctId)?.label}.`}</b>
                <div style={{ marginTop: 6 }}><Markdown text={(item.type === 'pattern' ? '**A pista:** ' + item.clue : item.why) ?? ''} /></div>
                <div className="row" style={{ marginTop: 10 }}><span className="sp" /><button className="btn primary" onClick={next} autoFocus>Próximo</button></div>
              </div>
            )}
          </>
        )}
        {phase === 'speak' && (
          <>
            <div className="label" style={{ marginTop: 10 }}>Para fechar: 3 frases em voz alta</div>
            <SpeechUnsupported />
            <PhraseDrill n={3} compact onFinish={finish} />
            <button className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => finish({ correct: 0, total: 0 })}>pular a fala hoje</button>
          </>
        )}
        {phase === 'done' && (
          <div className="box" style={{ textAlign: 'center', padding: 36 }}>
            <div style={{ fontSize: 38, fontWeight: 700, color: 'var(--bright)' }} className="mono">✔ feito</div>
            <div className="muted" style={{ margin: '6px 0 14px' }}>{results.filter(Boolean).length}/{items.length} no quiz · {Math.round((Date.now() - t0) / 60000)} min · a sequência de dias está garantida.</div>
            <div className="mono" style={{ color: '#e3b341', marginBottom: 16 }}>+{xp} XP</div>
            <Link className="btn" to="/">Voltar para Hoje</Link>
          </div>
        )}
      </div>
    </div>
  )
}
