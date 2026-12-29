// Works out where a visit came from: ad click numbers first, then tags in the link, then the website or app before it.
const AI='AI',SO='Social',SE='Search',RE='Referral',AD='Paid ads';
const HOSTS=[
  [/(^|\.)(chatgpt\.com|chat\.openai\.com|openai\.com)$|^com\.openai\.chatgpt$/,'ChatGPT',AI],[/(^|\.)claude\.ai$|^com\.anthropic\.claude$/,'Claude',AI],[/^(gemini|bard)\.google\.com$|^com\.google\.android\.apps\.bard$/,'Gemini',AI],
  [/(^|\.)perplexity\.ai$|^ai\.perplexity\./,'Perplexity',AI],[/^copilot\.(microsoft\.com|cloud\.microsoft)$/,'Microsoft Copilot',AI],[/(^|\.)grok\.com$|^ai\.x\.grok$/,'Grok',AI],[/(^|\.)deepseek\.com$/,'DeepSeek',AI],[/(^|\.)meta\.ai$/,'Meta AI',AI],[/(^|\.)mistral\.ai$/,'Mistral',AI],[/(^|\.)poe\.com$/,'Poe',AI],[/(^|\.)kimi\.com$/,'Kimi',AI],[/(^|\.)qwen\.ai$/,'Qwen',AI],[/(^|\.)manus\.im$/,'Manus',AI],[/(^|\.)(you\.com|phind\.com)$/,'Other AI',AI],
  [/(^|\.)(googleadservices|googlesyndication|doubleclick)\.(com|net)$/,'Google Ads',AD],[/^(mail|accounts|docs|drive|meet|chat)\.google\./,'Google apps',RE],[/^(maps|business)\.google\./,'Google Maps',SE],[/^news\.google\./,'Google News',SE],
  [/(^|\.)google\.[a-z.]+$|^com\.google\.android\.googlequicksearchbox$/,'Google',SE],[/(^|\.)bing\.com$/,'Bing',SE],[/(^|\.)duckduckgo\.com$/,'DuckDuckGo',SE],[/(^|\.)yahoo\.[a-z.]+$/,'Yahoo',SE],[/(^|\.)(yandex\.[a-z.]+|ya\.ru)$/,'Yandex',SE],[/(^|\.)baidu\.com$/,'Baidu',SE],[/(^|\.)(ecosia\.org|search\.brave\.com|startpage\.com|qwant\.com)$/,'Other search',SE],
  [/(^|\.)instagram\.com$|^com\.instagram\.android$/,'Instagram',SO],[/(^|\.)threads\.(net|com)$/,'Threads',SO],[/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$|^com\.facebook\./,'Facebook',SO],[/(^|\.)tiktok\.com$|^com\.zhiliaoapp\.musically/,'TikTok',SO],[/(^|\.)(x\.com|twitter\.com|t\.co)$|^com\.twitter\.android$/,'X (Twitter)',SO],
  [/(^|\.)(youtube\.com|youtu\.be)$|^com\.google\.android\.youtube$/,'YouTube',SO],[/(^|\.)(whatsapp\.com|wa\.me)$|^com\.whatsapp/,'WhatsApp',SO],[/(^|\.)(t\.me|telegram\.org)$|^org\.telegram\./,'Telegram',SO],[/(^|\.)(linkedin\.com|lnkd\.in)$|^com\.linkedin\.android$/,'LinkedIn',SO],[/(^|\.)(pinterest\.[a-z.]+|pin\.it)$/,'Pinterest',SO],[/(^|\.)(reddit\.com|redd\.it)$|^com\.reddit\.frontpage$/,'Reddit',SO],[/(^|\.)snapchat\.com$/,'Snapchat',SO],[/(^|\.)bsky\.app$/,'Bluesky',SO],[/(^|\.)quora\.com$/,'Quora',SO],[/^news\.ycombinator\.com$/,'Hacker News',SO],[/(^|\.)producthunt\.com$/,'Product Hunt',SO],[/(^|\.)github\.com$/,'GitHub',RE]
];
const TAGS={google:'Google',googleads:'Google',adwords:'Google',facebook:'Facebook',fb:'Facebook',meta:'Facebook',instagram:'Instagram',ig:'Instagram',tiktok:'TikTok',x:'X (Twitter)',twitter:'X (Twitter)',youtube:'YouTube',whatsapp:'WhatsApp',wa:'WhatsApp',telegram:'Telegram',bing:'Bing',linkedin:'LinkedIn',reddit:'Reddit',pinterest:'Pinterest',snapchat:'Snapchat',producthunt:'Product Hunt',openai:'ChatGPT',chatgpt:'ChatGPT',claude:'Claude',gemini:'Gemini',perplexity:'Perplexity',copilot:'Microsoft Copilot',grok:'Grok'};
const PAID=/^(cpc|ppc|cpm|cpv|cpa|paid|paid[-_ ]?(social|search|media)|ads?|display|pmax|retargeting)$/i,adName=n=>({Google:'Google Ads',Bing:'Microsoft Ads',YouTube:'Google Ads','X (Twitter)':'X Ads'}[n]||n+' Ads');
const tidy=(v,n)=>String(v??'').replace(/[\u0000-\u001f\u007f<>]/g,' ').replace(/\S+@\S+/g,'').replace(/\s+/g,' ').trim().slice(0,n);
const known=host=>HOSTS.find(([re])=>re.test(host)),bare=h=>h.replace(/^www\./,'');

