begin;
create function public.cedar_notify_membership_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  recipient uuid;
  decision_status text;
  notice_title text;
  notice_body text;
begin
  select t.user_id, d.decision
  into recipient, decision_status
  from public.coach_support_tickets t
  left join public.cedar_membership_decisions d on d.ticket_id = t.id
  where t.id = new.ticket_id
    and t.subject like '[Membership request] %';

  if recipient is null then
    return new;
  end if;

  if new.author_role = 'student' and new.id = new.ticket_id then
    notice_title := 'Membership request received';
    notice_body := 'Cedar will review your request within two to three working days. Follow updates in your private request.';
  elsif new.author_role = 'staff' then
    notice_title := case decision_status
      when 'approved' then 'Membership request approved'
      when 'declined' then 'Membership request declined'
      else 'Cedar replied to your membership request'
    end;
    notice_body := 'Open your private membership request to read the response and any next steps.';
  else
    return new;
  end if;

  insert into public.cedar_notifications(user_id, kind, title, body, link, dedupe_key)
  values (recipient, 'plan', notice_title, notice_body, '/?mode=support', 'cedar_membership_message:' || new.id::text)
  on conflict (dedupe_key) do nothing;
  return new;
end;
$$;
revoke all on function public.cedar_notify_membership_message() from public, anon, authenticated;
create trigger cedar_notify_membership_message
after insert on public.coach_support_messages
for each row execute function public.cedar_notify_membership_message();
commit;
