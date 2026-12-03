import { requirePlayer, allowRequest, sendJson } from "./_auth.js";
import { coachDb, getCoachAccount } from "./_coachData.js";
import {promotionsEnabled,promotionCode,notifyGiftByReference} from "./_membership.js";

/**
 * Cedar Account Hub. Every query is scoped to the verified JWT subject.
 * Service-role privileges never pass to the browser.
 * Server-owned notifications/rewards/balances cannot be written by users.
 */
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const sections=new Set(["overview","billing","progress","library","privacy","notifications","notification-count","rewards","export","connections"]);
const categories=new Set(["opening","tactics","endgame","calculation","strategy","habit"]);
const clean=(v,max=150)=>typeof v==="string"?v.trim().slice(0,max):"";
const safeBool=v=>typeof v==="boolean";
const required=(result,name)=>{
  if(result?.error)throw Error("Unable to read "+name);
  return result?.data||[];
};
async function currentPrefs(db,userId) {
  const {data,error}=await db.from("cedar_player_preferences").select("*").eq("user_id",userId).maybeSingle();
  if(error)throw Error("Preferences unavailable");
  return data||{
    user_id:userId,learn_from_games:false,remember_coaching:false,
    payment_updates:true,support_updates:true,training_reminders:false
  };
}
const getPrefs=(p)=>({
  learnFromGames:!!p.learn_from_games,rememberCoaching:!!p.remember_coaching,
  paymentUpdates:!!p.payment_updates,supportUpdates:!!p.support_updates,
  trainingReminders:!!p.training_reminders
});
async function recentGames(db,userId,max=150) {
  const result=await db.from("cedar_match_history")
    .select("id,difficulty,result,move_count,created_at,opening_uci")
    .eq("player_id",userId).order("created_at",{ascending:false}).limit(max);
  return required(result,"game history");
}
function summarizeGames(games) {
  const count=games.length;
  const tally=(records)=>({
    total:records.length,wins:records.filter(g=>g.result==="win").length,
    losses:records.filter(g=>g.result==="loss").length,
    draws:records.filter(g=>g.result==="draw").length
  });
  const all=tally(games);
  const rate=all.total?Math.round(((all.wins+0.5*all.draws)/all.total)*100):null;
  const first=tally(games.slice(0,10)),before=tally(games.slice(10,20));
  const trend=first.total>=5&&before.total>=5?
    Math.round(100*(first.wins+0.5*first.draws)/first.total)-
    Math.round(100*(before.wins+0.5*before.draws)/before.total):null;
  const byDifficulty={};
  for(const g of games){
    const key=clean(g.difficulty,45)||"Other";
    byDifficulty[key] ||= {total:0,wins:0,losses:0,draws:0};
    byDifficulty[key].total++;
    if(["win","loss","draw"].includes(g.result))byDifficulty[key][g.result==="win"?"wins":g.result==="loss"?"losses":"draws"]++;
  }
  const openingCounts={};
  for(const g of games){
    const moves=Array.isArray(g.opening_uci)?g.opening_uci.slice(0,4).filter(x=>typeof x==="string"):[];
    if(moves.length>=2){const line=moves.join(" ");openingCounts[line]=(openingCounts[line]||0)+1;}
  }
  return {sampledGames:count,scoreRate:rate,trendPoints:trend,...all,
    lastTen:first,previousTen:before,byDifficulty,
    openingSamples:Object.entries(openingCounts).sort((a,b)=>b[1]-a[1]).slice(0,5)
      .map(([moves,count])=>({moves,count})),
    notice:"Scores are based on your saved games versus Cedar AI. This is not an official Elo or FIDE rating."
  };
}
const formatEntry=(row)=>({
  id:row.id,source:row.source,white:row.white_player,black:row.black_player,
  userColor:row.user_color,result:row.result,playedAt:row.played_at||row.created_at,
  pgn:row.pgn
});
async function accountExport(db,userId){
  const limit=400;
  const entries=await Promise.all([
    db.from("cedar_match_history").select("difficulty,result,move_count,opening_uci,created_at")
      .eq("player_id",userId).order("created_at",{ascending:false}).limit(limit),
    db.from("coach_conversations").select("id,title,mode,source,current_fen,created_at,updated_at")
      .eq("user_id",userId).order("updated_at",{ascending:false}).limit(limit),
    db.from("coach_messages").select("conversation_id,role,content,created_at")
      .eq("user_id",userId).order("created_at",{ascending:false}).limit(limit),
    db.from("coach_games").select("source,pgn,white_player,black_player,result,created_at")
      .eq("user_id",userId).order("created_at",{ascending:false}).limit(100),
    db.from("cedar_coach_game_archive").select("pgn,player_color,human_result,difficulty,created_at")
      .eq("user_id",userId).order("created_at",{ascending:false}).limit(100),
    db.from("coach_memories").select("category,topic,summary,provenance,created_at")
      .eq("user_id",userId).limit(limit),
    db.from("coach_payments").select("provider,amount_minor_units,currency,purpose,status,created_at,processed_at")
      .eq("user_id",userId).limit(limit),
    db.from("coach_credit_ledger").select("delta,event_type,created_at").eq("user_id",userId)
      .order("created_at",{ascending:false}).limit(limit),
    db.from("cedar_training_goals").select("title,category,target_sessions,completed_sessions,status,created_at")
      .eq("user_id",userId).limit(limit)
  ]);
  const names=["matches","chatSessions","chatMessages","importedGames","cedarArchives",
    "learningMemories","payments","creditEvents","trainingGoals"];
  const output={};
  entries.forEach((r,i)=>{output[names[i]]=required(r,names[i]);});
  return {
    generatedAt:new Date().toISOString(),accountId:userId,
    description:"Personal Cedar account data export; not a complete legal data subject access response.",
    limits:{recentRowsPerCategory:limit,importedGames:100,cedarArchives:100},
    note:"Some records are limited to the most recent entries and do not include authentication, audit, or provider-held records. Contact support for a complete privacy request.",
    preferences:getPrefs(await currentPrefs(db,userId)),
    externalAccounts:await (async()=>{const r=await db.from("cedar_external_accounts").select("platform,username,updated_at,last_import_at").eq("user_id",userId);return r.error?null:r.data||[];})(),
    ...output
  };
}

