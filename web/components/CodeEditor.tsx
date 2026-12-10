import { useEffect, useRef } from 'react'
import Editor, { loader, type OnMount } from '@monaco-editor/react'
import * as monaco from 'monaco-editor'
import editorWorker from 'monaco-editor/editor/editor.worker?worker'
import tsWorker from 'monaco-editor/language/typescript/ts.worker?worker'
import jsonWorker from 'monaco-editor/language/json/json.worker?worker'

// Monaco empacotado localmente (sem CDN)
;(self as any).MonacoEnvironment = {
  getWorker(_: string, label: string) {
    if (label === 'typescript' || label === 'javascript') return new tsWorker()
    if (label === 'json') return new jsonWorker()
    return new editorWorker()
  },
}
loader.config({ monaco })

let themed = false
function ensureTheme() {
  if (themed) return
  themed = true
  monaco.editor.defineTheme('estudos', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '7d8590', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'ff7b72' },
      { token: 'string', foreground: 'a5d6ff' },
      { token: 'number', foreground: '79c0ff' },
      { token: 'type', foreground: 'ffa657' },
      { token: 'identifier', foreground: 'e6edf3' },
    ],
    colors: {
      'editor.background': '#0d1117',
      'editor.lineHighlightBackground': '#161b2288',
      'editorLineNumber.foreground': '#484f58',
      'editorLineNumber.activeForeground': '#e6edf3',
      'editorGutter.background': '#0d1117',
      'editor.selectionBackground': '#1f6feb55',
    },
  })
  // problemas são scripts soltos: não reclamar de "variável não usada" e afins
  monaco.typescript.typescriptDefaults.setDiagnosticsOptions({ diagnosticCodesToIgnore: [6133, 6196, 2393, 2451, 1375, 1378, 2792, 2307] })
  monaco.typescript.typescriptDefaults.setCompilerOptions({ target: monaco.typescript.ScriptTarget.ES2020, strict: true, allowNonTsExtensions: true, lib: ['es2023'] })
}

const LANG: Record<string, string> = { ts: 'typescript', dart: 'dart', cs: 'csharp', md: 'markdown', json: 'json', yaml: 'yaml' }

export function CodeEditor({ value, onChange, lang, readOnly, height = '100%', onSave, path, highlightLine }: {
  value: string
  onChange?: (v: string) => void
  lang: string
  readOnly?: boolean
  height?: string | number
  onSave?: () => void
  path?: string
  /** linha destacada (visualizador de execução) */
  highlightLine?: number
}) {
  const ed = useRef<any>(null)
  const deco = useRef<any>(null)
  useEffect(() => {
    const e = ed.current
    if (!e) return
    deco.current ??= e.createDecorationsCollection()
    if (!highlightLine) { deco.current.clear(); return }
    deco.current.set([{ range: new monaco.Range(highlightLine, 1, highlightLine, 1), options: { isWholeLine: true, className: 'trace-line', glyphMarginClassName: 'trace-glyph' } }])
    e.revealLineInCenterIfOutsideViewport(highlightLine)
  }, [highlightLine])
  const mount: OnMount = (editor, m) => {
    ed.current = editor
    if (onSave) editor.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.KeyS, () => onSave())
  }
  return (
    <Editor
      height={height}
      path={path}
      language={LANG[lang] ?? lang}
      value={value}
      theme="estudos"
      beforeMount={ensureTheme}
      onMount={mount}
      onChange={(v) => onChange?.(v ?? '')}
      options={{
        readOnly,
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 13.5,
        fontLigatures: true,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        tabSize: 2,
        renderLineHighlight: 'line',
        padding: { top: 12 },
        smoothScrolling: true,
        automaticLayout: true,
        wordWrap: lang === 'md' ? 'on' : 'off',
        lineNumbers: lang === 'md' ? 'off' : 'on',
      }}
    />
  )
}
