import { Link, useParams } from 'react-router-dom'
import { Loading, Markdown, useFetch } from '../components/ui.tsx'

export default function SystemDesign() {
  const { data, error } = useFetch<any>('/system-design')
  if (!data) return <Loading error={error} />
  const track = (t: string) => data.challenges.filter((c: any) => c.track === t)
  const Item = ({ c }: { c: any }) => (
    <Link to={`/system-design/${c.id}`} className="list-item">
      <span className={c.reviewed ? 'green' : 'dim'}>{c.reviewed ? '✔' : '○'}</span>
      <span>{c.title}</span><span className="sp" /><span className={`mono diff-${c.difficulty}`} style={{ fontSize: 12 }}>{c.difficulty}</span>
    </Link>
  )
  return (
    <div className="page">
      <div className="hdr"><div><h1>System Design</h1><div className="muted" style={{ marginTop: 4 }}>Entrevista de 45 min: requisitos → estimativas → API → dados → diagrama → gargalos. Desenhe no quadro e peça a avaliação do Claude.</div></div></div>
      <div className="grid2">
        <div>
          <div className="box"><h2 className="t">📱 Mobile System Design</h2>{track('mobile').map((c: any) => <Item key={c.id} c={c} />)}</div>
          <div className="box"><h2 className="t">🖥 Backend clássico</h2>{track('backend').map((c: any) => <Item key={c.id} c={c} />)}</div>
        </div>
        <div className="box">
          <h2 className="t">Fundamentos</h2>
          {data.fundamentals.map((f: any) => (
            <Link key={f.id} to={`/system-design/fundamentos/${f.id}`} className="list-item"><span className="mono muted" style={{ fontSize: 12 }}>{String(f.order).padStart(2, '0')}</span>{f.title}</Link>
          ))}
        </div>
      </div>
    </div>
  )
}

export function Fundamental() {
  const { id } = useParams()
  const { data, error } = useFetch<any>(`/system-design/fundamentals/${id}`, [id])
  if (!data) return <Loading error={error} />
  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <div className="crumb"><Link to="/system-design">system design</Link> / fundamentos</div>
      <div className="hdr"><h1>{data.title}</h1></div>
      <div className="box"><Markdown text={data.body} /></div>
    </div>
  )
}
