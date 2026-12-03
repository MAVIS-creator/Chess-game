import {createHash,timingSafeEqual} from "node:crypto";
import {OAuth2Client} from "google-auth-library";
import {coachDb} from "../server/cedar/_coachData.js";
import {adminReadiness} from "../server/cedar/_adminReadiness.js";
import {pattern as membershipPattern} from "../server/cedar/_membershipRequests.js";
import { sendJson } from "../server/cedar/_auth.js";
import { requireCedarAdmin,UUID,cedarAudit } from "../server/cedar/_cedarAdmin.js";
import {promotionsEnabled,giftEmailEnabled,promotionCode,promoFields,outboxFields,notifyGiftByReference,sendQueuedGiftEmail,sendExpiryEmailBatch} from "../server/cedar/_membership.js";

const sections=new Set(["overview","players","player","matches","ai","finance","plans","support","membership",
  "knowledge","security","staff","audit","infrastructure"]);
const ownerOnly=new Set(["membership","ai","finance","plans","knowledge","staff","audit","infrastructure"]);
const norm=(s,max=500)=>typeof s==="string"?s.trim().slice(0,max):"";
const jsonBody=req=>{
  if(typeof req.body==="string") {
    if(req.body.length>12000)return null;
    try{return JSON.parse(req.body)}catch{return null;}
  }
  return req.body && typeof req.body==="object" && !Array.isArray(req.body) ? req.body:null;
};
const mailOidc=new OAuth2Client();
const mailAudience="https://chess.klyvex-studios.tech/api/cedar-admin";
async function authorizeMailRunner(req){
  const supplied=req.headers?.authorization;
  if(typeof supplied!=="string"||!supplied.startsWith("Bearer ")||supplied.length>8192)return false;
  const secret=process.env.CEDAR_MAIL_CRON_SECRET;
  const digest=value=>createHash("sha256").update(value).digest();
  if(secret?.length>=32&&timingSafeEqual(digest(supplied),digest("Bearer "+secret)))return true;
  try{
    const ticket=await mailOidc.verifyIdToken({idToken:supplied.slice(7),audience:mailAudience});
    const claims=ticket.getPayload();
    return claims?.email_verified===true&&claims.email==="cedar-mail-scheduler@joint-inspection-510310.iam.gserviceaccount.com";
  }catch{return false;}
}
async function records(db,table,fields,limit=40){
  const {data,error}=await db.from(table).select(fields)
    .order("created_at",{ascending:false}).limit(limit);
  if(error)throw Error("Unable to load "+table);
  return data||[];
}
async function count(db,table){
  const {count,error}=await db.from(table).select("*",{head:true,count:"exact"});
  if(error)throw Error("Unable to count "+table);
  return count||0;
}
async function listUsers(db,page=1){
  const {data,error}=await db.auth.admin.listUsers({page,perPage:30});
  if(error)throw Error("Unable to list users");
  return (data?.users||[]).map(u=>({
    id:u.id,email:u.email||"",displayName:u.user_metadata?.display_name||
      u.user_metadata?.username||"Cedar player",
    createdAt:u.created_at,lastSignIn:u.last_sign_in_at||null
  }));
}

