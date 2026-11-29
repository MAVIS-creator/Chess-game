import { requirePlayer,sendJson } from "./_auth.js";
import { coachDb } from "./_coachData.js";
import { cedarStaff } from "./_cedarAdmin.js";
export default async function handler(req,res){
 if(req.method!=="GET"){res.setHeader("Allow","GET");return sendJson(res,405,{error:"GET required"});}
 const player=await requirePlayer(req,res);
 if(!player)return;
 const db=coachDb();
 if(!db)return sendJson(res,503,{error:"Admin service unavailable"});
 try {
   const role=await cedarStaff(db,player.id);
   return sendJson(res,200,{allowed:Boolean(role),role:role||null});
 }catch{return sendJson(res,503,{error:"Permission lookup unavailable"});}
}
