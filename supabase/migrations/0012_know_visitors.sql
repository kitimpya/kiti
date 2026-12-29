-- More about each visit, in wide groups that many people share: the maker of the phone, screen, language, internet, battery, how far they scrolled and how fast the page opened.
alter table kiti.sessions add column if not exists brand text not null default '', add column if not exists screen text not null default '', add column if not exists lang text not null default '', add column if not exists net text not null default '',
  add column if not exists battery text not null default '', add column if not exists scroll smallint not null default 0, add column if not exists load_ms integer;

create or replace function public.collect(p jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare s kiti.sites; v_sid uuid := kiti.uuid_or_null(p->>'sid'); v_vid uuid := kiti.uuid_or_null(p->>'vid'); v_kind text := p->>'kind'; v_host text := lower(coalesce(p->>'host','')); v_path text := left(coalesce(nullif(p->>'path',''),'/'),300); v_n integer; v_owner uuid;
  v_scroll integer := case when p->>'scroll' ~ '^[0-9]{1,3}$' then least((p->>'scroll')::integer,100) else 0 end; v_load integer := case when p->>'load' ~ '^[0-9]{1,6}$' then (p->>'load')::integer end;
begin
  if v_sid is null or v_vid is null or v_kind is null or v_kind not in ('page','goal','ping') then return false; end if;
  select * into s from kiti.sites where key=p->>'key' and not paused; if s.id is null or not kiti.counting(s.owner_id) then return false; end if;
  if v_host<>s.domain and right(v_host,length(s.domain)+1)<>'.'||s.domain then return false; end if;
  select visitor_id, pages+goals into v_owner, v_n from kiti.sessions where site_id=s.id and id=v_sid;
  if v_owner is not null and v_owner<>v_vid then return false; end if;
  if v_kind='ping' then
    update kiti.sessions set last_at=now(), brand=coalesce(nullif(brand,''),left(p->>'brand',20),''), net=coalesce(nullif(net,''),left(p->>'net',20),''), battery=coalesce(nullif(battery,''),left(p->>'battery',12),''), screen=coalesce(nullif(screen,''),left(p->>'screen',24),''), lang=coalesce(nullif(lang,''),left(p->>'lang',20),''),
      scroll=greatest(scroll,v_scroll), load_ms=coalesce(load_ms,v_load) where site_id=s.id and id=v_sid and visitor_id=v_vid and last_at>now()-interval '45 minutes'; return found; end if;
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

-- Steps on the way to buying, whatever name the shop uses for them.
create or replace function kiti.step_of(p_name text) returns text language sql immutable set search_path='' as $$ select case when p_name in ('whatsapp_click','call_click') then 'contact' when p_name in ('add_to_cart','added_to_cart','cart') then 'cart'
  when p_name in ('checkout','begin_checkout','checkout_start','initiate_checkout') then 'checkout' when p_name in ('order','order_placed','ordered','purchase') then 'order' end $$;
create or replace function kiti.product_of(p_path text, p_props jsonb) returns text language sql immutable set search_path='' as $$
  select upper(left(x,1))||substr(x,2) from (select left(trim(coalesce(nullif(p_props->>'product',''),regexp_replace(substring(p_path from '/(?:products?|item)/([^/]+)'),'[-_+\s]+',' ','g'))),120) x) q where x<>'' $$;
/* How far one visit got. */
create or replace function kiti.stage(v kiti.sessions) returns text language sql stable set search_path='' as $$
  select case when exists(select 1 from kiti.payments p where p.site_id=v.site_id and p.session_id=v.id and p.amount>0) or 'order'=any(k) then 'order' when 'contact'=any(k) then 'contact' when 'checkout'=any(k) or c then 'checkout' when 'cart'=any(k) then 'cart' when t then 'product' when v.pages>1 then 'pages' else 'look' end
  from (select array_agg(distinct kiti.step_of(e.name)) filter(where e.kind='goal') k, coalesce(bool_or(e.kind='page' and e.path ~ '^(/[a-z]{2})?/checkout'),false) c, coalesce(bool_or(e.kind='page' and e.path ~ '/(products?|item)/[^/]'),false) t from kiti.events e where e.site_id=v.site_id and e.session_id=v.id) x $$;

create or replace function kiti.pick(p_site uuid, p_from timestamptz, p_to timestamptz, f jsonb) returns setof kiti.sessions language sql stable set search_path='' as $$
  select * from kiti.sessions s where s.site_id=p_site and s.started_at>=p_from and s.started_at<p_to
    and (f->>'source' is null or s.source=f->>'source') and (f->>'channel' is null or s.channel=f->>'channel') and (f->>'campaign' is null or s.campaign=f->>'campaign') and (f->>'ad' is null or s.ad=f->>'ad') and (f->>'keyword' is null or s.keyword=f->>'keyword')
    and (f->>'country' is null or s.country=f->>'country') and (f->>'region' is null or s.region=f->>'region') and (f->>'city' is null or s.city=f->>'city') and (f->>'device' is null or s.device=f->>'device') and (f->>'os' is null or s.os=f->>'os') and (f->>'browser' is null or s.browser=f->>'browser')
    and (f->>'brand' is null or s.brand=f->>'brand') and (f->>'screen' is null or s.screen=f->>'screen') and (f->>'lang' is null or s.lang=f->>'lang') and (f->>'net' is null or s.net=f->>'net') and (f->>'battery' is null or s.battery=f->>'battery')
    and (f->>'entry' is null or s.entry=f->>'entry') and (f->>'exit' is null or s.exit=f->>'exit') and (f->>'visitor' is null or s.is_returning=(f->>'visitor'='Returning'))
    and (f->>'page' is null or exists(select 1 from kiti.events e where e.site_id=s.site_id and e.session_id=s.id and e.kind='page' and e.path=f->>'page'))
    and (f->>'goal' is null or exists(select 1 from kiti.events e where e.site_id=s.site_id and e.session_id=s.id and e.kind='goal' and e.name=f->>'goal'))
    and (f->>'product' is null or exists(select 1 from kiti.events e where e.site_id=s.site_id and e.session_id=s.id and kiti.product_of(e.path,e.props)=f->>'product'))
    and (f->>'did' is null or case f->>'did' when 'look' then s.goals=0 and s.pages<=1 when 'order' then exists(select 1 from kiti.payments p where p.site_id=s.site_id and p.session_id=s.id and p.amount>0) or exists(select 1 from kiti.events e where e.site_id=s.site_id and e.session_id=s.id and e.kind='goal' and kiti.step_of(e.name)='order')
      else exists(select 1 from kiti.events e where e.site_id=s.site_id and e.session_id=s.id and (e.kind='goal' and kiti.step_of(e.name)=f->>'did' or f->>'did'='checkout' and e.kind='page' and e.path ~ '^(/[a-z]{2})?/checkout')) end)
$$;

create or replace function public.visits(p_site uuid, p_from timestamptz, p_to timestamptz, p_filters jsonb default '{}', p_offset integer default 0, p_limit integer default 25, p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); begin return (with q as materialized (select * from kiti.pick(p_site,p_from,p_to,coalesce(p_filters,'{}'::jsonb))),
  c as (select * from q order by started_at desc, id offset greatest(p_offset,0) limit least(greatest(p_limit,1),1000))
  select jsonb_build_object('total',(select count(*) from q),'rows',coalesce((select jsonb_agg(to_jsonb(c)-'site_id'||jsonb_build_object('stage',kiti.stage(c::kiti.sessions),'revenue',coalesce((select sum(p.amount) from kiti.payments p where p.site_id=p_site and p.session_id=c.id and p.currency=s.currency),0)) order by c.started_at desc, c.id) from c),'[]'::jsonb))); end $$;

drop function if exists public.export_events(uuid,timestamptz,timestamptz,bigint);
create or replace function public.export_events(p_site uuid, p_from timestamptz, p_to timestamptz, p_after bigint default 0, p_filters jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); f jsonb := coalesce(p_filters,'{}'::jsonb); begin return (select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) from (select e.id,e.at,e.visitor_id visitor,e.session_id visit,e.kind,e.name,e.path,kiti.product_of(e.path,e.props) product,e.props,x.source,x.campaign,x.country,x.region,x.os,x.brand,x.browser
  from kiti.events e join kiti.sessions x on x.site_id=e.site_id and x.id=e.session_id where e.site_id=p_site and e.at>=p_from and e.at<p_to and e.id>p_after
    -- A visit counts by the time it began, the same as in the list of visits.
    and (f='{}'::jsonb or exists(select 1 from kiti.pick(p_site,x.started_at,x.started_at+interval '1 microsecond',f) k where k.id=x.id)) order by e.id limit 2000) q); end $$;

