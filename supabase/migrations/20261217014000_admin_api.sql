-- Administration API. Every function checks server-side roles and writes an audit event.
-- No function can edit or delete a ballot, and published results are locked by trigger.
-- Roles: admin (everything), moderator (aspirants, reports), data_editor (leaders, parties, areas).

update kiti_private.parliament_members_archive set county_code = '047'
where seat_type = 'woman_rep' and constituency ilike 'Nairobi City%' and county_code is null;

create or replace function kiti_private.require_role(p_roles text[]) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not kiti_private.has_role(p_roles || array['admin']) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return auth.uid();
end $$;
revoke execute on function kiti_private.require_role(text[]) from public, anon, authenticated;

create or replace function public.kiti_admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['moderator','data_editor']);
  return jsonb_build_object(
    'settings', (select jsonb_object_agg(key, value) from kiti_private.site_settings),
    'counts', jsonb_build_object(
      'areas', (select jsonb_object_agg(level, n) from (select level, count(*) n from kiti_private.electoral_areas group by 1) x),
      'leaders_public', (select count(*) from kiti_private.leader_directory where is_public),
      'leaders_under_review', (select count(*) from kiti_private.leader_directory where review_notes is not null),
      'parties', (select count(*) from kiti_private.political_parties),
      'provisional_parties', (select count(*) from kiti_private.provisional_parties),
      'aspirants_pending', (select count(*) from kiti_private.aspirants where approval = 'pending'),
      'contests', (select count(*) from kiti_private.contests),
      'open_rounds', (select count(*) from kiti_private.rounds where status = 'open'),
      'reports_open', (select count(*) from kiti_private.reports where status in ('open','reviewing'))),
    'stats', kiti_private.stats_totals(),
    'recent_days', (select jsonb_agg(d order by d->>'day' desc) from (
        select jsonb_build_object('day', day, 'page_views', page_views, 'visits', sessions,
               'unique_visitors', unique_visitors, 'peak_online', peak_online) d
        from kiti_private.site_daily_stats order by day desc limit 14) x));
end $$;

create or replace function public.kiti_admin_set_setting(p_key text, p_value jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare old jsonb;
begin
  perform kiti_private.require_role(array[]::text[]);
  select value into old from kiti_private.site_settings where key = p_key;
  if not found then raise exception 'Unknown setting'; end if;
  if p_key = 'daily_reveal_time' and (jsonb_typeof(p_value) <> 'string' or p_value #>> '{}' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then
    raise exception 'Use HH:MM (24-hour, Africa/Nairobi)';
  end if;
  update kiti_private.site_settings set value = p_value, updated_at = now(), updated_by = auth.uid() where key = p_key;
  perform kiti_private.audit('setting.changed', p_key, jsonb_build_object('from', old, 'to', p_value));
end $$;

create or replace function public.kiti_admin_grant_role(p_email text, p_role text, p_revoke boolean default false) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare target uuid;
begin
  perform kiti_private.require_role(array[]::text[]);
  select id into target from auth.users where lower(email) = lower(btrim(p_email));
  if target is null then raise exception 'No account with that email'; end if;
  if p_revoke then
    if target = auth.uid() and p_role = 'admin' then raise exception 'You cannot remove your own admin role'; end if;
    delete from kiti_private.user_roles where user_id = target and role = p_role;
  else
    insert into kiti_private.user_roles(user_id, role, granted_by) values (target, p_role, auth.uid()) on conflict do nothing;
  end if;
  perform kiti_private.audit(case when p_revoke then 'role.revoked' else 'role.granted' end, target::text, jsonb_build_object('role', p_role));
end $$;

-- ---------------------------------------------------------------- aspirants
create or replace function public.kiti_admin_aspirants(p_status text default 'pending') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['moderator']);
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.display_name, 'party', a.party,
      'party_certificate', a.party_certificate, 'manifesto', a.manifesto, 'bio', a.bio, 'approval', a.approval,
      'verification', a.verification, 'created_at', a.created_at,
      'contest', jsonb_build_object('id', c.id, 'seat', c.seat, 'area_code', c.area_code,
                 'area', (select name from kiti_private.electoral_areas where code = c.area_code)))
      order by a.created_at)
    from kiti_private.aspirants a join kiti_private.contests c on c.id = a.contest_id
    where p_status is null or a.approval = p_status), '[]'::jsonb);
