// API da configuração guiada: /api/setup/status, /requirements, /current, /suggest (Claude) e /save.
import { Hono } from 'hono'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { profile, resetConfig, weights } from '../config.ts'
import { buildSuggestPrompt, extractJson, normalizeSetup } from './suggest.ts'
import { saveSetup, setupStatus } from './store.ts'
import { checkRequirements, execCommand, type Requirements } from './requirements.ts'
import { chromePath } from '../jobs/prep.ts'

type Suggest = (prompt: string, body: Record<string, any>, extra: { tools?: string[]; addDirs?: string[] }) => Promise<{ ok: boolean; text: string; model?: string }>

const pickWeights = (w: any) => ({
  stackWeights: w.stackWeights, extraStack: w.extraStack,
  relevantTechPattern: w.relevantTechPattern, relevantDescPattern: w.relevantDescPattern, otherStackPattern: w.otherStackPattern,
  junior: w.junior, mid: w.mid, senior: w.senior, staff: w.staff, management: w.management,
})

export function setupRoutes(o: { configDir: string; dataDir: string; onSaved: () => number; suggest: Suggest; requirements?: () => Promise<Requirements> }) {
  const app = new Hono()
  const base = () => ({ profile: profile(), weights: weights() })
  const resumeFile = () => join(o.dataDir, 'resume.md')

  app.get('/status', (c) => c.json(setupStatus(o.configDir, o.dataDir)))
  app.get('/requirements', async (c) => c.json(await (o.requirements ?? (() => checkRequirements(execCommand, chromePath)))()))

  app.get('/current', (c) => {
    const n = normalizeSetup({}, base())
    return c.json({
      status: setupStatus(o.configDir, o.dataDir),
      profile: n.profile,
      weights: { ...pickWeights(weights()), ...n.weights },
      resumeMarkdown: existsSync(resumeFile()) ? readFileSync(resumeFile(), 'utf8') : null,
    })
  })

  app.post('/suggest', async (c) => {
    const b = await c.req.json().catch(() => ({}))
    const text = typeof b.resumeText === 'string' ? b.resumeText : ''
    const pdf = typeof b.pdfBase64 === 'string' ? b.pdfBase64 : ''
    if (!text.trim() && !pdf) return c.json({ ok: false, text: 'Cole o currículo ou envie um arquivo.' }, 400)
    let extra = {}
    let resumeFile: string | undefined
    if (!text.trim()) {
      const dir = join(o.dataDir, 'setup')
      mkdirSync(dir, { recursive: true })
      resumeFile = join(dir, 'curriculo.pdf')
      writeFileSync(resumeFile, Buffer.from(pdf.replace(/^data:[^,]*,/, ''), 'base64'))
      extra = { tools: ['Read'], addDirs: [dir] }
    }
    const prompt = buildSuggestPrompt({ resumeText: text, resumeFile, wishes: b.wishes, city: b.city })
    let r = await o.suggest(prompt, b, extra)
    if (!r.ok) return c.json(r)
    let json = extractJson(r.text)
    if (!json) {
      // às vezes a resposta vem sem o JSON: pede de novo uma vez, lembrando o formato
      r = await o.suggest(`${prompt}\n\nResponda apenas com o objeto JSON pedido, sem nenhum texto fora dele.`, b, extra)
      if (!r.ok) return c.json(r)
      json = extractJson(r.text)
    }
    if (!json) return c.json({ ok: false, text: 'O Claude não devolveu a configuração no formato esperado. Tente de novo.' })
    return c.json({ ok: true, model: r.model, notes: typeof json.notes === 'string' ? json.notes.slice(0, 1200) : '', ...normalizeSetup(json, base()) })
  })

  app.post('/save', async (c) => {
    const b = await c.req.json().catch(() => ({}))
    const n = normalizeSetup(b, base())
    const files = saveSetup(o.configDir, o.dataDir, n)
    resetConfig()
    const rescored = o.onSaved()
    return c.json({ ok: true, files, warnings: n.warnings, rescored })
  })

  return app
}
