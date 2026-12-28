// Icons: one stroke family (24px grid, 2px stroke)
const ICON = {
  people: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  half: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16" /><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  belloff: '<path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7M10.3 21a1.94 1.94 0 0 0 3.4 0M2 2l20 20"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
};
const icon = (n) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const ORDER = ['Offer', 'Interview', 'Assessment', 'Responded', 'Applied', 'Speculative', 'Evaluated', 'Hired', 'Rejected', 'Discarded', 'SKIP'];
// Email reply signals (from the Gmail check) → label and the stage they imply
const SIGNALS = {
  interview_invite: ['Interview invite', 'Interview'],
  offer: ['Offer', 'Offer'],
  rejection: ['Rejection', 'Rejected'],
  need_action: ['Action needed', 'Responded'],
  responded: ['Reply', 'Responded'],
  auto_confirmation: ['Received', null],
};
// Stage = tracker status, moved forward by an email reply while the tracker still says Applied/Evaluated
function stage(r) {
  const s = SIGNALS[r.email]?.[1];
  return s && ['Applied', 'Speculative', 'Evaluated', 'Responded'].includes(r.status) ? s : r.status;
}
const TILES = [
  ['Today', 'Today', (r) => today.has(r.num)],
  ['Ready', 'Ready to apply', (r) => r.status === 'Evaluated' && r.cover && !r.email],
  ['Applied', 'Applied', (r) => stage(r) === 'Applied'],
  ['Responded', 'Replied', (r) => stage(r) === 'Responded'],
  ['Interview', 'Interviews', (r) => ['Interview', 'Assessment'].includes(stage(r))],
  ['Offer', 'Offers', (r) => stage(r) === 'Offer' || r.status === 'Hired'],
  ['Rejected', 'Rejected', (r) => stage(r) === 'Rejected'],
];
let data = null, dataJson = '', prev = null, sortKey = 'status', sortDir = 1, tileFilter = null, flash = new Set();

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// LinkedIn people search: the company, limited to your 1st and 2nd degree connections
const referralUrl = (company) => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`"${company}"`)}&network=${encodeURIComponent('["F","S"]')}&origin=FACETED_SEARCH`;
const file = (p) => `/file?p=${encodeURIComponent(p)}`;
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);
let rowsByNum = new Map();
const byNum = (n) => rowsByNum.get(n);

function toast(msg, action) {
  const el = document.createElement('div');
  el.append(msg);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = action[0];
    b.onclick = () => { el.remove(); action[1](); };
    el.append(b);
  }
  $('toast').append(el);
  setTimeout(() => el.remove(), action ? 10000 : 6000);
}

// A press shows at once: the button spins until its work is answered
async function busy(b, work) {
  if (b.classList.contains('busy')) return;
  b.classList.add('busy'); b.setAttribute('aria-busy', 'true'); b.disabled = true;
  try { return await work(); } finally { b.classList.remove('busy'); b.removeAttribute('aria-busy'); b.disabled = false; }
}
// The shape of what is loading. It fades in after a moment, so a quick answer never flashes it.
const skeleton = (n = 4) => `<div class="skel" role="status"><span class="vh">Loading…</span>${'<i></i><i></i>'.repeat(n)}</div>`;
// What people type, however they type it: accents, capitals and word order don't matter in a search
const plain = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** "65k", "€65.000", "65 000,50" → 65000. Null when it isn't an amount. */
function money(t) {
  const m = String(t).toLowerCase().replace(/[\s'’]/g, '').match(/^\D*?(\d[\d.,]*)(k?)\D*$/);
  if (!m) return null;
  const n = Number(m[1].replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return n > 0 ? Math.round(m[2] ? n * 1000 : n) : null;
}
/** The link in what was pasted: with or without https://, or in the middle of a short message. A description stays as it is. */
function jobLink(t) {
  const v = t.trim(), links = v.match(/https?:\/\/[^\s<>"]+/gi) || [];
  if (!/\s/.test(v)) return /^(https?:\/\/)/i.test(v) || !/^[\w-]+(\.[\w-]+)+\/\S/.test(v) ? v : `https://${v}`;
  return links.length === 1 && v.length < 300 ? links[0].replace(/[).,;!?]+$/, '') : v;
}

function scoreCls(s) { return s >= 4 ? 's-hi' : s >= 3.3 ? 's-mid' : 's-lo'; }

function rank(r) {
  let i = ORDER.indexOf(r.status); if (i < 0) i = ORDER.length;
  return i * 2 + (r.status === 'Evaluated' && !r.cover ? 1 : 0);
}

// Stage figures roll to their new value (after React Bits' Count Up)
const shown = new Map();
const still = matchMedia('(prefers-reduced-motion: reduce)');
function countUp(el, key) {
  const to = Number(el.dataset.to), from = shown.has(key) ? shown.get(key) : (still.matches ? to : 0);
  shown.set(key, to);
  if (from === to || still.matches) { el.textContent = to; return; }
  const t0 = performance.now(), dur = 650;
  const step = (t) => {
    const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 4);
    el.textContent = Math.round(from + (to - from) * e);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function renderTiles() {
  $('tiles').innerHTML = TILES.map(([k, label, f]) => {
    const n = data.rows.filter(f).length;
    return `<button type="button" class="tile ${n ? '' : 'zero'}" data-t="${k}" aria-pressed="${tileFilter === k}"><b data-to="${n}">${shown.get(k) ?? n}</b><span>${label}</span></button>`;
  }).join('');
  $('tiles').querySelectorAll('.tile b').forEach((el) => countUp(el, el.parentElement.dataset.t));
  $('tiles').querySelectorAll('.tile').forEach((b) => b.onclick = () => {
    tileFilter = tileFilter === b.dataset.t ? null : b.dataset.t; limit = PAGE; allDue = false; saveView(); render();
  });
}

// The list shows a page at a time; a new filter, search or order starts again from the first
const PAGE = 50;
let limit = PAGE;
const fromTop = () => { limit = PAGE; saveView(); renderRows(); };
const CLOSED = ['Rejected', 'SKIP', 'Discarded'];
const isClosed = (r) => CLOSED.includes(stage(r));
const dayText = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** The first day of "today", "this week" (from Monday) or "this month", as in the tracker's dates. */
function since(span) {
  const d = new Date();
  if (span === 'week') d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  if (span === 'month') d.setDate(1);
  return dayText(d);
}
const collate = new Intl.Collator().compare;
function renderRows() {
  const words = plain($('q').value).split(/\s+/).filter(Boolean);
  const showSkipped = $('showSkipped').checked;
  const tf = tileFilter === 'Today' ? (r) => listed.has(r.num) : TILES.find((t) => t[0] === tileFilter)?.[2];
  const [kind, span] = $('fWhen').value.split('-'), from = span && since(span), least = Number($('fScore').value) || 0;
  let rows = data.rows.filter((r) =>
    (!tf || tf(r)) && (!from || (r[kind === 'applied' ? 'applied' : 'date'] || '') >= from) && (r.score || 0) >= least &&
    (!words.length || (words.every((w) => (r.text ??= plain(`${r.company} ${r.role} ${r.notes}`)).includes(w)))));
  // Closed jobs stay out unless you ask for them. "Applied this week" counts every application, also a rejected one
  let closed = 0;
  if (!tf && !showSkipped && kind !== 'applied') { const open = rows.filter((r) => !isClosed(r)); closed = rows.length - open.length; rows = open; }
  // The map counts what the other filters let through, then narrows the list itself (map.js)
  window.jobMap?.render(rows);
  if (window.jobMap) rows = rows.filter((r) => jobMap.match(r));
  const cmp = {
    status: (a, b) => rank(a) - rank(b) || (b.score || 0) - (a.score || 0),
    score: (a, b) => (a.score || 0) - (b.score || 0),
    company: (a, b) => collate(a.company, b.company),
    date: (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || a.num - b.num,
  }[sortKey];
  rows.sort((a, b) => cmp(a, b) * sortDir);
  // Today keeps its own order while the list is in its usual one: replies, follow-ups, then jobs to apply to
  if (tileFilter === 'Today' && sortKey === 'status') { const at = new Map([...listed.keys()].map((n, i) => [n, i])); rows.sort((a, b) => at.get(a.num) - at.get(b.num)); }
  const filtered = Boolean(tileFilter || from || least || words.length || window.jobMap?.picked.size);
  $('fClear').hidden = !filtered;
  $('fWhen').classList.toggle('on', Boolean(from)); $('fScore').classList.toggle('on', Boolean(least));
  $('todayNote').innerHTML = tileFilter === 'Today' ? todayNote() : '';
  const left = rows.length - limit;
  $('listFoot').innerHTML = (left > 0 ? `<button type="button" class="hbtn" data-more>Show ${Math.min(PAGE, left)} more</button><span>${limit} of ${rows.length}</span>` : '')
    + (words.length && closed ? `<button type="button" class="tmore" data-closed>${closed} closed ${closed === 1 ? 'job matches' : 'jobs match'} too</button>` : '');
  $('count').textContent = `${rows.length}`;
  document.querySelectorAll('th[data-k]').forEach((th) => {
    const on = th.dataset.k === sortKey;
    th.setAttribute('aria-sort', on ? (sortDir > 0 ? 'ascending' : 'descending') : 'none');
    th.querySelector('.arrow').innerHTML = on ? icon(sortDir > 0 ? 'up' : 'down') : '';
  });

  $('rows').innerHTML = rows.slice(0, limit).map((r) => {
    const links = TABS.filter(([k]) => r[k]).map(([k, label]) => `<a href="#" data-tab="${k}">${label}</a>`).join('');
    const tools = [
      r.score >= 4 && `<a class="ibtn" href="${esc(referralUrl(r.company))}" target="_blank" rel="noopener noreferrer" title="Find people at ${esc(r.company)} on LinkedIn to ask for a referral" aria-label="Find people at ${esc(r.company)} on LinkedIn for a referral">${icon('people')}</a>`,
      safeUrl(r.url) && `<a class="ibtn" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" title="Open the job posting" aria-label="Open the ${esc(r.company)} job posting">${icon('external')}</a>`,
      r.cv && `<a class="ibtn" href="#" data-reveal="1" title="Open the folder with this CV and cover letter" aria-label="Open the ${esc(r.company)} application folder">${icon('folder')}</a>`,
    ].filter(Boolean).join('');
    const sig = SIGNALS[r.email];
    const fu = dueFollowup(r);
    const email = !r.email || (fu && !sig?.[1]) ? ''
      : sig && !sig[1] ? `<div class="sig quiet">${icon('check')}${esc(sig[0])}</div>`
      : `<div class="sig"><span class="pill p-${esc(sig?.[1] || '')}">${icon('mail')}${esc(sig?.[0] || r.email)}</span></div>`;
    const follow = fu ? `<div class="sig"><span class="pill p-due" title="Applied ${fu.days} days ago, no reply yet">${icon('clock')}Follow up · ${fu.days}d</span>
      <button type="button" class="tmore" data-fu="done" title="You sent a follow-up" aria-label="Follow-up to ${esc(r.company)} sent">Done</button><button type="button" class="tmore" data-fu="skip" title="No follow-ups for this job" aria-label="No follow-ups for ${esc(r.company)}">Skip</button></div>` : '';
    const dim = isClosed(r) ? 'dim' : '';
    return `<tr class="row ${dim} ${flash.has(r.num) ? 'flash' : ''}" data-n="${r.num}" tabindex="0" aria-haspopup="dialog" title="Open ${esc(r.company)}">
      <td class="score ${r.score ? scoreCls(r.score) : ''}">${r.score ? r.score.toFixed(1) : '–'}</td>
      <td class="job"><b>${esc(r.company)}</b><div class="role">${esc(r.role)}</div></td>
      <td class="st"><span class="pill p-${esc(r.status)}">${esc(r.status)}</span>${email}${follow}</td>
      <td class="when">${esc(r.date)}</td>
      <td class="docs"><div class="dl">${links}${tools ? `<span class="tools">${tools}</span>` : ''}</div></td></tr>`;
  }).join('') || `<tr><td colspan="5" class="empty">${data.rows.length
    ? tileFilter === 'Today' && !words.length && !from && !least ? 'Nothing left for today.' : `No jobs match${$('q').value ? ` “${esc($('q').value)}”` : ' this filter'}.`
    : `<span${data.tracker ? ` title="Tracker: ${esc(data.tracker)}"` : ''}>No jobs yet. Rate one to start.</span>`}</td></tr>`;
}
// A row opens the job's panel: evaluation, documents, status and notes in one place
$('rows').onclick = (e) => {
  const tr = e.target.closest('tr.row'), a = e.target.closest('a'), fu = e.target.closest('[data-fu]');
  if (!tr) return;
  const num = +tr.dataset.n;
  if (fu) return void busy(fu, () => markFollowup(num, fu.dataset.fu));
  if (a?.dataset.reveal) { e.preventDefault(); const r = byNum(num); return void reveal(r.cv, r.company); }
  if (a && !a.dataset.tab) return;
  if (a) e.preventDefault();
  openPreview(num, a?.dataset.tab);
};
$('rows').onkeydown = (e) => { if (e.target.matches('tr.row') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openPreview(+e.target.dataset.n); } };
$('listFoot').onclick = (e) => {
  if (e.target.closest('[data-closed]')) { $('showSkipped').checked = true; return fromTop(); }
  if (!e.target.closest('[data-more]')) return;
  const next = limit;
  limit += PAGE; renderRows();
  $('rows').children[next]?.focus({ preventScroll: true }); // the keyboard goes on from the first new job
};

// ── Preview drawer ──
const TABS = [['report', 'Evaluation'], ['cv', 'CV'], ['cover', 'Cover letter'], ['prep', 'Prep notes']];
let preview = null; // { num, tab }

// Minimal markdown → HTML. Input is escaped first; only http(s) links are kept.
function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
}
function md(text) {
  const lines = text.replace(/\r/g, '').split('\n');
  let html = '', i = 0;
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) {
      const buf = []; i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      html += `<pre>${esc(buf.join('\n'))}</pre>`; i++; continue;
    }
    const h = l.match(/^(#{1,6})\s+(.*)/);
    if (h) { const n = Math.min(h[1].length + 1, 4); html += `<h${n}>${inline(h[2])}</h${n}>`; i++; continue; }
    if (/^\s*(---|\*\*\*)\s*$/.test(l)) { html += '<hr>'; i++; continue; }
    if (/^\s*\|/.test(l) && /^\s*\|?\s*:?-+/.test(lines[i + 1] || '')) {
      const head = cells(l); i += 2; let body = '';
      while (i < lines.length && /^\s*\|/.test(lines[i])) body += `<tr>${cells(lines[i++]).map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`;
      html += `<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`; continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      const ordered = /^\s*\d+\./.test(l); let items = '';
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
        items += `<li>${inline(lines[i++].replace(/^\s*([-*]|\d+\.)\s+(\[[ x]\]\s*)?/, (m, b, box) => box ? (box.includes('x') ? '☑ ' : '☐ ') : ''))}</li>`;
      }
      html += ordered ? `<ol>${items}</ol>` : `<ul>${items}</ul>`; continue;
    }
    if (!l.trim()) { i++; continue; }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#|```|\s*\||\s*[-*]\s|\s*\d+\.\s)/.test(lines[i])) para.push(lines[i++]);
    if (!para.length) para.push(lines[i++]);
    html += `<p>${para.map(inline).join('<br>')}</p>`;
  }
  return html;
}

