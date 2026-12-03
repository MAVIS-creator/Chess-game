create unique index if not exists cedar_one_pending_membership_per_plan
  on public.coach_support_tickets (user_id, (split_part(subject, ' · ', 1)))
  where status <> 'resolved' and subject like '[Membership request] %';
