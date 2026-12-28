-- Paystack payments, super admins, pausing a website, visitors by channel, a list of contacts, and no more server API keys.
-- The old key functions stay in the database but nobody can call them.
revoke all on function public.api_send(text,jsonb), public.create_api_key(uuid,text), public.delete_api_key(uuid,uuid) from public, anon, authenticated;

-- Payments come from Paystack. The old payment functions stay in the database but nobody can call them.
revoke all on function public.stripe_event(text,text,text), public.set_stripe_secret(uuid,text) from public, anon, authenticated;
create or replace function public.site_setup(p_site uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); begin return jsonb_build_object('paystack',exists(select 1 from vault.secrets where name='kiti_paystack_'||s.id)); end $$;
create or replace function public.set_paystack_secret(p_site uuid, p_secret text) returns void language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); v uuid; n text := 'kiti_paystack_'||p_site; begin
  if coalesce(p_secret,'')='' then delete from vault.secrets where name=n; return; end if;
  if p_secret !~ '^whsec_[A-Za-z0-9+/=_-]{10,200}$' then raise exception 'Use the webhook signing secret. It starts with whsec_'; end if;
  select id into v from vault.secrets where name=n; if v is null then perform vault.create_secret(p_secret,n); else perform vault.update_secret(v,p_secret); end if; end $$;
create or replace function public.delete_site(p_site uuid, p_domain text) returns void language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); begin if p_domain<>s.domain then raise exception 'The website name does not match'; end if; delete from vault.secrets where name='kiti_paystack_'||s.id; delete from kiti.sites where id=p_site; end $$;

-- After a payment, Paystack sends the customer back with the payment reference in the address. That links the payment to the visitor.
create table if not exists kiti.payment_refs (site_id uuid not null references kiti.sites(id) on delete cascade, reference text not null, visitor_id uuid not null, session_id uuid not null, at timestamptz not null default now(), primary key (site_id, reference));
alter table kiti.payment_refs enable row level security;
create or replace function kiti.link_reference(p_site uuid, p_ref text, p_vid uuid, p_sid uuid) returns void language plpgsql set search_path='' as $$ declare v_sub text; begin
  if p_ref !~ '^[A-Za-z0-9._=-]{4,100}$' then return; end if;
  insert into kiti.payment_refs(site_id,reference,visitor_id,session_id) values(p_site,p_ref,p_vid,p_sid) on conflict do nothing; if not found then return; end if;
  update kiti.payments set visitor_id=p_vid, session_id=p_sid where site_id=p_site and external_id=p_ref and session_id is null returning subscription_id into v_sub;
  if v_sub is not null then update kiti.subscriptions set visitor_id=p_vid, session_id=p_sid where site_id=p_site and external_id=v_sub and session_id is null; end if; end $$;
