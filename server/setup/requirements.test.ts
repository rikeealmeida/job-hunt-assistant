import { describe, it, expect } from 'vitest'
import { checkRequirements, type Exec } from './requirements.ts'

const exec = (answers: Record<string, { ok: boolean; stdout?: string }>): Exec => async (cmd, args) =>
  answers[[cmd, ...args].join(' ')] ?? { ok: false, stdout: '' }

describe('checkRequirements: o que a pessoa precisa antes de usar a IA', () => {
  it('Claude Code instalado e logado', async () => {
    const r = await checkRequirements(exec({
      'claude --version': { ok: true, stdout: '2.1.340 (Claude Code)\n' },
      'claude auth status': { ok: true, stdout: '{"loggedIn": true, "authMethod": "claude.ai"}' },
    }), () => '/Applications/Google Chrome.app')
    expect(r.claude).toEqual({ installed: true, version: '2.1.340', loggedIn: true })
    expect(r.chrome).toEqual({ found: true })
  })
  it('instalado, mas sem login', async () => {
    const r = await checkRequirements(exec({
      'claude --version': { ok: true, stdout: '2.1.340 (Claude Code)' },
      'claude auth status': { ok: true, stdout: '{"loggedIn": false}' },
    }), () => null)
    expect(r.claude).toEqual({ installed: true, version: '2.1.340', loggedIn: false })
    expect(r.chrome).toEqual({ found: false })
  })
  it('versão antiga sem "auth status": login desconhecido, não falso', async () => {
    const r = await checkRequirements(exec({ 'claude --version': { ok: true, stdout: '1.0.0 (Claude Code)' } }), () => null)
    expect(r.claude).toEqual({ installed: true, version: '1.0.0', loggedIn: null })
  })
  it('sem o Claude Code', async () => {
    const r = await checkRequirements(exec({}), () => null)
    expect(r.claude).toEqual({ installed: false, version: null, loggedIn: null })
  })
})
