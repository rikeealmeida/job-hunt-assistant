import { describe, it, expect } from 'vitest'
import { levelFromXp, computeStreak, srsNext, patternMastery, XP } from './logic.ts'

describe('levelFromXp', () => {
  it('starts at level 1 with 0 xp', () => {
    expect(levelFromXp(0)).toEqual({ level: 1, into: 0, needed: 150 })
  })
  it('each level needs 150 * level xp', () => {
    expect(levelFromXp(150)).toEqual({ level: 2, into: 0, needed: 300 })
    expect(levelFromXp(449)).toEqual({ level: 2, into: 299, needed: 300 })
    expect(levelFromXp(450)).toEqual({ level: 3, into: 0, needed: 450 })
  })
})

describe('computeStreak', () => {
  it('is 0 with no activity', () => {
    expect(computeStreak([], '2026-12-04')).toBe(0)
  })
  it('counts consecutive days ending today', () => {
    expect(computeStreak(['2026-12-02', '2026-12-03', '2026-12-04'], '2026-12-04')).toBe(3)
  })
  it('keeps the streak alive if the last activity was yesterday', () => {
    expect(computeStreak(['2026-12-02', '2026-12-03'], '2026-12-04')).toBe(2)
  })
  it('breaks on a gap', () => {
    expect(computeStreak(['2026-12-01', '2026-12-03', '2026-12-04'], '2026-12-04')).toBe(2)
    expect(computeStreak(['2026-12-01'], '2026-12-04')).toBe(0)
  })
  it('handles duplicates, unsorted input and month boundaries', () => {
    expect(computeStreak(['2026-12-01', '2026-11-30', '2026-12-01'], '2026-12-01')).toBe(2)
  })
})

describe('srsNext (Leitner)', () => {
  it('correct answer moves up a box and schedules further out', () => {
    expect(srsNext({ box: 1 }, true, '2026-12-04')).toEqual({ box: 2, due: '2026-12-07' })
    expect(srsNext({ box: 4 }, true, '2026-12-04')).toEqual({ box: 5, due: '2027-01-08' })
  })
  it('caps at box 5', () => {
    expect(srsNext({ box: 5 }, true, '2026-12-04').box).toBe(5)
  })
  it('wrong answer resets to box 1, due tomorrow', () => {
    expect(srsNext({ box: 4 }, false, '2026-12-04')).toEqual({ box: 1, due: '2026-12-05' })
  })
})

describe('patternMastery', () => {
  it('is null without any data', () => {
    expect(patternMastery({ recognition: [], problemsTotal: 3, solvedNoHints: 0, solvedWithHints: 0, quizBest: null })).toBeNull()
  })
  it('is 100 when everything is perfect', () => {
    expect(patternMastery({ recognition: Array(20).fill(true), problemsTotal: 3, solvedNoHints: 3, solvedWithHints: 0, quizBest: 3 })).toBe(100)
  })
  it('weights recognition 40, problems 45, quiz 15 and counts hinted solves at 60%', () => {
    // recognition 50% -> 20; problems: 1 hinted of 2 -> 0.3 -> 13.5; quiz 0 -> 0
    expect(patternMastery({ recognition: [true, false], problemsTotal: 2, solvedNoHints: 0, solvedWithHints: 1, quizBest: 0 })).toBe(34)
  })
  it('only uses the last 20 recognition attempts', () => {
    const r = [...Array(20).fill(false), ...Array(20).fill(true)]
    expect(patternMastery({ recognition: r, problemsTotal: 0, solvedNoHints: 0, solvedWithHints: 0, quizBest: null })).toBe(40)
  })
})

describe('XP table', () => {
  it('matches the approved mockup values', () => {
    expect(XP.reviewSession).toBe(30)
    expect(XP.recognitionRound).toBe(40)
    expect(XP.problem.medium).toBe(80)
  })
})
