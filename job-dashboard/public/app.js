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
  need_action: ['Needs your action', 'Responded'],
  responded: ['Reply', 'Responded'],
  auto_confirmation: ['Received confirmation', null],
};
// Stage = tracker status, moved forward by an email reply while the tracker still says Applied/Evaluated
function stage(r) {
  const s = SIGNALS[r.email]?.[1];
  return s && ['Applied', 'Speculative', 'Evaluated', 'Responded'].includes(r.status) ? s : r.status;
}
const TILES = [
  ['Today', 'Today', (r) => isToday(r)],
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
const byNum = (n) => data.rows.find((r) => r.num === n);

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
    tileFilter = tileFilter === b.dataset.t ? null : b.dataset.t; saveView(); render();
  });
}

function renderRows() {
  const q = $('q').value.trim().toLowerCase();
  const showSkipped = $('showSkipped').checked;
  const tf = TILES.find((t) => t[0] === tileFilter)?.[2];
  let rows = data.rows.filter((r) =>
    (tf ? tf(r) : showSkipped || !['SKIP', 'Discarded'].includes(r.status)) &&
    (!q || `${r.company} ${r.role} ${r.notes}`.toLowerCase().includes(q)));
  const cmp = {
    status: (a, b) => rank(a) - rank(b) || (b.score || 0) - (a.score || 0),
    score: (a, b) => (a.score || 0) - (b.score || 0),
    company: (a, b) => a.company.localeCompare(b.company),
    date: (a, b) => a.date.localeCompare(b.date) || a.num - b.num,
  }[sortKey];
  rows.sort((a, b) => cmp(a, b) * sortDir);
  $('count').textContent = `${rows.length}`;
  document.querySelectorAll('th[data-k]').forEach((th) => {
    const on = th.dataset.k === sortKey;
    th.setAttribute('aria-sort', on ? (sortDir > 0 ? 'ascending' : 'descending') : 'none');
    th.querySelector('.arrow').innerHTML = on ? icon(sortDir > 0 ? 'up' : 'down') : '';
  });

  $('rows').innerHTML = rows.map((r) => {
    const links = TABS.filter(([k]) => r[k]).map(([k, label]) => `<a href="#" data-tab="${k}">${label}</a>`).join('');
    const tools = [
      r.score >= 4 && `<a class="ibtn" href="${esc(referralUrl(r.company))}" target="_blank" rel="noopener noreferrer" title="Find people at ${esc(r.company)} on LinkedIn to ask for a referral" aria-label="Find people at ${esc(r.company)} on LinkedIn for a referral">${icon('people')}</a>`,
      safeUrl(r.url) && `<a class="ibtn" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" title="Open the job posting" aria-label="Open the ${esc(r.company)} job posting">${icon('external')}</a>`,
      r.cv && `<a class="ibtn" href="#" data-reveal="1" title="Open the folder with this CV and cover letter" aria-label="Open the ${esc(r.company)} application folder">${icon('folder')}</a>`,
    ].filter(Boolean).join('');
    const sig = SIGNALS[r.email];
    const email = !r.email ? ''
      : sig && !sig[1] ? `<div class="sig quiet">${icon('check')}${esc(sig[0])}</div>`
      : `<div class="sig"><span class="pill p-${esc(sig?.[1] || '')}">${icon('mail')}${esc(sig?.[0] || r.email)}</span></div>`;
    const fu = dueFollowup(r);
    const follow = fu ? `<div class="sig"><span class="pill p-due">${icon('clock')}Follow up · applied ${fu.days} days ago</span></div>` : '';
    const dim = ['Rejected', 'SKIP', 'Discarded'].includes(stage(r)) ? 'dim' : '';
    return `<tr class="row ${dim} ${flash.has(r.num) ? 'flash' : ''}" data-n="${r.num}" tabindex="0" aria-haspopup="dialog" title="Open ${esc(r.company)}">
      <td class="score ${r.score ? scoreCls(r.score) : ''}">${r.score ? r.score.toFixed(1) : '–'}</td>
      <td class="job"><b>${esc(r.company)}</b><div class="role">${esc(r.role)}</div></td>
      <td class="st"><span class="pill p-${esc(r.status)}">${esc(r.status)}</span>${email}${follow}</td>
      <td class="when">${esc(r.date)}</td>
      <td class="docs"><div class="dl">${links}${tools ? `<span class="tools">${tools}</span>` : ''}</div></td></tr>`;
  }).join('') || `<tr><td colspan="5" class="empty">${data.rows.length
    ? `No jobs match${$('q').value ? ` “${esc($('q').value)}”` : ' this filter'}.`
    : `No jobs yet. Give career-ops a job posting to evaluate and it shows up here.${data.tracker ? ` (Looking for the tracker at <code>${esc(data.tracker)}</code>.)` : ''}`}</td></tr>`;
  // A row opens the job's panel: evaluation, documents, status and notes in one place
  $('rows').querySelectorAll('tr.row').forEach((tr) => {
    tr.onclick = (e) => {
      const a = e.target.closest('a');
      if (a && a.dataset.reveal) { e.preventDefault(); const r = byNum(+tr.dataset.n); return reveal(r.cv, r.company); }
      if (a && !a.dataset.tab) return;
      if (a) { e.preventDefault(); return openPreview(+tr.dataset.n, a.dataset.tab); }
      openPreview(+tr.dataset.n);
    };
    tr.onkeydown = (e) => { if (e.target === tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openPreview(+tr.dataset.n); } };
  });
}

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
  if ($('dmake')) $('dmake').onclick = () => startJob('/api/tailor', { num: r.num }, 'the CV');
  $('dtabs').querySelectorAll('button').forEach((b) => b.onclick = () => { preview.tab = b.dataset.tab; showTab(); });
  const body = $('dbody');
  const p = r[tab];
  if (!p) { body.innerHTML = '<div class="doc"><p class="empty">Not available for this job.</p></div>'; return; }
  if (p.endsWith('.pdf')) { body.innerHTML = `<iframe src="${file(p)}#view=FitH" title="${esc(tab)}"></iframe>`; return; }
  body.innerHTML = '<div class="doc"><p class="empty">Loading…</p></div>';
  try {
    if (tab === 'report') {
      const res = await fetch(`/api/report?p=${encodeURIComponent(p)}`);
      if (!res.ok) throw new Error();
      body.innerHTML = renderReport(await res.json(), r);
    } else {
      const res = await fetch(file(p));
      if (!res.ok) throw new Error();
      body.innerHTML = `<div class="doc md">${md(await res.text())}</div>`;
    }
    body.scrollTop = 0;
  } catch { body.innerHTML = '<div class="doc"><p class="empty">Could not load this file.</p></div>'; }
}

