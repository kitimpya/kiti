-- Kiti database. Tables live in the private schema "kiti", which the API does not expose.
-- Everything goes through the functions below, and each one checks who is asking.
create extension if not exists pgcrypto with schema extensions;
create schema if not exists kiti;
revoke all on schema kiti from public, anon, authenticated;

create table kiti.sites (
  id uuid primary key default gen_random_uuid(), key text not null unique, owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null, domain text not null, timezone text not null default 'Africa/Nairobi', currency text not null default 'KES',
  kpi text not null default 'contact', share_token text unique, created_at timestamptz not null default now(), first_event_at timestamptz
);
create index on kiti.sites(owner_id);
create table kiti.sessions (
  site_id uuid not null references kiti.sites(id) on delete cascade, id uuid not null, visitor_id uuid not null,
  started_at timestamptz not null default now(), last_at timestamptz not null default now(),
  source text not null default 'Direct', channel text not null default 'Direct', campaign text not null default '', ad text not null default '', keyword text not null default '', referrer text not null default '',
  entry text not null default '/', exit text not null default '/', country text not null default '', region text not null default '', city text not null default '',
  device text not null default '', os text not null default '', browser text not null default '',
  pages integer not null default 0, goals integer not null default 0, is_returning boolean not null default false,
  primary key (site_id, id)
);
create index on kiti.sessions(site_id, started_at desc);
create index on kiti.sessions(site_id, last_at desc);
create index on kiti.sessions(site_id, visitor_id, started_at);
create table kiti.events (
  id bigint generated always as identity primary key, site_id uuid not null, session_id uuid not null, visitor_id uuid not null,
  at timestamptz not null default now(), kind text not null check (kind in ('page','goal')), name text not null default '', path text not null default '/', props jsonb,
  foreign key (site_id, session_id) references kiti.sessions(site_id, id) on delete cascade
);
create index on kiti.events(site_id, session_id, id);
create index on kiti.events(site_id, at);
create index on kiti.events(site_id, visitor_id, at);
create table kiti.payments (
  site_id uuid not null references kiti.sites(id) on delete cascade, external_id text not null, at timestamptz not null default now(),
  amount numeric(16,2) not null, currency text not null, kind text not null check (kind in ('one_time','new','renewal','refund')),
  subscription_id text, visitor_id uuid, session_id uuid, primary key (site_id, external_id)
);
create index on kiti.payments(site_id, at);
create index on kiti.payments(site_id, visitor_id);
create table kiti.subscriptions (
  site_id uuid not null references kiti.sites(id) on delete cascade, external_id text not null, status text not null default 'pending', mrr numeric(16,2) not null default 0, currency text not null default '',
  visitor_id uuid, session_id uuid, started_at timestamptz not null default now(), ended_at timestamptz, event_at timestamptz not null default 'epoch', primary key (site_id, external_id)
);
-- One row each time a subscription's monthly value changes, so MRR can be drawn for any past day.
create table kiti.mrr_changes (
  id bigint generated always as identity primary key, site_id uuid not null, subscription_id text not null, at timestamptz not null, mrr numeric(16,2) not null,
  foreign key (site_id, subscription_id) references kiti.subscriptions(site_id, external_id) on delete cascade
);
create index on kiti.mrr_changes(site_id, subscription_id, at);
create table kiti.api_keys (id uuid primary key default gen_random_uuid(), site_id uuid not null references kiti.sites(id) on delete cascade, name text not null default '', hash text not null unique, hint text not null, created_at timestamptz not null default now(), last_used_at timestamptz);
create index on kiti.api_keys(site_id);
create table kiti.funnels (id uuid primary key default gen_random_uuid(), site_id uuid not null references kiti.sites(id) on delete cascade, name text not null, steps jsonb not null, created_at timestamptz not null default now());
create index on kiti.funnels(site_id);
do $$ declare t text; begin foreach t in array array['sites','sessions','events','payments','subscriptions','mrr_changes','api_keys','funnels'] loop execute format('alter table kiti.%I enable row level security', t); end loop; end $$;

-- ---------- helpers ----------
create function kiti.owned(p_site uuid) returns kiti.sites language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites; begin
  select * into s from kiti.sites where id=p_site and owner_id=(select auth.uid());
  if s.id is null then raise exception 'Not found' using errcode='42501'; end if; return s; end $$;
create function kiti.readable(p_site uuid, p_share text) returns kiti.sites language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites; begin
  select * into s from kiti.sites where id=p_site and (owner_id=(select auth.uid()) or (length(p_share)>=20 and share_token=p_share));
  if s.id is null then raise exception 'Not found' using errcode='42501'; end if; return s; end $$;
create function kiti.uuid_or_null(v text) returns uuid language sql immutable set search_path='' as $$ select case when v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v::uuid end $$;
create function kiti.is_kpi(p_name text, p_kpi text) returns boolean language sql immutable set search_path='' as $$ select case when p_kpi='contact' then p_name in ('whatsapp_click','call_click') else p_name=p_kpi end $$;
-- The visit a payment belongs to: the one named, else the visitor's latest.
create function kiti.find_session(p_site uuid, p_vid uuid, p_sid uuid) returns uuid language sql stable set search_path='' as $$
  select id from kiti.sessions where site_id=p_site and visitor_id=p_vid order by (id is not distinct from p_sid) desc, started_at desc limit 1 $$;

