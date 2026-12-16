import { initShell, $, esc, rpc, supa, currentUser, openSignIn, openReport, toast, icon } from './common.js';
initShell();
$('#joinBtn')?.addEventListener('click', () => { location.href = '/#join'; });
const root = $('#accountRoot');

async function render() {
  const client = await supa();
  await client.auth.getSession(); // completes a sign-in redirect if present
  const user = await currentUser();
  if (!user) {
    root.innerHTML = `<p class="prose">You are not signed in. Browsing does not need an account.</p><p><button class="btn lime" id="signInBtn" type="button">${icon('log-in')}Sign in</button></p>`;
    $('#signInBtn').addEventListener('click', () => openSignIn());
    return;
  }
  let me = null; try { me = await rpc('kiti_me', {}, { auth: true }); } catch {}
  const verified = !!(user.email_confirmed_at || user.phone_confirmed_at);
  const roles = me?.roles || [];
  root.innerHTML = `
    <table class="facts-table"><tbody>
      <tr><th scope="row">Signed in as</th><td>${esc(user.email || user.phone || 'account')}</td></tr>
      <tr><th scope="row">Verified</th><td>${verified ? 'Yes. This confirms you control this address. It does not prove citizenship or voter registration.' : 'Not yet. Open the link in your email.'}</td></tr>
      <tr><th scope="row">Participation rules</th><td>${me?.profile?.accepted_terms_at ? `Accepted ${esc(new Date(me.profile.accepted_terms_at).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' }))}` : `<label class="check"><input type="checkbox" id="acceptRules"> I accept the <a href="/methodology/">methodology</a>, <a href="/terms/">terms</a> and <a href="/privacy/">privacy policy</a>.</label>`}</td></tr>
      <tr><th scope="row">Aspirant profiles</th><td>${(me?.aspirant_profiles || []).map(a => `${esc(a.name)} · ${esc(a.approval)}`).join('<br>') || 'None'}</td></tr>
      ${roles.length ? `<tr><th scope="row">Staff roles</th><td>${roles.map(esc).join(', ')} · <a href="/admin/">Open administration</a></td></tr>` : ''}
    </tbody></table>
    <div class="actions" style="margin-top:14px">
      <button class="btn ghost" id="deleteReq" type="button">Request account deletion</button>
      <button class="btn" id="signOutBtn" type="button">${icon('log-out')}Sign out</button>
    </div>`;
  $('#acceptRules')?.addEventListener('change', async e => {
    if (!e.target.checked) return;
    try { await rpc('kiti_accept_terms', {}, { auth: true }); toast('Thank you.'); render(); } catch (err) { toast(err.message); e.target.checked = false; }
  });
  $('#signOutBtn').addEventListener('click', async () => { await client.auth.signOut(); location.reload(); });
  $('#deleteReq').addEventListener('click', () => openReport({ targetType: 'site', targetRef: 'account-deletion', title: 'Delete my account and personal data' }));
}
render().catch(e => { root.innerHTML = `<p class="dim">Account services could not load. ${esc(e.message)}</p>`; });
