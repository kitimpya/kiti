-- Super admins, pausing a website, visitors by channel, a list of contacts, and no more server API keys.
-- The old key functions stay in the database but nobody can call them.
revoke all on function public.api_send(text,jsonb), public.create_api_key(uuid,text), public.delete_api_key(uuid,uuid) from public, anon, authenticated;
create or replace function public.site_setup(p_site uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); begin return jsonb_build_object('stripe',exists(select 1 from vault.secrets where name='kiti_stripe_'||s.id)); end $$;

-- Who is a super admin. Add a person in the SQL Editor: insert into kiti.admins values ('name@example.com');
-- It works only after that person has confirmed the email address.
create table if not exists kiti.admins (email text primary key check (email=lower(email)));
alter table kiti.admins enable row level security;
create or replace function kiti.is_admin() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from auth.users u join kiti.admins a on a.email=lower(u.email) where u.id=(select auth.uid()) and u.email_confirmed_at is not null) $$;
create or replace function kiti.readable(p_site uuid, p_share text) returns kiti.sites language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites; begin
  select * into s from kiti.sites where id=p_site and (owner_id=(select auth.uid()) or (length(p_share)>=20 and share_token=p_share) or kiti.is_admin());
  if s.id is null then raise exception 'Not found' using errcode='42501'; end if; return s; end $$;

-- A paused website stops collecting. Its old numbers stay.
alter table kiti.sites add column if not exists paused boolean not null default false;
do $$ declare d text := pg_get_functiondef('public.collect(jsonb)'::regprocedure); begin
  if position('not paused' in d)=0 then d := replace(d,'from kiti.sites where key=p->>''key'';','from kiti.sites where key=p->>''key'' and not paused;'); if position('not paused' in d)=0 then raise exception 'collect was not changed'; end if; execute d; end if; end $$;

create or replace function public.me() returns jsonb language sql stable security definer set search_path='' as $$ select jsonb_build_object('admin',kiti.is_admin()) $$;
create or replace function public.admin_overview() returns jsonb language plpgsql stable security definer set search_path='' as $$ begin
  if not kiti.is_admin() then raise exception 'Not found' using errcode='42501'; end if;
  return (with x as materialized (select site_id, visitor_id, id, started_at, last_at, source, region, country from kiti.sessions where started_at>now()-interval '30 days'),
    v as (select site_id, count(distinct visitor_id) as month, count(distinct visitor_id) filter(where started_at>now()-interval '24 hours') today, count(distinct visitor_id) filter(where last_at>now()-interval '5 minutes') live from x group by site_id),
    c as materialized (select site_id, at from kiti.events where kind='goal' and name in ('whatsapp_click','call_click') and at>now()-interval '30 days'),
    d as (select g::date as dd from generate_series((now() at time zone 'Africa/Nairobi')::date-29,(now() at time zone 'Africa/Nairobi')::date,interval '1 day') g)
    select jsonb_build_object(
      'days',(select jsonb_agg(jsonb_build_object('at',to_char(d.dd,'YYYY-MM-DD'),'visitors',(select count(distinct (site_id,visitor_id)) from x where (started_at at time zone 'Africa/Nairobi')::date=d.dd),'contacts',(select count(*) from c where (c.at at time zone 'Africa/Nairobi')::date=d.dd),'accounts',(select count(*) from auth.users u where (u.created_at at time zone 'Africa/Nairobi')::date=d.dd)) order by d.dd) from d),
      'sources',coalesce((select jsonb_agg(to_jsonb(q)) from (select source val, count(distinct (site_id,visitor_id)) visitors from x group by 1 order by 2 desc, 1 limit 50) q),'[]'::jsonb),
      'places',coalesce((select jsonb_agg(to_jsonb(q)) from (select coalesce(nullif(region,''),nullif(country,''),'Unknown') val, count(distinct (site_id,visitor_id)) visitors from x group by 1 order by 2 desc, 1 limit 100) q),'[]'::jsonb),
      'contacts',(select count(*) from c),
      'sites',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'domain',s.domain,'owner',u.email,'created_at',s.created_at,'first_event_at',s.first_event_at,'paused',s.paused,'live',coalesce(v.live,0),'today',coalesce(v.today,0),'month',coalesce(v.month,0),'contacts',(select count(*) from c where c.site_id=s.id)) order by coalesce(v.month,0) desc, s.created_at desc) from kiti.sites s join auth.users u on u.id=s.owner_id left join v on v.site_id=s.id),'[]'::jsonb),
      'users',coalesce((select jsonb_agg(jsonb_build_object('email',u.email,'created_at',u.created_at,'last_sign_in_at',u.last_sign_in_at,'confirmed',u.email_confirmed_at is not null,'sites',(select count(*) from kiti.sites s where s.owner_id=u.id),'admin',exists(select 1 from kiti.admins a where a.email=lower(u.email))) order by u.created_at desc) from auth.users u),'[]'::jsonb))); end $$;
