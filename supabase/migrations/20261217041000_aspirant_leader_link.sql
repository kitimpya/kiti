-- Aspirants listed from a leader record link to that leader's page.
create or replace function kiti_private.aspirant_json(a kiti_private.aspirants) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'name', a.display_name, 'slug', a.slug, 'party', a.party,
    'party_certificate', a.party_certificate,
    'party_logo', (select logo_asset from kiti_private.political_parties where certificate_number = a.party_certificate),
    'manifesto', a.manifesto, 'bio', a.bio, 'verification', a.verification,
    'eliminated_in_round', a.eliminated_in_round,
    'leader_slug', (select slug from kiti_private.leader_directory l where l.source_row = a.leader_source_row and l.is_public),
    'photo', (select public_url from kiti_private.media_assets m where m.id = a.photo_asset_id and m.permission_status = 'permitted'))
$$;
