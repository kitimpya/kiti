// Emails a newly submitted nomination to the site owner. The recipient is fixed in the
// database; callers can only trigger a send for a nomination created in the last hour that
// has not been sent, so this cannot be used to send arbitrary email.
// Deployed with verify_jwt = false.
import { createClient } from 'npm:@supabase/supabase-js@2';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, authorization, apikey', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const SEAT: Record<string, string> = { president: 'President', governor: 'Governor', senator: 'Senator', woman_rep: 'Woman Representative', mp: 'Member of Parliament', mca: 'Member of County Assembly' };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
  try {
    const { id } = await req.json();
    if (!Number.isInteger(id)) return json({ ok: false }, 400);
    const { data: job, error } = await admin.rpc('kiti_mail_job', { p_id: id });
    if (error) return json({ ok: false }, 500);
    if (!job) return json({ ok: true, skipped: true });
    const n = job.nomination;
    const rows: [string, unknown][] = [
      ['Nominee', n.nominee_name], ['Seat', SEAT[n.seat] || n.seat], ['Area', `${n.area} (${n.area_code})${n.county && n.county !== n.area ? ', ' + n.county + ' County' : ''}`],
      ['Party', n.party || 'Not given'], ['Nominee contact', n.nominee_contact || 'Not given'], ['Why', n.reason || 'Not given'],
      ['Nominated by', n.nominator_name], ['Nominator email', n.nominator_email], ['Nominator phone', n.nominator_phone || 'Not given'], ['Received', n.created_at]];
    const html = `<h2 style="font-family:sans-serif">New aspirant nomination #${n.id}</h2><table style="font-family:sans-serif;border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#555;vertical-align:top"><b>${esc(k)}</b></td><td style="padding:6px 0;white-space:pre-wrap">${esc(v)}</td></tr>`).join('')}</table><p style="font-family:sans-serif;color:#777">Manage nominations at https://kiti.co.ke/admin/ . Reply to this email to contact the nominator.</p>`;
    const text = rows.map(([k, v]) => `${k}: ${v}`).join('\n');
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${job.key}`, 'Content-Type': 'application/json', 'Idempotency-Key': `kiti-nomination-${n.id}` },
      body: JSON.stringify({ from: job.from, to: [job.to], reply_to: n.nominator_email, subject: `KITI nomination: ${n.nominee_name} for ${SEAT[n.seat] || n.seat}, ${n.area}`, html, text }) });
    if (!r.ok) { await admin.rpc('kiti_mail_failed', { p_id: id }); return json({ ok: false, status: r.status }, 502); }
    return json({ ok: true });
  } catch { return json({ ok: false }, 400); }
});
