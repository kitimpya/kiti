-- Senators who hold Senate leadership posts are also their county's elected senator (senate export, 17 Dec 2026):
-- Stewart Madzayo (Kilifi), Aaron Cheruiyot (Kericho), Kathuri Murungi (Meru). Record their counties and add them
-- to their county's Senator contest as incumbents. Julius Murgor's party (UDA) comes from the same export.
update kiti_private.leader_directory set county_code = '003' where source_row = 337 and county_code is null;
update kiti_private.leader_directory set county_code = '035' where source_row = 386 and county_code is null;
update kiti_private.leader_directory set county_code = '012' where source_row = 403 and county_code is null;
update kiti_private.leader_directory set party_certificate = '015', party_label = 'UDA' where source_row = 227 and party_certificate is null;

do $$
declare owner uuid := 'f21715e0-f218-44fa-8770-0ca810f19376'; v_season text := coalesce(kiti_private.setting('season') #>> '{}', '2026-27');
  r record; c_id uuid;
begin
  for r in select * from kiti_private.leader_directory where source_row in (337, 386, 403) loop
    select id into c_id from kiti_private.contests where seat = 'senator' and area_code = r.county_code and season = v_season;
    if c_id is null then
      insert into kiti_private.contests(seat, area_code, area_name, season, status)
      values ('senator', r.county_code, (select name from kiti_private.electoral_areas where code = r.county_code), v_season, 'active') returning id into c_id;
    end if;
    if not exists (select 1 from kiti_private.aspirants where contest_id = c_id and verification = 'incumbent') then
      insert into kiti_private.aspirants(contest_id, listed_by, display_name, party, party_certificate, approval, verification, slug,
        photo_asset_id, leader_source_row, reviewed_by, reviewed_at)
      values (c_id, owner, r.display_name, coalesce((select abbreviation from kiti_private.political_parties where certificate_number = r.party_certificate), r.party_label, 'Independent'),
        r.party_certificate, 'approved', 'incumbent', kiti_private.slugify(r.display_name) || '-senator-' || r.county_code, r.photo_asset_id, r.source_row, owner, now());
    end if;
  end loop;
end $$;
select kiti_private.run_rounds();
