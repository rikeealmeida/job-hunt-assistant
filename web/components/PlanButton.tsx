import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api.ts'
import { ClaudeAction, useDismiss } from './ui.tsx'

/** Mapa vaga → plano ativo, para mostrar "Ver plano" ou "Montar plano" nos cartões de vaga. */
export async function plansByJob(): Promise<Record<string, number>> {
  const r = await api('/study-plans')
  const m: Record<string, number> = {}
  for (const p of r.plans) if (p.status !== 'archived' && !(p.jobKey in m)) m[p.jobKey] = p.id
  return m
}

/** Botão do plano de estudos na vaga. Vaga sem descrição boa: pede para colar o texto antes (opcional).
 *  `icon`: versão compacta para o cartão de vaga (só ícone; o colar-descrição abre num balão). */
export function PlanButton({ jobKey, planId, short, compact, icon }: { jobKey: string; planId?: number; short?: boolean; compact?: boolean; icon?: boolean }) {
  const nav = useNavigate()
  const [ask, setAsk] = useState(false)
  const [text, setText] = useState('')
  const ref = useDismiss<HTMLSpanElement>(icon === true && ask, () => setAsk(false))
  if (planId) return icon
    ? <Link className="btn ghost icon" to={`/planos/${planId}`} title="Ver plano de estudos" aria-label="Ver plano de estudos">▤</Link>
    : <Link className="btn sm" to={`/planos/${planId}`}>📚 {compact ? 'plano' : 'Ver plano'}</Link>
  const go = (v: 'button' | 'icon') => <ClaudeAction className="sm" variant={v} icon={v === 'icon' ? '▤' : '✦'} title="Montar plano de estudos" label={compact ? 'plano de estudos' : 'Montar plano de estudos'} path="/study-plans/generate" defaultModel="opus" body={() => ({ jobKey, description: text })} onDone={(r) => r.ok && nav(`/planos/${r.planId}`)} />
  if (!short) return go(icon ? 'icon' : 'button')
  const opener = icon
    ? <button className="btn ghost icon" title="Montar plano de estudos" aria-label="Montar plano de estudos" onClick={() => setAsk((a) => !a)}>▤</button>
    : <button className="btn claude sm" onClick={() => setAsk(true)}>📚 {compact ? 'plano' : 'Montar plano de estudos'}</button>
  if (!ask) return icon ? <span className="menu-wrap" ref={ref}>{opener}</span> : opener
  const form = (
    <div className="plan-ask" style={icon ? undefined : { position: 'static', boxShadow: 'none', padding: 0, background: 'none', border: 'none' }}>
      <div className="muted" style={{ fontSize: 12 }}>Esta vaga veio quase sem descrição. Cole o texto da vaga (abra o link) para o plano sair certo, ou siga só com o título.</div>
      <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="cole aqui a descrição da vaga…" />
      <div className="row" style={{ gap: 6 }}>{go('button')}<button className="btn ghost sm" onClick={() => setAsk(false)}>cancelar</button></div>
    </div>
  )
  return icon ? <span className="menu-wrap" ref={ref}>{opener}{form}</span> : form
}
