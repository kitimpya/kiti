// Results simulations. Everything here runs in the browser from the user's own inputs.
// Nothing is saved and nothing is presented as a poll, prediction or result.
import { $, $$, esc, fmt, rpc, cached, icon, toast } from './common.js';

const COLORS = ['#74e105', '#ff6b4a', '#58c8ff', '#ffd23f'];
const SEAT_L = { president: 'President', governor: 'Governor', senator: 'Senator', woman_rep: 'Woman Representative', mp: 'Member of Parliament', mca: 'Member of County Assembly' };
const enc = o => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/=+$/, '');
const dec = s => { try { return JSON.parse(decodeURIComponent(escape(atob(s)))); } catch { return null; } };

// ---------------------------------------------------------------- area simulator
// opts: { root, areaCode, areaName, seats:[...], voters }
export async function areaSimulator({ root, areaCode, areaName, seats, voters }) {
  const saved = dec(new URLSearchParams(location.hash.slice(1)).get('sim') || '');
  const state = saved && seats.includes(saved.seat) ? saved : { seat: seats[0], turnout: 60, cands: null };
  const parties = await cached('parties', () => rpc('kiti_parties'), 3600e3).catch(() => ({ full: [] }));

  async function loadCands(seat) {
    try {
      const c = await cached(`contest:${seat}:${areaCode}`, () => rpc('kiti_contest', { p_seat: seat, p_area: areaCode }), 60000);
      if (c?.entries?.length) return { from: 'aspirants', list: c.entries.slice(0, 4).map((e, i) => ({ name: e.name, party: e.party || '', share: Math.round(100 / Math.min(4, c.entries.length)) })), published: c.published_rounds || [] };
      return { from: 'blank', list: null, published: c?.published_rounds || [] };
    } catch { return { from: 'blank', list: null, published: [] }; }
  }
  let source = await loadCands(state.seat);
  if (!state.cands) state.cands = source.list || [{ name: 'Candidate A', party: '', share: 50 }, { name: 'Candidate B', party: '', share: 50 }];

  function normalise(changed) {
    const total = state.cands.reduce((a, c) => a + c.share, 0);
    if (total === 100) return;
    const others = state.cands.filter((_, i) => i !== changed);
    const rest = 100 - state.cands[changed].share; const otherSum = others.reduce((a, c) => a + c.share, 0) || 1;
    others.forEach(c => { c.share = Math.max(0, Math.round(c.share / otherSum * rest)); });
    const diff = 100 - state.cands.reduce((a, c) => a + c.share, 0);
    const fix = state.cands.findIndex((_, i) => i !== changed); if (fix >= 0) state.cands[fix].share += diff;
  }
  function render() {
    const cast = Math.round((voters || 0) * state.turnout / 100);
    const rows = state.cands.map((c, i) => ({ ...c, i, votes: Math.round(cast * c.share / 100) })).sort((a, b) => b.votes - a.votes);
    const lead = rows[0], second = rows[1];
    const tie = second && lead.votes === second.votes;
    root.innerHTML = `
      <div class="card"><div class="card-b">
        <p class="label">${icon('scale', 'sm')} results simulation</p>
        <h2 style="font-size:26px">${esc(areaName)}: simulate a race</h2>
        <p class="small dim" style="margin-top:6px">Set your own turnout and vote shares to see how the numbers could add up. <b>This is a simulation, not a poll, prediction or result.</b> ${source.from === 'aspirants' ? 'Contestants are the approved KITI aspirants for this contest.' : 'No approved aspirants yet, so the candidates are placeholders you can rename.'}</p>
        <div class="tabs" role="group" aria-label="Seat" style="margin:12px 0">${seats.map(s => `<button class="chip" type="button" data-sseat="${s}" aria-pressed="${s === state.seat}">${esc(SEAT_L[s])}</button>`).join('')}</div>
        <div class="simbar" aria-hidden="true">${rows.map(r => `<span style="width:${r.share}%;background:${COLORS[r.i]}" title="${esc(r.name)} ${r.share}%"></span>`).join('')}</div>
        <label class="simrow"><span>Turnout <b>${state.turnout}%</b> of ${fmt(voters)} registered voters (IEBC 2022)</span>
          <input type="range" min="20" max="95" value="${state.turnout}" data-turnout aria-label="Turnout percentage"></label>
        <div class="simcands">${state.cands.map((c, i) => `
          <div class="simcand" style="--c:${COLORS[i]}">
            <div class="simcand-h"><i class="swatch" aria-hidden="true"></i>
              <input class="field" value="${esc(c.name)}" data-name="${i}" aria-label="Candidate ${i + 1} name" maxlength="60" ${source.from === 'aspirants' ? 'readonly' : ''}>
              <select class="field" data-party="${i}" aria-label="Candidate ${i + 1} party" ${source.from === 'aspirants' ? 'disabled' : ''}><option value="">Independent / none</option>${parties.full.map(p => `<option ${p.abbreviation === c.party ? 'selected' : ''}>${esc(p.abbreviation)}</option>`).join('')}</select>
              ${state.cands.length > 2 && source.from !== 'aspirants' ? `<button class="btn sm sq ghost" type="button" data-remove="${i}" aria-label="Remove candidate">${icon('x', 'sm')}</button>` : ''}
            </div>
            <label class="simrow"><span>Vote share <b>${c.share}%</b> · ${fmt(Math.round(cast * c.share / 100))} votes</span>
              <input type="range" min="0" max="100" value="${c.share}" data-share="${i}" aria-label="${esc(c.name)} vote share"></label>
          </div>`).join('')}</div>
        <div class="actions" style="margin-top:10px">
          ${state.cands.length < 4 && source.from !== 'aspirants' ? `<button class="btn sm" type="button" data-add>${icon('plus', 'sm')}Add candidate</button>` : ''}
          <button class="btn sm ghost" type="button" data-reset>${icon('rotate-ccw', 'sm')}Reset</button>
          <button class="btn sm ghost" type="button" data-share-sim>${icon('share-2', 'sm')}Share scenario</button>
        </div>
        <div class="simresult">
          <p class="label">simulated outcome</p>
          <p style="font-size:22px;font-weight:800;letter-spacing:-.02em">${tie ? 'Tie on these numbers' : `${esc(lead.name)} leads by ${fmt(lead.votes - (second?.votes || 0))} votes`}</p>
          <p class="small dim">${fmt(cast)} simulated votes cast. Elected by simple majority (first past the post) for ${esc(SEAT_L[state.seat])}.</p>
        </div>
        ${source.published.length ? `<p class="sect-title">published KITI rounds for this contest</p>${source.published.map(r => `<p class="small">Round ${r.number}: ${fmt(r.total_ballots)} ballots. ${esc(r.outcome || '')}</p>`).join('')}` : ''}
      </div></div>`;
    $$('[data-sseat]', root).forEach(b => b.onclick = async () => { state.seat = b.dataset.sseat; source = await loadCands(state.seat); state.cands = source.list || [{ name: 'Candidate A', party: '', share: 50 }, { name: 'Candidate B', party: '', share: 50 }]; render(); });
    $('[data-turnout]', root).oninput = e => { state.turnout = +e.target.value; render(); $('[data-turnout]', root).focus(); };
    $$('[data-share]', root).forEach(r => r.oninput = e => { const i = +e.target.dataset.share; state.cands[i].share = +e.target.value; normalise(i); render(); $(`[data-share="${i}"]`, root).focus(); });
    $$('[data-name]', root).forEach(r => r.onchange = e => { state.cands[+e.target.dataset.name].name = e.target.value.trim() || `Candidate ${+e.target.dataset.name + 1}`; render(); });
    $$('[data-party]', root).forEach(r => r.onchange = e => { state.cands[+e.target.dataset.party].party = e.target.value; });
    $$('[data-remove]', root).forEach(b => b.onclick = () => { state.cands.splice(+b.dataset.remove, 1); normalise(0); render(); });
    $('[data-add]', root)?.addEventListener('click', () => { state.cands.push({ name: `Candidate ${String.fromCharCode(65 + state.cands.length)}`, party: '', share: 0 }); render(); });
    $('[data-reset]', root).onclick = () => { state.turnout = 60; state.cands = source.list ? source.list.map(c => ({ ...c })) : [{ name: 'Candidate A', party: '', share: 50 }, { name: 'Candidate B', party: '', share: 50 }]; render(); };
    $('[data-share-sim]', root).onclick = async () => {
      const url = `${location.origin}${location.pathname}#sim=${enc(state)}`;
      history.replaceState(null, '', url);
      try { if (navigator.share) await navigator.share({ title: 'KITI simulation', text: `My simulation for ${areaName} (not a poll or result)`, url }); else { await navigator.clipboard.writeText(url); toast('Scenario link copied.'); } } catch {}
    };
  }
  render();
}

