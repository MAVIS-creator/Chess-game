import { requirePlayer,sendJson } from "./_auth.js";
import { coachDb } from "./_coachData.js";
import { cedarStaff } from "./_cedarAdmin.js";

// Own-account restriction reads use the verified session and existing RLS,
// not an administrative database credential. Privileged APIs retain RBAC.
export default async function handler(req,res) {
  if(req.method!=="GET"){res.setHeader("Allow","GET");return sendJson(res,405,{error:"GET required"});}
  const player=await requirePlayer(req,res,{allowRestricted:true});
  if(!player)return;
  try{
    const url=(process.env.VITE_SUPABASE_URL||"").replace(/\/$/,"");
    const key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    const authorization=Array.isArray(req.headers.authorization)?req.headers.authorization[0]:req.headers.authorization;
    const headers={apikey:key,Authorization:authorization};
    const read=async(table,filter)=>{
      const params=new URLSearchParams({user_id:"eq."+player.id,select:"scope,expires_at,reason",[filter]:"is.null"});
      const result=await fetch(url+"/rest/v1/"+table+"?"+params,{headers,signal:AbortSignal.timeout(5000)});
      if(!result.ok)throw Error("Restriction lookup failed");
      const rows=await result.json();
      if(!Array.isArray(rows)||rows.some(r=>!r||!["site","coach_arena"].includes(r.scope)||(r.expires_at!==null&&!Number.isFinite(Date.parse(r.expires_at)))))throw Error("Invalid restriction data");
      return rows;
    };
    const [restrictions,legacy]=await Promise.all([read("cedar_account_restrictions","lifted_at"),read("coach_suspensions","revoked_at")]);
    const now=Date.now();
    const active=rows=>rows.filter(x=>!x.expires_at||Date.parse(x.expires_at)>now);
    const site=active(restrictions).find(x=>x.scope==="site");
    const coach=active(restrictions).find(x=>x.scope==="coach_arena")||active(legacy).find(x=>x.scope==="coach_arena");
    // The role is informational; no authorization decision depends on this fallback.
    let role=null;
    try{const db=coachDb();if(db)role=await cedarStaff(db,player.id);}catch{console.warn("cedar-access: optional staff lookup unavailable");}
    return sendJson(res,200,{siteRestricted:Boolean(site),coachRestricted:Boolean(coach),
      siteReason:site?.reason||null,coachReason:coach?.reason||null,
      siteExpiresAt:site?.expires_at||null,coachExpiresAt:coach?.expires_at||null,adminRole:role});
  }catch{console.error("cedar-access: authenticated restriction lookup failed");return sendJson(res,503,{error:"Could not confirm account access"});}
}
