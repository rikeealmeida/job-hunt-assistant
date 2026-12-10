import { describe, it, expect, beforeAll } from 'vitest'
import { getDb } from '../db.ts'

beforeAll(() => {
  const db = getDb(':memory:')
  const ev = db.prepare('INSERT INTO events(day, kind, ref, xp) VALUES (?, ?, ?, ?)')
  // semana anterior (21–27/11): 1 dia, 50 XP
  ev.run('2026-11-25', 'recognition', null, 50)
  // últimos 7 dias (28/11–04/12): 3 dias, 200 XP
  ev.run('2026-11-29', 'recognition', null, 40)
  ev.run('2026-12-01', 'problem_solved', 'two-sum', 120)
  ev.run('2026-12-04', 'talk', 'x', 40)
  const rec = db.prepare("INSERT INTO recognition_attempts(item_id, kind, pattern, correct, ts) VALUES ('r', 'pattern', 'hashmap', ?, ?)")
  rec.run(1, '2026-12-01 10:00:00'); rec.run(0, '2026-12-01 10:01:00'); rec.run(1, '2026-12-02 10:00:00'); rec.run(1, '2026-12-02 10:01:00')
  db.prepare("INSERT INTO speech(day, kind, ref, transcript, latency_ms, wpm, long_pauses, speaking_ms, words) VALUES ('2026-12-03', 'talk', 'x', 't', 3000, 100, 1, 90000, 150)").run()
  db.prepare("INSERT INTO speech(day, kind, ref, transcript, latency_ms, wpm, long_pauses, speaking_ms, words) VALUES ('2026-11-24', 'talk', 'x', 't', 6000, 80, 3, 30000, 40)").run()
})

describe('resumo da semana', () => {
  it('compara os últimos 7 dias com os 7 anteriores', async () => {
    const { weeklySummary } = await import('./weekly.ts')
    const w = weeklySummary('2026-12-04')
    expect(w.range).toEqual({ from: '2026-11-28', to: '2026-12-04' })
    expect(w.now.xp).toBe(200)
    expect(w.prev.xp).toBe(50)
    expect(w.now.activeDays).toBe(3)
    expect(w.now.recognitionAcc).toBe(75)
    expect(w.now.speakMinutes).toBe(1.5)
    expect(w.now.speakLatencyMs).toBe(3000)
    expect(w.prev.speakLatencyMs).toBe(6000)
    expect(w.now.applications).toBe(0)
    expect(typeof w.focus).toBe('string')
    expect(w.focus.length).toBeGreaterThan(10)
  })
  it('sugestão: sem fala na semana → foco em falar', async () => {
    const { suggestFocus } = await import('./weekly.ts')
    expect(suggestFocus({ activeDays: 5, speakMinutes: 0, planAcc: 80, recognitionAcc: 90, weakest: null, followupsDue: 0, mastered: 1 })).toMatch(/falar|fala/i)
    expect(suggestFocus({ activeDays: 1, speakMinutes: 10, planAcc: 80, recognitionAcc: 90, weakest: null, followupsDue: 0, mastered: 1 })).toMatch(/10 min|dias/i)
    expect(suggestFocus({ activeDays: 5, speakMinutes: 10, planAcc: 30, recognitionAcc: 90, weakest: 'Sliding Window', followupsDue: 0, mastered: 1 })).toMatch(/roteiro|plano/i)
  })
})
