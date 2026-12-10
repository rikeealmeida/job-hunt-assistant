import { describe, expect, it } from 'vitest'
import { buildSuggestPrompt, extractJson, normalizeSetup, stackRegex } from './suggest.ts'
import { loadProfile, loadWeights } from '../config.ts'
import { join } from 'node:path'
import { APP_DIR } from '../paths.ts'

const EX = join(APP_DIR, 'config')
const base = () => ({ profile: loadProfile(EX).value, weights: loadWeights(EX).value })

const good = {
  profile: {
    name: 'Maria Souza',
    stackSummary: 'uma dev backend com ~6 anos (Python e Django, PostgreSQL; um pouco de React)',
    goal: 'vagas Sênior remotas em empresas internacionais',
    learningNotes: 'Pouca prática de system design em entrevistas.',
    jobFocus: 'foco em Python/Django backend; nível sênior',
    homeCity: { name: 'Recife', aliases: ['recife', 'Recife - PE'], minMonthlyBrl: 9000 },
    searches: {
      linkedin: [{ query: 'senior Python Django developer', place: 'Brazil', days: 7, remote: true }],
      indeed: [{ label: 'Brasil · Python', country: 'br', q: 'desenvolvedor python', l: 'Remoto', days: 7 }],
      google: [{ label: 'Python remoto', q: 'vagas python django remoto' }],
      glassdoor: [{ label: 'Python', keyword: 'desenvolvedor python', days: 7 }],
    },
  },
  weights: {
    stackWeights: { Python: 12, Django: 10, PostgreSQL: 5, React: 3 },
    extraStack: { Python: '\\bpython\\b', Django: '\\bdjango\\b' },
    relevantTechPattern: '(python|django|backend|postgres)',
    relevantDescPattern: '(python|django)',
    otherStackPattern: '(\\bjava\\b|\\bphp\\b|ruby)',
    junior: -20, mid: 0, senior: 10, staff: -5, management: -25,
  },
  resumeMarkdown: '# Maria Souza\nBackend developer\n\n## Experience\n### Dev – ACME\n*2020 – Present*',
}

describe('extractJson', () => {
  it('reads plain JSON and JSON inside a fenced block with prose around it', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 })
    expect(extractJson('Aqui está:\n```json\n{"a":2}\n```\nPronto.')).toEqual({ a: 2 })
    expect(extractJson('texto {"a":3} fim')).toEqual({ a: 3 })
  })
  it('returns null when there is no JSON', () => {
    expect(extractJson('sem json aqui')).toBeNull()
  })
})

describe('stackRegex', () => {
  it('matches the technology as a whole word, including names with symbols', () => {
    expect(new RegExp(stackRegex('Python')).test('we use python daily')).toBe(true)
    expect(new RegExp(stackRegex('Python')).test('pythonic')).toBe(false)
    expect(new RegExp(stackRegex('C++')).test('modern c++ and rust')).toBe(true)
    expect(new RegExp(stackRegex('Go')).test('go, kubernetes')).toBe(true)
    expect(new RegExp(stackRegex('Go')).test('google')).toBe(false)
  })
})