// ---------------------------------------------------------------- presidential simulator (47 counties)
// Article 138(4): winner needs more than half of all votes cast AND at least 25% of the votes in
// more than half of the counties (24 or more). Otherwise a fresh election (runoff) is held.
const LEVELS = [['safe', 'Safe', 0.70], ['likely', 'Likely', 0.60], ['leans', 'Leans', 0.55], ['tilt', 'Tilt', 0.52]];
export async function presidentialSimulator({ root, map, counties, votersByCounty, preset = [] }) {
  const saved = dec(new URLSearchParams(location.hash.slice(1)).get('psim') || '');
  const base = preset.length >= 2 ? preset.map(p => p.name) : ['Candidate A', 'Candidate B'];
  const state = saved || { names: [...base], turnout: 65, assign: {} }; // assign[code] = [candIdx, levelIdx]
  const COL = preset.length >= 2 ? [...preset.map(p => p.color || '#74e105'), ...COLORS.filter(c => !preset.some(p => p.color === c))] : COLORS;
  const info = i => preset.find(p => p.name === state.names[i]);
  const total = Object.values(votersByCounty).reduce((a, b) => a + b, 0);

  function compute() {
    const n = state.names.length; const votes = new Array(n).fill(0); const quarter = new Array(n).fill(0); let tossups = 0;
    for (const c of counties) {
      const cast = (votersByCounty[c.code] || 0) * state.turnout / 100;
      const a = state.assign[c.code]; let shares;
      if (!a) { shares = new Array(n).fill(1 / n); tossups++; }
      else { const [w, l] = a; const lead = LEVELS[l][2]; shares = new Array(n).fill((1 - lead) / (n - 1)); shares[w] = lead; }
      shares.forEach((s, i) => { votes[i] += cast * s; if (s >= 0.25) quarter[i]++; });
    }
    const cast = votes.reduce((a, b) => a + b, 0);
    return { votes, quarter, cast, tossups };
  }
  function paintMap() {
    map.gMain.querySelectorAll('path').forEach(p => {
      const code = p.dataset.code; const a = state.assign[code];
      p.style.fill = a ? COL[a[0]] : ''; p.style.fillOpacity = a ? [1, .75, .5, .32][a[1]] : '';
    });
  }
  function render() {
    const r = compute();
    const rows = state.names.map((nm, i) => ({ nm, i, v: r.votes[i], pct: r.cast ? r.votes[i] / r.cast * 100 : 0, q: r.quarter[i] }));
    const winner = rows.find(x => x.pct > 50 && x.q >= 24);
    root.innerHTML = `
      <div class="simbar big" aria-hidden="true">${rows.map(x => `<span style="width:${x.pct}%;background:${COL[x.i]}"></span>`).join('')}<i class="half" title="50% + 1"></i></div>
      <div class="simtotals">${rows.map(x => `<div style="--c:${COL[x.i]}">${info(x.i)?.photo ? `<img class="simphoto" src="${esc(info(x.i).photo)}" alt="" width="44" height="44">` : '<i class="swatch"></i>'}<input class="field" data-pname="${x.i}" value="${esc(x.nm)}" maxlength="40" aria-label="Candidate ${x.i + 1} name">
        <b>${x.pct.toFixed(1)}%</b><small>${info(x.i)?.party ? `${info(x.i).logo ? `<img class="simlogo" src="${esc(info(x.i).logo)}" alt="" width="16" height="16">` : ''}${esc(info(x.i).party)} · ` : ''}${fmt(Math.round(x.v))} votes · 25%+ in ${x.q} counties</small></div>`).join('')}</div>
      <p class="simverdict">${winner ? `${esc(winner.nm)} wins in the first round on these numbers.` : 'No candidate meets both tests: this scenario goes to a fresh election (runoff).'}</p>
      <p class="small dim">To win in the first round a candidate needs more than half of all votes cast <b>and</b> at least 25% of the votes in at least 24 counties (Constitution, Article 138(4)). ${r.tossups} counties are unassigned and split evenly.</p>
      <div class="actions" style="margin:10px 0">
        <label class="small">Turnout <b>${state.turnout}%</b> <input type="range" min="30" max="95" value="${state.turnout}" data-pturn aria-label="National turnout"></label>
        ${state.names.length < 4 ? `<button class="btn sm" type="button" data-padd>${icon('plus', 'sm')}Add candidate</button>` : ''}
        ${state.names.length > 2 ? `<button class="btn sm ghost" type="button" data-premove>Remove last</button>` : ''}
        <button class="btn sm ghost" type="button" data-preset>${icon('rotate-ccw', 'sm')}Reset map</button>
        <button class="btn sm ghost" type="button" data-pshare>${icon('share-2', 'sm')}Share map</button>
      </div>
      <p class="small dim">Click a county repeatedly to cycle: ${state.names.map((n, i) => `<span style="color:${COL[i]};font-weight:800">■</span> ${esc(n)}`).join(' / ')}, each from Safe (${LEVELS[0][2] * 100}%) to Likely, Leans and Tilt, then back to unassigned. Based on ${fmt(total)} registered voters (IEBC 2022). <b>Simulation only. Not a poll, prediction or result.</b>${preset.length >= 2 ? ` The starting match-up is a hypothetical chosen by KITI for illustration; it does not mean either person is a declared candidate.` : ''}</p>`;
    $$('[data-pname]', root).forEach(i => i.onchange = e => { state.names[+e.target.dataset.pname] = e.target.value.trim() || `Candidate ${+e.target.dataset.pname + 1}`; render(); });
    $('[data-pturn]', root).oninput = e => { state.turnout = +e.target.value; render(); $('[data-pturn]', root).focus(); };
    $('[data-padd]', root)?.addEventListener('click', () => { state.names.push(`Candidate ${String.fromCharCode(65 + state.names.length)}`); render(); });
    $('[data-premove]', root)?.addEventListener('click', () => { const k = state.names.length - 1; state.names.pop(); for (const c in state.assign) if (state.assign[c][0] === k) delete state.assign[c]; render(); paintMap(); });
    $('[data-preset]', root).onclick = () => { state.assign = {}; state.names = [...base]; render(); paintMap(); };
    $('[data-pshare]', root).onclick = async () => {
      const url = `${location.origin}${location.pathname}#psim=${enc(state)}`; history.replaceState(null, '', url);
      try { if (navigator.share) await navigator.share({ title: 'KITI presidential simulation', url }); else { await navigator.clipboard.writeText(url); toast('Map link copied.'); } } catch {}
    };
  }
  map.onPick = f => {
    const a = state.assign[f.code]; const n = state.names.length;
    if (!a) state.assign[f.code] = [0, 0];
    else if (a[1] < 3) a[1]++;
    else if (a[0] < n - 1) state.assign[f.code] = [a[0] + 1, 0];
    else delete state.assign[f.code];
    paintMap(); render();
  };
  render(); paintMap();
}
export { COLORS };
