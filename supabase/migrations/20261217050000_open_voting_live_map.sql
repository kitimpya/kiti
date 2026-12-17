-- Open, anonymous, Kenya-only voting with live tallies and a party-coloured results map (owner instruction, 17 Dec 2026).
-- 1. Party map colours (derived from each party's logo; UDA and ODM set to their campaign colours).
alter table kiti_private.political_parties add column if not exists map_colour text check (map_colour ~ '^#[0-9a-f]{6}$');
update kiti_private.political_parties p set map_colour = v.c from (values
  ('001','#b159cf'),
  ('002','#4fb6d8'),
  ('003','#e24646'),
  ('005','#2a4598'),
  ('007','#de854a'),
  ('008','#fcb424'),
  ('009','#e2c846'),
  ('010','#cd6b53'),
  ('011','#fce22c'),
  ('0111','#246ce4'),
  ('0112','#3685ba'),
  ('012','#0e0eb4'),
  ('013','#9ccc3c'),
  ('014','#7c53cd'),
  ('015','#f2c200'),
  ('017','#fcc82c'),
  ('019','#cf9459'),
  ('021','#ff7b1c'),
  ('022','#0cb63d'),
  ('025','#fcfc0c'),
  ('027','#e42424'),
  ('028','#54fc0c'),
  ('029','#0c85b6'),
  ('031','#cf5959'),
  ('032','#fc0c0c'),
  ('033','#e40c24'),
  ('034','#a78a31'),
  ('036','#cfcf59'),
  ('037','#1879aa'),
  ('038','#e24646'),
  ('039','#cf9459'),
  ('040','#e4243c'),
  ('041','#b43c24'),
  ('044','#962c2c'),
  ('045','#cfcf59'),
  ('046','#2c964f'),
  ('047','#36ba50'),
  ('048','#0c0ccc'),
  ('049','#fbc02c'),
  ('050','#baa036'),
  ('051','#85fb2c'),
  ('052','#e42424'),
  ('054','#e2e246'),
  ('055','#b42a0e'),
  ('056','#964f2c'),
  ('058','#c88440'),
  ('059','#e43c3c'),
  ('060','#2c2c96'),
  ('061','#0e0eb4'),
  ('062','#94cf59'),
  ('063','#0eb461'),
  ('064','#cc6c3c'),
  ('065','#cfcf59'),
  ('066','#2484b4'),
  ('067','#96962c'),
  ('068','#fce40c'),
  ('069','#59cfcf'),
  ('070','#2a9861'),
  ('071','#0eb461'),
  ('072','#20a261'),
  ('073','#59cfcf'),
  ('074','#fccc0c'),
  ('075','#59cfcf'),
  ('076','#cfcf59'),
  ('077','#732c96'),
  ('078','#cf9459'),
  ('079','#36ba36'),
  ('080','#2a9861'),
  ('081','#0eb40e'),
  ('082','#e4b43c'),
  ('083','#2c964f'),
  ('084','#cc3c54'),
  ('085','#2c2c96'),
  ('086','#e42424'),
  ('087','#314ea7'),
  ('088','#1071b2'),
  ('089','#59b1cf'),
  ('090','#ae3a13'),
  ('091','#0c3ccc'),
  ('092','#962c2c'),
  ('093','#cf5994'),
  ('094','#2c2c96'),
  ('095','#cc2424'),
  ('096','#0cb4e4'),
  ('097','#2424b4'),
  ('098','#2c9673'),
  ('099','#b42424'),
  ('101','#1313ae'),
  ('102','#46c8e2'),
  ('103','#18aa79'),
  ('104','#57a8d1'),
  ('105','#1030b2'),
  ('106','#2c2c96'),
  ('107','#b21010'),
  ('109','#e48424'),
  ('KITI-LMM','#0c54e4'),
  ('KITI-TMP','#1051b2')
) v(cert, c) where p.certificate_number = v.cert;

-- 2. Ballots no longer need an account. One ballot per network (IP) address per round, Kenyan addresses only.
--    The address is never stored: only a salted hash scoped to the round.
alter table kiti_private.ballots drop constraint if exists ballots_pkey;
alter table kiti_private.ballots add column if not exists id bigint generated always as identity;
alter table kiti_private.ballots add primary key (id);
alter table kiti_private.ballots alter column voter_id drop not null;
alter table kiti_private.ballots add column if not exists voter_hash text;
alter table kiti_private.ballots add column if not exists county_code text;
create unique index if not exists ballots_round_voter_uq on kiti_private.ballots(round_id, voter_id) where voter_id is not null;
create unique index if not exists ballots_round_hash_uq on kiti_private.ballots(round_id, voter_hash) where voter_hash is not null;
create index if not exists ballots_round_county_idx on kiti_private.ballots(round_id, county_code);
alter table kiti_private.ballots drop constraint if exists ballots_identity;
alter table kiti_private.ballots add constraint ballots_identity check (voter_id is not null or voter_hash is not null);

create or replace function kiti_private.request_net() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare h jsonb;
begin
  begin h := current_setting('request.headers', true)::jsonb; exception when others then h := null; end;
  return jsonb_build_object(
    'country', upper(coalesce(h->>'cf-ipcountry', '')),
    'ip', nullif(trim(coalesce(h->>'cf-connecting-ip', split_part(h->>'x-forwarded-for', ',', 1), '')), ''));
end $$;
revoke execute on function kiti_private.request_net() from public, anon, authenticated;

create or replace function kiti_private.voter_hash(p_round uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when kiti_private.request_net()->>'ip' is null then null else
    encode(extensions.digest((kiti_private.request_net()->>'ip') || p_round::text ||
      (select value from kiti_private.secrets where name = 'ip_salt'), 'sha256'), 'hex') end
$$;
revoke execute on function kiti_private.voter_hash(uuid) from public, anon, authenticated;

-- Live tally for a round: Vote in share (sums to 100) decides the leader; net Vote out decides the daily elimination.
create or replace function kiti_private.live_tally(p_round uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with t as (
    select e.aspirant_id, a.display_name, a.party, a.party_certificate,
      (select map_colour from kiti_private.political_parties p where p.certificate_number = a.party_certificate) colour,
      (select logo_asset from kiti_private.political_parties p where p.certificate_number = a.party_certificate) logo,
      count(b.id) filter (where b.choice = 'in') v_in, count(b.id) filter (where b.choice = 'out') v_out
    from kiti_private.round_entries e
    join kiti_private.aspirants a on a.id = e.aspirant_id and a.approval = 'approved' and a.eliminated_in_round is null
    left join kiti_private.ballots b on b.round_id = e.round_id and b.aspirant_id = e.aspirant_id
    where e.round_id = p_round group by 1, 2, 3, 4),
  s as (select coalesce(sum(v_in), 0) tin, coalesce(sum(v_in + v_out), 0) tall from t)
  select jsonb_build_object('round_id', p_round, 'total', s.tall, 'total_in', s.tin,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('aspirant_id', aspirant_id, 'name', display_name, 'party', party,
        'colour', coalesce(colour, '#8d84a0'), 'logo', logo, 'in', v_in, 'out', v_out,
        'pct', case when s.tin > 0 then round(v_in * 100.0 / s.tin, 1) else 0 end) order by v_in desc, v_out asc) from t), '[]'::jsonb),
    'leader', (select aspirant_id from t where s.tin > 0 and v_in = (select max(v_in) from t)
               and (select count(*) from t t2 where t2.v_in = t.v_in) = 1))
  from s
