-- Public index of published results across contests (respects the publication pause).
create or replace function public.kiti_results_index() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when coalesce((kiti_private.setting('results_publication_paused')->>'paused')::boolean, false)
    then jsonb_build_object('paused', true, 'reason', kiti_private.setting('results_publication_paused')->>'reason', 'contests', '[]'::jsonb)
    else jsonb_build_object('paused', false, 'contests', coalesce((
      select jsonb_agg(jsonb_build_object('seat', c.seat, 'area_code', c.area_code, 'area', c.area_name, 'season', c.season,
        'rounds', (select jsonb_agg(jsonb_build_object('number', r.number, 'published_at', r.published_at, 'total_ballots', r.total_ballots, 'outcome', r.outcome,
            'results', (select jsonb_agg(jsonb_build_object('name', a.display_name, 'party', a.party, 'votes_in', rs.votes_in, 'votes_out', rs.votes_out, 'eliminated', rs.eliminated) order by rs.votes_in desc)
                        from kiti_private.results rs join kiti_private.aspirants a on a.id = rs.aspirant_id where rs.round_id = r.id)) order by r.number desc)
          from kiti_private.rounds r where r.contest_id = c.id and r.status = 'published')) order by c.seat, c.area_name)
      from kiti_private.contests c where exists (select 1 from kiti_private.rounds r where r.contest_id = c.id and r.status = 'published')), '[]'::jsonb))
  end
$$;
revoke execute on function public.kiti_results_index() from public, anon, authenticated;
grant execute on function public.kiti_results_index() to anon, authenticated;
