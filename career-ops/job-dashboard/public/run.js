// The progress of "Find, rate and apply" (lib/auto.mjs): four stages with their counts, what is
// happening now, and where every job stands, with the ones that need you first.
// Loaded before app.js, whose helpers it uses once the page has data.
const NOW = { rating: 'Rating', writing: 'Writing CV', applying: 'Filling form', 'to-apply': 'To apply' };
const YOU = new Set(['needs-you', 'unsure']);
const runView = { id: null, html: {}, told: '' };

/** Where a job stands now: once your list says you applied, it no longer waits on you. */
function runState(i) {
  const row = i.num && data ? byNum(i.num) : null;
  return YOU.has(i.state) && row && !['Evaluated', 'SKIP'].includes(row.status) ? (row.status === 'Discarded' ? 'closed' : 'applied') : i.state;
}
const runScore = (i) => (i.score ? `<b class="num ${scoreCls(i.score)}">${esc(i.score)}</b>` : '');
const runName = (i) => `<span class="co">${esc(i.company || 'Company not given')}</span> <span class="sub" title="${esc(i.title)}">${esc(i.title)}</span>`;
const FILE_ICON = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h6"/></svg>';
const runLinks = (i) => `${i.num ? `<button type="button" class="ibtn" data-open="${i.num}" aria-label="Evaluation of ${esc(i.company)}" title="Evaluation">${FILE_ICON}</button>` : ''}${safeUrl(i.url) ? `<a class="ibtn" href="${esc(i.url)}" target="_blank" rel="noopener" aria-label="Posting at ${esc(i.company)}" title="Posting">${icon('external')}</a>` : ''}`;

