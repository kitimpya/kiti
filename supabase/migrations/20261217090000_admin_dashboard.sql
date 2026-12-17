-- Admin dashboard: races with ordering, editing and bulk actions; nominations, reports and leaders in bulk;
-- party CRUD; editable pages and home text. Every change is role-checked and written to the audit log.

alter table kiti_private.aspirants add column if not exists sort_order integer not null default 100;

-- ---------- races ----------
create or replace function public.kiti_admin_race(p_seat text, p_area text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c kiti_private.contests;
begin
  perform kiti_private.require_role(array['moderator']);
  select * into c from kiti_private.contests where seat = p_seat and area_code = p_area order by created_at desc limit 1;
  return jsonb_build_object(
    'contest', case when c.id is null then null else jsonb_build_object('id', c.id, 'status', c.status, 'area_name', c.area_name, 'min_ballots', c.min_ballots_to_eliminate) end,
    'round', (select jsonb_build_object('id', r.id, 'number', r.number, 'status', r.status, 'closes_at', r.closes_at)
              from kiti_private.rounds r where r.contest_id = c.id order by r.number desc limit 1),
    'aspirants', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.display_name, 'party', a.party,
        'party_certificate', a.party_certificate, 'verification', a.verification, 'approval', a.approval,
        'eliminated_in_round', a.eliminated_in_round, 'sort_order', a.sort_order, 'bio', a.bio,
        'leader_slug', (select l.slug from kiti_private.leader_directory l where l.source_row = a.leader_source_row),
        'photo', (select m.public_url from kiti_private.media_assets m where m.id = a.photo_asset_id),
        'ballots', (select count(*) from kiti_private.ballots b where b.aspirant_id = a.id)) order by a.sort_order, a.display_name)
      from kiti_private.aspirants a where a.contest_id = c.id), '[]'::jsonb));
end $$;

create or replace function public.kiti_admin_update_aspirant(p_id uuid, p_patch jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a kiti_private.aspirants; k text; l kiti_private.leader_directory; pty kiti_private.political_parties;
begin
  perform kiti_private.require_role(array['moderator']);
  select * into a from kiti_private.aspirants where id = p_id;
  if a.id is null then raise exception 'Aspirant not found'; end if;
  for k in select jsonb_object_keys(p_patch) loop
    if k not in ('display_name', 'party_certificate', 'bio', 'leader_slug') then raise exception 'Field % cannot be edited', k; end if;
  end loop;
  if p_patch ? 'party_certificate' and nullif(p_patch->>'party_certificate', '') is not null then
    select * into pty from kiti_private.political_parties where certificate_number = p_patch->>'party_certificate';
    if pty.certificate_number is null then raise exception 'Unknown party'; end if;
  end if;
  if p_patch ? 'leader_slug' and nullif(p_patch->>'leader_slug', '') is not null then
    select * into l from kiti_private.leader_directory where slug = p_patch->>'leader_slug';
    if l.source_row is null then raise exception 'No leader with that page address'; end if;
  end if;
  update kiti_private.aspirants set
    display_name = coalesce(nullif(trim(p_patch->>'display_name'), ''), display_name),
    party_certificate = case when p_patch ? 'party_certificate' then pty.certificate_number else party_certificate end,
    party = case when p_patch ? 'party_certificate' then coalesce(pty.abbreviation, 'Independent') else party end,
    bio = case when p_patch ? 'bio' then nullif(trim(p_patch->>'bio'), '') else bio end,
    leader_source_row = case when p_patch ? 'leader_slug' then l.source_row else leader_source_row end,
    photo_asset_id = case when p_patch ? 'leader_slug' then coalesce(l.photo_asset_id, photo_asset_id) else photo_asset_id end
  where id = p_id;
  perform kiti_private.audit('aspirant.edited', p_id::text, jsonb_build_object('patch', p_patch, 'before', jsonb_build_object('name', a.display_name, 'party', a.party_certificate)), a.contest_id);
end $$;

create or replace function public.kiti_admin_reorder_aspirants(p_ids uuid[]) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['moderator']);
  update kiti_private.aspirants a set sort_order = x.i * 10 from unnest(p_ids) with ordinality x(id, i) where a.id = x.id;
  perform kiti_private.audit('aspirants.reordered', coalesce(p_ids[1]::text, ''), jsonb_build_object('order', to_jsonb(p_ids)));
