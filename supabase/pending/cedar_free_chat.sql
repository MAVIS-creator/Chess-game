-- Pending: replace staged paid model rates with verified free-only routes.
-- Keep cost policy OFF, stage rates disabled and expired until owner verification.
-- No wallet, usage, ledger, membership or historical operation mutations.
begin;
select id from public.coach_cost_policy where id=1 for update;
DO $guard$
BEGIN
 IF (select enabled from public.coach_cost_policy where id=1) is distinct from false THEN RAISE EXCEPTION 'Disable cost policy first'; END IF;
 IF exists(select 1 from public.coach_cost_operations where status='reserved') THEN RAISE EXCEPTION 'Drain active operations first'; END IF;
 IF to_regprocedure('public.coach_owner_ultra(uuid)') is null THEN RAISE EXCEPTION 'Owner migration required'; END IF;
 IF (select count(*) from public.coach_models where model_key in ('cedar-lite','cedar-deep','cedar-master','cedar-flash'))<>4 THEN RAISE EXCEPTION 'Registry missing'; END IF;
END $guard$;
update public.coach_models set provider='groq',provider_model='openai/gpt-oss-20b',display_name='Cedar Lite · GPT-OSS 20B',enabled=false where model_key='cedar-lite';
update public.coach_models set provider='groq',provider_model='openai/gpt-oss-120b',display_name='Cedar Deep · GPT-OSS 120B',enabled=false where model_key='cedar-deep';
update public.coach_models set provider='openrouter',provider_model='openrouter/free',display_name='Cedar Master · Free Model Router',enabled=false where model_key='cedar-master';
update public.coach_models set enabled=false where model_key='cedar-flash';
update public.coach_provider_rates set enabled=false where model_key in ('cedar-flash','cedar-vertex-research');
insert into public.coach_provider_rates(model_key,provider,model_id,input_per_million,output_per_million,per_second,source_url,revision,valid_until,enabled)
values
 ('cedar-lite','groq','openai/gpt-oss-20b',0,0,0,'https://console.groq.com/docs/rate-limits','free-plan-staged-owner-confirmation-required',now(),false),
 ('cedar-deep','groq','openai/gpt-oss-120b',0,0,0,'https://console.groq.com/docs/rate-limits','free-plan-staged-owner-confirmation-required',now(),false),
 ('cedar-master','openrouter','openrouter/free',0,0,0,'https://openrouter.ai/openrouter/free','free-router-staged-reverify-before-enable',now(),false)
on conflict(model_key) do update set provider=excluded.provider,model_id=excluded.model_id,input_per_million=0,output_per_million=0,per_second=0,source_url=excluded.source_url,revision=excluded.revision,valid_until=excluded.valid_until,enabled=false;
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
  -- Free chat is the only zero-dollar exception, and must never accept a paid
  -- model, arbitrary zero rate, nonzero runtime charge or empty token envelope.
  if not ((p_model='cedar-lite' and rate.provider='groq' and rate.model_id='openai/gpt-oss-20b')
       or (p_model='cedar-deep' and rate.provider='groq' and rate.model_id='openai/gpt-oss-120b')
       or (p_model='cedar-master' and rate.provider='openrouter' and rate.model_id='openrouter/free'))
     or rate.input_per_million<>0 or rate.output_per_million<>0 or rate.per_second<>0
     or p_seconds_bound<>0 or p_input_bound<1 or p_output_bound<1 then
   return jsonb_build_object('allowed',false,'reason','free_chat_required');end if;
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
 if cost<1 and p_kind not in ('chat','deep_review') then return jsonb_build_object('allowed',false,'reason','positive_cost_required');end if;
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
revoke all on function public.coach_begin_operation(uuid,uuid,text,text,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.coach_begin_operation(uuid,uuid,text,text,integer,integer,integer) to service_role;
commit;
