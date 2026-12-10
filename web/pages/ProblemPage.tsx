import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, gained, put } from '../api.ts'
import { ClaudeAction, FeedbackList, Loading, Markdown, Timer, useFetch } from '../components/ui.tsx'
import { PlanGate, PlanStrip } from '../components/PlanGate.tsx'
import { TracePlayer } from '../components/TracePlayer.tsx'
import { CodeEditor } from '../components/CodeEditor.tsx'

type Lang = 'ts' | 'dart' | 'cs'
const LANG_LABEL: Record<Lang, string> = { ts: 'TypeScript', dart: 'Dart', cs: 'C#' }
const STEP_LABEL = ['o que você recebe?', 'o que pedem?', 'quanto vale n?', 'estratégia', 'pseudocódigo']
const mult = (h: number) => (h <= 0 ? '×2' : h <= 2 ? '×1,5' : h <= 4 ? '×1' : '×0,6')
const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`
const fmt = (v: unknown) => JSON.stringify(v)

export default function ProblemPage() {
  const { id } = useParams()
  const [p, setP] = useState<any>()
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('lang') as Lang) || 'ts')
  const [code, setCode] = useState('')
  const [tab, setTab] = useState('enunciado')
  const [running, setRunning] = useState<'' | 'run' | 'submit'>('')
  const [result, setResult] = useState<any>()
  const [bigO, setBigO] = useState('')
  const [feedback, setFeedback] = useState<any[]>([])
  const [interview, setInterview] = useState(false)
  const [chat, setChat] = useState<{ role: string; text: string }[]>([])
  const [msg, setMsg] = useState('')
  const saveT = useRef<any>(undefined)
  const [editPlan, setEditPlan] = useState(false)
  const [showSolution, setShowSolution] = useState(false)
  const [active, setActive] = useState(0)
  const planOpts = useFetch<any>('/plan-options')
  const [trace, setTrace] = useState<any>()
  const [tracing, setTracing] = useState(false)
  const [traceLine, setTraceLine] = useState<number | undefined>()

  async function runTrace(caseIndex?: number) {
    let idx = caseIndex
    if (idx === undefined) {
      // padrão: menor caso visível que falhou; senão o primeiro
      const failing = (result?.cases ?? []).filter((c: any) => !c.hidden && !c.pass)
      idx = failing.length ? failing.sort((a: any, b: any) => JSON.stringify(a.input).length - JSON.stringify(b.input).length)[0].index : 0
    }
    setTracing(true)
    try {
      setTrace(await api(`/problems/${id}/trace`, { body: { lang, code, caseIndex: idx } }))
    } finally { setTracing(false) }
  }

  // heartbeat: só conta tempo com a aba visível
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      setActive((a) => a + 15000)
      api(`/problems/${id}/beat`, { body: {} }).catch(() => {})
    }, 15000)
    return () => clearInterval(t)
  }, [id])
  useEffect(() => { if (p) setActive(p.attempt.activeMs) }, [p?.attempt?.id, p?.attempt?.activeMs])

  useEffect(() => {
    setP(undefined); setResult(undefined); setTrace(undefined); setTab('enunciado'); setShowSolution(false); setEditPlan(false)
    api(`/problems/${id}`).then((d) => { setP(d); setBigO(d.state.big_o ?? '') })
    api(`/claude/feedback/code/${id}`).then(setFeedback)
    api(`/claude/interviewer/${id}`).then((d) => setChat(d.messages))
  }, [id])

  useEffect(() => {
    if (p) setCode(p.code[lang] ?? (p.attempt.planComment ? `${p.attempt.planComment}\n\n${p.starter[lang]}` : p.starter[lang]))
    localStorage.setItem('lang', lang)
  }, [p?.id, lang])

  function onCode(v: string) {
    setCode(v)
    clearTimeout(saveT.current)
    saveT.current = setTimeout(() => put(`/problems/${id}/code`, { lang, code: v }), 800)
  }

  async function run(submit: boolean) {
    setRunning(submit ? 'submit' : 'run')
    try {
      const r = await api(`/problems/${id}/run`, { body: { lang, code, submit, interview } })
      setResult(r.result)
      setP(r.problem)
      if (submit && r.result.passed === r.result.total && r.result.status === 'ok')
        gained(r.xp, r.mastered ? 'dominado! ★' : r.lostSeal ? 'resolvido, mas perdeu o selo de dominado' : r.firstSolve ? 'resolvido! volta para refazer em 3 dias' : r.redo ? 'refeito, ainda não dominado' : 'aceito de novo')
    } finally {
      setRunning('')
    }
  }

  async function reveal(level: number) {
    const d = await api(`/problems/${id}/hint`, { body: { level } })
    setP(d)
  }

  function planDone(np: any, comment: string) {
    setP(np)
    setEditPlan(false)
    if (comment && !code.startsWith('// PLANO')) onCode(`${comment}\n\n${code}`)
    else if (comment) onCode(code.replace(/^(\/\/.*\n)+/, comment + '\n'))
  }

  async function openSolution() {
    if (p.attempt.counted) await api(`/problems/${id}/solution-seen`, { body: {} })
    setShowSolution(true)
  }

  if (!p) return <Loading />
  const st = p.state
  const at = p.attempt
  const gate = (at.needsPlan || editPlan) && !interview
  const lastRun = result ? { status: result.status, passed: result.passed, total: result.total, failing: result.cases.filter((c: any) => !c.pass).slice(0, 2), stderr: result.stderr?.slice(0, 800) } : undefined
  const ctx = () => ({ problemId: id, lang, code, bigO, lastRun })

  return (
    <div className="page full">
      <div className="split">
        <div className="left">
          <div className="crumb"><Link to="/problemas">problemas</Link> / <Link to={`/padroes/${p.pattern}`}>{interview ? '???' : p.pattern}</Link></div>
          <div className="row" style={{ marginBottom: 12 }}>
            <h1>{p.title}</h1>
            <span className={`mono diff-${p.difficulty}`} style={{ fontSize: 12 }}>{p.difficulty}</span>
            {st.mastered ? <span className="pill g">★ dominado</span> : st.solved ? <span className="pill g">✔ resolvido</span> : null}
            <span className="sp" />
            {interview ? <Timer seconds={0} /> : at.counted && <span className={`mono ${active > at.targetMin * 60000 ? 'red' : 'muted'}`} style={{ fontSize: 12 }} title="tempo ativo (só conta com a aba visível)">⏱ {mmss(active)} / {at.targetMin}:00</span>}
          </div>
          {at.isRedo && <div className="redo-banner">🔁 <b>{st.mastered ? 'Confirmação' : 'Refazer do zero'}</b>{st.last_attempt_reason ? <> · da última vez: {st.last_attempt_reason}</> : null}<br /><span className="dim">Domina se resolver sem dicas, sem ver a solução, com o plano certo e em até {at.targetMin} min.</span></div>}
          <div className="tabs">
            {['enunciado', ...(interview ? ['entrevista'] : ['dicas']), 'feedback', 'solução'].map((t) => (
              <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}{t === 'dicas' && at.hints ? ` (${at.hints})` : ''}</button>
            ))}
          </div>

          {tab === 'enunciado' && (
            <>
              <Markdown text={p.statement} />
              {p.examples.map((e: any, k: number) => (
                <pre key={k}><b className="muted">Example {k + 1}</b>{'\n'}Input:  {e.input}{'\n'}Output: {e.output}{e.explanation ? `\n${e.explanation}` : ''}</pre>
              ))}
              {p.constraints?.length > 0 && <><div className="label" style={{ marginTop: 14 }}>Constraints</div><Markdown text={p.constraints.map((c: string) => `- \`${c}\``).join('\n')} /></>}
              <div className="label" style={{ marginTop: 18 }}>Big O da sua solução <span className="dim">(in English)</span></div>
              <textarea value={bigO} placeholder="O(n) time, O(n) space, because..." onChange={(e) => setBigO(e.target.value)} onBlur={() => put(`/problems/${id}/bigo`, { text: bigO })} style={{ minHeight: 70 }} />
            </>
          )}

          {tab === 'dicas' && (
            <>
              <div className="muted" style={{ fontSize: 13, marginBottom: 8 }}>Os 3 primeiros degraus são <b>perguntas</b> que seguem o roteiro. XP desta tentativa: <b className="mono">{mult(at.hints)}</b> ({at.hints} dica{at.hints === 1 ? '' : 's'}). Qualquer dica impede de dominar nesta tentativa.</div>
              {[0, 1, 2, 3, 4].map((k) => (
                <div key={k} className={`hint ${p.hints[k] ? 'open' : ''}`}>
                  <div className="label" style={{ margin: 0 }}>Degrau {k + 1} · {STEP_LABEL[k]}</div>
                  {p.hints[k] ? <div style={{ marginTop: 6 }}><Markdown text={k === 4 ? '```\n' + p.hints[k] + '\n```' : p.hints[k]} /></div>
                    : <button className="btn sm" style={{ marginTop: 8 }} disabled={k > p.hints.length} onClick={() => reveal(k + 1)}>abrir</button>}
                </div>
              ))}
              <div className="box" style={{ marginTop: 14 }}>
                <div className="muted" style={{ fontSize: 13, marginBottom: 8 }}>Ainda travado? O Claude olha <b>o seu plano e o seu código</b> e te devolve uma pergunta, sem nomear a estrutura. Conta como 1 dica.</div>
                <ClaudeAction label="Dica inteligente" path="/claude/hint" defaultModel="sonnet" body={ctx} onDone={(r) => r.ok && setFeedback([{ body: r.text, model: r.model, ts: 'agora' }, ...feedback])} />
              </div>
            </>
          )}

          {tab === 'entrevista' && (
            <>
              <div className="muted" style={{ fontSize: 13, marginBottom: 10 }}>Mock interview em inglês. O Claude faz o papel do entrevistador e vê o seu código a cada mensagem. Explique a abordagem <b>antes</b> de codar.</div>
              <div className="chat">
                {chat.map((m, k) => <div key={k} className={`msg ${m.role}`}><Markdown text={m.text} /></div>)}
              </div>
              <div style={{ marginTop: 12 }}>
                <textarea value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={chat.length ? 'Type your answer…' : '(opcional) primeira fala, ou só clique em começar'} style={{ minHeight: 70 }} />
                <div className="row" style={{ marginTop: 8 }}>
                  <span><ClaudeAction label={chat.length ? 'Enviar' : 'Começar entrevista'} path="/claude/interviewer" defaultModel="opus" disabled={!!chat.length && !msg.trim()}
                    body={() => ({ ...ctx(), message: msg })} onDone={(r) => { if (r.ok) { setChat(r.messages); setMsg('') } }} /></span>
                  <span className="sp" />
                  {chat.length > 0 && <ClaudeAction label="Terminei: me avalie" path="/claude/interviewer" defaultModel="opus" body={() => ({ ...ctx(), message: "I'm done. Please give me your final feedback and hiring decision." })} onDone={(r) => r.ok && setChat(r.messages)} />}
                  {chat.length > 0 && <button className="btn ghost sm" onClick={async () => { await api(`/claude/interviewer/${id}`, { method: 'DELETE' }); setChat([]) }}>reiniciar</button>}
                </div>
              </div>
            </>
          )}

          {tab === 'feedback' && (
            <>
              <div className="row"><ClaudeAction label="Pedir feedback do código" path="/claude/code-feedback" defaultModel="sonnet" body={ctx} onDone={(r) => r.ok && setFeedback([{ body: r.text, model: r.model, ts: 'agora' }, ...feedback])} /></div>
              <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Revisa corretude, Big O (inclusive o que você escreveu em inglês), legibilidade e como verbalizar na entrevista.</div>
              <FeedbackList items={feedback} />
              {!feedback.length && <div className="empty">Nenhum feedback ainda.</div>}
            </>
          )}

          {tab === 'solução' && (
            p.solutionUnlocked && !showSolution && at.counted ? (
              <div className="empty">A solução está liberada.<br /><span style={{ fontSize: 12 }}>Abrir agora zera o XP desta tentativa e impede de dominar o problema nela.</span><br /><button className="btn sm" style={{ marginTop: 10 }} onClick={openSolution}>mostrar mesmo assim</button></div>
            ) : p.solutionUnlocked ? (
              <>
                <div className="mono" style={{ color: 'var(--bright)' }}>{p.solution.bigO}</div>
                <Markdown text={p.solution.bigOWhy} className="muted" />
                <pre><code>{p.solution[lang]}</code></pre>
              </>
            ) : <div className="empty">🔒 A solução libera depois que você resolver ou abrir os 5 degraus de dica.<br /><span style={{ fontSize: 12 }}>Esforço produtivo é o que fixa o padrão.</span></div>
          )}
        </div>

        <div className="right">
          <div className="toolbar">
            <div className="seg">{(['ts', 'dart', 'cs'] as Lang[]).map((l) => <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>{LANG_LABEL[l]}</button>)}</div>
            <button className="btn ghost sm" title="voltar para a assinatura inicial" onClick={() => { if (confirmReset()) onCode(p.starter[lang]) }}>↺</button>
            <label className="row muted" style={{ fontSize: 12, gap: 5, cursor: 'pointer' }}>
              <input type="checkbox" checked={interview} onChange={(e) => { setInterview(e.target.checked); setTab(e.target.checked ? 'entrevista' : 'enunciado') }} /> entrevista
            </label>
            <span className="sp" />
            <button className="btn ghost" disabled={tracing || gate} onClick={() => runTrace()} title="grava a execução passo a passo num caso visível">{tracing ? 'gravando…' : '◉ execução'}</button>
            <button className="btn" disabled={!!running || gate} onClick={() => run(false)}>{running === 'run' ? 'rodando…' : '▶ Rodar'}</button>
            <button className="btn primary" disabled={!!running || gate} onClick={() => run(true)}>{running === 'submit' ? 'enviando…' : 'Enviar'}</button>
          </div>
          {!gate && at.planAnswers && <PlanStrip answers={at.planAnswers} options={planOpts.data} onEdit={() => setEditPlan(true)} />}
          {!gate && at.plan === 'skipped' && <div className="plan-strip"><span className="dim">roteiro dispensado neste padrão (5 planos certos seguidos)</span></div>}
          <div className="editor-wrap" style={{ position: 'relative' }}>
            {gate && <PlanGate key={at.id} problem={p} onDone={planDone} />}
            <CodeEditor value={code} onChange={onCode} lang={lang} path={`${id}.${lang}`} onSave={() => run(false)} readOnly={gate} highlightLine={trace ? traceLine : undefined} />
          </div>
          {trace && <TracePlayer trace={trace} onLine={setTraceLine} onClose={() => setTrace(undefined)} cases={p.tests.length} caseIndex={trace.caseIndex} onCase={(k) => runTrace(k)} />}
          <div className="results" style={trace ? { display: 'none' } : undefined}>
            {!result ? <div className="muted">▶ <b>Rodar</b> usa os {p.tests.length} casos visíveis · <b>Enviar</b> inclui +{p.hiddenCount} ocultos · ⌘S roda</div> : (
              <>
                <div className="row">
                  {result.status === 'ok'
                    ? <b className={result.passed === result.total ? 'green' : 'red'}>{result.passed === result.total ? '✔ Aceito' : '✘ Resposta errada'} · {result.passed}/{result.total} testes</b>
                    : <b className="red">{{ compile_error: '✘ Erro de compilação', runtime_error: '✘ Erro de execução', timeout: '⏱ Tempo esgotado' }[result.status as string]}</b>}
                  <span className="sp" /><span className="mono muted" style={{ fontSize: 11 }}>{result.ms} ms</span>
                </div>
                {result.stderr && <pre className="red" style={{ maxHeight: 180 }}>{result.stderr}</pre>}
                {result.stdout && <pre style={{ maxHeight: 120 }}><span className="muted">stdout:</span>{'\n'}{result.stdout}</pre>}
                {result.status === 'ok' && result.cases.map((c: any) => (
                  <div key={c.index} className={`case ${c.pass ? 'ok' : 'no'}`}>
                    <div className="row"><span className={c.pass ? 'green' : 'red'}>{c.pass ? '✔' : '✘'} caso {c.index + 1}{c.hidden ? ' (oculto)' : ''}</span><span className="sp" /><span className="muted">{c.ms !== undefined ? `${Number(c.ms).toFixed(2)} ms` : ''}</span></div>
                    {!c.hidden && <div><b>input</b>    {c.input.map(fmt).join(', ').slice(0, 300)}</div>}
                    {(!c.pass || !c.hidden) && <>
                      <div><b>esperado</b> {fmt(c.expected)?.slice(0, 300)}</div>
                      <div><b>recebido</b> {c.error ? <span className="red">{c.error}</span> : fmt(c.actual)?.slice(0, 300)}</div>
                    </>}
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function confirmReset() {
  return window.confirm('Voltar o código para a assinatura inicial?')
}
