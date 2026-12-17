import { initShell, $, $$, esc, fmt, rpc, supa, currentUser, toast, icon } from './common.js';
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
  const tabs = [['overview', 'Overview'], ['settings', 'Settings', 'admin'], ['aspirants', 'Aspirants', 'moderator'], ['contests', 'Contests & rounds', 'moderator'], ['leaders', 'Leaders', 'data_editor'], ['parties', 'Party logos', 'data_editor'], ['nominations', 'Nominations', 'moderator'], ['reports', 'Reports', 'moderator'], ['import', 'Import report', 'data_editor'], ['audit', 'Audit log', 'admin'], ['roles', 'Roles', 'admin']]
    .filter(t => !t[2] || can(t[2]) || (t[0] === 'reports' && can('data_editor')));
  root.innerHTML = `<p class="small dim">Signed in as ${esc(user.email)} · roles: ${roles.map(esc).join(', ')} · <button class="link" id="logout" type="button">Log out</button></p>
    <div class="admin-tabs" role="tablist">${tabs.map(([id, l], i) => `<button class="chip" role="tab" data-tab="${id}" aria-pressed="${i === 0}">${esc(l)}</button>`).join('')}</div>
    <div id="pane" class="card" style="margin-top:12px"><div class="card-b" id="paneBody"></div></div>`;
  $$('[data-tab]').forEach(b => b.onclick = () => { $$('[data-tab]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); show(b.dataset.tab); });
  $('#logout').onclick = async () => { await client.auth.signOut(); boot(); };
  show(tabs[0][0]);
}
const body = () => $('#paneBody');
const guard = async fn => { try { await fn(); } catch (e) { body().innerHTML = `<p class="dim">${esc(e.message)}</p>`; } };

const views = {
  async nominations() {
    const list = await call('kiti_admin_nominations', { p_status: null });
    const seatName = { president: 'President', governor: 'Governor', senator: 'Senator', woman_rep: 'Woman Rep', mp: 'MP', mca: 'MCA' };
    body().innerHTML = `<h2>Nominations</h2><p class="small dim">Public nominations of aspirants. Each one is also emailed to the site owner. Marking a nomination converted does not publish anyone: create and approve the aspirant separately once the person consents.</p>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Received</th><th>Nominee</th><th>Seat · area</th><th>Party</th><th>Nominated by</th><th>Status</th><th></th></tr></thead><tbody>
      ${list.map(n => `<tr><td>${esc(new Date(n.created_at).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' }))}</td>
        <td><strong>${esc(n.nominee_name)}</strong>${n.nominee_contact ? `<br><small>${esc(n.nominee_contact)}</small>` : ''}${n.reason ? `<br><small class="dim">${esc(n.reason)}</small>` : ''}</td>
        <td>${esc(seatName[n.seat] || n.seat)} · ${esc(n.area || n.area_code)}</td><td>${esc(n.party || '—')}</td>
        <td>${esc(n.nominator_name)}<br><small><a href="mailto:${esc(n.nominator_email)}">${esc(n.nominator_email)}</a>${n.nominator_phone ? ' · ' + esc(n.nominator_phone) : ''}</small></td>
        <td>${esc(n.status)}${n.notified_at ? '<br><small class="dim">emailed</small>' : ''}</td>
        <td style="white-space:nowrap">${['contacted', 'converted', 'rejected'].map(st => `<button class="btn ghost sm" data-nom="${n.id}" data-st="${st}">${st}</button>`).join(' ')}</td></tr>`).join('') || '<tr><td colspan="7">No nominations yet.</td></tr>'}
      </tbody></table></div>`;
    $$('[data-nom]').forEach(b => b.onclick = () => guard(async () => { await call('kiti_admin_set_nomination', { p_id: +b.dataset.nom, p_status: b.dataset.st }); toast('Saved'); views.nominations(); }));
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
        <label>Daily reveal time (HH:MM, Africa/Nairobi)<input class="field" name="daily_reveal_time" value="${esc(s.daily_reveal_time)}" pattern="[0-2][0-9]:[0-5][0-9]"></label>
        <label class="check"><input type="checkbox" name="paused" ${s.results_publication_paused?.paused ? 'checked' : ''}> Pause results publication (legal blackout)</label>
        <label>Pause reason (shown publicly)<input class="field" name="reason" value="${esc(s.results_publication_paused?.reason || '')}"></label>
        <label>Season label<input class="field" name="season" value="${esc(s.season)}"></label>
        <button class="btn lime">Save settings</button></form>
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
  async aspirants() {
    const [pending, active, parties, A] = await Promise.all([call('kiti_admin_aspirants', { p_status: 'pending' }), call('kiti_admin_aspirants', { p_status: 'approved' }),
      rpc('kiti_parties'), fetch('/data/areas.json').then(r => r.json())]);
    const areaOpts = seat => seat === 'president' ? [['KE', 'Kenya (national)']]
      : ['governor', 'senator', 'woman_rep'].includes(seat) ? A.counties.map(([c, n]) => [c, n + ' County'])
      : seat === 'mp' ? A.constituencies.map(([c, n]) => ['C' + c, n]) : A.wards.map(([c, n, k]) => ['W' + c, `${n} (${(A.constituencies.find(x => x[0] === k) || [])[1] || ''})`]);
    body().innerHTML = `<h2>List an aspirant</h2>
      <p class="small dim">Adds the person straight into the contest and its open round. Each contest holds up to 5 aspirants. Make sure the person has agreed to be listed. To use an existing leader's photo, give their leader page slug (for example <code>edwin-watenya-sifuna</code>).</p>
      <form id="laf" style="display:grid;gap:8px;max-width:560px;margin:10px 0 18px">
        <label class="small">Seat <select class="field" name="seat">${['president', 'governor', 'senator', 'woman_rep', 'mp', 'mca'].map(x => `<option>${x}</option>`).join('')}</select></label>
        <label class="small">Area <input class="field" name="area" list="laAreas" placeholder="Start typing" required><datalist id="laAreas"></datalist></label>
        <label class="small">Name <input class="field" name="name" required maxlength="70"></label>
        <label class="small">Party <select class="field" name="party"><option value="">Independent</option>${parties.full.map(p => `<option value="${esc(p.certificate)}">${esc(p.abbreviation)} · ${esc(p.name)}</option>`).join('')}</select></label>
        <label class="small">Leader slug (optional, for the photo) <input class="field" name="leader"></label>
        <label class="small">Short bio (optional) <textarea class="field" name="bio" rows="2" maxlength="1200"></textarea></label>
        <div><button class="btn lime">List aspirant</button></div>
      </form>
      <h2>Active aspirants (${active.filter(a => !a.eliminated_in_round).length})</h2>
      ${active.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Name</th><th>Contest</th><th>Party</th><th>How listed</th><th></th></tr></thead><tbody>${active.map(a => `<tr><td><strong>${esc(a.name)}</strong></td><td>${esc(a.contest.seat)} · ${esc(a.contest.area)}</td><td>${esc(a.party)}</td><td class="small">${esc(a.verification)}</td>
        <td><button class="btn sm hot" data-withdraw="${a.id}">Withdraw</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="dim">None yet.</p>'}
      <h2 style="margin-top:18px">Pending self-registrations (${pending.length})</h2>${pending.length ? pending.map(a => `<div class="person" style="align-items:flex-start"><div class="who"><strong>${esc(a.name)}</strong>
      <small>${esc(a.party)} · ${esc(a.contest.seat)} · ${esc(a.contest.area)} · ${esc(new Date(a.created_at).toLocaleString('en-KE'))}</small>
      <p class="small" style="margin-top:6px">${esc(a.manifesto)}</p>${a.bio ? `<p class="small dim">${esc(a.bio)}</p>` : ''}</div>
      <div class="actions"><button class="btn sm lime" data-a="approved" data-id="${a.id}">Approve</button><button class="btn sm" data-a="verified" data-id="${a.id}">Approve + verified</button><button class="btn sm hot" data-a="rejected" data-id="${a.id}">Reject</button></div></div>`).join('') : '<p class="dim">Nothing waiting.</p>'}`;
    const f = $('#laf'); let opts = [];
    const fillAreas = () => { opts = areaOpts(f.seat.value); $('#laAreas').innerHTML = opts.map(([c, n]) => `<option value="${esc(n)}">`).join(''); f.area.value = f.seat.value === 'president' ? opts[0][1] : ''; };
    f.seat.onchange = fillAreas; fillAreas();
    f.onsubmit = async e => {
      e.preventDefault();
      const hit = opts.find(([, n]) => n === f.area.value); if (!hit) { toast('Pick an area from the list.'); return; }
      try {
        await call('kiti_admin_list_aspirant', { p_seat: f.seat.value, p_area: hit[0], p_name: f.name.value, p_party_certificate: f.party.value || null, p_leader_slug: f.leader.value.trim() || null, p_bio: f.bio.value || null });
        toast('Aspirant listed. Voting opens for them within 2 minutes.'); views.aspirants();
      } catch (err) { toast(err.message); }
    };
    $$('[data-withdraw]', body()).forEach(b => b.onclick = async () => {
      if (!confirm('Withdraw this aspirant from the contest? Their votes so far stay in the audit record.')) return;
      try { await call('kiti_admin_withdraw_aspirant', { p_id: b.dataset.withdraw }); toast('Withdrawn.'); views.aspirants(); } catch (err) { toast(err.message); }
    });
    $$('[data-a]', body()).forEach(b => b.onclick = async () => {
      const verified = b.dataset.a === 'verified'; const decision = verified ? 'approved' : b.dataset.a;
      const note = prompt('Note for the audit log (optional)') ?? null;
      try { await call('kiti_admin_review_aspirant', { p_id: b.dataset.id, p_decision: decision, p_verified: verified, p_note: note }); toast('Saved.'); views.aspirants(); } catch (err) { toast(err.message); }
    });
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
  async leaders(filter = 'nophoto') {
    const [list, parties] = await Promise.all([call('kiti_admin_leaders', { p_filter: filter }), rpc('kiti_parties')]);
    const opts = parties.full.map(p => `<option value="${esc(p.certificate)}">${esc(p.abbreviation)} · ${esc(p.name)}</option>`).join('');
    body().innerHTML = `<h2>Leaders</h2><div class="tabs">${[['nophoto', 'public, no photo'], ['review', 'review'], ['unclassified', 'unclassified'], ['public', 'public'], ['all', 'all']].map(([f, l]) => `<button class="chip" data-f="${f}" aria-pressed="${f === filter}">${l}</button>`).join('')}</div>
      <p class="small dim" style="margin:8px 0">${list.length} records. Edits are audited. Use an official portrait (parliament.go.ke, a county government or State House) and note its source. Verify party membership against orpp.or.ke before changing it.</p>
      <input class="field" id="lfind" placeholder="Filter by name, county or constituency" style="max-width:360px;margin-bottom:8px">
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Photo</th><th>Name</th><th>Office · area</th><th>Party</th><th>Class</th><th></th></tr></thead><tbody id="lrows"></tbody></table></div>`;
    const rowHtml = l => `<tr data-q="${esc((l.display_name + ' ' + (l.county || '') + ' ' + (l.constituency || '')).toLowerCase())}">
      <td>${l.photo ? `<img src="${esc(l.photo)}" alt="" width="44" height="44" style="border-radius:50%;object-fit:cover">` : '<span class="dim small">none</span>'}</td>
      <td><strong>${esc(l.display_name)}</strong><br><small class="dim">row ${l.source_row} · ${esc(l.source_name)}</small>${l.review_notes ? `<br><small>${esc(l.review_notes)}</small>` : ''}</td>
      <td>${esc(l.office || '')}<br><small>${esc(l.constituency || '')} ${esc(l.county || '')}</small></td>
      <td style="white-space:nowrap">${l.party_logo ? `<img class="plogo" src="${esc(l.party_logo)}" alt=""> ` : ''}${esc(l.party_label || l.party || '—')}</td>
      <td class="small">${esc(l.record_class)}${l.is_public ? ' · public' : ''}</td>
      <td style="white-space:nowrap"><button class="btn sm" data-photo="${l.source_row}">${icon('user-round', 'sm')}Photo</button>
        ${l.photo ? `<button class="btn sm ghost" data-nophoto="${l.source_row}">Remove</button>` : ''}
        <button class="btn sm ghost" data-party="${l.source_row}">Party</button>
        <button class="btn sm ghost" data-edit="${l.source_row}">Details</button></td></tr>`;
    $('#lrows').innerHTML = list.slice(0, 500).map(rowHtml).join('') || '<tr><td colspan="6">Nothing here.</td></tr>';
    $('#lfind').oninput = e => { const q = e.target.value.toLowerCase(); $$('#lrows tr').forEach(tr => tr.hidden = q && !tr.dataset.q?.includes(q)); };
    const find = id => list.find(x => String(x.source_row) === id);
    $$('[data-f]', body()).forEach(b => b.onclick = () => guard(() => views.leaders(b.dataset.f)));
    $$('[data-photo]', body()).forEach(b => b.onclick = async () => {
      const l = find(b.dataset.photo); const file = await pickFile(); if (!file) return;
      const source = prompt('Where is this photo from? (official page URL)', '') ?? '';
      try { b.disabled = true; toast('Uploading…'); await uploadMedia({ kind: 'leader', slug: l.slug, image_b64: await toWebpB64(file), source_url: source, credit: source ? `Photo: ${new URL(source).hostname}` : '' }); toast('Photo saved.'); views.leaders(filter); }
      catch (e) { toast(e.message); b.disabled = false; }
    });
    $$('[data-nophoto]', body()).forEach(b => b.onclick = async () => {
      if (!confirm('Remove this photo from the public record?')) return;
      try { await call('kiti_admin_remove_photo', { p_source_row: +b.dataset.nophoto }); toast('Photo removed.'); views.leaders(filter); } catch (e) { toast(e.message); }
    });
    $$('[data-party]', body()).forEach(b => b.onclick = () => {
      const l = find(b.dataset.party);
      const box = document.createElement('div'); box.className = 'card'; box.style.cssText = 'padding:12px;margin:8px 0';
      box.innerHTML = `<label class="small">Party for ${esc(l.display_name)}<br><select class="field" id="psel"><option value="">Independent / not recorded</option>${opts}</select></label> <button class="btn sm lime" id="psave">Save</button> <button class="btn sm ghost" id="pcancel">Cancel</button>`;
      b.closest('tr').after(Object.assign(document.createElement('tr'), { innerHTML: '<td colspan="6"></td>' })); b.closest('tr').nextSibling.firstChild.append(box);
      $('#psel').value = l.party_certificate || '';
      $('#pcancel').onclick = () => box.closest('tr').remove();
      $('#psave').onclick = async () => {
        const cert = $('#psel').value; const p = parties.full.find(x => x.certificate === cert);
        try { await call('kiti_admin_update_leader', { p_source_row: l.source_row, p_patch: { party_certificate: cert || null, party_label: p ? p.abbreviation : 'Independent' } }); toast('Party saved.'); views.leaders(filter); } catch (e) { toast(e.message); }
      };
    });
    $$('[data-edit]', body()).forEach(b => b.onclick = async () => {
      const l = find(b.dataset.edit);
      const record_class = prompt('record_class (current_officeholder, former_officeholder, historical_record, appointed_official, unclassified)', l.record_class); if (record_class === null) return;
      const is_public = confirm('Show this record publicly? OK = yes, Cancel = no');
      const source_url = prompt('Official source URL (optional)', l.source_url || '') ?? '';
      const review_notes = prompt('Review notes (empty clears the under-review flag)', l.review_notes || '') ?? l.review_notes;
      const verified = confirm('Mark as verified against the official source? OK = yes');
      try { await call('kiti_admin_update_leader', { p_source_row: l.source_row, p_patch: { record_class, is_public, source_url: source_url || null, review_notes, verified } }); toast('Saved.'); views.leaders(filter); } catch (e) { toast(e.message); }
    });
  },
  async parties() {
    const parties = await rpc('kiti_parties');
    body().innerHTML = `<h2>Party logos</h2><p class="small dim">Replace a party symbol with the official one from the Registrar's register or the party itself. Changes are audited and appear on the site after the next build.</p>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Logo</th><th>Party</th><th></th></tr></thead><tbody>
      ${parties.full.map(p => `<tr><td>${p.logo ? `<img src="${esc(p.logo)}" alt="" width="40" height="40" style="object-fit:contain;background:#fff;border-radius:6px">` : '<span class="dim small">none</span>'}</td>
        <td><strong>${esc(p.abbreviation)}</strong> · ${esc(p.name)}<br><small class="dim">${esc(p.certificate)}</small></td>
        <td><button class="btn sm" data-logo="${esc(p.slug)}">Upload logo</button></td></tr>`).join('')}</tbody></table></div>`;
    $$('[data-logo]', body()).forEach(b => b.onclick = async () => {
      const file = await pickFile(); if (!file) return;
      try { b.disabled = true; toast('Uploading…'); await uploadMedia({ kind: 'party', slug: b.dataset.logo, image_b64: await toWebpB64(file, 256, false) }); toast('Logo saved.'); views.parties(); }
      catch (e) { toast(e.message); b.disabled = false; }
    });
  },
  async reports(status = 'open') {
    const list = await call('kiti_admin_reports', { p_status: status });
    body().innerHTML = `<h2>Reports</h2><div class="tabs">${['open', 'reviewing', 'resolved', 'rejected'].map(s => `<button class="chip" data-s="${s}" aria-pressed="${s === status}">${s}</button>`).join('')}</div>
      ${list.map(r => `<div class="person" style="align-items:flex-start"><div class="who"><strong>#${r.id} · ${esc(r.kind)} · ${esc(r.target_type)}: ${esc(r.target_ref)}</strong>
        <small>${esc(new Date(r.created_at).toLocaleString('en-KE'))}${r.contact ? ' · contact: ' + esc(r.contact) : ''}</small><p class="small" style="margin-top:6px;white-space:pre-wrap">${esc(r.message)}</p>${r.resolution ? `<p class="small dim">Resolution: ${esc(r.resolution)}</p>` : ''}</div>
        <div class="actions">${['reviewing', 'resolved', 'rejected'].map(s => `<button class="btn sm" data-r="${r.id}" data-st="${s}">${s}</button>`).join('')}</div></div>`).join('') || '<p class="dim" style="margin-top:10px">Nothing here.</p>'}`;
    $$('[data-s]', body()).forEach(b => b.onclick = () => guard(() => views.reports(b.dataset.s)));
    $$('[data-r]', body()).forEach(b => b.onclick = async () => { const res = prompt('Resolution note') ?? ''; try { await call('kiti_admin_resolve_report', { p_id: +b.dataset.r, p_status: b.dataset.st, p_resolution: res }); toast('Saved.'); views.reports(status); } catch (e) { toast(e.message); } });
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
