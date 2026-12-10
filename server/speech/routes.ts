// Rotas do inglês falado e do simulado (Leva 2).
import { getLesson } from '../studyplans/lessons.ts'
import { Hono } from 'hono'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { call } from '../api-claude.ts'
import { loadBehavioral, loadPhrases, loadProblem, loadSystemDesign } from '../content.ts'
import * as progress from '../progress/service.ts'
import { runProblem } from '../runner/index.ts'
import { csSignature, dartSignature, tsSignature } from '../runner/signature.ts'
import { speechMetrics, type SpeechMark } from '../../shared/speech.ts'
import { PHRASE_MOMENTS } from '../../shared/content.ts'
import type { Lang } from '../../shared/types.ts'
import * as sp from './service.ts'
import * as mock from './mock.ts'

export const speechApi = new Hono()
type Body = Record<string, any>

const marksOf = (b: Body): SpeechMark[] => (Array.isArray(b.marks) ? b.marks : []).filter((m: any) => Number.isFinite(m?.t) && Number.isFinite(m?.words)).slice(0, 5000)
const textOf = (b: Body) => String(b.transcript ?? '').slice(0, 20000)

// ---------- frases ----------
speechApi.get('/phrases', (c) => {
  const all = loadPhrases()
  const n = Math.max(1, Math.min(30, Number(c.req.query('n') ?? 8)))
  const moment = c.req.query('moment')
  const pool = moment ? all.filter((p) => p.moment === moment) : all
  return c.json({ items: sp.phraseQueue(pool, n), moments: PHRASE_MOMENTS, due: sp.phrasesDue(), total: all.length, stats: sp.phraseStats() })
})
speechApi.get('/phrases/all', (c) => c.json({ items: loadPhrases(), moments: PHRASE_MOMENTS, stats: sp.phraseStats() }))
speechApi.post('/phrases/finish', async (c) => {
  const b = await c.req.json()
  const xp = sp.finishPhraseRound(Number(b.correct) || 0, Number(b.total) || 0)
  return c.json({ xp })
})
speechApi.post('/phrases/:id/attempt', async (c) => {
  const p = loadPhrases().find((x) => x.id === c.req.param('id'))
  if (!p) return c.json({ error: 'frase não encontrada' }, 404)
  const b = await c.req.json()
  return c.json(sp.phraseAttempt(p, b.mode === 'read' ? 'read' : 'recall', textOf(b), marksOf(b)))
})

// ---------- fala com tempo crescente ----------
speechApi.get('/talk', (c) => c.json({ prompts: sp.talkPrompts(), ...sp.talkInfo() }))
speechApi.post('/talk', async (c) => {
  const b = await c.req.json()
  const ref = String(b.ref ?? '')
  if (!sp.talkPrompts().some((p) => p.id === ref)) return c.json({ error: 'prompt' }, 400)
  const r = sp.recordTalk(ref, textOf(b), marksOf(b))
  return c.json(r)
})

// ---------- STAR falado ----------
speechApi.post('/star', async (c) => {
  const b = await c.req.json()
  const q = loadBehavioral().find((x) => x.id === b.questionId)
  if (!q) return c.json({ error: 'pergunta' }, 404)
  const metrics = speechMetrics({ marks: marksOf(b), text: textOf(b) })
  const id = sp.recordSpeech({ kind: 'star', ref: q.id, transcript: textOf(b), metrics })
  const xp = metrics.words >= 40 ? progress.awardOnce('star_spoken', `${q.id}:${new Date().toISOString().slice(0, 10)}`, sp.SPEECH_XP.star) : 0
  return c.json({ id, metrics, xp })
})

