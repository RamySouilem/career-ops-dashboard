# Shortlist, the job dashboard

A local web page for running your career-ops job search without a terminal: find new jobs, have the AI rate them, get a tailored CV for the good ones or let it apply for you, and follow every application from the first rating to the offer, with email replies on each job.

It reads the files career-ops already writes, and changes them only when you press a button, always through career-ops' own scripts or the same rules they follow. See [What it changes](#what-it-changes).

![Dashboard with stage counts, the job map, the job list and email reply badges](docs/screenshots/dashboard.png)

| Evaluation panel | Settings | First-visit tour |
|---|---|---|
| ![Evaluation rendered as score, strengths, gaps and requirement match](docs/screenshots/evaluation.png) | ![Settings panel with what you're looking for and On and Off switches](docs/screenshots/settings.png) | ![A tour hint pointing at a button](docs/screenshots/tour.png) |

![A finished Find, rate and apply run for Germany, with two jobs waiting for your OK](docs/screenshots/auto-apply.png)

| Setup (fresh install) | Light theme | Phone |
|---|---|---|
| ![The setup checklist with a button for each step](docs/screenshots/get-started.png) | ![The dashboard in light mode](docs/screenshots/dashboard-light.png) | ![The dashboard as cards on a phone](docs/screenshots/phone.png) |

*Screenshots use made-up demo data.*

## Install

Not technical? The [guide](../../GUIDE.md#download-and-install) walks through it: download, double-click the installer, then the **Job search** icon on your desktop.

From a terminal, in the top folder of the repository:

```bash
npm start
```

The first time it installs career-ops' packages, a browser for PDFs and the AI part (`web/`), then opens http://localhost:4321. Later it installs only what changed. If the browser or the AI part fails to install, the dashboard still opens without it.

You also need an AI tool that career-ops supports, signed in once. The buttons use Claude Code when it is installed, otherwise the first one found.

### Try it first

```bash
npm run demo
```

The demo uses made-up sample data on a temporary copy. The map works, and **Find, rate and apply** does a pretend run: it never opens a job board, an AI or a form. Buttons that would need your own data or an AI are switched off.

### Options

- `--no-open` (`npm start -- --no-open`) or `NO_OPEN=1`: don't open the browser.
- `PORT`: another port (`PORT=4330 npm start`, or `$env:PORT=4330` in PowerShell). The AI part uses the next port up, or `ENGINE_PORT`.
- Double-click launchers: `scripts/start-dashboard.cmd` (Windows) and `scripts/start-dashboard.command` (macOS).

It listens on 127.0.0.1 only, and prints the data folder it reads when it starts. It follows the same data root as the rest of career-ops (`CAREER_OPS_ROOT`, `CAREER_OPS_DATA_DIR`, the `.career-ops-data` marker, and `CAREER_OPS_TRACKER`).

## Using it

### Set up your search

A fresh install shows a checklist; each step has a button and ticks itself off, using career-ops' own setup check (`doctor.mjs`).

1. **Add your CV.** Upload a PDF, Word or text file, or paste the text. The AI turns it into `cv.md`, and you read it before it is saved. (PDF and Word need Claude Code; with another tool, paste the text.)
2. **Say what you're looking for.** Job titles, where you want to work, how (remote, hybrid, on-site), your salary range, and whether you need a visa sponsor. The answers go to `config/profile.yml` and `portals.yml`, and fill the target roles, salary and location sections of your scoring rules (`modes/_profile.md`) if they still hold the template.
3. **Pick where to search.** career-ops comes with job boards and companies; switch them on or off.
4. **Rate your first job.**
5. **Search every day** (optional): see [Daily search](#daily-search).
6. **Link your email** (optional): see [Link your email](#link-your-email-optional).

### Find, rate and apply

- **Find, rate and apply** does the whole search for the countries you pick on the map, in one press. It checks your job boards for that place, reads each posting and leaves out clear mismatches, rates the rest, then writes a CV summary and letter for each job rated above 3 and **asks you before it applies**. Press **Apply** in the panel to send one, or **Don't apply** to leave it in your list. The panel over Live activity shows where every job stands, with Stop and Continue. See [How a run applies](#how-a-run-applies).
- **Find new jobs** checks every job board, search and company that is switched on (career-ops' `scan.mjs`, no AI tokens). The jobs it finds wait in a list you can search; press **Rate** on the ones worth a closer look.
- **Rate a job** takes a job link or a pasted description. The AI reads the posting and your CV, scores the fit, writes an evaluation, and adds the job to your list.
- **Make my CV for this job**, in a rated job's panel, writes a CV tailored to that posting and saves the PDF next to the evaluation.

One task runs at a time. A bar under the header says what it is doing in plain words, with a Stop button, and offers to open the result when it is done. It keeps running if you reload the page.

### Daily search

The dashboard can search by itself once a day. It is off until you turn it on, in the third step of the setup questions or under **Settings → Daily search**, where you can also change it or turn it off.

- **Time:** when it starts. The computer must be on, with the dashboard running. A search missed that way starts when you next open the dashboard on the same day. If another task is running, it waits for it.
- **What it does:** the same run as **Find, rate and apply**, over your whole search instead of picked countries. It reads up to 60 new postings a day, the newest first.
- **Daily goal:** it stops once it has found this many jobs rated above 3. They wait in your list for you to apply.
- **Prepare applications for me:** off by default. Turned on, it also writes the CV and letter for each job rated above 3 and asks you before it applies. The goal is then the number of applications sent that day or waiting for your OK, counting the ones you sent yourself. It needs the files listed under [How a run applies](#how-a-run-applies).

If it stops, for example at your Claude plan's limit, press **Continue** in its panel. Otherwise it starts again the next day. A job it couldn't read or rate is left alone for a week.

### Your day

- **Today:** the first stage count filters the list to jobs that need you now: an email that needs a reply (an interview invite, an offer or a request), an application whose follow-up is due by career-ops' own cadence rules (`followup-cadence.mjs`, set in `config/profile.yml`), or an evaluated job whose CV and cover letter are ready. Replies come first, then follow-ups, then jobs to apply to. When many follow-ups are due, Today asks for five a day, the highest rated first; **Show all** lists the rest. A due follow-up also shows as a badge on the job, with **Done** (you sent one) and **Skip** (no follow-ups for this job). Both can be undone.
- **Stage counts:** ready to apply, applied, replied, interviews, offers, rejected. Click one to filter the list; click it again to clear the filter.
- **Live activity:** the page checks every 5 seconds. Status changes (from `data/status-log.tsv`) and any change seen while the page is open show up in the feed and as a pop-up.
- **Notifications:** the bell turns on desktop notifications for interview invites and offers.

### Each job

- **Jobs:** every row of `data/applications.md`, sorted by stage and rating. Statuses are read the way career-ops reads them, so `applied`, `**Applied**` and translated statuses such as `Aplicado` all count as Applied. Search covers company, role and notes. The list shows 50 jobs at a time. Filter by rating, or by when you added or applied to a job. Click a row (or press Enter on it) to open its panel.
- **Map:** folded until you open it. Countries are shaded by how many jobs they have. Click one or more, on the map or in the list beside it, to see only the jobs there; the Europe button, the + and − buttons and the mouse wheel zoom, and dragging moves it. **Remote, wider area** holds jobs open across a region or anywhere, and **No country given** the rest. The country comes from the location line of the evaluation, and a job in two countries counts in both. In 16 countries, picking one opens its regions, such as Bavaria or North Holland, in the list and, zoomed in, on the map. A job is in a region only when its location names it or one of its larger cities; the lists are in `lib/regions.mjs`. The counts follow your other filters.
- **Search a country:** pick countries on the map, including ones with no jobs yet, and press **Only find**. It shows the jobs from earlier checks that are there, and can check your job boards for that place only. It uses a temporary copy of `portals.yml` with the location filter narrowed, so your settings don't change. The career-ops Map is left out of these checks.
- **Documents:** the evaluation, CV, cover letter and prep notes open in the panel. PDFs show inline, and the evaluation is rendered as a summary (score, verdict, strengths, gaps, requirement match) followed by the full report. The folder link opens the job's folder in your file manager.
- **Change a status:** pick the new status in the panel, with an optional note. `set-status.mjs --source web` makes the change and logs it, and refuses if the tracker changed since you opened the job. The pop-up has an Undo button.
- **Ask for a referral:** jobs rated 4.0 or higher get a button that searches LinkedIn for people at the company among your 1st and 2nd degree connections.

### Keeping it tidy

- **Archive quiet:** appears once applications have had no reply for 30 days, with how many. It finds applications with no reply for 30, 45, 60 or 90 days and lists them first. Confirm, and career-ops' `close-stale.mjs` moves them to Discarded with a "no response" note. Applications with a recent follow-up, interview or status change are kept.
- **Closed jobs:** rejected, skipped, discarded and archived jobs stay out of the list until you tick "Show closed". A search says how many of them match.
- **Shortcuts:** `/` jumps to search, `?` replays the tour. Your filter, places, sort and search survive a reload.

### Settings

What steers your results, read from your own files, with a note on how each one changes results:

- **Job search:** what you're looking for (editable, the same questions as setup), the job boards, search queries and companies with On and Off switches, and the title and location filters.
- **Profile, Skills, Scoring rules:** `config/profile.yml`, the skills in `cv.md` (with a button to upload a newer CV), and `modes/_profile.md` and `modes/_custom.md`.
- **Daily search:** the time, the daily goal, and whether it sends applications. See [Daily search](#daily-search).
- **Email:** the steps to link your email and when it was last checked.

Contact details and saved form answers are never shown.

## Link your email (optional)

Replies show on each job from `data/reply-candidates.json`, the same file career-ops' `reply-watch.mjs` and `paste-reply.mjs` use. The dashboard never opens your mailbox: an AI agent with read access to your email fills that file on a schedule, and the page picks it up within 5 seconds. **Settings → Email** has these steps too, with a button that copies the prompt.

### A. Gmail with the Claude desktop app (recommended)

1. In Claude, open **Settings → Connectors** and connect **Gmail**, with the Google account you apply from.
2. Copy [docs/gmail-check.example.md](docs/gmail-check.example.md) and replace `<Your name>` with the name you sign emails with. Step 6 replies to rejections from roles rated 4.0 or higher to ask for feedback: delete it if you don't want any email sent for you.
3. In the desktop app, open the **Code** tab, go to **Scheduled**, and create a task. Folder: your career-ops folder. Prompt: your edited copy. Schedule: daily at 09:00 and 18:00 (cron `0 9,18 * * *`), or whatever suits you.
4. Click **Run now** once and approve the Gmail tools, so later runs don't stop for permission.

### B. Another agent CLI

Any agent that can read your mail works. Run the same prompt from the career-ops folder on a schedule, using your CLI's headless mode. The prompt only writes `data/reply-candidates.json` and `data/email-check.json`.

### C. No mailbox access

Paste a reply by hand, then run the `reply-watch` mode to label it:

```bash
node paste-reply.mjs
node paste-reply.mjs --file email.txt
```

### What gets written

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

`signal` is one of `interview_invite`, `offer`, `rejection`, `need_action`, `responded` or `auto_confirmation`. Entries without a `tracker_num` are matched to a job by the sender's domain, but only when exactly one company fits and the sender isn't a mail provider or an applicant tracking system. After every run the prompt also writes `data/email-check.json` (`{"checked_at": "<ISO time>"}`), so the page can show when email was last checked.

## What it changes

| You press | What changes | How |
|---|---|---|
| Save a status | the tracker row, `data/status-log.tsv` | career-ops' `set-status.mjs` |
| Done / Skip on a follow-up | one line in `data/follow-ups.md` | the same line career-ops' web app or `followup-cadence.mjs` uses, under career-ops' own lock |
| Archive quiet | those tracker rows | career-ops' `close-stale.mjs` |
| On / Off | that entry's `enabled:` line in `portals.yml` | only that line; refused if anything else would change |
| Save (what you're looking for) | the keys you changed in `config/profile.yml`, `portals.yml`, and template sections of `modes/_profile.md` | line by line, comments kept, a `.bak` copy first; refused if the result differs from what you asked |
| Find new jobs | `data/pipeline.md`, `data/scan-history.tsv` | career-ops' `scan.mjs` |
| Rate a job, Make my CV | a report, a tracker row, a PDF | career-ops' web app (`web/`), the same runs its own pages start |
| Find, rate and apply | everything the two rows above change; `output/applications-<date>/<job>/` and `WAITING-ON-<YOUR NAME>.md`; the job's status; `data/dashboard-run.json` | your CV and letter from `resume.tex` and `cover-letter.tex`; `set-status.mjs` |
| Save (daily search) | `data/dashboard-daily.json`; from then on, once a day, what a Find, rate and apply run changes, without the application files unless you turned on preparing them | the dashboard starts the run itself |
| Make my CV (while it runs) | a short note in `modes/_profile.md`, removed when the run ends | see [Make my CV and the fact check](#make-my-cv-and-the-fact-check) |
| Save as my CV | `cv.md` (with a backup) | career-ops' web app |

## Make my CV and the fact check

career-ops makes a CV's PDF only if its fact check (`verify-cv-facts.mjs`) can match every line to your `cv.md`, and only if it fits `cv.max_pages` in `config/profile.yml`. On a web run the AI sees neither check, so the dashboard helps, without loosening either:

1. While the run lasts, it adds a note to the web app's notes block in `modes/_profile.md`: keep cv.md's wording (skills written exactly as cv.md writes them, the same opening verbs, no new figures) and fit the page limit. The note is removed when the run ends, even if it fails.
2. If career-ops still stops the PDF, the AI gets one more try, told exactly which lines the fact check flagged, or that the CV ran long.
3. If that fails too, the dashboard edits the CV the AI wrote, only ever toward `cv.md`: a flagged bullet gets cv.md's own line back, anything else flagged is left out, and the last bullets of the longest lists are left out until career-ops' own renderer says it fits: with `cv.max_pages` above 1, it first tries for one page while keeping two bullets in each list, and otherwise keeps the longer CV if it is within the limit; at the limit it keeps two bullets a list if that is enough, otherwise one. The fact check then runs again and the web app's own code makes the PDF.

If none of that works, the job card says which lines the check could not match, or where the over-length draft is.

## How a run applies

- **Reading:** postings of one site are read one after another, with a pause in between. A site that refuses is left alone, tried once more later, and its jobs are then marked for you to open yourself.
- **Your OK:** once the CV and letter are written, the job waits under **Needs you**. The run goes on with the others, and you can answer while it works, or later. **Apply** opens the form and sends it.
- **Which jobs:** rated above 3, not marked to skip by the evaluation, not on your do-not-apply list, and at a company you haven't applied to. A company gets one application, for its best-rated job; one rated 4 or more is taken at once, without rating the company's others. Two companies are rated at a time, and applications go out one at a time. The tracker is checked again right before each form.
- **CV and letter:** the AI writes only the CV's summary and the letter's paragraphs, from `cv.md` and `data/application-answers.md`. The rest is your own `resume.tex` (or `resume-fde.tex`). career-ops' fact check reads both first; naming something you haven't done is allowed in the letter.
- **The form:** Claude Code fills it in with a browser window of its own, outside the visible screen, and has no other tools: no files, commands or other connections. It answers from your saved answers.
- **Needs you:** it stops, and lists the job with a link and the finished files, at a CAPTCHA, an emailed code, or a required question your saved answers don't cover.
- **Accounts:** it never makes one. A job that can't be applied to without a new account is marked `SKIP`, and the company's other jobs are left out. If your saved answers say you already have an account there, the job waits for you instead.
- **Applied** means the page showed a confirmation after the form was sent. If it can't tell, the job says so and is never sent again by itself.
- **Stopping:** Stop, Claude's usage limit or closing the dashboard ends the run. Press the button for the same countries, or more, to go on from there. Jobs that couldn't be read or rated aren't tried again until that run is finished. Postings left out are remembered for 30 days.
- It needs Claude Code, `pdflatex`, `resume.tex`, `cover-letter.tex`, `cv.md` and `data/application-answers.md` (your standard answers to form questions). `resume.tex` must have a `\section{Summary}`, and `cover-letter.tex` must open with "Dear Hiring Team,". A rating takes several minutes and uses your Claude plan.

## Code layout

```
job-dashboard/
├── start.mjs           installs what is missing, then starts the server: npm start
├── server.mjs          HTTP routes: answers only this machine; every change is same-origin JSON
├── lib/
│   ├── context.mjs     where things are (data folder, checkout, demo mode), shared helpers
│   ├── tracker.mjs     the job list, documents, replies, follow-ups; status and archive writes
│   ├── followups.mjs   a follow-up marked done or skipped, or that taken back
│   ├── settings.mjs    the Settings panel, source switches, the setup checklist
│   ├── search.mjs      what you're looking for (line-by-line YAML edits) and jobs waiting to be rated
│   ├── engine.mjs      long tasks: scan, and AI runs through career-ops' web app
│   ├── places.mjs      which countries a job is in, for the map
│   ├── regions.mjs     the regions inside a country, and their cities
│   ├── auto.mjs        find, rate and apply: the run, its rules and its memory
│   ├── daily.mjs       starts that run every day at your time, up to your goal
│   ├── apply.mjs       the CV and letter for one job, and its application form
│   ├── ai.mjs          one question to Claude Code, with no tools or only a browser
│   ├── demo-run.mjs    the pretend run of the demo
│   └── cv-fix.mjs      gets Make my CV past the fact check and the page limit
├── public/             the page: index.html, app.css, app.js, map.js, run.js, daily.js, world-map.json, regions/, the font and icon (no build step, no framework)
├── scripts/            double-click launchers and the Windows installer
├── docs/               screenshots, the brand and the Gmail check prompt
├── demo/               made-up sample data for --demo
└── test/               npm test, and npm run test:browser for the page itself
```

It has no dependencies beyond what career-ops installs, and imports career-ops' own modules (`path-resolver.mjs`, `tracker-parse.mjs`, `followup-cadence.mjs`, `lib/personalization.mjs`) instead of copying them. AI runs go through career-ops' web app, which grants the AI only the tools each kind of run needs; only **Find, rate and apply** and the daily search also start Claude Code themselves, with no tools at all, or with only a browser window for the form.

## Design

The dashboard's own name is **Shortlist**: a page of job listings in ink, and one felt-tip pen that rings the jobs worth your time. The rules that keep it one theme:

- **The pen (orange, `--mark`) means "look here".** It rings ratings of 4.0 and up and the stage you picked, underlines the open tab, outlines the picked country, and fills the main button. Nothing decorative is orange.
- **Other chosen filters print in reverse**, ink and paper swapped. Data is shaded in slate (`--slate`); green, yellow and red are only for good, unsure and bad.
- **One typeface**, [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk) (SIL Open Font License), served from `public/` so nothing loads from the internet.
- New screens use the colour variables at the top of `app.css`, never colours of their own.
- **Every block is a raised card**, on `--panel` with the soft `--lift` shadow.
- **Behind the cards, faint contour lines** that slowly change, drawn by the end of `app.js` with no library. They stand still if your system asks for less motion and stop while the page is hidden. The look is inspired by Topography on [React Bits](https://reactbits.dev); the code is our own, because that licence does not allow republishing its components.
- **Few words.** An icon replaces a label only where it is clear on its own, and always has a tooltip and a screen-reader name. Details go in the tooltip.
- **Show the few that matter, the rest on request.** Side lists start with six, a run's counts open their lists, a job's extra tools appear when you point at it, and a status starts with its usual next steps.
- **Every press answers at once** (`busy()`): the button spins until its work is done. What loads shows its shape (`skeleton()`), and a job's evaluation is fetched when you point at it.
- **A status change shows before it is saved** and goes back if saving fails. **Applied** is the exception: it shows only once it is saved.
- **Progress is real.** The run's bar, times and "about 3 h left" come from the jobs it has finished; nothing is staged.
- **Accept what people type.** `65k` and `€65.000` are the same salary, a link works without `https://`, and searches ignore accents and word order.

The logo, palette and font licence are in `docs/brand/`, made with [brand-identity-skill](https://github.com/fatihaydost/brand-identity-skill). It opens in dark mode; the sun button switches to light, and the page remembers your choice. Figures count up and new activity slides in, ideas from [React Bits](https://reactbits.dev) rewritten in plain CSS and JavaScript. Motion is off when your system asks for reduced motion.

## Security

- It answers only requests addressed to `localhost` or `127.0.0.1`, so other websites can't read your job data, even through DNS rebinding.
- Every change, and every button that starts a task, is a JSON POST that only works from the dashboard's own page. The demo allows only its pretend run and status changes, on its temporary copy.
- The AI part listens on 127.0.0.1 only, and is started by the dashboard with your data folder.
- **Find, rate and apply**, and the daily search when it prepares applications, give your contact details, CV and saved answers to the AI that fills in the form. That AI reads web pages, so it can't open files or run commands, and can attach only the two PDFs made for that job.
- Files are served only from `output/`, `reports/` and `jds/`. HTML files are shown sandboxed, with scripts off.
- Job postings are data: the dashboard never follows text inside them, and the AI runs use career-ops' own posting guard.
- Links from emails and reports open only if they are `http(s)`; Gmail links only if they point at `mail.google.com`.