end $$;

create or replace function public.kiti_admin_review_aspirant(p_id uuid, p_decision text, p_verified boolean default false, p_note text default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare a kiti_private.aspirants;
begin
  perform kiti_private.require_role(array['moderator']);
  if p_decision not in ('approved','rejected','pending') then raise exception 'Invalid decision'; end if;
  select * into a from kiti_private.aspirants where id = p_id;
  if a.id is null then raise exception 'Not found'; end if;
  update kiti_private.aspirants set approval = p_decision,
    verification = case when p_verified and p_decision = 'approved' then 'verified' else verification end,
    verified_at = case when p_verified and p_decision = 'approved' then now() else verified_at end,
    slug = coalesce(slug, kiti_private.slugify(display_name) || '-' || left(id::text, 6)),
    reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_id;
  perform kiti_private.audit('aspirant.reviewed', p_id::text, jsonb_build_object('decision', p_decision, 'verified', p_verified, 'note', p_note), a.contest_id);
end $$;

-- ---------------------------------------------------------------- contests and rounds
create or replace function public.kiti_admin_contests() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['moderator']);
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'seat', c.seat, 'area_code', c.area_code,
      'area', (select name from kiti_private.electoral_areas where code = c.area_code),
      'season', c.season, 'status', c.status, 'min_ballots_to_eliminate', c.min_ballots_to_eliminate,
      'aspirants', (select count(*) from kiti_private.aspirants a where a.contest_id = c.id and a.approval = 'approved' and a.eliminated_in_round is null),
      'rounds', (select jsonb_agg(jsonb_build_object('id', r.id, 'number', r.number, 'status', r.status,
                 'opens_at', r.opens_at, 'closes_at', r.closes_at, 'total_ballots', r.total_ballots, 'outcome', r.outcome) order by r.number)
                 from kiti_private.rounds r where r.contest_id = c.id)) order by c.created_at desc)
    from kiti_private.contests c), '[]'::jsonb);
end $$;

create or replace function public.kiti_admin_create_contest(p_seat text, p_area_code text, p_min_ballots integer default 50)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare lvl text; new_id uuid; season text := kiti_private.setting('season') #>> '{}';
begin
  perform kiti_private.require_role(array[]::text[]);
  select level into lvl from kiti_private.electoral_areas where code = p_area_code;
  if lvl is null then raise exception 'Unknown area'; end if;
  if not ((p_seat = 'president' and lvl = 'country') or (p_seat in ('governor','senator','woman_rep') and lvl = 'county')
       or (p_seat = 'mp' and lvl = 'constituency') or (p_seat = 'mca' and lvl = 'ward')) then
    raise exception 'Seat % does not match a % area', p_seat, lvl;
  end if;
  insert into kiti_private.contests(seat, area_code, area_name, season, status, min_ballots_to_eliminate)
  select p_seat, p_area_code, name, season, 'draft', greatest(p_min_ballots, 1) from kiti_private.electoral_areas where code = p_area_code
  returning id into new_id;
  perform kiti_private.audit('contest.created', new_id::text, jsonb_build_object('seat', p_seat, 'area', p_area_code), new_id);
  return new_id;
end $$;

create or replace function public.kiti_admin_set_contest_status(p_contest uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array[]::text[]);
  update kiti_private.contests set status = p_status where id = p_contest;
  if not found then raise exception 'Not found'; end if;
  perform kiti_private.audit('contest.status', p_contest::text, jsonb_build_object('status', p_status), p_contest);
end $$;