create or replace function public.live(p_site uuid, p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); begin return (
  with a as (select * from kiti.sessions where site_id=p_site and last_at>now()-interval '5 minutes' order by last_at desc limit 200)
  select jsonb_build_object('count',(select count(distinct visitor_id) from kiti.sessions where site_id=p_site and last_at>now()-interval '5 minutes'),
    'visitors',coalesce((select jsonb_agg(jsonb_build_object('visitor',visitor_id,'page',exit,'source',source,'country',country,'region',region,'city',city,'device',device,'os',os,'browser',browser,'pages',pages,'goals',goals,'returning',is_returning,'started_at',started_at,'last_at',last_at,'campaign',campaign,'brand',brand,'net',net,'battery',battery,'lang',lang) order by last_at desc) from (select distinct on (visitor_id) * from a order by visitor_id,last_at desc) z),'[]'::jsonb),
    'minutes',(select jsonb_agg(coalesce(c.n,0) order by m desc) from generate_series(0,29) m left join (select floor(extract(epoch from now()-at)/60)::int k, count(*) n from kiti.events where site_id=p_site and kind='page' and at>now()-interval '30 minutes' group by 1) c on c.k=m),
    'recent',coalesce((select jsonb_agg(to_jsonb(q)) from (select e.at,e.kind,e.name,e.path,e.visitor_id visitor,x.source,x.region,x.country from kiti.events e join kiti.sessions x on x.site_id=e.site_id and x.id=e.session_id where e.site_id=p_site and e.at>now()-interval '30 minutes' order by e.at desc, e.id desc limit 30) q),'[]'::jsonb))); end $$;

