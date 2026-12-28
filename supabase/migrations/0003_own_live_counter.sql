-- The live counter in Kiti's own footer. It gives totals only: no visitor, page or source. Anyone may call it, and only for the website with the key 'kitihome'.
create or replace function public.kiti_now() returns jsonb language sql stable security definer set search_path='' as $$
  with s as (select id from kiti.sites where key='kitihome'),
  p as (select distinct on (x.visitor_id) x.visitor_id, x.country, case when x.country='KE' then x.region else '' end region from kiti.sessions x join s on s.id=x.site_id where x.last_at>now()-interval '30 minutes' order by x.visitor_id, x.last_at desc)
  select jsonb_build_object('people',(select count(*) from p),
    'minutes',(select jsonb_agg(coalesce(c.n,0) order by m desc) from generate_series(0,29) m left join (select floor(extract(epoch from now()-e.at)/60)::int k, count(distinct e.visitor_id) n from kiti.events e join s on s.id=e.site_id where e.kind='page' and e.at>now()-interval '30 minutes' group by 1) c on c.k=m),
    'places',coalesce((select jsonb_agg(to_jsonb(q) order by q.n desc, q.country, q.region) from (select country, region, count(*) n from p where country<>'' group by 1,2 order by 3 desc,1,2 limit 3) q),'[]'::jsonb)) $$;
revoke all on function public.kiti_now() from public;
grant execute on function public.kiti_now() to anon, authenticated;
