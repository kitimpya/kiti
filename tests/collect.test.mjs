import test from 'node:test';import assert from 'node:assert/strict';import {whereFromLink,osOf,browserOf,deviceOf} from '../lib/sources.mjs';import {clean} from '../lib/collect.mjs';import {countyOf} from '../lib/county.mjs';
const S='https://shop.co.ke/',from=(q,referrer='',userAgent='')=>{const r=whereFromLink({url:S+q,referrer,userAgent});return r.source+' / '+r.channel};
test('names the source',()=>{for(const [want,...a] of [
  ['ChatGPT / AI','','https://chatgpt.com/'],['ChatGPT / AI','?utm_source=chatgpt.com'],['Claude / AI','','https://claude.ai/'],['Gemini / AI','','https://gemini.google.com/'],['Perplexity / AI','','https://www.perplexity.ai/'],['Microsoft Copilot / AI','','https://copilot.microsoft.com/'],['ChatGPT / AI','','android-app://com.openai.chatgpt/'],
  ['Google / Search','','https://www.google.co.ke/'],['Google Ads / Paid ads','?gclid=1','https://www.google.com/'],['Google Maps / Search','','https://maps.google.com/'],['Facebook / Social','?fbclid=1','https://l.facebook.com/'],['Facebook Ads / Paid ads','?utm_source=fb&utm_medium=paid&fbclid=1'],['TikTok Ads / Paid ads','?ttclid=1'],['X (Twitter) / Social','','https://t.co/a'],['Reddit / Social','','https://www.reddit.com/'],
  ['jiji.co.ke / Referral','','https://jiji.co.ke/'],['john / Affiliate or partner','?ref=john'],['weekly / Email','?utm_source=weekly&utm_medium=email'],['flyer / QR code','?utm_source=flyer&utm_medium=qr'],['Direct / Direct',''],['Direct / Direct','',S],['Direct / Direct','','https://pay.shop.co.ke/']])assert.equal(from(...a),want,JSON.stringify(a))});
const UA='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const run=(raw,h={})=>clean({site:'k1',kind:'page',vid:'v',sid:'s',url:S+'a/',ref:'',...raw},new Headers({'user-agent':UA,...h}));
test('cleans messages',()=>{
  const e=run({kind:'goal',name:'signup',url:S+'thanks/?email=a@b.co',props:{plan:'pro',who:'call 0712 345 678',mail:'a@b.co',deep:{x:1}}},{'cf-ipcountry':'KE','cf-connecting-ip':'2.17.161.5',origin:'https://shop.co.ke'});
  assert.equal(e.path,'/thanks');assert.deepEqual(e.props,{plan:'pro',who:'call [hidden]',mail:'[hidden]'});assert.equal(e.region,'Mombasa');assert.equal(e.country,'KE');assert.ok(!JSON.stringify(e).includes('2.17.161.5'));assert.equal(e.os,'iPhone');
  assert.equal(run({},{origin:'https://evil.com'}),null);assert.equal(run({kind:'x'}),null);assert.equal(run({url:'javascript:1'}),null);assert.equal(run({},{'user-agent':'Mozilla/5.0 (compatible; GPTBot/1.2)'}),null);
  assert.equal(run({},{'cf-ipcountry':'UG','cf-connecting-ip':'41.90.0.1'}).region,'');assert.equal(run({},{'x-vercel-ip-country':'DE','x-vercel-ip-city':'M%C3%BCnchen'}).city,'München');
});
test('phones and counties',()=>{assert.equal(osOf(UA)+browserOf(UA)+deviceOf(UA),'iPhoneSafariPhone');assert.equal(countyOf('41.90.0.1'),'Nairobi');assert.equal(countyOf('8.8.8.8'),'')});
