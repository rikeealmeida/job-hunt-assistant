// Mini-lições de fundamentos da vaga: explicação curta + código + quiz + explicar em voz alta + revisão espaçada.
// Links só se abrirem de verdade (conferidos aqui); nunca link inventado.
import { getDb } from '../db.ts'
import { srsUpdate } from '../progress/service.ts'
import { parseJsonBlock } from '../speech/service.ts'
import { syncDone } from './service.ts'

export interface QuizQ { q: string; options: string[]; answer: number; explain: string }
export interface Lesson { explanation: string; code?: { lang: string; src: string }; quiz: QuizQ[]; speak: string; links: { title: string; url: string }[] }

const s = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export function parseLesson(text: string): Lesson | null {
  const j = parseJsonBlock(text)
  if (!j || typeof j !== 'object' || !s(j.explanation, 1)) return null
  const quiz = (Array.isArray(j.quiz) ? j.quiz : [])
    .map((q: any) => ({ q: s(q?.q, 400), options: Array.isArray(q?.options) ? q.options.map((o: any) => s(o, 200)).filter(Boolean).slice(0, 5) : [], answer: Number(q?.answer), explain: s(q?.explain, 400) }))
    .filter((q: QuizQ) => q.q && q.options.length >= 2 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length)
    .slice(0, 6)
  const links = (Array.isArray(j.links) ? j.links : [])
    .map((l: any) => ({ title: s(l?.title, 120) || s(l?.url, 120), url: s(l?.url, 500) }))
    .filter((l: { url: string }) => /^https:\/\/[^\s"'<>]+$/.test(l.url))
    .slice(0, 4)
  const code = j.code && s(j.code.src, 1) ? { lang: s(j.code.lang, 20) || 'text', src: s(j.code.src, 4000) } : undefined
  return { explanation: s(j.explanation, 6000), code, quiz, speak: s(j.speak, 300) || 'Explain this topic in your own words.', links }
}

type Status = (url: string) => Promise<number>
const httpStatus: Status = async (url) => {
  const r = await fetch(url, { method: 'GET', redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh) estudos-link-check' }, signal: AbortSignal.timeout(12_000) })
  r.body?.cancel().catch(() => {})
  return r.status
}
export async function checkLinks(links: Lesson['links'], status: Status = httpStatus): Promise<Lesson['links']> {
  const ok = await Promise.all(links.map(async (l) => { try { const c = await status(l.url); return c >= 200 && c < 400 } catch { return false } }))
  return links.filter((_, i) => ok[i])
}

// ---------- banco ----------
const db = () => getDb()
const planOf = (taskId: number) => (db().prepare(`SELECT plan_id FROM plan_tasks WHERE id = ?`).get(taskId) as { plan_id: number } | undefined)?.plan_id

export function saveLesson(taskId: number, topic: string, l: Lesson, model: string) {
  db().prepare(`INSERT INTO plan_lessons (task_id, topic, body, model) VALUES (?, ?, ?, ?) ON CONFLICT(task_id) DO UPDATE SET body = excluded.body, model = excluded.model`).run(taskId, topic, JSON.stringify(l), model)
}

export function getLesson(taskId: number) {
  const r = db().prepare(`SELECT * FROM plan_lessons WHERE task_id = ?`).get(taskId) as any
  const t = db().prepare(`SELECT t.id, t.plan_id, t.ref, t.title, t.why, t.status, p.job_key FROM plan_tasks t JOIN study_plans p ON p.id = t.plan_id WHERE t.id = ?`).get(taskId) as any
  if (!t) return undefined
  return { task: t, lesson: r?.body ? (JSON.parse(r.body) as Lesson) : null, quizDone: !!r?.quiz_done, spoken: !!r?.spoken, model: r?.model ?? null }
}

/** Corrige o quiz: as erradas viram cartões de revisão (kind 'lesson'), as certas avançam a caixa se já existirem. */
export function gradeLesson(taskId: number, answers: number[]) {
  const l = getLesson(taskId)?.lesson
  if (!l) throw new Error('lição ainda não gerada')
  let correct = 0
  l.quiz.forEach((q, i) => {
    const ok = answers[i] === q.answer
    if (ok) correct++
    srsUpdate(`ls:${taskId}:${i}`, 'lesson', ok, true)
  })
  db().prepare(`UPDATE plan_lessons SET quiz_done = 1 WHERE task_id = ?`).run(taskId)
  const p = planOf(taskId)
  if (p) syncDone(p)
  return { correct, total: l.quiz.length, results: l.quiz.map((q, i) => ({ ok: answers[i] === q.answer, answer: q.answer, explain: q.explain })) }
}

export function markSpoken(taskId: number) {
  db().prepare(`UPDATE plan_lessons SET spoken = 1 WHERE task_id = ?`).run(taskId)
  const p = planOf(taskId)
  if (p) syncDone(p)
}

/** Perguntas de lição vencidas na revisão espaçada (com a pergunta, para revisar na hora). */
export function lessonReviewDue(day = new Date().toLocaleDateString('sv-SE')) {
  const rows = db().prepare(`SELECT card_id FROM srs WHERE kind = 'lesson' AND due <= ? ORDER BY due`).all(day) as { card_id: string }[]
  return rows.flatMap((r) => {
    const [, tid, qi] = r.card_id.split(':')
    const l = getLesson(Number(tid))
    const q = l?.lesson?.quiz[Number(qi)]
    return q ? [{ cardId: r.card_id, taskId: Number(tid), topic: l!.task.title, ...q }] : []
  })
}

export function reviewAnswer(cardId: string, correct: boolean) {
  srsUpdate(cardId, 'lesson', correct, false)
}
