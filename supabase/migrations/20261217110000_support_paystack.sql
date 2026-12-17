-- Donations through Paystack: shown in "Support us" only after the owner switches it on in admin.
insert into kiti_private.site_settings(key, value, is_public)
values ('support', '{"enabled": false, "paystack_url": "https://paystack.shop/pay/kiti", "label": "Donate with Paystack"}'::jsonb, true)
on conflict (key) do nothing;
