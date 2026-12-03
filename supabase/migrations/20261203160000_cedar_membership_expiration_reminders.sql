begin;
create extension if not exists pg_cron;

create function public.cedar_publish_expiration_reminders()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  published integer;
begin
  insert into public.cedar_notifications(user_id, kind, title, body, link, dedupe_key)
  select e.user_id, 'plan',
    case when e.expires_at > now() then 'Cedar membership expires soon' else 'Cedar membership expired' end,
    case when e.expires_at > now() then 'Your Cedar membership is due to expire within 24 hours. Check Billing for your access details.'
      else 'Your Cedar membership period ended. Check Billing for your current access.' end,
    '/?mode=hub&tab=billing',
    'cedar_entitlement_expiry:' || e.id::text || ':' || extract(epoch from e.expires_at)::text ||
      case when e.expires_at > now() then ':upcoming' else ':expired' end
  from public.coach_entitlements e
  where e.status = 'active' and e.plan_id in ('advanced', 'master')
    and e.starts_at <= now()
    and e.expires_at > now() - interval '24 hours'
    and e.expires_at <= now() + interval '24 hours'
    and not exists (
      select 1 from public.coach_entitlements later
      where later.user_id = e.user_id and later.status = 'active'
        and later.starts_at <= greatest(now(), e.expires_at)
        and later.expires_at > e.expires_at
        and (later.plan_id = e.plan_id or later.plan_id = 'master')
    )
  on conflict (dedupe_key) do nothing;
  get diagnostics published = row_count;
  return published;
end;
$$;
revoke all on function public.cedar_publish_expiration_reminders() from public, anon, authenticated;
select cron.schedule('cedar-membership-expiration-reminders', '7 * * * *',
  'select public.cedar_publish_expiration_reminders()');
commit;