describe('normalizeSetup', () => {
  it('keeps a valid suggestion and fills the stack detector for technologies that are not built in', () => {
    const r = normalizeSetup(good, base())
    expect(r.profile.name).toBe('Maria Souza')
    expect(r.profile.homeCity).toEqual({ name: 'Recife', aliases: ['recife', 'Recife - PE'], minMonthlyBrl: 9000 })
    expect(r.weights.stackWeights).toEqual({ Python: 12, Django: 10, PostgreSQL: 5, React: 3 })
    // PostgreSQL não é embutido nem veio regex: o app gera um
    expect(new RegExp(r.weights.extraStack.PostgreSQL).test('postgresql 15')).toBe(true)
    // React é embutido: não precisa de regex extra
    expect(r.weights.extraStack.React).toBeUndefined()
    expect(r.weights.senior).toBe(10)
    expect(r.resumeMarkdown).toMatch(/^# Maria Souza/)
    expect(r.warnings).toEqual([])
  })

  it('falls back to the current values for missing or wrongly typed fields', () => {
    const b = base()
    const r = normalizeSetup({ profile: { name: 42, goal: '  ' }, weights: { senior: 'muito' } }, b)
    expect(r.profile.name).toBe(b.profile.name)
    expect(r.profile.goal).toBe(b.profile.goal)
    expect(r.weights.senior).toBe(b.weights.senior)
    expect(r.weights.stackWeights).toEqual(Object.fromEntries(Object.entries(b.weights.stackWeights).filter(([k]) => k !== '_comment')))
    expect(r.resumeMarkdown).toBeNull()
  })

  it('clamps weights and drops invalid stack entries', () => {
    const r = normalizeSetup({ weights: { stackWeights: { Rust: 99, Elm: -4, '': 5, Zig: 'x' }, senior: -500, mid: 200 } }, base())
    expect(r.weights.stackWeights).toEqual({ Rust: 15, Elm: 0 })
    expect(r.weights.senior).toBe(-60)
    expect(r.weights.mid).toBe(30)
  })

  it('rejects patterns that do not compile and warns about it', () => {
    const b = base()
    const r = normalizeSetup({ weights: { relevantTechPattern: '(python', extraStack: { Python: '[' }, stackWeights: { Python: 8 } } }, b)
    expect(r.weights.relevantTechPattern).toBe(b.weights.relevantTechPattern)
    expect(new RegExp(r.weights.extraStack.Python).test('python')).toBe(true)
    expect(r.warnings.join(' ')).toMatch(/relevantTechPattern/)
  })

  it('removes your own technologies from the "other stack" pattern', () => {
    const r = normalizeSetup({ weights: { stackWeights: { Python: 10, Go: 6 }, otherStackPattern: '(\\bjava\\b|python|\\bgo\\b|ruby)' } }, base())
    const other = new RegExp(r.weights.otherStackPattern)
    expect(other.test('java developer')).toBe(true)
    expect(other.test('ruby')).toBe(true)
    expect(other.test('python developer')).toBe(false)
    expect(other.test('go developer')).toBe(false)
  })

  it('sanitises home city and searches', () => {
    const r = normalizeSetup({ profile: {
      homeCity: { name: 'Belo Horizonte', minMonthlyBrl: -10 },
      searches: { linkedin: [{ query: 'x', place: 'Brazil', days: 400 }, { nope: true }], google: 'bad' },
    } }, base())
    expect(r.profile.homeCity).toEqual({ name: 'Belo Horizonte', aliases: ['belo horizonte'], minMonthlyBrl: 0 })
    expect(r.profile.searches.linkedin).toEqual([{ query: 'x', place: 'Brazil', days: 30 }])
    expect(r.profile.searches.google).toEqual([])
  })

  it('keeps the home city state (UF) only as two letters, upper-cased', () => {
    const uf = (state: unknown, name = 'Recife') => normalizeSetup({ profile: { homeCity: { name, state } } }, base()).profile.homeCity.state
    expect(uf(' pe ')).toBe('PE')
    expect(uf('Pernambuco')).toBeUndefined()
    expect(uf(undefined)).toBeUndefined()
    expect(uf('PE', '')).toBeUndefined()
  })

  it('keeps extra sites only with an http(s) search address', () => {
    const r = normalizeSetup({ profile: { searches: { custom: [
      { name: ' Gupy ', url: 'https://portal.gupy.io/job-search/term=python' },
      { name: 'Bad', url: 'javascript:alert(1)' },
      { name: 'Ftp', url: 'ftp://x.com/jobs' },
      { url: 'https://programathor.com.br/jobs-python' },
      { name: 'No url' },
    ] } } }, base())
    expect(r.profile.searches.custom).toEqual([
      { name: 'Gupy', url: 'https://portal.gupy.io/job-search/term=python' },
      { name: 'programathor.com.br', url: 'https://programathor.com.br/jobs-python' },
    ])
  })

  it('keeps the current extra sites when the suggestion does not mention them', () => {
    const b = base()
    b.profile.searches.custom = [{ name: 'Gupy', url: 'https://portal.gupy.io/x' }]
    expect(normalizeSetup({ profile: { searches: { linkedin: [] } } }, b).profile.searches.custom).toEqual([{ name: 'Gupy', url: 'https://portal.gupy.io/x' }])
  })

  it('accepts an empty home city to turn the feature off', () => {
    const r = normalizeSetup({ profile: { homeCity: { name: '', aliases: [] } } }, base())
    expect(r.profile.homeCity.name).toBe('')
    expect(r.profile.homeCity.aliases).toEqual([])
  })

  it('ignores a résumé that does not start with a "# Name" header', () => {
    expect(normalizeSetup({ resumeMarkdown: 'just text' }, base()).resumeMarkdown).toBeNull()
  })
})

describe('buildSuggestPrompt', () => {
  it('includes the pasted résumé, the wishes and the city', () => {
    const p = buildSuggestPrompt({ resumeText: 'Maria – Python dev', wishes: 'remoto em USD', city: 'Recife' })
    expect(p).toContain('Maria – Python dev')
    expect(p).toContain('remoto em USD')
    expect(p).toContain('Recife')
  })
  it('points to the uploaded PDF when there is no pasted text', () => {
    const p = buildSuggestPrompt({ resumeFile: '/tmp/x/curriculo.pdf' })
    expect(p).toContain('/tmp/x/curriculo.pdf')
    expect(p).toMatch(/Read/)
  })
})