// Opens the file manager with the file selected (for a job: its CV, with the cover letter next to it)
async function reveal(path, label) {
  try {
    const res = await fetch(`/api/reveal?p=${encodeURIComponent(path)}`, { method: 'POST' });
    toast(res.ok ? `Opened the folder for ${label}` : 'Could not open the folder');
  } catch { toast('Could not open the folder: is the dashboard server running?'); }
}

// Settings panel: the user-layer files that steer scans and scoring, read-only.
const SET_TABS = [['search', 'Job search'], ['profile', 'Profile'], ['skills', 'Skills'], ['rules', 'Scoring rules'], ['email', 'Email']];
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
    toast(`${name} switched ${enabled ? 'on' : 'off'}. The next scan uses it.`);
  } catch { toast('Could not reach the dashboard server.'); } finally { btn.disabled = false; }
}
const onOff = (on) => `<span class="pill ${on ? 'on' : 'off'}">${on ? 'On' : 'Off'}</span>`;
const src = (s, keys) => `<div class="src">${keys.map((k) => s.files[k]
  ? `<span>From <code>${esc(s.files[k])}</code></span><a href="#" data-reveal="${esc(s.files[k])}">${icon('folder')}Show in folder</a>`
  : k === 'custom' ? '<span>No <code>modes/_custom.md</code>: house rules are optional.</span>'
  : `<span>No <code>${esc({ portals: 'portals.yml', profile: 'config/profile.yml', cv: 'cv.md', rules: 'modes/_profile.md', custom: 'modes/_custom.md' }[k])}</code> yet: the setup questions create it.</span>`).join('')}</div>`;
const tip = (...lines) => `<div class="tip">${lines.map((l) => `<p>${l}</p>`).join('')}</div>`;
const HOWTO = 'Edit the file, or tell career-ops what to change in plain words. The next scan or evaluation uses it.';

