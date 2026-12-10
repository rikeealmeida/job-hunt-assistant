// Resumo da semana (Leva 3): últimos 7 dias × 7 anteriores, ponto fraco e sugestão de foco (regras fixas).
import { getDb } from '../db.ts'
import { addDays } from './logic.ts'
import { loadPatterns } from '../content.ts'

interface Period {
  xp: number; activeDays: number; solved: number; mastered: number; planAcc: number | null; recognitionAcc: number | null
  speakMinutes: number; speakLatencyMs: number | null; applications: number
}

function median(xs: number[]): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2)
}

function period(from: string, to: string): Period {
  const db = getDb()
  const one = (sql: string, ...a: unknown[]) => db.prepare(sql).get(...(a as any[])) as any
  const ev = one('SELECT COALESCE(SUM(xp), 0) AS xp, COUNT(DISTINCT day) AS d FROM events WHERE day BETWEEN ? AND ?', from, to)
  const solved = one("SELECT COUNT(*) AS n FROM problem_state WHERE solved = 1 AND date(solved_at) BETWEEN ? AND ?", from, to).n
  const mastered = one("SELECT COUNT(*) AS n FROM problem_state WHERE mastered = 1 AND date(mastered_at) BETWEEN ? AND ?", from, to).n
  const plans = one('SELECT COUNT(*) AS n, COALESCE(SUM(correct), 0) AS c FROM plans WHERE date(ts) BETWEEN ? AND ?', from, to)
  const rec = one("SELECT COUNT(*) AS n, COALESCE(SUM(correct), 0) AS c FROM recognition_attempts WHERE date(ts) BETWEEN ? AND ?", from, to)
  const sp = db.prepare("SELECT latency_ms, speaking_ms FROM speech WHERE kind != 'phrase' AND words > 0 AND day BETWEEN ? AND ?").all(from, to) as { latency_ms: number | null; speaking_ms: number }[]
  const apps = one('SELECT COUNT(*) AS n FROM applications WHERE applied_at BETWEEN ? AND ?', from, to).n
  return {
    xp: ev.xp, activeDays: ev.d, solved, mastered,
    planAcc: plans.n ? Math.round((plans.c / plans.n) * 100) : null,
    recognitionAcc: rec.n ? Math.round((rec.c / rec.n) * 100) : null,
    speakMinutes: Math.round((sp.reduce((s, r) => s + r.speaking_ms, 0) / 60000) * 10) / 10,
    speakLatencyMs: median(sp.map((r) => r.latency_ms).filter((x): x is number => x !== null)),
    applications: apps,
  }
}

export function suggestFocus(x: { activeDays: number; speakMinutes: number; planAcc: number | null; recognitionAcc: number | null; weakest: string | null; followupsDue: number; mastered: number }): string {
  if (x.activeDays <= 2) return 'Constância primeiro: nos dias corridos use o botão "Só tenho 10 min". O que conta é não zerar a semana, que tal mirar 5 dias?'
  if (x.speakMinutes < 5) return 'Falar em voz alta ficou de fora. Esta semana, 5 minutos por dia em "Inglês falado": frases + 1 resposta com tempo.'
  if (x.planAcc !== null && x.planAcc < 50) return `O roteiro antes de codar está errando mais da metade. Antes de cada problema, responda as 3 perguntas com calma${x.weakest ? ` e treine reconhecimento com foco em ${x.weakest}` : ''}.`
  if (x.recognitionAcc !== null && x.recognitionAcc < 60) return `Reconhecer o padrão ainda trava. Faça 2 rodadas de Reconhecer por dia${x.weakest ? `, com foco em ${x.weakest}` : ''}.`
  if (x.followupsDue > 0) return `Você tem ${x.followupsDue} follow-up(s) de candidatura vencido(s). Mande uma mensagem curta para cada um.`
  if (x.mastered === 0) return 'Boa semana. Para subir de nível: refaça 2 problemas do zero sem dicas para ganhar o selo de dominado ★.'
  return `Boa semana! Próximo passo: um simulado completo${x.weakest ? ` e um problema de ${x.weakest}` : ''}.`
}

export function weeklySummary(day: string) {
  const from = addDays(day, -6)
  const now = period(from, day)
  const prev = period(addDays(day, -13), addDays(day, -7))
  // ponto fraco: padrão com pior acerto no reconhecimento nos últimos 14 dias (mín. 4 tentativas)
  const rows = getDb().prepare("SELECT pattern, COUNT(*) AS n, SUM(correct) AS c FROM recognition_attempts WHERE kind = 'pattern' AND date(ts) >= ? GROUP BY pattern HAVING n >= 4").all(addDays(day, -13)) as { pattern: string; n: number; c: number }[]
  const worst = rows.sort((a, b) => a.c / a.n - b.c / b.n)[0]
  const titles = Object.fromEntries(loadPatterns().map((p) => [p.id, p.title]))
  const weakest = worst ? { id: worst.pattern, title: titles[worst.pattern] ?? worst.pattern, acc: Math.round((worst.c / worst.n) * 100) } : null
  const followupsDue = (getDb().prepare('SELECT COUNT(*) AS n FROM applications WHERE next_followup IS NOT NULL AND next_followup <= ?').get(day) as { n: number }).n
  const focus = suggestFocus({ ...now, weakest: weakest?.title ?? null, followupsDue })
  return { range: { from, to: day }, now, prev, weakest, followupsDue, focus }
}
