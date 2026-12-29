-- Kiti's own emails. The database decides who should get what, once. The kiti-mail function sends it with Resend.
create table if not exists kiti.mail_prefs (user_id uuid primary key references auth.users(id) on delete cascade, token text not null unique, reports boolean not null default true, alerts boolean not null default true);
create table if not exists kiti.mail (id bigint generated always as identity primary key, user_id uuid not null references auth.users(id) on delete cascade, site_id uuid references kiti.sites(id) on delete cascade,
  kind text not null check (kind in ('welcome','first','weekly','stopped','plan_soon','plan_ended','paid')), mark text not null, state text not null default 'waiting' check (state in ('waiting','sending','sent','failed','skipped')),
  tries integer not null default 0, note text not null default '', created_at timestamptz not null default now(), taken_at timestamptz, sent_at timestamptz, unique (user_id, kind, mark));
create index if not exists mail_waiting on kiti.mail(created_at) where state in ('waiting','sending');
create index if not exists mail_sent on kiti.mail(sent_at) where sent_at is not null;
create index if not exists mail_site on kiti.mail(site_id);
alter table kiti.mail_prefs enable row level security; alter table kiti.mail enable row level security;
revoke all on kiti.mail_prefs, kiti.mail from public, anon, authenticated;
-- Accounts and websites that are already here do not get a late welcome.
insert into kiti.mail(user_id,kind,mark,state) select id,'welcome','','skipped' from auth.users on conflict do nothing;
insert into kiti.mail(user_id,site_id,kind,mark,state) select owner_id,id,'first',id::text,'skipped' from kiti.sites where first_event_at is not null on conflict do nothing;

-- Writes down every email that is due. Running it again changes nothing, because each one has its own mark.
create or replace function kiti.mail_fill() returns void language plpgsql set search_path='' as $$
declare n timestamp := now() at time zone 'Africa/Nairobi'; open boolean := exists(select 1 from vault.secrets where name='kiti_billing_paystack'); begin
  insert into kiti.mail_prefs(user_id,token) select u.id,kiti.token('m',20) from auth.users u where u.email_confirmed_at is not null and not exists(select 1 from kiti.mail_prefs p where p.user_id=u.id) on conflict do nothing;
  insert into kiti.mail(user_id,kind,mark) select id,'welcome','' from auth.users where email_confirmed_at>now()-interval '1 day' on conflict do nothing;
  insert into kiti.mail(user_id,site_id,kind,mark) select s.owner_id,s.id,'first',s.id::text from kiti.sites s join kiti.mail_prefs p on p.user_id=s.owner_id and p.alerts where s.first_event_at>now()-interval '1 day' on conflict do nothing;
  insert into kiti.mail(user_id,kind,mark) select user_id,'paid',reference from kiti.orders where status='paid' and user_id is not null and paid_at>now()-interval '1 day' on conflict do nothing;
  -- A website that had visitors, and then nobody for two days.
  insert into kiti.mail(user_id,site_id,kind,mark) select s.owner_id,s.id,'stopped',s.id||' '||l.at from kiti.sites s join kiti.mail_prefs p on p.user_id=s.owner_id and p.alerts
    cross join lateral (select max(last_at) at from kiti.sessions v where v.site_id=s.id) l
    where not s.paused and l.at between now()-interval '4 days' and now()-interval '2 days' and kiti.counting(s.owner_id)
      and (select count(*) from kiti.sessions v where v.site_id=s.id and v.started_at>l.at-interval '7 days')>=20 on conflict do nothing;
  -- Paying is only mentioned when Kiti can take payments.
  if open then
    insert into kiti.mail(user_id,kind,mark) select g.id,case when g.til>now() then 'plan_soon' else 'plan_ended' end,(g.til at time zone 'Africa/Nairobi')::date::text
      from (select id,kiti.good_until(id) til from auth.users where email_confirmed_at is not null) g where g.til between now()-interval '2 days' and now()+interval '3 days' and not kiti.admin_user(g.id) on conflict do nothing;
  end if;
  -- Monday morning. One email for each account, however many websites it has.
  if extract(isodow from n)=1 and extract(hour from n) between 8 and 19 then
    insert into kiti.mail(user_id,kind,mark) select p.user_id,'weekly',to_char(n,'IYYY-IW') from kiti.mail_prefs p where p.reports and kiti.counting(p.user_id)
      and exists(select 1 from kiti.sites s join kiti.sessions v on v.site_id=s.id where s.owner_id=p.user_id and v.started_at>now()-interval '7 days') on conflict do nothing;
  end if; end $$;

