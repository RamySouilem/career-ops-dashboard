// Where the jobs are: a world map and a list of places, both filters for the job list.
// Each job's countries and regions come from the server (lib/places.mjs); the shapes are
// world-map.json. A region ("DE-BY") belongs to its country ("DE"); a country's regions are
// fetched the first time you pick it (regions/DE.json), so they cost nothing until then.
// Loaded before app.js, whose helpers ($, esc) it uses once the page has data.
const WIDER = 'remote', UNKNOWN = 'none'; // the two places that are not on the map
const placeName = (() => {
  const names = new Intl.DisplayNames('en', { type: 'region' });
  return (p) => (p === WIDER ? 'Remote, wider area' : p === UNKNOWN ? 'No country given' : jobMap.regions[p]?.[0] || names.of(p.slice(0, 2)));
})();
const THE = new Set(['AE', 'BS', 'CF', 'CD', 'DO', 'GB', 'GM', 'MV', 'NL', 'PH', 'US']);
const isRegion = (p) => p[2] === '-', countryOf = (p) => p.slice(0, 2);
const placesOf = (r) => {
  const out = [...(r.countries || []), ...(r.regions || []), ...(r.remote ? [WIDER] : [])];
  return out.length ? out : [UNKNOWN];
};
const STEPS = [[1, '1'], [2, '2–4'], [5, '5–9'], [10, '10+']]; // jobs in a country → shade 1 to 4
const shade = (n) => STEPS.filter(([from]) => n >= from).length;
const MAX_ZOOM = 40;
const jobsText = (n) => `${n} ${n === 1 ? 'job' : 'jobs'}`;

