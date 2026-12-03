import {directCheckoutEnabled} from "./_membershipRequests.js";
import { voiceRoutes } from './_voiceRoute.js';
import { permittedModel } from "./_coachCost.js";
import {freeCoachProviderReady} from "./_coachProviders.js";
import { createClient } from "@supabase/supabase-js";

/**
 * Server-only Supabase client. Never import this module into browser code.
 * Every caller first verifies the user's Supabase JWT with requirePlayer.
 * A missing secret MUST fail closed; never use the anon key for accounting.
 */
export function coachDb() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { "X-Client-Info": "cedar-coach-server" } }
  });
}
export const tierRank = name => name === "master" ? 3 : name === "advanced" ? 2 : 1;
/**
 * Bank recipient is visible only when the owner has configured and enabled
 * a complete account AND the deployment permits manual payments.
 */
export async function getManualBankDetails(db) {
  if (!directCheckoutEnabled()||process.env.COACH_MANUAL_PAYMENTS_ENABLED !== "1") return null;
  const {data,error}=await db.from("cedar_manual_payment_settings")
    .select("bank_name,account_name,account_number,transfer_note,enabled")
    .eq("singleton",1).maybeSingle();
  if (error) throw Error("Bank transfer settings unavailable");
  if (!data?.enabled ||
    !/^[0-9]{10}$/.test(String(data.account_number||"")) ||
    String(data.bank_name||"").trim().length<2 ||
    String(data.account_name||"").trim().length<2) return null;
  return {
    bankName:String(data.bank_name).trim().slice(0,100),
    accountName:String(data.account_name).trim().slice(0,120),
    accountNumber:String(data.account_number),
    transferNote:String(data.transfer_note||"").slice(0,500)
  };
}

