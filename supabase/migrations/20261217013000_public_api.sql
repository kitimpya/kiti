-- Public read API, visitor statistics, ballots, aspirant registration and reports.
-- All functions: SECURITY DEFINER, empty search_path, explicit columns, explicit grants.
-- Private ballots are never returned except a signed-in user's own ballot.

create or replace function kiti_private.setting(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select value from kiti_private.site_settings where key = p_key
$$;
revoke execute on function kiti_private.setting(text) from public, anon, authenticated;

create or replace function kiti_private.nairobi_today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Africa/Nairobi')::date $$;
revoke execute on function kiti_private.nairobi_today() from public, anon, authenticated;

-- ---------------------------------------------------------------- settings
create or replace function public.kiti_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('server_time', now(), 'settings',
    coalesce(jsonb_object_agg(key, value), '{}'::jsonb))
  from kiti_private.site_settings where is_public
$$;

-- ---------------------------------------------------------------- visitor statistics
create or replace function kiti_private.stats_totals() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'online', (select count(*) from kiti_private.site_presence where last_seen > now() - interval '90 seconds'),
    'visits_total', coalesce((select sum(sessions) from kiti_private.site_daily_stats), 0),
    'page_views_total', coalesce((select sum(page_views) from kiti_private.site_daily_stats), 0),
    'visits_today', coalesce((select sessions from kiti_private.site_daily_stats where day = kiti_private.nairobi_today()), 0),
    'unique_visitors_today', coalesce((select unique_visitors from kiti_private.site_daily_stats where day = kiti_private.nairobi_today()), 0),
    'definitions', jsonb_build_object(
      'online', 'Browser tabs that sent a heartbeat in the last 90 seconds',
      'visits', 'Browsing sessions (a tab session starts a visit)',
      'page_views', 'Page loads',
      'unique_visitors', 'Distinct browsers per Nairobi calendar day, counted with a daily-rotating salted hash'))
$$;
revoke execute on function kiti_private.stats_totals() from public, anon, authenticated;

create or replace function public.kiti_stats() returns jsonb
language sql stable security definer set search_path = '' as $$ select kiti_private.stats_totals() $$;

