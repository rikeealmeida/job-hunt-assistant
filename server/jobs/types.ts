export interface RawJob {
  source: string
  sourceId: string
  title: string
  company: string
  location: string
  url: string
  description: string // texto puro (sem HTML)
  postedAt: string // ISO
  remoteHint?: boolean // a fonte só lista vagas remotas
  salaryText?: string
  tags?: string[]
}

export type WorkMode = 'remote' | 'hybrid' | 'onsite' | 'unknown'
export type Currency = 'USD' | 'EUR' | 'GBP' | 'CAD' | 'BRL'
export type Seniority = 'junior' | 'mid' | 'senior' | 'staff' | 'unknown'

export interface JobFeatures {
  job: RawJob
  workMode: WorkMode
  currency?: Currency
  monthlyUsd?: number
  monthlyBrl?: number
  relocation: boolean
  restricted: boolean
  seniority: Seniority
  stack: string[]
  benefits: boolean
  /** A vaga cita a cidade-base do perfil (config/profile.json → homeCity). */
  inHomeCity: boolean
  management: boolean
}

export interface Reason {
  label: string
  delta: number
}

export interface JobScore {
  score: number
  discard: boolean
  reasons: Reason[]
}
