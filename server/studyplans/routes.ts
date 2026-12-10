// Rotas dos planos de estudo por vaga (/api/study-plans).
import { Hono } from 'hono'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { call } from '../api-claude.ts'
import { getDb, kvGet, kvSet } from '../db.ts'
import { DATA } from '../paths.ts'
import { splitResume } from '../jobs/prep.ts'
import * as sp from '../speech/service.ts'
import { speechMetrics } from '../../shared/speech.ts'
import { buildCatalog, catalogText, validatePlan } from './catalog.ts'
import * as svc from './service.ts'
import * as les from './lessons.ts'

export const studyPlansApi = new Hono()
const db = () => getDb()
const RESUME = () => join(DATA, 'resume.md')
export const SHORT_DESCRIPTION = 300

const jobOf = (key: string) => db().prepare(`SELECT key, title, company, location, url, description FROM jobs WHERE key = ?`).get(key) as any

function progressText(): string {
  const q = <T,>(sql: string) => db().prepare(sql).all() as T[]
  const mastered = q<{ problem_id: string }>(`SELECT problem_id FROM problem_state WHERE mastered = 1`).map((r) => r.problem_id)
  const solved = q<{ problem_id: string }>(`SELECT problem_id FROM problem_state WHERE solved = 1 AND mastered = 0`).map((r) => r.problem_id)
  const quiz = q<{ pattern: string; best: number }>(`SELECT pattern, best FROM quiz_results`).map((r) => `${r.pattern} ${r.best}%`)
  const designs = q<{ ref: string }>(`SELECT DISTINCT ref FROM events WHERE kind = 'system_design'`).map((r) => r.ref)
  const stars = q<{ ref: string }>(`SELECT DISTINCT ref FROM speech WHERE kind = 'star'`).map((r) => r.ref)
  return [
    `Problemas dominados: ${mastered.join(', ') || 'nenhum'}`,
    `Problemas resolvidos (ainda não dominados): ${solved.join(', ') || 'nenhum'}`,
    `Quiz de padrões (melhor nota): ${quiz.join(', ') || 'nenhum'}`,
    `System Design já feitos: ${designs.join(', ') || 'nenhum'}`,
    `Perguntas STAR já treinadas falando: ${stars.join(', ') || 'nenhuma'}`,
    `Histórias STAR cadastradas: ${sp.listStories().map((s) => s.title).join('; ') || 'nenhuma'}`,
  ].join('\n')
}

studyPlansApi.get('/', (c) => c.json({ plans: svc.listPlans() }))

studyPlansApi.get('/job/:key', (c) => {
  const key = decodeURIComponent(c.req.param('key'))
  const j = jobOf(key)
  if (!j) return c.json({ error: 'vaga não encontrada' }, 404)
  return c.json({ planId: svc.activePlanFor(key), descriptionLength: String(j.description ?? '').length, short: String(j.description ?? '').length < SHORT_DESCRIPTION })
})

studyPlansApi.post('/generate', async (c) => {
  const b = await c.req.json().catch(() => ({}))
  const key = String(b.jobKey ?? '')
  const job = jobOf(key)
  if (!job) return c.json({ ok: false, text: 'vaga não encontrada' }, 404)
  const pasted = typeof b.description === 'string' ? b.description.trim() : ''
  if (pasted.length >= 80) { db().prepare(`UPDATE jobs SET description = ? WHERE key = ?`).run(pasted.slice(0, 20000), key); job.description = pasted }
  const desc = String(job.description ?? '')
  const titleOnly = desc.length < SHORT_DESCRIPTION
  const resume = existsSync(RESUME()) ? splitResume(readFileSync(RESUME(), 'utf8')).body : '(sem currículo base em data/resume.md)'
  const catalog = buildCatalog()
  const prompt = `# Vaga: ${job.title} — ${job.company}\nLocal: ${job.location}\n\n## Descrição da vaga\n${titleOnly ? `(vaga só com o título${desc ? `; trecho: ${desc}` : ''})` : desc.slice(0, 12000)}\n\n---\n\n# Currículo base (corpo)\n${resume}\n\n---\n\n# Progresso dele no app\n${progressText()}\n\n---\n\n# Catálogo do app (type: ref = título)\n${catalogText(catalog)}`
  const r = await call('studyPlan', prompt, b)
  if (!r.ok) return c.json(r)
  const raw = sp.parseJsonBlock(r.text)
  const { plan, dropped } = validatePlan(raw, catalog)
  if (!plan.steps.length) return c.json({ ok: false, text: 'O Claude não devolveu um plano válido. Tente de novo.' })
  const id = svc.createPlan(key, plan, { titleOnly, model: r.model, dropped })
  return c.json({ ok: true, planId: id, model: r.model, dropped })
})

studyPlansApi.get('/next', (c) => c.json({ tasks: svc.nextTasks(3) }))

studyPlansApi.get('/:id{[0-9]+}', (c) => {
  const p = svc.getPlan(Number(c.req.param('id')))
  if (!p) return c.json({ error: 'plano não encontrado' }, 404)
  const pending = kvGet(`studyplan.reorg.${p.id}`)
  return c.json({ ...p, reorg: pending ? JSON.parse(pending) : null })
})

studyPlansApi.post('/tasks/:taskId/status', async (c) => {
  const b = await c.req.json()
  if (!['todo', 'done', 'skipped'].includes(b.status)) return c.json({ error: 'status' }, 400)
  svc.setTaskStatus(Number(c.req.param('taskId')), b.status)
  return c.json({ ok: true })
})

studyPlansApi.post('/:id/date', async (c) => {
  const b = await c.req.json()
  const d = typeof b.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : null
  svc.setInterviewDate(Number(c.req.param('id')), d)
  return c.json({ ok: true })
})

