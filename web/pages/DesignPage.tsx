import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Excalidraw, exportToBlob } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import { api, put } from '../api.ts'
import { ClaudeAction, FeedbackList, Loading, Markdown, Timer } from '../components/ui.tsx'

const STEPS = [
  ['requirements', '① Requisitos'],
  ['estimates', '② Estimativas'],
  ['api', '③ API'],
  ['data', '④ Dados'],
  ['diagram', '⑤ Diagrama'],
  ['bottlenecks', '⑥ Gargalos'],
] as const

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result))
    r.readAsDataURL(b)
  })
}

export default function DesignPage() {
  const { id } = useParams()
  const [d, setD] = useState<any>()
  const [steps, setSteps] = useState<Record<string, string>>({})
  const [step, setStep] = useState('requirements')
  const [showGuide, setShowGuide] = useState(false)
  const [feedback, setFeedback] = useState<any[]>([])
  const [running, setRunning] = useState(false)
  const elapsed = useRef(0)
  const api$ = useRef<any>(null)
  const scene = useRef<any>(null)
  const saveT = useRef<any>(undefined)

  useEffect(() => {
    api(`/system-design/${id}`).then((x) => {
      setD(x)
      setSteps(x.saved?.steps ?? {})
      elapsed.current = x.saved?.elapsed ?? 0
      scene.current = x.saved?.scene ?? null
    })
    api(`/claude/feedback/design/${id}`).then(setFeedback)
  }, [id])

  function save(next?: Record<string, string>) {
    clearTimeout(saveT.current)
    saveT.current = setTimeout(() => put(`/system-design/${id}`, { steps: next ?? steps, scene: scene.current, elapsed: elapsed.current }), 700)
  }

  async function reviewBody() {
    let png: string | undefined
    const els = api$.current?.getSceneElements?.() ?? []
    if (els.length) {
      const blob = await exportToBlob({ elements: els, appState: { ...api$.current.getAppState(), exportBackground: true, viewBackgroundColor: '#ffffff' }, files: api$.current.getFiles(), mimeType: 'image/png' })
      png = await blobToDataUrl(blob)
    }
    const mm = Math.round(elapsed.current / 60)
    return { id, steps, png, elapsed: `${mm} min` }
  }

  if (!d) return <Loading />
  const filled = (k: string) => (steps[k] ?? '').trim().length > 0

  return (
    <div className="page full">
      <div className="design">
        <div className="left">
          <div className="crumb"><Link to="/system-design">system design</Link> / {d.track}</div>
          <div className="row" style={{ marginBottom: 8 }}>
            <h1 style={{ fontSize: 18 }}>{d.title}</h1>
            <span className="sp" />
            <Timer seconds={elapsed.current} running={running} onTick={(s) => { elapsed.current = s; if (s % 15 === 0) save() }} />
            <button className="btn sm" onClick={() => setRunning(!running)}>{running ? '❚❚' : '▶ iniciar'}</button>
          </div>
          <div className="box" style={{ padding: '12px 14px' }}><Markdown text={d.prompt} /></div>
          <div className="steps">
            {STEPS.map(([k, label]) => <button key={k} className={`${step === k ? 'on' : ''} ${filled(k) ? 'filled' : ''}`} onClick={() => setStep(k)}>{label}</button>)}
          </div>
          <div className="row">
            <span className="label" style={{ margin: 0 }}>{STEPS.find((s) => s[0] === step)?.[1]}</span>
            <span className="sp" />
            <button className="btn ghost sm" onClick={() => setShowGuide(!showGuide)}>{showGuide ? 'esconder orientação' : '💡 orientação'}</button>
          </div>
          {showGuide && <div className="guide"><Markdown text={d.steps[step]} /></div>}
          <textarea style={{ minHeight: 200, marginTop: 8 }} value={steps[step] ?? ''} placeholder="Escreva em inglês, como falaria na entrevista…"
            onChange={(e) => { const n = { ...steps, [step]: e.target.value }; setSteps(n); save(n) }} />
          <div className="row" style={{ marginTop: 14 }}>
            <ClaudeAction label="Revisar meu design" path="/claude/design-review" defaultModel="opus" body={reviewBody}
              onDone={(r) => r.ok && setFeedback([{ body: r.text, model: r.model, ts: 'agora' }, ...feedback])}
              disabled={!Object.values(steps).some((v) => v?.trim())} />
          </div>
          <details style={{ marginTop: 14 }}>
            <summary className="muted" style={{ cursor: 'pointer', fontSize: 13 }}>Pontos-chave e follow-ups (spoiler)</summary>
            <Markdown text={`**Pontos-chave**\n${d.keyPoints.map((k: string) => `- ${k}`).join('\n')}\n\n**Follow-ups**\n${d.followUps.map((k: string) => `- ${k}`).join('\n')}`} />
          </details>
          <FeedbackList items={feedback} />
        </div>
        <div className="board">
          <Excalidraw
            theme="dark"
            excalidrawAPI={(a) => (api$.current = a)}
            initialData={{ elements: scene.current?.elements ?? [], appState: { viewBackgroundColor: '#ffffff' }, scrollToContent: true }}
            onChange={(elements) => { scene.current = { elements: elements.filter((e: any) => !e.isDeleted) }; save() }}
          />
        </div>
      </div>
    </div>
  )
}
