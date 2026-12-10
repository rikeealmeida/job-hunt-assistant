import { Link } from 'react-router-dom'
import { Bar, Loading, useFetch } from '../components/ui.tsx'

export default function Patterns() {
  const { data, error } = useFetch<any[]>('/patterns')
  if (!data) return <Loading error={error} />
  return (
    <div className="page">
      <div className="hdr">
        <div><h1>Padrões</h1><div className="muted" style={{ marginTop: 4 }}>A trilha sugerida vai de cima para baixo. Os marcados com ★ são o núcleo (os 6 do vídeo).</div></div>
      </div>
      <div className="cards">
        {data.map((p) => (
          <Link key={p.id} to={`/padroes/${p.id}`} className="card">
            <div className="row">
              <span className="mono muted" style={{ fontSize: 12 }}>{String(p.order).padStart(2, '0')}</span>
              <h3>{p.title}</h3>
              {p.core && <span className="amber" title="núcleo">★</span>}
              <span className="sp" />
              <span className="mono muted" style={{ fontSize: 12 }}>{p.mastery === null ? '—' : `${p.mastery}%`}</span>
            </div>
            <div className="muted" style={{ fontSize: 13, margin: '8px 0 10px', minHeight: 40 }}>{p.summary}</div>
            <Bar value={p.mastery} />
            <div className="mono muted" style={{ fontSize: 11.5, marginTop: 8 }}>{p.bigO} · {p.problems} problemas</div>
          </Link>
        ))}
      </div>
    </div>
  )
}
