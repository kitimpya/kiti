# Import and verification report (17 December 2026)

Nothing was deleted. Source columns were kept as imported, and all derived values are in new columns. A live version of this report is available to staff at **/admin/ → Import report** (`kiti_admin_import_report()`).

## Electoral areas

| Level | Rows | Source |
|---|---|---|
| Country | 1 | Constitution of Kenya 2010 |
| Counties | 47 | IEBC numbering (001–047) |
| Constituencies | 290 | IEBC codes 001–290, stored as `C001`–`C290` |
| Wards | 1,450 | IEBC ward codes, stored as `W0001`…; one non-official code `WX001` (Bulla Mpya, Mandera) comes from the source |

Source: DebunkTech/kenya-map `codes.json`, which that project cross-checked against IEBC's 2022 *Registered Voters per County Assembly Ward*. Clean-up: "Elegeyo" → "Elgeyo", and capital letters after "/". **Every area is `verified = false`** until staff confirm it against an IEBC record (`kiti_admin_verify_area`). Administrative sub-counties are not loaded as electoral areas. A separate table, `administrative_subcounties`, is ready for them.

## Political parties

- 101 fully registered parties (ORPP, as at September 2026) were enriched with certificate issue dates, the register's symbol descriptions, former names and slugs.
- 34 provisionally registered parties (ORPP, as at 30 November 2026) were added to `provisional_parties`. Their codes overlap with full certificate numbers (for example 0109), so they are kept in a separate table.
- 32 aliases map labels used in the sources to certificates. Examples: WDM and WDM-K map to **WPF (cert 012, formerly Wiper Democratic Movement)**; JP and Jubilee map to 027; FORD-K maps to 023. TNA and ODM-K are kept as historical labels with no certificate. IND and Independent map to no party.

### Party logos

- **100 of 101 matched.** Symbols were cropped from `Fully_registered_parties_October_2026.pdf` by position: each image is assigned to the certificate number printed in the same table row, not to a party name. The full contact sheet was checked visually.
- **Missing:** certificate 103 (Democracy for the Citizens Party) has no symbol in the register.
- **Check:** the images for 005 (TDU) and 096 (GRASSROOT) still show the parties' former names (MTP, NDEP), exactly as printed in the register.
- **Note:** the supplied `kiti-party-logos.zip` and `kiti-party-logos-import.sql` were not attached to this session, so logos were taken from the PDF instead.
- Files are stored as WebP (≤160 px) in `public/media/parties/<certificate>.webp`, not in Supabase Storage. `logo_permission = 'unreviewed'`.

## Leaders (584 source records)

| Class | Records | Public |
|---|---|---|
| Current officeholder (per source) | 454 | 454 |
| Former officeholder | 14 | 14 |
| Historical record | 1 | 1 |
| Appointed official (cabinet, judiciary, clerks, commissions, staff) | 107 | 0 |
| Unclassified (no title in source) | 8 | 0 |
| **Total** | **584** | **469** |

Public records by office: 285 MPs, 11 nominated MPs, 58 senators, 23 nominated senators, 45 woman representatives, 13 governors (2 marked former), 12 deputy governors, presidents (1 current, 4 former), deputy presidents (1 current, 1 former), 6 former vice-presidents, 1 former prime minister, and 8 parliamentary leadership roles.

### Conflicts flagged for review (37 records, marked "under review" on the site)

- **MP seats with two current records:** Marakwet East (Bowen vs Toroitich, who the 2023 register lists for Marakwet West); Nakuru Town East (Gikaria vs Arama, who the 2023 register lists for Nakuru Town West); Mumias East (Salasya vs Naicca, who the 2023 register lists for Mumias West); Webuye West (Pepela Wanyonyi vs Sitati; the 2023 register also lists both under Webuye West, so check against parliament.go.ke); Bomachoge Borabu (Barongo vs Momanyi).
- **Senate seats with several current records:** Wajir (5 records), Lamu, Marsabit, Tharaka-Nithi, Kitui, Machakos, Makueni, West Pokot, Baringo, Kakamega and Busia.
- **Governors:** Migori (Obado) and Makueni (Kibwana) are marked former, because the source also lists Ayacko and the Makueni record appears superseded. This still needs verification.
- **Fixed:** "Secretary to the Cabinet" was first classified as president because of the organisation name. It is now an appointed official and is not public.