export const isProviderReady = provider => freeCoachProviderReady(provider);
export async function getCoachAccount(db, userId) {
  const now = new Date();
  const today = now.toISOString().slice(0,10);
  const [
    {data: entitlements,error: entitlementError},
    {data: plans,error: plansError},
    {data: models,error: modelsError},
    {data: wallet,error: walletError},
    {data: daily,error: dailyError},
    {data: grant,error: grantError},
    {data: products,error: productError},
    {data: bonuses,error: bonusError},
    manualBank
  ] = await Promise.all([
    db.from("coach_entitlements").select("plan_id,expires_at")
      .eq("user_id",userId).eq("status","active").lte("starts_at",now.toISOString())
      .gt("expires_at",now.toISOString()).order("expires_at",{ascending:false}).limit(10),
    db.from("coach_plans").select("id,display_name,enabled,daily_chat_limit,daily_voice_seconds,daily_deep_reviews,daily_credit_grant,price_minor_units,currency"),
    db.from("coach_models").select("model_key,display_name,provider,provider_model,min_tier,credit_cost,max_output_tokens,enabled").order("credit_cost"),
    db.from("coach_wallets").select("available_credits,reserved_credits").eq("user_id",userId).maybeSingle(),
    db.from("coach_usage_daily").select("ai_messages,deep_reviews,voice_seconds,output_tokens")
      .eq("user_id",userId).eq("day_utc",today).maybeSingle(),
    db.from("coach_credit_ledger").select("id")
      .eq("user_id",userId).eq("event_type","daily_grant")
      .or("idempotency_key.eq.daily:"+userId+":"+today+",idempotency_key.like.daily:"+userId+":"+today+":%").limit(1),
    db.from("coach_payment_products").select("id,name,purpose,plan_id,credits,duration_hours,amount_minor_units,currency,enabled").eq("enabled",true),
    db.from("coach_bonus_credits").select("credits_remaining,expires_at").eq("user_id",userId)
      .gt("expires_at",now.toISOString()).gt("credits_remaining",0).limit(100),
    getManualBankDetails(db)
  ]);
  if ([entitlementError,plansError,modelsError,walletError,dailyError,grantError,productError,bonusError].some(Boolean)) {
    throw Error("Account data temporarily unavailable");
  }
  const activePlans = (plans || []).filter(x => x.enabled);
  const activeEntitlements = (entitlements || []).filter(x => activePlans.some(p=>p.id===x.plan_id))
    .sort((a,b)=>tierRank(b.plan_id)-tierRank(a.plan_id));
  // Optional, service-only entitlement helper. Until the approved SQL is
  // deployed, keep legacy plans and never display a fictitious owner benefit.
  const ultra = await db.rpc("coach_owner_ultra",{p_user:userId});
  const ownerUltra = !ultra.error && ultra.data === true && (plans || []).some(p=>p.id==="master");
  const tier = ownerUltra ? "master" : activeEntitlements[0]?.plan_id || "lite";
  const config = (plans || []).find(x=>x.id===tier);
  const paidConfigured=process.env.COACH_AI_ENABLED==='1'||process.env.COACH_NEURAL_VOICE_ENABLED==='1';
  const control=paidConfigured?await db.rpc('coach_cost_overview'):{data:null,error:null};
  const costReady=!control.error&&control.data?.policy?.enabled===true;
  const rates=new Set((control.data?.rates||[]).filter(r=>r.enabled&&Date.parse(r.validUntil)>Date.now()).map(r=>r.model));
  const voiceOptions=costReady&&config?.daily_voice_seconds>0?voiceRoutes(process.env,{tier,rates}):[];
  const voice=voiceOptions[0]||null;
  const aiEnabled = process.env.COACH_AI_ENABLED === "1" && costReady;
  const bonusCredits=(bonuses||[]).reduce((sum,item)=>sum+Number(item.credits_remaining||0),0);
  const firstBonusExpiry=(bonuses||[]).map(item=>item.expires_at).sort()[0]||null;
  return {
    neuralVoiceReady:Boolean(voice),
    neuralVoiceMode:voice?.mode||null,
    neuralVoiceModes:voiceOptions.map(v=>v.mode),
    expressivePreparation:voiceOptions.some(v=>v.mode==="expressive")&&process.env.COACH_GPU_BROWSER_PREPARE_ENABLED==="1",
    neuralVoicePreparation:voiceOptions.some(v=>v.mode==='natural')&&process.env.COACH_VOICE_PREPARE_ENABLED==='1',
    tier, displayTier:ownerUltra?"ultra":tier, ownerUltra,
    validUntil: ownerUltra?null:activeEntitlements[0]?.expires_at || null,
    serviceStatus:{
      accounting:!paidConfigured?"not_activated":control.error?"unavailable":!costReady?"disabled":rates.size===0?"rates_missing":"ready",
      ai:process.env.COACH_AI_ENABLED!=="1"?"disabled":!costReady?"accounting_blocked":rates.size===0?"rates_missing":"configured",
      ownerEntitlement:ultra.error?"unavailable":ownerUltra?"active":"not_assigned"
    },
    plans: (plans || []).map(p=>({
      id:p.id,name:p.display_name,enabled:p.enabled,priceMinor:p.price_minor_units,
      currency:p.currency,dailyMessages:p.daily_chat_limit,dailyCredits:p.daily_credit_grant,
      dailyDeepReviews:p.daily_deep_reviews,dailyVoiceSeconds:p.daily_voice_seconds
    })),
    aiEnabled,
    wallet: {available: Number(wallet?.available_credits||0)+bonusCredits,
      regular: Number(wallet?.available_credits||0),bonus:bonusCredits,bonusExpiresAt:firstBonusExpiry,
      reserved: wallet?.reserved_credits || 0,
      dailyGrantPending: !(grant || []).length, dailyGrant: config?.daily_credit_grant || 0},
    usage: {
      messages: daily?.ai_messages || 0, messageLimit: config?.daily_chat_limit || 0,
      deepReviews: daily?.deep_reviews || 0, deepReviewLimit: config?.daily_deep_reviews || 0,
      voiceSeconds: daily?.voice_seconds || 0, voiceSecondsLimit: config?.daily_voice_seconds || 0,
      outputTokens: daily?.output_tokens || 0, resetsAt: today+" 24:00 UTC"
    },
    models: (models || []).map(m=>({
      key:m.model_key,name:m.display_name,provider:m.provider,minTier:m.min_tier,
      creditCost:m.credit_cost,maxOutputTokens:m.max_output_tokens,enabled:m.enabled,
      unlocked:m.enabled && tierRank(tier)>=tierRank(m.min_tier),
      usable:aiEnabled && permittedModel(m) && rates.has(m.model_key) && tierRank(tier)>=tierRank(m.min_tier) && isProviderReady(m.provider)
    })),
    products:(products||[]).map(p=>({
      id:p.id,name:p.name,purpose:p.purpose,planId:p.plan_id,credits:p.credits,
      durationHours:p.duration_hours,priceMinor:p.amount_minor_units,currency:p.currency
    })),
    manualEnabled:Boolean(manualBank),
    manualBank,
    bachsEnabled:directCheckoutEnabled()&&process.env.COACH_BACHS_CHECKOUT_ENABLED==="1" &&
      Boolean(process.env.BACHS_API_KEY) && Boolean(process.env.COACH_PUBLIC_ORIGIN),
    manualInstructions:directCheckoutEnabled()&&process.env.COACH_MANUAL_PAYMENTS_ENABLED==="1"
      ? String(process.env.COACH_MANUAL_PAYMENT_INSTRUCTIONS||"").slice(0,600) : "",
    paymentsEnabled:directCheckoutEnabled()&&(Boolean(manualBank) ||
       (process.env.COACH_BACHS_CHECKOUT_ENABLED==="1" && Boolean(process.env.BACHS_API_KEY)))
       && (products || []).length > 0
  };
}
