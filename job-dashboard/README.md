# Job dashboard

A small local web page for following your career-ops job search: every job with its rating, the tailored CV, cover letter and evaluation for each one, what needs you today, live status changes as applications go out, and email replies. You can change a status, ask for a referral, archive applications that went quiet and switch job boards on or off without leaving the page.

It reads the files career-ops already writes. It changes only three things, and only when you do it on the page: a job's status, through career-ops' own `set-status.mjs` (the same locked and logged write path every career-ops mode uses); quiet applications you archive, through `close-stale.mjs`; and whether a job board, search query or company is switched on in `portals.yml`. It has no dependencies beyond what career-ops already installs.

![Dashboard with stage counts, the job list and email reply badges](screenshots/dashboard.png)

| Evaluation panel | Settings | First-visit tour |
|---|---|---|
| ![Evaluation rendered as score, strengths, gaps and requirement match](screenshots/evaluation.png) | ![Settings panel with On and Off switches for job boards](screenshots/settings.png) | ![A tour hint pointing at the Today filter](screenshots/tour.png) |

| Setup checklist (fresh install) | Light theme | Phone |
|---|---|---|
| ![Five setup steps, each with a command to copy](screenshots/get-started.png) | ![The dashboard in light mode](screenshots/dashboard-light.png) | ![The dashboard as cards on a phone](screenshots/phone.png) |

*Screenshots use made-up demo data.*

## Try it first

See it with made-up sample data before setting anything up:

```bash
npm install
npm run jobs:demo
```

Your browser opens on the demo. Status changes are switched off there.

## Start it

From the career-ops folder:

```bash
npm run jobs:dashboard
```

Or double-click a launcher in `job-dashboard/`: `start-dashboard.cmd` on Windows, `start-dashboard.command` on macOS (the first time, right-click it and choose Open). Both install the dependencies if they are missing.

Your browser opens http://localhost:4321 on its own. Add `--no-open` (`npm run jobs:dashboard -- --no-open`), or set `NO_OPEN=1`, to skip that. `node job-dashboard/server.mjs` does the same thing. When it starts, it prints the data folder it reads, so you can check it found your files.

To use another port, set `PORT` (`PORT=4322 npm run jobs:dashboard` on macOS and Linux, `$env:PORT=4322; npm run jobs:dashboard` in PowerShell). It listens on 127.0.0.1 only. It works on Windows, macOS and Linux with the Node.js version career-ops needs.

A fresh install shows a **Set up your search** checklist: add your CV, say what you're looking for, pick where to search, evaluate your first job, and link your email. Each step ticks itself off once career-ops creates the file, using career-ops' own setup check (`doctor.mjs`), and each has the command to copy into your AI tool. Once there are jobs, a short tour points out the main features, once.

## What it shows

The first time you open it with jobs in your tracker, a short tour points out the main parts. Press `?`, or the **?** button at the top, to see it again.

### Your day

- **Today:** the first stage count filters the list to jobs that need you now: an email that needs a reply (an interview invite, an offer or a request), an application whose follow-up is due by career-ops' own cadence rules (`followup-cadence.mjs`, set in `config/profile.yml`), or an evaluated job whose CV and cover letter are ready. A due follow-up also shows as a badge on the job.
- **Stage counts:** ready to apply, applied, replied, interviews, offers, rejected. Click one to filter the list; click it again to clear the filter.
- **Live activity:** the page checks every 5 seconds. Status changes from `set-status.mjs` (read from `data/status-log.tsv`) and any change seen while the page is open show up in the feed and as a pop-up.
- **Notifications:** the bell button turns on desktop notifications for interview invites and offers (they come from the email check). This browser asks for permission once.

### Each job

- **Jobs:** every row of `data/applications.md`, sorted by stage and rating. Statuses are read the way career-ops reads them, so `applied`, `**Applied**` and translated statuses such as `Aplicado` or `Postulé` all count as Applied. Search covers company, role and notes. Click a row (or press Enter on it) to open the job panel: its note, status, evaluation and documents.
- **Documents:** for each job, its evaluation report, CV, cover letter and prep notes open in a side panel. PDFs show inline, and the evaluation is rendered as a summary (score, verdict, strengths, gaps, requirement match) followed by the full report. The folder icon opens the job's folder in your file manager, and the arrow icon opens the original posting.
- **Change a status:** open a job and pick its new status in the side panel, with an optional note. The change runs `set-status.mjs --source web`, which also writes `data/status-log.tsv`. It refuses if the tracker changed since you opened the job. The pop-up has an Undo button for a few seconds.
- **Ask for a referral:** jobs rated 4.0 or higher get a people icon that opens a LinkedIn search for the company, limited to your 1st and 2nd degree connections, so you can find someone to refer you.

### Keeping it tidy

- **Archive quiet applications:** "Archive quiet" next to the job list finds applications with no reply for 30, 45, 60 or 90 days and lists them before anything changes. Confirm and career-ops' own `close-stale.mjs` moves them to Discarded with a "no response" note and a status-log line. Applications with a recent follow-up, interview or status change are kept. If a reply comes later, change the job's status back.
- **Hidden jobs:** skipped, discarded and archived jobs stay out of the list until you tick "Show skipped and archived".
- **Shortcuts and memory:** press `/` to jump to search and `?` for the tour. Your stage filter, sort order, search and "Show skipped and archived" setting survive a reload.

### Settings

