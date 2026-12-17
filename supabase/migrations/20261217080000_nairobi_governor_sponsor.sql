-- Owner instructions, 17 Dec 2026.
-- 1. Babu Owino: current MP for Embakasi East (ODM), per parliament.go.ke. His record was unclassified.
update kiti_private.leader_directory
set display_name = 'Babu Owino', slug = 'babu-owino', office = 'mp', record_class = 'current_officeholder', is_public = true,
    county_code = '047', constituency_code = 'C285', party_certificate = '021', party_label = 'ODM', title = 'Member of Parliament'
where source_row = 533 and record_class = 'unclassified';

-- He is also the incumbent in the Embakasi East MP race (that race had no incumbent).
do $$
declare owner uuid := 'f21715e0-f218-44fa-8770-0ca810f19376'; l kiti_private.leader_directory; c_id uuid;
begin
  select * into l from kiti_private.leader_directory where source_row = 533;
  select id into c_id from kiti_private.contests where seat = 'mp' and area_code = 'C285';
  if c_id is null then
    insert into kiti_private.contests(seat, area_code, area_name, season, status) values ('mp', 'C285', 'Embakasi East', '2026-27', 'active') returning id into c_id;
  end if;
  if not exists (select 1 from kiti_private.aspirants where contest_id = c_id and leader_source_row = 533) then
    insert into kiti_private.aspirants(contest_id, listed_by, display_name, party, party_certificate, approval, verification, slug, photo_asset_id, leader_source_row, reviewed_by, reviewed_at)
    values (c_id, owner, 'Babu Owino', 'ODM', '021', 'approved', 'incumbent', 'babu-owino-mp-c285', l.photo_asset_id, 533, owner, now());
  end if;
end $$;

-- 2. Nairobi Governor race: Babu Owino (ODM), James Gakuya (UDA), Ronald Karauri (Independent), listed by KITI.
select kiti_private.list_aspirant('governor', '047', 'Babu Owino', '021', 'babu-owino', null, 'f21715e0-f218-44fa-8770-0ca810f19376');
select kiti_private.list_aspirant('governor', '047', 'James Gakuya', '015', 'james-mwangi-gakuya', null, 'f21715e0-f218-44fa-8770-0ca810f19376');
select kiti_private.list_aspirant('governor', '047', 'Ronald Karauri', null, 'ronald-kamwiko-karauri', null, 'f21715e0-f218-44fa-8770-0ca810f19376');

-- 3. Site-wide top bar and sponsor banner, set from admin (empty = hidden).
insert into kiti_private.site_settings(key, value, is_public) values
  ('top_bar', '{"enabled": false, "label": "", "text": "", "copy": "", "link": "", "link_label": ""}'::jsonb, true),
  ('sponsor', '{"enabled": false, "image": "", "link": "", "alt": "Sponsor"}'::jsonb, true)
on conflict (key) do nothing;

select kiti_private.run_rounds();
