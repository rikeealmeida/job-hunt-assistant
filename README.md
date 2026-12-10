# Job Hunt Assistant

A local-first web app for developers who are job hunting and preparing for technical interviews at the same time.

- **Job aggregation.** Pulls remote and local job listings from public sources (Remotive, RemoteOK, Himalayas, Arbeitnow, We Work Remotely, HN "Who is hiring", Remote Rocketship, EURES, Arc.dev, Catho, Sólides, InfoJobs, ...) through public pages or APIs, with no login. The searches on these sources follow your configured stack and city.
- **Set up from your résumé.** Upload your CV and Claude suggests your profile, stack weights, target seniority and searches; you review and edit them before anything is saved.
- **Explainable scoring.** Every job gets a 0-100 score against *your* profile, and the score is broken into reasons you can read (for example `remote USD ✔ +25`, `React ✔ TS ✔ +16`, `on-site outside Campinas -60`). Weights live in a JSON file you control.
- **Filters.** Seniority, location (remote Brazil/LATAM, remote worldwide, your home city, abroad with visa, on-site), area, languages, source, salary, recency.
- **AI study plans per job** through the [Claude Code CLI](https://docs.claude.com/en/docs/claude-code): for a job you like, it builds a study plan from the job description, your résumé and your progress in the app, and writes short lessons for each fundamental the job asks for.
- **Interview practice.** Algorithm patterns with lessons, quizzes and step-by-step traces; coding problems that run locally in TypeScript, Dart and C#; "which pattern is this?" and Big-O drills; system design with a whiteboard (Excalidraw) and AI review; behavioral STAR questions; spoken-English practice with speech metrics; full mock interviews with a report.
- **Application helpers.** Per-job tailored résumé and cover-letter drafts exported to PDF for you to review, plus an application funnel with follow-up reminders. Nothing is ever submitted for you.

The UI and the study content are in Brazilian Portuguese (problem statements and interview questions are in English), and some scoring rules assume a Brazil-based candidate (BRL salaries, Brazilian job boards). Pull requests for other locales are welcome.

## Screenshots

Demo data (fictional companies and listings).

![Job list with 0–100 scores, filters and score breakdown](docs/screenshots/jobs.jpg)

![AI-generated study plan for a listing](docs/screenshots/study-plan.jpg)

## Requirements

- **Node.js 24+** (tested on 26; the app uses the built-in `node:sqlite`).
- **pnpm** (`corepack enable` or `npm i -g pnpm`).
- **Claude Code CLI** (`claude`), installed and logged in, for every AI feature (study plans, lessons, feedback, mock interviews). Everything else works without it. The app has no API key of its own: every AI feature runs on **your** Claude account and counts toward your plan's usage limits. Reading job sites in Chrome is the heaviest one.
- Optional:
  - **Google Chrome** (or Chromium; set `CHROME_PATH` if it is not found) to export résumé/cover-letter PDFs.
  - **Claude in Chrome** extension, for the browser-based job sources (see below).
  - **Dart SDK** and **.NET SDK** to run coding problems in Dart and C# (TypeScript works out of the box).
  - macOS, for desktop notifications about great new jobs (other platforms just skip them).

## Setup

The **Configuração** screen starts with a **Before you start** box that checks whether the Claude Code CLI is installed and logged in, and explains what needs the Chrome extension.

```bash
pnpm install
pnpm dev        # API on :4317, web on http://127.0.0.1:5317
```

Then open the app and go to **Configuração** (the home screen links to it on first run):

1. Upload your résumé (PDF, Markdown or plain text) or paste it, and optionally say what you are looking for and which city you would accept on-site jobs in.
2. Claude reads it and suggests your profile, the technologies and weights used to score jobs, the seniority you are aiming for, and the searches for the browser sources. It also rewrites your résumé into the Markdown format the app uses.
3. Review and edit everything on the same screen, then save. The app writes `config/profile.json`, `config/jobs.json` and `data/resume.md` (all gitignored), keeps a copy of the previous files in `config/backup/`, and rescores every job right away.

You can come back to the same screen at any time to tweak the values by hand or to generate a new suggestion. Nothing is written until you click save. If you prefer editing files, copy `config/*.example.json` to `config/*.json` and edit them; the screen reads and writes the same files.

Other scripts:

```bash
pnpm test        # vitest
pnpm typecheck   # tsc --noEmit
pnpm validate    # validates the study content and runs the reference solutions
pnpm start       # production build served by the API on :4317
```

### Configuration

Both config files are optional. If `config/profile.json` or `config/jobs.json` is missing, the app falls back to the committed `*.example.json` templates. Keys you leave out are filled in from the templates.

`config/profile.json`:

| key | what it does |
| --- | --- |
| `name` | Used in the greeting and in the AI prompts. |
| `stackSummary`, `goal`, `learningNotes`, `jobFocus` | Short sentences injected into the prompts (`{{stackSummary}}` and so on), so the tutor knows who you are, what you are preparing for, what to watch out for, and which jobs count as relevant. |
| `homeCity` | `{ name, aliases, minMonthlyBrl }`. On-site or hybrid jobs that mention one of the `aliases` (whole words, case and accent insensitive) are acceptable if they pay at least `minMonthlyBrl`. On-site jobs anywhere else get the `onsiteOutsideHomeCity` penalty. Set `name` to `""` to turn this off. |
| `searches` | The searches the browser agent opens on LinkedIn, Indeed, Google Jobs and Glassdoor. |

`config/jobs.json` holds the scoring weights: points per technology (`stackWeights`, plus `extraStack` to detect technologies that are not built in), seniority, remote/currency, relocation, benefits, home city and alert thresholds. It also holds the patterns that decide whether a job is relevant to you at all (`relevantTechPattern`, `relevantDescPattern`, `otherStackPattern`).

`config/claude.json` picks the model and timeout for each AI feature. It contains no keys or secrets: the app shells out to your local `claude` CLI, which uses your own login.

### Your résumé

The setup screen creates your base résumé for you. You can also write it yourself, in Markdown, at **`data/resume.md`**. The `data/` folder is gitignored. Start with a header (`# Your Name`, a headline and a contact line), then sections such as `## Summary`, `## Experience` (`### Role – Company` followed by `*Jan 2023 – Present | Remote*`) and `## Education`. Contact details stay in the header: only the body is sent to Claude, and the header is added back when the PDF is generated.

## Browser-based sources (LinkedIn, Indeed, Google Jobs, Glassdoor)

These sites block automated access, so the app does not scrape them. When you click the button, it asks Claude Code to drive **your own Chrome** through the Claude in Chrome extension. It opens the searches from your profile and reads the result lists.

You can add other job sites too. In **Configuração → Buscas no navegador → Outros sites**, give the site a name and paste the address of a search you already filtered on that site. Each one becomes its own item in the **Ler no Chrome** menu and is read the same way. Sites that need a login work if your Chrome is already logged in.

The browser agent is **read-only**. Its instructions forbid clicking Apply/Easy Apply, Connect, Follow or Message, filling in forms, logging in or sending anything. **It never applies to jobs for you.** Every application is a manual step you take yourself.

## Privacy

Everything runs on your machine:

- Data lives in a local SQLite database under `data/`, which is gitignored together with your résumé, recordings and generated PDFs. You can move it with `ESTUDOS_DATA=/some/path`.
- Your personal config (`config/profile.json`, `config/jobs.json`) is gitignored. Only the `*.example.json` templates are committed.
- No telemetry and no backend. Network calls go only to the public job sources you refresh and, for AI features, to Claude through your own `claude` CLI.

## Project layout

```
server/      Hono API (jobs, scoring, study plans, code runners, speech, Claude CLI bridge)
web/         React 19 + Vite front end
shared/      pure logic shared by both
prompts/     system prompts for each AI feature (filled from your profile)
content/     study content: patterns, problems, recognition, system design, behavioral
challenges/  take-home style challenges (TS / Dart)
config/      *.example.json templates (your copies are gitignored)
```

## License

[MIT](LICENSE)
