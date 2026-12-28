// Kiti tracking script. Source file: `npm run script` makes the small public/k.js from it.
(function(w,d,l,n){
  var me=d.currentScript||d.querySelector('script[data-site][src*="/k.js"]'),site=me&&me.getAttribute('data-site');
  if(!site||w.__kiti)return;w.__kiti=1;
  var api=me.getAttribute('data-api')||new URL(me.src,l.href).origin+'/api/event',old=w.kiti&&w.kiti.q||[],vid,sid,root='',seen,active=Date.now(),on=0,store='kiti_from';
  function read(k){var m=d.cookie.match('(?:^|; )'+k+'=([^;]*)');return m&&m[1]}
  function write(k,v,age){d.cookie=k+'='+v+';path=/;max-age='+age+';samesite=lax'+(root&&';domain='+root)+(l.protocol=='https:'?';secure':'')}
  function id(){var b=w.crypto.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;return Array.from(b,function(x){return(x+256).toString(16).slice(1)}).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/,'$1-$2-$3-$4-')}
  // The widest domain that accepts a cookie, so shop.example.com and example.com share one visitor.
  function widest(){var p=l.hostname.split('.'),i=p.length-1;while(i--){root=p.slice(i).join('.');write('kiti_t',1,9);if(read('kiti_t')){write('kiti_t','',0);return}}root=''}
  function who(){vid=read('kiti_vid')||vid||id();sid=read('kiti_sid')||(Date.now()-active<18e5&&sid)||id();write('kiti_vid',vid,31536e3);write('kiti_sid',sid,1800);active=Date.now()}
  function send(kind,name,props){
    if(!on)return;
    if(kind=='ping'){if(!read('kiti_sid')&&!sid)return}else who();
    var b=JSON.stringify({site:site,kind:kind,name:name,props:props,vid:vid,sid:sid,url:l.href.slice(0,1500),ref:d.referrer.slice(0,500)});
    if(!(n.sendBeacon&&n.sendBeacon(api,b)))w.fetch&&fetch(api,{method:'POST',body:b,keepalive:true,mode:'no-cors'}).catch(function(){})
  }
  function page(){if(seen!==l.pathname){seen=l.pathname;send('page')}}
  function goal(name,props){send('goal',(''+name).toLowerCase().replace(/[^a-z0-9_:-]+/g,'_').slice(0,64),props)}
  function tagged(el){
    var p={},c=0,i,a;for(i=0;i<el.attributes.length;i++){a=el.attributes[i];if(!a.name.indexOf('data-kiti-goal-')&&c++<10)p[a.name.slice(15).replace(/-/g,'_')]=a.value.slice(0,255)}
    goal(el.getAttribute('data-kiti-goal'),p)
  }
  function click(e){
    var t=e.target,g=t.closest&&t.closest('[data-kiti-goal]:not(form)'),a=t.closest&&t.closest('a[href]'),h,u;
    if(g)tagged(g);if(!a)return;h=a.href;
    if(/^tel:/i.test(h))return goal('call_click');if(/^mailto:/i.test(h))return goal('email_click');
    if(/^(whatsapp:|https?:\/\/(wa\.me|(api|web|chat)\.whatsapp\.com)\/)/i.test(h))return goal('whatsapp_click');
    try{u=new URL(h)}catch(x){return}
    if(!/^http/.test(u.protocol))return;
    if(u.hostname=='buy.stripe.com'&&vid&&!u.searchParams.has('client_reference_id')){u.searchParams.set('client_reference_id',vid+'_'+sid);a.href=u.href}
    if(/\.(pdf|zip|xlsx?|docx?|pptx?|csv|apk)$/i.test(u.pathname))goal('download',{file:u.pathname.split('/').pop().slice(0,255)});
    else if(u.hostname.replace(/^www\./,'')!=l.hostname.replace(/^www\./,''))goal('outbound',{to:u.hostname})
  }
  function start(){
    if(on)return;on=1;widest();
    // A new ad or tagged link starts a new visit. Reloading the same address does not.
    if(/[?&](utm_source|gclid|gbraid|wbraid|fbclid|ttclid|msclkid|twclid|srsltid)=/.test(l.search))try{if(w.sessionStorage.getItem(store)!=l.search){w.sessionStorage.setItem(store,l.search);write('kiti_sid','',0)}}catch(x){}
    page();
    ['pushState','replaceState'].forEach(function(k){var f=w.history[k];w.history[k]=function(){var r=f.apply(this,arguments);setTimeout(page,0);return r}});
    w.addEventListener('popstate',page);d.addEventListener('click',click,true);
    d.addEventListener('submit',function(e){var f=e.target;f.hasAttribute&&f.hasAttribute('data-kiti-goal')&&tagged(f)},true);
    ['pointerdown','keydown','scroll'].forEach(function(k){w.addEventListener(k,function(){active=Date.now()},{passive:true,capture:true})});
    d.addEventListener('visibilitychange',function(){d.visibilityState=='hidden'&&send('ping')});
    setInterval(function(){if(d.visibilityState=='visible'&&Date.now()-active<6e5){write('kiti_sid',sid,1800);send('ping')}},6e4)
  }
  function kiti(name,props){if(name=='consent')start();else goal(name,props)}
  kiti.id=function(){return{visitor_id:vid,session_id:sid}};
  try{if(/[?&]kiti=ignore/.test(l.search))w.localStorage.setItem('kiti_ignore',1);if(w.localStorage.getItem('kiti_ignore'))site=0}catch(x){}
  w.kiti=kiti;
  if(!site||n.webdriver||n.globalPrivacyControl)return;
  function go(){if(me.getAttribute('data-consent')!='wait')start();old.forEach(function(a){kiti.apply(null,a)})}
  d.prerendering?d.addEventListener('prerenderingchange',go,{once:true}):go()
})(window,document,location,navigator);