const jobMap = {
  picked: new Set(), view: 'world', open: false,
  box: null, // the part of the map in sight once you zoom; null = all of `view`
  shapes: null, regions: {}, asked: new Set(), counts: new Map(), onchange: () => {},
  match(r) { return !this.picked.size || placesOf(r).some((p) => this.picked.has(p)); },
  // A region narrows its country, and the country widens back to all of it
  toggle(p) {
    const on = this.picked.delete(p), country = countryOf(p);
    if (!on) { this.picked.forEach((o) => { if (isRegion(o) ? o.startsWith(`${p}-`) : isRegion(p) && o === country) this.picked.delete(o); }); this.picked.add(p); }
    else if (isRegion(p) && !this.isOpen(country)) this.picked.add(country);
    this.onchange();
  },
  // Picked, or one of its regions is: its regions show in the list, and on the map
  isOpen(country) { return [...this.picked].some((p) => p === country || p.startsWith(`${country}-`)); },
  // The regions of the countries that are open. A country without any, or a failed fetch, stays whole.
  load() {
    for (const c of new Set(this.areas().map(countryOf))) {
      if (this.asked.has(c)) continue;
      this.asked.add(c);
      fetch(`/regions/${c}.json`).then((r) => (r.ok ? r.json() : {})).then((s) => { Object.assign(this.regions, s); if (Object.keys(s).length) renderRows(); }).catch(() => this.asked.delete(c));
    }
  },
  // The countries and regions picked, without the two places that are neither; and how to say them in a sentence
  areas() { return [...this.picked].filter((p) => p !== WIDER && p !== UNKNOWN); },
  said(codes) { return new Intl.ListFormat('en').format(codes.map((c) => (THE.has(c) ? 'the ' : '') + placeName(c))); },
  saved() { return { picked: [...this.picked], view: this.view, shown: this.open }; },
  restore(v) {
    if (!v) return;
    this.picked = new Set(Array.isArray(v.picked) ? v.picked : []);
    this.view = v.view === 'europe' ? 'europe' : 'world'; this.open = v.shown === true;
  },

  // rows: the jobs every other filter lets through, so a count is what a click would show
  render(rows) {
    this.counts = new Map();
    for (const r of rows) for (const p of placesOf(r)) this.counts.set(p, (this.counts.get(p) || 0) + 1);
    // A picked place stays listed at 0, so it can always be switched off
    for (const p of this.picked) for (const q of [p, ...(isRegion(p) ? [countryOf(p)] : [])]) if (!this.counts.has(q)) this.counts.set(q, 0);
    $('map').hidden = false;
    const search = this.areas();
    this.load();
    // Always there, so picking a country moves nothing on the page
    $('mapAuto').disabled = $('mapFind').disabled = !search.length;
    $('mapAuto').title = search.length ? `Find, rate and apply: ${this.said(search)}` : '';
    $('mapNote').innerHTML = search.length ? data?.sendsAlone ? '<b>Applies without asking</b> to jobs rated above 3.' : 'Asks you before each application.' : 'Pick a country to search it.';
    $('mapBody').hidden = !this.open;
    $('mapToggle').title = this.open ? 'Hide map' : 'Show map';
    $('mapToggle').setAttribute('aria-expanded', this.open);
    $('mapClear').hidden = !this.picked.size;
    $('mapPicked').textContent = $('mapPicked').title = [...this.picked].map(placeName).join(', ');
    if (this.open) { this.paintList(); this.paint(); }
  },
  paintList() {
    const group = (p) => (p === WIDER ? -1 : p === UNKNOWN ? 1 : 0); // remote jobs first, unknown last
    const all = [...this.counts].sort(([a, n], [b, m]) => group(a) - group(b) || m - n || placeName(a).localeCompare(placeName(b)));
    const list = all.filter(([p]) => !isRegion(p)).flatMap((c) => [c, ...(this.isOpen(c[0]) ? all.filter(([p]) => this.regions[p] && p.startsWith(`${c[0]}-`)) : [])]);
    const focused = document.activeElement?.closest?.('#places')?.contains(document.activeElement) ? document.activeElement.dataset.p : null;
    $('places').innerHTML = list.map(([p, n]) =>
      `<button type="button" class="place${isRegion(p) ? ' sub' : ''}" data-p="${p}" aria-pressed="${this.picked.has(p)}"><i class="${group(p) ? '' : `m${shade(n)}`}"></i>${esc(placeName(p))}<b>${n}</b></button>`).join('');
    if (focused) $('places').querySelector(`[data-p="${focused}"]`)?.focus();
  },
  // Zoom in (by > 1) or out around a point of the map, or its middle. False when there's no further to go.
  zoom(by, px, py) {
    if (!this.shapes) return false;
    const [, , W, H] = this.shapes.world.split(' ').map(Number);
    const [x, y, w, h] = this.box || this.shapes[this.view].split(' ').map(Number);
    const f = by > 1 ? Math.min(by, w / (W / MAX_ZOOM)) : by;
    if (by > 1 ? f < 1.001 : w >= W) return false;
    if (w / f >= W || h / f >= H) { this.view = 'world'; this.box = null; this.onchange(); return true; }
    px ??= x + w / 2; py ??= y + h / 2;
    this.look(px - (px - x) / f, py - (py - y) / f, w / f, h / f);
    return true;
  },
  // Keeps the box on the map
  look(x, y, w, h) {
    const [, , W, H] = this.shapes.world.split(' ').map(Number);
    this.box = [Math.min(Math.max(x, 0), W - w), Math.min(Math.max(y, 0), H - h), w, h];
    this.frame();
  },
  frame() {
    const svg = $('worldMap'), W = Number(this.shapes.world.split(' ')[2]);
    svg.setAttribute('viewBox', this.box ? this.box.map((n) => n.toFixed(2)).join(' ') : this.shapes[this.view]);
    const w = this.box?.[2] ?? Number(this.shapes[this.view].split(' ')[2]);
    svg.classList.toggle('zoomed', w < W);
    svg.classList.toggle('near', w < W * 0.4); // close enough to tell regions apart
    $('zoomOut').disabled = w >= W; $('zoomIn').disabled = w <= (W / MAX_ZOOM) * 1.001;
    document.querySelectorAll('#mapViews button').forEach((b) => b.setAttribute('aria-pressed', !this.box && b.dataset.view === this.view));
  },
  paint() {
    const svg = $('worldMap');
    if (!this.shapes) return;
    if (!svg.childElementCount) {
      // A country too small to see gets a dot in its place while it has jobs
      svg.innerHTML = this.shapes.countries.map(([p, d]) => `<path d="${d}"${p ? ` data-p="${p}"` : ''}/>`).join('')
        + this.shapes.countries.filter(([p, , size]) => p && size).map(([p, , , x, y]) => `<path class="spot" d="M${x} ${y}h0" data-p="${p}"/>`).join('');
      const legend = STEPS.map(([, label], i) => `<span><i class="m${i + 1}"></i>${label}</span>`).join('');
      $('mapLegend').innerHTML = `Jobs ${legend}`;
    }
    svg.insertAdjacentHTML('beforeend', Object.entries(this.regions).filter(([p]) => !svg.querySelector(`.region[data-p="${p}"]`)).map(([p, [, d]]) => `<path class="region" d="${d}" data-p="${p}"/>`).join(''));
    // The regions cover their country, so its outline is drawn again over them
    svg.querySelectorAll('.edge').forEach((el) => el.remove());
    svg.insertAdjacentHTML('beforeend', this.shapes.countries.filter(([p]) => this.picked.has(p)).map(([, d]) => `<path class="edge" d="${d}"/>`).join(''));
    this.frame();
    svg.querySelectorAll('[data-p]').forEach((el) => {
      const n = this.counts.get(el.dataset.p) || 0;
      const on = this.picked.has(el.dataset.p);
      el.setAttribute('class', `${el.classList.contains('spot') ? 'spot ' : ''}${isRegion(el.dataset.p) ? `region ${this.isOpen(countryOf(el.dataset.p)) ? 'open ' : ''}` : ''}m${shade(n)}${n || on ? ' has' : ''}${on ? ' on' : ''}`);
      if (on && isRegion(el.dataset.p)) svg.append(el); // its neighbours would cover its outline
    });
  },
};
window.jobMap = jobMap;

