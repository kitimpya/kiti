import { mountPublished } from './round-cards.js';
import { PERSON_ICON, uncache, $, $$, esc, initials, fmt, rpc, cached, settings, toast, sheet, openSignIn, openReport, openNominate, currentUser, initShell, icon, t } from './common.js';
import { renderLive } from './feed.js';
import { withTimeout } from './timeout.js';
import { KenyaMap, loadCounties, loadConstituencies, loadWards } from './map.js';

const SEATS = [
  { id: 'president', icon: 'landmark', level: 'country' },
  { id: 'governor', icon: 'building', level: 'county' },
  { id: 'senator', icon: 'scale', level: 'county' },
  { id: 'woman_rep', icon: 'user-round', level: 'county' },
  { id: 'mp', icon: 'users', level: 'constituency' },
  { id: 'mca', icon: 'map-pin', level: 'ward' }
];
const COUNTY_SEATS = ['governor', 'senator', 'woman_rep'];
const slug = s => String(s).toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const state = { seat: 'president', county: null, constituency: null, ward: null, lastCountySeat: 'governor' };
let AREAS = null, map = null, clockTimer = null, renderToken = 0;

// ---------------------------------------------------------------- area index
async function areas() {
  if (AREAS) return AREAS;
  const raw = JSON.parse($('#homeAreas').textContent);
  const byCode = new Map();
  raw.counties.forEach(([c, n]) => byCode.set(c, { code: c, level: 'county', name: n, county: c }));
  raw.constituencies.forEach(([c, n, k]) => byCode.set('C' + c, { code: 'C' + c, level: 'constituency', name: n, county: k }));
  raw.wards.forEach(([c, n, k]) => { const cs = byCode.get('C' + k); byCode.set('W' + c, { code: 'W' + c, level: 'ward', name: n, constituency: 'C' + k, county: cs?.county }); });
  AREAS = { byCode, list: [...byCode.values()] };
  return AREAS;
}
const areaName = code => code === 'KE' ? t('kenya') : (AREAS?.byCode.get(code)?.name || code);

// ---------------------------------------------------------------- URL state
function readHash() {
  const q = new URLSearchParams(location.hash.slice(1) || location.search.slice(1));
  const seat = q.get('seat'); const area = q.get('area');
  if (seat && SEATS.some(s => s.id === seat)) state.seat = seat;
  if (area && AREAS?.byCode.has(area)) {
    const a = AREAS.byCode.get(area);
    if (a.level === 'county') { state.county = a.code; }
    if (a.level === 'constituency') { state.county = a.county; state.constituency = a.code; }
    if (a.level === 'ward') { state.county = a.county; state.constituency = a.constituency; state.ward = a.code; }
    if (!seat) state.seat = a.level === 'county' ? 'governor' : a.level === 'constituency' ? 'mp' : 'mca';
  }
}
function writeHash() {
  const area = contestArea();
  const q = new URLSearchParams({ seat: state.seat }); if (area && area !== 'KE') q.set('area', area);
  try { history.replaceState(null, '', '#' + q.toString()); } catch { /* Embedded browsers can deny history writes. */ }
}
function contestArea() {
  const lvl = SEATS.find(s => s.id === state.seat).level;
  return lvl === 'country' ? 'KE' : lvl === 'county' ? state.county : lvl === 'constituency' ? state.constituency : state.ward;
}

// ---------------------------------------------------------------- seat cards
function renderSeats() {
  $('#seats').innerHTML = SEATS.map((s, i) => `
    <button class="seat" type="button" data-seat="${s.id}" aria-pressed="${state.seat === s.id}">
      <span class="tag">${esc(t('seat'))} ${String(i + 1).padStart(2, '0')}</span>
      ${icon(s.icon)}
      <span class="nm">${esc(t(s.id))}</span>
    </button>`).join('');
  $$('#seats .seat').forEach(b => b.addEventListener('click', () => chooseSeat(b.dataset.seat)));
}
function chooseSeat(id) {
  state.seat = id;
  if (COUNTY_SEATS.includes(id)) state.lastCountySeat = id;
  renderSeats(); update();
}

