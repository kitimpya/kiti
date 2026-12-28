# Kiti

Website analytics that shows where each customer came from, who is on the site now, and what brings money.

One line on a customer's website:

```html
<script defer data-site="THEIR-KEY" src="https://YOUR-KITI-ADDRESS/k.js"></script>
```

## How it works

1. `public/k.js` (built from `tracker/k.js`, under 2 KB compressed) sends pages and goals to `/api/event`.
2. The server names the source, the place and the phone, drops the internet address, and calls one database function, `collect`.
3. The dashboard reads through database functions that check who is asking. Tables are in a private schema and cannot be read from outside.

| Part | Tool |
| --- | --- |
| Website, dashboard, API | Next.js, React, TypeScript |
| Database, accounts | Supabase (Postgres) |
| Hosting | Vercel, or any server that runs Docker |
| Places | DB-IP City Lite (CC BY 4.0) for Kenyan counties, Cloudflare or Vercel for countries |

The app needs no secret keys. Stripe signing secrets are kept encrypted in Supabase Vault, and API keys are stored only as hashes.

## Run it

```bash
npm install
npm run demo          # an invented database on this computer
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54399 npm run dev   # in a second window
```

Any email and password works with the demo. `npm test` runs the tests.

## Database

Run `supabase/migrations/0001_kiti.sql` once on a new Supabase project.
In Supabase, Authentication, URL Configuration: set the Site URL to your Kiti address and add `https://YOUR-KITI-ADDRESS/**` to the redirect addresses.

## Going live

Vercel: import this repository and press Deploy. Docker: `docker build -t kiti . && docker run -p 3000:3000 kiti`, behind Cloudflare so that countries work.

## Not built yet

Session replay, Google Search Console, team members, AI crawler tracking, charging your own customers.
