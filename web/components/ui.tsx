import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { marked } from 'marked'
import { api, gained, on } from '../api.ts'
import { avatarColor } from '../lib/view.ts'

marked.setOptions({ gfm: true, breaks: false })

export function Markdown({ text, className = '' }: { text: string; className?: string }) {
  const html = useMemo(() => marked.parse(text ?? '', { async: false }) as string, [text])
  return <div className={`md ${className}`} dangerouslySetInnerHTML={{ __html: html }} />
}

export function useFetch<T>(path: string | null, deps: unknown[] = []): { data: T | undefined; error: string | undefined; reload: () => void; setData: (d: T) => void } {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string>()
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!path) return
    let alive = true
    setError(undefined)
    api<T>(path).then((d) => alive && setData(d)).catch((e) => alive && setError(e.message))
    return () => {
      alive = false
    }
  }, [path, n, ...deps])
  return { data, error, reload: () => setN((x) => x + 1), setData }
}

export function Loading({ error }: { error?: string }) {
  return <div className="empty">{error ? <span className="red">Erro: {error}</span> : 'carregando…'}</div>
}

export function Bar({ value, weak }: { value: number | null | undefined; weak?: boolean }) {
  return <div className={`bar ${weak ? 'weak' : ''}`}><i style={{ width: `${value ?? 0}%` }} /></div>
}

export function Toasts() {
  const [items, setItems] = useState<{ id: number; kind: string; text: string }[]>([])
  useEffect(() => on('toast', (d) => {
    const id = Date.now() + Math.random()
    setItems((x) => [...x, { id, ...d }])
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), d.kind === 'xp' ? 2600 : 4500)
  }), [])
  return <div className="toasts">{items.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}</div>
}

