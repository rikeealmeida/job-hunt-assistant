// Preparo por vaga (Leva 3): plano de estudo, currículo ajustado e carta, gerados em PDF pelo Chrome headless.
// Nada é enviado a lugar nenhum: os PDFs ficam em data/applications/ para ele revisar e mandar manualmente.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { marked } from 'marked'

/** Cabeçalho (nome, título, contato) fica só no Mac; o corpo é o que vai para o Claude. */
export function splitResume(md: string): { header: string; body: string; name: string } {
  const i = md.search(/^## /m)
  const header = (i < 0 ? '' : md.slice(0, i)).trim()
  const body = (i < 0 ? md : md.slice(i)).trim()
  const name = /^#\s+(.+)$/m.exec(header)?.[1].trim() ?? ''
  return { header, body, name }
}

const MARKERS = { plan: '===PLANO===', resume: '===CURRICULO===', letter: '===CARTA===', notes: '===OBSERVACOES===' } as const

export function parsePrep(text: string): { plan: string; resume: string; letter: string; notes: string } {
  const out = { plan: '', resume: '', letter: '', notes: '' }
  const pos = (Object.entries(MARKERS) as [keyof typeof out, string][])
    .map(([k, m]) => ({ k, i: text.indexOf(m), m }))
    .filter((x) => x.i >= 0)
    .sort((a, b) => a.i - b.i)
  if (!pos.length) return { ...out, plan: text.trim() }
  pos.forEach((p, n) => {
    const end = n + 1 < pos.length ? pos[n + 1].i : text.length
    out[p.k] = text.slice(p.i + p.m.length, end).trim()
  })
  return out
}

export function jobDirName(key: string): string {
  const slug = key.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50)
  return `${slug || 'vaga'}-${createHash('sha1').update(key).digest('hex').slice(0, 8)}`
}

const esc = (s: string) => s.replace(/&(?![a-z#0-9]+;)/gi, '&amp;').replace(/</g, '&lt;')
const md = (s: string, breaks = false) => marked.parse(esc(s), { async: false, gfm: true, breaks }) as string
/** "### Cargo – Empresa" + "*datas*" viram uma linha só (cargo à esquerda, datas à direita), como no currículo original. */
const roles = (html: string) => html.replace(/<h3>([\s\S]*?)<\/h3>\s*<p><em>([\s\S]*?)<\/em><\/p>/g, '<div class="role"><h3>$1</h3><span>$2</span></div>')
  .replace(/<p><strong>([^<]*)<\/strong>\s*<em>([^<]*)<\/em><\/p>/g, '<div class="role"><h3>$1</h3><span>$2</span></div>')
  .replace(/<p><strong>([^<]*)<\/strong>\n<em>([^<]*)<\/em><\/p>/g, '<div class="role"><h3>$1</h3><span>$2</span></div>')

const CSS = `
@page { size: A4; margin: 11mm 13mm; }
* { box-sizing: border-box; }
body { font: 9.8pt/1.36 -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif; color: #1f2328; margin: 0; }
h1 { font-size: 20pt; letter-spacing: .5px; margin: 0; text-align: center; text-transform: uppercase; }
header p { margin: 3px 0; text-align: center; }
header p:nth-of-type(1) { font-size: 9.6pt; text-transform: uppercase; font-weight: 600; color: #333; }
header p:nth-of-type(2) { font-size: 9pt; color: #555; }
header { border-bottom: 1.5px solid #222; padding-bottom: 6px; margin-bottom: 8px; }
h2 { font-size: 10.6pt; text-transform: uppercase; letter-spacing: .4px; border-bottom: 1px solid #ccc; padding-bottom: 2px; margin: 9px 0 4px; }
h3 { font-size: 9.9pt; margin: 0; }
.role { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin: 6px 0 1px; }
.role span { color: #555; font-size: 9pt; white-space: nowrap; }
ul { margin: 1px 0 3px; padding-left: 15px; }
li { margin: 0; }
p { margin: 3px 0; }
.letter { font-size: 10.8pt; line-height: 1.55; }
.letter .date { margin: 18px 0 14px; color: #555; }
.letter p { margin: 0 0 10px; }
`

export function resumeHtml(header: string, body: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body><header>${md(header)}</header>${roles(md(body))}</body></html>`
}

export function letterHtml(header: string, letter: string, company: string, date: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body class="letter"><header>${md(header)}</header><div class="date">${esc(date)}${company ? ` · ${esc(company)}` : ''}</div>${md(letter, true)}</body></html>`
}

export function chromePath(): string | null {
  const c = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/chromium']
  return c.find((p) => p && existsSync(p)) ?? null
}

export function htmlToPdf(html: string, out: string): Promise<void> {
  const chrome = chromePath()
  if (!chrome) return Promise.reject(new Error('Não encontrei o Google Chrome para gerar o PDF (defina CHROME_PATH).'))
  const dir = mkdtempSync(join(tmpdir(), 'estudos-pdf-'))
  const file = join(dir, 'doc.html')
  writeFileSync(file, html)
  return new Promise((resolve, reject) => {
    const p = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--user-data-dir=${join(dir, 'prof')}`, `--print-to-pdf=${out}`, `file://${file}`], { stdio: ['ignore', 'ignore', 'pipe'] })
    let err = ''
    p.stderr.on('data', (d) => (err += d))
    const t = setTimeout(() => p.kill('SIGKILL'), 30000)
    p.on('error', (e) => { clearTimeout(t); reject(e) })
    p.on('close', () => {
      clearTimeout(t)
      rmSync(dir, { recursive: true, force: true })
      if (existsSync(out)) resolve()
      else reject(new Error(`o Chrome não gerou o PDF: ${err.slice(-400)}`))
    })
  })
}
