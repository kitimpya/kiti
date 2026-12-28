-- Editing and deleting. Every function checks who is asking before it looks at anything else.
create or replace function kiti.manage(p_site uuid) returns kiti.sites language plpgsql stable security definer set search_path='' as $$
declare s kiti.sites; begin
  select * into s from kiti.sites where id=p_site and (owner_id=(select auth.uid()) or kiti.is_admin());
  if s.id is null then raise exception 'Not found' using errcode='42501'; end if; return s; end $$;
create or replace function kiti.need_admin() returns void language plpgsql stable security definer set search_path='' as $$ begin if not kiti.is_admin() then raise exception 'Not found' using errcode='42501'; end if; end $$;
create or replace function kiti.clean_domain(d text) returns text language sql immutable set search_path='' as $$ select regexp_replace(regexp_replace(lower(trim(coalesce(d,''))),'^https?://(www\.)?|^www\.',''),'[/?#:].*$','') $$;

-- Payments stay when a visit is deleted, but no longer point to it.
create or replace function kiti.drop_visits(p_site uuid, p_ids uuid[]) returns integer language plpgsql security definer set search_path='' as $$
declare n integer; begin
  update kiti.payments set visitor_id=null, session_id=null where site_id=p_site and session_id=any(p_ids);
  update kiti.subscriptions set visitor_id=null, session_id=null where site_id=p_site and session_id=any(p_ids);
  delete from kiti.payment_refs where site_id=p_site and session_id=any(p_ids);
  delete from kiti.sessions where site_id=p_site and id=any(p_ids); get diagnostics n=row_count; return n; end $$;
create or replace function public.delete_visits(p_site uuid, p_ids uuid[]) returns integer language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.manage(p_site); begin
  if coalesce(cardinality(p_ids),0) not between 1 and 500 then raise exception 'Choose 1 to 500 visits'; end if; return kiti.drop_visits(p_site,p_ids); end $$;
-- Removes single WhatsApp and call taps.
create or replace function public.delete_contacts(p_site uuid, p_ids bigint[]) returns integer language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.manage(p_site); n integer; begin
  if coalesce(cardinality(p_ids),0) not between 1 and 500 then raise exception 'Choose 1 to 500 lines'; end if;
  with d as (delete from kiti.events where site_id=p_site and id=any(p_ids) and kind='goal' returning session_id), c as (select session_id, count(*) k from d group by 1), u as (update kiti.sessions x set goals=greatest(0,x.goals-c.k::int) from c where x.site_id=p_site and x.id=c.session_id)
  select count(*) into n from d; return n; end $$;
-- Works in small steps, so a big website never runs out of time. Call it again until `left` is 0.
create or replace function public.clear_data(p_site uuid, p_domain text, p_from timestamptz, p_to timestamptz, p_payments boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.manage(p_site); v uuid[]; n integer; m integer := 0; more boolean; begin
  if p_domain is distinct from s.domain then raise exception 'The website name does not match'; end if;
  if p_from is null or p_to is null or p_from>=p_to then raise exception 'Choose the dates'; end if;
  select array_agg(id) into v from (select id from kiti.sessions where site_id=p_site and started_at>=p_from and started_at<p_to order by started_at limit 1000) q;
  n := case when v is null then 0 else kiti.drop_visits(p_site,v) end;
  if p_payments then with g as (select ctid from kiti.payments where site_id=p_site and at>=p_from and at<p_to limit 2000), d as (delete from kiti.payments p using g where p.ctid=g.ctid returning 1) select count(*) into m from d; end if;
  more := exists(select 1 from kiti.sessions where site_id=p_site and started_at>=p_from and started_at<p_to) or (p_payments and exists(select 1 from kiti.payments where site_id=p_site and at>=p_from and at<p_to));
  -- Without any payment left, subscriptions would show income that can no longer be explained.
  if p_payments and not more and not exists(select 1 from kiti.payments where site_id=p_site) then delete from kiti.subscriptions where site_id=p_site; end if;
  return jsonb_build_object('visits',n,'payments',m,'more',more); end $$;
create or replace function public.delete_sites(p_ids uuid[]) returns integer language plpgsql security definer set search_path='' as $$
declare n integer; a boolean := kiti.is_admin(); begin
  if (select auth.uid()) is null then raise exception 'Sign in first' using errcode='42501'; end if;
  if coalesce(cardinality(p_ids),0) not between 1 and 100 then raise exception 'Choose 1 to 100 websites'; end if;
  delete from kiti.sites where id=any(p_ids) and (owner_id=(select auth.uid()) or a); get diagnostics n=row_count; return n; end $$;
-- Name and address. Only a super admin can give a website to another account.
create or replace function public.edit_site(p_site uuid, p_name text, p_domain text, p_owner text default null) returns void language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.manage(p_site); d text := kiti.clean_domain(p_domain); o uuid := s.owner_id; begin
  perform kiti.check_site(d,s.timezone,s.currency,s.kpi);
  if nullif(trim(coalesce(p_owner,'')),'') is not null then perform kiti.need_admin(); select id into o from auth.users where lower(email)=lower(trim(p_owner)); if o is null then raise exception 'No account has that email'; end if; end if;
  -- A view-only link and a payment secret belong to the old owner.
  if o<>s.owner_id then delete from vault.secrets where name='kiti_paystack_'||s.id; end if;
  update kiti.sites set name=left(coalesce(nullif(trim(p_name),''),d),80), domain=d, owner_id=o, share_token=case when o=s.owner_id then share_token end where id=p_site; end $$;
create or replace function public.edit_funnel(p_site uuid, p_id uuid, p_name text, p_steps jsonb) returns void language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); begin
  if jsonb_typeof(p_steps)<>'array' or jsonb_array_length(p_steps) not between 2 and 8 or exists(select 1 from jsonb_array_elements(p_steps) x where coalesce(x->>'type','') not in ('page','goal') or coalesce(x->>'value','')='' or length(x->>'value')>300) then raise exception 'Use 2 to 8 steps and fill in each one'; end if;
  update kiti.funnels set name=left(coalesce(nullif(trim(p_name),''),'Funnel'),80), steps=p_steps where id=p_id and site_id=p_site; if not found then raise exception 'Not found' using errcode='42501'; end if; end $$;

