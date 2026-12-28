-- Paying for Kiti. Prices live here, so a changed web page can never change what someone pays.
create table if not exists kiti.plans (id text primary key, name text not null, price integer not null, sites integer not null, visits integer not null, rank integer not null);
insert into kiti.plans values ('duka','Duka',500,1,5000,1),('biashara','Biashara',1200,5,50000,2),('agency','Agency',3000,30,300000,3)
  on conflict (id) do update set name=excluded.name, price=excluded.price, sites=excluded.sites, visits=excluded.visits, rank=excluded.rank;
create table if not exists kiti.billing (user_id uuid primary key references auth.users(id) on delete cascade, plan text not null references kiti.plans(id), paid_until timestamptz not null);
-- An order stays when the account is deleted, because it is a record of money. It no longer says whose it was.
create table if not exists kiti.orders (reference text primary key, user_id uuid references auth.users(id) on delete set null, plan text not null references kiti.plans(id), months integer not null check (months in (1,12)), amount integer not null check (amount>0),
  status text not null default 'open' check (status in ('open','paid','short','refunded')), created_at timestamptz not null default now(), paid_at timestamptz, channel text, refunded numeric not null default 0);
create index if not exists orders_user on kiti.orders(user_id, created_at desc);
create index if not exists orders_paid on kiti.orders(paid_at desc) where paid_at is not null;
alter table kiti.plans enable row level security; alter table kiti.billing enable row level security; alter table kiti.orders enable row level security;
revoke all on kiti.plans, kiti.billing, kiti.orders from public, anon, authenticated;

create or replace function kiti.admin_user(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from auth.users u join kiti.admins a on a.email=lower(u.email) where u.id=p_user and u.email_confirmed_at is not null) $$;
-- 14 free days. Accounts made before Kiti opened start counting on opening day.
create or replace function kiti.trial_end(p_user uuid) returns timestamptz language sql stable security definer set search_path='' as $$
  select greatest(created_at,'2026-12-28 00:00+03'::timestamptz)+interval '14 days' from auth.users where id=p_user $$;
create or replace function kiti.good_until(p_user uuid) returns timestamptz language sql stable security definer set search_path='' as $$
  select greatest(kiti.trial_end(p_user),(select paid_until from kiti.billing where user_id=p_user)) $$;