end $$;

create or replace function public.kiti_admin_bulk_aspirants(p_ids uuid[], p_action text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare a kiti_private.aspirants; aid uuid; done int := 0; skipped jsonb := '[]'::jsonb;
begin
  perform kiti_private.require_role(array['moderator']);
  if p_action not in ('approve', 'withdraw', 'pending', 'delete') then raise exception 'Unknown action'; end if;
  foreach aid in array coalesce(p_ids, '{}') loop
    select * into a from kiti_private.aspirants where id = aid;
    if a.id is null then continue; end if;
    begin
      if p_action = 'approve' then
        update kiti_private.aspirants set approval = 'approved', reviewed_by = auth.uid(), reviewed_at = now() where id = a.id;
      elsif p_action = 'withdraw' then
        update kiti_private.aspirants set approval = 'rejected', reviewed_by = auth.uid(), reviewed_at = now() where id = a.id;
      elsif p_action = 'pending' then
        update kiti_private.aspirants set approval = 'pending', reviewed_by = auth.uid(), reviewed_at = now() where id = a.id;
      else
        if exists (select 1 from kiti_private.ballots where aspirant_id = a.id) or exists (select 1 from kiti_private.results where aspirant_id = a.id) then
          raise exception 'has votes: withdraw instead';
        end if;
        delete from kiti_private.round_entries where aspirant_id = a.id;
        delete from kiti_private.aspirants where id = a.id;
      end if;
      perform kiti_private.audit('aspirant.' || p_action, a.id::text, jsonb_build_object('name', a.display_name, 'bulk', true), a.contest_id);
      done := done + 1;
    exception when others then
      skipped := skipped || jsonb_build_object('id', a.id, 'name', a.display_name, 'reason', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('done', done, 'skipped', skipped);
end $$;

create or replace function public.kiti_admin_aspirants(p_status text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['moderator']);
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.display_name, 'party', a.party,
      'party_certificate', a.party_certificate, 'manifesto', a.manifesto, 'bio', a.bio, 'approval', a.approval,
      'verification', a.verification, 'created_at', a.created_at, 'eliminated_in_round', a.eliminated_in_round,
      'photo', (select m.public_url from kiti_private.media_assets m where m.id = a.photo_asset_id),
      'ballots', (select count(*) from kiti_private.ballots b where b.aspirant_id = a.id),
      'contest', jsonb_build_object('id', c.id, 'seat', c.seat, 'area_code', c.area_code,
                 'area', (select name from kiti_private.electoral_areas where code = c.area_code)))
      order by c.seat, c.area_code, a.sort_order, a.display_name)
    from kiti_private.aspirants a join kiti_private.contests c on c.id = a.contest_id
    where p_status is null or a.approval = p_status), '[]'::jsonb);
end $$;

-- ---------- nominations ----------
create or replace function public.kiti_admin_bulk_nominations(p_ids bigint[], p_action text) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  perform kiti_private.require_role(array['moderator']);
  if p_action = 'delete' then
    delete from kiti_private.nominations where id = any(p_ids);
  elsif p_action in ('new', 'contacted', 'converted', 'rejected') then
    update kiti_private.nominations set status = p_action where id = any(p_ids);
  else raise exception 'Unknown action'; end if;
  get diagnostics n = row_count;
  perform kiti_private.audit('nominations.' || p_action, array_to_string(p_ids, ','), jsonb_build_object('count', n));
  return n;
end $$;

create or replace function public.kiti_admin_convert_nomination(p_id bigint) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare n kiti_private.nominations; cert text; area text; aid uuid;
begin
  perform kiti_private.require_role(array['moderator']);
  select * into n from kiti_private.nominations where id = p_id;
  if n.id is null then raise exception 'Nomination not found'; end if;
  area := case when n.seat = 'president' then 'KE' else n.area_code end;
  if area is null then raise exception 'This nomination has no area'; end if;
  select coalesce((select certificate_number from kiti_private.political_parties where upper(abbreviation) = upper(n.party) limit 1),
                  (select certificate_number from kiti_private.party_aliases where upper(alias) = upper(n.party) limit 1)) into cert;
  aid := kiti_private.list_aspirant(n.seat, area, n.nominee_name, cert, null, null, auth.uid());
  update kiti_private.nominations set status = 'converted' where id = p_id;
  return aid;
