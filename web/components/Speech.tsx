// Captação de voz pelo navegador (Web Speech API, en-US) + gravação local (MediaRecorder).
// O reconhecedor corta depois de um silêncio: enquanto estiver ativo, reinicia sozinho e acumula o texto.
import { useEffect, useRef, useState } from 'react'
import { countWords, speechMetrics, type SpeechMark, type SpeechMetrics } from '../../shared/speech.ts'

export interface SpeechResult { transcript: string; marks: SpeechMark[]; audio?: Blob; metrics: SpeechMetrics }

const Ctor = (): any => (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition

export const speechSupported = () => !!Ctor()

const ERRORS: Record<string, string> = {
  network: 'O reconhecimento de voz deste navegador não respondeu (erro de rede). No Arc isso é comum: abra http://127.0.0.1:5317 no Google Chrome.',
  'not-allowed': 'O microfone está bloqueado para esta página. Libere nas permissões do site (ícone ao lado do endereço) e tente de novo.',
  'service-not-allowed': 'O navegador não liberou o serviço de reconhecimento de voz. Tente no Google Chrome.',
  'audio-capture': 'Não encontrei microfone. Confira se ele está conectado e liberado para o navegador.',
  'language-not-supported': 'O navegador não suporta reconhecimento em inglês (en-US).',
}

export function useSpeech({ record = true }: { record?: boolean } = {}) {
  const [listening, setListening] = useState(false)
  const [finalText, setFinalText] = useState('')
  const [interim, setInterim] = useState('')
  const [error, setError] = useState<string>()
  const [elapsed, setElapsed] = useState(0)
  const rec = useRef<any>(null)
  const active = useRef(false)
  const t0 = useRef(0)
  const marks = useRef<SpeechMark[]>([])
  const finals = useRef('')
  const interimRef = useRef('')
  const media = useRef<{ mr: MediaRecorder; chunks: Blob[]; stream: MediaStream } | null>(null)
  const stopWait = useRef<((v: void) => void) | null>(null)
  const on = useRef(false)

  useEffect(() => {
    if (!listening) return
    const i = setInterval(() => setElapsed(Date.now() - t0.current), 250)
    return () => clearInterval(i)
  }, [listening])

  useEffect(() => () => { active.current = false; try { rec.current?.abort() } catch {} ; media.current?.stream.getTracks().forEach((t) => t.stop()) }, [])

  function makeRecognizer() {
    const C = Ctor()
    const r = new C()
    r.lang = 'en-US'
    r.continuous = true
    r.interimResults = true
    r.maxAlternatives = 1
    r.onresult = (e: any) => {
      if (r !== rec.current) return
      let fin = ''
      let int = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const txt = e.results[i][0].transcript
        if (e.results[i].isFinal) fin += txt + ' '
        else int += txt
      }
      if (fin) finals.current = (finals.current + ' ' + fin).replace(/\s+/g, ' ').trim()
      interimRef.current = int
      setFinalText(finals.current)
      setInterim(int)
      marks.current.push({ t: Date.now() - t0.current, words: countWords(finals.current + ' ' + int) })
    }
    r.onerror = (e: any) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return
      active.current = false
      setError(ERRORS[e.error] ?? `Erro no reconhecimento de voz: ${e.error}`)
    }
    r.onend = () => {
      if (r !== rec.current) return // reconhecedor antigo (recomeçou)
      if (active.current) {
        try { r.start(); return } catch { /* cai para encerrar */ }
      }
      // o que estava provisório quando parou conta como dito
      if (interimRef.current) {
        finals.current = (finals.current + ' ' + interimRef.current).replace(/\s+/g, ' ').trim()
        interimRef.current = ''
        setFinalText(finals.current)
        setInterim('')
      }
      on.current = false
      setListening(false)
      stopWait.current?.()
      stopWait.current = null
    }
    return r
  }

  /** startedAt: quando a pergunta apareceu (para medir o tempo até começar). */
  async function start(startedAt = Date.now()) {
    setError(undefined)
    if (!Ctor()) { setError('Este navegador não tem reconhecimento de voz. Use o Google Chrome.'); return false }
    t0.current = startedAt
    marks.current = []
    finals.current = ''
    interimRef.current = ''
    setFinalText('')
    setInterim('')
    setElapsed(Date.now() - startedAt)
    if (record && typeof MediaRecorder !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        const mr = new MediaRecorder(stream)
        const chunks: Blob[] = []
        mr.ondataavailable = (e) => e.data.size && chunks.push(e.data)
        mr.start()
        media.current = { mr, chunks, stream }
      } catch (e: any) {
        if (e?.name === 'NotAllowedError') { setError(ERRORS['not-allowed']); return false }
        media.current = null
      }
    }
    rec.current = makeRecognizer()
    active.current = true
    try {
      rec.current.start()
      on.current = true
      setListening(true)
      return true
    } catch (e: any) {
      active.current = false
      setError(String(e?.message ?? e))
      return false
    }
  }

  async function stop(): Promise<SpeechResult> {
    active.current = false
    if (rec.current && on.current) {
      const wait = new Promise<void>((res) => { stopWait.current = res })
      try { rec.current.stop() } catch {}
      await Promise.race([wait, new Promise((r) => setTimeout(r, 1500))])
    }
    setListening(false)
    let audio: Blob | undefined
    const m = media.current
    if (m) {
      audio = await new Promise<Blob>((res) => {
        m.mr.onstop = () => res(new Blob(m.chunks, { type: m.mr.mimeType || 'audio/webm' }))
        try { m.mr.stop() } catch { res(new Blob(m.chunks)) }
      })
      m.stream.getTracks().forEach((t) => t.stop())
      media.current = null
    }
    const transcript = (finals.current + ' ' + interimRef.current).replace(/\s+/g, ' ').trim()
    const mk = [...marks.current]
    return { transcript, marks: mk, audio: audio && audio.size ? audio : undefined, metrics: speechMetrics({ marks: mk, text: transcript }) }
  }

  function cancel() {
    active.current = false
    try { rec.current?.abort() } catch {}
    media.current?.stream.getTracks().forEach((t) => t.stop())
    media.current = null
    on.current = false
    setListening(false)
  }

  return { listening, transcript: (finalText + ' ' + interim).trim(), finalText, interim, error, elapsed, start, stop, cancel, supported: !!Ctor() }
}

