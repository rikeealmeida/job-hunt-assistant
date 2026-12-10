import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, put, gained } from '../api.ts'
import { ClaudeAction, Loading, Markdown } from '../components/ui.tsx'
import { CodeEditor } from '../components/CodeEditor.tsx'

export default function ChallengePage() {
  const { id } = useParams()
  const [c, setC] = useState<any>()
  const [lang, setLang] = useState<'ts' | 'dart'>('dart')
  const [file, setFile] = useState('')
  const [text, setText] = useState('')
  const [dirty, setDirty] = useState(false)
  const [leftTab, setLeftTab] = useState<'readme' | 'review'>('readme')
  const [test, setTest] = useState<any>()
  const [testing, setTesting] = useState(false)
  const saveT = useRef<any>(undefined)

  const load = () => api(`/challenges/${id}`).then((x) => {
    setC(x)
    setLang((l) => (x.langs.includes(l) ? l : x.langs[0]))
  })
  useEffect(() => { load() }, [id])

  const files: string[] = c ? [...(c.files[lang] ?? []), c.answers[lang]] : []
  useEffect(() => {
    if (c && (!file || !files.includes(file))) setFile(files.find((f) => /\/(src|lib)\//.test(f)) ?? files[0])
  }, [c, lang])
  useEffect(() => {
    if (!file) return
    api(`/challenges/${id}/file?path=${encodeURIComponent(file)}`).then((r) => { setText(r.content); setDirty(false) })
  }, [file])

  async function save(v = text) {
    clearTimeout(saveT.current)
    await put(`/challenges/${id}/file`, { path: file, content: v })
    setDirty(false)
  }
  function onChange(v: string) {
    setText(v); setDirty(true)
    clearTimeout(saveT.current)
    saveT.current = setTimeout(() => save(v), 1200)
  }
  async function runTests() {
    if (dirty) await save()
    setTesting(true)
    try { setTest(await api(`/challenges/${id}/test`, { body: { lang } })) } finally { setTesting(false) }
  }

  if (!c) return <Loading />
  const ext = file.split('.').pop() ?? 'ts'
  return (
    <div className="page full">
      <div className="split">
        <div className="left">
          <div className="crumb"><Link to="/desafios">desafios</Link> / #{String(c.number).padStart(2, '0')}</div>
          <div className="tabs">
            <button className={leftTab === 'readme' ? 'on' : ''} onClick={() => setLeftTab('readme')}>enunciado</button>
            <button className={leftTab === 'review' ? 'on' : ''} onClick={() => setLeftTab('review')}>review {c.review ? '✔' : ''}</button>
          </div>
          {leftTab === 'readme' ? <Markdown text={c.readme} /> : (
            <>
              <div className="muted" style={{ fontSize: 13, marginBottom: 10 }}>O Claude lê o README, o código, os testes e o ANSWERS.md e revisa como um PR. O review é salvo em <code>REVIEW.md</code> na pasta do desafio.</div>
              <ClaudeAction label="Revisar como PR" path="/claude/challenge-review" defaultModel="opus" body={async () => { if (dirty) await save(); return { id, lang, testOutput: test?.output } }}
                onDone={(r) => { if (r.ok) { load(); gained(0, 'Review salvo em REVIEW.md') } }} />
              {c.review ? <div className="feedback"><div className="fh">✦ REVIEW.md</div><Markdown text={c.review} /></div> : <div className="empty">Ainda sem review.</div>}
            </>
          )}
        </div>
        <div className="right">
          <div className="toolbar">
            <div className="seg">{c.langs.map((l: 'ts' | 'dart') => <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>{l === 'ts' ? 'TypeScript' : 'Dart'}</button>)}</div>
            <select value={file} onChange={(e) => { if (dirty) save(); setFile(e.target.value) }}>
              {files.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
            <span className="muted mono" style={{ fontSize: 11 }}>{dirty ? '● não salvo' : 'salvo'}</span>
            <span className="sp" />
            <button className="btn primary" disabled={testing} onClick={runTests}>{testing ? 'rodando…' : `▶ ${lang === 'ts' ? 'vitest run' : 'dart test'}`}</button>
          </div>
          <div className="editor-wrap"><CodeEditor value={text} onChange={onChange} lang={ext} path={`${id}/${file}`} onSave={() => save()} /></div>
          <div className="results">
            {!test ? <div className="muted">⌘S salva · os testes rodam na pasta real ({testing ? 'na primeira vez instala dependências, pode demorar' : 'com o runner nativo'})</div> : (
              <>
                <b className={test.ok ? 'green' : 'red'}>{test.ok ? '✔ Todos os testes passaram' : test.timedOut ? '⏱ Tempo esgotado' : '✘ Falhas'}</b>
                <pre className="out" style={{ maxHeight: 300 }}>{test.output.slice(-8000)}</pre>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
