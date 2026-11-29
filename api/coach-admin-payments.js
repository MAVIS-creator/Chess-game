import { requirePlayer,allowRequest,sendJson } from "./_auth.js";
import { coachDb } from "./_coachData.js";

// The allowlist must contain immutable Supabase Auth UUIDs. Never use a
// public email/username, browser token claim, or client-provided "admin" flag.
const adminAllowed=id => (process.env.COACH_ADMIN_USER_IDS||"")
  .split(",").map(x=>x.trim()).filter(Boolean).includes(id);
const isUUID=s=>typeof s==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(s);

export default async function handler(req,res) {
  if (!["GET","POST"].includes(req.method)) {
    res.setHeader("Allow","GET, POST");
    return sendJson(res,405,{error:"GET or POST required"});
  }
  const player=await requirePlayer(req,res);
  if (!player) return;
  if (!adminAllowed(player.id)) return sendJson(res,403,{error:"Not authorized."});
  if (!allowRequest(player.id,"coach-payments-admin",25,60000))
    return sendJson(res,429,{error:"Please wait before retrying."});
  const db=coachDb();
  if (!db) return sendJson(res,503,{error:"Admin payment service is not configured."});
  if (req.method==="GET") {
    const {data,error}=await db.from("coach_payments")
      .select("id,user_id,product_id,amount_minor_units,currency,provider,receipt_reference,status,created_at,processed_at")
      .eq("provider","manual").order("created_at",{ascending:false}).limit(60);
    if (error) return sendJson(res,503,{error:"Unable to read requests."});
    return sendJson(res,200,{requests:data||[]});
  }
  if (process.env.COACH_MANUAL_PAYMENTS_ENABLED!=="1")
    return sendJson(res,503,{error:"Manual payments are not enabled."});
  const body=typeof req.body==="string" ? (()=>{try{return JSON.parse(req.body)}catch{return null}})() : req.body;
  if (!body||!isUUID(body.paymentId)||!["approve","reject","retry"].includes(body.action))
    return sendJson(res,400,{error:"Invalid request."});
  const note=typeof body.note==="string"?body.note.trim().slice(0,400):"";
  if (body.action==="approve" && note.length<10)
    return sendJson(res,400,{error:"Record external bank verification details before approving."});
  const {data:payment,error:readError}=await db.from("coach_payments")
    .select("id,status,provider").eq("id",body.paymentId).eq("provider","manual").maybeSingle();
  if (readError) return sendJson(res,503,{error:"Unable to verify payment status."});
  if (!payment) return sendJson(res,404,{error:"Manual payment not found."});
  if (body.action==="retry") {
    if (payment.status!=="approved") return sendJson(res,409,{error:"Only approved payments can retry fulfilment."});
  } else {
    if (payment.status!=="pending") return sendJson(res,409,{error:"Payment already reviewed."});
    const next=body.action==="approve"?"approved":"rejected";
    const {data:changed,error:updateError}=await db.from("coach_payments").update({
      status:next,reviewed_at:new Date().toISOString(),reviewed_by:player.id
    }).eq("id",payment.id).eq("status","pending").select("id").maybeSingle();
    if (updateError) return sendJson(res,503,{error:"Could not review payment."});
    if (!changed) return sendJson(res,409,{error:"Payment was reviewed concurrently."});
    await db.from("coach_payment_audit").insert({
      payment_id:payment.id,actor_id:player.id,
      action:body.action==="approve"?"manual_approved":"manual_rejected",note
    });
    if (body.action==="reject") return sendJson(res,200,{status:"rejected",creditsGranted:false});
  }
  // The reviewer has already checked the actual bank transaction externally.
  // The public client never invokes this function or writes wallet balances.
  const {data:result,error:fulfilError}=await db.rpc("coach_fulfill_payment",{
    p_payment_id:payment.id
  });
  if (fulfilError || !result?.fulfilled)
    return sendJson(res,503,{error:"Approval recorded but fulfilment requires retry.",
      code:result?.reason||"fulfilment_failure"});
  return sendJson(res,200,{status:"approved",fulfilled:true});
}
