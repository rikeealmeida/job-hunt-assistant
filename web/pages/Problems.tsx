import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Loading, useFetch } from '../components/ui.tsx'

export default function Problems() {
  const { data, error } = useFetch<any[]>('/problems')
  const pats = useFetch<any[]>('/patterns')
  const stats = useFetch<any>('/plans/stats')
  const [pattern, setPattern] = useState('')
  const [status, setStatus] = useState('')
  if (!data || !pats.data) return <Loading error={error} />
  const todayStr = new Date().toLocaleDateString('sv-SE')
  const redoCount = data.filter((p) => p.redoDue && p.redoDue <= todayStr).length
  const pq = stats.data?.perQuestion ?? {}
  const order = Object.fromEntries(pats.data.map((p) => [p.id, p.order]))
  const dOrder = { easy: 0, medium: 1, hard: 2 } as Record<string, number>
  const rows = data
    .filter((p) => !pattern || p.pattern === pattern)
    .filter((p) => !status || (status === 'todo' ? !p.solved : status === 'redo' ? !!p.redoDue && p.redoDue <= todayStr : status === 'mastered' ? p.mastered : p.solved))
    .sort((a, b) => order[a.pattern] - order[b.pattern] || dOrder[a.difficulty] - dOrder[b.difficulty])
  return (
    <div className="page">
      <div className="hdr">
        <h1>Problemas</h1>
        <span className="pill mono">{data.filter((p) => p.solved).length} resolvidos</span>
        <span className="pill mono star">★ {data.filter((p) => p.mastered).length} dominados</span>
        {redoCount > 0 && <span className="pill mono a" style={{ cursor: 'pointer' }} onClick={() => setStatus('redo')}>🔁 {redoCount} para refazer</span>}
        <span className="sp grow" />
        <select value={pattern} onChange={(e) => setPattern(e.target.value)}>
          <option value="">todos os padrões</option>
          {pats.data.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">todos</option><option value="todo">a fazer</option><option value="redo">para refazer</option><option value="done">resolvidos</option><option value="mastered">dominados</option>
        </select>
      </div>
      {stats.data?.total > 0 && (
        <div className="box">
          <div className="row" style={{ gap: 18, flexWrap: 'wrap' }}>
            <h2 className="t" style={{ margin: 0 }}>Roteiro · acerto no 1º envio</h2>
            {([['input', 'o que recebe'], ['ask', 'o que pedem'], ['complexity', 'quanto vale n'], ['pattern', 'padrão']] as const).map(([k, l]) => (
              <span key={k} className="mono" style={{ fontSize: 12.5 }}><span className="muted">{l}</span> <b className={pq[k] === null ? 'dim' : pq[k] >= 70 ? 'green' : pq[k] >= 40 ? '' : 'red'}>{pq[k] === null ? '—' : `${pq[k]}%`}</b></span>
            ))}
            <span className="sp" /><span className="muted mono" style={{ fontSize: 12 }}>{stats.data.correct}/{stats.data.total} planos certos</span>
          </div>
        </div>
      )}
      <div className="box" style={{ padding: 0 }}>
        <table className="t">
          <thead><tr><th style={{ width: 40 }}></th><th>Problema</th><th>Padrão</th><th>Dificuldade</th><th>Refazer</th><th>Envios</th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td style={{ textAlign: 'center' }}>{p.mastered ? <span className="green" title="dominado">★</span> : p.solved ? <span className="green" title="resolvido, ainda não dominado">✔</span> : <span className="dim">○</span>}</td>
                <td><Link to={`/problemas/${p.id}`} style={{ color: 'var(--bright)' }}>{p.title}</Link></td>
                <td className="mono muted" style={{ fontSize: 12 }}>{p.pattern}</td>
                <td className={`mono diff-${p.difficulty}`} style={{ fontSize: 12 }}>{p.difficulty}</td>
                <td className="mono" style={{ fontSize: 12 }}>{p.redoDue ? <span className={p.redoDue <= todayStr ? 'amber' : 'muted'}>{p.redoDue <= todayStr ? 'hoje' : p.redoDue.slice(5).split('-').reverse().join('/')}{p.mastered ? ' (confirmar)' : ''}</span> : ''}</td>
                <td className="mono muted" style={{ fontSize: 12 }}>{p.attempts || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>★ = dominado (sem dicas, sem ver a solução, plano certo e dentro do tempo) · ✔ = resolvido, volta para refazer do zero</div>
    </div>
  )
}
