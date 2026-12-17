# API

All tables live in the private schema `kiti_private` (not exposed by PostgREST, RLS on, no policies). The only way in from the browser is through the functions below, called as `POST /rest/v1/rpc/<name>` with the publishable key. Each is `SECURITY DEFINER` with an empty `search_path` and an explicit column list. Grants are reset by `20261217015000_tighten_grants.sql`.

## Public (anon and signed-in)

| Function | Purpose |
|---|---|
| `kiti_settings()` | Public settings (voting on/off, registration on/off, reveal time, publication pause, season) and server time. |
| `kiti_stats()` | Online now, total visits, page views, today's visits and unique visitors, with definitions. |
| `kiti_heartbeat(p_session uuid, p_visitor uuid, p_page_view bool)` | Presence heartbeat and page-view counter. Stores salted hashes only. Returns `kiti_stats()`. |
| `kiti_leave(p_session uuid)` | Removes a tab from "online" when it closes. |
| `kiti_parties()` | Fully registered (101) and provisional (34) parties. |
| `kiti_area(p_code text)` | Area details plus current officeholders for that level (`KE`, `001`–`047`, `C001`–`C290`, `W0001`…). |
| `kiti_leader(p_slug text)` | One public leader profile, plus the linked 2023 National Assembly record. |
| `kiti_directory()` | All public leader profiles (used at build time for SEO pages). |
| `kiti_contest(p_seat text, p_area text)` | Contest, current round, approved entries, eliminated aspirants, and **published** rounds only. |
| `kiti_results_index()` | Published results across contests. Respects the publication pause. |
| `kiti_submit_report(...)` | Corrections, reports and contact messages. Rate-limited per session and globally. |

## Signed-in users

| Function | Purpose |
|---|---|
| `kiti_me()` | Your roles, profile and aspirant profiles. |
| `kiti_accept_terms(p_display_name)` | Records acceptance of the participation rules. |
| `kiti_my_ballot(p_round)` | Your own ballot in a round (nobody else's). |
| `kiti_cast_ballot(p_round, p_aspirant, p_choice)` | Casts one ballot. The server checks: voting enabled, verified email or phone, rules accepted, round open now, aspirant in the round and approved, no previous ballot. |
| `kiti_register_aspirant(...)` | Creates a pending aspirant profile when registration is open for that contest. |

## Staff (signed-in plus a role in `kiti_private.user_roles`)

`kiti_admin_overview`, `kiti_admin_set_setting`, `kiti_admin_grant_role`, `kiti_admin_aspirants`, `kiti_admin_review_aspirant`, `kiti_admin_contests`, `kiti_admin_create_contest`, `kiti_admin_set_contest_status`, `kiti_admin_create_round`, `kiti_admin_open_round`, `kiti_admin_close_round`, `kiti_admin_publish_round`, `kiti_admin_leaders`, `kiti_admin_update_leader`, `kiti_admin_verify_area`, `kiti_admin_reports`, `kiti_admin_resolve_report`, `kiti_admin_audit`, `kiti_admin_import_report`.

Every staff function raises `Not authorised` without the right role, and every change writes to `kiti_private.audit_events`. No function edits or deletes ballots. Triggers block `UPDATE`/`DELETE` on ballots for everyone, and block any change to results once a round is published.

## Round lifecycle

`draft` → `kiti_admin_open_round` → `open` → after `closes_at`, `kiti_admin_close_round` (counts and applies the rule) → `closed` → `kiti_admin_publish_round` → `published` (locked).

To close rounds automatically at the reveal time, enable the `pg_cron` extension and schedule `select kiti_private.close_due_rounds();`. Publication stays a deliberate staff action.

## Bootstrapping the first administrator

After signing in once on `/account/`, run this in the Supabase SQL editor (owner only):

```sql
insert into kiti_private.user_roles(user_id, role)
select id, 'admin' from auth.users where email = 'YOUR-EMAIL' on conflict do nothing;
```

## Admin dashboard functions (17 Dec 2026)

All require a staff role and are audited. Races: `kiti_admin_race`, `kiti_admin_update_aspirant`, `kiti_admin_reorder_aspirants`, `kiti_admin_bulk_aspirants` (approve, withdraw, pending, delete; aspirants with votes cannot be deleted), `kiti_admin_list_aspirant`. Nominations: `kiti_admin_bulk_nominations` (status or delete), `kiti_admin_convert_nomination`. Reports: `kiti_admin_bulk_reports`. Leaders: `kiti_admin_bulk_leaders` (show, hide, verify, unverify), `kiti_admin_update_leader`. Parties: `kiti_admin_add_party`, `kiti_admin_save_party`, `kiti_admin_delete_party` (only when unused). Pages: `kiti_admin_pages`, `kiti_admin_save_page`, `kiti_admin_reset_page`; public `kiti_page`. Settings keys `home_text`, `top_bar`, `sponsor` are public and set with `kiti_admin_set_setting`.

Admin additions (17 Dec 2026): `kiti_admin_vote_stats` (moderator or data editor; vote counts, last-24-hour hourly totals, busiest races and counties today, latest 100 anonymous votes with no voter hash or IP), `kiti_admin_staff` (admin; staff emails, roles and last sign-in), `kiti_admin_audit(p_limit, p_action)` (admin; up to 2,000 events). In the admin panel every list has search, filters, pagination (10–250 per page), "select all matching" for bulk actions and CSV export of the filtered rows.
