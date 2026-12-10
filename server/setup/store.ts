// Grava a configuração revisada: config/profile.json, config/jobs.json e data/resume.md,
// guardando antes uma cópia dos arquivos anteriores em config/backup/.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Profile } from '../config.ts'
import type { SetupWeights } from './suggest.ts'

export function setupStatus(configDir: string, dataDir: string) {
  const profile = existsSync(join(configDir, 'profile.json'))
  const jobs = existsSync(join(configDir, 'jobs.json'))
  const resume = existsSync(join(dataDir, 'resume.md'))
  return { profile, jobs, resume, configured: profile && resume }
}

const stamp = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

export function saveSetup(
  configDir: string,
  dataDir: string,
  s: { profile: Profile; weights: SetupWeights; resumeMarkdown: string | null },
  now = new Date(),
): string[] {
  mkdirSync(configDir, { recursive: true })
  const backupDir = join(configDir, 'backup')
  const backup = (file: string, name: string) => {
    if (!existsSync(file)) return
    mkdirSync(backupDir, { recursive: true })
    copyFileSync(file, join(backupDir, name))
  }
  const t = stamp(now)
  const profileFile = join(configDir, 'profile.json')
  const jobsFile = join(configDir, 'jobs.json')
  const resumeFile = join(dataDir, 'resume.md')

  let currentJobs: Record<string, unknown> = {}
  if (existsSync(jobsFile)) {
    try {
      currentJobs = JSON.parse(readFileSync(jobsFile, 'utf8'))
    } catch { /* arquivo quebrado: o backup guarda, e ele é reescrito */ }
  }
  backup(profileFile, `profile-${t}.json`)
  backup(jobsFile, `jobs-${t}.json`)
  writeFileSync(profileFile, JSON.stringify(s.profile, null, 2) + '\n')
  writeFileSync(jobsFile, JSON.stringify({ ...currentJobs, ...s.weights }, null, 2) + '\n')
  const files = ['config/profile.json', 'config/jobs.json']
  if (s.resumeMarkdown) {
    backup(resumeFile, `resume-${t}.md`)
    mkdirSync(dataDir, { recursive: true })
    writeFileSync(resumeFile, s.resumeMarkdown)
    files.push('data/resume.md')
  }
  return files
}