export default async function handler(req,res){
  if(!["GET","POST"].includes(req.method)){
    res.setHeader("Allow","GET, POST");
    return sendJson(res,405,{error:"GET or POST required."});
  }
  const player=await requirePlayer(req,res);
  if(!player)return;
  if(!allowRequest(player.id,"cedar-hub",45,60000))
    return sendJson(res,429,{error:"Please retry your request later."});
  const db=coachDb();
  if(!db)return sendJson(res,503,{error:"Your Cedar account service is not configured."});
  try{
    if(req.method==="GET"){
      const section=clean(req.query?.section,30)||"overview";
      if(!sections.has(section))return sendJson(res,400,{error:"Unknown account page."});
      if(section==="overview"){
        const [games,prefs,goals,notices]=await Promise.all([
          recentGames(db,player.id,100),
          currentPrefs(db,player.id),
          db.from("cedar_training_goals").select("id").eq("user_id",player.id).eq("status","active"),
          db.from("cedar_notifications").select("id",{count:"exact",head:true})
            .eq("user_id",player.id).is("read_at",null)
        ]);
        if(goals.error||notices.error)throw Error("Overview temporarily unavailable");
        return sendJson(res,200,{section,player:{id:player.id,name:player.user_metadata?.display_name||"Cedar player"},
          progress:summarizeGames(games),preferences:getPrefs(prefs),
          activeGoals:goals.data?.length||0,unreadNotifications:notices.count||0});
      }
      if(section==="progress"){
        const [games,goals,memories]=await Promise.all([
          recentGames(db,player.id,150),
          db.from("cedar_training_goals").select("id,title,category,target_sessions,completed_sessions,status,created_at,updated_at")
            .eq("user_id",player.id).order("created_at",{ascending:false}).limit(60),
          db.from("coach_memories").select("id,category,topic,summary")
            .eq("user_id",player.id).order("created_at",{ascending:false}).limit(20)
        ]);
        return sendJson(res,200,{section,stats:summarizeGames(games),games:games.slice(0,35),
          goals:required(goals,"training goals"),memories:required(memories,"memories")});
      }
      if(section==="connections"){
        const {data,error}=await db.from("cedar_external_accounts").select("platform,username,updated_at,last_import_at").eq("user_id",player.id).order("platform");
        if(error)return sendJson(res,200,{section,available:false,accounts:[],notice:"Connected-account storage is not activated. Public game import remains available in Coach Arena."});
        return sendJson(res,200,{section,available:true,accounts:data||[]});
      }
      if(section==="library"){
        const [archives,imports]=await Promise.all([
          db.from("cedar_coach_game_archive")
            .select("id,pgn,difficulty,player_color,human_result,move_count,created_at")
            .eq("user_id",player.id).order("created_at",{ascending:false}).limit(25),
          db.from("coach_games").select("id,source,pgn,white_player,black_player,user_color,result,played_at,created_at")
            .eq("user_id",player.id).order("created_at",{ascending:false}).limit(25)
        ]);
        return sendJson(res,200,{section,
          cedarGames:required(archives,"Cedar saved games"),
          externalGames:required(imports,"imported games").map(formatEntry)});
      }
      if(section==="billing"){
        const [account,payments,events,bonuses,entitlements]=await Promise.all([
          getCoachAccount(db,player.id),
          db.from("coach_payments").select("id,product_id,amount_minor_units,currency,status,provider,purpose,created_at,processed_at")
            .eq("user_id",player.id).order("created_at",{ascending:false}).limit(40),
          db.from("coach_credit_ledger").select("id,delta,event_type,created_at")
            .eq("user_id",player.id).order("created_at",{ascending:false}).limit(50),
          db.from("coach_bonus_credits").select("id,credits_remaining,credits_granted,expires_at")
            .eq("user_id",player.id).order("expires_at",{ascending:true}).limit(25),
          db.from("coach_entitlements").select("id,plan_id,expires_at,status,starts_at")
            .eq("user_id",player.id).order("created_at",{ascending:false}).limit(30)
        ]);
        return sendJson(res,200,{section,promotionsEnabled:promotionsEnabled(),account,
          payments:required(payments,"payment history"),
          events:required(events,"credit history"),
          bonuses:required(bonuses,"bonus credit expiry"),
          entitlements:required(entitlements,"plan entitlements")});
      }
      if(section==="privacy"){
        const [prefs,memories,conversations,archives,imports]=await Promise.all([
          currentPrefs(db,player.id),
          db.from("coach_memories").select("id,category,topic,summary,created_at")
            .eq("user_id",player.id).order("created_at",{ascending:false}).limit(100),
          db.from("coach_conversations").select("id,title,updated_at")
            .eq("user_id",player.id).order("updated_at",{ascending:false}).limit(100),
          db.from("cedar_coach_game_archive").select("id",{count:"exact",head:true}).eq("user_id",player.id),
          db.from("coach_games").select("id",{count:"exact",head:true}).eq("user_id",player.id)
        ]);
        if(archives.error||imports.error)throw Error("Saved games counts unavailable");
        return sendJson(res,200,{section,preferences:getPrefs(prefs),
          memories:required(memories,"learning memories"),
          conversations:required(conversations,"chat sessions"),
          archivedCedarGames:archives.count||0,importedGames:imports.count||0});
      }
      if(section==="notification-count"){
        const {count,error}=await db.from("cedar_notifications").select("id",{count:"exact",head:true})
          .eq("user_id",player.id).is("read_at",null);
        if(error)throw Error("Notification count unavailable");
        return sendJson(res,200,{unread:count||0});
      }
      if(section==="notifications"){
        const {data,error}=await db.from("cedar_notifications")
          .select("id,kind,title,body,link,read_at,created_at")
          .eq("user_id",player.id).order("created_at",{ascending:false}).limit(75);
        if(error)throw Error("Notifications unavailable");
        return sendJson(res,200,{section,notifications:data||[]});
      }
      if(section==="rewards"){
        const now=new Date().toISOString();
        const [bonuses,rewards]=await Promise.all([
          db.from("coach_bonus_credits")
            .select("credits_granted,credits_remaining,expires_at,created_at")
            .eq("user_id",player.id).gt("expires_at",now).gt("credits_remaining",0)
            .order("expires_at",{ascending:true}).limit(30),
          db.from("coach_credit_ledger").select("delta,event_type,created_at")
            .eq("user_id",player.id).in("event_type",["ad_reward","admin_adjustment"])
            .order("created_at",{ascending:false}).limit(40)
        ]);
        return sendJson(res,200,{section,bonuses:required(bonuses,"rewards"),
          history:required(rewards,"reward history"),
          program:{adsEnabled:false,adCreditsEnabled:false,
            notice:"Rewarded advertisements are not live. No ad-earned credits are available until an approved ad provider and verified server-side reward events are connected."}});
      }
      if(section==="export"){
        if(!allowRequest(player.id,"cedar-data-export",2,3600000))
          return sendJson(res,429,{error:"Data exports are limited to two per hour."});
        return sendJson(res,200,await accountExport(db,player.id));
      }
    }

    const body=typeof req.body==="string"
      ? (req.body.length<=15000?(()=>{try{return JSON.parse(req.body)}catch{return null}})():null)
      : req.body;
    if(!body||typeof body!=="object"||Array.isArray(body))
      return sendJson(res,400,{error:"Invalid account action."});
    const action=clean(body.action,50);
    if(["connection_save","connection_remove","connection_imported"].includes(action)){
      const platform=body.platform;
      if(!["chesscom","lichess"].includes(platform))return sendJson(res,400,{error:"Choose Chess.com or Lichess."});
      if(action==="connection_remove"){
        const {error}=await db.from("cedar_external_accounts").delete().eq("user_id",player.id).eq("platform",platform);
        if(error)throw Error("Unable to remove username association");return sendJson(res,200,{ok:true});
      }
      const username=typeof body.username==="string"?body.username.trim():"";
      if(!/^[a-zA-Z0-9_-]{2,30}$/.test(username))return sendJson(res,400,{error:"Enter a valid public username."});
      if(action==="connection_imported"){
        const {error}=await db.from("cedar_external_accounts").update({last_import_at:new Date().toISOString()}).eq("user_id",player.id).eq("platform",platform).eq("username",username);
        if(error)throw Error("Unable to record import activity");return sendJson(res,200,{ok:true});
      }
      const {error}=await db.from("cedar_external_accounts").upsert({user_id:player.id,platform,username,updated_at:new Date().toISOString(),last_import_at:null},{onConflict:"user_id,platform"});
      if(error)throw Error("Unable to save username association");return sendJson(res,200,{ok:true});
    }
    if(action==="promo_redeem"){
      if(!promotionsEnabled())return sendJson(res,403,{error:"Promotions are not enabled"});
      if(!allowRequest(player.id,"cedar-promo-redeem",5,60000))return sendJson(res,429,{error:"Too many promotion attempts"});
      const code=promotionCode(body.code);
      if(!code)return sendJson(res,400,{error:"Invalid or unavailable promotion"});
      const {data,error}=await db.rpc("cedar_redeem_promotion",{p_user:player.id,p_hash:code.hash});
      if(error)return sendJson(res,503,{error:"Promotion service unavailable"});
      if(!data?.ok)return sendJson(res,409,{error:"Invalid or unavailable promotion"});
      if(!data.duplicate)await notifyGiftByReference(db,data.kind,data.reference);
      return sendJson(res,200,{ok:true,duplicate:Boolean(data.duplicate)});
    }
    if(action==="preferences"){
      const values=body.values;
      if(!values||typeof values!=="object"||Array.isArray(values))
        return sendJson(res,400,{error:"Invalid preferences."});
      const allowed=["learnFromGames","rememberCoaching","paymentUpdates","supportUpdates","trainingReminders"];
      if(Object.keys(values).some(k=>!allowed.includes(k))||allowed.some(k=>!safeBool(values[k])))
        return sendJson(res,400,{error:"Every preference must be an explicit true/false choice."});
      const record={
        user_id:player.id,learn_from_games:values.learnFromGames,
        remember_coaching:values.rememberCoaching,payment_updates:values.paymentUpdates,
        support_updates:values.supportUpdates,training_reminders:values.trainingReminders,
        updated_at:new Date().toISOString()
      };
      const {error}=await db.from("cedar_player_preferences").upsert(record,{onConflict:"user_id"});
      if(error)throw Error("Unable to save privacy settings");
      const {error:coachError}=await db.from("coach_profiles").upsert({
        user_id:player.id,memory_enabled:record.remember_coaching,
        game_learning_enabled:record.learn_from_games,updated_at:new Date().toISOString()
      },{onConflict:"user_id"});
      if(coachError)throw Error("Preferences saved; Coach Arena could not sync the setting");
      return sendJson(res,200,{ok:true,preferences:values});
    }
    if(action==="goal_create"){
      const title=clean(body.title,120),category=clean(body.category,20);
      const target=body.targetSessions;
      if(title.length<3||!categories.has(category)||!Number.isInteger(target)||target<1||target>100)
        return sendJson(res,400,{error:"Use a title, chess topic and goal between 1 and 100 sessions."});
      const {count,error:countError}=await db.from("cedar_training_goals")
        .select("*",{head:true,count:"exact"}).eq("user_id",player.id).eq("status","active");
      if(countError|| (count||0)>=15)
        return sendJson(res,409,{error:"You can have at most 15 active training goals."});
      const {data,error}=await db.from("cedar_training_goals").insert({
        user_id:player.id,title,category,target_sessions:target
      }).select("id").single();
      if(error)throw Error("Could not save your training goal");
      return sendJson(res,201,{ok:true,goalId:data.id});
    }
    if(action==="goal_update"){
      const id=clean(body.id,64),status=clean(body.status,20),completed=body.completedSessions;
      if(!uuid.test(id)||!["active","paused","completed"].includes(status)||
        !Number.isInteger(completed)||completed<0||completed>100)
        return sendJson(res,400,{error:"Invalid goal update."});
      const {data:goal,error:readError}=await db.from("cedar_training_goals")
        .select("target_sessions").eq("user_id",player.id).eq("id",id).maybeSingle();
      if(readError||!goal)return sendJson(res,404,{error:"Goal not found."});
      if(completed>goal.target_sessions)return sendJson(res,400,{error:"Sessions cannot exceed goal target."});
      const finalStatus=completed===goal.target_sessions?"completed":status;
      const {error}=await db.from("cedar_training_goals").update({
        completed_sessions:completed,status:finalStatus,updated_at:new Date().toISOString()
      }).eq("user_id",player.id).eq("id",id);
      if(error)throw Error("Unable to update goal");
      return sendJson(res,200,{ok:true});
    }
    if(action==="goal_delete"){
      const id=clean(body.id,64);
      if(!uuid.test(id))return sendJson(res,400,{error:"Invalid training goal."});
      const {error}=await db.from("cedar_training_goals").delete()
        .eq("user_id",player.id).eq("id",id);
      if(error)throw Error("Unable to delete goal");
      return sendJson(res,200,{ok:true});
    }
    if(action==="notification_read" || action==="notifications_read_all"){
      if(action==="notification_read"&&!uuid.test(clean(body.id,64)))
        return sendJson(res,400,{error:"Invalid notification."});
      let request=db.from("cedar_notifications").update({read_at:new Date().toISOString()})
        .eq("user_id",player.id).is("read_at",null);
      if(action==="notification_read")request=request.eq("id",body.id);
      const {error}=await request;
      if(error)throw Error("Could not update notification");
      return sendJson(res,200,{ok:true});
    }
    if(action==="memory_create"){
      const prefs=await currentPrefs(db,player.id);
      if(prefs.remember_coaching!==true)return sendJson(res,403,{error:"Enable Remember coaching notes before saving a learning note."});
      const topic=clean(body.topic,100),summary=clean(body.summary,600),category=clean(body.category,30);
      if(!topic||!summary||!categories.has(category))return sendJson(res,400,{error:"Choose a category, topic and learning note."});
      const {data:prior,error:readError}=await db.from("coach_memories").select("id").eq("user_id",player.id).eq("topic",topic).eq("summary",summary).limit(1);
      if(readError)throw Error("Memory unavailable");if(prior?.length)return sendJson(res,200,{ok:true,duplicate:true});
      const {error}=await db.from("coach_memories").insert({user_id:player.id,category,topic,summary,provenance:"user_confirmed_note_not_engine_verdict"});
      if(error)throw Error("Memory save unavailable");return sendJson(res,201,{ok:true});
    }
    if(action==="privacy_clear"){
      const scope=clean(body.scope,40);
      if(body.confirm!=="DELETE" ||
        !["chats","memories","imports","cedar_archives","training_goals","connections"].includes(scope))
        return sendJson(res,400,{error:"Deletion requires typing DELETE and selecting valid data."});
      const tables={chats:"coach_conversations",memories:"coach_memories",
        imports:"coach_games",cedar_archives:"cedar_coach_game_archive",
        training_goals:"cedar_training_goals",connections:"cedar_external_accounts"};
      const {error}=await db.from(tables[scope]).delete().eq("user_id",player.id);
      if(error)throw Error("Could not complete the deletion. No further data was changed.");
      return sendJson(res,200,{ok:true,scope,
        note:"Matching records were deleted. Existing browser-local copies must be removed separately from that device."});
    }
    if(action==="privacy_delete_memory"){
      const id=clean(body.id,64);
      if(!uuid.test(id))return sendJson(res,400,{error:"Invalid memory entry."});
      const {error}=await db.from("coach_memories").delete()
        .eq("user_id",player.id).eq("id",id);
      if(error)throw Error("Unable to remove memory");
      return sendJson(res,200,{ok:true});
    }
    return sendJson(res,400,{error:"Unsupported Cedar account action."});
  }catch(error){
    return sendJson(res,503,{error:error instanceof Error&&
      /unavailable|could not|unable to/i.test(error.message)?error.message:
      "The account service could not complete this action. Please retry."});
  }
}
