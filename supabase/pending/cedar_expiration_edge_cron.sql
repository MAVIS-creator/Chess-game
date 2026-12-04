-- Run after the Edge Function has delivered a controlled test reminder.
-- Store the same random secret as CEDAR_EXPIRATION_CRON_SECRET in Edge secrets
-- and under cedar_expiration_cron_secret in Supabase Vault.
begin;
create extension if not exists pg_net with schema extensions;

do $$
begin
  if not exists (
    select 1 from vault.decrypted_secrets
    where name = 'cedar_expiration_cron_secret' and length(decrypted_secret) >= 32
  ) then
    raise exception 'Configure the expiration runner secret in Vault first';
  end if;
end;
$$;

-- This job only delivers mail. Keep the existing ten-minute publication job
-- and its 20% threshold as the source of eligible notifications.
select cron.schedule(
  'cedar-membership-expiration-email-delivery',
  '2-59/10 * * * *',
  $job$
    select net.http_post(
      url := 'https://krhayreuszwjdvwwwbmf.supabase.co/functions/v1/cedar-expiration-mail',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || decrypted_secret
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000
    )
    from vault.decrypted_secrets
    where name = 'cedar_expiration_cron_secret' and length(decrypted_secret) >= 32;
  $job$
);
commit;
