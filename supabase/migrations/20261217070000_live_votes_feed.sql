-- MDG (Movement for Democracy and Growth, cert 072): owner-supplied logo, map colour from it.
update kiti_private.political_parties set map_colour = '#2e7d32', logo_asset = '/media/parties/072.webp' where certificate_number = '072';

-- Live votes: the latest Vote in / Vote out ballots, anonymous (aspirant, race, county if given, time).
-- Filter by a race (seat + area) or leave both empty for all of Kenya. Hidden while publication is paused.
create or replace function public.kiti_recent_votes(p_seat text default null, p_area text default null, p_limit integer default 12)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare lim integer := least(greatest(coalesce(p_limit, 12), 1), 30);
begin
  if coalesce((kiti_private.setting('results_publication_paused')->>'paused')::boolean, false) then
    return jsonb_build_object('paused', true, 'in', '[]'::jsonb, 'out', '[]'::jsonb);
  end if;
  return (
    with b as (
      select b.choice, b.cast_at, b.county_code, a.display_name, a.party, a.photo_asset_id, a.party_certificate, c.seat, c.area_code
      from kiti_private.ballots b
      join kiti_private.rounds r on r.id = b.round_id
      join kiti_private.contests c on c.id = r.contest_id
      join kiti_private.aspirants a on a.id = b.aspirant_id
      where b.cast_at > now() - interval '2 days'
        and (p_seat is null or c.seat = p_seat)
        and (p_area is null or c.area_code = p_area or (c.seat = 'president' and b.county_code = p_area))),
    j as (
      select bb.choice, bb.cast_at, jsonb_build_object('choice', bb.choice, 'at', bb.cast_at, 'name', bb.display_name, 'party', bb.party, 'seat', bb.seat,
        'area', (select ea.name from kiti_private.electoral_areas ea where ea.code = bb.area_code),
        'county', (select ec.name from kiti_private.electoral_areas ec where ec.code = bb.county_code),
        'colour', coalesce((select p.map_colour from kiti_private.political_parties p where p.certificate_number = bb.party_certificate), '#8d84a0'),
        'logo', (select p.logo_asset from kiti_private.political_parties p where p.certificate_number = bb.party_certificate),
        'photo', (select m.public_url from kiti_private.media_assets m where m.id = bb.photo_asset_id and m.permission_status = 'permitted')) v
      from b bb)
    select jsonb_build_object(
      'in', coalesce((select jsonb_agg(v order by cast_at desc) from (select * from j where choice = 'in' order by cast_at desc limit lim) x), '[]'::jsonb),
      'out', coalesce((select jsonb_agg(v order by cast_at desc) from (select * from j where choice = 'out' order by cast_at desc limit lim) x), '[]'::jsonb),
      'today_in', (select count(*) from b where choice = 'in' and cast_at > date_trunc('day', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi'),
      'today_out', (select count(*) from b where choice = 'out' and cast_at > date_trunc('day', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi')));
end $$;
revoke execute on function public.kiti_recent_votes(text, text, integer) from public;
grant execute on function public.kiti_recent_votes(text, text, integer) to anon, authenticated;
create index if not exists ballots_cast_at_idx on kiti_private.ballots(cast_at desc);
