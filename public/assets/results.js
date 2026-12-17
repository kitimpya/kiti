import { initShell, $, esc, fmt, rpc } from './common.js';
initShell();
import { card, seats, pages } from './round-cards.js';
const options = Object.entries(seats).map(([k,v]) => `<option value="${k}">${v}</option>`).join('');
const root = $('#resultsRoot');
root.innerHTML = `<div class="result-switch" role="group" aria-label="Results view">
<button data-mode="published">Published rounds</button><button data-mode="live">Live results</button></div>
<div id="filters"></div><div id="output" aria-live="polite"></div>`;
const filters = $('#filters'), out = $('#output');
let generation = 0, timer, current, selection = 'president', area = 'KE', areas;
const empty = (heading,body,actions='') => `<div class="card result-empty"><svg width="84" height="62" viewBox="0 0 84 62" aria-hidden="true"><g stroke="currentColor" stroke-width="2"><rect x="10" y="30" width="16" height="22" rx="4" fill="var(--sky)"/><rect x="34" y="7" width="16" height="45" rx="4" fill="var(--lime)"/><rect x="58" y="18" width="16" height="34" rx="4" fill="var(--sun)"/><path d="M4 56H80"/></g></svg>
<h2>${esc(heading)}</h2><p>${esc(body)}</p><div class="result-actions">${actions}</div></div>`;
async function show(mode) {
  current=mode;
  const id=++generation;
  clearTimeout(timer);
  root.querySelectorAll('.result-switch button').forEach(b=>b.setAttribute('aria-pressed',String(mode===b.dataset.mode)));
  out.onclick=null;
  filters.innerHTML='';
  out.innerHTML='<p class="result-note">Loading results…</p>';
  try {
    if(mode==='published'){
      const data=await rpc('kiti_results_index');
      if(id!==generation)return;
      if(data.paused){out.innerHTML=empty('Publication paused',data.reason||'Please check again later.');return;}
      if(!data.contests.length){
        out.innerHTML=empty('No published rounds yet','Follow the current round while you wait for the first published results.',
          '<button class="btn lime" data-mode="live">View live results</button><a class="btn ghost" href="/">Explore the map</a>');return;
      }
      filters.innerHTML=`<input class="field" type="search" aria-label="Search results" placeholder="Search area, aspirant or party"><select aria-label="Filter by seat" class="field"><option value="">All seats</option>${options}</select><button class="btn ghost" data-reset>Reset</button>`;
      // Keep the existing order within each group before filtering and pagination.
      data.contests.sort((a,b)=>Number(b.seat==='president')-Number(a.seat==='president'));
      function filter(){
        const q=$('input',filters).value.trim().toLowerCase(), seat=$('select',filters).value;
        const pairs=data.contests.filter(c=>!seat||seat===c.seat).flatMap(c=>c.rounds.filter(r=>
          !q||[c.area,...r.results.flatMap(x=>[x.name,x.party])].join(' ').toLowerCase().includes(q)
        ).map(r=>[c,r]));
        pages(out,pairs,6,empty('No matching rounds','Try another area, name or seat.'));
      }
      filters.oninput=filter;
      $('[data-reset]',filters).onclick=()=>{ $('input',filters).value=''; $('select',filters).value=''; filter(); };
      filter();return;
    }
    filters.oninput=null;
    filters.innerHTML=`<select class="field" aria-label="Live seat" id="seatSelect">${options}</select><select class="field" aria-label="Area" id="areaSelect" hidden></select><button class="btn ghost" data-refresh>Refresh</button>`;
    $('#seatSelect').value=selection;
    $('#seatSelect').onchange=e=>{selection=e.target.value;area=null;show('live');};
    if(selection!=='president'){
      areas ??= await fetch('/data/areas.json').then(r=>r.json());
      if(id!==generation)return;
      const [list,prefix]=selection==='mp'?[areas.constituencies,'C']:selection==='mca'?[areas.wards,'W']:[areas.counties,''];
      const select=$('#areaSelect');
      select.hidden=false;
      select.innerHTML='<option value="">Choose area</option>'+list.map(([code,name])=>`<option value="${prefix}${esc(code)}">${esc(name)} (${esc(code)})</option>`).join('');
      select.value=area||'';
      select.onchange=()=>{area=select.value;show('live');};
      if(!area){out.innerHTML=empty('Choose an area','Select an area to see this race.');return;}
    }else area='KE';
    async function refresh(){
      if(id!==generation)return;
      if(!document.hidden){
        const d=await rpc('kiti_contest',{p_seat:selection,p_area:area}).catch(()=>null);
        if(id!==generation)return;
        if(!d){out.innerHTML=empty('Could not load live results','Use Refresh to try again.');timer=setTimeout(refresh,45000);return;}
        const live=d.live;
        if(!live?.rows || !d.current_round?.is_open) out.innerHTML=empty('Live results unavailable','There are no public live totals for this race right now.','<a class="btn ghost" href="/">Explore the map</a>');
        else {
          const name=area==='KE'?'Kenya':$('#areaSelect').selectedOptions[0].textContent;
          const results=live.rows.map(x=>({...x,votes_in:x.in,votes_out:x.out})).sort((a,b)=>b.votes_in-a.votes_in);
          const first = [...out.querySelectorAll('[data-candidate]')].findIndex(row=>!row.hidden);
          const page = Math.max(0,Math.floor(Math.min(first,results.length-1)/5));
          out.innerHTML=`<p class="result-note">Updated ${new Date().toLocaleTimeString('en-GB',{timeZone:'Africa/Nairobi'})} EAT · Refreshes every 45 seconds</p>`+
            card({seat:selection,area:name,area_code:area},{number:d.current_round.number,total_ballots:live.total,results},true,page);
        }
      }
      timer=setTimeout(refresh,45000);
    }
    await refresh();
  }catch{if(id===generation)out.innerHTML=empty('Could not load results','Check your connection and try again.','<button class="btn ghost" data-refresh>Retry</button>');}
}
root.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(b?.dataset.mode)show(b.dataset.mode);
  else if(b?.hasAttribute('data-refresh'))show(current);
});
show('published');
