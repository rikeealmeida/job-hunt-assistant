import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, gained } from '../api.ts'
import { ClaudeAction, InfoTip, Loading, Menu, ScoreRing, timeAgo } from '../components/ui.tsx'
import { Funnel } from './Funnel.tsx'
import { Rural } from './Rural.tsx'
import { PlanButton, plansByJob } from '../components/PlanButton.tsx'
import { JobFilters, isFiltered, useJobBrowse } from '../components/JobFilters.tsx'

export default function Jobs() {
  const [params, setParams] = useSearchParams()
  const aba = params.get('aba')
  const status = (aba === 'funil' ? 'applied' : aba === 'descartadas' ? 'discarded' : aba === 'rural' ? 'rural' : 'new') as 'new' | 'applied' | 'discarded' | 'rural'
  const setStatus = (s: string) => setParams(s === 'applied' ? { aba: 'funil' } : s === 'discarded' ? { aba: 'descartadas' } : s === 'rural' ? { aba: 'rural' } : {})
  const [d, setD] = useState<any>()
  const [refreshing, setRefreshing] = useState(false)
  const [plans, setPlans] = useState<Record<string, number>>({})
  useEffect(() => { plansByJob().then(setPlans) }, [status])
  const [sp, setSp] = useState<any>()
  const [spBusy, setSpBusy] = useState(false)
  useEffect(() => { api('/sponsors').then(setSp) }, [])
  async function refreshSp() {
    setSpBusy(true)
    try { setSp(await api('/sponsors/refresh', { body: {} })); gained(0, 'Listas de patrocinadoras atualizadas'); load() } finally { setSpBusy(false) }
  }

  const [tick, setTick] = useState(0)
  const br = useJobBrowse(tick)
  const load = () => { setTick((t) => t + 1); return api(`/jobs?status=${status === 'rural' ? 'new' : status}`).then(setD) }
  useEffect(() => { load() }, [status])
  useEffect(() => {
    if (!d?.refreshing) return
    const t = setTimeout(load, 3000)
    return () => clearTimeout(t)
  }, [d])

  async function refresh() {
    setRefreshing(true)
    try {
      const r = await api('/jobs/refresh', { body: {} })
      const fails = Object.entries(r.sources).filter(([, v]: any) => !v.ok).map(([k]) => k)
      gained(0, fails.length ? `Atualizado (falharam: ${fails.join(', ')})` : 'Vagas atualizadas')
      load()
    } finally { setRefreshing(false) }
  }
  async function setJob(key: string, s: string) {
    await api(`/jobs/${encodeURIComponent(key)}/status`, { body: { status: s } })
    if (status === 'rural') { gained(0, s === 'applied' ? 'Marcada como aplicada ✔' : 'Descartada'); return }
    if (status === 'new') br.remove(key)
    else setD({ ...d, jobs: d.jobs.filter((j: any) => j.key !== key) })
    gained(0, s === 'applied' ? 'Marcada como aplicada ✔' : s === 'discarded' ? 'Descartada' : 'Restaurada')
  }

  if (!d) return <Loading />
  const sources = d.last ? Object.entries(d.last.sources) : []
  const list: any[] = status === 'new' ? br.data?.jobs ?? [] : d.jobs
  const topMode = status === 'new' && !isFiltered(br.f) && br.f.sort === 'score'

  const okSources = sources.filter(([, v]: any) => v.ok).length
  const browsers = [['linkedin', 'LinkedIn', d.linkedin], ['indeed', 'Indeed', d.browser?.indeed], ['google', 'Google Vagas', d.browser?.google], ['glassdoor', 'Glassdoor', d.browser?.glassdoor]] as const
  const counts: Record<string, number | undefined> = { new: br.data?.total, discarded: status === 'discarded' ? d.jobs.length : undefined }
  const readDone = (r: any) => { gained(0, r.text?.slice(0, 160)); load() }

  return (
    <div className="page" style={{ maxWidth: 1080 }}>
      <div className="hdr">
        <div>
          <h1>Vagas</h1>
          <div className="jobs-sub">
            {br.data ? `${br.data.total} vagas abertas · ` : ''}{d.last ? `${okSources}/${sources.length} fontes · atualizado ${timeAgo(d.last.at)}` : 'fontes nunca atualizadas'}
            <InfoTip label="Status das fontes">
              <p><b>Lidas pelo Claude no Chrome:</b>{browsers.map(([k, name, x]: any) => (
                <span key={k}>{' · '}{name}: {!x ? 'nunca' : <>{timeAgo(x.at)} {x.ok ? `(${x.count ?? 0})` : x.count ? <span className="amber" title={x.error ?? ''}>(parcial: {x.count})</span> : <span className="red" title={x.error ?? ''}>(falhou)</span>}</>}</span>
              ))}</p>
              {sp && <p><b>Patrocinadoras na Europa</b> (listas oficiais):{(['NL', 'IE', 'PT'] as const).map((c) => {
                const x = sp.countries?.[c]
                const name = { NL: 'Holanda (IND)', IE: 'Irlanda (permits)', PT: 'Portugal (Tech Visa)' }[c]
                return <span key={c}>{' · '}{x?.url ? <a href={x.url} target="_blank" rel="noreferrer">{name}</a> : name}: {x ? `${x.count.toLocaleString('pt-BR')}${x.error ? ' ⚠' : ''}` : '—'}</span>
              })} · {sp.updatedAt ? `conferidas em ${sp.updatedAt}` : 'nunca baixadas'}</p>}
              <p>O LinkedIn e os outros sites são lidos pelo Claude no seu Google Chrome já logado (extensão Claude in Chrome; o Arc não funciona), em ritmo humano e <b>só leitura</b>. A candidatura é sempre feita por você, pelo link.</p>
            </InfoTip>
          </div>
        </div>
        <span className="sp grow" />
        <button className="btn" disabled={refreshing || d.refreshing} onClick={refresh}>{refreshing || d.refreshing ? 'buscando…' : '⟳ Atualizar fontes'}</button>
        <Menu label={<>✦ Ler no Chrome <span className="dim">▾</span></>} className="btn claude" title="Ler vagas no Chrome com o Claude">
          {() => <>
            <div className="menu-note">O Claude abre o site no seu Chrome logado e só lê. Escolha o modelo ao lado.</div>
            <ClaudeAction variant="menuItem" icon="◈" label="LinkedIn" path="/jobs/linkedin" defaultModel="sonnet" body={() => ({})} onDone={readDone} />
            {([['indeed', 'Indeed'], ['google', 'Google Vagas'], ['glassdoor', 'Glassdoor']] as const).map(([k, name]) => (
              <ClaudeAction key={k} variant="menuItem" icon="◈" label={name} path={`/jobs/browser/${k}`} defaultModel="sonnet" body={() => ({})} onDone={readDone} />
            ))}
            <div className="menu-sep" />
            <button className="menu-item" disabled={spBusy || sp?.running} onClick={refreshSp}>⟳ {spBusy || sp?.running ? 'baixando listas…' : 'Atualizar listas de patrocinadoras'}</button>
          </>}
        </Menu>
      </div>
      <div className="tabs">
        {([['new', 'Melhores'], ['rural', 'Programa rural (Canadá)'], ['applied', 'Funil de candidaturas'], ['discarded', 'Descartadas']] as const).map(([k, l]) => (
          <button key={k} className={status === k ? 'on' : ''} onClick={() => setStatus(k)}>{l}{counts[k] !== undefined && <span className="n">{counts[k]}</span>}</button>
        ))}
      </div>
      {status === 'applied' ? <Funnel /> : status === 'rural' ? <Rural onJob={setJob} /> : <>
      {status === 'new' && <JobFilters f={br.f} setF={br.setF} facets={br.data?.facets} />}
      {status === 'new' && br.data && (
        <div className="count">
          <span>Mostrando <b>{br.data.jobs.length}</b> de <b>{br.data.total}</b></span>
          {isFiltered(br.f) && <button className="btn ghost sm" onClick={br.clear}>Limpar filtros</button>}
          {br.loading && <span className="muted">carregando…</span>}
          <span className="sp" />
          <span>Ordenar</span>
          <select value={br.f.sort} onChange={(e) => br.setF({ ...br.f, sort: e.target.value as 'score' | 'recent' })}>
            <option value="score">Nota</option>
            <option value="recent">Mais recentes</option>
          </select>
        </div>
      )}
      {list.length === 0 && <div className="empty">{d.refreshing ? 'Buscando vagas nas fontes…' : status === 'new' ? (br.data ? (isFiltered(br.f) ? 'Nenhuma vaga com esses filtros.' : 'Nenhuma vaga. Clique em atualizar.') : 'Carregando…') : 'Nada aqui ainda.'}</div>}
      {topMode && list.length > 0 && <div className="label">Top 5</div>}
      {list.map((j: any, i: number) => (
        <div key={j.key}>
          {topMode && i === 5 && <div className="label" style={{ marginTop: 22 }}>Mais vagas</div>}
          <div className={`job ${topMode && i < 5 ? 'top' : ''}`}>
            <ScoreRing value={j.score} />
            <div className="body">
              <h3>
                {j.title}
                {j.rural && <span className={`tag-badge ${j.rural.status === 'eligible' ? 'ok' : 'warn'}`}>{j.rural.status === 'eligible' ? '✔ Programa rural' : '~ Quase rural'}</span>}
                {j.sponsor && <span className="tag-badge" title={`${j.sponsor.name} — lista oficial`}>{{ NL: '🇳🇱 Patrocina visto', IE: '🇮🇪 Patrocinou visto', PT: '🇵🇹 Tech Visa' }[j.sponsor.country as 'NL' | 'IE' | 'PT']}</span>}
              </h3>
              <div className="meta">{j.company} · {j.location?.slice(0, 90) || '—'} · {j.source} · {timeAgo(j.posted_at)}</div>
              <div className="chips">{j.reasons.map((r: any, k: number) => <span key={k} className={`chip ${r.delta > 0 ? 'pos' : r.delta < 0 ? 'neg' : 'zero'}`}>{r.label}{r.delta ? ` ${r.delta > 0 ? '+' : ''}${r.delta}` : ''}</span>)}</div>
              {j.description && <details><summary>descrição</summary>{j.description}</details>}
            </div>
            <div className="acts">
              <PlanButton icon jobKey={j.key} planId={plans[j.key]} short={(j.description ?? '').length < 300} />
              <Link className="btn ghost icon" to={`/vagas/preparo/${encodeURIComponent(j.key)}`} title="Preparar currículo e carta" aria-label="Preparar currículo e carta">✦</Link>
              <Menu label="⋯" title="Mais ações">
                {(close) => <>
                  <button className="menu-item" title="Marque depois de se candidatar pelo site da vaga" onClick={() => { close(); setJob(j.key, 'applied') }}>✔ Marcar como aplicado</button>
                  {status !== 'new' && <button className="menu-item" onClick={() => { close(); setJob(j.key, 'new') }}>↺ Restaurar</button>}
                  {status !== 'discarded' && <button className="menu-item danger" onClick={() => { close(); setJob(j.key, 'discarded') }}>✕ Descartar</button>}
                </>}
              </Menu>
              <a className="btn primary sm" href={j.url} target="_blank" rel="noreferrer">Abrir vaga ↗</a>
            </div>
          </div>
        </div>
      ))}
      {status === 'new' && br.data && br.data.jobs.length < br.data.total && <div className="more"><button className="btn" disabled={br.loading} onClick={br.more}>{br.loading ? 'carregando…' : `Carregar mais ${Math.min(50, br.data.total - br.data.jobs.length)}`}</button></div>}
      </>}
    </div>
  )
}
