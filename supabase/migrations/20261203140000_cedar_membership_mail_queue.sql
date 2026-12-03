begin;
create function public.cedar_enqueue_membership_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.cedar_email_outbox(notification_id)
  values (new.id)
  on conflict (notification_id) do nothing;
  return new;
end;
$$;
revoke all on function public.cedar_enqueue_membership_email() from public, anon, authenticated;
create trigger cedar_enqueue_membership_email
after insert on public.cedar_notifications
for each row when (new.kind = 'plan' and new.dedupe_key like 'cedar\_membership\_message:%')
execute function public.cedar_enqueue_membership_email();
commit;
