// Stores a leader photo or a party logo in the public `media` bucket and links it.
// Two ways in:
//  1. Staff upload from the admin dashboard: Authorization carries the user's session token and the
//     user must hold the data_editor role (checked in the database through kiti_photo_auth).
//     Body: { kind: 'leader' | 'party', slug, image_b64, source_url?, credit? }
//  2. Bulk import of official portraits: { token, folder, items: [...] }. The token is a one-off
//     secret in the database that is deleted after each import.
// Deployed with verify_jwt = false because it does its own checks.
import { createClient } from 'npm:@supabase/supabase-js@2';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const admin = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, authorization, apikey', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const clean = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 90);
const MAX = 400_000;

function bytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64); if (bin.length > MAX) return null;
    const u = Uint8Array.from(bin, c => c.charCodeAt(0));
    // RIFF....WEBP
    if (!(u[0] === 0x52 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x46 && u[8] === 0x57 && u[9] === 0x45 && u[10] === 0x42 && u[11] === 0x50)) return null;
    return u;
  } catch { return null; }
}
async function put(path: string, data: Uint8Array) {
  const { error } = await admin.storage.from('media').upload(path, data, { contentType: 'image/webp', upsert: true, cacheControl: '31536000' });
  if (error) throw new Error(error.message);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false }, 405);
  let body: any; try { body = await req.json(); } catch { return json({ ok: false, error: 'Bad request' }, 400); }

  // ---- bulk import
  if (body.token) {
    const { data: okTok } = await admin.rpc('kiti_import_check', { p_token: String(body.token) });
    if (!okTok) return json({ ok: false, error: 'forbidden' }, 403);
    const folder = clean(body.folder || 'officials');
    const rows: unknown[] = []; let photos = 0;
    for (const it of (Array.isArray(body.items) ? body.items : []).slice(0, 25)) {
      const slug = clean(it.slug); if (!slug || !it.profile_url) continue;
      let photo_path: string | null = null;
      if (it.image_b64) { const u = bytes(it.image_b64); if (u) { photo_path = `${folder}/${slug}.webp`; await put(photo_path, u); photos++; } }
      rows.push({ profile_url: it.profile_url, listed_name: it.listed_name, county: it.county, constituency: it.constituency,
        party: it.party, status: it.status, photo_source_url: it.photo_source_url, photo_path });
    }
    const { data: saved, error } = await admin.rpc('kiti_import_profiles', { p_token: String(body.token), p_rows: rows });
    if (error) return json({ ok: false, error: error.message }, 500);
    return json({ ok: true, saved, photos });
  }

  // ---- staff upload
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: u } = await admin.auth.getUser(jwt);
  if (!u?.user) return json({ ok: false, error: 'Please sign in again.' }, 401);
  const asUser = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data: allowed } = await asUser.rpc('kiti_photo_auth');
  if (!allowed) return json({ ok: false, error: 'You need the data editor role.' }, 403);

  const slug = clean(body.slug || (body.kind === 'sponsor' ? 'sponsor' : '')); const data = bytes(body.image_b64 || '');
  if (!slug || !data) return json({ ok: false, error: 'Send a WebP image under 400 KB.' }, 400);
  const stamp = Date.now().toString(36);
  try {
    if (body.kind === 'sponsor') {
      const { data: isAdmin } = await asUser.rpc('kiti_photo_auth');
      if (!isAdmin) throw new Error('Not allowed');
      const path = `sponsor/banner-${stamp}.webp`; await put(path, data);
      return json({ ok: true, url: `${URL_}/storage/v1/object/public/media/${path}` });
    }
    if (body.kind === 'party') {
      const path = `parties/${slug}-${stamp}.webp`; await put(path, data);
      const { data: r, error } = await admin.rpc('kiti_attach_party_logo', { p_slug: slug, p_path: path, p_actor: u.user.id });
      if (error) throw new Error(error.message);
      return json({ ok: true, ...r });
    }
    const path = `leaders/${slug}-${stamp}.webp`; await put(path, data);
    const { data: r, error } = await admin.rpc('kiti_attach_photo', { p_slug: slug, p_path: path, p_source: String(body.source_url || '').slice(0, 500), p_credit: String(body.credit || '').slice(0, 200), p_actor: u.user.id });
    if (error) throw new Error(error.message);
    return json({ ok: true, ...r });
  } catch (e) { return json({ ok: false, error: (e as Error).message }, 500); }
});
