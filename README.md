# KITI.CO.KE

**Kiti ni ya nani? Every seat matters.**

An independent, unofficial Kenyan political information and public participation platform. People can explore leaders by county, constituency and ward, compare profiles and take part in clearly labelled unofficial rounds. KITI is not affiliated with the IEBC and does not run elections or opinion polls.

## Status (17 December 2026)

| Area | State |
|---|---|
| Database (Supabase `cdkcgetxhceuuzlrokle`) | Production schema, public read API, ballots, rounds, statistics, moderation, admin and audit are live and tested. |
| Public voting | **Switched off** (`public_voting_enabled = false`). Do not enable until [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md) is signed off. |
| Aspirant registration | **Switched off** until moderation staff and verification are ready. |
| Frontend | Static site built from `public/` and `scripts/` into `dist/`. Tested at mobile, tablet and desktop sizes. |
| Deployment | Configuration is ready for Cloudflare Pages ([docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)). Not yet deployed or verified. |

## Structure

```
public/                 static assets copied to dist/
  assets/               kiti.css, app.js (home), map.js, common.js, admin.js, account.js, results.js, icons.js, i18n.js, config.js
  data/                 counties/constituencies/wards TopoJSON + areas.json (IEBC codes)
  media/                logo, favicons, social image, party symbols (media/parties/<certificate>.webp)
  fonts/                Bricolage Grotesque (OFL), Latin subset, weights 400–800
scripts/
  build.mjs             static generator: pages, SEO, sitemap, robots, headers, redirects
  content.mjs           about, methodology and draft legal pages
  fixtures/             small sample data for offline builds
supabase/migrations/    every database change since the staging foundation
docs/                   API, deployment, security, import report, launch checklist
legacy/prototype-v6.html  the previous single-file prototype, kept for reference
```

## Build

```bash
npm run build            # fetches public data from Supabase and generates dist/
npm run build:fixtures   # offline build with scripts/fixtures
npm run serve            # serve dist/ on http://localhost:8080
```

No npm dependencies. Node 18 or newer.

## Key documents

- [docs/API.md](docs/API.md): public and staff RPC functions
- [docs/SECURITY.md](docs/SECURITY.md): security audit and design
- [docs/IMPORT_REPORT.md](docs/IMPORT_REPORT.md): leaders, parties, logos and areas import results
- [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md): legal, privacy and operational blockers
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): Cloudflare Pages and DNS setup

## Attribution

Ward geometry: American Red Cross, "Administrative Wards in Kenya 1450" (CC BY 4.0) via HDX. County and constituency names/codes: IEBC via OCHA ROSEA / HDX (non-commercial terms, see the launch checklist), processed by [DebunkTech kenya-map](https://github.com/DebunkTech/kenya-map). Party register and symbols: Office of the Registrar of Political Parties. Icons: Lucide (ISC). Font: Bricolage Grotesque (SIL OFL 1.1).
