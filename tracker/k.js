// Kiti tracking script. Source file: `npm run script` makes the small public/k.js from it.
(function(w,d,l,n){
  var me=d.currentScript||d.querySelector('script[data-site][src*="/k.js"]'),site=me&&me.getAttribute('data-site');
  if(!site||w.__kiti)return;w.__kiti=1;
  var api=me.getAttribute('data-api')||new URL(me.src,l.href).origin+'/api/event',old=w.kiti&&w.kiti.q||[],vid,sid,root='',seen,active=Date.now(),on=0,store='kiti_from',about={},said={},here,since,shown=0;
  function read(k){var m=d.cookie.match('(?:^|; )'+k+'=([^;]*)');return m&&m[1]}
  function write(k,v,age){d.cookie=k+'='+v+';path=/;max-age='+age+';samesite=lax'+(root&&';domain='+root)+(l.protocol=='https:'?';secure':'')}
  function id(){var b=w.crypto.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;return Array.from(b,function(x){return(x+256).toString(16).slice(1)}).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/,'$1-$2-$3-$4-')}
  // The widest domain that accepts a cookie, so shop.example.com and example.com share one visitor.
  function widest(){var p=l.hostname.split('.'),i=p.length-1;while(i--){root=p.slice(i).join('.');write('kiti_t',1,9);if(read('kiti_t')){write('kiti_t','',0);return}}root=''}
  function who(){vid=read('kiti_vid')||vid||id();sid=read('kiti_sid')||(Date.now()-active<18e5&&sid)||id();write('kiti_vid',vid,31536e3);write('kiti_sid',sid,1800);active=Date.now()}
  function send(kind,name,props){
    if(!on)return;
    if(kind=='ping'){if(!read('kiti_sid')&&!sid)return}else who();
    var b=JSON.stringify({site:site,kind:kind,name:name,props:props,vid:vid,sid:sid,url:(here||l.href).slice(0,1500),ref:d.referrer.slice(0,500),x:about});
    if(!(n.sendBeacon&&n.sendBeacon(api,b)))w.fetch&&fetch(api,{method:'POST',body:b,keepalive:true,mode:'no-cors'}).catch(function(){})
  }
  // Rough facts about the phone, the same for thousands of people. Never a fingerprint: the battery is only one of three bands.
  function look(){
    var c=n.connection,u=n.userAgentData;about.w=w.innerWidth;about.l=n.language;
    if(c&&/^(wifi|cellular)$/.test(c.type))about.n=c.type+' '+c.effectiveType;
    try{n.getBattery&&n.getBattery().then(function(b){about.b=b.level<.2?1:b.level<.5?2:3},function(){});
      u&&u.getHighEntropyValues&&u.getHighEntropyValues(['model']).then(function(v){about.m=v.model},function(){});
      new PerformanceObserver(function(r){r.getEntries().forEach(function(e){about.t=Math.round(e.startTime)})}).observe({type:'largest-contentful-paint',buffered:true})}catch(x){}
    // One more message after four seconds, when these answers are in.
    setTimeout(function(){d.visibilityState=='visible'&&send('ping')},4e3)
  }
  function depth(){var h=d.documentElement;about.s=Math.max(about.s||0,Math.min(100,Math.round((w.scrollY+w.innerHeight)/h.scrollHeight*100)))}
  /** Seconds this page was really on the screen. */
  function stay(){if(since){shown+=Date.now()-since;since=0}about.v=Math.min(3600,Math.round(shown/1000));if(d.visibilityState!='hidden')since=Date.now()}
  // The page before gets its clicks and seconds first, then the new page starts at zero.
  function page(){if(seen!==l.pathname){if(seen){stay();send('ping')}seen=l.pathname;here=l.href;shown=0;since=Date.now();about.c=about.v=0;send('page')}}
  /** The product a button belongs to: the product link in the same card, or else the product page itself. */
  function product(t){
    var i=0,a,r=/\/(?:products?|item)\/([^\/?#]+)/,m;
    for(;t&&t.querySelector&&t!=d.body&&i++<7;t=t.parentElement){a=t.matches('a[href]')?[t]:t.querySelectorAll('a[href*="/product"],a[href*="/item/"]');var s={},k,c=0;Array.prototype.forEach.call(a,function(x){m=r.exec(x.pathname||'');if(m&&!s[m[1]]){s[k=m[1]]=1;c++}});if(c==1)return{product:k};if(c)break}
    m=r.exec(l.pathname);return m&&{product:m[1]}
  }
  /** The shop's own code may report the same step. Then it counts once. */
  function goal(name,props){if(/cart|checkout/.test(name)){if(Date.now()-said[name]<1500)return;said[name]=Date.now()}send('goal',(''+name).toLowerCase().replace(/[^a-z0-9_:-]+/g,'_').slice(0,64),props)}
  function tagged(el){
    var p={},c=0,i,a;for(i=0;i<el.attributes.length;i++){a=el.attributes[i];if(!a.name.indexOf('data-kiti-goal-')&&c++<10)p[a.name.slice(15).replace(/-/g,'_')]=a.value.slice(0,255)}
    goal(el.getAttribute('data-kiti-goal'),p)
  }
  function click(e){
    var t=e.target,b=t.closest&&t.closest('button,a,input[type=submit],[role=button]'),s=b&&(b.getAttribute('aria-label')||b.innerText||b.value||'').trim().slice(0,200),g=t.closest&&t.closest('[data-kiti-goal]:not(form)'),a=t.closest&&t.closest('a[href]'),h,u;
    if(b)about.c++;if(g)tagged(g);
    else if(s&&(/^add\b.*\b(cart|basket|bag)$/i.test(s)||/^buy\b/i.test(s)&&!/^buy\b.*\?$/.test(s)&&b.tagName!='A'))goal('add_to_cart',product(b));
    else if(s&&/^(proceed to |go to |secure )?check ?out\b|^place (my |your )?order/i.test(s))goal('checkout');
    if(!a)return;h=a.href;
    if(/^tel:/i.test(h))return goal('call_click',product(a));if(/^mailto:/i.test(h))return goal('email_click');
    if(/^(whatsapp:|https?:\/\/(wa\.me|(api|web|chat)\.whatsapp\.com)\/)/i.test(h))return goal('whatsapp_click',product(a));
    try{u=new URL(h)}catch(x){return}
    if(!/^http/.test(u.protocol))return;
    if(/\.(pdf|zip|xlsx?|docx?|pptx?|csv|apk)$/i.test(u.pathname))goal('download',{file:u.pathname.split('/').pop().slice(0,255)});
    else if(u.hostname.replace(/^www\./,'')!=l.hostname.replace(/^www\./,''))goal('outbound',{to:u.hostname})
  }
  function start(){
    if(on)return;on=1;widest();
    // A new ad or tagged link starts a new visit. Reloading the same address does not.
    if(/[?&](utm_source|gclid|gbraid|wbraid|fbclid|ttclid|msclkid|twclid|srsltid)=/.test(l.search))try{if(w.sessionStorage.getItem(store)!=l.search){w.sessionStorage.setItem(store,l.search);write('kiti_sid','',0)}}catch(x){}
    look();page();
    ['pushState','replaceState'].forEach(function(k){var f=w.history[k];w.history[k]=function(){var r=f.apply(this,arguments);setTimeout(page,0);return r}});
    w.addEventListener('popstate',page);d.addEventListener('click',click,true);
    d.addEventListener('submit',function(e){var f=e.target;f.hasAttribute&&f.hasAttribute('data-kiti-goal')&&tagged(f)},true);
    ['pointerdown','keydown','scroll'].forEach(function(k){w.addEventListener(k,function(){active=Date.now();k=='scroll'&&depth()},{passive:true,capture:true})});
    d.addEventListener('visibilitychange',function(){stay();d.visibilityState=='hidden'&&send('ping')});
    setInterval(function(){if(d.visibilityState=='visible'&&Date.now()-active<6e5){write('kiti_sid',sid,1800);stay();send('ping')}},6e4)
  }
  function kiti(name,props){if(name=='consent')start();else goal(name,props)}
  kiti.meta=function(){return{kiti_visitor_id:vid,kiti_session_id:sid}};
  try{if(/[?&]kiti=ignore/.test(l.search))w.localStorage.setItem('kiti_ignore',1);if(w.localStorage.getItem('kiti_ignore'))site=0}catch(x){}
  w.kiti=kiti;
  if(!site||n.webdriver||n.globalPrivacyControl)return;
  function go(){if(me.getAttribute('data-consent')!='wait')start();old.forEach(function(a){kiti.apply(null,a)})}
  d.prerendering?d.addEventListener('prerenderingchange',go,{once:true}):go()
})(window,document,location,navigator);
