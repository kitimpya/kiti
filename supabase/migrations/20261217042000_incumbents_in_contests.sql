-- Owner instruction (17 Dec 2026): current officeholders can be voted in or out in their own seat's contest.
-- Each current President, Governor, elected Senator, Woman Representative and elected MP is added as an
-- "incumbent" aspirant (one per seat; where the leaders file has more than one record for a seat, the record
-- without review notes is used). MCAs are not in the data yet. Rounds open through run_rounds().

alter table kiti_private.aspirants drop constraint if exists aspirants_verification_check;
alter table kiti_private.aspirants add constraint aspirants_verification_check
  check (verification in ('self_registered', 'verified', 'owner_listed', 'incumbent'));

do $$
declare
  owner uuid := 'f21715e0-f218-44fa-8770-0ca810f19376';
  v_season text := coalesce(kiti_private.setting('season') #>> '{}', '2026-27');
  r record; c_id uuid; n integer := 0;
begin
  for r in
    select distinct on (seat, area_code) * from (
      select l.*, case l.office when 'mp' then 'mp' else l.office end as seat,
             case when l.office = 'president' then 'KE' when l.office = 'mp' then l.constituency_code else l.county_code end as area_code
      from kiti_private.leader_directory l
      where l.is_public and l.record_class = 'current_officeholder'
        and l.office in ('president', 'governor', 'senator', 'woman_rep', 'mp')
    ) x
    where area_code is not null
    order by seat, area_code, (review_notes is null) desc, (photo_asset_id is not null) desc, source_row
  loop
    select id into c_id from kiti_private.contests where seat = r.seat and area_code = r.area_code and season = v_season;
    if c_id is null then
      insert into kiti_private.contests(seat, area_code, area_name, season, status)
      values (r.seat, r.area_code, (select name from kiti_private.electoral_areas where code = r.area_code), v_season, 'active')
      returning id into c_id;
    else
      update kiti_private.contests set status = 'active' where id = c_id and status in ('draft', 'registration');
    end if;
    if exists (select 1 from kiti_private.aspirants where contest_id = c_id and leader_source_row = r.source_row) then continue; end if;
    if (select count(*) from kiti_private.aspirants where contest_id = c_id and approval = 'approved' and eliminated_in_round is null) >= 5 then continue; end if;
    insert into kiti_private.aspirants(contest_id, owner_id, listed_by, display_name, party, party_certificate, bio,
        approval, verification, slug, photo_asset_id, leader_source_row, reviewed_by, reviewed_at)
    values (c_id, null, owner, r.display_name,
        coalesce((select abbreviation from kiti_private.political_parties where certificate_number = r.party_certificate), nullif(r.party_label, ''), 'Independent'),
        r.party_certificate, null, 'approved', 'incumbent',
        kiti_private.slugify(r.display_name) || '-' || replace(r.seat, '_', '-') || '-' || lower(r.area_code),
        r.photo_asset_id, r.source_row, owner, now());
    n := n + 1;
  end loop;
  insert into kiti_private.audit_events(action, actor_id, target, details)
  values ('aspirants.incumbents_listed', owner, 'all', jsonb_build_object('count', n, 'reason', 'owner instruction'));
end $$;

select kiti_private.run_rounds();
