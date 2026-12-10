import { describe, expect, it } from 'vitest'
import { countWords, fillerCount, matchPhrase, normalizeSpeech, speechMetrics, talkLevelAfter, weekOf, weeklySpeech, TALK_LEVELS } from './speech.ts'

describe('normalizeSpeech', () => {
  it('ignora caixa, pontuação e expande contrações', () => {
    expect(normalizeSpeech("Let's think, OK? I'm not sure.")).toBe('let us think ok i am not sure')
  })
})

describe('countWords / fillerCount', () => {
  it('conta palavras e preenchimentos', () => {
    expect(countWords('  so, um, I would like you know use a map ')).toBe(10)
    expect(fillerCount('so um I would uh use like a map you know')).toBe(4)
  })
})

describe('matchPhrase', () => {
  it('aceita igual ignorando pontuação e contração', () => {
    expect(matchPhrase('let us think out loud for a second', ["Let's think out loud for a second."]).ok).toBe(true)
  })
  it('aceita pequena diferença (uma palavra)', () => {
    expect(matchPhrase('let me think out loud for one second', ['Let me think out loud for a second']).ok).toBe(true)
  })
  it('recusa frase diferente', () => {
    const r = matchPhrase('I will use a hash map', ['Could you clarify the input size?'])
    expect(r.ok).toBe(false)
    expect(r.score).toBeLessThan(0.5)
  })
  it('escolhe a melhor entre as versões aceitas', () => {
    const r = matchPhrase('could you clarify the constraints', ['What are the constraints?', 'Could you clarify the constraints?'])
    expect(r.ok).toBe(true)
    expect(r.best).toBe('Could you clarify the constraints?')
  })
})

describe('speechMetrics', () => {
  // marks: t = ms desde que a pergunta apareceu; words = total de palavras reconhecidas até ali
  it('mede tempo até começar, palavras por minuto e pausas longas', () => {
    const m = speechMetrics({
      marks: [{ t: 3000, words: 2 }, { t: 4000, words: 5 }, { t: 7500, words: 7 }, { t: 9000, words: 10 }, { t: 15000, words: 20 }],
      text: 'um so I would use uh a two pointer approach here because the array is sorted and we can move',
    })
    expect(m.latencyMs).toBe(3000)
    expect(m.words).toBe(20)
    expect(m.speakingMs).toBe(12000)
    expect(m.wpm).toBe(100)
    expect(m.longPauses).toBe(2) // 4000→7500 e 9000→15000
    expect(m.fillers).toBe(2)
  })
  it('sem fala: tudo nulo', () => {
    const m = speechMetrics({ marks: [], text: '' })
    expect(m).toMatchObject({ latencyMs: null, words: 0, wpm: null, longPauses: 0 })
  })
  it('respostas curtíssimas não inventam wpm absurdo', () => {
    const m = speechMetrics({ marks: [{ t: 1000, words: 3 }], text: 'yes of course' })
    expect(m.wpm).toBeNull()
  })
})

describe('talkLevelAfter', () => {
  const good = { latencyMs: 2000, longPauses: 0 }
  const bad = { latencyMs: 9000, longPauses: 4 }
  it('sobe após 3 respostas seguidas sem travar no nível atual', () => {
    expect(talkLevelAfter(1, [good, good])).toBe(1)
    expect(talkLevelAfter(1, [good, good, good])).toBe(2)
    expect(talkLevelAfter(1, [good, bad, good, good])).toBe(1)
    expect(talkLevelAfter(1, [bad, good, good, good])).toBe(2)
  })
  it('não passa do último nível', () => {
    expect(talkLevelAfter(TALK_LEVELS.length, [good, good, good])).toBe(TALK_LEVELS.length)
  })
})

describe('weeklySpeech', () => {
  it('semana começa na segunda', () => {
    expect(weekOf('2026-12-04')).toBe('2026-11-30') // sexta → segunda
    expect(weekOf('2026-11-30')).toBe('2026-11-30')
    expect(weekOf('2026-12-06')).toBe('2026-11-30') // domingo
  })
  it('agrega mediana por semana e minutos falados', () => {
    const w = weeklySpeech([
      { day: '2026-11-24', latencyMs: 6000, wpm: 80, longPauses: 3, speakingMs: 60000 },
      { day: '2026-11-25', latencyMs: 4000, wpm: 90, longPauses: 1, speakingMs: 30000 },
      { day: '2026-11-26', latencyMs: 5000, wpm: null, longPauses: 2, speakingMs: 30000 },
      { day: '2026-12-01', latencyMs: 2000, wpm: 120, longPauses: 0, speakingMs: 120000 },
    ])
    expect(w).toEqual([
      { week: '2026-11-23', n: 3, latencyMs: 5000, wpm: 85, longPauses: 2, minutes: 2 },
      { week: '2026-11-30', n: 1, latencyMs: 2000, wpm: 120, longPauses: 0, minutes: 2 },
    ])
  })
})