-- Counting goes on for 7 more days, so a late payment does not leave a hole in the numbers.
create or replace function kiti.counting(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(kiti.good_until(p_user)+interval '7 days'>now(),false) or kiti.admin_user(p_user) $$;
create or replace function kiti.site_limit(p_user uuid) returns integer language sql stable security definer set search_path='' as $$
  select case when kiti.admin_user(p_user) then 1000 else coalesce((select p.sites from kiti.billing b join kiti.plans p on p.id=b.plan where b.user_id=p_user and b.paid_until>now()),30) end $$;
-- True only when Paystack signed exactly this text, in the last five minutes, with this secret.
create or replace function kiti.signed(p_secret text, p_payload text, p_signature text) returns boolean language plpgsql stable set search_path='' as $$
declare v_t text := (regexp_match(p_signature,'(?:^|,)\s*t=(\d{9,11})(?:,|$)'))[1]; v_sig text; begin
  if p_secret is null or v_t is null or abs(extract(epoch from now())-v_t::bigint)>300 then return false; end if;
  v_sig := encode(extensions.hmac(convert_to(v_t||'.'||p_payload,'utf8'),convert_to(p_secret,'utf8'),'sha512'),'hex');
  return exists(select 1 from regexp_matches(p_signature,'v1=whk_[A-Za-z0-9_-]+:([0-9a-f]{128})','g') r where extensions.digest(r[1],'sha256')=extensions.digest(v_sig,'sha256')); end $$;

create or replace function public.create_site(p_name text, p_domain text, p_timezone text, p_currency text) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid := (select auth.uid()); r uuid; d text := kiti.clean_domain(p_domain); n integer; m integer; begin
  if u is null then raise exception 'Sign in first' using errcode='42501'; end if; perform kiti.check_site(d,p_timezone,upper(p_currency),'contact');
  perform pg_advisory_xact_lock(hashtextextended(u::text,1));
  select count(*) into n from kiti.sites where owner_id=u; m := kiti.site_limit(u);
  if n>=m then raise exception '%', case when m=1 then 'Your plan has 1 website. Choose a bigger plan to add another.' else format('You have reached %s websites.',m) end; end if;
  insert into kiti.sites(key,owner_id,name,domain,timezone,currency) values(kiti.token('k',6),u,left(coalesce(nullif(trim(p_name),''),d),80),d,p_timezone,upper(p_currency)) returning id into r; return r; end $$;
do $$ declare d text := pg_get_functiondef('public.collect(jsonb)'::regprocedure); begin
  if position('kiti.counting' in d)=0 then d := regexp_replace(d,'if s\.id is null then return false; end if;','if s.id is null or not kiti.counting(s.owner_id) then return false; end if;');
    if position('kiti.counting' in d)=0 then raise exception 'collect was not changed'; end if; execute d; end if; end $$;

create or replace function public.my_plan(p_ref text default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid := (select auth.uid()); b kiti.billing; t timestamptz; g timestamptz; begin
  if u is null then raise exception 'Sign in first' using errcode='42501'; end if;
  select * into b from kiti.billing where user_id=u; t := kiti.trial_end(u); g := kiti.good_until(u);
  return jsonb_build_object('state',case when kiti.admin_user(u) then 'free' when b.paid_until>now() then 'paid' when t>now() then 'trial' when g+interval '7 days'>now() then 'late' else 'stopped' end,
    'plan',b.plan,'trial_end',t,'until',g,'stops',g+interval '7 days','sites',(select count(*) from kiti.sites where owner_id=u),
    'visits',(select count(*) from kiti.sessions v join kiti.sites s on s.id=v.site_id where s.owner_id=u and v.started_at>=date_trunc('month',now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi'),
    'visits_before',(select count(*) from kiti.sessions v join kiti.sites s on s.id=v.site_id where s.owner_id=u and v.started_at>=now()-interval '30 days'),
    'ready',exists(select 1 from vault.secrets where name='kiti_billing_paystack'),
    'plans',(select jsonb_agg(jsonb_build_object('id',id,'name',name,'price',price,'sites',sites,'visits',visits) order by rank) from kiti.plans),
    'order',(select status from kiti.orders where reference=p_ref and user_id=u),
    'orders',coalesce((select jsonb_agg(x) from (select reference, plan, months, amount, status, paid_at from kiti.orders where user_id=u and status in ('paid','refunded') order by paid_at desc limit 36) x),'[]')); end $$;
-- Writes down what will be paid before anyone goes to Paystack.
create or replace function public.start_payment(p_plan text, p_months integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid := (select auth.uid()); p kiti.plans; m text; n integer; r text; a integer; begin
  if u is null then raise exception 'Sign in first' using errcode='42501'; end if;
  select * into p from kiti.plans where id=p_plan; if p.id is null or p_months is null or p_months not in (1,12) then raise exception 'Choose a plan'; end if;
  if not exists(select 1 from vault.secrets where name='kiti_billing_paystack') then raise exception 'Payments are not open yet. Nothing was charged.'; end if;
  select email into m from auth.users where id=u; if m is null then raise exception 'Sign in first' using errcode='42501'; end if;
  select count(*) into n from kiti.sites where owner_id=u;
  if n>p.sites then raise exception '%', format('%s has %s and you have %s. Choose a bigger plan, or delete a website first.',p.name,case when p.sites=1 then '1 website' else p.sites||' websites' end,n); end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,2));
  if (select count(*) from kiti.orders where user_id=u and created_at>now()-interval '1 hour')>=15 then raise exception 'Too many tries. Wait an hour, or finish the payment page that is already open.'; end if;
  a := p.price*case when p_months=12 then 10 else 1 end; r := kiti.token('kiti-',12);
  insert into kiti.orders(reference,user_id,plan,months,amount) values(r,u,p.id,p_months,a);
  return jsonb_build_object('reference',r,'amount',a,'email',m,'name',p.name,'months',p_months); end $$;
-- Days left on another plan are kept at their value: 10 days of Agency become more days of Duka, and the other way round.
create or replace function kiti.add_time(p_user uuid, p_plan text, p_months integer) returns void language plpgsql set search_path='' as $$
declare b kiti.billing; v_from timestamptz := greatest(now(),kiti.trial_end(p_user)); begin
  insert into kiti.billing(user_id,plan,paid_until) values(p_user,p_plan,v_from) on conflict do nothing;
  select * into b from kiti.billing where user_id=p_user for update;
  if b.paid_until>v_from then v_from := v_from+(b.paid_until-v_from)*case when b.plan=p_plan then 1 else (select o.price::double precision/n.price from kiti.plans o, kiti.plans n where o.id=b.plan and n.id=p_plan) end; end if;
  update kiti.billing set plan=p_plan, paid_until=v_from+make_interval(months=>p_months) where user_id=p_user; end $$;
create or replace function public.billing_event(p_payload text, p_signature text) returns integer language plpgsql security definer set search_path='' as $$
declare v_secret text; e jsonb; d jsonb; o kiti.orders; begin
  if length(p_payload)>300000 then return 404; end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name='kiti_billing_paystack'; if v_secret is null then return 404; end if;
  if not kiti.signed(v_secret,p_payload,p_signature) then return 401; end if;
  e := p_payload::jsonb; d := e->'data'; if coalesce(d->>'domain','live')='test' then return 200; end if;
  if e->>'event'='charge.success' then
    select * into o from kiti.orders where reference=d->>'reference' for update;
    -- Paystack repeats messages. Only the first one counts. Payments for other things have a reference Kiti does not know.
    if o.reference is null or o.status not in ('open','short') or coalesce(d->>'status','success')<>'success' then return 200; end if;
    if upper(coalesce(d->>'currency',''))<>'KES' or coalesce((d->>'amount')::numeric,0)<o.amount*100 then update kiti.orders set status='short', channel=left(d->>'channel',30) where reference=o.reference; return 200; end if;
    update kiti.orders set status='paid', paid_at=now(), channel=left(d->>'channel',30) where reference=o.reference;
    if o.user_id is not null then perform kiti.add_time(o.user_id,o.plan,o.months); end if;
  elsif e->>'event'='refund.processed' then
    select * into o from kiti.orders where reference=d->>'transaction_reference' for update; if o.reference is null or o.status<>'paid' then return 200; end if;
    -- A part refund leaves the plan as it is. A full one takes the time back.
    if coalesce((d->>'amount')::numeric,0)>=o.amount*100 then
      update kiti.orders set status='refunded', refunded=(d->>'amount')::numeric/100 where reference=o.reference;
      update kiti.billing set paid_until=paid_until-make_interval(months=>o.months) where user_id=o.user_id;
    end if;
  end if; return 200; end $$;

create or replace function public.set_billing_secret(p_secret text) returns void language plpgsql security definer set search_path='' as $$
declare v uuid; n text := 'kiti_billing_paystack'; begin perform kiti.need_admin();
  if coalesce(p_secret,'')='' then delete from vault.secrets where name=n; return; end if;
  if p_secret !~ '^whsec_[A-Za-z0-9+/=_-]{10,200}$' then raise exception 'Use the webhook signing secret. It starts with whsec_'; end if;
  select id into v from vault.secrets where name=n; if v is null then perform vault.create_secret(p_secret,n); else perform vault.update_secret(v,p_secret); end if; end $$;
-- For customers who paid by hand, or free time as a gift.
create or replace function public.admin_set_plan(p_user uuid, p_plan text, p_until timestamptz) returns void language plpgsql security definer set search_path='' as $$
begin perform kiti.need_admin();
  if not exists(select 1 from auth.users where id=p_user) then raise exception 'No such account'; end if;
  if p_until is null or p_until>now()+interval '10 years' or not exists(select 1 from kiti.plans where id=p_plan) then raise exception 'Choose a plan and a date'; end if;
  insert into kiti.billing(user_id,plan,paid_until) values(p_user,p_plan,p_until) on conflict (user_id) do update set plan=excluded.plan, paid_until=excluded.paid_until; end $$;
create or replace function public.admin_billing() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare m timestamptz := date_trunc('month',now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi'; begin perform kiti.need_admin();
  return jsonb_build_object('secret',exists(select 1 from vault.secrets where name='kiti_billing_paystack'),
    'month',(select coalesce(sum(amount),0) from kiti.orders where status='paid' and paid_at>=m),'total',(select coalesce(sum(amount),0) from kiti.orders where status='paid'),
    'people',coalesce((select jsonb_agg(x) from (select u.id, u.email, b.plan, kiti.good_until(u.id) as until, case when kiti.admin_user(u.id) then 'free' when b.paid_until>now() then 'paid' when kiti.trial_end(u.id)>now() then 'trial' when kiti.good_until(u.id)+interval '7 days'>now() then 'late' else 'stopped' end state from auth.users u left join kiti.billing b on b.user_id=u.id) x),'[]'),
    'orders',coalesce((select jsonb_agg(x) from (select o.reference, u.email, o.plan, o.months, o.amount, o.status, o.channel, coalesce(o.paid_at,o.created_at) at from kiti.orders o left join auth.users u on u.id=o.user_id where o.status<>'open' order by coalesce(o.paid_at,o.created_at) desc limit 300) x),'[]')); end $$;

revoke all on all functions in schema kiti from public, anon, authenticated;
do $$ declare r record; begin
  for r in select p.oid::regprocedure sig, p.proname from pg_catalog.pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('my_plan','start_payment','billing_event','set_billing_secret','admin_set_plan','admin_billing') loop
    execute format('revoke all on function %s from public, anon, authenticated',r.sig);
    execute format('grant execute on function %s to %s',r.sig,case when r.proname='billing_event' then 'anon' else 'authenticated' end); end loop; end $$;
