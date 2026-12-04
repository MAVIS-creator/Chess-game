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
import {sendQueuedGiftEmail as sendMail} from "../../supabase/functions/_shared/membership-mail.mjs";
export {giftMailPayload} from "../../supabase/functions/_shared/membership-mail.mjs";

export async function sendQueuedGiftEmail(db,notificationId,fetcher=fetch){
  if(!giftEmailEnabled())return {emailStatus:"not_configured"};
  return sendMail(db,notificationId,fetcher,process.env);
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