$$;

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
    raise exception 'You have already voted in this race today. A new round opens after 8 PM.';
  end;
  return jsonb_build_object('ok', true, 'choice', p_choice, 'aspirant_id', p_aspirant,
    'live', case when coalesce((kiti_private.setting('results_publication_paused')->>'paused')::boolean, false) then null else kiti_private.live_tally(p_round) end);
end $$;
revoke execute on function public.kiti_cast_vote(uuid, uuid, text, text) from public;
grant execute on function public.kiti_cast_vote(uuid, uuid, text, text) to anon, authenticated;

create or replace function public.kiti_my_vote(p_round uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('aspirant_id', aspirant_id, 'choice', choice)
  from kiti_private.ballots where round_id = p_round and voter_hash = kiti_private.voter_hash(p_round) limit 1
$$;
revoke execute on function public.kiti_my_vote(uuid) from public;
grant execute on function public.kiti_my_vote(uuid) to anon, authenticated;

-- The account-based ballot function is retired.
revoke execute on function public.kiti_cast_ballot(uuid, uuid, text) from authenticated;

-- 3. Contest view with live tally; aspirants carry their party colour.
create or replace function kiti_private.aspirant_json(a kiti_private.aspirants) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'name', a.display_name, 'slug', a.slug, 'party', a.party,
    'party_certificate', a.party_certificate,
    'party_logo', (select logo_asset from kiti_private.political_parties where certificate_number = a.party_certificate),
    'party_colour', coalesce((select map_colour from kiti_private.political_parties where certificate_number = a.party_certificate), '#8d84a0'),
    'manifesto', a.manifesto, 'bio', a.bio, 'verification', a.verification,
    'eliminated_in_round', a.eliminated_in_round,
    'leader_slug', (select slug from kiti_private.leader_directory l where l.source_row = a.leader_source_row and l.is_public),
    'photo', (select public_url from kiti_private.media_assets m where m.id = a.photo_asset_id and m.permission_status = 'permitted'))
$$;

