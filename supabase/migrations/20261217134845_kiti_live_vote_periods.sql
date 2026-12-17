CREATE OR REPLACE FUNCTION public.kiti_live_window(p_period text, p_seat text DEFAULT NULL::text, p_area text DEFAULT NULL::text, p_limit integer DEFAULT 12)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      where b.cast_at > now() - (case p_period when '5m' then interval '5 minutes'
        when '30m' then interval '30 minutes'
        when '1h' then interval '1 hour'
        when '1d' then interval '1 day'
        when '3d' then interval '3 days'
        when '7d' then interval '7 days'
        when '1mo' then interval '1 month'
        when '3mo' then interval '3 months'
        when '1y' then interval '1 year' else interval '1 day' end)
        and (p_seat is null or c.seat = p_seat)
        and (p_area is null or c.area_code = p_area or (c.seat = 'president' and b.county_code = p_area))),
    j as (
      select bb.choice, bb.cast_at, jsonb_build_object('choice', bb.choice, 'at', bb.cast_at, 'name', bb.display_name, 'party', bb.party, 'seat', bb.seat,
        'area', (select ea.name from kiti_private.electoral_areas ea where ea.code = bb.area_code),
        'county', (select ec.name from kiti_private.electoral_areas ec where ec.code = bb.county_code),
        'colour', coalesce((select p.map_colour from kiti_private.political_parties p where p.certificate_number = bb.party_certificate), '#8d84a0'),
        'logo', (select p.logo_asset from kiti_private.political_parties p where p.certificate_number = bb.party_certificate),
        'photo', (select m.public_url from kiti_private.media_assets m where m.id = bb.photo_asset_id and m.permission_status = 'permitted')) v
      from ( (select * from b where choice='in' order by cast_at desc limit lim)
        union all (select * from b where choice='out' order by cast_at desc limit lim) ) bb)
    select jsonb_build_object(
      'in', coalesce((select jsonb_agg(v order by cast_at desc) from (select * from j where choice = 'in' order by cast_at desc limit lim) x), '[]'::jsonb),
      'out', coalesce((select jsonb_agg(v order by cast_at desc) from (select * from j where choice = 'out' order by cast_at desc limit lim) x), '[]'::jsonb),
      'total_in', (select count(*) from b where choice = 'in'),
      'total_out', (select count(*) from b where choice = 'out')));
end $function$;
revoke all on function public.kiti_live_window(text,text,text,integer) from public;
grant execute on function public.kiti_live_window(text,text,text,integer) to anon, authenticated, service_role;
