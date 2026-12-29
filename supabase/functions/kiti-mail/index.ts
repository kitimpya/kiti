import {handle} from './mail.mjs';
// Two callers: Supabase Auth (its messages are signed) and Kiti's own timer (it sends a key only the database knows).
Deno.serve((req:Request)=>handle(req,{resend:Deno.env.get('RESEND_API_KEY'),hook:Deno.env.get('SEND_EMAIL_HOOK_SECRET'),url:Deno.env.get('SUPABASE_URL'),anon:Deno.env.get('SUPABASE_ANON_KEY'),service:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}));
