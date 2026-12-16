-- KITI.CO.KE core platform schema.
-- Rules: never delete existing records, never disable RLS, private tables stay in kiti_private
-- (not exposed by PostgREST). The public API is a small set of read-only SECURITY DEFINER
-- functions in schema public with explicit column lists and explicit grants.

-- ---------------------------------------------------------------------------
-- 0. Security fix: public.rls_auto_enable() is an event-trigger function used by the
--    ensure_rls event trigger. Event triggers fire regardless of EXECUTE privileges,
--    so revoking EXECUTE from API roles removes the /rest/v1/rpc exposure without
--    affecting its internal job.
-- ---------------------------------------------------------------------------
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- Default: new functions in public are not executable by API roles unless granted.
alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Settings (server-controlled switches)
-- ---------------------------------------------------------------------------
create table if not exists kiti_private.site_settings (
  key text primary key,
  value jsonb not null,
  is_public boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
alter table kiti_private.site_settings enable row level security;

insert into kiti_private.site_settings(key,value,is_public) values
  ('public_voting_enabled','false'::jsonb,true),
  ('aspirant_registration_enabled','false'::jsonb,true),
  ('daily_reveal_time','"20:00"'::jsonb,true),
  ('timezone','"Africa/Nairobi"'::jsonb,true),
  ('results_publication_paused','{"paused":false,"reason":null,"until":null}'::jsonb,true),
  ('season','"2026-27"'::jsonb,true)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Roles and profiles
-- ---------------------------------------------------------------------------
create table if not exists kiti_private.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','moderator','data_editor')),
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users(id),
  primary key (user_id, role)
);
alter table kiti_private.user_roles enable row level security;

create table if not exists kiti_private.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (display_name is null or char_length(trim(display_name)) between 1 and 60),
  accepted_terms_at timestamptz,
  created_at timestamptz not null default now()
);
alter table kiti_private.profiles enable row level security;

create or replace function kiti_private.has_role(p_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from kiti_private.user_roles r
                 where r.user_id = auth.uid() and r.role = any(p_roles));
