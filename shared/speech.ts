// Lógica pura do inglês falado (Leva 2): métricas da fala, correção das frases, níveis e evolução semanal.
// Usada no navegador (métricas ao vivo) e no servidor (gravação e agregação).

export interface SpeechMark { t: number; words: number }
export interface SpeechMetrics {
  latencyMs: number | null
  words: number
  speakingMs: number
  wpm: number | null
  longPauses: number
  fillers: number
}

export const LONG_PAUSE_MS = 2000
export const PHRASE_MAX_LATENCY_MS = 4000

const CONTRACTIONS: [RegExp, string][] = [
  [/\blet's\b/g, 'let us'], [/\bi'm\b/g, 'i am'], [/\bi'd\b/g, 'i would'], [/\bi'll\b/g, 'i will'], [/\bi've\b/g, 'i have'],
  [/\bit's\b/g, 'it is'], [/\bthat's\b/g, 'that is'], [/\bwhat's\b/g, 'what is'], [/\bthere's\b/g, 'there is'],
  [/\bdon't\b/g, 'do not'], [/\bdoesn't\b/g, 'does not'], [/\bdidn't\b/g, 'did not'], [/\bcan't\b/g, 'cannot'],
  [/\bwon't\b/g, 'will not'], [/\bisn't\b/g, 'is not'], [/\baren't\b/g, 'are not'], [/\bwe're\b/g, 'we are'],
  [/\bwe'll\b/g, 'we will'], [/\byou're\b/g, 'you are'], [/\bthey're\b/g, 'they are'], [/\bwouldn't\b/g, 'would not'],
  [/\bshouldn't\b/g, 'should not'], [/\bcouldn't\b/g, 'could not'], [/\bhaven't\b/g, 'have not'],
]

export function normalizeSpeech(s: string): string {
  let t = s.toLowerCase().replace(/[’‘]/g, "'")
  for (const [re, v] of CONTRACTIONS) t = t.replace(re, v)
  return t.replace(/[^a-z0-9' ]+/g, ' ').replace(/'/g, '').replace(/\s+/g, ' ').trim()
}

export function countWords(s: string): number {
  const t = s.trim()
  return t ? t.split(/\s+/).length : 0
}

const FILLERS = /\b(um+|uh+|erm|hmm+|like|you know)\b/g
export function fillerCount(s: string): number {
  return (s.toLowerCase().match(FILLERS) ?? []).length
}

function tokenDistance(a: string[], b: string[]): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}

/** Compara o que foi falado com as versões aceitas. ok = similaridade por palavras ≥ 0,75. */
export function matchPhrase(said: string, accepted: string[]): { ok: boolean; score: number; best: string } {
  const s = normalizeSpeech(said).split(' ').filter(Boolean)
  let best = { score: 0, best: accepted[0] ?? '' }
  for (const a of accepted) {
    const t = normalizeSpeech(a).split(' ').filter(Boolean)
    const n = Math.max(s.length, t.length)
    const score = n ? 1 - tokenDistance(s, t) / n : 0
    if (score > best.score) best = { score, best: a }
  }
  return { ok: best.score >= 0.75, score: Math.round(best.score * 100) / 100, best: best.best }
}

/** Métricas a partir das marcas do reconhecedor (t em ms desde que a pergunta apareceu). */
export function speechMetrics({ marks, text }: { marks: SpeechMark[]; text: string }): SpeechMetrics {
  const spoken = marks.filter((m, i) => m.words > 0 && (i === 0 || m.words > marks[i - 1].words))
  const words = Math.max(countWords(text), spoken.at(-1)?.words ?? 0)
  if (!spoken.length) return { latencyMs: null, words, speakingMs: 0, wpm: null, longPauses: 0, fillers: fillerCount(text) }
  const first = spoken[0].t
  const last = spoken.at(-1)!.t
  const speakingMs = last - first
  let longPauses = 0
  for (let i = 1; i < spoken.length; i++) if (spoken[i].t - spoken[i - 1].t > LONG_PAUSE_MS) longPauses++
  return {
    latencyMs: first,
    words,
    speakingMs,
    wpm: speakingMs >= 3000 ? Math.round(words / (speakingMs / 60000)) : null,
    longPauses,
    fillers: fillerCount(text),
  }
}

/** Níveis da "fala com tempo crescente". */
export const TALK_LEVELS = [
  { level: 1, seconds: 30, timer: false, restart: true, maxLatencyMs: 5000, maxPauses: 2, label: '30 s, sem cronômetro, pode recomeçar' },
  { level: 2, seconds: 60, timer: true, restart: true, maxLatencyMs: 4000, maxPauses: 2, label: '60 s com cronômetro' },
  { level: 3, seconds: 120, timer: true, restart: false, maxLatencyMs: 3000, maxPauses: 3, label: '90–120 s com cronômetro, sem recomeçar' },
] as const

/** history: respostas no nível atual, em ordem. Sobe quando as 3 últimas foram "sem travar". */
export function talkLevelAfter(level: number, history: { latencyMs: number | null; longPauses: number }[]): number {
  const cfg = TALK_LEVELS[level - 1]
  if (!cfg || level >= TALK_LEVELS.length) return Math.min(level, TALK_LEVELS.length)
  const last = history.slice(-3)
  const fluent = (h: { latencyMs: number | null; longPauses: number }) => h.latencyMs !== null && h.latencyMs <= cfg.maxLatencyMs && h.longPauses <= cfg.maxPauses
  return last.length === 3 && last.every(fluent) ? level + 1 : level
}

export function weekOf(day: string): string {
  const d = new Date(day + 'T12:00:00Z')
  const dow = (d.getUTCDay() + 6) % 7 // segunda = 0
  d.setUTCDate(d.getUTCDate() - dow)
  return d.toISOString().slice(0, 10)
}

function median(xs: number[]): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2)
}

export interface SpeechRow { day: string; latencyMs: number | null; wpm: number | null; longPauses: number; speakingMs: number }
export interface SpeechWeek { week: string; n: number; latencyMs: number | null; wpm: number | null; longPauses: number | null; minutes: number }

export function weeklySpeech(rows: SpeechRow[]): SpeechWeek[] {
  const by = new Map<string, SpeechRow[]>()
  for (const r of rows) {
    const w = weekOf(r.day)
    if (!by.has(w)) by.set(w, [])
    by.get(w)!.push(r)
  }
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([week, rs]) => ({
    week,
    n: rs.length,
    latencyMs: median(rs.map((r) => r.latencyMs).filter((x): x is number => x !== null)),
    wpm: median(rs.map((r) => r.wpm).filter((x): x is number => x !== null)),
    longPauses: median(rs.map((r) => r.longPauses)),
    minutes: Math.round((rs.reduce((s, r) => s + r.speakingMs, 0) / 60000) * 10) / 10,
  }))
}