function settingsSearch(s) {
  const x = s.search;
  let out = tip('Scans only look where this says to: the job boards, the web search queries and the company career pages that are switched on. The title filter then decides which listings get through.',
    'Few results? Switch on more boards or queries for the countries you want, or add job titles. Too much noise? Add words to the negative title filter, or switch sources off.', 'Your answers below and the On and Off switches are saved to <code>config/profile.yml</code> and <code>portals.yml</code>. The next check uses them.') + src(s, ['portals'])
    + `<details class="sec" open><summary><h2>What you're looking for</h2></summary><div id="searchBox"><p class="empty">Loading…</p></div></details>`;
  if (!x) return out;
  if (x.error) return out + `<p class="empty">${esc(x.error)}</p>`;
  const count = (a) => `${a.filter((i) => i.enabled).length}<small> of ${a.length}</small>`;
  out += `<div class="stats" id="srcStats"><div><b>${count(x.boards)}</b>Job boards on</div><div><b>${count(x.queries)}</b>Search queries on</div><div><b>${count(x.companies)}</b>Companies tracked</div></div>`;
  const items = (a, sub, list) => a.length ? `<ul class="setlist">${a.map((i) => `<li>${toggle(list, i)}<div><div>${esc(i.name || '(unnamed)')}</div>${sub(i) ? `<div class="sub">${esc(sub(i))}</div>` : ''}</div></li>`).join('')}</ul>` : '<p class="empty">None</p>';
  const sec = (title, body, open) => `<details class="sec"${open ? ' open' : ''}><summary><h2>${title}</h2></summary><div>${body}</div></details>`;
  const sorted = (a) => [...a].sort((p, q) => q.enabled - p.enabled);
  out += sec('Job boards', items(sorted(x.boards), (i) => [i.provider, i.notes].filter(Boolean).join(' · '), 'boards'), true);
  out += sec('Title filter', x.title_filter ? yv(x.title_filter) : '<p class="empty">No title filter: every title gets through.</p>', true);
  out += sec('Location filter', x.location_filter ? yv(x.location_filter) : '<p class="empty">No location filter.</p>');
  out += sec('Web search queries', items(sorted(x.queries), (i) => i.query, 'queries'));
  out += sec('Tracked companies', items(sorted(x.companies), () => '', 'companies'));
  return out;
}
function settingsProfile(s) {
  const p = s.profile;
  return tip('Every job is scored against your target roles and archetypes, and against your location and salary terms. Change them when your search changes, and scores follow.',
    '<b>Auto PDF score threshold:</b> jobs scoring at or above it get a tailored CV automatically. <b>Language:</b> the language reports and letters are written in.', HOWTO)
    + src(s, ['profile'])
    + (!p ? '' : p.error ? `<p class="empty">${esc(p.error)}</p>` : Object.keys(p).length ? yv(p) : '<p class="empty">Nothing set yet.</p>');
}
function settingsSkills(s) {
  return tip('Evaluations check each job requirement against your CV. A skill you have but haven\'t written down counts as a gap and lowers the score.',
    'Add missing skills to your CV, or ask career-ops to run the <code>expand</code> mode, which looks for skills you forgot to list.', 'Have a newer CV? <button type="button" class="tmore" data-newcv>Upload it</button> and it replaces this one after you check it.')
    + src(s, ['cv'])
    + (s.skills ? `<div class="md">${md(s.skills)}</div>` : s.files.cv ? '<p class="empty">No skills section found in cv.md (a heading with “Skills” in it).</p>' : '');
}
function settingsRules(s) {
  return tip('Your salary targets, location policy, deal-breakers and how to frame your experience. Every score changes when this file changes.',
    '<code>modes/_custom.md</code> holds your house rules: writing style, workflow and output preferences.', HOWTO)
    + src(s, ['rules', 'custom'])
    + (s.rules ? `<div class="md">${md(s.rules)}</div>` : '')
    + (s.custom ? `<details class="sec"><summary><h2>House rules (modes/_custom.md)</h2></summary><div class="md">${md(s.custom)}</div></details>` : '');
}
let settingsData = null;
async function showSettings() {
  const tab = preview.tab;
  $('dtabs').innerHTML = SET_TABS.map(([k, label]) => `<button type="button" data-tab="${k}" class="${k === tab ? 'on' : ''}" aria-pressed="${k === tab}">${label}</button>`).join('');
  $('dtabs').querySelectorAll('button').forEach((b) => b.onclick = () => { preview.tab = b.dataset.tab; showSettings(); });
  const body = $('dbody');
  try {
    if (!settingsData) {
      body.innerHTML = '<div class="doc"><p class="empty">Loading…</p></div>';
      const res = await fetch('/api/settings', { cache: 'no-store' });
      if (!res.ok) throw new Error();
      settingsData = await res.json();
    }
    const s = settingsData;
    body.innerHTML = `<div class="doc md">${{ search: settingsSearch, profile: settingsProfile, skills: settingsSkills, rules: settingsRules, email: settingsEmail }[tab](s)}</div>`;
    body.querySelectorAll('.sw').forEach((b) => b.onclick = () => flipSource(b));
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
  $('dtitle').textContent = 'Settings that shape your results';
  $('drole').textContent = 'From your career-ops files. What you\'re looking for and the On and Off switches can be changed here.';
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
const seen = JSON.parse(localStorage.getItem('seenChanges') || '[]');
const feedKeys = new Set();
function renderFeed() {
  const fromLog = data.log.map((e) => ({ date: e.date, num: e.num, from: e.from, to: e.to }));
  const items = [...seen, ...fromLog]
    .filter((e, i, a) => a.findIndex((x) => x.num === e.num && x.to === e.to) === i)
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60);
  const firstPaint = !feedKeys.size;
  $('feed').innerHTML = items.map((e) => {
    const key = `${e.num}|${e.to}`, fresh = !firstPaint && !feedKeys.has(key);
    feedKeys.add(key);
    const r = byNum(e.num);
    const name = r ? `${esc(r.company)} – ${esc(r.role)}` : `#${e.num}`;
    return `<li${fresh ? ' class="new"' : ''}><span class="pill p-${esc(e.to)}">${esc(e.to)}</span> ${name}<div class="when">${esc(e.date.slice(0, 16).replace('T', ' '))}${e.from && e.from !== '-' ? ` · was ${esc(e.from)}` : ''}</div></li>`;
  }).join('') || '<p class="empty">Nothing yet. When an application is sent, it shows up here within a few seconds.</p>';
}

const FEEDBACK = { sent: 'Feedback requested by email', draft: 'Feedback request saved as a Gmail draft', 'skipped-no-reply': 'No feedback request: sender does not take replies' };
function renderReplies() {
  const reps = [...data.replies].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const gmail = (u) => (/^https:\/\/mail\.google\.com\//.test(u || '') ? u : null);
  $('replies').innerHTML = reps.length
    ? `<ul class="feed">${reps.slice(0, 40).map((m) => {
        const sig = SIGNALS[m.signal];
        const r = m.tracker_num ? byNum(Number(m.tracker_num)) : null;
        const link = gmail(m.gmail_link);
        return `<li>${sig ? `<span class="pill p-${esc(sig[1] || '')}">${esc(sig[0])}</span> ` : ''}<b>${esc(r ? r.company : (m.company || m.from || ''))}</b>
          <div>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer" title="Open in Gmail">${esc(m.subject || '(no subject)')}</a>` : esc(m.subject || '')}</div>
          <div class="when">${esc(String(m.date || '').slice(0, 16).replace('T', ' '))}${r ? ` · ${esc(r.role)}` : ''}</div>${FEEDBACK[m.feedback_request] ? `<div class="when">${FEEDBACK[m.feedback_request]}</div>` : ''}</li>`;
      }).join('')}</ul>`
    : '<p class="empty">No replies yet. To see answers from companies here, <a href="#" data-email-help>link your email</a>.</p>';
  $('replies').querySelector('[data-email-help]')?.addEventListener('click', (e) => { e.preventDefault(); openSettings('email'); });
}

function renderDateline() {
  const live = data.rows.filter((r) => !['SKIP', 'Discarded'].includes(r.status)).length;
  $('dateline').textContent = `${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · ${live} ${live === 1 ? 'listing' : 'listings'}${data.demo ? ' · demo data' : ''}`;
}
function render() {
  renderDateline(); renderTiles(); renderRows(); renderFeed(); renderReplies();
  $('archiveBtn').hidden = !data.rows.some((r) => stage(r) === 'Applied');
  // Keep an open job panel in step with the tracker
  const r = preview && !preview.settings && byNum(preview.num);
  if (r) paintHead(r);
  if (r && $('dsel') && document.activeElement !== $('dsel')) { $('dsel').value = r.status; $('dsave').disabled = true; }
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
      $('updated').textContent = `Live · checked ${new Date().toLocaleTimeString()} · ${emailLine(data.email)}`;
      loadSetup();
      return;
    }
    const next = JSON.parse(text);
    // The dashboard was updated: load the new page, unless you're in the middle of something
    if (data?.build && next.build !== data.build) {
      if (!preview && !document.querySelector('dialog[open]') && !touring && job?.state !== 'running') return location.reload();
      next.build = data.build; // try again on the next check
    }
    prev = data; data = next; dataJson = text; diff(); render();
    $('dot').classList.remove('off');
    $('updated').textContent = `${data.updated ? `Live · tracker changed ${new Date(data.updated).toLocaleString()}` : 'Live · no tracker yet'} · ${emailLine(data.email)}`;
    loadSetup(!prev || prev.rows.length !== data.rows.length);
    if (job?.state !== 'running' && !jobTimer) pollJob();
  } catch {
    $('dot').classList.add('off');
    $('updated').textContent = 'Offline: is the dashboard server running?';
  }
}

