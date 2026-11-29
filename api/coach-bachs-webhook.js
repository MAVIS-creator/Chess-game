import { createHmac, timingSafeEqual } from "node:crypto";
import { sendJson } from "./_auth.js";
import { coachDb } from "./_coachData.js";

// Bachs docs: sign "{timestamp}.{raw-body}" using HMAC-SHA256.
// Only collection.succeeded can grant a paid pass or credits.
// This function never trusts a redirect, screenshot, or unsiged POST.
const MAX_BYTES=128_000;
export const config={api:{bodyParser:false}};

async function rawBody(req) {
  if (Buffer.isBuffer(req.rawBody)) return req.rawBody;
  if (typeof req.rawBody==="string") return Buffer.from(req.rawBody,"utf8");
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body==="string") return Buffer.from(req.body,"utf8");
  // Do NOT stringify an already-parsed JSON object: the signature wouldn't match.
  if (req.body && typeof req.body==="object") throw Error("Original raw webhook body unavailable");
  const chunks=[]; let size=0;
  for await (const chunk of req) {
    const b=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
    size+=b.length;
    if (size>MAX_BYTES) throw Error("Payload too large");
    chunks.push(b);
  }
  return Buffer.concat(chunks);
}

function verifyBachsSignature(req,raw,secret) {
  if (!secret || !raw?.length || raw.length>MAX_BYTES) return false;
  const v2=String(req.headers["x-bachs-signature-v2"] || "");
  const timestamp= v2 ? v2.split(",").map(p=>p.trim()).find(p=>p.startsWith("t="))?.slice(2)
    : String(req.headers["x-bachs-timestamp"] || "");
  if (!/^\d{10,12}$/.test(timestamp||"") ||
      Math.abs(Math.floor(Date.now()/1000)-Number(timestamp))>300) return false;
  const digests=v2 ? v2.split(",").map(p=>p.trim()).filter(p=>p.startsWith("v1=")).map(p=>p.slice(3))
    : [String(req.headers["x-bachs-signature"]||"")];
  const expected=createHmac("sha256",secret)
    .update(Buffer.concat([Buffer.from(timestamp+"."),raw]))
    .digest();
  return digests.some(hex=>{
    if (!/^[0-9a-f]{64}$/i.test(hex)) return false;
    return timingSafeEqual(expected,Buffer.from(hex,"hex"));
  });
}
function toMinor(value) {
  if (typeof value!=="string" && typeof value!=="number") return null;
  const x=String(value);
  if (!/^\d{1,11}(?:\.\d{1,2})?$/.test(x)) return null;
  const [whole,frac=""]=x.split(".");
  const amount=Number(whole)*100+Number(frac.padEnd(2,"0"));
  return Number.isSafeInteger(amount) && amount>0 ? amount : null;
}

export default async function handler(req,res) {
  if (req.method!=="POST") {
    res.setHeader("Allow","POST");
    return sendJson(res,405,{error:"POST required"});
  }
  if (!process.env.BACHS_WEBHOOK_SECRET)
    return sendJson(res,503,{error:"Webhook signing secret is not configured."});
  let raw;
  try { raw=await rawBody(req); }
  catch { return sendJson(res,400,{error:"Raw request body required."}); }
  if (!verifyBachsSignature(req,raw,process.env.BACHS_WEBHOOK_SECRET))
    return sendJson(res,400,{error:"Invalid Bachs signature."});
  let event;
  try {event=JSON.parse(raw.toString("utf8"));}
  catch {return sendJson(res,400,{error:"Malformed event."});}
  if (event?.type!=="collection.succeeded") {
    return sendJson(res,200,{received:true,processed:false});
  }
  const id=event?.id;
  const payload=event?.data;
  if (typeof id!=="string" || !/^evt_[a-zA-Z0-9_-]{6,100}$/.test(id) ||
      typeof payload?.checkout_id!=="string" ||
      !/^chk_[a-zA-Z0-9_-]{6,80}$/.test(payload.checkout_id) ||
      payload?.status!=="SUCCEEDED" ||
      typeof payload?.currency!=="string" || !/^[A-Z]{3}$/.test(payload.currency)) {
    return sendJson(res,400,{error:"Unexpected payment payload."});
  }
  const amount=toMinor(payload.amount);
  if (amount===null) return sendJson(res,400,{error:"Unexpected payment amount."});
  const db=coachDb();
  if (!db) return sendJson(res,503,{error:"Payment database unavailable."});
  const {data:payment,error:readError}=await db.from("coach_payments")
    .select("id,status,provider_reference,amount_minor_units,currency,processed_at")
    .eq("provider","bachs").eq("provider_reference",payload.checkout_id).maybeSingle();
  if (readError) return sendJson(res,503,{error:"Payment lookup failed."});
  if (!payment) return sendJson(res,200,{received:true,processed:false});
  if (payment.amount_minor_units!==amount || payment.currency!==payload.currency) {
    return sendJson(res,400,{error:"Payment amount or currency mismatch."});
  }
  if (payment.processed_at) return sendJson(res,200,{received:true,processed:true,duplicate:true});
  if (payment.status==="pending") {
    const {data:updated,error:updateError}=await db.from("coach_payments").update({
      status:"verified",provider_event_id:id,reviewed_at:new Date().toISOString()
    }).eq("id",payment.id).eq("status","pending").select("id").maybeSingle();
    if (updateError) return sendJson(res,503,{error:"Could not record successful payment."});
    if (updated) {
      await db.from("coach_payment_audit").insert({
        payment_id:payment.id,action:"bachs_verified",note:"Signed collection.succeeded event"
      });
    }
  }
  // Webhook delivery is at-least-once. Fulfilment is idempotent in one SQL transaction.
  const {data:result,error:fulfilError}=await db.rpc("coach_fulfill_payment",{
    p_payment_id:payment.id
  });
  if (fulfilError || !result?.fulfilled) {
    return sendJson(res,503,{error:"Payment verified but credit/plan fulfilment needs retry."});
  }
  return sendJson(res,200,{received:true,processed:true});
}
