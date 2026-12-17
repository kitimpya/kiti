// Public configuration. Only publishable values belong here: this file is served to browsers.
// Never put a service-role key, database password or other secret in this file.
export const CONFIG = {
  SITE_URL: 'https://www.kiti.co.ke',
  SUPABASE_URL: 'https://cdkcgetxhceuuzlrokle.supabase.co',
  // Publishable (anon) key. Safe to expose: every table is private and the API only
  // exposes the read-only and permission-checked functions listed in docs/API.md.
  SUPABASE_KEY: 'sb_publishable_BjswG4jrxJD4xb6RNTcIrQ_wHjyehbI',
  SUPABASE_JS: 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm',
  // Fill these in when the accounts exist. Empty values hide the related UI.
  MPESA: { type: 'till', number: '', name: '' },     // e.g. { type: 'paybill', number: '123456', account: 'KITI' }
  GOOGLE_SIGN_IN: false,                              // set true after enabling Google in Supabase Auth
  ADSENSE_CLIENT: '',                                 // ca-pub-... after AdSense approval
  REVEAL_FALLBACK: '20:00'                            // used only if settings cannot load
};
