# KITI.CO.KE

Independent, unofficial Kenyan civic participation prototype (V6).

Open `index.html` in a modern browser. Bricolage Grotesque, interactive maps, area-specific contests, fictional aspirants, Vote in / Vote out, revealed results and local activity counters are included.

## Status
Demo only. Profiles, ballots and visit counters are browser-local; no real public voting or global presence is enabled. Supabase project `cdkcgetxhceuuzlrokle` has seven private staging tables, with row-level security enabled and no public access. Do not expose private ballots or service credentials.

## Map attribution and launch restriction
American Red Cross, Administrative Wards in Kenya 1450, via HDX; Independent Electoral and Boundaries Commission (IEBC), Kenya, via OCHA ROSEA / HDX. Boundary processing: [DebunkTech kenya-map](https://github.com/DebunkTech/kenya-map/blob/main/data/README.md). Some source data is non-commercial; resolve licensing and verify electoral boundaries before monetizing or launching commercially. This repository is for non-commercial prototype evaluation.

Before public launch: verify map licensing, connect authenticated APIs, test ballot privacy and round scheduling, review electoral polling and privacy obligations, and configure hosting. No subscriptions.
