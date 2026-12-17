-- Per-request response. Never store in a shared cache.
create or replace function public.kiti_contest_view(p_seat text,p_area text)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  result jsonb := public.kiti_contest(p_seat,p_area);
  mine jsonb;
begin
  if result #>> '{current_round,is_open}' = 'true' and jsonb_array_length(result->'entries') > 0 then
    mine := public.kiti_my_vote((result #>> '{current_round,id}')::uuid);
  end if;
  return result || jsonb_build_object('my_vote',mine);
end $$;
revoke all on function public.kiti_contest_view(text,text) from public;
grant execute on function public.kiti_contest_view(text,text) to anon,authenticated,service_role;
notify pgrst,'reload schema';