-- ---------- collecting ----------
create function public.collect(p jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare s kiti.sites; v_sid uuid := kiti.uuid_or_null(p->>'sid'); v_vid uuid := kiti.uuid_or_null(p->>'vid'); v_kind text := p->>'kind'; v_host text := lower(coalesce(p->>'host','')); v_path text := left(coalesce(nullif(p->>'path',''),'/'),300); v_n integer; v_owner uuid;
begin
  if v_sid is null or v_vid is null or v_kind is null or v_kind not in ('page','goal','ping') then return false; end if;
  select * into s from kiti.sites where key=p->>'key'; if s.id is null then return false; end if;
  if v_host<>s.domain and right(v_host,length(s.domain)+1)<>'.'||s.domain then return false; end if;
  select visitor_id, pages+goals into v_owner, v_n from kiti.sessions where site_id=s.id and id=v_sid;
  if v_owner is not null and v_owner<>v_vid then return false; end if;
  if v_kind='ping' then update kiti.sessions set last_at=now() where site_id=s.id and id=v_sid and last_at>now()-interval '45 minutes'; return found; end if;
  if v_owner is null then
    -- Stops one website from being flooded.
    if (select count(*) from (select 1 from kiti.sessions where site_id=s.id and started_at>now()-interval '1 minute' limit 3000) x)>=3000 then return false; end if;
    insert into kiti.sessions(site_id,id,visitor_id,source,channel,campaign,ad,keyword,referrer,entry,exit,country,region,city,device,os,browser,is_returning)
    values(s.id,v_sid,v_vid,left(coalesce(nullif(p->>'source',''),'Direct'),60),left(coalesce(nullif(p->>'channel',''),'Direct'),30),left(coalesce(p->>'campaign',''),100),left(coalesce(p->>'ad',''),100),left(coalesce(p->>'keyword',''),100),left(coalesce(p->>'referrer',''),120),v_path,v_path,left(coalesce(p->>'country',''),2),left(coalesce(p->>'region',''),60),left(coalesce(p->>'city',''),80),left(coalesce(p->>'device',''),12),left(coalesce(p->>'os',''),20),left(coalesce(p->>'browser',''),30),
      exists(select 1 from kiti.sessions o where o.site_id=s.id and o.visitor_id=v_vid)) on conflict do nothing;
    if s.first_event_at is null then update kiti.sites set first_event_at=now() where id=s.id and first_event_at is null; end if;
  elsif v_n>=1000 then return false; end if;
  if v_kind='goal' and coalesce(p->>'name','') !~ '^[a-z0-9_:-]{1,64}$' then return false; end if;
  insert into kiti.events(site_id,session_id,visitor_id,kind,name,path,props) values(s.id,v_sid,v_vid,v_kind,case when v_kind='goal' then p->>'name' else '' end,v_path,case when v_kind='goal' and jsonb_typeof(p->'props')='object' and length((p->'props')::text)<4000 and p->'props'<>'{}'::jsonb then p->'props' end);
  update kiti.sessions set last_at=now(), pages=pages+(v_kind='page')::int, goals=goals+(v_kind='goal')::int, exit=case when v_kind='page' then v_path else exit end where site_id=s.id and id=v_sid;
  return true;
end $$;

create function kiti.save_payment(p_site uuid, p_ext text, p_at timestamptz, p_amount numeric, p_currency text, p_kind text, p_sub text, p_vid uuid, p_sid uuid) returns void language plpgsql set search_path='' as $$
declare v_vid uuid := p_vid; v_ses uuid; begin
  if p_sub is not null and v_vid is null then select visitor_id, session_id into v_vid, v_ses from kiti.subscriptions where site_id=p_site and external_id=p_sub; end if;
  if v_ses is null and v_vid is not null then v_ses := kiti.find_session(p_site, v_vid, p_sid); end if;
  insert into kiti.payments(site_id,external_id,at,amount,currency,kind,subscription_id,visitor_id,session_id) values(p_site,left(p_ext,200),p_at,p_amount,upper(left(p_currency,3)),p_kind,p_sub,v_vid,v_ses)
  on conflict (site_id,external_id) do update set amount=excluded.amount, visitor_id=coalesce(kiti.payments.visitor_id,excluded.visitor_id), session_id=coalesce(kiti.payments.session_id,excluded.session_id);
end $$;
create function kiti.save_subscription(p_site uuid, p_ext text, p_status text, p_mrr numeric, p_currency text, p_at timestamptz, p_vid uuid, p_sid uuid) returns void language plpgsql set search_path='' as $$
declare o kiti.subscriptions; v_ses uuid; v_live numeric; begin
  insert into kiti.subscriptions(site_id,external_id,started_at) values(p_site,p_ext,p_at) on conflict do nothing;
  select * into o from kiti.subscriptions where site_id=p_site and external_id=p_ext for update;
  if p_vid is not null and o.session_id is null then
    v_ses := kiti.find_session(p_site,p_vid,p_sid); update kiti.subscriptions set visitor_id=p_vid, session_id=v_ses where site_id=p_site and external_id=p_ext;
    update kiti.payments set visitor_id=p_vid, session_id=v_ses where site_id=p_site and subscription_id=p_ext and session_id is null;
  end if;
  -- Payment companies can deliver messages out of order, so an older one never overwrites a newer one.
  if p_status is null or p_at<o.event_at then return; end if;
  v_live := case when p_status in ('active','past_due') then p_mrr else 0 end;
  if v_live<>(case when o.status in ('active','past_due') then o.mrr else 0 end) then insert into kiti.mrr_changes(site_id,subscription_id,at,mrr) values(p_site,p_ext,p_at,v_live); end if;
  update kiti.subscriptions set status=p_status, mrr=p_mrr, currency=upper(left(p_currency,3)), event_at=p_at, ended_at=case when p_status in ('canceled','unpaid','incomplete_expired') then p_at end where site_id=p_site and external_id=p_ext;
end $$;
create function kiti.monthly(p_amount numeric, p_interval text, p_count integer) returns numeric language sql immutable set search_path='' as $$
  select round(p_amount/greatest(coalesce(p_count,1),1)*case p_interval when 'day' then 365.0/12 when 'week' then 52.0/12 when 'year' then 1.0/12 else 1 end,2) $$;

-- For a customer's own server, with a secret key made in Settings.
create function public.api_send(p_token text, p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare s kiti.sites; k kiti.api_keys; t text := p->>'type'; v_vid uuid := kiti.uuid_or_null(p->>'visitor_id'); v_sid uuid := kiti.uuid_or_null(p->>'session_id'); v_ses uuid; v_amt numeric; v_at timestamptz;
begin
  select * into k from kiti.api_keys where hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex');
  if k.id is null then return jsonb_build_object('ok',false,'status',401,'error','Wrong API key'); end if;
  if k.last_used_at is null or k.last_used_at<now()-interval '1 minute' then update kiti.api_keys set last_used_at=now() where id=k.id; end if;
  select * into s from kiti.sites where id=k.site_id;
  begin v_at := coalesce((p->>'at')::timestamptz, now()); if v_at>now()+interval '1 day' then v_at := now(); end if;
    v_amt := (p->>'amount')::numeric; exception when others then return jsonb_build_object('ok',false,'status',400,'error','amount must be a number and at must be a date'); end;
  if t='goal' then
    if coalesce(p->>'name','') !~ '^[a-z0-9_:-]{1,64}$' then return jsonb_build_object('ok',false,'status',400,'error','name: use lowercase letters, numbers, _ - :'); end if;
    v_ses := kiti.find_session(s.id,v_vid,v_sid); if v_ses is null then return jsonb_build_object('ok',false,'status',404,'error','Unknown visitor_id'); end if;
    insert into kiti.events(site_id,session_id,visitor_id,at,kind,name,path,props) select s.id,v_ses,v_vid,v_at,'goal',p->>'name',x.exit,case when jsonb_typeof(p->'props')='object' and length((p->'props')::text)<4000 then p->'props' end from kiti.sessions x where x.site_id=s.id and x.id=v_ses;
    update kiti.sessions set goals=goals+1 where site_id=s.id and id=v_ses;
  elsif t='payment' then
    if v_amt is null or abs(v_amt)>1e11 or coalesce(p->>'id','')='' or coalesce(p->>'currency',s.currency) !~* '^[a-z]{3}$' then return jsonb_build_object('ok',false,'status',400,'error','amount, id and a 3 letter currency are needed'); end if;
    if coalesce(p->>'kind','one_time') not in ('one_time','new','renewal','refund') then return jsonb_build_object('ok',false,'status',400,'error','kind: one_time, new, renewal or refund'); end if;
    if p->>'kind'='refund' then v_amt := -abs(v_amt); end if;
    perform kiti.save_payment(s.id,p->>'id',v_at,v_amt,coalesce(p->>'currency',s.currency),coalesce(p->>'kind','one_time'),left(p->>'subscription_id',200),v_vid,v_sid);
  elsif t='subscription' then
    if v_amt is null or v_amt<0 or v_amt>1e11 or coalesce(p->>'id','')='' or coalesce(p->>'status','active') not in ('active','trialing','past_due','canceled') or coalesce(p->>'interval','month') not in ('day','week','month','year') or coalesce(p->>'currency',s.currency) !~* '^[a-z]{3}$' then
      return jsonb_build_object('ok',false,'status',400,'error','id, amount, interval (day, week, month, year) and status (active, trialing, past_due, canceled) are needed'); end if;
    perform kiti.save_subscription(s.id,left(p->>'id',200),coalesce(p->>'status','active'),kiti.monthly(v_amt,coalesce(p->>'interval','month'),1),coalesce(p->>'currency',s.currency),v_at,v_vid,v_sid);
  else return jsonb_build_object('ok',false,'status',400,'error','type: goal, payment or subscription'); end if;
  return jsonb_build_object('ok',true,'status',200);
end $$;

-- Stripe messages. The signature is checked here, so the signing secret never leaves the database.
create function public.stripe_event(p_key text, p_payload text, p_signature text) returns integer language plpgsql security definer set search_path='' as $$
declare s kiti.sites; v_secret text; v_t text; v_sig text; e jsonb; o jsonb; m jsonb; cur text; f numeric; v_vid uuid; v_sid uuid; v_sub text; v_at timestamptz; v_mrr numeric;
begin
  select * into s from kiti.sites where key=p_key; if s.id is null or length(p_payload)>300000 then return 404; end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name='kiti_stripe_'||s.id; if v_secret is null then return 404; end if;
  v_t := (regexp_match(p_signature,'(?:^|,)\s*t=(\d{9,11})'))[1]; if v_t is null or abs(extract(epoch from now())-v_t::bigint)>300 then return 400; end if;
  v_sig := encode(extensions.hmac(convert_to(v_t||'.'||p_payload,'utf8'),convert_to(v_secret,'utf8'),'sha256'),'hex');
  if not exists(select 1 from regexp_matches(p_signature,'v1=([0-9a-f]{64})','g') r where extensions.digest(r[1],'sha256')=extensions.digest(v_sig,'sha256')) then return 400; end if;
  e := p_payload::jsonb; o := e#>'{data,object}'; m := coalesce(o->'metadata','{}'::jsonb); cur := upper(coalesce(o->>'currency',s.currency)); v_at := to_timestamp((e->>'created')::bigint);
  f := case when cur in ('BIF','CLP','DJF','GNF','JPY','KMF','KRW','MGA','PYG','RWF','UGX','VND','VUV','XAF','XOF','XPF') then case when cur='UGX' then 100 else 1 end when cur in ('BHD','JOD','KWD','OMR','TND') then 1000 else 100 end;
  v_vid := coalesce(kiti.uuid_or_null(m->>'kiti_visitor_id'),kiti.uuid_or_null(split_part(coalesce(o->>'client_reference_id',''),'_',1)));
  v_sid := coalesce(kiti.uuid_or_null(m->>'kiti_session_id'),kiti.uuid_or_null(split_part(coalesce(o->>'client_reference_id',''),'_',2)));
  if e->>'type' in ('checkout.session.completed','checkout.session.async_payment_succeeded') then
    if o->>'mode'='subscription' then perform kiti.save_subscription(s.id,o->>'subscription',null,0,cur,v_at,v_vid,v_sid);
    elsif o->>'payment_status'='paid' and (o->>'amount_total')::numeric>0 then perform kiti.save_payment(s.id,coalesce(o->>'payment_intent',o->>'id'),v_at,(o->>'amount_total')::numeric/f,cur,'one_time',null,v_vid,v_sid); end if;
  elsif e->>'type'='invoice.paid' and (o->>'amount_paid')::numeric>0 then
    v_sub := coalesce(o->>'subscription',o#>>'{parent,subscription_details,subscription}');
    perform kiti.save_payment(s.id,o->>'id',v_at,(o->>'amount_paid')::numeric/f,cur,case when v_sub is null then 'one_time' when o->>'billing_reason'='subscription_create' then 'new' else 'renewal' end,v_sub,v_vid,v_sid);
  elsif e->>'type' in ('customer.subscription.created','customer.subscription.updated','customer.subscription.deleted') then
    select coalesce(sum(kiti.monthly(coalesce((i#>>'{price,unit_amount_decimal}')::numeric,(i#>>'{price,unit_amount}')::numeric,0)*coalesce((i->>'quantity')::numeric,1)/f,i#>>'{price,recurring,interval}',(i#>>'{price,recurring,interval_count}')::int)),0) into v_mrr from jsonb_array_elements(coalesce(o#>'{items,data}','[]'::jsonb)) i;
    perform kiti.save_subscription(s.id,o->>'id',case when e->>'type'='customer.subscription.deleted' then 'canceled' else o->>'status' end,v_mrr,cur,v_at,v_vid,v_sid);
  elsif e->>'type'='charge.refunded' then
    select visitor_id, session_id into v_vid, v_sid from kiti.payments where site_id=s.id and external_id=o->>'payment_intent';
    perform kiti.save_payment(s.id,'refund_'||(o->>'id'),v_at,-(o->>'amount_refunded')::numeric/f,cur,'refund',null,v_vid,v_sid);
  end if;
  return 200;
end $$;

-- ---------- reading ----------
create function kiti.pick(p_site uuid, p_from timestamptz, p_to timestamptz, f jsonb) returns setof kiti.sessions language sql stable set search_path='' as $$
  select * from kiti.sessions s where s.site_id=p_site and s.started_at>=p_from and s.started_at<p_to
    and (f->>'source' is null or s.source=f->>'source') and (f->>'channel' is null or s.channel=f->>'channel') and (f->>'campaign' is null or s.campaign=f->>'campaign') and (f->>'ad' is null or s.ad=f->>'ad') and (f->>'keyword' is null or s.keyword=f->>'keyword')
    and (f->>'country' is null or s.country=f->>'country') and (f->>'region' is null or s.region=f->>'region') and (f->>'city' is null or s.city=f->>'city') and (f->>'device' is null or s.device=f->>'device') and (f->>'os' is null or s.os=f->>'os') and (f->>'browser' is null or s.browser=f->>'browser')
    and (f->>'entry' is null or s.entry=f->>'entry') and (f->>'exit' is null or s.exit=f->>'exit') and (f->>'visitor' is null or s.is_returning=(f->>'visitor'='Returning'))
    and (f->>'page' is null or exists(select 1 from kiti.events e where e.site_id=s.site_id and e.session_id=s.id and e.kind='page' and e.path=f->>'page'))
    and (f->>'goal' is null or exists(select 1 from kiti.events e where e.site_id=s.site_id and e.session_id=s.id and e.kind='goal' and e.name=f->>'goal'))
$$;
-- One row per visit plus one row per payment, so visits and money can be grouped the same way.
create function kiti.base(p_site uuid, p_from timestamptz, p_to timestamptz, f jsonb, p_kpi text, p_currency text) returns table(at timestamptz, sid uuid, visitor uuid, converted uuid, revenue numeric, s kiti.sessions) language sql stable set search_path='' as $$
  select x.started_at, x.id, x.visitor_id, case when p_kpi<>'payment' and x.goals>0 and exists(select 1 from kiti.events e where e.site_id=x.site_id and e.session_id=x.id and e.kind='goal' and kiti.is_kpi(e.name,p_kpi)) then x.visitor_id end, 0::numeric, x::kiti.sessions from kiti.pick(p_site,p_from,p_to,f) x
  union all
  select p.at, null, null, case when p_kpi='payment' and p.kind in ('one_time','new') then coalesce(p.visitor_id,extensions.gen_random_uuid()) end, p.amount, x::kiti.sessions
  from kiti.payments p left join kiti.sessions x on x.site_id=p.site_id and x.id=p.session_id
  where p.site_id=p_site and p.at>=p_from and p.at<p_to and p.currency=p_currency and (f='{}'::jsonb or exists(select 1 from kiti.pick(p_site,x.started_at,x.started_at+interval '1 microsecond',f) q where q.id=x.id))
$$;
create function kiti.kpis(p_site uuid, p_from timestamptz, p_to timestamptz, f jsonb, p_kpi text, p_currency text) returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('visitors',count(distinct visitor),'visits',count(sid),'pageviews',coalesce(sum((s).pages) filter(where sid is not null),0),'conversions',count(distinct converted),'revenue',sum(revenue),
    'bounce',case when count(sid)>0 then round(100.0*count(*) filter(where sid is not null and (s).pages<=1 and (s).goals=0)/count(sid),1) end,
    'seconds',round(avg(extract(epoch from (s).last_at-(s).started_at)) filter(where sid is not null)))
  from kiti.base(p_site,p_from,p_to,f,p_kpi,p_currency) $$;

create function public.stats(p_site uuid, p_from timestamptz, p_to timestamptz, p_filters jsonb default '{}', p_share text default '', p_before timestamptz default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); f jsonb := coalesce(p_filters,'{}'::jsonb); v_from timestamptz := greatest(p_from,s.created_at-interval '1 day'); v_unit text; v_was timestamptz := coalesce(p_before,p_from-(p_to-p_from)); v_step interval; r jsonb; begin
  if p_to<=p_from or p_to-p_from>interval '11 years' then raise exception 'Wrong dates'; end if;
  if p_to-p_from<=interval '49 hours' then v_unit:='hour'; v_step:='1 hour'; elsif p_to-p_from<=interval '95 days' then v_unit:='day'; v_step:='1 day'; else v_unit:='month'; v_step:='1 month'; end if;
  with b as materialized (select * from kiti.base(p_site,p_from,p_to,f,s.kpi,s.currency)),
  d as (select x.dim, x.val, count(distinct b.visitor) visitors, count(distinct b.converted) conversions, sum(b.revenue) revenue from b cross join lateral (values
      ('source',(b.s).source),('channel',(b.s).channel),('campaign',(b.s).campaign),('ad',(b.s).ad),('keyword',(b.s).keyword),('entry',(b.s).entry),('exit',(b.s).exit),
      ('country',coalesce(nullif((b.s).country,''),'Unknown')),('region',(b.s).region),('city',(b.s).city),('device',(b.s).device),('os',(b.s).os),('browser',(b.s).browser),
      ('visitor',case when (b.s).is_returning then 'Returning' else 'New' end),('hour',to_char((b.s).started_at at time zone s.timezone,'HH24')),('day',to_char((b.s).started_at at time zone s.timezone,'ID'))) x(dim,val)
    where (b.s).id is not null and x.val<>'' group by x.dim,x.val),
  pg as (select 'page'::text dim, e.path val, count(distinct e.visitor_id) visitors, count(distinct b.converted) conversions, 0::numeric revenue from b join kiti.events e on e.site_id=p_site and e.session_id=b.sid and e.kind='page' group by e.path),
  ranked as (select *, row_number() over(partition by dim order by visitors desc, conversions desc, val) n from (select * from d union all select * from pg) u),
  g as (select e.name val, count(*) total, count(distinct e.visitor_id) visitors from b join kiti.events e on e.site_id=p_site and e.session_id=b.sid and e.kind='goal' group by e.name order by 3 desc, 1 limit 100),
  t as (select date_trunc(v_unit,b.at at time zone s.timezone) at, count(distinct visitor) visitors, count(distinct converted) conversions, sum(revenue) revenue from b group by 1),
  ax as (select a from generate_series(date_trunc(v_unit,(case when v_unit='month' then v_from else p_from end) at time zone s.timezone),(p_to-interval '1 second') at time zone s.timezone,v_step) a)
  select jsonb_build_object('unit',v_unit,'kpi',s.kpi,'currency',s.currency,'timezone',s.timezone,
    'now',kiti.kpis(p_site,p_from,p_to,f,s.kpi,s.currency),'before',case when v_was>=s.created_at-interval '1 day' then kiti.kpis(p_site,v_was,v_was+(p_to-p_from),f,s.kpi,s.currency) end,
    'live',(select count(distinct visitor_id) from kiti.sessions where site_id=p_site and last_at>now()-interval '5 minutes'),
    'series',(select jsonb_agg(jsonb_build_object('at',to_char(ax.a,'YYYY-MM-DD"T"HH24:MI'),'visitors',coalesce(t.visitors,0),'conversions',coalesce(t.conversions,0),'revenue',coalesce(t.revenue,0)) order by ax.a) from ax left join t on t.at=ax.a),
    'groups',coalesce((select jsonb_object_agg(q.dim,q.items) from (select dim, jsonb_agg(jsonb_build_object('val',val,'visitors',visitors,'conversions',conversions,'revenue',revenue) order by n) items from ranked where n<=100 group by dim) q),'{}'::jsonb),
    'goals',coalesce((select jsonb_agg(to_jsonb(g)) from g),'[]'::jsonb),
    'unlinked',(select coalesce(sum(amount),0) from kiti.payments where site_id=p_site and at>=p_from and at<p_to and currency=s.currency and session_id is null),
    'other_currencies',(select coalesce(jsonb_agg(distinct currency),'[]'::jsonb) from kiti.payments where site_id=p_site and at>=p_from and at<p_to and currency<>s.currency)) into r;
  return r; end $$;

create function public.live(p_site uuid, p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); begin return (
  with a as (select * from kiti.sessions where site_id=p_site and last_at>now()-interval '5 minutes' order by last_at desc limit 200)
  select jsonb_build_object('count',(select count(distinct visitor_id) from kiti.sessions where site_id=p_site and last_at>now()-interval '5 minutes'),
    'visitors',coalesce((select jsonb_agg(jsonb_build_object('visitor',visitor_id,'page',exit,'source',source,'country',country,'region',region,'city',city,'device',device,'os',os,'browser',browser,'pages',pages,'goals',goals,'returning',is_returning,'started_at',started_at,'last_at',last_at,'campaign',campaign) order by last_at desc) from (select distinct on (visitor_id) * from a order by visitor_id,last_at desc) z),'[]'::jsonb),
    'minutes',(select jsonb_agg(coalesce(c.n,0) order by m desc) from generate_series(0,29) m left join (select floor(extract(epoch from now()-at)/60)::int k, count(*) n from kiti.events where site_id=p_site and kind='page' and at>now()-interval '30 minutes' group by 1) c on c.k=m),
    'recent',coalesce((select jsonb_agg(to_jsonb(q)) from (select e.at,e.kind,e.name,e.path,e.visitor_id visitor,x.source,x.region,x.country from kiti.events e join kiti.sessions x on x.site_id=e.site_id and x.id=e.session_id where e.site_id=p_site and e.at>now()-interval '30 minutes' order by e.at desc, e.id desc limit 30) q),'[]'::jsonb))); end $$;

create function public.visits(p_site uuid, p_from timestamptz, p_to timestamptz, p_filters jsonb default '{}', p_offset integer default 0, p_limit integer default 25, p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); begin return (with q as (select * from kiti.pick(p_site,p_from,p_to,coalesce(p_filters,'{}'::jsonb)))
  select jsonb_build_object('total',(select count(*) from q),'rows',coalesce((select jsonb_agg(to_jsonb(r)-'site_id') from (select q.*, coalesce((select sum(p.amount) from kiti.payments p where p.site_id=p_site and p.session_id=q.id and p.currency=s.currency),0) revenue from q order by started_at desc, id offset greatest(p_offset,0) limit least(greatest(p_limit,1),1000)) r),'[]'::jsonb))); end $$;
create function public.journey(p_site uuid, p_visitor uuid, p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); begin return (select coalesce(jsonb_agg(v order by v->>'started_at'),'[]'::jsonb) from (select to_jsonb(x)-'site_id'||jsonb_build_object('events',(select coalesce(jsonb_agg(jsonb_build_object('at',e.at,'kind',e.kind,'name',e.name,'path',e.path,'props',e.props) order by e.id),'[]'::jsonb) from (select * from kiti.events where site_id=p_site and session_id=x.id order by id limit 300) e),
    'payments',(select coalesce(jsonb_agg(jsonb_build_object('at',p.at,'amount',p.amount,'currency',p.currency,'kind',p.kind) order by p.at),'[]'::jsonb) from kiti.payments p where p.site_id=p_site and p.session_id=x.id)) v from kiti.sessions x where x.site_id=p_site and x.visitor_id=p_visitor order by x.started_at desc limit 20) z); end $$;
create function public.export_events(p_site uuid, p_from timestamptz, p_to timestamptz, p_after bigint default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); begin return (select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) from (select e.id,e.at,e.visitor_id visitor,e.session_id visit,e.kind,e.name,e.path,e.props,x.source,x.campaign,x.country,x.region,x.os from kiti.events e join kiti.sessions x on x.site_id=e.site_id and x.id=e.session_id where e.site_id=p_site and e.at>=p_from and e.at<p_to and e.id>p_after order by e.id limit 2000) q); end $$;
create function public.goal_detail(p_site uuid, p_goal text, p_from timestamptz, p_to timestamptz, p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); begin return (select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) from (select kv.key, kv.value val, count(*) total from kiti.events e cross join lateral jsonb_each_text(e.props) kv where e.site_id=p_site and e.kind='goal' and e.name=p_goal and e.at>=p_from and e.at<p_to group by 1,2 order by 1,3 desc limit 60) q); end $$;

create function public.money(p_site uuid, p_from timestamptz, p_to timestamptz, p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); v_mrr numeric; v_was numeric; begin
  select coalesce(sum(mrr),0) into v_mrr from kiti.subscriptions where site_id=p_site and currency=s.currency and status in ('active','past_due');
  select coalesce(sum(l.mrr),0) into v_was from (select distinct on (c.subscription_id) c.mrr from kiti.mrr_changes c join kiti.subscriptions b on b.site_id=c.site_id and b.external_id=c.subscription_id and b.currency=s.currency where c.site_id=p_site and c.at<p_from order by c.subscription_id,c.at desc,c.id desc) l;
  return jsonb_build_object('currency',s.currency,'mrr',v_mrr,'arr',v_mrr*12,'mrr_before',v_was,
    'active',(select count(*) from kiti.subscriptions where site_id=p_site and currency=s.currency and status in ('active','past_due')),'trials',(select count(*) from kiti.subscriptions where site_id=p_site and status='trialing'),
    'new',(select count(*) from kiti.payments where site_id=p_site and currency=s.currency and kind='new' and at>=p_from and at<p_to),'canceled',(select count(*) from kiti.subscriptions where site_id=p_site and currency=s.currency and ended_at>=p_from and ended_at<p_to),
    'split',(select jsonb_build_object('one_time',coalesce(sum(amount) filter(where kind='one_time'),0),'new',coalesce(sum(amount) filter(where kind='new'),0),'renewal',coalesce(sum(amount) filter(where kind='renewal'),0),'refund',coalesce(sum(amount) filter(where kind='refund'),0)) from kiti.payments where site_id=p_site and currency=s.currency and at>=p_from and at<p_to),
    'history',(select jsonb_agg(jsonb_build_object('at',to_char(d,'YYYY-MM-DD'),'mrr',(select coalesce(sum(l.mrr),0) from (select distinct on (c.subscription_id) c.mrr from kiti.mrr_changes c join kiti.subscriptions b on b.site_id=c.site_id and b.external_id=c.subscription_id and b.currency=s.currency where c.site_id=p_site and c.at<((d+interval '1 day') at time zone s.timezone) order by c.subscription_id,c.at desc,c.id desc) l)) order by d)
      from generate_series(date_trunc('day',greatest(p_from,p_to-interval '400 days') at time zone s.timezone),date_trunc('day',(p_to-interval '1 second') at time zone s.timezone),case when p_to-p_from>interval '95 days' then interval '1 week' else interval '1 day' end) d),
    'by_source',coalesce((select jsonb_agg(to_jsonb(q)) from (select coalesce(x.source,'Not linked to a visit') source, sum(b.mrr) mrr, count(*) customers from kiti.subscriptions b left join kiti.sessions x on x.site_id=b.site_id and x.id=b.session_id where b.site_id=p_site and b.currency=s.currency and b.status in ('active','past_due') group by 1 order by 2 desc limit 50) q),'[]'::jsonb),
    'recent',coalesce((select jsonb_agg(to_jsonb(q)) from (select p.at,p.amount,p.currency,p.kind,p.visitor_id visitor,x.source,x.country,x.region,x.campaign from kiti.payments p left join kiti.sessions x on x.site_id=p.site_id and x.id=p.session_id where p.site_id=p_site and p.at>=p_from and p.at<p_to order by p.at desc limit 25) q),'[]'::jsonb)); end $$;

create function public.funnel(p_site uuid, p_steps jsonb, p_from timestamptz, p_to timestamptz, p_filters jsonb default '{}', p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); begin
  if jsonb_typeof(p_steps)<>'array' or jsonb_array_length(p_steps) not between 1 and 8 then raise exception 'Use 1 to 8 steps'; end if;
  return (with recursive ev as materialized (select e.id, e.visitor_id, e.kind, e.name, e.path from kiti.pick(p_site,p_from,p_to,coalesce(p_filters,'{}'::jsonb)) x join kiti.events e on e.site_id=p_site and e.session_id=x.id),
    st as (select (o-1)::int n, x->>'type' t, x->>'value' v from jsonb_array_elements(p_steps) with ordinality q(x,o)),
    hit as (select st.n, ev.visitor_id, ev.id from st join ev on case when st.t='page' then ev.kind='page' and (ev.path=st.v or (right(st.v,1)='*' and starts_with(ev.path,left(st.v,-1)))) else ev.kind='goal' and ev.name=st.v end),
    w as (select 0 n, visitor_id, min(id) id from hit where n=0 group by visitor_id
      union all select w.n+1, w.visitor_id, k.id from w cross join lateral (select min(h.id) id from hit h where h.n=w.n+1 and h.visitor_id=w.visitor_id and h.id>w.id) k where k.id is not null)
    select jsonb_agg(jsonb_build_object('type',st.t,'value',st.v,'visitors',(select count(*) from w where w.n=st.n)) order by st.n) from st); end $$;

-- ---------- managing ----------
create function public.my_sites() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'key',s.key,'name',s.name,'domain',s.domain,'timezone',s.timezone,'currency',s.currency,'kpi',s.kpi,'share_token',s.share_token,'created_at',s.created_at,'first_event_at',s.first_event_at,
    'live',(select count(distinct visitor_id) from kiti.sessions x where x.site_id=s.id and x.last_at>now()-interval '5 minutes'),'today',(select count(distinct visitor_id) from kiti.sessions x where x.site_id=s.id and x.started_at>now()-interval '24 hours')) order by s.created_at),'[]'::jsonb) from kiti.sites s where s.owner_id=(select auth.uid()) $$;
create function public.shared_site(p_share text) returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',id,'name',name,'domain',domain,'timezone',timezone,'currency',currency,'kpi',kpi,'created_at',created_at,'first_event_at',first_event_at) from kiti.sites where length(p_share)>=20 and share_token=p_share $$;
create function kiti.check_site(p_domain text, p_tz text, p_cur text, p_kpi text) returns void language plpgsql stable set search_path='' as $$ begin
  if p_domain !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$' then raise exception 'Type the website like this: example.co.ke'; end if;
  if not exists(select 1 from pg_catalog.pg_timezone_names where name=p_tz) then raise exception 'Unknown time zone'; end if;
  if p_cur !~ '^[A-Z]{3}$' then raise exception 'Currency needs 3 letters, like KES'; end if;
  if p_kpi !~ '^[a-z0-9_:-]{1,64}$' then raise exception 'Unknown goal'; end if; end $$;
create function kiti.token(p_prefix text, p_bytes integer) returns text language sql volatile set search_path='' as $$ select p_prefix||encode(extensions.gen_random_bytes(p_bytes),'hex') $$;
create function public.create_site(p_name text, p_domain text, p_timezone text, p_currency text) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid := (select auth.uid()); r uuid; d text := regexp_replace(regexp_replace(lower(trim(p_domain)),'^https?://(www\.)?|^www\.',''),'[/?#:].*$',''); begin
  if u is null then raise exception 'Sign in first' using errcode='42501'; end if; perform kiti.check_site(d,p_timezone,upper(p_currency),'contact');
  if (select count(*) from kiti.sites where owner_id=u)>=30 then raise exception 'You have reached 30 websites'; end if;
  insert into kiti.sites(key,owner_id,name,domain,timezone,currency) values(kiti.token('k',6),u,left(coalesce(nullif(trim(p_name),''),d),80),d,p_timezone,upper(p_currency)) returning id into r; return r; end $$;
create function public.update_site(p_site uuid, p_name text, p_timezone text, p_currency text, p_kpi text, p_share boolean) returns void language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); begin perform kiti.check_site(s.domain,p_timezone,upper(p_currency),p_kpi);
  update kiti.sites set name=left(coalesce(nullif(trim(p_name),''),domain),80), timezone=p_timezone, currency=upper(p_currency), kpi=p_kpi, share_token=case when p_share then coalesce(share_token,kiti.token('',16)) end where id=p_site; end $$;
create function public.delete_site(p_site uuid, p_domain text) returns void language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); begin if p_domain<>s.domain then raise exception 'The website name does not match'; end if; delete from vault.secrets where name='kiti_stripe_'||s.id; delete from kiti.sites where id=p_site; end $$;
create function public.site_setup(p_site uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); begin return jsonb_build_object('keys',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'hint',hint,'created_at',created_at,'last_used_at',last_used_at) order by created_at),'[]'::jsonb) from kiti.api_keys where site_id=p_site),'stripe',exists(select 1 from vault.secrets where name='kiti_stripe_'||s.id)); end $$;
create function public.create_api_key(p_site uuid, p_name text) returns text language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); t text := kiti.token('kiti_',24); begin if (select count(*) from kiti.api_keys where site_id=p_site)>=10 then raise exception 'You can have 10 keys. Delete one first.'; end if;
  insert into kiti.api_keys(site_id,name,hash,hint) values(p_site,left(coalesce(nullif(trim(p_name),''),'Key'),60),encode(extensions.digest(t,'sha256'),'hex'),right(t,4)); return t; end $$;
