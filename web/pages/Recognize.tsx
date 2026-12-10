import { useEffect, useState, useCallback } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, gained } from '../api.ts'
import { Loading, Markdown } from '../components/ui.tsx'

type Item = { type: 'pattern' | 'complexity'; id: string; prompt?: string; code?: string; lang?: string; pattern?: string; answer?: string; clue?: string; why?: string; options: { id: string; label: string }[] }

export default function Recognize() {
  const [sp, setSp] = useSearchParams()
  const modo = sp.get('modo')
  const foco = sp.get('foco')
  const [items, setItems] = useState<Item[]>()
  const [mode, setMode] = useState('recognition')
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [results, setResults] = useState<boolean[]>([])
  const [xp, setXp] = useState<number | null>(null)
  const [patterns, setPatterns] = useState<any[]>([])

  const load = useCallback(() => {
    setItems(undefined); setI(0); setPicked(null); setResults([]); setXp(null)
    const q = modo === 'revisao' ? 'modo=revisao' : modo === 'bigo' ? 'modo=bigo&n=6' : `n=8${foco ? `&foco=${foco}` : ''}`
    api(`/recognition?${q}`).then((d) => { setItems(d.items); setMode(d.mode) })
  }, [modo, foco])
  useEffect(load, [load])
  useEffect(() => { api('/patterns').then(setPatterns) }, [])

  const item = items?.[i]
  const correctId = item ? (item.type === 'pattern' ? item.pattern! : item.answer!) : ''

  const choose = useCallback((id: string) => {
    if (!item || picked) return
    setPicked(id)
    const ok = id === correctId
    setResults((r) => [...r, ok])
    api('/recognition/answer', { body: { itemId: item.id, type: item.type, pattern: item.pattern, correct: ok, mode } })
  }, [item, picked, correctId, mode])

  const next = useCallback(async () => {
    if (!items || !picked) return
    if (i + 1 < items.length) { setI(i + 1); setPicked(null); return }
    const correct = results.filter(Boolean).length
    const r = await api('/rounds/finish', { body: { mode, correct, total: items.length } })
    setXp(r.xp)
    gained(r.xp, `${correct}/${items.length}`)
  }, [items, picked, i, results, mode])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'TEXTAREA' || (e.target as HTMLElement).tagName === 'INPUT') return
      if (!item) return
      const n = Number(e.key)
      if (!picked && n >= 1 && n <= item.options.length) choose(item.options[n - 1].id)
      if (picked && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight')) { e.preventDefault(); next() }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [item, picked, choose, next])

  const title = mode === 'review' ? 'Revisão espaçada' : mode === 'complexity' ? 'Qual a complexidade?' : 'Qual padrão?'

  return (
    <div className="page">
      <div className="drill">
        <div className="hdr">
          <h1>{title}</h1>
          <span className="sp grow" />
          <div className="seg">
            <button className={!modo ? 'on' : ''} onClick={() => setSp({})}>padrões</button>
            <button className={modo === 'bigo' ? 'on' : ''} onClick={() => setSp({ modo: 'bigo' })}>big O</button>
            <button className={modo === 'revisao' ? 'on' : ''} onClick={() => setSp({ modo: 'revisao' })}>revisão</button>
          </div>
          {!modo && (
            <select value={foco ?? ''} onChange={(e) => setSp(e.target.value ? { foco: e.target.value } : {})}>
              <option value="">todos os padrões</option>
              {patterns.map((p) => <option key={p.id} value={p.id}>foco: {p.title}</option>)}
            </select>
          )}
        </div>

        {!items ? <Loading /> : !items.length ? (
          <div className="box empty">{mode === 'review' ? '🎉 Nada para revisar hoje. Os erros dos treinos voltam aqui nos dias certos.' : 'Sem itens.'}<div style={{ marginTop: 12 }}><Link className="btn" to="/reconhecer">Treinar reconhecimento</Link></div></div>
        ) : xp !== null ? (
          <div className="box" style={{ textAlign: 'center', padding: 40 }}>
            <div style={{ fontSize: 42, fontWeight: 700, color: 'var(--bright)' }} className="mono">{results.filter(Boolean).length}/{items.length}</div>
            <div className="muted" style={{ margin: '6px 0 18px' }}>{results.filter(Boolean).length / items.length >= 0.8 ? 'Excelente reconhecimento!' : 'Os erros entraram na revisão espaçada e voltam amanhã.'}</div>
            <div className="mono" style={{ color: '#e3b341', marginBottom: 18 }}>+{xp} XP</div>
            <div className="row" style={{ justifyContent: 'center' }}>
              <button className="btn primary" onClick={load}>Nova rodada</button>
              <Link className="btn" to="/">Voltar para Hoje</Link>
            </div>
          </div>
        ) : item && (
          <>
            <div className="progress-dots">{items.map((_, k) => <i key={k} className={k < results.length ? (results[k] ? 'ok' : 'no') : k === i ? 'cur' : ''} />)}</div>
            <div className="prompt-card">
              {item.type === 'pattern' ? item.prompt : (
                <>
                  <div className="muted" style={{ fontSize: 13, marginBottom: 8 }}>Qual a complexidade {/space\?/.test(item.code ?? '') ? 'de espaço' : 'de tempo'}? <span className="mono">({item.lang})</span></div>
                  <pre style={{ fontSize: 13.5, margin: 0 }}><code>{item.code}</code></pre>
                </>
              )}
            </div>
            <div className="opts">
              {item.options.map((o, k) => {
                const cls = picked ? (o.id === correctId ? 'right' : o.id === picked ? 'wrong' : '') : ''
                return <button key={o.id} className={`opt ${cls}`} disabled={!!picked} onClick={() => choose(o.id)}><kbd>{k + 1}</kbd>{o.label}</button>
              })}
            </div>
            {picked && (
              <div className={`verdict ${picked === correctId ? 'ok' : 'no'}`}>
                <b className={picked === correctId ? 'green' : 'red'}>{picked === correctId ? '✔ Correto.' : `✘ Era ${item.options.find((o) => o.id === correctId)?.label}.`}</b>
                <div style={{ marginTop: 6 }}><Markdown text={(item.type === 'pattern' ? '**A pista:** ' + item.clue : item.why) ?? ''} /></div>
                <div className="row" style={{ marginTop: 10 }}>
                  {item.type === 'pattern' && <Link to={`/padroes/${item.pattern}`} className="btn ghost sm">ver aula do padrão</Link>}
                  <span className="sp" />
                  <button className="btn primary" onClick={next} autoFocus>{i + 1 < items.length ? 'Próximo' : 'Finalizar'} <span className="mono" style={{ opacity: .6, fontSize: 11 }}>↵</span></button>
                </div>
              </div>
            )}
            {!picked && <div className="muted mono" style={{ fontSize: 12, marginTop: 14, textAlign: 'center' }}>atalhos: 1–{item.options.length} para responder · Enter para avançar</div>}
          </>
        )}
      </div>
    </div>
  )
}
