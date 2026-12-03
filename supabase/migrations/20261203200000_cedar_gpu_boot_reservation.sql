begin;
create function public.cedar_reserve_gpu_boot(p_user uuid, p_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  policy public.coach_cost_policy%rowtype;
  rate public.coach_provider_rates%rowtype;
  max_seconds constant integer := 600;
  charge bigint;
  previous record;
  start_of_month timestamptz := date_trunc('month', now(), 'UTC');
  start_of_day timestamptz := date_trunc('day', now(), 'UTC');
begin
  select * into policy from public.coach_cost_policy where id=1 for update;
  if not found or not policy.enabled or p_user is null or p_key is null then
    return jsonb_build_object('allowed',false,'reason','cost_policy_disabled');
  end if;
  if not (coalesce(public.coach_owner_ultra(p_user), false) or exists (
    select 1 from public.coach_entitlements e join public.coach_plans plan on plan.id=e.plan_id
    where e.user_id=p_user and e.plan_id='master' and plan.enabled and plan.daily_voice_seconds>0
      and e.status='active' and e.starts_at<=now() and e.expires_at>now()
  )) or exists (
    select 1 from public.cedar_account_restrictions where user_id=p_user
    and scope in ('site','coach_arena') and lifted_at is null and (expires_at is null or expires_at>now())
  ) or exists (
    select 1 from public.coach_suspensions where user_id=p_user
    and revoked_at is null and (expires_at is null or expires_at>now())
  ) then
    return jsonb_build_object('allowed',false,'reason','voice_upgrade_required');
  end if;

  select * into rate from public.coach_provider_rates where model_key='cedar-chatterbox-vm'
    and provider='gcp' and model_id='n1-standard-4+nvidia-tesla-t4'
    and enabled and valid_until>now() and per_second>0;
  if not found then return jsonb_build_object('allowed',false,'reason','verified_rate_required'); end if;
  select id, created_at into previous from public.coach_cost_operations
    where model_key=rate.model_key and status='uncertain'
    order by created_at desc limit 1;
  if found and previous.created_at>now()-make_interval(secs=>max_seconds) then
    return jsonb_build_object('allowed',true,'shared',true);
  end if;

  charge := max_seconds*rate.per_second;
  if (select coalesce(sum(coalesce(charged_microusd,reserved_microusd)),0) from public.coach_cost_operations
      where created_at>=start_of_month or status in ('reserved','uncertain'))+charge
      > policy.monthly_microusd-policy.emergency_microusd then
    return jsonb_build_object('allowed',false,'reason','monthly_cost_limit');
  end if;
  if (select coalesce(sum(coalesce(charged_microusd,reserved_microusd)),0) from public.coach_cost_operations
      where created_at>=start_of_day)+charge > policy.daily_microusd then
    return jsonb_build_object('allowed',false,'reason','daily_cost_limit');
  end if;
  if (select coalesce(sum(coalesce(charged_microusd,reserved_microusd)),0) from public.coach_cost_operations
      where provider=rate.provider and (created_at>=start_of_month or status in ('reserved','uncertain')))+charge
      > policy.provider_monthly_microusd then
    return jsonb_build_object('allowed',false,'reason','provider_cost_limit');
  end if;

  -- Keep the full-session hold until trusted VM runtime telemetry reconciles it.
  insert into public.coach_cost_operations(user_id,request_key,model_key,provider,model_id,kind,status,
    reserved_microusd,input_bound,output_bound,seconds_bound,input_rate,output_rate,second_rate)
  values(p_user,p_key,rate.model_key,rate.provider,rate.model_id,'voice_prepare','uncertain',
    charge,0,0,max_seconds,0,0,rate.per_second) on conflict (user_id,request_key) do nothing;
  if not found then return jsonb_build_object('allowed',false,'reason','request_already_used'); end if;
  return jsonb_build_object('allowed',true,'shared',false);
end;
$$;
revoke all on function public.cedar_reserve_gpu_boot(uuid,uuid) from public,anon,authenticated;
grant execute on function public.cedar_reserve_gpu_boot(uuid,uuid) to service_role;
commit;
