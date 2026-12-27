# <picture><source media="(prefers-color-scheme: dark)" srcset="career-ops/job-dashboard/docs/brand/logo-dark.svg"><img src="career-ops/job-dashboard/docs/brand/logo-light.svg" alt="Shortlist" height="56"></picture>

A job search you run from one page in your browser. I built it for my own search, on top of [career-ops](https://github.com/career-ops-hq/career-ops).

![The dashboard, with a map of Europe and a list of rated jobs](career-ops/job-dashboard/docs/screenshots/dashboard.png)

*The jobs in this picture are made up.*

It checks the job boards you pick and rates jobs from 1 to 5 against your CV. When one looks good, it can write a CV for that posting. You can apply yourself or let it fill in the form. It asks you before each application. If you link your Gmail, replies show up next to the job.

## Install

You need a Mac or a PC with Windows 10 or 11, and a [paid Claude plan](https://claude.com/pricing). It takes about 10 minutes and 1 GB of space. The installer gets everything else, and asks before it adds Node.js or Claude Code.

1. [Download the zip](https://github.com/RamySouilem/career-ops-dashboard/archive/refs/heads/main.zip) and unzip it.
2. Double-click `install-windows.cmd` or `install-mac.command`. Your computer may [block it](GUIDE.md#2-install) the first time.
3. Open **Job search** on your desktop and follow the checklist.

If the install stops with "`npm ci` can only install packages when...", you have an old zip. Download it again.

**Find, rate and apply** looks for jobs in the countries you pick, rates them, and writes a CV and letter for the good ones. Then it waits. Press **Apply** on the ones you want and it sends them. It needs [a few files from you](GUIDE.md#before-you-let-it-apply) first.

Your files stay on your computer, but the AI has to read your CV and the job postings, so those go to Claude. [What gets sent where](GUIDE.md#your-data-stays-on-your-computer).

There's a longer [guide](GUIDE.md), a list of [common problems](GUIDE.md#when-something-goes-wrong), and [notes for developers](GUIDE.md#for-developers).

## Credits

career-ops is by [Santiago Fernández de Valderrama](https://github.com/santifer) and its contributors. The dashboard and installers are by [@RamySouilem](https://github.com/RamySouilem). This isn't an official career-ops release. [MIT License](LICENSE).
