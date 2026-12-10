// Rotas que chamam o Claude Code headless.
import { Hono } from 'hono'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { runClaude, loadPrompt, modelFor, cancelClaude, type Feature } from './claude.ts'
import { loadProblem, loadSystemDesign, loadBehavioral } from './content.ts'
import { getDb } from './db.ts'
import { DATA } from './paths.ts'
import * as progress from './progress/service.ts'
import { challengeDir, allAnswersPaths, getChallenge } from './challenges.ts'
import { XP } from './progress/logic.ts'
import * as attempts from './progress/attempts.ts'
import { PLAN_ASK, PLAN_INPUT } from '../shared/content.ts'

export const claudeApi = new Hono()

type Body = Record<string, any>

export async function call(feature: Feature, prompt: string, body: Body, extra: { tools?: string[]; addDirs?: string[]; session?: { id: string; resume: boolean } } = {}) {
  const model = modelFor(feature, body.model)
  const r = await runClaude({ feature, prompt, system: loadPrompt(feature), model, ...extra }, body.jobId)
  return { ...r, model }
}

function problemContext(id: string, body: Body) {
  const p = loadProblem(id)
  if (!p) throw new Error('problema não encontrado')
  const st = progress.problemState(id)
  const run = body.lastRun ? `\n\n## Último resultado dos testes\n${JSON.stringify(body.lastRun).slice(0, 3000)}` : ''
  return {
    p,
    text: `# Problema: ${p.title} (${p.difficulty}, padrão esperado: ${p.pattern})\n\n${p.statement}\n\nAssinatura: ${p.fn.name}(${p.fn.params.map((x) => `${x.name}: ${x.type}`).join(', ')}) -> ${p.fn.returns}\nBig O de referência: ${p.bigO}\n\n## Código atual dele (${body.lang})\n\`\`\`${body.lang === 'dart' ? 'dart' : 'ts'}\n${body.code ?? ''}\n\`\`\`${run}\n\n## Big O escrito por ele\n${body.bigO || st.big_o || '(não escreveu)'}`,
  }
}

claudeApi.post('/hint', async (c) => {
  const b: Body = await c.req.json()
  const { p, text } = problemContext(b.problemId, b)
  const v = attempts.attemptView(p.id, p.pattern)
  const ladder = [...p.socratic, p.hints[1], p.hints[2]]
  const seen = ladder.slice(0, v.steps).map((h, i) => `${i + 1}. ${h}`).join('\n') || '(nenhuma)'
  const pa = v.planAnswers
  const plan = pa
    ? `recebe: ${PLAN_INPUT[pa.input as keyof typeof PLAN_INPUT] ?? pa.input}\npedem: ${PLAN_ASK[pa.ask as keyof typeof PLAN_ASK] ?? pa.ask}\ncomplexidade-alvo: ${pa.complexity}\npadrão escolhido: ${pa.pattern}\nBig O: ${pa.bigO ?? ''}`
    : '(não fez o roteiro)'
  const key = p.plan ? `entrada: ${p.plan.input.accept.join('/')}; pedido: ${p.plan.ask.accept.join('/')}; complexidade: ${p.plan.complexity.accept.join('/')}; padrões aceitos: ${p.plan.pattern.accept.join('/')}` : ''
  const r = await call('hint', `${text}\n\n## Plano dele (roteiro de 3 perguntas)\n${plan}\n\n## Gabarito do roteiro (NÃO revele)\n${key}\n\n## Degraus de dica que ele já abriu\n${seen}`, b)
  if (r.ok) {
    attempts.claudeHint(p.id)
    progress.saveFeedback('hint', b.problemId, r.model, r.text)
  }
  return c.json(r)
})

claudeApi.post('/code-feedback', async (c) => {
  const b: Body = await c.req.json()
  const { text } = problemContext(b.problemId, b)
  const r = await call('codeFeedback', text, b)
  if (r.ok) progress.saveFeedback('code', b.problemId, r.model, r.text)
  return c.json(r)
})

claudeApi.post('/interviewer', async (c) => {
  const b: Body = await c.req.json()
  const db = getDb()
  const ref = `problem:${b.problemId}`
  if (b.reset) db.prepare('DELETE FROM chats WHERE ref = ?').run(ref)
  let chat = db.prepare('SELECT session_id, messages FROM chats WHERE ref = ?').get(ref) as { session_id: string; messages: string } | undefined
  const resume = !!chat
  if (!chat) {
    chat = { session_id: randomUUID(), messages: '[]' }
    db.prepare('INSERT INTO chats(ref, session_id, messages) VALUES (?, ?, ?)').run(ref, chat.session_id, '[]')
  }
  const msgs = JSON.parse(chat.messages) as { role: string; text: string }[]
  let prompt = b.message as string
  if (!resume) {
    const { text } = problemContext(b.problemId, b)
    prompt = `${text}\n\n---\nComece a entrevista: apresente-se brevemente e apresente o problema.${b.message ? `\n\nPrimeira fala do candidato: ${b.message}` : ''}`
  } else {
    prompt = `[Código atual do candidato]\n\`\`\`\n${(b.code ?? '').slice(0, 6000)}\n\`\`\`\n\n[Candidato diz]: ${b.message}`
  }
  const r = await call('interviewer', prompt, b, { session: { id: chat.session_id, resume } })
  if (r.ok) {
    if (b.message) msgs.push({ role: 'me', text: b.message })
    msgs.push({ role: 'claude', text: r.text })
    db.prepare('UPDATE chats SET messages = ? WHERE ref = ?').run(JSON.stringify(msgs), ref)
  } else if (!resume) {
    db.prepare('DELETE FROM chats WHERE ref = ?').run(ref)
  }
  return c.json({ ...r, messages: msgs })
})

