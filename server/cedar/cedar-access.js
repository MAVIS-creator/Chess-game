import { requirePlayer,sendJson } from "./_auth.js";
import { coachDb } from "./_coachData.js";
import { cedarStaff } from "./_cedarAdmin.js";

/** Authenticated identity / restriction status, never a privilege grant. */
export default async function handler(req,res) {
  if(req.method!=="GET"){res.setHeader("Allow","GET");return sendJson(res,405,{error:"GET required"});}
  const player=await requirePlayer(req,res,{allowRestricted:true});
  if(!player) return;
  try{
    const db=coachDb();
    if(!db) {
      console.error("cedar-access: missing server database configuration");
      return sendJson(res,503,{error:"Cedar access controls are unavailable"});
    }
    const [{data:restrictions,error},{data:legacy,error:legacyError},role]=await Promise.all([
      db.from("cedar_account_restrictions").select("scope,expires_at,reason")
        .eq("user_id",player.id).is("lifted_at",null),
      db.from("coach_suspensions").select("scope,expires_at,reason")
        .eq("user_id",player.id).is("revoked_at",null).maybeSingle(),
      cedarStaff(db,player.id)
    ]);
    if(error||legacyError) throw Error("Restriction lookup failed");
    const now=Date.now();
    const active=(restrictions||[]).filter(x=>!x.expires_at || Date.parse(x.expires_at)>now);
    const site=active.find(x=>x.scope==="site");
    const coach=active.find(x=>x.scope==="coach_arena")
      || (legacy && (!legacy.expires_at||Date.parse(legacy.expires_at)>now) ? legacy:null);
    return sendJson(res,200,{
      siteRestricted:Boolean(site),coachRestricted:Boolean(coach),
      siteReason:site?.reason||null,coachReason:coach?.reason||null,
      siteExpiresAt:site?.expires_at||null,coachExpiresAt:coach?.expires_at||null,
      adminRole:role
    });
  }catch{console.error("cedar-access: authenticated access lookup failed");return sendJson(res,503,{error:"Could not confirm account access"});}
}
