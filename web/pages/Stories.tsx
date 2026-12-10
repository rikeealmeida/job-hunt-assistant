// Banco de histórias STAR (Leva 2): cadastrar histórias reais, ligar a perguntas e treinar contando em voz alta.
import { useEffect, useState } from 'react'
import { api, gained } from '../api.ts'
import { ClaudeAction, FeedbackList, Loading, useFetch } from '../components/ui.tsx'
import { MetricsLine, SpeechBox, SpeechUnsupported, uploadAudio, useSpeech, type SpeechResult } from '../components/Speech.tsx'

const THEMES = ['leadership', 'conflict', 'failure', 'deadline', 'ownership', 'impact', 'mentoring', 'technical', 'ambiguity', 'feedback']
const EMPTY = { title: '', situation: '', task: '', action: '', result: '', metrics: '', themes: [] as string[] }

export function StoryBank() {
  const st = useFetch<any>('/stories')
  const qs = useFetch<any[]>('/behavioral')
  const [edit, setEdit] = useState<any>(null)
  if (!st.data || !qs.data) return <Loading error={st.error ?? qs.error} />
  const stories = st.data.stories as any[]
  const links = st.data.links as Record<string, { storyId: number; source: string }>

  async function save() {
    if (!edit.title.trim()) return
    await api('/stories', { body: edit })
    setEdit(null)
    st.reload()
    gained(0, 'história salva')
  }
  async function remove(id: number) {
    await api(`/stories/${id}`, { method: 'DELETE' })
    st.reload()
  }
  async function link(qid: string, storyId: string) {
    const r = await api(`/stories/links/${qid}`, { method: 'PUT', body: { storyId: storyId || null } })
    st.setData({ ...st.data, links: r.links })
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, alignItems: 'start' }}>
      <div>
        <div className="box">
          <div className="row" style={{ marginBottom: 10 }}><h2 className="t" style={{ margin: 0 }}>Minhas histórias ({stories.length})</h2><span className="sp" />{!edit && <button className="btn primary sm" onClick={() => setEdit({ ...EMPTY })}>+ nova história</button>}</div>
          {!stories.length && !edit && <div className="muted" style={{ fontSize: 13 }}>Escreva cada história real uma vez (em português ou inglês). Depois você treina contando em voz alta. Ideias: uma migração ou reescrita que você liderou, mentoria, um bug sério em produção, automação de CI/CD, um conflito técnico resolvido.</div>}
          {stories.map((s) => (
            <div key={s.id} className="story-item">
              <div className="row"><b style={{ color: 'var(--bright)' }}>{s.title}</b><span className="sp" /><button className="btn ghost sm" onClick={() => setEdit({ ...s })}>editar</button><button className="btn ghost sm" onClick={() => remove(s.id)}>apagar</button></div>
              <div className="row" style={{ gap: 4, marginTop: 4 }}>{s.themes.map((t: string) => <span key={t} className="chip pos">{t}</span>)}{s.metrics && <span className="dim" style={{ fontSize: 12 }}>· {s.metrics}</span>}</div>
              <div className="dim" style={{ fontSize: 12, marginTop: 4 }}>usada em {Object.values(links).filter((l) => l.storyId === s.id).length} pergunta(s)</div>
            </div>
          ))}
        </div>
        {edit && (
          <div className="box">
            <h2 className="t">{edit.id ? 'Editar história' : 'Nova história'}</h2>
            <input placeholder="Título curto (ex.: Migração do app legado para React)" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
            {([['situation', 'Situation: contexto, empresa, time, quando'], ['task', 'Task: o que era sua responsabilidade'], ['action', 'Action: o que VOCÊ fez, passo a passo'], ['result', 'Result: o que mudou, com número se tiver']] as const).map(([k, l]) => (
              <div key={k} style={{ marginTop: 10 }}><div className="label" style={{ marginBottom: 4 }}>{l}</div><textarea style={{ minHeight: 64 }} value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></div>
            ))}
            <div style={{ marginTop: 10 }}><div className="label" style={{ marginBottom: 4 }}>Números / métricas</div><input placeholder="ex.: -40% tempo de build, 3 juniores, 2 meses" value={edit.metrics} onChange={(e) => setEdit({ ...edit, metrics: e.target.value })} /></div>
            <div className="row" style={{ gap: 4, marginTop: 10 }}>
              {THEMES.map((t) => <button key={t} className={`chip ${edit.themes.includes(t) ? 'pos' : ''}`} style={{ cursor: 'pointer', border: '1px solid var(--border2)', background: edit.themes.includes(t) ? undefined : 'transparent', color: edit.themes.includes(t) ? undefined : 'var(--muted)' }} onClick={() => setEdit({ ...edit, themes: edit.themes.includes(t) ? edit.themes.filter((x: string) => x !== t) : [...edit.themes, t] })}>{t}</button>)}
            </div>
            <div className="row" style={{ marginTop: 12 }}><button className="btn primary" disabled={!edit.title.trim()} onClick={save}>Salvar</button><button className="btn ghost" onClick={() => setEdit(null)}>cancelar</button></div>
          </div>
        )}
      </div>
      <div className="box">
        <div className="row" style={{ marginBottom: 10 }}>
          <h2 className="t" style={{ margin: 0 }}>Qual história usar em cada pergunta</h2><span className="sp" />
          <ClaudeAction label="Sugerir encaixe" path="/stories/match" defaultModel="sonnet" disabled={!stories.length} body={() => ({})} onDone={(r) => { if (r.ok) { st.setData({ ...st.data, links: r.links }); gained(0, 'encaixe sugerido: confira e troque o que quiser') } }} />
        </div>
        <div className="muted" style={{ fontSize: 12.5, marginBottom: 10 }}>O Claude não mexe nas que você escolheu à mão.</div>
        {qs.data.map((q) => (
          <div key={q.id} className="link-row">
            <div style={{ fontSize: 13 }}>{q.question}</div>
            <div className="row">
              <select value={links[q.id]?.storyId ?? ''} onChange={(e) => link(q.id, e.target.value)} style={{ width: 'auto', maxWidth: 260, fontSize: 12.5 }}>
                <option value="">— sem história —</option>
                {stories.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
              </select>
              {links[q.id]?.source === 'claude' && <span className="dim" style={{ fontSize: 11 }}>✦ sugerida</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function SpeakStar() {
  const qs = useFetch<any[]>('/behavioral')
  const st = useFetch<any>('/stories')
  const [sel, setSel] = useState<string>()
  const [shownAt, setShownAt] = useState(Date.now())
  const [showStory, setShowStory] = useState(true)
  const [res, setRes] = useState<any>()
  const [feedback, setFeedback] = useState<any[]>([])
  const speech = useSpeech()
  useEffect(() => { if (qs.data && !sel) { const want = new URLSearchParams(location.search).get('q'); setSel(qs.data.find((x) => x.id === want)?.id ?? qs.data[0]?.id) } }, [qs.data])
  if (!qs.data || !st.data) return <Loading error={qs.error ?? st.error} />
  const links = st.data.links
  const q = qs.data.find((x) => x.id === sel)
  const story = q && links[q.id] ? st.data.stories.find((s: any) => s.id === links[q.id].storyId) : null
  const choose = (id: string) => { setSel(id); setRes(undefined); setFeedback([]); setShownAt(Date.now()); setShowStory(true) }

  async function done(r: SpeechResult) {
    const out = await api('/speech/star', { body: { questionId: sel, transcript: r.transcript, marks: r.marks } })
    await uploadAudio(out.id, r.audio)
    setRes({ ...out, transcript: r.transcript, hasAudio: !!r.audio })
    gained(out.xp)
  }

  return (
    <>
      <SpeechUnsupported />
      <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 20, alignItems: 'start' }}>
        <div>
          {qs.data.map((x) => {
            const s = links[x.id] ? st.data.stories.find((y: any) => y.id === links[x.id].storyId) : null
            return (
              <button key={x.id} className={`list-item ${x.id === sel ? 'on' : ''}`} style={{ width: '100%', textAlign: 'left', cursor: 'pointer', font: 'inherit', display: 'block' }} onClick={() => choose(x.id)}>
                <div style={{ fontSize: 13 }}>{x.question.length > 70 ? x.question.slice(0, 70) + '…' : x.question}</div>
                <div className={s ? 'green' : 'dim'} style={{ fontSize: 11.5, marginTop: 2 }}>{s ? `↳ ${s.title}` : 'sem história'}</div>
              </button>
            )
          })}
        </div>
        {q && (
          <div className="box">
            <span className="pill b">{q.theme}</span>
            <h2 style={{ fontSize: 19, margin: '10px 0', color: 'var(--bright)' }}>{q.question}</h2>
            {story ? (
              <div className="story-peek">
                <div className="row"><span className="label" style={{ margin: 0 }}>Sua história: {story.title}</span><span className="sp" /><button className="btn ghost sm" onClick={() => setShowStory(!showStory)}>{showStory ? 'esconder antes de falar' : 'mostrar'}</button></div>
                {showStory && <div style={{ fontSize: 13, marginTop: 6 }}><div><b>S</b> {story.situation}</div><div><b>T</b> {story.task}</div><div><b>A</b> {story.action}</div><div><b>R</b> {story.result}</div>{story.metrics && <div className="dim">números: {story.metrics}</div>}</div>}
              </div>
            ) : <div className="amber" style={{ fontSize: 13, marginBottom: 10 }}>Nenhuma história ligada a esta pergunta. Dá para treinar mesmo assim, ou ligue uma na aba "Minhas histórias".</div>}
            {!res && <SpeechBox key={q.id} speech={speech} startedAt={shownAt} maxSeconds={150} restart onDone={done} label="Contar a história" />}
            {res && (
              <div>
                <div className="live">{res.transcript || <span className="dim">(nada reconhecido)</span>}</div>
                <MetricsLine m={res.metrics} />
                {res.hasAudio && <audio controls src={`/api/speech/${res.id}/audio`} style={{ marginTop: 8, height: 32 }} />}
                <div className="row" style={{ marginTop: 12 }}>
                  <ClaudeAction label="Feedback (STAR + fala)" path={`/speech/${res.id}/feedback`} defaultModel="sonnet" disabled={!res.transcript} body={() => ({})} onDone={(r) => r.ok && setFeedback([{ body: r.text, model: r.model, ts: 'agora' }])} />
                  <button className="btn" onClick={() => { setRes(undefined); setFeedback([]); setShownAt(Date.now()); setShowStory(false) }}>Contar de novo</button>
                </div>
                <FeedbackList items={feedback} />
              </div>
            )}
          </div>
        )}
      </div>
    </>
  )
}
