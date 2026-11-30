import {directCheckoutEnabled} from "../server/cedar/_membershipRequests.js";
import { requirePlayer, allowRequest, sendJson } from "../server/cedar/_auth.js";
import { coachDb, getManualBankDetails } from "../server/cedar/_coachData.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const refPattern = /^[a-zA-Z0-9 /_.:-]{8,120}$/;
const MAX_MINOR = 10000000000;
const formatAmount = (minor) => (Number(minor) / 100).toFixed(2);
const safePublicOrigin = () => {
  try {
    const url = new URL(process.env.COACH_PUBLIC_ORIGIN || "");
    return url.protocol === "https:" && !url.username && !url.password
      && url.pathname === "/" ? url.origin : null;
  } catch { return null; }
};

export default async function handler(req,res) {
  if (!["GET","POST"].includes(req.method)) {
    res.setHeader("Allow","GET, POST");
    return sendJson(res,405,{error:"GET or POST required"});
  }
  const player=await requirePlayer(req,res);
  if (!player) return;
  if (!allowRequest(player.id,"coach-payments",10,3600000))
    return sendJson(res,429,{error:"Too many payment requests; try again later."});
  const db=coachDb();
  if (!db) return sendJson(res,503,{error:"Payment database is not configured."});
  if (req.method === "GET") {
    const {data,error}=await db.from("coach_payments")
      .select("id,product_id,amount_minor_units,currency,purpose,status,provider,created_at,processed_at")
      .eq("user_id",player.id).order("created_at",{ascending:false}).limit(15);
    if (error) return sendJson(res,503,{error:"Could not read payment history."});
    return sendJson(res,200,{
      payments:data||[],
      manualEnabled:directCheckoutEnabled()&&process.env.COACH_MANUAL_PAYMENTS_ENABLED==="1",
      checkoutEnabled:directCheckoutEnabled()&&process.env.COACH_BACHS_CHECKOUT_ENABLED==="1"
    });
  }
  if(!directCheckoutEnabled())return sendJson(res,403,{error:"Direct payment is unavailable. Send a private membership enquiry. Do not send money yet."});
  const body=typeof req.body==="string" ? (()=>{try{return JSON.parse(req.body)}catch{return null}})() : req.body;
  if (!body || typeof body!=="object" || Array.isArray(body))
    return sendJson(res,400,{error:"Invalid payment request."});
  const productId=typeof body.productId==="string" ? body.productId.trim() : "";
  const method=body.method;
  if (!/^[a-z0-9_-]{3,80}$/.test(productId) || !["bachs","manual"].includes(method))
    return sendJson(res,400,{error:"Invalid product or payment method."});
  if (method==="manual") {
    let bank;
    try { bank=await getManualBankDetails(db); }
    catch { return sendJson(res,503,{error:"Manual bank details are unavailable."}); }
    if (!bank) return sendJson(res,503,{
      error:"Manual payments are disabled until Cedar's verified bank recipient is configured."
    });
  }
  if (method==="bachs" && process.env.COACH_BACHS_CHECKOUT_ENABLED!=="1")
    return sendJson(res,503,{error:"Bachs checkout is not enabled yet."});
  const {data:product,error:productError}=await db.from("coach_payment_products")
    .select("id,name,purpose,plan_id,credits,duration_hours,amount_minor_units,currency,enabled")
    .eq("id",productId).eq("enabled",true).maybeSingle();
  if (productError || !product || product.amount_minor_units<=0 || product.amount_minor_units>MAX_MINOR)
    return sendJson(res,400,{error:"That payment product is not available."});
  if (product.purpose==="daily_pass") {
    const {data:plan}=await db.from("coach_plans").select("enabled").eq("id",product.plan_id).maybeSingle();
    if (!plan?.enabled) return sendJson(res,409,{error:"This premium plan is not launched."});
  }
  let reference=null;
  if (method==="manual") {
    reference=typeof body.receiptReference==="string" ? body.receiptReference.trim() : "";
    if (!refPattern.test(reference))
      return sendJson(res,400,{error:"Enter the bank transaction reference, not a screenshot."});
    const {data:previous}=await db.from("coach_payments").select("id")
      .eq("user_id",player.id).eq("provider","manual")
      .eq("receipt_reference",reference).limit(1);
    if (previous?.length) return sendJson(res,409,{error:"This reference has already been submitted."});
  }
  const payload={
    user_id:player.id,provider:method,product_id:product.id,
    amount_minor_units:product.amount_minor_units,currency:product.currency,
    purpose:product.purpose,plan_id:product.plan_id,
    credits_to_grant:product.credits,duration_hours:product.duration_hours,
    receipt_reference:reference,status:"pending",provider_environment:method==="bachs"?(process.env.COACH_BACHS_LIVE_ENABLED==="1"?"live":"sandbox"):null
  };
  const {data:payment,error:insertError}=await db.from("coach_payments")
    .insert(payload).select("id").single();
  if (insertError || !payment) return sendJson(res,503,{error:"Unable to create payment request."});
  if (method==="manual") return sendJson(res,201,{
    paymentId:payment.id,status:"pending",
    notice:"Awaiting human verification against actual bank records. No credits have been granted."
  });
  const apiKey=process.env.BACHS_API_KEY || "";
  const origin=safePublicOrigin();
  const useLive=process.env.COACH_BACHS_LIVE_ENABLED==="1";
  if (!origin || !apiKey || (!useLive && !apiKey.startsWith("sk_sandbox_")) ||
    (useLive && !apiKey.startsWith("sk_live_"))) {
    await db.from("coach_payments").update({status:"failed"}).eq("id",payment.id);
    return sendJson(res,503,{error:"Bachs checkout requires a valid configured sandbox/live environment."});
  }
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),8000);
  try {
    const base=useLive?"https://api.bachs.io":"https://sandbox-api.bachs.io";
    const response=await fetch(base+"/v1/checkout-sessions",{
      method:"POST",
      headers:{"Authorization":"Bearer "+apiKey,"Content-Type":"application/json",
        "Idempotency-Key":"coach-"+payment.id},
      body:JSON.stringify({
        pricing:{currency:product.currency,amount:formatAmount(product.amount_minor_units)},
        metadata:{cedar_payment_id:payment.id,cedar_user_id:player.id},
        success_url:origin+"/?mode=coach-arena&payment=returned",
        cancel_url:origin+"/?mode=coach-arena&payment=cancelled"
      }),
      signal:controller.signal
    });
    if (!response.ok) throw Error("Checkout provider refused the request");
    const checkout=await response.json();
    const checkoutId=checkout.checkout_id;
    const checkoutUrl=checkout.checkout_url;
    if (typeof checkoutId!=="string" || !/^chk_[a-zA-Z0-9_-]{6,80}$/.test(checkoutId))
      throw Error("Invalid checkout identifier");
    const url=new URL(checkoutUrl);
    // Official sandbox API examples return the same hosted checkout domain.
    // Environment authority is API host/key plus stored environment, not URL.
    const trustedHosts=["checkout.bachs.io"];
    if (url.protocol!=="https:" || url.username || url.password || !trustedHosts.includes(url.hostname))
      throw Error("Untrusted checkout URL");
    const {error:updateError}=await db.from("coach_payments").update({
      provider_reference:checkoutId
    }).eq("id",payment.id).eq("status","pending");
    if (updateError) throw Error("Unable to save checkout identifier");
    return sendJson(res,201,{
      paymentId:payment.id,checkoutUrl:url.toString(),
      notice:"Return to Coach Arena after paying. Only the signed Bachs webhook can grant access."
    });
  } catch {
    await db.from("coach_payments").update({status:"failed"}).eq("id",payment.id).eq("status","pending");
    return sendJson(res,502,{error:"Unable to create a verified Bachs checkout. No credits were granted."});
  } finally {clearTimeout(timeout);}
}
