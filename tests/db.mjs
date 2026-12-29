// A throwaway Postgres in memory, with small stand-ins for Supabase's auth and vault.
import {PGlite} from '@electric-sql/pglite';import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';import fs from 'node:fs';
export const OWNER='99999999-9999-4999-8999-999999999999',OTHER='88888888-8888-4888-8888-888888888888';
export async function freshDb(){
  const db=new PGlite({extensions:{pgcrypto}});
  await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema extensions;create schema vault;
    create table auth.users(id uuid primary key,email text,created_at timestamptz default now(),last_sign_in_at timestamptz,email_confirmed_at timestamptz);insert into auth.users(id,email,email_confirmed_at) values('${OWNER}','owner@example.test',now()),('${OTHER}','boss@example.test',null);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
    grant usage on schema auth,public to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
    create table vault.secrets(id uuid primary key default gen_random_uuid(),name text unique,secret text);create view vault.decrypted_secrets as select id,name,secret decrypted_secret from vault.secrets;
    create function vault.create_secret(s text,n text) returns uuid language sql as $$insert into vault.secrets(secret,name) values(s,n) returning id$$;
    create function vault.update_secret(i uuid,s text) returns void language sql as $$update vault.secrets set secret=s where id=i$$;`);
  for(const f of fs.readdirSync(new URL('../supabase/migrations/',import.meta.url)).sort())await db.exec(fs.readFileSync(new URL('../supabase/migrations/'+f,import.meta.url),'utf8'));
  return db;
}
/** Calls a function the way the website does: as the public ("anon") or as a signed-in person. */
export async function call(db,fn,args={},uid='',claims=''){
  if(!/^[a-z_]+$/.test(fn))throw Error('bad name');const names=Object.keys(args);if(names.some(n=>!/^[a-z_]+$/.test(n)))throw Error('bad arg');
  const vals=names.map(n=>args[n]!==null&&typeof args[n]==='object'&&!(Array.isArray(args[n])&&typeof args[n][0]!=='object')?JSON.stringify(args[n]):args[n]);
  return db.transaction(async t=>{await t.query("select set_config('app.uid',$1,true)",[uid]);await t.query("select set_config('request.jwt.claims',$1,true)",[claims]);await t.exec(`set local role ${uid?'authenticated':'anon'}`);
    return (await t.query(`select public.${fn}(${names.map((n,i)=>`${n}=>$${i+1}`).join(',')}) r`,vals)).rows[0].r});
}
