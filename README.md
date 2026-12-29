# Kiti

Website analytics that shows where each customer came from, who is on the site now, and what brings money.

One line on a customer's website:

```html
<script defer data-site="THEIR-KEY" src="https://www.kiti.co.ke/k.js"></script>
```

## How it works

1. `public/k.js` (built from `tracker/k.js`, under 2 KB compressed) sends pages and goals to `/api/event`.
2. The server names the source, the place and the phone, drops the internet address, and calls one database function, `collect`.
3. The dashboard reads through database functions that check who is asking. Tables are in a private schema and cannot be read from outside.

| Part | Tool |
| --- | --- |
| Website and dashboard | Next.js, React, TypeScript, Tailwind CSS |
| Charts and interface pieces | Recharts, shadcnspace and ReUI (see THIRD-PARTY.md) |
| Database, accounts | Supabase (Postgres) |
| Hosting | Vercel, or any server that runs Docker |
| Places | IPGeolocation.io for Kenyan counties when `IPGEO_API_KEY` is set, DB-IP City Lite (CC BY 4.0) otherwise, Cloudflare or Vercel for countries |

The app runs without secret keys. To sell plans it needs one, `PAYSTACK_SECRET_KEY`, set in the hosting only (see `.env.example`). Paystack signing secrets are kept encrypted in Supabase Vault.

## Run it

```bash
npm install
npm run demo          # an invented database on this computer
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54399 npm run dev   # in a second window
```

Any email and password works with the demo. `npm test` runs the tests.

## Database

Run the files in `supabase/migrations` in order on a new Supabase project.

Super admins: `insert into kiti.admins values ('name@example.com');` in the SQL Editor. It works once that person has confirmed the email.
In Supabase, Authentication, URL Configuration: set the Site URL to your Kiti address and add `https://www.kiti.co.ke/**` to the redirect addresses.

## Public pages and search

`lib/pages.ts` lists every public page. The sitemap files (`/sitemap.xml` lists one file for each group), `llms.txt`, breadcrumbs, structured data, titles and share pictures (`public/og`) come from it. Page text is in `content/` and `app/(site)`. When a page's text changes, change its `date` there. `tests/pages.test.mjs` checks that nothing is missing.

## Emails

All emails are sent with Resend from `notifications@kiti.co.ke`, by the Supabase function in `supabase/functions/kiti-mail`. `mail.mjs` holds the words. The emails are plain on purpose, because a new sender with a heavy design lands in spam more easily.

- Sign-in emails: Supabase, Authentication, Hooks, "Send Email" calls the function. The secret of that hook is `SEND_EMAIL_HOOK_SECRET`.
- Kiti's own emails: `kiti.mail_run()` runs every 5 minutes in the database and calls the function when something is due.
- Both need `RESEND_API_KEY`. Keep both secrets only in Supabase, Edge Functions, Secrets.

## Memory

The server runs with a 160 MB limit for JavaScript memory (`npm start` and the Dockerfile). `scripts/pack.mjs` leaves out the image tool Kiti does not use.

## Going live

Vercel: import this repository and press Deploy. Docker: `docker build -t kiti . && docker run -p 3000:3000 kiti`, behind Cloudflare so that countries work.

## Not built yet

Session replay, Google Search Console, team members, AI crawler tracking, charging your own customers.
