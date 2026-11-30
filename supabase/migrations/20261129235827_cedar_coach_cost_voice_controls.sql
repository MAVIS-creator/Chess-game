-- ADDITIVE; unapplied to hosted DB. Owner must review caps/rates and enable.
-- Existing request/credit ledger remains authoritative and unchanged.
create table public.coach_cost_policy (
 id integer primary key check(id=1), enabled boolean not null default false,
 monthly_microusd bigint not null default 30000000 check(monthly_microusd between 0 and 30000000),
 emergency_microusd bigint not null default 5000000 check(emergency_microusd>=0),
 daily_microusd bigint not null default 1000000 check(daily_microusd>=0),
 provider_monthly_microusd bigint not null default 15000000 check(provider_monthly_microusd>=0),
 global_concurrency integer not null default 4 check(global_concurrency between 1 and 4)
);
insert into public.coach_cost_policy(id) values(1);
create table public.coach_provider_rates (
 model_key text primary key, provider text not null, model_id text not null,
 input_per_million bigint not null check(input_per_million>=0),
 output_per_million bigint not null check(output_per_million>=0),
 per_second bigint not null default 0 check(per_second>=0),
 source_url text not null, revision text not null, valid_until timestamptz not null,
 enabled boolean not null default false
);
-- No speculative provider prices, voice rights or premium tiers are seeded.
create table public.coach_cost_operations (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id),
 request_key uuid not null, model_key text not null, provider text not null, model_id text not null,
 kind text not null check(kind in ('chat','deep_review','voice','voice_prepare','research')),
 status text not null default 'reserved' check(status in ('reserved','settled','refunded','uncertain')),
 reserved_microusd bigint not null check(reserved_microusd>=0), charged_microusd bigint,
 input_bound integer not null, output_bound integer not null, seconds_bound integer not null,
 input_rate bigint not null, output_rate bigint not null, second_rate bigint not null,
 input_tokens integer, output_tokens integer, audio_seconds numeric, runtime_seconds numeric,
 credit_request_id uuid references public.coach_ai_requests(id),
 created_at timestamptz not null default now(), settled_at timestamptz,
 unique(user_id,request_key)
);
create index coach_cost_month on public.coach_cost_operations(created_at,provider);
create index coach_cost_active on public.coach_cost_operations(user_id) where status='reserved';
alter table public.coach_cost_policy enable row level security;
alter table public.coach_provider_rates enable row level security;
alter table public.coach_cost_operations enable row level security;
revoke all on public.coach_cost_policy,public.coach_provider_rates,public.coach_cost_operations from public,anon,authenticated;
grant select,insert,update on public.coach_cost_policy,public.coach_provider_rates,public.coach_cost_operations to service_role;

create function public.coach_begin_operation(p_user uuid,p_key uuid,p_model text,p_kind text,
 p_input_bound integer,p_output_bound integer,p_seconds_bound integer) returns jsonb
language plpgsql security definer set search_path='' as $$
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
 select * into v_plan from public.coach_plans where id=v_tier and enabled;
 if not found then return jsonb_build_object('allowed',false,'reason','plan_unavailable');end if;
 if p_kind in ('chat','deep_review') then
  select * into mdl from public.coach_models where model_key=p_model and enabled;
  if not found or mdl.provider<>rate.provider or mdl.provider_model<>rate.model_id then return jsonb_build_object('allowed',false,'reason','model_rate_mismatch');end if;
 elsif p_kind in ('voice','voice_prepare') then
  if rate.provider<>'gcp' or not ((p_model='cedar-chatterbox' and rate.model_id='ResembleAI/chatterbox-turbo')
       or (p_model='cedar-kokoro' and rate.model_id='hexgrad/Kokoro-82M')) or v_tier='lite' or p_seconds_bound<1 then return jsonb_build_object('allowed',false,'reason','voice_upgrade_required');end if;
  if p_kind='voice_prepare' and (p_model<>'cedar-kokoro' or p_seconds_bound>45 or p_input_bound<>0 or p_output_bound<>0) then
   return jsonb_build_object('allowed',false,'reason','invalid_preparation_bounds');
  end if;
  select coalesce(sum(seconds_bound),0) into used from public.coach_cost_operations where user_id=p_user and kind in ('voice','voice_prepare') and status='reserved' and (created_at at time zone 'UTC')::date=v_day;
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
end $$;

