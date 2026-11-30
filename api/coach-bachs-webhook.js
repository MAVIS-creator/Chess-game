import { createHmac, timingSafeEqual, createHash } from "node:crypto";
import { sendJson } from "../server/cedar/_auth.js";
import { coachDb } from "../server/cedar/_coachData.js";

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

export function verifyBachsSignature(req,raw,secret) {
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
export function toMinor(value) {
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
  if (process.env.COACH_BACHS_WEBHOOK_ENABLED!=="1" || !process.env.BACHS_ACCOUNT_ID || !process.env.BACHS_WEBHOOK_SECRET)
    return sendJson(res,503,{error:"Webhook signing secret is not configured."});
  let raw;
  try { raw=await rawBody(req); }
  catch { return sendJson(res,400,{error:"Raw request body required."}); }
  if (!verifyBachsSignature(req,raw,process.env.BACHS_WEBHOOK_SECRET))
    return sendJson(res,400,{error:"Invalid Bachs signature."});
  let event;
  try {event=JSON.parse(raw.toString("utf8"));}
  catch {return sendJson(res,400,{error:"Malformed event."});}
  if(event?.organization_id!==process.env.BACHS_ACCOUNT_ID)return sendJson(res,400,{error:"Merchant identity mismatch."});
  const known=new Set(['collection.succeeded','collection.failed','checkout.expired','refund.paid']);
  if(!known.has(event?.type))return sendJson(res,200,{received:true,processed:false});
  const payload=event.data;
  const id=event.id;
  if(typeof id!=='string'||!/^evt_[a-zA-Z0-9_-]{6,100}$/.test(id)||!payload)return sendJson(res,400,{error:'Unexpected event identity.'});
  const refund=event.type==='refund.paid';
  if((refund&&payload.status!=='paid')||(!refund&&payload.status!==({'collection.succeeded':'SUCCEEDED','collection.failed':'FAILED','checkout.expired':'expired'}[event.type])))return sendJson(res,400,{error:'Unexpected payment status.'});
  if((!refund&&!/^chk_[a-zA-Z0-9_-]{6,80}$/.test(payload.checkout_id||''))||(refund&&!/^ch_[a-zA-Z0-9_-]{6,80}$/.test(payload.charge_id||'')))return sendJson(res,400,{error:'Unexpected payment reference.'});
  if((refund||event.type.startsWith('collection.'))&&!/^ch_[a-zA-Z0-9_-]{6,80}$/.test(payload.charge_id||''))return sendJson(res,400,{error:'Unexpected charge identity.'});
  const amount=refund?null:toMinor(payload.amount);
  if(!refund&&(amount===null||!/^[A-Z]{3}$/.test(payload.currency||'')))return sendJson(res,400,{error:'Invalid amount/currency.'});
  const db=coachDb();if(!db)return sendJson(res,503,{error:'Payment accounting unavailable.'});
  const {data,error}=await db.rpc('coach_reconcile_bachs',{
    p_event:id,p_hash:createHash('sha256').update(raw).digest('hex'),p_type:event.type,
    p_checkout:refund?null:payload.checkout_id,p_charge:payload.charge_id||null,
    p_amount:amount,p_currency:refund?null:payload.currency,p_environment:process.env.COACH_BACHS_LIVE_ENABLED==='1'?'live':'sandbox'
  });
  if(error||data?.retry)return sendJson(res,503,{error:'Reconciliation pending; provider retry required.'});
  return sendJson(res,200,data);
}