create function public.delete_api_key(p_site uuid, p_id uuid) returns void language plpgsql security definer set search_path='' as $$ declare s kiti.sites := kiti.owned(p_site); begin delete from kiti.api_keys where id=p_id and site_id=p_site; end $$;
create function public.set_stripe_secret(p_site uuid, p_secret text) returns void language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); v uuid; n text := 'kiti_stripe_'||p_site; begin
  if coalesce(p_secret,'')='' then delete from vault.secrets where name=n; return; end if;
  if p_secret !~ '^whsec_[A-Za-z0-9+/=_-]{10,200}$' then raise exception 'The signing secret starts with whsec_'; end if;
  select id into v from vault.secrets where name=n; if v is null then perform vault.create_secret(p_secret,n); else perform vault.update_secret(v,p_secret); end if; end $$;
create function public.funnels(p_site uuid, p_share text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites := kiti.readable(p_site,p_share); begin return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'steps',steps) order by created_at),'[]'::jsonb) from kiti.funnels where site_id=p_site); end $$;
create function public.save_funnel(p_site uuid, p_name text, p_steps jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); r uuid; begin
  if jsonb_typeof(p_steps)<>'array' or jsonb_array_length(p_steps) not between 2 and 8 or exists(select 1 from jsonb_array_elements(p_steps) x where coalesce(x->>'type','') not in ('page','goal') or coalesce(x->>'value','')='' or length(x->>'value')>300) then raise exception 'Use 2 to 8 steps and fill in each one'; end if;
  if (select count(*) from kiti.funnels where site_id=p_site)>=30 then raise exception 'You have reached 30 funnels'; end if;
  insert into kiti.funnels(site_id,name,steps) values(p_site,left(coalesce(nullif(trim(p_name),''),'Funnel'),80),p_steps) returning id into r; return r; end $$;
create function public.delete_funnel(p_site uuid, p_id uuid) returns void language plpgsql security definer set search_path='' as $$ declare s kiti.sites := kiti.owned(p_site); begin delete from kiti.funnels where id=p_id and site_id=p_site; end $$;

-- ---------- who may call what ----------
revoke all on all functions in schema kiti from public, anon, authenticated;
do $$ declare r record; begin for r in select p.oid::regprocedure sig, p.proname from pg_catalog.pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('collect','api_send','stripe_event','stats','live','visits','journey','export_events','goal_detail','money','funnel','my_sites','shared_site','create_site','update_site','delete_site','site_setup','create_api_key','delete_api_key','set_stripe_secret','funnels','save_funnel','delete_funnel') loop
  execute format('revoke all on function %s from public, anon, authenticated',r.sig);
  execute format('grant execute on function %s to authenticated',r.sig);
  if r.proname in ('collect','api_send','stripe_event','stats','live','visits','journey','goal_detail','money','funnel','shared_site','funnels') then execute format('grant execute on function %s to anon',r.sig); end if;
end loop; end $$;
