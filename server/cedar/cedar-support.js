import { notifyMembershipMessage } from "./_membership.js";
import { requirePlayer,sendJson,allowRequest } from "./_auth.js";
import { coachDb } from "./_coachData.js";
import { cedarStaff,UUID,cedarAudit } from "./_cedarAdmin.js";
import {prefix,pattern,membershipSubject,planName,mayRead,alertOwner} from "./_membershipRequests.js";

const dataBody=req=>{
  if(typeof req.body==="string"){if(req.body.length>5500)return null;
    try{return JSON.parse(req.body)}catch{return null;}}
  return req.body && typeof req.body==="object" && !Array.isArray(req.body) ? req.body:null;
};
const clean=(x,max)=>typeof x==="string"?x.trim().slice(0,max):"";
const isActive=(r)=>r && !r.lifted_at && (!r.expires_at||Date.parse(r.expires_at)>Date.now());

export default async function handler(req,res){
  if(!["GET","POST"].includes(req.method)){
    res.setHeader("Allow","GET, POST");
    return sendJson(res,405,{error:"GET or POST required"});
  }
  // Appeals remain available even when ordinary Cedar access is suspended.
  const player=await requirePlayer(req,res,{allowRestricted:true});
  if(!player)return;
  if(!allowRequest(player.id,"cedar-support",25,60000))
    return sendJson(res,429,{error:"Support is receiving too many requests. Try again shortly."});
  const db=coachDb();
  if(!db)return sendJson(res,503,{error:"Support database is unavailable"});
  try{
    const [roleResult,restrictResult]=await Promise.all([
      cedarStaff(db,player.id),
      db.from("cedar_account_restrictions").select("scope,expires_at,lifted_at")
        .eq("user_id",player.id).eq("scope","site").maybeSingle()
    ]);
    // Even a former moderator cannot view everyone else's tickets when banned.
    if(restrictResult.error)throw Error("Restrictions unavailable");
    const restricted=isActive(restrictResult.data);
    const role=restricted?null:roleResult;
    const isStaff=Boolean(role);
    if(req.method==="GET"){
      const ticketId=typeof req.query?.ticketId==="string"?req.query.ticketId:"";
      const all=req.query?.all==="1"&&isStaff;
      if(ticketId){
        if(!UUID.test(ticketId))return sendJson(res,400,{error:"Invalid ticket identifier"});
        let query=db.from("coach_support_tickets")
          .select("id,user_id,subject,status,created_at,updated_at").eq("id",ticketId);
        if(!isStaff)query=query.eq("user_id",player.id);
        const {data:ticket,error}=await query.maybeSingle();
        if(error||!ticket||!mayRead(ticket,player.id,role))return sendJson(res,404,{error:"Support conversation not found"});
        const {data:messages,error:readError}=await db.from("coach_support_messages")
          .select("id,author_id,author_role,message,created_at")
          .eq("ticket_id",ticketId).order("created_at",{ascending:true}).limit(200);
        if(readError)throw Error("Messages unavailable");
        return sendJson(res,200,{ticket,messages:messages||[],staff:isStaff});
      }
      let query=db.from("coach_support_tickets")
        .select("id,user_id,subject,status,created_at,updated_at")
        .order("updated_at",{ascending:false}).limit(60);
      if(!all)query=query.eq("user_id",player.id);
      else if(role!=="owner")query=query.not("subject","ilike",pattern);
      const {data,error}=await query;
      if(error)throw Error("Tickets unavailable");
      return sendJson(res,200,{tickets:data||[],staff:isStaff});
    }
    const body=dataBody(req);
    if(!body)return sendJson(res,400,{error:"Invalid support message"});
    if(body.action==="membership_request"){
      if(restricted)return sendJson(res,403,{error:"Membership requests are unavailable for restricted accounts."});
      const plan=planName(body.plan),key=clean(body.requestId,80),note=clean(body.message,1500);
      if(!plan||!UUID.test(key))return sendJson(res,400,{error:"Select a valid membership."});
      const subject=prefix+plan;
      const membershipPattern=subject.split(" · ")[0]+" · %";
      const findPending=()=>db.from("coach_support_tickets").select("id")
        .eq("user_id",player.id).like("subject",membershipPattern).neq("status","resolved").limit(1).maybeSingle();
      const prior=await db.from("coach_support_tickets").select("id,user_id,subject,status").eq("id",key).maybeSingle();
      if(prior.error)throw Error("Request lookup unavailable");
      if(prior.data&&(prior.data.user_id!==player.id||prior.data.subject!==subject))return sendJson(res,409,{error:"Request identifier in use."});
      if(!prior.data){
        const {data:existing,error:lookupError}=await findPending();
        if(lookupError)throw Error("Pending request lookup unavailable");
        if(existing)return sendJson(res,200,{ok:true,ticketId:existing.id,duplicate:true});
        const {count,error}=await db.from("coach_support_tickets").select("*",{head:true,count:"exact"}).eq("user_id",player.id).gte("created_at",new Date(Date.now()-3600000).toISOString());
        if(error)throw Error("Request limit unavailable");
        if((count||0)>=4)return sendJson(res,429,{error:"Too many new requests this hour."});
        const result=await db.from("coach_support_tickets").insert({id:key,user_id:player.id,subject,status:"open"});
        if(result.error){
          if(result.error.code==="23505"){
            const duplicate=await findPending();
            if(!duplicate.error&&duplicate.data&&duplicate.data.id!==key)
              return sendJson(res,200,{ok:true,ticketId:duplicate.data.id,duplicate:true});
          }
          const check=await db.from("coach_support_tickets").select("user_id,subject").eq("id",key).maybeSingle();
          if(check.error||check.data?.user_id!==player.id||check.data.subject!==subject)throw Error("Request creation unavailable");
        }
      }
      const prev=await db.from("coach_support_messages").select("id").eq("id",key).eq("ticket_id",key).maybeSingle();
      if(prev.error)throw Error("Message lookup unavailable");
      if(prev.data)return sendJson(res,200,{ok:true,ticketId:key,duplicate:true});
      if(prior.data?.status==="resolved")return sendJson(res,409,{error:"Start a new request."});
      const message="I am interested in "+plan+". Please confirm availability and next steps privately. No payment has been made."+(note?"\n\n"+note:"");
      const {error}=await db.from("coach_support_messages").insert({id:key,ticket_id:key,author_id:player.id,author_role:"student",message});
      if(error){
        const check=await db.from("coach_support_messages").select("id").eq("id",key).eq("ticket_id",key).maybeSingle();
        if(check.error||!check.data)throw Error("Message not saved; retry the same request.");
        return sendJson(res,200,{ok:true,ticketId:key,duplicate:true});
      }
      const [status]=await Promise.all([alertOwner(db),notifyMembershipMessage(db,key)]);
      if(status!=="accepted")console.warn("Cedar membership alert:",status);
      return sendJson(res,201,{ok:true,ticketId:key});
    }
    if(body.action==="open"){
      const subject=clean(body.subject,140),message=clean(body.message,3000);
      if(subject.length<5||message.length<2||membershipSubject(subject))return sendJson(res,400,{error:"Subject and message required"});
      const since=new Date(Date.now()-3600000).toISOString();
      const {count,error:countError}=await db.from("coach_support_tickets")
        .select("*",{head:true,count:"exact"})
        .eq("user_id",player.id).gte("created_at",since);
      if((count||0)>=4)return sendJson(res,429,{error:"Too many new tickets this hour"});
      const {data:ticket,error}=await db.from("coach_support_tickets")
        .insert({user_id:player.id,subject,status:"open"})
        .select("id").single();
      if(error||!ticket)throw Error("Could not create ticket");
      const {error:messageError}=await db.from("coach_support_messages").insert({
        ticket_id:ticket.id,author_id:player.id,author_role:"student",message
      });
      if(messageError)throw Error("Ticket created but could not save message");
      return sendJson(res,201,{ok:true,ticketId:ticket.id});
    }
    const ticketId=clean(body.ticketId,80);
    if(!UUID.test(ticketId))return sendJson(res,400,{error:"Valid ticket required"});
    let query=db.from("coach_support_tickets")
      .select("id,user_id,status,subject").eq("id",ticketId);
    if(!isStaff)query=query.eq("user_id",player.id);
    const {data:ticket,error}=await query.maybeSingle();
    if(error||!ticket||!mayRead(ticket,player.id,role))return sendJson(res,404,{error:"Ticket not found"});
    const canHandle=isStaff&&(!membershipSubject(ticket.subject)||role==="owner")&&ticket.user_id!==player.id;
    const isMembership=membershipSubject(ticket.subject);
    if(body.action==="reply"){
      const message=clean(body.message,3000);
      if(message.length<2)return sendJson(res,400,{error:"Message required"});
      if(ticket.status==="resolved"&&(!canHandle||isMembership))
        return sendJson(res,409,{error:"Open a new ticket if the issue persists"});
      const since=new Date(Date.now()-60000).toISOString();
      const {count,error:countError}=await db.from("coach_support_messages")
        .select("*",{head:true,count:"exact"}).eq("ticket_id",ticketId)
        .eq("author_id",player.id).gte("created_at",since);
      if(countError)throw Error("Reply limit unavailable");
      if((count||0)>=10)return sendJson(res,429,{error:"Too many support messages"});
      const {error:writeError}=await db.from("coach_support_messages").insert({
        ticket_id:ticketId,author_id:player.id,
        author_role:canHandle?"staff":"student",message
      });
      if(writeError)throw Error("Could not send support reply");
      let update=db.from("coach_support_tickets").update({
        status:canHandle?"awaiting_student":"open",updated_at:new Date().toISOString()
      }).eq("id",ticketId);
      if(isMembership)update=update.neq("status","resolved");
      const {error:statusError}=await update;
      if(statusError)throw Error("Could not update support status");
      if(canHandle)await cedarAudit(db,player.id,ticket.user_id,"support_reply","Support reply sent",{ticketId});
      else if(membershipSubject(ticket.subject)){
        const status=await alertOwner(db);if(status!=="accepted")console.warn("Cedar membership alert:",status);
      }
      return sendJson(res,200,{ok:true});
    }
    if(body.action==="set_status"&&canHandle){
      if(isMembership)return sendJson(res,409,{error:"Use the membership review controls."});
      const status=clean(body.status,35);
      if(!["open","awaiting_student","resolved"].includes(status))
        return sendJson(res,400,{error:"Invalid support status"});
      const {error:updateError}=await db.from("coach_support_tickets")
        .update({status,updated_at:new Date().toISOString()}).eq("id",ticketId);
      if(updateError)throw Error("Unable to change support status");
      await cedarAudit(db,player.id,ticket.user_id,"support_status","Support ticket status changed",
        {ticketId,status});
      return sendJson(res,200,{ok:true,status});
    }
    return sendJson(res,403,{error:"Unsupported support action"});
  }catch{
    return sendJson(res,503,{error:"Support is temporarily unavailable. Please retry."});
  }
}
