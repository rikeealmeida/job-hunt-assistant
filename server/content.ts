import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { CONTENT } from './paths.ts'
import type { Problem } from '../shared/types.ts'
import type {
  Pattern, PatternMeta, RecognitionItem, ComplexityItem, SystemDesignChallenge, Fundamental, BehavioralQuestion, Phrase,
} from '../shared/content.ts'

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T
}

function listFiles(dir: string, ext: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((f) => f.endsWith(ext)).sort()
}

export function loadPatterns(root = CONTENT): Pattern[] {
  const dir = join(root, 'patterns')
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(dir, d.name, 'meta.json')))
    .map((d) => {
      const meta = readJson<PatternMeta>(join(dir, d.name, 'meta.json'))
      const lp = join(dir, d.name, 'lesson.md')
      return { ...meta, lesson: existsSync(lp) ? readFileSync(lp, 'utf8') : '' }
    })
    .sort((a, b) => a.order - b.order)
}

export function loadRecognition(root = CONTENT): RecognitionItem[] {
  const dir = join(root, 'recognition')
  return listFiles(dir, '.json').flatMap((f) => readJson<RecognitionItem[]>(join(dir, f)))
}

export function loadComplexity(root = CONTENT): ComplexityItem[] {
  const p = join(root, 'complexity.json')
  return existsSync(p) ? readJson<ComplexityItem[]>(p) : []
}

export function loadProblems(root = CONTENT): Problem[] {
  const dir = join(root, 'problems')
  return listFiles(dir, '.json').map((f) => readJson<Problem>(join(dir, f)))
}

export function loadProblem(id: string, root = CONTENT): Problem | undefined {
  if (!/^[a-z0-9-]+$/.test(id)) return undefined
  const p = join(root, 'problems', `${id}.json`)
  return existsSync(p) ? readJson<Problem>(p) : undefined
}

export function loadSystemDesign(root = CONTENT): SystemDesignChallenge[] {
  const dir = join(root, 'system-design')
  return listFiles(dir, '.json').map((f) => readJson<SystemDesignChallenge>(join(dir, f)))
}

export function parseFrontmatter(src: string): { data: Record<string, string>; body: string } {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(src)
  if (!m) return { data: {}, body: src }
  const data: Record<string, string> = {}
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':')
    if (i > 0) data[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '')
  }
  return { data, body: src.slice(m[0].length) }
}

export function loadFundamentals(root = CONTENT): Fundamental[] {
  const dir = join(root, 'system-design', 'fundamentals')
  return listFiles(dir, '.md')
    .map((f) => {
      const { data, body } = parseFrontmatter(readFileSync(join(dir, f), 'utf8'))
      return { id: f.replace(/\.md$/, ''), title: data.title ?? f, order: Number(data.order ?? 99), body }
    })
    .sort((a, b) => a.order - b.order)
}

export function loadBehavioral(root = CONTENT): BehavioralQuestion[] {
  const p = join(root, 'behavioral.json')
  return existsSync(p) ? readJson<BehavioralQuestion[]>(p) : []
}

export function loadPhrases(root = CONTENT): Phrase[] {
  const p = join(root, 'phrases.json')
  return existsSync(p) ? readJson<Phrase[]>(p) : []
}
