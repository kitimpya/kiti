import {initShell,rpc,toast} from './common.js';
initShell();
const form=document.querySelector('#filters');
const cards=[...document.querySelectorAll('#profiles article')];
const filters=[...form.querySelectorAll('select')];
const wide=matchMedia('(min-width: 761px)');
const expand=()=>{form.querySelector('details').open=wide.matches;};
if (wide.addEventListener) wide.addEventListener('change',expand);
else if (wide.addListener) wide.addListener(expand);
expand();
for(const field of filters){
  const values=new Set(cards.map(c=>c.dataset[field.name]).filter(Boolean));
  for(const value of [...values].sort()) field.add(new Option(value,value));
}
function filter(){
  const query=form.elements.term.value.trim().toLowerCase();
  let count=0;
  for(const card of cards){
    card.hidden=!(card.querySelector('a').textContent.toLowerCase().includes(query) &&
      filters.every(f=>!f.value||card.dataset[f.name]===f.value));
    if(!card.hidden) count++;
  }
  document.querySelector('#matches').textContent=count ? count+' of '+cards.length+' leaders' : 'No matches. Try clearing filters.';
}
form.oninput=filter;
form.onreset=()=>setTimeout(filter);
form.onsubmit=e=>e.preventDefault();
filter();

const info=document.querySelector('#voteInfo');
let state, busy=false, timer;
function render(){
  for(const card of cards){
    const slug=card.querySelector('[data-report]').dataset.report;
    const choice=state?.votes?.[slug];
    for(const button of card.querySelectorAll('[data-vote]')){
      const positive=button.dataset.vote==='in';
      button.disabled=busy||!state||!!choice||(positive&&state.used);
      button.textContent=(choice===button.dataset.vote?'✓ Voted ':'Vote ')+(positive?'In':'Out');
    }
  }
}
async function update(args={}){
  if(busy)return;
  clearTimeout(timer);
  busy=true;
  render();
  info.textContent=args.p_slug?'Saving vote…':'Checking voting…';
  try{
    state=await rpc('kiti_directory_vote',args);
    if(args.p_slug)toast('Vote recorded.');
    const end=new Date(state.closes);
    info.textContent=(state.used?'Vote In used':'One Vote In available')+' · Closes '+end.toLocaleTimeString('en-KE',{timeZone:'Africa/Nairobi',hour:'numeric',minute:'2-digit'})+' EAT';
    timer=setTimeout(()=>update(),Math.min(2147483647,Math.max(5000,end-Date.now()+500)));
  }catch(e){
    state=null;
    info.textContent=e.message+' ';
    const retry=document.createElement('button');
    retry.textContent='Check again';
    retry.className='btn ghost';
    retry.onclick=()=>update();
    info.append(retry);
  }finally{busy=false;render();}
}
document.querySelector('#profiles').onclick=e=>{
  const b=e.target.closest('[data-vote]');
  if(!b||busy||!state||b.disabled)return;
  const person=b.closest('article').querySelector('[data-report]').dataset;
  if(confirm(b.textContent+' — '+person.reportTitle+'? This choice is final for this round.'))
    update({p_round:state.round,p_slug:person.report,p_choice:b.dataset.vote});
};
update();

