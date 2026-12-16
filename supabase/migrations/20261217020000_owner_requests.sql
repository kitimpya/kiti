-- Owner requests of 17 Dec 2026:
--  * kitikenya254@gmail.com becomes super admin (all staff roles)
--  * remove The Equitable Party (cert 100, no linked records); add DCP logo; add TMP and LMM
--  * public "Nominate an aspirant" form stored privately and emailed to the owner
--  * IEBC 2022 registered voters per ward (for simulations)
--  * table for official National Assembly profiles and photographs

-- 1. Super admin
alter table kiti_private.user_roles drop constraint if exists user_roles_role_check;
alter table kiti_private.user_roles add constraint user_roles_role_check check (role in ('super_admin','admin','moderator','data_editor'));
insert into kiti_private.user_roles(user_id, role)
select u.id, r from auth.users u cross join unnest(array['super_admin','admin','moderator','data_editor']) r
where lower(u.email) = 'kitikenya254@gmail.com'
on conflict do nothing;

create or replace function kiti_private.has_role(p_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from kiti_private.user_roles r
                 where r.user_id = auth.uid() and (r.role = any(p_roles) or r.role = 'super_admin'));
$$;
revoke execute on function kiti_private.has_role(text[]) from public, anon, authenticated;

-- The super admin role cannot be granted or revoked through the API.
create or replace function kiti_private.protect_super_admin() returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(new.role, old.role) = 'super_admin' and current_user not in ('postgres','supabase_admin') then
    raise exception 'super_admin can only be changed by the database owner';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists protect_super_admin on kiti_private.user_roles;
create trigger protect_super_admin before insert or update or delete on kiti_private.user_roles
  for each row execute function kiti_private.protect_super_admin();

-- 2. Parties
delete from kiti_private.party_aliases where certificate_number = '100';
delete from kiti_private.political_parties p where certificate_number = '100'
  and not exists (select 1 from kiti_private.leader_directory l where l.party_certificate = '100')
  and not exists (select 1 from kiti_private.aspirants a where a.party_certificate = '100');
update kiti_private.political_parties set logo_asset = '/media/parties/103.webp',
  logo_source = 'Supplied by site owner, 17 Dec 2026' where certificate_number = '103';
alter table kiti_private.political_parties alter column source_page drop not null;
insert into kiti_private.political_parties(certificate_number, party_name, abbreviation, slug, registration_status,
  source_file, source_date, logo_asset, logo_source, symbol_description)
values
 ('KITI-TMP','The Mwananchi Party','TMP','tmp','owner_added','Added by site owner', '2026-12-17','/media/parties/tmp.webp','Supplied by site owner, 17 Dec 2026','Handshake'),
 ('KITI-LMM','Linda Mwananchi Movement','LMM','lmm','owner_added','Added by site owner', '2026-12-17','/media/parties/lmm.webp','Supplied by site owner, 17 Dec 2026',null)
on conflict (certificate_number) do nothing;

-- 3. Nominations
create table if not exists kiti_private.nominations (
  id bigint generated always as identity primary key,
  nominee_name text not null check (char_length(btrim(nominee_name)) between 2 and 100),
  seat text not null check (seat in ('president','governor','senator','woman_rep','mp','mca')),
  area_code text not null references kiti_private.electoral_areas(code),
  party text check (party is null or char_length(party) <= 120),
  reason text check (reason is null or char_length(reason) <= 1500),
  nominee_contact text check (nominee_contact is null or char_length(nominee_contact) <= 200),
  nominator_name text not null check (char_length(btrim(nominator_name)) between 2 and 100),
  nominator_email text not null check (nominator_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(nominator_email) <= 200),
  nominator_phone text check (nominator_phone is null or char_length(nominator_phone) <= 30),
  session_hash text,
  status text not null default 'new' check (status in ('new','contacted','converted','rejected')),
  notified_at timestamptz,
  created_at timestamptz not null default now()
);
alter table kiti_private.nominations enable row level security;
create index if not exists nominations_created_idx on kiti_private.nominations(created_at desc);

