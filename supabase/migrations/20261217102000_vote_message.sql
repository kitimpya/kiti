-- Message matches three rounds a day.
create or replace function public.kiti_cast_vote(p_round uuid, p_aspirant uuid, p_choice text, p_county text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare r kiti_private.rounds; c kiti_private.contests; net jsonb := kiti_private.request_net(); vh text; cty text;
begin
  if not coalesce(kiti_private.setting('public_voting_enabled')::boolean, false) then raise exception 'Voting is paused right now.'; end if;
  if net->>'country' is distinct from 'KE' then raise exception 'Voting on KITI is open to people in Kenya only.'; end if;
  if p_choice not in ('in', 'out') then raise exception 'Invalid choice'; end if;
  select * into r from kiti_private.rounds where id = p_round;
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
    raise exception 'You have already voted in this race this round. The next round opens at 7 AM, 1 PM or 8 PM.';
  end;
  return jsonb_build_object('ok', true, 'choice', p_choice, 'aspirant_id', p_aspirant,
    'live', case when coalesce((kiti_private.setting('results_publication_paused')->>'paused')::boolean, false) then null else kiti_private.live_tally(p_round) end);
end $$;
