# Security audit (17 December 2026)

## Fixed

- **`public.rls_auto_enable()` executable by `anon` and `authenticated`** (Supabase lints 0028/0029). `EXECUTE` was revoked from `public`, `anon` and `authenticated`. The function is still owned by `postgres` and still fires from the `ensure_rls` event trigger, because event triggers do not check `EXECUTE`. The advisor no longer reports it.
- **Default privileges**: Supabase grants `EXECUTE` on new `public` functions to API roles by default. Migration `20261217015000_tighten_grants.sql` revokes everything on `kiti_*` functions and re-grants exactly what each role needs. All `kiti_private` helpers are revoked from API roles.

## Design

- Every table is in `kiti_private` (not exposed by PostgREST), RLS on, no policies. Existing records and RLS were preserved.
- Read API: fixed column lists, so no internal columns (review notes, hashes, owner IDs) leak. `kiti_area` and `kiti_directory` return only records with `is_public = true`. Judges, clerks, commission staff and other non-elected officials are kept private.
- Ballots: primary key `(round_id, voter_id)`, so there is one ballot per account per round. Writes happen only through `kiti_cast_ballot` with server checks. An immutability trigger blocks edits and deletes. Totals are only computed at close and only returned once published.
- Results: locked by trigger after publication. A publication pause hides them during legally restricted periods.
- Statistics: no IP addresses or user agents are stored. Session and visitor IDs are hashed with a server-side salt. Visitor hashes include the date and are deleted after about two days. Page views are capped at 300 per session per day.
- Reports: 5 per session per hour and 300 per hour in total.
- Frontend: only the publishable key is in the code. CSP, HSTS, `X-Frame-Options`, `nosniff` and a referrer policy are set in `_headers`. No `innerHTML` with unescaped data: all dynamic text goes through `esc()`.

## Tested (rolled-back transaction, 17 Dec 2026)

Passed: non-admin blocked from admin API; seat/area mismatch rejected; vote rejected while voting disabled; vote rejected before rules accepted; vote accepted; duplicate rejected; unverified email rejected; other users' ballots not visible; no results visible before publication; ballot UPDATE blocked; early close blocked; close counted and eliminated correctly; published results UPDATE blocked; audit events written. Anon and authenticated grants were verified with `has_function_privilege`.

## Remaining risks and recommendations

1. **Remaining advisor warnings 0028/0029** list the intended public and staff `SECURITY DEFINER` functions. This is by design: each function checks permissions itself. Review them after any change.
2. **Leaked password protection** is disabled in Supabase Auth. Turn it on (Auth > Settings) if passwords are ever enabled. Magic links are used today.
3. **Sybil resistance**: anyone can create several email accounts. Before voting goes live, add Cloudflare Turnstile to sign-in (Supabase Auth supports captcha), consider phone verification, and set Cloudflare rate-limiting rules on `/auth/v1/*` and `/rest/v1/rpc/kiti_heartbeat`.
4. **Inflation of online and visit counts** by scripted heartbeats is possible without IP data. Add a Cloudflare rate-limit rule on the RPC path, or proxy heartbeats through a Pages Function that adds a per-IP limit without storing IPs.
5. **pg_cron** is not enabled, so rounds close when staff run "Close & count". Enable it for automatic closing.
6. Supabase Auth: set the Site URL to `https://kiti.co.ke`, add `https://kiti.co.ke/account/` to the redirect URLs, and configure custom SMTP before launch, because the default email sender is rate-limited.