const matchIcon = (m) => ({ strong: `<span class="ok" title="Strong match">${icon('check')}</span>`, partial: `<span class="mid" title="Partial match">${icon('half')}</span>`, missing: `<span class="no" title="Missing">${icon('x')}</span>`, none: `<span class="no" title="Missing">${icon('x')}</span>` }[String(m).toLowerCase()] || '');
const decisionCls = (d) => /apply/i.test(d) && !/don|not/i.test(d) ? 'ok' : /skip|discard|no/i.test(d) ? 'no' : 'mid';
const list = (arr) => (arr && arr.length ? `<ul>${arr.map((x) => `<li>${inline(typeof x === 'string' ? x : JSON.stringify(x))}</li>`).join('')}</ul>` : '<p class="empty">None</p>');

function renderReport(rep, r) {
  const s = rep.summary || {};
  const score = s.score ?? r.score;
  const facts = [
    s.legitimacy_tier && `Legitimacy: ${s.legitimacy_tier}`,
    s.risk_level && `Risk: ${s.risk_level}`,
    s.confidence && `Confidence: ${s.confidence}`,
    rep.meta['Work Auth'] && `Work permit: ${rep.meta['Work Auth']}`,
    s.archetype && s.archetype,
    s.advertised_comp && `Salary: ${typeof s.advertised_comp === 'object' ? JSON.stringify(s.advertised_comp) : s.advertised_comp}`,
  ].filter(Boolean).map((f) => `<span class="pill">${esc(f)}</span>`).join('');
  const reqs = (s.requirement_importance || []).map((q) =>
    `<tr><td>${matchIcon(q.match)}</td><td>${inline(q.requirement)}</td><td>${esc(q.importance || '')}</td><td>${esc(q.match || '')}</td></tr>`).join('');
  const sections = rep.body.split(/^(?=## )/m).filter((x) => x.trim()).map((sec) => {
    const [first, ...rest] = sec.split('\n');
    const title = first.replace(/^##\s*/, '');
    const isOpen = /^(A\)|B\)|Recommendation)/.test(title) ? ' open' : '';
    return `<details class="sec"${isOpen}><summary><h2>${inline(title)}</h2></summary><div>${md(rest.join('\n'))}</div></details>`;
  }).join('');
  return `<div class="doc md">
    <div class="hero">
      <div class="big ${score ? scoreCls(score) : ''}">${score != null ? Number(score).toFixed(1) : '–'}<small>/5</small></div>
      <div>
        ${s.final_decision ? `<div class="decision ${decisionCls(s.final_decision)}">${esc(s.final_decision)}</div>` : ''}
        <div class="facts">${facts}</div>
        ${s.next_action ? `<div class="next">Next step: ${inline(s.next_action)}</div>` : ''}
      </div>
    </div>
    ${rep.summary ? `<div class="cols">
      <div class="card"><h3>Strengths</h3>${list(s.top_strengths)}</div>
      <div class="card"><h3>Gaps</h3>${list([...(s.hard_stops || []), ...(s.soft_gaps || [])])}</div>
    </div>` : ''}
    ${reqs ? `<div class="card" style="margin-top:12px"><h3>Requirements</h3><table><thead><tr><th></th><th>Requirement</th><th>Importance</th><th>Match</th></tr></thead><tbody>${reqs}</tbody></table></div>` : ''}
    <div style="margin-top:12px">${sections}</div>
  </div>`;
}

// A job's files are fetched when you point at it, so its panel opens at once. Kept until something changes.
const files = new Map();
function getFile(p, report) {
  if (!files.has(p)) {
    const got = fetch(report ? `/api/report?p=${encodeURIComponent(p)}` : file(p)).then((r) => { if (!r.ok) throw new Error(); return report ? r.json() : r.text(); });
    got.catch(() => files.delete(p));
    files.set(p, got);
  }
  return files.get(p);
}
let aim = null;
const prefetch = (tr) => { const r = tr && data && byNum(+tr.dataset.n); if (r?.report) getFile(r.report, true).catch(() => {}); };
$('rows').onpointerover = (e) => { clearTimeout(aim); const tr = e.target.closest('tr.row'); if (tr) aim = setTimeout(prefetch, 80, tr); };
$('rows').onpointerleave = () => clearTimeout(aim);

async function showTab() {
  if (preview.settings) return showSettings();
  const r = byNum(preview.num), tab = preview.tab;
  $('dtabs').innerHTML = TABS.filter(([k]) => r[k]).map(([k, label]) => `<button type="button" data-tab="${k}" class="${k === tab ? 'on' : ''}" aria-pressed="${k === tab}">${label}</button>`).join('') +
    `<span class="actions">` +
    (r.cv ? `<a href="#" id="dreveal">${icon('folder')}Open folder</a>` : '') +
    (r[tab] && tab !== 'report' ? `<a href="${file(r[tab])}" target="_blank">${icon('external')}Open in new tab</a>` : '') +
    (r.report ? `<button type="button" class="hbtn" id="dmake">${r.cv ? 'Make a new CV' : 'Make my CV for this job'}</button>` : '') +
    `</span>`;
  if ($('dreveal')) $('dreveal').onclick = (e) => { e.preventDefault(); reveal(r.cv, r.company); };
  if ($('dmake')) $('dmake').onclick = (e) => busy(e.currentTarget, () => startJob('/api/tailor', { num: r.num }, 'the CV'));
  $('dtabs').querySelectorAll('button').forEach((b) => b.onclick = () => { preview.tab = b.dataset.tab; showTab(); });
  const body = $('dbody');
  const p = r[tab];
  const left = () => preview?.num !== r.num || preview.tab !== tab;
  if (!p) { body.innerHTML = '<div class="doc"><p class="empty">Not available for this job.</p></div>'; return; }
  if (p.endsWith('.pdf')) { body.innerHTML = `<iframe src="${file(p)}#view=FitH" title="${esc(tab)}"></iframe>`; return; }
  body.innerHTML = `<div class="doc">${skeleton(8)}</div>`;
  try {
    const got = await getFile(p, tab === 'report');
    if (left()) return;
    body.innerHTML = tab === 'report' ? renderReport(got, r) : `<div class="doc md">${md(got)}</div>`;
    body.scrollTop = 0;
  } catch { if (!left()) body.innerHTML = '<div class="doc"><p class="empty">Could not load this file.</p></div>'; }
}

// Opens the file manager with the file selected (for a job: its CV, with the cover letter next to it)
async function reveal(path, label) {
  try {
    const res = await fetch(`/api/reveal?p=${encodeURIComponent(path)}`, { method: 'POST' });
    toast(res.ok ? `Opened the folder for ${label}` : 'Could not open the folder');
  } catch { toast('Could not open the folder: is the dashboard server running?'); }
}

