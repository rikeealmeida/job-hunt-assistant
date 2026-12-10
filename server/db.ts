import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DATA } from './paths.ts'

const SCHEMA = `
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  day TEXT NOT NULL DEFAULT (date('now','localtime')),
  kind TEXT NOT NULL, ref TEXT, xp INTEGER NOT NULL DEFAULT 0, meta TEXT
);
CREATE INDEX IF NOT EXISTS events_day ON events(day);
CREATE TABLE IF NOT EXISTS recognition_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, item_id TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'pattern',
  pattern TEXT, correct INTEGER NOT NULL, ts TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS problem_state (
  problem_id TEXT PRIMARY KEY, hints_used INTEGER NOT NULL DEFAULT 0, solved INTEGER NOT NULL DEFAULT 0,
  solved_no_hints INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0, last_lang TEXT, solved_at TEXT,
  big_o TEXT
);
CREATE TABLE IF NOT EXISTS code (
  problem_id TEXT NOT NULL, lang TEXT NOT NULL, code TEXT NOT NULL, updated TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  PRIMARY KEY (problem_id, lang)
);
CREATE TABLE IF NOT EXISTS quiz_results (pattern TEXT PRIMARY KEY, best INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS srs (
  card_id TEXT PRIMARY KEY, kind TEXT NOT NULL, box INTEGER NOT NULL DEFAULT 1, due TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS answers (
  kind TEXT NOT NULL, ref TEXT NOT NULL, body TEXT NOT NULL, updated TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  PRIMARY KEY (kind, ref)
);
CREATE TABLE IF NOT EXISTS answer_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, ref TEXT NOT NULL, body TEXT NOT NULL,
  ts TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, ref TEXT NOT NULL, model TEXT, body TEXT NOT NULL,
  ts TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS chats (
  ref TEXT PRIMARY KEY, session_id TEXT NOT NULL, messages TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS jobs (
  key TEXT PRIMARY KEY, source TEXT NOT NULL, source_id TEXT, title TEXT NOT NULL, company TEXT, location TEXT,
  url TEXT NOT NULL, description TEXT, posted_at TEXT, score INTEGER NOT NULL, discard INTEGER NOT NULL DEFAULT 0,
  reasons TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', status_at TEXT,
  first_seen TEXT NOT NULL DEFAULT (datetime('now','localtime')), last_seen TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, problem_id TEXT NOT NULL, lang TEXT, started_at INTEGER NOT NULL, last_beat INTEGER NOT NULL,
  active_ms INTEGER NOT NULL DEFAULT 0, steps INTEGER NOT NULL DEFAULT 0, claude_hints INTEGER NOT NULL DEFAULT 0,
  solution_seen INTEGER NOT NULL DEFAULT 0, plan TEXT NOT NULL DEFAULT 'none', plan_answers TEXT, counted INTEGER NOT NULL DEFAULT 1,
  is_redo INTEGER NOT NULL DEFAULT 0, finished_at INTEGER, passed INTEGER NOT NULL DEFAULT 0, mastered INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS attempts_problem ON attempts(problem_id, id);
CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT, problem_id TEXT NOT NULL, pattern TEXT NOT NULL, attempt_id INTEGER,
  answers TEXT NOT NULL, correct INTEGER NOT NULL, per_question TEXT NOT NULL, ts TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS speech (
  id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL DEFAULT (date('now','localtime')), ts TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  kind TEXT NOT NULL, ref TEXT, mode TEXT, level INTEGER, transcript TEXT NOT NULL DEFAULT '', latency_ms INTEGER, wpm INTEGER,
  long_pauses INTEGER NOT NULL DEFAULT 0, speaking_ms INTEGER NOT NULL DEFAULT 0, words INTEGER NOT NULL DEFAULT 0, fillers INTEGER NOT NULL DEFAULT 0,
  ok INTEGER, audio TEXT
);
CREATE INDEX IF NOT EXISTS speech_kind ON speech(kind, id);
CREATE TABLE IF NOT EXISTS stories (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, situation TEXT NOT NULL DEFAULT '', task TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL DEFAULT '', result TEXT NOT NULL DEFAULT '', metrics TEXT NOT NULL DEFAULT '', themes TEXT NOT NULL DEFAULT '[]',
  updated TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS story_links (question_id TEXT PRIMARY KEY, story_id INTEGER NOT NULL, source TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS applications (
  job_key TEXT PRIMARY KEY, stage TEXT NOT NULL, applied_at TEXT NOT NULL, stage_at TEXT NOT NULL,
  next_followup TEXT, notes TEXT NOT NULL DEFAULT '', history TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS job_alerts (key TEXT PRIMARY KEY, ts TEXT NOT NULL DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS job_prep (
  job_key TEXT PRIMARY KEY, plan TEXT NOT NULL DEFAULT '', resume_md TEXT NOT NULL DEFAULT '', letter_md TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '', model TEXT, updated TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS study_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT, job_key TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'active',
  interview_date TEXT, summary TEXT NOT NULL DEFAULT '{}', steps TEXT NOT NULL DEFAULT '[]', title_only INTEGER NOT NULL DEFAULT 0,
  model TEXT, dropped TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime')), done_at TEXT
);
CREATE TABLE IF NOT EXISTS plan_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id INTEGER NOT NULL, step INTEGER NOT NULL, ord INTEGER NOT NULL,
  kind TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', title TEXT NOT NULL, why TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'todo', created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')), done_at TEXT
);
CREATE INDEX IF NOT EXISTS plan_tasks_plan ON plan_tasks(plan_id, step, ord);
CREATE TABLE IF NOT EXISTS plan_lessons (
  task_id INTEGER PRIMARY KEY, topic TEXT NOT NULL, body TEXT, quiz_done INTEGER NOT NULL DEFAULT 0, spoken INTEGER NOT NULL DEFAULT 0,
  model TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS mocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, started_at TEXT NOT NULL DEFAULT (datetime('now','localtime')), data TEXT NOT NULL,
  report TEXT, scores TEXT, decision TEXT, finished_at TEXT
);
`

