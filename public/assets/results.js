import { initShell, $, esc, fmt, rpc } from './common.js';
initShell();
$('#joinBtn')?.addEventListener('click', () => { location.href = '/#join'; });
const SEAT = { president: 'President', governor: 'Governor', senator: 'Senator', woman_rep: 'Woman Representative', mp: 'Member of Parliament', mca: 'MCA' };
(async () => {
  const root = $('#resultsRoot');
  try {
    const data = await rpc('kiti_results_index');
    if (data.paused) { root.innerHTML = `<p class="notice">Results publication is paused${data.reason ? `: ${esc(data.reason)}` : ''}.</p>`; return; }
    if (!data.contests.length) { root.innerHTML = '<div class="empty"><b>No results published yet</b>Rounds have not opened. Public voting is switched off until security, privacy and legal checks are complete.</div>'; return; }
    root.innerHTML = data.contests.map(c => `<article class="card" style="margin-bottom:12px"><div class="card-b">
      <p class="label">${esc(SEAT[c.seat] || c.seat)} · ${esc(c.season)}</p><h2 style="font-size:24px">${esc(c.area)}</h2>
      ${c.rounds.map(r => `<h3 style="margin-top:12px">Round ${r.number} · ${fmt(r.total_ballots)} ballots</h3><p class="small dim">${esc(r.outcome || '')}</p>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Aspirant</th><th>Party</th><th>Vote in</th><th>Vote out</th><th></th></tr></thead><tbody>
      ${r.results.map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.party || '')}</td><td>${fmt(x.votes_in)}</td><td>${fmt(x.votes_out)}</td><td>${x.eliminated ? 'voted out' : ''}</td></tr>`).join('')}
      </tbody></table></div>`).join('')}
      <p class="small"><a href="/#seat=${esc(c.seat)}&area=${esc(c.area_code)}">Open this contest on the map</a></p></div></article>`).join('');
  } catch (e) { root.innerHTML = `<p class="dim">Results could not be loaded. ${esc(e.message)}</p>`; }
})();
