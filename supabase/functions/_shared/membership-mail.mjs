const esc=s=>String(s??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
export function giftMailPayload(notification,email,from) {
  const membership=notification.dedupe_key?.startsWith("cedar_membership_message:");
  const expiry=notification.dedupe_key?.startsWith("cedar_entitlement_expiry:");
  const title=membership||expiry||notification.dedupe_key?.startsWith("cedar_plan:")?notification.title:notification.title==="Cedar credit gift"?"You received Cedar credits":"You received a Cedar plan";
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
export async function sendQueuedEmail(db,notificationId,from,deliver) {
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
    if(n.dedupe_key.startsWith("cedar_plan:")){
      const key=/^cedar_plan:([0-9a-f-]{36})$/.exec(n.dedupe_key);
      if(!key)return await mark("needs_review","plan_key_invalid");
      const {data:entitlement,error:lookupError}=await db.from("coach_entitlements").select("plan_id,status,expires_at").eq("id",key[1]).eq("user_id",n.user_id).maybeSingle();
      if(lookupError)return await mark("needs_review","entitlement_lookup_failed");
      if(!entitlement||entitlement.status!=="active"||Date.parse(entitlement.expires_at)<=Date.now())return await mark("needs_review","gift_no_longer_active");
      const name=entitlement.plan_id==="master"?"Cedar Master":"Cedar Advanced";
      const expiry=new Intl.DateTimeFormat("en-GB",{dateStyle:"full",timeStyle:"short",timeZone:"Africa/Lagos"}).format(new Date(entitlement.expires_at));
      n.title="You've received "+name;
      n.body="Your complimentary "+name+" membership is active until "+expiry+" WAT (UTC+1). No payment is required. Open Billing & Credits for your membership.";
    }
    if(n.dedupe_key.startsWith("cedar_bonus:")){
      const key=/^cedar_bonus:([0-9a-f-]{36})$/.exec(n.dedupe_key);
      if(!key)return await mark("needs_review","bonus_key_invalid");
      const {data:bonus,error:lookupError}=await db.from("coach_bonus_credits").select("expires_at").eq("id",key[1]).eq("user_id",n.user_id).maybeSingle();
      if(lookupError)return await mark("needs_review","bonus_lookup_failed");
      if(!bonus||Date.parse(bonus.expires_at)<=Date.now())return await mark("needs_review","gift_no_longer_active");
    }
    const {data:identity,error:authError}=await db.auth.admin.getUserById(n.user_id);
    const recipient=identity?.user;
    if(authError||!recipient?.email||!recipient.email_confirmed_at||recipient.email.toLowerCase().endsWith("@players.cedar-chess.app"))
      return await mark("needs_review","verified_email_required");
    try {
      const result=await deliver(giftMailPayload(n,recipient.email,from));
      if(result.messageId)return await mark("accepted",null,result.messageId);
      if(result.retryable&&claim.retry_count===0){
        const {error:retryError}=await db.from("cedar_email_outbox")
          .update({status:"queued",retry_count:1,failure_code:result.failure})
          .eq("notification_id",notificationId).eq("status","sending");
        return {emailStatus:retryError?"needs_review":"retry_queued"};
      }
      return await mark("needs_review",result.failure||"provider_result_unknown");
    }catch{return await mark("needs_review","provider_result_unknown");}

  }catch{
    // A crash or database error after a claim may leave "sending"; owner must reconcile.
    return {emailStatus:claimed?"needs_review":"queue_unavailable"};
  }
}
export async function sendMembershipEmailBatch(db,from,deliver,notificationId=null) {
  if(!from||!deliver)return {configured:false,processed:0};
  let query=db.from("cedar_email_outbox").select("notification_id,cedar_notifications!inner(dedupe_key)").eq("status","queued")
    .or("attempted_at.is.null,attempted_at.lt."+new Date(Date.now()-15*60_000).toISOString());
  if(notificationId)query=query.eq("notification_id",notificationId);
  const {data,error}=await query.order("created_at").limit(4);
  if(error)throw Error("Membership mail queue unavailable");
  const results=await Promise.all(data.map(({notification_id})=>sendQueuedEmail(db,notification_id,from,deliver)));
  return {configured:true,processed:results.length,statuses:results.map(result=>result.emailStatus)};
}