// Settings panel: the user-layer files that steer scans and scoring, read-only.
const SET_TABS = [['search', 'Job search'], ['profile', 'Profile'], ['skills', 'Skills'], ['rules', 'Scoring rules'], ['daily', 'Daily search'], ['email', 'Email']];
const human = (k) => String(k).replace(/_/g, ' ').replace(/\b(pdf|cv|url|api)\b/gi, (m) => m.toUpperCase()).replace(/^\w/, (c) => c.toUpperCase());
function yv(v) {
  if (v == null || v === '') return '<span class="empty">Not set</span>';
  if (Array.isArray(v)) {
    if (!v.length) return '<span class="empty">None</span>';
    if (v.every((x) => typeof x !== 'object')) return `<div class="facts">${v.map((x) => `<span class="pill">${esc(x)}</span>`).join('')}</div>`;
    return `<ul>${v.map((x) => `<li>${x && typeof x === 'object'
      ? (x.name ? `<b>${esc(x.name)}</b>${Object.keys(x).length > 1 ? ' · ' : ''}` : '') + Object.entries(x).filter(([k]) => !(x.name && k === 'name')).map(([k, val]) => val && typeof val === 'object' ? `${esc(human(k))}: ${yv(val)}` : `<b>${esc(human(k))}:</b> ${esc(val)}`).join(' · ')
      : esc(x)}</li>`).join('')}</ul>`;
  }
  if (typeof v === 'object') return `<dl class="kv">${Object.entries(v).map(([k, val]) => `<dt>${esc(human(k))}</dt><dd>${yv(val)}</dd>`).join('')}</dl>`;
  return String(v).includes('\n') ? md(String(v)) : inline(String(v));
}
const toggle = (list, i) => `<button type="button" class="pill sw ${i.enabled ? 'on' : 'off'}" role="switch" aria-checked="${i.enabled}" data-list="${list}" data-name="${esc(i.name)}" aria-label="${esc(i.name)}">${i.enabled ? 'On' : 'Off'}</button>`;
async function flipSource(btn) {
  const { list, name } = btn.dataset;
  const enabled = btn.getAttribute('aria-checked') !== 'true';
  btn.disabled = true;
  try {
    const res = await fetch('/api/toggle', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ list, name, enabled }) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) { toast(`Could not change ${name}${out.message ? `: ${out.message}` : ''}`); return; }
    const item = settingsData.search[list].find((x) => x.name === name);
    if (item) item.enabled = enabled;
    btn.className = `pill sw ${enabled ? 'on' : 'off'}`; btn.textContent = enabled ? 'On' : 'Off'; btn.setAttribute('aria-checked', String(enabled));
    const x = settingsData.search, count = (a) => `${a.filter((i) => i.enabled).length}<small> of ${a.length}</small>`;
    $('srcStats').innerHTML = `<div><b>${count(x.boards)}</b>Job boards on</div><div><b>${count(x.queries)}</b>Search queries on</div><div><b>${count(x.companies)}</b>Companies tracked</div>`;
    toast(`${name} ${enabled ? 'on' : 'off'}`);
  } catch { toast('Could not reach the dashboard server.'); } finally { btn.disabled = false; }
}
const onOff = (on) => `<span class="pill ${on ? 'on' : 'off'}">${on ? 'On' : 'Off'}</span>`;
const src = (s, keys) => `<div class="src">${keys.map((k) => s.files[k]
  ? `<span>From <code>${esc(s.files[k])}</code></span><a href="#" data-reveal="${esc(s.files[k])}">${icon('folder')}Show in folder</a>`
  : k === 'custom' ? '<span>No <code>modes/_custom.md</code>: house rules are optional.</span>'
  : `<span>No <code>${esc({ portals: 'portals.yml', profile: 'config/profile.yml', cv: 'cv.md', rules: 'modes/_profile.md', custom: 'modes/_custom.md' }[k])}</code> yet: the setup questions create it.</span>`).join('')}</div>`;
const tip = (...lines) => `<div class="tip">${lines.map((l) => `<p>${l}</p>`).join('')}</div>`;
const HOWTO = 'To change it, edit the file or tell career-ops.';

function settingsSearch(s) {
  const x = s.search;
  let out = tip('<b>Too few jobs?</b> Switch on more boards or add titles. <b>Too many?</b> Add words to the negative title filter.') + src(s, ['portals'])
    + `<details class="sec" open><summary><h2>What you're looking for</h2></summary><div id="searchBox">${skeleton(6)}</div></details>`;
  if (!x) return out;
  if (x.error) return out + `<p class="empty">${esc(x.error)}</p>`;
  const count = (a) => `${a.filter((i) => i.enabled).length}<small> of ${a.length}</small>`;
  out += `<div class="stats" id="srcStats"><div><b>${count(x.boards)}</b>Job boards on</div><div><b>${count(x.queries)}</b>Search queries on</div><div><b>${count(x.companies)}</b>Companies tracked</div></div>`;
  const items = (a, sub, list) => a.length ? `<ul class="setlist">${a.map((i) => `<li>${toggle(list, i)}<div><div>${esc(i.name || '(unnamed)')}</div>${sub(i) ? `<div class="sub">${esc(sub(i))}</div>` : ''}</div></li>`).join('')}</ul>` : '<p class="empty">None</p>';
  const sec = (title, body, open) => `<details class="sec"${open ? ' open' : ''}><summary><h2>${title}</h2></summary><div>${body}</div></details>`;
  const sorted = (a) => [...a].sort((p, q) => q.enabled - p.enabled);
  out += sec('Job boards', items(sorted(x.boards), (i) => [i.provider, i.notes].filter(Boolean).join(' · '), 'boards'), true);
  out += sec('Title filter', x.title_filter ? yv(x.title_filter) : '<p class="empty">None: every title gets through.</p>', true);
  out += sec('Location filter', x.location_filter ? yv(x.location_filter) : '<p class="empty">None</p>');
  out += sec('Web search queries', items(sorted(x.queries), (i) => i.query, 'queries'));
  out += sec('Tracked companies', items(sorted(x.companies), () => '', 'companies'));
  return out;
}
function settingsProfile(s) {
  const p = s.profile;
  return tip('Every job is scored against this.', '<b>Auto PDF score threshold:</b> jobs at or above it get a tailored CV.', HOWTO)
    + src(s, ['profile'])
    + (!p ? '' : p.error ? `<p class="empty">${esc(p.error)}</p>` : Object.keys(p).length ? yv(p) : '<p class="empty">Nothing set yet.</p>');
}
function settingsSkills(s) {
  return tip('A skill missing from your CV counts as a gap and lowers scores.', '<button type="button" class="tmore" data-newcv>Upload a newer CV</button>')
    + src(s, ['cv'])
    + (s.skills ? `<div class="md">${md(s.skills)}</div>` : s.files.cv ? '<p class="empty">No skills section found in cv.md (a heading with “Skills” in it).</p>' : '');
}
function settingsRules(s) {
  return tip('Salary, location and deal-breakers. Changing them changes every score.', HOWTO)
    + src(s, ['rules', 'custom'])
    + (s.rules ? `<div class="md">${md(s.rules)}</div>` : '')
    + (s.custom ? `<details class="sec"><summary><h2>House rules (modes/_custom.md)</h2></summary><div class="md">${md(s.custom)}</div></details>` : '');
}
const settingsDaily = () => tip('Checks your job boards at the time you pick, leaves out clear mismatches and rates the newest jobs, up to 60 a day.', 'It uses what you set under Job search. Its progress shows in a panel above Live activity.')
    + `<div id="dailyBox">${skeleton(4)}</div>
    <details class="sec"><summary><h2>Advanced</h2></summary><div class="form">
      <label class="radio"><input type="checkbox" id="sendsAlone"${data?.sendsAlone ? ' checked' : ''} aria-describedby="aloneHelp"> Send applications without asking me</label>
      <p class="help" id="aloneHelp">Sends a real application for every job rated above 3, with no check by you first. Counts for <b>Find, rate and apply</b>, and for the daily search if it prepares applications.</p></div></details>`;
async function saveAlone(box) {
  box.disabled = true;
  try {
    const { auto } = await api('/api/auto/choice', { auto: box.checked });
    data.sendsAlone = box.checked = auto;
    toast(auto ? 'Applications now go out without asking you' : 'You are asked before each application');
    render(); showDaily($('dailyBox'), 'sd');
  } catch (e) { box.checked = !box.checked; toast(`Not saved: ${e.message}`); } finally { box.disabled = false; }
}
let settingsData = null;
async function showSettings() {
  const tab = preview.tab;
  $('dtabs').innerHTML = SET_TABS.map(([k, label]) => `<button type="button" data-tab="${k}" class="${k === tab ? 'on' : ''}" aria-pressed="${k === tab}">${label}</button>`).join('');
  $('dtabs').querySelectorAll('button').forEach((b) => b.onclick = () => { preview.tab = b.dataset.tab; showSettings(); });
  const body = $('dbody');
  try {
    if (!settingsData) {
      body.innerHTML = `<div class="doc">${skeleton(8)}</div>`;
      const res = await fetch('/api/settings', { cache: 'no-store' });
      if (!res.ok) throw new Error();
      settingsData = await res.json();
    }
    const s = settingsData;
    body.innerHTML = `<div class="doc md">${{ search: settingsSearch, profile: settingsProfile, skills: settingsSkills, rules: settingsRules, daily: settingsDaily, email: settingsEmail }[tab](s)}</div>`;
    body.querySelectorAll('.sw').forEach((b) => b.onclick = () => flipSource(b));
    if ($('dailyBox')) { showDaily($('dailyBox'), 'sd'); $('sendsAlone').onchange = (e) => saveAlone(e.target); }
    if ($('searchBox')) api('/api/search').then((x) => { $('searchBox').innerHTML = searchForm(x, 'ss'); bindSearchForm($('searchBox'), 'ss'); })
      .catch((e) => { $('searchBox').innerHTML = `<p class="empty">Could not read your search: ${esc(e.message)}</p>`; });
    body.querySelectorAll('[data-newcv]').forEach((b) => b.onclick = () => openWizard(1));
    body.querySelectorAll('[data-copy-prompt]').forEach((b) => b.onclick = () => copy(s.emailPrompt));
    body.querySelectorAll('[data-reveal]').forEach((a) => a.onclick = (e) => { e.preventDefault(); reveal(a.dataset.reveal, a.dataset.reveal); });
    body.scrollTop = 0;
  } catch { body.innerHTML = '<div class="doc"><p class="empty">Could not load your settings.</p></div>'; }
}
function openSettings(tab) {
  preview = { settings: true, tab: typeof tab === 'string' ? tab : 'search' };
  settingsData = null; // re-read the files each time the panel opens
  $('dtitle').textContent = 'Settings';
  $('drole').textContent = '';
  $('dtnote').hidden = true;
  $('dstatus').hidden = true;
  lastFocus = document.activeElement;
  document.body.classList.add('preview');
  showSettings();
  $('dclose').focus();
}
$('settingsBtn').onclick = () => openSettings();

// Dark is the default; the choice is remembered in this browser.
function paintThemeBtn() {
  const light = document.documentElement.dataset.theme === 'light';
  $('themeBtn').innerHTML = icon(light ? 'moon' : 'sun');
  $('themeBtn').setAttribute('aria-label', light ? 'Switch to dark theme' : 'Switch to light theme');
  $('themeBtn').title = light ? 'Dark theme' : 'Light theme';
}
$('themeBtn').onclick = () => {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('theme', next);
  paintThemeBtn();
};
paintThemeBtn();

