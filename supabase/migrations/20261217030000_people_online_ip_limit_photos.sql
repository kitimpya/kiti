-- 1. Visitor statistics count people (browsers), not tabs.
--    online  = browsers seen in the last 90 seconds
--    visits  = a browser arriving after 30 minutes or more without activity
create or replace function public.kiti_heartbeat(p_session uuid, p_visitor uuid, p_page_view boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  salt text := (select value from kiti_private.secrets where name = 'stats_salt');
  d date := kiti_private.nairobi_today();
  bk text; vh text; prev timestamptz; new_visit boolean; new_visitor integer := 0; pv integer := 0;
  online integer;
begin
  if p_session is null or p_visitor is null then raise exception 'invalid request'; end if;
  bk := encode(extensions.digest(p_visitor::text || salt, 'sha256'), 'hex');           -- stable per browser
  vh := encode(extensions.digest(p_visitor::text || d::text || salt, 'sha256'), 'hex'); -- rotates daily

  select last_seen into prev from kiti_private.site_presence where session_hash = bk;
  new_visit := prev is null or prev < now() - interval '30 minutes';
  insert into kiti_private.site_presence(session_hash, last_seen) values (bk, now())
  on conflict (session_hash) do update set last_seen = excluded.last_seen
    where kiti_private.site_presence.last_seen < now() - interval '10 seconds';

  if p_page_view or new_visit then
    insert into kiti_private.site_daily_keys(day, kind, key_hash, page_views)
    values (d, 'session', bk, case when p_page_view then 1 else 0 end)
    on conflict (day, kind, key_hash) do update
      set page_views = kiti_private.site_daily_keys.page_views + case when p_page_view then 1 else 0 end
    returning page_views into pv;

    if pv <= 300 then  -- cap page views per browser per day
      insert into kiti_private.site_daily_keys(day, kind, key_hash) values (d, 'visitor', vh) on conflict do nothing;
      get diagnostics new_visitor = row_count;
      insert into kiti_private.site_daily_stats(day, page_views, sessions, unique_visitors)
      values (d, case when p_page_view then 1 else 0 end, case when new_visit then 1 else 0 end, new_visitor)
      on conflict (day) do update set
        page_views = kiti_private.site_daily_stats.page_views + excluded.page_views,
        sessions = kiti_private.site_daily_stats.sessions + excluded.sessions,
        unique_visitors = kiti_private.site_daily_stats.unique_visitors + excluded.unique_visitors;
    end if;
  end if;

  if random() < 0.02 then
    delete from kiti_private.site_presence where last_seen < now() - interval '40 minutes';
    delete from kiti_private.site_daily_keys where day < d - 1;
  end if;

  select count(*) into online from kiti_private.site_presence where last_seen > now() - interval '90 seconds';
  update kiti_private.site_daily_stats set peak_online = online where day = d and peak_online < online;
  return kiti_private.stats_totals();
end $$;

-- Leaving marks the browser offline but keeps its last activity, so returning within 30 minutes is the same visit.
create or replace function public.kiti_leave(p_session uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare salt text := (select value from kiti_private.secrets where name = 'stats_salt');
begin
  if p_session is null then return; end if;
  update kiti_private.site_presence set last_seen = now() - interval '91 seconds'
  where session_hash = encode(extensions.digest(p_session::text || salt, 'sha256'), 'hex')
    and last_seen > now() - interval '91 seconds';
end $$;

create or replace function kiti_private.stats_totals() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'online', (select count(*) from kiti_private.site_presence where last_seen > now() - interval '90 seconds'),
    'visits_total', coalesce((select sum(sessions) from kiti_private.site_daily_stats), 0),
    'page_views_total', coalesce((select sum(page_views) from kiti_private.site_daily_stats), 0),
    'visits_today', coalesce((select sessions from kiti_private.site_daily_stats where day = kiti_private.nairobi_today()), 0),
    'unique_visitors_today', coalesce((select unique_visitors from kiti_private.site_daily_stats where day = kiti_private.nairobi_today()), 0),
    'definitions', jsonb_build_object(
      'online', 'People (browsers) active on the site in the last 90 seconds; several tabs count once',
      'visits', 'A visit starts when a browser arrives after 30 minutes or more without activity',
      'page_views', 'Page loads',
      'unique_visitors', 'Distinct browsers per Nairobi calendar day, counted with a salted hash'))
$$;

-- 2. One ballot per network address per round (works alongside one ballot per account per round).
--    Only a salted one-way hash of the address is kept, scoped to the round, and deleted with the round's ballots policy.
insert into kiti_private.secrets(name, value)
values ('ip_salt', encode(extensions.gen_random_bytes(32), 'hex')) on conflict (name) do nothing;

create table if not exists kiti_private.ballot_network (
  round_id uuid not null references kiti_private.rounds(id),
  net_hash text not null,
  created_at timestamptz not null default now(),
  primary key (round_id, net_hash)
);
alter table kiti_private.ballot_network enable row level security;

create or replace function kiti_private.client_ip() returns text
language plpgsql stable security definer set search_path = '' as $$
declare h jsonb;
begin
  begin h := current_setting('request.headers', true)::jsonb; exception when others then return null; end;
  if h is null then return null; end if;
  return nullif(trim(coalesce(h->>'cf-connecting-ip', split_part(h->>'x-forwarded-for', ',', 1), h->>'x-real-ip')), '');
end $$;
revoke execute on function kiti_private.client_ip() from public, anon, authenticated;

create or replace function public.kiti_cast_ballot(p_round uuid, p_aspirant uuid, p_choice text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid; r kiti_private.rounds; c kiti_private.contests; ip text; nh text;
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
  if exists (select 1 from kiti_private.ballots where round_id = p_round and voter_id = uid) then
    raise exception 'You have already voted in this round';
  end if;

  ip := kiti_private.client_ip();
  if ip is not null then
    nh := encode(extensions.digest(ip || p_round::text || (select value from kiti_private.secrets where name = 'ip_salt'), 'sha256'), 'hex');
    begin
      insert into kiti_private.ballot_network(round_id, net_hash) values (p_round, nh);
    exception when unique_violation then
      perform kiti_private.audit('ballot.network_limit', p_round::text, '{}'::jsonb);
      raise exception 'Your vote could not be recorded. Please try again later.';
    end;
  end if;

  begin
    insert into kiti_private.ballots(round_id, voter_id, aspirant_id, choice) values (p_round, uid, p_aspirant, p_choice);
  exception when unique_violation then
    raise exception 'You have already voted in this round';
  end;
  return jsonb_build_object('ok', true, 'round', r.number, 'closes_at', r.closes_at);
end $$;
revoke execute on function public.kiti_cast_ballot(uuid, uuid, text) from public, anon;
grant execute on function public.kiti_cast_ballot(uuid, uuid, text) to authenticated;

-- 3. Photos and party logos that staff can correct.
create or replace function public.kiti_photo_auth() returns boolean
language sql stable security definer set search_path = '' as $$
  select kiti_private.has_role(array['data_editor'])
$$;
revoke execute on function public.kiti_photo_auth() from public, anon;
grant execute on function public.kiti_photo_auth() to authenticated;

create or replace function public.kiti_attach_photo(p_slug text, p_path text, p_source text, p_credit text, p_actor uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare l kiti_private.leader_directory; mid bigint;
begin
  select * into l from kiti_private.leader_directory where slug = p_slug;
  if l.source_row is null then raise exception 'Leader not found'; end if;
  insert into kiti_private.media_assets(kind, storage_path, public_url, source_url, licence, permission_status, verified_by, verified_at, leader_source_row)
  values ('leader_photo', 'media/' || p_path, 'https://cdkcgetxhceuuzlrokle.supabase.co/storage/v1/object/public/media/' || p_path,
          nullif(p_source, ''), coalesce(nullif(p_credit, ''), 'Uploaded by KITI staff'), 'permitted', p_actor, now(), l.source_row)
  returning id into mid;
  update kiti_private.leader_directory set photo_asset_id = mid where source_row = l.source_row;
  insert into kiti_private.audit_events(action, target, details, actor_id)
  values ('leader.photo_set', l.source_row::text, jsonb_build_object('path', p_path, 'previous_asset', l.photo_asset_id), p_actor);
  return jsonb_build_object('photo', 'https://cdkcgetxhceuuzlrokle.supabase.co/storage/v1/object/public/media/' || p_path);
end $$;

create or replace function public.kiti_attach_party_logo(p_slug text, p_path text, p_actor uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare url text := 'https://cdkcgetxhceuuzlrokle.supabase.co/storage/v1/object/public/media/' || p_path; old text;
begin
  select logo_asset into old from kiti_private.political_parties where slug = p_slug;
  if not found then raise exception 'Party not found'; end if;
  update kiti_private.political_parties set logo_asset = url where slug = p_slug;
  insert into kiti_private.audit_events(action, target, details, actor_id)
  values ('party.logo_set', p_slug, jsonb_build_object('path', p_path, 'previous', old), p_actor);
  return jsonb_build_object('logo', url);
end $$;

create or replace function public.kiti_admin_remove_photo(p_source_row integer) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['data_editor']);
  update kiti_private.leader_directory set photo_asset_id = null where source_row = p_source_row;
  perform kiti_private.audit('leader.photo_removed', p_source_row::text, '{}'::jsonb);
end $$;
revoke execute on function public.kiti_admin_remove_photo(integer) from public, anon;
grant execute on function public.kiti_admin_remove_photo(integer) to authenticated;

create or replace function public.kiti_admin_leaders(p_filter text default 'review') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['data_editor']);
  return coalesce((select jsonb_agg(jsonb_build_object('source_row', l.source_row, 'display_name', l.display_name,
      'source_name', l.full_name, 'title', l.title, 'office', l.office, 'record_class', l.record_class, 'is_public', l.is_public,
      'party', l.party, 'party_certificate', l.party_certificate, 'party_label', l.party_label,
      'party_logo', (select logo_asset from kiti_private.political_parties p where p.certificate_number = l.party_certificate),
      'photo', (select public_url from kiti_private.media_assets m where m.id = l.photo_asset_id),
      'county', l.county, 'county_code', l.county_code,
      'constituency', l.constituency, 'constituency_code', l.constituency_code, 'review_notes', l.review_notes,
      'verified_at', l.verified_at, 'source_url', l.source_url, 'slug', l.slug) order by l.display_name)
    from kiti_private.leader_directory l
    where case p_filter when 'review' then l.review_notes is not null
                        when 'public' then l.is_public
                        when 'unclassified' then l.record_class = 'unclassified'
                        when 'nophoto' then l.is_public and l.photo_asset_id is null
                        else true end), '[]'::jsonb);
end $$;

-- Bulk import of official portraits (token-gated, service role only). The token is deleted after each import.
create or replace function public.kiti_import_check(p_token text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from kiti_private.secrets where name = 'import_token' and value = p_token and length(p_token) >= 32)
$$;
create or replace function public.kiti_import_profiles(p_token text, p_rows jsonb) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  if not public.kiti_import_check(p_token) then raise exception 'forbidden'; end if;
  insert into kiti_private.parliament_profiles(profile_url, listed_name, county, constituency, party, status, photo_source_url, photo_path, fetched_at)
  select x->>'profile_url', x->>'listed_name', x->>'county', x->>'constituency', x->>'party', x->>'status',
         x->>'photo_source_url', x->>'photo_path', now()
  from jsonb_array_elements(p_rows) x
  on conflict (profile_url) do update set listed_name = excluded.listed_name, county = excluded.county,
    constituency = excluded.constituency, party = excluded.party, status = excluded.status,
    photo_source_url = coalesce(excluded.photo_source_url, kiti_private.parliament_profiles.photo_source_url),
    photo_path = coalesce(excluded.photo_path, kiti_private.parliament_profiles.photo_path), fetched_at = now();
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.kiti_attach_photo(text, text, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.kiti_attach_party_logo(text, text, uuid) from public, anon, authenticated;
revoke execute on function public.kiti_import_check(text) from public, anon, authenticated;
revoke execute on function public.kiti_import_profiles(text, jsonb) from public, anon, authenticated;
grant execute on function public.kiti_attach_photo(text, text, text, text, uuid) to service_role;
grant execute on function public.kiti_attach_party_logo(text, text, uuid) to service_role;
grant execute on function public.kiti_import_check(text) to service_role;
grant execute on function public.kiti_import_profiles(text, jsonb) to service_role;
