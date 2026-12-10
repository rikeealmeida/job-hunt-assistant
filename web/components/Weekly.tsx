// Resumo da semana (Leva 3): últimos 7 dias × 7 anteriores.
import { useFetch } from './ui.tsx'

function Delta({ now, prev, better = 'up', unit = '' }: { now: number | null; prev: number | null; better?: 'up' | 'down'; unit?: string }) {
  if (now === null) return <span className="dim">—</span>
  const d = prev === null ? null : Math.round((now - prev) * 10) / 10
  const good = d === null || d === 0 ? null : better === 'up' ? d > 0 : d < 0
  return <span><b>{now}{unit}</b>{d !== null && d !== 0 && <small className={good ? 'green' : 'amber'}> {d > 0 ? '+' : ''}{d}{unit}</small>}</span>
}

export function WeeklyBox() {
  const w = useFetch<any>('/weekly')
  if (!w.data) return null
  const { now, prev } = w.data
  const s = (ms: number | null) => (ms === null ? null : Math.round(ms / 100) / 10)
  const rows: [string, any][] = [
    ['XP', <Delta now={now.xp} prev={prev.xp} />],
    ['dias ativos', <Delta now={now.activeDays} prev={prev.activeDays} />],
    ['resolvidos / dominados', <span><b>{now.solved}</b> / <b>{now.mastered}</b> ★</span>],
    ['acerto do roteiro', <Delta now={now.planAcc} prev={prev.planAcc} unit="%" />],
    ['acerto reconhecer', <Delta now={now.recognitionAcc} prev={prev.recognitionAcc} unit="%" />],
    ['minutos falando inglês', <Delta now={now.speakMinutes} prev={prev.speakMinutes} />],
    ['tempo até começar a falar', <Delta now={s(now.speakLatencyMs)} prev={s(prev.speakLatencyMs)} better="down" unit=" s" />],
    ['candidaturas', <Delta now={now.applications} prev={prev.applications} />],
  ]
  return (
    <div className="box">
      <div className="row" style={{ marginBottom: 10 }}><h2 className="t" style={{ margin: 0 }}>Sua semana</h2><span className="sp" /><span className="muted mono" style={{ fontSize: 11.5 }}>{w.data.range.from.slice(5).split('-').reverse().join('/')}–{w.data.range.to.slice(5).split('-').reverse().join('/')} vs. 7 dias antes</span></div>
      <div className="weekly">{rows.map(([l, v]) => <div key={l}><span className="muted">{l}</span>{v}</div>)}</div>
      {w.data.weakest && <div style={{ fontSize: 13, marginTop: 10 }}><span className="muted">ponto mais fraco:</span> <b>{w.data.weakest.title}</b> <span className="mono dim">({w.data.weakest.acc}% no reconhecer)</span></div>}
      <div className="focus">→ {w.data.focus}</div>
    </div>
  )
}

/** Os 4 números principais da semana, para o topo do Hoje. */
export function WeekKpis() {
  const w = useFetch<any>('/weekly')
  if (!w.data) return null
  const { now, prev } = w.data
  const items: [string, any][] = [
    ['XP na semana', <Delta now={now.xp} prev={prev.xp} />],
    ['dias ativos', <Delta now={now.activeDays} prev={prev.activeDays} />],
    ['acerto no reconhecer', <Delta now={now.recognitionAcc} prev={prev.recognitionAcc} unit="%" />],
    ['candidaturas', <Delta now={now.applications} prev={prev.applications} />],
  ]
  return <div className="kpis">{items.map(([l, v]) => <div key={l}>{v}<span>{l}</span></div>)}</div>
}
