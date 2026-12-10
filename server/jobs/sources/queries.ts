// Termos de busca das fontes, tirados da configuração da pessoa (config/jobs.json → stackWeights e
// config/profile.json → homeCity), para cada um buscar a própria stack e a própria cidade.

export type Site = 'remotive' | 'rocketship' | 'catho' | 'solides' | 'infojobs' | 'arc'

/** Tecnologias com peso, das mais importantes para as menos (empate: ordem do arquivo). Dart some com Flutter. */
export function stackTerms(w: { stackWeights: Record<string, unknown> }, max = 5): string[] {
  const techs = Object.entries(w.stackWeights ?? {})
    .filter(([name, v]) => !name.startsWith('_') && typeof v === 'number' && v > 0)
    .map(([name, v], i) => ({ name, v: v as number, i }))
    .sort((a, b) => b.v - a.v || a.i - b.i)
    .map((t) => t.name)
  const names = techs.includes('Flutter') ? techs.filter((t) => t !== 'Dart') : techs
  return names.slice(0, max)
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** Para caminho de URL: "C#" → c-sharp, ".NET" → dotnet, "C++" → c-plus-plus, resto em kebab-case. */
export function slug(s: string): string {
  return fold(s)
    .replace(/^\.net$/, 'dotnet')
    .replace(/#/g, '-sharp')
    .replace(/\+/g, '-plus')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Nomes que o site escreve diferente do padrão (chave: nome em minúsculas). */
const SPECIAL: Partial<Record<Site, Record<string, string>>> = {
  catho: { node: 'node-js' },
  solides: { '.net': '.net' },
  infojobs: { '.net': 'desenvolvedor-.net' },
  arc: { react: 'reactjs', node: 'nodejs', '.net': 'c-sharp', 'c#': 'c-sharp', go: 'golang', vue: 'vuejs' },
}

export function siteTerms(site: Site, techs: string[]): string[] {
  const out = techs.map((t) => {
    const special = SPECIAL[site]?.[fold(t)]
    if (special) return special
    // as buscas de texto aceitam o nome como se escreve
    return site === 'remotive' || site === 'rocketship' ? fold(t) : slug(t)
  })
  return [...new Set(out.filter(Boolean))]
}

/** Busca de vagas de desenvolvimento na cidade da pessoa; os sites pedem a UF junto. */
export function cityPaths(hc: { name?: string; state?: string } | undefined): { catho: string; infojobs: string } | null {
  const city = slug(hc?.name ?? '')
  const uf = fold(hc?.state ?? '')
  if (!city || !/^[a-z]{2}$/.test(uf)) return null
  return { catho: `desenvolvedor/${city}-${uf}`, infojobs: `desenvolvedor-em-${city},-${uf}` }
}