document.querySelectorAll('th[data-k] button').forEach((btn) => btn.onclick = () => {
  const th = btn.parentElement;
  const k = th.dataset.k;
  sortDir = sortKey === k ? -sortDir : (k === 'score' || k === 'date' ? -1 : 1);
  sortKey = k; saveView(); renderRows();
});
$('q').oninput = () => { saveView(); renderRows(); };
$('showSkipped').onchange = () => { saveView(); renderRows(); };
// Today: jobs that need you now. Follow-ups due come from career-ops' cadence rules
// (followup-cadence.mjs), replies from the email check, ready jobs from the tracker.
const OPEN_STAGES = ['Evaluated', 'Speculative', 'Applied', 'Responded'];
function dueFollowup(r) {
  const f = (data.followups || []).find((x) => x.num === r.num);
  // A job with a real reply needs an answer, not a follow-up
  return f && OPEN_STAGES.includes(stage(r)) && (!r.email || r.email === 'auto_confirmation') ? f : null;
}
const needsAnswer = (r) => ['interview_invite', 'need_action', 'offer'].includes(r.email) && OPEN_STAGES.includes(r.status);
const isToday = (r) => needsAnswer(r) || Boolean(dueFollowup(r)) || TILES[1][2](r);

// Status changes from the side panel, through career-ops' own set-status.mjs.
const selfChanges = new Set();
function renderStatusForm(r) {
  $('dstatus').hidden = false;
  $('dstatus').innerHTML = `<label for="dsel">Status</label>
    <select id="dsel">${(data.states || []).map((s) => `<option${s === r.status ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select>
    <input id="dnote" type="text" maxlength="300" placeholder="Note (optional)" aria-label="Note for this status change">
    <button type="button" class="hbtn primary" id="dsave" disabled>Save</button>`;
  const sel = $('dsel'), save = $('dsave');
  sel.onchange = () => { save.disabled = sel.value === byNum(r.num).status; };
  $('dnote').onkeydown = (e) => { if (e.key === 'Enter' && !save.disabled) save.click(); };
  save.onclick = async () => {
    const cur = byNum(r.num);
    save.disabled = true; save.textContent = 'Saving…';
    const ok = await postStatus({ num: cur.num, status: sel.value, expect: cur.status, note: $('dnote').value }, `${cur.company}: ${cur.status} → ${sel.value}`);
    save.textContent = 'Save';
    if (ok) $('dnote').value = ''; else save.disabled = false;
  };
}
async function postStatus(body, doneMsg) {
  try {
    selfChanges.add(body.num);
    const res = await fetch('/api/status', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
      selfChanges.delete(body.num);
      toast(res.status === 503 ? 'The tracker is busy. Try again in a moment.' : `Could not change the status${out.message ? `: ${out.message}` : '.'}`);
      return false;
    }
    toast(doneMsg, body.undo ? null : ['Undo', () => postStatus({ num: body.num, undo: true }, 'Change undone')]);
    await load();
    return true;
  } catch { selfChanges.delete(body.num); toast('Could not reach the dashboard server.'); return false; }
}

// Getting started: five steps that tick themselves off as career-ops creates each file.
const SETUP = {
  cv: ['Add your CV', 'Upload it as a PDF, Word or text file. The AI turns it into the text every rating and tailored CV uses.', ['Add my CV', () => openWizard(1)]],
  profile: ['Say what you\'re looking for', 'Job titles, countries, salary and visa. Every rating is measured against them.', ['Answer the questions', () => openWizard(2)]],
  boards: ['Pick where to search', 'career-ops comes with job boards and companies to check. Switch them on or off.', ['Open job boards', () => openSettings('search')]],
  first: ['Rate your first job', 'Paste a job link, or check your job boards for new postings and pick one.', ['Rate a job', () => $('rateBtn').click()]],
  email: ['Link your email', 'Optional. Replies from companies then show up on each job.', ['Show me how', () => openSettings('email')]],
};
let setupData = null, setupAt = 0;
async function loadSetup(force) {
  if (!force && Date.now() - setupAt < 30000) return;
  setupAt = Date.now();
  try { const res = await fetch('/api/setup', { cache: 'no-store' }); if (res.ok) { setupData = await res.json(); renderSetup(); maybeTour(); } } catch { /* server offline: the live line says so */ }
}
const setupOpen = () => setupData && !setupData.demo && setupData.steps.some((s) => !s.done && s.key !== 'email') && localStorage.getItem('setupHidden') !== '1';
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
    <ol class="steps">${steps.map((s, i) => {
      const [title, how, [label]] = SETUP[s.key];
      return `<li class="${s.done ? 'done' : ''}${s.key === next ? ' next' : ''}">
        <span class="stepn" aria-hidden="true">${s.done ? icon('check') : i + 1}</span>
        <div><b>${title}</b><span class="vh">${s.done ? ' (done)' : ''}</span>
        ${s.done ? '' : `<p>${how}${why[s.key] ? ` <span class="warnline">Still the template: ${esc(why[s.key])}.</span>` : ''}</p>
        <button type="button" class="hbtn${s.key === next ? ' primary' : ''}" data-act="${s.key}">${label}</button>`}</div></li>`;
    }).join('')}</ol>`;
  $('setupHide').onclick = () => { localStorage.setItem('setupHidden', '1'); renderSetup(); toast('Setup hidden. Settings has the email steps if you need them.'); maybeTour(); };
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
  ['.tile[data-t="Today"]', 'Start here each day', 'Jobs that need you now: replies to answer, follow-ups that are due, and applications ready to send. Click to filter the list.'],
  ['#rateBtn', 'Rate a job', 'Paste a job link. The AI scores how well it fits you and adds it to this list.'],
  ['#findBtn', 'Find new jobs', 'Checks your job boards for new postings. You pick the ones worth rating.'],
  ['#rows tr[data-n] td.job', 'Open a job', 'Click a job to read its evaluation, CV and cover letter, make a CV for it, and change its status. A pop-up lets you undo a change.'],
  ['#rows a[href*="linkedin.com"]', 'Ask for a referral', 'Jobs rated 4.0 or higher get this button: it searches LinkedIn for people you know at the company.'],
  ['#archiveBtn', 'Keep the list clean', 'Archive applications that never got a reply. You see the list before anything changes.'],
  ['#bellBtn', 'Hear about interviews', 'Turn on desktop alerts for interview invites and offers that the email check finds.'],
  ['#settingsBtn', 'What shapes your results', 'What you\'re looking for, your job boards, CV and scoring rules. Change them here, and link your email.'],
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
  $('staleList').innerHTML = '<p class="empty">Checking…</p>'; $('staleGo').disabled = true;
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
$('archiveBtn').onclick = () => { $('archiveDlg').showModal(); previewStale(); };
$('staleDays').onchange = previewStale;
$('staleCancel').onclick = () => $('archiveDlg').close();
$('staleGo').onclick = async () => {
  $('staleGo').disabled = true; $('staleGo').textContent = 'Archiving…';
  try {
    const res = await fetch('/api/archive', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ days: Number($('staleDays').value) }) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) { toast(`Could not archive${out.message ? `: ${out.message}` : '.'}`); previewStale(); return; }
    $('archiveDlg').close();
    toast(`Archived ${out.closed} ${out.closed === 1 ? 'application' : 'applications'}. Tick "Show skipped and archived" to see ${out.closed === 1 ? 'it' : 'them'}.`);
    load();
  } catch { toast('Could not reach the dashboard server.'); }
};

