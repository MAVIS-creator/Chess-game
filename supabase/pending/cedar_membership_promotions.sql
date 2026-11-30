-- Prepared additive migration. Stage with the official CLI, backup and restore validation before applying.
-- All caller identities come from server-verified sessions; only service_role may invoke these RPCs.
create table public.cedar_promotions (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  code_hint text not null check (length(code_hint)=4),
  label text not null check (length(label) between 3 and 100),
  kind text not null check (kind in ('plan','credits')),
  plan_id text references public.coach_plans(id),
  credits integer not null default 0,
  duration_hours integer not null check (duration_hours between 1 and 720),
  max_redemptions integer not null check (max_redemptions between 1 and 1000),
  redeemed_count integer not null default 0 check (redeemed_count>=0 and redeemed_count<=max_redemptions),
  expires_at timestamptz not null,
  enabled boolean not null default true,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  disabled_by uuid references auth.users(id),
  disabled_at timestamptz,
  check ((kind='plan' and plan_id is not null and plan_id in ('advanced','master') and credits=0) or
         (kind='credits' and plan_id is null and credits between 1 and 1000))
);
create table public.cedar_promotion_redemptions (
  id uuid primary key default gen_random_uuid(),
  promotion_id uuid not null references public.cedar_promotions(id),
  user_id uuid not null references auth.users(id),
  gift_key uuid not null unique,
  gift_reference uuid not null,
  redeemed_at timestamptz not null default now(),
  unique (promotion_id,user_id)
);
create table public.cedar_email_outbox (
  notification_id uuid primary key references public.cedar_notifications(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued','sending','accepted','needs_review')),
  created_at timestamptz not null default now(),
  attempted_at timestamptz,
  provider_message_id text,
  failure_code text
);
alter table public.cedar_promotions enable row level security;
alter table public.cedar_promotion_redemptions enable row level security;
alter table public.cedar_email_outbox enable row level security;
revoke all on public.cedar_promotions,public.cedar_promotion_redemptions,public.cedar_email_outbox from public,anon,authenticated;
grant select,insert,update on public.cedar_promotions,public.cedar_promotion_redemptions,public.cedar_email_outbox to service_role;

create or replace function public.cedar_create_promotion(p_actor uuid,p_hash text,p_hint text,p_label text,p_kind text,p_plan text,p_credits integer,p_hours integer,p_max integer,p_days integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
 if not exists(select 1 from public.coach_admin_roles where user_id=p_actor and role='owner') then
   return jsonb_build_object('ok',false,'reason','owner_required');
 end if;
 if p_days is null or p_days not between 1 and 90 or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or
    p_hint is null or length(p_hint)<>4 or p_label is null or length(p_label) not between 3 and 100 or
    p_hours is null or p_hours not between 1 and 720 or p_max is null or p_max not between 1 and 1000 or
    p_kind is null or p_credits is null or
    not ((p_kind='plan' and coalesce(p_plan,'') in ('advanced','master') and p_credits=0) or
         (p_kind='credits' and p_plan is null and p_credits between 1 and 1000)) then
   return jsonb_build_object('ok',false,'reason','invalid_promotion');
 end if;
 insert into public.cedar_promotions(code_hash,code_hint,label,kind,plan_id,credits,duration_hours,max_redemptions,expires_at,created_by)
 values(p_hash,p_hint,p_label,p_kind,p_plan,p_credits,p_hours,p_max,now()+make_interval(days=>p_days),p_actor)
 on conflict(code_hash) do nothing returning id into v_id;
 if v_id is null then return jsonb_build_object('ok',false,'reason','code_already_exists'); end if;
 return jsonb_build_object('ok',true,'id',v_id);
end $$;
create or replace function public.cedar_disable_promotion(p_actor uuid,p_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.coach_admin_roles where user_id=p_actor and role='owner') then
  return jsonb_build_object('ok',false,'reason','owner_required');
 end if;
 update public.cedar_promotions set enabled=false,disabled_by=p_actor,disabled_at=now() where id=p_id and enabled;
 return jsonb_build_object('ok',true);
end $$;
create or replace function public.cedar_redeem_promotion(p_user uuid,p_hash text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare promo public.cedar_promotions%rowtype; v_key uuid; v_result jsonb; v_ref uuid;
begin
 if p_user is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then
  return jsonb_build_object('ok',false,'reason','invalid_or_unavailable');
 end if;
 select * into promo from public.cedar_promotions where code_hash=p_hash for update;
 if not found then return jsonb_build_object('ok',false,'reason','invalid_or_unavailable'); end if;
 if exists(select 1 from public.cedar_promotion_redemptions where promotion_id=promo.id and user_id=p_user) then
  return jsonb_build_object('ok',true,'duplicate',true);
 end if;
 if not promo.enabled or promo.expires_at<=now() or promo.redeemed_count>=promo.max_redemptions then
  return jsonb_build_object('ok',false,'reason','invalid_or_unavailable');
 end if;
 -- Reuse the existing owner-checked gift operation and its audit and notification triggers.
 -- The issuing owner must still have owner privileges; disabled plans cannot be granted.
 v_key:=gen_random_uuid();
 v_result:=public.coach_admin_mutation(promo.created_by,p_user,
   case when promo.kind='plan' then 'grant_plan' else 'gift_credits' end,
   'Cedar promotional reward: '||promo.id::text,v_key,promo.credits,promo.duration_hours,promo.plan_id);
 if coalesce((v_result->>'ok')::boolean,false) is not true then
  return jsonb_build_object('ok',false,'reason','reward_unavailable');
 end if;
 v_ref:=(v_result->>'reference')::uuid;
 if v_ref is null then raise exception 'promotion fulfillment reference missing'; end if;
 insert into public.cedar_promotion_redemptions(promotion_id,user_id,gift_key,gift_reference)
 values(promo.id,p_user,v_key,v_ref);
 update public.cedar_promotions set redeemed_count=redeemed_count+1 where id=promo.id;
 return jsonb_build_object('ok',true,'kind',promo.kind,'reference',v_ref,'expires_at',v_result->>'expires_at');
end $$;
revoke all on function public.cedar_create_promotion(uuid,text,text,text,text,text,integer,integer,integer,integer) from public,anon,authenticated;
revoke all on function public.cedar_disable_promotion(uuid,uuid) from public,anon,authenticated;
revoke all on function public.cedar_redeem_promotion(uuid,text) from public,anon,authenticated;
grant execute on function public.cedar_create_promotion(uuid,text,text,text,text,text,integer,integer,integer,integer) to service_role;
grant execute on function public.cedar_disable_promotion(uuid,uuid) to service_role;
grant execute on function public.cedar_redeem_promotion(uuid,text) to service_role;

-- New gift notifications enqueue transactional email atomically with the gift.
-- The sender works after commit. An email failure cannot roll back or repeat a grant.
create or replace function public.cedar_queue_gift_email()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.kind='plan' and (new.dedupe_key like 'cedar_bonus:%' or new.dedupe_key like 'cedar_plan:%') then
  insert into public.cedar_email_outbox(notification_id) values(new.id) on conflict do nothing;
 end if;
 return new;
end $$;
revoke all on function public.cedar_queue_gift_email() from public,anon,authenticated;
grant execute on function public.cedar_queue_gift_email() to service_role;
create trigger cedar_queue_gift_email_trg after insert on public.cedar_notifications for each row execute function public.cedar_queue_gift_email();