// ---------- feedback do Claude para uma fala ----------
speechApi.post('/:id/feedback', async (c) => {
  const id = Number(c.req.param('id'))
  const s = sp.getSpeech(id)
  if (!s) return c.json({ ok: false, text: 'fala não encontrada' }, 404)
  const b: Body = await c.req.json().catch(() => ({}))
  const m = sp.metricsText(sp.rowMetrics(s))
  let r
  if (s.kind === 'talk') {
    const p = sp.talkPrompts().find((x) => x.id === s.ref)
    r = await call('speaking', `## Pergunta\n${p?.prompt ?? s.ref}\n\n## Nível do treino\n${s.level} de 3\n\n## Transcrição automática\n${s.transcript || '(nada reconhecido)'}\n\n## Métricas\n${m}`, b)
  } else if (s.kind === 'star') {
    const q = loadBehavioral().find((x) => x.id === s.ref)
    const link = sp.storyLinks()[s.ref]
    const story = link ? sp.getStory(link.storyId) : undefined
    r = await call('starSpoken', `## Pergunta\n${q?.question}\n\n## O que o entrevistador avalia\n${q?.evaluates}\n\n## História escrita que ele preparou\n${story ? sp.storyText(story) : '(nenhuma ligada a esta pergunta)'}\n\n## Transcrição automática da fala\n${s.transcript || '(nada reconhecido)'}\n\n## Métricas\n${m}`, b)
  } else if (s.kind === 'lesson') {
    const l = getLesson(Number(s.ref))
    r = await call('speaking', `## Pergunta (mini-lição de fundamento: ${l?.task.title ?? ''})\n${l?.lesson?.speak ?? ''}\n\n## Pontos da lição que ele deveria cobrir\n${(l?.lesson?.explanation ?? '').slice(0, 2500)}\n\n## Transcrição automática\n${s.transcript || '(nada reconhecido)'}\n\n## Métricas\n${m}`, b)
  } else return c.json({ ok: false, text: 'tipo sem feedback' }, 400)
  if (r.ok) progress.saveFeedback('speech', String(id), r.model, r.text)
  return c.json(r)
})
speechApi.get('/:id/feedback', (c) => c.json(progress.listFeedback('speech', c.req.param('id'))))

// ---------- gravação local ----------
speechApi.post('/:id/audio', async (c) => {
  const buf = Buffer.from(await c.req.arrayBuffer())
  if (!buf.length || buf.length > 30_000_000) return c.json({ error: 'áudio vazio ou grande demais' }, 400)
  const ext = (c.req.header('content-type') ?? '').includes('mp4') ? 'm4a' : (c.req.header('content-type') ?? '').includes('ogg') ? 'ogg' : 'webm'
  return c.json({ file: sp.saveRecording(Number(c.req.param('id')), buf, ext) })
})
speechApi.get('/:id/audio', (c) => {
  const p = sp.recordingPath(Number(c.req.param('id')))
  if (!p) return c.json({ error: 'sem gravação' }, 404)
  const type = p.endsWith('.m4a') ? 'audio/mp4' : p.endsWith('.ogg') ? 'audio/ogg' : 'audio/webm'
  return new Response(readFileSync(p), { headers: { 'Content-Type': type } })
})

speechApi.get('/progress', (c) => c.json(sp.speechProgress()))
speechApi.post('/quick/finish', async (c) => {
  const b = await c.req.json().catch(() => ({}))
  const xp = progress.awardOnce('quick', new Date().toLocaleDateString('sv-SE'), sp.SPEECH_XP.quick)
  return c.json({ xp, correct: Number(b.correct) || 0, total: Number(b.total) || 0 })
})
speechApi.get('/history', (c) => c.json(sp.speechHistory(c.req.query('kind') ?? 'talk', c.req.query('ref'))))