$$;
revoke execute on function kiti_private.has_role(text[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Electoral areas (IEBC structure). Sub-counties are administrative and kept apart.
-- ---------------------------------------------------------------------------
create table if not exists kiti_private.electoral_areas (
  code text primary key,
  level text not null check (level in ('country','county','constituency','ward')),
  name text not null,
  slug text not null,
  county_code text,
  constituency_code text,
  parent_code text references kiti_private.electoral_areas(code) deferrable initially deferred,
  alt_names text[] not null default '{}',
  verified boolean not null default false,
  verification_source text,
  verified_at timestamptz,
  unique (level, slug)
);
alter table kiti_private.electoral_areas enable row level security;
create index if not exists electoral_areas_county_idx on kiti_private.electoral_areas(county_code, level);
create index if not exists electoral_areas_const_idx on kiti_private.electoral_areas(constituency_code);

create table if not exists kiti_private.administrative_subcounties (
  id bigint generated always as identity primary key,
  name text not null,
  county_code text references kiti_private.electoral_areas(code),
  source text not null,
  source_date date,
  note text default 'Administrative sub-county. Not an electoral constituency.'
);
alter table kiti_private.administrative_subcounties enable row level security;

-- ---------------------------------------------------------------------------
-- 4. Parties: extend register, aliases for historical/renamed names, provisional list
-- ---------------------------------------------------------------------------
alter table kiti_private.political_parties
  add column if not exists slug text,
  add column if not exists registration_status text not null default 'full',
  add column if not exists certificate_issue_date date,
  add column if not exists colours text,
  add column if not exists slogan text,
  add column if not exists former_names text[] not null default '{}',
  add column if not exists logo_permission text not null default 'unreviewed'
    check (logo_permission in ('unreviewed','permitted','not_permitted')),
  add column if not exists logo_source text;
create unique index if not exists political_parties_slug_key on kiti_private.political_parties(slug);
create unique index if not exists political_parties_abbrev_key on kiti_private.political_parties(upper(abbreviation));

create table if not exists kiti_private.provisional_parties (
  orpp_code text primary key,
  party_name text not null,
  abbreviation text not null,
  symbol_description text,
  slogan text,
  colours text,
  registered_on date,
  full_registration_status text,
  source_file text not null,
  source_date date not null
);
alter table kiti_private.provisional_parties enable row level security;

create table if not exists kiti_private.party_aliases (
  alias text primary key,                         -- normalised upper-case label as found in sources
  certificate_number text references kiti_private.political_parties(certificate_number),
  kind text not null check (kind in ('abbreviation','former_name','historical','independent','unregistered')),
  display_label text not null,
  note text
);
alter table kiti_private.party_aliases enable row level security;

-- ---------------------------------------------------------------------------
-- 5. Leader directory: classification, never auto-claimed as 2027 candidates
-- ---------------------------------------------------------------------------
alter table kiti_private.leader_directory
  add column if not exists display_name text,
  add column if not exists slug text,
  add column if not exists record_class text not null default 'unclassified'
    check (record_class in ('current_officeholder','former_officeholder','historical_record','appointed_official','unclassified')),
  add column if not exists office text,
  add column if not exists county_code text references kiti_private.electoral_areas(code),
  add column if not exists constituency_code text references kiti_private.electoral_areas(code),
  add column if not exists ward_code text references kiti_private.electoral_areas(code),
  add column if not exists party_certificate text references kiti_private.political_parties(certificate_number),
  add column if not exists party_label text,
  add column if not exists is_public boolean not null default false,
  add column if not exists biography text,
  add column if not exists source_url text,
  add column if not exists verified_at timestamptz,
  add column if not exists photo_asset_id bigint,
  add column if not exists duplicate_of integer references kiti_private.leader_directory(source_row),
  add column if not exists review_notes text;
create unique index if not exists leader_directory_slug_key on kiti_private.leader_directory(slug) where slug is not null;
create index if not exists leader_directory_area_idx on kiti_private.leader_directory(county_code, constituency_code) where is_public;

alter table kiti_private.parliament_members_archive
  add column if not exists constituency_code text references kiti_private.electoral_areas(code),
  add column if not exists county_code text references kiti_private.electoral_areas(code),
  add column if not exists party_certificate text references kiti_private.political_parties(certificate_number),
  add column if not exists leader_source_row integer references kiti_private.leader_directory(source_row);

-- ---------------------------------------------------------------------------
-- 6. Media assets (photos, logos) with permission tracking
-- ---------------------------------------------------------------------------
create table if not exists kiti_private.media_assets (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('leader_photo','aspirant_photo','party_logo','other')),
  storage_path text,
  public_url text,
  source_url text,
  licence text,
  permission_status text not null default 'unreviewed' check (permission_status in ('unreviewed','permitted','not_permitted')),
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
alter table kiti_private.media_assets enable row level security;

-- ---------------------------------------------------------------------------
-- 7. Contests, aspirants, rounds: extend existing tables
-- ---------------------------------------------------------------------------
alter table kiti_private.contests
  add column if not exists status text not null default 'draft'
    check (status in ('draft','registration','active','completed','archived')),
  add column if not exists min_ballots_to_eliminate integer not null default 50 check (min_ballots_to_eliminate >= 1),
  add column if not exists created_at timestamptz not null default now();

alter table kiti_private.aspirants
  add column if not exists slug text,
  add column if not exists bio text check (bio is null or char_length(bio) <= 1200),
  add column if not exists photo_asset_id bigint references kiti_private.media_assets(id),
  add column if not exists party_certificate text references kiti_private.political_parties(certificate_number),
  add column if not exists verification text not null default 'self_registered'
    check (verification in ('self_registered','verified')),
  add column if not exists verified_at timestamptz,
  add column if not exists eliminated_in_round integer,
  add column if not exists reviewed_by uuid references auth.users(id),
  add column if not exists reviewed_at timestamptz;
create unique index if not exists aspirants_slug_key on kiti_private.aspirants(slug) where slug is not null;

alter table kiti_private.rounds
  add column if not exists published_at timestamptz,
  add column if not exists total_ballots integer,
  add column if not exists outcome text;

create index if not exists ballots_round_aspirant_idx on kiti_private.ballots(round_id, aspirant_id);
create index if not exists rounds_status_idx on kiti_private.rounds(status, closes_at);

-- Ballots and published results are immutable. No UPDATE or DELETE, for anyone using the API.
create or replace function kiti_private.forbid_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Records in %.% cannot be changed or deleted', tg_table_schema, tg_table_name;
end $$;
drop trigger if exists ballots_immutable on kiti_private.ballots;
create trigger ballots_immutable before update or delete on kiti_private.ballots
  for each row execute function kiti_private.forbid_change();

create or replace function kiti_private.results_lock() returns trigger
language plpgsql set search_path = '' as $$
declare st text;
begin
  select status into st from kiti_private.rounds where id = coalesce(old.round_id, new.round_id);
  if st = 'published' then raise exception 'Published results cannot be changed'; end if;
  return coalesce(new, old);
end $$;
drop trigger if exists results_locked on kiti_private.results;
create trigger results_locked before insert or update or delete on kiti_private.results
  for each row execute function kiti_private.results_lock();

-- ---------------------------------------------------------------------------
-- 8. Moderation: reports and correction requests
-- ---------------------------------------------------------------------------
create table if not exists kiti_private.reports (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('correction','report','takedown','other')),
  target_type text not null check (target_type in ('leader','aspirant','party','area','site')),
  target_ref text not null,
  message text not null check (char_length(message) between 5 and 2000),
  contact text check (contact is null or char_length(contact) <= 200),
  reporter_id uuid references auth.users(id),
  session_hash text,
  status text not null default 'open' check (status in ('open','reviewing','resolved','rejected')),
  resolution text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id)
);
alter table kiti_private.reports enable row level security;
create index if not exists reports_status_idx on kiti_private.reports(status, created_at desc);

