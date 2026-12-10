import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { saveSetup, setupStatus } from './store.ts'

const dirs = () => {
  const root = mkdtempSync(join(tmpdir(), 'jha-setup-'))
  return { config: join(root, 'config'), data: join(root, 'data') }
}

const profile = { name: 'Maria', stackSummary: 's', goal: 'g', learningNotes: 'l', jobFocus: 'f', homeCity: { name: '', aliases: [], minMonthlyBrl: 0 }, searches: { linkedin: [], indeed: [], google: [], glassdoor: [], custom: [] } }
const weights = { stackWeights: { Python: 10 }, extraStack: { Python: '\\bpython\\b' }, relevantTechPattern: 'python', relevantDescPattern: 'python', otherStackPattern: 'java', junior: 0, mid: 0, senior: 0, staff: 0, management: 0 }

describe('setupStatus', () => {
  it('reports what is missing', () => {
    const d = dirs()
    expect(setupStatus(d.config, d.data)).toEqual({ profile: false, jobs: false, resume: false, configured: false })
  })
})

describe('saveSetup', () => {
  it('writes profile.json, jobs.json and resume.md', () => {
    const d = dirs()
    const files = saveSetup(d.config, d.data, { profile, weights, resumeMarkdown: '# Maria\n' })
    expect(files.sort()).toEqual(['config/jobs.json', 'config/profile.json', 'data/resume.md'])
    expect(JSON.parse(readFileSync(join(d.config, 'profile.json'), 'utf8')).name).toBe('Maria')
    expect(readFileSync(join(d.data, 'resume.md'), 'utf8')).toBe('# Maria\n')
    expect(setupStatus(d.config, d.data)).toEqual({ profile: true, jobs: true, resume: true, configured: true })
  })

  it('keeps the other tunables already in jobs.json and only replaces the suggested keys', () => {
    const d = dirs()
    saveSetup(d.config, d.data, { profile, weights, resumeMarkdown: null })
    const j = JSON.parse(readFileSync(join(d.config, 'jobs.json'), 'utf8'))
    j.alertMin = 77
    writeFileSync(join(d.config, 'jobs.json'), JSON.stringify(j))
    saveSetup(d.config, d.data, { profile, weights: { ...weights, stackWeights: { Go: 9 } }, resumeMarkdown: null })
    const after = JSON.parse(readFileSync(join(d.config, 'jobs.json'), 'utf8'))
    expect(after.alertMin).toBe(77)
    expect(after.stackWeights).toEqual({ Go: 9 })
  })

  it('backs up the previous files before overwriting them', () => {
    const d = dirs()
    saveSetup(d.config, d.data, { profile, weights, resumeMarkdown: '# Old\n' })
    saveSetup(d.config, d.data, { profile: { ...profile, name: 'Nova' }, weights, resumeMarkdown: '# New\n' }, new Date('2026-12-10T10:20:30'))
    const backups = readdirSync(join(d.config, 'backup'))
    expect(backups).toContain('profile-20261210-102030.json')
    expect(backups).toContain('jobs-20261210-102030.json')
    expect(backups).toContain('resume-20261210-102030.md')
    expect(JSON.parse(readFileSync(join(d.config, 'backup', 'profile-20261210-102030.json'), 'utf8')).name).toBe('Maria')
  })

  it('does not touch resume.md when no résumé is given', () => {
    const d = dirs()
    saveSetup(d.config, d.data, { profile, weights, resumeMarkdown: null })
    expect(existsSync(join(d.data, 'resume.md'))).toBe(false)
  })
})
