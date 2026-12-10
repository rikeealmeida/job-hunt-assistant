import { describe, it, expect } from 'vitest'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { splitResume, parsePrep, jobDirName, resumeHtml, letterHtml, htmlToPdf, chromePath } from './prep.ts'

const RESUME = `# Ana Dev\n\n**Mobile Developer**\n\nCidade | (000) 555-0100 | ana@example.com\n\n## Summary\n\nDev mobile.\n\n## Experience\n\n### Dev – Acme\n- Built apps.\n`

describe('preparo por vaga', () => {
  it('separa o cabeçalho (com contato) do corpo enviado ao Claude', () => {
    const r = splitResume(RESUME)
    expect(r.header).toContain('ana@example.com')
    expect(r.body.startsWith('## Summary')).toBe(true)
    expect(r.body).not.toContain('ana@example.com')
    expect(r.name).toBe('Ana Dev')
  })

  it('lê as seções da resposta do Claude', () => {
    const p = parsePrep('lixo antes\n===PLANO===\n## Plano\n- a\n===CURRICULO===\n## Summary\nx\n===CARTA===\nDear team,\nhi\n===OBSERVACOES===\n- falta Kotlin\n')
    expect(p.plan).toBe('## Plano\n- a')
    expect(p.resume).toBe('## Summary\nx')
    expect(p.letter).toBe('Dear team,\nhi')
    expect(p.notes).toBe('- falta Kotlin')
    expect(parsePrep('sem marcadores').plan).toBe('sem marcadores')
  })

  it('nome de pasta seguro e estável para a vaga', () => {
    const a = jobDirName('acme corp|senior react native / mobile')
    expect(a).toMatch(/^[a-z0-9-]+$/)
    expect(a).toBe(jobDirName('acme corp|senior react native / mobile'))
    expect(a).not.toBe(jobDirName('acme corp|senior flutter'))
    expect(jobDirName('../../etc|x')).not.toContain('.')
  })

  it('HTML do currículo e da carta escapa o que vem de fora e mantém o contato', () => {
    const { header } = splitResume(RESUME)
    const h = resumeHtml(header, '## Summary\n\n<script>alert(1)</script> Dev')
    expect(h).toContain('ana@example.com')
    expect(h).not.toContain('<script>')
    const l = letterHtml(header, 'Dear team,\n\nI am <b>excited</b>.', 'Acme', '4 December 2026')
    expect(l).toContain('Acme')
    expect(l).not.toContain('<b>excited</b>')
  })

  it.skipIf(!chromePath())('gera PDF com o Chrome headless', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'prep-'))
    const out = join(dir, 'x.pdf')
    await htmlToPdf(resumeHtml(splitResume(RESUME).header, '## Summary\n\nDev mobile.'), out)
    expect(existsSync(out)).toBe(true)
    expect(readFileSync(out).subarray(0, 4).toString()).toBe('%PDF')
  }, 40000)
})

describe('layout do currículo', () => {
  it('cargo e datas na mesma linha', () => {
    const h = resumeHtml('# A', '## Experience\n\n### Dev – Acme\n*Jan 2023 – Present | Remote*\n\n- Built apps.\n\n## Education\n\n**BSc – Uni**\n*2016 – 2020*\n')
    expect(h).toContain('<div class="role"><h3>Dev – Acme</h3><span>Jan 2023 – Present | Remote</span></div>')
    expect(h).toContain('<div class="role"><h3>BSc – Uni</h3><span>2016 – 2020</span></div>')
  })
})
