begin;
create table public.cedar_membership_decisions (
  ticket_id uuid primary key references public.coach_support_tickets(id),
  actor_id uuid not null,
  decision text not null check (decision in ('approved', 'declined')),
  grant_reference text,
  created_at timestamptz not null default now()
);
alter table public.cedar_membership_decisions enable row level security;
revoke all on public.cedar_membership_decisions from public, anon, authenticated;
grant select on public.cedar_membership_decisions to service_role;

create function public.cedar_review_membership(
  p_actor uuid, p_ticket uuid, p_decision text, p_hours integer, p_message text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  ticket public.coach_support_tickets%rowtype;
  plan text;
  result jsonb;
begin
  if not exists (select 1 from public.coach_admin_roles where user_id = p_actor and role = 'owner') then
    return jsonb_build_object('ok', false, 'reason', 'Owner access required');
  end if;
  if p_decision is null or p_decision not in ('approved', 'declined', 'information')
    or p_message is null or length(btrim(p_message)) not between 10 and 1500
    or (p_decision = 'approved' and (p_hours is null or p_hours not between 1 and 8760)) then
    return jsonb_build_object('ok', false, 'reason', 'Provide a response and valid grant duration');
  end if;

  select * into ticket from public.coach_support_tickets where id = p_ticket for update;
  plan := case split_part(ticket.subject, ' · ', 1)
    when '[Membership request] Cedar Advanced' then 'advanced'
    when '[Membership request] Cedar Master' then 'master'
  end;
  if plan is null or ticket.user_id = p_actor or not exists (
    select 1 from public.coach_support_messages where ticket_id = p_ticket and author_role = 'student'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'Membership request unavailable');
  end if;
  if ticket.status = 'resolved' or exists (
    select 1 from public.cedar_membership_decisions where ticket_id = p_ticket
  ) or (p_decision = 'information' and ticket.status = 'awaiting_student') then
    return jsonb_build_object('ok', false, 'reason', 'Request has already been reviewed');
  end if;

  if p_decision = 'approved' then
    result := public.coach_admin_mutation(p_actor, ticket.user_id, 'grant_plan',
      'Complimentary membership request ' || p_ticket::text, p_ticket, 0, p_hours, plan);
    if not coalesce((result->>'ok')::boolean, false) then
      return coalesce(result, jsonb_build_object('ok', false));
    end if;
  end if;
  if p_decision <> 'information' then
    insert into public.cedar_membership_decisions(ticket_id, actor_id, decision, grant_reference)
    values (p_ticket, p_actor, p_decision, result->>'reference');
  end if;
  insert into public.coach_support_messages(ticket_id, author_id, author_role, message)
  values (p_ticket, p_actor, 'staff', case p_decision
    when 'approved' then 'Complimentary membership approved and activated.'
    when 'declined' then 'Membership request declined.'
    else 'Additional information requested.'
  end || E'\n\n' || btrim(p_message));
  update public.coach_support_tickets
  set status = case when p_decision = 'information' then 'awaiting_student' else 'resolved' end,
      updated_at = now()
  where id = p_ticket;
  insert into public.cedar_admin_audit(actor_id, target_user_id, action, reason, details)
  values (p_actor, ticket.user_id, 'membership_request_review', 'Membership request reviewed',
    jsonb_build_object('ticketId', p_ticket, 'decision', p_decision, 'hours', p_hours));
  return jsonb_build_object('ok', true, 'reference', result->>'reference');
end;
$$;
revoke all on function public.cedar_review_membership(uuid, uuid, text, integer, text) from public, anon, authenticated;
grant execute on function public.cedar_review_membership(uuid, uuid, text, integer, text) to service_role;
commit;
