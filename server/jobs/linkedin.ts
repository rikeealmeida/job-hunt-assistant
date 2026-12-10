import { runClaude, loadPrompt, modelFor } from '../claude.ts'
import { kvGet, kvSet } from '../db.ts'
import { upsertJobs, checkAlerts } from './service.ts'
import type { RawJob } from './types.ts'
import { profile, type LinkedInSearch } from '../config.ts'

/** O LinkedIn agora tem busca por IA ("Descreva a vaga"): ele descarta location/geoId do link,
 * então o local vai dentro da frase. */
export type Search = LinkedInSearch

/** As buscas vêm do perfil (config/profile.json → searches.linkedin). */
export const searches = (): Search[] => profile().searches?.linkedin ?? []

export function searchUrl(s: Search): string {
  const u = new URL('https://www.linkedin.com/jobs/search-results/')
  u.searchParams.set('keywords', `${s.query} ${s.remote ? 'remote ' : ''}jobs in ${s.place} posted in the last ${s.days} days`)
  return u.toString()
}

const describeSearch = (s: Search) => `${s.query} · ${s.place}${s.remote ? ' · remoto' : ''} · últimos ${s.days} dias\n   ${searchUrl(s)}`

export function extractJson(text: string): any {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end <= start) throw new Error('resposta sem JSON')
  return JSON.parse(text.slice(start, end + 1))
}

let running = false
export const linkedinRunning = () => running

export async function refreshLinkedIn(jobId?: string) {
  if (running) return { ok: false, text: 'Já existe uma busca no LinkedIn em andamento.' }
  running = true
  try {
    const prompt = loadPrompt('linkedin', { searches: searches().map((s, i) => `${i + 1}. ${describeSearch(s)}`).join('\n') })
    const r = await runClaude({ feature: 'linkedin', prompt: 'Execute a busca descrita nas instruções e devolva o JSON.', system: prompt, model: modelFor('linkedin'), chrome: true }, jobId)
    if (!r.ok) {
      kvSet('jobs.linkedin', JSON.stringify({ at: new Date().toISOString(), ok: false, error: r.text.slice(0, 500) }))
      return { ok: false, text: r.text }
    }
    let data: any
    try {
      data = extractJson(r.text)
    } catch {
      kvSet('jobs.linkedin', JSON.stringify({ at: new Date().toISOString(), ok: false, error: 'Resposta sem JSON válido' }))
      return { ok: false, text: 'O Claude não devolveu JSON válido:\n\n' + r.text.slice(0, 1500) }
    }
    const jobs: RawJob[] = (data.jobs ?? []).filter((j: any) => j.url && j.title).map((j: any) => ({
      source: 'LinkedIn', sourceId: String(/view\/(\d+)/.exec(j.url)?.[1] ?? j.url), title: j.title, company: j.company ?? '',
      location: `${j.location ?? ''}${j.workplace ? ` (${j.workplace})` : ''}`, url: j.url,
      description: `${j.workplace ?? ''}\n${j.description ?? ''}`, salaryText: j.salary || undefined,
      postedAt: isNaN(Date.parse(j.postedAt)) ? new Date().toISOString() : new Date(j.postedAt).toISOString(),
      remoteHint: /remote|remoto/i.test(j.workplace ?? ''),
    }))
    const n = upsertJobs(jobs)
    checkAlerts()
    const info = { at: new Date().toISOString(), ok: !data.error, count: n, error: data.error ?? null }
    kvSet('jobs.linkedin', JSON.stringify(info))
    return { ok: true, text: data.error ? `Parcial: ${data.error}` : `${n} vagas do LinkedIn importadas.`, count: n }
  } finally {
    running = false
  }
}

export function lastLinkedIn() {
  const v = kvGet('jobs.linkedin')
  return v ? JSON.parse(v) : null
}