-- Create the next round with all approved, non-eliminated aspirants as entries.
create or replace function public.kiti_admin_create_round(p_contest uuid, p_opens_at timestamptz, p_closes_at timestamptz)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare n integer; new_id uuid;
begin
  perform kiti_private.require_role(array[]::text[]);
  if exists (select 1 from kiti_private.rounds where contest_id = p_contest and status in ('draft','open','closed')) then
    raise exception 'Finish and publish the current round first';
  end if;
  if (select count(*) from kiti_private.aspirants where contest_id = p_contest and approval = 'approved' and eliminated_in_round is null) < 2 then
    raise exception 'At least two approved aspirants are needed';
  end if;
  select coalesce(max(number), 0) + 1 into n from kiti_private.rounds where contest_id = p_contest;
  insert into kiti_private.rounds(contest_id, number, opens_at, closes_at, status)
  values (p_contest, n, p_opens_at, p_closes_at, 'draft') returning id into new_id;
  insert into kiti_private.round_entries(contest_id, round_id, aspirant_id)
  select p_contest, new_id, id from kiti_private.aspirants
  where contest_id = p_contest and approval = 'approved' and eliminated_in_round is null;
  perform kiti_private.audit('round.created', new_id::text, jsonb_build_object('number', n, 'opens_at', p_opens_at, 'closes_at', p_closes_at), p_contest);
  return new_id;
end $$;