create or replace function public.kiti_submit_nomination(p jsonb, p_session uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare sh text; salt text := (select value from kiti_private.secrets where name = 'stats_salt'); new_id bigint;
begin
  if p_session is not null then sh := encode(extensions.digest(p_session::text || salt, 'sha256'), 'hex'); end if;
  if sh is not null and (select count(*) from kiti_private.nominations where session_hash = sh and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many nominations from this browser. Please try again later.';
  end if;
  if (select count(*) from kiti_private.nominations where created_at > now() - interval '1 hour') >= 200 then
    raise exception 'Nominations are busy. Please try again later.';
  end if;
  if not exists (select 1 from kiti_private.electoral_areas where code = p->>'area_code') then raise exception 'Choose a valid area'; end if;
  insert into kiti_private.nominations(nominee_name, seat, area_code, party, reason, nominee_contact,
    nominator_name, nominator_email, nominator_phone, session_hash)
  values (btrim(p->>'nominee_name'), p->>'seat', p->>'area_code', nullif(btrim(p->>'party'),''), nullif(btrim(p->>'reason'),''),
    nullif(btrim(p->>'nominee_contact'),''), btrim(p->>'nominator_name'), lower(btrim(p->>'nominator_email')),
    nullif(btrim(p->>'nominator_phone'),''), sh)
  returning id into new_id;
  return jsonb_build_object('id', new_id);
end $$;

create or replace function public.kiti_admin_nominations(p_status text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['moderator']);
  return coalesce((select jsonb_agg(to_jsonb(n) - 'session_hash' ||
      jsonb_build_object('area', (select name from kiti_private.electoral_areas a where a.code = n.area_code)) order by n.created_at desc)
    from kiti_private.nominations n where p_status is null or n.status = p_status), '[]'::jsonb);
end $$;

create or replace function public.kiti_admin_set_nomination(p_id bigint, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform kiti_private.require_role(array['moderator']);
  update kiti_private.nominations set status = p_status where id = p_id;
  perform kiti_private.audit('nomination.' || p_status, p_id::text, '{}'::jsonb);
end $$;

-- 4. Registered voters (IEBC 2022 general election, registered voters per county assembly ward)
alter table kiti_private.electoral_areas add column if not exists registered_voters_2022 integer;
create extension if not exists http with schema extensions;
do $$
declare resp record;
begin
  select * into resp from extensions.http_get('https://raw.githubusercontent.com/DebunkTech/kenya-map/main/data/reference/iebc-2022-registered-voters-per-caw.txt');
  if resp.status <> 200 then raise exception 'voters download failed %', resp.status; end if;
  update kiti_private.electoral_areas a set registered_voters_2022 = v.n
  from (select 'W' || (regexp_match(l, '^\d{3} .*? \d{3} .*? (\d{4}) '))[1] code,
               replace((regexp_match(l, '([\d,]+)\s*$'))[1], ',', '')::int n
        from regexp_split_to_table(resp.content, E'\n') l where l ~ '^\d{3} ') v
  where a.code = v.code;
  update kiti_private.electoral_areas c set registered_voters_2022 = s.n
  from (select constituency_code k, sum(registered_voters_2022) n from kiti_private.electoral_areas where level = 'ward' group by 1) s
  where c.code = s.k;
  update kiti_private.electoral_areas c set registered_voters_2022 = s.n
  from (select county_code k, sum(registered_voters_2022) n from kiti_private.electoral_areas where level = 'constituency' group by 1) s
  where c.code = s.k and c.level = 'county';
  update kiti_private.electoral_areas set registered_voters_2022 = (select sum(registered_voters_2022) from kiti_private.electoral_areas where level = 'county') where code = 'KE';
end $$;
drop extension if exists http;

-- 5. Official National Assembly profiles (parliament.go.ke, 13th Parliament listing)
create table if not exists kiti_private.parliament_profiles (
  profile_url text primary key,
  listed_name text,
  county text,
  constituency text,
  party text,
  status text,
  photo_source_url text,
  photo_path text,
  constituency_code text references kiti_private.electoral_areas(code),
  leader_source_row integer references kiti_private.leader_directory(source_row),
  fetched_at timestamptz not null default now()
);
alter table kiti_private.parliament_profiles enable row level security;

grant execute on function public.kiti_submit_nomination(jsonb, uuid) to anon, authenticated;
revoke execute on function public.kiti_admin_nominations(text) from public, anon;
revoke execute on function public.kiti_admin_set_nomination(bigint, text) from public, anon;
grant execute on function public.kiti_admin_nominations(text) to authenticated;
grant execute on function public.kiti_admin_set_nomination(bigint, text) to authenticated;
revoke execute on function public.kiti_submit_nomination(jsonb, uuid) from public;

-- Staff can grant admin, moderator or data_editor only; super_admin stays owner-controlled.
create or replace function public.kiti_admin_grant_role(p_email text, p_role text, p_revoke boolean default false) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare target uuid;
begin
  perform kiti_private.require_role(array[]::text[]);
  if p_role not in ('admin','moderator','data_editor') then raise exception 'Role not allowed'; end if;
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
revoke execute on function public.kiti_admin_grant_role(text, text, boolean) from public, anon;
grant execute on function public.kiti_admin_grant_role(text, text, boolean) to authenticated;
