# Deployment: Cloudflare Pages

**Status: not deployed.** This session had no Cloudflare or DNS access. Nothing below has been verified live.

## 1. Create the Pages project

1. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git → `kitimpya/kiti`.
2. Production branch: `main`. Preview branches: all others (for example `dev/production-foundation`).
3. Build settings:
   - Framework preset: **None**
   - Build command: `node scripts/build.mjs`
   - Build output directory: `dist`
   - Environment variable: `NODE_VERSION=22`. The other variables in `.env.example` are optional and all public.
4. Deploy. The build log should show `data source: live; leaders: 469; parties: 101`. If it shows `data source: none`, the build could not reach Supabase: data pages are skipped, but the site still works.

## 2. Custom domain

1. In the Pages project → Custom domains → add `kiti.co.ke` and `www.kiti.co.ke`.
2. If the `kiti.co.ke` zone is on Cloudflare, the records are created automatically. If not, at the registrar:
   - `www` CNAME → `<project>.pages.dev`
   - apex `kiti.co.ke`: move nameservers to Cloudflare (recommended for .co.ke), or use the registrar's ALIAS/ANAME support.
3. SSL/TLS: Full (strict). Always Use HTTPS: on. HSTS is already sent by `_headers`.
4. Add a redirect rule from `kiti.co.ke/*` to `https://www.kiti.co.ke/$1` (301). Remove any reverse redirect first. If set, `SITE_URL` must be `https://www.kiti.co.ke`.

## 3. Supabase settings for production

- Auth → URL configuration: Site URL `https://kiti.co.ke`. Redirect URLs: `https://kiti.co.ke/account/` and your preview domain `https://*.<project>.pages.dev/account/`.
- Auth → SMTP: custom SMTP.
- Auth → captcha: Turnstile.

## 4. Rebuilds

Leader, county, constituency and party pages are generated at build time. After data changes, trigger a rebuild with a Deploy Hook (Pages → Settings → Builds → Deploy hooks), for example nightly from a scheduler.

## 5. Verify after deploying

- `/`, `/counties/nairobi/`, `/constituencies/westlands/`, `/leaders/`, `/parties/uda/` load over HTTPS.
- The header shows a live online count. Open two tabs and the count should rise within 30 seconds.
- `/robots.txt` and `/sitemap.xml` are served. Submit the sitemap in Google Search Console.
- Response headers include `Content-Security-Policy` and `Strict-Transport-Security`.
- Sign-in email arrives and returns to `/account/`.

## Build data

`npm run build` reads leaders, parties and areas from the live Supabase RPCs, so Cloudflare Pages builds always use real data. There are no sample fixtures in the repository. The build creates 47 county, 290 constituency and 1,450 ward pages, each with a results simulator, plus the presidential simulator at `/contests/president/`.

## HCode

Either setup works:

| Setting | Static (recommended) | With a start command |
|---|---|---|
| Install command | leave empty (no dependencies) | leave empty |
| Build command | `npm run build` | `npm run build` |
| Output directory | `dist` | `dist` |
| Start command | **empty** | `npm start` |
| Release command | empty | empty |

`npm start` runs `scripts/serve.mjs`, a dependency-free Node server that keeps running, listens on `$PORT`, serves `dist/` with clean URLs, and applies `dist/_headers` and `dist/_redirects`. Node 18 or newer.