create or replace function public.kiti_heartbeat(p_session uuid, p_visitor uuid, p_page_view boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  salt text := (select value from kiti_private.secrets where name = 'stats_salt');
  d date := kiti_private.nairobi_today();
  sh text; vh text; new_session boolean := false; new_visitor integer := 0; pv integer;
  online integer;
begin
  if p_session is null or p_visitor is null then raise exception 'invalid request'; end if;
  sh := encode(extensions.digest(p_session::text || salt, 'sha256'), 'hex');
  vh := encode(extensions.digest(p_visitor::text || d::text || salt, 'sha256'), 'hex');

  insert into kiti_private.site_presence(session_hash, last_seen) values (sh, now())
  on conflict (session_hash) do update set last_seen = excluded.last_seen
    where kiti_private.site_presence.last_seen < now() - interval '10 seconds';

  if p_page_view then
    insert into kiti_private.site_daily_keys(day, kind, key_hash, page_views) values (d, 'session', sh, 1)
    on conflict (day, kind, key_hash) do update set page_views = kiti_private.site_daily_keys.page_views + 1
    returning (xmax = 0), page_views into new_session, pv;

    if pv <= 300 then  -- cap page views per session per day
      insert into kiti_private.site_daily_keys(day, kind, key_hash) values (d, 'visitor', vh)
      on conflict do nothing;
      get diagnostics new_visitor = row_count;

      insert into kiti_private.site_daily_stats(day, page_views, sessions, unique_visitors)
      values (d, 1, case when new_session then 1 else 0 end, new_visitor)
      on conflict (day) do update set
        page_views = kiti_private.site_daily_stats.page_views + 1,
        sessions = kiti_private.site_daily_stats.sessions + excluded.sessions,
        unique_visitors = kiti_private.site_daily_stats.unique_visitors + excluded.unique_visitors;
    end if;
  end if;

  if random() < 0.02 then
    delete from kiti_private.site_presence where last_seen < now() - interval '10 minutes';
    delete from kiti_private.site_daily_keys where day < d - 1;
  end if;

  select count(*) into online from kiti_private.site_presence where last_seen > now() - interval '90 seconds';
  update kiti_private.site_daily_stats set peak_online = online where day = d and peak_online < online;
  return kiti_private.stats_totals();
end $$;

create or replace function public.kiti_leave(p_session uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare salt text := (select value from kiti_private.secrets where name = 'stats_salt');
begin
  if p_session is null then return; end if;
  delete from kiti_private.site_presence
  where session_hash = encode(extensions.digest(p_session::text || salt, 'sha256'), 'hex');
end $$;

-- ---------------------------------------------------------------- reference data
create or replace function public.kiti_parties() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'source', 'Office of the Registrar of Political Parties: fully registered parties as at September 2026; provisional register as at 30 November 2026',
    'full', coalesce((select jsonb_agg(jsonb_build_object(
        'certificate', certificate_number, 'name', party_name, 'abbreviation', abbreviation, 'slug', slug,
        'symbol', symbol_description, 'logo', logo_asset, 'certificate_issued', certificate_issue_date,
        'former_names', former_names, 'source_date', source_date) order by party_name)
      from kiti_private.political_parties), '[]'::jsonb),
    'provisional', coalesce((select jsonb_agg(jsonb_build_object(
        'code', orpp_code, 'name', party_name, 'abbreviation', abbreviation, 'symbol', symbol_description,
        'slogan', slogan, 'registered_on', registered_on, 'status', full_registration_status) order by party_name)
      from kiti_private.provisional_parties), '[]'::jsonb))
$$;

create or replace function kiti_private.leader_json(l kiti_private.leader_directory) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', l.slug, 'name', l.display_name, 'office', l.office, 'title', l.title,
    'record_class', l.record_class,
    'county_code', l.county_code, 'county', (select name from kiti_private.electoral_areas where code = l.county_code),
    'constituency_code', l.constituency_code, 'constituency', (select name from kiti_private.electoral_areas where code = l.constituency_code),
    'party', l.party_label, 'party_source_label', l.party,
    'party_certificate', l.party_certificate,
    'party_slug', (select slug from kiti_private.political_parties where certificate_number = l.party_certificate),
    'party_logo', (select logo_asset from kiti_private.political_parties where certificate_number = l.party_certificate),
    'photo', (select public_url from kiti_private.media_assets m where m.id = l.photo_asset_id and m.permission_status = 'permitted'),
    'biography', l.biography,
    'verified', l.verified_at is not null,
    'under_review', l.review_notes is not null,
    'source', coalesce(l.source_url, l.source_file), 'source_date', l.source_date)
$$;
revoke execute on function kiti_private.leader_json(kiti_private.leader_directory) from public, anon, authenticated;

