import { initShell, $, $$, esc, fmt, rpc, supa, currentUser, toast, icon, sheet, PERSON_ICON } from './common.js';
import { CONFIG } from './config.js';

// Resize an image file to a square WebP (centred, slightly top-weighted for portraits) and return base64.
async function toWebpB64(file, size = 320, portrait = true) {
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, size, size);
  if (portrait) { const s = Math.min(bmp.width, bmp.height); x.drawImage(bmp, (bmp.width - s) / 2, Math.max(0, (bmp.height - s) / 2 * 0.35), s, s, 0, 0, size, size); }
  else { const k = Math.min(size / bmp.width, size / bmp.height); const w = bmp.width * k, h = bmp.height * k; x.drawImage(bmp, (size - w) / 2, (size - h) / 2, w, h); }
  const blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.85));
  const buf = new Uint8Array(await blob.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192));
  return btoa(bin);
}
// Wide banner: keep the aspect ratio, at most 1456 px wide, under the 400 KB limit.
async function toWebpWide(file) {
  const bmp = await createImageBitmap(file); const k = Math.min(1, 1456 / bmp.width);
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  let q = 0.86, blob;
  do { blob = await new Promise(r => c.toBlob(r, 'image/webp', q)); q -= 0.12; } while (blob.size > 380000 && q > 0.3);
  const buf = new Uint8Array(await blob.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192));
  return btoa(bin);
}
function pickFile() { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => res(i.files[0] || null); i.click(); }); }
async function uploadMedia(payload) {
  const { data } = await (await supa()).auth.getSession();
  const r = await fetch(`${CONFIG.SUPABASE_URL}/functions/v1/leader-photo`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: CONFIG.SUPABASE_KEY, Authorization: `Bearer ${data.session?.access_token}` }, body: JSON.stringify(payload) });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) throw new Error(j.error || 'Upload failed'); return j;
}
initShell();
const root = $('#adminRoot');
const VLABEL = { owner_listed: 'listed by KITI', incumbent: 'incumbent', verified: 'verified', self_registered: 'self-registered' };
const ALABEL = { approved: 'active', rejected: 'withdrawn', pending: 'pending' };
const SEATS = ['president', 'governor', 'senator', 'woman_rep', 'mp', 'mca'];
let roles = [];
const can = r => roles.includes('admin') || roles.includes(r);
const call = (fn, args = {}) => rpc(fn, args, { auth: true });


function loginForm(client) {
  root.innerHTML = `<div class="card login-card"><div class="card-b">
    <h2>${icon('log-in')} Admin login</h2>
    <form id="lf" style="display:grid;gap:10px;margin-top:10px">
      <label>Email <input class="field" type="email" name="email" required autocomplete="username"></label>
      <label>Password <input class="field" type="password" name="password" required autocomplete="current-password" minlength="6"></label>
      <button class="btn lime">Log in</button>
    </form>
  </div></div>`;
  $('#lf').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target); const b = e.submitter; b.disabled = true;
    const { error } = await client.auth.signInWithPassword({ email: f.get('email'), password: f.get('password') });
    if (error) { toast(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message); b.disabled = false; return; }
    boot();
  };
}

