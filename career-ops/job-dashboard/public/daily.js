// The daily search form, used by the setup wizard and by Settings (lib/daily.mjs does the work).
// Loaded before app.js, whose helpers it uses once the page has data.
const dayWord = (ms) => { const d = new Date(ms), t = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); return `${d.toDateString() === new Date().toDateString() ? 'today' : 'tomorrow'} at ${t}`; };
const dailyLine = (d) => (d.problem ? `<span class="warnline">The last search didn't start: ${esc(d.problem)}</span>` : d.on ? `<b>On.</b> Next search ${dayWord(d.next)}.` : 'Off.');
function dailyForm(d, p) {
  const no = d.missing && !d.send;
  return `<form class="form" id="${p}daily" novalidate>
    <label class="radio"><input type="checkbox" id="${p}on"${d.on ? ' checked' : ''}> Search for jobs every day</label>
    <div class="row"><div class="f"><label for="${p}time">Time</label><input type="time" id="${p}time" value="${esc(d.time)}" required></div>
      <div class="f"><label for="${p}goal">Daily goal</label><input type="number" id="${p}goal" min="1" max="${d.maxGoal}" value="${d.goal}" inputmode="numeric" aria-describedby="${p}goalHelp"></div></div>
    <p class="help" id="${p}goalHelp"></p>
    <label class="radio"><input type="checkbox" id="${p}send"${d.send ? ' checked' : ''}${no ? ' disabled' : ''} aria-describedby="${p}sendHelp"> ${d.alone ? 'Send applications for me' : 'Prepare applications for me'}</label>
    <p class="help" id="${p}sendHelp">${no ? `Not available yet: ${esc(d.missing)}` : d.alone ? 'Sends your CV and a letter for every job rated above 3, without asking you first.' : 'Writes a CV and letter for every job rated above 3, then asks you before it sends anything.'}</p>
    <p class="help">The computer must be on, with the dashboard running. A missed search starts when you next open the dashboard that day. Ratings use your AI plan.</p>
    <div class="formacts"><button type="submit" class="hbtn primary">Save</button><span class="msg" role="status">${dailyLine(d)}</span></div>
  </form>`;
}
function bindDaily(p, d, onSaved) {
  const form = $(`${p}daily`), msg = form.querySelector('.msg'), btn = form.querySelector('button[type=submit]');
  const paint = () => {
    for (const k of ['time', 'goal']) $(`${p}${k}`).disabled = !$(`${p}on`).checked;
    $(`${p}goalHelp`).textContent = $(`${p}send`).checked
      ? (d.alone ? 'It stops once this many applications went out today, counting the ones you sent yourself.' : 'It stops once this many applications went out today or wait for your OK, counting the ones you sent yourself.')
      : 'It stops once it has found this many jobs rated above 3. They wait in your list for you to apply.';
  };
  form.onchange = paint; paint();
  form.onsubmit = async (e) => {
    e.preventDefault();
    btn.disabled = true; msg.textContent = 'Saving…';
    try {
      const d = await api('/api/daily', { on: $(`${p}on`).checked, time: $(`${p}time`).value, goal: Number($(`${p}goal`).value), send: $(`${p}send`).checked });
      msg.innerHTML = `Saved. ${dailyLine(d)}`;
      loadSetup(true);
      onSaved?.(d);
    } catch (err) { msg.textContent = `Not saved: ${err.message}`; } finally { btn.disabled = false; }
  };
}
/** Puts the form in a box on the page. */
async function showDaily(box, p, onSaved) {
  try { const d = await api('/api/daily'); if (!box.isConnected) return; box.innerHTML = dailyForm(d, p); bindDaily(p, d, onSaved); }
  catch (e) { box.innerHTML = `<p class="empty">Could not read your daily search: ${esc(e.message)}</p>`; }
}
