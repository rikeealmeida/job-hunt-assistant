import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, gained } from '../api.ts'
import { ClaudeAction, Loading, timeAgo } from '../components/ui.tsx'
import { PlanButton, plansByJob } from '../components/PlanButton.tsx'

const STATUS: Record<string, [string, string]> = {
  ok: ['aceita TI', 'pos'],
  'sem-ti': ['sem TI na lista', 'zero'],
  'sem-lista-publicada': ['lista de empregadores não publicada', 'neg'],
  'nao-confirmado': ['não confirmado', 'neg'],
}

/** Aba "Programa rural (Canadá)": vagas ✔ e ~ por comunidade + painel das 14 comunidades. */
export function Rural({ onJob }: { onJob: (key: string, status: string) => void }) {
  const [jobs, setJobs] = useState<any[]>()
  const [info, setInfo] = useState<any>()
  const [diffs, setDiffs] = useState<Record<string, any>>({})
  const [plans, setPlans] = useState<Record<string, number>>({})
  useEffect(() => { plansByJob().then(setPlans) }, [])
  const load = () => { api('/rural/jobs').then((r) => setJobs(r.jobs)); api('/rural').then(setInfo) }
  useEffect(load, [])
  if (!jobs || !info) return <Loading />

  const groups = new Map<string, any[]>()
  for (const j of jobs) groups.set(j.rural.communityName, [...(groups.get(j.rural.communityName) ?? []), j])
  const mark = async (key: string, s: string) => { await onJob(key, s); setJobs(jobs.filter((j) => j.key !== key)) }

  async function apply(id: string) {
    await api(`/rural/${id}/apply`, { body: {} })
    setDiffs({ ...diffs, [id]: undefined })
    gained(0, 'Lista gravada e vagas reavaliadas')
    load()
  }
  async function discard(id: string) {
    await api(`/rural/${id}/discard`, { body: {} })
    setDiffs({ ...diffs, [id]: undefined })
  }

  return (
    <div>
      {info.needsRecheck && <div className="rural-warn">O programa virou <b>permanente</b> em 01/01/2027. Há listas conferidas antes disso: use “Reconferir” em cada comunidade. Até lá, as vagas ficam como “~ lista de 2026, reconfirme”.</div>}
      <div className="muted" style={{ fontSize: 12.5, marginBottom: 14 }}>
        <b>✔</b> = comunidade participante + empregador designado + cargo de TI na lista da comunidade + a vaga não exclui estrangeiros. <b>~</b> = falta alguma coisa (o motivo aparece). Listas conferidas em {info.checkedAt}. A candidatura é sempre sua, pelo link.
      </div>

      {!jobs.length && <div className="empty">Nenhuma vaga de TI nas comunidades do programa por enquanto. Clique em “⟳ Atualizar fontes abertas” (inclui o Job Bank do Canadá).</div>}
      {[...groups].map(([name, list]) => (
        <div key={name} style={{ marginBottom: 18 }}>
          <div className="label">{name} · {list.length}</div>
          {list.map((j) => (
            <div key={j.key} className="job">
              <div className={`big ${j.rural.status === 'eligible' ? 'green' : 'amber'}`}>{j.score}<small>/100</small></div>
              <div style={{ minWidth: 0 }}>
                <h3><span className={`rural-badge ${j.rural.status}`}>{j.rural.status === 'eligible' ? '✔ Programa rural' : '~ Quase'}</span> {j.title}</h3>
                <div className="muted" style={{ fontSize: 13 }}>{j.company} · {j.location} · <span className="mono" style={{ fontSize: 11.5 }}>{j.source}</span> · {timeAgo(j.posted_at)} · NOC {j.rural.nocs.join(', ')}</div>
                {j.rural.missing.length > 0 && <ul className="rural-missing">{j.rural.missing.map((m: string, k: number) => <li key={k}>{m}</li>)}</ul>}
                <div className="chips">{j.reasons.filter((r: any) => !/programa rural/.test(r.label)).map((r: any, k: number) => <span key={k} className={`chip ${r.delta > 0 ? 'pos' : r.delta < 0 ? 'neg' : 'zero'}`}>{r.label}{r.delta ? ` ${r.delta > 0 ? '+' : ''}${r.delta}` : ''}</span>)}</div>
              </div>
              <div className="acts">
                <a className="btn primary sm" href={j.url} target="_blank" rel="noreferrer">Abrir vaga ↗</a>
                <button className="btn sm" title="Marque depois de se candidatar pelo site da vaga" onClick={() => mark(j.key, 'applied')}>✔ Aplicado</button>
                <button className="btn ghost sm" onClick={() => mark(j.key, 'discarded')}>✕ Descartar</button>
                <Link className="btn claude sm" to={`/vagas/preparo/${encodeURIComponent(j.key)}`}>✦ Preparar</Link>
                <PlanButton jobKey={j.key} planId={plans[j.key]} short={(j.description ?? '').length < 300} />
              </div>
            </div>
          ))}
        </div>
      ))}

      <h2 style={{ margin: '26px 0 10px' }}>Comunidades</h2>
      <div className="rural-grid">
        {info.communities.map((c: any) => {
          const [st, cls] = STATUS[c.status] ?? [c.status, 'zero']
          const d = diffs[c.id]
          return (
            <div key={c.id} className="card rural-card">
              <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                <b>{c.name}</b><span className="muted">{c.province}</span><span className="sp grow" /><span className={`chip ${cls}`}>{st}</span>
              </div>
              <div style={{ fontSize: 12.5, marginTop: 6 }}>
                {c.techOccupations.length ? c.techOccupations.map((o: any) => (
                  <div key={o.noc}><span className="mono">{o.noc}</span> {o.title}{o.caveat && <span className="neg-text" title={o.caveat}> · ressalva ⚠</span>}{o.note && <span className="muted" title={o.note}> · obs.</span>}</div>
                )) : <div className="muted">nenhuma profissão de TI</div>}
              </div>
              <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                {c.employersCount} empregadores designados{c.employersComplete ? '' : ' (lista incompleta)'} · conferido em {c.checkedAt}
              </div>
              <div style={{ fontSize: 12, marginTop: 4, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {Object.entries(c.links ?? {}).filter(([, u]) => typeof u === 'string' && (u as string).startsWith('https://')).slice(0, 4).map(([k, u]) => <a key={k} href={u as string} target="_blank" rel="noreferrer">{k} ↗</a>)}
              </div>
              {c.notes && <details style={{ fontSize: 12, marginTop: 4 }}><summary>notas</summary>{c.notes}</details>}
              <div style={{ marginTop: 8 }}>
                <ClaudeAction className="sm" label="Reconferir" path={`/rural/${c.id}/check`} defaultModel="sonnet" body={() => ({})} onDone={(r) => r.ok && setDiffs({ ...diffs, [c.id]: r })} />
              </div>
              {d && (
                <div className="rural-diff">
                  {!d.diff.changed ? <div>Nada mudou nas páginas oficiais.</div> : <>
                    {d.diff.status && <div>status: {d.diff.status.from} → <b>{d.diff.status.to}</b></div>}
                    {(d.diff.occupations.added.length > 0 || d.diff.occupations.removed.length > 0) && <div>profissões de TI: {d.diff.occupations.added.map((n: string) => <span key={n} className="pos-text"> +{n}</span>)}{d.diff.occupations.removed.map((n: string) => <span key={n} className="neg-text"> −{n}</span>)}</div>}
                    {d.diff.employers.added.length > 0 && <details><summary className="pos-text">+{d.diff.employers.added.length} empregadores</summary>{d.diff.employers.added.join(' · ')}</details>}
                    {d.diff.employers.removed.length > 0 && <details><summary className="neg-text">−{d.diff.employers.removed.length} empregadores</summary>{d.diff.employers.removed.join(' · ')}</details>}
                  </>}
                  {d.notes && <div className="muted" style={{ marginTop: 4 }}>{d.notes}</div>}
                  <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                    <button className="btn primary sm" onClick={() => apply(c.id)}>Gravar</button>
                    <button className="btn ghost sm" onClick={() => discard(c.id)}>Descartar</button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
