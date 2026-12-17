-- Official portraits of the President and Deputy President from president.go.ke (storage media/statehouse/).
with m(source_row, path, src) as (values
  (497, 'statehouse/william-samoei-ruto.webp', 'https://www.president.go.ke/administration/office-of-the-president/'),
  (132, 'statehouse/kithure-kindiki.webp', 'https://www.president.go.ke/administration/office-of-the-deputy-president/')),
ins as (
  insert into kiti_private.media_assets(kind, storage_path, public_url, source_url, licence, permission_status, verified_at, leader_source_row)
  select 'leader_photo', 'media/' || path, 'https://cdkcgetxhceuuzlrokle.supabase.co/storage/v1/object/public/media/' || path,
    src, 'Official portrait. Photo: The Presidency, Republic of Kenya', 'permitted', now(), source_row
  from m where exists (select 1 from kiti_private.leader_directory l where l.source_row = m.source_row and l.photo_asset_id is null)
  returning id, leader_source_row)
update kiti_private.leader_directory l set photo_asset_id = ins.id from ins where ins.leader_source_row = l.source_row;

-- Import path closed again.
delete from kiti_private.secrets where name = 'import_token';
