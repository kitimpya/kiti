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

let recovering = /type=recovery/.test(location.hash); let listening = false;

function loginForm(client) {
  root.innerHTML = `<div class="card login-card"><div class="card-b">
    <h2>${icon('log-in')} Admin login</h2>
    <form id="lf" style="display:grid;gap:10px;margin-top:10px">
      <label>Email <input class="field" type="email" name="email" required autocomplete="username"></label>
      <label>Password <input class="field" type="password" name="password" required autocomplete="current-password" minlength="6"></label>
      <button class="btn lime">Log in</button>
    </form>
    <p class="small" style="margin-top:12px"><button class="link" id="forgot" type="button">Forgot or set password</button></p>
  </div></div>`;
  $('#lf').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target); const b = e.submitter; b.disabled = true;
    const { error } = await client.auth.signInWithPassword({ email: f.get('email'), password: f.get('password') });
    if (error) { toast(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message); b.disabled = false; return; }
    boot();
  };
  $('#forgot').onclick = async () => {
    const email = $('#lf').email.value || prompt('Your admin email'); if (!email) return;
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/admin/` });
    toast(error ? error.message : 'If that email has an admin account, a reset link is on its way.');
  };
}

function setPasswordForm(client) {
  root.innerHTML = `<div class="card login-card"><div class="card-b"><h2>Set a new password</h2>
    <form id="pf" style="display:grid;gap:10px;margin-top:10px">
      <label>New password <input class="field" type="password" name="p1" required minlength="10" autocomplete="new-password"></label>
      <label>Repeat it <input class="field" type="password" name="p2" required minlength="10" autocomplete="new-password"></label>
      <button class="btn lime">Save password</button></form></div></div>`;
  $('#pf').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target);
    if (f.get('p1') !== f.get('p2')) { toast('The passwords do not match.'); return; }
    const { error } = await client.auth.updateUser({ password: f.get('p1') });
    if (error) { toast(error.message); return; }
    recovering = false; history.replaceState(null, '', '/admin/'); toast('Password saved.'); boot();
  };
}

async function boot() {
  const client = await supa();
  if (!listening) { listening = true; client.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') { recovering = true; setPasswordForm(client); } }); }
  await client.auth.getSession();
  const user = await currentUser();
  if (recovering) return setPasswordForm(client);
  if (!user) return loginForm(client);
  const me = await call('kiti_me'); roles = me?.roles || [];
  if (!roles.length) { root.innerHTML = '<p>This account has no admin access.</p><button class="btn" id="lo2">Log out</button>'; $('#lo2').onclick = async () => { await client.auth.signOut(); boot(); }; return; }
  const tabs = [['overview', 'Overview'], ['races', 'Races', 'moderator'], ['aspirants', 'Aspirants', 'moderator'], ['nominations', 'Nominations', 'moderator'], ['leaders', 'Leaders', 'data_editor'], ['parties', 'Parties', 'data_editor'], ['pages', 'Pages', 'admin'], ['settings', 'Site & ads', 'admin'], ['contests', 'Rounds', 'moderator'], ['reports', 'Reports', 'moderator'], ['import', 'Import report', 'data_editor'], ['audit', 'Audit log', 'admin'], ['roles', 'Roles', 'admin']]
    .filter(t => !t[2] || can(t[2]) || (t[0] === 'reports' && can('data_editor')));
  root.innerHTML = `<p class="small dim">Signed in as ${esc(user.email)} · roles: ${roles.map(esc).join(', ')} · <button class="link" id="logout" type="button">Log out</button></p>
    <div class="admin-tabs" role="tablist">${tabs.map(([id, l], i) => `<button class="chip" role="tab" data-tab="${id}" aria-pressed="${i === 0}">${esc(l)}</button>`).join('')}</div>
    <div id="pane" class="card" style="margin-top:12px"><div class="card-b" id="paneBody"></div></div>`;
  $$('[data-tab]').forEach(b => b.onclick = () => { $$('[data-tab]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); show(b.dataset.tab); });
  $('#logout').onclick = async () => { await client.auth.signOut(); boot(); };
  show(tabs[0][0]);
}
const body = () => $('#paneBody');

// A table with search, select-all, per-row checkboxes and bulk action buttons.
function bulkTable(el, { rows, id, search, head, cells, actions = [], run, noBulk = false }) {
  const sel = new Set();
  el.innerHTML = `<div class="bulkbar">
      ${noBulk ? '' : `<label class="check"><input type="checkbox" id="btAll"> <span id="btCount">0 selected</span></label>
      ${actions.map(([a, l, cls]) => `<button class="btn sm ${cls || ''}" data-bulk="${a}" disabled>${esc(l)}</button>`).join('')}`}
      <input class="field sm" id="btQ" placeholder="Search ${rows.length}" style="margin-left:auto;min-width:200px"></div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr>${noBulk ? '' : '<th style="width:34px"></th>'}${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr data-id="${esc(id(r))}" data-q="${esc(search(r).toLowerCase())}">${noBulk ? '' : `<td><input type="checkbox" class="btRow" aria-label="Select"></td>`}${cells(r).map(c => `<td>${c}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length + 1}" class="dim">Nothing here.</td></tr>`}</tbody></table></div>`;
  const sync = () => { const c = $('#btCount', el); if (c) c.textContent = `${sel.size} selected`; $$('[data-bulk]', el).forEach(b => b.disabled = !sel.size); };
  $$('.btRow', el).forEach(cb => cb.onchange = () => { const rid = cb.closest('tr').dataset.id; cb.checked ? sel.add(rid) : sel.delete(rid); cb.closest('tr').classList.toggle('picked', cb.checked); sync(); });
  $('#btAll', el)?.addEventListener('change', e => { $$('tbody tr', el).forEach(tr => { if (tr.hidden || !tr.dataset.id) return; const cb = tr.querySelector('.btRow'); cb.checked = e.target.checked; cb.onchange(); }); });
  $('#btQ', el).oninput = e => { const q = e.target.value.toLowerCase(); $$('tbody tr', el).forEach(tr => tr.hidden = !!q && !(tr.dataset.q || '').includes(q)); };
  $$('[data-bulk]', el).forEach(b => b.onclick = async () => {
    const ids = [...sel].map(x => (/^\d+$/.test(x) ? +x : x));
    try { b.disabled = true; await run(b.dataset.bulk, ids); } catch (e) { toast(e.message); b.disabled = false; }
  });
}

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
  async races(seat = 'governor', areaCode = '047') {
    const [A, parties] = await Promise.all([fetch('/data/areas.json').then(r => r.json()), rpc('kiti_parties')]);
    const areaOpts = s => s === 'president' ? [['KE', 'Kenya (national)']]
      : ['governor', 'senator', 'woman_rep'].includes(s) ? A.counties.map(([c, n]) => [c, n + ' County']).sort((a, b) => a[1].localeCompare(b[1]))
      : s === 'mp' ? A.constituencies.map(([c, n]) => ['C' + c, n]).sort((a, b) => a[1].localeCompare(b[1]))
      : A.wards.map(([c, n, k]) => ['W' + c, `${n} (${(A.constituencies.find(x => x[0] === k) || [])[1] || ''})`]).sort((a, b) => a[1].localeCompare(b[1]));
    const opts = areaOpts(seat); if (!opts.some(o => o[0] === areaCode)) areaCode = opts[0][0];
    const partyOpts = sel => `<option value="">Independent</option>${parties.full.map(p => `<option value="${esc(p.certificate)}" ${p.certificate === sel ? 'selected' : ''}>${esc(p.abbreviation)} · ${esc(p.name)}</option>`).join('')}`;
    body().innerHTML = `<h2>Races</h2>
      <p class="small dim">Pick a race. Drag aspirants (or use the arrows) to set their order on the site; votes still decide who leads. Up to 12 active aspirants per race.</p>
      <div class="actions" style="margin:10px 0;flex-wrap:wrap">
        <select class="field sm" id="rSeat">${SEATS.map(s => `<option ${s === seat ? 'selected' : ''}>${s}</option>`).join('')}</select>
        <input class="field sm" id="rArea" list="rAreas" value="${esc((opts.find(o => o[0] === areaCode) || [])[1] || '')}" style="min-width:240px"><datalist id="rAreas">${opts.map(([, n]) => `<option value="${esc(n)}">`).join('')}</datalist>
        <button class="btn sm" id="rGo">Open race</button>
      </div><div id="raceBox"><p class="dim">Loading…</p></div>`;
    $('#rSeat').onchange = () => views.races($('#rSeat').value, null);
    $('#rGo').onclick = () => { const hit = opts.find(([, n]) => n === $('#rArea').value); if (hit) views.races(seat, hit[0]); else toast('Pick an area from the list.'); };
    const r = await call('kiti_admin_race', { p_seat: seat, p_area: areaCode });
    const list = r.aspirants;
    const active = list.filter(a => a.approval === 'approved' && !a.eliminated_in_round).length;
    $('#raceBox').innerHTML = `<div class="card"><div class="card-b">
      <p class="small">${r.contest ? `Race ${esc(r.contest.status)}${r.round ? ` · round ${r.round.number} ${esc(r.round.status)}` : ''}` : 'No race yet: adding an aspirant opens one.'} · <b>${active}/12</b> active</p>
      <ul class="dnd" id="dnd">${list.map(a => `<li draggable="true" data-id="${a.id}" class="dnd-row ${a.approval !== 'approved' ? 'off' : ''}">
        <span class="grip" title="Drag to reorder" aria-hidden="true">⋮⋮</span>
        <span class="avatar sm ${a.photo ? '' : 'noimg'}">${a.photo ? `<img src="${esc(a.photo)}" alt="">` : PERSON_ICON}</span>
        <span class="who"><b>${esc(a.name)}</b><small>${esc(a.party)} · ${esc(VLABEL[a.verification] || a.verification)} · ${esc(ALABEL[a.approval] || a.approval)}${a.eliminated_in_round ? ` · out in round ${a.eliminated_in_round}` : ''} · ${fmt(a.ballots)} votes</small></span>
        <span class="row-act"><button class="btn sm sq ghost" data-up aria-label="Move up">↑</button><button class="btn sm sq ghost" data-down aria-label="Move down">↓</button>
          <button class="btn sm" data-edit>Edit</button>
          ${a.approval === 'approved' ? '<button class="btn sm hot" data-act="withdraw">Withdraw</button>' : '<button class="btn sm lime" data-act="approve">Restore</button>'}
          ${a.ballots ? '' : '<button class="btn sm ghost" data-act="delete">Delete</button>'}</span></li>`).join('') || '<li class="dim">No aspirants yet.</li>'}</ul>
      <form id="addA" class="actions" style="flex-wrap:wrap;margin-top:12px">
        <input class="field sm" name="name" placeholder="Name" required maxlength="70">
        <select class="field sm" name="party">${partyOpts('')}</select>
        <input class="field sm" name="leader" placeholder="Leader page (optional, for photo)">
        <button class="btn sm lime" ${active >= 12 ? 'disabled' : ''}>${icon('plus', 'sm')}Add aspirant</button></form></div></div>`;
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
          <label>Leader page (for photo and link) <input class="field" name="leader_slug" value="${esc(a.leader_slug || '')}" placeholder="e.g. babu-owino"></label>
          <label>Short bio <textarea class="field" name="bio" rows="3" maxlength="1200">${esc(a.bio || '')}</textarea></label>
          <div class="row"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn lime">Save</button></div></form>`, {
        onOpen(d) { d.querySelector('#ef').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target);
          const patch = { display_name: f.get('display_name'), party_certificate: f.get('party_certificate'), bio: f.get('bio') };
          if ((f.get('leader_slug') || '') !== (a.leader_slug || '')) patch.leader_slug = f.get('leader_slug');
          try { await call('kiti_admin_update_aspirant', { p_id: a.id, p_patch: patch }); d.close(); toast('Saved.'); views.races(seat, areaCode); } catch (err) { toast(err.message); } }; }
      });
      li.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
        if (b.dataset.act === 'delete' && !confirm(`Delete ${a.name} for good?`)) return;
        const res = await call('kiti_admin_bulk_aspirants', { p_ids: [a.id], p_action: b.dataset.act }).catch(e => ({ error: e.message }));
        toast(res.error || (res.skipped?.length ? res.skipped[0].reason : 'Done.')); views.races(seat, areaCode);
      });
    });
    $('#addA').onsubmit = async e => {
      e.preventDefault(); const f = new FormData(e.target);
      try { await call('kiti_admin_list_aspirant', { p_seat: seat, p_area: areaCode, p_name: f.get('name'), p_party_certificate: f.get('party') || null, p_leader_slug: f.get('leader').trim() || null, p_bio: null }); toast('Added. Voting opens for them within 2 minutes.'); views.races(seat, areaCode); }
      catch (err) { toast(err.message); }
    };
  },

  async aspirants(status = 'approved') {
    const list = await call('kiti_admin_aspirants', { p_status: status === 'all' ? null : status });
    body().innerHTML = `<h2>Aspirants</h2><div class="tabs">${[['approved', 'active'], ['pending', 'pending'], ['rejected', 'withdrawn'], ['all', 'all']].map(([s, l]) => `<button class="chip" data-s="${s}" aria-pressed="${s === status}">${l}</button>`).join('')}</div><div id="bt"></div>`;
    $$('[data-s]', body()).forEach(b => b.onclick = () => guard(() => views.aspirants(b.dataset.s)));
    bulkTable($('#bt'), {
      rows: list, id: a => a.id, search: a => `${a.name} ${a.party} ${a.contest.seat} ${a.contest.area}`,
      head: ['Aspirant', 'Race', 'Status', 'Votes'],
      cells: a => [`<b>${esc(a.name)}</b><br><small class="dim">${esc(a.party)} · ${esc(VLABEL[a.verification] || a.verification)}</small>`, `${esc(a.contest.seat)} · ${esc(a.contest.area || a.contest.area_code)}`, esc(ALABEL[a.approval] || a.approval) + (a.eliminated_in_round ? ` · out R${a.eliminated_in_round}` : ''), fmt(a.ballots)],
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
    const seatName = { president: 'President', governor: 'Governor', senator: 'Senator', woman_rep: 'Woman Rep', mp: 'MP', mca: 'MCA' };
    body().innerHTML = `<h2>Nominations</h2><p class="small dim">Each nomination is also emailed to the site owner. "Add to race" lists the person straight away (only do this once they agree).</p>
      <div class="tabs">${['new', 'contacted', 'converted', 'rejected', 'all'].map(s => `<button class="chip" data-s="${s}" aria-pressed="${s === status}">${s} ${s === 'all' ? all.length : all.filter(n => n.status === s).length}</button>`).join('')}</div><div id="bt"></div>`;
    $$('[data-s]', body()).forEach(b => b.onclick = () => guard(() => views.nominations(b.dataset.s)));
    bulkTable($('#bt'), {
      rows: list, id: n => n.id, search: n => `${n.nominee_name} ${n.nominator_name} ${n.nominator_email} ${n.area || ''}`,
      head: ['Nominee', 'Race', 'Nominated by', 'Received', ''],
      cells: n => [`<b>${esc(n.nominee_name)}</b>${n.party ? `<br><small>${esc(n.party)}</small>` : ''}${n.reason ? `<br><small class="dim">${esc(n.reason)}</small>` : ''}${n.nominee_contact ? `<br><small>${esc(n.nominee_contact)}</small>` : ''}`,
        `${esc(seatName[n.seat] || n.seat)} · ${esc(n.area || n.area_code || 'Kenya')}`,
        `${esc(n.nominator_name)}<br><small><a href="mailto:${esc(n.nominator_email)}">${esc(n.nominator_email)}</a>${n.nominator_phone ? ' · ' + esc(n.nominator_phone) : ''}</small>`,
        `<small>${esc(new Date(n.created_at).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' }))}</small><br><small class="dim">${esc(n.status)}</small>`,
        n.status === 'converted' ? '' : `<button class="btn sm lime" data-conv="${n.id}">Add to race</button>`],
      actions: [['contacted', 'Mark contacted', ''], ['rejected', 'Reject', 'hot'], ['new', 'Mark new', ''], ['delete', 'Delete', 'ghost']],
      async run(action, ids) {
        if (action === 'delete' && !confirm(`Delete ${ids.length} nomination(s) and the contact details in them?`)) return;
        const n = await call('kiti_admin_bulk_nominations', { p_ids: ids, p_action: action }); toast(`${n} updated.`); views.nominations(status);
      }
    });
    $$('[data-conv]', body()).forEach(b => b.onclick = async () => {
      if (!confirm('Add this person to the race now? Make sure they agreed to be listed.')) return;
      try { await call('kiti_admin_convert_nomination', { p_id: +b.dataset.conv }); toast('Added to the race.'); views.nominations(status); } catch (e) { toast(e.message); }
    });
  },

  async reports(status = 'open') {
    const list = await call('kiti_admin_reports', { p_status: status });
    body().innerHTML = `<h2>Reports and corrections</h2><div class="tabs">${['open', 'reviewing', 'resolved', 'rejected'].map(s => `<button class="chip" data-s="${s}" aria-pressed="${s === status}">${s}</button>`).join('')}</div><div id="bt"></div>`;
    $$('[data-s]', body()).forEach(b => b.onclick = () => guard(() => views.reports(b.dataset.s)));
    bulkTable($('#bt'), {
      rows: list, id: r => r.id, search: r => `${r.message} ${r.target_ref} ${r.kind}`,
      head: ['Report', 'About', 'Received'],
      cells: r => [`<b>#${r.id} · ${esc(r.kind)}</b><br><small style="white-space:pre-wrap">${esc(r.message)}</small>${r.contact ? `<br><small class="dim">contact: ${esc(r.contact)}</small>` : ''}${r.resolution ? `<br><small class="dim">resolution: ${esc(r.resolution)}</small>` : ''}`,
        `${esc(r.target_type)}: ${esc(r.target_ref)}`, `<small>${esc(new Date(r.created_at).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' }))}</small>`],
      actions: [['reviewing', 'Reviewing', ''], ['resolved', 'Resolve', 'lime'], ['rejected', 'Reject', 'hot'], ['open', 'Reopen', 'ghost']],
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
      rows: list.filter(p => !p.provisional), id: p => p.certificate, search: p => `${p.name} ${p.abbreviation}`, noBulk: true,
      head: ['Logo', 'Party', 'Map colour', ''],
      cells: p => [p.logo ? `<img src="${esc(p.logo)}" alt="" width="40" height="40" style="object-fit:contain;background:#fff;border-radius:6px">` : '<span class="dim small">none</span>',
        `<b>${esc(p.abbreviation)}</b> · ${esc(p.name)}<br><small class="dim">${esc(p.certificate)}</small>`,
        `<span class="swatch" style="--c:${esc(p.colour || '#8d84a0')}"></span>`,
        `<button class="btn sm" data-logo="${esc(p.slug)}">Logo</button> <button class="btn sm ghost" data-ep="${esc(p.certificate)}">Edit</button>${String(p.certificate).startsWith('KITI-') ? ` <button class="btn sm ghost" data-dp="${esc(p.certificate)}">Delete</button>` : ''}`]
    });
    $$('[data-logo]', body()).forEach(b => b.onclick = async () => {
      const file = await pickFile(); if (!file) return;
      try { b.disabled = true; toast('Uploading…'); await uploadMedia({ kind: 'party', slug: b.dataset.logo, image_b64: await toWebpB64(file, 256, false) }); toast('Logo saved.'); views.parties(); }
      catch (e) { toast(e.message); b.disabled = false; }
    });
    $$('[data-ep]', body()).forEach(b => b.onclick = () => { const p = list.find(x => x.certificate === b.dataset.ep);
      sheet(`<h3>Edit ${esc(p.abbreviation)}</h3><form id="pf2" style="display:grid;gap:10px">
        <label>Name <input class="field" name="party_name" value="${esc(p.name)}"></label>
        <label>Abbreviation <input class="field" name="abbreviation" value="${esc(p.abbreviation)}" maxlength="12"></label>
        <label>Map colour <input class="field" name="map_colour" type="color" value="${esc(p.colour || '#8d84a0')}"></label>
        <label>Slogan <input class="field" name="slogan" value="${esc(p.slogan || '')}"></label>
        <div class="row"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn lime">Save</button></div></form>`, {
        onOpen(d) { d.querySelector('#pf2').onsubmit = async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
          try { await call('kiti_admin_save_party', { p_cert: p.certificate, p_patch: f }); d.close(); toast('Saved.'); views.parties(); } catch (err) { toast(err.message); } }; } }); });
    $$('[data-dp]', body()).forEach(b => b.onclick = async () => { if (!confirm('Delete this party?')) return;
      try { await call('kiti_admin_delete_party', { p_cert: b.dataset.dp }); toast('Deleted.'); views.parties(); } catch (e) { toast(e.message); } });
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
    const o = await call('kiti_admin_overview');
    body().innerHTML = `<h2>Overview</h2><div class="tbl-wrap"><table class="tbl"><tbody>
      ${Object.entries(o.counts).map(([k, v]) => `<tr><th>${esc(k.replace(/_/g, ' '))}</th><td>${typeof v === 'object' ? esc(JSON.stringify(v)) : fmt(v)}</td></tr>`).join('')}
      <tr><th>online now</th><td>${fmt(o.stats.online)}</td></tr><tr><th>visits total</th><td>${fmt(o.stats.visits_total)}</td></tr><tr><th>page views total</th><td>${fmt(o.stats.page_views_total)}</td></tr>
    </tbody></table></div><h3 style="margin-top:14px">Last 14 days</h3><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Day</th><th>Page views</th><th>Visits</th><th>Unique visitors</th><th>Peak online</th></tr></thead><tbody>
      ${(o.recent_days || []).map(d => `<tr><td>${esc(d.day)}</td><td>${fmt(d.page_views)}</td><td>${fmt(d.visits)}</td><td>${fmt(d.unique_visitors)}</td><td>${fmt(d.peak_online)}</td></tr>`).join('') || '<tr><td colspan="5">No traffic recorded yet.</td></tr>'}</tbody></table></div>`;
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
    body().innerHTML = `<h2>Contests</h2>
      ${isAdmin ? `<form id="cf" class="actions" style="margin:10px 0"><select class="field" name="seat" style="width:auto">${SEATS.map(s => `<option>${s}</option>`).join('')}</select>
        <input class="field" name="area" placeholder="Area code: KE, 047, C274, W1403" style="width:220px" required>
        <input class="field" name="min" type="number" min="1" value="50" style="width:110px" title="Minimum ballots for an elimination">
        <button class="btn lime">Create contest</button></form>` : ''}
      ${list.map(c => `<div class="card" style="margin:10px 0"><div class="card-b">
        <p class="label">${esc(c.seat)} · ${esc(c.season)} · ${esc(c.status)}</p><h3>${esc(c.area)} <span class="dim small">${esc(c.area_code)}</span></h3>
        <p class="small dim">${c.aspirants} approved aspirants in the race · minimum ${c.min_ballots_to_eliminate} ballots to eliminate</p>
        ${isAdmin ? `<div class="actions" style="margin-top:8px">
          <select class="field" data-status="${c.id}" style="width:auto">${['draft', 'registration', 'active', 'completed', 'archived'].map(s => `<option ${s === c.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
          <input class="field" type="datetime-local" data-open="${c.id}" style="width:auto" title="Opens (your local time)">
          <input class="field" type="datetime-local" data-close="${c.id}" style="width:auto" title="Closes (your local time)">
          <button class="btn sm" data-newround="${c.id}">Create round</button></div>` : ''}
        <div class="tbl-wrap"><table class="tbl" style="margin-top:8px"><thead><tr><th>#</th><th>Status</th><th>Opens</th><th>Closes</th><th>Ballots</th><th>Outcome</th><th></th></tr></thead><tbody>
        ${(c.rounds || []).map(r => `<tr><td>${r.number}</td><td>${esc(r.status)}</td><td>${esc(new Date(r.opens_at).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' }))}</td><td>${esc(new Date(r.closes_at).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' }))}</td><td>${r.total_ballots ?? '–'}</td><td>${esc(r.outcome || '')}</td>
          <td>${isAdmin ? (r.status === 'draft' ? `<button class="btn sm" data-ropen="${r.id}">Open</button>` : r.status === 'open' ? `<button class="btn sm" data-rclose="${r.id}">Close & count</button>` : r.status === 'closed' ? `<button class="btn sm lime" data-rpub="${r.id}">Publish</button>` : '') : ''}</td></tr>`).join('') || '<tr><td colspan="7">No rounds yet.</td></tr>'}
        </tbody></table></div></div></div>`).join('') || '<p class="dim">No contests yet.</p>'}`;
    $('#cf')?.addEventListener('submit', async e => { e.preventDefault(); const f = new FormData(e.target);
      try { await call('kiti_admin_create_contest', { p_seat: f.get('seat'), p_area_code: f.get('area').trim(), p_min_ballots: +f.get('min') }); toast('Contest created (draft).'); views.contests(); } catch (err) { toast(err.message); } });
    $$('[data-status]').forEach(s => s.onchange = async () => { try { await call('kiti_admin_set_contest_status', { p_contest: s.dataset.status, p_status: s.value }); toast('Status saved.'); } catch (e) { toast(e.message); } });
    $$('[data-newround]').forEach(b => b.onclick = async () => {
      const id = b.dataset.newround; const o = $(`[data-open="${id}"]`).value, c = $(`[data-close="${id}"]`).value;
      if (!o || !c) { toast('Set opening and closing times.'); return; }
      try { await call('kiti_admin_create_round', { p_contest: id, p_opens_at: new Date(o).toISOString(), p_closes_at: new Date(c).toISOString() }); toast('Round created (draft).'); views.contests(); } catch (e) { toast(e.message); }
    });
    const act = (sel, fn, msg) => $$(sel).forEach(b => b.onclick = async () => { if (!confirm(msg)) return; try { const r = await call(fn, { p_round: b.dataset[Object.keys(b.dataset)[0]] }); toast(typeof r === 'string' ? r : 'Done.'); views.contests(); } catch (e) { toast(e.message); } });
    act('[data-ropen]', 'kiti_admin_open_round', 'Open this round for voting?');
    act('[data-rclose]', 'kiti_admin_close_round', 'Close and count this round? This cannot be undone.');
    act('[data-rpub]', 'kiti_admin_publish_round', 'Publish these results? Published results are locked.');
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
      actions: [['show', 'Show', 'lime'], ['hide', 'Hide', 'hot'], ['verify', 'Mark verified', ''], ['unverify', 'Unverify', 'ghost']],
      async run(action, ids) { const n = await call('kiti_admin_bulk_leaders', { p_ids: ids, p_action: action }); toast(`${n} updated.`); views.leaders(filter); }
    });
    const find = id => list.find(x => String(x.source_row) === id);
    $$('[data-photo]', body()).forEach(b => b.onclick = async () => {
      const l = find(b.dataset.photo); const file = await pickFile(); if (!file) return;
      const source = prompt('Where is this photo from? (official page URL, optional)', '') ?? '';
      try { b.disabled = true; toast('Uploading…'); await uploadMedia({ kind: 'leader', slug: l.slug, image_b64: await toWebpB64(file), source_url: source, credit: source ? `Photo: ${new URL(source).hostname}` : '' }); toast('Photo saved.'); views.leaders(filter); }
      catch (e) { toast(e.message); b.disabled = false; }
    });
    $$('[data-nophoto]', body()).forEach(b => b.onclick = async () => {
      if (!confirm('Remove this photo?')) return;
      try { await call('kiti_admin_remove_photo', { p_source_row: +b.dataset.nophoto }); toast('Photo removed.'); views.leaders(filter); } catch (e) { toast(e.message); }
    });
    $$('[data-edit]', body()).forEach(b => b.onclick = () => {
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
  async import() {
    const r = await call('kiti_admin_import_report');
    body().innerHTML = `<h2>Import report</h2><pre class="code">${esc(JSON.stringify(r, null, 2))}</pre>`;
  },
  async audit() {
    const list = await call('kiti_admin_audit', { p_limit: 200 });
    body().innerHTML = `<h2>Audit log</h2><div class="tbl-wrap"><table class="tbl"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th><th>Details</th></tr></thead><tbody>
      ${list.map(a => `<tr><td>${esc(new Date(a.created_at).toLocaleString('en-KE'))}</td><td>${esc(a.actor || 'system')}</td><td>${esc(a.action)}</td><td>${esc(a.target || '')}</td><td class="small"><code>${esc(JSON.stringify(a.details))}</code></td></tr>`).join('') || '<tr><td colspan="5">No events yet.</td></tr>'}</tbody></table></div>`;
  },
  async roles() {
    body().innerHTML = `<h2>Staff roles</h2><p class="small dim">The person must have signed in once. Roles: admin, moderator, data_editor.</p>
      <form id="rf" class="actions" style="margin-top:10px"><input class="field" name="email" type="email" placeholder="email" required style="width:260px"><select class="field" name="role" style="width:auto"><option>moderator</option><option>data_editor</option><option>admin</option></select>
      <button class="btn lime" name="op" value="grant">Grant</button><button class="btn hot" name="op" value="revoke">Revoke</button></form>`;
    $('#rf').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target);
      try { await call('kiti_admin_grant_role', { p_email: f.get('email'), p_role: f.get('role'), p_revoke: e.submitter.value === 'revoke' }); toast('Saved.'); } catch (err) { toast(err.message); } };
  }
};
const show = id => guard(() => views[id]());
boot().catch(e => { root.innerHTML = `<p class="dim">${esc(e.message)}</p>`; });
