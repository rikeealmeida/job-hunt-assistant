import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listChallenges, getChallenge, readChallengeFile, writeChallengeFile, answersPath } from './challenges.ts'

let root: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'chal-'))
  const c1 = join(root, '01-offline-sync-queue')
  mkdirSync(join(c1, 'ts/src'), { recursive: true })
  mkdirSync(join(c1, 'ts/test'), { recursive: true })
  mkdirSync(join(c1, 'dart/lib'), { recursive: true })
  mkdirSync(join(c1, 'dart/test'), { recursive: true })
  mkdirSync(join(c1, 'ts/node_modules/x'), { recursive: true })
  writeFileSync(join(c1, 'README.md'), '# Challenge #1 — Offline Sync Queue\n\nbody')
  writeFileSync(join(c1, 'ANSWERS.md'), 'root template')
  writeFileSync(join(c1, 'dart/ANSWERS.md'), 'real dart answers')
  writeFileSync(join(c1, 'ts/src/syncQueue.ts'), 'export {}')
  writeFileSync(join(c1, 'ts/test/syncQueue.test.ts'), 'test')
  writeFileSync(join(c1, 'ts/node_modules/x/index.js'), 'nope')
  writeFileSync(join(c1, 'dart/lib/sync_queue.dart'), '//')
  writeFileSync(join(c1, 'dart/test/sync_queue_test.dart'), '//')
  const c2 = join(root, '02-big-o-drills')
  mkdirSync(join(c2, 'dart/lib'), { recursive: true })
  writeFileSync(join(c2, 'README.md'), '# Challenge #2 — Big O Drills')
  writeFileSync(join(c2, 'ANSWERS.md'), 'answers 2')
  writeFileSync(join(c2, 'REVIEW.md'), '# Review')
})

describe('challenges', () => {
  it('lists challenges with number, title, langs and review status', () => {
    const list = listChallenges(root)
    expect(list.map((c) => c.id)).toEqual(['01-offline-sync-queue', '02-big-o-drills'])
    expect(list[0]).toMatchObject({ number: 1, title: 'Offline Sync Queue', langs: ['ts', 'dart'], hasReview: false })
    expect(list[1]).toMatchObject({ number: 2, langs: ['dart'], hasReview: true })
  })

  it('returns source and test files per lang, ignoring node_modules', () => {
    const c = getChallenge('01-offline-sync-queue', root)!
    expect(c.files.ts).toEqual(['ts/src/syncQueue.ts', 'ts/test/syncQueue.test.ts'])
    expect(c.files.dart).toEqual(['dart/lib/sync_queue.dart', 'dart/test/sync_queue_test.dart'])
    expect(c.readme).toContain('body')
  })

  it('prefers the lang ANSWERS.md when it exists, else the root one', () => {
    expect(answersPath('01-offline-sync-queue', 'dart', root)).toBe('dart/ANSWERS.md')
    expect(answersPath('01-offline-sync-queue', 'ts', root)).toBe('ANSWERS.md')
    expect(answersPath('02-big-o-drills', 'dart', root)).toBe('ANSWERS.md')
  })

  it('reads and writes files inside the challenge', () => {
    writeChallengeFile('01-offline-sync-queue', 'ts/src/syncQueue.ts', 'new code', root)
    expect(readChallengeFile('01-offline-sync-queue', 'ts/src/syncQueue.ts', root)).toBe('new code')
    expect(readFileSync(join(root, '01-offline-sync-queue/ts/src/syncQueue.ts'), 'utf8')).toBe('new code')
  })

  it('refuses paths outside the challenge, bad ids and odd extensions', () => {
    expect(() => readChallengeFile('01-offline-sync-queue', '../02-big-o-drills/README.md', root)).toThrow()
    expect(() => readChallengeFile('../etc', 'passwd', root)).toThrow()
    expect(() => writeChallengeFile('01-offline-sync-queue', 'ts/evil.sh', 'x', root)).toThrow()
    expect(() => writeChallengeFile('01-offline-sync-queue', '/tmp/x.ts', 'x', root)).toThrow()
    expect(getChallenge('99-nope', root)).toBeUndefined()
  })
})