// ---------- histórias STAR ----------
export const storiesApi = new Hono()
storiesApi.get('/', (c) => c.json({ stories: sp.listStories(), links: sp.storyLinks() }))
storiesApi.post('/', async (c) => {
  const b = await c.req.json()
  if (!String(b.title ?? '').trim()) return c.json({ error: 'título obrigatório' }, 400)
  const id = sp.saveStory({ id: b.id ? Number(b.id) : undefined, title: String(b.title).trim(), situation: String(b.situation ?? ''), task: String(b.task ?? ''), action: String(b.action ?? ''), result: String(b.result ?? ''), metrics: String(b.metrics ?? ''), themes: Array.isArray(b.themes) ? b.themes.map(String) : [] })
  return c.json({ id })
})
storiesApi.delete('/:id', (c) => {
  sp.deleteStory(Number(c.req.param('id')))
  return c.json({ ok: true })
})
storiesApi.put('/links/:qid', async (c) => {
  const b = await c.req.json()
  sp.linkStory(c.req.param('qid'), b.storyId === null || b.storyId === undefined || b.storyId === '' ? null : Number(b.storyId), 'me')
  return c.json({ links: sp.storyLinks() })
})
storiesApi.post('/match', async (c) => {
  const b: Body = await c.req.json().catch(() => ({}))
  const stories = sp.listStories()
  if (!stories.length) return c.json({ ok: false, text: 'Cadastre pelo menos uma história antes.' })
  const qs = loadBehavioral()
  const prompt = `## Histórias\n${stories.map((s) => `id ${s.id}: ${sp.storyText(s)}`).join('\n\n')}\n\n## Perguntas\n${qs.map((q) => `${q.id} [${q.theme}]: ${q.question}`).join('\n')}`
  const r = await call('storyMatch', prompt, b)
  if (!r.ok) return c.json(r)
  const map = sp.parseJsonBlock(r.text)
  if (!map || typeof map !== 'object') return c.json({ ok: false, text: 'Não entendi a resposta do Claude. Tente de novo.' })
  sp.applyClaudeLinks(Object.fromEntries(Object.entries(map).map(([k, v]) => [k, v === null ? null : Number(v)])))
  return c.json({ ok: true, links: sp.storyLinks(), model: r.model })
})

// ---------- simulado ----------
export const mocksApi = new Hono()

function mockView(m: mock.MockRow) {
  const d = m.data
  const qs = loadBehavioral()
  const speech = (id?: number) => (id ? sp.getSpeech(id) : null)
  const p = d.coding ? loadProblem(d.coding.problemId) : undefined
  const sd = d.design ? loadSystemDesign().find((x) => x.id === d.design!.id) : undefined
  return {
    ...m,
    behavioral: d.behavioral && d.behavioral.questions.map((id) => {
      const q = qs.find((x) => x.id === id)
      return { id, question: q?.question, answer: speech(d.behavioral!.answers[id]) }
    }),
    problem: p && {
      id: p.id, title: p.title, difficulty: p.difficulty, statement: p.statement, examples: p.examples, constraints: p.constraints, fn: p.fn,
      tests: p.tests.filter((t) => !t.hidden),
      starter: { ts: tsSignature(p.fn.name, p.fn.params, p.fn.returns), dart: dartSignature(p.fn.name, p.fn.params, p.fn.returns), cs: csSignature(p.fn.name, p.fn.params, p.fn.returns) },
    },
    design: sd && { id: sd.id, title: sd.title, prompt: sd.prompt, track: sd.track, blocks: Object.fromEntries(mock.DESIGN_BLOCKS.map((k) => [k, speech(d.design!.blocks[k])])) },
    criteria: mock.CRITERIA,
  }
}

mocksApi.get('/', (c) => c.json(mock.listMocks()))
mocksApi.post('/', async (c) => {
  const b = await c.req.json()
  const id = mock.createMock(Array.isArray(b.stages) ? b.stages : [])
  return c.json({ id })
})
mocksApi.get('/:id', (c) => {
  const m = mock.getMock(Number(c.req.param('id')))
  return m ? c.json(mockView(m)) : c.json({ error: 'não encontrado' }, 404)
})

function withMock(c: any) {
  const m = mock.getMock(Number(c.req.param('id')))
  if (!m) throw new Error('simulado não encontrado')
  if (m.finished_at) throw new Error('simulado já terminou')
  return m
}

