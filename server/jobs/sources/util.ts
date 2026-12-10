export const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X) estudos-job-scout'

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(br|\/p|\/li|\/div|\/h\d)[^>]*>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
}

export function decodeEntities(s: string): string {
  return s
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&')
}

export async function get(url: string, headers: Record<string, string> = {}): Promise<string> {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json, application/rss+xml, */*', ...headers }, signal: AbortSignal.timeout(25_000) })
  if (!r.ok) throw new Error(`${url} → HTTP ${r.status}`)
  return r.text()
}
export const getJson = async (url: string, headers?: Record<string, string>) => JSON.parse(await get(url, headers))

export const iso = (v: string | number | undefined) => {
  if (v === undefined || v === null || v === '') return new Date().toISOString()
  const n = Number(v)
  const d = Number.isFinite(n) ? new Date(n < 1e12 ? n * 1000 : n) : new Date(String(v))
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString()
}


export async function postJson(url: string, body: unknown): Promise<any> {
  const r = await fetch(url, { method: 'POST', headers: { 'User-Agent': UA, Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(25_000) })
  if (!r.ok) throw new Error(`${url} → HTTP ${r.status}`)
  return r.json()
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
