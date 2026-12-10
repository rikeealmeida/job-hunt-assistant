// Simulado completo (Leva 2): comportamental falado → coding com entrevistador → mini System Design falado → relatório.
import { getDb } from '../db.ts'
import { loadBehavioral, loadProblems, loadSystemDesign } from '../content.ts'
import { storyLinks } from './service.ts'

export const MOCK_STAGES = ['behavioral', 'coding', 'design'] as const
export type MockStage = (typeof MOCK_STAGES)[number]
export const DESIGN_BLOCKS = ['requirements', 'approach', 'tradeoffs'] as const
export const DECISIONS = ['Hire', 'Lean hire', 'Lean no hire', 'No hire'] as const
export const CRITERIA = {
  communication: 'Comunicação',
  problemSolving: 'Resolução do problema',
  code: 'Código',
  testing: 'Testes',
  complexity: 'Complexidade',
  star: 'STAR (comportamental)',
  fluency: 'Fluência no inglês',
} as const
type Criterion = keyof typeof CRITERIA
const STAGE_OF: Record<Criterion, MockStage[]> = {
  communication: ['behavioral', 'coding', 'design'],
  problemSolving: ['coding', 'design'],
  code: ['coding'],
  testing: ['coding'],
  complexity: ['coding'],
  star: ['behavioral'],
  fluency: ['behavioral', 'coding', 'design'],
}

export interface MockData {
  stages: MockStage[]
  behavioral?: { questions: string[]; answers: Record<string, number> }
  coding?: { problemId: string; lang: string; code: string; sessionId: string | null; chat: { role: 'me' | 'claude'; text: string; speechId?: number }[]; lastRun?: { passed: number; total: number } | null; elapsedSec?: number }
  design?: { id: string; blocks: Record<string, number> }
  current?: MockStage | 'report'
}

const pick = <T,>(xs: T[], rng: () => number): T => xs[Math.min(xs.length - 1, Math.floor(rng() * xs.length))]
function sample<T>(xs: T[], n: number, rng: () => number): T[] {
  const a = [...xs]
  const out: T[] = []
  while (out.length < n && a.length) out.push(a.splice(Math.min(a.length - 1, Math.floor(rng() * a.length)), 1)[0])
  return out
}

export function createMock(stages: MockStage[], rng: () => number = Math.random): number {
  const st = MOCK_STAGES.filter((s) => stages.includes(s))
  if (!st.length) throw new Error('escolha pelo menos uma etapa')
  const data: MockData = { stages: st, current: st[0] }
  if (st.includes('behavioral')) {
    const qs = loadBehavioral().map((q) => q.id)
    const links = storyLinks()
    const linked = qs.filter((q) => links[q])
    const chosen = sample(linked, 2, rng)
    data.behavioral = { questions: [...chosen, ...sample(qs.filter((q) => !chosen.includes(q)), 2 - chosen.length, rng)], answers: {} }
  }
  if (st.includes('coding')) {
    const solved = new Set((getDb().prepare('SELECT problem_id FROM problem_state WHERE solved = 1').all() as { problem_id: string }[]).map((r) => r.problem_id))
    const mediums = loadProblems().filter((p) => p.difficulty === 'medium')
    const fresh = mediums.filter((p) => !solved.has(p.id))
    data.coding = { problemId: pick(fresh.length ? fresh : mediums, rng).id, lang: 'ts', code: '', sessionId: null, chat: [], lastRun: null }
  }
  if (st.includes('design')) data.design = { id: pick(loadSystemDesign(), rng).id, blocks: {} }
  const r = getDb().prepare('INSERT INTO mocks(data) VALUES (?)').run(JSON.stringify(data))
  return Number(r.lastInsertRowid)
}

export interface MockRow { id: number; started_at: string; data: MockData; report: string | null; scores: Record<Criterion, number | null> | null; decision: string | null; finished_at: string | null }

export function getMock(id: number): MockRow | undefined {
  const r = getDb().prepare('SELECT * FROM mocks WHERE id = ?').get(id) as any
  if (!r) return undefined
  return { ...r, data: JSON.parse(r.data), scores: r.scores ? JSON.parse(r.scores) : null }
}

export function saveMockData(id: number, data: MockData) {
  getDb().prepare('UPDATE mocks SET data = ? WHERE id = ?').run(JSON.stringify(data), id)
}

export function listMocks() {
  return (getDb().prepare('SELECT id, started_at, decision, scores, finished_at, data FROM mocks ORDER BY id DESC LIMIT 30').all() as any[])
    .map((r) => ({ id: r.id, started_at: r.started_at, decision: r.decision, finished_at: r.finished_at, scores: r.scores ? JSON.parse(r.scores) : null, stages: JSON.parse(r.data).stages }))
}

export function normalizeReport(raw: any, stages: MockStage[]): { scores: Record<Criterion, number | null>; decision: string | null } {
  const scores = {} as Record<Criterion, number | null>
  for (const k of Object.keys(CRITERIA) as Criterion[]) {
    const v = Number(raw?.scores?.[k])
    const applies = STAGE_OF[k].some((s) => stages.includes(s))
    scores[k] = applies && Number.isFinite(v) && v > 0 ? Math.max(1, Math.min(4, Math.round(v))) : null
  }
  const decision = DECISIONS.find((d) => d.toLowerCase() === String(raw?.decision ?? '').trim().toLowerCase()) ?? null
  return { scores, decision }
}

export function finishMock(id: number, report: string, scores: Record<Criterion, number | null>, decision: string | null) {
  getDb().prepare("UPDATE mocks SET report = ?, scores = ?, decision = ?, finished_at = datetime('now','localtime') WHERE id = ?").run(report, JSON.stringify(scores), decision, id)
}
