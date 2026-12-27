// The progress of "Find, rate and apply" (lib/auto.mjs): one bar, the jobs in hand,
// the ones that need you, and a count for the rest that opens into its list.
// Loaded before app.js, whose helpers it uses once the page has data.
const NOW = { rating: 'Rating', writing: 'Writing CV', applying: 'Filling form', 'to-apply': 'To apply' };
const YOU = new Set(['ask', 'needs-you', 'unsure']);
const runView = { id: null, html: {}, told: '', list: null, all: false }; // list: the count that is open

/** Where a job stands now: once your list says you applied, it no longer waits on you. */
function runState(i) {
  const row = i.num && data ? byNum(i.num) : null;
  return YOU.has(i.state) && row && !['Evaluated', 'SKIP'].includes(row.status) ? (row.status === 'Discarded' ? 'closed' : 'applied') : i.state;
}
const runScore = (i) => (i.score ? `<b class="num ${scoreCls(i.score)}">${esc(i.score)}</b>` : '');
const runName = (i) => {
  const name = `<span class="co">${esc(i.company || 'Company not given')}</span> <span class="sub" title="${esc(i.title)}">${esc(i.title)}</span>`;
  return i.num ? `<button type="button" class="rname" data-open="${i.num}" title="Open the evaluation">${name}</button>` : name;
};
const runLink = (i) => (safeUrl(i.url) ? `<a class="ibtn" href="${esc(i.url)}" target="_blank" rel="noopener" aria-label="Posting at ${esc(i.company)}" title="Posting">${icon('external')}</a>` : '');