function runYou(i) {
  const unsure = i.state === 'unsure';
  return `<li><div class="rhead">${runName(i)}</div>${runScore(i)}<span class="rlinks">${runLinks(i)}</span>
    <p>${unsure ? '<b>May already be sent.</b> Check your email first. ' : ''}${esc(i.why || '')}</p>
    ${i.questions?.length ? `<ul class="rask">${i.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>` : ''}
    <div class="racts">${safeUrl(i.formUrl || i.url) ? `<a class="hbtn" href="${esc(i.formUrl || i.url)}" target="_blank" rel="noopener">${icon('external')}Form</a>` : ''}
      ${i.folder ? `<button type="button" class="hbtn" data-folder="${esc(i.folder)}/cv.pdf" data-co="${esc(i.company)}" title="CV and letter">${icon('folder')}CV</button>` : ''}
      ${i.num ? `<button type="button" class="hbtn" data-sent="${i.num}" title="I've applied">${icon('check')}I applied</button>` : ''}</div></li>`;
}
const runLine = (i, note, mark = '') => `<li><div class="rhead">${runName(i)}<span class="rnote">${mark}${note}</span></div>${runScore(i)}<span class="rlinks">${runLinks(i)}</span></li>`;
const runTime = (j) => { const m = Math.floor(((j.endedAt || Date.now()) - j.startedAt) / 6e4); return m < 1 ? '<1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const runBtn = (act, title, path) => `<button type="button" class="ibtn" data-run="${act}" aria-label="${title}" title="${title}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${path}</svg></button>`;

function renderRun(job) {
  const el = $('run');
  const show = job?.kind === 'auto' && job.run && (job.state === 'running' || localStorage.getItem('workSeen') !== String(job.id));
  el.hidden = !show;
  if (!show) return;
  if (runView.id !== job.id || !el.childElementCount) {
    runView.id = job.id; runView.html = {};
    el.innerHTML = `<div class="rtop"><h2></h2><span class="count"></span><span class="rtime"></span><span class="acts"></span>${runBtn('fold', 'Details', '<path d="m6 9 6 6 6-6"/>')}</div>
      <ol class="rstages"></ol><p class="rnow" role="status"></p>${['now', 'you', 'sent', 'queue', 'low', 'passed'].map((p) => `<div data-part="${p}"></div>`).join('')}`;
  }
  const { run } = job, items = run.items || [], on = job.state === 'running';
  runView.places = job.meta?.places || [];
  const at = (...states) => items.filter((i) => states.includes(runState(i)));
  // Only what changed is redrawn, so an opened list stays open and the keyboard keeps its place
  const put = (sel, html) => { if (runView.html[sel] !== html) { runView.html[sel] = html; el.querySelector(sel).innerHTML = html; } };
  put('h2', esc(job.title.replace(/^Find, rate and apply: /, '')));
  put('.rtime', runTime(job));
  put('.acts', on ? runBtn('stop', 'Stop', '<rect x="6" y="6" width="12" height="12"/>')
    : `${job.state === 'done' ? '' : runBtn('resume', 'Resume: finds, rates and applies above 3 without asking', '<path d="M7 4v16l13-8z"/>')}${runBtn('close', 'Close', '<path d="M18 6 6 18M6 6l12 12"/>')}`);

  // Four figures. The bar over each fills as its step gets through the jobs.
  const passed = at('passed'), toRate = at('to-rate', 'rating'), sent = at('applied'), you = items.filter((i) => YOU.has(runState(i)));
  // Folded, it still says when a job needs you
  put('.rtop .count', you.length ? `${you.length} need${you.length === 1 ? 's' : ''} you` : '');
  runFold();
  const stage = ['find', 'look', 'rate', 'done'].indexOf(run.stage), fit = items.length - passed.length;
  const read = items.filter((i) => i.state !== 'found').length, rated = items.filter((i) => i.score).length, left = toRate.length + at('to-apply', 'writing', 'applying').length;
  const share = (n, of) => (of ? Math.round((n / of) * 100) : 100);
  const stages = [
    ['Found', stage > 0 ? items.length : '–', stage > 0 ? 100 : 0],
    ['Fit', stage > 1 ? fit : '–', stage > 1 ? 100 : stage === 1 ? share(read, items.length) : 0],
    ['Rated', stage > 1 ? rated : '–', stage > 1 ? share(fit - toRate.length, fit) : 0],
    ['Applied', stage > 1 ? sent.length : '–', stage > 2 ? 100 : stage === 2 ? share(fit - left, fit) : 0],
  ];
  const now = on ? stages.findIndex(([, , pct]) => pct < 100) : -1;
  put('.rstages', stages.map(([name, n, pct], k) => `<li class="${k === now ? 'on' : ''}"${k === now ? ' aria-current="step"' : ''}><i><i style="width:${pct}%"></i></i><b class="${n ? '' : 'zero'}">${n}</b><span>${name}</span></li>`).join(''));

  // The job in hand; a step without one (checking boards, reading postings) says its own name
  const spin = '<span class="spin" aria-hidden="true"></span>', doing = at('rating', 'writing', 'applying');
  put('[data-part="now"]', on && doing.length ? `<ul class="rlist">${doing.map((i) => runLine(i, NOW[i.state], spin)).join('')}</ul>` : '');
  put('.rnow', on ? (doing.length ? '' : `${spin}${stage < 1 ? 'Checking boards' : stage === 1 ? `Reading ${read}/${items.length}` : 'Next job'}`)
    : job.state === 'done' ? (items.length ? `${icon('check')}Done` : 'No new jobs') : esc(job.error === 'Stopped.' ? 'Stopped' : job.error || 'Stopped'));
  put('[data-part="you"]', you.length ? `<h3>Needs you <span class="count">${you.length}</span></h3><ul class="rlist you">${you.map(runYou).join('')}</ul>` : '');
  put('[data-part="sent"]', sent.length ? `<h3>Applied <span class="count">${sent.length}</span></h3><ul class="rlist">${sent.map((i) => runLine(i, i.state === 'applied' ? (i.why ? esc(i.why) : 'Sent') : 'By you', `<span class="ok">${icon('check')}</span>`)).join('')}</ul>` : '');
  const fold = (part, name, list, note) => {
    const open = el.querySelector(`[data-part="${part}"] details`)?.open;
    put(`[data-part="${part}"]`, list.length ? `<details class="sec"${open ? ' open' : ''}><summary>${name} <span class="count">${list.length}</span></summary><ul class="rlist">${list.map((i) => runLine(i, esc(note(i)))).join('')}</ul></details>` : '');
  };
  const why = (i) => i.why || (runState(i) === 'closed' ? 'no longer open' : '');
  fold('queue', 'Queue', [...at('to-apply'), ...at('to-rate')], (i) => (i.state === 'to-apply' ? NOW[i.state] : ''));
  fold('low', 'Not applied', at('rated', 'failed', 'closed'), why);
  fold('passed', 'Skipped', passed, why);
  const notes = [run.scanError && 'Job boards unreachable; used jobs found earlier.', run.failed && `${run.failed} ${run.failed === 1 ? 'board' : 'boards'} didn't answer.`].filter(Boolean).join(' ');
  el.querySelector('.rstages').title = notes;

  // Tell someone who isn't looking: a job that needs them, and the end of the run
  const tell = `${job.id}:${job.state}:${you.length}`;
  if (runView.told.startsWith(`${job.id}:`) && runView.told !== tell && document.hidden && typeof canNotify !== 'undefined' && canNotify && Notification.permission === 'granted' && localStorage.getItem('notify') !== 'off') {
    const more = you.length > Number(runView.told.split(':')[2]);
    if (more || !on) new Notification(more ? `${you.at(-1).company} needs you` : job.title, { body: more ? you.at(-1).why || '' : `${sent.length} applied, ${you.length} waiting on you`, tag: 'job-run' }).onclick = () => window.focus();
  }
  runView.told = tell;
}

function runFold() {
  $('run').classList.toggle('folded', folded.has('run'));
  $('run').querySelector('[data-run="fold"]').setAttribute('aria-expanded', !folded.has('run'));
}

document.getElementById('run').onclick = async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.run === 'fold') { setFold('run', !folded.has('run')); return runFold(); }
  if (b.dataset.run === 'stop') { b.disabled = true; try { await api('/api/job/stop', {}); } catch (x) { toast(`Could not stop: ${x.message}`); } return pollJob(); }
  if (b.dataset.run === 'resume') { b.disabled = true; await startJob('/api/auto', { places: runView.places }, 'the run'); b.disabled = false; return; }
  if (b.dataset.run === 'close') { localStorage.setItem('workSeen', String(runView.id)); $('run').hidden = true; return; }
  if (b.dataset.open) return openPreview(Number(b.dataset.open), 'report');
  if (b.dataset.folder) return reveal(b.dataset.folder, b.dataset.co);
  if (b.dataset.sent) { b.disabled = true; await postStatus({ num: Number(b.dataset.sent), status: 'Applied', note: 'applied by hand' }, 'Marked as applied'); b.disabled = false; pollJob(); }
};
document.getElementById('mapAuto').onclick = async (e) => {
  const b = e.currentTarget;
  b.disabled = true;
  if (await startJob('/api/auto', { places: jobMap.countries() }, 'the run')) $('run').scrollIntoView({ block: 'nearest' });
  b.disabled = false;
};
