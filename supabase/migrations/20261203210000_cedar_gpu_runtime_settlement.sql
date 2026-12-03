begin;
create function public.cedar_settle_gpu_boot(p_started timestamptz,p_stopped timestamptz)
returns text language plpgsql security definer set search_path = '' as $$
declare
  session public.coach_cost_operations%rowtype;
  seconds bigint;
begin
  if p_started is null or p_stopped is null or p_stopped<=p_started or p_stopped>now() then
    return 'pending';
  end if;
  perform 1 from public.coach_cost_policy where id=1 for update;
  select * into session from public.coach_cost_operations
  where model_key='cedar-chatterbox-vm' and provider='gcp' and status='uncertain'
    and created_at<=p_started and created_at>=p_started-interval '2 minutes'
  order by created_at desc limit 1 for update;
  if not found then
    if exists(select 1 from public.coach_cost_operations where model_key='cedar-chatterbox-vm'
      and status='uncertain' and created_at<now()-interval '10 minutes') then return 'pending'; end if;
    return 'no_session';
  end if;
  -- Include provisioning from the reservation onward. An overrun retains the
  -- original hold and requires operator reconciliation before another boot.
  seconds:=ceil(extract(epoch from p_stopped-session.created_at));
  if seconds>session.seconds_bound then return 'pending'; end if;
  update public.coach_cost_operations
  set status='settled', runtime_seconds=seconds,
    charged_microusd=seconds*second_rate, settled_at=now()
  where id=session.id;
  return 'settled';
end;
$$;
revoke all on function public.cedar_settle_gpu_boot(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.cedar_settle_gpu_boot(timestamptz,timestamptz) to service_role;
commit;
