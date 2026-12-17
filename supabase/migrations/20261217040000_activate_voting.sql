-- Activate voting (owner instruction, 17 December 2026).
-- * Contests hold at most 5 active aspirants.
-- * Staff can list an aspirant directly ("owner_listed"), optionally linked to a leader record for the photo.
-- * Rounds run automatically: each round closes at the daily reveal time (default 20:00 Africa/Nairobi),
--   results are published at once (unless publication is paused), and the next round opens straight away.
-- * A round with a single aspirant never eliminates anyone.
-- * Edwin Sifuna (Linda Mwananchi Movement) is listed in the national President contest, and voting is switched on.

-- 1. Aspirant model
alter table kiti_private.aspirants alter column owner_id drop not null;
alter table kiti_private.aspirants add column if not exists listed_by uuid;
alter table kiti_private.aspirants add column if not exists leader_source_row integer references kiti_private.leader_directory(source_row);
alter table kiti_private.aspirants drop constraint if exists aspirants_verification_check;
alter table kiti_private.aspirants add constraint aspirants_verification_check
  check (verification in ('self_registered', 'verified', 'owner_listed'));
alter table kiti_private.aspirants drop constraint if exists aspirants_owner_or_lister;
alter table kiti_private.aspirants add constraint aspirants_owner_or_lister check (owner_id is not null or listed_by is not null);

create or replace function kiti_private.aspirant_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.approval = 'approved' and new.eliminated_in_round is null
     and (tg_op = 'INSERT' or old.approval is distinct from 'approved') then
    if (select count(*) from kiti_private.aspirants
        where contest_id = new.contest_id and approval = 'approved' and eliminated_in_round is null and id <> new.id) >= 5 then
      raise exception 'This contest already has 5 aspirants';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists aspirant_cap on kiti_private.aspirants;
create trigger aspirant_cap before insert or update of approval on kiti_private.aspirants
  for each row execute function kiti_private.aspirant_cap();

-- An aspirant approved while a round is open joins that round.
create or replace function kiti_private.aspirant_join_open_round() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.approval = 'approved' and new.eliminated_in_round is null
     and (tg_op = 'INSERT' or old.approval is distinct from 'approved') then
    insert into kiti_private.round_entries(contest_id, round_id, aspirant_id)
    select new.contest_id, r.id, new.id from kiti_private.rounds r
    where r.contest_id = new.contest_id and r.status = 'open'
      and not exists (select 1 from kiti_private.round_entries e where e.round_id = r.id and e.aspirant_id = new.id);
  end if;
  return new;
end $$;
drop trigger if exists aspirant_join_open_round on kiti_private.aspirants;
create trigger aspirant_join_open_round after insert or update of approval on kiti_private.aspirants
  for each row execute function kiti_private.aspirant_join_open_round();

