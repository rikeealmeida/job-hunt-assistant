import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useDismiss, useFetch } from './ui.tsx'
import { activeFilters, type FilterLabels } from '../lib/view.ts'
import { api } from '../api.ts'

export interface Filters {
  q: string; sort: 'score' | 'recent'
  sen: string[]; place: string[]; area: string[]; lang: string[]; source: string[]
  salary: boolean; recent: boolean; plan: boolean
}
const EMPTY: Filters = { q: '', sort: 'score', sen: [], place: [], area: [], lang: [], source: [], salary: false, recent: false, plan: false }
const KEY = 'jobs.filters'

export const isFiltered = (f: Filters) => !!(f.q.trim() || f.sen.length || f.place.length || f.area.length || f.lang.length || f.source.length || f.salary || f.recent || f.plan)

function toQuery(f: Filters, offset: number) {
  const p = new URLSearchParams()
  if (f.q.trim()) p.set('q', f.q.trim())
  if (f.sort !== 'score') p.set('sort', f.sort)
  for (const k of ['sen', 'place', 'area', 'lang', 'source'] as const) if (f[k].length) p.set(k, f[k].join(','))
  for (const k of ['salary', 'recent', 'plan'] as const) if (f[k]) p.set(k, '1')
  if (offset) p.set('offset', String(offset))
  return p.toString()
}

const ROWS: { key: 'sen' | 'place' | 'area' | 'lang'; label: string; opts: [string, string][] }[] = [
  { key: 'sen', label: 'Senioridade', opts: [['junior', 'Júnior'], ['mid', 'Pleno'], ['senior', 'Sênior'], ['unknown', 'Não informado']] },
  { key: 'place', label: 'Localidade', opts: [['remote-br', 'Remoto Brasil/LATAM'], ['remote-world', 'Remoto mundo'], ['home-city', 'Minha cidade'], ['abroad-visa', 'Exterior com visto'], ['br-onsite', 'Brasil presencial/híbrido']] },
  { key: 'area', label: 'Área', opts: [['mobile', 'Mobile'], ['frontend', 'Frontend'], ['backend', 'Backend'], ['fullstack', 'Fullstack']] },
  { key: 'lang', label: 'Linguagens', opts: [['Flutter', 'Flutter'], ['.NET', '.NET / C#'], ['TypeScript', 'TypeScript'], ['React', 'React'], ['Node', 'Node'], ['React Native', 'React Native'], ['Angular', 'Angular'], ['Swift', 'Swift'], ['Kotlin', 'Kotlin']] },
]

/** Lista "Melhores" com filtros (salvos no navegador) e páginas de 50. */
export function useJobBrowse(reloadKey: unknown) {
  const [f, setF] = useState<Filters>(() => { try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return EMPTY } })
  const [data, setData] = useState<{ jobs: any[]; total: number; facets: any }>()
  const [loading, setLoading] = useState(false)
  const seq = useRef(0)

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(f)) }, [f])
  useEffect(() => {
    const my = ++seq.current
    const t = setTimeout(() => {
      setLoading(true)
      api(`/jobs/browse?${toQuery(f, 0)}`).then((r) => { if (my === seq.current) setData(r) }).finally(() => { if (my === seq.current) setLoading(false) })
    }, f.q ? 300 : 0)
    return () => clearTimeout(t)
  }, [f, reloadKey])

  async function more() {
    if (!data) return
    const my = seq.current
    setLoading(true)
    try {
      const r = await api(`/jobs/browse?${toQuery(f, data.jobs.length)}`)
      if (my === seq.current) setData({ ...r, jobs: [...data.jobs, ...r.jobs.filter((j: any) => !data.jobs.some((x) => x.key === j.key))] })
    } finally { setLoading(false) }
  }
  const remove = (key: string) => data && setData({ ...data, total: data.total - 1, jobs: data.jobs.filter((j) => j.key !== key) })
  return { f, setF, clear: () => setF({ ...EMPTY, sort: f.sort }), data, loading, more, remove }
}

