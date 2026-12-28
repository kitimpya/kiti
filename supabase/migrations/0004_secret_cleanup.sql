-- When a website goes away for any reason, also when its owner's account is deleted, its payment secret goes with it.
create or replace function kiti.forget_secrets() returns trigger language plpgsql security definer set search_path='' as $$ begin
  delete from vault.secrets where name in ('kiti_paystack_'||old.id,'kiti_stripe_'||old.id); return old; end $$;
revoke all on function kiti.forget_secrets() from public, anon, authenticated;
create or replace trigger forget_secrets after delete on kiti.sites for each row execute function kiti.forget_secrets();