create or replace function public.kiti_admin_open_round(p_round uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare r kiti_private.rounds;
begin
  perform kiti_private.require_role(array[]::text[]);
  select * into r from kiti_private.rounds where id = p_round for update;
  if r.status <> 'draft' then raise exception 'Only draft rounds can be opened'; end if;
  if r.closes_at <= now() then raise exception 'Closing time is in the past'; end if;
  update kiti_private.rounds set status = 'open' where id = p_round;
  update kiti_private.contests set status = 'active' where id = r.contest_id and status in ('draft','registration');
  perform kiti_private.audit('round.opened', p_round::text, '{}'::jsonb, r.contest_id);
end $$;

-- Close a round after its closing time and tally. Counting rule (published in /methodology):
-- 1. Tally Vote in and Vote out per aspirant.
-- 2. If fewer ballots than the contest minimum were cast, nobody is eliminated.
-- 3. Otherwise the aspirant with the highest (Vote out minus Vote in) is eliminated if that number is above zero.
-- 4. A tie for the highest number means nobody is eliminated this round.
create or replace function kiti_private.close_round(p_round uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare r kiti_private.rounds; c kiti_private.contests; total integer; top_net integer; top_count integer; loser uuid; v_outcome text;
begin
  select * into r from kiti_private.rounds where id = p_round for update;
  if r.status <> 'open' then raise exception 'Round is not open'; end if;
  if now() < r.closes_at then raise exception 'Round has not reached its closing time'; end if;
  select * into c from kiti_private.contests where id = r.contest_id;

  insert into kiti_private.results(round_id, aspirant_id, votes_in, votes_out)
  select e.round_id, e.aspirant_id,
         count(b.*) filter (where b.choice = 'in'), count(b.*) filter (where b.choice = 'out')
  from kiti_private.round_entries e
  left join kiti_private.ballots b on b.round_id = e.round_id and b.aspirant_id = e.aspirant_id
  where e.round_id = p_round group by e.round_id, e.aspirant_id;

  select count(*) into total from kiti_private.ballots where round_id = p_round;
  if total < c.min_ballots_to_eliminate then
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
  if (select count(*) from kiti_private.aspirants where contest_id = c.id and approval = 'approved' and eliminated_in_round is null) <= 1 then
    update kiti_private.contests set status = 'completed' where id = c.id;
  end if;
  perform kiti_private.audit('round.closed', p_round::text, jsonb_build_object('total_ballots', total, 'outcome', v_outcome), c.id);
  return v_outcome;
end $$;
revoke execute on function kiti_private.close_round(uuid) from public, anon, authenticated;

create or replace function public.kiti_admin_close_round(p_round uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array[]::text[]);
  return kiti_private.close_round(p_round);
end $$;

-- Close every open round whose closing time has passed (for a scheduler, or by an admin).
create or replace function kiti_private.close_due_rounds() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  for r in select id from kiti_private.rounds where status = 'open' and closes_at <= now() loop
    perform kiti_private.close_round(r.id); n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function kiti_private.close_due_rounds() from public, anon, authenticated;

create or replace function public.kiti_admin_publish_round(p_round uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare r kiti_private.rounds;
begin
  perform kiti_private.require_role(array[]::text[]);
  select * into r from kiti_private.rounds where id = p_round for update;
  if r.status <> 'closed' then raise exception 'Only closed rounds can be published'; end if;
  update kiti_private.rounds set status = 'published', published_at = now() where id = p_round;
  perform kiti_private.audit('round.published', p_round::text, jsonb_build_object('number', r.number), r.contest_id);
end $$;

-- ---------------------------------------------------------------- data editing
create or replace function public.kiti_admin_leaders(p_filter text default 'review') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['data_editor']);
  return coalesce((select jsonb_agg(jsonb_build_object('source_row', source_row, 'display_name', display_name,
      'source_name', full_name, 'title', title, 'office', office, 'record_class', record_class, 'is_public', is_public,
      'party', party, 'party_certificate', party_certificate, 'county', county, 'county_code', county_code,
      'constituency', constituency, 'constituency_code', constituency_code, 'review_notes', review_notes,
      'verified_at', verified_at, 'source_url', source_url, 'slug', slug) order by display_name)
    from kiti_private.leader_directory
    where case p_filter when 'review' then review_notes is not null
                        when 'public' then is_public
                        when 'unclassified' then record_class = 'unclassified'
                        else true end), '[]'::jsonb);
end $$;

create or replace function public.kiti_admin_update_leader(p_source_row integer, p_patch jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare before jsonb; k text;
begin
  perform kiti_private.require_role(array['data_editor']);
  for k in select jsonb_object_keys(p_patch) loop
    if k not in ('display_name','record_class','office','is_public','party_certificate','party_label','county_code',
                 'constituency_code','ward_code','biography','source_url','verified','review_notes') then
      raise exception 'Field % cannot be edited', k;
    end if;
  end loop;
  select to_jsonb(l) into before from kiti_private.leader_directory l where source_row = p_source_row;
  if before is null then raise exception 'Not found'; end if;
  update kiti_private.leader_directory set
    display_name = coalesce(p_patch->>'display_name', display_name),
    record_class = coalesce(p_patch->>'record_class', record_class),
    office = coalesce(p_patch->>'office', office),
    is_public = coalesce((p_patch->>'is_public')::boolean, is_public),
    party_certificate = case when p_patch ? 'party_certificate' then p_patch->>'party_certificate' else party_certificate end,
    party_label = case when p_patch ? 'party_label' then p_patch->>'party_label' else party_label end,
    county_code = case when p_patch ? 'county_code' then p_patch->>'county_code' else county_code end,
    constituency_code = case when p_patch ? 'constituency_code' then p_patch->>'constituency_code' else constituency_code end,
    ward_code = case when p_patch ? 'ward_code' then p_patch->>'ward_code' else ward_code end,
    biography = case when p_patch ? 'biography' then p_patch->>'biography' else biography end,
    source_url = case when p_patch ? 'source_url' then p_patch->>'source_url' else source_url end,
    verified_at = case when (p_patch->>'verified')::boolean then now() when p_patch ? 'verified' then null else verified_at end,
    review_notes = case when p_patch ? 'review_notes' then nullif(p_patch->>'review_notes', '') else review_notes end
  where source_row = p_source_row;
  perform kiti_private.audit('leader.updated', p_source_row::text, jsonb_build_object('patch', p_patch,
    'before', jsonb_build_object('record_class', before->'record_class', 'is_public', before->'is_public',
      'party_certificate', before->'party_certificate', 'review_notes', before->'review_notes')));
end $$;

create or replace function public.kiti_admin_verify_area(p_code text, p_source text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['data_editor']);
  update kiti_private.electoral_areas set verified = true, verified_at = now(), verification_source = p_source where code = p_code;
  if not found then raise exception 'Unknown area'; end if;
  perform kiti_private.audit('area.verified', p_code, jsonb_build_object('source', p_source));
end $$;

-- ---------------------------------------------------------------- moderation
create or replace function public.kiti_admin_reports(p_status text default 'open') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['moderator','data_editor']);
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'target_type', target_type,
      'target_ref', target_ref, 'message', message, 'contact', contact, 'status', status,
      'created_at', created_at, 'resolution', resolution) order by created_at desc)
    from kiti_private.reports where p_status is null or status = p_status), '[]'::jsonb);
