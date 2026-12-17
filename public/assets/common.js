import { CONFIG } from './config.js';
import { icon } from './icons.js';
import { t, applyI18n, getLang, setLang } from './i18n.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const initials = n => String(n || '?').replace(/[^A-Za-z' ]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
export const fmt = n => Number(n || 0).toLocaleString('en-KE');

// ---------------------------------------------------------------- storage helpers
const store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  sget(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
  sset(k, v) { try { sessionStorage.setItem(k, v); } catch {} }
};
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
  const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));

// ---------------------------------------------------------------- API
let sb = null, sbLoading = null;
export async function supa() {
  if (sb) return sb;
  if (!sbLoading) sbLoading = import(CONFIG.SUPABASE_JS).then(m => {
    sb = m.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } });
    return sb;
  });
  return sbLoading;
}
const hasSessionHint = () => { try { return Object.keys(localStorage).some(k => k.startsWith('sb-') && k.endsWith('-auth-token')); } catch { return false; } };

export async function rpc(name, args = {}, { auth = false } = {}) {
  if (auth || hasSessionHint()) {
    const client = await supa();
    const { data, error } = await client.rpc(name, args);
    if (error) throw new Error(error.message);
    return data;
  }
  const r = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: CONFIG.SUPABASE_KEY, Authorization: `Bearer ${CONFIG.SUPABASE_KEY}` },
    body: JSON.stringify(args)
  });
  if (!r.ok) { let m = 'Request failed'; try { m = (await r.json()).message || m; } catch {} throw new Error(m); }
  return r.json();
}
const cache = new Map();
export const PERSON_ICON = '<svg class="ph-icon" viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="37" r="17"/><path d="M15 92c2-20 16-32 33-32s31 12 33 32z"/></svg>';
export function uncache(prefix) { for (const k of [...cache.keys()]) if (k.startsWith(prefix)) cache.delete(k); }
export function cached(key, fn, ttl = 60000) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < ttl) return hit.p;
  const p = fn().catch(e => { cache.delete(key); throw e; });
  cache.set(key, { t: Date.now(), p });
  return p;
}

let settingsP = null;
export function settings() {
  if (!settingsP) settingsP = rpc('kiti_settings').then(s => s.settings || {}).catch(() => ({ daily_reveal_time: CONFIG.REVEAL_FALLBACK, public_voting_enabled: false }));
  return settingsP;
}

// ---------------------------------------------------------------- auth
export async function currentUser() {
  if (!hasSessionHint()) return null;
  const client = await supa();
  const { data } = await client.auth.getSession();
  return data.session?.user || null;
}

// ---------------------------------------------------------------- UI: toast and sheets
let toastTimer;
export function toast(msg) {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.textContent = msg; el.hidden = false; clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3800);
}
export function sheet(html, { onOpen } = {}) {
  const d = document.createElement('dialog');
  d.innerHTML = `<div class="sheet" role="document">${html}</div>`;
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  d.addEventListener('close', () => d.remove());
  d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => d.close()));
  document.body.append(d);
  if (typeof d.showModal === 'function') d.showModal();
  else {
    const previous = document.activeElement;
    const escape = e => { if (e.key === 'Escape') d.close(); };
    d.close = () => {
      document.removeEventListener('keydown', escape);
      d.remove();
      previous?.focus();
    };
    d.classList.add('basic-dialog');
    d.setAttribute('role', 'dialog');
    d.setAttribute('open', '');
    d.tabIndex = -1;
    d.focus();
    document.addEventListener('keydown', escape);
  }
  onOpen?.(d);
  return d;
}

// ---------------------------------------------------------------- theme and language
export function initTheme() {
  const btn = $('#themeBtn');
  const apply = th => {
    document.documentElement.dataset.theme = th;
    if (btn) { btn.innerHTML = icon(th === 'light' ? 'moon' : 'sun'); btn.setAttribute('aria-label', t('theme')); }
    const m = $('meta[name="theme-color"]'); if (m) m.content = th === 'light' ? '#f3eee3' : '#0e0c13';
  };
  apply(document.documentElement.dataset.theme || 'light');
  btn?.addEventListener('click', () => {
    const th = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    store.set('kiti-theme', th); apply(th);
  });
}
export function initLang(onChange) {
  const btn = $('#langBtn');
  const paint = () => { if (btn) { btn.textContent = t('langCode'); btn.setAttribute('aria-label', t('lang')); } };
  applyI18n(); paint();
  btn?.addEventListener('click', () => { setLang(getLang() === 'sw' ? 'en' : 'sw'); paint(); onChange?.(); });
}

