-- Prepared against the actual hosted accounting RPC definitions, 2026-12-01.
-- NOT APPLIED. Run only after backup/restore and isolated regression testing.
-- Ultra is a private owner presentation of the existing master accounting tier.
-- No public plan activation, prices, credit balance changes or cost policy changes.
begin;
create or replace function public.coach_owner_ultra(p_user uuid)
-- Narrow verified-owner lookup: service_role cannot read auth.users directly.
-- Return only a boolean; keep execute restricted to service_role.
returns boolean language sql stable security definer set search_path = '' as $owner_check$
 select exists(
   select 1 from public.coach_admin_roles r join auth.users u on u.id=r.user_id
   where r.user_id=p_user and r.role='owner' and u.email_confirmed_at is not null
 );
$owner_check$;
revoke all on function public.coach_owner_ultra(uuid) from public, anon, authenticated;
grant execute on function public.coach_owner_ultra(uuid) to service_role;

CREATE OR REPLACE FUNCTION public.coach_begin_operation(p_user uuid, p_key uuid, p_model text, p_kind text, p_input_bound integer, p_output_bound integer, p_seconds_bound integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare pol record; rate record; mdl record; v_tier text; v_plan record; cost bigint; op uuid; credit jsonb; used bigint; v_day date := (now() at time zone 'UTC')::date;
begin
 -- All reservations/settlements lock the same row first: cross-worker atomic cap.
 select * into pol from public.coach_cost_policy where id=1 for update;
 if not found or not pol.enabled then return jsonb_build_object('allowed',false,'reason','cost_policy_disabled');end if;
 if p_user is null or p_key is null or p_kind not in ('chat','deep_review','voice','voice_prepare','research') or
  p_input_bound is null or p_output_bound is null or p_seconds_bound is null or p_input_bound not between 0 and 16000 or p_output_bound not between 0 and 1200 or p_seconds_bound not between 0 and 120 then
  return jsonb_build_object('allowed',false,'reason','invalid_bounds');end if;
 if exists(select 1 from public.coach_cost_operations where user_id=p_user and request_key=p_key) then
  return jsonb_build_object('allowed',false,'reason','request_already_used');end if;
 if not exists(select 1 from auth.users where id=p_user) or exists(select 1 from public.cedar_account_restrictions where user_id=p_user and lifted_at is null and (expires_at is null or expires_at>now()) and scope in ('site','coach_arena')) or exists(select 1 from public.coach_suspensions where user_id=p_user and revoked_at is null and (expires_at is null or expires_at>now())) then
  return jsonb_build_object('allowed',false,'reason','account_unavailable');end if;
 select * into rate from public.coach_provider_rates where model_key=p_model and enabled and valid_until>now();
 if not found then return jsonb_build_object('allowed',false,'reason','verified_rate_required');end if;
 select coalesce((select e.plan_id from public.coach_entitlements e join public.coach_plans p on p.id=e.plan_id and p.enabled where e.user_id=p_user and e.status='active' and e.starts_at<=now() and e.expires_at>now() order by case e.plan_id when 'master' then 3 when 'advanced' then 2 else 1 end desc limit 1),'lite') into v_tier;
 if public.coach_owner_ultra(p_user) then v_tier:='master'; end if;
 select * into v_plan from public.coach_plans where id=v_tier and (enabled or (v_tier='master' and public.coach_owner_ultra(p_user)));
 if not found then return jsonb_build_object('allowed',false,'reason','plan_unavailable');end if;
 if p_kind in ('chat','deep_review') then
  select * into mdl from public.coach_models where model_key=p_model and enabled;
  if not found or mdl.provider<>rate.provider or mdl.provider_model<>rate.model_id then return jsonb_build_object('allowed',false,'reason','model_rate_mismatch');end if;
 elsif p_kind in ('voice','voice_prepare') then
  if rate.provider<>'gcp' or not ((p_model='cedar-chatterbox' and rate.model_id='ResembleAI/chatterbox-turbo')
       or (p_model='cedar-kokoro' and rate.model_id='hexgrad/Kokoro-82M')) or v_tier='lite' or (p_model='cedar-chatterbox' and v_tier<>'master') or p_seconds_bound<1 then return jsonb_build_object('allowed',false,'reason','voice_upgrade_required');end if;
  if p_kind='voice_prepare' and (p_model<>'cedar-kokoro' or p_seconds_bound>45 or p_input_bound<>0 or p_output_bound<>0) then
   return jsonb_build_object('allowed',false,'reason','invalid_preparation_bounds');
  end if;
  select coalesce(sum(seconds_bound),0) into used from public.coach_cost_operations where user_id=p_user and kind in ('voice','voice_prepare') and status in ('reserved','uncertain') and (created_at at time zone 'UTC')::date=v_day;
  if used+p_seconds_bound+coalesce((select voice_seconds from public.coach_usage_daily where user_id=p_user and day_utc=v_day),0)>v_plan.daily_voice_seconds then return jsonb_build_object('allowed',false,'reason','voice_limit');end if;
 elsif p_model<>'cedar-vertex-research' or rate.provider<>'vertex' or rate.model_id<>'gemini-2.5-flash' or p_seconds_bound<>1 or v_tier='lite' then return jsonb_build_object('allowed',false,'reason','research_upgrade_required');
 end if;
 -- Expired reservations stay encumbered, never automatically refund unknown usage.
 -- Preparation counts against global capacity, but may never occupy its last slot.
 if (select count(*) from public.coach_cost_operations where status='reserved')>=
      pol.global_concurrency-(case when p_kind='voice_prepare' then 1 else 0 end) or
    (p_kind<>'voice_prepare' and exists(select 1 from public.coach_cost_operations where user_id=p_user and kind<>'voice_prepare' and status='reserved')) or
    (p_kind in ('voice','voice_prepare') and exists(select 1 from public.coach_cost_operations where kind in ('voice','voice_prepare') and status='reserved')) then
  return jsonb_build_object('allowed',false,'reason','concurrency_limit');
 end if;
 cost:=ceil((p_input_bound::numeric*rate.input_per_million+p_output_bound::numeric*rate.output_per_million)/1000000)::bigint+p_seconds_bound::bigint*rate.per_second;
 if cost<1 then return jsonb_build_object('allowed',false,'reason','positive_cost_required');end if;
 select coalesce(sum(coalesce(charged_microusd,reserved_microusd)),0) into used from public.coach_cost_operations where (created_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC' or status in ('reserved','uncertain'));
 if used+cost>pol.monthly_microusd-pol.emergency_microusd then return jsonb_build_object('allowed',false,'reason','monthly_cost_limit');end if;
 select coalesce(sum(coalesce(charged_microusd,reserved_microusd)),0) into used from public.coach_cost_operations where (created_at at time zone 'UTC')::date=v_day;
 if used+cost>pol.daily_microusd then return jsonb_build_object('allowed',false,'reason','daily_cost_limit');end if;
 select coalesce(sum(coalesce(charged_microusd,reserved_microusd)),0) into used from public.coach_cost_operations where provider=rate.provider and (created_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC' or status in ('reserved','uncertain'));
 if used+cost>pol.provider_monthly_microusd then return jsonb_build_object('allowed',false,'reason','provider_cost_limit');end if;
 if p_kind in ('chat','deep_review') then
  credit:=public.coach_reserve_ai(p_user,p_key,p_model,p_kind);
  if not coalesce((credit->>'allowed')::boolean,false) then return credit;end if;
 end if;
 insert into public.coach_cost_operations(user_id,request_key,model_key,provider,model_id,kind,reserved_microusd,input_bound,output_bound,seconds_bound,input_rate,output_rate,second_rate,credit_request_id)
 values(p_user,p_key,p_model,rate.provider,rate.model_id,p_kind,cost,p_input_bound,p_output_bound,p_seconds_bound,rate.input_per_million,rate.output_per_million,rate.per_second,(credit->>'request_id')::uuid) returning id into op;
 return coalesce(credit,'{}'::jsonb)||jsonb_build_object('allowed',true,'operation_id',op,'reserved_microusd',cost,'tier',v_tier);
end $function$;

CREATE OR REPLACE FUNCTION public.coach_reserve_ai(p_user uuid, p_request_key uuid, p_model text, p_kind text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_now timestamptz := now(); v_day date := (now() at time zone 'UTC')::date;
 v_tier text := 'lite'; v_plan record; v_model record; v_wallet record;
 v_usage record; v_global record; v_req uuid; v_granted uuid; v_cost bigint;
 v_bonus_available bigint:=0; v_to_debit bigint:=0; v_row record; v_piece bigint;
begin
 if p_user is null or p_request_key is null or p_kind not in ('chat','deep_review') then
   return jsonb_build_object('allowed',false,'reason','invalid_request');
 end if;
 if exists(select 1 from public.cedar_account_restrictions s where s.user_id=p_user
   and s.lifted_at is null and (s.expires_at is null or s.expires_at>v_now)
   and s.scope in ('site','coach_arena')) or
  exists(select 1 from public.coach_suspensions s where s.user_id=p_user
   and s.revoked_at is null and (s.expires_at is null or s.expires_at>v_now)) then
   return jsonb_build_object('allowed',false,'reason','account_suspended');
 end if;
 if not exists(select 1 from auth.users where id=p_user) then
   return jsonb_build_object('allowed',false,'reason','user_not_found');
 end if;
 select e.plan_id into v_tier from public.coach_entitlements e
 join public.coach_plans p on p.id=e.plan_id and p.enabled=true
 where e.user_id=p_user and e.status='active' and e.starts_at<=v_now and e.expires_at>v_now
 order by case e.plan_id when 'master' then 3 when 'advanced' then 2 else 1 end desc, e.expires_at desc limit 1;
 v_tier:=coalesce(v_tier,'lite');
 if public.coach_owner_ultra(p_user) then v_tier:='master'; end if;
 select * into v_plan from public.coach_plans where id=v_tier and (enabled or (v_tier='master' and public.coach_owner_ultra(p_user)));
 if not found then return jsonb_build_object('allowed',false,'reason','plan_unavailable'); end if;
 select * into v_model from public.coach_models where model_key=p_model and enabled=true;
 if not found then return jsonb_build_object('allowed',false,'reason','model_unavailable'); end if;
 if (case v_tier when 'master' then 3 when 'advanced' then 2 else 1 end)
    < (case v_model.min_tier when 'master' then 3 when 'advanced' then 2 else 1 end) then
    return jsonb_build_object('allowed',false,'reason','upgrade_required');
 end if;
 insert into public.coach_wallets(user_id) values(p_user) on conflict do nothing;
 select * into v_wallet from public.coach_wallets where user_id=p_user for update;
 if exists (select 1 from public.coach_ai_requests
            where user_id=p_user and request_key=p_request_key) then
   return jsonb_build_object('allowed',false,'reason','request_already_used');
 end if;
 -- Free/paid plan's daily grant happens at most once, protected by locked wallet.
 -- Recognize historical tier-specific keys as well as the new stable key.
 -- The locked wallet serializes this check and grant for each user.
 if not exists(select 1 from public.coach_credit_ledger where user_id=p_user and event_type='daily_grant'
   and (idempotency_key='daily:' || p_user::text || ':' || v_day::text
   or idempotency_key like 'daily:' || p_user::text || ':' || v_day::text || ':%')) then
   insert into public.coach_credit_ledger(user_id,delta,event_type,idempotency_key)
   values(p_user,v_plan.daily_credit_grant,'daily_grant','daily:' || p_user::text || ':' || v_day::text)
   on conflict(idempotency_key) do nothing returning id into v_granted;
 end if;
 if v_granted is not null then
   update public.coach_wallets set available_credits=available_credits+v_plan.daily_credit_grant,
      updated_at=now() where user_id=p_user;
 end if;
 select * into v_wallet from public.coach_wallets where user_id=p_user;
 insert into public.coach_usage_daily(user_id,day_utc) values(p_user,v_day)
  on conflict do nothing;
 select * into v_usage from public.coach_usage_daily where user_id=p_user and day_utc=v_day for update;
 if v_usage.ai_messages>=v_plan.daily_chat_limit then
   return jsonb_build_object('allowed',false,'reason','daily_chat_limit','used',v_usage.ai_messages,
       'limit',v_plan.daily_chat_limit,'balance',v_wallet.available_credits);
 end if;
 if p_kind='deep_review' and v_usage.deep_reviews>=v_plan.daily_deep_reviews then
   return jsonb_build_object('allowed',false,'reason','daily_deep_review_limit');
 end if;
 v_cost:=v_model.credit_cost + case when p_kind='deep_review' then 1 else 0 end;
 select coalesce(sum(credits_remaining),0) into v_bonus_available
 from public.coach_bonus_credits
 where user_id=p_user and expires_at>v_now and credits_remaining>0;
 if v_wallet.available_credits+v_bonus_available<v_cost then
   return jsonb_build_object('allowed',false,'reason','insufficient_credits',
      'balance',v_wallet.available_credits+v_bonus_available,'required',v_cost);
 end if;
 select * into v_global from public.coach_global_ai_budget where id=1 for update;
 if v_global.day_utc<>v_day then
   update public.coach_global_ai_budget set day_utc=v_day,daily_requests=0 where id=1;
   v_global.daily_requests:=0;
 end if;
 if v_global.month_utc<>date_trunc('month',v_day)::date then
   update public.coach_global_ai_budget set month_utc=date_trunc('month',v_day)::date,monthly_requests=0 where id=1;
   v_global.monthly_requests:=0;
 end if;
 if v_global.daily_requests>=v_global.daily_ceiling or
    v_global.monthly_requests>=v_global.monthly_ceiling then
    return jsonb_build_object('allowed',false,'reason','global_budget_limit');
 end if;
 insert into public.coach_ai_requests(user_id,request_key,tier_id,model_key,kind,credits)
 values(p_user,p_request_key,v_tier,p_model,p_kind,v_cost) returning id into v_req;
 v_to_debit:=v_cost;
 for v_row in select id,credits_remaining from public.coach_bonus_credits
   where user_id=p_user and expires_at>v_now and credits_remaining>0
   order by expires_at,id for update
 loop
   exit when v_to_debit<=0;
   v_piece:=least(v_to_debit,v_row.credits_remaining);
   update public.coach_bonus_credits set credits_remaining=credits_remaining-v_piece where id=v_row.id;
   insert into public.coach_ai_bonus_spending(request_id,bonus_id,credits)
     values(v_req,v_row.id,v_piece);
   v_to_debit:=v_to_debit-v_piece;
 end loop;
 update public.coach_wallets set available_credits=available_credits-v_to_debit,updated_at=now()
 where user_id=p_user;
 insert into public.coach_credit_ledger(user_id,delta,event_type,idempotency_key,reference_id)
 values(p_user,-v_cost,'ai_usage','ai:'||v_req::text,v_req::text);
 update public.coach_usage_daily set ai_messages=ai_messages+1,
 deep_reviews=deep_reviews+case when p_kind='deep_review' then 1 else 0 end,
 updated_at=now() where user_id=p_user and day_utc=v_day;
 update public.coach_global_ai_budget set daily_requests=daily_requests+1,
 monthly_requests=monthly_requests+1,updated_at=now() where id=1;
 return jsonb_build_object('allowed',true,'request_id',v_req,'tier',v_tier,
   'model',p_model,'credit_cost',v_cost,'balance',v_wallet.available_credits+v_bonus_available-v_cost,
   'messages_used',v_usage.ai_messages+1,'messages_limit',v_plan.daily_chat_limit);
end $function$;

-- Preserve and explicitly enforce service-only RPC access.
revoke all on function public.coach_begin_operation(uuid,uuid,text,text,integer,integer,integer) from public, anon, authenticated;
grant execute on function public.coach_begin_operation(uuid,uuid,text,text,integer,integer,integer) to service_role;
revoke all on function public.coach_reserve_ai(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.coach_reserve_ai(uuid,uuid,text,text) to service_role;
commit;