-- ---------------------------------------------------------------------------
-- 9. Audit log: extend existing table
-- ---------------------------------------------------------------------------
alter table kiti_private.audit_events
  add column if not exists actor_id uuid,
  add column if not exists target text,
  add column if not exists details jsonb not null default '{}'::jsonb;

create or replace function kiti_private.audit(p_action text, p_target text, p_details jsonb, p_contest uuid default null)
returns void language sql security definer set search_path = '' as $$
  insert into kiti_private.audit_events(action, contest_id, actor_id, target, details)
  values (p_action, p_contest, auth.uid(), p_target, coalesce(p_details,'{}'::jsonb));
$$;
revoke execute on function kiti_private.audit(text,text,jsonb,uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 10. Visitor statistics: no IPs, no user agents, no political data.
--     Client sends a random per-tab session id and a random per-browser visitor id.
--     Only salted daily hashes of the visitor id are stored, so visitors cannot be
--     linked across days. Presence rows expire after 2 minutes without a heartbeat.
-- ---------------------------------------------------------------------------
create table if not exists kiti_private.site_presence (
  session_hash text primary key,
  last_seen timestamptz not null default now()
);
alter table kiti_private.site_presence enable row level security;
create index if not exists site_presence_seen_idx on kiti_private.site_presence(last_seen);

create table if not exists kiti_private.site_daily_stats (
  day date primary key,
  page_views bigint not null default 0,
  sessions bigint not null default 0,
  unique_visitors bigint not null default 0,
  peak_online integer not null default 0
);
alter table kiti_private.site_daily_stats enable row level security;

create table if not exists kiti_private.site_daily_keys (
  day date not null,
  kind text not null check (kind in ('visitor','session')),
  key_hash text not null,
  page_views integer not null default 0,
  primary key (day, kind, key_hash)
);
alter table kiti_private.site_daily_keys enable row level security;

create table if not exists kiti_private.secrets (
  name text primary key,
  value text not null
);
alter table kiti_private.secrets enable row level security;
insert into kiti_private.secrets(name, value)
  values ('stats_salt', encode(extensions.gen_random_bytes(32),'hex'))
  on conflict (name) do nothing;
