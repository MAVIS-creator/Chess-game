-- Unified membership delivery, using the existing SMTP worker. Never print the Vault secret.
create extension if not exists pg_net with schema extensions;
do $$
begin
  if not exists(select 1 from vault.secrets where name='cedar_unified_mail_worker_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'cedar_unified_mail_worker_secret','Internal Cedar membership mail worker authorization');
  end if;
end $$;
create or replace function public.cedar_verify_mail_worker(p_token text)
returns boolean language sql security definer set search_path='' as $$
 select coalesce(length(p_token)=64 and exists(
   select 1 from vault.decrypted_secrets where name='cedar_unified_mail_worker_secret'
   and extensions.digest(decrypted_secret,'sha256')=extensions.digest(p_token,'sha256')
 ),false);
$$;
revoke all on function public.cedar_verify_mail_worker(text) from public,anon,authenticated;
grant execute on function public.cedar_verify_mail_worker(text) to service_role;
create or replace function public.cedar_dispatch_mail(p_notification uuid default null,p_verify boolean default false)
returns bigint language plpgsql security definer set search_path='' as $$
declare token text; request_id bigint;
begin
 if not p_verify and not exists(select 1 from public.cedar_email_outbox
   where status='queued' and (p_notification is null or notification_id=p_notification)
   and (attempted_at is null or attempted_at<now()-interval '15 minutes')) then return null; end if;
 select decrypted_secret into token from vault.decrypted_secrets where name='cedar_unified_mail_worker_secret';
 if token is null or length(token)<>64 then raise exception 'Mail worker token unavailable'; end if;
 select net.http_post(url:='https://krhayreuszwjdvwwwbmf.supabase.co/functions/v1/cedar-expiration-mail'||case when p_verify then '?verify=smtp' else '' end,
 headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||token),
 body:=case when p_notification is null then '{}'::jsonb else jsonb_build_object('notificationId',p_notification) end,
 timeout_milliseconds:=60000) into request_id;
 return request_id;
end $$;
revoke all on function public.cedar_dispatch_mail(uuid,boolean) from public,anon,authenticated;
grant execute on function public.cedar_dispatch_mail(uuid,boolean) to service_role;
-- Enable scheduled dispatch only after the deployed SMTP worker authenticates successfully.
