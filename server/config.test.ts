import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { APP_DIR } from './paths.ts'
import { loadProfile, loadWeights, homeCityMatcher, profilePromptVars, profile, weights, setConfigOverride, resetConfig } from './config.ts'
import { loadPrompt } from './claude.ts'

const EXAMPLES = join(APP_DIR, 'config')
function dirWithExamples() {
  const d = mkdtempSync(join(tmpdir(), 'jha-config-'))
  for (const n of ['profile', 'jobs']) copyFileSync(join(EXAMPLES, `${n}.example.json`), join(d, `${n}.example.json`))
  return d
}

afterEach(() => resetConfig())

describe('config loading', () => {
  it('falls back to the .example files when the user files are missing', () => {
    const d = dirWithExamples()
    const p = loadProfile(d)
    expect(p.source).toBe('example')
    expect(p.value.name).toBeTruthy()
    expect(p.value.homeCity.aliases.length).toBeGreaterThan(0)
    expect(p.value.searches.linkedin.length).toBeGreaterThan(0)
    const w = loadWeights(d)
    expect(w.source).toBe('example')
    expect(typeof w.value.onsiteOutsideHomeCity).toBe('number')
  })

  it('prefers the user files and fills missing keys from the example', () => {
    const d = dirWithExamples()
    writeFileSync(join(d, 'profile.json'), JSON.stringify({ name: 'Maria', homeCity: { name: 'Recife', aliases: ['recife'] } }))
    writeFileSync(join(d, 'jobs.json'), JSON.stringify({ base: 40, stackWeights: { Python: 20 } }))
    const p = loadProfile(d)
    expect(p.source).toBe('user')
    expect(p.value.name).toBe('Maria')
    expect(p.value.homeCity).toMatchObject({ name: 'Recife', aliases: ['recife'] })
    expect(p.value.homeCity.minMonthlyBrl).toBeGreaterThan(0) // default do exemplo
    expect(p.value.stackSummary).toBeTruthy() // default do exemplo
    const w = loadWeights(d)
    expect(w.value.base).toBe(40)
    expect(w.value.stackWeights).toEqual({ Python: 20 })
    expect(typeof w.value.relocation).toBe('number')
  })

  it('a broken user file fails loudly instead of silently using the example', () => {
    const d = dirWithExamples()
    writeFileSync(join(d, 'profile.json'), '{ not json')
    expect(() => loadProfile(d)).toThrow(/profile\.json/)
  })

  it('profile() and weights() can be overridden (tests) and reset', () => {
    setConfigOverride({ profile: { ...profile(), name: 'Teste' }, weights: { ...weights(), base: 1 } })
    expect(profile().name).toBe('Teste')
    expect(weights().base).toBe(1)
  })
})

describe('homeCityMatcher', () => {
  const m = homeCityMatcher({ name: 'Campinas', aliases: ['campinas', 'cps'], minMonthlyBrl: 5000 })
  it('matches aliases as whole words, ignoring case and accents', () => {
    expect(m('Campinas, SP')).toBe(true)
    expect(m('vaga em CPS - hibrido')).toBe(true)
    expect(m('Campinas-SP')).toBe(true)
    expect(m('Campinasville')).toBe(false)
    expect(m('São Paulo, SP')).toBe(false)
  })
  it('accented aliases still match folded text', () => {
    const sp = homeCityMatcher({ name: 'São Paulo', aliases: ['São Paulo'], minMonthlyBrl: 0 })
    expect(sp('Sao Paulo - SP')).toBe(true)
    expect(sp('SÃO PAULO')).toBe(true)
  })
  it('an empty home city never matches', () => {
    expect(homeCityMatcher({ name: '', aliases: [], minMonthlyBrl: 0 })('Campinas')).toBe(false)
  })
})

describe('prompts', () => {
  it('fills profile variables and never leaves a {{placeholder}} behind', () => {
    setConfigOverride({ profile: { ...profile(), name: 'Maria', stackSummary: 'dev Python', learningNotes: 'nota X', goal: 'meta Y', jobFocus: 'foco Z' } })
    expect(profilePromptVars().name).toBe('Maria')
    for (const name of ['_base', 'speaking', 'mockReport', 'studyLesson', 'studyPlan', 'studyReorg', 'jobPrep', 'linkedin', 'browserJobs']) {
      const s = loadPrompt(name, { site: 'S', notes: 'N', searches: 'Q' })
      expect(s, name).not.toMatch(/\{\{\w+\}\}/)
    }
    const base = loadPrompt('_base')
    expect(base).toContain('Maria')
    expect(base).toContain('dev Python')
    expect(loadPrompt('speaking')).toContain('nota X')
    expect(loadPrompt('linkedin', { searches: '' })).toContain('foco Z')
  })
})
