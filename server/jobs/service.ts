import { weights } from '../config.ts'
import { getDb, kvGet, kvSet } from '../db.ts'
import { extractFeatures } from './extract.ts'
import { scoreJob } from './scoring.ts'
import { SOURCES, isRelevant } from './sources/index.ts'
import type { RawJob } from './types.ts'
import { alertNewJobs, markAlerted, type AlertRow } from './alerts.ts'

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
export const jobKey = (j: RawJob) => `${fold(j.company)}|${fold(j.title)}`

export interface JobRow {
  key: string; source: string; title: string; company: string; location: string; url: string; description: string
  posted_at: string; score: number; discard: number; reasons: string; status: string; status_at: string | null; first_seen: string
}

const evaluate = (j: RawJob) => scoreJob(extractFeatures(j))

export function upsertJobs(jobs: RawJob[]): number {
  const db = getDb()
  const stmt = db.prepare(`
    INSERT INTO jobs (key, source, source_id, title, company, location, url, description, posted_at, score, discard, reasons, tags, salary_text)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      score = excluded.score, reasons = excluded.reasons, discard = excluded.discard, url = excluded.url,
      description = excluded.description, location = excluded.location, tags = excluded.tags, salary_text = excluded.salary_text,
      last_seen = datetime('now','localtime')
  `)
  let n = 0
  for (const j of jobs) {
    if (!j.url || !j.title) continue
    const s = evaluate(j)
    stmt.run(jobKey(j), j.source, j.sourceId, j.title, j.company, j.location, j.url, j.description.slice(0, 20000), j.postedAt, s.score, s.discard ? 1 : 0, JSON.stringify(s.reasons),
      j.tags?.length ? JSON.stringify(j.tags) : null, j.salaryText ?? null)
    n++
  }
  return n
}

/** Reavalia todas as vagas guardadas (ao iniciar e quando a configuração muda). */
export function rescoreAll(): number {
  const db = getDb()
  const rows = db.prepare(`SELECT key, source, source_id, title, company, location, url, description, posted_at, tags, salary_text FROM jobs`).all() as any[]
  const upd = db.prepare(`UPDATE jobs SET score = ?, discard = ?, reasons = ? WHERE key = ?`)
  for (const r of rows) {
    const j: RawJob = { source: r.source, sourceId: r.source_id ?? '', title: r.title, company: r.company ?? '', location: r.location ?? '', url: r.url,
      description: r.description ?? '', postedAt: r.posted_at ?? '', tags: r.tags ? JSON.parse(r.tags) : undefined, salaryText: r.salary_text ?? undefined }
    const s = evaluate(j)
    upd.run(s.score, s.discard ? 1 : 0, JSON.stringify(s.reasons), r.key)
  }
  return rows.length
}

export interface RefreshReport { at: string; sources: Record<string, { ok: boolean; fetched: number; relevant: number; error?: string }> }

let running: Promise<RefreshReport> | null = null

export function refreshOpenSources(): Promise<RefreshReport> {
  if (running) return running
  running = (async () => {
    const report: RefreshReport = { at: new Date().toISOString(), sources: {} }
    await Promise.all(Object.entries(SOURCES).map(async ([name, fn]) => {
      try {
        const all = await fn()
        const rel = all.filter(isRelevant)
        upsertJobs(rel)
        report.sources[name] = { ok: true, fetched: all.length, relevant: rel.length }
      } catch (e: any) {
        report.sources[name] = { ok: false, fetched: 0, relevant: 0, error: String(e?.message ?? e) }
      }
    }))
    kvSet('jobs.lastRefresh', JSON.stringify(report))
    checkAlerts()
    return report
  })().finally(() => { running = null })
  return running
}

export function isRefreshing() { return running !== null }

export function lastRefresh(): RefreshReport | undefined {
  const v = kvGet('jobs.lastRefresh')
  return v ? JSON.parse(v) : undefined
}

export function refreshIfStale(hours = 12) {
  const last = lastRefresh()
  if (!last || Date.now() - new Date(last.at).getTime() > hours * 3600_000) void refreshOpenSources()
}

export function listJobs(status: 'new' | 'applied' | 'discarded') {
  const db = getDb()
  const rows = status === 'new'
    ? db.prepare(`SELECT * FROM jobs WHERE status = 'new' AND discard = 0 AND date(posted_at) >= date('now','-45 days') ORDER BY score DESC, posted_at DESC LIMIT ?`).all(weights().listSize)
    : db.prepare(`SELECT * FROM jobs WHERE status = ? ORDER BY status_at DESC LIMIT 200`).all(status)
  return (rows as unknown as JobRow[]).map(rowToApi)
}

export function rowToApi(r: JobRow) {
  return { ...r, reasons: JSON.parse(r.reasons), description: r.description?.slice(0, 1500) }
}

export function setJobStatus(key: string, status: 'new' | 'applied' | 'discarded') {
  getDb().prepare(`UPDATE jobs SET status = ?, status_at = datetime('now','localtime') WHERE key = ?`).run(status, key)
}

export function countNewTop(min = 80): number {
  return (getDb().prepare(`SELECT COUNT(*) AS n FROM jobs WHERE status='new' AND discard=0 AND score >= ? AND date(posted_at) >= date('now','-45 days')`).get(min) as { n: number }).n
}

const alertMin = () => Number((weights() as any).alertMin ?? 90)
function alertCandidates(): AlertRow[] {
  return getDb().prepare(`SELECT key, title, company, score FROM jobs WHERE status = 'new' AND discard = 0 AND score >= ? AND date(posted_at) >= date('now','-45 days')`).all(alertMin()) as unknown as AlertRow[]
}

/** Na primeira vez, as vagas que já existiam não geram aviso (só as que aparecerem depois). */
export function seedAlerts() {
  if (kvGet('alerts.seeded')) return
  markAlerted(alertCandidates().map((r) => r.key))
  kvSet('alerts.seeded', '1')
}

export function checkAlerts() {
  seedAlerts()
  return alertNewJobs(alertCandidates(), alertMin())
}
