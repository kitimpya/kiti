CREATE OR REPLACE FUNCTION kiti_private.aspirant_cap()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare capacity int;
begin
  if new.approval = 'approved' and new.eliminated_in_round is null
     and (tg_op = 'INSERT' or old.approval is distinct from 'approved') then
    select case when seat='president' then 15 else 12 end into capacity from kiti_private.contests where id=new.contest_id for update;
    if (select count(*) from kiti_private.aspirants
        where contest_id = new.contest_id and approval = 'approved' and eliminated_in_round is null and id <> new.id) >= capacity then
      raise exception 'This contest already has % aspirants', capacity;
    end if;
  end if;
  return new;
end $function$
;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('aspirant-photos','aspirant-photos',true,524288,array['image/webp']) on conflict (id) do nothing;
create or replace function kiti_private.can_upload_portrait() returns boolean language sql stable security definer set search_path='' as $$ select kiti_private.has_role(array['admin']) $$;
revoke all on function kiti_private.can_upload_portrait() from public;
grant execute on function kiti_private.can_upload_portrait() to authenticated;
drop policy if exists "Admins insert aspirant portraits" on storage.objects;
create policy "Admins insert aspirant portraits" on storage.objects for insert to authenticated
with check(bucket_id='aspirant-photos' and kiti_private.can_upload_portrait() and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$');
CREATE OR REPLACE FUNCTION public.kiti_admin_update_aspirant(p_id uuid, p_patch jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare mid bigint; path text; a kiti_private.aspirants; k text; l kiti_private.leader_directory; pty kiti_private.political_parties;
begin
  perform kiti_private.require_role(array['moderator']);
  select * into a from kiti_private.aspirants where id = p_id;
  if a.id is null then raise exception 'Aspirant not found'; end if;
  for k in select jsonb_object_keys(p_patch) loop
    if k not in ('display_name', 'party_certificate', 'bio', 'leader_slug', 'photo_path') then raise exception 'Field % cannot be edited', k; end if;
  end loop;
  if p_patch ? 'party_certificate' and nullif(p_patch->>'party_certificate', '') is not null then
    select * into pty from kiti_private.political_parties where certificate_number = p_patch->>'party_certificate';
    if pty.certificate_number is null then raise exception 'Unknown party'; end if;
  end if;
  if p_patch ? 'leader_slug' and nullif(p_patch->>'leader_slug', '') is not null then
    select * into l from kiti_private.leader_directory where slug = p_patch->>'leader_slug';
    if l.source_row is null then raise exception 'No leader with that page address'; end if;
  end if;
  if p_patch ? 'photo_path' then
    perform kiti_private.require_role(array['admin']);
    path := p_patch->>'photo_path';
    if path !~ ('^'||p_id::text||'/[0-9a-f-]{36}\.webp$') or not exists (
      select from storage.objects o where o.bucket_id='aspirant-photos' and o.name=path and o.owner_id=auth.uid()::text and o.metadata->>'mimetype'='image/webp'
    ) then raise exception 'Invalid portrait'; end if;
    insert into kiti_private.media_assets(kind,storage_path,public_url,permission_status,verified_by,verified_at)
    values ('aspirant_photo','aspirant-photos/'||path,'https://cdkcgetxhceuuzlrokle.supabase.co/storage/v1/object/public/aspirant-photos/'||path,'permitted',auth.uid(),now()) returning id into mid;
  end if;
  update kiti_private.aspirants set
    display_name = coalesce(nullif(trim(p_patch->>'display_name'), ''), display_name),
    party_certificate = case when p_patch ? 'party_certificate' then pty.certificate_number else party_certificate end,
    party = case when p_patch ? 'party_certificate' then coalesce(pty.abbreviation, 'Independent') else party end,
    bio = case when p_patch ? 'bio' then nullif(trim(p_patch->>'bio'), '') else bio end,
    leader_source_row = case when p_patch ? 'leader_slug' then l.source_row else leader_source_row end,
    photo_asset_id = case when mid is not null then mid when p_patch ? 'leader_slug' then coalesce(l.photo_asset_id, photo_asset_id) else photo_asset_id end
  where id = p_id;
  perform kiti_private.audit('aspirant.edited', p_id::text, jsonb_build_object('patch', p_patch, 'before', jsonb_build_object('name', a.display_name, 'party', a.party_certificate)), a.contest_id);
end $function$
;