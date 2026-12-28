# <picture><source media="(prefers-color-scheme: dark)" srcset="career-ops/job-dashboard/docs/brand/logo-dark.svg"><img src="career-ops/job-dashboard/docs/brand/logo-light.svg" alt="Shortlist" height="56"></picture>

A job search you run from one page in your browser. I built it for my own search, on top of [career-ops](https://github.com/career-ops-hq/career-ops).

![The dashboard, with a map of Europe and a list of rated jobs](career-ops/job-dashboard/docs/screenshots/dashboard.png)

*The jobs in this picture are made up.*

It checks the job boards you pick and rates jobs from 1 to 5 against your CV. When one looks good, it can write a CV for that posting. You can apply yourself or let it fill in the form. It asks you before each application. If you link your Gmail, replies show up next to the job.

## Start it

You need [Node.js](https://nodejs.org) (the LTS version) and [Git](https://git-scm.com/downloads).

```bash
git clone https://github.com/RamySouilem/career-ops-dashboard
cd career-ops-dashboard
npm start
```

That's all. The first start installs everything and takes about 5 minutes, then the dashboard opens at http://localhost:4321. After that it starts in seconds. Stop it with `Ctrl+C`.

**Just want a look?** `npm run demo` opens it with made-up jobs, ready in under a minute.

**No terminal?** [Download the zip](https://github.com/RamySouilem/career-ops-dashboard/archive/refs/heads/main.zip), unzip it, and double-click `install-windows.cmd` or `install-mac.command`. Your computer may [block it](GUIDE.md#2-install) the first time.

To rate jobs and write CVs you also need [Claude Code](https://code.claude.com/docs/en/quickstart), signed in once, with a [paid Claude plan](https://claude.com/pricing). Everything else works without it. Stuck? See [common problems](GUIDE.md#when-something-goes-wrong).

## Let it apply

**Find, rate and apply** looks for jobs in the countries you pick, rates them, and writes a CV and letter for the good ones. Then it waits. Press **Apply** on the ones you want and it sends them. It needs [a few files from you](GUIDE.md#before-you-let-it-apply) first.

Your files stay on your computer, but the AI has to read your CV and the job postings, so those go to Claude. [What gets sent where](GUIDE.md#your-data-stays-on-your-computer).

There's a longer [guide](GUIDE.md), and [notes for developers](GUIDE.md#for-developers) with the tests.

## Credits

career-ops is by [Santiago Fernández de Valderrama](https://github.com/santifer) and its contributors. The dashboard and installers are by [@RamySouilem](https://github.com/RamySouilem). This isn't an official career-ops release. [MIT License](LICENSE).
