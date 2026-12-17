-- Link official Senate portraits (storage media/senators/) to senator, nominated senator and Senate officer records.
with pp as (
  select profile_url, photo_path, upper(county) cty,
    array(select t from unnest(regexp_split_to_array(regexp_replace(upper(regexp_replace(listed_name,'\(.*?\)|,.*$','','g')),'^SEN\.?\s*|[^A-Z ]','','g'),'\s+')) t where length(t) > 2) toks
  from kiti_private.parliament_profiles where photo_path like 'senators/%'),
ld as (
  select source_row, county_code,
    array(select t from unnest(regexp_split_to_array(regexp_replace(upper(full_name),'[^A-Z ]','','g'),'\s+')) t where length(t) > 2) toks
  from kiti_private.leader_directory
  where office in ('senator','nominated_senator','senate_majority_leader','senate_minority_leader','deputy_speaker_senate') and photo_asset_id is null),
cand as (
  select pp.*, ld.source_row,
    cardinality(array(select unnest(pp.toks) intersect select unnest(ld.toks))) ov,
    coalesce(a.code = ld.county_code, false) same_area
  from pp cross join ld
  left join kiti_private.electoral_areas a on a.level = 'county' and upper(regexp_replace(a.name,'[^A-Za-z]','','g')) = regexp_replace(pp.cty,'[^A-Z]','','g')),
m as (
  select distinct on (source_row) * from (select distinct on (profile_url) * from cand where ov >= 2 or (ov >= 1 and same_area)
    order by profile_url, same_area desc, ov desc) b order by source_row, same_area desc, ov desc),
ins as (
  insert into kiti_private.media_assets(kind, storage_path, public_url, source_url, licence, permission_status, verified_at, leader_source_row)
  select 'leader_photo', 'media/' || photo_path, 'https://cdkcgetxhceuuzlrokle.supabase.co/storage/v1/object/public/media/' || photo_path,
    profile_url, 'Official portrait. Photo: Parliament of Kenya', 'permitted', now(), source_row from m
  returning id, leader_source_row, source_url)
update kiti_private.leader_directory l set photo_asset_id = ins.id, parliament_profile_url = coalesce(l.parliament_profile_url, ins.source_url)
from ins where ins.leader_source_row = l.source_row;