do $$ declare d text := pg_get_functiondef('public.collect(jsonb)'::regprocedure); begin
  if position('link_reference' in d)=0 then d := regexp_replace(d,'\n  return true;\s*end','
  if p->>''payref'' is not null then perform kiti.link_reference(s.id,p->>''payref'',v_vid,v_sid); end if;
  return true;
end'); if position('link_reference' in d)=0 then raise exception 'collect was not changed'; end if; execute d; end if; end $$;

create or replace function public.paystack_event(p_key text, p_payload text, p_signature text) returns integer language plpgsql security definer set search_path='' as $$
declare s kiti.sites; v_secret text; v_t text; v_sig text; e jsonb; o jsonb; m jsonb; cur text; v_vid uuid; v_sid uuid; v_ref text; v_sub text; v_at timestamptz; v_mrr numeric; v_every text; v_kind text; v_known boolean;
begin
  select * into s from kiti.sites where key=p_key; if s.id is null or length(p_payload)>300000 then return 404; end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name='kiti_paystack_'||s.id; if v_secret is null then return 404; end if;
  v_t := (regexp_match(p_signature,'(?:^|,)\s*t=(\d{9,11})'))[1]; if v_t is null or abs(extract(epoch from now())-v_t::bigint)>300 then return 401; end if;
  v_sig := encode(extensions.hmac(convert_to(v_t||'.'||p_payload,'utf8'),convert_to(v_secret,'utf8'),'sha512'),'hex');
  if not exists(select 1 from regexp_matches(p_signature,'v1=whk_[A-Za-z0-9_-]+:([0-9a-f]{128})','g') r where extensions.digest(r[1],'sha256')=extensions.digest(v_sig,'sha256')) then return 401; end if;
  e := p_payload::jsonb; o := e->'data'; if coalesce(o->>'domain','live')='test' then return 200; end if;
  cur := upper(coalesce(o->>'currency',o#>>'{plan,currency}',s.currency));
  if nullif(o#>>'{plan,plan_code}','') is not null and nullif(o#>>'{customer,customer_code}','') is not null then
    v_sub := (o#>>'{customer,customer_code}')||':'||(o#>>'{plan,plan_code}'); v_every := o#>>'{plan,interval}';
    v_mrr := round(coalesce((o#>>'{plan,amount}')::numeric,(o->>'amount')::numeric,0)/100*case v_every when 'hourly' then 730 when 'daily' then 365.0/12 when 'weekly' then 52.0/12 when 'quarterly' then 1.0/3 when 'biannually' then 1.0/6 when 'annually' then 1.0/12 else 1 end,2);
  end if;
  if e->>'event'='charge.success' and (o->>'amount')::numeric>0 then
    v_ref := o->>'reference'; v_at := coalesce((o->>'paid_at')::timestamptz,(o->>'paidAt')::timestamptz,now()); m := o->'metadata';
    if jsonb_typeof(m)='string' then begin m := (o->>'metadata')::jsonb; exception when others then m := null; end; end if;
    if jsonb_typeof(m)='object' then v_vid := kiti.uuid_or_null(m->>'kiti_visitor_id'); v_sid := kiti.uuid_or_null(m->>'kiti_session_id'); end if;
    if v_vid is null then select visitor_id, session_id into v_vid, v_sid from kiti.payment_refs where site_id=s.id and reference=v_ref; end if;
    if v_sub is not null then
      v_known := exists(select 1 from kiti.payments where site_id=s.id and subscription_id=v_sub and external_id<>v_ref and at<=v_at); v_kind := case when v_known then 'renewal' else 'new' end;
      perform kiti.save_subscription(s.id,v_sub,'active',v_mrr,cur,v_at,v_vid,v_sid);
    end if;
    perform kiti.save_payment(s.id,v_ref,v_at,(o->>'amount')::numeric/100,cur,coalesce(v_kind,'one_time'),v_sub,v_vid,v_sid);
  elsif e->>'event'='subscription.create' and v_sub is not null then perform kiti.save_subscription(s.id,v_sub,'active',v_mrr,cur,coalesce((o->>'created_at')::timestamptz,(o->>'createdAt')::timestamptz,to_timestamp(v_t::bigint)),null,null);
  elsif e->>'event'='subscription.disable' and v_sub is not null then perform kiti.save_subscription(s.id,v_sub,'canceled',0,cur,to_timestamp(v_t::bigint),null,null);
  elsif e->>'event'='refund.processed' and (o->>'amount')::numeric>0 then
    select visitor_id, session_id into v_vid, v_sid from kiti.payments where site_id=s.id and external_id=o->>'transaction_reference';
    perform kiti.save_payment(s.id,'refund_'||coalesce(nullif(o->>'refund_reference',''),o->>'transaction_reference'),to_timestamp(v_t::bigint),-(o->>'amount')::numeric/100,cur,'refund',null,v_vid,v_sid);
  end if;
  return 200;
end $$;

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
revoke all on function public.me(), public.admin_overview(), public.admin_site(uuid), public.admin_pause(uuid,boolean), public.traffic(uuid,text,timestamptz,timestamptz,jsonb,text), public.contacts(uuid,timestamptz,timestamptz,jsonb,text,integer,integer,text), public.set_paystack_secret(uuid,text), public.paystack_event(text,text,text) from public, anon, authenticated;
grant execute on function public.me(), public.admin_overview(), public.admin_site(uuid), public.admin_pause(uuid,boolean), public.traffic(uuid,text,timestamptz,timestamptz,jsonb,text), public.contacts(uuid,timestamptz,timestamptz,jsonb,text,integer,integer,text), public.set_paystack_secret(uuid,text), public.paystack_event(text,text,text) to authenticated;
grant execute on function public.traffic(uuid,text,timestamptz,timestamptz,jsonb,text), public.contacts(uuid,timestamptz,timestamptz,jsonb,text,integer,integer,text), public.paystack_event(text,text,text) to anon;
