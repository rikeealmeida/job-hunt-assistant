// Lógica pura de gamificação e progresso (sem I/O).

export const XP = {
  reviewSession: 30,
  recognitionRound: 40,
  complexityRound: 30,
  quiz: 20,
  problem: { easy: 40, medium: 80, hard: 140 } as Record<'easy' | 'medium' | 'hard', number>,
  noHintsMultiplier: 2,
  bigOAnswer: 20,
  systemDesign: 150,
  behavioral: 50,
  challenge: 200,
}

export function levelFromXp(xp: number): { level: number; into: number; needed: number } {
  let level = 1
  let rest = Math.max(0, Math.floor(xp))
  while (rest >= 150 * level) {
    rest -= 150 * level
    level++
  }
  return { level, into: rest, needed: 150 * level }
}

export function addDays(day: string, n: number): string {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Dias consecutivos com atividade terminando hoje (ou ontem, se hoje ainda não houve). */
export function computeStreak(days: string[], today: string): number {
  const set = new Set(days)
  let cur = set.has(today) ? today : addDays(today, -1)
  let n = 0
  while (set.has(cur)) {
    n++
    cur = addDays(cur, -1)
  }
  return n
}

const BOX_DAYS: Record<number, number> = { 1: 1, 2: 3, 3: 7, 4: 14, 5: 35 }

export function srsNext(card: { box: number }, correct: boolean, today: string): { box: number; due: string } {
  const box = correct ? Math.min(5, card.box + 1) : 1
  return { box, due: addDays(today, BOX_DAYS[box]) }
}

export interface MasteryInput {
  recognition: boolean[] // tentativas em ordem cronológica
  problemsTotal: number
  solvedNoHints: number
  solvedWithHints: number
  quizBest: number | null // acertos de 3
}

export function patternMastery(m: MasteryInput): number | null {
  const hasData = m.recognition.length > 0 || m.solvedNoHints + m.solvedWithHints > 0 || m.quizBest !== null
  if (!hasData) return null
  const recent = m.recognition.slice(-20)
  const rec = recent.length ? recent.filter(Boolean).length / recent.length : 0
  const prob = m.problemsTotal ? Math.min(1, (m.solvedNoHints + 0.6 * m.solvedWithHints) / m.problemsTotal) : 0
  const quiz = m.quizBest === null ? 0 : m.quizBest / 3
  return Math.round(rec * 40 + prob * 45 + quiz * 15)
}