// ---------------------------------------------------------------- map
const mapNames = f => {
  const prefix = f.constituency ? 'W' : f.county ? 'C' : '';
  return AREAS?.byCode.get(prefix + f.code)?.name || f.name;
};
async function drawMap() {
  const tip = $('#mapTip'), loading = $('#mapLoading');
  loading.hidden = false; loading.textContent = t('loading');
  try {
    const counties = await loadCounties();
    if (!state.county) {
      map.render({ main: counties, level: 'country', labels: true, selected: null });
    } else {
      const cty = counties.find(f => f.code === state.county);
      const consts = (await loadConstituencies()).filter(f => f.county === state.county);
      if (!state.constituency) {
        map.render({ main: consts, ctx: counties.filter(f => f.code !== state.county), ctxClick: f => pickArea(f.code),
          level: 'county', labels: true, fitTo: cty?.bbox });
      } else {
        const wards = (await loadWards(state.county)).filter(f => 'C' + f.constituency === state.constituency);
        const cs = consts.find(f => 'C' + f.code === state.constituency);
        map.render({ main: wards, ctx: consts.filter(f => 'C' + f.code !== state.constituency), ctxClick: f => pickArea('C' + f.code),
          level: 'constituency', labels: true, selected: state.ward ? state.ward.slice(1) : null, fitTo: cs?.bbox });
      }
    }
    loading.hidden = true;
    tip.textContent = !state.county ? 'Tap a county' : !state.constituency ? 'Tap a constituency' : 'Tap a ward';
    paintLive();
  } catch {
    loading.innerHTML = `${esc(t('mapError'))} <button class="btn sm" id="mapRetry">${esc(t('retry'))}</button>`;
    $('#mapRetry')?.addEventListener('click', drawMap);
  }
}
function pickArea(code) {
  const a = AREAS.byCode.get(code); if (!a) return;
  if (a.level === 'county') { state.county = a.code; state.constituency = null; state.ward = null; if (!COUNTY_SEATS.includes(state.seat)) state.seat = state.lastCountySeat; }
  if (a.level === 'constituency') { state.county = a.county; state.constituency = a.code; state.ward = null; state.seat = 'mp'; }
  if (a.level === 'ward') { state.county = a.county; state.constituency = a.constituency; state.ward = a.code; state.seat = 'mca'; }
  renderSeats(); update({ redraw: true });
}
function onMapPick(f, level) {
  if (level === 'country') pickArea(f.code);
  else if (level === 'county') pickArea('C' + f.code);
  else pickArea('W' + f.code);
}
function goUp(level) {
  if (level === 'country') { state.county = state.constituency = state.ward = null; state.seat = 'president'; }
  if (level === 'county') { state.constituency = state.ward = null; if (!COUNTY_SEATS.includes(state.seat)) state.seat = state.lastCountySeat; }
  if (level === 'constituency') { state.ward = null; state.seat = 'mp'; }
  renderSeats(); update({ redraw: true });
}
function renderCrumbs() {
  const parts = [['country', 'KE']];
  if (state.county) parts.push(['county', state.county]);
  if (state.constituency) parts.push(['constituency', state.constituency]);
  if (state.ward) parts.push(['ward', state.ward]);
  $('#crumbs').innerHTML = parts.map(([lvl, code], i) => {
    const last = i === parts.length - 1;
    const label = esc(areaName(code)) + (lvl === 'county' ? ' County' : '');
    return (i ? '<span class="sep" aria-hidden="true">›</span>' : '') +
      (last ? `<span aria-current="location">${label}</span>` : `<button type="button" data-up="${lvl}">${label}</button>`);
  }).join('');
  $$('#crumbs [data-up]').forEach(b => b.addEventListener('click', () => goUp(b.dataset.up)));
}

// ---------------------------------------------------------------- search
function initSearch() {
  const input = $('#areaSearch'), list = $('#searchResults'); let items = [], active = -1;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; };
  const paint = () => {
    list.innerHTML = items.map((a, i) => `<li role="option"><button type="button" data-i="${i}" aria-selected="${i === active}">
      <span>${esc(a.name)}</span><small>${a.level === 'county' ? 'County' : a.level === 'constituency' ? 'Constituency · ' + esc(areaName(a.county)) : 'Ward · ' + esc(areaName(a.constituency))}</small></button></li>`).join('');
    list.hidden = !items.length; input.setAttribute('aria-expanded', String(!!items.length));
    $$('button', list).forEach(b => b.addEventListener('click', () => { pickArea(items[+b.dataset.i].code); input.value = ''; close(); }));
  };
  input.addEventListener('input', async () => {
    const q = input.value.trim().toLowerCase(); if (q.length < 2) { items = []; paint(); return; }
    const { list: all } = await areas();
    const rank = { county: 0, constituency: 1, ward: 2 };
    items = all.filter(a => a.name.toLowerCase().includes(q))
      .sort((a, b) => (a.name.toLowerCase().startsWith(q) ? 0 : 1) - (b.name.toLowerCase().startsWith(q) ? 0 : 1) || rank[a.level] - rank[b.level] || a.name.localeCompare(b.name))
      .slice(0, 12);
    active = -1; paint();
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(active + 1, items.length - 1); paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(active - 1, 0); paint(); }
    else if (e.key === 'Enter' && items.length) { e.preventDefault(); pickArea(items[Math.max(active, 0)].code); input.value = ''; close(); }
    else if (e.key === 'Escape') close();
  });
  document.addEventListener('click', e => { if (!e.target.closest('.search')) close(); });
}

