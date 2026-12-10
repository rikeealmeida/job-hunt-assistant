// Markdown → HTML para textos do Claude. O Claude lê descrições de vagas de terceiros, então um texto com
// instruções escondidas pode fazê-lo devolver HTML ou links perigosos: aqui HTML bruto vira texto e links e
// imagens só aceitam http(s), mailto ou caminho relativo.
import { Marked } from 'marked'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Endereço seguro para href/src, ou null. */
export function safeUrl(url: string, kind: 'link' | 'image' = 'link'): string | null {
  const u = url.trim()
  if (/^(https?:)?\/\//i.test(u) || /^[/#?.]/.test(u)) return u
  if (kind === 'link' && /^mailto:/i.test(u)) return u
  // sem esquema (ex.: "docs/x.md") é relativo; qualquer outro esquema (javascript:, data:, vbscript:...) sai
  return /^[a-z][a-z0-9+.-]*:/i.test(u) ? null : u
}

const md = new Marked({ gfm: true, breaks: false })
md.use({
  renderer: {
    html({ text }) { return esc(text) },
    link({ href, title, tokens }) {
      const inner = this.parser.parseInline(tokens)
      const url = safeUrl(href)
      if (!url) return inner
      const t = title ? ` title="${esc(title)}"` : ''
      const external = /^(https?:)?\/\//i.test(url) ? ' target="_blank" rel="noopener noreferrer"' : ''
      return `<a href="${esc(url)}"${t}${external}>${inner}</a>`
    },
    image({ href, title, text }) {
      const url = safeUrl(href, 'image')
      if (!url) return esc(text)
      return `<img src="${esc(url)}" alt="${esc(text)}"${title ? ` title="${esc(title)}"` : ''}>`
    },
  },
})

export function renderMarkdown(text: string): string {
  return md.parse(text ?? '', { async: false }) as string
}
