import { Link } from 'react-router-dom'
import { Loading, useFetch } from '../components/ui.tsx'

export default function Challenges() {
  const { data, error } = useFetch<any[]>('/challenges')
  if (!data) return <Loading error={error} />
  return (
    <div className="page" style={{ maxWidth: 900 }}>
      <div className="hdr"><div><h1>Desafios</h1><div className="muted" style={{ marginTop: 4 }}>Desafios estilo tech lead da pasta <code>challenges/</code>. Os arquivos continuam sendo a fonte da verdade: dá pra editar aqui ou no VS Code.</div></div></div>
      {data.map((c) => (
        <Link key={c.id} to={`/desafios/${c.id}`} className="list-item" style={{ padding: '14px 16px' }}>
          <span className="mono muted">#{String(c.number).padStart(2, '0')}</span>
          <b style={{ color: 'var(--bright)' }}>{c.title}</b>
          <span className="sp" />
          {c.langs.map((l: string) => <span key={l} className="pill mono">{l}</span>)}
          {c.hasReview ? <span className="pill g">review ✔</span> : <span className="pill">sem review</span>}
        </Link>
      ))}
      <div className="muted" style={{ fontSize: 13, marginTop: 16 }}>Novos desafios: peça ao Claude Code "cria o desafio #03 sobre …". Ele cria a pasta no mesmo formato e o desafio aparece aqui.</div>
    </div>
  )
}
