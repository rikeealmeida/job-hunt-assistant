// Alerta de vaga muito boa (Leva 3): só enquanto o app está aberto. Notificação do macOS + aviso no app.
import { spawn } from 'node:child_process'
import { getDb } from '../db.ts'

export interface AlertRow { key: string; title: string; company: string; score: number }

export function pickAlerts(rows: AlertRow[], min: number): AlertRow[] {
  const seen = new Set((getDb().prepare('SELECT key FROM job_alerts').all() as { key: string }[]).map((r) => r.key))
  return rows.filter((r) => r.score >= min && !seen.has(r.key))
}

export function markAlerted(keys: string[]) {
  const st = getDb().prepare('INSERT OR IGNORE INTO job_alerts(key) VALUES (?)')
  for (const k of keys) st.run(k)
}

/** Os textos vão como argumentos do AppleScript (item N of argv), nunca dentro do código do script. */
export function notifyArgs(title: string, message: string): string[] {
  return ['-e', 'on run argv', '-e', 'display notification (item 2 of argv) with title (item 1 of argv) sound name "Glass"', '-e', 'end run', title, message]
}

export function macNotify(title: string, message: string) {
  if (process.platform !== 'darwin' || process.env.VITEST) return
  try {
    const p = spawn('osascript', notifyArgs(title.slice(0, 120), message.slice(0, 200)), { stdio: 'ignore' })
    p.on('error', () => {})
  } catch { /* sem notificação, sem drama */ }
}

const pending: AlertRow[] = []

/** Chamado depois de cada atualização das fontes: avisa as vagas novas acima do mínimo. */
export function alertNewJobs(rows: AlertRow[], min: number, notify = macNotify): AlertRow[] {
  const fresh = pickAlerts(rows, min)
  if (!fresh.length) return []
  markAlerted(fresh.map((r) => r.key))
  pending.push(...fresh)
  const top = [...fresh].sort((a, b) => b.score - a.score)[0]
  notify(fresh.length === 1 ? `Vaga ${top.score}: ${top.title}` : `${fresh.length} vagas novas com nota ≥ ${min}`, fresh.length === 1 ? top.company : `${top.title} · ${top.company} (${top.score})`)
  return fresh
}

/** Avisos para o app mostrar (consome a fila). */
export function takePendingAlerts(): AlertRow[] {
  return pending.splice(0, pending.length)
}