end $$;

-- ---------- reports ----------
create or replace function public.kiti_admin_bulk_reports(p_ids bigint[], p_status text, p_resolution text default null) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  perform kiti_private.require_role(array['moderator']);
  if p_status not in ('open', 'reviewing', 'resolved', 'rejected') then raise exception 'Unknown status'; end if;
  update kiti_private.reports set status = p_status, resolution = coalesce(p_resolution, resolution),
    resolved_at = case when p_status in ('resolved', 'rejected') then now() end,
    resolved_by = case when p_status in ('resolved', 'rejected') then auth.uid() end
  where id = any(p_ids);
  get diagnostics n = row_count;
  perform kiti_private.audit('reports.' || p_status, array_to_string(p_ids, ','), jsonb_build_object('count', n));
  return n;
end $$;

-- ---------- leaders ----------
create or replace function public.kiti_admin_bulk_leaders(p_ids integer[], p_action text) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  perform kiti_private.require_role(array['data_editor']);
  if p_action = 'show' then update kiti_private.leader_directory set is_public = true where source_row = any(p_ids);
  elsif p_action = 'hide' then update kiti_private.leader_directory set is_public = false where source_row = any(p_ids);
  elsif p_action = 'verify' then update kiti_private.leader_directory set verified_at = now(), review_notes = null where source_row = any(p_ids);
  elsif p_action = 'unverify' then update kiti_private.leader_directory set verified_at = null where source_row = any(p_ids);
  else raise exception 'Unknown action'; end if;
  get diagnostics n = row_count;
  perform kiti_private.audit('leaders.' || p_action, array_to_string(p_ids, ','), jsonb_build_object('count', n));
  return n;
end $$;

