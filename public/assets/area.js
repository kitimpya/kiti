// County, constituency and ward pages: mini map, live contest status and a results simulation.
import { initShell, $, esc, fmt, rpc, cached, icon } from './common.js';
import { KenyaMap, loadCounties, loadConstituencies, loadWards } from './map.js';
import { areaSimulator, presidentialSimulator } from './sim.js';

const cfg = JSON.parse($('#areaData')?.textContent || '{}');
window.KITI_NOMINATE = { seat: cfg.seats?.[0], area: cfg.code };
initShell();

async function miniMap() {
  const svg = $('#miniMap'); if (!svg || !cfg.level) return;
  const go = code => { const u = cfg.links?.[code]; if (u) location.href = u; };
  const map = new KenyaMap(svg, { onPick: f => go(cfg.level === 'county' ? 'C' + f.code : 'W' + f.code), names: f => cfg.names?.[f.constituency ? 'W' + f.code : 'C' + f.code] || f.name });
  try {
    const counties = await loadCounties();
    if (cfg.level === 'county') {
      const consts = (await loadConstituencies()).filter(f => f.county === cfg.code);
      map.render({ main: consts, ctx: counties.filter(f => f.code !== cfg.code), level: 'county', labels: true, fitTo: counties.find(f => f.code === cfg.code)?.bbox });
    } else {
      const wards = (await loadWards(cfg.county)).filter(f => 'C' + f.constituency === (cfg.level === 'ward' ? cfg.constituency : cfg.code));
      const consts = (await loadConstituencies()).filter(f => f.county === cfg.county);
      const self = cfg.level === 'ward' ? cfg.code.slice(1) : null;
      map.render({ main: wards, ctx: consts.filter(f => 'C' + f.code !== (cfg.level === 'ward' ? cfg.constituency : cfg.code)), level: 'constituency', labels: true, selected: self,
        fitTo: consts.find(f => 'C' + f.code === (cfg.level === 'ward' ? cfg.constituency : cfg.code))?.bbox });
    }
  } catch { svg.replaceWith(Object.assign(document.createElement('p'), { className: 'dim', textContent: 'Map could not load.' })); }
}

async function liveStatus() {
  const box = $('#liveContests'); if (!box) return;
  const L = { president: 'President', governor: 'Governor', senator: 'Senator', woman_rep: 'Woman Representative', mp: 'Member of Parliament', mca: 'Member of County Assembly' };
  const rows = await Promise.all(cfg.seats.filter(s => s !== 'president').map(async s => {
    const c = await cached(`contest:${s}:${cfg.code}`, () => rpc('kiti_contest', { p_seat: s, p_area: cfg.code }), 60000).catch(() => null);
    const pub = c?.published_rounds || [];
    const last = pub[0];
    return `<li class="person"><div class="who"><strong>${esc(L[s])}</strong><small>${!c?.contest ? 'No KITI round has opened for this seat yet.' : `${esc(c.contest.status)} · ${c.entries.length} aspirants in the race`}${last ? ` · latest published round ${last.number}: ${fmt(last.total_ballots)} ballots` : ''}</small></div>
      <a class="btn sm ghost" href="/#seat=${s}&area=${esc(cfg.code)}">${icon('map', 'sm')}Open</a></li>`;
  }));
  box.innerHTML = `<ul class="people">${rows.join('')}</ul>`;
}

async function sim() {
  const root = $('#simRoot'); if (!root) return;
  if (cfg.president) {
    const svg = $('#presMap'); const A = await fetch('/data/areas.json').then(r => r.json());
    const votersByCounty = {}; const kc = Object.fromEntries(A.constituencies.map(c => [c[0], c[2]]));
    for (const w of A.wards) { const c = kc[w[2]]; votersByCounty[c] = (votersByCounty[c] || 0) + (w[3] || 0); }
    const counties = await loadCounties();
    const names = Object.fromEntries(A.counties);
    const map = new KenyaMap(svg, { onPick: () => {}, names: f => names[f.code] || f.name });
    map.render({ main: counties, level: 'country', labels: true });
    presidentialSimulator({ root, map, counties, votersByCounty, preset: cfg.preset || [] });
    return;
  }
  areaSimulator({ root, areaCode: cfg.code, areaName: cfg.name, seats: cfg.seats, voters: cfg.voters });
}
miniMap(); liveStatus(); sim();