// Remembered view: filter, sort, search and "show skipped" survive a reload.
function saveView() {
  localStorage.setItem('view', JSON.stringify({ sortKey, sortDir, tileFilter, q: $('q').value, skipped: $('showSkipped').checked }));
}
try {
  const v = JSON.parse(localStorage.getItem('view') || '{}');
  if (v.sortKey) { sortKey = v.sortKey; sortDir = v.sortDir || 1; }
  tileFilter = v.tileFilter || null;
  $('q').value = v.q || '';
  $('showSkipped').checked = Boolean(v.skipped);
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
  if (!job || (job.state !== 'running' && localStorage.getItem('workSeen') === String(job.id))) { el.hidden = true; return; }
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
    if (w === 'pool') openFind(true);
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
  const v = $('rateIn').value.trim();
  if (!v) { toast('Paste a job link or the job description first.'); $('rateIn').focus(); return; }
  if (await startJob('/api/rate', { input: v }, 'the rating')) $('rateDlg').close();
};

// Find new jobs: run the scanner, then pick from what it found (data/pipeline.md)
let poolOffset = 0, poolTimer = null;
function openFind(fresh) {
  $('poolNew').checked = Boolean(fresh);
  if (!$('findDlg').open) $('findDlg').showModal();
  loadPool();
}
async function loadPool(more) {
  if (!more) { poolOffset = 0; $('poolList').innerHTML = '<li><p class="empty">Loading…</p></li>'; }
  const q = $('poolQ').value.trim(), fresh = $('poolNew').checked;
  try {
    const out = await api(`/api/pipeline?q=${encodeURIComponent(q)}&offset=${poolOffset}${fresh ? '&new=1' : ''}`);
    const html = out.items.map((i) => `<li><div><div class="co">${esc(i.company || 'Company not given')}</div>
      <div class="sub">${esc([i.title, i.location, i.posted && `posted ${i.posted}`].filter(Boolean).join(' · '))}</div></div>
      ${safeUrl(i.url) ? `<a class="tmore" href="${esc(i.url)}" target="_blank" rel="noopener">Posting</a>` : ''}
      <button type="button" class="hbtn" data-rate="${esc(i.url)}" aria-label="Rate ${esc(i.company)}: ${esc(i.title)}">Rate</button></li>`).join('');
    if (more) $('poolList').insertAdjacentHTML('beforeend', html);
    else $('poolList').innerHTML = html || `<li><p class="empty">${q || fresh ? 'Nothing matches.' : 'No jobs waiting. Check the job boards to find some.'}</p></li>`;
    poolOffset += out.items.length;
    $('poolCount').textContent = out.total;
    $('poolMore').hidden = poolOffset >= out.total;
    $('poolList').querySelectorAll('[data-rate]').forEach((b) => b.onclick = async () => {
      if (await startJob('/api/rate', { input: b.dataset.rate }, 'the rating')) $('findDlg').close();
    });
  } catch (e) { $('poolList').innerHTML = `<li><p class="empty">Could not load the list: ${esc(e.message)}</p></li>`; }
}
$('findBtn').onclick = () => openFind(false);
$('findClose').onclick = () => $('findDlg').close();
$('poolMore').onclick = () => loadPool(true);
$('poolNew').onchange = () => loadPool();
$('poolQ').oninput = () => { clearTimeout(poolTimer); poolTimer = setTimeout(() => loadPool(), 250); };
$('scanGo').onclick = async () => {
  if (await startJob('/api/find', {}, 'the check')) {
    $('findDlg').close();
    toast('Checking your job boards. It can take a few minutes; the bar at the top shows how it goes.');
  }
};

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
      for (const v of input.value.split(',').map((x) => x.trim()).filter(Boolean)) {
        if (![...box.querySelectorAll('.chip')].some((c) => c.dataset.v.toLowerCase() === v.toLowerCase())) input.insertAdjacentHTML('beforebegin', chip(v));
      }
      input.value = '';
    };
    box.onclick = (e) => { const b = e.target.closest('.chip button'); if (b) { b.parentElement.remove(); input.focus(); } else if (e.target === box) input.focus(); };
    input.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } };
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
      <p class="help">A posting's title must contain one of these. Shorter finds more: “Data Analyst” also finds “Senior Data Analyst”.</p></div>
    <div class="f"><label for="${p}places">Where you want to work</label>${chips('places', s.places, `${p}places`, 'A country, a city, or Remote')}
      <p class="help">Leave it empty to see jobs from anywhere.${s.otherPlaceRules?.length ? ` Your <code>portals.yml</code> also has other place rules (${esc(s.otherPlaceRules.join(', '))}); they stay as they are.` : ''}</p></div>
    <div class="f"><label for="${p}remote">How you want to work</label><select id="${p}remote">${opts(WORK_STYLES, s.remote, 'Choose one')}</select></div>
    <div class="f"><label for="${p}min">Yearly salary you're aiming for, before tax</label>
      <div class="row"><input type="number" id="${p}min" min="0" step="1000" value="${s.compMin ?? ''}" placeholder="Lowest" aria-label="Lowest salary">
        <input type="number" id="${p}max" min="0" step="1000" value="${s.compMax ?? ''}" placeholder="Highest" aria-label="Highest salary">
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
    const min = Number(v('min')) || null, max = Number(v('max')) || null;
    if (Boolean(min) !== Boolean(max)) { msg.textContent = 'Give both a lowest and a highest salary, or neither.'; $(`${p}${min ? 'max' : 'min'}`).focus(); return; }
    const visa = form.querySelector(`input[name="${p}visa"]:checked`)?.value;
    const body = { name: v('name'), email: v('email'), location: v('loc'), roles, places: chipValues(form, 'places'), remote: v('remote'),
      compMin: min, compMax: max, currency: v('cur'), authorizedIn: chipValues(form, 'auth'), ...(visa ? { needsSponsorship: visa === 'yes' } : {}) };
    btn.disabled = true; msg.textContent = 'Saving…';
    try {
      const out = await api('/api/search', body);
      msg.textContent = out.changed ? 'Saved. The next check and every new rating use it.' : 'Nothing to change.';
      settingsData = null; loadSetup(true);
      onSaved?.(out);
    } catch (err) { msg.textContent = `Not saved: ${err.message}`; } finally { btn.disabled = false; }
  };
}