-- What brings WhatsApp taps, calls, carts and orders. Counted by visit.
create or replace function public.insights(p_site uuid, p_from timestamptz, p_to timestamptz, p_filters jsonb default '{}', p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); begin return (
  with v as materialized (select * from kiti.pick(p_site,p_from,p_to,coalesce(p_filters,'{}'::jsonb))),
  a as (select e.session_id id, bool_or(e.name='whatsapp_click') w, bool_or(e.name='call_click') c, bool_or(kiti.step_of(e.name)='cart') k, bool_or(kiti.step_of(e.name)='order') o from v join kiti.events e on e.site_id=p_site and e.session_id=v.id and e.kind='goal' where v.goals>0 group by 1),
  m as (select distinct p.session_id id from v join kiti.payments p on p.site_id=p_site and p.session_id=v.id and p.amount>0),
  b as materialized (select v.*, coalesce(a.w,false) w, coalesce(a.c,false) c, coalesce(a.k,false) k, coalesce(a.o,false) or m.id is not null o from v left join a on a.id=v.id left join m on m.id=v.id),
  d as (select x.dim, x.val, count(*) visits, count(*) filter(where w) whatsapp, count(*) filter(where c) calls, count(*) filter(where w or c) contacted, count(*) filter(where k) cart, count(*) filter(where o) orders from b cross join lateral (values
      ('source',b.source),('campaign',b.campaign),('ad',b.ad),('region',case when b.country='KE' then coalesce(nullif(b.region,''),'County not known') when b.country='' then 'Place not known' else 'Outside Kenya' end),('city',b.city),
      ('os',b.os),('brand',b.brand),('browser',b.browser),('screen',b.screen),('net',b.net),('battery',b.battery),('lang',b.lang),('speed',case when b.load_ms<2000 then 'Under 2 seconds' when b.load_ms<4000 then '2 to 4 seconds' when b.load_ms is not null then 'Over 4 seconds' end),
      ('visitor',case when b.is_returning then 'Returning' else 'New' end),('entry',b.entry),('hour',to_char(b.started_at at time zone s.timezone,'HH24')),('day',to_char(b.started_at at time zone s.timezone,'ID'))) x(dim,val) where x.val<>'' group by 1,2),
  r as (select *, row_number() over(partition by dim order by visits desc, contacted desc, val) n from d),
  t as (select kiti.product_of(e.path,e.props) val, e.session_id sid, e.kind, e.name from b join kiti.events e on e.site_id=p_site and e.session_id=b.id where e.props ? 'product' or e.path ~ '/(products?|item)/[^/]'),
  g as (select val, count(distinct sid) visits, count(distinct sid) filter(where name='whatsapp_click') whatsapp, count(distinct sid) filter(where name='call_click') calls, count(distinct sid) filter(where name in ('whatsapp_click','call_click')) contacted, count(distinct sid) filter(where kiti.step_of(name)='cart') cart, 0 orders from t where val is not null group by 1 order by 5 desc, 6 desc, 2 desc, 1 limit 200)
  select jsonb_build_object('total',(select jsonb_build_object('visits',count(*),'visitors',count(distinct visitor_id),'whatsapp',count(*) filter(where w),'calls',count(*) filter(where c),'contacted',count(*) filter(where w or c),'cart',count(*) filter(where k),'orders',count(*) filter(where o),'scroll',round(avg(nullif(scroll,0))),'load',percentile_cont(.5) within group (order by load_ms)) from b),
    'groups',coalesce((select jsonb_object_agg(dim,i) from (select dim, jsonb_agg(to_jsonb(r)-'dim'-'n' order by n) i from r where n<=200 group by dim) q),'{}'::jsonb)||jsonb_build_object('product',(select coalesce(jsonb_agg(to_jsonb(g)),'[]'::jsonb) from g)))); end $$;

revoke all on all functions in schema kiti from public, anon, authenticated;
revoke all on function public.collect(jsonb), public.visits(uuid,timestamptz,timestamptz,jsonb,integer,integer,text), public.export_events(uuid,timestamptz,timestamptz,bigint,jsonb), public.live(uuid,text), public.insights(uuid,timestamptz,timestamptz,jsonb,text) from public, anon, authenticated;
grant execute on function public.collect(jsonb), public.visits(uuid,timestamptz,timestamptz,jsonb,integer,integer,text), public.live(uuid,text), public.insights(uuid,timestamptz,timestamptz,jsonb,text) to anon, authenticated;
grant execute on function public.export_events(uuid,timestamptz,timestamptz,bigint,jsonb) to authenticated;
