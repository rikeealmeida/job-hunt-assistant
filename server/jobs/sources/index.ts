import type { RawJob } from '../types.ts'
import { fetchJobBank } from '../rural.ts'

import { htmlToText, decodeEntities, get, getJson, iso } from './util.ts'
import { BIG_SOURCES } from './big.ts'
import { weights } from '../../config.ts'
export { htmlToText, decodeEntities }

// ---------------- fontes ----------------

async function remotive(): Promise<RawJob[]> {
  const out: RawJob[] = []
  for (const q of ['flutter', '.net', 'c#', 'react', 'node', 'mobile']) {
    const d = await getJson(`https://remotive.com/api/remote-jobs?category=software-dev&search=${encodeURIComponent(q)}&limit=60`)
    for (const j of d.jobs ?? []) {
      out.push({
        source: 'Remotive', sourceId: String(j.id), title: j.title, company: j.company_name,
        location: j.candidate_required_location ?? 'Remote', url: j.url, description: htmlToText(j.description ?? ''),
        postedAt: iso(j.publication_date), remoteHint: true, salaryText: j.salary, tags: j.tags,
      })
    }
  }
  return out
}

async function remoteOk(): Promise<RawJob[]> {
  const d = await getJson('https://remoteok.com/api')
  return (d as any[]).slice(1).map((j) => ({
    source: 'RemoteOK', sourceId: String(j.id), title: j.position, company: j.company, location: j.location || 'Remote',
    url: j.url, description: htmlToText(j.description ?? ''), postedAt: iso(j.date), remoteHint: true,
    salaryText: j.salary_min ? `$${j.salary_min} - $${j.salary_max} per year` : undefined, tags: j.tags,
  }))
}

async function himalayas(): Promise<RawJob[]> {
  const out: RawJob[] = []
  let cursor = ''
  for (let page = 0; page < 5; page++) {
    const d = await getJson(`https://himalayas.app/jobs/api?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)
    for (const j of d.jobs ?? []) {
      const per = j.salaryPeriod === 'monthly' ? 'per month' : j.salaryPeriod === 'hourly' ? 'per hour' : 'per year'
      const sym: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', CAD: 'CAD ', BRL: 'R$' }
      out.push({
        source: 'Himalayas', sourceId: j.guid, title: j.title, company: j.companyName,
        location: (j.locationRestrictions ?? []).join(', ') || 'Worldwide', url: j.applicationLink,
        description: htmlToText(j.description ?? '') + (j.seniority?.length ? `\nSeniority: ${j.seniority.join(', ')}` : ''),
        postedAt: iso(j.pubDate), remoteHint: true,
        salaryText: j.minSalary && sym[j.currency] ? `${sym[j.currency]}${j.minSalary} - ${sym[j.currency]}${j.maxSalary} ${per}` : undefined,
        tags: j.categories ?? [],
      })
    }
    if (!d.nextCursor) break
    cursor = d.nextCursor
  }
  return out
}

/** O Arbeitnow só publica vagas na Alemanha (e vizinhos); "Remote" lá é remoto morando no país. */
export function arbeitnowLocation(location: string, remote: boolean): string {
  const loc = (location ?? '').trim()
  // "Cidade, Região, País" já traz o país; só "Remote" ou só a cidade ficam sem
  const hasCountry = loc.includes(',') || /germany|deutschland|austria|österreich|switzerland|schweiz|netherlands|nederland|europe|eu\b/i.test(loc)
  return `${hasCountry ? loc : `${loc ? `${loc}, ` : ''}Germany`}${remote ? ' (Remote)' : ''}`
}

async function arbeitnow(): Promise<RawJob[]> {
  const out: RawJob[] = []
  for (let page = 1; page <= 3; page++) {
    const d = await getJson(`https://www.arbeitnow.com/api/job-board-api?page=${page}`)
    for (const j of d.data ?? []) {
      out.push({
        source: 'Arbeitnow', sourceId: j.slug, title: j.title, company: j.company_name,
        location: arbeitnowLocation(j.location, !!j.remote), url: j.url,
        description: htmlToText(decodeEntities(j.description ?? '')) + ((j.tags ?? []).some((t: string) => /visa/i.test(t)) ? '\nVisa sponsorship available.' : ''),
        postedAt: iso(j.created_at), remoteHint: !!j.remote, tags: j.tags,
      })
    }
  }
  return out
}

async function weWorkRemotely(): Promise<RawJob[]> {
  const out: RawJob[] = []
  for (const cat of ['remote-full-stack-programming-jobs', 'remote-front-end-programming-jobs', 'remote-back-end-programming-jobs']) {
    const xml = await get(`https://weworkremotely.com/categories/${cat}.rss`)
    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const tag = (n: string) => {
        const r = new RegExp(`<${n}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${n}>`).exec(m[1])
        return r ? decodeEntities(r[1].trim()) : ''
      }
      const full = tag('title')
      const i = full.indexOf(':')
      out.push({
        source: 'We Work Remotely', sourceId: tag('guid') || tag('link'), title: i > 0 ? full.slice(i + 1).trim() : full,
        company: i > 0 ? full.slice(0, i).trim() : '', location: tag('region') || 'Remote', url: tag('link'),
        description: htmlToText(tag('description')), postedAt: iso(tag('pubDate')), remoteHint: true,
      })
    }
  }
  return out
}

