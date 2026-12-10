import { runClaude, loadPrompt, modelFor } from '../claude.ts'
import { kvGet, kvSet } from '../db.ts'
import { upsertJobs, checkAlerts } from './service.ts'
import { extractJson } from './linkedin.ts'
import type { RawJob } from './types.ts'
import { profile } from '../config.ts'
import { slug } from './sources/queries.ts'

// Indeed, Google Vagas e Glassdoor bloqueiam robôs (Cloudflare/403). Como o LinkedIn, são lidos pelo
// Chrome do usuário (extensão Claude in Chrome), só leitura: o Claude abre as buscas e lê a lista.
// As buscas vêm do perfil (config/profile.json → searches.indeed / google / glassdoor), e a pessoa pode
// acrescentar outros sites (searches.custom: nome + endereço de uma busca já filtrada).

/** 'indeed' | 'google' | 'glassdoor' ou 'x-<nome>' para os sites extras. */
export type SiteId = string
interface Site { label: string; source: string; searches: { label: string; url: string }[]; notes: string }

export function indeedUrl(o: { country: string; q: string; l: string; days: number }): string {
  const u = new URL(`https://${o.country}.indeed.com/jobs`)
  u.searchParams.set('q', o.q)
  u.searchParams.set('l', o.l)
  u.searchParams.set('fromage', String(o.days))
  u.searchParams.set('sort', 'date')
  return u.toString()
}

/** Glassdoor Brasil: o termo vai no caminho e KOa,b marca onde ele começa e termina. */
export function glassdoorUrl(keyword: string, days: number): string {
  const kw = keyword.trim().toLowerCase().replace(/\s+/g, '-')
  const start = 'brasil-'.length
  return `https://www.glassdoor.com.br/Vaga/brasil-${kw}-vagas-SRCH_IL.0,6_IN36_KO${start},${start + kw.length}.htm?fromAge=${days}`
}

export function googleJobsUrl(q: string): string {
  const u = new URL('https://www.google.com/search')
  u.searchParams.set('q', q)
  u.searchParams.set('udm', '8')
  return u.toString()
}

const BUILTIN: Record<'indeed' | 'google' | 'glassdoor', Site> = {
  indeed: {
    label: 'Indeed', source: 'Indeed',
    get searches() { return (profile().searches?.indeed ?? []).map((x) => ({ label: x.label, url: indeedUrl(x) })) },
    notes: 'O Indeed pede verificação (Cloudflare) quando se abrem muitas páginas. Por isso **não abra as páginas de vaga (viewjob)**: fique na página de busca. Para ver os detalhes, clique no cartão da vaga na lista, o que só abre o painel ao lado, e leia o texto desse painel. Se nem isso der, inclua a vaga só com os dados do cartão. O id da vaga é o parâmetro jk ou vjk; o "url" é https://<país>.indeed.com/viewjob?jk=<id> (monte o link, não abra). Nunca clique em "Candidatar-se". Espere alguns segundos entre uma busca e outra.',
  },
  google: {
    label: 'Google Vagas', source: 'Google Vagas',
    get searches() { return (profile().searches?.google ?? []).map((x) => ({ label: x.label, url: googleJobsUrl(x.q) })) },
    notes: 'É a aba "Vagas" do Google, que junta Gupy, Catho, LinkedIn, Indeed e páginas de carreira. Se houver filtro de data, escolha "Última semana". Clique no cartão para ver os detalhes no painel do lado (isso só abre o painel). Para "url", pegue o endereço (href) do link "Candidate-se em …" do painel **sem clicar nele**: use a leitura da página (read_page/find) para ver o href do link. Prefira o site da empresa ou a Gupy a agregadores. Nunca devolva um link do google.com como "url"; se não conseguir o link da vaga, deixe a vaga de fora.',
  },
  glassdoor: {
    label: 'Glassdoor', source: 'Glassdoor',
    get searches() { return (profile().searches?.glassdoor ?? []).map((x) => ({ label: x.label, url: glassdoorUrl(x.keyword, x.days) })) },
    notes: 'Se o link não abrir a busca, use a caixa de busca do Glassdoor com o termo e o local "Brasil". O id da vaga é o parâmetro jl do link. Se aparecer uma janela pedindo login, feche-a (no X) uma vez; se continuar bloqueando, pare e informe em "error".',
  },
}

export const customSiteId = (name: string) => `x-${slug(name)}`

