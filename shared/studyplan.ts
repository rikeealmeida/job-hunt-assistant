// Para onde cada tarefa do plano de estudos leva (usado no servidor, na tela Hoje e na página do plano).
export const TASK_LABEL: Record<string, string> = {
  problem: 'Problema', pattern: 'Padrão', design: 'System Design', fundamental: 'Fundamento de SD', star: 'STAR falado',
  behavioral: 'STAR escrito', phrases: 'Frases', talk: 'Fala com tempo', recognition: 'Reconhecer', complexity: 'Big O',
  mock: 'Simulado', lesson: 'Mini-lição',
}

export function taskHref(t: { kind: string; ref: string; planId: number; taskId: number }): string {
  const r = encodeURIComponent(t.ref)
  switch (t.kind) {
    case 'problem': return `/problemas/${r}`
    case 'pattern': return `/padroes/${r}`
    case 'design': return `/system-design/${r}`
    case 'fundamental': return `/system-design/fundamentos/${r}`
    case 'star': return `/comportamental?aba=falar&q=${r}`
    case 'behavioral': return `/comportamental?aba=escrever&q=${r}`
    case 'phrases': return '/ingles?aba=frases'
    case 'talk': return '/ingles?aba=fala'
    case 'recognition': return '/reconhecer'
    case 'complexity': return '/reconhecer?modo=bigo'
    case 'mock': return '/simulado'
    case 'lesson': return `/planos/${t.planId}/licao/${t.taskId}`
    default: return `/planos/${t.planId}`
  }
}
