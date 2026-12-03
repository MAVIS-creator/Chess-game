import { requirePlayer, allowRequest, sendJson } from "./_auth.js";
import { coachDb, getCoachAccount } from "./_coachData.js";

export default async function handler(req,res) {
  if (req.method !== "GET") {
    res.setHeader("Allow","GET");
    return sendJson(res,405,{error:"GET required"});
  }
  const player=await requirePlayer(req,res);
  if (!player) return;
  if (!allowRequest(player.id,"coach-account",20,60000)) {
    return sendJson(res,429,{error:"Please retry later"});
  }
  const db=coachDb();
  if (!db) return sendJson(res,503,{error:"Coach account service is not configured",code:"account_not_configured"});
  try {
    return sendJson(res,200,await getCoachAccount(db,player.id));
  } catch {
    return sendJson(res,503,{error:"Could not load your Coach Arena credits and limits",code:"account_data_unavailable"});
  }
}
