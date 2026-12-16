-- Email settings for nomination notifications. The real Resend key was inserted directly in
-- the database and is NOT stored in this repository. To rotate it:
--   update kiti_private.secrets set value = '<new key>' where name = 'resend_api_key';
insert into kiti_private.secrets(name, value) values
  ('resend_api_key', 'SET-IN-DATABASE-NOT-IN-GIT'),
  ('notify_to', 'kitikenya254@gmail.com'),
  ('notify_from', 'KITI.CO.KE Nominations <nominations@tourcompaniesinkenya.co.ke>')
on conflict (name) do nothing;

create or replace function public.kiti_mail_job(p_id bigint) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare n kiti_private.nominations;
begin
  update kiti_private.nominations set notified_at = now()
  where id = p_id and notified_at is null and created_at > now() - interval '1 hour'
  returning * into n;
  if n.id is null then return null; end if;
  return jsonb_build_object(
    'key', (select value from kiti_private.secrets where name = 'resend_api_key'),
    'to', (select value from kiti_private.secrets where name = 'notify_to'),
    'from', (select value from kiti_private.secrets where name = 'notify_from'),
    'nomination', to_jsonb(n) - 'session_hash' || jsonb_build_object(
       'area', (select name from kiti_private.electoral_areas where code = n.area_code),
       'county', (select c.name from kiti_private.electoral_areas a join kiti_private.electoral_areas c on c.code = a.county_code where a.code = n.area_code)));
end $$;
revoke execute on function public.kiti_mail_job(bigint) from public, anon, authenticated;
grant execute on function public.kiti_mail_job(bigint) to service_role;
create or replace function public.kiti_mail_failed(p_id bigint) returns void
language sql volatile security definer set search_path = '' as $$
  update kiti_private.nominations set notified_at = null where id = p_id
$$;
revoke execute on function public.kiti_mail_failed(bigint) from public, anon, authenticated;
grant execute on function public.kiti_mail_failed(bigint) to service_role;
