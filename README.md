# <picture><source media="(prefers-color-scheme: dark)" srcset="career-ops/job-dashboard/docs/brand/logo-dark.svg"><img src="career-ops/job-dashboard/docs/brand/logo-light.svg" alt="Shortlist" height="56"></picture>

**Run your job search from one page in your browser, with no terminal.** Pick a country, and Shortlist finds the jobs there, rates each one against your CV, and applies to the good ones. Or take it one job at a time. It can also search by itself every day. Replies from your inbox land on each job.

Shortlist is a dashboard for [career-ops](https://github.com/career-ops-hq/career-ops), the open-source AI job search agent, with installers for people who don't use a command line. career-ops does the searching, scoring, CV writing and tracking; Shortlist puts buttons on it, and adds the map and the applying.

![The dashboard: what needs you today, stage counts, a map of your jobs opened on Europe, and the job list with ratings and email replies](career-ops/job-dashboard/docs/screenshots/dashboard.png)

*All screenshots use made-up demo data.*

## What you can do with it

| | |
|---|---|
| **Find, rate and apply** | Pick countries on the map and press one button. It finds jobs there, rates them, and **sends an application, without asking first,** for each one rated above 3. It hands you the forms it can't finish. Needs [extra setup](#before-you-let-it-apply). |
| **Search every day** | Pick a time and a daily goal, and it finds and rates new jobs by itself. Off until you turn it on. Sending applications is a separate choice, also off. |
| **See where the jobs are** | A map of your jobs by country, and by region in 16 countries. Click a place to see only the jobs there. |
| **Find new jobs** | One button checks the job boards, searches and companies you switched on, and lists what's new since last time. No AI is used, so it costs nothing. |
| **Rate a job** | Paste a job link or description. The AI reads it next to your CV and scores the fit from 1 to 5, with strengths, gaps, and how each requirement matches. Below 4, it tells you so. |
| **Make my CV for this job** | A CV rewritten for that posting from the facts in your own CV, saved as a PDF. It reorders and rephrases; it never invents experience. |
| **Follow every application** | Each job's status, evaluation, CV, cover letter and notes in one panel. Change a status in two clicks, with Undo. |
| **See what needs you today** | Interview invites and offers from your email, the follow-ups most worth sending, and applications ready to go. |
| **Get a referral** | Top-rated jobs get a button that searches LinkedIn for people you know at that company. |
| **Keep it tidy** | Filter by rating or date. Rejected and skipped jobs stay hidden until you ask for them, and applications that never got an answer can be archived after you review the list. |

![A finished run for Germany: 2 jobs applied to, 1 not applied to, 3 skipped, and one that needs you because of a CAPTCHA](career-ops/job-dashboard/docs/screenshots/auto-apply.png)

| Evaluation | Settings | Phone |
|---|---|---|
| ![An evaluation: score, verdict, strengths, gaps and requirement match](career-ops/job-dashboard/docs/screenshots/evaluation.png) | ![Settings: the job titles, places and salary you're looking for](career-ops/job-dashboard/docs/screenshots/settings.png) | ![The dashboard on a phone](career-ops/job-dashboard/docs/screenshots/phone.png) |

## Download and install

You need:

- A Windows 10 or 11 PC, or a Mac.
- A paid Claude plan (Pro or Max) for the AI parts: rating jobs, writing CVs, applying and reading your CV. The installer sets up Claude Code, the app career-ops uses to talk to Claude, and asks you to sign in once. Finding jobs and tracking work without it.
- About 1 GB of free space and 10 minutes.

### 1. Download

Click **[Download the latest version](https://github.com/RamySouilem/career-ops-dashboard/archive/refs/heads/main.zip)**, then unzip it somewhere you'll keep it, such as your Documents folder. Don't run it from inside the zip.

### 2. Install

**Windows:** open the unzipped folder and double-click **`install-windows.cmd`**. If Windows warns that the file came from the internet, choose **Run** (or **More info**, then **Run anyway**).

**Mac:** open the unzipped folder and double-click **`install-mac.command`**. The first time, macOS blocks it because it came from the internet: open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway** next to its name. (On older macOS, right-click the file and choose **Open** instead.)

The installer shows each step and asks before it installs anything new on your computer:

1. Node.js, which career-ops runs on, if you don't have it.
2. career-ops' own parts.
3. A browser engine for making PDFs.
4. The AI part of career-ops.
5. Claude Code, and the Claude sign-in window.

At the end it puts a **Job search** icon on your desktop and offers to open the dashboard.

### 3. Open it

Double-click **Job search** on your desktop. The dashboard opens in your browser at `http://localhost:4321`. It runs on your computer only; nothing is put online. Keep the small window that opens with it running while you use the dashboard, and close it when you're done.

### Just looking?

After installing, you can try it with sample data first: open a terminal in the `career-ops` folder and run `npm run jobs:demo`. It uses made-up jobs on a temporary copy. **Find, rate and apply** does a pretend run there and sends nothing.

## Your first 15 minutes

The first time you open it, a **Set up your search** checklist walks you through it:

1. **Add your CV.** Upload your CV as a PDF or Word file, or paste the text. The AI turns it into the format career-ops reads, and you check it before it's saved.
2. **Say what you're looking for.** Job titles, the countries and cities you'd work in, remote or on-site, your salary range, and whether you need a visa sponsor. Your CV fills in a first guess.
3. **Pick where to search.** career-ops comes with job boards and about 300 companies. Switch off the ones that don't fit.
4. **Find new jobs, then rate the first one** that looks good.
5. **Search every day** (optional). Choose a time and a daily goal. See [Daily search](career-ops/job-dashboard/README.md#daily-search).
6. **Link your email** (optional), so replies show up on each job. See [Link your email](career-ops/job-dashboard/README.md#link-your-email-optional).

A short tour points out the rest. Press `?` any time to see it again.

## A normal day

1. Open **Job search**. The first tile shows what needs you today.
2. Press **Find new jobs**, and **Rate** the ones worth a closer look.
3. For a job rated 4 or higher, open it and press **Make my CV for this job**.
4. Apply on the company's site yourself, then set the job to **Applied**.

Or let it do all of that: open the map, pick a country and press **Find, rate and apply**. To have new jobs found and rated for you each day, turn on **Settings → Daily search**. The computer must be on, with the dashboard running.

## Before you let it apply

Only two things send applications: the **Find, rate and apply** button, and the daily search if you turn on **Send applications for me**. Everything else prepares things, and you decide what goes out.

- **It doesn't ask first.** It applies to every job it rates above 3, once per company, with your CV, contact details and saved answers. Try it in the [demo](#just-looking) first.
- **It stops for you** at a CAPTCHA, an emailed code, or a question your saved answers don't cover. Those jobs are listed under **Needs you**, with the form link and the finished files.
- **It never makes an account.** A job you can't apply to without a new one is skipped.
- **It needs files the installer doesn't make:** a LaTeX CV and cover letter (`resume.tex`, `cover-letter.tex`), your answers to common questions (`data/application-answers.md`), and LaTeX itself (`pdflatex`). [What they must contain](career-ops/job-dashboard/README.md#how-a-run-applies).
- **It takes a while.** Each rating takes several minutes and uses your Claude plan. Press Stop any time, and **Continue** to carry on.

## Your data stays on your computer

- Your CV, ratings, applications and settings are plain files in the folder you unzipped. You can open, back up or delete them like any other file.
- The dashboard answers only your own computer, not other devices or websites.
- The AI parts send the job posting and your CV to Claude, under your own Claude account, to do the rating or the CV. Finding jobs contacts the job boards you switched on.
- **Find, rate and apply**, and the daily search when it sends for you, also give Claude your contact details and saved answers, and send them with your CV to the companies they apply to.
- Email: the dashboard never reads your mailbox. If you link Gmail, a check you schedule in the Claude app reads job replies and writes them to a file the dashboard shows. You set it up, and you can turn it off.

## When something goes wrong

- **"Your AI tool is not signed in."** Open a terminal, type `claude`, and sign in when it asks. Then press the button again.
- **"Usage limit."** Your Claude plan's limit for now is used up. Try again later.
- **On a Mac, "permission denied" or nothing happens.** Open Terminal, type `bash ` (with a space), drag `install-mac.command` into the window, and press Return.
- **The page won't open.** Make sure the window that opens with **Job search** is still running. If it closed, double-click **Job search** again.
- **A job board shows errors.** Boards change; switch that one off in Settings and the rest keep working.
- **Something else.** Open an issue on this repository with what you pressed and what you saw. Leave out your CV and anything personal.

## For developers

```
career-ops-dashboard/
├── README.md              this page
├── install-windows.cmd    double-click installer for Windows
├── install-mac.command    double-click installer for macOS
└── career-ops/            upstream career-ops, with these additions:
    ├── job-dashboard/     the dashboard (its README covers every feature, the code layout and security)
    └── package.json       jobs:dashboard, jobs:demo and jobs:test scripts
```

Everything in `career-ops/` apart from `job-dashboard/` and those three `package.json` lines is upstream career-ops, unchanged. The dashboard is a dependency-free Node server and a plain HTML, CSS and JavaScript page: see [its README](career-ops/job-dashboard/README.md).

```bash
cd career-ops
npm install
npm run jobs:demo        # sample data, on a temporary copy
npm run jobs:dashboard   # your data
npm run jobs:test
```

**Updating career-ops.** Upstream releases are merged into `career-ops/` with `git fetch https://github.com/career-ops-hq/career-ops main` and `git merge -X subtree=career-ops FETCH_HEAD`. career-ops' built-in updater (`node update-system.mjs`) expects to be the top of its own git checkout, so it does not work in a clone of this repository; a ZIP download can't use it either, which is true of career-ops itself. Download the new ZIP and copy your `cv.md`, `config/`, `modes/_profile.md`, `portals.yml`, `data/`, `reports/` and `output/` over.

How it fits together:

- The dashboard reads the files career-ops writes (`data/applications.md`, `reports/`, `output/`, `config/profile.yml`, `portals.yml`) and follows career-ops' data root rules.
- Every change goes through career-ops' own scripts (`set-status.mjs`, `close-stale.mjs`, `scan.mjs`) or edits one YAML key at a time, keeping your comments.
- AI runs go through career-ops' web app (`web/`), which the dashboard starts on the next port up. That app grants the AI only the tools each kind of run needs, so those runs get no more access than career-ops itself gives them. **Find, rate and apply** and the daily search also start Claude Code themselves, with no tools, or with only a browser window for the form.

For career-ops itself (every mode, the CLI workflow, scoring, the tracker), read [the career-ops README](career-ops/README.md) and [its docs](https://career-ops.org/docs).

## Credits and license

career-ops is by [Santiago Fernández de Valderrama](https://github.com/santifer) and its contributors, under the [MIT License](LICENSE). The dashboard and installers in this fork are by [@RamySouilem](https://github.com/RamySouilem), under the same license. This fork is not an official career-ops release.