end $$;

create or replace function public.kiti_admin_resolve_report(p_id bigint, p_status text, p_resolution text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['moderator','data_editor']);
  update kiti_private.reports set status = p_status, resolution = p_resolution, resolved_at = now(), resolved_by = auth.uid()
  where id = p_id;
  if not found then raise exception 'Not found'; end if;
  perform kiti_private.audit('report.' || p_status, p_id::text, jsonb_build_object('resolution', p_resolution));
end $$;

create or replace function public.kiti_admin_audit(p_limit integer default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array[]::text[]);
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'action', action, 'target', target,
      'actor', (select email from auth.users where id = actor_id), 'details', details, 'created_at', created_at) order by id desc)
    from (select * from kiti_private.audit_events order by id desc limit least(greatest(p_limit, 1), 500)) e), '[]'::jsonb);
end $$;

-- Import report: conflicts and gaps for review.
create or replace function public.kiti_admin_import_report() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['data_editor']);
  return jsonb_build_object(
    'leaders_by_class', (select jsonb_object_agg(record_class, n) from (select record_class, count(*) n from kiti_private.leader_directory group by 1) x),
    'under_review', (select jsonb_agg(jsonb_build_object('source_row', source_row, 'name', display_name, 'office', office, 'notes', review_notes))
                     from kiti_private.leader_directory where review_notes is not null),
    'constituencies_without_mp_record', (select jsonb_agg(name order by name) from kiti_private.electoral_areas a
                     where level = 'constituency' and not exists (select 1 from kiti_private.leader_directory l
                       where l.constituency_code = a.code and l.office = 'mp' and l.record_class = 'current_officeholder')),
    'counties_without_governor_record', (select jsonb_agg(name order by name) from kiti_private.electoral_areas a
                     where level = 'county' and not exists (select 1 from kiti_private.leader_directory l
                       where l.county_code = a.code and l.office = 'governor' and l.record_class = 'current_officeholder')),
    'photos_permitted', (select count(*) from kiti_private.media_assets where kind = 'leader_photo' and permission_status = 'permitted'),
    'party_logos', (select count(*) from kiti_private.political_parties where logo_asset is not null),
    'archive_linked', (select count(*) from kiti_private.parliament_members_archive where leader_source_row is not null));
end $$;

grant execute on function public.kiti_admin_overview() to authenticated;
grant execute on function public.kiti_admin_set_setting(text, jsonb) to authenticated;
grant execute on function public.kiti_admin_grant_role(text, text, boolean) to authenticated;
grant execute on function public.kiti_admin_aspirants(text) to authenticated;
grant execute on function public.kiti_admin_review_aspirant(uuid, text, boolean, text) to authenticated;
grant execute on function public.kiti_admin_contests() to authenticated;
grant execute on function public.kiti_admin_create_contest(text, text, integer) to authenticated;
grant execute on function public.kiti_admin_set_contest_status(uuid, text) to authenticated;
grant execute on function public.kiti_admin_create_round(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.kiti_admin_open_round(uuid) to authenticated;
grant execute on function public.kiti_admin_close_round(uuid) to authenticated;
grant execute on function public.kiti_admin_publish_round(uuid) to authenticated;
grant execute on function public.kiti_admin_leaders(text) to authenticated;
grant execute on function public.kiti_admin_update_leader(integer, jsonb) to authenticated;
grant execute on function public.kiti_admin_verify_area(text, text) to authenticated;
grant execute on function public.kiti_admin_reports(text) to authenticated;
grant execute on function public.kiti_admin_resolve_report(bigint, text, text) to authenticated;
grant execute on function public.kiti_admin_audit(integer) to authenticated;
grant execute on function public.kiti_admin_import_report() to authenticated;
