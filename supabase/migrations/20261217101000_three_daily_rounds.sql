-- Rounds close at several times a day. daily_reveal_time now holds one or more HH:MM times, comma separated
-- (Africa/Nairobi). Owner choice, 17 Dec 2026: 07:00, 13:00 and 20:00.
create or replace function kiti_private.next_reveal(p_after timestamptz) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare tz text := coalesce(kiti_private.setting('timezone') #>> '{}', 'Africa/Nairobi');
  times text := coalesce(kiti_private.setting('daily_reveal_time') #>> '{}', '20:00'); best timestamptz; t text; cand timestamptz; d int;
begin
  foreach t in array regexp_split_to_array(times, '\s*,\s*') loop
    continue when t !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$';
    for d in 0..1 loop
      cand := (((p_after at time zone tz)::date + d) + t::time) at time zone tz;
      if cand > p_after + interval '1 hour' and (best is null or cand < best) then best := cand; end if;
    end loop;
  end loop;
  return coalesce(best, p_after + interval '1 day');
end $$;

create or replace function public.kiti_admin_set_setting(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare old jsonb;
begin
  perform kiti_private.require_role(array[]::text[]);
  select value into old from kiti_private.site_settings where key = p_key;
  if not found then raise exception 'Unknown setting'; end if;
  if p_key = 'daily_reveal_time' and (jsonb_typeof(p_value) <> 'string'
     or p_value #>> '{}' !~ '^([01][0-9]|2[0-3]):[0-5][0-9](\s*,\s*([01][0-9]|2[0-3]):[0-5][0-9]){0,5}$') then
    raise exception 'Use HH:MM, or several separated by commas (24-hour, Africa/Nairobi), e.g. 07:00, 13:00, 20:00';
  end if;
  update kiti_private.site_settings set value = p_value, updated_at = now(), updated_by = auth.uid() where key = p_key;
  perform kiti_private.audit('setting.changed', p_key, jsonb_build_object('from', old, 'to', p_value));
end $$;

update kiti_private.site_settings set value = '"07:00, 13:00, 20:00"'::jsonb, updated_at = now() where key = 'daily_reveal_time';
insert into kiti_private.audit_events(action, actor_id, target, details)
values ('setting.changed', 'f21715e0-f218-44fa-8770-0ca810f19376', 'daily_reveal_time', '{"to": "07:00, 13:00, 20:00", "reason": "owner choice"}');

-- Open rounds close at the next of the new times (13:00 today) instead of 20:00.
update kiti_private.rounds set closes_at = kiti_private.next_reveal(now() - interval '1 hour')
where status = 'open' and closes_at > kiti_private.next_reveal(now() - interval '1 hour');
