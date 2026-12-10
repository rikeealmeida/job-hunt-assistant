import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { on } from '../api.ts'
import { Bar, Loading, ScoreRing, useFetch } from '../components/ui.tsx'
import { WeekKpis, WeeklyBox } from '../components/Weekly.tsx'

function greeting() {
  const h = new Date().getHours()
  return h < 5 ? 'Boa madrugada' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}

function Heatmap({ heat, start }: { heat: { day: string; n: number; xp: number }[]; start: string }) {
  const map = new Map(heat.map((h) => [h.day, h.xp]))
  const days: { day: string; xp: number }[] = []
  const d = new Date(start + 'T12:00:00')
  for (let i = 0; i < 147; i++) {
    const k = d.toISOString().slice(0, 10)
    days.push({ day: k, xp: map.get(k) ?? 0 })
    d.setDate(d.getDate() + 1)
  }
  const lvl = (x: number) => (x <= 0 ? '' : x < 40 ? 'h1' : x < 100 ? 'h2' : x < 200 ? 'h3' : 'h4')
  return <div className="heat">{days.map((x) => <i key={x.day} className={lvl(x.xp)} title={`${x.day}: ${x.xp} XP`} />)}</div>
}

export default function Today() {
  const s = useFetch<any>('/summary')
  const t = useFetch<any>('/today')
  const pats = useFetch<any[]>('/patterns')
  const jobs = useFetch<any>('/jobs?status=new')
  const prof = useFetch<{ name: string }>('/profile')
  const setup = useFetch<{ configured: boolean }>('/setup/status')
  useEffect(() => on('progress', () => { s.reload(); t.reload() }), [])
  if (!s.data || !t.data || !pats.data) return <Loading error={s.error ?? t.error} />
  const S = s.data
  const next = t.data.tasks.find((x: any) => !x.done)
  const weakest = Math.min(...pats.data.filter((p) => p.mastery !== null).map((p) => p.mastery))

  const left = t.data.tasks.filter((x: any) => !x.done).length
  return (
    <div className="page">
      <div className="hdr">
        <div>
          <h1>{greeting()}{prof.data?.name ? `, ${prof.data.name}` : ''}</h1>
          <div className="sub">Sessão de hoje · ~45 min · {left ? `${left} de ${t.data.tasks.length} tarefas pela frente` : 'tudo feito'}</div>
        </div>
        <span className="sp grow" />
        <span className={`pill ${S.streak ? 'f' : ''}`}>🔥 {S.streak} {S.streak === 1 ? 'dia' : 'dias'} seguidos</span>
        <span className="pill">{S.solved} resolvidos</span>
        <span className="pill b">+{S.xpToday} XP hoje</span>
        <Link className="btn" to="/rapido" title="5 enunciados, 2 de Big O, 1 revisão e 3 frases faladas">⚡ Só tenho 10 min</Link>
      </div>
      {setup.data && !setup.data.configured && (
        <Link to="/configurar" className="box setup-banner">
          <span className="ico">⚙</span>
          <div><b>Configure o app com o seu currículo</b><div className="muted">O Claude sugere seu perfil, sua stack, os pesos das vagas e as buscas. Você revisa antes de salvar.</div></div>
          <span className="btn primary">Começar →</span>
        </Link>
      )}
      <div className="today-grid">
        <div className="box">
          <h2 className="t">Sessão de hoje</h2>
          {t.data.tasks.map((x: any) => (
            <Link key={x.id} to={x.href} className={`task ${x.done ? 'done' : ''}`}>
              <div className="ck">{x.done ? '✓' : ''}</div>
              <div><div className="t">{x.label}</div><div className="meta">{x.meta}</div></div>
              <span className="xp">+{x.xp} XP</span>
            </Link>
          ))}
          {next ? <Link className="btn primary" style={{ marginTop: 14 }} to={next.href}>{left === t.data.tasks.length ? 'Começar sessão →' : 'Continuar →'}</Link>
            : <div className="green" style={{ marginTop: 12 }}>✔ Sessão concluída. Mandou bem! Quer mais? Tente uma <Link to="/system-design">entrevista de System Design</Link>.</div>}
        </div>
        <div>
          <div className="box">
            <h2 className="t">Esta semana</h2>
            <WeekKpis />
          </div>
          <div className="box">
            <div className="row" style={{ marginBottom: 6 }}><h2 className="t" style={{ margin: 0 }}>Vagas em destaque</h2><span className="sp" /><Link to="/vagas" style={{ fontSize: 12 }}>ver todas →</Link></div>
            {(jobs.data?.jobs ?? []).slice(0, 4).map((j: any) => (
              <a key={j.key} className="job-mini" href={j.url} target="_blank" rel="noreferrer">
                <ScoreRing value={j.score} small />
                <div style={{ minWidth: 0 }}>{j.title}<small>{j.company} · {j.location?.slice(0, 50)}</small></div>
              </a>
            ))}
            {jobs.data && !jobs.data.jobs.length && <div className="muted">{jobs.data.refreshing ? 'Buscando vagas…' : 'Nenhuma vaga ainda. Abra a aba Vagas e clique em atualizar.'}</div>}
          </div>
        </div>
      </div>
      <div className="below">
        <WeeklyBox />
        <div className="box">
          <h2 className="t">Domínio por padrão</h2>
          {pats.data.map((p) => (
            <Link key={p.id} to={`/padroes/${p.id}`} className={`pat ${p.mastery === null ? 'zero' : ''}`}>
              <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.title.replace(/ \(.*\)/, '').replace(/:.*/, '').replace(/ \/ .*/, '')}</span>
              <Bar value={p.mastery} weak={p.mastery !== null && p.mastery === weakest && p.mastery < 70} />
              <span className="mono">{p.mastery === null ? '—' : `${p.mastery}%`}</span>
            </Link>
          ))}
        </div>
        <div className="box">
          <div className="row" style={{ marginBottom: 12 }}><h2 className="t" style={{ margin: 0 }}>Atividade</h2><span className="sp" /><span className="muted" style={{ fontSize: 12 }}>últimas 21 semanas</span></div>
          <Heatmap heat={S.heat} start={S.heatStart} />
        </div>
        <div className="box">
          <h2 className="t">Conquistas</h2>
          <div className="ach">{S.achievements.map((a: any) => <span key={a.id} className={a.done ? '' : 'off'}>{a.done ? '🏆 ' : ''}{a.label}</span>)}</div>
        </div>
      </div>
    </div>
  )
}