function openPreview(num, tab) {
  const r = byNum(num);
  preview = { num, tab: tab || TABS.find(([k]) => r[k])?.[0] || 'report' };
  $('dtitle').textContent = r.company;
  paintHead(r);
  renderStatusForm(r);
  lastFocus = document.activeElement;
  document.body.classList.add('preview');
  showTab();
  $('dclose').focus();
}
// Panel header: role, then the tracker note on its own line
function paintHead(r) {
  $('drole').textContent = r.role;
  $('dtnote').textContent = r.notes || '';
  $('dtnote').hidden = !r.notes;
}
let lastFocus = null;
function closePreview() { document.body.classList.remove('preview'); preview = null; $('dbody').innerHTML = ''; lastFocus?.focus?.(); }
$('dclose').onclick = closePreview;
$('shade').onclick = closePreview;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && preview) closePreview(); });

// Activity = the tracker's status log, plus changes seen while this page is open.
// Side panels fold, and this browser remembers which
const folded = new Set(JSON.parse(localStorage.getItem('folded') || '[]'));
function setFold(key, on) { folded[on ? 'add' : 'delete'](key); localStorage.setItem('folded', JSON.stringify([...folded])); }
document.querySelectorAll('aside details').forEach((d) => { d.open = !folded.has(d.dataset.fold); d.ontoggle = () => setFold(d.dataset.fold, !d.open); });

const seen = JSON.parse(localStorage.getItem('seenChanges') || '[]');
const feedKeys = new Set();
// The side lists show the latest few; the rest is one press away
const FEW = 6, whole = new Set();
const few = (key, list) => (whole.has(key) ? list : list.slice(0, FEW));
const moreBtn = (key, list) => (list.length > FEW ? `<button type="button" class="tmore" data-more="${key}" aria-expanded="${whole.has(key)}">${whole.has(key) ? 'Show fewer' : `Show all ${list.length}`}</button>` : '');
document.querySelector('aside').addEventListener('click', (e) => {
  const key = e.target.closest('[data-more]')?.dataset.more;
  if (!key) return;
  whole[whole.has(key) ? 'delete' : 'add'](key);
  if (key === 'feed') renderFeed(); else renderReplies();
  document.querySelector(`[data-more="${key}"]`)?.focus();
});
function renderFeed() {
  const fromLog = data.log.map((e) => ({ date: e.date, num: e.num, from: e.from, to: e.to }));
  const items = [...seen, ...fromLog]
    .filter(function (e) { const k = `${e.num}|${e.to}`; return !this.has(k) && this.add(k); }, new Set())
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60);
  const firstPaint = !feedKeys.size;
  $('feed').innerHTML = few('feed', items).map((e) => {
    const key = `${e.num}|${e.to}`, fresh = !firstPaint && !feedKeys.has(key);
    feedKeys.add(key);
    const r = byNum(e.num);
    const name = r ? `${esc(r.company)} – ${esc(r.role)}` : `#${e.num}`;
    return `<li${fresh ? ' class="new"' : ''}><span class="pill p-${esc(e.to)}">${esc(e.to)}</span> ${name}<div class="when">${esc(e.date.slice(0, 16).replace('T', ' '))}${e.from && e.from !== '-' ? ` · was ${esc(e.from)}` : ''}</div></li>`;
  }).join('') || '<li class="empty">Nothing yet.</li>';
  $('feedMore').innerHTML = moreBtn('feed', items);
}

const FEEDBACK = { sent: 'Feedback requested by email', draft: 'Feedback request saved as a Gmail draft', 'skipped-no-reply': 'No feedback request: sender does not take replies' };
function renderReplies() {
  const reps = [...data.replies].sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 40);
  const gmail = (u) => (/^https:\/\/mail\.google\.com\//.test(u || '') ? u : null);
  $('replies').innerHTML = reps.length
    ? `<ul class="feed">${few('replies', reps).map((m) => {
        const sig = SIGNALS[m.signal];
        const r = m.tracker_num ? byNum(Number(m.tracker_num)) : null;
        const link = gmail(m.gmail_link);
        return `<li>${sig ? `<span class="pill p-${esc(sig[1] || '')}">${esc(sig[0])}</span> ` : ''}<b>${esc(r ? r.company : (m.company || m.from || ''))}</b>
          <div>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer" title="Open in Gmail">${esc(m.subject || '(no subject)')}</a>` : esc(m.subject || '')}</div>
          <div class="when">${esc(String(m.date || '').slice(0, 16).replace('T', ' '))}${r ? ` · ${esc(r.role)}` : ''}</div>${FEEDBACK[m.feedback_request] ? `<div class="when">${FEEDBACK[m.feedback_request]}</div>` : ''}</li>`;
      }).join('')}</ul>${moreBtn('replies', reps)}`
    : '<p class="empty">No replies yet. <a href="#" data-email-help>Link your email</a></p>';
  $('replies').querySelector('[data-email-help]')?.addEventListener('click', (e) => { e.preventDefault(); openSettings('email'); });
}

function renderDateline() {
  const live = data.rows.filter((r) => !isClosed(r)).length;
  $('dateline').textContent = `${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · ${live} open ${live === 1 ? 'job' : 'jobs'}${data.demo ? ' · demo data' : ''}`;
}
function render() {
  planToday(); renderDateline(); renderTiles(); renderRows(); renderFeed(); renderReplies();
  checkQuiet();
  // Keep an open job panel in step with the tracker
  const r = preview && !preview.settings && byNum(preview.num);
  if (r) paintHead(r);
  if (r && $('dsel') && $('dsel').dataset.is !== r.status) { $('dsel').innerHTML = statusOptions(r.status); $('dsel').dataset.is = r.status; $('dsave').disabled = true; }
}

function diff() {
  if (!prev) return;
  const known = new Set(prev.replies.map((m) => m.message_id));
  for (const m of data.replies) {
    if (known.has(m.message_id)) continue;
    const r = m.tracker_num ? byNum(Number(m.tracker_num)) : null;
    toast(`New email${r ? ` from ${r.company}` : ''}: ${SIGNALS[m.signal]?.[0] || m.subject || 'reply'}`);
    if (m.signal === 'interview_invite' || m.signal === 'offer') notify(r, SIGNALS[m.signal][0]);
  }
  const before = new Map(prev.rows.map((r) => [r.num, r.status]));
  const now = new Date().toISOString();
  for (const r of data.rows) {
    const old = before.get(r.num);
    if (old === r.status) continue;
    const e = { date: now, num: r.num, from: old || 'new', to: r.status };
    seen.unshift(e); flash.add(r.num);
    if (selfChanges.has(r.num)) selfChanges.delete(r.num);
    else toast(`${r.company}: ${old ? `${old} → ` : 'added as '}${r.status}`);
    setTimeout(() => { flash.delete(r.num); }, 3000);
  }
  localStorage.setItem('seenChanges', JSON.stringify(seen.slice(0, 100)));
}

async function load() {
  try {
    const res = await fetch('/api/state', { cache: 'no-store' });
    const text = await res.text();
    const dot = $('dot'); dot.classList.remove('off', 'tick'); void dot.offsetWidth; dot.classList.add('tick');
    if (text === dataJson) {
      paintLive();
      loadSetup();
      return;
    }
    const next = JSON.parse(text);
    files.clear();
    for (const r of next.rows) if (saving.has(r.num)) r.status = saving.get(r.num);
    // The dashboard was updated: load the new page, unless you're in the middle of something
    if (data?.build && next.build !== data.build) {
      if (!preview && !document.querySelector('dialog[open]') && !touring && job?.state !== 'running') return location.reload();
      next.build = data.build; // try again on the next check
    }
    prev = data; data = next; dataJson = text; rowsByNum = new Map(data.rows.map((r) => [r.num, r])); diff(); render();
    $('dot').classList.remove('off');
    paintLive();
    loadSetup(!prev || prev.rows.length !== data.rows.length);
    if (job?.state !== 'running' && !jobTimer) pollJob();
  } catch {
    $('dot').classList.add('off');
    $('updated').textContent = 'Offline: start the dashboard';
  }
}

document.querySelectorAll('th[data-k] button').forEach((btn) => btn.onclick = () => {
  const th = btn.parentElement;
  const k = th.dataset.k;
  sortDir = sortKey === k ? -sortDir : (k === 'score' || k === 'date' ? -1 : 1);
  sortKey = k; fromTop();
});
$('q').oninput = $('showSkipped').onchange = $('fWhen').onchange = $('fScore').onchange = fromTop;
if (window.jobMap) jobMap.onchange = fromTop;
$('fClear').onclick = () => {
  tileFilter = null; allDue = false; $('q').value = $('fWhen').value = $('fScore').value = ''; window.jobMap?.picked.clear();
  limit = PAGE; saveView(); render(); $('q').focus();
};
// Today: jobs that need you now. Follow-ups due come from career-ops' cadence rules
// (followup-cadence.mjs), replies from the email check, ready jobs from the tracker.
const OPEN_STAGES = ['Evaluated', 'Speculative', 'Applied', 'Responded'];
let due = new Map(); // job → its follow-up, from the server
function dueFollowup(r) {
  const f = due.get(r.num);
  // A job with a real reply needs an answer, not a follow-up
  return f && OPEN_STAGES.includes(stage(r)) && (!r.email || r.email === 'auto_confirmation') ? f : null;
}
const needsAnswer = (r) => ['interview_invite', 'need_action', 'offer'].includes(r.email) && OPEN_STAGES.includes(r.status);
// Replies first, then the few best follow-ups, then jobs that are ready. With many applications dozens
// come due at once, so Today asks for a handful a day: the highest rated, and of those the longest waiting.
const FOLLOWUPS_A_DAY = 5;
let today = new Map(), listed = today; // what the count says, and what the list shows once you ask for all
let dueRows = [], allDue = false;
function planToday() {
  due = new Map((data.followups || []).map((f) => [f.num, f]));
  const answers = data.rows.filter(needsAnswer), days = (r) => due.get(r.num).days || 0;
  dueRows = data.rows.filter(dueFollowup).sort((a, b) => (due.get(b.num).urgency === 'urgent') - (due.get(a.num).urgency === 'urgent') || (b.score || 0) - (a.score || 0) || days(b) - days(a));
  const plan = (follow) => new Map([...answers, ...follow, ...data.rows.filter(TILES[1][2])].map((r) => [r.num, r]));
  today = plan(dueRows.slice(0, Math.max(0, FOLLOWUPS_A_DAY - (data.followedUp || 0))));
  listed = allDue ? plan(dueRows) : today;
}
function todayNote() {
  if (!allDue && dueRows.every((r) => today.has(r.num))) return '';
  const n = dueRows.filter((r) => today.has(r.num)).length;
  return allDue ? '<button type="button" class="tmore" data-due>Show only the best follow-ups</button>'
    : `${n ? `The ${n > 1 ? `${n} ` : ''}best of ${dueRows.length} follow-ups due.` : `Follow-ups are done for today. ${dueRows.length} more ${dueRows.length === 1 ? 'is' : 'are'} due.`} <button type="button" class="tmore" data-due>Show all ${dueRows.length}</button>`;
}
$('todayNote').onclick = (e) => { if (e.target.closest('[data-due]')) { allDue = !allDue; limit = PAGE; render(); } };
// Done or Skip on a follow-up, saved to career-ops' follow-up list. Undo takes the line out again.
async function markFollowup(num, action, undo = false) {
  const r = byNum(num);
  try { await api('/api/followup', { num, action, undo }); }
  catch (e) { toast(`Not saved: ${e.message}`); return; }
  toast(undo ? 'Change undone' : action === 'done' ? `${r.company}: follow-up marked as sent` : `${r.company}: no more follow-ups`, undo ? null : ['Undo', () => markFollowup(num, action, true)]);
  await load();
}

