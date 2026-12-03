import { getApiAuthHeaders } from "../auth/apiSession";
import "./cedarAdmin.css";

type Role = "owner" | "moderator" | "support";
type Section = "overview" | "players" | "matches" | "ai" | "plans" |
 "finance" | "membership" | "support" | "knowledge" | "security" | "staff" | "audit" | "infrastructure";
type Data = Record<string, any>;
const sections: Array<{key:Section;label:string;roles:Role[]}> = [
 {key:"overview",label:"Overview",roles:["owner","moderator","support"]},
 {key:"players",label:"Players",roles:["owner","moderator"]},
 {key:"matches",label:"Matches",roles:["owner","moderator"]},
 {key:"ai",label:"AI & usage",roles:["owner"]},
 {key:"infrastructure",label:"Infrastructure",roles:["owner"]},
 {key:"plans",label:"Plans & limits",roles:["owner"]},
 {key:"finance",label:"Payments & credits",roles:["owner"]},
 {key:"membership",label:"Membership requests",roles:["owner"]},
 {key:"support",label:"Support inbox",roles:["owner","moderator","support"]},
 {key:"knowledge",label:"Chess knowledge",roles:["owner"]},
 {key:"security",label:"Security",roles:["owner","moderator"]},
 {key:"staff",label:"Staff access",roles:["owner"]},
 {key:"audit",label:"Audit history",roles:["owner"]}
];
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const val=(x:unknown)=>x==null?"—":String(x);
const when=(x:unknown)=>{if(!x)return "—";const n=new Date(String(x));return Number.isNaN(n.getTime())?"—":n.toLocaleString();};
const el=(tag:keyof HTMLElementTagNameMap,text="",cls=""):HTMLElement=>{
 const e=document.createElement(tag);
 if(text)e.textContent=text;
 if(cls)e.className=cls;
 return e;
};
const label=(name:string,initial="",kind="text")=>{
 const field=el("label","","ca-field");
 const small=el("span",name);
 const input=document.createElement("input");
 input.type=kind;input.value=initial;input.placeholder=name;
 field.append(small,input);return {field,input};
};
const select=(name:string,values:Array<[string,string]>,selected="")=>{
 const field=el("label","","ca-field"),menu=document.createElement("select");
 field.append(el("span",name));
 for(const [v,title] of values){const opt=document.createElement("option");opt.value=v;opt.textContent=title;menu.append(opt);}
 if(selected)menu.value=selected;field.append(menu);return{field,menu};
};
const button=(name:string,fn:()=>void,kind="")=>{
 const b=document.createElement("button");b.type="button";b.className="ca-button "+kind;b.textContent=name;
 b.addEventListener("click",fn);return b;
};
const add=(parent:HTMLElement,title:string,desc:string,chip="")=>{
 const row=el("div","","ca-row"),main=el("div");
 main.append(el("strong",title),el("small",desc));row.append(main);
 if(chip)row.append(el("span",chip,"ca-chip"));parent.append(row);return row;
};
export function mountCedarAdmin(root:HTMLElement,onBack:()=>void,onLogout:()=>void):()=>void {
 document.body.classList.add("cedar-admin-mode");
 let dead=false,role:Role|null=null,current:Section="overview",page=1,serial=0,changing=false;
 document.title="Administration | Cedar Chess";
 root.innerHTML=[
  '<main class="ca-shell">',
  '<header class="ca-header"><div class="ca-brand"><span>♞</span><div><strong>CEDAR CHESS</strong><small>OPERATIONS CENTRE</small></div></div>',
  '<div class="ca-header-actions"><span id="ca-role">SECURE ACCESS</span><button id="ca-refresh">Refresh</button><button id="ca-back">← Back to Cedar</button><button id="ca-logout" type="button" data-cedar-logout>Sign out</button></div></header>',
  '<section class="ca-hero"><small>SITE-WIDE ADMINISTRATION</small><h1>Control centre.</h1>',
  '<p>Manage the chess platform, Coach Arena, credits, support, payments and access with verified roles and audit history.</p></section>',
  '<div class="ca-workspace"><nav class="ca-nav" id="ca-nav" aria-label="Administration sections"></nav>',
  '<div class="ca-main"><h2 id="ca-section-title">Overview</h2><p id="ca-message" role="status" aria-live="polite"></p><div id="ca-content"></div></div></div>',
  '<footer class="ca-footer">Server-authorized • User privacy protected • Changes are audited</footer></main>'
 ].join("");
 const content=root.querySelector<HTMLElement>("#ca-content")!;
 const feedback=root.querySelector<HTMLElement>("#ca-message")!;
 const notice=(s:string)=>{if(!dead)feedback.textContent=s;};
 async function fetchJson(path:string,opts:RequestInit={}):Promise<Data>{
  const auth=await getApiAuthHeaders();
  if(!auth.Authorization)throw Error("Your Cedar session has expired.");
  const controller=new AbortController();const timer=window.setTimeout(()=>controller.abort(),15000);
  try{const response=await fetch(path,{...opts,cache:"no-store",headers:{...auth,...(opts.headers||{})},signal:controller.signal});
  const data=await response.json().catch(()=>({error:"Invalid server response"}));
  if(!response.ok)throw Error(data.error||"Request denied");return data;
  }catch(error){if(controller.signal.aborted)throw Error(opts.method==="POST"?"Request timed out. Check the record before retrying.":"Service timed out. Retry this page.");throw error;}finally{window.clearTimeout(timer);}
 }
 const get=(section:string,extra="")=>fetchJson("/api/cedar-admin?section="+encodeURIComponent(section)+extra);
 const post=(input:Data)=>fetchJson("/api/cedar-admin",{method:"POST",body:JSON.stringify(input)});
 const supportPost=(input:Data)=>fetchJson("/api/cedar-support",{method:"POST",body:JSON.stringify(input)});
 const card=(name:string,subtitle="")=>{
  const c=el("section","","ca-card");c.append(el("h2",name));
  if(subtitle)c.append(el("p",subtitle,"ca-muted"));content.append(c);return c;
 };
 const reason=()=>label("Reason for change (10+ characters)");
 const intField=(name:string,value=0)=>{const f=label(name,String(value),"number");f.input.min="0";f.input.step="1";return f;};
 async function change(promise:()=>Promise<unknown>,confirmText=""){
  if(changing||(confirmText&&!window.confirm(confirmText)))return;
  changing=true;notice("Validating permissions and saving…");
  try{await promise();if(!dead){await load(current);notice("Update recorded.");}}
  catch(error){notice(error instanceof Error?error.message:"Update could not be completed");}finally{changing=false;}
 }
 const action=(c:HTMLElement,title:string,fn:()=>void,kind="")=>c.append(button(title,fn,kind));
 function renderOverview(d:Data){
  const grid=el("div","","ca-stats");
  for(const [n,v,x] of [
   ["Players",d.stats?.users,"Registered"],
   ["Matches",d.stats?.matches,"Games vs Cedar AI"],
   ["Saved PGNs",d.stats?.archivedGames,"Completed games"],
   ["Open tickets",d.stats?.openTickets,"Need attention"],
   ["Payments",d.stats?.pendingPayments,"Pending confirmation"],
   ["AI calls",d.stats?.aiRequests,"Tracked requests"]
  ]){
   if(role==="support"&&n!=="Open tickets")continue;
   if(role!=="owner"&&["Payments","AI calls"].includes(n))continue;
   const c=el("div","","ca-stat");c.append(el("small",n),el("strong",val(v)),el("small",v==null?"Unavailable":x));grid.append(c);
  }
  content.append(grid);
  const c=card("Administrative actions",
   "Payments and AI statistics are restricted to the owner; support staff only see their authorized areas.");
  const acts=el("div","","ca-actions");
  action(acts,"Open support inbox",()=>{void load("support");});
  if(role==="owner"){action(acts,"Inspect payments",()=>{void load("finance");});action(acts,"Infrastructure readiness",()=>{void load("infrastructure");});}
  c.append(acts);
  card("Security principle",
   "Users cannot gain privileges by changing the URL or local browser data. Every administrative API call checks its database role.");
 }
 function renderPlayers(d:Data){
  const c=card("Player accounts","Browse recent users or search by the exact account UUID.");
  const id=label("Search account UUID");
  c.append(id.field,button("Inspect account",()=>{void showPlayer(id.input.value.trim());}));
  const search=label("Filter this page by name, email or UUID");const listing=el("div");c.append(search.field,listing);
  const render=()=>{listing.replaceChildren();const query=search.input.value.toLowerCase().trim();
  const users=(d.users||[]).filter((u:Data)=>[u.displayName,u.email,u.id].join(" ").toLowerCase().includes(query));
  if(!users.length)listing.append(el("p","No matching accounts on this page.","ca-muted"));
  for(const u of users){
   const row=add(listing,val(u.displayName),val(u.email)+" · "+val(u.id),
    u.staffRole|| (u.restrictions?.length?"Restricted":"Active"));
   row.append(button("Manage",()=>{void showPlayer(val(u.id));}));
  }
  };search.input.addEventListener("input",render);render();
  const foot=el("div","","ca-actions");
  foot.append(button("Previous",()=>{page=Math.max(1,page-1);void load("players");}),
   button("Next",()=>{page=Math.min(10,page+1);void load("players");}));
  c.append(foot);
 }
 async function showPlayer(id:string){
  if(!uuid.test(id)){notice("Enter a valid UUID.");return;}
  const request=++serial;content.replaceChildren();notice("Retrieving player record…");
  try{
   const d=await get("player","&userId="+encodeURIComponent(id));
   if(dead||request!==serial)return;notice("");
   const c=card(val(d.user?.displayName),val(d.user?.email)+" · "+id);
   add(c,"Credit balance",val(d.wallet?.available_credits||0)+" standard credits");
   if(role==="owner")add(c,"Private Ultra",d.ownerUltra===true?"Verified owner entitlement · Master accounting limits":d.ownerUltra===false?"Not assigned":"Entitlement verification unavailable");
   for(const e of d.entitlements||[])add(c,"Plan: "+val(e.plan_id),"Expiry: "+when(e.expires_at),val(e.status));
   for(const b of d.bonusCredits||[])add(c,"Bonus credits",val(b.credits_remaining)+" left","Expires "+when(b.expires_at));
   for(const r of d.restrictions||[])add(c,"Restriction: "+val(r.scope),val(r.reason),
     r.lifted_at?"Lifted":"Until "+when(r.expires_at));
   const m=card("Restrict or reinstate player",
    "Site restrictions affect the whole Cedar platform. Coach Arena restrictions apply only to that optional service.");
   const scope=select("Scope",[["site","Whole Cedar Chess"],["coach_arena","Coach Arena only"]]);
   const hours=intField("Hours (0 = indefinite)",24),note=reason();
   m.append(scope.field,hours.field,note.field);
   const actions=el("div","","ca-actions");
   actions.append(
    button("Suspend",()=>{void change(()=>post({action:"suspend",userId:id,scope:scope.menu.value,
     hours:Number(hours.input.value),reason:note.input.value}),
     "Restrict this player's access?");},"danger"),
    button("Lift restriction",()=>{void change(()=>post({action:"unsuspend",userId:id,scope:scope.menu.value,
     hours:0,reason:note.input.value}),"Restore access in this scope?");})
   );m.append(actions);
   if(role==="owner"){
    const gifts=card("Grant credits or a premium plan",
     "These gifts require an owner, a reason, and a validity period. Gift credits expire automatically.");
    const amount=intField("Credit amount",10),duration=intField("Validity hours",24),why=reason();
    const plan=select("Plan",[["advanced","Advanced"],["master","Master"]]);
    const preset=select("Gift duration",[["24","Daily · 24 hours"],["168","Weekly · 7 days"],["720","30 days"],["custom","Custom hours"]]);
    preset.menu.addEventListener("change",()=>{if(preset.menu.value!=="custom")duration.input.value=preset.menu.value;});
    duration.input.addEventListener("input",()=>{preset.menu.value="custom";});
    gifts.append(amount.field,preset.field,duration.field,why.field,
     button("Gift expiring credits",()=>{void change(()=>post({action:"gift_credits",userId:id,
       amount:Number(amount.input.value),hours:Number(duration.input.value),
       reason:why.input.value,key:crypto.randomUUID()}),"Gift these credits?");}),
     plan.field,button("Grant a timed plan",()=>{void change(()=>post({action:"grant_plan",userId:id,
       planId:plan.menu.value,amount:0,hours:Number(duration.input.value),
       reason:why.input.value,key:crypto.randomUUID()}),"Grant this premium tier?");}));
    const entitlement=label("Entitlement UUID to revoke");
    gifts.append(entitlement.field,button("Revoke entitlement",()=>{void change(()=>post({
     action:"revoke_plan",userId:id,key:entitlement.input.value.trim(),amount:0,hours:0,
     reason:why.input.value}),"Revoke this entitlement?");},"danger"));
   }
   const h=card("Recent gameplay");
   for(const game of d.matches||[])add(h,val(game.difficulty),val(game.result)+" · "+val(game.move_count)+" plies",when(game.created_at));
   action(h,"Back to player list",()=>{void load("players");});
  }catch(error){notice(error instanceof Error?error.message:"Account lookup unavailable");}
 }
 function renderMatches(d:Data){
  const c=card("Match history","Matches recorded by the existing Cedar Play experience.");
  for(const x of d.recent||[])add(c,val(x.player_name)+" · "+val(x.difficulty),
   val(x.result)+" · "+val(x.move_count)+" plies",when(x.created_at));
  const a=card("Games archived for Coach Arena",
   "Metadata only; private PGN and coach chats are not opened by this panel.");
  for(const x of d.archives||[])add(a,val(x.difficulty),val(x.human_result)+" · "+val(x.move_count)+" plies",when(x.created_at));
 }
 function renderAi(d:Data){
  const cost=card("Durable dollar controls","Separate from Cedar credits and request counters. Unknown provider costs remain held; no automatic ledger reset.");
  const controls=d.costControls;
  if(!controls||controls.migrationRequired)cost.append(el("p","Cost migration not installed. Paid routes must remain off."));
  else{add(cost,"Policy",controls.policy?.enabled?"Enabled":"Disabled");add(cost,"Monthly ceiling","$"+(Number(controls.policy?.monthly_microusd||0)/1e6).toFixed(2));add(cost,"Encumbered authorization","$"+(Number(controls.encumbered_microusd||0)/1e6).toFixed(4));add(cost,"Uncertain calls",String(controls.uncertain||0));}

  const b=d.budget||{};
  const c=card("Global AI request caps",
   "These limits count model requests, not money. Also configure billing limits at your AI provider.");
  add(c,"Daily",val(b.daily_requests)+" / "+val(b.daily_ceiling)+" calls");
  add(c,"Monthly",val(b.monthly_requests)+" / "+val(b.monthly_ceiling)+" calls");
  if(d.controlsEnabled){
   const day=intField("Daily limit",Number(b.daily_ceiling)),month=intField("Monthly limit",Number(b.monthly_ceiling)),why=reason();
   c.append(day.field,month.field,why.field,button("Save caps",()=>{void change(()=>post({
    action:"set_budget",dailyCeiling:Number(day.input.value),
    monthlyCeiling:Number(month.input.value),reason:why.input.value}),"Update global AI caps?");}));
  }
  const m=card("Model availability","A model can be enabled only by the owner, and only when administrative config writes are enabled.");
  for(const x of d.models||[]){
   const row=add(m,val(x.display_name),val(x.provider)+" · "+val(x.credit_cost)+" credits",x.enabled?"Enabled":"Disabled");
   if(d.controlsEnabled)row.append(button(x.enabled?"Disable":"Enable",()=>{
    const why=window.prompt("Record your reason for this model change:")||"";
    void change(()=>post({action:"set_model",modelKey:x.model_key,enabled:!x.enabled,reason:why}),
     "Change model availability?");
   }));
  }
  const calls=card("Recent metered requests","Token counts and status, not private conversations.");
  for(const x of d.requests||[])add(calls,val(x.model_key)+" · "+val(x.tier_id),
   val(x.output_tokens)+" output tokens · "+when(x.created_at),val(x.status));
 }
 function renderInfrastructure(d:Data){
  const r=d.readiness||{};
  const c=card("Deployment readiness","Configuration and accounting only. This screen does not start instances, call providers or claim live health.");
  add(c,"Accounting",r.accountingReady?"Enabled":d.accountingUnavailable?"Unavailable":"Disabled");
  add(c,"Verified provider rates",val(r.verifiedRateCount));add(c,"Conversational AI",r.aiEnabled?"Flag enabled":"Disabled");
  add(c,"Neural voice",r.voiceEnabled?"Flag enabled":"Disabled",val(r.voicePolicy));
  add(c,"Published rights-reviewed knowledge",val(d.publishedKnowledge));add(c,"Configuration checked",when(d.checkedAt));
  const providers=card("AI providers","Credentials are never displayed. A configured key is not proof that a model responds.");
  for(const x of r.providers||[])add(providers,val(x.provider),x.credentialConfigured?"Credential configured":"Credential missing");
  const voices=card("CPU and GPU voice services","No automatic paid health probes. Runtime, latency and instance counts are not measured here.");
  for(const x of r.voices||[])add(voices,x.key==="cedar-kokoro"?"Kokoro · CPU":"Chatterbox · GPU",(x.enabled?"Flag enabled":"Flag disabled")+" · "+(x.endpointConfigured?"Endpoint configured":"Endpoint missing")+" · "+(x.rateVerified?"Rate verified":"Rate missing"),x.routingReady?"Routing eligible":"Not ready");
  const sf=card("Stockfish service","External engine configuration; actual live health requires a separate authorized test.");
  add(sf,"Endpoint",r.stockfish?.endpointConfigured?"Configured":"Missing");add(sf,"Authentication",r.stockfish?.credentialConfigured?"Configured":"Missing");
 }
 function renderPlans(d:Data){
  const c=card("Coaching plans & usage limits",
   "Pricing and activation remain disabled until backend billing and model capacity are verified.");
  for(const x of d.plans||[]){
   const details=el("details","","ca-details");
   details.append(el("summary",val(x.display_name)+" · "+(x.enabled?"Enabled":"Not launched")));
   const body=el("div","","ca-detail-body");
   add(body,"AI messages / day",val(x.daily_chat_limit));
   add(body,"Voice seconds / day",val(x.daily_voice_seconds));
   add(body,"Deep reviews / day",val(x.daily_deep_reviews));
   add(body,"Daily credits",val(x.daily_credit_grant));
   if(d.writesEnabled){
    const active=select("Status",[["false","Disabled"],["true","Enabled"]],String(x.enabled));
    const chat=intField("Daily messages",Number(x.daily_chat_limit));
    const voice=intField("Daily voice seconds",Number(x.daily_voice_seconds));
    const deep=intField("Daily reviews",Number(x.daily_deep_reviews));
    const credits=intField("Daily credits",Number(x.daily_credit_grant)),why=reason();
    body.append(active.field,chat.field,voice.field,deep.field,credits.field,why.field,
     button("Save tier settings",()=>{void change(()=>post({
      action:"set_plan",planId:x.id,enabled:active.menu.value==="true",
      dailyChatLimit:Number(chat.input.value),dailyVoiceSeconds:Number(voice.input.value),
      dailyDeepReviews:Number(deep.input.value),dailyCreditGrant:Number(credits.input.value),
      reason:why.input.value}),"Apply these tier limits?");}));
   }
   details.append(body);c.append(details);
  }
  if(!d.writesEnabled)c.append(el("p","Live configuration editing requires explicit server activation.","ca-muted"));
  const promos=card("Complimentary promotions","Create limited-use access or credit codes. Checkout discounts are not yet supported.");
  if(d.promotionsReady&&d.writesEnabled){
    const code=label("Promotion code"),title=label("Campaign name"),kind=select("Reward type",[["credits","Gift credits"],["plan","Gift plan"]]);
    code.input.value=Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>x.toString(16).padStart(2,"0")).join("").toUpperCase();
    const plan=select("Plan",[["advanced","Advanced"],["master","Master"]]),credits=intField("Credits",10),
      hours=intField("Reward duration in hours",24),max=intField("Maximum accounts",25),days=intField("Code validity in days",7);
    promos.append(code.field,title.field,kind.field,plan.field,credits.field,hours.field,max.field,days.field,
      el("p","Save or copy the complete code before creating it. Only the last four characters are shown afterward.","ca-muted"),
      button("Create promotion",()=>{void change(()=>post({action:"promo_create",code:code.input.value,label:title.input.value,
        kind:kind.menu.value,planId:plan.menu.value,credits:Number(credits.input.value),durationHours:Number(hours.input.value),
        maxRedemptions:Number(max.input.value),validDays:Number(days.input.value)}),"Create this bounded complimentary promotion?");}));
    for(const x of d.promotions||[]){
      const row=add(promos,val(x.label)+" · …"+val(x.code_hint),val(x.kind)+" · "+val(x.redeemed_count)+"/"+val(x.max_redemptions)+" · expires "+when(x.expires_at),x.enabled?"Enabled":"Disabled");
      if(x.enabled)row.append(button("Disable",()=>{void change(()=>post({action:"promo_disable",promotionId:x.id}),"Disable further redemptions?");},"danger"));
    }
  }else promos.append(el("p","Promotion management is disabled pending verified database setup and owner activation.","ca-muted"));
  const mail=card("Gift email delivery","Brevo acceptance is not proof of inbox delivery. Uncertain sends require reconciliation.");
  if(d.emailQueueReady){
    for(const x of d.mailQueue||[]){
      const row=add(mail,"Gift notice "+val(x.notification_id),when(x.created_at)+" · "+val(x.failure_code||""),val(x.status));
      if(x.status==="queued")row.append(button("Send notification",()=>{void change(()=>post({action:"gift_email_send",notificationId:x.notification_id}),"Send this queued gift notice?");}));
    }
    if(!d.mailQueue?.length)mail.append(el("p","No gift notifications queued.","ca-muted"));
  }else mail.append(el("p","Transactional email is not configured or its queue has not been installed.","ca-muted"));
  const products=card("Payment products",
   "Configure a daily pass or credits pack. Prices are entered in kobo, so ₦500 is 50000.");
  if(!d.products?.length)products.append(el("p","No products configured yet.","ca-muted"));
  if(d.writesEnabled){
   const id=label("Product ID (lowercase, underscores)","advanced_day");
   const name=label("Product name","Cedar Advanced · 24h");
   const purpose=select("Product type",[
     ["daily_pass","Timed plan access (daily or weekly)"],["credit_pack","Credit pack"]
   ]);
   const tier=select("Plan for daily pass",[
     ["advanced","Advanced"],["master","Master"],["","Not applicable to credits"]
   ]);
   const credits=intField("Credits granted",0);
   const duration=intField("Pass duration in hours",24);
   const price=intField("Price in kobo (₦100 = 10000)",50000);
   const enabled=select("Product status",[
     ["false","Disabled"],["true","Available when payment method enabled"]
   ]);
   const why=reason();
   products.append(id.field,name.field,purpose.field,tier.field,
     credits.field,duration.field,price.field,enabled.field,why.field,
     button("Save checkout product",()=>{void change(()=>post({
       action:"set_product",productId:id.input.value.trim(),
       name:name.input.value.trim(),purpose:purpose.menu.value,
       planId:purpose.menu.value==="daily_pass"?tier.menu.value:null,
       credits:Number(credits.input.value),
       durationHours:Number(duration.input.value),
       priceMinor:Number(price.input.value),currency:"NGN",
       enabled:enabled.menu.value==="true",reason:why.input.value
     }),"Save this product? Purchases will use the exact verified server price.");}));
   for(const x of d.products||[]){
    const row=add(products,val(x.name),
     val(x.currency)+" "+(Number(x.amount_minor_units)/100).toFixed(2),
     x.enabled?"Enabled":"Disabled");
    row.append(button("Edit",()=>{
     id.input.value=val(x.id);name.input.value=val(x.name);
     purpose.menu.value=val(x.purpose);tier.menu.value=val(x.plan_id||"");
     credits.input.value=val(x.credits);duration.input.value=val(x.duration_hours);
     price.input.value=val(x.amount_minor_units);enabled.menu.value=String(x.enabled);
     id.field.scrollIntoView({behavior:"smooth",block:"center"});
    }));
   }
  }else{
   for(const x of d.products||[])add(products,val(x.name),
    val(x.currency)+" "+(Number(x.amount_minor_units)/100).toFixed(2),
    x.enabled?"Active":"Inactive");
  }
 }
 function renderFinance(d:Data){
  if(d.reconciliation?.length){const queue=card("Provider reconciliation needed","Signed refund events need independent review, including partial refunds and already-spent credits. No automatic wallet reversal.");for(const item of d.reconciliation)add(queue,val(item.event_type),val(item.payment_id),when(item.created_at));}

  const bank=card("Receiving bank account",
    "Only the owner can configure this account. Cedar displays the verified recipient on the student payment page when manual checkout is enabled.");
  const settings=d.bank||{};
  if(settings.account_number){
    add(bank,"Current recipient",val(settings.bank_name)+" · "+val(settings.account_name),
      "Account ending "+String(settings.account_number).slice(-4));
  }else{
    bank.append(el("p","No bank account has been configured. Manual transfers must remain disabled.","ca-muted"));
  }
  if(d.bankWritesEnabled){
    const bankName=label("Bank name",val(settings.bank_name||""));
    const accountName=label("Account holder name",val(settings.account_name||""));
    const accountNumber=label("10-digit account number",val(settings.account_number||""));
    accountNumber.input.inputMode="numeric";
    accountNumber.input.pattern="[0-9]{10}";
    accountNumber.input.maxLength=10;
    accountNumber.input.autocomplete="off";
    const note=label("Transfer instructions (optional)",val(settings.transfer_note||""));
    const enabled=select("Display manual transfer account to students",[
      ["false","Disabled"],["true","Enabled (requires deployment switch)"]
    ],String(Boolean(settings.enabled)));
    const why=reason();
    bank.append(bankName.field,accountName.field,accountNumber.field,note.field,
      enabled.field,why.field,
      button("Save bank recipient",()=>{
        void change(()=>post({
          action:"set_bank",bankName:bankName.input.value.trim(),
          accountName:accountName.input.value.trim(),
          accountNumber:accountNumber.input.value.trim(),
          transferNote:note.input.value.trim(),
          enabled:enabled.menu.value==="true",reason:why.input.value
        }),"Confirm this receiving account is owned and controlled by Cedar? Incorrect details could misdirect customer payments.");
      }));
  }else{
    bank.append(el("p","Owner editing is locked until secure configuration changes are enabled.","ca-muted"));
  }
  bank.append(el("p",d.manualDeploymentEnabled?
    "Manual payment deployment switch: ON. Only enabled, complete bank details are displayed.":
    "Manual payment deployment switch: OFF. Students cannot submit manual transfers yet.","ca-muted"));
  const c=card("Payment verification",
   "Verify manual transfers in your bank account. Receipts and screenshots alone are not sufficient proof.");
  for(const x of d.payments||[]){
   const row=add(c,val(x.provider)+" · "+val(x.purpose),
    val(x.currency)+" "+(Number(x.amount_minor_units)/100).toFixed(2)+" · "+val(x.user_id),val(x.status));
   if(x.provider==="manual" && ["pending","approved"].includes(x.status)){
    const note=label("Bank verification details");
    row.append(note.field);
    for(const action of x.status==="pending"?["approve","reject"]:["retry"]){
     row.append(button(action,()=>{void change(()=>fetchJson("/api/coach-admin-payments",{
      method:"POST",body:JSON.stringify({paymentId:x.id,action,note:note.input.value})
     }),"Confirm this reviewed transaction?");},action==="reject"?"danger":""));
    }
   }
  }
  const ledger=card("Credit ledger","Immutable events for purchases, refunds and granted credits.");
  for(const x of d.ledger||[])add(ledger,val(x.event_type),val(x.user_id)+" · "+when(x.created_at),
   val(x.delta)+" credits");
  const wallets=card("Wallet balances","Use the Players page to issue a reasoned, audited gift.");
  for(const x of d.wallets||[])add(wallets,val(x.user_id),val(x.available_credits)+" credits");
 }
 function renderStaff(d:Data){
  const staff=card("Staff access and role assignments",
    "Staff use normal Cedar login credentials. Admin access is unlocked only for accounts the owner appoints. Never share an owner's password or API credentials.");
  staff.append(el("p",val(d.info),"ca-muted"));
  for(const member of d.staff||[]){
    const row=add(staff,val(member.user_id),val(member.role)+" · appointed "+when(member.created_at));
    if(member.role!=="owner"){
      row.append(button("Revoke staff access",()=>{
        const reason=window.prompt("State why this staff member's access is being revoked (10+ characters):")||"";
        void change(()=>post({action:"staff_revoke",userId:member.user_id,role:member.role,reason}),
          "Remove this staff role immediately?");
      },"danger"));
    }
  }
  const grant=card("Authorize a staff account",
    "Have the person create a normal Cedar account first. Copy that account's immutable user ID from Players. Public signups never automatically become administrators.");
  const user=label("Existing Cedar Auth user ID");
  const level=select("Staff role",[["support","Support — reply to customer tickets"],
    ["moderator","Moderator — review players and suspensions"]]);
  const why=label("Reason for granting access");
  grant.append(user.field,level.field,why.field,button("Grant staff access",()=>{
    void change(()=>post({action:"staff_grant",userId:user.input.value.trim(),
      role:level.menu.value,reason:why.input.value}),
      "Grant this Cedar account access to the selected staff pages?");
  }));
  grant.append(button("Find a player's account ID",()=>{void load("players");},"ca-outline"));
 }
 function renderSecurity(d:Data){
  const c=card("Site restrictions","Suspensions and their scope, reason, and expiry.");
  for(const x of d.restrictions||[])add(c,val(x.user_id)+" · "+val(x.scope),
   val(x.reason),x.lifted_at?"Lifted":"Until "+when(x.expires_at));
  if(role==="owner"){
   const staff=card("Staff authorization","Roles are assigned through trusted Supabase administration; there is no self-promotion control.");
   for(const x of d.staff||[])add(staff,val(x.user_id),val(x.role),when(x.created_at));
  }
 }
 function renderKnowledge(d:Data){
  const c=card("Chess theory sources","Only reviewed, rights-cleared material can be published. Students cannot upload PDFs here.");
  for(const x of d.entries||[]){
   const row=add(c,val(x.source_title),val(x.topic)+" · "+val(x.source_license),
     x.published?"Published":x.rights_reviewed?"Reviewed":"Unverified");
   if(x.rights_reviewed)row.append(button(x.published?"Unpublish":"Publish",()=>{
    const why=window.prompt("Why is this publication change appropriate?")||"";
    void change(()=>post({action:"publish_knowledge",id:x.id,
     published:!x.published,reason:why}),"Update publication status?");
   }));
  }
 }
 function renderAudit(d:Data){
  for(const [title,items] of [
   ["Site-wide audit",d.cedar||[]],["Coaching grants",d.coach||[]],
   ["Payment review",d.payments||[]]
  ] as Array<[string,Data[]]>){
   const c=card(title,"Recent administrator decisions.");
   for(const x of items)add(c,val(x.action),val(x.reason||x.actor_id||x.payment_id),when(x.created_at));
  }
 }
 function renderSupport(d:Data){
  const c=card("Support inbox","Handle requests and account appeals without accessing private coaching chats.");
  const tickets=d.tickets||[];
  const search=label("Search ticket subjects");const filter=select("Status",[["all","All"],["open","Open"],["awaiting_student","Awaiting player"],["resolved","Resolved"]]);
  const list=el("div");c.append(search.field,filter.field,list);
  const render=()=>{list.replaceChildren();const matching=tickets.filter((t:Data)=>!String(t.subject||"").toLowerCase().startsWith("[membership request]")&&(filter.menu.value==="all"||t.status===filter.menu.value)&&String(t.subject||"").toLowerCase().includes(search.input.value.toLowerCase().trim()));
  if(!matching.length)list.append(el("p","No matching support tickets.","ca-muted"));
  for(const ticket of matching){const row=add(list,val(ticket.subject),val(ticket.user_id)+" · "+when(ticket.updated_at),val(ticket.status));row.append(button("Open chat",()=>{void openTicket(ticket.id);}));}};
  search.input.addEventListener("input",render);filter.menu.addEventListener("change",render);render();
 }
 function renderMembership(d:Data){
  const c=card("Membership requests",String(d.pending??0)+" requests awaiting a decision.");
  const decisions=new Map((d.decisions||[]).map((x:Data)=>[x.ticket_id,x.decision]));
  for(const ticket of d.tickets||[]){
   add(c,val(ticket.subject),val(ticket.user_id)+" · "+when(ticket.created_at),
    val(decisions.get(ticket.id)||ticket.status)).append(button("Review request",()=>{void openTicket(ticket.id,true);}));
  }
  if(!d.tickets?.length)c.append(el("p","No membership requests yet.","ca-muted"));
 }
 async function openTicket(id:string,membership=false){
  const request=++serial;notice("Loading support conversation…");content.replaceChildren();
  try{
   const d=await fetchJson("/api/cedar-support?ticketId="+encodeURIComponent(id));
   if(dead||request!==serial)return;notice("");
   const c=card(val(d.ticket?.subject),val(d.ticket?.status)+" · "+val(d.ticket?.user_id));
   const thread=el("div","","ca-thread");
   for(const m of d.messages||[]){
    const bubble=el("article","",m.author_role==="staff"?"ca-message staff":"ca-message student");
    bubble.append(el("small",m.author_role==="staff"?"Cedar support":"Student"),
     el("p",val(m.message)));
    thread.append(bubble);
   }c.append(thread);
   const reply=label("Support reply");
   const send=button("Send reply",()=>{void (async()=>{
    if(send.disabled||!window.confirm("Send private reply?"))return;send.disabled=true;
    try{await supportPost({action:"reply",ticketId:id,message:reply.input.value});await openTicket(id,membership);}
    catch(e){notice(e instanceof Error?e.message:"Reply unavailable");}finally{send.disabled=false;}
   })();});
   c.append(reply.field,send);
   if(membership){
    if(d.ticket?.status!=="resolved"){
     const duration=label("Validity in hours","24","number");
     const response=label("Response visible to the player");
     c.append(duration.field,response.field);
     for(const [decision,title] of [
      ["approved","Approve complimentary membership"],["declined","Decline request"],["information","Request more information"]
     ]){
      c.append(button(title,()=>{void change(()=>post({
       action:"review_membership",ticketId:id,decision,hours:Number(duration.input.value),message:response.input.value
      }),title+"?");}));
     }
    }
    c.append(button("Back to membership requests",()=>{void load("membership");}));
    return;
   }
   const actions=el("div","","ca-actions");
   actions.append(button("Mark resolved",()=>{void change(()=>supportPost({
    action:"set_status",ticketId:id,status:"resolved"}));}),
    button("Reopen",()=>{void change(()=>supportPost({
     action:"set_status",ticketId:id,status:"open"}));}),
    button("Back to inbox",()=>{void load("support");}));
   c.append(actions);
  }catch(error){notice(error instanceof Error?error.message:"Could not open ticket");}
 }
 async function load(section:Section){
  if(!role || !sections.some(x=>x.key===section&&x.roles.includes(role!)))return;
  current=section;const request=++serial;
  const title=sections.find(s=>s.key===section)!.label;root.querySelector<HTMLElement>("#ca-section-title")!.textContent=title;document.title=title+" | Cedar Administration";
  content.replaceChildren(el("p","Loading "+section+"…","ca-muted"));notice("");
  for(const b of root.querySelectorAll<HTMLButtonElement>("[data-ca-section]")){
   b.classList.toggle("active",b.dataset.caSection===section);b.setAttribute("aria-current",b.dataset.caSection===section?"page":"false");
  }
  try{
   const d=await get(section,section==="players"?"&page="+page:"");
   if(dead||request!==serial)return;
   content.replaceChildren();
   switch(section){
    case "overview":renderOverview(d);break;
    case "players":renderPlayers(d);break;
    case "matches":renderMatches(d);break;
    case "ai":renderAi(d);break;
    case "infrastructure":renderInfrastructure(d);break;
    case "plans":renderPlans(d);break;
    case "finance":renderFinance(d);break;
    case "support":renderSupport(d);break;
    case "membership":renderMembership(d);break;
    case "knowledge":renderKnowledge(d);break;
    case "security":renderSecurity(d);break;
    case "staff":renderStaff(d);break;
    case "audit":renderAudit(d);break;
   }
  }catch(error){
   if(dead||request!==serial)return;
   content.replaceChildren();
   card("Unable to open this section","Refresh or check your administration permissions.");
   notice(error instanceof Error?error.message:"Server unavailable");
  }
 }
 async function begin(){
  notice("Checking server-side administrator permissions…");
  try{
   const d=await fetchJson("/api/cedar-admin-access");
   if(dead)return;
   if(!d.allowed||!["owner","moderator","support"].includes(d.role))
    throw Error("This account has no Cedar administrator privileges.");
   role=d.role as Role;
   root.querySelector<HTMLElement>("#ca-role")!.textContent=role!.toUpperCase();
   const nav=root.querySelector<HTMLElement>("#ca-nav")!;
   nav.replaceChildren();
   const groups:Array<[string,Section[]]>=[["Workspace",["overview","players","matches","support"]],["Coaching & commerce",["ai","infrastructure","plans","finance","knowledge"]],["Access & security",["security","staff","audit"]]];
   for(const [label,keys] of groups){const allowed=sections.filter(s=>keys.includes(s.key)&&s.roles.includes(role!));if(!allowed.length)continue;nav.append(el("div",label,"ca-nav-group"));for(const key of keys){const s=allowed.find(x=>x.key===key);if(!s)continue;const b=button(s.label,()=>{void load(s.key);});b.dataset.caSection=s.key;nav.append(b);}}
   await load("overview");
  }catch(error){
   content.replaceChildren();
   card("Administration locked","Only owners, moderators and support staff can access these pages.");
   notice(error instanceof Error?error.message:"Unauthorized");
  }
 }
 root.querySelector<HTMLElement>("#ca-back")!.addEventListener("click",onBack);
 root.querySelector<HTMLElement>("#ca-logout")!.addEventListener("click",onLogout);
 root.querySelector<HTMLElement>("#ca-refresh")!.addEventListener("click",()=>{void load(current);});
 void begin();
 return()=>{dead=true;serial++;document.body.classList.remove("cedar-admin-mode");};
}