create or replace function public.kiti_contest(p_seat text, p_area text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c kiti_private.contests; r kiti_private.rounds; paused boolean;
begin
  select * into c from kiti_private.contests where seat = p_seat and area_code = p_area and status <> 'draft' order by created_at desc limit 1;
  if c.id is null then
    return jsonb_build_object('contest', null, 'voting_enabled', coalesce(kiti_private.setting('public_voting_enabled')::boolean, false));
  end if;
  paused := coalesce((kiti_private.setting('results_publication_paused')->>'paused')::boolean, false);
  select * into r from kiti_private.rounds where contest_id = c.id and status in ('open', 'closed') order by number desc limit 1;
  return jsonb_build_object(
    'voting_enabled', coalesce(kiti_private.setting('public_voting_enabled')::boolean, false),
    'results_paused', paused,
    'contest', jsonb_build_object('id', c.id, 'seat', c.seat, 'area_code', c.area_code, 'season', c.season,
                'status', c.status, 'min_ballots_to_eliminate', c.min_ballots_to_eliminate),
    'current_round', case when r.id is null then null else jsonb_build_object('id', r.id, 'number', r.number,
                'status', r.status, 'opens_at', r.opens_at, 'closes_at', r.closes_at,
                'is_open', r.status = 'open' and now() between r.opens_at and r.closes_at) end,
    'live', case when r.id is null or paused then null else kiti_private.live_tally(r.id) end,
    'entries', coalesce((select jsonb_agg(kiti_private.aspirant_json(a) order by a.display_name)
                from kiti_private.aspirants a where a.contest_id = c.id and a.approval = 'approved' and a.eliminated_in_round is null), '[]'::jsonb),
    'eliminated', coalesce((select jsonb_agg(kiti_private.aspirant_json(a) order by a.eliminated_in_round)
                from kiti_private.aspirants a where a.contest_id = c.id and a.approval = 'approved' and a.eliminated_in_round is not null), '[]'::jsonb),
    'published_rounds', case when paused then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('number', pr.number, 'published_at', pr.published_at,
               'total_ballots', pr.total_ballots, 'outcome', pr.outcome,
               'results', (select jsonb_agg(jsonb_build_object('aspirant_id', rs.aspirant_id,
                              'name', a.display_name, 'party', a.party,
                              'party_logo', (select logo_asset from kiti_private.political_parties where certificate_number = a.party_certificate),
                              'votes_in', rs.votes_in, 'votes_out', rs.votes_out, 'eliminated', rs.eliminated)
                            order by rs.votes_in desc)
                           from kiti_private.results rs join kiti_private.aspirants a on a.id = rs.aspirant_id
                           where rs.round_id = pr.id)) order by pr.number desc)
      from kiti_private.rounds pr where pr.contest_id = c.id and pr.status = 'published'), '[]'::jsonb) end);
end $$;

-- 4. Results map: the leading aspirant's party colour for every area of a seat.
--    President: by the county voters chose when voting. Other seats: by each area's own contest.
create or replace function public.kiti_live_map(p_seat text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare res jsonb := '{}'::jsonb; rid uuid; nat jsonb;
begin
  if coalesce((kiti_private.setting('results_publication_paused')->>'paused')::boolean, false) then
    return jsonb_build_object('paused', true, 'areas', '{}'::jsonb);
  end if;
  if p_seat = 'president' then
    select r.id into rid from kiti_private.rounds r join kiti_private.contests c on c.id = r.contest_id
      where c.seat = 'president' and c.area_code = 'KE' and r.status = 'open' order by r.number desc limit 1;
    if rid is null then return jsonb_build_object('areas', '{}'::jsonb); end if;
    nat := kiti_private.live_tally(rid);
    select coalesce(jsonb_object_agg(county_code, jsonb_build_object('total', total, 'name', name, 'party', party, 'colour', colour, 'logo', logo, 'pct', pct)), '{}'::jsonb)
    into res from (
      select distinct on (b.county_code) b.county_code, a.display_name name, a.party,
        coalesce(p.map_colour, '#8d84a0') colour, p.logo_asset logo,
        sum(count(*) filter (where b.choice = 'in')) over (partition by b.county_code) as total,
        round(count(*) filter (where b.choice = 'in') * 100.0 / nullif(sum(count(*) filter (where b.choice = 'in')) over (partition by b.county_code), 0), 1) pct
      from kiti_private.ballots b join kiti_private.aspirants a on a.id = b.aspirant_id
      left join kiti_private.political_parties p on p.certificate_number = a.party_certificate
      where b.round_id = rid and b.county_code is not null
      group by b.county_code, a.id, a.display_name, a.party, p.map_colour, p.logo_asset
      having count(*) filter (where b.choice = 'in') > 0
      order by b.county_code, count(*) filter (where b.choice = 'in') desc) x;
    return jsonb_build_object('areas', res, 'national', nat);
  end if;
  select coalesce(jsonb_object_agg(c.area_code, jsonb_build_object('total', (tt.t->>'total_in')::int, 'name', l.lr->>'name', 'party', l.lr->>'party',
           'colour', l.lr->>'colour', 'logo', l.lr->>'logo', 'pct', (l.lr->>'pct')::numeric)), '{}'::jsonb)
  into res
  from kiti_private.contests c
  join lateral (select id from kiti_private.rounds r where r.contest_id = c.id and r.status = 'open' order by number desc limit 1) r on true
  cross join lateral (select kiti_private.live_tally(r.id) t) tt
  cross join lateral (select x lr from jsonb_array_elements(tt.t->'rows') x where x->>'aspirant_id' = tt.t->>'leader') l
  where c.seat = p_seat and c.status = 'active';
  return jsonb_build_object('areas', res);
end $$;
revoke execute on function public.kiti_live_map(text) from public;
grant execute on function public.kiti_live_map(text) to anon, authenticated;
