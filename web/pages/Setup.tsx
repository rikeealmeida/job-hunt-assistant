// Configuração guiada: a pessoa envia o currículo, o Claude sugere perfil, stack, pesos e buscas,
// e ela revisa tudo aqui antes de salvar em config/profile.json, config/jobs.json e data/resume.md.
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, emit } from '../api.ts'
import { ClaudeAction, InfoTip, Loading, useFetch } from '../components/ui.tsx'

type Row = Record<string, any>
interface Draft {
  profile: {
    name: string; stackSummary: string; goal: string; learningNotes: string; jobFocus: string
    homeCity: { name: string; state?: string; aliases: string[]; minMonthlyBrl: number }
    searches: { linkedin: Row[]; indeed: Row[]; google: Row[]; glassdoor: Row[]; custom: Row[] }
  }
  weights: {
    stackWeights: Record<string, number>; extraStack: Record<string, string>
    relevantTechPattern: string; relevantDescPattern: string; otherStackPattern: string
    junior: number; mid: number; senior: number; staff: number; management: number
  }
  resumeMarkdown: string | null
}
interface Current extends Draft { status: { profile: boolean; jobs: boolean; resume: boolean; configured: boolean } }

const SENIORITY: [keyof Draft['weights'], string][] = [['junior', 'Júnior'], ['mid', 'Pleno'], ['senior', 'Sênior'], ['staff', 'Staff / Principal'], ['management', 'Gestão de pessoas']]
type Field = { key: string; label: string; type?: 'number' | 'bool'; width?: number }
const SEARCHES: { key: keyof Draft['profile']['searches']; title: string; fields: Field[]; blank: Row }[] = [
  { key: 'linkedin', title: 'LinkedIn', fields: [{ key: 'query', label: 'Busca' }, { key: 'place', label: 'Local', width: 180 }, { key: 'days', label: 'Dias', type: 'number', width: 70 }, { key: 'remote', label: 'Remoto', type: 'bool', width: 64 }], blank: { query: '', place: 'Brazil', days: 7, remote: true } },
  { key: 'indeed', title: 'Indeed', fields: [{ key: 'label', label: 'Nome', width: 170 }, { key: 'country', label: 'País', width: 60 }, { key: 'q', label: 'Busca' }, { key: 'l', label: 'Local', width: 140 }, { key: 'days', label: 'Dias', type: 'number', width: 70 }], blank: { label: '', country: 'br', q: '', l: 'Remoto', days: 7 } },
  { key: 'google', title: 'Google Jobs', fields: [{ key: 'label', label: 'Nome', width: 170 }, { key: 'q', label: 'Busca' }], blank: { label: '', q: '' } },
  { key: 'glassdoor', title: 'Glassdoor', fields: [{ key: 'label', label: 'Nome', width: 170 }, { key: 'keyword', label: 'Termo' }, { key: 'days', label: 'Dias', type: 'number', width: 70 }], blank: { label: '', keyword: '', days: 7 } },
  { key: 'custom', title: 'Outros sites (faça a busca no site, já com os filtros, e cole o endereço da página de resultados)', fields: [{ key: 'name', label: 'Nome do site', width: 170 }, { key: 'url', label: 'Endereço da busca (https://…)' }], blank: { name: '', url: '' } },
]

function Fieldset({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="box setup-sec">
      <h2 className="t">{title}{hint && <InfoTip>{hint}</InfoTip>}</h2>
      {children}
    </section>
  )
}