mocksApi.post('/:id/stage', async (c) => {
  const m = withMock(c)
  const b = await c.req.json()
  if (![...m.data.stages, 'report'].includes(b.current)) return c.json({ error: 'etapa' }, 400)
  m.data.current = b.current
  mock.saveMockData(m.id, m.data)
  return c.json({ ok: true })
})

mocksApi.post('/:id/behavioral/:qid', async (c) => {
  const m = withMock(c)
  const qid = c.req.param('qid')
  if (!m.data.behavioral?.questions.includes(qid)) return c.json({ error: 'pergunta' }, 400)
  const b = await c.req.json()
  const metrics = speechMetrics({ marks: marksOf(b), text: textOf(b) })
  const sid = sp.recordSpeech({ kind: 'mock', ref: `mock:${m.id}:bh:${qid}`, transcript: textOf(b), metrics })
  m.data.behavioral.answers[qid] = sid
  mock.saveMockData(m.id, m.data)
  return c.json({ id: sid, metrics })
})

mocksApi.post('/:id/design/:block', async (c) => {
  const m = withMock(c)
  const block = c.req.param('block')
  if (!m.data.design || !(mock.DESIGN_BLOCKS as readonly string[]).includes(block)) return c.json({ error: 'bloco' }, 400)
  const b = await c.req.json()
  const metrics = speechMetrics({ marks: marksOf(b), text: textOf(b) })
  const sid = sp.recordSpeech({ kind: 'mock', ref: `mock:${m.id}:design:${block}`, transcript: textOf(b), metrics })
  m.data.design.blocks[block] = sid
  mock.saveMockData(m.id, m.data)
  return c.json({ id: sid, metrics })
})

mocksApi.put('/:id/code', async (c) => {
  const m = withMock(c)
  const b = await c.req.json()
  if (!m.data.coding) return c.json({ error: 'sem coding' }, 400)
  m.data.coding.code = String(b.code ?? '').slice(0, 50000)
  if (['ts', 'dart', 'cs'].includes(b.lang)) m.data.coding.lang = b.lang
  if (Number.isFinite(b.elapsedSec)) m.data.coding.elapsedSec = b.elapsedSec
  mock.saveMockData(m.id, m.data)
  return c.json({ ok: true })
})

mocksApi.post('/:id/run', async (c) => {
  const m = withMock(c)
  const b = await c.req.json()
  const p = m.data.coding && loadProblem(m.data.coding.problemId)
  if (!p || !m.data.coding) return c.json({ error: 'sem coding' }, 400)
  const lang = (['ts', 'dart', 'cs'].includes(b.lang) ? b.lang : 'ts') as Lang
  const result = await runProblem({ problem: p, lang, code: String(b.code ?? ''), includeHidden: false })
  m.data.coding.code = String(b.code ?? '')
  m.data.coding.lang = lang
  m.data.coding.lastRun = { passed: result.passed, total: result.total }
  mock.saveMockData(m.id, m.data)
  return c.json({ result })
})

mocksApi.post('/:id/chat', async (c) => {
  const m = withMock(c)
  const b: Body = await c.req.json()
  const co = m.data.coding
  const p = co && loadProblem(co.problemId)
  if (!co || !p) return c.json({ ok: false, text: 'sem coding' }, 400)
  const text = String(b.text ?? '').trim().slice(0, 4000)
  let speechId: number | undefined
  if (b.transcript) speechId = sp.recordSpeech({ kind: 'mock', ref: `mock:${m.id}:coding`, transcript: textOf(b), metrics: speechMetrics({ marks: marksOf(b), text: textOf(b) }) })
  const resume = !!co.sessionId
  const session = co.sessionId ?? randomUUID()
  const code = String(b.code ?? co.code ?? '').slice(0, 6000)
  const prompt = resume
    ? `[Código atual do candidato]\n\`\`\`\n${code}\n\`\`\`\n\n[Candidato diz (transcrição)]: ${text || '(silêncio)'}`
    : `# Problema: ${p.title} (${p.difficulty})\n\n${p.statement}\n\nAssinatura: ${p.fn.name}(${p.fn.params.map((x) => `${x.name}: ${x.type}`).join(', ')}) -> ${p.fn.returns}\nBig O de referência (não revele): ${p.bigO}\n\n---\nComece a entrevista: cumprimente em uma frase e apresente o problema em inglês simples.${text ? `\n\n[Candidato diz (transcrição)]: ${text}` : ''}`
  const r = await call('mockInterviewer', prompt, b, { session: { id: session, resume } })
  if (r.ok) {
    co.sessionId = session
    if (text) co.chat.push({ role: 'me', text, speechId })
    co.chat.push({ role: 'claude', text: r.text })
    co.code = code
    mock.saveMockData(m.id, m.data)
  }
  return c.json({ ...r, chat: co.chat })
})

