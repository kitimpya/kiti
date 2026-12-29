-- ---------- clicks and time on each page ----------
alter table kiti.events add column if not exists clicks smallint not null default 0, add column if not exists secs smallint not null default 0;
create index if not exists events_page on kiti.events(site_id, path, at) where kind='page';
create index if not exists events_goal on kiti.events(site_id, at) where kind='goal';
-- Names the owner gives to pages, and pages they do not want to see in the list.
create table if not exists kiti.page_names (site_id uuid not null references kiti.sites(id) on delete cascade, path text not null, name text not null default '', hidden boolean not null default false, primary key (site_id, path));
-- What Kiti learned from visits that ended in a contact. One row for each website, made again every hour.
create table if not exists kiti.models (site_id uuid primary key references kiti.sites(id) on delete cascade, kpi text not null, at timestamptz not null default now(), visits integer not null, wins integer not null, base double precision not null, a double precision not null, b double precision not null, weights jsonb not null, test jsonb not null default '{}');
alter table kiti.page_names enable row level security; alter table kiti.models enable row level security; revoke all on kiti.page_names, kiti.models from public, anon, authenticated;

create or replace function public.collect(p jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare s kiti.sites; v_sid uuid := kiti.uuid_or_null(p->>'sid'); v_vid uuid := kiti.uuid_or_null(p->>'vid'); v_kind text := p->>'kind'; v_host text := lower(coalesce(p->>'host','')); v_path text := left(coalesce(nullif(p->>'path',''),'/'),300); v_n integer; v_owner uuid;
  v_scroll integer := case when p->>'scroll' ~ '^[0-9]{1,3}$' then least((p->>'scroll')::integer,100) else 0 end; v_load integer := case when p->>'load' ~ '^[0-9]{1,6}$' then (p->>'load')::integer end;
  v_clicks integer := case when p->>'clicks' ~ '^[0-9]{1,3}$' then (p->>'clicks')::integer else 0 end; v_secs integer := case when p->>'secs' ~ '^[0-9]{1,4}$' then (p->>'secs')::integer else 0 end;
begin
  if v_sid is null or v_vid is null or v_kind is null or v_kind not in ('page','goal','ping') then return false; end if;
  select * into s from kiti.sites where key=p->>'key' and not paused; if s.id is null or not kiti.counting(s.owner_id) then return false; end if;
  if v_host<>s.domain and right(v_host,length(s.domain)+1)<>'.'||s.domain then return false; end if;
  select visitor_id, pages+goals into v_owner, v_n from kiti.sessions where site_id=s.id and id=v_sid;
  if v_owner is not null and v_owner<>v_vid then return false; end if;
  if v_kind='ping' then
    update kiti.sessions set last_at=now(), brand=coalesce(nullif(brand,''),left(p->>'brand',20),''), net=coalesce(nullif(net,''),left(p->>'net',20),''), battery=coalesce(nullif(battery,''),left(p->>'battery',12),''), screen=coalesce(nullif(screen,''),left(p->>'screen',24),''), lang=coalesce(nullif(lang,''),left(p->>'lang',20),''),
      scroll=greatest(scroll,v_scroll), load_ms=coalesce(load_ms,v_load) where site_id=s.id and id=v_sid and visitor_id=v_vid and last_at>now()-interval '45 minutes';
    if not found then return false; end if;
    if v_clicks>0 or v_secs>0 then update kiti.events set clicks=greatest(clicks,v_clicks), secs=greatest(secs,least(v_secs,3600)) where id=(select e.id from kiti.events e where e.site_id=s.id and e.session_id=v_sid and e.kind='page' and e.path=v_path order by e.id desc limit 1); end if;
    return true; end if;
  if v_owner is null then
    -- Stops one website from being flooded.
    if (select count(*) from (select 1 from kiti.sessions where site_id=s.id and started_at>now()-interval '1 minute' limit 3000) x)>=3000 then return false; end if;
    insert into kiti.sessions(site_id,id,visitor_id,source,channel,campaign,ad,keyword,referrer,entry,exit,country,region,city,device,os,browser,brand,screen,lang,net,battery,is_returning)
    values(s.id,v_sid,v_vid,left(coalesce(nullif(p->>'source',''),'Direct'),60),left(coalesce(nullif(p->>'channel',''),'Direct'),30),left(coalesce(p->>'campaign',''),100),left(coalesce(p->>'ad',''),100),left(coalesce(p->>'keyword',''),100),left(coalesce(p->>'referrer',''),120),v_path,v_path,left(coalesce(p->>'country',''),2),left(coalesce(p->>'region',''),60),left(coalesce(p->>'city',''),80),left(coalesce(p->>'device',''),12),left(coalesce(p->>'os',''),20),left(coalesce(p->>'browser',''),30),
      left(coalesce(p->>'brand',''),20),left(coalesce(p->>'screen',''),24),left(coalesce(p->>'lang',''),20),left(coalesce(p->>'net',''),20),left(coalesce(p->>'battery',''),12),
      exists(select 1 from kiti.sessions o where o.site_id=s.id and o.visitor_id=v_vid)) on conflict do nothing;
    if s.first_event_at is null then update kiti.sites set first_event_at=now() where id=s.id and first_event_at is null; end if;
  elsif v_n>=1000 then return false; end if;
  if v_kind='goal' and coalesce(p->>'name','') !~ '^[a-z0-9_:-]{1,64}$' then return false; end if;
  insert into kiti.events(site_id,session_id,visitor_id,kind,name,path,props) values(s.id,v_sid,v_vid,v_kind,case when v_kind='goal' then p->>'name' else '' end,v_path,case when v_kind='goal' and jsonb_typeof(p->'props')='object' and length((p->'props')::text)<4000 and p->'props'<>'{}'::jsonb then p->'props' end);
  update kiti.sessions set last_at=now(), pages=pages+(v_kind='page')::int, goals=goals+(v_kind='goal')::int, exit=case when v_kind='page' then v_path else exit end, scroll=greatest(scroll,v_scroll), load_ms=coalesce(load_ms,v_load) where site_id=s.id and id=v_sid;
  if p->>'payref' is not null then perform kiti.link_reference(s.id,p->>'payref',v_vid,v_sid); end if;
  return true;
end $$;

-- ---------- the list of pages ----------
create or replace function kiti.page_kind(p text) returns text language sql immutable set search_path='' as $$ select case when p ~ '/(products?|item)/[^/]' then 'product' when p ~ '/(product-category|category|categories|collections?|shop)(/|$)' then 'category' when p ~ '^(/[a-z]{2})?/(cart|checkout|account|login|order)' then 'buying' when p='/' then 'home' else 'other' end $$;
create or replace function public.pages(p_site uuid, p_from timestamptz, p_to timestamptz, p_filters jsonb default '{}', p_find text default '', p_kind text default '', p_sort text default 'opened', p_offset integer default 0, p_limit integer default 20, p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); q text := lower(trim(coalesce(p_find,''))); begin return (
  with v as materialized (select id, visitor_id from kiti.pick(p_site,p_from,p_to,coalesce(p_filters,'{}'::jsonb))),
  e as (select e.path, e.kind, e.name, e.clicks, e.secs, v.id sid, v.visitor_id vid from v join kiti.events e on e.site_id=p_site and e.session_id=v.id),
  g as (select path, count(*) filter(where kind='page') opened, count(distinct vid) filter(where kind='page') visitors, coalesce(sum(clicks) filter(where kind='page'),0) presses, count(*) filter(where name='whatsapp_click') whatsapp, count(*) filter(where name='call_click') calls, count(*) filter(where kiti.step_of(name)='cart') cart, count(*) filter(where kind='goal') goals,
      count(distinct sid) filter(where name in ('whatsapp_click','call_click')) contacted, count(distinct sid) filter(where kind='page') visits, round(avg(nullif(secs,0)) filter(where kind='page')) secs from e group by path),
  a as (select coalesce(g.path,n.path) path, coalesce(n.name,'') name, coalesce(n.hidden,false) hidden, kiti.page_kind(coalesce(g.path,n.path)) kind, coalesce(g.opened,0) opened, coalesce(g.visitors,0) visitors, greatest(coalesce(g.presses,0),coalesce(g.goals,0)) clicks, coalesce(g.whatsapp,0) whatsapp, coalesce(g.calls,0) calls, coalesce(g.cart,0) cart, coalesce(g.contacted,0) contacted, coalesce(g.visits,0) visits, g.secs from g full join (select * from kiti.page_names where site_id=p_site) n on n.path=g.path),
  f as materialized (select * from a where hidden=(p_kind='hidden') and (p_kind in ('','hidden') or case p_kind when 'named' then name<>'' when 'clicked' then clicks>0 when 'contacted' then contacted>0 when 'quiet' then visits>=10 and contacted=0 else kind=p_kind end) and (q='' or strpos(lower(path),q)>0 or strpos(lower(name),q)>0 or strpos(replace(lower(path),'-',' '),q)>0))
  select jsonb_build_object('total',(select count(*) from f),'hidden',(select count(*) from a where hidden),'sums',(select jsonb_build_object('opened',coalesce(sum(opened),0),'clicks',coalesce(sum(clicks),0),'whatsapp',coalesce(sum(whatsapp),0),'calls',coalesce(sum(calls),0),'cart',coalesce(sum(cart),0)) from f),
    'rows',coalesce((select jsonb_agg(to_jsonb(z)-'o' order by z.o) from (select f.*, row_number() over(order by case p_sort when 'clicks' then clicks when 'whatsapp' then whatsapp when 'calls' then calls when 'cart' then cart when 'visitors' then visitors when 'secs' then coalesce(secs,0) when 'rate' then case when visits>=5 then contacted::numeric/visits else -1 end else opened end desc, opened desc, path) o from f order by o offset greatest(p_offset,0) limit least(greatest(p_limit,1),1000)) z),'[]'::jsonb))); end $$;
create or replace function kiti.clean_path(p text) returns text language sql immutable set search_path='' as $$ select case when x='' then '/' else x end from (select regexp_replace('/'||ltrim(regexp_replace(regexp_replace(trim(coalesce(p,'')),'^https?://[^/]+',''),'[?#].*$',''),'/'),'(.)/+$','\1') x) q $$;
create or replace function public.save_page(p_site uuid, p_path text, p_name text) returns text language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.manage(p_site); x text := kiti.clean_path(p_path); n text := left(trim(regexp_replace(coalesce(p_name,''),'[<>[:cntrl:]]',' ','g')),80); begin
  if length(x)>300 then raise exception 'That address is too long'; end if; if (select count(*) from kiti.page_names where site_id=p_site)>=2000 and not exists(select 1 from kiti.page_names where site_id=p_site and path=x) then raise exception 'You have named 2,000 pages already'; end if;
  insert into kiti.page_names(site_id,path,name) values(p_site,x,n) on conflict(site_id,path) do update set name=excluded.name; delete from kiti.page_names where site_id=p_site and path=x and name='' and not hidden; return x; end $$;
create or replace function public.hide_pages(p_site uuid, p_paths text[], p_hidden boolean) returns integer language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.manage(p_site); begin if coalesce(cardinality(p_paths),0) not between 1 and 500 or p_hidden is null then raise exception 'Choose 1 to 500 pages'; end if;
  insert into kiti.page_names(site_id,path,hidden) select distinct p_site,left(x,300),p_hidden from unnest(p_paths) x on conflict(site_id,path) do update set hidden=excluded.hidden; delete from kiti.page_names where site_id=p_site and name='' and not hidden; return cardinality(p_paths); end $$;
/* Removes what was recorded on these pages. Visits that saw nothing else go too. Works in small steps: call again while "more" is true. */
create or replace function public.delete_pages(p_site uuid, p_paths text[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.manage(p_site); v uuid[]; n integer; empty uuid[]; begin
  if coalesce(cardinality(p_paths),0) not between 1 and 500 then raise exception 'Choose 1 to 500 pages'; end if;
  with d as (delete from kiti.events where id in (select id from kiti.events where site_id=p_site and path=any(p_paths) order by id limit 3000) returning session_id) select array_agg(distinct session_id), count(*) into v, n from d;
  if v is not null then
    update kiti.sessions x set pages=c.p, goals=c.g, exit=coalesce(c.l,x.exit), entry=coalesce(c.f,x.entry) from (select i id, count(e.id) filter(where e.kind='page') p, count(e.id) filter(where e.kind='goal') g, (array_agg(e.path order by e.id) filter(where e.kind='page'))[1] f, (array_agg(e.path order by e.id desc) filter(where e.kind='page'))[1] l from unnest(v) i left join kiti.events e on e.site_id=p_site and e.session_id=i group by i) c where x.site_id=p_site and x.id=c.id;
    select array_agg(id) into empty from kiti.sessions where site_id=p_site and id=any(v) and pages=0 and goals=0; if empty is not null then perform kiti.drop_visits(p_site,empty); end if; end if;
  delete from kiti.page_names where site_id=p_site and path=any(p_paths);
  return jsonb_build_object('records',n,'more',exists(select 1 from kiti.events where site_id=p_site and path=any(p_paths))); end $$;

-- ---------- learning from visits that ended in a contact ----------
/* What was known about each visit, up to the moment of contact. Things still to happen are never used, so a guess about someone who is here now is fair. */
create or replace function kiti.signs(p_site uuid, p_ids uuid[], p_kpi text) returns table(id uuid, won boolean, f text[]) language sql stable set search_path='' as $$
  with v as (select x.*, coalesce(z.timezone,'Africa/Nairobi') tz from kiti.sessions x join kiti.sites z on z.id=x.site_id where x.site_id=p_site and x.id=any(p_ids)),
  w as (select t.sid, min(t.at) at from (select e.session_id sid, e.at from kiti.events e where p_kpi<>'payment' and e.site_id=p_site and e.session_id=any(p_ids) and e.kind='goal' and kiti.is_kpi(e.name,p_kpi) union all select p.session_id, p.at from kiti.payments p where p_kpi='payment' and p.site_id=p_site and p.session_id=any(p_ids) and p.amount>0) t group by t.sid),
  d as (select e.session_id sid, count(*) filter(where e.kind='page') pages, bool_or(e.kind='page' and kiti.page_kind(e.path)='product') product, bool_or(e.kind='page' and kiti.page_kind(e.path)='category') category, bool_or(kiti.step_of(e.name)='cart') cart, bool_or(kiti.step_of(e.name)='checkout' or e.kind='page' and e.path ~ '^(/[a-z]{2})?/checkout') checkout, extract(epoch from max(e.at)-min(e.at)) secs
    from kiti.events e left join w on w.sid=e.session_id where e.site_id=p_site and e.session_id=any(p_ids) and (w.at is null or e.at<w.at) group by 1)
  select v.id, w.sid is not null, array_remove(array['source='||v.source, case when v.campaign<>'' then 'campaign='||v.campaign end, case when v.country='KE' then case when v.region<>'' then 'region='||v.region end when v.country<>'' then 'region=Outside Kenya' end, 'os='||v.os, case when v.brand<>'' then 'brand='||v.brand end, 'browser='||v.browser, case when v.net<>'' then 'net='||v.net end, case when v.lang<>'' then 'lang='||v.lang end, case when v.battery<>'' then 'battery='||v.battery end,
      'visitor='||case when v.is_returning then 'Returning' else 'New' end, 'part='||case when extract(hour from v.started_at at time zone v.tz)<6 then 'Night' when extract(hour from v.started_at at time zone v.tz)<12 then 'Morning' when extract(hour from v.started_at at time zone v.tz)<17 then 'Afternoon' else 'Evening' end, 'day='||case when extract(isodow from v.started_at at time zone v.tz)>5 then 'Weekend' else 'Weekday' end, 'entry='||v.entry,
      case when v.load_ms>=4000 then 'slow=yes' end, case when d.pages>=2 then 'did=pages2' end, case when d.pages>=4 then 'did=pages4' end, case when d.product then 'did=product' end, case when d.category then 'did=category' end, case when d.cart then 'did=cart' end, case when d.checkout then 'did=checkout' end, case when d.secs>=60 then 'did=minute' end],null)
  from v left join w on w.sid=v.id left join d on d.sid=v.id $$;
/* How much each sign speaks for or against a contact. Rare signs are pulled towards zero, so two lucky visits teach nothing. */
create or replace function kiti.weigh(p_won boolean[], p_f jsonb) returns jsonb language sql immutable set search_path='' as $$
  with x as (select w.won, jsonb_array_elements_text(j.v) f from jsonb_array_elements(p_f) with ordinality j(v,i) join unnest(p_won) with ordinality w(won,i) on w.i=j.i), n as (select count(*) filter(where w) a, count(*) filter(where not w) b from unnest(p_won) w),
  c as (select f, count(*) filter(where won) a, count(*) filter(where not won) b from x group by f)
  select coalesce(jsonb_object_agg(c.f,jsonb_build_array(round(greatest(-1.6,least(1.9,ln((c.a+6*s.r)/(n.a+6))-ln((c.b+6*s.r)/(n.b+6))))::numeric,4),c.a+c.b,c.a)),'{}') from c, n, lateral (select (c.a+c.b)::numeric/(n.a+n.b) r) s where c.a+c.b>=5 $$;
create or replace function kiti.score(p_w jsonb, p_f text[]) returns double precision language sql immutable set search_path='' as $$ select coalesce(sum((p_w->x->>0)::double precision),0) from unnest(p_f) x $$;
create or replace function kiti.learn(p_site uuid) returns boolean language plpgsql set search_path='' as $$
declare s kiti.sites; ids uuid[]; n integer; k integer; cut integer; w jsonb; a double precision; b double precision := .5; base double precision; g0 double precision; g1 double precision; h00 double precision; h01 double precision; h11 double precision; det double precision; t jsonb := '{}'; m double precision; begin
  select * into s from kiti.sites where id=p_site; if s.id is null then return false; end if;
  select array_agg(id order by started_at) into ids from (select id, started_at from kiti.sessions where site_id=p_site and started_at>now()-interval '120 days' and last_at<now()-interval '20 minutes' order by started_at desc limit 15000) q; if coalesce(cardinality(ids),0)<100 then return false; end if;
  create temp table if not exists kiti_signs(n integer, won boolean, f text[], sc double precision) on commit drop; truncate kiti_signs;
  insert into kiti_signs select u.n, x.won, x.f, 0 from kiti.signs(p_site,ids,s.kpi) x join unnest(ids) with ordinality u(id,n) on u.id=x.id;
  select count(*), count(*) filter(where won) into n, k from kiti_signs; if k<5 or k=n then return false; end if; base := k::double precision/n; cut := (n*7)/10;
  -- Learn from the older 70 visits of every 100, and check on the newest 30, which it has not seen.
  if (select count(*) from kiti_signs q where q.n<=cut and won)>=5 and (select count(*) from kiti_signs q where q.n>cut and won)>=5 then
    select kiti.weigh(array_agg(won order by q.n),jsonb_agg(to_jsonb(f) order by q.n)) into w from kiti_signs q where q.n<=cut; update kiti_signs set sc=kiti.score(w,f);
    a := ln(base/(1-base)); b := .6;
    for i in 1..12 loop
      select sum(y-p)-.0, sum((y-p)*sc)-2*(b-.6), sum(p*(1-p))+.001, sum(p*(1-p)*sc), sum(p*(1-p)*sc*sc)+2 into g0,g1,h00,h01,h11 from (select sc, won::int y, 1/(1+exp(-(a+b*sc))) p from kiti_signs q where q.n>cut) z;
      det := h00*h11-h01*h01; exit when det<=0; a := a+(h11*g0-h01*g1)/det; b := b+(h00*g1-h01*g0)/det; end loop;
    b := greatest(0,least(1.2,b));
    select jsonb_build_object('visits',count(*),'wins',count(*) filter(where won),'top',round((count(*) filter(where won and r<=c*.25)::numeric)/nullif(count(*) filter(where won),0),3),'order',round((((sum(c-r+1) filter(where won))-count(*) filter(where won)*(count(*) filter(where won)+1)/2.0)::numeric)/nullif(count(*) filter(where won)*count(*) filter(where not won),0),3))
      into t from (select won, row_number() over(order by sc desc, q.n) r, count(*) over() c from kiti_signs q where q.n>cut) z;
  end if;
  select kiti.weigh(array_agg(won order by q.n),jsonb_agg(to_jsonb(f) order by q.n)) into w from kiti_signs q; update kiti_signs set sc=kiti.score(w,f);
  -- The guesses of all visits together must add up to the contacts there really were.
  a := ln(base/(1-base)); for i in 1..25 loop select sum(1/(1+exp(-(a+b*sc)))), sum(exp(-(a+b*sc))/(1+exp(-(a+b*sc)))^2) into m, det from kiti_signs; exit when abs(m-k)<.001 or det<1e-9; a := a+greatest(-1,least(1,(k-m)/det)); end loop;
  insert into kiti.models(site_id,kpi,at,visits,wins,base,a,b,weights,test) values(p_site,s.kpi,now(),n,k,base,a,b,w,t) on conflict(site_id) do update set kpi=excluded.kpi, at=excluded.at, visits=excluded.visits, wins=excluded.wins, base=excluded.base, a=excluded.a, b=excluded.b, weights=excluded.weights, test=excluded.test; return true; end $$;
create or replace function kiti.learn_all() returns integer language plpgsql set search_path='' as $$ declare r record; n integer := 0; begin
  -- Fresh numbers about the tables keep the learning quick after a busy hour.
  analyze kiti.sessions; analyze kiti.events;
  for r in select z.id from kiti.sites z left join kiti.models m on m.site_id=z.id where not z.paused and kiti.counting(z.owner_id) and exists(select 1 from kiti.sessions v where v.site_id=z.id and v.last_at>coalesce(m.at,'epoch')) order by coalesce(m.at,'epoch') limit 200 loop begin if kiti.learn(r.id) then n := n+1; end if; exception when others then raise warning 'learn %: %', r.id, sqlerrm; end; end loop; return n; end $$;
create or replace function kiti.odds(m kiti.models, p_f text[]) returns numeric language sql immutable set search_path='' as $$ select round(least(.97,1/(1+exp(-(m.a+m.b*kiti.score(m.weights,p_f)))))::numeric,4) $$;

create or replace function public.live(p_site uuid, p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); m kiti.models; begin select * into m from kiti.models where site_id=p_site and kpi=s.kpi; return (
  with a as (select * from kiti.sessions where site_id=p_site and last_at>now()-interval '5 minutes' order by last_at desc limit 200), z as materialized (select distinct on (visitor_id) * from a order by visitor_id,last_at desc),
  g as (select x.id, kiti.odds(m,x.f) chance from kiti.signs(p_site,(select array_agg(id) from z),s.kpi) x where m.site_id is not null and not x.won)
  select jsonb_build_object('count',(select count(distinct visitor_id) from kiti.sessions where site_id=p_site and last_at>now()-interval '5 minutes'),'usual',m.base,
    'visitors',coalesce((select jsonb_agg(jsonb_build_object('visitor',visitor_id,'page',exit,'source',source,'country',country,'region',region,'city',city,'device',device,'os',os,'browser',browser,'pages',pages,'goals',goals,'returning',is_returning,'started_at',started_at,'last_at',last_at,'campaign',campaign,'brand',brand,'net',net,'battery',battery,'lang',lang,'chance',g.chance) order by last_at desc) from z left join g on g.id=z.id),'[]'::jsonb),
    'minutes',(select jsonb_agg(coalesce(c.n,0) order by k desc) from generate_series(0,29) k left join (select floor(extract(epoch from now()-at)/60)::int k2, count(*) n from kiti.events where site_id=p_site and kind='page' and at>now()-interval '30 minutes' group by 1) c on c.k2=k),
    'paid',coalesce((select jsonb_agg(jsonb_build_object('at',p.at,'amount',p.amount,'currency',p.currency,'visitor',coalesce(p.visitor_id::text,p.external_id),'source',coalesce(x.source,''),'region',coalesce(x.region,''),'country',coalesce(x.country,'')) order by p.at desc) from (select * from kiti.payments where site_id=p_site and at>now()-interval '30 minutes' and amount>0 and kind<>'refund' order by at desc limit 10) p left join kiti.sessions x on x.site_id=p.site_id and x.id=p.session_id),'[]'::jsonb),
    'recent',coalesce((select jsonb_agg(to_jsonb(q)) from (select e.at,e.kind,e.name,e.path,e.visitor_id visitor,x.source,x.region,x.country from kiti.events e join kiti.sessions x on x.site_id=e.site_id and x.id=e.session_id where e.site_id=p_site and e.at>now()-interval '30 minutes' order by e.at desc, e.id desc limit 30) q),'[]'::jsonb))); end $$;

create or replace function public.visitor_card(p_site uuid, p_visitor uuid, p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); v kiti.sessions; m kiti.models; x record; worth numeric; begin
  select * into v from kiti.sessions where site_id=p_site and visitor_id=p_visitor order by last_at desc limit 1; if v.id is null then return null; end if;
  select * into m from kiti.models where site_id=p_site and kpi=s.kpi; select * into x from kiti.signs(p_site,array[v.id],s.kpi);
  if m.site_id is not null then select sum(amount)/nullif((select count(*) from kiti.sessions where site_id=p_site and started_at>now()-interval '90 days'),0) into worth from kiti.payments where site_id=p_site and at>now()-interval '90 days' and session_id is not null and currency=s.currency; end if;
  return jsonb_build_object('kpi',s.kpi,'currency',s.currency,'visits',(select count(*) from kiti.sessions where site_id=p_site and visitor_id=p_visitor),'first',(select min(started_at) from kiti.sessions where site_id=p_site and visitor_id=p_visitor),'did',x.won,
    'usual',round(m.base::numeric,4),'chance',case when m.site_id is not null then kiti.odds(m,x.f) end,'alike',coalesce(m.visits,0),'wins',coalesce(m.wins,0),
    'why',case when m.site_id is not null then (select coalesce(jsonb_agg(jsonb_build_array(f,w) order by abs(w) desc),'[]') from (select f, (m.weights->f->>0)::numeric w from unnest(x.f) f where abs((m.weights->f->>0)::numeric)>=.2 order by abs((m.weights->f->>0)::numeric) desc limit 4) q) end,
    'worth',case when worth>0 and m.base>0 then round((worth*kiti.odds(m,x.f)/m.base::numeric),2) end); end $$;
/* What was learned, in the open: the signs that speak most for and against, and how well it did on visits it had not seen. */
create or replace function public.learned(p_site uuid, p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); m kiti.models; begin select * into m from kiti.models where site_id=p_site and kpi=s.kpi;
  if m.site_id is null then return jsonb_build_object('ready',false,'visits',(select count(*) from kiti.sessions where site_id=p_site and started_at>now()-interval '120 days'),'wins',(select count(distinct session_id) from kiti.events where site_id=p_site and kind='goal' and at>now()-interval '120 days' and kiti.is_kpi(name,s.kpi)),'kpi',s.kpi); end if;
  return jsonb_build_object('ready',true,'kpi',m.kpi,'at',m.at,'visits',m.visits,'wins',m.wins,'base',round(m.base::numeric,4),'test',m.test,
    'signs',(select coalesce(jsonb_agg(jsonb_build_object('f',key,'w',(value->>0)::numeric,'n',(value->>1)::int,'k',(value->>2)::int,'times',round(((value->>2)::numeric/(value->>1)::int)/m.base::numeric,2)) order by (value->>0)::numeric desc),'[]') from jsonb_each(m.weights) where (value->>1)::int>=10 and abs((value->>0)::numeric)>=.12)); end $$;

revoke all on all functions in schema kiti from public, anon, authenticated;
revoke all on function public.pages(uuid,timestamptz,timestamptz,jsonb,text,text,text,integer,integer,text), public.save_page(uuid,text,text), public.hide_pages(uuid,text[],boolean), public.delete_pages(uuid,text[]), public.learned(uuid,text), public.live(uuid,text), public.visitor_card(uuid,uuid,text), public.collect(jsonb) from public, anon, authenticated;
grant execute on function public.pages(uuid,timestamptz,timestamptz,jsonb,text,text,text,integer,integer,text), public.learned(uuid,text), public.live(uuid,text), public.visitor_card(uuid,uuid,text), public.collect(jsonb) to anon, authenticated;
grant execute on function public.save_page(uuid,text,text), public.hide_pages(uuid,text[],boolean), public.delete_pages(uuid,text[]) to authenticated;
do $$ begin if exists(select 1 from pg_catalog.pg_extension where extname='pg_cron') then execute $q$select cron.schedule('kiti-learn','17 * * * *','select kiti.learn_all()')$q$; end if; end $$;
