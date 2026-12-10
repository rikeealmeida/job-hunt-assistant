// Preparo por vaga (Leva 3): plano de estudo + currículo e carta editáveis → PDF para enviar manualmente.
import { PlanButton } from '../components/PlanButton.tsx'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, gained } from '../api.ts'
import { ClaudeAction, Loading, Markdown, useFetch } from '../components/ui.tsx'

export default function JobPrep() {
  const { key = '' } = useParams()
  const k = encodeURIComponent(key)
  const d = useFetch<any>(`/prep/${k}`)
  const [tab, setTab] = useState<'plano' | 'curriculo' | 'carta'>('plano')
  const [resume, setResume] = useState('')
  const [letter, setLetter] = useState('')
  const [busy, setBusy] = useState(false)
  const [v, setV] = useState(0)
  const t = useRef<any>(undefined)
  useEffect(() => { if (d.data?.prep) { setResume(d.data.prep.resume_md); setLetter(d.data.prep.letter_md) } }, [d.data?.prep?.updated])
  if (!d.data) return <Loading error={d.error} />
  const { job, prep, files, hasResume } = d.data
  const save = (r: string, l: string) => { clearTimeout(t.current); t.current = setTimeout(() => api(`/prep/${k}`, { method: 'PUT', body: { resume_md: r, letter_md: l } }), 600) }
  async function pdf() {
    setBusy(true)
    try {
      clearTimeout(t.current)
      await api(`/prep/${k}`, { method: 'PUT', body: { resume_md: resume, letter_md: letter } })
      const r = await api(`/prep/${k}/pdf`, { body: {} })
      d.setData(r); setV((x) => x + 1)
      gained(0, 'PDFs gerados. Revise antes de enviar.')
    } catch (e: any) { gained(0, `Erro: ${e.message}`) } finally { setBusy(false) }
  }
  return (
    <div className="page" style={{ maxWidth: 1100 }}>
      <div className="hdr">
        <Link to="/vagas" className="muted">← vagas</Link>
        <div><h1 style={{ margin: 0 }}>Preparo: {job.title}</h1><div className="muted" style={{ fontSize: 13 }}>{job.company} · {job.location}</div></div>
        <span className="sp grow" />
        <a className="btn" href={job.url} target="_blank" rel="noreferrer">Abrir vaga ↗</a>
      </div>
      <div className="muted" style={{ fontSize: 12.5, margin: '-8px 0 14px' }}>O Claude só sugere. Você revisa, gera os PDFs e se candidata <b>manualmente</b> pelo link da vaga.</div>
      {!hasResume && <div className="box red">Falta o currículo base em <span className="mono">data/resume.md</span>.</div>}
      <div className="box">
        <div className="row">
          <ClaudeAction label={prep ? 'Gerar de novo' : 'Preparar para esta vaga'} path={`/prep/${k}/generate`} defaultModel="sonnet" disabled={!hasResume} body={() => ({})} onDone={(r) => { if (r.ok) { d.setData(r); setResume(r.prep.resume_md); setLetter(r.prep.letter_md) } }} />
          {prep && <span className="dim" style={{ fontSize: 12 }}>gerado {prep.updated} ({prep.model})</span>}
          <span className="sp" />
          {prep && <button className="btn primary" disabled={busy} onClick={pdf}>{busy ? 'gerando PDFs…' : '⎙ Gerar PDFs'}</button>}
          {files.includes('curriculo.pdf') && <a className="btn sm" href={`/api/prep/${k}/files/curriculo.pdf?v=${v}`} target="_blank" rel="noreferrer">currículo.pdf ↗</a>}
          {files.includes('carta.pdf') && <a className="btn sm" href={`/api/prep/${k}/files/carta.pdf?v=${v}`} target="_blank" rel="noreferrer">carta.pdf ↗</a>}
        </div>
      </div>
      {prep && (
        <>
          <div className="tabs">
            {([['plano', 'Plano de estudo'], ['curriculo', 'Currículo ajustado'], ['carta', 'Carta']] as const).map(([x, l]) => <button key={x} className={tab === x ? 'on' : ''} onClick={() => setTab(x)}>{l}</button>)}
          </div>
          {tab === 'plano' && <div className="box"><div className="rural-warn" style={{ marginBottom: 12 }}>📚 O plano completo, com tarefas no app e progresso, fica em <b>Planos de estudo</b>: <PlanLink jobKey={key} /></div><Markdown text={prep.plan} />{prep.notes && <><h3>O que o Claude mudou e o que falta</h3><Markdown text={prep.notes} /></>}</div>}
          {tab === 'curriculo' && (
            <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <textarea className="mono" style={{ minHeight: 640, fontSize: 12 }} value={resume} onChange={(e) => { setResume(e.target.value); save(e.target.value, letter) }} />
              <div className="box paper"><Markdown text={resume} /></div>
            </div>
          )}
          {tab === 'carta' && (
            <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <textarea style={{ minHeight: 480, fontSize: 13 }} value={letter} onChange={(e) => { setLetter(e.target.value); save(resume, e.target.value) }} />
              <div className="box paper"><Markdown text={letter} /><div className="dim" style={{ fontSize: 12 }}>{letter.trim().split(/\s+/).length} palavras</div></div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function PlanLink({ jobKey }: { jobKey: string }) {
  const [info, setInfo] = useState<any>()
  useEffect(() => { api(`/study-plans/job/${encodeURIComponent(jobKey)}`).then(setInfo) }, [jobKey])
  if (!info) return null
  return <PlanButton jobKey={jobKey} planId={info.planId ?? undefined} short={info.short} />
}
