# Job dashboard

A small local web page for following your career-ops job search: every job with its rating, the tailored CV, cover letter and evaluation for each one, live status changes as applications go out, and email replies.

It is read-only. It reads the files career-ops already writes and never changes them. It has no dependencies beyond what career-ops already installs.

## Start it

From the career-ops folder:

```bash
npm run jobs:dashboard
```

Then open http://localhost:4321. Set `PORT` to use another port. It listens on 127.0.0.1 only.

## What it shows

- **Jobs:** every row of `data/applications.md`, sorted by stage and rating. Skipped and discarded jobs are hidden until you tick "Show skipped". Search covers company, role and notes. Click a row to see its notes.
- **Stage counts:** ready to apply, applied, replied, interviews, offers, rejected. Click one to filter the list.
- **Documents:** for each job, its evaluation report, CV, cover letter and prep notes open in a side panel. PDFs show inline, and the evaluation is rendered as a summary (score, verdict, strengths, gaps, requirement match) followed by the full report. The folder icon opens the job's folder in your file manager, and the arrow icon opens the original posting.
- **Live activity:** the page checks every 5 seconds. Status changes from `set-status.mjs` (read from `data/status-log.tsv`) and any change seen while the page is open show up in the feed and as a pop-up.
- **Email replies:** entries in `data/reply-candidates.json`, labelled as interview invite, rejection, offer, needs your action or receipt confirmation, with a link to the email. A job with a reply gets a badge, and the stage counts move with it.

## Where it finds documents

| Document | Location |
|---|---|
| Evaluation | the report linked in the tracker row (`reports/…`) |
| CV, cover letter, prep notes | `output/applications-*/<company>/cv.pdf`, `cover-letter.pdf`, `notes.md`. The folder is matched to the job by the report number in `notes.md` (for example `reports/282-…`). |
| Older CVs | `output/cv-*-<company>*.pdf` |

It follows the same data root as the rest of career-ops (`CAREER_OPS_ROOT`, `CAREER_OPS_DATA_DIR`, the `.career-ops-data` marker, and `CAREER_OPS_TRACKER`).

## Email replies (optional)

The dashboard reads `data/reply-candidates.json`, the same file `reply-watch.mjs` and `paste-reply.mjs` use. To fill it automatically from Gmail, give your agent the Gmail connector and run the prompt in [gmail-check.example.md](gmail-check.example.md) on a schedule (for example twice a day). It reads your inbox, adds these optional fields to each entry, and can ask for feedback when a highly rated role turns you down:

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

`signal` is one of `interview_invite`, `offer`, `rejection`, `need_action`, `responded` or `auto_confirmation`.

## Security

- The server only serves files under `output/`, `reports/` and `jds/`, and refuses paths that leave them.
- Opening a folder is a POST that only works from the dashboard's own page, and only for files under `output/`.
- Links from emails and reports open only if they are `http(s)`; Gmail links only if they point at `mail.google.com`.
