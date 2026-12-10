// Programa rural (Canadá): comunidades, vagas e "Atualizar listas" (Claude relê as páginas oficiais e mostra o que muda antes de gravar).
import { Hono } from 'hono'
import { writeFileSync } from 'node:fs'
import { call } from '../api-claude.ts'
import { kvGet, kvSet } from '../db.ts'
import { parseJsonBlock } from '../speech/service.ts'
import { RURAL_FILE, applyCommunity, diffCommunity, loadRural, needsRecheck, validateRural, type RuralCommunity } from './rural.ts'
import { listRural, rescoreAll } from './service.ts'

export const ruralApi = new Hono()

ruralApi.get('/', (c) => {
  const d = loadRural()
  return c.json({
    checkedAt: d.checkedAt, needsRecheck: needsRecheck(d),
    communities: d.communities.map(({ employers, ...x }) => ({ ...x, employersCount: employers.length, pending: !!kvGet(`rural.pending.${x.id}`) })),
  })
})

ruralApi.get('/jobs', (c) => c.json({ jobs: listRural() }))

ruralApi.post('/:id/check', async (c) => {
  const id = c.req.param('id')
  const b = await c.req.json().catch(() => ({}))
  const cur = loadRural().communities.find((x) => x.id === id)
  if (!cur) return c.json({ error: 'comunidade não encontrada' }, 404)
  const { employers, ...rest } = cur
  const prompt = `Hoje é ${new Date().toLocaleDateString('sv-SE')}.\n\n## JSON atual da comunidade (empregadores resumidos)\n\`\`\`json\n${JSON.stringify({ ...rest, employers: `${employers.length} nomes, ex.: ${employers.slice(0, 8).map((e) => e.name).join('; ')}` }, null, 1)}\n\`\`\``
  const r = await call('ruralUpdate', prompt, b, { tools: ['WebFetch', 'WebSearch'] })
  if (!r.ok) return c.json({ ok: false, text: r.text })
  let neu: RuralCommunity
  try { neu = { ...parseJsonBlock(r.text), id: cur.id, province: cur.province, checkedAt: cur.checkedAt } } catch { return c.json({ ok: false, text: 'Resposta do Claude sem JSON válido.' }) }
  if (neu.status === 'nao-confirmado') neu = { ...cur, status: cur.status, notes: neu.notes ?? cur.notes }
  const errs = validateRural({ checkedAt: cur.checkedAt, communities: [neu] })
  if (errs.length) return c.json({ ok: false, text: `Proposta inválida: ${errs.join('; ')}` })
  kvSet(`rural.pending.${id}`, JSON.stringify(neu))
  return c.json({ ok: true, diff: diffCommunity(cur, neu), notes: neu.notes ?? '', model: r.model })
})

ruralApi.post('/:id/apply', (c) => {
  const id = c.req.param('id')
  const raw = kvGet(`rural.pending.${id}`)
  if (!raw) return c.json({ error: 'nada pendente' }, 400)
  const d = applyCommunity(loadRural(), JSON.parse(raw), new Date().toLocaleDateString('sv-SE'))
  writeFileSync(RURAL_FILE, JSON.stringify(d, null, 1) + '\n')
  kvSet(`rural.pending.${id}`, '')
  rescoreAll(loadRural(true))
  return c.json({ ok: true })
})

ruralApi.post('/:id/discard', (c) => { kvSet(`rural.pending.${c.req.param('id')}`, ''); return c.json({ ok: true }) })