mocksApi.post('/:id/report', async (c) => {
  const m = withMock(c)
  const b: Body = await c.req.json().catch(() => ({}))
  const d = m.data
  const qs = loadBehavioral()
  const sec = (s: any) => (s ? `Transcrição: ${s.transcript || '(nada)'}\nMétricas: ${sp.metricsText(sp.rowMetrics(s))}` : '(não respondeu)')
  const parts: string[] = [`Etapas feitas: ${d.stages.join(', ')}`]
  if (d.behavioral) parts.push(`# Etapa comportamental\n${d.behavioral.questions.map((id) => `## ${qs.find((q) => q.id === id)?.question}\n${sec(d.behavioral!.answers[id] ? sp.getSpeech(d.behavioral!.answers[id]) : null)}`).join('\n\n')}`)
  if (d.coding) {
    const p = loadProblem(d.coding.problemId)
    const spoken = d.coding.chat.filter((x) => x.speechId).map((x) => sp.getSpeech(x.speechId!)).filter(Boolean)
    parts.push(`# Etapa de coding\nProblema: ${p?.title} (${p?.difficulty}); Big O de referência: ${p?.bigO}\nTempo usado: ${Math.round((d.coding.elapsedSec ?? 0) / 60)} min\nÚltimo resultado dos testes visíveis: ${d.coding.lastRun ? `${d.coding.lastRun.passed}/${d.coding.lastRun.total}` : 'não rodou'}\n\n## Código final (${d.coding.lang})\n\`\`\`\n${d.coding.code.slice(0, 6000)}\n\`\`\`\n\n## Conversa\n${d.coding.chat.map((x) => `${x.role === 'me' ? 'Candidato' : 'Entrevistador'}: ${x.text}`).join('\n') || '(sem conversa)'}\n\n## Métricas das falas no coding\n${spoken.map((s: any) => sp.metricsText(sp.rowMetrics(s))).join('\n') || '(sem fala)'}`)
  }
  if (d.design) {
    const sd = loadSystemDesign().find((x) => x.id === d.design!.id)
    parts.push(`# Etapa de mini System Design\nDesafio: ${sd?.title}\n${sd?.prompt}\nPontos-chave esperados: ${sd?.keyPoints.join('; ')}\n\n${mock.DESIGN_BLOCKS.map((k) => `## ${k}\n${sec(d.design!.blocks[k] ? sp.getSpeech(d.design!.blocks[k]) : null)}`).join('\n\n')}`)
  }
  const r = await call('mockReport', parts.join('\n\n'), b)
  if (!r.ok) return c.json(r)
  const { scores, decision } = mock.normalizeReport(sp.parseJsonBlock(r.text), d.stages)
  const report = r.text.replace(/```json[\s\S]*?```\s*$/, '').trim()
  mock.finishMock(m.id, report, scores, decision)
  const xp = progress.awardOnce('mock', String(m.id), sp.SPEECH_XP.mockReport + 50 * d.stages.length)
  return c.json({ ok: true, report, scores, decision, xp, model: r.model })
})