-- 2. Listing an aspirant (internal + staff RPC)
create or replace function kiti_private.list_aspirant(p_seat text, p_area text, p_name text, p_party_certificate text,
  p_leader_slug text, p_bio text, p_actor uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare c_id uuid; a_id uuid; area kiti_private.electoral_areas; l kiti_private.leader_directory; pty kiti_private.political_parties;
  v_season text := coalesce(kiti_private.setting('season') #>> '{}', '2026-27');
begin
  select * into area from kiti_private.electoral_areas where code = p_area;
  if area.code is null then raise exception 'Unknown area'; end if;
  if p_seat = 'president' and area.level <> 'country' then raise exception 'President contests are national'; end if;
  if p_leader_slug is not null then select * into l from kiti_private.leader_directory where slug = p_leader_slug; end if;
  if p_party_certificate is not null then select * into pty from kiti_private.political_parties where certificate_number = p_party_certificate; end if;

  select id into c_id from kiti_private.contests where seat = p_seat and area_code = p_area and season = v_season limit 1;
  if c_id is null then
    insert into kiti_private.contests(seat, area_code, area_name, season, status)
    values (p_seat, p_area, area.name, v_season, 'active') returning id into c_id;
    perform kiti_private.audit('contest.created', c_id::text, jsonb_build_object('seat', p_seat, 'area', p_area), c_id);
  else
    update kiti_private.contests set status = 'active' where id = c_id and status in ('draft', 'registration');
  end if;

  insert into kiti_private.aspirants(contest_id, owner_id, listed_by, display_name, party, party_certificate, bio,
      approval, verification, slug, photo_asset_id, leader_source_row, reviewed_by, reviewed_at)
  values (c_id, null, coalesce(p_actor, '00000000-0000-0000-0000-000000000000'::uuid), trim(p_name),
      coalesce(pty.abbreviation, 'Independent'), pty.certificate_number, nullif(trim(coalesce(p_bio, '')), ''),
      'approved', 'owner_listed', kiti_private.slugify(p_name) || '-' || replace(p_seat, '_', '-') || '-' || lower(p_area),
      l.photo_asset_id, l.source_row, p_actor, now())
  returning id into a_id;
  insert into kiti_private.audit_events(action, contest_id, actor_id, target, details)
  values ('aspirant.listed', c_id, p_actor, a_id::text, jsonb_build_object('name', p_name, 'party', p_party_certificate, 'leader', p_leader_slug));
  return a_id;
end $$;
revoke execute on function kiti_private.list_aspirant(text, text, text, text, text, text, uuid) from public, anon, authenticated;

create or replace function public.kiti_admin_list_aspirant(p_seat text, p_area text, p_name text, p_party_certificate text default null,
  p_leader_slug text default null, p_bio text default null) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['moderator']);
  return kiti_private.list_aspirant(p_seat, p_area, p_name, p_party_certificate, p_leader_slug, p_bio, auth.uid());
end $$;
revoke execute on function public.kiti_admin_list_aspirant(text, text, text, text, text, text) from public, anon;
grant execute on function public.kiti_admin_list_aspirant(text, text, text, text, text, text) to authenticated;

create or replace function public.kiti_admin_withdraw_aspirant(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a kiti_private.aspirants;
begin
  perform kiti_private.require_role(array['moderator']);
  select * into a from kiti_private.aspirants where id = p_id;
  if a.id is null then raise exception 'Not found'; end if;
  update kiti_private.aspirants set approval = 'rejected', reviewed_by = auth.uid(), reviewed_at = now() where id = p_id;
  perform kiti_private.audit('aspirant.withdrawn', p_id::text, '{}'::jsonb, a.contest_id);
end $$;
revoke execute on function public.kiti_admin_withdraw_aspirant(uuid) from public, anon;
grant execute on function public.kiti_admin_withdraw_aspirant(uuid) to authenticated;

-- 3. Counting: no elimination with a single aspirant; a contest completes only after an elimination leaves one.
create or replace function kiti_private.close_round(p_round uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare r kiti_private.rounds; c kiti_private.contests; total integer; top_net integer; top_count integer; loser uuid; v_outcome text; entrants integer;
begin
  select * into r from kiti_private.rounds where id = p_round for update;
  if r.status <> 'open' then raise exception 'Round is not open'; end if;
  if now() < r.closes_at then raise exception 'Round has not reached its closing time'; end if;
  select * into c from kiti_private.contests where id = r.contest_id;

  insert into kiti_private.results(round_id, aspirant_id, votes_in, votes_out)
  select e.round_id, e.aspirant_id,
         count(b.*) filter (where b.choice = 'in'), count(b.*) filter (where b.choice = 'out')
  from kiti_private.round_entries e
  join kiti_private.aspirants a on a.id = e.aspirant_id and a.approval = 'approved'
  left join kiti_private.ballots b on b.round_id = e.round_id and b.aspirant_id = e.aspirant_id
  where e.round_id = p_round group by e.round_id, e.aspirant_id;

  select count(*) into total from kiti_private.ballots where round_id = p_round;
  select count(*) into entrants from kiti_private.results where round_id = p_round;
  if entrants < 2 then
    v_outcome := 'No elimination: only one aspirant in this round.';
  elsif total < c.min_ballots_to_eliminate then
    v_outcome := format('No elimination: %s ballots, below the minimum of %s.', total, c.min_ballots_to_eliminate);
  else
    select max(votes_out - votes_in) into top_net from kiti_private.results where round_id = p_round;
    select count(*) into top_count from kiti_private.results where round_id = p_round and votes_out - votes_in = top_net;
    if top_net <= 0 then
      v_outcome := 'No elimination: no aspirant had more Vote out than Vote in.';
    elsif top_count > 1 then
      v_outcome := 'No elimination: tie for the most net Vote out.';
    else
      select aspirant_id into loser from kiti_private.results where round_id = p_round and votes_out - votes_in = top_net;
      update kiti_private.results set eliminated = true where round_id = p_round and aspirant_id = loser;
      update kiti_private.aspirants set eliminated_in_round = r.number where id = loser;
      v_outcome := 'One aspirant eliminated under the published rule.';
    end if;
  end if;
  update kiti_private.rounds set status = 'closed', total_ballots = total, outcome = v_outcome where id = p_round;
  if loser is not null and (select count(*) from kiti_private.aspirants
      where contest_id = c.id and approval = 'approved' and eliminated_in_round is null) <= 1 then
    update kiti_private.contests set status = 'completed' where id = c.id;
  end if;
  perform kiti_private.audit('round.closed', p_round::text, jsonb_build_object('total_ballots', total, 'outcome', v_outcome), c.id);
  return v_outcome;
end $$;

-- 4. Automatic daily rounds
create or replace function kiti_private.next_reveal(p_after timestamptz) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare tz text := coalesce(kiti_private.setting('timezone') #>> '{}', 'Africa/Nairobi');
  t time := coalesce(kiti_private.setting('daily_reveal_time') #>> '{}', '20:00')::time; target timestamptz;
begin
  target := ((p_after at time zone tz)::date + t) at time zone tz;
  if target <= p_after + interval '1 hour' then target := target + interval '1 day'; end if;
  return target;
end $$;

create or replace function kiti_private.open_round_now(p_contest uuid) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare n integer; new_id uuid;
begin
  if exists (select 1 from kiti_private.rounds where contest_id = p_contest and status in ('draft','open','closed')) then return null; end if;
  if not exists (select 1 from kiti_private.aspirants where contest_id = p_contest and approval = 'approved' and eliminated_in_round is null) then return null; end if;
  select coalesce(max(number), 0) + 1 into n from kiti_private.rounds where contest_id = p_contest;
  insert into kiti_private.rounds(contest_id, number, opens_at, closes_at, status)
  values (p_contest, n, now(), kiti_private.next_reveal(now()), 'open') returning id into new_id;
  insert into kiti_private.round_entries(contest_id, round_id, aspirant_id)
  select p_contest, new_id, id from kiti_private.aspirants where contest_id = p_contest and approval = 'approved' and eliminated_in_round is null;
  update kiti_private.contests set status = 'active' where id = p_contest and status in ('draft','registration');
  insert into kiti_private.audit_events(action, contest_id, target, details)
  values ('round.opened.auto', p_contest, new_id::text, jsonb_build_object('number', n));
  return new_id;
end $$;

create or replace function kiti_private.run_rounds() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r record; closed int := 0; published int := 0; opened int := 0;
  paused boolean := coalesce((kiti_private.setting('results_publication_paused')->>'paused')::boolean, false);
begin
  for r in select id from kiti_private.rounds where status = 'open' and closes_at <= now() loop
    perform kiti_private.close_round(r.id); closed := closed + 1;
  end loop;
  if not paused then
    for r in select id, number, contest_id from kiti_private.rounds where status = 'closed' loop
      update kiti_private.rounds set status = 'published', published_at = now() where id = r.id;
      insert into kiti_private.audit_events(action, contest_id, target, details)
      values ('round.published.auto', r.contest_id, r.id::text, jsonb_build_object('number', r.number));
      published := published + 1;
    end loop;
    for r in select id from kiti_private.contests where status = 'active' loop
      if kiti_private.open_round_now(r.id) is not null then opened := opened + 1; end if;
    end loop;
  end if;
  return jsonb_build_object('closed', closed, 'published', published, 'opened', opened);
end $$;
revoke execute on function kiti_private.run_rounds() from public, anon, authenticated;
revoke execute on function kiti_private.open_round_now(uuid) from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'kiti-rounds';
select cron.schedule('kiti-rounds', '*/2 * * * *', $$select kiti_private.run_rounds()$$);

-- 5. Sifuna: party per owner, listed as a President aspirant; voting on.
update kiti_private.leader_directory
set party_certificate = 'KITI-LMM', party_label = 'LMM',
    review_notes = coalesce(review_notes || ' ', '') || 'Party changed from ODM to LMM on the site owner''s instruction, 17 Dec 2026.'
where source_row = 500;
insert into kiti_private.audit_events(action, actor_id, target, details)
values ('leader.updated', 'f21715e0-f218-44fa-8770-0ca810f19376', '500', '{"patch":{"party_certificate":"KITI-LMM"},"reason":"owner instruction"}');

select kiti_private.list_aspirant('president', 'KE', 'Edwin Sifuna', 'KITI-LMM', 'edwin-watenya-sifuna',
  'Senator for Nairobi County. Listed by KITI as a President aspirant.', 'f21715e0-f218-44fa-8770-0ca810f19376');

update kiti_private.site_settings set value = 'true'::jsonb where key = 'public_voting_enabled';
insert into kiti_private.audit_events(action, actor_id, target, details)
values ('setting.changed', 'f21715e0-f218-44fa-8770-0ca810f19376', 'public_voting_enabled', '{"value":true,"reason":"owner instruction"}');

select kiti_private.run_rounds();
