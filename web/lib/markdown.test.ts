import { describe, it, expect } from 'vitest'
import { renderMarkdown } from './markdown.ts'

// O texto vem do Claude, que lê descrições de vagas de terceiros: HTML embutido não pode virar código na página.
describe('renderMarkdown', () => {
  it('formata o Markdown normal', () => {
    const html = renderMarkdown('# Título\n\n- **um** item\n\n`code` e [docs](https://react.dev/learn)')
    expect(html).toContain('<h1>Título</h1>')
    expect(html).toContain('<strong>um</strong>')
    expect(html).toContain('<code>code</code>')
    expect(html).toContain('<a href="https://react.dev/learn" target="_blank" rel="noopener noreferrer">docs</a>')
  })
  it('HTML embutido aparece como texto, nunca como elemento', () => {
    const html = renderMarkdown('Olá <img src=x onerror="fetch(\'/api/x\')"> e <script>alert(1)</script>\n\n<iframe src="https://evil"></iframe>')
    expect(html).not.toMatch(/<img|<script|<iframe/i)
    expect(html).toContain('&lt;img')
    expect(html).toContain('&lt;script&gt;')
  })
  it('links e imagens só com endereço http(s), mailto ou relativo', () => {
    const html = renderMarkdown('[a](javascript:alert(1)) [b](data:text/html,x) [c](vbscript:x) ![d](javascript:x) [e](mailto:a@b.c) [f](/vagas)')
    expect(html).not.toMatch(/href="(javascript|data|vbscript):/i)
    expect(html).not.toMatch(/src="javascript:/i)
    expect(html).toContain('href="mailto:a@b.c"')
    expect(html).toContain('href="/vagas"')
  })
  it('blocos de código continuam escapados', () => {
    expect(renderMarkdown('```html\n<b>x</b>\n```')).toContain('&lt;b&gt;x&lt;/b&gt;')
  })
})
