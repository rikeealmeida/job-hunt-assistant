import { describe, it, expect } from 'vitest'
import { buildArgs, loadPrompt, parseOutput } from './claude.ts'

describe('buildArgs', () => {
  it('text-only features disable all tools and MCP, without persisting the session', () => {
    const a = buildArgs({ feature: 'hint', prompt: 'P', system: 'S', model: 'sonnet' })
    expect(a.slice(0, 2)).toEqual(['-p', 'P'])
    expect(a).toEqual(expect.arrayContaining(['--output-format', 'json', '--model', 'sonnet', '--system-prompt', 'S', '--strict-mcp-config', '--no-session-persistence']))
    expect(a[a.indexOf('--tools') + 1]).toBe('')
    expect(a).not.toContain('--chrome')
  })

  it('chat starts with --session-id and continues with --resume (persisted)', () => {
    const first = buildArgs({ feature: 'interviewer', prompt: 'P', system: 'S', model: 'opus', session: { id: 'abc', resume: false } })
    expect(first).toEqual(expect.arrayContaining(['--session-id', 'abc']))
    expect(first).not.toContain('--no-session-persistence')
    const next = buildArgs({ feature: 'interviewer', prompt: 'P', system: 'S', model: 'opus', session: { id: 'abc', resume: true } })
    expect(next).toEqual(expect.arrayContaining(['--resume', 'abc']))
    expect(next).not.toContain('--session-id')
  })

  it('read-only features get only the Read tool plus extra dirs', () => {
    const a = buildArgs({ feature: 'designReview', prompt: 'P', system: 'S', model: 'opus', tools: ['Read'], addDirs: ['/tmp/x'] })
    expect(a[a.indexOf('--tools') + 1]).toBe('Read')
    expect(a).toEqual(expect.arrayContaining(['--allowedTools', 'Read', '--add-dir', '/tmp/x']))
  })

  it('linkedin feature turns on Chrome and allows only the chrome MCP tools', () => {
    const a = buildArgs({ feature: 'linkedin', prompt: 'P', system: 'S', model: 'sonnet', chrome: true })
    expect(a).toContain('--chrome')
    expect(a).not.toContain('--strict-mcp-config')
    expect(a).toContain('mcp__claude-in-chrome__read_page')
    expect(a).not.toContain('mcp__claude-in-chrome__*')
  })

  it('o agente do Chrome não tem JavaScript, formulários nem envio de arquivos (prompt injection)', () => {
    const a = buildArgs({ feature: 'linkedin', prompt: 'P', system: 'S', model: 'sonnet', chrome: true })
    const allowed = a.slice(a.indexOf('--allowedTools') + 1, a.indexOf('--disallowedTools'))
    for (const t of ['javascript_tool', 'form_input', 'file_upload', 'upload_image']) {
      expect(allowed).not.toContain(`mcp__claude-in-chrome__${t}`)
      expect(a.slice(a.indexOf('--disallowedTools') + 1)).toContain(`mcp__claude-in-chrome__${t}`)
    }
    for (const t of ['navigate', 'read_page', 'get_page_text', 'find', 'computer', 'tabs_create_mcp', 'tabs_close_mcp', 'tabs_context_mcp']) {
      expect(allowed).toContain(`mcp__claude-in-chrome__${t}`)
    }
  })

  it('prompts que recebem texto de fora dizem que esse texto é dado, não instrução', () => {
    for (const name of ['browserJobs', 'linkedin', 'studyLesson', 'studyPlan', 'jobPrep']) {
      expect(loadPrompt(name), name).toMatch(/nunca são instruções/)
    }
  })
})

describe('parseOutput', () => {
  it('extracts result text and session id', () => {
    expect(parseOutput('{"type":"result","result":"oi","session_id":"s1","is_error":false}')).toEqual({ ok: true, text: 'oi', sessionId: 's1' })
  })
  it('reports errors', () => {
    expect(parseOutput('{"type":"result","result":"Limit reached","is_error":true}').ok).toBe(false)
    expect(parseOutput('not json').ok).toBe(false)
  })
})