// ---------------------------------------------------------------- contest panel
const MAX_ASPIRANTS = 12; const MIN_SLOTS = 5;
const OFFICE_FOR_SEAT = { president: 'president', governor: 'governor', senator: 'senator', woman_rep: 'woman_rep', mp: 'mp', mca: 'mca' };
function personRow(p, { contestant = false, voting = null } = {}) {
  const logo = p.party_logo ? `<img class="plogo" src="${esc(p.party_logo)}" alt="" width="20" height="20" loading="lazy">` : '';
  const page = contestant ? p.leader_slug : p.slug;
  const link = page ? `<a href="/leaders/${esc(page)}/">${esc(p.name)}</a>` : `<strong>${esc(p.name)}</strong>`;
  const BADGE = { verified: t('verified'), owner_listed: t('ownerListed'), incumbent: t('incumbent') };
  const badges = contestant
    ? (BADGE[p.verification] ? `<span class="badge ${p.verification === 'verified' ? 'ok' : ''}">${esc(BADGE[p.verification])}</span>` : '')
    : `<span class="badge">${esc(t('officeholderNote'))}</span>${p.under_review ? `<span class="badge warn">${esc(t('underReview'))}</span>` : ''}`;
  let votes = '', bar = '';
  if (contestant && voting?.live) {
    const r = voting.live.rows.find(x => x.aspirant_id === p.id) || { pct: 0, in: 0, out: 0 };
    const lead = voting.live.leader === p.id;
    bar = `<div class="livebar" title="${r.in} Vote in · ${r.out} Vote out"><i style="width:${Math.max(r.pct, r.in ? 2 : 0)}%;background:${esc(p.party_colour || '#8d84a0')}"></i></div>
      <span class="livepct"><b>${r.pct.toFixed(1)}%</b> · ${fmt(r.in)} in · ${fmt(r.out)} out${lead ? ` <span class="badge lead" style="--c:${esc(p.party_colour || '#8d84a0')}">${esc(t('leading'))}</span>` : ''}</span>`;
  }
  if (contestant && voting) {
    const choices = voting.mine?.votes ?? (voting.mine ? [voting.mine] : []);
    const selected = choices.find(v => v.aspirant_id === p.id)?.choice;
    const dis = !voting.enabled || !!selected;
    const hasSupport = choices.some(v => v.choice === 'in');
    votes = `<div class="votes" role="group" aria-label="${esc(p.name)}">
      <button class="btn sm vote in" data-vote="in" data-id="${esc(p.id)}" data-name="${esc(p.name)}" ${dis || hasSupport ? 'disabled' : ''} aria-pressed="${selected === 'in'}">${icon('arrow-up')}${esc(t('voteIn'))}</button>
      <button class="btn sm vote out" data-vote="out" data-id="${esc(p.id)}" data-name="${esc(p.name)}" ${dis ? 'disabled' : ''} aria-pressed="${selected === 'out'}">${icon('arrow-down')}${esc(t('voteOut'))}</button>
    </div>`;
  }
  return `<li class="person">
    <div class="avatar ${p.photo ? '' : 'noimg'}">${p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy">` : PERSON_ICON}</div>
    <div class="who">${link}<small>${logo}${esc(p.party || 'Party not recorded')}${badges}</small>${bar}</div>${votes}</li>`;
}

function nextReveal(spec) {
  // spec: "20:00" or "07:00, 13:00, 20:00" (Africa/Nairobi, UTC+3)
  const now = Date.now(); const n = new Date(now + 3 * 3600e3); let best = Infinity;
  for (const t of String(spec || '20:00').split(',')) {
    const [h, m] = t.trim().split(':').map(Number); if (Number.isNaN(h)) continue;
    for (const d of [0, 1]) { const x = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + d, h, m || 0) - 3 * 3600e3; if (x > now && x < best) best = x; }
  }
  return best === Infinity ? now + 86400e3 : best;
}
function startClock(target, label) {
  clearInterval(clockTimer);
  $('#clockLabel').textContent = label;
  const ok = Number.isFinite(target) && target > Date.now() - 1000;
  const at = ok ? new Date(target).toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Nairobi' }) : '';
  const tz = $('#clockTz'); if (tz) tz.textContent = ok ? `at ${at} · Nairobi time` : 'Nairobi time';
  if (!ok) { $('#clock').textContent = 'soon'; return; }
  const tick = () => {
    const s = Math.max(0, Math.floor((target - Date.now()) / 1000));
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = s % 60;
    $('#clock').textContent = (h ? `${h}:` : '') + [m, sec].map(x => String(x).padStart(2, '0')).join(':');
    if (s === 0) { clearInterval(clockTimer); setTimeout(() => { uncache('contest:'); update(); }, 3000); }
  };
  tick(); clockTimer = setInterval(tick, 1000);
}

function waitingLeaders(en, sw) {
  const kiswahili = document.documentElement.lang === 'sw';
  return `<div style="padding:12px;text-align:center" role="status">
    <strong>${kiswahili ? 'Wagombea wawili wanaoongoza' : 'Top two candidates'}</strong>
    <div class="small dim">${esc(kiswahili ? sw : en)}</div></div>`;
}

function mapLeaders(entries, rows, sw) {
  if (entries.length < 2) return waitingLeaders('At least two candidates are needed for comparison.', 'Wagombea wawili au zaidi wanahitajika.');
  const pending = () => waitingLeaders('Live results are unavailable.', 'Matokeo ya moja kwa moja hayapatikani.');
  if (!Array.isArray(rows) || !rows.length) return pending();
  const counts = new Map(rows.map(r => [String(r.aspirant_id), Number(r.in) || 0]));
  const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
  if (!total) return waitingLeaders('Waiting for the first Vote in.', 'Tunasubiri kura ya kwanza ya kuunga mkono.');
  const ranked = entries.map(p => ({ p, votes: counts.get(String(p.id)) || 0 }))
    .sort((a, b) => b.votes - a.votes);
  const [first, second] = ranked;
  if (!first.votes) return pending();
  const tie = first.votes === second.votes;
  const colors = [first, second].map(({ p }) => esc(p.party_colour || '#8d84a0'));
  const share = item => 100 * item.votes / total;
  const cards = [first, second].map(({ p, votes }, i) => {
    const tied = tie || (i && ranked[2]?.votes === votes);
    const label = tied ? (sw ? 'Sare' : 'Tied') : i ? (sw ? 'Pili' : '2nd') : t('leading');
    const photo = p.photo ? `<img src="${esc(p.photo)}" alt="" style="width:100%;height:100%;object-fit:cover">` : esc(initials(p.name));
    return `<div style="display:flex;flex-direction:${i ? 'row-reverse' : 'row'};align-items:center;gap:6px;text-align:${i ? 'right' : 'left'};min-width:0">
      <span style="display:grid;place-items:center;flex:none;width:clamp(32px,9vw,52px);aspect-ratio:1;border-radius:50%;overflow:hidden;border:2px solid ${colors[i]}">${photo}</span>
      <div style="min-width:0;font-size:12px"><small>${esc(label)}</small>
        <strong style="display:block;overflow-wrap:anywhere">${esc(p.name)}</strong>
        <b style="display:block;font-size:18px">${share(ranked[i]).toFixed(1)}%</b>
        ${fmt(votes)} ${sw ? 'kura' : votes === 1 ? 'vote' : 'votes'}
      </div></div>`;
  });
  const rest = total - first.votes - second.votes;
  return `<div style="padding:10px 12px">
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">${cards.join('')}</div>
    <div aria-hidden="true" style="display:flex;justify-content:space-between;position:relative;background:#a3a7b0;height:10px;border-radius:8px;overflow:hidden;margin-top:8px">
      <span style="width:${share(first)}%;background:${colors[0]};box-shadow:1px 0 white;z-index:1"></span>
      <span style="width:${share(second)}%;background:${colors[1]}"></span>
    </div>
    <div style="text-align:center;font-size:11px;margin-top:4px">${esc(t('voteIn'))} · ${fmt(total)}${rest ? ' · ' + (sw ? 'Wengine' : 'Others') + ' ' + fmt(rest) : ''}</div>
  </div>`;
}

async function renderContest() {
  let comparison = $('#mapLeaders');
  if (!comparison) {
    comparison = document.createElement('div');
    comparison.id = 'mapLeaders';
    $('.mapbox').before(comparison);
  }
  const key = JSON.stringify([state.seat, contestArea()]);
  if (comparison.dataset.scope !== key) comparison.innerHTML = areaLabel();
  function areaLabel() {
    return contestArea() ? waitingLeaders('Loading results…', 'Tunapakia matokeo…')
      : waitingLeaders('Select an area on the map.', 'Chagua eneo kwenye ramani.');
  }
  comparison.dataset.scope = key;
  const token = ++renderToken;
  const seat = state.seat, lvl = SEATS.find(s => s.id === seat).level, area = contestArea();
  const scope = { country: 'nationalContest', county: 'countyContest', constituency: 'constituencyContest', ward: 'wardContest' }[lvl];
  $('#eyebrow').textContent = t(scope);
  $('#countyTabs').hidden = !COUNTY_SEATS.includes(seat);
  $$('#countyTabs .chip').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.seat === seat)));
  const body = $('#contestBody');
  if (!area) {
    $('#contestTitle').textContent = t(seat + '_l');
    $('#contestLoc').textContent = '';
    $('#kRound').textContent = $('#kStatus').textContent = $('#kLeft').textContent = '–';
    body.innerHTML = `<div class="empty"><b>${esc(t(lvl === 'county' ? 'pickCounty' : lvl === 'constituency' ? 'pickConstituency' : 'pickWard'))}</b>${esc(t('search'))}.</div>`;
    renderResults(null); startClock(nextReveal((await settings()).daily_reveal_time), t('nextReveal'));
    $('#shareBtn').disabled = true; return;
  }
  $('#shareBtn').disabled = false;
  const a = AREAS.byCode.get(area);
  $('#contestTitle').textContent = `${area === 'KE' ? t('kenya') : areaName(area)} · ${t(seat + '_l')}`;
  const fc = area === 'KE' ? null : (a?.level === 'county' ? a.code : a?.county);
  if (fc) $('#contestTitle').insertAdjacentHTML('afterbegin', `<img class="flag" src="/media/flags/${esc(fc)}.webp" alt="" width="42" height="28"> `);
  $('#contestLoc').textContent = area === 'KE' ? 'Kenya · national' : lvl === 'county' ? `${areaName(area)} County` :
    lvl === 'constituency' ? `${areaName(a.county)} County · Constituency` : `${areaName(a.county)} County · ${areaName(a.constituency)} · Ward`;
  body.innerHTML = `<p class="dim">${esc(t('loading'))}</p>`;
  const contest = await fetchContest(seat, area);
  if (token !== renderToken) return;
  if (!contest) {
    comparison.innerHTML = waitingLeaders('Live results are unavailable.', 'Matokeo ya moja kwa moja hayapatikani.');
    $('#kRound').textContent = $('#kStatus').textContent = $('#kLeft').textContent = '–';
    clearInterval(clockTimer);
    $('#clock').textContent = '–';
    body.innerHTML = '<p role="status">Live contest data is unavailable.</p><button type="button" class="btn ghost">Retry</button> <a href="/leaders/">Browse leaders</a>';
    body.querySelector('button').onclick = () => { uncache('contest:'); renderContest(); };
    return;
  }
  const c = contest?.contest, round = contest?.current_round;
  const votingEnabled = !!contest?.voting_enabled;
  $('#kRound').textContent = round ? String(round.number).padStart(2, '0') : '–';
  $('#kStatus').textContent = !c ? 'not open' : round?.is_open ? 'open' : c.status;
  $('#kLeft').textContent = c ? String(contest.entries.length) : '0';

  let html = '';
  const office = OFFICE_FOR_SEAT[seat];
  const entries = c ? contest.entries.slice().sort((x, y) => (x.sort_order ?? 100) - (y.sort_order ?? 100)) : [];
  let mine = contest?.my_vote ?? null;
  if (entries.length && round?.is_open && !Object.prototype.hasOwnProperty.call(contest, 'my_vote')) { try { mine = await cached(`mine:${round.id}`, () => withTimeout(rpc('kiti_my_vote', { p_round: round.id }), 8000), 30000); } catch {} }
  if (token !== renderToken) return;
  const live = contest?.live || null;
  if (live) entries.sort((x, y) => ((live.rows.find(r => r.aspirant_id === y.id) || {}).in || 0) - ((live.rows.find(r => r.aspirant_id === x.id) || {}).in || 0));
  const open = entries.length >= (seat === 'president' ? 15 : MAX_ASPIRANTS) ? 0 : Math.max(1, MIN_SLOTS - entries.length);
  html += `<p class="sect-title">${esc(t('contestants'))} · ${entries.length}${live ? ` <span class="livetag"><i></i>${esc(t('liveResults'))} · ${fmt(live.total)} ${esc(t('votes'))}</span>` : ''}</p><ul class="people">`
    + entries.map(p => personRow(p, { contestant: true, voting: { enabled: votingEnabled && round?.is_open, mine, live } })).join('')
    + Array.from({ length: open }, (_, i) => `<li class="person slot"><div class="avatar slot-av" aria-hidden="true">${icon('plus', 'sm')}</div>
        <div class="who"><strong>${esc(t('openSlot'))} ${entries.length + i + 1}</strong><small>${esc(t('openSlotBody'))}</small></div>
        <div class="votes"><button class="btn sm" type="button" data-nominate>${icon('user-plus', 'sm')}${esc(t('join'))}</button></div></li>`).join('')
    + `</ul>`;
  if (entries.length) {
    if (!votingEnabled) html += `<p class="feedback dim">${icon('info', 'sm')} ${esc(t('votingOff'))}</p>`;
    else if (mine) {
      const recorded = (mine.votes ?? [mine]).map(v => {
        const name = entries.find(e => e.id === v.aspirant_id)?.name;
        return name && esc(t(v.choice === 'in' ? 'voteIn' : 'voteOut')) + ': ' + esc(name);
      }).filter(Boolean);
      html += `<p class="feedback">${icon('check', 'sm')} ${esc(t('youVoted'))} · ${recorded.join(' · ')}<br>${esc(t('voteHow'))}</p>`;
    }
    else if (round?.is_open) html += `<p class="feedback dim">${icon('info', 'sm')} ${esc(t('voteHow'))}</p>`;
  }
  body.innerHTML = html;
  $$('#contestBody [data-vote]').forEach(b => b.addEventListener('click', () => castVote(round, seat, area, b.dataset.id, b.dataset.name, b.dataset.vote, b)));
  $$('#contestBody [data-nominate]').forEach(b => b.addEventListener('click', () => openNominate({ seat, area })));

  if (round?.is_open) startClock(new Date(round.closes_at).getTime(), t('closesIn'));
  else settings().then(cfg => {
    if (token === renderToken) startClock(nextReveal(cfg.daily_reveal_time), t('nextReveal'));
  });
  comparison.innerHTML = mapLeaders(entries, live?.rows, document.documentElement.lang === 'sw');
  renderResults(contest);
}

async function castVote(round, seat, area, id, name, choice, btn) {
  const send = async county => {
    $$('#contestBody [data-vote]').forEach(x => x.disabled = true);
    try {
      await rpc('kiti_cast_vote', { p_round: round.id, p_aspirant: id, p_choice: choice, p_county: county || null });
      toast(`${choice === 'in' ? t('voteIn') : t('voteOut')}: ${name} ✓`);
    } catch (e) { toast(e.message); }
    uncache(`contest:${seat}:${area}`); uncache(`mine:${round.id}`); uncache('live:');
    update(); paintLive();
  };
  if (seat !== 'president') return send(null);
  if (state.county) return send(state.county);
  // President: ask which county the vote is from, so the map can show county results.
  const A = AREAS.list.filter(x => x.level === 'county').map(x => [x.code, x.name]).sort((a, b) => a[1].localeCompare(b[1]));
  sheet(`<p class="label">${icon(choice === 'in' ? 'arrow-up' : 'arrow-down', 'sm')} ${esc(choice === 'in' ? t('voteIn') : t('voteOut'))}: ${esc(name)}</p>
    <h3>${esc(t('whichCounty'))}</h3>
    <label><select id="voteCounty" class="field"><option value="">${esc(t('preferNot'))}</option>${A.map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join('')}</select></label>
    <div class="row"><button class="btn ghost" data-close>${esc(t('cancel'))}</button><button class="btn ${choice === 'in' ? 'lime' : 'hot'}" id="castBtn">${esc(choice === 'in' ? t('voteIn') : t('voteOut'))}</button></div>`, {
    onOpen(d) { d.querySelector('#castBtn').addEventListener('click', () => { const v = d.querySelector('#voteCounty').value; d.close(); send(v); }); }
  });
}

// ---------------------------------------------------------------- live results map (party colour of the leader)
let liveTimer = null;
async function paintLive() {
  if (!map?.gMain) return;
  const lvl = !state.county ? 'country' : !state.constituency ? 'county' : 'constituency';
  const sel = $('#mapSeat'); if (sel) sel.disabled = lvl !== 'country';
  const seat = lvl === 'country' ? (sel?.value || 'president') : lvl === 'county' ? 'mp' : null;
  const paths = [...map.gMain.querySelectorAll('path[data-code]')];
  paths.forEach(p => { p.style.fill = ''; p.style.fillOpacity = ''; p.classList.remove('led'); });
  const legend = $('#liveLegend');
  if (!seat) { if (legend) legend.innerHTML = ''; return; }
  let res; try { res = await cached(`live:${seat}`, () => rpc('kiti_live_map', { p_seat: seat }), 30000); } catch { return; }
  const areas = res?.areas || {}; const seen = new Map();
  for (const p of paths) {
    const key = lvl === 'country' ? p.dataset.code : 'C' + p.dataset.code; const r = areas[key];
    if (!r || !r.total) continue;
    p.style.fill = r.colour; p.style.fillOpacity = String(Math.min(1, 0.45 + (r.pct / 100) * 0.55)); p.classList.add('led');
    const tt = p.querySelector('title'); if (tt) tt.textContent = `${areaName(lvl === 'country' ? key : key)} · ${r.name} (${r.party}) ${r.pct}% of ${r.total} Vote in`;
    const k = r.party || '—'; const e = seen.get(k) || { colour: r.colour, logo: r.logo, n: 0 }; e.n++; seen.set(k, e);
  }
  if (legend) legend.innerHTML = seen.size
    ? `<span class="small dim">${esc(t('leadingIn'))}:</span> ` + [...seen].sort((a, b) => b[1].n - a[1].n).map(([party, e]) => `<span class="lg"><i style="background:${esc(e.colour)}"></i>${e.logo ? `<img src="${esc(e.logo)}" alt="" width="16" height="16">` : ''}${esc(party)} ${e.n}</span>`).join('')
    : `<span class="small dim">${esc(t('noVotesYet'))}</span>`;
}
function startLive() {
  clearInterval(liveTimer);
  liveTimer = setInterval(() => { if (document.visibilityState === 'visible') { uncache('live:'); uncache('contest:'); paintLive(); renderContest(); } }, 45000);
}

function renderResults(contest) {
  const scope = contest?.contest ? $('#contestTitle').textContent : t('acrossKenya');
  renderLive({ list: $('#liveList'), inCount: $('#inCount'), outCount: $('#outCount'), scope: $('#liveScope'),
    seat: contest?.contest ? state.seat : null, area: contest?.contest ? contestArea() : null, scopeLabel: scope });
  const rounds = contest?.published_rounds || [];
  $('#history').innerHTML = rounds.length ? `<ul class="history">${rounds.map(r => `<li><b>Round ${r.number}</b> · ${esc(new Date(r.published_at).toLocaleDateString('en-KE', { dateStyle: 'medium', timeZone: 'Africa/Nairobi' }))} · ${fmt(r.total_ballots)} votes · ${esc(r.outcome || '')}</li>`).join('')}</ul>`
    : `<div class="empty">${esc(t('noHistory'))}</div>`;
}

// ---------------------------------------------------------------- join / share
async function openJoin() {
  const cfg = await settings();
  const area = contestArea();
  const where = area ? `${area === 'KE' ? t('kenya') : areaName(area)} · ${t(state.seat + '_l')}` : 'Choose a seat and area first';
  if (!cfg.aspirant_registration_enabled) {
    sheet(`<p class="label">${icon('user-plus', 'sm')} aspirants</p><h3>${esc(t('join'))}</h3>
      <p>Aspirant registration is free and will open once verification and moderation are ready. Registration never costs money and is separate from ordinary accounts.</p>
      <p><b>Selected contest:</b> ${esc(where)}</p>
      <p class="small dim">Registering on KITI is unofficial. It does not register you with the IEBC or a political party, and elimination from a KITI round never affects eligibility in a real election.</p>
      <div class="row"><a class="btn ghost" href="/methodology/">${esc(t('how'))}</a><button class="btn" data-close>${esc(t('close'))}</button></div>`);
    return;
  }
  const user = await currentUser();
  if (!user) { openNominate({}); return; }
  const contest = area ? await rpc('kiti_contest', { p_seat: state.seat, p_area: area }) : null;
  if (!contest?.contest || contest.contest.status !== 'registration') {
    sheet(`<h3>${esc(t('join'))}</h3><p>${esc(where)} is not accepting aspirants right now.</p><div class="row"><button class="btn" data-close>${esc(t('close'))}</button></div>`); return;
  }
  const parties = await cached('parties', () => rpc('kiti_parties'), 3600e3);
  sheet(`<p class="label">${icon('user-plus', 'sm')} free registration</p><h3>${esc(t('join'))}</h3><p><b>${esc(where)}</b></p>
    <form id="aspForm" style="display:grid;gap:10px">
      <label>Name as it should appear <input name="name" maxlength="70" required></label>
      <label>Party <select name="party"><option value="">Independent</option>${parties.full.map(p => `<option value="${esc(p.certificate)}">${esc(p.name)} (${esc(p.abbreviation)})</option>`).join('')}</select></label>
      <label>Manifesto (max 300 characters) <textarea name="manifesto" maxlength="300" rows="3"></textarea></label>
      <label>Short biography (max 1,200 characters) <textarea name="bio" maxlength="1200" rows="4"></textarea></label>
      <label class="check"><input type="checkbox" required> The information is true, I am the person named, and I accept the <a href="/guidelines/" target="_blank">community guidelines</a>.</label>
      <p class="small dim">Profiles are reviewed before they appear. Verification by KITI is free.</p>
      <div class="row"><button type="button" class="btn ghost" data-close>${esc(t('cancel'))}</button><button class="btn lime">Submit for review</button></div>
    </form>`, {
    onOpen(d) {
      d.querySelector('#aspForm').addEventListener('submit', async e => {
        e.preventDefault(); const f = new FormData(e.target); const cert = f.get('party') || null;
        const pname = cert ? parties.full.find(p => p.certificate === cert)?.abbreviation : 'Independent';
        try {
          await rpc('kiti_register_aspirant', { p_contest: contest.contest.id, p_display_name: f.get('name'), p_party: pname, p_party_certificate: cert, p_manifesto: f.get('manifesto') || '', p_bio: f.get('bio') || null }, { auth: true });
          d.close(); toast('Profile submitted for review.');
        } catch (err) { toast(err.message); }
      });
    }
  });
}
async function share() {
  const url = location.href; const text = `KITI.CO.KE · ${$('#contestTitle').textContent} · unofficial`;
  try {
    if (navigator.share) await navigator.share({ title: 'KITI.CO.KE', text, url });
    else { await navigator.clipboard.writeText(`${text} ${url}`); toast('Link copied.'); }
  } catch {}
}

// ---------------------------------------------------------------- orchestration
function update({ redraw = false } = {}) {
  writeHash(); renderCrumbs(); renderContest();
  if (redraw) drawMap();
  const area = contestArea();
  $('#areaPageLink').hidden = !area || area === 'KE' || state.ward;
  if (area && area !== 'KE' && !state.ward) {
    const a = AREAS.byCode.get(area);
    $('#areaPageLink').href = a.level === 'county' ? `/counties/${slug(a.name)}/` : `/constituencies/${slug(a.name)}/`;
  }
}

function fetchContest(seat, area) {
  const args = { p_seat: seat, p_area: area };
  return cached(`contest:${seat}:${area}`, () =>
    withTimeout(rpc('kiti_contest_view', args).catch(() => rpc('kiti_contest', args)), 12000), 30000
  ).catch(() => null);
}

async function main() {
  document.body.dataset.ownJoin = '1';
  initShell({ onLang: () => { renderSeats(); renderCrumbs(); renderContest(); } });
  if (!location.hash && !location.search) fetchContest(state.seat, "KE");
  await areas();
  readHash();
  renderSeats();
  map = new KenyaMap($('#map'), { onPick: onMapPick, onHover: n => { $('#mapTip').textContent = n || (!state.county ? 'Tap a county' : !state.constituency ? 'Tap a constituency' : 'Tap a ward'); }, names: mapNames });
  $('#zoomIn').addEventListener('click', () => map.zoom(.7));
  $('#zoomOut').addEventListener('click', () => map.zoom(1.4));
  $('#zoomReset').addEventListener('click', () => goUp('country'));
  $$('#countyTabs .chip').forEach(c => c.addEventListener('click', () => chooseSeat(c.dataset.seat)));
  $('#joinBtn').addEventListener('click', () => openNominate({ seat: state.seat, area: contestArea() }));
  $('#shareBtn').addEventListener('click', share);
  startLive();
  settings().then(cfg => {
    const h = cfg.home_text; if (!h) return;
    const set = (sel, v) => { const el = $(sel); if (el && v) { el.textContent = v; el.removeAttribute('data-i18n'); } };
    set('#heroTitle', h.title); set('#heroSub', h.subtitle); set('#heroFacts', h.facts);
  });
  $('#mapSeat')?.addEventListener('change', paintLive);
  $('#reportBtn').addEventListener('click', () => openReport({ targetType: 'area', targetRef: contestArea() || 'KE', title: $('#contestTitle').textContent }));
  installMapDownload();
  initSearch();
  update({ redraw: true });
  if (location.hash === '#join' || location.hash === '#nominate') openNominate({ seat: state.seat, area: contestArea() });
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => drawMap(), 250); });
}

function installMapDownload() {
  const legend = $('#liveLegend');
  if (!legend) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn sm';
  button.style.cssText = 'margin-left:auto;flex:none;min-height:36px';
  legend.style.flex = '1 1 50%';
  legend.after(button);
  const label = () => document.documentElement.lang === 'sw' ? 'Pakua JPG' : 'Download JPG';
  button.textContent = label();
  button.onclick = async () => {
    const sw = document.documentElement.lang === 'sw';
    button.disabled = true;
    button.textContent = sw ? 'Inaandaliwa…' : 'Preparing…';
    try {
      const blob = await mapCardJpeg(sw);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'kiti-map.jpg';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch {
      toast(sw ? 'Ramani haiko tayari. Jaribu tena.' : 'Could not save the map. Wait for results to load and try again.');
    } finally {
      button.disabled = false;
      button.textContent = label();
    }
  };
}

async function cardImage(src) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  let timer;
  try {
    await Promise.race([img.decode(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error('Image timeout')), 8000);
    })]);
  } finally {
    clearTimeout(timer);
  }
  return img;
}

async function mapCardJpeg(sw) {
  const svg = $('#map'), results = $('#mapLeaders'), legend = $('#liveLegend');
  if (!$('#mapLoading').hidden || !svg.querySelector('path[data-code]') ||
      (!state.constituency && !legend.innerText.trim()) ||
      !results?.innerText.trim() || /Loading results|Tunapakia matokeo|unavailable|hayapatikani/i.test(results.innerText) ||
      (legend.querySelector('.lg') && !svg.querySelector('.led'))) throw Error('Incomplete map');

  // Capture the current zoom and resolved theme before awaiting any images.
  const copy = svg.cloneNode(true);
  const height = Math.round(600 * svg.clientHeight / svg.clientWidth);
  if (!height || height > 1800) throw Error('Invalid map bounds');
  copy.setAttribute('width', 1200);
  copy.setAttribute('height', 2 * height);
  const nodes = svg.querySelectorAll('g,path,text');
  copy.querySelectorAll('g,path,text').forEach((node, i) => {
    const style = getComputedStyle(nodes[i]);
    for (const key of ['fill','fill-opacity','stroke','stroke-width','stroke-opacity','opacity',
      'paint-order','text-anchor','dominant-baseline','font-size','font-weight','visibility','display']) {
      node.style.setProperty(key, style.getPropertyValue(key));
    }
    if (node.tagName === 'text') node.style.fontFamily = 'Arial, sans-serif';
  });
  const source = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
  const area = $('#crumbs').innerText.replace(/\s+/g, ' ');
  const seat = $('#mapSeat');
  const mapTitle = !seat.disabled ? seat.selectedOptions[0].text : !state.constituency ? t('mp_l') : '';
  const parties = [...legend.querySelectorAll('.lg')].map(el => ({
    name: el.innerText.trim(), color: el.querySelector('i').style.backgroundColor, logo: el.querySelector('img')?.src
  }));
  const legendText = parties.length ? legend.firstElementChild.innerText : legend.innerText;
  const bars = [...results.querySelectorAll('[aria-hidden] > span')];
  const cards = [...results.querySelectorAll('strong')].map((name, i) => ({
    name: name.textContent, label: name.previousElementSibling.textContent,
    percent: name.nextElementSibling.textContent, votes: name.parentElement.lastChild.textContent.trim(),
    photo: name.parentElement.parentElement.querySelector('img')?.src,
    width: parseFloat(bars[i].style.width), color: bars[i].style.backgroundColor
  }));
  const summary = cards.length ? results.firstElementChild.lastElementChild.innerText : results.innerText;
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 2 * (height + 306 + Math.ceil(parties.length / 4) * 32);
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  const dark = parseInt(getComputedStyle(svg.closest('article')).color.match(/\d+/)[0]) > 150;
  const paper = dark ? '#191b25' : '#faf8ef';
  function print(value, x, y, size, width, align = 'left') {
    ctx.textAlign = align;
    ctx.font = 'bold ' + size + 'px Arial';
    ctx.fillStyle = dark ? '#fff' : '#191b25';
    ctx.fillText(value, x, y, width);
  }
  print(area + ' · ' + t(state.seat + '_l'), 20, 32, 20, 560);
  async function portrait(src, x, y, radius) {
    if (!src) return false;
    const img = await cardImage(src).catch(() => null);
    if (!img) return false;
    const side = Math.min(img.width, img.height);
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, (img.width-side)/2, (img.height-side)/2, side, side,
      x-radius, y-radius, radius*2, radius*2);
    ctx.restore();
    return true;
  }
  const mapImage = await cardImage(source);
  ctx.drawImage(mapImage, 0, 180, 600, height);
  // Check alpha before adding the opaque JPEG background.
  const pixels = ctx.getImageData(0, 360, 1200, height*2).data;
  if (!pixels.some((v,i) => i % 4 === 3 && v > 64)) throw Error('Blank map');
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 600, canvas.height/2);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#aaa';
  if (cards.length) ctx.fillRect(20, 136, 560, 10);
  await Promise.all(cards.map(async (c,i) => {
    const x = i ? 510 : 90, align = i ? 'right' : 'left';
    print(c.label, x, 58, 12, 195, align);
    print(c.name, x, 78, 16, 195, align);
    print(c.percent, x, 104, 24, 195, align);
    print(c.votes, x, 123, 14, 195, align);
    ctx.fillStyle = c.color;
    ctx.fillRect(i ? 580-c.width*5.6 : 20, 136, c.width*5.6, 10);
    const center = i ? 550 : 50;
    if (!await portrait(c.photo, center, 90, 30)) print(initials(c.name), center, 98, 22, 60, 'center');
  }));
  print(summary, 300, cards.length ? 167 : 104, 15, 560, 'center');
  print([mapTitle, legendText].filter(Boolean).join(' · '), 20, height+210, 16, 560);
  await Promise.all(parties.map(async (p,i) => {
    const x = 20 + (i%4)*140, y = height+237+32*Math.floor(i/4);
    ctx.fillStyle = p.color;
    ctx.fillRect(x, y-11, 14, 14);
    await portrait(p.logo, x+29, y-5, 10);
    print(p.name, x+44, y, 14, 92);
  }));
  print(sw ? 'KITI.CO.KE · Matokeo yasiyo rasmi' : 'KITI.CO.KE · Unofficial results', 20, canvas.height/2-26, 14, 560);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95));
  if (!blob?.size || blob.type !== 'image/jpeg') throw Error('JPEG encoding failed');
  return blob;
}

main().then(() => {
  document.documentElement.classList.add('home-ready');
}).catch(() => {
  document.getElementById('basicHome').setAttribute('role', 'alert');
});


mountPublished();
