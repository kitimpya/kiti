-- Remembers the last check of each website: is the Kiti line there?
alter table kiti.sites add column if not exists check_state text check (check_state in ('yes','no')), add column if not exists check_code text, add column if not exists checked_at timestamptz,
  add column if not exists line_seen boolean not null default false, add column if not exists line_gone_at timestamptz;
-- Called by the server after it looked at the website, with the owner's own sign-in.
create or replace function public.save_check(p_site uuid, p_code text, p_state text) returns void language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); begin
  if coalesce(p_code,'') !~ '^[a-z]{2,20}$' or p_state is null or p_state not in ('yes','no') then raise exception 'Unknown result'; end if;
  update kiti.sites set check_code=p_code, check_state=p_state, checked_at=now(), line_seen=line_seen or p_code in ('ok','consent'),
    line_gone_at=case when p_code in ('ok','consent') then null when p_code='missing' and line_seen then coalesce(line_gone_at,now()) else line_gone_at end where id=p_site; end $$;
-- A new address is a new website to look at.
create or replace function kiti.forget_check() returns trigger language plpgsql set search_path='' as $$ begin
  new.check_state := null; new.check_code := null; new.checked_at := null; new.line_seen := false; new.line_gone_at := null; return new; end $$;
revoke all on function kiti.forget_check() from public, anon, authenticated;
create or replace trigger forget_check before update of domain on kiti.sites for each row when (old.domain is distinct from new.domain) execute function kiti.forget_check();
create or replace function public.my_sites() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'key',s.key,'name',s.name,'domain',s.domain,'timezone',s.timezone,'currency',s.currency,'kpi',s.kpi,'share_token',s.share_token,'created_at',s.created_at,'first_event_at',s.first_event_at,
    'check_state',s.check_state,'check_code',s.check_code,'checked_at',s.checked_at,'line_seen',s.line_seen,'line_gone_at',s.line_gone_at,
    'live',(select count(distinct visitor_id) from kiti.sessions x where x.site_id=s.id and x.last_at>now()-interval '5 minutes'),'today',(select count(distinct visitor_id) from kiti.sessions x where x.site_id=s.id and x.started_at>now()-interval '24 hours')) order by s.created_at),'[]'::jsonb) from kiti.sites s where s.owner_id=(select auth.uid()) $$;
revoke all on function public.save_check(uuid,text,text) from public, anon, authenticated;
grant execute on function public.save_check(uuid,text,text) to authenticated;