// Status changes from the side panel, through career-ops' own set-status.mjs.
const selfChanges = new Set();
// A change shows at once and goes back if it can't be saved. Never for "Applied": a job counts as
// applied only once your list says so.
const saving = new Map(); // job → the status on its way
function showStatus(num, status) {
  const r = byNum(num);
  if (!r) return;
  r.status = status; flash.add(num); setTimeout(() => flash.delete(num), 3000);
  render();
}
// The usual next steps first, so you choose from a few
const NEXT = { Evaluated: ['Applied', 'SKIP', 'Discarded'], Speculative: ['Responded', 'Discarded'], Applied: ['Responded', 'Assessment', 'Interview', 'Rejected'], Responded: ['Assessment', 'Interview', 'Rejected'],
  Assessment: ['Interview', 'Rejected'], Interview: ['Offer', 'Rejected'], Offer: ['Hired', 'Rejected', 'Discarded'] };
function statusOptions(status) {
  const all = data.states || [], next = (NEXT[status] || []).filter((s) => all.includes(s)), opt = (s) => `<option${s === status ? ' selected' : ''}>${esc(s)}</option>`;
  if (!next.length) return all.map(opt).join('');
  return `${opt(status)}<optgroup label="Usually next">${next.map(opt).join('')}</optgroup><optgroup label="Other">${all.filter((s) => s !== status && !next.includes(s)).map(opt).join('')}</optgroup>`;
}
function renderStatusForm(r) {
  $('dstatus').hidden = false;
  $('dstatus').innerHTML = `<label for="dsel">Status</label>
    <select id="dsel">${statusOptions(r.status)}</select>
    <input id="dnote" type="text" maxlength="300" placeholder="Note (optional)" aria-label="Note for this status change">
    <button type="button" class="hbtn primary" id="dsave" disabled>Save</button>`;
  const sel = $('dsel'), save = $('dsave');
  sel.dataset.is = r.status;
  sel.onchange = () => { save.disabled = sel.value === byNum(r.num).status; };
  $('dnote').onkeydown = (e) => { if (e.key === 'Enter' && !save.disabled) save.click(); };
  save.onclick = () => busy(save, async () => {
    const cur = { ...byNum(r.num) }, to = sel.value, note = $('dnote').value;
    const ok = await postStatus({ num: cur.num, status: to, expect: cur.status, note }, `${cur.company}: ${cur.status} → ${to}`);
    if (preview?.num !== r.num) return;
    if (ok) $('dnote').value = ''; else sel.value = to;
  }).then(() => { save.disabled = sel.value === byNum(r.num).status; });
}
async function postStatus({ back, ...body }, doneMsg) {
  const { num } = body, was = byNum(num)?.status, to = body.undo ? back : body.status;
  const early = to && to !== 'Applied' && was && to !== was;
  const revert = (msg) => { if (early) { saving.delete(num); showStatus(num, was); } dataJson = ''; selfChanges.delete(num); toast(msg); return false; };
  selfChanges.add(num);
  if (early) { saving.set(num, to); showStatus(num, to); }
  let res, out;
  try {
    res = await fetch('/api/status', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    out = await res.json().catch(() => ({}));
  } catch { return revert('Not saved: could not reach the dashboard server.'); }
  if (!res.ok) return revert(res.status === 503 ? 'Not saved: the tracker is busy. Try again in a moment.' : `Not saved${out.message ? `: ${out.message}` : '.'}`);
  saving.delete(num);
  toast(doneMsg, body.undo ? null : ['Undo', () => postStatus({ num, undo: true, back: was }, 'Change undone')]);
  await load();
  selfChanges.delete(num);
  return true;
}

// Getting started: five steps that tick themselves off as career-ops creates each file.
const SETUP = {
  cv: ['Add your CV', 'Upload it as a PDF, Word or text file. The AI turns it into the text every rating and tailored CV uses.', ['Add my CV', () => openWizard(1)]],
  profile: ['Say what you\'re looking for', 'Job titles, countries, salary and visa. Every rating is measured against them.', ['Answer the questions', () => openWizard(2)]],
  boards: ['Pick where to search', 'career-ops comes with job boards and companies to check. Switch them on or off.', ['Open job boards', () => openSettings('search')]],
  first: ['Rate your first job', 'Paste a job link, or check your job boards for new postings and pick one.', ['Rate a job', () => $('rateBtn').click()]],
  daily: ['Search every day', 'Optional. Pick a time and a daily goal, and the dashboard finds and rates new jobs for you.', ['Set it up', () => openWizard(3)]],
  email: ['Link your email', 'Optional. Replies from companies then show up on each job.', ['Show me how', () => openSettings('email')]],
};
let setupData = null, setupAt = 0;
async function loadSetup(force) {
  if (!force && Date.now() - setupAt < 30000) return;
  setupAt = Date.now();
  try { const res = await fetch('/api/setup', { cache: 'no-store' }); if (res.ok) { setupData = await res.json(); renderSetup(); maybeTour(); } } catch { /* server offline: the live line says so */ }
}
const setupOpen = () => setupData && !setupData.demo && setupData.steps.some((s) => !s.done && !['daily', 'email'].includes(s.key)) && localStorage.getItem('setupHidden') !== '1';
function renderSetup() {
  const el = $('setup');
  if (!setupOpen()) { el.hidden = true; return; }
  const steps = setupData.steps, done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done)?.key;
  const notes = Object.fromEntries((setupData.unpersonalized || []).map((u) => [u.path, u.impact]));
  const why = { profile: notes['config/profile.yml'] || notes['modes/_profile.md'], boards: notes['portals.yml'], cv: notes['cv.md'] };
  el.hidden = false;
  el.innerHTML = `<div class="thead"><h2>Set up your search</h2><span class="count">${done} of ${steps.length} done</span>
      <button type="button" class="tmore" id="setupHide">Hide</button></div>
    <div class="rbar" aria-hidden="true">${steps.map((s) => `<i><i style="width:${s.done ? 100 : 0}%"></i></i>`).join('')}</div>
    <ol class="steps">${steps.map((s, i) => {
      const [title, how, [label]] = SETUP[s.key];
      return `<li class="${s.done ? 'done' : ''}${s.key === next ? ' next' : ''}">
        <span class="stepn" aria-hidden="true">${s.done ? icon('check') : i + 1}</span>
        <div><b>${title}</b><span class="vh">${s.done ? ' (done)' : ''}</span>
        ${s.done ? '' : `<p>${how}${why[s.key] ? ` <span class="warnline">Still the template: ${esc(why[s.key])}.</span>` : ''}</p>
        <button type="button" class="hbtn${s.key === next ? ' primary' : ''}" data-act="${s.key}">${label}</button>`}</div></li>`;
    }).join('')}</ol>`;
  $('setupHide').onclick = () => { localStorage.setItem('setupHidden', '1'); renderSetup(); toast('Setup hidden'); maybeTour(); };
  el.querySelectorAll('[data-act]').forEach((b) => b.onclick = () => SETUP[b.dataset.act][2][1]());
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); }
  catch { toast('Could not copy. Select the text and copy it yourself.'); }
}

// "3 hours ago", for the email check
function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} ${h === 1 ? 'hour' : 'hours'} ago`;
  const d = Math.round(h / 24);
  return `${d} ${d === 1 ? 'day' : 'days'} ago`;
}
const emailLine = (e) => data.demo ? 'sample email replies' : !e ? 'Email not linked' : e.kind === 'check' ? `email checked ${ago(e.at)}` : `last email reply ${ago(e.at)}`;
// The dot already says live; the rest is in the tooltip
function paintLive() {
  const el = $('updated');
  el.innerHTML = `<span role="img" aria-label="Email">${icon('mail')}</span> ${esc(!data.demo && data.email ? ago(data.email.at) : data.demo ? 'demo' : 'not linked')}`;
  el.title = `${data.updated ? `Jobs changed ${new Date(data.updated).toLocaleString()}` : 'No jobs yet'} · ${emailLine(data.email)}`;
}

function settingsEmail(s) {
  const e = data.email;
  const status = !e ? '<p class="empty">Not linked yet. Nothing has written <code>data/reply-candidates.json</code>.</p>'
    : e.kind === 'check' ? `<p><b>Working.</b> Last checked ${ago(e.at)} (${new Date(e.at).toLocaleString()}).</p>`
    : `<p><b>Linked.</b> The last new reply arrived ${ago(e.at)}. Add step 7 of the prompt below to your task to see when each check runs.</p>`;
  return tip('The dashboard never opens your mailbox. An AI agent with read access to your email checks it on a schedule and writes what it finds to <code>data/reply-candidates.json</code>. The page picks that up within seconds.',
    'Replies then show as badges on each job, fill the Answer column in Today, and move the stage counts.')
    + status
    + `<h2>With the Claude desktop app and Gmail</h2><ol>
      <li>In Claude, open <b>Settings → Connectors</b> and connect <b>Gmail</b>, with the account you apply from.</li>
      <li>Copy the prompt below. In it, replace <code>&lt;Your name&gt;</code> with the name you sign emails with. Step 6 replies to rejections from roles rated 4.0 or higher to ask for feedback: delete it if you don't want any email sent for you.</li>
      <li>In the desktop app, open the <b>Code</b> tab, then <b>Scheduled</b>, and add a task. Folder: your career-ops folder. Prompt: your edited copy. Schedule: daily at 09:00 and 18:00, or whatever suits you.</li>
      <li>Click <b>Run now</b> once and allow the Gmail tools, so later runs don't stop to ask.</li></ol>`
    + (s.emailPrompt ? `<div class="cmd"><span>The email check prompt</span><button type="button" class="hbtn" data-copy-prompt>${icon('copy')}Copy prompt</button></div>
      <details class="sec"><summary><h2>Read the prompt</h2></summary><pre class="prompt">${esc(s.emailPrompt)}</pre></details>` : '')
    + `<h2>Another AI tool</h2><p>Any agent that can read your mail works. Run the same prompt from the career-ops folder on a schedule, using your tool's headless mode.</p>
      <h2>No mailbox access</h2><p>Paste a reply by hand with <code>node paste-reply.mjs</code>, then run the <code>reply-watch</code> mode to label it.</p>`;
}

