-- Link official National Assembly portraits (imported to storage media/mps/) to leader records.
-- Matching: name tokens (>=2 shared, or >=1 plus the same constituency/county), restricted to
-- MP, woman rep and nominated MP records, plus four presiding officers / party leaders matched by hand.
create temp table _m on commit drop as
with pp as (
  select profile_url, photo_path, photo_source_url, upper(constituency) con,
    array(select t from unnest(regexp_split_to_array(regexp_replace(upper(listed_name),'^HON\.?\s*|[^A-Z ]','','g'),'\s+')) t where length(t) > 2) toks
  from kiti_private.parliament_profiles where photo_path is not null),
ld as (
  select source_row, county_code, constituency_code,
    array(select t from unnest(regexp_split_to_array(regexp_replace(upper(full_name),'^HON\.?\s*|[^A-Z ]','','g'),'\s+')) t where length(t) > 2) toks
  from kiti_private.leader_directory where office in ('mp','woman_rep','nominated_mp')),
cand as (
  select pp.*, ld.source_row,
    cardinality(array(select unnest(pp.toks) intersect select unnest(ld.toks))) ov,
    coalesce(a.code = ld.constituency_code or a.code = ld.county_code, false) same_area
  from pp cross join ld
  left join kiti_private.electoral_areas a
    on upper(regexp_replace(a.name,'[^A-Za-z]','','g')) = regexp_replace(pp.con,'[^A-Z]','','g') and a.level in ('constituency','county'))
select distinct on (source_row) source_row, profile_url, photo_path, photo_source_url, same_area
from (select distinct on (profile_url) * from cand where ov >= 2 or (ov >= 1 and same_area)
      order by profile_url, same_area desc, ov desc) b
order by source_row, same_area desc;

insert into _m
select l.source_row, p.profile_url, p.photo_path, p.photo_source_url, true
from (values ('hon-boss-gladys-jepkosgei', 170), ('hon-ichungwah-antony-kimani', 556),
             ('hon-junet-sheikh-nuh-mohamed', 280), ('rt-hon-dr-moses-fm-wetangula-egh', 228),
             ('hon-babu-owino-paul-ongili', 533)) v(s, r)
join kiti_private.parliament_profiles p on p.profile_url like '%/' || v.s and p.photo_path is not null
join kiti_private.leader_directory l on l.source_row = v.r
where not exists (select 1 from _m where _m.source_row = l.source_row);

alter table kiti_private.media_assets add column if not exists leader_source_row integer;
insert into kiti_private.media_assets(kind, storage_path, public_url, source_url, licence, permission_status, verified_at, leader_source_row)
select 'leader_photo', 'media/' || photo_path,
  'https://cdkcgetxhceuuzlrokle.supabase.co/storage/v1/object/public/media/' || photo_path,
  profile_url, 'Official portrait. Photo: Parliament of Kenya', 'permitted', now(), source_row
from _m;

update kiti_private.leader_directory l set photo_asset_id = m.id, parliament_profile_url = coalesce(l.parliament_profile_url, m.source_url)
from kiti_private.media_assets m where m.leader_source_row = l.source_row and m.kind = 'leader_photo';

update kiti_private.parliament_profiles p set leader_source_row = m.source_row from _m m where m.profile_url = p.profile_url;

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
    'photo_source', (select source_url from kiti_private.media_assets m where m.id = l.photo_asset_id and m.permission_status = 'permitted'),
    'biography', l.biography,
    'verified', l.verified_at is not null,
    'under_review', l.review_notes is not null,
    'source', coalesce(l.source_url, l.source_file), 'source_date', l.source_date)
$$;

-- The one-off import path is closed.
delete from kiti_private.secrets where name = 'import_token';
drop function if exists public.kiti_import_profiles(text, jsonb);
