// Planos de estudo por vaga: versões, tarefas, conclusão pelos eventos do app, pular, reorganizar pela data.
import { getDb } from '../db.ts'
import { awardOnce } from '../progress/service.ts'
import type { Dropped, Plan, PlanSummary, TaskKind } from './catalog.ts'

const db = () => getDb()
export type TaskStatus = 'todo' | 'done' | 'skipped' | 'cut'
export const PLAN_DONE_XP = 200

interface TaskRow { id: number; plan_id: number; step: number; ord: number; kind: TaskKind; ref: string; title: string; why: string; status: TaskStatus; created_at: string; done_at: string | null }
interface PlanRow { id: number; job_key: string; version: number; status: string; interview_date: string | null; summary: string; steps: string; title_only: number; model: string | null; dropped: string; created_at: string; updated_at: string; done_at: string | null }

const sameItem = (t: { kind: string; ref: string }) => `${t.kind}:${t.ref.toLowerCase()}`

export function createPlan(jobKey: string, plan: Plan, o: { titleOnly: boolean; model: string; dropped: Dropped[] }): number {
  const d = db()
  const prev = d.prepare(`SELECT id, version FROM study_plans WHERE job_key = ? ORDER BY version DESC LIMIT 1`).get(jobKey) as { id: number; version: number } | undefined
  const doneBefore = new Set<string>()
  if (prev) {
    for (const t of d.prepare(`SELECT kind, ref FROM plan_tasks WHERE plan_id IN (SELECT id FROM study_plans WHERE job_key = ?) AND status = 'done'`).all(jobKey) as { kind: string; ref: string }[]) doneBefore.add(sameItem(t))
    d.prepare(`UPDATE study_plans SET status = 'archived', updated_at = datetime('now','localtime') WHERE job_key = ? AND status IN ('active','done')`).run(jobKey)
  }
  const r = d.prepare(`INSERT INTO study_plans (job_key, version, summary, steps, title_only, model, dropped) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(jobKey, (prev?.version ?? 0) + 1, JSON.stringify(plan.summary), JSON.stringify(plan.steps.map((s) => ({ title: s.title, goal: s.goal }))), o.titleOnly ? 1 : 0, o.model, JSON.stringify(o.dropped))
  const id = Number(r.lastInsertRowid)
  const ins = d.prepare(`INSERT INTO plan_tasks (plan_id, step, ord, kind, ref, title, why, status, done_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  let ord = 0
  plan.steps.forEach((s, si) => s.tasks.forEach((t) => {
    const done = doneBefore.has(sameItem({ kind: t.type, ref: t.ref }))
    ins.run(id, si, ord++, t.type, t.ref, t.title, t.why, done ? 'done' : 'todo', done ? new Date().toISOString() : null)
  }))
  return id
}

const tasksOf = (planId: number) => db().prepare(`SELECT * FROM plan_tasks WHERE plan_id = ? ORDER BY step, ord`).all(planId) as unknown as TaskRow[]
const counted = (t: TaskRow) => t.status !== 'skipped' && t.status !== 'cut'
const jobOf = (key: string) => (db().prepare(`SELECT key, title, company, location, url, description FROM jobs WHERE key = ?`).get(key) as any) ?? { key, title: key, company: '', url: '' }

function view(p: PlanRow) {
  const tasks = tasksOf(p.id)
  const meta = JSON.parse(p.steps) as { title: string; goal: string }[]
  const n = Math.max(meta.length, ...tasks.map((t) => t.step + 1))
  const steps = Array.from({ length: n }, (_, i) => ({ title: meta[i]?.title ?? `Etapa ${i + 1}`, goal: meta[i]?.goal ?? '', tasks: tasks.filter((t) => t.step === i) }))
  const c = tasks.filter(counted)
  return {
    id: p.id, jobKey: p.job_key, version: p.version, status: p.status, interviewDate: p.interview_date, titleOnly: !!p.title_only, model: p.model,
    summary: JSON.parse(p.summary) as PlanSummary, dropped: JSON.parse(p.dropped) as Dropped[], createdAt: p.created_at, doneAt: p.done_at,
    done: c.filter((t) => t.status === 'done').length, total: c.length,
    next: steps.flatMap((s) => s.tasks).find((t) => t.status === 'todo') ?? null,
    steps,
  }
}

export function getPlan(id: number) {
  const p = db().prepare(`SELECT * FROM study_plans WHERE id = ?`).get(id) as PlanRow | undefined
  if (!p) return undefined
  syncDone(id)
  const v = view(db().prepare(`SELECT * FROM study_plans WHERE id = ?`).get(id) as unknown as PlanRow)
  return { ...v, job: jobOf(p.job_key) }
}

export function listPlans() {
  const rows = db().prepare(`SELECT * FROM study_plans ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'done' THEN 1 ELSE 2 END, COALESCE(interview_date, '9999'), updated_at DESC, id DESC`).all() as unknown as PlanRow[]
  return rows.map((p) => {
    if (p.status === 'active') syncDone(p.id)
    const { steps, ...v } = view(db().prepare(`SELECT * FROM study_plans WHERE id = ?`).get(p.id) as unknown as PlanRow)
    const j = jobOf(p.job_key)
    return { ...v, status: (db().prepare(`SELECT status FROM study_plans WHERE id = ?`).get(p.id) as { status: string }).status, job: { title: j.title, company: j.company, url: j.url } }
  })
}

export function activePlanFor(jobKey: string): number | null {
  return (db().prepare(`SELECT id FROM study_plans WHERE job_key = ? AND status IN ('active','done') ORDER BY version DESC LIMIT 1`).get(jobKey) as { id: number } | undefined)?.id ?? null
}

// ---------- conclusão pelos eventos do app ----------
/** true se ele fez a tarefa na tela de destino depois que ela foi criada. */
function didIt(t: TaskRow): boolean {
  const since = t.created_at
  const evt = (kind: string, ref?: string, like = false) =>
    !!(ref === undefined
      ? db().prepare(`SELECT 1 FROM events WHERE kind = ? AND ts >= ? LIMIT 1`).get(kind, since)
      : db().prepare(`SELECT 1 FROM events WHERE kind = ? AND ref ${like ? 'LIKE' : '='} ? AND ts >= ? LIMIT 1`).get(kind, like ? `${ref}:%` : ref, since))
  switch (t.kind) {
    case 'problem': return evt('problem_solved', t.ref)
    case 'pattern': return evt('quiz', t.ref)
    case 'recognition': return evt('recognition')
    case 'complexity': return evt('complexity')
    case 'design': return evt('system_design', t.ref)
    case 'behavioral': return evt('behavioral', t.ref)
    case 'star': return evt('star_spoken', t.ref, true)
    case 'phrases': return evt('phrases')
    case 'talk': return evt('talk')
    case 'mock': return !!db().prepare(`SELECT 1 FROM mocks WHERE finished_at IS NOT NULL AND finished_at >= ? LIMIT 1`).get(since)
    case 'lesson': return !!db().prepare(`SELECT 1 FROM plan_lessons WHERE task_id = ? AND quiz_done = 1 AND spoken = 1`).get(t.id)
    default: return false // fundamental: botão "marcar como feita"
  }
}

export function syncDone(planId: number) {
  const upd = db().prepare(`UPDATE plan_tasks SET status = 'done', done_at = datetime('now','localtime') WHERE id = ?`)
  let changed = false
  for (const t of tasksOf(planId)) if (t.status === 'todo' && didIt(t)) { upd.run(t.id); changed = true }
  if (changed) finishIfComplete(planId)
}

export function setTaskStatus(taskId: number, status: TaskStatus) {
  const t = db().prepare(`SELECT plan_id FROM plan_tasks WHERE id = ?`).get(taskId) as { plan_id: number } | undefined
  if (!t) return
  db().prepare(`UPDATE plan_tasks SET status = ?, done_at = ? WHERE id = ?`).run(status, status === 'done' ? new Date().toISOString() : null, taskId)
  db().prepare(`UPDATE study_plans SET updated_at = datetime('now','localtime') WHERE id = ?`).run(t.plan_id)
  finishIfComplete(t.plan_id)
}

function finishIfComplete(planId: number) {
  const p = db().prepare(`SELECT status FROM study_plans WHERE id = ?`).get(planId) as { status: string } | undefined
  if (!p || p.status === 'archived') return
  const c = tasksOf(planId).filter(counted)
  const complete = c.length > 0 && c.every((t) => t.status === 'done')
  if (complete && p.status === 'active') {
    db().prepare(`UPDATE study_plans SET status = 'done', done_at = datetime('now','localtime') WHERE id = ?`).run(planId)
    awardOnce('study_plan_done', String(planId), PLAN_DONE_XP)
  } else if (!complete && p.status === 'done') db().prepare(`UPDATE study_plans SET status = 'active', done_at = NULL WHERE id = ?`).run(planId)
}

export function archivePlan(planId: number) {
  db().prepare(`UPDATE study_plans SET status = 'archived', updated_at = datetime('now','localtime') WHERE id = ?`).run(planId)
}

/** Próximas tarefas para a tela Hoje: do plano ativo com entrevista mais próxima (ou o mais recente). */
export function nextTasks(n = 3) {
  const p = db().prepare(`SELECT id, job_key FROM study_plans WHERE status = 'active' ORDER BY COALESCE(interview_date, '9999'), updated_at DESC, id DESC LIMIT 1`).get() as { id: number; job_key: string } | undefined
  if (!p) return []
  syncDone(p.id)
  const job = jobOf(p.job_key)
  return tasksOf(p.id).filter((t) => t.status === 'todo').slice(0, n).map((t) => ({ planId: p.id, taskId: t.id, kind: t.kind, ref: t.ref, title: t.title, why: t.why, job: `${job.company} · ${job.title}` }))
}

// ---------- data da entrevista e reorganização ----------
export function setInterviewDate(planId: number, date: string | null) {
  db().prepare(`UPDATE study_plans SET interview_date = ?, updated_at = datetime('now','localtime') WHERE id = ?`).run(date || null, planId)
}

/** Proposta aceita: as tarefas em `order` vêm primeiro (nessa ordem, cada uma na sua etapa); `cut` fica oculta. Cortadas que não estão no corte voltam a "a fazer". */
export function applyReorg(planId: number, r: { order: number[]; cut: number[] }) {
  const tasks = tasksOf(planId)
  const ids = new Set(tasks.map((t) => t.id))
  const set = db().prepare(`UPDATE plan_tasks SET ord = ?, status = ? WHERE id = ?`)
  const cut = new Set(r.cut.filter((x) => ids.has(x)))
  let ord = -10000
  for (const id of r.order) if (ids.has(id) && !cut.has(id)) set.run(ord++, 'todo', id)
  for (const t of tasks) {
    if (cut.has(t.id) && t.status !== 'done') set.run(t.ord, 'cut', t.id)
    else if (t.status === 'cut' && !cut.has(t.id) && !r.order.includes(t.id)) set.run(t.ord, 'todo', t.id)
  }
  db().prepare(`UPDATE study_plans SET updated_at = datetime('now','localtime') WHERE id = ?`).run(planId)
  finishIfComplete(planId)
}

/** Lê a proposta do Claude: ignora ids que não são tarefas a fazer; as esquecidas vão para o fim de `order`. */
export function parseReorg(text: string, todoIds: number[]): { order: number[]; cut: number[]; note: string } | null {
  const m = [...text.matchAll(/```json\s*([\s\S]*?)```/g)].at(-1)?.[1] ?? text
  let j: any
  try { j = JSON.parse(m) } catch { return null }
  if (!j || !Array.isArray(j.order)) return null
  const valid = new Set(todoIds)
  const cut = [...new Set((Array.isArray(j.cut) ? j.cut : []).map(Number).filter((x: number) => valid.has(x)))] as number[]
  const order = [...new Set(j.order.map(Number).filter((x: number) => valid.has(x) && !cut.includes(x)))] as number[]
  for (const id of todoIds) if (!order.includes(id) && !cut.includes(id)) order.push(id)
  return { order, cut, note: typeof j.note === 'string' ? j.note.slice(0, 400) : '' }
}