// First-visit tour, once (TOUR_VERSION bumps when it gains steps). The ? button replays it.
const TOUR_VERSION = '3';
const TOUR = [
  ['.tile[data-t="Today"]', 'Start here each day', 'Replies, follow-ups and applications waiting for you.'],
  ['#rateBtn', 'Rate a job', 'Paste a link. The AI scores how well it fits you.'],
  ['#findBtn', 'Find new jobs', 'Checks your job boards. You pick what to rate.'],
  ['#rows tr[data-n] td.job', 'Open a job', 'Its evaluation, documents and status.'],
  ['#rows a[href*="linkedin.com"]', 'Ask for a referral', 'Finds people you know there on LinkedIn.'],
  ['#archiveBtn', 'Keep the list clean', 'Archive applications with no reply. You check the list first.'],
  ['#bellBtn', 'Hear about interviews', 'Desktop alerts for interviews and offers.'],
  ['#settingsBtn', 'What shapes your results', 'Your search, job boards, CV, scoring and email.'],
];
let touring = false;
function maybeTour() {
  if (touring || localStorage.getItem('toured') === TOUR_VERSION || setupOpen() || preview || !data?.rows.length) return;
  startTour();
}
function startTour() {
  if (preview) closePreview?.();
  touring = true; tourStep(0);
}
function tourStep(i) {
  document.querySelectorAll('.tour-on').forEach((n) => n.classList.remove('tour-on'));
  $('tour')?.remove();
  // Skip steps whose target isn't on the page (no 4.0+ jobs, notifications unsupported…)
  const steps = TOUR.filter(([sel]) => { const el = document.querySelector(sel); return el && el.offsetParent; });
  const step = steps[i];
  const target = step && document.querySelector(step[0]);
  if (!step) { localStorage.setItem('toured', TOUR_VERSION); touring = false; return; }
  target.classList.add('tour-on');
  target.scrollIntoView({ block: 'nearest' });
  const r = target.getBoundingClientRect();
  const box = document.createElement('div');
  box.id = 'tour'; box.className = 'tour'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-labelledby', 'tourT');
  box.innerHTML = `<b id="tourT">${step[1]}</b><p>${step[2]}</p><div><span>${i + 1} of ${steps.length}</span>
    <button type="button" class="tmore" id="tourSkip">Skip</button><button type="button" class="hbtn primary" id="tourNext">${i === steps.length - 1 ? 'Done' : 'Next'}</button></div>`;
  document.body.append(box);
  const w = box.offsetWidth;
  box.style.left = `${Math.max(12, Math.min(r.left + scrollX, scrollX + innerWidth - w - 12))}px`;
  box.style.top = `${r.bottom + scrollY + 10}px`;
  const end = () => tourStep(steps.length);
  $('tourNext').onclick = () => tourStep(i + 1);
  $('tourSkip').onclick = end;
  box.onkeydown = (e) => { if (e.key === 'Escape') end(); };
  $('tourNext').focus({ preventScroll: true });
}
$('helpBtn').onclick = () => startTour();

// Archive quiet applications through career-ops' close-stale.mjs: preview first, then confirm.
async function previewStale() {
  const days = $('staleDays').value;
  $('staleList').innerHTML = skeleton(3); $('staleGo').disabled = true;
  try {
    const res = await fetch(`/api/stale?days=${days}`, { cache: 'no-store' });
    const out = await res.json();
    if (!res.ok) throw new Error(out.message);
    const c = out.candidates;
    $('staleList').innerHTML = (c.length
      ? `<ul class="setlist">${c.map((x) => `<li><div><div>${esc(x.company)}</div><div class="sub">${esc(x.role)} · applied ${x.ageDays} days ago</div></div></li>`).join('')}</ul>`
      : `<p class="empty">No application has gone ${days} days without a reply.</p>`)
      + (out.skipped ? `<p class="empty">${out.skipped} older ${out.skipped === 1 ? 'one is' : 'ones are'} kept because ${out.skipped === 1 ? 'it has' : 'they have'} a recent follow-up, interview or status change.</p>` : '');
    $('staleGo').disabled = !c.length;
    $('staleGo').textContent = c.length ? `Archive ${c.length}` : 'Archive';
  } catch (e) { $('staleList').innerHTML = `<p class="empty">Could not check: ${esc(e.message || 'is the dashboard server running?')}</p>`; }
}
$('archiveBtn').onclick = () => { $('staleDays').value = QUIET_DAYS; $('archiveDlg').showModal(); previewStale(); };
$('staleDays').onchange = previewStale;
$('staleCancel').onclick = () => $('archiveDlg').close();
$('staleGo').onclick = async () => {
  $('staleGo').disabled = true; $('staleGo').textContent = 'Archiving…';
  try {
    const res = await fetch('/api/archive', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ days: Number($('staleDays').value) }) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) { toast(`Could not archive${out.message ? `: ${out.message}` : '.'}`); previewStale(); return; }
    $('archiveDlg').close();
    toast(`Archived ${out.closed} ${out.closed === 1 ? 'application' : 'applications'}. Tick "Show closed" to see ${out.closed === 1 ? 'it' : 'them'}.`);
    load();
  } catch { toast('Could not reach the dashboard server.'); }
};

// Offer to archive once applications have been quiet for 30 days. The count is career-ops' own,
// asked again when the applications change; nothing is archived until you confirm the list.
const QUIET_DAYS = 30;
let quietKey = '';
async function checkQuiet() {
  const old = new Date(); old.setDate(old.getDate() - QUIET_DAYS);
  const maybe = data.rows.filter((r) => r.status === 'Applied' && (r.applied || r.date) < dayText(old));
  const key = `${dayText(old)}|${maybe.map((r) => r.num)}`;
  if (key === quietKey) return;
  quietKey = key;
  let n = 0;
  if (maybe.length) try { n = (await api(`/api/stale?days=${QUIET_DAYS}`)).candidates.length; } catch { quietKey = ''; }
  if (quietKey && quietKey !== key) return; // a newer check is on its way
  $('archiveBtn').hidden = !n;
  $('archiveBtn').textContent = `Archive ${n} quiet`;
  $('archiveBtn').title = `No reply for ${QUIET_DAYS} days. You see the list first.`;
}

// Remembered view: filter, sort, search and "show skipped" survive a reload.
function saveView() {
  localStorage.setItem('view', JSON.stringify({ sortKey, sortDir, tileFilter, q: $('q').value, skipped: $('showSkipped').checked, when: $('fWhen').value, least: $('fScore').value, map: window.jobMap?.saved() }));
}
try {
  const v = JSON.parse(localStorage.getItem('view') || '{}');
  if (v.sortKey) { sortKey = v.sortKey; sortDir = v.sortDir || 1; }
  tileFilter = v.tileFilter || null;
  $('q').value = v.q || '';
  $('showSkipped').checked = Boolean(v.skipped);
  $('fWhen').value = v.when || ''; $('fScore').value = v.least || '';
  window.jobMap?.restore(v.map);
} catch { /* first visit */ }

// "/" jumps to search, as on most sites.
document.addEventListener('keydown', (e) => {
  if (!['/', '?'].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey || preview) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
  e.preventDefault();
  if (e.key === '?') return startTour();
  $('q').focus(); $('q').select();
});

// Desktop notifications for interview invites and offers (opt-in, this browser only).
const canNotify = 'Notification' in window;
function paintBell() {
  const btn = $('bellBtn');
  if (!canNotify) { btn.hidden = true; return; }
  const on = Notification.permission === 'granted' && localStorage.getItem('notify') !== 'off';
  btn.innerHTML = icon(on ? 'bell' : 'belloff');
  btn.setAttribute('aria-pressed', String(on));
  btn.setAttribute('aria-label', on ? 'Turn off notifications for interview invites and offers' : 'Notify me about interview invites and offers');
  btn.title = on ? 'Notifications on' : 'Notifications off';
}
$('bellBtn').onclick = async () => {
  if (Notification.permission === 'granted') {
    localStorage.setItem('notify', localStorage.getItem('notify') === 'off' ? 'on' : 'off');
  } else if (Notification.permission === 'denied') {
    toast('Notifications are blocked for this page. Allow them in your browser\'s site settings.');
  } else {
    const p = await Notification.requestPermission();
    localStorage.setItem('notify', 'on');
    if (p !== 'granted') toast('Notifications stay off.');
  }
  paintBell();
};
function notify(r, label) {
  if (!canNotify || Notification.permission !== 'granted' || localStorage.getItem('notify') === 'off') return;
  const n = new Notification(`${label}: ${r ? r.company : 'new email'}`, { body: r ? r.role : '', tag: `job-${r?.num || 'mail'}` });
  n.onclick = () => { window.focus(); if (r) openPreview(r.num); n.close(); };
}
paintBell();