create or replace function public.admin_site(p_site uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$ begin
  if not kiti.is_admin() then raise exception 'Not found' using errcode='42501'; end if;
  return (select jsonb_build_object('id',s.id,'key',s.key,'name',s.name,'domain',s.domain,'timezone',s.timezone,'currency',s.currency,'kpi',s.kpi,'share_token',null,'created_at',s.created_at,'first_event_at',s.first_event_at,'live',0,'today',0,'owner',u.email) from kiti.sites s join auth.users u on u.id=s.owner_id where s.id=p_site); end $$;
create or replace function public.admin_pause(p_site uuid, p_paused boolean) returns void language plpgsql security definer set search_path='' as $$ begin
  if not kiti.is_admin() then raise exception 'Not found' using errcode='42501'; end if; update kiti.sites set paused=p_paused where id=p_site; end $$;

-- Visitors in each hour, day or month, split by channel, for the stacked chart.
create or replace function public.traffic(p_site uuid, p_unit text, p_from timestamptz, p_to timestamptz, p_filters jsonb default '{}', p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); begin
  if p_unit not in ('hour','day','month') then raise exception 'Wrong unit'; end if;
  return (select coalesce(jsonb_object_agg(q.at,q.c),'{}'::jsonb) from (select at, jsonb_object_agg(channel,n) c from (select to_char(date_trunc(p_unit,started_at at time zone s.timezone),'YYYY-MM-DD"T"HH24:MI') at, channel, count(distinct visitor_id) n from kiti.pick(p_site,p_from,p_to,coalesce(p_filters,'{}'::jsonb)) group by 1,2) x group by at) q); end $$;

-- Every WhatsApp and call tap: the page it was on, the place, the source and the phone.
create or replace function public.contacts(p_site uuid, p_from timestamptz, p_to timestamptz, p_filters jsonb default '{}', p_kind text default '', p_offset integer default 0, p_limit integer default 10, p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); begin return (
  with t as materialized (select e.id, e.at, e.name kind, e.path, e.props, x.visitor_id visitor, x.source, x.campaign, x.country, x.region, x.city, x.os, x.browser, x.is_returning, coalesce(nullif(x.region,''),nullif(x.country,''),'Unknown') place
    from kiti.pick(p_site,p_from,p_to,coalesce(p_filters,'{}'::jsonb)) x join kiti.events e on e.site_id=p_site and e.session_id=x.id and e.kind='goal' and e.name in ('whatsapp_click','call_click') where x.goals>0),
  f as (select * from t where p_kind='' or kind=p_kind)
  select jsonb_build_object('whatsapp',(select count(*) from t where kind='whatsapp_click'),'calls',(select count(*) from t where kind='call_click'),'people',(select count(distinct visitor) from t),'total',(select count(*) from f),
    'pages',coalesce((select jsonb_agg(to_jsonb(q)) from (select path val, count(*) filter(where kind='whatsapp_click') whatsapp, count(*) filter(where kind='call_click') calls from t group by 1 order by count(*) desc, 1 limit 100) q),'[]'::jsonb),
    'places',coalesce((select jsonb_agg(to_jsonb(q)) from (select place val, count(*) filter(where kind='whatsapp_click') whatsapp, count(*) filter(where kind='call_click') calls from t group by 1 order by count(*) desc, 1 limit 100) q),'[]'::jsonb),
    'rows',coalesce((select jsonb_agg(to_jsonb(q)-'id'-'place') from (select * from f order by at desc, id desc offset greatest(p_offset,0) limit least(greatest(p_limit,1),1000)) q),'[]'::jsonb))); end $$;

revoke all on all functions in schema kiti from public, anon, authenticated;
revoke all on function public.me(), public.admin_overview(), public.admin_site(uuid), public.admin_pause(uuid,boolean), public.traffic(uuid,text,timestamptz,timestamptz,jsonb,text), public.contacts(uuid,timestamptz,timestamptz,jsonb,text,integer,integer,text) from public, anon, authenticated;
grant execute on function public.me(), public.admin_overview(), public.admin_site(uuid), public.admin_pause(uuid,boolean), public.traffic(uuid,text,timestamptz,timestamptz,jsonb,text), public.contacts(uuid,timestamptz,timestamptz,jsonb,text,integer,integer,text) to authenticated;
grant execute on function public.traffic(uuid,text,timestamptz,timestamptz,jsonb,text), public.contacts(uuid,timestamptz,timestamptz,jsonb,text,integer,integer,text) to anon;