-- What one email says. Read when it is sent, so the numbers are fresh.
create or replace function kiti.mail_data(m kiti.mail) returns jsonb language plpgsql stable set search_path='' as $$
declare z timestamptz := date_trunc('day',now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi'; a timestamptz := z-interval '7 days'; begin
  if m.kind='first' then return (select jsonb_build_object('site',s.name,'id',s.id,'source',v.source,'county',v.region,'country',v.country,'page',v.entry) from kiti.sites s left join lateral (select * from kiti.sessions v where v.site_id=s.id order by started_at limit 1) v on true where s.id=m.site_id);
  elsif m.kind='stopped' then return (select jsonb_build_object('site',s.name,'domain',s.domain,'id',s.id,'last',(select max(last_at) from kiti.sessions v where v.site_id=s.id)) from kiti.sites s where s.id=m.site_id);
  elsif m.kind='paid' then return (select jsonb_build_object('plan',p.name,'months',o.months,'amount',o.amount,'reference',o.reference,'until',kiti.good_until(m.user_id)) from kiti.orders o join kiti.plans p on p.id=o.plan where o.reference=m.mark);
  elsif m.kind in ('plan_soon','plan_ended') then return jsonb_build_object('until',kiti.good_until(m.user_id),'stops',kiti.good_until(m.user_id)+interval '7 days','trial',not exists(select 1 from kiti.billing where user_id=m.user_id));
  elsif m.kind='weekly' then return jsonb_build_object('from',a,'to',z-interval '1 day','sites',(select coalesce(jsonb_agg(x order by x.visitors desc),'[]') from (
    select s.name, s.id, s.currency,
      (select count(distinct visitor_id) from kiti.sessions v where v.site_id=s.id and v.started_at>=a and v.started_at<z) visitors,
      (select count(distinct visitor_id) from kiti.sessions v where v.site_id=s.id and v.started_at>=a-interval '7 days' and v.started_at<a) before,
      (select count(*) from kiti.events e where e.site_id=s.id and e.at>=a and e.at<z and e.kind='goal' and e.name='whatsapp_click') whatsapp,
      (select count(*) from kiti.events e where e.site_id=s.id and e.at>=a and e.at<z and e.kind='goal' and e.name='call_click') calls,
      (select sum(case when p.kind='refund' then -abs(p.amount) else p.amount end) from kiti.payments p where p.site_id=s.id and p.at>=a and p.at<z and p.currency=s.currency) revenue,
      (select v.source from kiti.sessions v where v.site_id=s.id and v.started_at>=a and v.started_at<z group by 1 order by count(distinct visitor_id) desc,1 limit 1) source,
      (select v.entry from kiti.sessions v where v.site_id=s.id and v.started_at>=a and v.started_at<z group by 1 order by count(distinct visitor_id) desc,1 limit 1) page,
      (select v.region from kiti.sessions v where v.site_id=s.id and v.started_at>=a and v.started_at<z and v.country='KE' and v.region<>'' group by 1 order by count(distinct visitor_id) desc,1 limit 1) county
    from kiti.sites s where s.owner_id=m.user_id order by 4 desc limit 30) x where x.visitors>0));
  end if; return '{}'; end $$;

create or replace function kiti.need_mail_key(p_key text) returns void language plpgsql stable security definer set search_path='' as $$ begin
  if not coalesce((select extensions.digest(decrypted_secret,'sha256')=extensions.digest(p_key,'sha256') from vault.decrypted_secrets where name='kiti_mail_key'),false) then raise exception 'Not found' using errcode='42501'; end if; end $$;
-- Hands out the next emails. Never more than 70 a day, so confirming an email address always has room in Resend's free 100.
create or replace function public.mail_take(p_key text, p_max integer default 20) returns jsonb language plpgsql security definer set search_path='' as $$
declare room integer; r jsonb; begin perform kiti.need_mail_key(p_key); perform pg_advisory_xact_lock(7710);
  select 70-count(*) into room from kiti.mail where sent_at>=date_trunc('day',now() at time zone 'utc') at time zone 'utc';
  update kiti.mail m set state='skipped' where m.state in ('waiting','sending') and (m.created_at<now()-interval '2 days' or exists(select 1 from kiti.mail_prefs p where p.user_id=m.user_id and (m.kind='weekly' and not p.reports or m.kind in ('first','stopped') and not p.alerts)));
  with pick as (select id from kiti.mail where (state='waiting' or state='sending' and taken_at<now()-interval '10 minutes') and tries<5 order by array_position(array['paid','plan_ended','plan_soon','welcome','stopped','first','weekly'],kind),id limit greatest(0,least(room,p_max,50))),
    took as (update kiti.mail m set state='sending', taken_at=now(), tries=tries+1 from pick where m.id=pick.id returning m.*)
  select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'kind',t.kind,'to',u.email,'stop',p.token,'data',kiti.mail_data(t::kiti.mail))),'[]') into r from took t join auth.users u on u.id=t.user_id left join kiti.mail_prefs p on p.user_id=t.user_id; return r; end $$;