create function public.coach_finish_operation(p_id uuid,p_outcome text,p_input integer,p_output integer,p_seconds numeric,p_audio_seconds numeric default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare op record; cost bigint; verified boolean; v_day date;
begin
 perform 1 from public.coach_cost_policy where id=1 for update;
 select * into op from public.coach_cost_operations where id=p_id for update;
 if not found then return jsonb_build_object('settled',false);end if;
 if op.status<>'reserved' then return jsonb_build_object('settled',true,'duplicate',true);end if;
 if p_outcome not in ('success','not_sent','uncertain') then raise exception 'Invalid settlement';end if;
 verified:=p_audio_seconds between 0 and op.seconds_bound and p_outcome='success' and p_input between 0 and op.input_bound and p_output between 0 and op.output_bound and p_seconds between 0 and op.seconds_bound;
 if p_outcome='not_sent' then cost:=0;
 elsif verified then cost:=ceil((p_input::numeric*op.input_rate+p_output::numeric*op.output_rate)/1000000)::bigint+ceil(p_seconds*op.second_rate)::bigint;
 else
  cost:=op.reserved_microusd;
  if p_input between 0 and 10000000 and p_output between 0 and 10000000 and p_seconds between 0 and 86400 then
   cost:=greatest(cost,ceil((p_input::numeric*op.input_rate+p_output::numeric*op.output_rate)/1000000)::bigint+ceil(p_seconds*op.second_rate)::bigint);
  end if;
 end if;
 if op.credit_request_id is not null then perform public.coach_settle_ai(op.credit_request_id,p_outcome='success',coalesce(p_output,0));end if;
 if op.kind='voice' and verified then
  v_day:=(op.created_at at time zone 'UTC')::date;
  insert into public.coach_usage_daily(user_id,day_utc) values(op.user_id,v_day) on conflict do nothing;
  update public.coach_usage_daily set voice_seconds=voice_seconds+ceil(p_audio_seconds)::integer where user_id=op.user_id and day_utc=v_day;
 end if;
 update public.coach_cost_operations set status=case when p_outcome='not_sent' then 'refunded' when verified then 'settled' else 'uncertain' end,
 charged_microusd=cost,input_tokens=p_input,output_tokens=p_output,audio_seconds=p_audio_seconds,runtime_seconds=p_seconds,settled_at=now() where id=p_id;
 return jsonb_build_object('settled',true,'charged_microusd',cost,'usage_verified',coalesce(verified,false));
end $$;
revoke all on function public.coach_begin_operation(uuid,uuid,text,text,integer,integer,integer),public.coach_finish_operation(uuid,text,integer,integer,numeric,numeric) from public,anon,authenticated;
grant execute on function public.coach_begin_operation(uuid,uuid,text,text,integer,integer,integer),public.coach_finish_operation(uuid,text,integer,integer,numeric,numeric) to service_role;

create table public.coach_engine_batches(
 user_id uuid not null references auth.users(id), request_key uuid not null,
 status text not null default 'reserved' check(status in ('reserved','completed','failed')),
 created_at timestamptz not null default now(), primary key(user_id,request_key)
);
alter table public.coach_engine_batches enable row level security;
revoke all on public.coach_engine_batches from public,anon,authenticated;
grant select,insert,update on public.coach_engine_batches to service_role;
create function public.coach_begin_batch(p_user uuid,p_key uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.coach_cost_policy where id=1 for update;
 if p_user is null or p_key is null or not exists(select 1 from auth.users where id=p_user) then return jsonb_build_object('allowed',false);end if;
 if exists(select 1 from public.coach_engine_batches where user_id=p_user and (request_key=p_key or status='reserved')) or
 (select count(*) from public.coach_engine_batches where status='reserved')>=2 or
 (select count(*) from public.coach_engine_batches where user_id=p_user and (created_at at time zone 'UTC')::date=(now() at time zone 'UTC')::date)>=2 then return jsonb_build_object('allowed',false);end if;
 insert into public.coach_engine_batches(user_id,request_key) values(p_user,p_key);
 return jsonb_build_object('allowed',true);
end $$;
create function public.coach_finish_batch(p_user uuid,p_key uuid,p_success boolean) returns void language sql security definer set search_path='' as $$
 update public.coach_engine_batches set status=case when p_success then 'completed' else 'failed' end where user_id=p_user and request_key=p_key and status='reserved';
$$;
revoke all on function public.coach_begin_batch(uuid,uuid),public.coach_finish_batch(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.coach_begin_batch(uuid,uuid),public.coach_finish_batch(uuid,uuid,boolean) to service_role;

alter table public.coach_payments add column provider_environment text check(provider_environment in ('sandbox','live'));
alter table public.coach_payments add column provider_charge_id text;
create unique index coach_bachs_charge_identity on public.coach_payments(provider_environment,provider_charge_id) where provider='bachs' and provider_charge_id is not null;
create table public.coach_bachs_events(
 event_id text primary key, payload_sha256 text not null, environment text not null,
 event_type text not null, payment_id uuid references public.coach_payments(id),
 needs_review boolean not null default false, created_at timestamptz not null default now()
);
alter table public.coach_bachs_events enable row level security;
revoke all on public.coach_bachs_events from public,anon,authenticated;
grant select,insert,update on public.coach_bachs_events to service_role;
create function public.coach_reconcile_bachs(p_event text,p_hash text,p_type text,p_checkout text,p_charge text,p_amount bigint,p_currency text,p_environment text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare pay record; old record; result jsonb;
begin
 perform pg_advisory_xact_lock(91387019);
 if p_event !~ '^evt_[a-zA-Z0-9_-]{6,100}$' or p_hash !~ '^[a-f0-9]{64}$' or p_environment not in ('sandbox','live') then raise exception 'Invalid event';end if;
 select * into old from public.coach_bachs_events where event_id=p_event;
 if found then
  if old.payload_sha256<>p_hash or old.environment<>p_environment then raise exception 'Event identity conflict';end if;
  return jsonb_build_object('received',true,'duplicate',true,'needs_review',old.needs_review);
 end if;
 select * into pay from public.coach_payments where provider='bachs' and provider_environment=p_environment and
   ((p_checkout is not null and provider_reference=p_checkout) or (p_checkout is null and p_charge is not null and provider_charge_id=p_charge)) for update;
 if not found then
  -- Provider checkout can race webhook delivery. Ask provider to retry; no loss.
  return jsonb_build_object('retry',true,'reason','payment_not_linked');
 end if;
 if p_type in ('collection.succeeded','collection.failed','checkout.expired') and (pay.amount_minor_units<>p_amount or pay.currency<>p_currency) then raise exception 'Amount/currency mismatch';end if;
 if p_type='collection.succeeded' then
  if pay.status not in ('pending','failed','verified') then raise exception 'Payment state requires owner reconciliation';end if;
  update public.coach_payments set status='verified',provider_event_id=p_event,provider_charge_id=p_charge,reviewed_at=now() where id=pay.id;
  result:=public.coach_fulfill_payment(pay.id);
  if not coalesce((result->>'fulfilled')::boolean,false) then raise exception 'Atomic fulfilment failed';end if;
 elsif p_type in ('collection.failed','checkout.expired') then
  update public.coach_payments set status='failed' where id=pay.id and status='pending' and processed_at is null;
 elsif p_type<>'refund.paid' then raise exception 'Unsupported event';
 end if;
 -- Refunds may be partial or follow spent credits. Queue owner reconciliation;
 -- never invent a wallet reversal, deduct unrelated users or grant new credit.
 insert into public.coach_bachs_events(event_id,payload_sha256,environment,event_type,payment_id,needs_review)
 values(p_event,p_hash,p_environment,p_type,pay.id,p_type='refund.paid');
 return jsonb_build_object('received',true,'processed',p_type<>'refund.paid','needs_review',p_type='refund.paid');
end $$;
revoke all on function public.coach_reconcile_bachs(text,text,text,text,text,bigint,text,text) from public,anon,authenticated;
grant execute on function public.coach_reconcile_bachs(text,text,text,text,text,bigint,text,text) to service_role;

create function public.coach_cost_overview() returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('policy',(select to_jsonb(p) from public.coach_cost_policy p where id=1),
 'encumbered_microusd',(select coalesce(sum(coalesce(charged_microusd,reserved_microusd)),0) from public.coach_cost_operations where created_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC' or status in ('reserved','uncertain')),
 'active',(select count(*) from public.coach_cost_operations where status='reserved'),
 'uncertain',(select count(*) from public.coach_cost_operations where status='uncertain'),
 'rates',(select coalesce(jsonb_agg(jsonb_build_object('model',model_key,'revision',revision,'validUntil',valid_until,'enabled',enabled)),'[]'::jsonb) from public.coach_provider_rates));
$$;
revoke all on function public.coach_cost_overview() from public,anon,authenticated;
grant execute on function public.coach_cost_overview() to service_role;
