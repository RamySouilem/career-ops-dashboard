// The demo's "Find, rate and apply": the real run and its rules (auto.mjs), with pretend steps.
// Nothing here opens a job board, an AI or a form. The jobs and what happens to each are in
// demo/run.json, and everything is written to the demo's temporary copy (context.mjs).
import { appendFileSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, slug } from './context.mjs';
import { step } from './engine.mjs';
import { setStatus, state } from './tracker.mjs';

const JOBS = new Map(JSON.parse(readFileSync(join(ROOT, 'run.json'), 'utf8')).map((job) => [job.url, job]));
const today = () => new Date().toLocaleDateString('sv');
const SPEED = Number(process.env.DEMO_SPEED) || 1; // 10 = ten times as fast, for tests

/** A pretend wait that ends at once when the run is stopped. */
const wait = (seconds, signal) => new Promise((done, stop) => {
  if (signal.aborted) return stop(new Error('Stopped.'));
  const end = () => { clearTimeout(timer); stop(new Error('Stopped.')); };
  const timer = setTimeout(() => { signal.removeEventListener('abort', end); done(); }, (seconds * 1000) / SPEED);
  signal.addEventListener('abort', end, { once: true });
});

const evaluation = (job, num) => `# Evaluation: ${job.company} — ${job.title}

**Date:** ${today()}
**URL:** ${job.url}
**Score:** ${job.score}/5
**Legitimacy:** High Confidence

---

## Machine Summary

\`\`\`yaml
company: "${job.company}"
role: "${job.title}"
score: ${job.score}
legitimacy_tier: "High Confidence"
final_decision: "${job.score > 3 ? 'Apply' : 'Skip'}"
hard_stops: []
soft_gaps:
  - "${job.gap}"
top_strengths:
  - "${job.strength}"
risk_level: "Low"
confidence: "High"
\`\`\`

## A) Role Summary

| Field | Value |
|---|---|
| Location | ${job.location} |
| TL;DR | ${job.about} |

## B) Match with CV

| Requirement | Match | Evidence |
|---|---|---|
| ${job.strength} | ✅ Strong | In the demo CV. |
| ${job.gap} | ⚠️ Partial | Not in the demo CV. |

## Recommendation

**${job.score > 3 ? 'Apply' : 'Skip'}.** ${job.about}

## Job Description (archived verbatim)

Demo posting text for job ${num}.
`;

export const demo = {
  async scan(j) {
    step(j, 'Checking your job boards and companies');
    await wait(3, j.abort.signal);
    return { added: JOBS.size, failed: 0 };
  },
  async look(items, signal) {
    await wait(3, signal);
    return items.map(({ url }) => { const { look } = JOBS.get(url); return look === 'closed' ? { closed: true } : { rate: !look, why: look || '' }; });
  },
  async rate(j, { url }) {
    const job = JOBS.get(url);
    for (const text of ['Reading the job posting', 'Reading your CV and profile', 'Writing the evaluation']) { step(j, text); await wait(2, j.abort.signal); }
    const num = Math.max(0, ...state().rows.map((r) => r.num)) + 1, id = String(num).padStart(3, '0');
    const report = `reports/${id}-${slug(job.company)}-${today()}.md`;
    writeFileSync(join(ROOT, report), evaluation(job, num));
    appendFileSync(join(ROOT, 'data', 'applications.md'), `| ${num} | ${today()} | ${job.company} | ${job.title} | ${job.score}/5 | ${job.score > 3 ? 'Evaluated' : 'SKIP'} | ❌ | [${id}](../${report}) | Demo run. | ${job.url} |\n`);
    return report;
  },
  async docs(item, signal) {
    await wait(4, signal);
    const folder = `output/applications-${today()}/${slug(`${item.company} ${item.num}`)}`, sample = 'output/applications-2026-12-14/kestrel-analytics';
    mkdirSync(join(ROOT, folder), { recursive: true });
    for (const f of ['cv.pdf', 'cover-letter.pdf']) copyFileSync(join(ROOT, sample, f), join(ROOT, folder, f));
    writeFileSync(join(ROOT, folder, 'notes.md'), `# ${item.company}: ${item.title}\n\n- **Evaluation:** ${item.report}\n`);
    return { folder };
  },
  async send(item, signal, onStep) {
    const { needs } = JOBS.get(item.url);
    for (const text of ['Opening the form', 'Filling in the form', 'Attaching your CV']) { onStep(text); await wait(2, signal); }
    return needs ? { state: 'needs-you', reason: needs.why, questions: needs.questions || [], formUrl: item.url } : { state: 'applied', confirmation: 'Thank you for applying.' };
  },
  outcome() {},
  status: setStatus,
  state,
};