claudeApi.get('/interviewer/:problemId', (c) => {
  const row = getDb().prepare('SELECT messages FROM chats WHERE ref = ?').get(`problem:${c.req.param('problemId')}`) as { messages: string } | undefined
  return c.json({ messages: row ? JSON.parse(row.messages) : [] })
})

claudeApi.delete('/interviewer/:problemId', (c) => {
  getDb().prepare('DELETE FROM chats WHERE ref = ?').run(`problem:${c.req.param('problemId')}`)
  return c.json({ ok: true })
})

claudeApi.post('/design-review', async (c) => {
  const b: Body = await c.req.json()
  const ch = loadSystemDesign().find((x) => x.id === b.id)
  if (!ch) return c.json({ ok: false, text: 'desafio não encontrado' }, 404)
  const dir = join(DATA, 'designs')
  mkdirSync(dir, { recursive: true })
  let png = ''
  if (typeof b.png === 'string' && b.png.startsWith('data:image/png;base64,')) {
    png = join(dir, `${ch.id}.png`)
    writeFileSync(png, Buffer.from(b.png.split(',')[1], 'base64'))
  }
  const steps = b.steps ?? {}
  const prompt = `# ${ch.title} (${ch.track})\n\n${ch.prompt}\n\n## Pontos-chave esperados (não mostre esta lista literalmente)\n${ch.keyPoints.map((k) => `- ${k}`).join('\n')}\n\n## Resposta dele\n${['requirements', 'estimates', 'api', 'data', 'diagram', 'bottlenecks'].map((k) => `### ${k}\n${steps[k] || '(vazio)'}`).join('\n\n')}\n\n${png ? `## Diagrama\nImagem do quadro dele: ${png}\nLeia essa imagem com a ferramenta Read antes de avaliar.` : '## Diagrama\n(sem desenho)'}\n\nTempo usado: ${b.elapsed ?? '?'}`
  const r = await call('designReview', prompt, b, png ? { tools: ['Read'], addDirs: [dir] } : {})
  if (r.ok) {
    progress.saveFeedback('design', ch.id, r.model, r.text)
    ;(r as any).xp = progress.awardOnce('system_design', ch.id, XP.systemDesign)
  }
  return c.json(r)
})

claudeApi.post('/behavioral', async (c) => {
  const b: Body = await c.req.json()
  const q = loadBehavioral().find((x) => x.id === b.id)
  if (!q) return c.json({ ok: false, text: 'pergunta não encontrada' }, 404)
  progress.saveAnswer('behavioral', q.id, b.answer ?? '', true)
  const prompt = `## Pergunta\n${q.question}\n\n## O que o entrevistador avalia\n${q.evaluates}\n\n## Experiência sugerida do currículo\n${q.resumeHook}\n\n## Resposta dele\n${b.answer}`
  const r = await call('behavioral', prompt, b)
  if (r.ok) {
    progress.saveFeedback('behavioral', q.id, r.model, r.text)
    ;(r as any).xp = progress.awardOnce('behavioral', q.id, XP.behavioral)
  }
  return c.json(r)
})

claudeApi.post('/challenge-review', async (c) => {
  const b: Body = await c.req.json()
  const ch = getChallenge(b.id)
  if (!ch) return c.json({ ok: false, text: 'desafio não encontrado' }, 404)
  const dir = challengeDir(ch.id)
  const files = [...(ch.files.ts ?? []), ...(ch.files.dart ?? [])]
  const prompt = `Desafio: ${ch.title}\nPasta: ${dir}\n\nArquivos para ler (caminhos relativos à pasta):\n- README.md\n${files.map((f) => `- ${f}`).join('\n')}\n${allAnswersPaths(ch.id).map((f) => `- ${f}`).join('\n')}\n\nLinguagem que ele escolheu: ${b.lang ?? 'veja qual pasta tem implementação de verdade'}.\n${b.testOutput ? `\nSaída da suíte de testes:\n\`\`\`\n${String(b.testOutput).slice(-4000)}\n\`\`\`` : ''}\n\nResponda só com o conteúdo Markdown do review.`
  const r = await call('challengeReview', prompt, b, { tools: ['Read', 'Glob', 'Grep'], addDirs: [dir] })
  if (r.ok) {
    writeFileSync(join(dir, 'REVIEW.md'), r.text.trim() + '\n')
    ;(r as any).xp = progress.awardOnce('challenge', ch.id, XP.challenge)
  }
  return c.json(r)
})

claudeApi.post('/cancel/:jobId', (c) => c.json({ ok: cancelClaude(c.req.param('jobId')) }))

claudeApi.get('/feedback/:kind/:ref', (c) => c.json(progress.listFeedback(c.req.param('kind'), c.req.param('ref'))))

export const hasDesignPng = (id: string) => existsSync(join(DATA, 'designs', `${id}.png`))