// ---------------------------------------------------------------- live statistics (server-backed)
export function initStats() {
  const onlineEl = $('#statOnline'), visitsEl = $('#statVisits');
  if (!onlineEl && !visitsEl) return;
  let session = store.sget('kiti-session');
  if (!session) { session = uuid(); store.sset('kiti-session', session); }
  let visitor = store.get('kiti-visitor');
  if (!visitor) { visitor = uuid(); store.set('kiti-visitor', visitor); }
  let timer = null, first = true;
  const paint = s => {
    if (onlineEl) onlineEl.textContent = fmt(s.online);
    if (visitsEl) visitsEl.textContent = fmt(s.visits_total);
    const today = $('#statToday'); if (today) today.textContent = fmt(s.visits_today);
  };
  const beat = async () => {
    try { paint(await rpc('kiti_heartbeat', { p_session: session, p_visitor: visitor, p_page_view: first })); first = false; }
    catch { /* keep last numbers; never invent them */ }
  };
  const start = () => { if (!timer) { beat(); timer = setInterval(beat, 30000); } };
  const stop = () => { clearInterval(timer); timer = null; };
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());
  window.addEventListener('pagehide', () => {
    try {
      fetch(`${CONFIG.SUPABASE_URL}/rest/v1/rpc/kiti_leave`, { method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json', apikey: CONFIG.SUPABASE_KEY, Authorization: `Bearer ${CONFIG.SUPABASE_KEY}` },
        body: JSON.stringify({ p_session: visitor }) });
    } catch {}
  });
  if (!document.hidden) start();
  return { session };
}
export const sessionId = () => store.sget('kiti-session');

// ---------------------------------------------------------------- shared sheets
export async function openSupport() {
  const sp = (await settings()).support;
  const payUrl = sp?.enabled ? safeUrl(sp.paystack_url || '') : '';
  const pay = payUrl ? `<p><a class="btn lime" href="${esc(payUrl)}" target="_blank" rel="noopener">${icon('hand-heart', 'sm')}${esc(sp.label || 'Donate with Paystack')} ↗</a></p>
    <p class="small dim">Card, M-Pesa and bank payments are handled securely by Paystack. KITI never sees your card details.</p>` : '';
  const m = CONFIG.MPESA;
  const mpesa = m && m.number
    ? `<p><b>M-Pesa ${m.type === 'paybill' ? 'Paybill' : 'Till'}:</b> ${esc(m.number)}${m.account ? ` · Account: ${esc(m.account)}` : ''}${m.name ? ` · ${esc(m.name)}` : ''}</p>`
    : (payUrl ? '' : `<p class="dim small">Donations will open here soon.</p>`);
  sheet(`
    <p class="label">${icon('hand-heart', 'sm')} keep kiti free</p>
    <h3>${esc(t('support'))}</h3>
    <p>KITI.CO.KE is free to use. There are no subscriptions, paid votes, paid rankings or paid verification, and there never will be.</p>
    <p>Voluntary donations and clearly labelled, nonpolitical sponsorships help pay for hosting. Money never affects how contests, aspirants or results are treated.</p>
    ${pay}${mpesa}
    <p class="small dim">Sponsorship enquiries: use <a href="/contact/">the contact form</a>.</p>
    <div class="row"><button class="btn" data-close>${esc(t('close'))}</button></div>`);
}

export function openReport({ targetType = 'site', targetRef = location.pathname, title = '' } = {}) {
  sheet(`
    <p class="label">${icon('flag', 'sm')} corrections and reports</p>
    <h3>${esc(t('report'))}</h3>
    <p>${title ? `About: <b>${esc(title)}</b>. ` : ''}Tell us what is wrong and, if you can, link to an official source. We review every message.</p>
    <form id="reportForm" class="grid" style="display:grid;gap:10px">
      <label>Type
        <select name="kind"><option value="correction">Correction</option><option value="report">Report content</option><option value="takedown">Removal request</option><option value="other">Other message</option></select>
      </label>
      <label>Message
        <textarea name="message" rows="4" minlength="5" maxlength="2000" required></textarea>
      </label>
      <label>Contact (optional, only if you want a reply)
        <input name="contact" maxlength="200" autocomplete="email">
      </label>
      <p class="small dim">Do not include ID numbers or anyone's private information. See the <a href="/privacy/">privacy policy</a>.</p>
      <div class="row"><button type="button" class="btn ghost" data-close>${esc(t('cancel'))}</button><button class="btn lime">${esc(t('send'))}</button></div>
    </form>`, {
    onOpen(d) {
      d.querySelector('#reportForm').addEventListener('submit', async e => {
        e.preventDefault();
        const f = new FormData(e.target); const btn = e.submitter; btn.disabled = true;
        try {
          await rpc('kiti_submit_report', { p_kind: f.get('kind'), p_target_type: targetType, p_target_ref: targetRef,
            p_message: f.get('message'), p_contact: f.get('contact') || null, p_session: sessionId() });
          d.close(); toast('Thank you. Your message was received.');
        } catch (err) { toast(err.message); btn.disabled = false; }
      });
    }
  });
}