-- ---------- parties ----------
create or replace function public.kiti_admin_save_party(p_cert text, p_patch jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare k text; old kiti_private.political_parties;
begin
  perform kiti_private.require_role(array['data_editor']);
  select * into old from kiti_private.political_parties where certificate_number = p_cert;
  if old.certificate_number is null then raise exception 'Party not found'; end if;
  for k in select jsonb_object_keys(p_patch) loop
    if k not in ('party_name', 'abbreviation', 'map_colour', 'slogan', 'symbol_description') then raise exception 'Field % cannot be edited', k; end if;
  end loop;
  update kiti_private.political_parties set
    party_name = coalesce(nullif(trim(p_patch->>'party_name'), ''), party_name),
    abbreviation = coalesce(nullif(upper(trim(p_patch->>'abbreviation')), ''), abbreviation),
    map_colour = case when p_patch ? 'map_colour' then nullif(lower(p_patch->>'map_colour'), '') else map_colour end,
    slogan = case when p_patch ? 'slogan' then nullif(trim(p_patch->>'slogan'), '') else slogan end,
    symbol_description = case when p_patch ? 'symbol_description' then nullif(trim(p_patch->>'symbol_description'), '') else symbol_description end
  where certificate_number = p_cert;
  update kiti_private.aspirants set party = (select abbreviation from kiti_private.political_parties where certificate_number = p_cert) where party_certificate = p_cert;
  perform kiti_private.audit('party.edited', p_cert, jsonb_build_object('patch', p_patch, 'before', jsonb_build_object('name', old.party_name, 'abbreviation', old.abbreviation)));
end $$;

create or replace function public.kiti_admin_add_party(p_name text, p_abbr text, p_colour text default null) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare cert text := 'KITI-' || upper(regexp_replace(p_abbr, '[^A-Za-z0-9]', '', 'g'));
begin
  perform kiti_private.require_role(array['data_editor']);
  if length(trim(coalesce(p_name, ''))) < 3 or length(trim(coalesce(p_abbr, ''))) < 2 then raise exception 'Give a name and an abbreviation'; end if;
  if exists (select 1 from kiti_private.political_parties where certificate_number = cert or upper(abbreviation) = upper(trim(p_abbr))) then
    raise exception 'A party with that abbreviation already exists';
  end if;
  insert into kiti_private.political_parties(certificate_number, party_name, abbreviation, source_date, source_file, slug, registration_status, former_names, logo_permission, map_colour)
  values (cert, trim(p_name), upper(trim(p_abbr)), current_date, 'Added in the KITI admin', kiti_private.slugify(p_abbr), 'owner_added', '{}', 'permitted', nullif(lower(p_colour), ''));
  perform kiti_private.audit('party.added', cert, jsonb_build_object('name', p_name));
  return cert;
end $$;

create or replace function public.kiti_admin_delete_party(p_cert text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['admin']);
  if exists (select 1 from kiti_private.aspirants where party_certificate = p_cert)
     or exists (select 1 from kiti_private.leader_directory where party_certificate = p_cert) then
    raise exception 'This party is used by leaders or aspirants. Move them to another party first.';
  end if;
  delete from kiti_private.party_aliases where certificate_number = p_cert;
  delete from kiti_private.political_parties where certificate_number = p_cert;
  perform kiti_private.audit('party.deleted', p_cert, '{}'::jsonb);
end $$;

-- ---------- editable pages ----------
create table if not exists kiti_private.site_pages (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  title text not null check (char_length(title) between 2 and 120),
  body text not null check (char_length(body) <= 40000),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table kiti_private.site_pages enable row level security;

create or replace function public.kiti_page(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('slug', slug, 'title', title, 'body', body, 'updated_at', updated_at) from kiti_private.site_pages where slug = p_slug
$$;
create or replace function public.kiti_admin_pages() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['admin']);
  return coalesce((select jsonb_object_agg(slug, jsonb_build_object('title', title, 'body', body, 'updated_at', updated_at)) from kiti_private.site_pages), '{}'::jsonb);
end $$;
create or replace function public.kiti_admin_save_page(p_slug text, p_title text, p_body text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['admin']);
  insert into kiti_private.site_pages(slug, title, body, updated_at, updated_by) values (p_slug, trim(p_title), p_body, now(), auth.uid())
  on conflict (slug) do update set title = excluded.title, body = excluded.body, updated_at = now(), updated_by = auth.uid();
  perform kiti_private.audit('page.saved', p_slug, jsonb_build_object('length', char_length(p_body)));
end $$;
create or replace function public.kiti_admin_reset_page(p_slug text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['admin']);
  delete from kiti_private.site_pages where slug = p_slug;
  perform kiti_private.audit('page.reset', p_slug, '{}'::jsonb);
end $$;

insert into kiti_private.site_settings(key, value, is_public) values
  ('home_text', '{"title": "Kiti ni ya nani?", "subtitle": "Every seat matters.", "facts": "47 counties. 6 elective positions. Your voice."}'::jsonb, true)
on conflict (key) do nothing;

-- Public aspirant data carries the admin order (used when votes are level).
create or replace function kiti_private.aspirant_json(a kiti_private.aspirants) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'name', a.display_name, 'slug', a.slug, 'party', a.party,
    'party_certificate', a.party_certificate,
    'party_logo', (select logo_asset from kiti_private.political_parties where certificate_number = a.party_certificate),
    'party_colour', coalesce((select map_colour from kiti_private.political_parties where certificate_number = a.party_certificate), '#8d84a0'),
    'manifesto', a.manifesto, 'bio', a.bio, 'verification', a.verification, 'sort_order', a.sort_order,
    'eliminated_in_round', a.eliminated_in_round,
    'leader_slug', (select slug from kiti_private.leader_directory l where l.source_row = a.leader_source_row and l.is_public),
    'photo', (select public_url from kiti_private.media_assets m where m.id = a.photo_asset_id and m.permission_status = 'permitted'))
$$;

-- ---------- grants ----------
do $$
declare f text;
begin
  foreach f in array array['kiti_admin_race(text,text)', 'kiti_admin_update_aspirant(uuid,jsonb)', 'kiti_admin_reorder_aspirants(uuid[])',
    'kiti_admin_bulk_aspirants(uuid[],text)', 'kiti_admin_aspirants(text)', 'kiti_admin_bulk_nominations(bigint[],text)', 'kiti_admin_convert_nomination(bigint)',
    'kiti_admin_bulk_reports(bigint[],text,text)', 'kiti_admin_bulk_leaders(integer[],text)', 'kiti_admin_save_party(text,jsonb)',
    'kiti_admin_add_party(text,text,text)', 'kiti_admin_delete_party(text)', 'kiti_admin_pages()', 'kiti_admin_save_page(text,text,text)', 'kiti_admin_reset_page(text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  revoke execute on function public.kiti_page(text) from public;
  grant execute on function public.kiti_page(text) to anon, authenticated;
end $$;