function Labeled({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={`setup-field ${wide ? 'wide' : ''}`}><span>{label}</span>{children}</label>
}

function RowsEditor({ rows, fields, blank, onChange }: { rows: Row[]; fields: Field[]; blank: Row; onChange: (r: Row[]) => void }) {
  const set = (i: number, k: string, v: unknown) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  return (
    <div className="rows-ed">
      {rows.length > 0 && (
        <div className="rows-hd">{fields.map((f) => <span key={f.key} style={f.width ? { width: f.width, flex: 'none' } : undefined}>{f.label}</span>)}<span className="x" /></div>
      )}
      {rows.map((r, i) => (
        <div className="rows-r" key={i}>
          {fields.map((f) => (
            <span key={f.key} style={f.width ? { width: f.width, flex: 'none' } : undefined}>
              {f.type === 'bool'
                ? <input type="checkbox" checked={!!r[f.key]} onChange={(e) => set(i, f.key, e.target.checked)} />
                : <input type={f.type === 'number' ? 'number' : 'text'} value={r[f.key] ?? ''} onChange={(e) => set(i, f.key, f.type === 'number' ? Number(e.target.value) : e.target.value)} />}
            </span>
          ))}
          <button className="btn ghost icon x" title="Remover" onClick={() => onChange(rows.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <button className="btn ghost sm" onClick={() => onChange([...rows, { ...blank }])}>+ adicionar</button>
    </div>
  )
}

function StackEditor({ w, onChange }: { w: Draft['weights']; onChange: (w: Draft['weights']) => void }) {
  const rows = Object.entries(w.stackWeights)
  const write = (entries: [string, number][], extra = w.extraStack) => onChange({ ...w, stackWeights: Object.fromEntries(entries), extraStack: extra })
  const rename = (i: number, name: string) => {
    const old = rows[i][0]
    const { [old]: _, ...extra } = w.extraStack
    write(rows.map((r, j) => (j === i ? [name, r[1]] : r)), extra)
  }
  return (
    <div className="stack-ed">
      {rows.map(([name, n], i) => (
        <div className="stack-r" key={i}>
          <input type="text" value={name} onChange={(e) => rename(i, e.target.value)} />
          <input type="range" min={0} max={15} value={n} onChange={(e) => write(rows.map((r, j) => (j === i ? [r[0], Number(e.target.value)] : r)))} />
          <b>{n}</b>
          <button className="btn ghost icon" title="Remover" onClick={() => { const { [name]: _, ...extra } = w.extraStack; write(rows.filter((_, j) => j !== i), extra) }}>✕</button>
        </div>
      ))}
      <button className="btn ghost sm" onClick={() => write([...rows, ['', 6]])}>+ tecnologia</button>
    </div>
  )
}

function Review({ draft, setDraft, onSaved }: { draft: Draft; setDraft: (d: Draft) => void; onSaved: (r: any) => void }) {
  const [saving, setSaving] = useState(false)
  const p = draft.profile
  const w = draft.weights
  const setP = (patch: Partial<Draft['profile']>) => setDraft({ ...draft, profile: { ...p, ...patch } })
  const setW = (patch: Partial<Draft['weights']>) => setDraft({ ...draft, weights: { ...w, ...patch } })
  async function save() {
    setSaving(true)
    try {
      const clean = { ...draft, weights: { ...w, stackWeights: Object.fromEntries(Object.entries(w.stackWeights).filter(([k]) => k.trim())) } }
      const r = await api('/setup/save', { body: clean })
      emit('toast', { kind: 'ok', text: `Configuração salva · ${r.rescored} vagas com nota nova` })
      onSaved(r)
    } catch (e: any) {
      emit('toast', { kind: 'err', text: `Erro ao salvar: ${e.message}` })
    } finally {
      setSaving(false)
    }
  }
  return (
    <>
      <Fieldset title="Sobre você" hint="Estas frases entram nos prompts do tutor, das lições e do entrevistador. Escreva como se explicasse para um professor quem você é.">
        <div className="setup-grid">
          <Labeled label="Nome"><input type="text" value={p.name} onChange={(e) => setP({ name: e.target.value })} /></Labeled>
          <Labeled label="Quem você é (stack e experiência)" wide><textarea rows={2} value={p.stackSummary} onChange={(e) => setP({ stackSummary: e.target.value })} /></Labeled>
          <Labeled label="Para que está se preparando" wide><textarea rows={2} value={p.goal} onChange={(e) => setP({ goal: e.target.value })} /></Labeled>
          <Labeled label="Que vagas contam como relevantes" wide><textarea rows={2} value={p.jobFocus} onChange={(e) => setP({ jobFocus: e.target.value })} /></Labeled>
          <Labeled label="O que o tutor deve levar em conta" wide><textarea rows={2} value={p.learningNotes} onChange={(e) => setP({ learningNotes: e.target.value })} /></Labeled>
        </div>
      </Fieldset>

      <Fieldset title="Cidade para vagas presenciais" hint="Vagas presenciais ou híbridas nesta cidade são aceitas se pagarem o mínimo. Presenciais em outros lugares perdem pontos. Com a UF, Catho e InfoJobs também buscam vagas na cidade. Deixe o nome vazio para desligar.">
        <div className="setup-grid">
          <Labeled label="Cidade"><input type="text" value={p.homeCity.name} onChange={(e) => setP({ homeCity: { ...p.homeCity, name: e.target.value } })} /></Labeled>
          <Labeled label="UF"><input type="text" maxLength={2} placeholder="SP" style={{ textTransform: 'uppercase' }} value={p.homeCity.state ?? ''} onChange={(e) => setP({ homeCity: { ...p.homeCity, state: e.target.value.toUpperCase() } })} /></Labeled>
          <Labeled label="Como aparece nas vagas (separe por vírgula)"><input type="text" value={p.homeCity.aliases.join(', ')} onChange={(e) => setP({ homeCity: { ...p.homeCity, aliases: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) } })} /></Labeled>
          <Labeled label="Salário mínimo mensal (R$)"><input type="number" min={0} step={500} value={p.homeCity.minMonthlyBrl} onChange={(e) => setP({ homeCity: { ...p.homeCity, minMonthlyBrl: Number(e.target.value) } })} /></Labeled>
        </div>
      </Fieldset>

      <Fieldset title="Sua stack" hint="Pontos que cada tecnologia soma quando aparece na vaga (0 a 15). As 5 com mais pontos também viram as buscas das fontes automáticas (Remotive, Remote Rocketship, Catho, Sólides, InfoJobs, Arc.dev). As que o app não conhece de fábrica ganham um detector automático.">
        <StackEditor w={w} onChange={(nw) => setDraft({ ...draft, weights: nw })} />
      </Fieldset>

      <Fieldset title="Nível das vagas" hint="Pontos somados (ou tirados) conforme o nível da vaga, de -60 a 30. Dê mais ao seu nível atual.">
        <div className="sen-grid">
          {SENIORITY.map(([k, label]) => (
            <Labeled key={k} label={label}><input type="number" min={-60} max={30} value={w[k] as number} onChange={(e) => setW({ [k]: Number(e.target.value) } as any)} /></Labeled>
          ))}
        </div>
      </Fieldset>

      <Fieldset title="Buscas no navegador" hint="O que o agente abre, só para ler, no LinkedIn, Indeed, Google Jobs, Glassdoor e nos outros sites que você adicionar, quando você clica em “Ler no Chrome”. Cada site extra vira um item no menu. O agente nunca se candidata por você.">
        {SEARCHES.map((s) => (
          <div key={s.key} className="search-blk">
            <div className="label">{s.title}</div>
            <RowsEditor rows={p.searches[s.key] ?? []} fields={s.fields} blank={s.blank} onChange={(rows) => setP({ searches: { ...p.searches, [s.key]: rows } })} />
          </div>
        ))}
      </Fieldset>

      <Fieldset title="Currículo base" hint="Fica em data/resume.md. É usado nos planos de estudo e para gerar o currículo e a carta de cada vaga. Os dados de contato do cabeçalho nunca vão para o Claude.">
        <textarea className="mono-ta" rows={14} value={draft.resumeMarkdown ?? ''} placeholder="# Seu Nome&#10;Título profissional&#10;contato&#10;&#10;## Summary&#10;..." onChange={(e) => setDraft({ ...draft, resumeMarkdown: e.target.value || null })} />
      </Fieldset>

      <details className="box setup-sec">
        <summary className="label" style={{ cursor: 'pointer', margin: 0 }}>Avançado: filtros de relevância (regex)</summary>
        <div className="setup-grid" style={{ marginTop: 12 }}>
          <Labeled label="Título da vaga é da sua área" wide><input type="text" className="mono" value={w.relevantTechPattern} onChange={(e) => setW({ relevantTechPattern: e.target.value })} /></Labeled>
          <Labeled label="Descrição da vaga é da sua área" wide><input type="text" className="mono" value={w.relevantDescPattern} onChange={(e) => setW({ relevantDescPattern: e.target.value })} /></Labeled>
          <Labeled label="Stacks de outras áreas (tiram pontos)" wide><input type="text" className="mono" value={w.otherStackPattern} onChange={(e) => setW({ otherStackPattern: e.target.value })} /></Labeled>
        </div>
      </details>

      <div className="setup-save">
        <span className="muted">Os arquivos anteriores ficam guardados em config/backup/.</span>
        <span className="sp grow" />
        <button className="btn primary" disabled={saving} onClick={save}>{saving ? 'Salvando…' : 'Salvar configuração'}</button>
      </div>
    </>
  )
}

function readFile(f: File): Promise<{ text?: string; pdf?: string }> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onerror = () => reject(r.error)
    if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
      r.onload = () => resolve({ pdf: String(r.result) })
      r.readAsDataURL(f)
    } else {
      r.onload = () => resolve({ text: String(r.result) })
      r.readAsText(f)
    }
  })
}

interface Requirements { claude: { installed: boolean; version: string | null; loggedIn: boolean | null }; chrome: { found: boolean } }

/** O que a IA do app usa: o Claude Code da pessoa (conta e limite dela) e, para ler sites, o Chrome com a extensão. */
function BeforeYouStart({ open }: { open: boolean }) {
  const req = useFetch<Requirements>('/setup/requirements')
  const r = req.data
  const claudeOk = !!r?.claude.installed && r.claude.loggedIn !== false
  return (
    <details className="box setup-req" open={open || (!!r && !claudeOk)}>
      <summary>
        <b>Antes de começar</b>
        <span className="muted"> · {!r ? 'conferindo…' : claudeOk ? `Claude Code ${r.claude.version ?? ''} pronto` : 'falta configurar o Claude Code'}</span>
      </summary>
      <ul className="req-list">
        <li className={!r ? '' : claudeOk ? 'ok' : 'bad'}>
          <span className="req-ico">{!r ? '…' : claudeOk ? '✔' : '!'}</span>
          <div>
            <b>Claude Code</b>{' '}
            {!r ? 'conferindo…'
              : !r.claude.installed ? <>não encontrado. Instale a <a href="https://docs.claude.com/en/docs/claude-code" target="_blank" rel="noreferrer">CLI do Claude Code</a> e faça login com a sua conta.</>
              : r.claude.loggedIn === false ? <>instalado (v{r.claude.version}), mas sem login. Rode <code>claude</code> no terminal e entre com a sua conta.</>
              : <>instalado (v{r.claude.version}){r.claude.loggedIn ? ' e logado' : ''}.</>}
            <div className="muted small">Toda a IA do app (esta sugestão, planos de estudo, aulas, simulados e a leitura de sites) roda no Claude Code do seu computador, com a <b>sua</b> conta, e conta no limite de uso do seu plano. O app não tem chave própria nem servidor.</div>
          </div>
        </li>
        <li className={r && !r.chrome.found ? 'warn' : ''}>
          <span className="req-ico">◈</span>
          <div>
            <b>Google Chrome + extensão Claude in Chrome</b> <span className="muted">(opcional)</span>
            {r && !r.chrome.found && <span className="amber"> · Chrome não encontrado neste computador.</span>}
            <div className="muted small">Só para ler LinkedIn, Indeed, Google Vagas, Glassdoor e os sites que você adicionar. Deixe o Chrome aberto, com a extensão instalada e logado nesses sites. O agente só lê: nunca clica em candidatar nem envia nada. As outras fontes de vagas funcionam sem isso.</div>
          </div>
        </li>
      </ul>
    </details>
  )
}

export default function Setup() {
  const cur = useFetch<Current>('/setup/current')
  const [mode, setMode] = useState<'start' | 'review'>('start')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [notes, setNotes] = useState('')
  const [resumeText, setResumeText] = useState('')
  const [pdf, setPdf] = useState<{ name: string; data: string } | null>(null)
  const [city, setCity] = useState('')
  const [wishes, setWishes] = useState('')
  const [saved, setSaved] = useState<any>(null)

  useEffect(() => {
    if (cur.data?.status.configured && !draft) {
      setDraft(cur.data)
      setMode('review')
    }
  }, [cur.data])

  if (!cur.data) return <Loading error={cur.error} />
  const hasInput = !!resumeText.trim() || !!pdf

  async function onFile(f: File | undefined) {
    if (!f) return
    const r = await readFile(f)
    if (r.pdf) { setPdf({ name: f.name, data: r.pdf }); setResumeText('') }
    else { setResumeText(r.text ?? ''); setPdf(null) }
  }

  return (
    <div className="page setup">
      <div className="hdr">
        <div>
          <h1>Configuração</h1>
          <div className="sub">
            {cur.data.status.configured ? 'Seu perfil, stack, pesos das vagas e buscas. Edite e salve quando quiser.' : 'Envie seu currículo: o Claude sugere seu perfil, sua stack e as buscas, e você ajusta antes de salvar.'}
          </div>
        </div>
        <span className="sp grow" />
        {mode === 'review' && <button className="btn ghost" onClick={() => { setMode('start'); setSaved(null) }}>✦ Sugerir de novo a partir do currículo</button>}
      </div>

      {saved && (
        <div className="box setup-done">
          <b>Pronto.</b> Salvei {saved.files.join(', ')} e recalculei a nota de {saved.rescored} vagas.
          {saved.warnings?.length > 0 && <div className="muted">Ajustes automáticos: {saved.warnings.join('; ')}.</div>}
          <div className="row" style={{ marginTop: 10 }}><Link className="btn primary" to="/vagas">Ver vagas →</Link><Link className="btn ghost" to="/">Ir para Hoje</Link></div>
        </div>
      )}

      <BeforeYouStart open={mode === 'start'} />

      {mode === 'start' && (
        <div className="setup-start">
          <section className="box">
            <h2 className="t">1 · Seu currículo</h2>
            <label className="drop">
              <input type="file" accept=".pdf,.md,.txt,application/pdf,text/plain,text/markdown" onChange={(e) => onFile(e.target.files?.[0])} />
              <span className="ico">⇪</span>
              <span>{pdf ? <><b>{pdf.name}</b> · clique para trocar</> : <>Envie um <b>PDF</b>, <b>.md</b> ou <b>.txt</b></>}</span>
            </label>
            <div className="or"><span>ou cole o texto</span></div>
            <textarea rows={9} value={resumeText} placeholder="Cole aqui o conteúdo do seu currículo" onChange={(e) => { setResumeText(e.target.value); if (e.target.value) setPdf(null) }} />
          </section>
          <section className="box">
            <h2 className="t">2 · O que você procura <span className="muted" style={{ textTransform: 'none', letterSpacing: 0 }}>(opcional)</span></h2>
            <Labeled label="Cidade onde aceita vaga presencial ou híbrida"><input type="text" value={city} placeholder="ex.: Recife" onChange={(e) => setCity(e.target.value)} /></Labeled>
            <Labeled label="Em poucas palavras"><textarea rows={4} value={wishes} placeholder="ex.: vaga remota em USD ou relocação para a Europa; quero sair de frontend e ir para full stack" onChange={(e) => setWishes(e.target.value)} /></Labeled>
            <div className="setup-go">
              <ClaudeAction label="Sugerir configuração" path="/setup/suggest" defaultModel="sonnet" disabled={!hasInput}
                body={() => ({ resumeText, pdfBase64: pdf?.data, city, wishes })}
                onDone={(r) => { if (r.ok) { setDraft({ profile: r.profile, weights: r.weights, resumeMarkdown: r.resumeMarkdown ?? cur.data?.resumeMarkdown ?? null }); setNotes(r.notes ?? ''); setMode('review'); setSaved(null) } }} />
              <button className="btn ghost" onClick={() => { setDraft(cur.data!); setNotes(''); setMode('review') }}>Preencher à mão</button>
            </div>
            <p className="muted small">O currículo vai para o Claude Code instalado no seu computador, com a sua conta. Nada é salvo até você revisar e clicar em salvar.</p>
          </section>
        </div>
      )}

      {mode === 'review' && draft && (
        <>
          {notes && <div className="box setup-notes"><span className="claude-mark">✦</span> {notes}</div>}
          <Review draft={draft} setDraft={setDraft} onSaved={(r) => { setSaved(r); cur.reload(); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />
        </>
      )}
    </div>
  )
}
