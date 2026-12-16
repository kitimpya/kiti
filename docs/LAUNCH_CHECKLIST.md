# Launch checklist and outstanding blockers

Public voting must stay off (`public_voting_enabled = false`) until every item in sections A and B is signed off.

## A. Legal review (Kenyan advocate)

1. **Publication of Electoral Opinion Polls Act (Cap. 7B).** The Act bars publishing electoral opinion poll results on election day and in the five days before an election. It also requires disclosures, such as the sponsor and methodology, during the electoral period. In November 2025 the Media Council of Kenya publicly warned that unscientific online "voodoo polls" before by-elections breach the Act. **Get a written opinion on whether KITI rounds count as "electoral opinion polls"** and what disclosures apply. Use the publication pause (Admin → Settings) for every blackout, by-elections included.
2. **Data Protection Act (Cap. 411C).** Ballots reveal political opinions, which are sensitive personal data.
   - Register with the ODPC as a data controller.
   - Complete a Data Protection Impact Assessment.
   - Confirm the lawful basis, retention periods and cross-border transfer safeguards (Supabase EU region, Cloudflare).
   - Review the ODPC *Guidance Note for Electoral Purposes*.
   - Finalise `/privacy/`.
3. **Terms, cookies and guidelines.** The pages are drafts with bracketed gaps. Complete the limitation of liability, governing law and dispute resolution sections.
4. **Defamation and moderation.** Confirm the takedown process for aspirant content, plus escalation and response times.
5. **Images.**
   - Party symbols are reproduced from the ORPP register. Confirm reuse rights.
   - Parliament portraits are not used until permission is obtained.
6. **Map data licence.** Ward geometry is CC BY 4.0, which allows commercial use. County and constituency names and codes come from an IEBC/OCHA dataset with **non-commercial** terms, although the codes are also published by the IEBC. Confirm before running ads or sponsorships, or replace them with codes taken directly from IEBC gazette publications.

## B. Security and privacy operations

- [ ] Supabase Auth: Site URL `https://kiti.co.ke`, redirect URL `https://kiti.co.ke/account/`, custom SMTP, captcha (Cloudflare Turnstile), leaked-password protection.
- [ ] Google sign-in: create OAuth credentials, enable the provider in Supabase, then set `GOOGLE_SIGN_IN: true` in `public/assets/config.js`.
- [ ] Phone verification: needs an SMS provider in Supabase (for example Africa's Talking via a hook, or Twilio). This has cost implications.
- [ ] Cloudflare rate-limit rules for `/auth/v1/*` and `/rest/v1/rpc/kiti_heartbeat` (these are Supabase hosts, so apply limits at Supabase or proxy them through Pages Functions).
- [ ] Enable `pg_cron` and schedule `kiti_private.close_due_rounds()`.
- [ ] Appoint at least two administrators, and use moderator and data_editor roles for everyone else.
- [ ] Run one full rehearsal contest on a Supabase branch, from registration to publication.

## C. Data quality

- [ ] Resolve the 37 records under review (see docs/IMPORT_REPORT.md).
- [ ] Add missing governors (36 counties), MPs (11 constituencies) and MCA records from official sources.
- [ ] Verify electoral areas against IEBC publications (`kiti_admin_verify_area`).
- [ ] Have a native editor review the Kiswahili interface text (`public/assets/i18n.js`). Static SEO pages are in English only.

## D. Monetisation (optional, free platform)

- [ ] Add the M-Pesa Till or Paybill to `CONFIG.MPESA` once the account is in the platform's name.
- [ ] Google AdSense: apply, update `/cookies/` and add consent controls before any ad cookies. Contextual, nonpolitical ads only.
- [ ] Sponsorship policy: nonpartisan sponsors only, clearly labelled, with no influence on contests.

## E. Deployment

See docs/DEPLOYMENT.md. Cloudflare and DNS access was not available in this session, so deployment has not been done or verified.

## Added 17 December 2026

- [ ] Verify `kiti.co.ke` in Resend and change the `notify_from` secret to an address on it. Nomination emails currently send from `nominations@tourcompaniesinkenya.co.ke`, the only verified domain on the Resend account.
- [ ] Get written confirmation from the Parliament of Kenya (or rely on its published reuse terms) for using official portraits, and record it in `media_assets`.
- [ ] Confirm the registration status of The Mwananchi Party and Linda Mwananchi Movement with ORPP, then replace the `KITI-` placeholder certificates.
- [ ] Remove the unused Resend key `kiti-nominations-edge-function` from the Resend dashboard (it was replaced by `kiti-nominations-edge-function-2`).
- [ ] Load MCA records so ward pages can show officeholders.
