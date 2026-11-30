import { sendJson, allowRequest } from "../server/cedar/_auth.js";
import { requireCedarAdmin } from "../server/cedar/_cedarAdmin.js";

const UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
function parseBody(input){
  if (typeof input==="string") {
    if(input.length>2500)return null;
    try {return JSON.parse(input);}catch{return null;}
  }
  return input&&typeof input==="object"&&!Array.isArray(input)?input:null;
}
export default async function handler(req,res){
  if(!["GET","POST"].includes(req.method)){
    res.setHeader("Allow","GET, POST");
    return sendJson(res,405,{error:"GET or POST required"});
  }
  // Owner-only, DB-owned roles. No email, URL, query flag or public token bypass.
  const admin=await requireCedarAdmin(req,res,["owner"]);
  if(!admin)return;
  const {db,player}=admin;
  if(!allowRequest(player.id,"manual-payment-review",20,60_000))
    return sendJson(res,429,{error:"Too many review requests"});
  if(req.method==="GET"){
    const {data,error}=await db.from("coach_payments")
      .select("id,user_id,product_id,amount_minor_units,currency,provider,receipt_reference,status,created_at,reviewed_at,processed_at")
      .eq("provider","manual").order("created_at",{ascending:false}).limit(60);
    if(error)return sendJson(res,503,{error:"Payment requests unavailable"});
    return sendJson(res,200,{requests:data||[]});
  }
  // Previously submitted payments can still be reviewed when new manual
  // payments have been disabled. Only a trusted owner can execute an action.
  const body=parseBody(req.body);
  if(!body||!UUID.test(body.paymentId)||!["approve","reject","retry"].includes(body.action))
    return sendJson(res,400,{error:"Invalid review request"});
  const note=typeof body.note==="string"?body.note.trim():"";
  if(note.length<10||note.length>400)
    return sendJson(res,400,{error:"Enter at least 10 characters of independent bank verification or rejection explanation"});
  const {data,error}=await db.rpc("cedar_review_manual_payment",{
    p_actor:player.id,p_payment:body.paymentId,p_action:body.action,p_note:note
  });
  if(error)return sendJson(res,503,{error:"Payment review could not complete; no new credits should have been granted"});
  if(!data?.ok)return sendJson(res,409,{error:"Review rejected: "+(data?.reason||"invalid state")});
  return sendJson(res,200,data);
}
