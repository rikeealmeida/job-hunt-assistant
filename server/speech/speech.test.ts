import { describe, it, expect, beforeAll } from 'vitest'
import { getDb } from '../db.ts'

beforeAll(() => { getDb(':memory:') })
const S = () => import('./service.ts')
const DAY = '2026-12-04'

const PHRASES: import('../../shared/content.ts').Phrase[] = [
  { id: 'ph-01', moment: 'clarify', pt: 'perguntar o tamanho da entrada', accept: ['Could you clarify the input size?'], example: '' },
  { id: 'ph-02', moment: 'think', pt: 'pensar em voz alta', accept: ['Let me think out loud for a second'], example: '' },
  { id: 'ph-03', moment: 'test', pt: 'testar com exemplo', accept: ['Let me walk through an example'], example: '' },
]
const fluent = [{ t: 1500, words: 3 }, { t: 2500, words: 7 }]

describe('frases', () => {
  it('acerto rápido conta como certo e agenda revisão', async () => {
    const { phraseAttempt, phraseQueue } = await S()
    const r = phraseAttempt(PHRASES[1], 'recall', 'let us think out loud for a second', fluent, DAY)
    expect(r.ok).toBe(true)
    expect(r.correct).toBe(true)
    expect(r.metrics.latencyMs).toBe(1500)
    // praticada e certa: não volta hoje; as outras vêm primeiro
    expect(phraseQueue(PHRASES, 3, DAY).map((p) => p.id)).toEqual(['ph-01', 'ph-03', 'ph-02'])
  })
  it('certo mas demorado (> 4 s) conta como erro e volta logo', async () => {
    const { phraseAttempt, phraseQueue } = await S()
    const r = phraseAttempt(PHRASES[2], 'recall', 'let me walk through an example', [{ t: 6000, words: 6 }], DAY)
    expect(r.ok).toBe(true)
    expect(r.correct).toBe(false)
    expect(phraseQueue(PHRASES, 3, '2026-12-05')[0].id).toBe('ph-03')
  })
  it('ler em voz alta não mexe na revisão', async () => {
    const { phraseAttempt } = await S()
    const before = getDb().prepare(`SELECT COUNT(*) AS n FROM srs WHERE card_id = 'ph:ph-01'`).get() as { n: number }
    phraseAttempt(PHRASES[0], 'read', 'could you clarify the input size', fluent, DAY)
    const after = getDb().prepare(`SELECT COUNT(*) AS n FROM srs WHERE card_id = 'ph:ph-01'`).get() as { n: number }
    expect(after.n).toBe(before.n)
  })
})

describe('fala com tempo crescente', () => {
  it('começa no nível 1 e sobe após 3 respostas fluentes', async () => {
    const { talkLevel, recordTalk } = await S()
    expect(talkLevel()).toBe(1)
    const marks = [{ t: 2000, words: 5 }, { t: 3000, words: 10 }, { t: 4500, words: 18 }, { t: 6000, words: 25 }]
    const text = 'a hash map stores key value pairs and gives constant time lookup on average because it hashes the key into a bucket'
    expect(recordTalk('pattern:hashmap', text, marks, DAY).levelUp).toBe(false)
    recordTalk('pattern:hashmap', text, marks, DAY)
    const r = recordTalk('pattern:hashmap', text, marks, DAY)
    expect(r.levelUp).toBe(true)
    expect(talkLevel()).toBe(2)
  })
  it('gera prompts a partir dos padrões e problemas', async () => {
    const { talkPrompts } = await S()
    const ps = talkPrompts()
    expect(ps.length).toBeGreaterThan(20)
    expect(ps.find((p) => p.id === 'pattern:hashmap')?.prompt).toMatch(/hash/i)
    expect(ps.some((p) => p.id.startsWith('problem:'))).toBe(true)
  })
})

describe('progresso semanal', () => {
  it('agrega fala (sem as frases) e acerto das frases', async () => {
    const { speechProgress } = await S()
    const p = speechProgress()
    const w = p.weeks.find((x) => x.week === '2026-11-30')!
    expect(w.n).toBe(3) // 3 respostas de fala
    expect(w.latencyMs).toBe(2000)
    const ph = p.phraseWeeks.find((x) => x.week === '2026-11-30')!
    expect(ph.n).toBe(2) // só "lembrar" conta
    expect(ph.accuracy).toBe(50)
  })
})

describe('histórias STAR', () => {
  it('salva, edita, liga a perguntas e não deixa o Claude sobrescrever escolha manual', async () => {
    const { saveStory, listStories, linkStory, storyLinks, applyClaudeLinks, deleteStory } = await S()
    const id = saveStory({ title: 'Migração do app legado', situation: 's', task: 't', action: 'a', result: 'r', metrics: '40%', themes: ['ownership'] })
    const id2 = saveStory({ title: 'Mentoria', situation: '', task: '', action: '', result: '', metrics: '', themes: ['leadership'] })
    saveStory({ id, title: 'Migração para React', situation: 's', task: 't', action: 'a', result: 'r', metrics: '40%', themes: ['ownership'] })
    expect(listStories().map((s) => s.title)).toEqual(['Migração para React', 'Mentoria'])
    linkStory('bh-01', id2, 'me')
    applyClaudeLinks({ 'bh-01': id, 'bh-02': id, 'bh-03': 999 })
    expect(storyLinks()).toEqual({ 'bh-01': { storyId: id2, source: 'me' }, 'bh-02': { storyId: id, source: 'claude' } })
    deleteStory(id)
    expect(storyLinks()).toEqual({ 'bh-01': { storyId: id2, source: 'me' } })
  })
})

describe('parseJsonBlock', () => {
  it('lê o último bloco ```json da resposta', async () => {
    const { parseJsonBlock } = await S()
    expect(parseJsonBlock('texto\n```json\n{"a":1}\n```\nmais\n```json\n{"b":2}\n```')).toEqual({ b: 2 })
    expect(parseJsonBlock('sem json')).toBeNull()
    expect(parseJsonBlock('{"c": 3}')).toEqual({ c: 3 })
  })
})

describe('Hoje', () => {
  it('a sessão de hoje tem uma tarefa de fala e o resumo traz frases vencidas', async () => {
    const { todayPlan, summary } = await import('../progress/service.ts')
    const t = todayPlan().tasks.find((x: any) => x.id === 'speak')
    expect(t).toBeTruthy()
    expect(t!.href).toBe('/ingles')
    expect(typeof summary().phrasesDue).toBe('number')
    expect(summary().achievements.some((a: any) => a.id === 'mock-1')).toBe(true)
  })
})
