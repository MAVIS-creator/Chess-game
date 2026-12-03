import { createHash } from "node:crypto";

export const promotionsEnabled=()=>process.env.CEDAR_PROMOTIONS_ENABLED==="1";
export const giftEmailEnabled=()=>process.env.CEDAR_TRANSACTIONAL_EMAIL_ENABLED==="1" &&
  Boolean(process.env.CEDAR_BREVO_API_KEY && process.env.CEDAR_MAIL_FROM);
export function promotionCode(input) {
  const normalized=typeof input==="string"?input.trim().toUpperCase():"";
  if(!/^[A-Z0-9-]{12,64}$/.test(normalized))return null;
  return {hash:createHash("sha256").update(normalized).digest("hex"),hint:normalized.slice(-4)};
}
export const promoFields="id,code_hint,label,kind,plan_id,credits,duration_hours,max_redemptions,redeemed_count,expires_at,enabled,created_at";
export const outboxFields="notification_id,status,created_at,attempted_at,failure_code";
const esc=s=>String(s??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
export function giftMailPayload(notification,email,from) {
  const membership=notification.dedupe_key?.startsWith("cedar_membership_message:");
  const expiry=notification.dedupe_key?.startsWith("cedar_entitlement_expiry:");
  const title=membership||expiry?notification.title:notification.title==="Cedar credit gift"?"You received Cedar credits":"You received a Cedar plan";
  const link="https://chess.klyvex-studios.tech/?mode=hub&tab="+(membership?"notifications":"billing");
  const action=expiry?"Review renewal options":membership?"Open Account Hub":"Open Billing &amp; Credits";
  return {
    sender:{name:"Cedar Chess",email:from},to:[{email}],subject:title,
    headers:{IdempotencyKey:notification.id},
    htmlContent:'<!doctype html><html lang="en"><body style="margin:0;background:#f3faf6;font-family:Arial,sans-serif;color:#143f55"><main style="max-width:560px;margin:24px auto;background:#fff;padding:28px;border-radius:14px"><img src="https://chess.klyvex-studios.tech/cedar-email-logo.png" width="48" height="48" alt="Cedar Chess"><h1 style="color:#137c57;font-size:25px">'+esc(title)+'</h1><p>'+esc(notification.body)+'</p><p><a style="display:inline-block;padding:12px 18px;background:#137c57;color:white;border-radius:8px;text-decoration:none" href="'+esc(link)+'">' + action + '</a></p><p style="font-size:12px;color:#435f70">Cedar Chess · Account notification</p></main></body></html>',
    textContent:title+"\n"+String(notification.body??"")+"\n"+link
  };
}
// Owner action or post-grant invocation only. Never accept arbitrary recipients or content.
// Claim once before network I/O. Unknown delivery is held for review rather than blindly retried.
export async function sendQueuedGiftEmail(db,notificationId,fetcher=fetch) {
  if(!giftEmailEnabled())return {emailStatus:"not_configured"};
  let claimed=false;
  try {
    const {data:claim,error}=await db.from("cedar_email_outbox")
      .update({status:"sending",attempted_at:new Date().toISOString()})
      .eq("notification_id",notificationId).eq("status","queued").select("notification_id,retry_count").maybeSingle();
    if(error)return {emailStatus:"queue_unavailable"};
    if(!claim)return {emailStatus:"not_queued"};
    claimed=true;
    const mark=async(status,failure_code=null,provider_message_id=null)=>{
      const {error:writeError}=await db.from("cedar_email_outbox").update({status,failure_code,provider_message_id})
        .eq("notification_id",notificationId).eq("status","sending");
      return {emailStatus:writeError?"needs_review":status};
    };
    const {data:n,error:readError}=await db.from("cedar_notifications")
      .select("id,user_id,kind,title,body,dedupe_key").eq("id",notificationId).maybeSingle();
    if(readError||!n||n.kind!=="plan"||!/^cedar_(bonus|plan|membership_message|entitlement_expiry):/.test(n.dedupe_key||""))
      return await mark("needs_review","notification_unavailable");
    if(n.dedupe_key.startsWith("cedar_entitlement_expiry:")){
      const key=/^cedar_entitlement_expiry:([0-9a-f-]{36}):([0-9]+(?:\.[0-9]+)?):(upcoming|expired)$/.exec(n.dedupe_key);
      if(!key)return await mark("needs_review","expiry_key_invalid");
      const now=Date.now(), expiry=Number(key[2])*1000;
      const {data:entitlement,error:entitlementError}=await db.from("coach_entitlements")
        .select("plan_id,expires_at,status").eq("id",key[1]).eq("user_id",n.user_id).maybeSingle();
      if(entitlementError)return await mark("needs_review","entitlement_lookup_failed");
      if(!entitlement||entitlement.status!=="active"||Date.parse(entitlement.expires_at)!==Math.trunc(expiry)||
        (key[3]==="upcoming"&&expiry<=now))return await mark("needs_review","expiry_notice_superseded");
      const {count,error:renewalError}=await db.from("coach_entitlements").select("id",{count:"exact",head:true})
        .eq("user_id",n.user_id).eq("status","active").in("plan_id",[entitlement.plan_id,"master"])
        .lte("starts_at",new Date(Math.max(expiry,now)).toISOString()).gt("expires_at",entitlement.expires_at);
      if(renewalError)return await mark("needs_review","renewal_lookup_failed");
      if(count)return await mark("needs_review","expiry_notice_superseded");
    }
    const {data:identity,error:authError}=await db.auth.admin.getUserById(n.user_id);
    const recipient=identity?.user;
    if(authError||!recipient?.email||!recipient.email_confirmed_at)
      return await mark("needs_review","verified_email_required");
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),6000);
    try {
      const response=await fetcher("https://api.brevo.com/v3/smtp/email",{
        method:"POST",headers:{"api-key":process.env.CEDAR_BREVO_API_KEY,"content-type":"application/json"},
        body:JSON.stringify(giftMailPayload(n,recipient.email,process.env.CEDAR_MAIL_FROM)),
        signal:controller.signal
      });
      if(response.status===429 && n.dedupe_key.startsWith("cedar_entitlement_expiry:") && claim.retry_count===0){
        const {error:retryError}=await db.from("cedar_email_outbox")
          .update({status:"queued",retry_count:1,failure_code:"provider_response_429"})
          .eq("notification_id",notificationId).eq("status","sending");
        return {emailStatus:retryError?"needs_review":"retry_queued"};
      }
      const result=await response.json().catch(()=>null);
      if(!response.ok||typeof result?.messageId!=="string")return await mark("needs_review","provider_response_"+response.status);
      return await mark("accepted",null,result.messageId);
    }catch{return await mark("needs_review","provider_result_unknown");}
    finally{clearTimeout(timer);}
  }catch{
    // A crash or database error after a claim may leave "sending"; owner must reconcile.
    return {emailStatus:claimed?"needs_review":"queue_unavailable"};
  }
}
export async function notifyGiftByReference(db,kind,reference) {
  if(!giftEmailEnabled())return {emailStatus:"not_configured"};
  if(!reference||!["plan","credits"].includes(kind))return {emailStatus:"not_queued"};
  try{
    const {data,error}=await db.from("cedar_notifications").select("id")
      .eq("dedupe_key",(kind==="plan"?"cedar_plan:":"cedar_bonus:")+reference).maybeSingle();
    if(error||!data)return {emailStatus:"queue_unavailable"};
    return await sendQueuedGiftEmail(db,data.id);
  }catch{return {emailStatus:"queue_unavailable"};}
}

export async function notifyMembershipMessage(db,messageId) {
  if(!giftEmailEnabled())return {emailStatus:"not_configured"};
  try{
    const {data,error}=await db.from("cedar_notifications").select("id")
      .eq("dedupe_key","cedar_membership_message:"+messageId).maybeSingle();
    if(error||!data)return {emailStatus:"queue_unavailable"};
    return await sendQueuedGiftEmail(db,data.id);
  }catch{return {emailStatus:"queue_unavailable"};}
}

export async function sendExpiryEmailBatch(db) {
  if(!giftEmailEnabled())return {configured:false,processed:0};
  const {data,error}=await db.from("cedar_email_outbox")
    .select("notification_id,cedar_notifications!inner(dedupe_key)")
    .eq("status","queued").like("cedar_notifications.dedupe_key","cedar_entitlement_expiry:%")
    .or("attempted_at.is.null,attempted_at.lt."+new Date(Date.now()-15*60_000).toISOString())
    .order("created_at").limit(8);
  if(error)throw Error("Expiration mail queue unavailable");
  const results=await Promise.all(data.map(({notification_id})=>sendQueuedGiftEmail(db,notification_id)));
  return {configured:true,processed:results.length,statuses:results.map(result=>result.emailStatus)};
}