const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
export async function renderPromo() {
  const s = await settings();
  const tb = s.top_bar, bar = $('#topBar');
  if (bar && tb?.enabled && (tb.text || tb.copy || tb.link)) {
    const link = safeUrl(tb.link || '');
    bar.innerHTML = `<div class="topstrip-in">${tb.label ? `<b>${esc(tb.label)}</b>` : ''}${tb.text ? `<span>${esc(tb.text)}</span>` : ''}
      ${tb.copy ? `<code>${esc(tb.copy)}</code><button type="button" class="ts-btn" id="tsCopy">copy</button>` : ''}
      ${link ? `<a class="ts-btn" href="${esc(link)}" target="_blank" rel="noopener sponsored">${esc(tb.link_label || 'open')} ↗</a>` : ''}</div>`;
    bar.hidden = false;
    $('#tsCopy')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(tb.copy); toast('Copied'); } catch { toast(tb.copy); } });
  }
  const sp = s.sponsor, slot = $('#sponsorSlot');
  const wanted = location.pathname === '/' || /^\/(counties|constituencies|wards)\/[^/]+\/$/.test(location.pathname);
  if (slot && wanted && sp?.enabled && sp.image) {
    const img = safeUrl(sp.image), link = safeUrl(sp.link || '');
    if (img) {
      slot.innerHTML = `<span class="sp-label">Sponsored</span>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener sponsored">` : ''}<img src="${esc(img)}" alt="${esc(sp.alt || 'Sponsor')}" loading="lazy">${link ? '</a>' : ''}`;
      slot.hidden = false;
      const seats = $('#seats'), races = $('#areaRaces');
      if (location.pathname === '/' && seats) seats.after(slot); else if (races) races.after(slot);
    }
  }
}

// Small, safe text format for admin-edited pages: ## headings, - lists, **bold**, [text](url), blank line = paragraph.
export function renderText(src) {
  const inline = t => esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/|mailto:)[^)\s]+)\)/g, (m, a, u) => `<a href="${u}"${/^https?:/.test(u) ? ' target="_blank" rel="noopener"' : ''}>${a}</a>`);
  return String(src || '').replace(/\r/g, '').split(/\n{2,}/).map(block => {
    const lines = block.split('\n').filter(l => l.trim());
    if (!lines.length) return '';
    if (/^#{2,3}\s/.test(lines[0]) && lines.length === 1) return `<h2>${inline(lines[0].replace(/^#{2,3}\s+/, ''))}</h2>`;
    if (lines.every(l => /^\s*[-*]\s+/.test(l))) return `<ul>${lines.map(l => `<li>${inline(l.replace(/^\s*[-*]\s+/, ''))}</li>`).join('')}</ul>`;
    return lines.map(l => /^#{2,3}\s/.test(l) ? `<h2>${inline(l.replace(/^#{2,3}\s+/, ''))}</h2>` : `<p>${inline(l)}</p>`).join('');
  }).join('\n');
}

export function openMenu() {
  const L = document.documentElement.lang === 'sw';
  sheet(`<p class="label">${icon('menu', 'sm')} menu</p>
    <nav class="menu-grid" aria-label="All pages">
      <a href="/">${icon('home')}<span>${esc(t('tabVote'))}</span></a>
      <a href="/results/">${icon('trophy')}<span>${esc(t('tabResults'))}</span></a>
      <a href="/leaders/">${icon('users')}<span>${esc(t('tabLeaders'))}</span></a>
      <a href="/parties/">${icon('flag')}<span>Parties</span></a>
      <a href="/counties/">${icon('map')}<span>Counties</span></a>
      <a href="/contests/president/">${icon('landmark')}<span>Simulator</span></a>
      <button type="button" data-m="nominate">${icon('user-plus')}<span>${esc(t('join'))}</span></button>
      <button type="button" data-m="support">${icon('hand-heart')}<span>${esc(t('support'))}</span></button>
      <a href="/contact/">${icon('external-link')}<span>Contact us</span></a>
      <a href="/methodology/">${icon('info')}<span>How it works</span></a>
      <button type="button" data-m="lang">${icon('languages')}<span>${L ? 'English' : 'Kiswahili'}</span></button>
      <button type="button" data-m="theme">${icon('moon')}<span>Light / dark</span></button>
    </nav>
    <div class="row"><button class="btn ghost" data-close>${esc(t('close'))}</button></div>`, {
    onOpen(d) {
      d.querySelector('[data-m="nominate"]').onclick = () => { d.close(); document.getElementById('joinBtn')?.click(); };
      d.querySelector('[data-m="support"]').onclick = () => { d.close(); openSupport(); };
      d.querySelector('[data-m="lang"]').onclick = () => { d.close(); document.getElementById('langBtn')?.click(); };
      d.querySelector('[data-m="theme"]').onclick = () => { d.close(); document.getElementById('themeBtn')?.click(); };
    }
  });
}

// Staff only: email + password sign-in lives on /admin/. Public pages need no account.
export async function openSignIn() { location.href = '/admin/'; }
// ---------------------------------------------------------------- nominate an aspirant (emailed to the site owner)
const SEATS_L = [['president', 'President', 'country'], ['governor', 'Governor', 'county'], ['senator', 'Senator', 'county'], ['woman_rep', 'Woman Representative', 'county'], ['mp', 'Member of Parliament', 'constituency'], ['mca', 'Member of County Assembly', 'ward']];
let areasP = null;
const areaIndex = () => areasP || (areasP = fetch('/data/areas.json').then(r => r.json()));
export async function openNominate({ seat = 'governor', area = null } = {}) {
  const A = await areaIndex();
  const parties = (await cached('parties', () => rpc('kiti_parties'), 3600e3).catch(() => null)) || { full: [] };
  const cOf = code => code?.startsWith('W') ? A.constituencies.find(c => c[0] === (A.wards.find(w => 'W' + w[0] === code) || [])[2])?.[2] : code?.startsWith('C') ? A.constituencies.find(c => 'C' + c[0] === code)?.[2] : code && code !== 'KE' ? code : '';
  const kOf = code => code?.startsWith('W') ? 'C' + (A.wards.find(w => 'W' + w[0] === code) || [])[2] : code?.startsWith('C') ? code : '';
  const init = { county: cOf(area) || '', const: kOf(area) || '', ward: area?.startsWith('W') ? area : '' };
  const opt = (v, l, sel) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(l)}</option>`;
  sheet(`
    <p class="label">${icon('user-plus', 'sm')} nominate an aspirant</p>
    <h3>${esc(t('join'))}</h3>
    <p>Suggest someone you think should be in a KITI contest. Our team reviews every nomination and contacts the person before any profile is published. Nominating is free.</p>
    <form id="nomForm" style="display:grid;gap:10px">
      <label>Aspirant's full name <input name="nominee_name" required minlength="2" maxlength="100" autocomplete="off"></label>
      <label>Seat <select name="seat" id="nomSeat">${SEATS_L.map(([v, l]) => opt(v, l, v === seat)).join('')}</select></label>
      <label id="nomCountyL">County <select name="county" id="nomCounty"><option value="">Choose a county</option>${A.counties.slice().sort((a, b) => a[1].localeCompare(b[1])).map(([c, n]) => opt(c, n, c === init.county)).join('')}</select></label>
      <label id="nomConstL">Constituency <select name="constituency" id="nomConst"></select></label>
      <label id="nomWardL">Ward <select name="ward" id="nomWard"></select></label>
      <label>Party <select name="party"><option value="">Independent / not sure</option>${parties.full.map(p => opt(p.abbreviation, `${p.name} (${p.abbreviation})`)).join('')}</select></label>
      <label>Why should they be considered? (optional) <textarea name="reason" rows="3" maxlength="1500"></textarea></label>
      <label>Aspirant's phone or email, if you have it (optional) <input name="nominee_contact" maxlength="200"></label>
      <hr style="border:0;border-top:var(--b) solid var(--line);width:100%">
      <label>Your name <input name="nominator_name" required minlength="2" maxlength="100" autocomplete="name"></label>
      <label class="check"><input type="checkbox" required> The information is accurate to my knowledge, and I agree that KITI may contact the person I nominate about this nomination (<a href="/privacy/" target="_blank">privacy policy</a>).</label>
      <div class="row"><button type="button" class="btn ghost" data-close>${esc(t('cancel'))}</button><button class="btn lime">Send nomination</button></div>
    </form>`, {
    onOpen(d) {
      const seatEl = d.querySelector('#nomSeat'), cEl = d.querySelector('#nomCounty'), kEl = d.querySelector('#nomConst'), wEl = d.querySelector('#nomWard');
      const fillK = () => { kEl.innerHTML = '<option value="">Choose a constituency</option>' + A.constituencies.filter(c => c[2] === cEl.value).sort((a, b) => a[1].localeCompare(b[1])).map(([c, n]) => opt('C' + c, n, 'C' + c === init.const)).join(''); };
      const fillW = () => { wEl.innerHTML = '<option value="">Choose a ward</option>' + A.wards.filter(w => 'C' + w[2] === kEl.value).sort((a, b) => a[1].localeCompare(b[1])).map(([c, n]) => opt('W' + c, n, 'W' + c === init.ward)).join(''); };
      const sync = () => {
        const lvl = SEATS_L.find(x => x[0] === seatEl.value)[2];
        d.querySelector('#nomCountyL').hidden = lvl === 'country';
        d.querySelector('#nomConstL').hidden = !['constituency', 'ward'].includes(lvl);
        d.querySelector('#nomWardL').hidden = lvl !== 'ward';
        cEl.required = lvl !== 'country'; kEl.required = ['constituency', 'ward'].includes(lvl); wEl.required = lvl === 'ward';
      };
      cEl.onchange = () => { init.const = ''; fillK(); fillW(); }; kEl.onchange = () => { init.ward = ''; fillW(); }; seatEl.onchange = sync;
      fillK(); fillW(); sync();
      d.querySelector('#nomForm').addEventListener('submit', async e => {
        e.preventDefault(); const f = new FormData(e.target); const btn = e.submitter; btn.disabled = true;
        const lvl = SEATS_L.find(x => x[0] === f.get('seat'))[2];
        const area_code = lvl === 'country' ? 'KE' : lvl === 'county' ? f.get('county') : lvl === 'constituency' ? f.get('constituency') : f.get('ward');
        const payload = { nominee_name: f.get('nominee_name'), seat: f.get('seat'), area_code, party: f.get('party'), reason: f.get('reason'),
          nominee_contact: f.get('nominee_contact'), nominator_name: f.get('nominator_name') };
        try {
          const r = await rpc('kiti_submit_nomination', { p: payload, p_session: sessionId() });
          fetch(`${CONFIG.SUPABASE_URL}/functions/v1/notify-nomination`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CONFIG.SUPABASE_KEY }, body: JSON.stringify({ id: r.id }), keepalive: true }).catch(() => {});
          d.querySelector('.sheet').innerHTML = `<h3>Thank you</h3><p>Your nomination of <b>${esc(payload.nominee_name)}</b> was received. Our team will review it.</p><div class="row"><button class="btn lime" data-close>${esc(t('close'))}</button></div>`;
          d.querySelector('[data-close]').addEventListener('click', () => d.close());
        } catch (err) { toast(err.message); btn.disabled = false; }
      });
    }
  });
}

export function initShell({ onLang } = {}) {
  initTheme();
  initLang(onLang);
  initStats();
  $('#supportBtn')?.addEventListener('click', openSupport);
  $('#supportBtnFoot')?.addEventListener('click', openSupport);
  $('#tabMore')?.addEventListener('click', openMenu);
  renderPromo();
  $('#tabNominate')?.addEventListener('click', () => $('#joinBtn')?.click());
  if (!document.body.dataset.ownJoin) $('#joinBtn')?.addEventListener('click', () => openNominate(window.KITI_NOMINATE || {}));
  $$('[data-report]').forEach(b => b.addEventListener('click', () => openReport({ targetType: b.dataset.reportType || 'site', targetRef: b.dataset.report, title: b.dataset.reportTitle || '' })));
}
export { icon, t };

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-jpg]');
  if (!button || button.disabled) return;
  try { await (await import('./download.js')).download(button); }
  catch { toast('JPG download failed. Check your connection and try again.'); }
});

