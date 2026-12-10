// Rotas da Leva 3: funil de candidaturas, preparo por vaga (PDF) e alertas.
import { Hono } from 'hono'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { call } from '../api-claude.ts'
import { getDb } from '../db.ts'
import { DATA } from '../paths.ts'
import * as funnel from './funnel.ts'
import { takePendingAlerts } from './alerts.ts'
import { htmlToPdf, jobDirName, letterHtml, parsePrep, resumeHtml, splitResume } from './prep.ts'

export const applicationsApi = new Hono()
applicationsApi.get('/', (c) => c.json({ items: funnel.listApplications(), stages: funnel.STAGES, due: funnel.followupsDue().length }))
applicationsApi.post('/:key/stage', async (c) => {
  const b = await c.req.json()
  if (!(b.stage in funnel.STAGES)) return c.json({ error: 'etapa' }, 400)
  funnel.setStage(decodeURIComponent(c.req.param('key')), b.stage)
  return c.json({ ok: true })
})
applicationsApi.post('/:key/followup', (c) => {
  funnel.followedUp(decodeURIComponent(c.req.param('key')))
  return c.json({ ok: true })
})
applicationsApi.put('/:key/notes', async (c) => {
  const b = await c.req.json()
  funnel.saveNotes(decodeURIComponent(c.req.param('key')), String(b.notes ?? ''))
  return c.json({ ok: true })
})

export const alertsApi = new Hono()
alertsApi.get('/', (c) => c.json({ alerts: takePendingAlerts() }))

// ---------- preparo por vaga ----------
export const prepApi = new Hono()
const RESUME = () => join(DATA, 'resume.md')
const jobOf = (key: string) => getDb().prepare('SELECT key, title, company, location, url, description FROM jobs WHERE key = ?').get(key) as any
const prepOf = (key: string) => getDb().prepare('SELECT * FROM job_prep WHERE job_key = ?').get(key) as any
const dirOf = (key: string) => join(DATA, 'applications', jobDirName(key))
const FILES = { 'curriculo.pdf': 'curriculo.pdf', 'carta.pdf': 'carta.pdf' } as const

function view(key: string) {
  const p = prepOf(key)
  const dir = dirOf(key)
  return {
    job: jobOf(key),
    prep: p ?? null,
    hasResume: existsSync(RESUME()),
    files: Object.keys(FILES).filter((f) => existsSync(join(dir, f))),
  }
}

prepApi.get('/:key', (c) => {
  const key = decodeURIComponent(c.req.param('key'))
  if (!jobOf(key)) return c.json({ error: 'vaga não encontrada' }, 404)
  return c.json(view(key))
})

prepApi.post('/:key/generate', async (c) => {
  const key = decodeURIComponent(c.req.param('key'))
  const job = jobOf(key)
  if (!job) return c.json({ ok: false, text: 'vaga não encontrada' }, 404)
  if (!existsSync(RESUME())) return c.json({ ok: false, text: 'Falta o currículo base em data/resume.md.' })
  const b = await c.req.json().catch(() => ({}))
  const { body } = splitResume(readFileSync(RESUME(), 'utf8'))
  const prompt = `# Vaga: ${job.title} — ${job.company}\nLocal: ${job.location}\n\n## Descrição da vaga\n${String(job.description ?? '').slice(0, 12000) || '(sem descrição: use o título)'}\n\n---\n\n# Currículo base (corpo)\n${body}`
  const r = await call('jobPrep', prompt, b)
  if (!r.ok) return c.json(r)
  const p = parsePrep(r.text)
  getDb().prepare(`INSERT INTO job_prep(job_key, plan, resume_md, letter_md, notes, model) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(job_key) DO UPDATE SET plan = excluded.plan, resume_md = excluded.resume_md, letter_md = excluded.letter_md, notes = excluded.notes, model = excluded.model, updated = datetime('now','localtime')`)
    .run(key, p.plan, p.resume, p.letter, p.notes, r.model)
  return c.json({ ok: true, model: r.model, ...view(key) })
})

prepApi.put('/:key', async (c) => {
  const key = decodeURIComponent(c.req.param('key'))
  if (!prepOf(key)) return c.json({ error: 'gere o preparo antes' }, 400)
  const b = await c.req.json()
  getDb().prepare(`UPDATE job_prep SET resume_md = ?, letter_md = ?, updated = datetime('now','localtime') WHERE job_key = ?`).run(String(b.resume_md ?? ''), String(b.letter_md ?? ''), key)
  return c.json({ ok: true })
})

prepApi.post('/:key/pdf', async (c) => {
  const key = decodeURIComponent(c.req.param('key'))
  const p = prepOf(key)
  const job = jobOf(key)
  if (!p || !job) return c.json({ error: 'gere o preparo antes' }, 400)
  const { header } = splitResume(readFileSync(RESUME(), 'utf8'))
  const dir = dirOf(key)
  mkdirSync(dir, { recursive: true })
  const date = new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })
  try {
    await htmlToPdf(resumeHtml(header, p.resume_md), join(dir, 'curriculo.pdf'))
    await htmlToPdf(letterHtml(header, p.letter_md, job.company, date), join(dir, 'carta.pdf'))
    writeFileSync(join(dir, 'vaga.txt'), `${job.title} — ${job.company}\n${job.url}\n`)
  } catch (e: any) {
    return c.json({ error: String(e?.message ?? e) }, 500)
  }
  return c.json({ ok: true, ...view(key) })
})

prepApi.get('/:key/files/:name', (c) => {
  const key = decodeURIComponent(c.req.param('key'))
  const name = c.req.param('name')
  if (!(name in FILES)) return c.json({ error: 'arquivo' }, 404)
  const f = join(dirOf(key), name)
  if (!existsSync(f)) return c.json({ error: 'ainda não gerado' }, 404)
  const job = jobOf(key)
  const nice = `${name.replace('.pdf', '')}-${jobDirName(job?.company ?? 'vaga').replace(/-[0-9a-f]{8}$/, '')}.pdf`
  return new Response(readFileSync(f), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${nice}"` } })
})
