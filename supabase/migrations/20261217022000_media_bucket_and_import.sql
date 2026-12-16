-- Public storage bucket for verified media (official portraits, party symbols).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 512000, array['image/webp','image/png','image/jpeg'])
on conflict (id) do nothing;

-- A one-off, token-gated import function (kiti_import_profiles) and an 'import_token' secret were
-- created here for the National Assembly portrait import. Both were removed again in
-- 20261217023000_link_mp_photos.sql once the import finished; they are not recreated.
