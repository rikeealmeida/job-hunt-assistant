// Funil de candidaturas (Leva 3): etapas, follow-up em 7 dias e anotações. Nada aqui se candidata por você.
import { PlanButton } from '../components/PlanButton.tsx'
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, gained, put } from '../api.ts'
import { Loading, useFetch } from '../components/ui.tsx'

const ORDER = ['applied', 'interview', 'test', 'offer', 'rejected', 'withdrawn']
const fmt = (d?: string | null) => (d ? d.slice(5).split('-').reverse().join('/') : '')

export function Funnel() {
  const f = useFetch<any>('/applications')
  const [open, setOpen] = useState<string | null>(null)
  if (!f.data) return <Loading error={f.error} />
  const today = new Date().toLocaleDateString('sv-SE')
  const items = f.data.items as any[]
  const stages = f.data.stages as Record<string, string>
  const k = (key: string) => encodeURIComponent(key)
  async function stage(key: string, s: string) { await api(`/applications/${k(key)}/stage`, { body: { stage: s } }); f.reload(); gained(0, `Etapa: ${stages[s]}`) }
  async function followed(key: string) { await api(`/applications/${k(key)}/followup`, { body: {} }); f.reload(); gained(0, 'Follow-up registrado · próximo lembrete em 7 dias') }

  if (!items.length) return <div className="empty">Nenhuma candidatura ainda. Na aba "Melhores", abra a vaga, candidate-se pelo site dela e clique em "✔ Aplicado".</div>
  const active = ORDER.slice(0, 4)
  return (
    <>
      {f.data.due > 0 && <div className="box amber" style={{ fontSize: 13 }}>⏰ {f.data.due} follow-up(s) vencido(s): mande uma mensagem curta ao recrutador e clique em "fiz follow-up".</div>}
      <div className="funnel">
        {active.map((s) => (
          <div key={s} className="fcol">
            <div className="fhead">{stages[s]} <span className="mono dim">{items.filter((a) => a.stage === s).length}</span></div>
            {items.filter((a) => a.stage === s).map((a) => <Card key={a.job_key} a={a} stages={stages} today={today} open={open === a.job_key} toggle={() => setOpen(open === a.job_key ? null : a.job_key)} stage={stage} followed={followed} />)}
          </div>
        ))}
      </div>
      {items.some((a) => !active.includes(a.stage)) && (
        <details style={{ marginTop: 16 }}><summary className="muted">Encerradas ({items.filter((a) => !active.includes(a.stage)).length})</summary>
          <div className="funnel closed">{items.filter((a) => !active.includes(a.stage)).map((a) => <Card key={a.job_key} a={a} stages={stages} today={today} open={open === a.job_key} toggle={() => setOpen(open === a.job_key ? null : a.job_key)} stage={stage} followed={followed} />)}</div>
        </details>
      )}
    </>
  )
}

function Card({ a, stages, today, open, toggle, stage, followed }: any) {
  const [notes, setNotes] = useState<string>(a.notes)
  const t = useRef<any>(undefined)
  const due = a.next_followup && a.next_followup <= today
  return (
    <div className={`fcard ${due ? 'due' : ''}`}>
      <div onClick={toggle} style={{ cursor: 'pointer' }}>
        <b style={{ color: 'var(--bright)', fontSize: 13 }}>{a.title}</b>
        <div className="muted" style={{ fontSize: 12 }}>{a.company} · nota {a.score}</div>
        <div className="mono dim" style={{ fontSize: 11 }}>aplicou {fmt(a.applied_at)}{a.next_followup ? ` · follow-up ${due ? 'VENCIDO' : fmt(a.next_followup)}` : ''}</div>
      </div>
      {open && (
        <div style={{ marginTop: 8 }}>
          <div className="row" style={{ gap: 4 }}>
            <select value={a.stage} onChange={(e) => stage(a.job_key, e.target.value)} style={{ width: 'auto', fontSize: 12 }}>
              {Object.entries(stages).map(([k, l]) => <option key={k} value={k}>{l as string}</option>)}
            </select>
            {a.next_followup && <button className="btn sm" onClick={() => followed(a.job_key)}>fiz follow-up</button>}
          </div>
          <textarea value={notes} placeholder="anotações: recrutador, datas, perguntas que fizeram…" style={{ minHeight: 60, marginTop: 6, fontSize: 12.5 }}
            onChange={(e) => { setNotes(e.target.value); clearTimeout(t.current); const v = e.target.value; t.current = setTimeout(() => put(`/applications/${encodeURIComponent(a.job_key)}/notes`, { notes: v }), 700) }} />
          <div className="row" style={{ marginTop: 6 }}>
            <a className="btn sm" href={a.url} target="_blank" rel="noreferrer">vaga ↗</a>
            <Link className="btn claude sm" to={`/vagas/preparo/${encodeURIComponent(a.job_key)}`}>✦ preparo</Link>
            <PlanButton jobKey={a.job_key} planId={a.plan_id ?? undefined} short={(a.description_len ?? 0) < 300} compact />
          </div>
          <div className="dim" style={{ fontSize: 11, marginTop: 6 }}>{a.history.map((h: any) => `${h.stage === 'followup' ? 'follow-up' : stages[h.stage] ?? h.stage} ${fmt(h.day)}`).join(' → ')}</div>
        </div>
      )}
    </div>
  )
}