export function whereFromLink({url='',referrer='',userAgent=''}={}){
  const none={source:'Direct',channel:'Direct',campaign:'',ad:'',keyword:'',referrer:''};let page;try{page=new URL(url)}catch{return none}
  const q=page.searchParams,gid=/^\d{5,14}$/.exec(q.get('gad_campaignid')||'');
  let host='';try{host=new URL(referrer).hostname.toLowerCase()}catch{}
  if(host&&(bare(host)===bare(page.hostname)||bare(host).endsWith('.'+bare(page.hostname))||bare(page.hostname).endsWith('.'+bare(host))))host='';
  const extra={campaign:tidy(q.get('utm_campaign'),100)||(gid?'Google campaign '+gid[0]:''),ad:tidy(q.get('utm_content'),100),keyword:tidy(q.get('utm_term'),100),referrer:tidy(host,120)},out=(source,channel)=>({source,channel,...extra});
  if(['gclid','gbraid','wbraid','gad_source','gad_campaignid'].some(k=>q.has(k)))return out('Google Ads',AD);
  if(q.has('ttclid'))return out('TikTok Ads',AD);if(q.has('msclkid'))return out('Microsoft Ads',AD);if(q.has('twclid'))return out('X Ads',AD);
  const tag=tidy(q.get('utm_source')||q.get('ref')||q.get('via'),60),medium=tidy(q.get('utm_medium'),40).toLowerCase();
  if(tag){const low=tag.toLowerCase(),hit=known(low),name=TAGS[low]||hit?.[1]||tag;if(PAID.test(medium))return out(adName(name),AD);
    const ch=HOSTS.find(h=>h[1]===name)?.[2];return out(name,/e-?mail|newsletter/.test(medium+' '+low)?'Email':ch||(medium==='affiliate'||(!q.has('utm_source'))?'Affiliate or partner':medium==='qr'?'QR code':'Campaign'))}
  if(q.has('srsltid'))return out('Google Shopping (free)',SE);
  if(/Instagram/i.test(userAgent)&&(q.has('fbclid')||!host))return out('Instagram',SO);
  // Facebook marks free posts and ads the same way, so an untagged link is never called an ad.
  if(q.has('fbclid')&&!/instagram|threads/.test(host))return out('Facebook',SO);
  if(host){const h=known(host);return h?out(h[1],h[2]):out(bare(host),RE)}
  if(/FBAN|FBAV|FB_IAB/.test(userAgent))return out('Facebook',SO);if(/musical_ly|BytedanceWebview|TikTok/i.test(userAgent))return out('TikTok',SO);
  return out('Direct','Direct');
}
export function osOf(u=''){if(/iPhone|iPod/.test(u))return 'iPhone';if(/iPad/.test(u))return 'iPad';if(/Android/i.test(u))return 'Android';if(/Windows/i.test(u))return 'Windows';if(/Macintosh|Mac OS/i.test(u))return 'Mac';if(/CrOS/.test(u))return 'ChromeOS';if(/Linux|X11/.test(u))return 'Linux';return 'Other'}
export function deviceOf(u=''){if(/iPad|Tablet|PlayBook|Silk/i.test(u)||(/Android/i.test(u)&&!/Mobile/i.test(u)))return 'Tablet';if(/Mobi|iPhone|Android/i.test(u))return 'Phone';return 'Computer'}
export function browserOf(u=''){if(/Instagram/i.test(u))return 'Inside Instagram';if(/FBAN|FBAV|FB_IAB/.test(u))return 'Inside Facebook';if(/musical_ly|BytedanceWebview|TikTok/i.test(u))return 'Inside TikTok';if(/OPR\/|Opera|OPiOS|OPT\//.test(u))return 'Opera';if(/SamsungBrowser/.test(u))return 'Samsung Internet';if(/Edg/.test(u))return 'Edge';if(/Firefox|FxiOS/.test(u))return 'Firefox';if(/CriOS|Chrome\//.test(u))return 'Chrome';if(/Safari\//.test(u))return 'Safari';return 'Other'}
/** Only the maker of the phone. The exact model is not kept. */
const MAKERS=[[/iphone|ipad|ipod|macintosh/i,'Apple'],[/\b(SM|GT|SAMSUNG|SHV|SC)[- ]/i,'Samsung'],[/tecno/i,'Tecno'],[/infinix/i,'Infinix'],[/\bitel\b/i,'itel'],[/redmi|poco|xiaomi|\bmi \w|\bM?2\d{3}[A-Z0-9]{4,}/i,'Xiaomi'],[/\bRMX\d|realme/i,'realme'],[/\bCPH\d|oppo/i,'OPPO'],[/\bV\d{4}\b|vivo/i,'vivo'],[/oneplus/i,'OnePlus'],[/pixel/i,'Google Pixel'],[/huawei|honor/i,'Huawei or Honor'],[/nokia|\bTA-\d{4}/i,'Nokia'],[/moto|\bXT\d{4}/i,'Motorola'],[/villaon|oking|neon ray|\bfreeyond/i,'Other phone']];
export function brandOf(ua='',model=''){const s=model+' '+ua;for(const [r,n] of MAKERS)if(r.test(r===MAKERS[0][0]?ua:s))return n;return /Android/i.test(ua)?(model?'Other phone':''):''}