-- Closing an account. A stolen open screen is not enough: the password must have been typed in the last 10 minutes.
create or replace function public.delete_account(p_email text) returns void language plpgsql security definer set search_path='' as $$
declare u uuid := (select auth.uid()); e text; t bigint; begin
  select lower(email) into e from auth.users where id=u; if e is null then raise exception 'Sign in first' using errcode='42501'; end if;
  if lower(trim(coalesce(p_email,'')))<>e then raise exception 'The email does not match'; end if;
  if exists(select 1 from kiti.admins where email=e) then raise exception 'A super admin account cannot be deleted here'; end if;
  select max((x->>'timestamp')::bigint) into t from jsonb_array_elements(coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->'amr','[]'::jsonb)) x;
  if t is null or t<extract(epoch from now())-600 then raise exception 'Type your password again first' using errcode='42501'; end if;
  delete from auth.users where id=u; end $$;

-- Super admin.
create or replace function public.admin_add_site(p_email text, p_name text, p_domain text, p_timezone text default 'Africa/Nairobi', p_currency text default 'KES') returns uuid language plpgsql security definer set search_path='' as $$
declare o uuid; r uuid; d text := kiti.clean_domain(p_domain); begin perform kiti.need_admin(); perform kiti.check_site(d,p_timezone,upper(p_currency),'contact');
  select id into o from auth.users where lower(email)=lower(trim(p_email)); if o is null then raise exception 'No account has that email. Create the account first.'; end if;
  insert into kiti.sites(key,owner_id,name,domain,timezone,currency) values(kiti.token('k',6),o,left(coalesce(nullif(trim(p_name),''),d),80),d,p_timezone,upper(p_currency)) returning id into r; return r; end $$;
create or replace function public.admin_delete_users(p_ids uuid[]) returns integer language plpgsql security definer set search_path='' as $$
declare n integer; begin perform kiti.need_admin(); if coalesce(cardinality(p_ids),0) not between 1 and 100 then raise exception 'Choose 1 to 100 accounts'; end if;
  delete from auth.users u where u.id=any(p_ids) and u.id<>(select auth.uid()) and not exists(select 1 from kiti.admins a where a.email=lower(u.email)); get diagnostics n=row_count; return n; end $$;
do $$ declare d text; begin
  d := pg_get_functiondef('public.admin_overview()'::regprocedure);
  if position('''id'',u.id' in d)=0 then d := replace(d,'jsonb_build_object(''email'',u.email,''created_at''','jsonb_build_object(''id'',u.id,''email'',u.email,''created_at'''); if position('''id'',u.id' in d)=0 then raise exception 'admin_overview was not changed'; end if; execute d; end if;
  d := pg_get_functiondef('public.contacts(uuid,timestamptz,timestamptz,jsonb,text,integer,integer,text)'::regprocedure);
  if position('-''id''-''place''' in d)>0 then execute replace(d,'-''id''-''place''','-''place'''); end if;
end $$;

-- Who may call what: signed-in people only, and each function checks further.
revoke all on all functions in schema kiti from public, anon, authenticated;
do $$ declare r record; begin
  for r in select p.oid::regprocedure sig from pg_catalog.pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('delete_visits','delete_contacts','clear_data','delete_sites','edit_site','edit_funnel','delete_account','admin_add_site','admin_delete_users') loop
    execute format('revoke all on function %s from public, anon, authenticated',r.sig); execute format('grant execute on function %s to authenticated',r.sig); end loop;
  -- Made by Supabase for its own use. Nobody else needs to call it.
  if to_regprocedure('public.rls_auto_enable()') is not null then execute 'revoke all on function public.rls_auto_enable() from public, anon, authenticated'; end if;
end $$;
