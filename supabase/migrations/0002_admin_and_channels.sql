-- Super admins, pausing a website, visitors by channel, and no more server API keys.
drop function if exists public.api_send(text,jsonb), public.create_api_key(uuid,text), public.delete_api_key(uuid,uuid);
drop table if exists kiti.api_keys;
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
  return (with v as (select site_id, count(distinct visitor_id) as month, count(distinct visitor_id) filter(where started_at>now()-interval '24 hours') today, count(distinct visitor_id) filter(where last_at>now()-interval '5 minutes') live from kiti.sessions where started_at>now()-interval '30 days' group by site_id)
    select jsonb_build_object(
      'sites',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'domain',s.domain,'owner',u.email,'created_at',s.created_at,'first_event_at',s.first_event_at,'paused',s.paused,'live',coalesce(v.live,0),'today',coalesce(v.today,0),'month',coalesce(v.month,0)) order by coalesce(v.month,0) desc, s.created_at desc) from kiti.sites s join auth.users u on u.id=s.owner_id left join v on v.site_id=s.id),'[]'::jsonb),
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

revoke all on all functions in schema kiti from public, anon, authenticated;
revoke all on function public.me(), public.admin_overview(), public.admin_site(uuid), public.admin_pause(uuid,boolean), public.traffic(uuid,text,timestamptz,timestamptz,jsonb,text) from public, anon, authenticated;
grant execute on function public.me(), public.admin_overview(), public.admin_site(uuid), public.admin_pause(uuid,boolean), public.traffic(uuid,text,timestamptz,timestamptz,jsonb,text) to authenticated;
grant execute on function public.traffic(uuid,text,timestamptz,timestamptz,jsonb,text) to anon;
