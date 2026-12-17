-- Applied via Supabase MCP on 2026-12-17 as "nomination_no_contact_fields".
-- nominations.nominator_email is now optional (check allows null); kiti_submit_nomination no longer requires email or phone.
alter table kiti_private.nominations alter column nominator_email drop not null;