(() => {
  const at = (id) => document.getElementById(id), tip = at('mapTip');
  const place = (e) => e.target.closest?.('[data-p]')?.dataset.p;
  at('places').onclick = (e) => { const p = place(e); if (p) jobMap.toggle(p); };
  const svg = at('worldMap');
  const point = (e) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); // screen → map
  let drag = null; // { x, y: where on the map it was grabbed, sx, sy: on the screen, moved }
  svg.onclick = (e) => { if (drag?.moved) { drag = null; return; } const p = place(e); if (p) jobMap.toggle(p); };
  // The wheel zooms around the pointer. Fully zoomed out, scrolling on moves the page as usual.
  svg.addEventListener('wheel', (e) => {
    const lines = e.deltaMode ? 33 : 1, at = point(e);
    if (e.deltaY && (jobMap.zoom(Math.exp(-Math.max(-100, Math.min(100, e.deltaY * lines)) * 0.0025), at.x, at.y) || e.deltaY < 0)) e.preventDefault();
  }, { passive: false });
  at('zoomIn').onclick = () => jobMap.zoom(1.6);
  at('zoomOut').onclick = () => jobMap.zoom(1 / 1.6);
  // Zoomed in, drag to move
  svg.onpointerdown = (e) => {
    drag = null;
    if (e.button || !svg.classList.contains('zoomed')) return;
    const { x, y } = point(e);
    drag = { x, y, sx: e.clientX, sy: e.clientY, down: true, moved: false };
  };
  svg.onpointerup = svg.onpointercancel = () => { if (drag) drag.down = false; svg.classList.remove('dragging'); };
  svg.onpointermove = (e) => {
    if (drag?.down) {
      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) { drag.moved = true; svg.setPointerCapture(e.pointerId); svg.classList.add('dragging'); }
      if (drag.moved) {
        const now = point(e), [x, y, w, h] = jobMap.box || jobMap.shapes[jobMap.view].split(' ').map(Number);
        tip.hidden = true;
        return jobMap.look(x + drag.x - now.x, y + drag.y - now.y, w, h);
      }
    }
    const p = place(e);
    tip.hidden = !p;
    if (!p) return;
    const box = at('mapBox').getBoundingClientRect(), n = jobMap.counts.get(p) || 0;
    tip.textContent = `${placeName(p)} · ${n ? jobsText(n) : 'no jobs yet'}`;
    tip.style.left = `${Math.min(Math.max(e.clientX - box.left, tip.offsetWidth / 2), box.width - tip.offsetWidth / 2)}px`;
    tip.style.top = `${e.clientY - box.top}px`;
  };
  svg.onpointerleave = () => { tip.hidden = true; };
  at('mapViews').onclick = (e) => { const v = e.target.closest('button')?.dataset.view; if (v) { jobMap.view = v; jobMap.box = null; jobMap.onchange(); } };
  at('mapToggle').onclick = () => { jobMap.open = !jobMap.open; jobMap.onchange(); };
  at('mapFind').onclick = () => openFind(false, jobMap.areas());
  at('mapClear').onclick = () => { jobMap.picked.clear(); jobMap.onchange(); at('mapToggle').focus(); };
  // The list of places works on its own if the shapes don't load
  fetch('/world-map.json').then((r) => (r.ok ? r.json() : Promise.reject())).then((s) => { jobMap.shapes = s; at('mapBox').hidden = false; if (jobMap.open) jobMap.paint(); }).catch(() => {});
})();