async function boot() {
  const client = await supa();
  await client.auth.getSession();
  const user = await currentUser();
  if (!user) return loginForm(client);
  const me = await call('kiti_me'); roles = me?.roles || [];
  if (!roles.length) { root.innerHTML = '<p>This account has no admin access.</p><button class="btn" id="lo2">Log out</button>'; $('#lo2').onclick = async () => { await client.auth.signOut(); boot(); }; return; }
  const tabs = [['overview', 'Overview', null, 'home'], ['votes', 'Votes', 'moderator', 'trophy'], ['races', 'Races', 'moderator', 'vote'], ['aspirants', 'Aspirants', 'moderator', 'users'], ['nominations', 'Nominations', 'moderator', 'user-plus'], ['leaders', 'Leaders', 'data_editor', 'user-round'], ['parties', 'Parties', 'data_editor', 'flag'], ['pages', 'Pages', 'admin', 'file-text'], ['settings', 'Site & ads', 'admin', 'sliders'], ['contests', 'Rounds', 'moderator', 'clock'], ['reports', 'Reports', 'moderator', 'triangle-alert'], ['import', 'Import report', 'data_editor', 'upload'], ['audit', 'Audit log', 'admin', 'list'], ['roles', 'Roles', 'admin', 'shield-check']]
    .filter(t => !t[2] || can(t[2]) || (t[0] === 'reports' && can('data_editor')));
  document.body.classList.add('admin-mode');
  root.innerHTML = `<div class="admin-shell">
    <aside class="admin-side" aria-label="Admin sections">
      <div class="admin-side-head"><b>KITI admin</b><button class="btn sm admin-side-toggle" id="sideToggle" type="button" aria-expanded="false">${icon('menu')} Sections</button></div>
      <nav class="admin-nav" id="adminNav" role="tablist">${tabs.map(([id, l, , ic], i) => `<button class="admin-nav-item" role="tab" data-tab="${id}" aria-pressed="${i === 0}">${icon(ic)}<span>${esc(l)}</span></button>`).join('')}</nav>
      <div class="admin-side-foot small dim"><div class="admin-who">${esc(user.email)}</div><div>${roles.map(esc).join(', ')}</div><button class="link" id="chpw" type="button">Change password</button><button class="link" id="logout" type="button">Log out</button></div>
    </aside>
    <section class="admin-main">
      <div id="pane" class="card"><div class="card-b" id="paneBody"></div></div></section></div>`;
  const nav = $('#adminNav'), tgl = $('#sideToggle');
  tgl.onclick = () => { const open = nav.classList.toggle('open'); tgl.setAttribute('aria-expanded', String(open)); };
  $$('[data-tab]').forEach(b => b.onclick = () => { $$('[data-tab]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); nav.classList.remove('open'); tgl.setAttribute('aria-expanded', 'false'); show(b.dataset.tab); });
  $('#chpw').onclick = () => sheet(`<h3>Change your password</h3><form id="cpf" style="display:grid;gap:10px">
      <label>Current password <input class="field" type="password" name="cur" required autocomplete="current-password"></label>
      <label>New password (at least 10 characters) <input class="field" type="password" name="p1" required minlength="10" autocomplete="new-password"></label>
      <label>Repeat new password <input class="field" type="password" name="p2" required minlength="10" autocomplete="new-password"></label>
      <div class="row"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn lime">Save password</button></div></form>`, {
    onOpen(d) { d.querySelector('#cpf').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); const b = e.submitter;
      if (f.get('p1') !== f.get('p2')) { toast('The new passwords do not match.'); return; }
      if (f.get('p1') === f.get('cur')) { toast('Pick a password different from the current one.'); return; }
      b.disabled = true;
      const chk = await client.auth.signInWithPassword({ email: user.email, password: f.get('cur') });
      if (chk.error) { toast('Current password is wrong.'); b.disabled = false; return; }
      const { error } = await client.auth.updateUser({ password: f.get('p1') });
      if (error) { toast(error.message); b.disabled = false; return; }
      d.close(); toast('Password changed.'); }; } });
  $('#logout').onclick = async () => { await client.auth.signOut(); document.body.classList.remove('admin-mode'); boot(); };
  show(tabs[0][0]);
}
const body = () => $('#paneBody');

// A list with search, filters, pagination, CSV export, select-all and bulk actions.
// filters: [{ label, get: row => value, options?: [[value, label]] }]
// csv: { name, cols: [[label, row => value]] }   onRender(el): bind row buttons after each page render
// card: row => html  (render rows as cards instead of a table; no bulk select)
function bulkTable(el, { rows, id, search = () => '', head = [], cells, actions = [], run, noBulk = false, filters = [], csv = null, onRender = null, card = null, per = 25 }) {
  const sel = new Set(); const fv = filters.map(() => ''); let q = '', page = 0;
  if (card) noBulk = true;
  const hay = new Map(rows.map(r => [r, String(search(r) || '').toLowerCase()]));
  const fopts = filters.map(f => f.options || [...new Set(rows.map(r => f.get(r)).filter(v => v !== null && v !== undefined && v !== ''))].sort((x, y) => String(x).localeCompare(String(y), 'en', { numeric: true })).map(v => [v, v]));
  el.innerHTML = `<div class="tbl-tools">
      <input class="field sm" type="search" data-q placeholder="Search ${fmt(rows.length)}" aria-label="Search">
      ${filters.map((f, i) => `<select class="field sm" data-flt="${i}" aria-label="${esc(f.label)}"><option value="">${esc(f.label)}: all</option>${fopts[i].map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select>`).join('')}
      ${filters.length ? '<button class="btn sm ghost" data-clear type="button">Clear</button>' : ''}
      ${csv ? `<button class="btn sm ghost" data-csv type="button">${icon('arrow-down', 'sm')}Export CSV</button>` : ''}
    </div>
    ${noBulk ? '' : `<div class="bulkbar"><label class="check"><input type="checkbox" data-all> <span data-count>0 selected</span></label>
      <button class="link" data-allmatch type="button" hidden></button>
      ${actions.map(([a, l, cls]) => `<button class="btn sm ${cls || ''}" data-bulk="${a}" disabled>${esc(l)}</button>`).join('')}</div>`}
    <div data-list></div>
    <div class="pager"><span class="small dim" data-range></span>
      <span class="pager-ctl"><label class="small dim">Per page <select class="field sm" data-per>${[10, 25, 50, 100, 250].map(n => `<option ${n === per ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <button class="btn sm ghost" data-prev type="button" aria-label="Previous page">‹ Prev</button><span class="small" data-pnum></span><button class="btn sm ghost" data-next type="button" aria-label="Next page">Next ›</button></span></div>`;
  const $e = s2 => el.querySelector(s2);
  const matches = () => rows.filter(r => (!q || hay.get(r).includes(q)) && filters.every((f, i) => !fv[i] || String(f.get(r)) === fv[i]));
  const rid = r => String(id ? id(r) : '');
  function sync(list) {
    if (noBulk) return;
    $e('[data-count]').textContent = `${fmt(sel.size)} selected`;
    el.querySelectorAll('[data-bulk]').forEach(b => b.disabled = !sel.size);
    const pageIds = [...el.querySelectorAll('.btRow')].map(cb => cb.closest('tr').dataset.id);
    const allPage = pageIds.length && pageIds.every(x => sel.has(x));
    $e('[data-all]').checked = !!allPage;
    const am = $e('[data-allmatch]');
    if (allPage && list.length > pageIds.length && sel.size < list.length) { am.hidden = false; am.textContent = `Select all ${fmt(list.length)} matching`; am.onclick = () => { list.forEach(r => sel.add(rid(r))); render(); }; }
    else if (sel.size > pageIds.length) { am.hidden = false; am.textContent = 'Clear selection'; am.onclick = () => { sel.clear(); render(); }; }
    else am.hidden = true;
  }
  function render() {
    const list = matches(); const pages = Math.max(1, Math.ceil(list.length / per)); page = Math.min(page, pages - 1);
    const slice = list.slice(page * per, page * per + per);
    if (card) $e('[data-list]').innerHTML = slice.map(card).join('') || '<p class="dim">Nothing matches.</p>';
    else $e('[data-list]').innerHTML = `<div class="tbl-wrap"><table class="tbl"><thead><tr>${noBulk ? '' : '<th style="width:34px"></th>'}${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${slice.map(r => { const k = rid(r); return `<tr data-id="${esc(k)}" class="${sel.has(k) ? 'picked' : ''}">${noBulk ? '' : `<td><input type="checkbox" class="btRow" aria-label="Select" ${sel.has(k) ? 'checked' : ''}></td>`}${cells(r).map(c => `<td>${c}</td>`).join('')}</tr>`; }).join('') || `<tr><td colspan="${head.length + 1}" class="dim">Nothing matches.</td></tr>`}</tbody></table></div>`;
    $e('[data-range]').textContent = list.length ? `${fmt(page * per + 1)}–${fmt(page * per + slice.length)} of ${fmt(list.length)}${list.length !== rows.length ? ` (filtered from ${fmt(rows.length)})` : ''}` : `0 of ${fmt(rows.length)}`;
    $e('[data-pnum]').textContent = `Page ${page + 1} of ${pages}`;
    $e('[data-prev]').disabled = page === 0; $e('[data-next]').disabled = page >= pages - 1;
    el.querySelectorAll('.btRow').forEach(cb => cb.onchange = () => { const k = cb.closest('tr').dataset.id; cb.checked ? sel.add(k) : sel.delete(k); cb.closest('tr').classList.toggle('picked', cb.checked); sync(list); });
    sync(list); onRender?.(el);
  }
  let t; $e('[data-q]').oninput = e => { clearTimeout(t); t = setTimeout(() => { q = e.target.value.trim().toLowerCase(); page = 0; render(); }, 150); };
  el.querySelectorAll('[data-flt]').forEach(s2 => s2.onchange = () => { fv[+s2.dataset.flt] = s2.value; page = 0; render(); });
  $e('[data-clear]')?.addEventListener('click', () => { fv.fill(''); q = ''; $e('[data-q]').value = ''; el.querySelectorAll('[data-flt]').forEach(s2 => s2.value = ''); page = 0; render(); });
  $e('[data-per]').onchange = e => { per = +e.target.value; page = 0; render(); };
  $e('[data-prev]').onclick = () => { page--; render(); el.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  $e('[data-next]').onclick = () => { page++; render(); el.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  $e('[data-all]')?.addEventListener('change', e => { el.querySelectorAll('.btRow').forEach(cb => { cb.checked = e.target.checked; const k = cb.closest('tr').dataset.id; e.target.checked ? sel.add(k) : sel.delete(k); }); render(); });
  $e('[data-csv]')?.addEventListener('click', () => {
    const list = matches(); const cell = v => { const x = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
    const text = '\ufeff' + [csv.cols.map(c => cell(c[0])).join(','), ...list.map(r => csv.cols.map(c => cell(c[1](r))).join(','))].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    a.download = `kiti-${csv.name}-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(`Exported ${fmt(list.length)} rows.`);
  });
  el.querySelectorAll('[data-bulk]').forEach(b => b.onclick = async () => {
    const ids = [...sel].map(x => (/^\d+$/.test(x) ? +x : x));
    try { b.disabled = true; await run(b.dataset.bulk, ids); } catch (e) { toast(e.message); b.disabled = false; }
  });
  render();
}
const when = d => d ? new Date(d).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' }) : '';
let votesTimer, leaderCache;
async function leaderPicks() {
  if (leaderCache) return leaderCache;
  const list = await call('kiti_admin_leaders', { p_filter: 'public' }).catch(() => []);
  const OFF = { mp: 'MP', senator: 'Senator', woman_rep: 'Woman Rep', governor: 'Governor', mca: 'MCA', president: 'President', deputy_president: 'Deputy President', nominated_senator: 'Nominated Senator', nominated_mp: 'Nominated MP', deputy_governor: 'Deputy Governor' };
  leaderCache = list.filter(l => !l.duplicate_of).map(l => ({ slug: l.slug, name: l.display_name, cert: l.party_certificate,
    label: `${l.display_name} — ${OFF[l.office] || l.office || 'leader'}${l.constituency || l.county ? ', ' + (l.constituency || l.county).replace(/ (Constituency|County)$/, '') : ''}${l.party_label ? ' (' + l.party_label + ')' : ''}` }));
  return leaderCache;
}
function hourBars(h = []) {
  const max = Math.max(1, ...h.map(x => x.votes));
  return `<div class="hour-bars" role="img" aria-label="Votes per hour, last 24 hours">${h.map(x => `<div class="hb" title="${esc(x.hour)}: ${fmt(x.votes)} votes"><span style="height:${Math.round(x.votes / max * 100)}%"></span><small>${esc(x.hour.slice(0, 2))}</small></div>`).join('')}</div>`;
}
const SEATNAME = { president: 'President', governor: 'Governor', senator: 'Senator', woman_rep: 'Woman Rep', mp: 'MP', mca: 'MCA' };
const seatOpts = SEATS.map(s => [s, SEATNAME[s]]);

// Turn a built-in page's HTML into the simple text format used by the page editor.
function htmlToText(node) {
  if (!node) return '';
  const walk = n => [...n.childNodes].map(c => {
    if (c.nodeType === 3) return c.textContent.replace(/\s+/g, ' ');
    const tag = c.tagName.toLowerCase(), inner = walk(c).trim();
    if (tag === 'h2' || tag === 'h3') return `\n\n## ${inner}\n\n`;
    if (tag === 'p') return `\n\n${inner}\n\n`;
    if (tag === 'li') return `\n- ${inner}`;
    if (tag === 'ul' || tag === 'ol') return `\n${walk(c)}\n\n`;
    if (tag === 'b' || tag === 'strong') return `**${inner}**`;
    if (tag === 'a') return `[${inner}](${c.getAttribute('href')})`;
    if (tag === 'br') return '\n';
    return inner;
  }).join('');
  return walk(node).replace(/\n{3,}/g, '\n\n').trim();
}
const guard = async fn => { try { await fn(); } catch (e) { body().innerHTML = `<p class="dim">${esc(e.message)}</p>`; } };

const views = {
  async races(seat = 'president', areaCode = 'KE') {
    const [A, parties, leaders] = await Promise.all([fetch('/data/areas.json').then(r => r.json()), rpc('kiti_parties'), leaderPicks()]);
    const byName = (x, y) => x[1].localeCompare(y[1]);
    const lvl = s2 => s2 === 'president' ? 'country' : ['governor', 'senator', 'woman_rep'].includes(s2) ? 'county' : s2 === 'mp' ? 'constituency' : 'ward';
    // work out county / constituency / ward from the area code
    let cty = '', con = '', wrd = '';
    if (/^\d{3}$/.test(areaCode || '')) cty = areaCode;
    else if (/^C/.test(areaCode || '')) { con = areaCode; cty = (A.constituencies.find(c => 'C' + c[0] === con) || [])[2] || ''; }
    else if (/^W/.test(areaCode || '')) { wrd = areaCode; const w = A.wards.find(x => 'W' + x[0] === wrd); con = w ? 'C' + w[2] : ''; cty = (A.constituencies.find(c => 'C' + c[0] === con) || [])[2] || ''; }
    const L = lvl(seat);
    if (L === 'country') areaCode = 'KE';
    const partyOpts = sel => `<option value="">Independent</option>${parties.full.map(p => `<option value="${esc(p.certificate)}" ${p.certificate === sel ? 'selected' : ''}>${esc(p.abbreviation)} · ${esc(p.name)}</option>`).join('')}`;
    const o = (v, l, on) => `<option value="${esc(v)}" ${on ? 'selected' : ''}>${esc(l)}</option>`;
    body().innerHTML = `<h2>Races</h2>
      <p class="small dim">Choose a seat and area to see its contestants, then add, reorder, edit or withdraw them. Up to 15 active contestants for President and 12 for other seats; new contestants join the open voting round straight away.</p>
      <div class="race-pick">
        <label>Seat <select class="field sm" id="rSeat">${SEATS.map(s2 => o(s2, SEATNAME[s2], s2 === seat)).join('')}</select></label>
        <label ${L === 'country' ? 'hidden' : ''}>County <select class="field sm" id="rCty"><option value="">Choose county</option>${A.counties.slice().sort(byName).map(([c, n]) => o(c, n, c === cty)).join('')}</select></label>
        <label ${['constituency', 'ward'].includes(L) ? '' : 'hidden'}>Constituency <select class="field sm" id="rCon"><option value="">Choose constituency</option>${A.constituencies.filter(c => c[2] === cty).sort(byName).map(([c, n]) => o('C' + c, n, 'C' + c === con)).join('')}</select></label>
        <label ${L === 'ward' ? '' : 'hidden'}>Ward <select class="field sm" id="rWrd"><option value="">Choose ward</option>${A.wards.filter(w => 'C' + w[2] === con).sort(byName).map(([c, n]) => o('W' + c, n, 'W' + c === wrd)).join('')}</select></label>
      </div><div id="raceBox"></div>`;
    $('#rSeat').onchange = () => { const s2 = $('#rSeat').value, l2 = lvl(s2); views.races(s2, l2 === 'country' ? 'KE' : l2 === 'county' ? (cty || null) : l2 === 'constituency' ? (con || null) : (wrd || null)); };
    $('#rCty').onchange = () => views.races(seat, L === 'county' ? $('#rCty').value || null : ($('#rCty').value ? 'X' + $('#rCty').value : null));
    $('#rCon').onchange = () => views.races(seat, L === 'constituency' ? $('#rCon').value || null : ($('#rCon').value ? 'Y' + $('#rCon').value : null));
    $('#rWrd').onchange = () => views.races(seat, $('#rWrd').value || null);
    // partial picks (county chosen for an MP race, etc.) are carried as X/Y prefixes
    if (/^X\d{3}$/.test(areaCode || '')) { $('#rCty').value = areaCode.slice(1); const c2 = areaCode.slice(1); $('#rCon').innerHTML = '<option value="">Choose constituency</option>' + A.constituencies.filter(c => c[2] === c2).sort(byName).map(([c, n]) => o('C' + c, n)).join(''); areaCode = null; }
    if (/^YC/.test(areaCode || '')) { const k = areaCode.slice(1); const c2 = (A.constituencies.find(c => 'C' + c[0] === k) || [])[2]; $('#rCty').value = c2; $('#rCon').innerHTML = '<option value="">Choose constituency</option>' + A.constituencies.filter(c => c[2] === c2).sort(byName).map(([c, n]) => o('C' + c, n, 'C' + c === k)).join(''); $('#rWrd').innerHTML = '<option value="">Choose ward</option>' + A.wards.filter(w => 'C' + w[2] === k).sort(byName).map(([c, n]) => o('W' + c, n)).join(''); areaCode = null; }
    if (!areaCode) { $('#raceBox').innerHTML = `<p class="dim" style="margin-top:12px">Choose the ${L === 'county' ? 'county' : L === 'constituency' ? 'constituency' : 'ward'} to open its race.</p>`; return; }
    $('#raceBox').innerHTML = '<p class="dim">Loading…</p>';
    const r = await call('kiti_admin_race', { p_seat: seat, p_area: areaCode });
    const list = r.aspirants;
    const active = list.filter(a => a.approval === 'approved' && !a.eliminated_in_round).length;
    $('#raceBox').innerHTML = `<div class="card"><div class="card-b">
      <p class="small">${r.contest ? `Race ${esc(r.contest.status)}${r.round ? ` · round ${r.round.number} ${esc(r.round.status)}` : ''}` : 'No race yet: adding an aspirant opens one.'} · <b>${active}/${seat === 'president' ? 15 : 12}</b> active</p>
      <ul class="dnd" id="dnd">${list.map(a => `<li draggable="true" data-id="${a.id}" class="dnd-row ${a.approval !== 'approved' ? 'off' : ''}">
        <span class="grip" title="Drag to reorder" aria-hidden="true">⋮⋮</span>
        <span class="avatar sm ${a.photo ? '' : 'noimg'}">${a.photo ? `<img src="${esc(a.photo)}" alt="">` : PERSON_ICON}</span>
        <span class="who"><b>${esc(a.name)}</b><small>${esc(a.party)} · ${esc(VLABEL[a.verification] || a.verification)} · ${esc(ALABEL[a.approval] || a.approval)}${a.eliminated_in_round ? ` · out in round ${a.eliminated_in_round}` : ''} · ${fmt(a.ballots)} votes</small></span>
        <span class="row-act"><button class="btn sm sq ghost" data-up aria-label="Move up">↑</button><button class="btn sm sq ghost" data-down aria-label="Move down">↓</button>
          <button class="btn sm" data-edit>Edit</button>
          ${a.approval === 'approved' ? '<button class="btn sm hot" data-act="withdraw">Withdraw</button>' : '<button class="btn sm lime" data-act="approve">Restore</button>'}
          ${a.ballots ? '' : '<button class="btn sm ghost" data-act="delete">Delete</button>'}</span></li>`).join('') || '<li class="dim">No aspirants yet.</li>'}</ul>
      <h3 style="margin-top:16px">Add a contestant</h3>
      <form id="addA" class="add-grid">
        <label class="wide">Existing leader (optional: fills in name, party and photo)<input class="field sm" name="pick" list="ldrPicks" placeholder="Start typing a name"><datalist id="ldrPicks">${leaders.map(l => `<option value="${esc(l.label)}">`).join('')}</datalist></label>
        <label>Name <input class="field sm" name="name" placeholder="Full name" required maxlength="70"></label>
        <label>Party <select class="field sm" name="party">${partyOpts('')}</select></label>
        <input type="hidden" name="leader">
        <button class="btn sm lime" ${active >= (seat === 'president' ? 15 : 12) ? 'disabled' : ''}>${icon('plus', 'sm')}Add to this race</button>${active >= (seat === 'president' ? 15 : 12) ? '<p class="small dim">This race is full. Withdraw someone first.</p>' : ''}</form></div></div>`;
    // drag and drop
    const ul = $('#dnd'); let dragged = null;
    const saveOrder = async () => { const ids = $$('#dnd [data-id]').map(li => li.dataset.id); try { await call('kiti_admin_reorder_aspirants', { p_ids: ids }); toast('Order saved.'); } catch (e) { toast(e.message); } };
    $$('#dnd [data-id]').forEach(li => {
      li.addEventListener('dragstart', e => { dragged = li; li.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
      li.addEventListener('dragend', () => { li.classList.remove('dragging'); dragged = null; saveOrder(); });
      li.addEventListener('dragover', e => { e.preventDefault(); if (!dragged || dragged === li) return; const r2 = li.getBoundingClientRect(); ul.insertBefore(dragged, e.clientY < r2.top + r2.height / 2 ? li : li.nextSibling); });
      li.querySelector('[data-up]').onclick = () => { if (li.previousElementSibling) { ul.insertBefore(li, li.previousElementSibling); saveOrder(); } };
      li.querySelector('[data-down]').onclick = () => { if (li.nextElementSibling) { ul.insertBefore(li.nextElementSibling, li); saveOrder(); } };
      const a = list.find(x => x.id === li.dataset.id);
      li.querySelector('[data-edit]').onclick = () => sheet(`<h3>Edit ${esc(a.name)}</h3><form id="ef" style="display:grid;gap:10px">
          <label>Name <input class="field" name="display_name" value="${esc(a.name)}" maxlength="70"></label>
          <label>Party <select class="field" name="party_certificate">${partyOpts(a.party_certificate || '')}</select></label>
          ${can('admin') ? `<label>Profile photo (optional)
            <img data-preview ${a.photo ? 'src="' + esc(a.photo) + '"' : 'hidden'} alt="Profile preview" width="96" height="96" style="object-fit:cover;border-radius:50%">
            <input class="field" type="file" name="portrait" accept="image/jpeg,image/png,image/webp">
            <small>JPG, PNG or WebP up to 10 MB. Only upload photos you have permission to publish.</small></label>` : ''}
          <label>Leader page (for photo and link) <input class="field" name="leader_slug" value="${esc(a.leader_slug || '')}" placeholder="e.g. babu-owino"></label>
          <label>Short bio <textarea class="field" name="bio" rows="3" maxlength="1200">${esc(a.bio || '')}</textarea></label>
          <div class="row"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn lime">Save</button></div></form>`, {
        onOpen(d) {
          const form = d.querySelector('#ef'), picker = form.elements.portrait;
          const save = form.querySelector('.lime');
          let portrait;
          if (picker) picker.onchange = async () => {
            const file = picker.files[0], preview = form.querySelector('[data-preview]');
            portrait = null;
            preview.hidden = !a.photo;
            if (a.photo) preview.src = a.photo;
            if (!file) return;
            picker.disabled = save.disabled = true;
            try {
              if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 10485760)
                throw Error('Select a JPG, PNG or WebP up to 10 MB.');
              const encoded = await toWebpB64(file, 512);
              if (!encoded.startsWith('UklGR')) throw Error('WebP encoding unavailable.');
              portrait = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
              preview.src = 'data:image/webp;base64,' + encoded;
              preview.hidden = false;
            } catch (err) { picker.value = ''; toast(err.message); }
            finally { picker.disabled = save.disabled = false; }
          };
          form.onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target);
          const patch = { display_name: f.get('display_name'), party_certificate: f.get('party_certificate'), bio: f.get('bio') };
          if ((f.get('leader_slug') || '') !== (a.leader_slug || '')) patch.leader_slug = f.get('leader_slug');
          if (save.disabled) return;
          if (patch.party_certificate === (a.party_certificate || '')) delete patch.party_certificate;
          save.disabled = true;
          if (picker) picker.disabled = true;
          try {
            if (portrait) {
              const path = a.id + '/' + crypto.randomUUID() + '.webp';
              const { error } = await (await supa()).storage.from('aspirant-photos').upload(path, portrait, { contentType: 'image/webp' });
              if (error) throw error;
              patch.photo_path = path;
            }
            await call('kiti_admin_update_aspirant', { p_id: a.id, p_patch: patch }); d.close(); toast('Saved.'); views.races(seat, areaCode); } catch (err) { toast(err.message); } finally { save.disabled = false; if (picker) picker.disabled = false; } }; }
      });
      li.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
        if (b.dataset.act === 'delete' && !confirm(`Delete ${a.name} for good?`)) return;
        const res = await call('kiti_admin_bulk_aspirants', { p_ids: [a.id], p_action: b.dataset.act }).catch(e => ({ error: e.message }));
        toast(res.error || (res.skipped?.length ? res.skipped[0].reason : 'Done.')); views.races(seat, areaCode);
      });
    });
    $('#addA').pick.oninput = e => { const l = leaders.find(x => x.label === e.target.value); const f = $('#addA'); if (!l) { f.leader.value = ''; return; }
      f.name.value = l.name; f.leader.value = l.slug; if (l.cert && [...f.party.options].some(op => op.value === l.cert)) f.party.value = l.cert; };
    $('#addA').onsubmit = async e => {
      e.preventDefault(); const f = new FormData(e.target);
      if (list.some(x => x.approval === 'approved' && x.name.toLowerCase() === String(f.get('name')).trim().toLowerCase())) { toast('That person is already in this race.'); return; }
      try { await call('kiti_admin_list_aspirant', { p_seat: seat, p_area: areaCode, p_name: f.get('name'), p_party_certificate: f.get('party') || null, p_leader_slug: f.get('leader') || null, p_bio: null }); toast(`${f.get('name')} added to the race.`); views.races(seat, areaCode); }
      catch (err) { toast(err.message); }
    };
  },

  async aspirants(status = 'approved') {
    const list = await call('kiti_admin_aspirants', { p_status: status === 'all' ? null : status });
    body().innerHTML = `<div class="head-row"><h2>Aspirants</h2><button class="btn sm lime" id="goAdd" type="button">${icon('plus', 'sm')}Add contestant</button></div><div class="tabs">${[['approved', 'active'], ['pending', 'pending'], ['rejected', 'withdrawn'], ['all', 'all']].map(([s, l]) => `<button class="chip" data-s="${s}" aria-pressed="${s === status}">${l}</button>`).join('')}</div><div id="bt"></div>`;
    $$('[data-s]', body()).forEach(b => b.onclick = () => guard(() => views.aspirants(b.dataset.s)));
    $('#goAdd').onclick = () => $('.admin-nav [data-tab="races"]').click();
    bulkTable($('#bt'), {
      rows: list, id: a => a.id, search: a => `${a.name} ${a.party} ${a.contest.seat} ${a.contest.area}`,
      onRender: el => el.querySelectorAll('[data-race]').forEach(b => b.onclick = () => { const [st, ac] = b.dataset.race.split('|'); $$('.admin-nav [data-tab]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.tab === 'races'))); guard(() => views.races(st, ac)); }),
      head: ['Aspirant', 'Race', 'Status', 'Votes'],
      cells: a => [`<b>${esc(a.name)}</b><br><small class="dim">${esc(a.party)} · ${esc(VLABEL[a.verification] || a.verification)}</small>`, `<button class="link" data-race="${esc(a.contest.seat)}|${esc(a.contest.area_code)}">${esc(SEATNAME[a.contest.seat] || a.contest.seat)} · ${esc(a.contest.area || a.contest.area_code)}</button>`, esc(ALABEL[a.approval] || a.approval) + (a.eliminated_in_round ? ` · out R${a.eliminated_in_round}` : ''), fmt(a.ballots)],
      filters: [{ label: 'Seat', get: a => a.contest.seat, options: seatOpts }, { label: 'Party', get: a => a.party }, { label: 'Listing', get: a => a.verification, options: Object.entries(VLABEL) },
        { label: 'Votes', get: a => (a.ballots ? 'yes' : 'no'), options: [['yes', 'has votes'], ['no', 'no votes']] }, { label: 'Area', get: a => a.contest.area || a.contest.area_code }],
      csv: { name: 'aspirants', cols: [['Name', a => a.name], ['Party', a => a.party], ['Seat', a => SEATNAME[a.contest.seat]], ['Area', a => a.contest.area || a.contest.area_code], ['Area code', a => a.contest.area_code], ['Listing', a => VLABEL[a.verification] || a.verification], ['Status', a => ALABEL[a.approval] || a.approval], ['Votes', a => a.ballots]] },
      actions: [['approve', 'Approve', 'lime'], ['withdraw', 'Withdraw', 'hot'], ['pending', 'Set pending', ''], ['delete', 'Delete', 'ghost']],
      async run(action, ids) {
        if (action === 'delete' && !confirm(`Delete ${ids.length} aspirant(s)? Anyone with votes is skipped; withdraw them instead.`)) return;
        const r = await call('kiti_admin_bulk_aspirants', { p_ids: ids, p_action: action });
        toast(`${r.done} done${r.skipped.length ? `, ${r.skipped.length} skipped (${r.skipped[0].reason})` : ''}.`); views.aspirants(status);
      }
    });
  },

  async nominations(status = 'new') {
    const all = await call('kiti_admin_nominations', { p_status: null });
    const list = status === 'all' ? all : all.filter(n => n.status === status);
    const seatName = SEATNAME;
    body().innerHTML = `<h2>Nominations</h2><p class="small dim">Each nomination is also emailed to the site owner. "Add to race" lists the person straight away (only do this once they agree).</p>
      <div class="tabs">${['new', 'contacted', 'converted', 'rejected', 'all'].map(s => `<button class="chip" data-s="${s}" aria-pressed="${s === status}">${s} ${s === 'all' ? all.length : all.filter(n => n.status === s).length}</button>`).join('')}</div><div id="bt"></div>`;
    $$('[data-s]', body()).forEach(b => b.onclick = () => guard(() => views.nominations(b.dataset.s)));
    bulkTable($('#bt'), {
      rows: list, id: n => n.id, search: n => `${n.nominee_name} ${n.nominator_name} ${n.nominator_email || ''} ${n.area || ''}`,
      head: ['Nominee', 'Race', 'Nominated by', 'Received', ''],
      cells: n => [`<b>${esc(n.nominee_name)}</b>${n.party ? `<br><small>${esc(n.party)}</small>` : ''}${n.reason ? `<br><small class="dim">${esc(n.reason)}</small>` : ''}${n.nominee_contact ? `<br><small>${esc(n.nominee_contact)}</small>` : ''}`,
        `${esc(seatName[n.seat] || n.seat)} · ${esc(n.area || n.area_code || 'Kenya')}`,
        `${esc(n.nominator_name)}${n.nominator_email ? `<br><small><a href="mailto:${esc(n.nominator_email)}">${esc(n.nominator_email)}</a></small>` : ''}${n.nominator_phone ? `<br><small>${esc(n.nominator_phone)}</small>` : ''}`,
        `<small>${esc(new Date(n.created_at).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' }))}</small><br><small class="dim">${esc(n.status)}</small>`,
        n.status === 'converted' ? '' : `<button class="btn sm lime" data-conv="${n.id}">Add to race</button>`],
      filters: [{ label: 'Seat', get: n => n.seat, options: seatOpts }, { label: 'Area', get: n => n.area || n.area_code || 'Kenya' }],
      csv: { name: 'nominations', cols: [['Received', n => when(n.created_at)], ['Nominee', n => n.nominee_name], ['Party', n => n.party], ['Seat', n => SEATNAME[n.seat] || n.seat], ['Area', n => n.area || n.area_code], ['Nominee contact', n => n.nominee_contact], ['Reason', n => n.reason], ['Nominated by', n => n.nominator_name], ['Email', n => n.nominator_email], ['Phone', n => n.nominator_phone], ['Status', n => n.status]] },
      onRender: el => el.querySelectorAll('[data-conv]').forEach(b => b.onclick = async () => {
        if (!confirm('Add this person to the race now? Make sure they agreed to be listed.')) return;
        try { await call('kiti_admin_convert_nomination', { p_id: +b.dataset.conv }); toast('Added to the race.'); views.nominations(status); } catch (e) { toast(e.message); }
      }),
      actions: [['contacted', 'Mark contacted', ''], ['rejected', 'Reject', 'hot'], ['new', 'Mark new', ''], ['delete', 'Delete', 'ghost']],
      async run(action, ids) {
        if (action === 'delete' && !confirm(`Delete ${ids.length} nomination(s) and the contact details in them?`)) return;
        const n = await call('kiti_admin_bulk_nominations', { p_ids: ids, p_action: action }); toast(`${n} updated.`); views.nominations(status);
      }
    });
  },

  async reports(status = 'open') {
    const list = await call('kiti_admin_reports', { p_status: status });
    body().innerHTML = `<h2>Reports and corrections</h2><p>Verify corrections and edit the leader in Leaders before accepting. Acceptance closes the report.</p><div class="tabs">${['open', 'reviewing', 'resolved', 'rejected'].map(s => `<button class="chip" data-s="${s}" aria-pressed="${s === status}">${s}</button>`).join('')}</div><div id="bt"></div>`;
    $$('[data-s]', body()).forEach(b => b.onclick = () => guard(() => views.reports(b.dataset.s)));
    bulkTable($('#bt'), {
      rows: list, id: r => r.id, search: r => `${r.message} ${r.target_ref} ${r.kind}`,
      head: ['Report', 'About', 'Received'],
      cells: r => [`<b>#${r.id} · ${esc(r.kind)}</b><br><small style="white-space:pre-wrap">${esc(r.message)}</small>${r.contact ? `<br><small class="dim">contact: ${esc(r.contact)}</small>` : ''}${r.resolution ? `<br><small class="dim">resolution: ${esc(r.resolution)}</small>` : ''}`,
        `${esc(r.target_type)}: ${esc(r.target_ref)}`, `<small>${esc(new Date(r.created_at).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' }))}</small>`],
      filters: [{ label: 'Type', get: r => r.kind }, { label: 'About', get: r => r.target_type }],
      csv: { name: 'reports', cols: [['ID', r => r.id], ['Received', r => when(r.created_at)], ['Type', r => r.kind], ['About', r => `${r.target_type}: ${r.target_ref}`], ['Message', r => r.message], ['Contact', r => r.contact], ['Status', r => r.status], ['Resolution', r => r.resolution]] },
      actions: [['reviewing', 'Reviewing', ''], ['resolved', 'Accept / resolve', 'lime'], ['rejected', 'Reject', 'hot'], ['open', 'Reopen', 'ghost']],
      async run(action, ids) {
        const note = ['resolved', 'rejected'].includes(action) ? (prompt('Resolution note (optional)') ?? null) : null;
        const n = await call('kiti_admin_bulk_reports', { p_ids: ids, p_status: action, p_resolution: note || null }); toast(`${n} updated.`); views.reports(status);
      }
    });
  },

  async parties() {
    const all = await rpc('kiti_parties');
    const list = [...all.full, ...(all.provisional || []).map(p => ({ ...p, provisional: true }))].filter(p => p.certificate);
    body().innerHTML = `<h2>Parties</h2>
      <form id="np" class="actions" style="flex-wrap:wrap;margin:8px 0 14px">
        <input class="field sm" name="name" placeholder="Party name" required minlength="3">
        <input class="field sm" name="abbr" placeholder="Abbreviation" required minlength="2" maxlength="12" style="width:130px">
        <input class="field sm" name="colour" type="color" value="#74e105" title="Map colour">
        <button class="btn sm lime">${icon('plus', 'sm')}Add party</button></form><div id="bt"></div>`;
    $('#np').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target);
      try { await call('kiti_admin_add_party', { p_name: f.get('name'), p_abbr: f.get('abbr'), p_colour: f.get('colour') }); toast('Party added. Upload its logo below.'); views.parties(); } catch (err) { toast(err.message); } };
    bulkTable($('#bt'), {
      rows: list.filter(p => !p.provisional), id: p => p.certificate, search: p => `${p.name} ${p.abbreviation} ${p.certificate}`, noBulk: true,
      filters: [{ label: 'Logo', get: p => (p.logo ? 'yes' : 'no'), options: [['yes', 'has logo'], ['no', 'no logo']] }, { label: 'Source', get: p => (String(p.certificate).startsWith('KITI-') ? 'kiti' : 'orpp'), options: [['orpp', 'ORPP register'], ['kiti', 'added by KITI']] }],
      csv: { name: 'parties', cols: [['Certificate', p => p.certificate], ['Abbreviation', p => p.abbreviation], ['Name', p => p.name], ['Map colour', p => p.colour], ['Slogan', p => p.slogan], ['Logo', p => p.logo]] },
      onRender: el => {
    $$('[data-logo]', el).forEach(b => b.onclick = async () => {
      const file = await pickFile(); if (!file) return;
      try { b.disabled = true; toast('Uploading…'); await uploadMedia({ kind: 'party', slug: b.dataset.logo, image_b64: await toWebpB64(file, 256, false) }); toast('Logo saved.'); views.parties(); }
      catch (e) { toast(e.message); b.disabled = false; }
    });
    $$('[data-ep]', el).forEach(b => b.onclick = () => { const p = list.find(x => x.certificate === b.dataset.ep);
      sheet(`<h3>Edit ${esc(p.abbreviation)}</h3><form id="pf2" style="display:grid;gap:10px">
        <label>Name <input class="field" name="party_name" value="${esc(p.name)}"></label>
        <label>Abbreviation <input class="field" name="abbreviation" value="${esc(p.abbreviation)}" maxlength="12"></label>
        <label>Map colour <input class="field" name="map_colour" type="color" value="${esc(p.colour || '#8d84a0')}"></label>
        <label>Slogan <input class="field" name="slogan" value="${esc(p.slogan || '')}"></label>
        <div class="row"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn lime">Save</button></div></form>`, {
        onOpen(d) { d.querySelector('#pf2').onsubmit = async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
          try { await call('kiti_admin_save_party', { p_cert: p.certificate, p_patch: f }); d.close(); toast('Saved.'); views.parties(); } catch (err) { toast(err.message); } }; } }); });
    $$('[data-dp]', el).forEach(b => b.onclick = async () => { if (!confirm('Delete this party?')) return;
      try { await call('kiti_admin_delete_party', { p_cert: b.dataset.dp }); toast('Deleted.'); views.parties(); } catch (e) { toast(e.message); } });
      },
      head: ['Logo', 'Party', 'Map colour', ''],
      cells: p => [p.logo ? `<img src="${esc(p.logo)}" alt="" width="40" height="40" style="object-fit:contain;background:#fff;border-radius:6px">` : '<span class="dim small">none</span>',
        `<b>${esc(p.abbreviation)}</b> · ${esc(p.name)}<br><small class="dim">${esc(p.certificate)}</small>`,
        `<span class="swatch" style="--c:${esc(p.colour || '#8d84a0')}"></span>`,
        `<button class="btn sm" data-logo="${esc(p.slug)}">Logo</button> <button class="btn sm ghost" data-ep="${esc(p.certificate)}">Edit</button>${String(p.certificate).startsWith('KITI-') ? ` <button class="btn sm ghost" data-dp="${esc(p.certificate)}">Delete</button>` : ''}`]
    });
  },

  async pages() {
    const saved = await call('kiti_admin_pages');
    const PAGES = [['about', 'About'], ['methodology', 'How it works'], ['contact', 'Contact'], ['privacy', 'Privacy'], ['terms', 'Terms'], ['cookies', 'Cookies'], ['guidelines', 'Community guidelines'], ['corrections', 'Corrections']];
    body().innerHTML = `<h2>Pages</h2><p class="small dim">Replace the text of any page. Write plain text: blank line = new paragraph, <code>## Heading</code>, <code>- list item</code>, <code>**bold**</code>, <code>[link text](https://…)</code>. "Use default" goes back to the built-in text.</p>
      <div class="tabs">${PAGES.map(([s, l], i) => `<button class="chip" data-pg="${s}" aria-pressed="${i === 0}">${esc(l)}${saved[s] ? ' ✎' : ''}</button>`).join('')}</div>
      <form id="pgf" style="display:grid;gap:10px;margin-top:12px">
        <label>Title <input class="field" name="title" required minlength="2" maxlength="120"></label>
        <label>Text <textarea class="field" name="body" rows="18" maxlength="40000" style="font-family:ui-monospace,monospace;font-size:14px"></textarea></label>
        <div class="actions"><button class="btn lime">Save page</button><button type="button" class="btn ghost" id="pgReset">Use default</button><a class="btn ghost" id="pgView" target="_blank">View page ↗</a></div></form>`;
    let cur = PAGES[0][0];
    const load = async s => {
      cur = s; $$('[data-pg]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pg === s)));
      const f = $('#pgf'); $('#pgView').href = `/${s}/`;
      if (saved[s]) { f.title.value = saved[s].title; f.body.value = saved[s].body; return; }
      // start from the built-in page text
      try { const html = await fetch(`/${s}/`).then(r => r.text()); const doc = new DOMParser().parseFromString(html, 'text/html');
        f.title.value = doc.querySelector('main h1')?.textContent || PAGES.find(p => p[0] === s)[1];
        f.body.value = htmlToText(doc.querySelector('main .prose')); } catch { f.title.value = ''; f.body.value = ''; }
    };
    $$('[data-pg]').forEach(b => b.onclick = () => load(b.dataset.pg));
    $('#pgf').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target);
      try { await call('kiti_admin_save_page', { p_slug: cur, p_title: f.get('title'), p_body: f.get('body') }); saved[cur] = { title: f.get('title'), body: f.get('body') }; toast('Page saved. It shows on the site straight away.'); } catch (err) { toast(err.message); } };
    $('#pgReset').onclick = async () => { if (!confirm('Go back to the built-in text for this page?')) return;
      try { await call('kiti_admin_reset_page', { p_slug: cur }); delete saved[cur]; toast('Back to default.'); load(cur); } catch (err) { toast(err.message); } };
    load(cur);
  },
  async overview() {
    const [o, v] = await Promise.all([call('kiti_admin_overview'), call('kiti_admin_vote_stats').catch(() => null)]);
    const c = o.counts, st = o.stats || {};
    const tile = (label, val, go) => `<button class="stat-tile" ${go ? `data-go="${go}"` : 'disabled'} type="button"><span class="small dim">${esc(label)}</span><b>${fmt(val ?? 0)}</b></button>`;
    body().innerHTML = `<h2>Overview</h2>
      <div class="stat-grid">
        ${tile('Online now', st.online)}${tile('Visits today', (o.recent_days || [])[0]?.visits)}${tile('Votes today', v?.today, 'votes')}${tile('Votes last hour', v?.last_hour, 'votes')}
        ${tile('Votes total', v?.total, 'votes')}${tile('Open rounds', c.open_rounds, 'contests')}${tile('Active aspirants', v?.active_aspirants, 'aspirants')}${tile('New nominations', v?.nominations_new, 'nominations')}
        ${tile('Open reports', c.reports_open, 'reports')}${tile('Pending aspirants', c.aspirants_pending, 'aspirants')}${tile('Leaders public', c.leaders_public, 'leaders')}${tile('Leaders under review', c.leaders_under_review, 'leaders')}
      </div>
      ${v ? `<h3 style="margin-top:18px">Votes, last 24 hours</h3>${hourBars(v.hourly)}` : ''}
      <h3 style="margin-top:18px">Traffic, last 14 days</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Day</th><th>Page views</th><th>Visits</th><th>Unique visitors</th><th>Peak online</th></tr></thead><tbody>
      ${(o.recent_days || []).map(d => `<tr><td>${esc(d.day)}</td><td>${fmt(d.page_views)}</td><td>${fmt(d.visits)}</td><td>${fmt(d.unique_visitors)}</td><td>${fmt(d.peak_online)}</td></tr>`).join('') || '<tr><td colspan="5">No traffic recorded yet.</td></tr>'}</tbody></table></div>
      <p class="small dim" style="margin-top:10px">Totals: ${fmt(st.visits_total)} visits · ${fmt(st.page_views_total)} page views · ${fmt(c.parties)} parties · ${fmt(c.contests)} races.</p>`;
    $$('[data-go]', body()).forEach(b => b.onclick = () => $(`.admin-nav [data-tab="${b.dataset.go}"]`)?.click());
  },
  async votes() {
    const v = await call('kiti_admin_vote_stats');
    body().innerHTML = `<h2>Votes</h2><p class="small dim">Live voting activity. Votes are anonymous: no IP addresses or voter identifiers are stored or shown here. Refreshes every 30 seconds while open.</p>
      <div class="stat-grid">
        <div class="stat-tile"><span class="small dim">Today</span><b>${fmt(v.today)}</b></div><div class="stat-tile"><span class="small dim">Voted in today</span><b>${fmt(v.today_in)}</b></div>
        <div class="stat-tile"><span class="small dim">Voted out today</span><b>${fmt(v.today_out)}</b></div><div class="stat-tile"><span class="small dim">Last hour</span><b>${fmt(v.last_hour)}</b></div>
        <div class="stat-tile"><span class="small dim">All time</span><b>${fmt(v.total)}</b></div><div class="stat-tile"><span class="small dim">Open rounds</span><b>${fmt(v.open_rounds)}</b></div></div>
      <h3 style="margin-top:18px">Last 24 hours</h3>${hourBars(v.hourly)}
      <div class="two-col" style="margin-top:18px">
        <div><h3>Busiest races today</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Race</th><th>Votes</th><th>In</th><th>Out</th></tr></thead><tbody>
          ${v.top_races.map(r => `<tr><td>${esc(SEATNAME[r.seat] || r.seat)} · ${esc(r.area)}</td><td>${fmt(r.votes)}</td><td>${fmt(r.in)}</td><td>${fmt(r.out)}</td></tr>`).join('') || '<tr><td colspan="4" class="dim">No votes today yet.</td></tr>'}</tbody></table></div></div>
        <div><h3>Top counties today</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>County</th><th>Votes</th></tr></thead><tbody>
          ${v.top_counties.map(r => `<tr><td>${esc(r.county)}</td><td>${fmt(r.votes)}</td></tr>`).join('') || '<tr><td colspan="2" class="dim">No votes today yet.</td></tr>'}</tbody></table></div></div></div>
      <h3 style="margin-top:18px">Latest 100 votes</h3><div id="bt"></div>`;
    bulkTable($('#bt'), {
      rows: v.recent, id: (r) => r.at + r.aspirant, noBulk: true, per: 25, search: r => `${r.aspirant} ${r.party} ${r.area} ${r.county || ''}`,
      head: ['When', 'Vote', 'Aspirant', 'Race', 'County'],
      cells: r => [`<small>${esc(when(r.at))}</small>`, r.choice === 'in' ? '<span class="tag in">in</span>' : '<span class="tag out">out</span>', `<b>${esc(r.aspirant)}</b> <small class="dim">${esc(r.party || '')}</small>`, `${esc(SEATNAME[r.seat] || r.seat)} · ${esc(r.area)}`, esc(r.county || '—')],
      filters: [{ label: 'Vote', get: r => r.choice, options: [['in', 'voted in'], ['out', 'voted out']] }, { label: 'Seat', get: r => r.seat, options: seatOpts }, { label: 'County', get: r => r.county }],
      csv: { name: 'votes', cols: [['When', r => when(r.at)], ['Vote', r => r.choice], ['Aspirant', r => r.aspirant], ['Party', r => r.party], ['Seat', r => SEATNAME[r.seat] || r.seat], ['Area', r => r.area], ['County', r => r.county]] }
    });
    clearTimeout(votesTimer);
    votesTimer = setTimeout(() => { if (document.querySelector('.admin-nav [data-tab="votes"][aria-pressed="true"]') && !document.querySelector('dialog[open]')) guard(() => views.votes()); }, 30000);
  },
  async settings() {
    const o = await call('kiti_admin_overview'); const s = o.settings;
    body().innerHTML = `<h2>Settings</h2>
      <form id="sf" style="display:grid;gap:12px;max-width:520px;margin-top:10px">
        <label class="check"><input type="checkbox" name="public_voting_enabled" ${s.public_voting_enabled ? 'checked' : ''}> Public voting enabled</label>
        <label class="check"><input type="checkbox" name="aspirant_registration_enabled" ${s.aspirant_registration_enabled ? 'checked' : ''}> Aspirant registration enabled</label>
        <label>Round closing times (24-hour, Africa/Nairobi, comma separated; e.g. 07:00, 13:00, 20:00)<input class="field" name="daily_reveal_time" value="${esc(s.daily_reveal_time)}"></label>
        <label class="check"><input type="checkbox" name="paused" ${s.results_publication_paused?.paused ? 'checked' : ''}> Pause results publication (legal blackout)</label>
        <label>Pause reason (shown publicly)<input class="field" name="reason" value="${esc(s.results_publication_paused?.reason || '')}"></label>
        <label>Season label<input class="field" name="season" value="${esc(s.season)}"></label>
        <button class="btn lime">Save settings</button></form>
      <h2 style="margin-top:24px">Home page text</h2>
      <form id="htf" style="display:grid;gap:10px;max-width:620px;margin-top:8px">
        <label>Big title <input class="field" name="title" maxlength="60" value="${esc(s.home_text?.title || 'Kiti ni ya nani?')}"></label>
        <label>Line under it <input class="field" name="subtitle" maxlength="80" value="${esc(s.home_text?.subtitle || 'Every seat matters.')}"></label>
        <label>Small line <input class="field" name="facts" maxlength="120" value="${esc(s.home_text?.facts || '')}"></label>
        <button class="btn lime">Save home text</button></form>
      <h2 style="margin-top:24px">Donations (Support us)</h2>
      <form id="dnf" style="display:grid;gap:10px;max-width:620px;margin-top:8px">
        <label class="check"><input type="checkbox" name="enabled" ${s.support?.enabled ? 'checked' : ''}> Show the Paystack donate button in "Support us"</label>
        <label>Paystack payment page <input class="field" name="paystack_url" type="url" value="${esc(s.support?.paystack_url || 'https://paystack.shop/pay/kiti')}"></label>
        <label>Button text <input class="field" name="label" maxlength="40" value="${esc(s.support?.label || 'Donate with Paystack')}"></label>
        <button class="btn lime">Save donations</button></form>
      <h2 style="margin-top:24px">Top bar</h2>
      <p class="small dim">A strip across the top of every page. Leave it off to hide it.</p>
      <form id="tbf" style="display:grid;gap:10px;max-width:620px;margin-top:8px">
        <label class="check"><input type="checkbox" name="enabled" ${s.top_bar?.enabled ? 'checked' : ''}> Show the top bar</label>
        <label>Short label (bold, optional) <input class="field" name="label" maxlength="20" value="${esc(s.top_bar?.label || '')}"></label>
        <label>Text <input class="field" name="text" maxlength="160" value="${esc(s.top_bar?.text || '')}"></label>
        <label>Text people can copy (optional, adds a Copy button) <input class="field" name="copy" maxlength="200" value="${esc(s.top_bar?.copy || '')}"></label>
        <label>Link (https://…, optional) <input class="field" name="link" type="url" value="${esc(s.top_bar?.link || '')}"></label>
        <label>Link button text <input class="field" name="link_label" maxlength="30" value="${esc(s.top_bar?.link_label || '')}"></label>
        <button class="btn lime">Save top bar</button></form>
      <h2 style="margin-top:24px">Sponsor banner</h2>
      <p class="small dim">Shown on the home page and on county, constituency and ward pages, marked "Sponsored". Wide images work best (about 1200 × 200).</p>
      <form id="spf" style="display:grid;gap:10px;max-width:620px;margin-top:8px">
        <label class="check"><input type="checkbox" name="enabled" ${s.sponsor?.enabled ? 'checked' : ''}> Show the sponsor banner</label>
        <div id="spPrev">${s.sponsor?.image ? `<img src="${esc(s.sponsor.image)}" alt="" style="max-width:100%;border-radius:10px;border:1px solid var(--line)">` : '<p class="small dim">No banner uploaded yet.</p>'}</div>
        <div><button type="button" class="btn" id="spUp">${icon('plus', 'sm')}Upload banner image</button></div>
        <label>Link when clicked (https://…) <input class="field" name="link" type="url" value="${esc(s.sponsor?.link || '')}"></label>
        <label>Sponsor name (for screen readers) <input class="field" name="alt" maxlength="80" value="${esc(s.sponsor?.alt || 'Sponsor')}"></label>
        <button class="btn lime">Save sponsor banner</button></form>`;
    $('#dnf').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target);
      const v = { enabled: f.has('enabled'), paystack_url: f.get('paystack_url').trim(), label: f.get('label').trim() || 'Donate with Paystack' };
      if (v.enabled && !/^https:\/\//.test(v.paystack_url)) { toast('Use a https:// Paystack link.'); return; }
      try { await call('kiti_admin_set_setting', { p_key: 'support', p_value: v }); toast(v.enabled ? 'Donate button is live.' : 'Donate button hidden.'); } catch (err) { toast(err.message); } };
    $('#htf').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target);
      try { await call('kiti_admin_set_setting', { p_key: 'home_text', p_value: { title: f.get('title').trim(), subtitle: f.get('subtitle').trim(), facts: f.get('facts').trim() } }); toast('Home text saved.'); } catch (err) { toast(err.message); } };
    $('#tbf').onsubmit = async e => {
      e.preventDefault(); const f = new FormData(e.target);
      const v = { enabled: f.has('enabled'), label: f.get('label').trim(), text: f.get('text').trim(), copy: f.get('copy').trim(), link: f.get('link').trim(), link_label: f.get('link_label').trim() };
      try { await call('kiti_admin_set_setting', { p_key: 'top_bar', p_value: v }); toast('Top bar saved. It shows on pages within a minute.'); } catch (err) { toast(err.message); }
    };
    let banner = s.sponsor?.image || '';
    $('#spUp').onclick = async () => {
      const file = await pickFile(); if (!file) return;
      try {
        toast('Uploading…');
        const r = await uploadMedia({ kind: 'sponsor', image_b64: await toWebpWide(file) });
        banner = r.url; $('#spPrev').innerHTML = `<img src="${esc(banner)}" alt="" style="max-width:100%;border-radius:10px;border:1px solid var(--line)">`; toast('Uploaded. Now save.');
      } catch (err) { toast(err.message); }
    };
    $('#spf').onsubmit = async e => {
      e.preventDefault(); const f = new FormData(e.target);
      if (f.has('enabled') && !banner) { toast('Upload a banner image first.'); return; }
      const v = { enabled: f.has('enabled'), image: banner, link: f.get('link').trim(), alt: f.get('alt').trim() || 'Sponsor' };
      try { await call('kiti_admin_set_setting', { p_key: 'sponsor', p_value: v }); toast('Sponsor banner saved.'); } catch (err) { toast(err.message); }
    };
    $('#sf').onsubmit = async e => {
      e.preventDefault(); const f = new FormData(e.target);
      const changes = [['public_voting_enabled', f.has('public_voting_enabled')], ['aspirant_registration_enabled', f.has('aspirant_registration_enabled')],
        ['daily_reveal_time', f.get('daily_reveal_time')], ['season', f.get('season')],
        ['results_publication_paused', { paused: f.has('paused'), reason: f.get('reason') || null, until: null }]];
      if (f.has('public_voting_enabled') && !s.public_voting_enabled && !confirm('Enable PUBLIC VOTING? Confirm the legal and privacy reviews are complete.')) return;
      try { for (const [k, v] of changes) if (JSON.stringify(s[k]) !== JSON.stringify(v)) await call('kiti_admin_set_setting', { p_key: k, p_value: v }); toast('Settings saved.'); views.settings(); }
      catch (err) { toast(err.message); }
    };
  },
  async contests() {
    const list = await call('kiti_admin_contests');
    const isAdmin = can('admin');
    body().innerHTML = `<h2>Rounds</h2><p class="small dim">Rounds open and close automatically at the set times. Use this to check a race or step in by hand.</p>
      ${isAdmin ? `<form id="cf" class="actions" style="margin:10px 0;flex-wrap:wrap"><select class="field sm" name="seat" style="width:auto">${SEATS.map(s2 => `<option>${s2}</option>`).join('')}</select>
        <input class="field sm" name="area" placeholder="Area code: KE, 047, C274, W1403" style="width:220px" required>
        <input class="field sm" name="min" type="number" min="1" value="50" style="width:110px" title="Minimum ballots for an elimination">
        <button class="btn sm lime">Create contest</button></form>` : ''}<div id="bt"></div>`;
    $('#cf')?.addEventListener('submit', async e => { e.preventDefault(); const f = new FormData(e.target);
      try { await call('kiti_admin_create_contest', { p_seat: f.get('seat'), p_area_code: f.get('area').trim(), p_min_ballots: +f.get('min') }); toast('Contest created (draft).'); views.contests(); } catch (err) { toast(err.message); } });
    const cur = c => (c.rounds || []).find(r => r.status === 'open') || (c.rounds || [])[(c.rounds || []).length - 1];
    bulkTable($('#bt'), {
      rows: list, id: c => c.id, per: 10, search: c => `${c.area} ${c.area_code} ${c.seat}`,
      filters: [{ label: 'Seat', get: c => c.seat, options: seatOpts }, { label: 'Status', get: c => c.status }, { label: 'Round', get: c => cur(c)?.status || 'none' }],
      csv: { name: 'contests', cols: [['Seat', c => SEATNAME[c.seat] || c.seat], ['Area', c => c.area], ['Code', c => c.area_code], ['Status', c => c.status], ['Aspirants', c => c.aspirants], ['Rounds', c => (c.rounds || []).length], ['Current round', c => cur(c)?.number], ['Round status', c => cur(c)?.status], ['Closes', c => when(cur(c)?.closes_at)], ['Ballots', c => cur(c)?.total_ballots]] },
      card: c => `<div class="card" style="margin:10px 0"><div class="card-b">
        <p class="label">${esc(SEATNAME[c.seat] || c.seat)} · ${esc(c.season)} · ${esc(c.status)}</p><h3>${esc(c.area)} <span class="dim small">${esc(c.area_code)}</span></h3>
        <p class="small dim">${c.aspirants} approved aspirants · minimum ${c.min_ballots_to_eliminate} ballots to eliminate</p>
        ${isAdmin ? `<div class="actions" style="margin-top:8px;flex-wrap:wrap">
          <select class="field sm" data-status="${c.id}" style="width:auto">${['draft', 'registration', 'active', 'completed', 'archived'].map(s2 => `<option ${s2 === c.status ? 'selected' : ''}>${s2}</option>`).join('')}</select>
          <input class="field sm" type="datetime-local" data-open="${c.id}" style="width:auto" title="Opens (your local time)">
          <input class="field sm" type="datetime-local" data-close="${c.id}" style="width:auto" title="Closes (your local time)">
          <button class="btn sm" data-newround="${c.id}">Create round</button></div>` : ''}
        <div class="tbl-wrap"><table class="tbl" style="margin-top:8px"><thead><tr><th>#</th><th>Status</th><th>Opens</th><th>Closes</th><th>Ballots</th><th>Outcome</th><th></th></tr></thead><tbody>
        ${(c.rounds || []).slice(-5).reverse().map(r => `<tr><td>${r.number}</td><td>${esc(r.status)}</td><td>${esc(when(r.opens_at))}</td><td>${esc(when(r.closes_at))}</td><td>${r.total_ballots ?? '–'}</td><td>${esc(r.outcome || '')}</td>
          <td>${isAdmin ? (r.status === 'draft' ? `<button class="btn sm" data-ropen="${r.id}">Open</button>` : r.status === 'open' ? `<button class="btn sm" data-rclose="${r.id}">Close & count</button>` : r.status === 'closed' ? `<button class="btn sm lime" data-rpub="${r.id}">Publish</button>` : '') : ''}</td></tr>`).join('') || '<tr><td colspan="7">No rounds yet.</td></tr>'}
        </tbody></table></div>${(c.rounds || []).length > 5 ? `<p class="small dim">Showing the latest 5 of ${c.rounds.length} rounds.</p>` : ''}</div></div>`,
      onRender: el => {
        el.querySelectorAll('[data-status]').forEach(s2 => s2.onchange = async () => { try { await call('kiti_admin_set_contest_status', { p_contest: s2.dataset.status, p_status: s2.value }); toast('Status saved.'); } catch (e) { toast(e.message); } });
        el.querySelectorAll('[data-newround]').forEach(b => b.onclick = async () => {
          const id = b.dataset.newround; const o = el.querySelector(`[data-open="${id}"]`).value, c2 = el.querySelector(`[data-close="${id}"]`).value;
          if (!o || !c2) { toast('Set opening and closing times.'); return; }
          try { await call('kiti_admin_create_round', { p_contest: id, p_opens_at: new Date(o).toISOString(), p_closes_at: new Date(c2).toISOString() }); toast('Round created (draft).'); views.contests(); } catch (e) { toast(e.message); }
        });
        const act = (sel, fn, msg) => el.querySelectorAll(sel).forEach(b => b.onclick = async () => { if (!confirm(msg)) return; try { const r = await call(fn, { p_round: b.dataset[Object.keys(b.dataset)[0]] }); toast(typeof r === 'string' ? r : 'Done.'); views.contests(); } catch (e) { toast(e.message); } });
        act('[data-ropen]', 'kiti_admin_open_round', 'Open this round for voting?');
        act('[data-rclose]', 'kiti_admin_close_round', 'Close and count this round? This cannot be undone.');
        act('[data-rpub]', 'kiti_admin_publish_round', 'Publish these results? Published results are locked.');
      }
    });
  },
  async leaders(filter = 'public') {
    const [list, parties] = await Promise.all([call('kiti_admin_leaders', { p_filter: filter }), rpc('kiti_parties')]);
    const partyOpts = sel => `<option value="">Independent / not recorded</option>${parties.full.map(p => `<option value="${esc(p.certificate)}" ${p.certificate === sel ? 'selected' : ''}>${esc(p.abbreviation)} · ${esc(p.name)}</option>`).join('')}`;
    const CLASSES = ['current_officeholder', 'former_officeholder', 'historical_record', 'appointed_official', 'unclassified'];
    body().innerHTML = `<h2>Leaders</h2><div class="tabs">${[['public', 'public'], ['nophoto', 'no photo'], ['review', 'under review'], ['unclassified', 'unclassified'], ['all', 'all']].map(([f, l]) => `<button class="chip" data-f="${f}" aria-pressed="${f === filter}">${l}</button>`).join('')}</div><div id="bt" style="margin-top:10px"></div>`;
    $$('[data-f]', body()).forEach(b => b.onclick = () => guard(() => views.leaders(b.dataset.f)));
    bulkTable($('#bt'), {
      rows: list, id: l => l.source_row, search: l => `${l.display_name} ${l.county || ''} ${l.constituency || ''} ${l.office || ''} ${l.party_label || ''}`,
      head: ['Photo', 'Name', 'Office · area', 'Party', 'Status', ''],
      cells: l => [l.photo ? `<img src="${esc(l.photo)}" alt="" width="40" height="40" style="border-radius:50%;object-fit:cover">` : '<span class="dim small">none</span>',
        `<b>${esc(l.display_name)}</b><br><small class="dim">${esc(l.source_name)}</small>${l.review_notes ? `<br><small>${esc(l.review_notes)}</small>` : ''}`,
        `${esc(l.office || '')}<br><small>${esc(l.constituency || '')} ${esc(l.county || '')}</small>`,
        `${l.party_logo ? `<img class="plogo" src="${esc(l.party_logo)}" alt=""> ` : ''}${esc(l.party_label || l.party || '—')}`,
        `<small>${esc(l.record_class)}<br>${l.is_public ? 'public' : 'hidden'}${l.verified_at ? ' · verified' : ''}</small>`,
        `<button class="btn sm" data-photo="${l.source_row}">Photo</button> ${l.photo ? `<button class="btn sm ghost" data-nophoto="${l.source_row}">✕</button> ` : ''}<button class="btn sm ghost" data-edit="${l.source_row}">Edit</button>`],
      filters: [{ label: 'Office', get: l => l.office }, { label: 'Party', get: l => l.party_label || l.party || 'none' }, { label: 'County', get: l => (l.county || '').replace(/ County$/, '') || null }, { label: 'Photo', get: l => (l.photo ? 'yes' : 'no'), options: [['yes', 'has photo'], ['no', 'no photo']] }],
      csv: { name: 'leaders', cols: [['Row', l => l.source_row], ['Name', l => l.display_name], ['Office', l => l.office], ['Constituency', l => l.constituency], ['County', l => l.county], ['Party', l => l.party_label || l.party], ['Record type', l => l.record_class], ['Public', l => (l.is_public ? 'yes' : 'no')], ['Verified', l => (l.verified_at ? 'yes' : 'no')], ['Photo', l => (l.photo ? 'yes' : 'no')], ['Slug', l => l.slug]] },
      onRender: el => {
    const find = id => list.find(x => String(x.source_row) === id);
    $$('[data-photo]', el).forEach(b => b.onclick = async () => {
      const l = find(b.dataset.photo); const file = await pickFile(); if (!file) return;
      const source = prompt('Where is this photo from? (official page URL, optional)', '') ?? '';
      try { b.disabled = true; toast('Uploading…'); await uploadMedia({ kind: 'leader', slug: l.slug, image_b64: await toWebpB64(file), source_url: source, credit: source ? `Photo: ${new URL(source).hostname}` : '' }); toast('Photo saved.'); views.leaders(filter); }
      catch (e) { toast(e.message); b.disabled = false; }
    });
    $$('[data-nophoto]', el).forEach(b => b.onclick = async () => {
      if (!confirm('Remove this photo?')) return;
      try { await call('kiti_admin_remove_photo', { p_source_row: +b.dataset.nophoto }); toast('Photo removed.'); views.leaders(filter); } catch (e) { toast(e.message); }
    });
    $$('[data-edit]', el).forEach(b => b.onclick = () => {
      const l = find(b.dataset.edit);
      sheet(`<h3>Edit ${esc(l.display_name)}</h3><form id="lf2" style="display:grid;gap:10px">
        <label>Name shown on the site <input class="field" name="display_name" value="${esc(l.display_name)}" maxlength="120"></label>
        <label>Party <select class="field" name="party_certificate">${partyOpts(l.party_certificate || '')}</select></label>
        <label>Record type <select class="field" name="record_class">${CLASSES.map(c => `<option ${c === l.record_class ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <label>Official source URL <input class="field" name="source_url" type="url" value="${esc(l.source_url || '')}"></label>
        <label>Review note (empty = not under review) <input class="field" name="review_notes" value="${esc(l.review_notes || '')}"></label>
        <label class="check"><input type="checkbox" name="is_public" ${l.is_public ? 'checked' : ''}> Show on the site</label>
        <label class="check"><input type="checkbox" name="verified" ${l.verified_at ? 'checked' : ''}> Verified against the official source</label>
        <div class="row"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn lime">Save</button></div></form>`, {
        onOpen(d) { d.querySelector('#lf2').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target);
          const cert = f.get('party_certificate'); const p = parties.full.find(x => x.certificate === cert);
          const patch = { display_name: f.get('display_name'), party_certificate: cert || null, party_label: p ? p.abbreviation : 'Independent', record_class: f.get('record_class'),
            source_url: f.get('source_url') || null, review_notes: f.get('review_notes'), is_public: f.has('is_public'), verified: f.has('verified') };
          try { await call('kiti_admin_update_leader', { p_source_row: l.source_row, p_patch: patch }); d.close(); toast('Saved.'); views.leaders(filter); } catch (err) { toast(err.message); } }; }
      });
    });
      },
      actions: [['show', 'Show', 'lime'], ['hide', 'Hide', 'hot'], ['verify', 'Mark verified', ''], ['unverify', 'Unverify', 'ghost']],
      async run(action, ids) { const n = await call('kiti_admin_bulk_leaders', { p_ids: ids, p_action: action }); toast(`${n} updated.`); views.leaders(filter); }
    });
  },
  async import() {
    const r = await call('kiti_admin_import_report');
    body().innerHTML = `<h2>Import report</h2><pre class="code">${esc(JSON.stringify(r, null, 2))}</pre>`;
  },
  async audit() {
    const list = await call('kiti_admin_audit', { p_limit: 2000 });
    body().innerHTML = `<h2>Audit log</h2><p class="small dim">Every staff change and automatic round event, newest first (last ${fmt(list.length)}).</p><div id="bt"></div>`;
    bulkTable($('#bt'), {
      rows: list, id: a => a.id, noBulk: true, per: 50, search: a => `${a.action} ${a.target || ''} ${a.actor || 'system'} ${JSON.stringify(a.details || {})}`,
      head: ['When', 'Who', 'Action', 'Target', 'Details'],
      cells: a => [`<small>${esc(when(a.created_at))}</small>`, esc(a.actor || 'system'), `<code>${esc(a.action)}</code>`, `<small>${esc(a.target || '')}</small>`, `<small class="code-wrap"><code>${esc(JSON.stringify(a.details))}</code></small>`],
      filters: [{ label: 'Action', get: a => a.action }, { label: 'Who', get: a => a.actor || 'system' }],
      csv: { name: 'audit', cols: [['When', a => when(a.created_at)], ['Who', a => a.actor || 'system'], ['Action', a => a.action], ['Target', a => a.target], ['Details', a => JSON.stringify(a.details)]] }
    });
  },
  async roles() {
    const staff = await call('kiti_admin_staff');
    body().innerHTML = `<h2>Staff and roles</h2>
      <p class="small dim">The person must create an account and sign in once. <b>admin</b>: everything except super admin. <b>moderator</b>: races, aspirants, nominations, reports, rounds. <b>data_editor</b>: leaders, parties, photos, import.</p>
      <form id="rf" class="actions" style="margin:10px 0;flex-wrap:wrap"><input class="field sm" name="email" type="email" placeholder="email" required style="width:260px"><select class="field sm" name="role" style="width:auto"><option>moderator</option><option>data_editor</option><option>admin</option></select>
      <button class="btn sm lime" name="op" value="grant">Grant</button><button class="btn sm hot" name="op" value="revoke">Revoke</button></form><div id="bt"></div>`;
    $('#rf').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target);
      if (e.submitter.value === 'revoke' && !confirm(`Remove ${f.get('role')} from ${f.get('email')}?`)) return;
      try { await call('kiti_admin_grant_role', { p_email: f.get('email'), p_role: f.get('role'), p_revoke: e.submitter.value === 'revoke' }); toast('Saved.'); views.roles(); } catch (err) { toast(err.message); } };
    bulkTable($('#bt'), {
      rows: staff, id: u => u.email, noBulk: true, search: u => `${u.email} ${u.roles.join(' ')}`,
      head: ['Email', 'Roles', 'Last sign-in', 'Staff since', ''],
      cells: u => [`<b>${esc(u.email)}</b>`, u.roles.map(r => `<span class="tag">${esc(r)}</span>`).join(' '), `<small>${u.last_sign_in ? esc(when(u.last_sign_in)) : 'never'}</small>`, `<small>${esc(when(u.since))}</small>`,
        u.roles.includes('super_admin') ? '<small class="dim">super admin</small>' : u.roles.filter(r => r !== 'super_admin').map(r => `<button class="btn sm ghost" data-rv="${esc(u.email)}|${esc(r)}">Remove ${esc(r)}</button>`).join(' ')],
      onRender: el => el.querySelectorAll('[data-rv]').forEach(b => b.onclick = async () => { const [email, role] = b.dataset.rv.split('|');
        if (!confirm(`Remove ${role} from ${email}?`)) return;
        try { await call('kiti_admin_grant_role', { p_email: email, p_role: role, p_revoke: true }); toast('Removed.'); views.roles(); } catch (e) { toast(e.message); } })
    });
  },
};
const show = id => guard(() => views[id]());
boot().catch(e => { root.innerHTML = `<p class="dim">${esc(e.message)}</p>`; });

