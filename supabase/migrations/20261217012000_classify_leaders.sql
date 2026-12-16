-- Classify the 584 leader source records and link them to electoral areas and parties.
-- Nothing is deleted. Original columns (full_name, title, party, constituency, county,
-- organization, review_status) are left untouched; derived values go in new columns.
-- No record is described as a 2027 candidate. Only elected political offices are made public.

create or replace function kiti_private.norm_area(t text) returns text language sql immutable set search_path='' as $f$
  select kiti_private.slugify(
    regexp_replace(
      regexp_replace(
        replace(replace(replace(coalesce(t,''),'–','-'),'Muranga','Murang''a'),'Elgeyo Marakwet','Elgeyo-Marakwet'),
        '\s*(County Woman Representative|Woman Representative|Constituency|City County|County)\s*$','','i'),
      '^Tharaka Nithi$','Tharaka-Nithi','i'))
$f$;
revoke execute on function kiti_private.norm_area(text) from public, anon, authenticated;

-- 1. Display name: strip the title prefix that the source glued onto the name.
update kiti_private.leader_directory
set display_name = case
      when title is not null and full_name like title || ' %' then btrim(substr(full_name, length(title) + 2))
      else btrim(regexp_replace(full_name, '^(Lt\. )+', ''))
    end
where display_name is null;

-- 2. Office from title/organisation.
update kiti_private.leader_directory set office = case
    when organization in ('Executive Office of the President','Office of the President') then 'president'
    when title = 'Deputy President' then 'deputy_president'
    when title ~ 'Vice President' and organization = 'Office of the Vice-President' then 'vice_president'
    when title = 'Prime Minister' then 'prime_minister'
    when title = 'Governor' then 'governor'
    when title ~ '^Deputy Governor' then 'deputy_governor'
    when title = 'Speaker' and organization = 'Senate' then 'speaker_senate'
    when title = 'Speaker' and organization = 'National Assembly' then 'speaker_national_assembly'
    when title = 'Deputy Speaker' and organization = 'Senate' then 'deputy_speaker_senate'
    when title = 'Deputy Speaker' and organization = 'National Assembly' then 'deputy_speaker_national_assembly'
    when title in ('Majority Leader') and organization = 'Senate' then 'senate_majority_leader'
    when title = 'Leader of the Minority Party' and organization = 'Senate' then 'senate_minority_leader'
    when title = 'Leader of the Majority Party' and organization = 'National Assembly' then 'na_majority_leader'
    when title = 'Leader of the Minority Party' and organization = 'National Assembly' then 'na_minority_leader'
    when title = 'Nominated Senator' or (title = 'Sen.' and constituency = 'Nominated') then 'nominated_senator'
    when title ~ '^Senator' or title = 'Sen.' then 'senator'
    when title = 'Nominated MP' or (title = 'Hon.' and constituency = 'Nominated') then 'nominated_mp'
    when title = 'County Women Representative' or constituency ~* 'Woman Representative' then 'woman_rep'
    when title ~ '^Member of Parliament' or (title = 'Hon.' and constituency is not null) then 'mp'
    when title in ('Cabinet Secretary','Attorney General of the Republic of Kenya','Secretary to the Cabinet') then 'cabinet'
    when title is null then null
    else 'other_official'
  end
where office is null;

-- 3. Areas.
update kiti_private.leader_directory l set county_code = a.code
from kiti_private.electoral_areas a
where a.level = 'county' and l.county_code is null
  and a.slug = kiti_private.norm_area(case when l.office = 'woman_rep' and l.constituency ~* 'Woman Representative' then l.constituency else l.county end);

update kiti_private.leader_directory l set constituency_code = a.code, county_code = coalesce(l.county_code, a.county_code)
from kiti_private.electoral_areas a
where a.level = 'constituency' and l.office = 'mp' and l.constituency_code is null
  and a.slug = kiti_private.norm_area(l.constituency);

-- 4. Parties via aliases, then exact abbreviation.
update kiti_private.leader_directory l
set party_certificate = pa.certificate_number, party_label = pa.display_label
from kiti_private.party_aliases pa
where l.party is not null and pa.alias = upper(btrim(l.party)) and l.party_label is null;

update kiti_private.leader_directory l
set party_certificate = p.certificate_number, party_label = p.abbreviation
from kiti_private.political_parties p
where l.party is not null and l.party_label is null
  and upper(replace(p.abbreviation,' ','')) = upper(replace(l.party,' ',''));