// ── Buttons that do the work for you: find jobs, rate a job, tailor a CV, set up ──
// The server runs career-ops' own scanner and career-ops' web app (actions.mjs); the page
// starts a task, then follows it in the work bar under the masthead.
async function api(path, body) {
  const res = await fetch(path, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out?.message || `the dashboard answered ${res.status}`);
  return out;
}
let job = null, jobTimer = null;
async function pollJob() {
  clearTimeout(jobTimer); jobTimer = null;
  const was = job?.state;
  try { job = await api('/api/job'); } catch { return; /* offline: the live line says so */ }
  if (was === 'running' && job?.state !== 'running') { settingsData = null; load(); loadSetup(true); }
  renderWork();
  if ($('wizDlg').open && wiz.step === 1) paintWizard();
  if (job?.state === 'running') jobTimer = setTimeout(pollJob, 1500);
}
async function startJob(path, body, what) {
  try {
    job = await api(path, body);
    localStorage.removeItem('workSeen');
    renderWork(); pollJob();
    return true;
  } catch (e) { toast(`Could not start ${what}: ${e.message}`); return false; }
}
const took = (j) => { const s = Math.max(0, Math.round(((j.endedAt || Date.now()) - j.startedAt) / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };
function renderWork() {
  const el = $('work');
  renderRun(runJob()); // "Find, rate and apply" has a panel of its own
  if (!job || job.kind === 'auto' || (job.state !== 'running' && localStorage.getItem('workSeen') === String(job.id))) { el.hidden = true; return; }
  el.hidden = false;
  el.className = `work ${job.state === 'stopped' ? 'error' : job.state}`;
  const r = job.result || {};
  let line = '', acts = '';
  if (job.state === 'running') {
    line = `<span class="spin" aria-hidden="true"></span><span class="ws"><b>${esc(job.steps.at(-1) || 'Starting')}…</b> ${took(job)}</span>`;
    acts = '<button type="button" class="tmore" data-w="stop">Stop</button>';
  } else if (job.state === 'done') {
    const row = job.kind === 'evaluate' ? data?.rows.find((x) => x.report === r.report) : job.kind === 'pdf' ? data && byNum(job.meta?.num) : null;
    line = `<span class="ws">${{
      evaluate: row ? `Rated ${esc(row.score || '')} for <b>${esc(row.company)}</b>.` : 'Rated. It shows in the list in a moment.',
      pdf: 'Your tailored CV is ready.',
      scan: `Found <b>${r.added} new ${r.added === 1 ? 'job' : 'jobs'}</b>${r.failed ? `. ${r.failed} ${r.failed === 1 ? 'board' : 'boards'} didn't answer and will be tried again next time` : ''}.`,
      cv: 'Your CV is read. Check it before it\'s saved.',
    }[job.kind] || 'Done.'} <span>${took(job)}</span></span>`;
    acts = (row ? `<button type="button" class="hbtn primary" data-w="open">${job.kind === 'pdf' ? 'Open the CV' : 'Open the evaluation'}</button>` : '')
      + (job.kind === 'scan' && r.added ? '<button type="button" class="hbtn primary" data-w="pool">See them</button>' : '')
      + (job.kind === 'cv' && r.markdown ? '<button type="button" class="hbtn primary" data-w="cv">Check it</button>' : '')
      + '<button type="button" class="tmore" data-w="close">Close</button>';
    el.dataset.num = row?.num || '';
  } else {
    line = `<span class="ws"><b>${job.state === 'stopped' ? 'Stopped.' : 'Didn\'t finish.'}</b> ${esc(job.state === 'stopped' ? '' : job.error || '')}</span>`;
    acts = '<button type="button" class="tmore" data-w="close">Close</button>';
  }
  el.innerHTML = `<span class="wt">${esc(job.title)}</span>${line}<span class="acts">${acts}</span>`;
  el.querySelectorAll('[data-w]').forEach((b) => b.onclick = async () => {
    const w = b.dataset.w;
    if (w === 'stop') { b.disabled = true; try { await api('/api/job/stop', {}); } catch (e) { toast(`Could not stop: ${e.message}`); } pollJob(); return; }
    if (w === 'open') openPreview(Number(el.dataset.num), job.kind === 'pdf' ? 'cv' : 'report');
    if (w === 'pool') openFind(true, job.meta?.places);
    if (w === 'cv') return openWizard(1);
    localStorage.setItem('workSeen', String(job.id)); renderWork();
  });
}

// The AI part is career-ops' web app. A new install may not have it yet: offer the one-time install.
async function paintAi(noteId, goId) {
  const n = $(noteId), go = goId && $(goId);
  let ai;
  try { ai = await api('/api/ai'); } catch { n.innerHTML = ''; return; }
  if (ai.installed) { n.innerHTML = ''; if (go) go.disabled = false; return; }
  if (go) go.disabled = true;
  if (ai.install?.state === 'running') {
    n.innerHTML = `<p><span class="spin" aria-hidden="true"></span> Installing the AI part: ${esc(ai.install.step)}. You can close this and come back.</p>`;
    if (n.isConnected) setTimeout(() => paintAi(noteId, goId), 3000);
    return;
  }
  n.innerHTML = `<p>The AI part of career-ops isn't installed yet. It's a one-time download of about 400 MB and takes a few minutes.${ai.install?.state === 'error' ? ` <span class="warnline">The last try failed: ${esc(ai.install.error)}</span>` : ''}</p>
    <p><button type="button" class="hbtn" data-install>Install the AI part</button></p>`;
  n.querySelector('[data-install]').onclick = async () => {
    try { await api('/api/ai/install', {}); } catch (e) { toast(`Could not install: ${e.message}`); }
    paintAi(noteId, goId);
  };
}

// Rate a job: a link or a pasted description
$('rateBtn').onclick = () => { $('rateIn').value = ''; $('rateDlg').showModal(); $('rateIn').focus(); paintAi('aiNote', 'rateGo'); };
$('rateCancel').onclick = () => $('rateDlg').close();
$('rateGo').onclick = async () => {
  const v = jobLink($('rateIn').value);
  if (!v) { toast('Paste a job link or the job description first.'); $('rateIn').focus(); return; }
  busy($('rateGo'), async () => { if (await startJob('/api/rate', { input: v }, 'the rating')) $('rateDlg').close(); });
};

// Find new jobs: run the scanner, then pick from what it found (data/pipeline.md)
// places: only these countries (country codes, from the map); none means everywhere you search
let poolOffset = 0, poolTimer = null, findPlaces = [];
function openFind(fresh, places = []) {
  findPlaces = places;
  const where = places.length ? jobMap.said(places) : '';
  $('findT').textContent = where ? `Find new jobs in ${where}` : 'Find new jobs';
  $('findPlace').hidden = !where; $('findAbout').hidden = Boolean(where);
  $('findPlace').textContent = `Checking looks at the same job boards and companies as always, and keeps only postings that name ${where}. Remote jobs that don't name it are left out. Your search settings stay as they are. Nothing is rated yet: pick the ones worth a closer look.`;
  $('scanGo').textContent = where ? `Check job boards for ${where}` : 'Check job boards now';
  $('poolNew').checked = Boolean(fresh);
  if (!$('findDlg').open) $('findDlg').showModal();
  loadPool();
}
async function loadPool(more) {
  if (!more) { poolOffset = 0; $('poolList').innerHTML = `<li>${skeleton(5)}</li>`; }
  const q = $('poolQ').value.trim(), fresh = $('poolNew').checked;
  try {
    const out = await api(`/api/pipeline?q=${encodeURIComponent(q)}&offset=${poolOffset}${fresh ? '&new=1' : ''}${findPlaces.length ? `&places=${findPlaces}` : ''}`);
    const html = out.items.map((i) => `<li><div><div class="co">${esc(i.company || 'Company not given')}</div>
      <div class="sub">${esc([i.title, i.location, i.posted && `posted ${i.posted}`].filter(Boolean).join(' · '))}</div></div>
      ${safeUrl(i.url) ? `<a class="tmore" href="${esc(i.url)}" target="_blank" rel="noopener">Posting</a>` : ''}
      <button type="button" class="hbtn" data-rate="${esc(i.url)}" aria-label="Rate ${esc(i.company)}: ${esc(i.title)}">Rate</button></li>`).join('');
    if (more) $('poolList').insertAdjacentHTML('beforeend', html);
    else $('poolList').innerHTML = html || `<li><p class="empty">${q || fresh ? 'Nothing matches.' : 'No jobs waiting. Check the job boards to find some.'}</p></li>`;
    poolOffset += out.items.length;
    $('poolCount').textContent = out.total;
    $('poolMore').hidden = poolOffset >= out.total;
    $('poolList').querySelectorAll('[data-rate]').forEach((b) => b.onclick = () => busy(b, async () => {
      if (await startJob('/api/rate', { input: b.dataset.rate }, 'the rating')) $('findDlg').close();
    }));
  } catch (e) { $('poolList').innerHTML = `<li><p class="empty">Could not load the list: ${esc(e.message)}</p></li>`; }
}
$('findBtn').onclick = () => openFind(false);
$('findClose').onclick = () => $('findDlg').close();
$('poolMore').onclick = () => loadPool(true);
$('poolNew').onchange = () => loadPool();
$('poolQ').oninput = () => { clearTimeout(poolTimer); poolTimer = setTimeout(() => loadPool(), 250); };
$('scanGo').onclick = () => busy($('scanGo'), async () => {
  if (await startJob('/api/find', { places: findPlaces }, 'the check')) {
    $('findDlg').close();
    toast('Checking your job boards. Takes a few minutes.');
  }
});

// What you're looking for: one form, used by the setup wizard and by Settings
const WORK_STYLES = ['Remote only', 'Remote or hybrid', 'Remote, hybrid or on-site', 'On-site or hybrid'];
const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'CAD', 'AUD', 'INR'];
const chip = (v) => `<span class="chip" data-v="${esc(v)}">${esc(v)}<button type="button" aria-label="Remove ${esc(v)}">${icon('x')}</button></span>`;
const chips = (name, items, id, placeholder) => `<div class="chips" data-chips="${name}">${items.map(chip).join('')}<input type="text" id="${id}" placeholder="${esc(placeholder)}" autocomplete="off"></div>`;
const chipValues = (root, name) => [...root.querySelectorAll(`[data-chips="${name}"] .chip`)].map((c) => c.dataset.v);
function bindChips(root) {
  root.querySelectorAll('.chips').forEach((box) => {
    const input = box.querySelector('input');
    const add = () => {
      for (const v of input.value.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)) {
        if (![...box.querySelectorAll('.chip')].some((c) => c.dataset.v.toLowerCase() === v.toLowerCase())) input.insertAdjacentHTML('beforebegin', chip(v));
      }
      input.value = '';
    };
    box.onclick = (e) => { const b = e.target.closest('.chip button'); if (b) { b.parentElement.remove(); input.focus(); } else if (e.target === box) input.focus(); };
    input.onkeydown = (e) => { if (['Enter', ',', ';'].includes(e.key)) { e.preventDefault(); add(); } };
    input.onblur = add;
  });
}
function searchForm(s, p) {
  const opts = (list, cur, empty) => (empty && !cur ? `<option value="">${empty}</option>` : '') + (cur && !list.includes(cur) ? [cur, ...list] : list).map((x) => `<option${x === cur ? ' selected' : ''}>${esc(x)}</option>`).join('');
  const radio = (v, label) => `<label class="radio"><input type="radio" name="${p}visa" value="${v}"${s.needsSponsorship === (v === 'yes') && s.needsSponsorship !== null ? ' checked' : ''}> ${label}</label>`;
  return `<form class="form" id="${p}form" novalidate>
    <div class="row"><div class="f"><label for="${p}name">Your name</label><input type="text" id="${p}name" value="${esc(s.name)}" autocomplete="name"></div>
      <div class="f"><label for="${p}email">Email for applications</label><input type="email" id="${p}email" value="${esc(s.email)}" autocomplete="email"></div></div>
    <div class="f"><label for="${p}loc">Where you live</label><input type="text" id="${p}loc" value="${esc(s.location)}" placeholder="City, Country" autocomplete="address-level2"></div>
    <div class="f"><label for="${p}roles">Job titles to look for</label>${chips('roles', s.roles, `${p}roles`, 'Type a title, then press Enter')}
      <p class="help">Shorter finds more: “Data Analyst” also finds “Senior Data Analyst”.</p></div>
    <div class="f"><label for="${p}places">Where you want to work</label>${chips('places', s.places, `${p}places`, 'A country, a city, or Remote')}
      <p class="help">Empty means anywhere.${s.otherPlaceRules?.length ? ` Your <code>portals.yml</code> also has other place rules (${esc(s.otherPlaceRules.join(', '))}); they stay as they are.` : ''}</p></div>
    <div class="f"><label for="${p}remote">How you want to work</label><select id="${p}remote">${opts(WORK_STYLES, s.remote, 'Choose one')}</select></div>
    <div class="f"><label for="${p}min">Yearly salary you're aiming for, before tax</label>
      <div class="row"><input type="text" inputmode="decimal" id="${p}min" value="${s.compMin ?? ''}" placeholder="Lowest" aria-label="Lowest salary">
        <input type="text" inputmode="decimal" id="${p}max" value="${s.compMax ?? ''}" placeholder="Highest" aria-label="Highest salary">
        <select id="${p}cur" aria-label="Currency">${opts(CURRENCIES, s.currency, 'Currency')}</select></div></div>
    <fieldset><legend>Do you need a visa sponsor to work there?</legend>${radio('yes', 'Yes, I need sponsorship')}${radio('no', 'No')}</fieldset>
    <div class="f"><label for="${p}auth">Countries where you can already work</label>${chips('auth', s.authorizedIn, `${p}auth`, 'A country, then press Enter')}</div>
    <div class="formacts"><button type="submit" class="hbtn primary">Save</button><span class="msg" role="status"></span></div>
  </form>`;
}
function bindSearchForm(root, p, onSaved) {
  bindChips(root);
  const form = $(`${p}form`), msg = form.querySelector('.msg'), btn = form.querySelector('button[type=submit]');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = (id) => $(`${p}${id}`).value.trim();
    const roles = chipValues(form, 'roles');
    if (!roles.length) { msg.textContent = 'Add at least one job title.'; $(`${p}roles`).focus(); return; }
    const odd = ['min', 'max'].find((k) => v(k) && !money(v(k)));
    if (odd) { msg.textContent = 'Write the salary as a number, such as 65000 or 65k.'; $(`${p}${odd}`).focus(); return; }
    let min = v('min') ? money(v('min')) : null, max = v('max') ? money(v('max')) : null;
    if (min && max && min > max) [min, max] = [max, min];
    if (Boolean(min) !== Boolean(max)) { msg.textContent = 'Give both a lowest and a highest salary, or neither.'; $(`${p}${min ? 'max' : 'min'}`).focus(); return; }
    const visa = form.querySelector(`input[name="${p}visa"]:checked`)?.value;
    const body = { name: v('name'), email: v('email'), location: v('loc'), roles, places: chipValues(form, 'places'), remote: v('remote'),
      compMin: min, compMax: max, currency: v('cur'), authorizedIn: chipValues(form, 'auth'), ...(visa ? { needsSponsorship: visa === 'yes' } : {}) };
    btn.disabled = true; msg.textContent = 'Saving…';
    try {
      const out = await api('/api/search', body);
      msg.textContent = out.changed ? 'Saved' : 'Nothing to change.';
      settingsData = null; loadSetup(true);
      onSaved?.(out);
    } catch (err) { msg.textContent = `Not saved: ${err.message}`; } finally { btn.disabled = false; }
  };
}

