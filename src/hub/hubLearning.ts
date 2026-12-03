import { getApiAuthHeaders } from "../auth/apiSession";
import { h,button,card,line,metrics,field,choice,date,money,val,download,categories,type Hub,type Row } from "./hubCore";

async function checkout(productId:string,method:"manual"|"bachs",receiptReference?:string){
  const headers=await getApiAuthHeaders();
  if(!headers.Authorization)throw Error("You need to sign in to make a payment.");
  const response=await fetch("/api/coach-payments",{
    method:"POST",headers,cache:"no-store",
    body:JSON.stringify({productId,method,receiptReference:receiptReference||null})
  });
  const result=await response.json().catch(()=>({error:"Payment service unavailable"}));
  if(!response.ok)throw Error(result.error||"Payment request was not accepted");
  return result as Row;
}
export function billing(hub:Hub,data:Row){
  const a=data.account||{},wallet=a.wallet||{},usage=a.usage||{};
  const tier=String(a.tier||"lite");
  metrics(hub.pane,[
    ["Plan",a.ownerUltra?"Cedar Ultra":tier.charAt(0).toUpperCase()+tier.slice(1),
      a.ownerUltra?"Private owner access · existing budget limits apply":a.validUntil?"Expires "+date(a.validUntil):"Free or no paid pass"],
    ["Credits",val(wallet.available||0),"Standard + unexpired bonuses"],
    ["AI messages",val(usage.messages||0)+" / "+val(usage.messageLimit||0),"Resets 00:00 UTC"],
    ["Enhanced voice",((usage.voiceSeconds||0)/60).toFixed(1)+" / "+
      ((usage.voiceSecondsLimit||0)/60).toFixed(1)+" min","Separate from browser speech"]
  ]);
  if(a.serviceStatus && a.serviceStatus.accounting!=="ready"){
    card(hub.pane,"Coaching service status",
      "Online AI and neural voice require enabled spending controls and verified provider rates. Free chess and local analysis remain available.");
  }
  const p=card(hub.pane,"Available memberships",
    "Plan limits and model selection are controlled on the server. Premium tiers remain unavailable until the operator launches them.");
  for(const plan of a.plans||[]){
    const item=line(p,val(plan.name),
      a.ownerUltra&&plan.id==="master"?"Owner accounting allowances":plan.id===tier?"Your active plan":plan.enabled?"Enabled tier":"Coming later",
      a.ownerUltra&&plan.id==="master"?"Private access":plan.id===tier?"Current":plan.enabled?"View details":"Not on sale");
    if(plan.priceMinor!=null)item.append(h("span",money(plan.priceMinor,plan.currency||"NGN"),"ch-price"));
  }
  const interest=card(hub.pane,"Private membership enquiries","Ask the owner about daily or weekly access. No payment is collected.");
  const interestActions=h("div","","ch-actions");
  for(const [key,name] of [["advanced_daily","Advanced daily"],["advanced_weekly","Advanced weekly"],["master_daily","Master daily"],["master_weekly","Master weekly"]]){
    const a=h("a",name,"ch-button outline");a.href="/?mode=support&membership="+key;interestActions.append(a);
  }
  interest.append(interestActions);
  const offers=card(hub.pane,"Buy credits or a plan pass",
    "Purchases are enabled only when Cedar has activated its approved payment method and products. Manual transfers require bank verification.");
  const products=Array.isArray(a.products)?a.products:[];
  if(!products.length||!(a.manualEnabled||a.bachsEnabled)){
    offers.append(h("p","No paid products are on sale yet. Standard chess play remains free.","ch-muted"));
  }
  const bank=a.manualBank;
  if(a.manualEnabled&&bank){
    const recipient=h("div","","ch-bank");
    recipient.append(h("strong","Verified Cedar transfer destination"));
    line(recipient,"Bank",val(bank.bankName));
    line(recipient,"Account holder",val(bank.accountName));
    const number=line(recipient,"Account number",val(bank.accountNumber));
    number.append(button("Copy",()=>{
      void navigator.clipboard.writeText(String(bank.accountNumber))
        .then(()=>hub.announce("Account number copied."))
        .catch(()=>hub.announce("Please select and copy the displayed account number.")); 
    },"small"));
    if(bank.transferNote)recipient.append(h("p",val(bank.transferNote),"ch-muted"));
    recipient.append(h("p","Only transfer the exact active product price. A bank reference or screenshot does not automatically grant access.","ch-warning"));
    offers.append(recipient);
  }
  for(const offer of products){
    const row=h("div","","ch-product");
    const details=h("div","","ch-product-info");
    details.append(h("strong",val(offer.name)),
      h("small",offer.purpose==="credit_pack"?val(offer.credits)+" credits":Number(offer.durationHours)===24?"24-hour access":Number(offer.durationHours)===168?"7-day access":Number(offer.durationHours)>0?val(offer.durationHours)+" hours of access":"Time-limited plan access"));
    row.append(details,h("strong",money(offer.priceMinor,offer.currency||"NGN"),"ch-price"));
    if(a.bachsEnabled){
      row.append(button("Bachs checkout",()=>{
        if(!window.confirm("Continue to checkout for "+money(offer.priceMinor,offer.currency||"NGN")+"?"))return;
        void checkout(offer.id,"bachs").then(result=>{
          const url=new URL(String(result.checkoutUrl||""));
          if(url.protocol!=="https:"||url.hostname!=="checkout.bachs.io" || url.username || url.password)
            throw Error("Checkout URL could not be verified.");
          window.location.assign(url.toString());
        }).catch(err=>hub.announce(err instanceof Error?err.message:"Checkout unavailable"));
      },"gold"));
    }
    if(a.manualEnabled&&bank){
      const form=h("form","","ch-transfer-form");
      const reference=field("Bank transaction reference","text","","Reference issued by your bank");
      reference.input.maxLength=120;reference.input.minLength=8;reference.input.required=true;
      const submit=button("Submit for review",()=>{},"outline");
      submit.type="submit";
      form.append(reference.label,submit);
      form.addEventListener("submit",event=>{
        event.preventDefault();
        if(reference.input.value.trim().length<8){
          hub.announce("Enter a valid bank transaction reference after making the transfer.");return;
        }
        submit.disabled=true;
        void checkout(offer.id,"manual",reference.input.value.trim()).then(()=>{
          hub.announce("Payment submitted. An administrator must verify the transfer before credits are granted.");
          hub.show("billing");
        }).catch(err=>hub.announce(err instanceof Error?err.message:"Request failed"))
          .finally(()=>{submit.disabled=false;});
      });
      row.append(form);
    }
    offers.append(row);
  }
  const promo=card(hub.pane,"Redeem a promotion","Complimentary plan or credit codes can be redeemed once per eligible account.");
  if(data.promotionsEnabled===true){
    const form=h("form","","ch-transfer-form"), code=field("Promotion code","text","","Enter your code");
    code.input.required=true;code.input.minLength=12;code.input.maxLength=64;code.input.autocomplete="off";
    const submit=button("Redeem code",()=>{},"gold");submit.type="submit";
    form.append(code.label,submit);
    form.addEventListener("submit",event=>{event.preventDefault();submit.disabled=true;
      void hub.post({action:"promo_redeem",code:code.input.value.trim()}).then(result=>{
        code.input.value="";hub.show("billing");hub.announce(result.duplicate?"This code was already redeemed on your account.":"Promotion applied. Check your pass and notifications.");
      }).catch(error=>hub.announce(error instanceof Error?error.message:"Redemption unavailable")).finally(()=>{submit.disabled=false;});
    });promo.append(form);
  }else promo.append(h("p","Code redemption is not enabled yet.","ch-muted"));
  const grants=card(hub.pane,"Pass validity & bonus credits",
    "Purchased plan passes and time-limited gift credits are tracked separately.");
  for(const item of data.entitlements||[]){
    line(grants,val(item.plan_id)+" pass",date(item.starts_at)+" → "+date(item.expires_at),val(item.status));
  }
  const bonus=(data.bonuses||[]).filter((x:Row)=>Number(x.credits_remaining)>0);
  for(const item of bonus){
    line(grants,val(item.credits_remaining)+" bonus credits",
      "Issued "+val(item.credits_granted)+" · expires "+date(item.expires_at));
  }
  if(!data.entitlements?.length&&!bonus.length)
    grants.append(h("p","No existing paid passes or valid gifted credits.","ch-muted"));
  const payments=card(hub.pane,"Payment history",
    "Review requests remain pending until an administrator approves or rejects them.");
  if(!data.payments?.length)payments.append(h("p","No transactions yet.","ch-muted"));
  for(const item of data.payments||[]){
    const state=item.status==="approved"&&item.processed_at?"Approved · credited":
      item.status==="verified"&&item.processed_at?"Verified · credited":
      item.status==="pending"?"Awaiting bank review":val(item.status);
    line(payments,money(item.amount_minor_units,item.currency||"NGN")+" · "+val(item.provider),
      val(item.product_id||item.purpose)+" · "+date(item.created_at),state);
  }
  const ledger=card(hub.pane,"Credit activity","This is the actual read-only account ledger.");
  if(!data.events?.length)ledger.append(h("p","No credit transactions have been recorded yet.","ch-muted"));
  for(const event of data.events||[])
    line(ledger,val(event.event_type).replaceAll("_"," "),date(event.created_at),
      (Number(event.delta)>0?"+":"")+val(event.delta)+" credits");
  ledger.append(button("Payment question? Contact support",hub.onSupport,"outline"));
}
export function progress(hub:Hub,data:Row){
  const s=data.stats||{};
  metrics(hub.pane,[
    ["Recorded games",val(s.total||0),"Cedar AI results"],
    ["Wins",val(s.wins||0),"Completed results"],
    ["Draws",val(s.draws||0),"Completed results"],
    ["Score rate",s.scoreRate==null?"—":s.scoreRate+"%","Not an Elo rating"]
  ]);
  const stats=card(hub.pane,"Performance trend",
    "Scores compare the most recent ten games with the previous sample, when both contain enough matches.");
  stats.append(h("p",s.trendPoints==null?
    "Play additional completed games to see a meaningful comparison.":
    (s.trendPoints>0?"+":"")+val(s.trendPoints)+" percentage points relative to the previous sample.","ch-highlight"));
  const diff=card(hub.pane,"Results by Cedar AI difficulty",
    "Cedar's game difficulty is not equivalent to an independently measured player rating.");
  const groups=Object.entries(s.byDifficulty||{}) as Array<[string,Row]>;
  if(!groups.length)diff.append(h("p","Play a completed match to build your training history.","ch-muted"));
  for(const [name,v] of groups)
    line(diff,name,val(v.total)+" games · "+val(v.wins)+" wins · "+
      val(v.losses)+" losses · "+val(v.draws)+" draws");
  const goals=card(hub.pane,"My training goals",
    "Set a chess practice target and record sessions yourself. Progress is self-reported, not automatically assessed by Cedar.");
  const form=h("form","","ch-goal-form");
  const title=field("Practice goal","text","","e.g. Solve fork tactics");
  title.input.required=true;title.input.minLength=3;title.input.maxLength=120;
  const category=choice("Training focus",categories.map(v=>[v,v.charAt(0).toUpperCase()+v.slice(1)]));
  const target=field("Target practice sessions","number","5");
  target.input.min="1";target.input.max="100";target.input.required=true;
  const add=button("Add goal",()=>{},"gold");add.type="submit";
  form.append(title.label,category.label,target.label,add);
  form.addEventListener("submit",e=>{
    e.preventDefault();
    void hub.mutate(()=>hub.post({
      action:"goal_create",title:title.input.value.trim(),category:category.select.value,
      targetSessions:Number(target.input.value)
    }),"Training goal created");
  });
  goals.append(form);
  if(!data.goals?.length)goals.append(h("p","No training goals yet. Start with one clear chess skill.","ch-muted"));
  for(const g of data.goals||[]){
    const holder=h("article","","ch-goal");
    holder.append(h("strong",val(g.title)),h("small",val(g.category)+" · "+val(g.status)));
    const progress=h("div","","ch-progress");
    const fill=h("span");fill.style.width=(100*Number(g.completed_sessions)/Math.max(1,Number(g.target_sessions)))+"%";
    progress.append(fill);
    holder.append(progress);
    const actions=h("div","","ch-actions");
    actions.append(h("span",val(g.completed_sessions)+" / "+val(g.target_sessions)+" sessions","ch-muted"));
    if(g.status!=="completed"){
      actions.append(button("+ Log session",()=>{
        void hub.mutate(()=>hub.post({action:"goal_update",id:g.id,
          completedSessions:Math.min(g.target_sessions,g.completed_sessions+1),status:"active"}),
          "Session recorded");
      },"small"));
      actions.append(button(g.status==="paused"?"Resume":"Pause",()=>{
        void hub.mutate(()=>hub.post({action:"goal_update",id:g.id,
          completedSessions:g.completed_sessions,status:g.status==="paused"?"active":"paused"}));
      },"small outline"));
    }
    actions.append(button("Remove",()=>{
      if(!window.confirm("Remove this training goal?"))return;
      void hub.mutate(()=>hub.post({action:"goal_delete",id:g.id}),"Goal deleted");
    },"small text"));
    holder.append(actions);goals.append(holder);
  }
  const recent=card(hub.pane,"Recent Cedar matches",
    "Recorded results are displayed newest first. Full PGNs can be downloaded from Game Library.");
  if(!data.games?.length)recent.append(h("p","No matches yet.","ch-muted"));
  for(const game of data.games||[]){
    line(recent,val(game.result)+" vs Cedar · "+val(game.difficulty),
      val(game.move_count)+" plies · "+date(game.created_at));
  }
  recent.append(button("Open game library",()=>hub.show("library"),"outline"));
  if(data.memories?.length){
    const notes=card(hub.pane,"Saved chess learning notes","You can review or erase these from Privacy & Data.");
    for(const m of data.memories||[])line(notes,val(m.topic),val(m.summary),val(m.category));
  }
}
export function library(hub:Hub,data:Row){
 const own=Array.isArray(data.cedarGames)?data.cedarGames:[];
 const external=Array.isArray(data.externalGames)?data.externalGames:[];
 metrics(hub.pane,[["Cedar AI games",val(own.length),"Latest 25 shown"],["Imported PGNs",val(external.length),"Latest 25 shown"],["Available PGNs",val(own.length+external.length),"Current library sample"]]);
 const panel=card(hub.pane,"Unified game library","Search saved completed games by player, source, result or difficulty.");
 const search=field("Search games","search","","Search library");const source=choice("Source",[["all","All sources"],["cedar","Cedar"],["chesscom","Chess.com"],["lichess","Lichess"],["pgn","PGN"]]);
 const results=h("div");panel.append(search.label,source.label,results);
 const entries=[...own.map((g:Row)=>({source:"cedar",title:val(g.human_result)+" · "+val(g.difficulty),description:val(g.move_count)+" plies",date:g.created_at,colour:g.player_color,pgn:g.pgn})),...external.map((g:Row)=>({source:g.source,title:val(g.white||"White")+" vs "+val(g.black||"Black"),description:val(g.result),date:g.playedAt,colour:g.userColor,pgn:g.pgn}))].sort((a,b)=>String(b.date||"").localeCompare(String(a.date||"")));
 const render=()=>{
 results.replaceChildren();const query=search.input.value.toLowerCase().trim();
 const matches=entries.filter(g=>(source.select.value==="all"||source.select.value===g.source)&&[g.source,g.title,g.description,g.colour].join(" ").toLowerCase().includes(query));
 if(!matches.length)results.append(h("p","No matching saved games.","ch-muted"));
 for(const [index,g] of matches.entries()){
  const row=line(results,g.title,g.description+" · "+g.source+" · "+date(g.date));
  const colour=g.colour==="white"||g.colour==="black"?g.colour:"unknown";
  row.append(button("Review",()=>hub.study(g.pgn,colour),"small"),button("PGN",()=>download("cedar-game-"+(index+1)+".pgn",g.pgn,"application/x-chess-pgn"),"small outline"));
 }
 };
 search.input.addEventListener("input",render);source.select.addEventListener("change",render);render();
 const libActions=h("div","","ch-actions");
 libActions.append(button("Connected accounts & import",()=>hub.show("connections"),"gold"),button("Upload PGN in Coach Arena",()=>hub.study(),"outline"));
 panel.append(libActions);
}
