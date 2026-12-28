-- Music for the globe can also be Kiti's own calm tune, or a secure link to a sound file or online radio. YouTube is still kept as codes only.
create or replace function public.set_globe_music(p_site uuid, p_music text) returns void language plpgsql security definer set search_path='' as $$
declare s kiti.sites := kiti.owned(p_site); begin
  if coalesce(p_music,'') !~ '^$|^kiti:calm$|^[A-Za-z0-9_-]{11}$|^([A-Za-z0-9_-]{11})?,[A-Za-z0-9_-]{10,80}$|^https://[A-Za-z0-9.-]{3,200}(:[0-9]{2,5})?/[^[:space:]"''<>\\]*$' or length(p_music)>400 then raise exception 'Use a YouTube link, or a link to music that starts with https'; end if;
  update kiti.sites set globe_music=coalesce(p_music,'') where id=p_site; end $$;
