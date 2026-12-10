// Funil de candidaturas (Leva 3). Nada aqui se candidata: só registra o que você fez manualmente.
import { getDb, today } from '../db.ts'
import { addDays } from '../progress/logic.ts'

export const STAGES = {
  applied: 'Candidatei',
  interview: 'Entrevista',
  test: 'Teste técnico',
  offer: 'Oferta',
  rejected: 'Recusado',
  withdrawn: 'Desisti',
} as const
export type Stage = keyof typeof STAGES
const ACTIVE: Stage[] = ['applied', 'interview', 'test']
export const FOLLOWUP_DAYS = 7

export function nextFollowup(stage: Stage, from: string): string | null {
  return ACTIVE.includes(stage) ? addDays(from, FOLLOWUP_DAYS) : null
}

type Hist = { stage: string; day: string }

export function apply(key: string, day = today()) {
  const db = getDb()
  if (!db.prepare('SELECT 1 FROM jobs WHERE key = ?').get(key)) throw new Error('vaga não encontrada')
  db.prepare(`UPDATE jobs SET status = 'applied', status_at = datetime('now','localtime') WHERE key = ?`).run(key)
  db.prepare(`INSERT INTO applications(job_key, stage, applied_at, stage_at, next_followup, history) VALUES (?, 'applied', ?, ?, ?, ?)
    ON CONFLICT(job_key) DO NOTHING`).run(key, day, day, nextFollowup('applied', day), JSON.stringify([{ stage: 'applied', day }]))
}

export function unapply(key: string) {
  getDb().prepare('DELETE FROM applications WHERE job_key = ?').run(key)
  getDb().prepare(`UPDATE jobs SET status = 'new', status_at = datetime('now','localtime') WHERE key = ?`).run(key)
}

function hist(key: string): Hist[] {
  const r = getDb().prepare('SELECT history FROM applications WHERE job_key = ?').get(key) as { history: string } | undefined
  if (!r) throw new Error('candidatura não encontrada')
  return JSON.parse(r.history)
}

export function setStage(key: string, stage: Stage, day = today()) {
  if (!(stage in STAGES)) throw new Error('etapa inválida')
  const h = [...hist(key), { stage, day }]
  getDb().prepare('UPDATE applications SET stage = ?, stage_at = ?, next_followup = ?, history = ? WHERE job_key = ?').run(stage, day, nextFollowup(stage, day), JSON.stringify(h), key)
}

export function followedUp(key: string, day = today()) {
  const h = [...hist(key), { stage: 'followup', day }]
  getDb().prepare('UPDATE applications SET next_followup = ?, history = ? WHERE job_key = ? AND next_followup IS NOT NULL').run(addDays(day, FOLLOWUP_DAYS), JSON.stringify(h), key)
}

export function saveNotes(key: string, notes: string) {
  getDb().prepare('UPDATE applications SET notes = ? WHERE job_key = ?').run(notes.slice(0, 10000), key)
}

export function listApplications() {
  const rows = getDb().prepare(`SELECT a.*, j.title, j.company, j.location, j.url, j.score, j.source, length(COALESCE(j.description, '')) AS description_len, (SELECT sp.id FROM study_plans sp WHERE sp.job_key = a.job_key AND sp.status IN ('active','done') ORDER BY sp.version DESC LIMIT 1) AS plan_id FROM applications a JOIN jobs j ON j.key = a.job_key ORDER BY a.stage_at DESC, a.applied_at DESC`).all() as any[]
  return rows.map((r) => ({ ...r, history: JSON.parse(r.history) as Hist[] }))
}

export function followupsDue(day = today()) {
  return listApplications().filter((a) => a.next_followup && a.next_followup <= day)
}

/** Candidaturas antigas (marcadas "aplicado" antes do funil existir) entram no funil uma vez. */
export function migrateApplied() {
  const rows = getDb().prepare(`SELECT key, COALESCE(date(status_at), date('now','localtime')) AS day FROM jobs WHERE status = 'applied' AND key NOT IN (SELECT job_key FROM applications)`).all() as { key: string; day: string }[]
  for (const r of rows) apply(r.key, r.day)
  return rows.length
}