const FLABELS: FilterLabels = {
  sen: Object.fromEntries(ROWS[0].opts), place: Object.fromEntries(ROWS[1].opts),
  area: Object.fromEntries(ROWS[2].opts), lang: Object.fromEntries(ROWS[3].opts), source: {},
}
const BTN: Record<'sen' | 'place' | 'area' | 'lang', string> = { sen: 'Senioridade', place: 'Localidade', area: 'Área', lang: 'Stack' }

/** Botão de filtro que abre um popover com as opções. */
function FilterPop({ label, n, children }: { label: string; n: number; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false))
  return (
    <div className="menu-wrap" ref={ref}>
      <button className={`fbtn ${n ? 'on' : ''}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>{label}{n > 0 && <span className="n">{n}</span>} <span className="dim">▾</span></button>
      {open && <div className="fpop"><div className="fchips">{children}</div></div>}
    </div>
  )
}

export function JobFilters({ f, setF, facets }: { f: Filters; setF: (f: Filters) => void; facets?: any }) {
  const toggle = (k: 'sen' | 'place' | 'area' | 'lang' | 'source', v: string) => setF({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] })
  const n = (x: number | undefined) => <i>{x ?? 0}</i>
  const sources = Object.entries((facets?.source ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1])
  const search = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); search.current?.focus() } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  const prof = useFetch<{ name: string; homeCity: string }>('/profile')
  const label = (v: string, l: string) => (v === 'home-city' ? prof.data?.homeCity || l : l)
  const labels: FilterLabels = { ...FLABELS, place: { ...FLABELS.place, 'home-city': label('home-city', FLABELS.place['home-city']) } }
  const active = activeFilters(f, labels)
  const extras = [f.salary, f.recent, f.plan].filter(Boolean).length
  return (
    <>
      <div className="fbar">
        <div className="searchbox">
          <span className="ico">⌕</span>
          <input ref={search} type="text" placeholder="Buscar por título ou empresa…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
          <span className="kbd">⌘K</span>
        </div>
        {ROWS.map((r) => (
          <FilterPop key={r.key} label={BTN[r.key]} n={f[r.key].length}>
            {r.opts.filter(([v]) => v !== 'home-city' || prof.data?.homeCity !== '').map(([v, l]) => <button key={v} className={f[r.key].includes(v) ? 'on' : ''} onClick={() => toggle(r.key, v)}>{label(v, l)}{n(facets?.[r.key]?.[v])}</button>)}
          </FilterPop>
        ))}
        <FilterPop label="Fonte" n={f.source.length}>
          {sources.map(([s, c]) => <button key={s} className={f.source.includes(s) ? 'on' : ''} onClick={() => toggle('source', s)}>{s}<i>{c}</i></button>)}
          {f.source.filter((s) => !facets?.source?.[s]).map((s) => <button key={s} className="on" onClick={() => toggle('source', s)}>{s}<i>0</i></button>)}
        </FilterPop>
        <FilterPop label="Mais" n={extras}>
          <button className={f.salary ? 'on' : ''} onClick={() => setF({ ...f, salary: !f.salary })}>Com salário{n(facets?.extra?.salary)}</button>
          <button className={f.recent ? 'on' : ''} onClick={() => setF({ ...f, recent: !f.recent })}>Últimos 7 dias{n(facets?.extra?.recent)}</button>
          <button className={f.plan ? 'on' : ''} onClick={() => setF({ ...f, plan: !f.plan })}>Com plano de estudo{n(facets?.extra?.plan)}</button>
        </FilterPop>
      </div>
      {active.length > 0 && (
        <div className="active-filters">
          {active.map((a) => <span key={a.key} className="afchip">{a.label}<button aria-label={`Tirar filtro ${a.label}`} onClick={() => setF(a.remove(f))}>✕</button></span>)}
        </div>
      )}
    </>
  )
}
