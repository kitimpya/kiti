// Decides if a website is Verified (yes), Unverified (no), or if this look told us nothing new (null).
// `code` comes from lib/check.mjs. `site` holds what was known before: visits now and today, and if the line was ever seen in the page.
export function decide(code,site,now=Date.now()){
  const busy=site.live>0||site.today>0;
  switch(code){
    case 'ok':case 'consent':return 'yes';
    // Not in the page. If it was there before, someone removed it, and older visits prove nothing. Visits a full day later prove it runs some other way.
    case 'missing':if(!site.line_seen)return busy?'yes':'no';return site.today>0&&!!site.line_gone_at&&now-Date.parse(site.line_gone_at)>864e5?'yes':'no';
    // Added after the page opens, so only visits can prove it.
    case 'manager':case 'later':return busy?'yes':'no';
    // Kiti could not look inside. People there right now prove it works.
    case 'refused':case 'slow':return busy?'yes':'no';
    case 'unreachable':return site.live>0?'yes':'no';
    case 'otherkey':case 'placeholder':case 'nokey':case 'policy':case 'moved':case 'nodomain':return 'no';
    default:return null}
}