export async function uploadAudio(speechId: number, audio?: Blob) {
  if (!audio) return
  await fetch(`/api/speech/${speechId}/audio`, { method: 'POST', headers: { 'Content-Type': audio.type || 'audio/webm' }, body: audio }).catch(() => {})
}

const s1 = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toFixed(1)} s`)

export function MetricsLine({ m, compact }: { m: Pick<SpeechMetrics, 'latencyMs' | 'wpm' | 'longPauses' | 'words'> & { fillers?: number }; compact?: boolean }) {
  return (
    <div className="speech-metrics mono">
      <span title="da pergunta na tela até a primeira palavra"><b>{s1(m.latencyMs)}</b> até começar</span>
      <span title="palavras por minuto"><b>{m.wpm ?? '—'}</b> palavras/min</span>
      <span title="silêncios maiores que 2 s no meio da resposta"><b>{m.longPauses}</b> pausa{m.longPauses === 1 ? '' : 's'} longa{m.longPauses === 1 ? '' : 's'}</span>
      {!compact && <span><b>{m.words}</b> palavras</span>}
    </div>
  )
}

/** Caixa de fala: botão de microfone, texto ao vivo e cronômetro. */
export function SpeechBox({ speech, maxSeconds, showTimer = true, startedAt, onDone, disabled, label = 'Falar', restart = true, liveOnly }: {
  speech: ReturnType<typeof useSpeech>
  maxSeconds?: number
  showTimer?: boolean
  startedAt?: number
  onDone: (r: SpeechResult) => void
  disabled?: boolean
  label?: string
  restart?: boolean
  /** só mostra o texto enquanto ouve (quando o texto vai para outro lugar) */
  liveOnly?: boolean
}) {
  const s = speech
  const secs = Math.floor(s.elapsed / 1000)
  const doneRef = useRef(false)
  const cb = useRef(onDone)
  cb.current = onDone
  useEffect(() => {
    if (s.listening && maxSeconds && secs >= maxSeconds && !doneRef.current) {
      doneRef.current = true
      s.stop().then((r) => cb.current(r))
    }
  }, [secs, s.listening])
  const go = () => { doneRef.current = false; s.start(startedAt ?? Date.now()) }
  return (
    <div className={`speech-box ${s.listening ? 'on' : ''}`}>
      <div className="row">
        {!s.listening
          ? <button className="btn primary mic" disabled={disabled} onClick={go}>🎤 {label}</button>
          : <button className="btn mic-stop" onClick={() => { doneRef.current = true; s.stop().then(onDone) }}>■ Terminei</button>}
        {s.listening && restart && <button className="btn ghost sm" onClick={() => { s.cancel(); setTimeout(go, 50) }}>↺ recomeçar</button>}
        {s.listening && <span className="rec-dot">● ouvindo</span>}
        <span className="sp" />
        {s.listening && showTimer && <span className={`timer ${maxSeconds && maxSeconds - secs <= 10 ? 'red' : ''}`}>⏱ {String(Math.floor(secs / 60)).padStart(2, '0')}:{String(secs % 60).padStart(2, '0')}{maxSeconds ? ` / ${Math.floor(maxSeconds / 60)}:${String(maxSeconds % 60).padStart(2, '0')}` : ''}</span>}
      </div>
      {(s.listening || (s.transcript && !liveOnly)) && <div className="live">{s.finalText}<span className="dim"> {s.interim}</span>{!s.transcript && <span className="dim">fale em inglês…</span>}</div>}
      {s.error && <div className="red" style={{ marginTop: 8, fontSize: 13 }}>{s.error}</div>}
    </div>
  )
}

export function SpeechUnsupported() {
  if (speechSupported()) return null
  return <div className="box amber" style={{ fontSize: 13 }}>Este navegador não tem reconhecimento de voz. Abra <span className="mono">http://127.0.0.1:5317</span> no Google Chrome para treinar a fala.</div>
}