async function hackerNews(): Promise<RawJob[]> {
  const s = await getJson('https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=5')
  const story = (s.hits ?? []).find((h: any) => /who is hiring/i.test(h.title))
  if (!story) return []
  const item = await getJson(`https://hn.algolia.com/api/v1/items/${story.objectID}`)
  const relevant = new RegExp(`${weights().relevantTechPattern}|ios|android`, 'i')
  return (item.children ?? [])
    .filter((c: any) => c.text && relevant.test(c.text))
    .map((c: any) => {
      const text = htmlToText(c.text)
      const first = text.split('\n')[0]
      const parts = first.split('|').map((p: string) => p.trim())
      const urlMatch = /href="([^"]+)"/.exec(c.text)
      return {
        source: 'HN Who is hiring', sourceId: String(c.id), title: parts[1] || first.slice(0, 80), company: parts[0] || 'HN',
        location: parts.slice(2).join(' | '), url: urlMatch ? decodeEntities(urlMatch[1]) : `https://news.ycombinator.com/item?id=${c.id}`,
        description: text, postedAt: iso(c.created_at),
      }
    })
}

export const SOURCES: Record<string, () => Promise<RawJob[]>> = {
  Remotive: remotive,
  RemoteOK: remoteOk,
  Himalayas: himalayas,
  Arbeitnow: arbeitnow,
  'We Work Remotely': weWorkRemotely,
  'HN Who is hiring': hackerNews,
  'Job Bank (rural CA)': () => fetchJobBank(get),
  ...BIG_SOURCES,
}

/** Mantém só vagas de desenvolvimento com alguma tecnologia sua (config/jobs.json → relevantTechPattern / relevantDescPattern). */
export function isRelevant(j: RawJob): boolean {
  const title = j.title.toLowerCase()
  const t = `${title} ${(j.tags ?? []).join(' ')}`.toLowerCase()
  const role = /(engineer|developer|desenvolvedor|programador|mobile|front[- ]?end|back[- ]?end|full[- ]?stack|software|ios|android)/
  const notDev = /(devops|\bsre\b|reliability|database|dba\b|\bdata\b|machine learning|\bml\b|\bai engineer|designer|\bqa\b|quality|test(ing)? engineer|security|sales|support|solutions? engineer|forward deployed|analytics|recruit|marketing|embedded|firmware|hardware|\bintern(ship)?\b|internship|est[aá]gi|werkstudent|working student|artist)/
  const w = weights()
  const tech = new RegExp(w.relevantTechPattern)
  const desc = j.description.toLowerCase()
  return role.test(title) && !notDev.test(title) && (tech.test(t) || new RegExp(w.relevantDescPattern).test(desc))
}
