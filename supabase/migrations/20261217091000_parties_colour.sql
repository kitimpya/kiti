-- Party list carries map colour and slogan (for the site and the admin Parties tab).
create or replace function public.kiti_parties() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'source', 'Office of the Registrar of Political Parties: fully registered parties as at September 2026; provisional register as at 30 November 2026',
    'full', coalesce((select jsonb_agg(jsonb_build_object(
        'certificate', certificate_number, 'name', party_name, 'abbreviation', abbreviation, 'slug', slug,
        'symbol', symbol_description, 'logo', logo_asset, 'certificate_issued', certificate_issue_date,
        'former_names', former_names, 'source_date', source_date, 'colour', map_colour, 'slogan', slogan) order by party_name)
      from kiti_private.political_parties), '[]'::jsonb),
    'provisional', coalesce((select jsonb_agg(jsonb_build_object(
        'code', orpp_code, 'name', party_name, 'abbreviation', abbreviation, 'symbol', symbol_description,
        'slogan', slogan, 'registered_on', registered_on, 'status', full_registration_status) order by party_name)
      from kiti_private.provisional_parties), '[]'::jsonb))
$$;
