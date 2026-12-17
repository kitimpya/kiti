-- Keep all prior votes. Protect both rules against concurrent submissions.
create unique index ballots_round_hash_candidate_uq
  on kiti_private.ballots(round_id, voter_hash, aspirant_id) where voter_hash is not null;
create unique index ballots_round_hash_in_uq
  on kiti_private.ballots(round_id, voter_hash) where voter_hash is not null and choice = 'in';
drop index kiti_private.ballots_round_hash_uq;

CREATE OR REPLACE FUNCTION public.kiti_cast_vote(p_round uuid, p_aspirant uuid, p_choice text, p_county text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r kiti_private.rounds; c kiti_private.contests; net jsonb := kiti_private.request_net(); vh text; cty text;
begin
  if not coalesce(kiti_private.setting('public_voting_enabled')::boolean, false) then raise exception 'Voting is paused right now.'; end if;
  if net->>'country' is distinct from 'KE' then raise exception 'Voting on KITI is open to people in Kenya only.'; end if;
  if p_choice not in ('in', 'out') then raise exception 'Invalid choice'; end if;
  select * into r from kiti_private.rounds where id = p_round for share;
  if r.id is null or r.status <> 'open' or now() < r.opens_at or now() >= r.closes_at then raise exception 'This round is closed. A new round opens shortly.'; end if;
  select * into c from kiti_private.contests where id = r.contest_id;
  if c.status <> 'active' then raise exception 'This contest is not active'; end if;
  if not exists (select 1 from kiti_private.round_entries e join kiti_private.aspirants a on a.id = e.aspirant_id
                 where e.round_id = p_round and e.aspirant_id = p_aspirant and a.approval = 'approved' and a.eliminated_in_round is null) then
    raise exception 'This aspirant is not in this round';
  end if;
  vh := kiti_private.voter_hash(p_round);
  if vh is null then raise exception 'We could not check your connection. Please try again.'; end if;
  if c.seat = 'president' and p_county ~ '^[0-9]{3}$' and exists (select 1 from kiti_private.electoral_areas where code = p_county and level = 'county') then
    cty := p_county;
  elsif c.seat <> 'president' then
    cty := (select case when c.area_code ~ '^[0-9]{3}$' then c.area_code end);
  end if;
  begin
    insert into kiti_private.ballots(round_id, voter_id, voter_hash, aspirant_id, choice, county_code)
    values (p_round, null, vh, p_aspirant, p_choice, cty);
  exception when unique_violation then
    if exists (select 1 from kiti_private.ballots b where b.round_id = p_round
               and b.voter_hash = vh and b.aspirant_id = p_aspirant) then
      raise exception 'You already voted on this candidate this round.';
    end if;
    raise exception 'You can vote in only one candidate per race each round.';
  end;
  return jsonb_build_object('ok', true, 'choice', p_choice, 'aspirant_id', p_aspirant,
    'live', case when coalesce((kiti_private.setting('results_publication_paused')->>'paused')::boolean, false) then null else kiti_private.live_tally(p_round) end);
end $function$;

CREATE OR REPLACE FUNCTION public.kiti_my_vote(p_round uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  -- Preserve the single choice fields for older clients.
  select (votes -> 0) || jsonb_build_object('votes', votes)
  from (
    select jsonb_agg(jsonb_build_object('aspirant_id', aspirant_id, 'choice', choice)
                     order by choice, cast_at, id) as votes
    from kiti_private.ballots
    where round_id = p_round and voter_hash = (select kiti_private.voter_hash(p_round))
  ) choices
$function$;