/** Colunas adicionadas depois (migração aditiva). */
const ADDED_COLUMNS: [string, string, string][] = [
  ['problem_state', 'mastered', 'INTEGER NOT NULL DEFAULT 0'],
  ['problem_state', 'mastered_at', 'TEXT'],
  ['problem_state', 'redo_due', 'TEXT'],
  ['problem_state', 'redo_step', 'INTEGER NOT NULL DEFAULT 0'],
  ['problem_state', 'last_attempt_reason', 'TEXT'],
  ['problem_state', 'steps_opened', 'INTEGER NOT NULL DEFAULT 0'],
  ['jobs', 'tags', 'TEXT'],
  ['jobs', 'salary_text', 'TEXT'],
  ['jobs', 'rural', 'TEXT'],
  ['jobs', 'sponsor', 'TEXT'],
]

function migrate(d: DatabaseSync) {
  for (const [table, col, def] of ADDED_COLUMNS) {
    const cols = (d.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name)
    if (!cols.includes(col)) d.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`)
  }
}

let db: DatabaseSync | undefined

export function getDb(path = join(DATA, 'estudos.db')): DatabaseSync {
  if (db) return db
  if (path !== ':memory:') mkdirSync(DATA, { recursive: true })
  db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL;')
  db.exec(SCHEMA)
  migrate(db)
  return db
}

export function kvGet(k: string): string | undefined {
  return (getDb().prepare('SELECT v FROM kv WHERE k = ?').get(k) as { v: string } | undefined)?.v
}
export function kvSet(k: string, v: string) {
  getDb().prepare('INSERT INTO kv(k, v) VALUES(?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run(k, v)
}

export function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