-- 5. Record class.
update kiti_private.leader_directory set record_class = case
    when office in ('vice_president','prime_minister') then 'former_officeholder'
    when office = 'president' and display_name <> 'William Samoei Ruto' then 'former_officeholder'
    when office = 'deputy_president' and display_name <> 'Abraham Kithure Kindiki' then 'former_officeholder'
    when county in ('Nyanza') then 'historical_record'
    when office in ('cabinet','other_official') then 'appointed_official'
    when office is null then 'unclassified'
    else 'current_officeholder'
  end
where record_class = 'unclassified';

-- Superseded records spotted in the source file (two holders of a single seat).
update kiti_private.leader_directory set record_class = 'former_officeholder',
  review_notes = 'Source lists two governors for this county; this record appears superseded. Verify before publishing.'
where office = 'governor' and display_name in ('Zachary Okoth Obado','Kivutha Kibwana');

-- 6. Public visibility: elected political offices only, current or clearly historical national office.
update kiti_private.leader_directory set is_public = (
  record_class in ('current_officeholder','former_officeholder','historical_record')
  and office in ('president','deputy_president','vice_president','prime_minister','governor','deputy_governor',
                 'senator','nominated_senator','woman_rep','mp','nominated_mp','speaker_senate',
                 'speaker_national_assembly','deputy_speaker_senate','deputy_speaker_national_assembly',
                 'senate_majority_leader','senate_minority_leader','na_majority_leader','na_minority_leader'));

-- 7. Slugs.
with s as (
  select source_row, kiti_private.slugify(display_name) base,
         row_number() over (partition by kiti_private.slugify(display_name) order by source_row) rn
  from kiti_private.leader_directory where is_public
)
update kiti_private.leader_directory l
set slug = case when s.rn = 1 then s.base else s.base || '-' || s.rn end
from s where s.source_row = l.source_row and l.slug is null;

-- 8. Conflict flags: more than one current holder recorded for a single-member seat.
with c as (
  select office, coalesce(constituency_code, county_code) area, array_agg(source_row) rows
  from kiti_private.leader_directory
  where record_class = 'current_officeholder' and office in ('governor','senator','woman_rep','mp')
  group by 1,2 having count(*) > 1
)
update kiti_private.leader_directory l
set review_notes = coalesce(l.review_notes || ' ', '') || 'Conflict: source has ' || cardinality(c.rows) || ' current records for this ' || c.office || ' seat (rows ' || array_to_string(c.rows, ', ') || ').'
from c where l.source_row = any(c.rows);

-- 9. 2023 National Assembly archive: link to areas, parties and leader records.
update kiti_private.parliament_members_archive m set county_code = a.code
from kiti_private.electoral_areas a
where m.seat_type = 'woman_rep' and a.level = 'county'
  and a.slug = kiti_private.norm_area(regexp_replace(m.constituency, '\s*\(CWR\)\s*$', ''));

update kiti_private.parliament_members_archive m set constituency_code = a.code, county_code = a.county_code
from kiti_private.electoral_areas a
where m.seat_type = 'mp' and a.level = 'constituency' and a.slug = kiti_private.norm_area(m.constituency);

update kiti_private.parliament_members_archive m
set party_certificate = pa.certificate_number
from kiti_private.party_aliases pa
where pa.alias = upper(btrim(m.party)) and pa.certificate_number is not null;

update kiti_private.parliament_members_archive m
set party_certificate = p.certificate_number
from kiti_private.political_parties p
where m.party_certificate is null and upper(replace(p.abbreviation,' ','')) = upper(replace(m.party,' ',''));

-- Link archive row to leader row when the seat matches and at least two name tokens match.
with tok as (
  select m.source_row mrow, l.source_row lrow,
    (select count(*) from unnest(regexp_split_to_array(lower(regexp_replace(m.full_name,'[^A-Za-z ]',' ','g')),'\s+')) t
      where length(t) > 2 and t = any(regexp_split_to_array(lower(regexp_replace(l.display_name,'[^A-Za-z ]',' ','g')),'\s+'))) hits
  from kiti_private.parliament_members_archive m
  join kiti_private.leader_directory l
    on (m.seat_type = 'mp' and l.office = 'mp' and l.constituency_code = m.constituency_code)
    or (m.seat_type = 'woman_rep' and l.office = 'woman_rep' and l.county_code = m.county_code)
), best as (
  select distinct on (mrow) mrow, lrow from tok where hits >= 2 order by mrow, hits desc
)
update kiti_private.parliament_members_archive m set leader_source_row = b.lrow
from best b where b.mrow = m.source_row and m.leader_source_row is null;
