import { esc, fmt, rpc } from './common.js';
export const seats = { president:'President', governor:'Governor', senator:'Senator', woman_rep:'Woman Representative', mp:'Member of Parliament', mca:'MCA' };
const size = 5;
function pager(kind, page, pages) {
  if (pages < 2) return '';
  return `<div class="round-pages" data-export-skip data-pages="${kind}">
    <button class="btn sm ghost" data-step="-1" ${page===0?'disabled':''}>Previous</button>
    <span aria-live="polite">${kind} ${page+1} of ${pages}</span>
    <button class="btn sm ghost" data-step="1" ${page===pages-1?'disabled':''}>Next</button></div>`;
}
export function card(c,r,live=false, page=0, home=false) {
  const rows = r.results;
  const total = Number(r.total_ballots);
  const seat = seats[c.seat] || c.seat;
  return `<article class="card result-card">
    <div class="result-top"><div><p class="label">${live?'Live results':'Published results'} · Round ${esc(r.number)} ${c.season?'· '+esc(c.season):''}</p>
    <h2>${esc(c.area)} · ${esc(seat)}</h2></div><b class="result-total">${fmt(total)} ${total===1?'ballot':'ballots'}</b></div>
    ${r.outcome?`<p class="result-note">${esc(r.outcome)}</p>`:''}
    <div class="result-row result-key"><span>Aspirant / Party</span><span>Vote in</span><span>Vote out</span></div>
    ${rows.map((x,i)=>{
      const yes = Number(x.votes_in), no = Number(x.votes_out);
      const width = n => total ? Math.min(100,100*n/total) : 0;
      return `<div class="result-row" data-candidate ${Math.floor(i/size)===page?'':'hidden'}><div><strong>${esc(x.name)}</strong><small>${esc(x.party || '—')}${x.eliminated?' · Voted out':''}</small></div>
        <b>${fmt(yes)}</b><b>${fmt(no)}</b>
        <div class="result-bar" aria-hidden="true"><i style="width:${width(yes)}%"></i><i style="width:${width(no)}%"></i></div></div>`;
    }).join('')}
    ${pager('Page',page,Math.ceil(rows.length/size))}
    <div class="result-actions" data-export-skip>${home?'<a class="btn sm ghost" href="/results/">All results</a>':`<a class="btn sm ghost" href="/#seat=${encodeURIComponent(c.seat)}&area=${encodeURIComponent(c.area_code)}">Open race</a>`}
    <button class="btn lime sm" data-jpg="${live?'live':'published'}-round-${esc(r.number)}">Download JPG</button></div></article>`;
}

export function pages(host, pairs, limit, fallback, home=false) {
  let page = 0;
  function paint() {
    host.innerHTML = pairs.length ? pairs.slice(page*limit,(page+1)*limit)
      .map(([c,r])=>card(c,r,false,0,home)).join('') +
      pager(home?'Card':'Results page',page,Math.ceil(pairs.length/limit)) : fallback;
  }
  host.onclick = e => {
    const button = e.target.closest('[data-step]');
    if (!button || button.closest('.result-card')) return;
    page += Number(button.dataset.step);
    paint();
    host.scrollIntoView({block:'start'});
    host.querySelector(':scope > .round-pages button:enabled')?.focus({preventScroll:true});
  };
  paint();
}

document.addEventListener('click', e => {
  const button = e.target.closest('.result-card [data-step]');
  if (!button) return;
  const article = button.closest('.result-card');
  const rows = [...article.querySelectorAll('[data-candidate]')];
  const page = Math.floor(rows.findIndex(row=>!row.hidden)/size) + Number(button.dataset.step);
  rows.forEach((row,i)=>{row.hidden = Math.floor(i/size)!==page;});
  const controls = button.parentElement;
  controls.querySelector('span').textContent = 'Page '+(page+1)+' of '+Math.ceil(rows.length/size);
  controls.firstElementChild.disabled = page===0;
  controls.lastElementChild.disabled = (page+1)*size>=rows.length;
  if (article.getBoundingClientRect().top<0) article.scrollIntoView({block:'start'});
});

export async function mountPublished() {
  const live = document.querySelector('.map-column .live-card');
  if (!live) return;
  const host = document.createElement('section');
  host.className = 'home-rounds';
  host.setAttribute('aria-label','Published rounds');
  live.after(host);
  try {
    const data = await rpc('kiti_results_index');
    if (data.paused) return;
    const pairs = data.contests.flatMap(c=>c.rounds.map(r=>[c,r]));
    pages(host,pairs,1,'',true);
  } catch {
    host.innerHTML = '<a class="btn ghost" href="/results/">View published results</a>';
  }
}
