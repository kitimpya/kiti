-- The organisation 'Executive Office of the President' also holds non-elected staff
-- (e.g. the Secretary to the Cabinet). Only titles containing 'President' are presidents.
update kiti_private.leader_directory
set office = case when title in ('Cabinet Secretary','Attorney General of the Republic of Kenya','Secretary to the Cabinet') then 'cabinet' else 'other_official' end,
    record_class = 'appointed_official', is_public = false, slug = null
where office = 'president' and coalesce(title, '') !~ 'President';