export default async function handler(req,res) {
  if(req.method==="POST"&&req.query?.section==="send-expiry-email"){
    if(!await authorizeMailRunner(req))
      return sendJson(res,403,{error:"Mail runner authorization required"});
    const db=coachDb();
    if(!db)return sendJson(res,503,{error:"Mail queue unavailable"});
    try{
      const {data:published,error:publishError}=await db.rpc("cedar_publish_expiration_reminders");
      if(publishError)return sendJson(res,503,{error:"Expiration reminder publication unavailable"});
      const result=await sendExpiryEmailBatch(db);
      return sendJson(res,result.configured?200:503,{...result,published});
    }catch{return sendJson(res,503,{error:"Mail queue unavailable"});}
  }
  if(!["GET","POST"].includes(req.method)){
    res.setHeader("Allow","GET, POST");
    return sendJson(res,405,{error:"GET or POST required"});
  }
  const ctx=await requireCedarAdmin(req,res);
  if(!ctx)return;
  const {player,db,role}=ctx;

  try{
    if(req.method==="GET"){
      const section=typeof req.query?.section==="string"?req.query.section:"overview";
      if(!sections.has(section))return sendJson(res,400,{error:"Unknown administration section"});
      if(ownerOnly.has(section)&&role!=="owner")
        return sendJson(res,403,{error:"Owner access required"});
      if(["players","player","matches","security"].includes(section)&&role==="support")
        return sendJson(res,403,{error:"Staff role cannot access this section"});
      if(section==="overview"){
        const [users,matches,archives,tickets,payments,requests]=await Promise.all([
          role==="support"?Promise.resolve(null):db.auth.admin.listUsers({page:1,perPage:1}).then(x=>x.error?null:x.data?.total??null),
          role==="support"?Promise.resolve(null):count(db,"cedar_match_history").catch(()=>null),
          role==="support"?Promise.resolve(null):count(db,"cedar_coach_game_archive").catch(()=>null),
          (async()=>{let query=db.from("coach_support_tickets").select("*",{head:true,count:"exact"}).eq("status","open");if(role!=="owner")query=query.not("subject","ilike",membershipPattern);const r=await query;return r.error?null:r.count??null;})(),
          role==="owner" ? db.from("coach_payments").select("*",{head:true,count:"exact"}).eq("status","pending").then(x=>x.error?null:x.count??null) : Promise.resolve(null),
          role==="owner"?count(db,"coach_ai_requests").catch(()=>null):Promise.resolve(null)
        ]);
        return sendJson(res,200,{section,role,stats:{
          users,matches,archivedGames:archives,openTickets:tickets,
          pendingPayments:payments,aiRequests:requests
        }});
      }
      if(section==="players"){
        const page=Math.min(10,Math.max(1,Number(req.query?.page)||1));
        const users=await listUsers(db,page);
        const ids=users.map(x=>x.id);
        const [{data:restrictions,error:restrictionError},{data:staff,error:staffError}]=await Promise.all([
          db.from("cedar_account_restrictions").select("user_id,scope,expires_at,lifted_at")
            .in("user_id",ids.length?ids:["00000000-0000-0000-0000-000000000000"]),
          db.from("coach_admin_roles").select("user_id,role")
            .in("user_id",ids.length?ids:["00000000-0000-0000-0000-000000000000"])
        ]);
        if(restrictionError||staffError)throw Error("Unable to verify player restrictions or staff roles");
        return sendJson(res,200,{section,page,users:users.map(u=>({
          ...u,staffRole:staff?.find(x=>x.user_id===u.id)?.role||null,
          restrictions:(restrictions||[]).filter(x=>x.user_id===u.id && !x.lifted_at
            && (!x.expires_at||Date.parse(x.expires_at)>Date.now()))
            .map(x=>({scope:x.scope,expiresAt:x.expires_at}))
        }))});
      }
      if(section==="player"){
        const id=norm(req.query?.userId,80);
        if(!UUID.test(id))return sendJson(res,400,{error:"Valid user ID required"});
        const [authResult,wallet,usage,entitlements,restrictions,matches,gifts]=await Promise.all([
          db.auth.admin.getUserById(id),
          db.from("coach_wallets").select("available_credits,reserved_credits").eq("user_id",id).maybeSingle(),
          db.from("coach_usage_daily").select("day_utc,ai_messages,deep_reviews,voice_seconds").eq("user_id",id)
            .order("day_utc",{ascending:false}).limit(7),
          db.from("coach_entitlements").select("id,plan_id,starts_at,expires_at,status").eq("user_id",id)
            .order("created_at",{ascending:false}).limit(12),
          db.from("cedar_account_restrictions").select("scope,reason,imposed_at,expires_at,lifted_at")
            .eq("user_id",id),
          db.from("cedar_match_history").select("difficulty,result,move_count,created_at")
            .eq("player_id",id).order("created_at",{ascending:false}).limit(8),
          db.from("coach_bonus_credits").select("credits_remaining,credits_granted,expires_at")
            .eq("user_id",id).gt("expires_at",new Date().toISOString()).limit(15)
        ]);
        if(authResult.error || !authResult.data?.user)return sendJson(res,404,{error:"User not found"});
        if([wallet,usage,entitlements,restrictions,matches,gifts].some(x=>x.error))throw Error("Unable to verify player account details");
        const ultra=role==="owner"?await db.rpc("coach_owner_ultra",{p_user:id}):null;
        return sendJson(res,200,{section,ownerUltra:ultra&&!ultra.error?ultra.data===true:null,user:{
          id,email:authResult.data.user.email||"",createdAt:authResult.data.user.created_at,
          displayName:authResult.data.user.user_metadata?.display_name||"Player"
        },wallet:wallet.data||null,usage:usage.data||[],entitlements:entitlements.data||[],
        restrictions:restrictions.data||[],matches:matches.data||[],
        bonusCredits:gifts.data||[]});
      }
      if(section==="matches"){
        return sendJson(res,200,{section,
          recent:await records(db,"cedar_match_history",
            "id,player_id,player_name,difficulty,result,move_count,status_text,created_at",35),
          archives:await records(db,"cedar_coach_game_archive",
            "id,user_id,player_color,human_result,difficulty,move_count,created_at",25)});
      }
      if(section==="infrastructure"){
        const cost=await db.rpc("coach_cost_overview");
        const knowledge=await db.from("coach_knowledge").select("id",{head:true,count:"exact"}).eq("published",true).eq("rights_reviewed",true);
        return sendJson(res,200,{section,readiness:adminReadiness(process.env,cost.error?null:cost.data),accountingUnavailable:Boolean(cost.error),publishedKnowledge:knowledge.error?null:knowledge.count??null,checkedAt:new Date().toISOString()});
      }
      if(section==="ai"){
        const cost=await db.rpc("coach_cost_overview");
        const [models,budget,requests,days]=await Promise.all([
          db.from("coach_models").select("model_key,display_name,provider,min_tier,credit_cost,max_output_tokens,enabled,updated_at")
            .order("credit_cost"),
          db.from("coach_global_ai_budget").select("*").eq("id",1).single(),
          records(db,"coach_ai_requests","id,user_id,tier_id,model_key,kind,status,credits,output_tokens,created_at",35),
          db.from("coach_usage_daily").select("day_utc,ai_messages,deep_reviews,voice_seconds")
            .order("day_utc",{ascending:false}).limit(25)
        ]);
        return sendJson(res,200,{section,costControls:cost.error?{migrationRequired:true}:cost.data,models:models.data||[],budget:budget.data||null,
          requests,usage:days.data||[],controlsEnabled:process.env.CEDAR_ADMIN_CONFIG_WRITES_ENABLED==="1"});
      }
      if(section==="finance"){
        const queue=await db.from("coach_bachs_events").select("event_id,event_type,payment_id,created_at").eq("needs_review",true).limit(30);
        const [payments,ledger,wallets,products,bank]=await Promise.all([
          records(db,"coach_payments","id,user_id,provider,product_id,amount_minor_units,currency,purpose,status,receipt_reference,created_at,processed_at",60),
          records(db,"coach_credit_ledger","user_id,delta,event_type,reference_id,created_at",50),
          db.from("coach_wallets").select("user_id,available_credits,reserved_credits").limit(30),
          db.from("coach_payment_products").select("*").limit(30),
          db.from("cedar_manual_payment_settings")
            .select("bank_name,account_name,account_number,transfer_note,enabled,updated_at")
            .eq("singleton",1).maybeSingle()
        ]);
        return sendJson(res,200,{section,reconciliation:queue.error?null:queue.data,payments,ledger,wallets:wallets.data||[],
          products:products.data||[],bank:bank.data||null,
          bankWritesEnabled:process.env.CEDAR_ADMIN_CONFIG_WRITES_ENABLED==="1",
          manualDeploymentEnabled:process.env.COACH_MANUAL_PAYMENTS_ENABLED==="1"});
      }
      if(section==="plans"){
        const [plans,models,products,budget]=await Promise.all([
          db.from("coach_plans").select("*").order("id"),
          db.from("coach_models").select("*").order("credit_cost"),
          db.from("coach_payment_products").select("*").order("id"),
          db.from("coach_global_ai_budget").select("*").eq("id",1).single()
        ]);
        let promotions=[],mailQueue=[],promotionsReady=false,emailQueueReady=false;
        if(promotionsEnabled()){
          const result=await db.from("cedar_promotions").select(promoFields).order("created_at",{ascending:false}).limit(100);
          if(!result.error){promotions=result.data||[];promotionsReady=true;}
        }
        if(giftEmailEnabled()){
          const result=await db.from("cedar_email_outbox").select(outboxFields).order("created_at",{ascending:false}).limit(50);
          if(!result.error){mailQueue=result.data||[];emailQueueReady=true;}
        }
        return sendJson(res,200,{section,plans:plans.data||[],models:models.data||[],
          products:products.data||[],budget:budget.data,promotions,mailQueue,promotionsReady,emailQueueReady,
          writesEnabled:process.env.CEDAR_ADMIN_CONFIG_WRITES_ENABLED==="1"});
      }
      if(section==="membership"){
        const base=()=>db.from("coach_support_tickets").select("id,user_id,subject,status,created_at,updated_at").ilike("subject",membershipPattern);
        const [recent,pending]=await Promise.all([
          base().order("updated_at",{ascending:false}).limit(100),
          db.from("coach_support_tickets").select("id",{head:true,count:"exact"}).ilike("subject",membershipPattern).neq("status","resolved")
        ]);
        if(recent.error||pending.error)throw Error("Membership requests unavailable");
        const tickets=recent.data||[];
        const decisions=tickets.length?await db.from("cedar_membership_decisions").select("ticket_id,decision").in("ticket_id",tickets.map(t=>t.id)):{data:[]};
        if(decisions.error)throw Error("Membership decisions unavailable");
        return sendJson(res,200,{section,tickets,decisions:decisions.data,pending:pending.count});
      }
      if(section==="support"){
        let q=db.from("coach_support_tickets").select("id,user_id,subject,status,created_at,updated_at").order("updated_at",{ascending:false}).limit(60);
        if(role!=="owner")q=q.not("subject","ilike",membershipPattern);
        const {data,error}=await q;if(error)throw Error("Support inbox unavailable");
        return sendJson(res,200,{section,tickets:data||[]});
      }
      if(section==="knowledge"){
        const {data,error}=await db.from("coach_knowledge")
          .select("id,source_title,source_author,source_license,topic,source_type,published,rights_reviewed,created_at")
          .order("created_at",{ascending:false}).limit(70);
        if(error)throw Error("Unable to read knowledge sources");
        return sendJson(res,200,{section,entries:data||[]});
      }
      if(section==="security"){
        const [restrictions,staff]=await Promise.all([
          db.from("cedar_account_restrictions")
            .select("user_id,scope,reason,imposed_by,imposed_at,expires_at,lifted_at")
            .order("imposed_at",{ascending:false}).limit(60),
          role==="owner"?db.from("coach_admin_roles").select("user_id,role,created_at").limit(40)
            :Promise.resolve({data:[]})
        ]);
        return sendJson(res,200,{section,restrictions:restrictions.data||[],
          staff:staff.data||[]});
      }
      if(section==="staff"){
        const {data:staff,error}=await db.from("coach_admin_roles")
          .select("user_id,role,created_at").order("created_at",{ascending:false}).limit(60);
        if(error)throw Error("Staff accounts unavailable");
        return sendJson(res,200,{section,staff:staff||[],
          info:"Staff sign in with standard Cedar credentials. Only pre-authorized accounts can access the admin area. Owner bootstrap must happen through trusted Supabase administration."});
      }
      if(section==="audit"){
        const [cedar,coach,manual]=await Promise.all([
          records(db,"cedar_admin_audit","id,actor_id,target_user_id,action,reason,created_at",60),
          records(db,"coach_admin_audit","id,actor_id,target_id,action,reason,created_at",60),
          records(db,"coach_payment_audit","id,payment_id,actor_id,action,created_at",35)
        ]);
        return sendJson(res,200,{section,cedar,coach,payments:manual});
      }
      return sendJson(res,400,{error:"Unknown section"});
    }

    const body=jsonBody(req);
    if(!body || typeof body.action!=="string")
      return sendJson(res,400,{error:"Invalid request"});
    const action=body.action;
    const reason=norm(body.reason,700);
    const target=norm(body.userId,80);
    if(["suspend","unsuspend"].includes(action)){
      if(role==="support")return sendJson(res,403,{error:"Moderator or owner required"});
      if(!UUID.test(target)||!["site","coach_arena"].includes(body.scope) ||
          reason.length<10 || !Number.isInteger(body.hours) ||
          body.hours<0 || body.hours>8760)
        return sendJson(res,400,{error:"User, scope, duration and reason required"});
      const {data,error}=await db.rpc("cedar_admin_restrict",{
        p_actor:player.id,p_target:target,p_scope:body.scope,
        p_action:action,p_reason:reason,p_hours:body.hours
      });
      if(error)throw Error("Moderation transaction failed");
      return sendJson(res,data?.ok?200:409,data);
    }
    if(role!=="owner")return sendJson(res,403,{error:"Owner required"});
    if(action==="promo_create"||action==="promo_disable"){
      if(!promotionsEnabled()||process.env.CEDAR_ADMIN_CONFIG_WRITES_ENABLED!=="1")
        return sendJson(res,403,{error:"Promotions are not enabled"});
      if(action==="promo_disable"){
        if(!UUID.test(String(body.promotionId||"")))return sendJson(res,400,{error:"Invalid promotion"});
        const {data,error}=await db.rpc("cedar_disable_promotion",{p_actor:player.id,p_id:body.promotionId});
        return sendJson(res,error?503:data?.ok?200:409,error?{error:"Promotion service unavailable"}:data?.ok?data:{error:"Promotion not changed"});
      }
      const code=promotionCode(body.code),label=norm(body.label,100),kind=body.kind;
      const hours=Number(body.durationHours),max=Number(body.maxRedemptions),days=Number(body.validDays);
      const plan=kind==="plan"?body.planId:null,credits=kind==="credits"?Number(body.credits):0;
      if(!code||label.length<3||!["plan","credits"].includes(kind)||!Number.isInteger(hours)||hours<1||hours>720||
         !Number.isInteger(max)||max<1||max>1000||!Number.isInteger(days)||days<1||days>90||
         (kind==="plan"&&!["advanced","master"].includes(plan))||(kind==="credits"&&(!Number.isInteger(credits)||credits<1||credits>1000)))
        return sendJson(res,400,{error:"Enter a valid promotion code and bounded reward"});
      const {data,error}=await db.rpc("cedar_create_promotion",{p_actor:player.id,p_hash:code.hash,p_hint:code.hint,
        p_label:label,p_kind:kind,p_plan:plan,p_credits:credits,p_hours:hours,p_max:max,p_days:days});
      return sendJson(res,error?503:data?.ok?201:409,error?{error:"Promotion service unavailable"}:data?.ok?data:{error:data?.reason||"Promotion not created"});
    }
    if(action==="gift_email_send"){
      if(!giftEmailEnabled())return sendJson(res,403,{error:"Transactional mail not configured"});
      if(!UUID.test(String(body.notificationId||"")))return sendJson(res,400,{error:"Invalid notification"});
      const result=await sendQueuedGiftEmail(db,body.notificationId);
      return sendJson(res,result.emailStatus==="accepted"?200:409,result.emailStatus==="accepted"?{ok:true,...result}:{error:"Email status: "+result.emailStatus});
    }
    if(action==="staff_grant"||action==="staff_revoke"){
      if(!UUID.test(target)||!["moderator","support"].includes(body.role)||
         reason.length<10||reason.length>500)
        return sendJson(res,400,{error:"Valid existing account, staff role and audit reason required"});
      const {data,error}=await db.rpc("cedar_manage_staff",{
        p_actor:player.id,p_target:target,p_action:action==="staff_grant"?"grant":"revoke",
        p_role:body.role,p_reason:reason
      });
      if(error)throw Error("Could not update Cedar staff role");
      return sendJson(res,data?.ok?200:409,data?.ok?data:{error:data?.reason||"Staff change denied"});
    }
    if(action==="review_membership"){
      if(role!=="owner")return sendJson(res,403,{error:"Owner access required"});
      const ticketId=norm(body.ticketId,80);
      const hours=body.decision==="approved"?Number(body.hours):null;
      if(!UUID.test(ticketId)||!["approved","declined","information"].includes(body.decision)||
        (hours!==null&&(!Number.isInteger(hours)||hours<1||hours>8760)))
        return sendJson(res,400,{error:"Invalid membership decision or duration"});
      const {data,error}=await db.rpc("cedar_review_membership",{
        p_actor:player.id,p_ticket:ticketId,p_decision:body.decision,p_hours:hours,p_message:norm(body.message,1500)
      });
      if(error)throw Error("Membership review failed");
      if(!data?.ok)return sendJson(res,409,{error:data?.reason||"Membership review declined"});
      if(data.reference){
        const email=await notifyGiftByReference(db,"plan",data.reference);
        return sendJson(res,200,{...data,...email});
      }
      return sendJson(res,200,data);
    }
    if(["gift_credits","grant_plan","revoke_plan"].includes(action)){
      if(!UUID.test(target)||reason.length<10)
        return sendJson(res,400,{error:"Target account and meaningful reason required"});
      const key=norm(body.key,80);
      if(!UUID.test(key))return sendJson(res,400,{error:"Unique action identifier required"});
      const hours=Number(body.hours),amount=Number(body.amount);
      if(!Number.isInteger(hours)||hours<0||hours>8760||
          !Number.isInteger(amount)||amount<0||amount>10000)
        return sendJson(res,400,{error:"Invalid gift amount or duration"});
      const {data,error}=await db.rpc("coach_admin_mutation",{
        p_actor:player.id,p_target:target,p_action:action,p_reason:reason,
        p_key:key,p_amount:amount,p_hours:hours,p_plan:body.planId||null
      });
      if(error)throw Error("Gift/revocation failed");
      if(data?.ok&&!data.duplicate&&["grant_plan","gift_credits"].includes(action)){
        const email=await notifyGiftByReference(db,action==="grant_plan"?"plan":"credits",data.reference);
        return sendJson(res,200,{...data,...email});
      }
      return sendJson(res,data?.ok?200:409,data?.ok?data:{error:data?.reason||"Gift/revocation denied"});
    }
    if(["set_model","set_plan","set_budget","set_product","set_bank","publish_knowledge"].includes(action)){
      if(process.env.CEDAR_ADMIN_CONFIG_WRITES_ENABLED!=="1")
        return sendJson(res,403,{error:"Configuration writes must be explicitly enabled"});
      if(reason.length<10)return sendJson(res,400,{error:"Reason required"});
      if(action==="set_model"){
        const key=norm(body.modelKey,80);
        if(!/^cedar-[a-z-]{3,40}$/.test(key)||typeof body.enabled!=="boolean")
          return sendJson(res,400,{error:"Invalid model selection"});
        const {data,error}=await db.from("coach_models")
          .update({enabled:body.enabled,updated_at:new Date().toISOString()})
          .eq("model_key",key).select("model_key,enabled").maybeSingle();
        if(error||!data)return sendJson(res,409,{error:"Model not found"});
        await cedarAudit(db,player.id,null,"model_toggle",reason,{key,enabled:body.enabled});
        return sendJson(res,200,{ok:true,model:data});
      }
      if(action==="set_plan"){
        const planId=norm(body.planId,25);
        if(!["lite","advanced","master"].includes(planId)||
          typeof body.enabled!=="boolean"||
          !Number.isInteger(body.dailyChatLimit) || body.dailyChatLimit<0 || body.dailyChatLimit>1000 ||
          !Number.isInteger(body.dailyVoiceSeconds) || body.dailyVoiceSeconds<0 || body.dailyVoiceSeconds>36000 ||
          !Number.isInteger(body.dailyDeepReviews) || body.dailyDeepReviews<0 || body.dailyDeepReviews>500 ||
          !Number.isInteger(body.dailyCreditGrant) || body.dailyCreditGrant<0 || body.dailyCreditGrant>100000)
          return sendJson(res,400,{error:"Invalid plan limits"});
        const patch={enabled:body.enabled,daily_chat_limit:body.dailyChatLimit,
          daily_voice_seconds:body.dailyVoiceSeconds,daily_deep_reviews:body.dailyDeepReviews,
          daily_credit_grant:body.dailyCreditGrant,updated_at:new Date().toISOString()};
        const {data,error}=await db.from("coach_plans").update(patch).eq("id",planId)
          .select("id,enabled").maybeSingle();
        if(error||!data)return sendJson(res,409,{error:"Plan not found"});
        await cedarAudit(db,player.id,null,"plan_limits",reason,{planId,...patch});
        return sendJson(res,200,{ok:true,plan:data});
      }
      if(action==="set_bank"){
        const bankName=norm(body.bankName,100);
        const accountName=norm(body.accountName,120);
        const accountNumber=norm(body.accountNumber,18);
        const transferNote=norm(body.transferNote,500);
        if(bankName.length<2||accountName.length<2||!/^[0-9]{10}$/.test(accountNumber)||
          typeof body.enabled!=="boolean"){
          return sendJson(res,400,{
            error:"Enter the receiving bank, account holder name, and complete 10-digit account number."
          });
        }
        const {data,error}=await db.rpc("cedar_set_manual_bank_details",{
          p_actor:player.id,p_bank_name:bankName,p_account_name:accountName,
          p_account_number:accountNumber,p_transfer_note:transferNote,
          p_enabled:body.enabled,p_reason:reason
        });
        if(error)throw Error("Could not save bank details");
        if(!data?.ok)return sendJson(res,409,{error:data?.reason||"Bank update refused"});
        return sendJson(res,200,{
          ok:true,enabled:data.enabled,accountLast4:data.account_last4
        });
      }
      if(action==="set_product"){
        const id=norm(body.productId,80),name=norm(body.name,120);
        const purpose=norm(body.purpose,20),currency=norm(body.currency,3);
        const planId=norm(body.planId,20)||null;
        const amount=body.priceMinor,credits=body.credits,hours=body.durationHours;
        const enabled=body.enabled;
        if(!/^[a-z0-9_-]{3,80}$/.test(id)||name.length<3||
           !["daily_pass","credit_pack"].includes(purpose)||
           currency!=="NGN"||typeof enabled!=="boolean"||
           !Number.isInteger(amount)||amount<100||amount>1_000_000_000||
           !Number.isInteger(credits)||credits<0||credits>100000||
           !Number.isInteger(hours)||hours<0||hours>8760||
           (purpose==="daily_pass"&&(!["advanced","master"].includes(planId)||hours<1))||
           (purpose==="credit_pack"&&(planId!==null||credits<1||hours!==0))){
          return sendJson(res,400,{error:"Invalid payment product, pricing or limits"});
        }
        if(purpose==="daily_pass"&&enabled){
          const {data:plan}=await db.from("coach_plans")
            .select("enabled").eq("id",planId).maybeSingle();
          if(!plan?.enabled) return sendJson(res,409,{
            error:"This plan must be enabled before a pass can be offered"});
        }
        const record={id,name,purpose,plan_id:planId,credits,
          duration_hours:hours,amount_minor_units:amount,currency,
          enabled,updated_at:new Date().toISOString()};
        const {error}=await db.from("coach_payment_products").upsert(record,{onConflict:"id"});
        if(error)throw Error("Could not update payment product");
        await cedarAudit(db,player.id,null,"payment_product",reason,{
          id,purpose,amount_minor_units:amount,currency,enabled,
          credits,duration_hours:hours,plan_id:planId
        });
        return sendJson(res,200,{ok:true,productId:id});
      }
      if(action==="set_budget"){
        const daily=Number(body.dailyCeiling),monthly=Number(body.monthlyCeiling);
        if(!Number.isInteger(daily)||daily<0||daily>10000||
           !Number.isInteger(monthly)||monthly<0||monthly>100000)
          return sendJson(res,400,{error:"Invalid request ceilings"});
        const {error}=await db.from("coach_global_ai_budget").update({
          daily_ceiling:daily,monthly_ceiling:monthly,updated_at:new Date().toISOString()
        }).eq("id",1);
        if(error)throw Error("Could not update budget ceiling");
        await cedarAudit(db,player.id,null,"ai_budget",reason,{daily,monthly});
        return sendJson(res,200,{ok:true,daily,monthly});
      }
      if(action==="publish_knowledge"){
        if(!UUID.test(body.id)||typeof body.published!=="boolean")
          return sendJson(res,400,{error:"Invalid knowledge entry"});
        const {data:entry}=await db.from("coach_knowledge")
          .select("rights_reviewed,source_license").eq("id",body.id).maybeSingle();
        if(!entry || (body.published && (!entry.rights_reviewed||!entry.source_license)))
          return sendJson(res,409,{error:"Copyright/accuracy review required before publishing"});
        const {error}=await db.from("coach_knowledge")
          .update({published:body.published}).eq("id",body.id);
        if(error)throw Error("Could not update knowledge state");
        await cedarAudit(db,player.id,null,"knowledge_publication",reason,
          {id:body.id,published:body.published});
        return sendJson(res,200,{ok:true});
      }
    }
    return sendJson(res,400,{error:"Unsupported administrative action"});
  }catch{
    return sendJson(res,503,{error:"Admin operation failed; refresh data before retrying"});
  }
}