// Setup wizard: 1. your CV, 2. what you're looking for, 3. the daily search, 4. what to do next
const wiz = { step: 1, done: null, seed: null, rules: [] };
function openWizard(step) {
  wiz.step = step;
  if (!$('wizDlg').open) $('wizDlg').showModal();
  paintWizard();
}
const fileData = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(f); });
function paintWizard() {
  $('wizSteps').innerHTML = ['Your CV', 'What you\'re looking for', 'Every day', 'Next'].map((t, i) => `<span${wiz.step === i + 1 ? ' aria-current="step"' : ''}>${i + 1}. ${t}</span>`).join('');
  const b = $('wizBody'), hasCv = Boolean(setupData?.steps.find((s) => s.key === 'cv')?.done);
  const acts = (...x) => `<div class="dlgacts">${x.join('')}</div>`;
  const close = '<button type="button" class="tmore" data-z="close">Close</button>';
  const cvJob = job?.kind === 'cv' ? job : null;
  if (wiz.step === 1 && cvJob?.state === 'running') {
    b.innerHTML = `<p><span class="spin" aria-hidden="true"></span> <b>${esc(cvJob.steps.at(-1) || 'Starting')}…</b> This takes a minute or two.</p>`
      + acts(close, '<button type="button" class="hbtn" data-z="stop">Stop</button>');
  } else if (wiz.step === 1 && cvJob?.state === 'done' && cvJob.result?.markdown && wiz.done !== cvJob.id) {
    b.innerHTML = `<p>Check the names, dates and numbers. Everything is built from this.</p>
      <div class="cvprev md">${md(cvJob.result.markdown)}</div>`
      + acts('<button type="button" class="tmore" data-z="again">Use another file</button>', '<button type="button" class="hbtn primary" data-z="save">Save as my CV</button>');
  } else if (wiz.step === 1) {
    const failed = cvJob && cvJob.state !== 'done' && cvJob.state !== 'running' && wiz.done !== cvJob.id;
    b.innerHTML = `<p>${hasCv ? 'You already have a CV in career-ops. Upload a new one to replace it, or skip this step.'
      : 'career-ops rates jobs and writes tailored CVs from your CV. Upload it and the AI turns it into the text file career-ops reads. You check it before anything is saved.'}</p>
      ${failed ? `<p class="warnline">${esc(cvJob.error || 'Reading the CV stopped.')}</p>` : ''}
      <div class="form"><div class="f"><label for="wizFile">Your CV file</label><input type="file" id="wizFile" accept=".pdf,.docx,.txt,.md,application/pdf">
        <p class="help">PDF, Word or text. PDF and Word files need Claude Code as your AI tool; with another tool, paste the text instead.</p></div>
        <div class="f"><label for="wizText">Or paste the text of your CV</label><textarea id="wizText"></textarea></div></div>
      <div id="aiNote2"></div>`
      + acts(close, hasCv ? '<button type="button" class="tmore" data-z="skip">Skip</button>' : '', '<button type="button" class="hbtn primary" id="wizRead" data-z="read">Read my CV</button>');
    paintAi('aiNote2', 'wizRead');
  } else if (wiz.step === 2) {
    b.innerHTML = `<p>You can change this later in Settings.</p><div id="wizForm">${skeleton(6)}</div>`
      + acts('<button type="button" class="tmore" data-z="back">Back</button>', close);
    api('/api/search').then((s) => {
      // A CV just read suggests titles and a place, until you have your own
      const seed = wiz.seed || {};
      if (!s.roles.length && Array.isArray(seed.roles)) s.roles = seed.roles.filter((x) => typeof x === 'string').slice(0, 8);
      if (!s.location && typeof seed.location === 'string' && seed.location !== 'Remote') s.location = seed.location;
      $('wizForm').innerHTML = searchForm(s, 'wz');
      bindSearchForm($('wizForm'), 'wz', (out) => { wiz.rules = out.rules || []; wiz.step = 3; paintWizard(); });
    }).catch((e) => { $('wizForm').innerHTML = `<p class="empty">Could not read your settings: ${esc(e.message)}</p>`; });
  } else if (wiz.step === 3) {
    b.innerHTML = `<p>The dashboard can look for jobs by itself, once a day. You can change this or turn it off later in Settings.</p><div id="wizDaily">${skeleton(4)}</div>`
      + acts('<button type="button" class="tmore" data-z="back">Back</button>', '<button type="button" class="hbtn" data-z="skip">Skip</button>');
    showDaily($('wizDaily'), 'wd', () => { wiz.step = 4; paintWizard(); });
  } else {
    b.innerHTML = `<p>Your search is set.${wiz.rules.length ? ` Your scoring rules now have your ${esc(wiz.rules.join(', ').toLowerCase())}.` : ''}</p>
      <p>Next, find new jobs or rate one you already have.</p>
      <p class="help">Ratings work as they are. To make them sharper, ask career-ops in your AI tool: “Personalize my _profile.md from my CV”. It fills in how to present your experience.</p>`
      + acts(close, '<button type="button" class="hbtn" data-z="find">Find new jobs</button>', '<button type="button" class="hbtn primary" data-z="rate">Rate a job</button>');
  }
  b.querySelectorAll('[data-z]').forEach((x) => x.onclick = () => wizAct(x.dataset.z, x));
}
async function wizAct(z, btn) {
  if (z === 'close') return $('wizDlg').close();
  if (z === 'skip') { wiz.step++; return paintWizard(); }
  if (z === 'back') { wiz.step--; return paintWizard(); }
  if (z === 'find') { $('wizDlg').close(); return openFind(false); }
  if (z === 'rate') { $('wizDlg').close(); return $('rateBtn').click(); }
  if (z === 'stop') { btn.disabled = true; try { await api('/api/job/stop', {}); } catch (e) { toast(`Could not stop: ${e.message}`); } return pollJob(); }
  if (z === 'again') { wiz.done = job.id; localStorage.setItem('workSeen', String(job.id)); renderWork(); return paintWizard(); }
  if (z === 'read') {
    const f = $('wizFile').files[0], text = $('wizText').value.trim();
    if (!f && !text) { toast('Choose your CV file, or paste its text.'); return $('wizFile').focus(); }
    if (f && f.size > 10e6) return toast('That file is too large. Choose a CV under 10 MB.');
    btn.disabled = true;
    let body;
    try { body = f ? { data: await fileData(f), filename: f.name, type: f.type } : { text }; } catch { btn.disabled = false; return toast('Could not read that file.'); }
    if (await startJob('/api/cv/import', body, 'reading your CV')) paintWizard(); else btn.disabled = false;
  }
  if (z === 'save') {
    btn.disabled = true; btn.textContent = 'Saving…';
    try {
      await api('/api/cv/save', { markdown: job.result.markdown, base: job.result.base });
      wiz.done = job.id; wiz.seed = job.result.seed; localStorage.setItem('workSeen', String(job.id)); renderWork();
      toast('Saved your CV.'); loadSetup(true); settingsData = null;
      wiz.step = 2; paintWizard();
    } catch (e) { btn.disabled = false; btn.textContent = 'Save as my CV'; toast(`Not saved: ${e.message}`); }
  }
}
pollJob();

load();
setInterval(load, 5000);
// The daily search starts by itself: notice it without a reload
setInterval(() => { if (job?.state !== 'running' && !$('wizDlg').open) pollJob(); }, 30000);

// ── Backdrop: the contour lines of a landscape that slowly changes, drawn behind the cards ──
// The graphics card draws it, 30 times a second, so it costs the page almost nothing. It pauses while the page is out of sight
// and stands still if your system asks for less motion. Without WebGL the page is simply plain.
(() => {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return;
  canvas.id = 'backdrop'; canvas.setAttribute('aria-hidden', 'true');
  const vertex = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';
  // Every hill corner has a slope that slowly turns; the height between corners blends the four slopes around it
  const fragment = `#extension GL_OES_standard_derivatives : enable
    precision highp float;
    uniform float time, scale, tall; uniform vec3 ink;
    vec2 slope(vec2 c) {
      vec3 h = fract(vec3(c.xyx) * .1031); h += dot(h, h.yzx + 33.33);
      float a = fract((h.x + h.y) * h.z) * 6.2832 + time * .05;
      return vec2(cos(a), sin(a));
    }
    void main() {
      vec2 at = vec2(gl_FragCoord.x, tall - gl_FragCoord.y) / scale / 260., c = floor(at), d = at - c;
      vec2 u = d * d * d * (d * (d * 6. - 15.) + 10.);
      float height = mix(
        mix(dot(slope(c), d), dot(slope(c + vec2(1, 0)), d - vec2(1, 0)), u.x),
        mix(dot(slope(c + vec2(0, 1)), d - vec2(0, 1)), dot(slope(c + 1.), d - 1.), u.x), u.y);
      float level = height / .09, line = floor(level + .5);
      float away = abs(level - line) / max(length(vec2(dFdx(level), dFdy(level))), .0001) / scale; // distance to the nearest line, px
      float half_ = mod(line, 4.) < .5 ? .8 : .45; // every fourth line heavier, as on a map
      float alpha = exp(-pow(away / (half_ + .9), 2.)); // fades out softly, slightly out of focus
      gl_FragColor = vec4(ink * alpha, alpha);
    }`;
  let where;
  function setUp() {
    if (!gl.getExtension('OES_standard_derivatives')) return false;
    const program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    where = Object.fromEntries(['time', 'scale', 'tall', 'ink'].map((n) => [n, gl.getUniformLocation(program, n)]));
    return true;
  }
  if (!setUp()) return;
  document.body.prepend(canvas);
  function fit() {
    const scale = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(innerWidth * scale); canvas.height = Math.round(innerHeight * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform1f(where.scale, scale); gl.uniform1f(where.tall, canvas.height);
    const slate = getComputedStyle(document.documentElement).getPropertyValue('--slate').trim();
    gl.uniform3fv(where.ink, [1, 3, 5].map((i) => parseInt(slate.slice(i, i + 2), 16) / 255));
  }
  let frame = 0, last = -Infinity;
  function draw(now) {
    frame = still.matches ? 0 : requestAnimationFrame(draw);
    if (frame && now - last < 30) return; // about 30 a second is smooth at this pace
    last = now;
    gl.uniform1f(where.time, still.matches ? 0 : now / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function go() {
    if (gl.isContextLost()) return;
    cancelAnimationFrame(frame); last = -Infinity;
    fit(); frame = requestAnimationFrame(draw);
  }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(frame); });
  canvas.addEventListener('webglcontextrestored', () => { if (setUp()) go(); });
  still.addEventListener('change', go);
  addEventListener('resize', go);
  new MutationObserver(go).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  go();
})();