### Gaps

- 11 constituencies have no current MP record, and 36 counties have no current governor record (the source has only 11 governors).
- Nairobi (Sakaja) and Kiambu (Wamatangi) have no title in the source, so they are unclassified.
- MCA (ward) officeholders are not in any supplied source.
- 20 public records have no matched party, mostly independents.

### 2023 National Assembly register (349 rows)

336 rows were linked to areas and to a party certificate, and 316 to a leader record by seat plus at least two matching name tokens. Unmatched rows include the vacant Banissa seat and rows with formatting defects in the PDF.

## Photographs

- **0 photographs imported.** 8 official Parliament portrait URLs already in the database were kept, but not downloaded or shown.
- The parliament.go.ke profile pages were not crawled in this session.
- Reuse permission for Parliament portraits has not been confirmed. The site therefore shows initials as a neutral placeholder, and media is only shown once `media_assets.permission_status = 'permitted'`.
- **Next step:** obtain written permission from the Parliamentary Service Commission (or confirm the site's terms), then import with a verified name and constituency match per member.

## Verification status

No record has been independently verified against official sources (`verified_at` is null everywhere). Public pages say "Not yet independently verified" and show the source file and date.

## Update, 17 December 2026

**Owner changes.** `datakip3@gmail.com` is the super admin (changed 17 Dec 2026 from kitikenya254@gmail.com, which no longer has any admin role; a trigger stops anyone removing the last super admin, and staff cannot grant `super_admin`). The Equitable Party (cert 100) was removed; it had no references. The Mwananchi Party (TMP) and Linda Mwananchi Movement (LMM) were added with the logos the owner supplied. They are marked `owner_added` and the site says they are not on the ORPP registers dated September and November 2026. The owner's DCP image is now the logo for certificate 103.

**Registered voters.** `electoral_areas.registered_voters_2022` comes from IEBC's 2022 *Registered Voters per County Assembly Ward*, summed up to constituencies, counties and the national total (22,091,253). Two wards have no figure in the file.

**National Assembly portraits.** 351 member profiles were read from parliament.go.ke (the listing pages of the National Assembly). 343 had a portrait, which was resized to 240 × 240 WebP and stored in the public `media` bucket under `mps/`. 337 portraits are linked to leader records (`media_assets.kind = 'leader_photo'`, credit "Photo: Parliament of Kenya"):

| Office | Linked |
|---|---|
| Member of Parliament | 278 |
| County Woman Representative | 45 |
| Nominated MP | 9 |
| Speaker, Deputy Speaker, Majority and Minority Leaders | 4 |
| Unclassified record | 1 |

292 matches share the constituency or county as well as the name; 45 matched on two or more name parts and were checked by eye. Six profiles with photos were not linked (a vacant seat, a duplicate profile and MPs with no matching record in the leaders file). The import function and its token were removed afterwards.

**Nominations.** The public "Nominate aspirant" form stores each nomination in `kiti_private.nominations` and emails it to the owner through Resend (edge function `notify-nomination`). An end-to-end test on 17 December 2026 was delivered to the owner's inbox; the test row was deleted. Nominations are reviewed in the admin dashboard; nothing is published automatically.

**Senate and State House portraits (17 December 2026).** 67 Senate profiles were read from parliament.go.ke/the-senate/senators, all with portraits (`media/senators/`). 65 were linked to senator, nominated senator and Senate officer records; two (Joyce Korir, Margaret Kamar) have no matching record in the leaders file. The official portraits of the President and Deputy President come from president.go.ke (`media/statehouse/`). In total, 403 of the 469 public leader records now have an official photo. Governors and deputy governors have none yet: the Council of Governors site could not be reached. Staff can add any photo from the admin Leaders tab (filter "public, no photo").