const CUSTOM_NOTES = 'Site escolhido pela pessoa. Abra o endereço da busca e leia a lista de vagas que aparece; se o site tiver paginação, leia no máximo 3 páginas. Para os detalhes, abra o cartão ou a página da vaga só para ler. Nunca clique em "Candidatar-se", "Aplicar" ou equivalente, nem preencha formulários. Se o site pedir login e o Chrome não estiver logado, ou bloquear o acesso, pare e informe em "error". O "url" de cada vaga é o link da própria vaga.'

/** Sites lidos no Chrome: os de fábrica e os extras do perfil (searches.custom). */
export function browserSites(): Record<SiteId, Site> {
  const out: Record<SiteId, Site> = { ...BUILTIN }
  for (const c of profile().searches?.custom ?? []) {
    const id = customSiteId(c.name)
    if (id === 'x-' || out[id]) continue
    out[id] = { label: c.name, source: c.name, searches: [{ label: c.name, url: c.url }], notes: CUSTOM_NOTES }
  }
  return out
}

const SOURCE_ID: Record<string, (url: string) => string> = {
  indeed: (u) => /[?&](?:jk|vjk)=([a-z0-9]+)/i.exec(u)?.[1] ?? u,
  glassdoor: (u) => /[?&]jl=(\d+)/.exec(u)?.[1] ?? u,
  google: (u) => u,
}

function parseDate(v: unknown, now: Date): string {
  const s = String(v ?? '')
  const ago = /(\d+)\s*(dia|day|hora|hour|semana|week)/i.exec(s)
  if (ago) {
    const n = Number(ago[1]), unit = ago[2].toLowerCase()
    const ms = unit.startsWith('h') ? n * 3600_000 : unit.startsWith('s') || unit.startsWith('w') ? n * 7 * 86400_000 : n * 86400_000
    return new Date(now.getTime() - ms).toISOString()
  }
  return isNaN(Date.parse(s)) ? now.toISOString() : new Date(s).toISOString()
}

export function toRawJobs(site: SiteId, jobs: any[], now = new Date()): RawJob[] {
  const s = browserSites()[site]
  const useful = (u: string) => u.startsWith('http') && !(site === 'google' && /^https?:\/\/(www\.)?google\.[a-z.]+\//.test(u))
  return (jobs ?? []).filter((j) => j?.title && typeof j.url === 'string' && useful(j.url)).map((j) => ({
    source: s.source, sourceId: (SOURCE_ID[site] ?? ((u: string) => u))(j.url), title: String(j.title), company: String(j.company ?? ''),
    location: `${j.location ?? ''}${j.workplace ? ` (${j.workplace})` : ''}`, url: j.url,
    description: `${j.workplace ?? ''}\n${j.description ?? ''}`.trim(), salaryText: j.salary || undefined,
    postedAt: parseDate(j.postedAt, now), remoteHint: /remote|remoto/i.test(`${j.workplace ?? ''} ${j.location ?? ''}`),
  }))
}

const running = new Set<SiteId>()
export const browserRunning = () => [...running]

export async function refreshBrowser(site: SiteId, jobId?: string) {
  const s = browserSites()[site]
  if (!s) return { ok: false, text: 'site desconhecido' }
  if (running.has(site)) return { ok: false, text: `Já existe uma busca no ${s.label} em andamento.` }
  running.add(site)
  const save = (v: object) => kvSet(`jobs.browser.${site}`, JSON.stringify({ at: new Date().toISOString(), ...v }))
  try {
    const prompt = loadPrompt('browserJobs', { site: s.label, notes: s.notes, searches: s.searches.map((x, i) => `${i + 1}. ${x.label}\n   ${x.url}`).join('\n') })
    const r = await runClaude({ feature: 'browserJobs', prompt: 'Execute a busca descrita nas instruções e devolva o JSON.', system: prompt, model: modelFor('browserJobs'), chrome: true }, jobId)
    if (!r.ok) { save({ ok: false, error: r.text.slice(0, 500) }); return { ok: false, text: r.text } }
    let data: any
    try { data = extractJson(r.text) } catch {
      save({ ok: false, error: 'Resposta sem JSON válido' })
      return { ok: false, text: 'O Claude não devolveu JSON válido:\n\n' + r.text.slice(0, 1500) }
    }
    const n = upsertJobs(toRawJobs(site, data.jobs))
    checkAlerts()
    save({ ok: !data.error, count: n, error: data.error ?? null })
    return { ok: true, text: data.error ? `Parcial (${n} vagas): ${data.error}` : `${n} vagas do ${s.label} importadas.`, count: n }
  } finally {
    running.delete(site)
  }
}

export function lastBrowser(): Record<SiteId, any> {
  const out: any = {}
  for (const k of Object.keys(browserSites())) { const v = kvGet(`jobs.browser.${k}`); out[k] = v ? JSON.parse(v) : null }
  return out
}
