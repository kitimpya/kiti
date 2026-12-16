-- Supabase's default privileges grant EXECUTE on new public functions to anon and authenticated.
-- Reset every kiti_* function to no access, then grant exactly what each role needs.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'kiti\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- Anyone (read-only public data, statistics heartbeat, reports)
grant execute on function public.kiti_settings() to anon, authenticated;
grant execute on function public.kiti_stats() to anon, authenticated;
grant execute on function public.kiti_heartbeat(uuid, uuid, boolean) to anon, authenticated;
grant execute on function public.kiti_leave(uuid) to anon, authenticated;
grant execute on function public.kiti_parties() to anon, authenticated;
grant execute on function public.kiti_area(text) to anon, authenticated;
grant execute on function public.kiti_leader(text) to anon, authenticated;
grant execute on function public.kiti_directory() to anon, authenticated;
grant execute on function public.kiti_contest(text, text) to anon, authenticated;
grant execute on function public.kiti_submit_report(text, text, text, text, text, uuid) to anon, authenticated;

-- Signed-in users only (each function re-checks identity and verification server-side)
grant execute on function public.kiti_me() to authenticated;
grant execute on function public.kiti_accept_terms(text) to authenticated;
grant execute on function public.kiti_my_ballot(uuid) to authenticated;
grant execute on function public.kiti_cast_ballot(uuid, uuid, text) to authenticated;
grant execute on function public.kiti_register_aspirant(uuid, text, text, text, text, text) to authenticated;

-- Staff only: callable by signed-in users, but each function raises 'Not authorised' unless
-- kiti_private.user_roles grants the required role.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'kiti\_admin\_%' loop
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;

-- Private helper functions: never callable through the API.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'kiti_private' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