export function Timer({ seconds, running = true, onTick }: { seconds: number; running?: boolean; onTick?: (s: number) => void }) {
  const [s, setS] = useState(seconds)
  useEffect(() => setS(seconds), [seconds])
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setS((x) => {
      onTick?.(x + 1)
      return x + 1
    }), 1000)
    return () => clearInterval(t)
  }, [running])
  const mm = String(Math.floor(s / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return <span className="timer">⏱ {mm}:{ss}</span>
}

const MODELS = ['sonnet', 'opus', 'haiku']

/** Botão que chama uma rota /api/claude/* mostrando estado, tempo e cancelamento. */
export function ClaudeAction({ label, path, body, defaultModel, onDone, disabled, className = '', variant = 'button', icon = '✦', title }: {
  label: string
  path: string
  body: () => Record<string, unknown> | Promise<Record<string, unknown>>
  defaultModel: string
  onDone: (r: any) => void
  disabled?: boolean
  className?: string
  /** button: botão + seletor de modelo; menuItem: linha de menu com o seletor ao lado; icon: só ícone (modelo padrão). */
  variant?: 'button' | 'menuItem' | 'icon'
  icon?: string
  title?: string
}) {
  const [busy, setBusy] = useState(false)
  const [model, setModel] = useState(defaultModel)
  const [t, setT] = useState(0)
  const job = useRef<string>('')
  useEffect(() => {
    if (!busy) return
    const i = setInterval(() => setT((x) => x + 1), 1000)
    return () => clearInterval(i)
  }, [busy])
  async function go() {
    setBusy(true)
    setT(0)
    job.current = crypto.randomUUID()
    try {
      const r = await api(path, { body: { ...(await body()), model, jobId: job.current } })
      if (!r.ok) gained(0, `Claude: ${String(r.text ?? r.error ?? 'falhou').slice(0, 200)}`)
      else if (r.xp) gained(r.xp)
      onDone(r)
    } catch (e: any) {
      gained(0, `Erro: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }
  const cancel = <button className="btn ghost sm" onClick={() => api(`/claude/cancel/${job.current}`, { body: {} })}>cancelar</button>
  const picker = (
    <select value={model} onChange={(e) => setModel(e.target.value)} title="Modelo" onClick={(e) => e.stopPropagation()}>
      {MODELS.map((m) => <option key={m} value={m}>{m}</option>)}
    </select>
  )
  if (variant === 'menuItem') return (
    <div className="menu-row">
      {busy ? <><span className="thinking" style={{ flex: 1, padding: '0 3px' }}>{label}… {t}s</span>{cancel}</>
        : <><button className="menu-item" disabled={disabled} onClick={go}>{icon} {label}</button>{picker}</>}
    </div>
  )
  if (variant === 'icon') return busy
    ? <span className={`row ${className}`} style={{ gap: 4 }}><span className="thinking">{t}s</span>{cancel}</span>
    : <button className={`btn ghost icon ${className}`} disabled={disabled} onClick={go} title={title ?? label} aria-label={title ?? label}>{icon}</button>
  return (
    <span className={`row ${className}`} style={{ gap: 4 }}>
      {busy ? (
        <>
          <span className="thinking">Claude pensando… {t}s</span>
          {cancel}
        </>
      ) : (
        <>
          <button className="btn claude" disabled={disabled} onClick={go}>{icon} {label}</button>
          {picker}
        </>
      )}
    </span>
  )
}

/** Fecha algo aberto ao clicar fora ou apertar Esc. */
export function useDismiss<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close() }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  return ref
}

/** Botão que abre um menu suspenso. `children` recebe uma função para fechar o menu. */
export function Menu({ label, title, className = 'btn ghost icon', align = 'right', children }: {
  label: ReactNode
  title?: string
  className?: string
  align?: 'left' | 'right'
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  const ref = useDismiss<HTMLSpanElement>(open, close)
  return (
    <span className="menu-wrap" ref={ref}>
      <button className={className} title={title} aria-label={title} aria-expanded={open} onClick={() => setOpen((o) => !o)}>{label}</button>
      {open && <div className={`menu ${align === 'left' ? 'left' : ''}`} role="menu">{children(close)}</div>}
    </span>
  )
}

/** Nota 0–100 num anel de progresso. */
export function ScoreRing({ value, small }: { value: number; small?: boolean }) {
  const tone = value >= 80 ? '' : value >= 60 ? 'mid' : 'low'
  return <div className={`ring ${tone} ${small ? 'sm' : ''}`} style={{ ['--v' as any]: Math.max(0, Math.min(100, value)) }} title={`${value}/100`}><span>{value}</span></div>
}

/** Inicial da empresa num quadrado colorido. */
export function Avatar({ name, small }: { name: string; small?: boolean }) {
  const ch = (name.trim().match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase()
  return <div className={`avatar ${small ? 'sm' : ''}`} style={{ background: avatarColor(name) }} aria-hidden>{ch}</div>
}

/** Ícone ⓘ com explicação no hover/foco. */
export function InfoTip({ children, label = 'Mais informações' }: { children: ReactNode; label?: string }) {
  return <span className="info" tabIndex={0} aria-label={label}>i<span className="tip">{children}</span></span>
}

export function FeedbackList({ items }: { items: { id?: number; model?: string; body: string; ts?: string }[] }) {
  if (!items?.length) return null
  return (
    <>
      {items.map((f, i) => (
        <div className="feedback" key={f.id ?? i}>
          <div className="fh">✦ Claude {f.model ? `(${f.model})` : ''} {f.ts ? `· ${f.ts}` : ''}</div>
          <Markdown text={f.body} />
        </div>
      ))}
    </>
  )
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="box">
      <div className="row" style={{ marginBottom: 12 }}>
        <h2 className="t" style={{ margin: 0 }}>{title}</h2>
        <span className="sp" />
        {right}
      </div>
      {children}
    </div>
  )
}

export function timeAgo(iso: string): string {
  const d = (Date.now() - new Date(iso).getTime()) / 1000
  if (isNaN(d)) return ''
  if (d < 3600) return `há ${Math.max(1, Math.round(d / 60))} min`
  if (d < 86400) return `há ${Math.round(d / 3600)} h`
  return `há ${Math.round(d / 86400)} d`
}
