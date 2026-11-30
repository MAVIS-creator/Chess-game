import { requirePlayer, sendJson, allowRequest } from "./_auth.js";
import { coachDb } from "./_coachData.js";

// Staff roles are stored in the server-owned coach_admin_roles table.
// No user can assign a role from the client. There is deliberately no
// email/username owner bypass: first owner must be seeded by an operator.
export async function cedarStaff(db,userId) {
  const {data,error}=await db.from("coach_admin_roles")
    .select("role").eq("user_id",userId).maybeSingle();
  if(error) throw Error("Cannot validate staff permissions");
  return ["owner","moderator","support"].includes(data?.role) ? data.role : null;
}
export async function requireCedarAdmin(req,res,roles=["owner","moderator","support"]) {
  const player=await requirePlayer(req,res);
  if(!player) return null;
  const db=coachDb();
  if(!db){sendJson(res,503,{error:"Site administration is not configured"});return null;}
  try {
    const role=await cedarStaff(db,player.id);
    if(!role||!roles.includes(role)) {
      sendJson(res,403,{error:"Cedar administration access denied"});
      return null;
    }
    if(!allowRequest(player.id,"cedar-admin",60,60000)){
      sendJson(res,429,{error:"Too many admin requests"});
      return null;
    }
    return {player,db,role};
  }catch {
    sendJson(res,503,{error:"Could not verify Cedar administration permissions"});
    return null;
  }
}
export const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export async function cedarAudit(db,actor,target,action,reason,details={}) {
  const {error}=await db.from("cedar_admin_audit").insert({
    actor_id:actor,target_user_id:target||null,action,reason,details
  });
  if(error) throw Error("Admin operation completed but could not be audited");
}
