-- Seed electoral areas: 1 country, 47 counties, 290 constituencies, 1,450 wards.
-- Source: official IEBC numbering as published in DebunkTech/kenya-map data/codes.json,
-- which that project cross-checked against IEBC's 2022 'Registered Voters per County
-- Assembly Ward' publication.
-- Clean-up: 'Elegeyo' corrected to 'Elgeyo'; first letter after '/' capitalised; '\' -> '/'.
-- Duplicate ward names get the constituency slug appended (e.g. biashara-naivasha).
-- Constituency codes are stored with prefix C and ward codes with prefix W so the code
-- spaces cannot collide. Every row stays verified=false until an administrator checks it
-- against an IEBC record. The http extension is enabled only for this import and dropped after.

create extension if not exists http with schema extensions;

create or replace function kiti_private.slugify(t text) returns text language sql immutable set search_path='' as $f$
  select trim(both '-' from regexp_replace(lower(replace(replace(t,'''',''),'’','')),'[^a-z0-9]+','-','g'))
$f$;
revoke execute on function kiti_private.slugify(text) from public, anon, authenticated;

create or replace function kiti_private.clean_area_name(t text) returns text language sql immutable set search_path='' as $f$
  select array_to_string(array(
    select coalesce(substring(p from '^\s*'),'') || upper(substr(ltrim(p),1,1)) || substr(ltrim(p),2)
    from unnest(string_to_array(replace(replace(t,'Elegeyo','Elgeyo'),'\','/'),'/')) with ordinality as u(p,i) order by i
  ),'/')
$f$;
revoke execute on function kiti_private.clean_area_name(text) from public, anon, authenticated;

do $$
declare
  src jsonb;
  resp record;
begin
  select * into resp from extensions.http_get(
    'https://raw.githubusercontent.com/DebunkTech/kenya-map/main/data/codes.json');
  if resp.status <> 200 then raise exception 'codes.json download failed: %', resp.status; end if;
  src := resp.content::jsonb;
  if jsonb_array_length(src) <> 1787 then raise exception 'unexpected row count %', jsonb_array_length(src); end if;

  with raw as (
    select e->>'level' lvl, e->>'code' c, kiti_private.clean_area_name(e->>'name') name,
           e->>'county_code' cc, e->>'constituency_code' k,
           coalesce(array(select jsonb_array_elements_text(e->'alt_names')), '{}') alts
    from jsonb_array_elements(src) e
  ), typed as (
    select case lvl when 'county' then c when 'constituency' then 'C'||c else 'W'||c end code,
           lvl, name,
           case when lvl='county' then c else cc end county_code,
           case when lvl='ward' then 'C'||k end constituency_code,
           case lvl when 'county' then 'KE' when 'constituency' then cc else 'C'||k end parent,
           alts
    from raw
  ), slugged as (
    select t.*, kiti_private.slugify(t.name) s,
           count(*) over (partition by t.lvl, kiti_private.slugify(t.name)) n
    from typed t
  )
  insert into kiti_private.electoral_areas(code, level, name, slug, county_code, constituency_code, parent_code, alt_names, verification_source)
  select 'KE','country','Kenya','kenya',null,null,null,'{}','Constitution of Kenya 2010, First Schedule (47 counties)'
  union all
  select s.code, s.lvl, s.name,
         case when s.n > 1 then s.s || '-' || kiti_private.slugify(k.name) else s.s end,
         s.county_code, s.constituency_code, s.parent, s.alts,
         'DebunkTech/kenya-map codes.json (IEBC numbering); not yet verified by KITI'
  from slugged s left join typed k on k.code = s.constituency_code
  on conflict (code) do nothing;
end $$;

drop extension if exists http;
