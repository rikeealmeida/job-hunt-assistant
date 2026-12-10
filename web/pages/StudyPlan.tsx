import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, gained } from '../api.ts'
import { Avatar, Bar, ClaudeAction, Loading } from '../components/ui.tsx'
import { taskHref, TASK_LABEL } from '../../shared/studyplan.ts'

export default function StudyPlan() {
  const { id } = useParams()
  const nav = useNavigate()
  const [p, setP] = useState<any>()
  const [err, setErr] = useState<string>()
  const load = () => api(`/study-plans/${id}`).then(setP).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [id])
  if (!p) return <Loading error={err} />

  const setStatus = async (taskId: number, status: string) => {
    await api(`/study-plans/tasks/${taskId}/status`, { body: { status } })
    if (status === 'done') gained(0, 'tarefa feita ✔')
    load()
  }
  const setDate = async (date: string) => { await api(`/study-plans/${p.id}/date`, { body: { date } }); load() }
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0
  const cut = p.steps.flatMap((s: any) => s.tasks).filter((t: any) => t.status === 'cut')

  return (
    <div className="page" style={{ maxWidth: 980 }}>
      <div className="crumb"><Link to="/planos">← Planos de estudo</Link></div>
      <div className="plan-head">
        <Avatar name={p.job.company} />
        <div style={{ minWidth: 0 }}>
          <h1>{p.job.title}</h1>
          <div className="sub" style={{ marginTop: 2 }}>{p.job.company}{p.status !== 'active' ? ` · ${p.status === 'done' ? 'concluído 🎉' : 'arquivado'}` : ''}</div>
        </div>
        <div className="acts">
          <a className="btn sm" href={p.job.url} target="_blank" rel="noreferrer">Vaga ↗</a>
          <Link className="btn claude sm" to={`/vagas/preparo/${encodeURIComponent(p.jobKey)}`}>✦ Currículo e carta</Link>
        </div>
      </div>
      <div className="plan-progress">
        <Bar value={pct} />
        <span className="muted" style={{ fontSize: 12.5, whiteSpace: 'nowrap' }}>{p.done} de {p.total} tarefas · {pct}% · v{p.version} · {p.model}</span>
      </div>
      {p.titleOnly && <div className="rural-warn">Plano feito <b>só pelo título</b> da vaga (veio sem descrição). Se conseguir o texto da vaga, gere de novo colando a descrição.</div>}

      <div className="box">
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <b>Entrevista:</b>
          <input type="date" value={p.interviewDate ?? ''} onChange={(e) => setDate(e.target.value)} style={{ width: 'auto' }} />
          {p.interviewDate && <button className="btn ghost sm" onClick={() => setDate('')}>tirar data</button>}
          <span className="sp grow" />
          {p.interviewDate && p.status === 'active' && <ClaudeAction className="sm" label="Reorganizar até a entrevista" path={`/study-plans/${p.id}/reorg`} defaultModel="opus" body={() => ({})} onDone={(r) => r.ok && load()} />}
        </div>
        {!p.interviewDate && <div className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>Opcional. Sem data, siga as etapas no seu ritmo. Com data, o Claude pode reorganizar o que falta para caber até lá.</div>}
        {p.reorg && (
          <div className="rural-diff">
            <div><b>Proposta:</b> {p.reorg.note}</div>
            <ol style={{ margin: '6px 0', paddingLeft: 20 }}>{p.reorg.orderTitles.slice(0, 12).map((t: string, i: number) => <li key={i}>{t}</li>)}</ol>
            {p.reorg.orderTitles.length > 12 && <div className="muted">… e mais {p.reorg.orderTitles.length - 12}</div>}
            {p.reorg.cutTitles.length > 0 && <div className="neg-text">Ficariam ocultas: {p.reorg.cutTitles.join(' · ')}</div>}
            <div className="row" style={{ gap: 6, marginTop: 8 }}>
              <button className="btn primary sm" onClick={async () => { await api(`/study-plans/${p.id}/reorg/apply`, { body: {} }); gained(0, 'Plano reorganizado'); load() }}>Aceitar</button>
              <button className="btn ghost sm" onClick={async () => { await api(`/study-plans/${p.id}/reorg/discard`, { body: {} }); load() }}>Descartar</button>
            </div>
          </div>
        )}
      </div>

      {(p.summary.asks.length > 0 || p.summary.strengths.length > 0) && (
        <div className="plan-summary">
          <div className="box"><h3>O que a vaga pede</h3><ul>{p.summary.asks.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></div>
          <div className="box"><h3>Onde você está forte</h3><ul>{p.summary.strengths.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></div>
        </div>
      )}
      {p.summary.gaps.length > 0 && (
        <details className="box gaps">
          <summary>Lacunas ({p.summary.gaps.length}) — o que falta para essa vaga</summary>
          <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13 }}>{p.summary.gaps.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>
        </details>
      )}

      {p.steps.map((s: any, si: number) => {
        const visible = s.tasks.filter((t: any) => t.status !== 'cut')
        if (!visible.length) return null
        const done = visible.filter((t: any) => t.status === 'done').length
        return (
          <div key={si} className="plan-step">
            <div className="label"><span>{si + 1}. {s.title}</span><span className="sp" /><span className="muted" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 500 }}>{done} de {visible.filter((t: any) => t.status !== 'skipped').length}</span></div>
            {s.goal && <div className="muted" style={{ fontSize: 13, margin: '-4px 0 8px' }}>{s.goal}</div>}
            {visible.map((t: any) => (
              <div key={t.id} className={`plan-task ${t.status}`}>
                <span className="check">{t.status === 'done' ? '✓' : t.status === 'skipped' ? '⤼' : ''}</span>
                <div style={{ minWidth: 0 }}>
                  <div><span className="mini-tag">{TASK_LABEL[t.kind] ?? t.kind}</span> <Link to={taskHref({ kind: t.kind, ref: t.ref, planId: p.id, taskId: t.id })}>{t.title}</Link></div>
                  {t.why && <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>{t.why}</div>}
                </div>
                <div className="acts row" style={{ gap: 4 }}>
                  {t.status === 'todo' && <>
                    <Link className="btn primary sm" to={taskHref({ kind: t.kind, ref: t.ref, planId: p.id, taskId: t.id })}>Abrir</Link>
                    <button className="btn ghost sm" title="marcar como feita" onClick={() => setStatus(t.id, 'done')}>✔</button>
                    <button className="btn ghost sm" title="pular (sai da contagem)" onClick={() => setStatus(t.id, 'skipped')}>pular</button>
                  </>}
                  {t.status !== 'todo' && <button className="btn ghost sm" onClick={() => setStatus(t.id, 'todo')}>desfazer</button>}
                </div>
              </div>
            ))}
          </div>
        )
      })}
      {cut.length > 0 && <details className="muted" style={{ fontSize: 13 }}><summary>{cut.length} tarefa{cut.length > 1 ? 's' : ''} oculta{cut.length > 1 ? 's' : ''} pela reorganização</summary>{cut.map((t: any) => <div key={t.id}>{TASK_LABEL[t.kind]}: {t.title}</div>)}</details>}
      {p.dropped.length > 0 && <details className="muted" style={{ fontSize: 12.5, marginTop: 8 }}><summary>{p.dropped.length} sugestão(ões) do Claude descartada(s) por não existir no app</summary>{p.dropped.map((d: any, i: number) => <div key={i}>{d.type}: {d.ref ?? '—'} {d.why ? `· ${d.why}` : ''}</div>)}</details>}

      <div className="row" style={{ gap: 8, marginTop: 22 }}>
        <ClaudeAction className="sm" label="Gerar de novo" path="/study-plans/generate" defaultModel="opus" body={() => ({ jobKey: p.jobKey })} onDone={(r) => r.ok && nav(`/planos/${r.planId}`)} />
        {p.status !== 'archived' && <button className="btn ghost sm" onClick={async () => { await api(`/study-plans/${p.id}/archive`, { body: {} }); nav('/planos') }}>Arquivar</button>}
      </div>
    </div>
  )
}