The Settings button shows what steers your results, read from your own files: the job boards, search queries and companies that scans use, the title and location filters (`portals.yml`), your target roles, location and salary terms (`config/profile.yml`), the skills section of `cv.md`, and your scoring rules (`modes/_profile.md`, `modes/_custom.md`). Each tab says how that setting changes results, with a button that shows the file in your file manager.

- **Switch sources:** click On or Off next to a job board, search query or company. The next scan uses it.
- **Email:** the steps to link your email, a button that copies the email check prompt, and when email was last checked.

Nothing else there is edited from the page, and contact details and saved form answers are never shown.

### Email replies

Entries in `data/reply-candidates.json`, labelled as interview invite, rejection, offer, needs your action or receipt confirmation, with a link to the email. A job with a reply gets a badge, and the stage counts move with it. Replies without a `tracker_num` (for example from `paste-reply.mjs`) are matched to a job by the sender's domain, but only when exactly one company fits and the sender isn't a mail provider or an applicant tracking system. See [Link your email](#link-your-email-optional) to set it up.

## Where it finds documents

| Document | Location |
|---|---|
| Evaluation | the report linked in the tracker row (`reports/…`) |
| CV, cover letter, prep notes | `output/applications-*/<company>/cv.pdf`, `cover-letter.pdf`, `notes.md`. The folder is matched to the job by the report number in `notes.md` (for example `reports/282-…`). |
| Older CVs | `output/cv-*-<company>*.pdf` |

It follows the same data root as the rest of career-ops (`CAREER_OPS_ROOT`, `CAREER_OPS_DATA_DIR`, the `.career-ops-data` marker, and `CAREER_OPS_TRACKER`).

## Link your email (optional)

The dashboard reads replies from `data/reply-candidates.json`, the same file `reply-watch.mjs` and `paste-reply.mjs` use. The dashboard itself never touches your mailbox: an agent with read access to your email fills that file, and the page picks the changes up within 5 seconds. Pick one of these setups.

The dashboard's **Settings → Email** tab has these steps too, a button to copy the prompt, and the time of the last check.

### A. Gmail with the Claude desktop app (recommended)

1. In Claude, open **Settings → Connectors** and connect **Gmail**. Sign in with the Google account you apply from.
2. Copy [gmail-check.example.md](gmail-check.example.md) and replace `<Your name>` with the name you sign emails with. Read step 6: it replies to rejections from roles rated 4.0 or higher. Delete that step if you don't want any email sent for you.
3. In the desktop app, open the **Code** tab, go to **Scheduled**, and create a new task:
   - **Folder:** your career-ops folder
   - **Prompt:** the contents of your edited copy
   - **Schedule:** daily at 09:00 and 18:00 (cron `0 9,18 * * *`), or whatever suits you
4. Click **Run now** once and approve the Gmail tools when asked, so later runs don't stop for permission.
5. Open the dashboard. Replies show as badges on each job and in the "Email replies" panel, with a link back to the email.

### B. Another agent CLI

Any agent that can read your mail (a Gmail or IMAP MCP server, for example) works. Run the same prompt from the career-ops folder on a schedule with cron or Task Scheduler, using your CLI's headless mode. The prompt only writes `data/reply-candidates.json`.

### C. No mailbox access

Paste a reply by hand. It goes into the same file, and running the `reply-watch` mode in your agent labels it:

```bash
node paste-reply.mjs
node paste-reply.mjs --file email.txt
```

### What gets written

Each run adds entries with these optional fields, which the dashboard uses for the badges and stage counts:

```json
{
  "signal": "rejection",
  "date": "2026-12-21T08:45:19Z",
  "company": "Example GmbH",
  "tracker_num": 42,
  "gmail_link": "https://mail.google.com/mail/u/0/#all/<thread id>",
  "feedback_request": "sent"
}
```

The prompt also writes `data/email-check.json` (`{"checked_at": "<ISO time>"}`) after every run, so the dashboard can show when email was last checked. Without it, the dashboard shows the time of the last new reply.

`signal` is one of `interview_invite`, `offer`, `rejection`, `need_action`, `responded` or `auto_confirmation`.

## Design

The page is styled like a newspaper's listings page: slate paper and ink, serif headlines over a plain system sans for text and figures, and one slate-teal brand colour (#35555C) for buttons, what is selected and what is live. It opens in dark mode; the sun button in the header switches to light, and the page remembers your choice. A few motion ideas come from [React Bits](https://reactbits.dev): figures that count up, a cursor spotlight on the stage counts, new activity sliding in, and a paper grain. They are rewritten in plain CSS and JavaScript, so no React Bits code is included, and the dashboard stays free of dependencies. All motion is off when your system asks for reduced motion.

## Security

- It answers only requests addressed to `localhost` or `127.0.0.1`, so other websites can't read your job data, even through DNS rebinding.
- The server only serves files under `output/`, `reports/` and `jds/`, and refuses paths that leave them. HTML files are shown sandboxed, with scripts off.
- Opening a folder is a POST that only works from the dashboard's own page, and only for files under `output/`.
- Switching a source on or off edits only that entry's `enabled:` line in `portals.yml`, so your comments and layout stay. The dashboard re-reads the file before saving and refuses if anything else would change.
- A status change is a JSON POST that only works from the dashboard's own page. It accepts only career-ops' canonical states, and the change itself is made by `set-status.mjs`.
- Links from emails and reports open only if they are `http(s)`; Gmail links only if they point at `mail.google.com`.
