// Inglês falado (Leva 2): frases, fala com tempo crescente, histórias STAR e progresso.
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getDb, kvGet, kvSet, today } from '../db.ts'
import { DATA } from '../paths.ts'
import { loadPatterns, loadProblems } from '../content.ts'
import { srsNext } from '../progress/logic.ts'
import { recordEvent } from '../progress/service.ts'
import { matchPhrase, speechMetrics, talkLevelAfter, weekOf, weeklySpeech, PHRASE_MAX_LATENCY_MS, TALK_LEVELS, type SpeechMark, type SpeechMetrics } from '../../shared/speech.ts'
import type { Phrase } from '../../shared/content.ts'

const db = () => getDb()

export const SPEECH_XP = { phraseRound: 30, talk: 40, star: 50, mockStage: 100, mockReport: 150, quick: 50 }

// ---------- gravação genérica ----------
export function recordSpeech(r: { kind: string; ref: string | null; mode?: string | null; level?: number | null; transcript: string; metrics: SpeechMetrics; ok?: boolean | null; day?: string }): number {
  const m = r.metrics
  const res = db().prepare(`INSERT INTO speech(day, kind, ref, mode, level, transcript, latency_ms, wpm, long_pauses, speaking_ms, words, fillers, ok)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    r.day ?? today(), r.kind, r.ref, r.mode ?? null, r.level ?? null, r.transcript, m.latencyMs, m.wpm, m.longPauses, m.speakingMs, m.words, m.fillers,
    r.ok === undefined || r.ok === null ? null : r.ok ? 1 : 0,
  )
  return Number(res.lastInsertRowid)
}

export function speechHistory(kind: string, ref?: string) {
  const q = ref ? 'SELECT * FROM speech WHERE kind = ? AND ref = ? ORDER BY id DESC LIMIT 20' : 'SELECT * FROM speech WHERE kind = ? ORDER BY id DESC LIMIT 20'
  return (ref ? db().prepare(q).all(kind, ref) : db().prepare(q).all(kind)) as any[]
}

export function getSpeech(id: number) {
  return db().prepare('SELECT * FROM speech WHERE id = ?').get(id) as any
}

// ---------- frases ----------
export function phraseAttempt(p: Phrase, mode: 'read' | 'recall', said: string, marks: SpeechMark[], day = today()) {
  const metrics = speechMetrics({ marks, text: said })
  const m = matchPhrase(said, p.accept)
  const correct = m.ok && metrics.latencyMs !== null && metrics.latencyMs <= PHRASE_MAX_LATENCY_MS
  const id = recordSpeech({ kind: 'phrase', ref: p.id, mode, transcript: said, metrics, ok: mode === 'recall' ? correct : m.ok, day })
  if (mode === 'recall') {
    const card = `ph:${p.id}`
    const cur = db().prepare('SELECT box FROM srs WHERE card_id = ?').get(card) as { box: number } | undefined
    const n = srsNext(cur ?? { box: 1 }, correct, day)
    db().prepare('INSERT INTO srs(card_id, kind, box, due) VALUES (?, ?, ?, ?) ON CONFLICT(card_id) DO UPDATE SET box = excluded.box, due = excluded.due').run(card, 'phrase', n.box, n.due)
  }
  return { id, ok: m.ok, correct, score: m.score, best: m.best, metrics }
}

/** Ordem: revisões vencidas, depois frases nunca treinadas (ordem do arquivo), depois as próximas a vencer. */
export function phraseQueue(all: Phrase[], n: number, day = today()): Phrase[] {
  const cards = new Map((db().prepare("SELECT card_id, due FROM srs WHERE kind = 'phrase'").all() as { card_id: string; due: string }[]).map((c) => [c.card_id.slice(3), c.due]))
  const due = all.filter((p) => cards.has(p.id) && cards.get(p.id)! <= day).sort((a, b) => cards.get(a.id)!.localeCompare(cards.get(b.id)!))
  const unseen = all.filter((p) => !cards.has(p.id))
  const later = all.filter((p) => cards.has(p.id) && cards.get(p.id)! > day).sort((a, b) => cards.get(a.id)!.localeCompare(cards.get(b.id)!))
  return [...due, ...unseen, ...later].slice(0, n)
}

export function phrasesDue(day = today()): number {
  return (db().prepare("SELECT COUNT(*) AS n FROM srs WHERE kind = 'phrase' AND due <= ?").get(day) as { n: number }).n
}

export function phraseStats() {
  const rows = db().prepare("SELECT card_id, box, due FROM srs WHERE kind = 'phrase'").all() as { card_id: string; box: number; due: string }[]
  return Object.fromEntries(rows.map((r) => [r.card_id.slice(3), { box: r.box, due: r.due }]))
}

export function finishPhraseRound(correct: number, total: number) {
  const xp = Math.round(SPEECH_XP.phraseRound * (total ? Math.max(0.25, correct / total) : 0))
  recordEvent('phrases', null, xp, { correct, total })
  return xp
}

// ---------- fala com tempo crescente ----------
export interface TalkPrompt { id: string; prompt: string; group: string }

const GENERAL: [string, string][] = [
  ['big-o', 'What is Big O notation, and why do interviewers care about it?'],
  ['recursion', 'Explain recursion and the risk of a stack overflow.'],
  ['bfs-dfs', 'What is the difference between BFS and DFS, and when would you pick each?'],
  ['array-list', 'Compare an array and a linked list in terms of time complexity.'],
  ['testing', 'How do you test your code during a coding interview?'],
  ['tradeoff', 'Tell me about a trade-off between time and space you made in a real project.'],
  ['state-mgmt', 'How do you manage state in a large Flutter or React Native app?'],
  ['offline', 'How would you make a mobile app work offline?'],
  ['code-review', 'What do you look for when you review a pull request?'],
  ['about-me', 'Tell me about yourself and your experience as a mobile developer.'],
]

export function talkPrompts(): TalkPrompt[] {
  const pats = loadPatterns().map((p) => ({ id: `pattern:${p.id}`, group: 'Padrões', prompt: `Explain the ${p.title} pattern: what kind of problem it solves and how you recognize it.` }))
  const probs = loadProblems().map((p) => ({ id: `problem:${p.id}`, group: 'Problemas', prompt: `Walk me through your approach to "${p.title}": the idea, the time and space complexity, and one edge case.` }))
  return [...GENERAL.map(([id, prompt]) => ({ id: `general:${id}`, group: 'Geral', prompt })), ...pats, ...probs]
}

export function talkLevel(): number {
  return Number(kvGet('talk.level') ?? 1)
}

export function recordTalk(ref: string, transcript: string, marks: SpeechMark[], day = today()) {
  const level = talkLevel()
  const metrics = speechMetrics({ marks, text: transcript })
  const id = recordSpeech({ kind: 'talk', ref, level, transcript, metrics, day })
  const history = (db().prepare("SELECT latency_ms, long_pauses FROM speech WHERE kind = 'talk' AND level = ? ORDER BY id").all(level) as { latency_ms: number | null; long_pauses: number }[])
    .map((h) => ({ latencyMs: h.latency_ms, longPauses: h.long_pauses }))
  const next = talkLevelAfter(level, history)
  if (next !== level) kvSet('talk.level', String(next))
  const xp = metrics.words >= 15 ? SPEECH_XP.talk : 0
  recordEvent('talk', ref, xp, { level })
  return { id, metrics, level, newLevel: next, levelUp: next > level, xp }
}

export function talkInfo() {
  const level = talkLevel()
  const cfg = TALK_LEVELS[level - 1]
  const streak = (db().prepare("SELECT latency_ms, long_pauses FROM speech WHERE kind = 'talk' AND level = ? ORDER BY id DESC LIMIT 3").all(level) as { latency_ms: number | null; long_pauses: number }[])
  let fluentInRow = 0
  for (const h of streak) {
    if (h.latency_ms !== null && h.latency_ms <= cfg.maxLatencyMs && h.long_pauses <= cfg.maxPauses) fluentInRow++
    else break
  }
  return { level, cfg, fluentInRow, levels: TALK_LEVELS }
}

// ---------- progresso ----------
export function speechProgress() {
  const rows = db().prepare("SELECT day, latency_ms, wpm, long_pauses, speaking_ms FROM speech WHERE kind != 'phrase' AND words > 0 ORDER BY id").all() as any[]
  const weeks = weeklySpeech(rows.map((r) => ({ day: r.day, latencyMs: r.latency_ms, wpm: r.wpm, longPauses: r.long_pauses, speakingMs: r.speaking_ms })))
  const ph = db().prepare("SELECT day, ok, latency_ms FROM speech WHERE kind = 'phrase' AND mode = 'recall' ORDER BY id").all() as { day: string; ok: number; latency_ms: number | null }[]
  const by = new Map<string, typeof ph>()
  for (const r of ph) {
    const w = weekOf(r.day)
    if (!by.has(w)) by.set(w, [])
    by.get(w)!.push(r)
  }
  const phraseWeeks = [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([week, rs]) => {
    const lat = rs.map((r) => r.latency_ms).filter((x): x is number => x !== null).sort((a, b) => a - b)
    return { week, n: rs.length, accuracy: Math.round((rs.filter((r) => r.ok).length / rs.length) * 100), latencyMs: lat.length ? lat[Math.floor(lat.length / 2)] : null }
  })
  const totalMinutes = Math.round(rows.reduce((s, r) => s + r.speaking_ms, 0) / 6000) / 10
  return { weeks, phraseWeeks, totalMinutes, answers: rows.length }
}

// ---------- gravações locais ----------
const REC_DIR = () => join(DATA, 'recordings')
export const MAX_RECORDINGS = 50

export function saveRecording(id: number, bytes: Buffer, ext = 'webm') {
  if (!getSpeech(id)) throw new Error('fala não encontrada')
  mkdirSync(REC_DIR(), { recursive: true })
  const file = `${id}.${ext.replace(/[^a-z0-9]/g, '')}`
  writeFileSync(join(REC_DIR(), file), bytes)
  db().prepare('UPDATE speech SET audio = ? WHERE id = ?').run(file, id)
  pruneRecordings()
  return file
}

export function pruneRecordings() {
  const dir = REC_DIR()
  if (!existsSync(dir)) return
  const files = readdirSync(dir).map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t)
  for (const { f } of files.slice(MAX_RECORDINGS)) {
    rmSync(join(dir, f), { force: true })
    db().prepare('UPDATE speech SET audio = NULL WHERE audio = ?').run(f)
  }
}

export function recordingPath(id: number): string | null {
  const s = getSpeech(id)
  if (!s?.audio) return null
  const p = join(REC_DIR(), s.audio)
  return existsSync(p) ? p : null
}

// ---------- histórias STAR ----------
export interface Story { id?: number; title: string; situation: string; task: string; action: string; result: string; metrics: string; themes: string[] }

export function saveStory(s: Story): number {
  const themes = JSON.stringify(s.themes ?? [])
  if (s.id) {
    db().prepare(`UPDATE stories SET title = ?, situation = ?, task = ?, action = ?, result = ?, metrics = ?, themes = ?, updated = datetime('now','localtime') WHERE id = ?`)
      .run(s.title, s.situation, s.task, s.action, s.result, s.metrics, themes, s.id)
    return s.id
  }
  const r = db().prepare('INSERT INTO stories(title, situation, task, action, result, metrics, themes) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(s.title, s.situation, s.task, s.action, s.result, s.metrics, themes)
  return Number(r.lastInsertRowid)
}

export function listStories(): (Story & { id: number; updated: string })[] {
  return (db().prepare('SELECT * FROM stories ORDER BY id').all() as any[]).map((r) => ({ ...r, themes: JSON.parse(r.themes) }))
}

export function getStory(id: number) {
  return listStories().find((s) => s.id === id)
}

export function deleteStory(id: number) {
  db().prepare('DELETE FROM stories WHERE id = ?').run(id)
  db().prepare('DELETE FROM story_links WHERE story_id = ?').run(id)
}

export function linkStory(questionId: string, storyId: number | null, source: 'me' | 'claude') {
  if (storyId === null) db().prepare('DELETE FROM story_links WHERE question_id = ?').run(questionId)
  else db().prepare('INSERT INTO story_links(question_id, story_id, source) VALUES (?, ?, ?) ON CONFLICT(question_id) DO UPDATE SET story_id = excluded.story_id, source = excluded.source').run(questionId, storyId, source)
}

export function storyLinks(): Record<string, { storyId: number; source: string }> {
  return Object.fromEntries((db().prepare('SELECT question_id, story_id, source FROM story_links ORDER BY question_id').all() as any[]).map((r) => [r.question_id, { storyId: r.story_id, source: r.source }]))
}

/** Aplica a sugestão do Claude sem sobrescrever o que ele escolheu à mão e ignorando ids inexistentes. */
export function applyClaudeLinks(map: Record<string, number | null>) {
  const ids = new Set(listStories().map((s) => s.id))
  const cur = storyLinks()
  for (const [q, sid] of Object.entries(map)) {
    if (cur[q]?.source === 'me') continue
    if (sid === null || !ids.has(sid)) continue
    linkStory(q, sid, 'claude')
  }
}

export function storyText(s: Story) {
  return `### ${s.title}\nSituation: ${s.situation}\nTask: ${s.task}\nAction: ${s.action}\nResult: ${s.result}\nMétricas: ${s.metrics}\nTemas: ${s.themes.join(', ')}`
}

// ---------- utilidades ----------
/** Lê o último bloco ```json da resposta do Claude (ou a resposta inteira, se for JSON). */
export function parseJsonBlock(text: string): any {
  const blocks = [...text.matchAll(/```json\s*([\s\S]*?)```/g)]
  const src = blocks.length ? blocks.at(-1)![1] : text.trim()
  try {
    return JSON.parse(src)
  } catch {
    return null
  }
}

export function metricsText(m: { latencyMs: number | null; wpm: number | null; longPauses: number; fillers: number; words: number; speakingMs: number }) {
  return `tempo até começar: ${m.latencyMs === null ? '—' : (m.latencyMs / 1000).toFixed(1) + ' s'}; palavras: ${m.words}; tempo falando: ${(m.speakingMs / 1000).toFixed(0)} s; palavras/min: ${m.wpm ?? '—'}; pausas > 2 s: ${m.longPauses}; preenchimentos detectados: ${m.fillers} (o reconhecedor costuma apagar "um/uh")`
}

export function rowMetrics(r: any) {
  return { latencyMs: r.latency_ms, wpm: r.wpm, longPauses: r.long_pauses, fillers: r.fillers, words: r.words, speakingMs: r.speaking_ms }
}
