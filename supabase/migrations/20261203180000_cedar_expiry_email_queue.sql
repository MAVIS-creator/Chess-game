begin;
alter table public.cedar_email_outbox add column if not exists retry_count integer not null default 0 check (retry_count between 0 and 1);
create or replace function public.cedar_publish_expiration_reminders()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  published integer;
begin
  insert into public.cedar_notifications(user_id, kind, title, body, link, dedupe_key)
  select e.user_id, 'plan',
    case when e.expires_at > now() then 'Cedar membership expires soon' else 'Cedar membership expired' end,
    format('%s %s %s UTC. Open Billing to review renewal options.',
      case when e.plan_id = 'master' then 'Cedar Master' else 'Cedar Advanced' end,
      case when e.expires_at > now() then 'expires on' else 'expired on' end,
      to_char(e.expires_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI')),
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

create trigger cedar_enqueue_expiration_email
after insert on public.cedar_notifications
for each row when (new.kind = 'plan' and starts_with(new.dedupe_key, 'cedar_entitlement_expiry:'))
execute function public.cedar_enqueue_membership_email();
commit;
