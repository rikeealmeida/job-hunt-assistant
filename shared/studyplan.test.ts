import { describe, it, expect } from 'vitest'
import { taskHref, TASK_LABEL } from './studyplan.ts'

describe('tarefa do plano → tela do app', () => {
  it('cada tipo abre a tela certa', () => {
    expect(taskHref({ kind: 'problem', ref: 'two-sum', planId: 1, taskId: 2 })).toBe('/problemas/two-sum')
    expect(taskHref({ kind: 'pattern', ref: 'graphs', planId: 1, taskId: 2 })).toBe('/padroes/graphs')
    expect(taskHref({ kind: 'design', ref: 'mobile-chat-app', planId: 1, taskId: 2 })).toBe('/system-design/mobile-chat-app')
    expect(taskHref({ kind: 'fundamental', ref: 'caching', planId: 1, taskId: 2 })).toBe('/system-design/fundamentos/caching')
    expect(taskHref({ kind: 'star', ref: 'conflict', planId: 1, taskId: 2 })).toBe('/comportamental?aba=falar&q=conflict')
    expect(taskHref({ kind: 'behavioral', ref: 'conflict', planId: 1, taskId: 2 })).toBe('/comportamental?aba=escrever&q=conflict')
    expect(taskHref({ kind: 'phrases', ref: 'clarify', planId: 1, taskId: 2 })).toBe('/ingles?aba=frases')
    expect(taskHref({ kind: 'talk', ref: '', planId: 1, taskId: 2 })).toBe('/ingles?aba=fala')
    expect(taskHref({ kind: 'recognition', ref: '', planId: 1, taskId: 2 })).toBe('/reconhecer')
    expect(taskHref({ kind: 'complexity', ref: '', planId: 1, taskId: 2 })).toBe('/reconhecer?modo=bigo')
    expect(taskHref({ kind: 'mock', ref: 'full', planId: 1, taskId: 2 })).toBe('/simulado')
    expect(taskHref({ kind: 'lesson', ref: 'GraphQL', planId: 7, taskId: 9 })).toBe('/planos/7/licao/9')
    expect(TASK_LABEL.lesson).toBeTruthy()
  })
})
