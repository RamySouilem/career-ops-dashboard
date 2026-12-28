# Shortlist guide

The long version of the [front page](README.md).

[What it does](#what-you-can-do-with-it) · [Install](#download-and-install) · [First 15 minutes](#your-first-15-minutes) · [A normal day](#a-normal-day) · [Before you let it apply](#before-you-let-it-apply) · [Your data](#your-data-stays-on-your-computer) · [Problems](#when-something-goes-wrong) · [Developers](#for-developers)

*The jobs in the screenshots are made up.*

## What you can do with it

| | |
|---|---|
| **Find, rate and apply** | Pick countries on the map and press one button. It finds jobs there, rates them, and writes a CV and letter for every one above 3. Then it asks you before it applies to each one. Forms it can't finish are left for you. Needs [extra setup](#before-you-let-it-apply). |
| **Search every day** | Finds and rates new jobs at a time you set, until it reaches your daily goal. It's off until you turn it on. Preparing applications for your OK is a second switch, also off. |
| **See where the jobs are** | A map of your jobs by country, and by region in 16 countries. Click a place to see only the jobs there. |
| **Find new jobs** | Checks the job boards, searches and companies you switched on and lists what's new since last time. This part doesn't use the AI, so it costs nothing. |
| **Rate a job** | Paste a job link or description. The AI compares it with your CV, scores it from 1 to 5, and shows what fits and what's missing. |
| **Make my CV for this job** | Rewrites your CV for that posting and saves it as a PDF. Every line is checked against your own CV before the PDF is made. |
| **Follow every application** | Each job's status, evaluation, CV, cover letter and notes in one panel. Change a status in two clicks, with Undo. |
| **See what needs you today** | Interview invites and offers from your email, a few follow-ups to send, and applications that are ready. |
| **Get a referral** | Top-rated jobs get a button that searches LinkedIn for people you know at that company. |
| **Keep it tidy** | Filter by rating or date. Rejected and skipped jobs are hidden until you ask for them. You can archive applications that never got an answer. |

![A finished run for Germany: 1 job applied to after a yes, and 2 with the CV and letter ready, each with an Apply and a Don't apply button](career-ops/job-dashboard/docs/screenshots/auto-apply.png)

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
2. The dashboard, a browser engine for making PDFs, and the AI part of career-ops.
3. Claude Code, and the Claude sign-in window.

At the end it puts a **Job search** icon on your desktop and offers to open the dashboard.

### 3. Open it

Double-click **Job search** on your desktop. The dashboard opens in your browser at `http://localhost:4321`. A small window opens with it. Leave that running while you use the dashboard, and close it when you're done.

### Just looking?

You can try it with made-up jobs first. With Node.js installed, open a terminal in the folder you unzipped and run `npm run demo`. You can press **Find, rate and apply** there too. It only pretends, and sends nothing.

## Your first 15 minutes

The first time you open it, a **Set up your search** checklist walks you through it:

1. **Add your CV.** Upload your CV as a PDF or Word file, or paste the text. The AI turns it into the format career-ops reads, and you check it before it's saved.
2. **Say what you're looking for.** Job titles, the countries and cities you'd work in, remote or on-site, your salary range, and whether you need a visa sponsor. Your CV fills in a first guess.
3. **Pick where to search.** career-ops comes with job boards and about 300 companies. Switch off the ones that don't fit.
4. **Find new jobs, then rate the first one** that looks good.
5. **Search every day** (optional). Choose a time and a daily goal. See [Daily search](career-ops/job-dashboard/README.md#daily-search).
6. **Link your email** (optional), so replies show up on each job. See [Link your email](career-ops/job-dashboard/README.md#link-your-email-optional).

After that there's a short tour. Press `?` to see it again.

## A normal day

1. Open **Job search**. The first tile shows what needs you today.
2. Press **Find new jobs**, and **Rate** the ones worth a closer look.
3. For a job rated 4 or higher, open it and press **Make my CV for this job**.
4. Apply on the company's site yourself, then set the job to **Applied**.

If you'd rather it did most of that, open the map, pick a country and press **Find, rate and apply**. Good matches show up under **Needs you** with their CV and letter ready. Press **Apply** to send one, or **Don't apply** to leave it in your list. For a search every day, turn on **Settings → Daily search**. It only runs while your computer is on and the dashboard is running.

## Before you let it apply

Two things prepare applications: the **Find, rate and apply** button, and the daily search if you turn on **Prepare applications for me**.

- It asks before each application. The CV and letter are written first, so you can read them before you press **Apply**. Try it in the [demo](#just-looking).
- When you press **Apply**, it sends a real application with your CV, contact details and saved answers. It picks one job per company, rated above 3.
- It stops at a CAPTCHA, an emailed code, or a question your saved answers don't cover. Those jobs are listed under **Needs you**, with the form link and the finished files.
- It never makes an account. If a job needs a new one, it skips the job.
- It needs files the installer doesn't make: a LaTeX CV and cover letter (`resume.tex`, `cover-letter.tex`), your answers to common questions (`data/application-answers.md`), and LaTeX itself (`pdflatex`). [What they must contain](career-ops/job-dashboard/README.md#how-a-run-applies).
- It's slow. Each rating takes several minutes and uses your Claude plan. You can press Stop and pick it up later with **Continue**.

## Your data stays on your computer

- Your CV, ratings, applications and settings are plain files in the folder you unzipped. You can open, back up or delete them like any other file.
- Other devices and websites can't open the dashboard.
- To rate a job or write a CV, the AI sends the posting and your CV to Claude, under your own account. Finding jobs contacts the job boards you switched on.
- **Find, rate and apply**, and the daily search when it prepares applications, also give Claude your contact details and saved answers, and send them with your CV to the companies they apply to.
- The dashboard never opens your mailbox. If you link Gmail, a task you schedule in the Claude app reads the replies and saves them to a file, and the dashboard shows that file.

## When something goes wrong

- **`npm` or `node` is "not recognized" or "not found".** Node.js isn't installed, or the terminal was open while you installed it. Get the LTS version from [nodejs.org](https://nodejs.org), then open a new terminal.
- **PowerShell says "running scripts is disabled on this system".** Type `npm.cmd start` instead of `npm start`, or use Command Prompt.
- **"Port 4321 is already in use".** The dashboard is probably running already: open http://localhost:4321.
- **The installer stops at step 4 with "`npm ci` can only install packages when your package.json and package-lock.json are in sync".** That was a mistake in older downloads, not your computer or your internet. [Download the latest version](https://github.com/RamySouilem/career-ops-dashboard/archive/refs/heads/main.zip) and run the installer in the new folder.
- **The installer stops somewhere else.** Read the lines just above the message. If they mention the network, check your connection. It's safe to run the installer again: it skips what is already done.
- **"Your AI tool is not signed in."** Open a terminal, type `claude`, and sign in when it asks. Then press the button again.
- **"Usage limit."** You've used up your Claude plan for now. Try again later.
- **On a Mac, "permission denied" or nothing happens.** Open Terminal, type `bash ` (with a space), drag `install-mac.command` into the window, and press Return.
- **The page won't open.** Make sure the window that opens with **Job search** is still running. If it closed, double-click **Job search** again.
- **A job board shows errors.** Switch that one off in Settings. The others keep working.
- **Something else.** Open an issue on this repository with what you pressed and what you saw. Leave out your CV and anything personal.

## For developers

```
career-ops-dashboard/
├── README.md              the front page
├── GUIDE.md               this page
├── package.json           npm start, npm run demo, npm test
├── .github/workflows/     the tests that run on every pull request
├── install-windows.cmd    double-click installer for Windows
├── install-mac.command    double-click installer for macOS
└── career-ops/            upstream career-ops, with these additions:
    ├── job-dashboard/     the dashboard (its README covers every feature, the code layout and security)
    └── package.json       jobs:dashboard, jobs:demo and jobs:test scripts
```

Everything in `career-ops/` apart from `job-dashboard/`, those three `package.json` lines and a corrected `web/package-lock.json` is upstream career-ops, unchanged. The dashboard is a dependency-free Node server and a plain HTML, CSS and JavaScript page: see [its README](career-ops/job-dashboard/README.md).

From the top folder:

```bash
npm start              # your data; installs what is missing first
npm run demo           # sample data, on a temporary copy
npm test               # the quick tests, about 10 seconds
npm run test:browser   # the page in a real browser, after npm start has downloaded one
```

All four go through `career-ops/job-dashboard/start.mjs` or the tests beside it. After a `git pull`, `npm start` installs again only what changed. On every pull request GitHub starts a fresh clone the same way on Windows, macOS and Linux, and runs the Windows installer.

To use data from another career-ops folder, set `CAREER_OPS_ROOT` to that folder before `npm start`.

**Updating career-ops.** After a merge, run `npm ci` in `career-ops/web`. If it says the lock file is out of sync, run `npm install` there and commit the new `package-lock.json`, or new installs fall back to unpinned versions. Upstream releases are merged into `career-ops/` with `git fetch https://github.com/career-ops-hq/career-ops main` and `git merge -X subtree=career-ops FETCH_HEAD`. career-ops' built-in updater (`node update-system.mjs`) expects to be the top of its own git checkout, so it does not work in a clone of this repository; a ZIP download can't use it either, which is true of career-ops itself. Download the new ZIP and copy your `cv.md`, `config/`, `modes/_profile.md`, `portals.yml`, `data/`, `reports/` and `output/` over.

How it fits together:

- The dashboard reads the files career-ops writes (`data/applications.md`, `reports/`, `output/`, `config/profile.yml`, `portals.yml`) and follows career-ops' data root rules.
- Every change goes through career-ops' own scripts (`set-status.mjs`, `close-stale.mjs`, `scan.mjs`) or edits one YAML key at a time, keeping your comments.
- AI runs go through career-ops' web app (`web/`), which the dashboard starts on the next port up. That app grants the AI only the tools each kind of run needs, so those runs get no more access than career-ops itself gives them. **Find, rate and apply** and the daily search also start Claude Code themselves, with no tools, or with only a browser window for the form.

For career-ops itself (every mode, the CLI workflow, scoring, the tracker), read [the career-ops README](career-ops/README.md) and [its docs](https://career-ops.org/docs).
