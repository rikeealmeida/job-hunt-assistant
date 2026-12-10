import { Fragment, StrictMode, Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom'
import './styles.css'
import { api, emit, on } from './api.ts'
import { Bar, Loading, Toasts } from './components/ui.tsx'
import Today from './pages/Today.tsx'
import Patterns from './pages/Patterns.tsx'
import PatternPage from './pages/PatternPage.tsx'
import Recognize from './pages/Recognize.tsx'
import Problems from './pages/Problems.tsx'
import Challenges from './pages/Challenges.tsx'
import Behavioral from './pages/Behavioral.tsx'
import Jobs from './pages/Jobs.tsx'
import SystemDesign, { Fundamental } from './pages/SystemDesign.tsx'
import English from './pages/English.tsx'
import Quick from './pages/Quick.tsx'
import MockRun, { MockList } from './pages/Mock.tsx'

const ProblemPage = lazy(() => import('./pages/ProblemPage.tsx'))
const ChallengePage = lazy(() => import('./pages/ChallengePage.tsx'))
const DesignPage = lazy(() => import('./pages/DesignPage.tsx'))
const JobPrep = lazy(() => import('./pages/JobPrep.tsx'))
const StudyPlans = lazy(() => import('./pages/StudyPlans.tsx'))
const StudyPlan = lazy(() => import('./pages/StudyPlan.tsx'))
const Lesson = lazy(() => import('./pages/Lesson.tsx'))
const Setup = lazy(() => import('./pages/Setup.tsx'))

const NAV: [string | null, [string, string, string][]][] = [
  [null, [['/', '⌂', 'Hoje']]],
  ['Praticar', [
    ['/padroes', '◇', 'Padrões'],
    ['/reconhecer', '◎', 'Reconhecer'],
    ['/problemas', '{}', 'Problemas'],
    ['/system-design', '▦', 'System Design'],
    ['/desafios', '☰', 'Desafios'],
    ['/comportamental', '❝', 'Comportamental'],
    ['/ingles', '◖', 'Inglês falado'],
    ['/simulado', '◉', 'Simulado'],
  ]],
  ['Carreira', [
    ['/vagas', '◈', 'Vagas'],
    ['/planos', '▤', 'Planos de estudo'],
    ['/configurar', '⚙', 'Configuração'],
  ]],
]

function Shell() {
  const [s, setS] = useState<any>()
  const [mini, setMini] = useState(() => localStorage.getItem('sidebar.mini') === '1')
  const toggleMini = () => setMini((m) => { localStorage.setItem('sidebar.mini', m ? '0' : '1'); return !m })
  useEffect(() => {
    const load = () => api('/summary').then(setS).catch(() => {})
    load()
    return on('progress', load)
  }, [])
  // Leva 3: avisos de vaga muito boa (o servidor também manda notificação do macOS)
  useEffect(() => {
    const poll = () => api('/alerts').then((r) => r.alerts?.forEach((a: any) => emit('toast', { kind: 'info', text: `🔔 Vaga ${a.score}: ${a.title} · ${a.company}` }))).catch(() => {})
    const t = setInterval(poll, 60_000)
    return () => clearInterval(t)
  }, [])
  return (
    <div className={`app ${mini ? 'mini' : ''}`}>
      <nav className="side">
        <div className="logo-row">
          <div className="logo"><span className="mark">◆</span>{!mini && 'Job Hunt'}</div>
          <button className="collapse" onClick={toggleMini} title={mini ? 'Expandir menu' : 'Compactar menu'} aria-label={mini ? 'Expandir menu' : 'Compactar menu'}>{mini ? '»' : '«'}</button>
        </div>
        {NAV.map(([grp, items]) => (
          <Fragment key={grp ?? 'top'}>
            {grp && <div className="nav-grp">{grp}</div>}
            {items.map(([to, ico, label]) => (
              <NavLink key={to} to={to} end={to === '/'} title={mini ? label : undefined}>
                <span className="ico">{ico}</span>
                <span className="lbl">{label}</span>
                {to === '/vagas' && s?.newJobs ? <span className="cnt">{s.newJobs}</span> : null}
                {to === '/reconhecer' && s?.due ? <span className="cnt">{s.due}</span> : null}
                {to === '/ingles' && s?.phrasesDue ? <span className="cnt">{s.phrasesDue}</span> : null}
              </NavLink>
            ))}
          </Fragment>
        ))}
        <div className="me" title={mini && s ? `Nível ${s.level} · ${s.into}/${s.needed} XP` : undefined}>
          <div className="lv"><span>{mini ? 'Nv' : 'Nível'} <b>{s?.level ?? 1}</b></span><span className="mono">{s ? `${s.into}/${s.needed} XP` : ''}</span></div>
          <div style={{ marginTop: 6 }}><Bar value={s ? (s.into / s.needed) * 100 : 0} /></div>
        </div>
      </nav>
      <main className="content">
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Today />} />
            <Route path="/padroes" element={<Patterns />} />
            <Route path="/padroes/:id" element={<PatternPage />} />
            <Route path="/reconhecer" element={<Recognize />} />
            <Route path="/problemas" element={<Problems />} />
            <Route path="/problemas/:id" element={<ProblemPage />} />
            <Route path="/system-design" element={<SystemDesign />} />
            <Route path="/system-design/fundamentos/:id" element={<Fundamental />} />
            <Route path="/system-design/:id" element={<DesignPage />} />
            <Route path="/desafios" element={<Challenges />} />
            <Route path="/desafios/:id" element={<ChallengePage />} />
            <Route path="/comportamental" element={<Behavioral />} />
            <Route path="/vagas" element={<Jobs />} />
            <Route path="/vagas/preparo/:key" element={<JobPrep />} />
            <Route path="/planos" element={<StudyPlans />} />
            <Route path="/planos/:id" element={<StudyPlan />} />
            <Route path="/planos/:id/licao/:taskId" element={<Lesson />} />
            <Route path="/ingles" element={<English />} />
            <Route path="/simulado" element={<MockList />} />
            <Route path="/simulado/:id" element={<MockRun />} />
            <Route path="/rapido" element={<Quick />} />
            <Route path="/configurar" element={<Setup />} />
          </Routes>
        </Suspense>
      </main>
      <Toasts />
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  </StrictMode>,
)
