import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, gained } from '../api.ts'
import { Avatar, Bar, Loading } from '../components/ui.tsx'
import { planStats } from '../lib/view.ts'
import { TASK_LABEL } from '../../shared/studyplan.ts'

const STATUS: Record<string, string> = { active: 'em andamento', done: 'concluído', archived: 'arquivado' }

export default function StudyPlans() {
  const [params] = useSearchParams()
  const [d, setD] = useState<any>()
  useEffect(() => { api('/study-plans').then(setD) }, [])
  if (!d) return <Loading />
  const active = d.plans.filter((p: any) => p.status === 'active')
  const rest = d.plans.filter((p: any) => p.status !== 'active')
  const st = planStats(d.plans)
  const fmt = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '')
  return (
    <div className="page" style={{ maxWidth: 980 }}>
      <div className="hdr">
        <div><h1>Planos de estudo</h1><div className="sub">Um plano por vaga, montado pelo Claude com o que o app tem.</div></div>
        <span className="sp grow" />
        <Link className="btn primary" to="/vagas">+ Novo plano</Link>
      </div>
      {d.plans.length > 0 && (
        <div className="stats">
          <div className="stat"><span>Em andamento</span><b>{st.active}</b></div>
          <div className="stat"><span>Tarefas concluídas</span><b>{st.done} <span className="dim" style={{ fontSize: 14, fontWeight: 500 }}>/ {st.total}</span></b></div>
          <div className="stat"><span>Próxima entrevista</span>{st.nextInterview ? <b>{fmt(st.nextInterview)}</b> : <b className="soft">sem data marcada</b>}</div>
        </div>
      )}
      <LessonReview open={params.get('revisar') === '1'} />
      {!d.plans.length && <div className="empty">Nenhum plano ainda. Vá em <Link to="/vagas">Vagas</Link> e use o botão de plano (▤) numa vaga.</div>}
      {active.length > 0 && <div className="label">Em andamento</div>}
      {active.map((p: any) => <PlanCard key={p.id} p={p} />)}
      {rest.length > 0 && <div className="label" style={{ marginTop: 22 }}>Concluídos e arquivados</div>}
      {rest.map((p: any) => <PlanCard key={p.id} p={p} />)}
    </div>
  )
}

function PlanCard({ p }: { p: any }) {
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0
  const days = p.interviewDate ? Math.ceil((new Date(p.interviewDate + 'T12:00:00').getTime() - Date.now()) / 86400_000) : null
  return (
    <Link to={`/planos/${p.id}`} className="card splan">
      <Avatar name={p.job.company} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="row" style={{ gap: 8 }}>
          <span className="pt">{p.job.title}</span>
          {days !== null && <span className={`pill ${days <= 3 ? 'r' : 'b'}`}>entrevista {days >= 0 ? `em ${days} dia${days === 1 ? '' : 's'}` : 'passou'}</span>}
          {p.status !== 'active' && <span className="pill">{STATUS[p.status]}</span>}
        </div>
        <div className="meta">{p.job.company}{p.version > 1 ? ` · v${p.version}` : ''}{p.titleOnly ? ' · feito só pelo título' : ''}</div>
        {p.next && <div className="next"><span className="mini-tag">próxima</span><span>{TASK_LABEL[p.next.kind] ?? p.next.kind}: {p.next.title}</span></div>}
      </div>
      <div className="plan-prog">{p.done} de {p.total}<Bar value={pct} /></div>
      {p.status === 'active' && <span className="btn sm">Continuar →</span>}
    </Link>
  )
}

/** Revisão espaçada das perguntas das mini-lições. */
function LessonReview({ open }: { open: boolean }) {
  const [items, setItems] = useState<any[]>()
  const [i, setI] = useState(0)
  const [pick, setPick] = useState<number | null>(null)
  useEffect(() => { api('/study-plans/review').then((r) => setItems(r.items)) }, [])
  if (!items?.length) return null
  if (!open && i === 0 && pick === null) return <div className="box row"><span>🧠 {items.length} pergunta{items.length > 1 ? 's' : ''} das mini-lições para revisar.</span><span className="sp grow" /><Link className="btn sm primary" to="/planos?revisar=1">Revisar</Link></div>
  const q = items[i]
  if (!q) return <div className="box">Revisão das mini-lições feita ✔</div>
  async function answer(k: number) {
    setPick(k)
    await api('/study-plans/review', { body: { cardId: q.cardId, correct: k === q.answer } })
    if (k === q.answer) gained(0, 'certo ✔')
  }
  return (
    <div className="box">
      <div className="muted" style={{ fontSize: 12 }}>Revisão · {q.topic} · {i + 1}/{items.length}</div>
      <h3 style={{ margin: '6px 0 10px' }}>{q.q}</h3>
      <div className="quiz-opts">{q.options.map((o: string, k: number) => <button key={k} disabled={pick !== null} className={`btn ${pick !== null && k === q.answer ? 'ok' : pick === k ? 'bad' : ''}`} onClick={() => answer(k)}>{o}</button>)}</div>
      {pick !== null && <><div className="muted" style={{ marginTop: 8, fontSize: 13 }}>{q.explain}</div><button className="btn primary sm" style={{ marginTop: 8 }} onClick={() => { setI(i + 1); setPick(null) }}>próxima →</button></>}
    </div>
  )
}