create or replace function public.kiti_area(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with a as (select * from kiti_private.electoral_areas where code = p_code)
  select case when not exists (select 1 from a) then null else jsonb_build_object(
    'area', (select jsonb_build_object('code', code, 'level', level, 'name', name, 'slug', slug,
              'county_code', county_code, 'constituency_code', constituency_code, 'verified', verified,
              'county', (select name from kiti_private.electoral_areas c where c.code = a.county_code),
              'constituency', (select name from kiti_private.electoral_areas c where c.code = a.constituency_code)) from a),
    'officeholders', coalesce((
      select jsonb_agg(kiti_private.leader_json(l) order by array_position(
               array['president','deputy_president','governor','deputy_governor','senator','woman_rep','mp'], l.office), l.display_name)
      from kiti_private.leader_directory l, a
      where l.is_public and l.record_class = 'current_officeholder' and (
        (a.level = 'country' and l.office in ('president','deputy_president')) or
        (a.level = 'county' and l.county_code = a.code and l.office in ('governor','deputy_governor','senator','woman_rep')) or
        (a.level = 'constituency' and l.constituency_code = a.code and l.office = 'mp'))), '[]'::jsonb),
    'note', 'Current officeholders from the KITI leaders source file. Not a list of 2027 candidates.')
  end
$$;

create or replace function public.kiti_leader(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select kiti_private.leader_json(l) || jsonb_build_object(
    'archive_2023', (select jsonb_build_object('name', m.full_name, 'constituency', m.constituency, 'party', m.party,
                      'seat_type', m.seat_type, 'source', m.source_file, 'source_date', m.source_date)
                     from kiti_private.parliament_members_archive m where m.leader_source_row = l.source_row limit 1))
  from kiti_private.leader_directory l where l.slug = p_slug and l.is_public
$$;

create or replace function public.kiti_directory() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(kiti_private.leader_json(l) order by l.display_name), '[]'::jsonb)
  from kiti_private.leader_directory l where l.is_public
$$;

-- ---------------------------------------------------------------- contests (public view)
create or replace function kiti_private.aspirant_json(a kiti_private.aspirants) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'name', a.display_name, 'slug', a.slug, 'party', a.party,
    'party_certificate', a.party_certificate,
    'party_logo', (select logo_asset from kiti_private.political_parties where certificate_number = a.party_certificate),
    'manifesto', a.manifesto, 'bio', a.bio, 'verification', a.verification,
    'eliminated_in_round', a.eliminated_in_round,
    'photo', (select public_url from kiti_private.media_assets m where m.id = a.photo_asset_id and m.permission_status = 'permitted'))
$$;
revoke execute on function kiti_private.aspirant_json(kiti_private.aspirants) from public, anon, authenticated;

create or replace function public.kiti_contest(p_seat text, p_area text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c kiti_private.contests; r kiti_private.rounds; paused boolean;
begin
  select * into c from kiti_private.contests
  where seat = p_seat and area_code = p_area and status <> 'draft'
  order by created_at desc limit 1;
  if c.id is null then
    return jsonb_build_object('contest', null, 'voting_enabled', coalesce(kiti_private.setting('public_voting_enabled')::boolean, false));
  end if;
  paused := coalesce((kiti_private.setting('results_publication_paused')->>'paused')::boolean, false);
  select * into r from kiti_private.rounds where contest_id = c.id and status in ('open','closed')
    order by number desc limit 1;
  return jsonb_build_object(
    'voting_enabled', coalesce(kiti_private.setting('public_voting_enabled')::boolean, false),
    'results_paused', paused,
    'contest', jsonb_build_object('id', c.id, 'seat', c.seat, 'area_code', c.area_code, 'season', c.season,
                'status', c.status, 'min_ballots_to_eliminate', c.min_ballots_to_eliminate),
    'current_round', case when r.id is null then null else jsonb_build_object('id', r.id, 'number', r.number,
                'status', r.status, 'opens_at', r.opens_at, 'closes_at', r.closes_at,
                'is_open', r.status = 'open' and now() between r.opens_at and r.closes_at) end,
    'entries', coalesce((select jsonb_agg(kiti_private.aspirant_json(a) order by a.display_name)
                from kiti_private.aspirants a
                where a.contest_id = c.id and a.approval = 'approved' and a.eliminated_in_round is null), '[]'::jsonb),
    'eliminated', coalesce((select jsonb_agg(kiti_private.aspirant_json(a) order by a.eliminated_in_round)
                from kiti_private.aspirants a
                where a.contest_id = c.id and a.approval = 'approved' and a.eliminated_in_round is not null), '[]'::jsonb),
    'published_rounds', case when paused then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('number', pr.number, 'published_at', pr.published_at,
               'total_ballots', pr.total_ballots, 'outcome', pr.outcome,
               'results', (select jsonb_agg(jsonb_build_object('aspirant_id', rs.aspirant_id,
                              'name', a.display_name, 'party', a.party,
                              'party_logo', (select logo_asset from kiti_private.political_parties where certificate_number = a.party_certificate),
                              'votes_in', rs.votes_in, 'votes_out', rs.votes_out, 'eliminated', rs.eliminated)
                            order by rs.votes_in desc)
                           from kiti_private.results rs join kiti_private.aspirants a on a.id = rs.aspirant_id
                           where rs.round_id = pr.id)) order by pr.number desc)
      from kiti_private.rounds pr where pr.contest_id = c.id and pr.status = 'published'), '[]'::jsonb) end);
