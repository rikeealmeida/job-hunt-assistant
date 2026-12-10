import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setupRoutes } from './routes.ts'

const make = (suggest = vi.fn()) => {
  const root = mkdtempSync(join(tmpdir(), 'jha-setup-routes-'))
  const dirs = { configDir: join(root, 'config'), dataDir: join(root, 'data') }
  const onSaved = vi.fn(() => 12)
  return { app: setupRoutes({ ...dirs, onSaved, suggest }), dirs, onSaved, suggest }
}
const post = (app: any, path: string, body: unknown) => app.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })

describe('setup routes', () => {
  it('GET /status says the app is not configured yet', async () => {
    const { app } = make()
    expect(await (await app.request('/status')).json()).toMatchObject({ configured: false })
  })

  it('GET /requirements reports Claude Code and Chrome', async () => {
    const root = mkdtempSync(join(tmpdir(), 'jha-setup-req-'))
    const requirements = vi.fn(async () => ({ claude: { installed: true, version: '2.1.0', loggedIn: false }, chrome: { found: true } }))
    const app = setupRoutes({ configDir: join(root, 'c'), dataDir: join(root, 'd'), onSaved: () => 0, suggest: vi.fn(), requirements })
    expect(await (await app.request('/requirements')).json()).toEqual({ claude: { installed: true, version: '2.1.0', loggedIn: false }, chrome: { found: true } })
  })

  it('POST /save validates, writes the files and rescores the jobs', async () => {
    const { app, dirs, onSaved } = make()
    const r = await post(app, '/save', {
      profile: { name: 'Maria', homeCity: { name: 'Recife' } },
      weights: { stackWeights: { Python: 50 } },
      resumeMarkdown: '# Maria\n\n## Experience',
    })
    const j = await r.json()
    expect(j).toMatchObject({ ok: true, rescored: 12 })
    expect(onSaved).toHaveBeenCalledOnce()
    const saved = JSON.parse(readFileSync(join(dirs.configDir, 'profile.json'), 'utf8'))
    expect(saved.name).toBe('Maria')
    expect(saved.homeCity.aliases).toEqual(['recife'])
    expect(JSON.parse(readFileSync(join(dirs.configDir, 'jobs.json'), 'utf8')).stackWeights).toEqual({ Python: 15 })
    expect(readFileSync(join(dirs.dataDir, 'resume.md'), 'utf8')).toMatch(/^# Maria/)
    expect(await (await app.request('/status')).json()).toMatchObject({ configured: true })
  })

  it('POST /suggest needs a résumé', async () => {
    const { app, suggest } = make()
    const r = await post(app, '/suggest', { wishes: 'remoto' })
    expect(r.status).toBe(400)
    expect(suggest).not.toHaveBeenCalled()
  })

  it('POST /suggest stores an uploaded PDF and lets Claude read it', async () => {
    const suggest = vi.fn(async () => ({ ok: true, model: 'sonnet', text: '```json\n{"profile":{"name":"Ana"}}\n```' }))
    const { app, dirs } = make(suggest)
    const pdf = Buffer.from('%PDF-1.4 fake').toString('base64')
    const j = await (await post(app, '/suggest', { pdfBase64: pdf, city: 'Recife' })).json()
    expect(j).toMatchObject({ ok: true, profile: { name: 'Ana' } })
    const file = join(dirs.dataDir, 'setup', 'curriculo.pdf')
    expect(existsSync(file)).toBe(true)
    const [prompt, , extra] = suggest.mock.calls[0] as any[]
    expect(prompt).toContain(file)
    expect(extra).toEqual({ tools: ['Read'], addDirs: [join(dirs.dataDir, 'setup')] })
  })

  it('POST /suggest asks once more when the reply has no JSON, then gives up', async () => {
    const bad = vi.fn(async () => ({ ok: true, model: 'sonnet', text: 'desculpe' }))
    expect(await (await post(make(bad).app, '/suggest', { resumeText: 'Ana, dev' })).json()).toMatchObject({ ok: false })
    expect(bad).toHaveBeenCalledTimes(2)
    const flaky = vi.fn()
      .mockResolvedValueOnce({ ok: true, model: 'sonnet', text: 'ops' })
      .mockResolvedValueOnce({ ok: true, model: 'sonnet', text: '{"profile":{"name":"Bia"}}' })
    expect(await (await post(make(flaky).app, '/suggest', { resumeText: 'Bia, dev' })).json()).toMatchObject({ ok: true, profile: { name: 'Bia' } })
  })
})