function runYou(i) {
  const folder = i.folder ? `<button type="button" class="ibtn" data-folder="${esc(i.folder)}/cv.pdf" data-co="${esc(i.company)}" aria-label="CV and letter for ${esc(i.company)}" title="CV and letter">${icon('folder')}</button>` : '';
  if (i.state === 'ask') return `<li><div class="rhead">${runName(i)}</div>${runScore(i)}${runLink(i)}
    <p>${i.why ? esc(i.why) : 'CV and letter ready. Apply?'}</p>
    <div class="racts"><button type="button" class="hbtn primary" data-answer="yes" data-num="${i.num}" title="Sends your CV and letter to ${esc(i.company)}">Apply</button>
      <button type="button" class="hbtn" data-answer="no" data-num="${i.num}" title="Leaves it in your list">Don't apply</button>${folder}</div></li>`;
  const unsure = i.state === 'unsure', form = safeUrl(i.formUrl || i.url), asks = i.questions || [];
  const list = `<ul class="rask">${asks.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>`;
  return `<li><div class="rhead">${runName(i)}</div>${runScore(i)}
    ${unsure ? `<p title="${esc(i.why || '')}"><b>May already be sent.</b> Check your email first.</p>` : `<p>${esc(i.why || '')}</p>`}
    ${!asks.length ? '' : asks.length < 3 ? list : `<details class="rmore"><summary>${asks.length} questions</summary>${list}</details>`}
    <div class="racts">${form ? `<a class="hbtn" href="${esc(form)}" target="_blank" rel="noopener">Open form</a>` : ''}
      ${i.num ? `<button type="button" class="hbtn" data-sent="${i.num}" title="Marks it as applied in your list">${icon('check')}I applied</button>` : ''}
      ${folder}</div></li>`;
}
const runLine = (i, note, mark = '') => `<li><div class="rhead">${runName(i)}<span class="rnote">${mark}${note}</span></div>${runScore(i)}${runLink(i)}</li>`;
const minutes = (ms) => { const m = Math.floor(ms / 6e4); return m < 1 ? '<1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const runBtn = (act, title, path) => `<button type="button" class="ibtn" data-run="${act}" aria-label="${title}" title="${title}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${path}</svg></button>`;

/** Time left at the pace this run really has: the gaps between the jobs it finished. Null until it has finished four. */
function runLeft(items, left, since) {
  const ends = items.filter((i) => ENDED.has(i.state) && i.at > since).map((i) => i.at).sort((a, b) => a - b);
  if (ends.length < 4 || !left) return null;
  const min = (ends.at(-1) - ends[0]) / (ends.length - 1) * left / 6e4;
  return min < 55 ? `about ${Math.max(5, Math.round(min / 5) * 5)} min left` : `about ${Math.round(min / 60)} h left`;
}
const ENDED = new Set(['rated', 'ready', 'failed', 'applied', 'closed', 'ask', 'needs-you', 'unsure']);
/** The run to show: this task, or the last run while its applications wait for your yes. */
const runJob = () => (job?.kind === 'auto' ? job : job?.asking);

function renderRun(job) {
  const el = $('run');
  const show = job?.kind === 'auto' && job.run && (job.state === 'running' || localStorage.getItem('workSeen') !== String(job.id));
  el.hidden = !show;
  if (!show) return;
  if (runView.id !== job.id || !el.childElementCount) {
    Object.assign(runView, { id: job.id, html: {}, list: null, all: false });
    el.innerHTML = `<div class="rtop"><h2></h2><span class="rbrief"></span><span class="acts"></span>${runBtn('fold', 'Details', '<path d="m6 9 6 6 6-6"/>')}</div>
      <div class="rbar" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100"><i><i></i></i><i><i></i></i><i><i></i></i></div>
      <div class="rcap"><p class="rnow" role="status"></p><span class="rtime"></span></div>
      ${['go', 'now', 'you', 'lists', 'list'].map((p) => `<div data-part="${p}"></div>`).join('')}`;
  }
  const { run } = job, items = run.items || [], on = job.state === 'running';
  runView.places = job.meta?.places || [];
  runView.daily = Boolean(job.meta?.daily);
  const at = (...states) => items.filter((i) => states.includes(runState(i)));
  // Only what changed is redrawn, so an opened list stays where you scrolled it and the keyboard keeps its place
  const put = (sel, html) => { if (runView.html[sel] !== html) { runView.html[sel] = html; el.querySelector(sel).innerHTML = html; } };
  const names = job.title.replace(/^Find, rate and apply: /, ''), { places } = runView;
  put('h2', esc(places.length > 2 ? `${places.length} ${places.some((p) => p.includes('-')) ? 'places' : 'countries'}` : names));
  el.querySelector('h2').title = names;
  put('.acts', on ? runBtn('stop', 'Stop', '<rect x="6" y="6" width="12" height="12"/>') : runBtn('close', 'Close', '<path d="M18 6 6 18M6 6l12 12"/>'));

  // One bar in three steps: find the jobs, read the postings, rate and apply
  const doing = at('rating', 'writing', 'applying'), waiting = [...at('to-apply'), ...at('to-rate', 'found')], sent = at('applied'), passed = at('passed'), low = at('rated', 'failed', 'closed');
  const you = items.filter((i) => YOU.has(runState(i))).sort((a, b) => (b.state === 'ask') - (a.state === 'ask'));
  const stage = ['find', 'look', 'rate', 'done'].indexOf(run.stage), fit = items.length - passed.length, left = doing.length + waiting.length;
  const read = items.filter((i) => i.state !== 'found').length;
  const share = (n, of) => (of ? n / of : 1);
  const steps = [stage > 0 ? 1 : 0, stage > 1 ? 1 : stage === 1 ? share(read, items.length) : 0, stage > 2 ? 1 : stage === 2 ? share(fit - left, fit) : 0];
  const step = on ? steps.findIndex((n) => n < 1) : -1;
  el.querySelectorAll('.rbar > i').forEach((i, k) => { i.className = k === step ? 'on' : ''; i.firstElementChild.style.width = `${steps[k] * 100}%`; });
  el.querySelector('.rbar').setAttribute('aria-valuenow', Math.round((steps[0] + steps[1] + steps[2] * 6) / 8 * 100));

  const spin = '<span class="spin" aria-hidden="true"></span>', count = `<b>${fit - left}</b> of ${fit} done`;
  const ended = /has reached its limit/.test(job.error || '') ? 'Paused at your Claude limit' : esc((job.error || 'Stopped').replace(/\s*Press the button again.*$/, '').replace(/\.$/, ''));
  put('.rnow', on ? (stage < 1 ? `${spin}Checking job boards` : stage === 1 ? `${spin}Reading <b>${read}</b> of ${items.length}` : count)
    : job.state === 'done' ? (items.length ? `${icon('check')}${run.met ? `Goal of ${run.goal} reached` : 'Done'}` : 'No new jobs') : ended);
  put('.rtime', on ? (stage === 2 && runLeft(items, left, job.startedAt)) || minutes(Date.now() - job.startedAt) : stage === 2 ? count : minutes(job.endedAt - job.startedAt));
  el.querySelector('.rcap').title = [`Running for ${minutes((job.endedAt || Date.now()) - job.startedAt)}`, run.scanError && 'Job boards unreachable; used jobs found earlier', run.failed && `${run.failed} ${run.failed === 1 ? 'board' : 'boards'} didn't answer`].filter(Boolean).join('. ');
  // Folded, it still says when a job needs you
  put('.rbrief', you.length ? `<b>${you.length} need${you.length === 1 ? 's' : ''} you</b>` : stage === 2 ? `${fit - left} of ${fit}` : '');
  runFold();
  put('[data-part="go"]', on || job.state === 'done' ? '' : `<button type="button" class="hbtn primary" data-run="resume">Continue</button>${run.auto === true && run.send !== false ? '<span>Applies above 3 without asking</span>' : ''}`);

  // The jobs in hand, with how long each has taken so far
  put('[data-part="now"]', on && doing.length ? `<ul class="rlist">${doing.map((i) => runLine(i, `${NOW[i.state]}${i.at ? ` · ${minutes(Date.now() - i.at)}` : ''}`, spin)).join('')}</ul>` : '');
  put('[data-part="you"]', you.length ? `<h3>Needs you <span class="count">${you.length}</span></h3><ul class="rlist you">${(runView.all ? you : you.slice(0, 3)).map(runYou).join('')}</ul>${you.length > 3 && !runView.all ? `<button type="button" class="tmore" data-run="all">Show all ${you.length}</button>` : ''}` : '');

  // Four counts; press one for its jobs
  const why = (i) => esc(i.why || (runState(i) === 'closed' ? 'no longer open' : ''));
  const ok = `<span class="ok">${icon('check')}</span>`;
  const lists = {
    waiting: ['Waiting', waiting, (i) => runLine(i, i.state === 'to-apply' ? NOW[i.state] : '')],
    sent: run.send === false ? ['Ready for you', at('ready'), (i) => runLine(i, 'Rated above 3', ok)] : ['Applied', sent, (i) => runLine(i, i.state === 'applied' ? (i.why ? esc(i.why) : 'Sent') : 'By you', ok)],
    low: ['Not applied', low, (i) => runLine(i, why(i))],
    passed: ['Skipped', passed, (i) => runLine(i, why(i))],
  };
  if (runView.list && !lists[runView.list][1].length) runView.list = null;
  const focused = el.contains(document.activeElement) && document.activeElement.dataset.list;
  put('[data-part="lists"]', items.length ? Object.entries(lists).map(([k, [name, list]]) => `<button type="button" data-list="${k}" aria-expanded="${runView.list === k}"${list.length ? '' : ' disabled'}><b>${list.length}</b><span>${name}</span></button>`).join('') : '');
  if (focused) el.querySelector(`[data-list="${focused}"]`)?.focus();
  const [, shownJobs, line] = lists[runView.list] || [null, []];
  put('[data-part="list"]', shownJobs.length ? `<ul class="rlist">${shownJobs.map(line).join('')}</ul>` : '');

  // Tell someone who isn't looking: a job that needs them, and the end of the run
  const tell = `${job.id}:${job.state}:${you.length}`;
  if (runView.told.startsWith(`${job.id}:`) && runView.told !== tell && document.hidden && typeof canNotify !== 'undefined' && canNotify && Notification.permission === 'granted' && localStorage.getItem('notify') !== 'off') {
    const more = you.length > Number(runView.told.split(':')[2]);
    const newest = you.reduce((a, b) => (b.at > (a?.at || 0) ? b : a), you[0]);
    if (more || !on) new Notification(more ? `${newest.company} needs you` : job.title, { body: more ? newest.why || 'Ready to apply. Waiting for your OK.' : `${run.send === false ? `${at('ready').length} ready for you` : `${sent.length} applied`}, ${you.length} waiting on you`, tag: 'job-run' }).onclick = () => window.focus();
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
  if (b.dataset.run === 'all') { runView.all = true; return renderRun(runJob()); }
  if (b.dataset.list) { runView.list = runView.list === b.dataset.list ? null : b.dataset.list; return renderRun(runJob()); }
  if (b.dataset.run === 'stop') return busy(b, async () => { try { await api('/api/job/stop', {}); } catch (x) { toast(`Could not stop: ${x.message}`); } await pollJob(); });
  if (b.dataset.run === 'resume') return busy(b, () => (runView.daily ? startJob('/api/daily/resume', {}, 'the search') : startJob('/api/auto', { places: runView.places }, 'the run')));
  if (b.dataset.run === 'close') { localStorage.setItem('workSeen', String(runView.id)); $('run').hidden = true; return; }
  if (b.dataset.open) return openPreview(Number(b.dataset.open), 'report');
  if (b.dataset.answer) return busy(b, async () => {
    try { job = await api('/api/auto/answer', { num: Number(b.dataset.num), yes: b.dataset.answer === 'yes' }); localStorage.removeItem('workSeen'); renderWork(); }
    catch (x) { toast(`Not done: ${x.message}`); }
    await pollJob();
  });
  if (b.dataset.folder) return busy(b, () => reveal(b.dataset.folder, b.dataset.co));
  if (b.dataset.sent) return busy(b, async () => { await postStatus({ num: Number(b.dataset.sent), status: 'Applied', note: 'applied by hand' }, 'Marked as applied'); await pollJob(); });
};
document.getElementById('mapAuto').onclick = (e) => busy(e.currentTarget, async () => {
  if (await startJob('/api/auto', { places: jobMap.areas() }, 'the run')) $('run').scrollIntoView({ block: 'nearest' });
});