end $$;

-- ---------------------------------------------------------------- signed-in user
create or replace function kiti_private.require_verified_user() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); ok boolean;
begin
  if uid is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  select (email_confirmed_at is not null or phone_confirmed_at is not null) into ok from auth.users where id = uid;
  if not coalesce(ok, false) then raise exception 'Please verify your email or phone first' using errcode = '28000'; end if;
  return uid;
end $$;
revoke execute on function kiti_private.require_verified_user() from public, anon, authenticated;

create or replace function public.kiti_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then null else jsonb_build_object(
    'user_id', auth.uid(),
    'roles', coalesce((select jsonb_agg(role) from kiti_private.user_roles where user_id = auth.uid()), '[]'::jsonb),
    'profile', (select jsonb_build_object('display_name', display_name, 'accepted_terms_at', accepted_terms_at)
                from kiti_private.profiles where user_id = auth.uid()),
    'aspirant_profiles', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'contest_id', contest_id,
                'name', display_name, 'approval', approval)) from kiti_private.aspirants where owner_id = auth.uid()), '[]'::jsonb))
  end
$$;

create or replace function public.kiti_accept_terms(p_display_name text default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Sign in required'; end if;
  insert into kiti_private.profiles(user_id, display_name, accepted_terms_at)
  values (uid, nullif(btrim(p_display_name), ''), now())
  on conflict (user_id) do update set accepted_terms_at = now(),
    display_name = coalesce(nullif(btrim(excluded.display_name), ''), kiti_private.profiles.display_name);
end $$;

create or replace function public.kiti_my_ballot(p_round uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('aspirant_id', aspirant_id, 'choice', choice, 'cast_at', cast_at)
  from kiti_private.ballots where round_id = p_round and voter_id = auth.uid()
$$;

create or replace function public.kiti_cast_ballot(p_round uuid, p_aspirant uuid, p_choice text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid; r kiti_private.rounds; c kiti_private.contests;
begin
  uid := kiti_private.require_verified_user();
  if not coalesce(kiti_private.setting('public_voting_enabled')::boolean, false) then
    raise exception 'Voting is not open on KITI yet';
  end if;
  if p_choice not in ('in','out') then raise exception 'Invalid choice'; end if;
  if not exists (select 1 from kiti_private.profiles where user_id = uid and accepted_terms_at is not null) then
    raise exception 'Please accept the participation rules first';
  end if;
  select * into r from kiti_private.rounds where id = p_round for share;
  if r.id is null or r.status <> 'open' or now() < r.opens_at or now() >= r.closes_at then
    raise exception 'This round is not open';
  end if;
  select * into c from kiti_private.contests where id = r.contest_id;
  if c.status <> 'active' then raise exception 'This contest is not active'; end if;
  if not exists (select 1 from kiti_private.round_entries e join kiti_private.aspirants a on a.id = e.aspirant_id
                 where e.round_id = p_round and e.aspirant_id = p_aspirant
                   and a.approval = 'approved' and a.eliminated_in_round is null) then
    raise exception 'This aspirant is not in this round';
  end if;
  begin
    insert into kiti_private.ballots(round_id, voter_id, aspirant_id, choice) values (p_round, uid, p_aspirant, p_choice);
  exception when unique_violation then
    raise exception 'You have already voted in this round';
  end;
  return jsonb_build_object('ok', true, 'round', r.number, 'closes_at', r.closes_at);
end $$;

-- ---------------------------------------------------------------- aspirant registration
create or replace function public.kiti_register_aspirant(p_contest uuid, p_display_name text, p_party text,
  p_party_certificate text default null, p_manifesto text default '', p_bio text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid; c kiti_private.contests; new_id uuid;
begin
  uid := kiti_private.require_verified_user();
  if not coalesce(kiti_private.setting('aspirant_registration_enabled')::boolean, false) then
    raise exception 'Aspirant registration is not open yet';
  end if;
  select * into c from kiti_private.contests where id = p_contest;
  if c.id is null or c.status <> 'registration' then raise exception 'This contest is not accepting aspirants'; end if;
  if p_party_certificate is not null and not exists (select 1 from kiti_private.political_parties where certificate_number = p_party_certificate) then
    raise exception 'Unknown party';
  end if;
  if (select count(*) from kiti_private.aspirants where owner_id = uid and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Too many registrations today';
  end if;
  insert into kiti_private.aspirants(contest_id, owner_id, display_name, party, party_certificate, manifesto, bio)
  values (p_contest, uid, btrim(p_display_name), btrim(p_party), p_party_certificate, coalesce(p_manifesto, ''), p_bio)
  returning id into new_id;
  perform kiti_private.audit('aspirant.registered', new_id::text, jsonb_build_object('contest', p_contest), p_contest);
  return jsonb_build_object('id', new_id, 'approval', 'pending');
exception when unique_violation then
  raise exception 'You already have a profile in this contest';
end $$;

-- ---------------------------------------------------------------- reports and corrections
create or replace function public.kiti_submit_report(p_kind text, p_target_type text, p_target_ref text,
  p_message text, p_contact text default null, p_session uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare sh text; salt text := (select value from kiti_private.secrets where name = 'stats_salt'); new_id bigint;
begin
  if p_session is not null then sh := encode(extensions.digest(p_session::text || salt, 'sha256'), 'hex'); end if;
  if sh is not null and (select count(*) from kiti_private.reports where session_hash = sh and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many reports from this session. Please try again later.';
  end if;
  if (select count(*) from kiti_private.reports where created_at > now() - interval '1 hour') >= 300 then
    raise exception 'Reporting is busy. Please try again later.';
  end if;
  insert into kiti_private.reports(kind, target_type, target_ref, message, contact, reporter_id, session_hash)
  values (p_kind, p_target_type, left(btrim(p_target_ref), 200), btrim(p_message), nullif(btrim(p_contact), ''), auth.uid(), sh)
  returning id into new_id;
  return jsonb_build_object('id', new_id, 'status', 'open');
end $$;

-- ---------------------------------------------------------------- grants
grant execute on function public.kiti_settings() to anon, authenticated;
grant execute on function public.kiti_stats() to anon, authenticated;
grant execute on function public.kiti_heartbeat(uuid, uuid, boolean) to anon, authenticated;
grant execute on function public.kiti_leave(uuid) to anon, authenticated;
grant execute on function public.kiti_parties() to anon, authenticated;
grant execute on function public.kiti_area(text) to anon, authenticated;
grant execute on function public.kiti_leader(text) to anon, authenticated;
grant execute on function public.kiti_directory() to anon, authenticated;
grant execute on function public.kiti_contest(text, text) to anon, authenticated;
grant execute on function public.kiti_submit_report(text, text, text, text, text, uuid) to anon, authenticated;
grant execute on function public.kiti_me() to authenticated;
grant execute on function public.kiti_accept_terms(text) to authenticated;
grant execute on function public.kiti_my_ballot(uuid) to authenticated;
grant execute on function public.kiti_cast_ballot(uuid, uuid, text) to authenticated;
grant execute on function public.kiti_register_aspirant(uuid, text, text, text, text, text) to authenticated;
