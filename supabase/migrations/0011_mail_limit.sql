-- At most 5 sign-in emails an hour and 10 a day to one address, so nobody can fill another person's inbox or use up the emails of the day.
-- The address itself is not stored, only a code made from it, and that for one day.
create table if not exists kiti.mail_sends (who bytea not null, at timestamptz not null default now());
create index if not exists mail_sends_who on kiti.mail_sends(who, at);
create index if not exists mail_sends_at on kiti.mail_sends(at);
alter table kiti.mail_sends enable row level security; revoke all on kiti.mail_sends from public, anon, authenticated;
create or replace function public.mail_allow(p_to text) returns boolean language plpgsql security definer set search_path='' as $$
declare w bytea := extensions.digest(lower(trim(coalesce(p_to,''))),'sha256'); h integer; d integer; begin
  perform pg_advisory_xact_lock(7711,hashtext(encode(w,'hex')));
  delete from kiti.mail_sends where at<now()-interval '1 day';
  select count(*) filter (where at>now()-interval '1 hour'), count(*) into h,d from kiti.mail_sends where who=w;
  if h>=5 or d>=10 then return false; end if; insert into kiti.mail_sends(who) values(w); return true; end $$;
revoke all on function public.mail_allow(text) from public, anon, authenticated;
grant execute on function public.mail_allow(text) to service_role;