create or replace function public.mail_done(p_key text, p_id bigint, p_ok boolean, p_note text default '') returns void language plpgsql security definer set search_path='' as $$ begin perform kiti.need_mail_key(p_key);
  update kiti.mail set state=case when p_ok then 'sent' when tries>=5 then 'failed' else 'waiting' end, sent_at=case when p_ok then now() end, note=left(coalesce(p_note,''),200) where id=p_id and state='sending'; end $$;

-- The link at the bottom of an email opens these choices without signing in. The token can do nothing else.
create or replace function public.mail_choices(p_token text) returns jsonb language sql stable security definer set search_path='' as $$ select jsonb_build_object('reports',reports,'alerts',alerts) from kiti.mail_prefs where token=p_token $$;
create or replace function public.set_mail_choices(p_token text, p_reports boolean, p_alerts boolean) returns boolean language plpgsql security definer set search_path='' as $$ begin
  update kiti.mail_prefs set reports=coalesce(p_reports,reports), alerts=coalesce(p_alerts,alerts) where token=p_token; return found; end $$;
create or replace function public.my_mail() returns text language plpgsql security definer set search_path='' as $$ declare u uuid := (select auth.uid()); t text; begin
  if u is null then raise exception 'Sign in first' using errcode='42501'; end if; insert into kiti.mail_prefs(user_id,token) values(u,kiti.token('m',20)) on conflict do nothing; select token into t from kiti.mail_prefs where user_id=u; return t; end $$;

revoke all on all functions in schema kiti from public, anon, authenticated;
revoke all on function public.mail_take(text,integer), public.mail_done(text,bigint,boolean,text), public.mail_choices(text), public.set_mail_choices(text,boolean,boolean), public.my_mail() from public, anon, authenticated;
grant execute on function public.mail_take(text,integer), public.mail_done(text,bigint,boolean,text) to anon;
grant execute on function public.mail_choices(text), public.set_mail_choices(text,boolean,boolean) to anon, authenticated;
grant execute on function public.my_mail() to authenticated;

-- The key is made here and never leaves the database, except to call the function.
do $$ begin if not exists(select 1 from vault.secrets where name='kiti_mail_key') then perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'kiti_mail_key'); end if; end $$;
create or replace function kiti.mail_run() returns void language plpgsql set search_path='' as $$ begin perform kiti.mail_fill();
  if exists(select 1 from kiti.mail where state in ('waiting','sending')) then
    execute 'select net.http_post(url:=$1,headers:=$2,body:=''{}''::jsonb,timeout_milliseconds:=60000)' using 'https://mploxsxrxxljmrdqfnai.supabase.co/functions/v1/kiti-mail',jsonb_build_object('Content-Type','application/json','x-kiti-key',(select decrypted_secret from vault.decrypted_secrets where name='kiti_mail_key'));
  end if; end $$;
revoke all on function kiti.mail_run() from public, anon, authenticated;
do $$ begin if (select count(*) from pg_catalog.pg_available_extensions where name in ('pg_cron','pg_net'))=2 then
  execute 'create extension if not exists pg_net with schema extensions'; execute 'create extension if not exists pg_cron';
  execute $q$select cron.schedule('kiti-mail','*/5 * * * *','select kiti.mail_run()')$q$; end if; end $$;