studyPlansApi.post('/:id/archive', (c) => { svc.archivePlan(Number(c.req.param('id'))); return c.json({ ok: true }) })

// ---------- reorganizar até a entrevista: prévia → aceitar/descartar ----------
studyPlansApi.post('/:id/reorg', async (c) => {
  const id = Number(c.req.param('id'))
  const p = svc.getPlan(id)
  if (!p) return c.json({ ok: false, text: 'plano não encontrado' }, 404)
  if (!p.interviewDate) return c.json({ ok: false, text: 'Ponha a data da entrevista primeiro.' })
  const b = await c.req.json().catch(() => ({}))
  const open = p.steps.flatMap((s) => s.tasks.map((t) => ({ ...t, stepTitle: s.title }))).filter((t) => t.status === 'todo' || t.status === 'cut')
  if (!open.length) return c.json({ ok: false, text: 'Não há tarefas a fazer.' })
  const today = new Date().toLocaleDateString('sv-SE')
  const prompt = `Hoje: ${today}. Entrevista: ${p.interviewDate}.\nVaga: ${p.job.title} — ${p.job.company}\nLacunas: ${p.summary.gaps.join('; ')}\n${b.hoursPerDay ? `Ele disse que pode estudar ~${b.hoursPerDay} h por dia.\n` : ''}\n## Tarefas que faltam (id · tipo · etapa · título · porquê)\n${open.map((t) => `${t.id} · ${t.kind} · ${t.stepTitle} · ${t.title} · ${t.why}`).join('\n')}`
  const r = await call('studyReorg', prompt, b)
  if (!r.ok) return c.json(r)
  const prop = svc.parseReorg(r.text, open.map((t) => t.id))
  if (!prop) return c.json({ ok: false, text: 'Resposta do Claude sem proposta válida.' })
  const title = (tid: number) => open.find((t) => t.id === tid)?.title ?? String(tid)
  const pending = { ...prop, orderTitles: prop.order.map(title), cutTitles: prop.cut.map(title), model: r.model }
  kvSet(`studyplan.reorg.${id}`, JSON.stringify(pending))
  return c.json({ ok: true, reorg: pending })
})

studyPlansApi.post('/:id/reorg/apply', (c) => {
  const id = Number(c.req.param('id'))
  const raw = kvGet(`studyplan.reorg.${id}`)
  if (!raw) return c.json({ error: 'nada pendente' }, 400)
  svc.applyReorg(id, JSON.parse(raw))
  kvSet(`studyplan.reorg.${id}`, '')
  return c.json({ ok: true })
})
studyPlansApi.post('/:id/reorg/discard', (c) => { kvSet(`studyplan.reorg.${c.req.param('id')}`, ''); return c.json({ ok: true }) })

// ---------- mini-lições ----------
studyPlansApi.get('/lesson/:taskId', (c) => {
  const l = les.getLesson(Number(c.req.param('taskId')))
  if (!l) return c.json({ error: 'lição não encontrada' }, 404)
  return c.json(l)
})

studyPlansApi.post('/lesson/:taskId/generate', async (c) => {
  const taskId = Number(c.req.param('taskId'))
  const l = les.getLesson(taskId)
  if (!l) return c.json({ ok: false, text: 'tarefa não encontrada' }, 404)
  const b = await c.req.json().catch(() => ({}))
  const job = jobOf(l.task.job_key)
  const prompt = `# Tema da mini-lição\n${l.task.ref}\n\n## Por que está no plano\n${l.task.why}\n\n## Vaga\n${job?.title ?? ''} — ${job?.company ?? ''}\n${String(job?.description ?? '').slice(0, 4000)}`
  const r = await call('studyLesson', prompt, b, { tools: ['WebSearch', 'WebFetch'] })
  if (!r.ok) return c.json(r)
  const lesson = les.parseLesson(r.text)
  if (!lesson || lesson.quiz.length < 2) return c.json({ ok: false, text: 'O Claude não devolveu uma lição válida. Tente de novo.' })
  lesson.links = await les.checkLinks(lesson.links)
  les.saveLesson(taskId, l.task.ref, lesson, r.model)
  return c.json({ ok: true, ...les.getLesson(taskId) })
})

studyPlansApi.post('/lesson/:taskId/grade', async (c) => {
  const b = await c.req.json()
  try { return c.json(les.gradeLesson(Number(c.req.param('taskId')), Array.isArray(b.answers) ? b.answers.map(Number) : [])) } catch (e: any) { return c.json({ error: e.message }, 400) }
})

/** Explicar o tema em voz alta: grava como fala (kind 'lesson'), marca a parte falada; o feedback usa /speech/:id/feedback. */
studyPlansApi.post('/lesson/:taskId/speak', async (c) => {
  const taskId = Number(c.req.param('taskId'))
  const b = await c.req.json()
  const text = String(b.transcript ?? '').slice(0, 20000)
  const marks = (Array.isArray(b.marks) ? b.marks : []).filter((m: any) => Number.isFinite(m?.t) && Number.isFinite(m?.words)).slice(0, 5000)
  const metrics = speechMetrics({ marks, text })
  const id = sp.recordSpeech({ kind: 'lesson', ref: String(taskId), transcript: text, metrics })
  if (metrics.words >= 25) les.markSpoken(taskId)
  return c.json({ id, metrics, counted: metrics.words >= 25 })
})

studyPlansApi.get('/review', (c) => c.json({ items: les.lessonReviewDue() }))
studyPlansApi.post('/review', async (c) => {
  const b = await c.req.json()
  les.reviewAnswer(String(b.cardId), !!b.correct)
  return c.json({ ok: true })
})
