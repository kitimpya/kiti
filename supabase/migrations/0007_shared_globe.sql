-- A public link to the live globe only. It is separate from the view-only dashboard link, and shows far less.
alter table kiti.sites add column if not exists globe_token text unique, add column if not exists globe_music text not null default '';
create or replace function public.globe_setup(p_site uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); begin return jsonb_build_object('token',s.globe_token,'music',s.globe_music); end $$;
-- Turning it off kills the old link for good. Turning it on again makes a new one.
create or replace function public.set_globe_link(p_site uuid, p_on boolean) returns text language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); t text; begin
  update kiti.sites set globe_token=case when p_on then coalesce(globe_token,kiti.token('',16)) end where id=p_site returning globe_token into t; return t; end $$;
-- A website that moves to another account leaves its shared globe behind.
create or replace function kiti.close_globe() returns trigger language plpgsql security definer set search_path='' as $$ begin new.globe_token := null; new.globe_music := ''; return new; end $$;
revoke all on function kiti.close_globe() from public, anon, authenticated;
create or replace trigger close_globe before update of owner_id on kiti.sites for each row when (old.owner_id is distinct from new.owner_id) execute function kiti.close_globe();
-- A YouTube video, a playlist, or both with a comma between. Only the two codes are kept, never a whole address, so nothing else can be loaded.
create or replace function public.set_globe_music(p_site uuid, p_music text) returns void language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); begin
  if coalesce(p_music,'') !~ '^$|^[A-Za-z0-9_-]{11}$|^([A-Za-z0-9_-]{11})?,[A-Za-z0-9_-]{10,80}$' then raise exception 'Use a YouTube or YouTube Music link'; end if;
  update kiti.sites set globe_music=coalesce(p_music,'') where id=p_site; end $$;
-- For anyone with the link. No pages, no towns, no campaigns, no taps, no money. The visitor's number is scrambled, so it cannot be used for anything else.
create or replace function public.shared_globe(p_token text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites; begin
  if coalesce(p_token,'') !~ '^[0-9a-f]{32}$' then return null; end if; select * into s from kiti.sites where globe_token=p_token; if s.id is null then return null; end if;
  return (with a as (select distinct on (visitor_id) * from kiti.sessions where site_id=s.id and last_at>now()-interval '5 minutes' order by visitor_id,last_at desc)
    select jsonb_build_object('domain',s.domain,'music',s.globe_music,'count',(select count(*) from a),'visitors',coalesce((select jsonb_agg(jsonb_build_object('visitor',left(encode(extensions.hmac(visitor_id::text,p_token,'sha256'),'hex'),24),'source',source,'country',country,'region',region,'device',device,'os',os,'started_at',date_trunc('minute',started_at),'last_at',last_at) order by last_at desc) from (select * from a order by last_at desc limit 100) z),'[]'::jsonb))); end $$;
-- The card for one person on the globe: how often they came, and what visits like this one did in the last 30 days.
create or replace function public.visitor_card(p_site uuid, p_visitor uuid, p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); v kiti.sessions; v_all bigint; v_did bigint; n bigint; d bigint; m numeric; v_near text := 'source'; begin
  select * into v from kiti.sessions where site_id=p_site and visitor_id=p_visitor order by last_at desc limit 1; if v.id is null then return null; end if;
  for i in 1..2 loop
    -- Alike: looked at as many pages as this person has so far and, where there are enough, came from the same place.
    with b as (select id, pages, source from kiti.sessions where site_id=p_site and started_at>now()-interval '30 days' and id<>v.id order by started_at desc limit 50000),
      g as (select distinct session_id id from kiti.events where site_id=p_site and kind='goal' and at>now()-interval '30 days' and kiti.is_kpi(name,s.kpi)
        union select session_id from kiti.payments where s.kpi='payment' and site_id=p_site and at>now()-interval '30 days' and session_id is not null and amount>0),
      p as (select session_id id, sum(amount) a from kiti.payments where site_id=p_site and at>now()-interval '30 days' and session_id is not null and currency=s.currency group by 1),
      x as (select b.*, g.id is not null did, coalesce(p.a,0) a, b.pages>=least(v.pages,5) and (i=2 or b.source=v.source) alike from b left join g on g.id=b.id left join p on p.id=b.id)
    select count(*), count(*) filter(where did), count(*) filter(where alike), count(*) filter(where alike and did), sum(a) filter(where alike) into v_all, v_did, n, d, m from x;
    exit when n>=30; v_near := 'pages';
  end loop;
  return jsonb_build_object('kpi',s.kpi,'currency',s.currency,'visits',(select count(*) from kiti.sessions where site_id=p_site and visitor_id=p_visitor),'first',(select min(started_at) from kiti.sessions where site_id=p_site and visitor_id=p_visitor),
    'did',exists(select 1 from kiti.events where site_id=p_site and session_id=v.id and kind='goal' and kiti.is_kpi(name,s.kpi)) or (s.kpi='payment' and exists(select 1 from kiti.payments where site_id=p_site and session_id=v.id and amount>0)),
    'usual',case when v_all>=30 then round(v_did::numeric/v_all,4) end,'alike',n,'near',v_near,
    -- With few visits the guess stays close to the usual number.
    'chance',case when v_all>=30 and n>=30 then round((d+20*v_did::numeric/v_all)/(n+20),4) end,
    'worth',case when n>=30 and coalesce(m,0)>0 then round(m/n,2) end); end $$;
do $$ declare r record; begin
  for r in select p.oid::regprocedure sig, p.proname from pg_catalog.pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('globe_setup','set_globe_link','set_globe_music','shared_globe','visitor_card') loop
    execute format('revoke all on function %s from public, anon, authenticated',r.sig);
    execute format('grant execute on function %s to %s',r.sig,case when r.proname in ('globe_setup','set_globe_link','set_globe_music') then 'authenticated' else 'anon, authenticated' end); end loop; end $$;