// Setup wizard: 1. your CV, 2. what you're looking for, 3. what to do next
const wiz = { step: 1, done: null, seed: null, rules: [] };
function openWizard(step) {
  wiz.step = step;
  if (!$('wizDlg').open) $('wizDlg').showModal();
  paintWizard();
}
const fileData = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(f); });
function paintWizard() {
  $('wizSteps').innerHTML = ['Your CV', 'What you\'re looking for', 'Next'].map((t, i) => `<span${wiz.step === i + 1 ? ' aria-current="step"' : ''}>${i + 1}. ${t}</span>`).join('');
  const b = $('wizBody'), hasCv = Boolean(setupData?.steps.find((s) => s.key === 'cv')?.done);
  const acts = (...x) => `<div class="dlgacts">${x.join('')}</div>`;
  const close = '<button type="button" class="tmore" data-z="close">Close</button>';
  const cvJob = job?.kind === 'cv' ? job : null;
  if (wiz.step === 1 && cvJob?.state === 'running') {
    b.innerHTML = `<p><span class="spin" aria-hidden="true"></span> <b>${esc(cvJob.steps.at(-1) || 'Starting')}…</b> This takes a minute or two.</p>`
      + acts(close, '<button type="button" class="hbtn" data-z="stop">Stop</button>');
  } else if (wiz.step === 1 && cvJob?.state === 'done' && cvJob.result?.markdown && wiz.done !== cvJob.id) {
    b.innerHTML = `<p>This is your CV as career-ops will read it. Check the names, dates and numbers: ratings and tailored CVs use only what's written here.</p>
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
    b.innerHTML = '<p>Answer what you know. You can change all of it later in Settings.</p><div id="wizForm"><p class="empty">Loading…</p></div>'
      + acts('<button type="button" class="tmore" data-z="back">Back</button>', close);
    api('/api/search').then((s) => {
      // A CV just read suggests titles and a place, until you have your own
      const seed = wiz.seed || {};
      if (!s.roles.length && Array.isArray(seed.roles)) s.roles = seed.roles.filter((x) => typeof x === 'string').slice(0, 8);
      if (!s.location && typeof seed.location === 'string' && seed.location !== 'Remote') s.location = seed.location;
      $('wizForm').innerHTML = searchForm(s, 'wz');
      bindSearchForm($('wizForm'), 'wz', (out) => { wiz.rules = out.rules || []; wiz.step = 3; paintWizard(); });
    }).catch((e) => { $('wizForm').innerHTML = `<p class="empty">Could not read your settings: ${esc(e.message)}</p>`; });
  } else {
    b.innerHTML = `<p>Your search is set.${wiz.rules.length ? ` Your scoring rules now have your ${esc(wiz.rules.join(', ').toLowerCase())}.` : ''}</p>
      <p>Next, check your job boards for new postings and pick the ones worth rating, or rate a job you already found.</p>
      <p class="help">Ratings work as they are. To make them sharper, ask career-ops in your AI tool: “Personalize my _profile.md from my CV”. It fills in how to present your experience.</p>`
      + acts(close, '<button type="button" class="hbtn" data-z="find">Find new jobs</button>', '<button type="button" class="hbtn primary" data-z="rate">Rate a job</button>');
  }
  b.querySelectorAll('[data-z]').forEach((x) => x.onclick = () => wizAct(x.dataset.z, x));
}
async function wizAct(z, btn) {
  if (z === 'close') return $('wizDlg').close();
  if (z === 'skip') { wiz.step = 2; return paintWizard(); }
  if (z === 'back') { wiz.step = 1; return paintWizard(); }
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
