import { getApiAuthHeaders } from "../auth/apiSession";
import "./cedarSupport.css";

type Ticket={id:string;subject:string;status:string;updated_at:string;created_at:string};
type Message={id:string;author_role:"student"|"staff";message:string;created_at:string};
function el<K extends keyof HTMLElementTagNameMap>(tag:K,content="",cls=""):HTMLElementTagNameMap[K]{
 const n=document.createElement(tag);n.textContent=content;n.className=cls;return n;
}
export function mountCedarSupport(root:HTMLElement,onBack:()=>void,initialMembership:string,onLogout:()=>void):()=>void {
 let dead=false,current:string|null=null,loading=false,threadSerial=0;
 let tickets:Ticket[]=[];document.title="Support | Cedar Chess";
 document.body.classList.add("cedar-support-mode");
 root.innerHTML=[
  '<main class="cs-shell"><header class="cs-header"><strong>♞ CEDAR CHESS</strong>',
  '<div class="cs-header-actions"><button type="button" id="cs-back">← Back to Cedar</button><button id="cs-logout" type="button" data-cedar-logout>Sign out</button></div></header>',
  '<section class="cs-hero"><small>PLAYER HELP</small><h1>Support &amp; appeals.</h1>',
  '<p>Questions about payments, missing credits, gameplay or account restrictions? Contact Cedar support privately.</p></section>',
  '<div class="cs-grid"><aside class="cs-sidebar"><div class="cs-side-title"><h2>My conversations</h2>',
  '<button id="cs-reload" type="button">Refresh</button></div><label>Search conversations<input id="cs-search" type="search" placeholder="Search subject"></label><label>Status<select id="cs-filter"><option value="all">All</option><option value="open">Open</option><option value="awaiting_student">Awaiting reply</option><option value="resolved">Resolved</option></select></label><div id="cs-tickets"></div>',
  '<details id="cs-membership"><summary>＋ Compare memberships and request an upgrade</summary><section id="cs-plan-details" aria-live="polite"></section><form id="cs-membership-form">',
  '<label>Membership<select id="cs-plan"><option value="advanced_daily">Advanced · 24 hours</option><option value="advanced_weekly">Advanced · 7 days</option><option value="master_daily">Master · 24 hours</option><option value="master_weekly">Master · 7 days</option></select></label>',
  '<p class="cs-muted">Cedar reviews membership requests manually. Submitting a request does not charge you or guarantee approval. Any applicable payment instructions will follow the review.</p>',
  '<label>Reason for requesting this plan<textarea id="cs-membership-note" rows="3" maxlength="1500" required></textarea></label><button type="submit">Send private request</button></form></details>',
  '<details id="cs-new"><summary>＋ New support request</summary><form id="cs-new-form">',
  '<label>Subject<input id="cs-subject" maxlength="140" required minlength="5" placeholder="e.g. Manual payment pending"></label>',
  '<label>What happened?<textarea id="cs-description" rows="4" minlength="2" maxlength="3000" required placeholder="Describe your question or appeal"></textarea></label>',
  '<button type="submit">Send request</button></form></details></aside>',
  '<section class="cs-thread"><div id="cs-thread-header"><h2>Select a conversation</h2>',
  '<p>Your support messages are private to your account and authorized staff.</p></div>',
  '<div id="cs-messages" role="log" aria-live="polite"></div><form id="cs-reply" hidden>',
  '<label>Reply<textarea rows="3" id="cs-message" minlength="2" maxlength="3000" required placeholder="Write your reply"></textarea></label>',
  '<button type="submit">Send reply</button></form></section></div>',
  '<p id="cs-notice" role="status" aria-live="polite"></p></main>'
 ].join("");
 const get=(id:string)=>root.querySelector<HTMLElement>("#"+id)!;
 const notice=(s:string)=>{if(!dead)get("cs-notice").textContent=s;};
 async function request(path:string,body?:object){
  const headers=await getApiAuthHeaders();
  if(!headers.Authorization)throw Error("Please sign in first.");
  const controller=new AbortController();const timer=window.setTimeout(()=>controller.abort(),15000);
  try{const response=await fetch(path,{method:body?"POST":"GET",headers,body:body?JSON.stringify(body):undefined,cache:"no-store",signal:controller.signal});
  const result=await response.json().catch(()=>({error:"Unexpected response"}));if(!response.ok)throw Error(result.error||"Support service unavailable");return result;}
  catch(error){if(controller.signal.aborted)throw Error(body?"Request timed out. Refresh the conversation before sending again.":"Support service timed out. Please retry.");throw error;}finally{window.clearTimeout(timer);}
 }
 function renderTickets(){const list=get("cs-tickets");list.replaceChildren();const query=(get("cs-search") as HTMLInputElement).value.toLowerCase().trim(),filter=(get("cs-filter") as HTMLSelectElement).value;
 const matches=tickets.filter(t=>(filter==="all"||t.status===filter)&&t.subject.toLowerCase().includes(query));
 if(!matches.length)list.append(el("p","No matching conversations.","cs-muted"));
 for(const ticket of matches){const b=el("button","","cs-ticket") as HTMLButtonElement;b.type="button";b.classList.toggle("active",ticket.id===current);b.setAttribute("aria-current",ticket.id===current?"true":"false");b.append(el("strong",ticket.subject),el("small",ticket.status.replaceAll("_"," ")+" · "+new Date(ticket.updated_at).toLocaleDateString()));b.addEventListener("click",()=>{void open(ticket.id);});list.append(b);}}
 get("cs-search").addEventListener("input",renderTickets);get("cs-filter").addEventListener("change",renderTickets);
 async function load(){
  if(loading)return;loading=true;
  const list=get("cs-tickets");list.replaceChildren(el("p","Loading conversations…"));
  try{
   const response=await request("/api/cedar-support");
   if(dead)return;
   list.replaceChildren();
   tickets=(response.tickets||[]) as Ticket[];renderTickets();
  }catch(e){if(!dead)notice(e instanceof Error?e.message:"Could not load your tickets.");}
  finally{loading=false;}
 }
 async function open(id:string){
  current=id;const requestId=++threadSerial;renderTickets();get("cs-reply").hidden=true;const box=get("cs-messages");box.replaceChildren(el("p","Loading conversation…"));
  try{
   const result=await request("/api/cedar-support?ticketId="+encodeURIComponent(id));
   if(dead||current!==id||requestId!==threadSerial)return;
   get("cs-thread-header").replaceChildren(
    el("h2",result.ticket.subject),el("p","Status: "+result.ticket.status));
   box.replaceChildren();
   for(const m of (result.messages||[]) as Message[]){
    const bubble=el("article","","cs-bubble "+(m.author_role==="staff"?"staff":"student"));
    bubble.append(el("small",(m.author_role==="staff"?"Cedar support":"You")+" · "+new Date(m.created_at).toLocaleString()),
     el("p",m.message));
    box.append(bubble);
   }
   get("cs-reply").hidden=result.ticket.status==="resolved";
  }catch(e){if(!dead&&requestId===threadSerial)notice(e instanceof Error?e.message:"Could not open this ticket.");}
 }
 const membershipForm=root.querySelector<HTMLFormElement>("#cs-membership-form")!;
 const select=get("cs-plan") as HTMLSelectElement,note=get("cs-membership-note") as HTMLTextAreaElement;
 const send=membershipForm.querySelector<HTMLButtonElement>("button")!,details=get("cs-membership") as HTMLDetailsElement;
 if(Array.from(select.options).some(x=>x.value===initialMembership)){select.value=initialMembership;details.open=true;}
 const planDetails=get("cs-plan-details");
 void request("/api/coach-account").then(data=>{
  if(dead)return;
  const plans=(Array.isArray(data.plans)?data.plans:[]).filter((item:{id:string})=>["lite","advanced","master"].includes(item.id));
  const currentName=data.displayTier==="ultra"?"Owner membership":plans.find((item:{id:string})=>item.id===data.tier)?.name;
  if(currentName)planDetails.append(el("p","Current membership: "+currentName));
  for(const item of plans){
   const price=item.id==="lite"?"Free":item.priceMinor==null?"Price not configured • gifts may be available":
     new Intl.NumberFormat(undefined,{style:"currency",currency:item.currency}).format(item.priceMinor/100);
   planDetails.append(el("h3",item.name+" · "+price));
   planDetails.append(el("p",item.dailyMessages+" coaching messages · "+item.dailyCredits+" credits · "+item.dailyDeepReviews+" deep reviews · "+Math.floor(item.dailyVoiceSeconds/60)+" min neural voice allowance per day"));
  }
 }).catch(()=>{if(!dead)planDetails.textContent="Plan details are temporarily unavailable.";});
 let key="",plan="";
 membershipForm.addEventListener("submit",event=>{
  event.preventDefault();if(send.disabled)return;
  if(!key||plan!==select.value){key=crypto.randomUUID();plan=select.value;}
  send.disabled=true;select.disabled=true;
  void (async()=>{try{
   const result=await request("/api/cedar-support",{action:"membership_request",plan,requestId:key,message:note.value});
   if(dead)return;key="";note.value="";details.open=false;await load();await open(result.ticketId);
   notice(result.duplicate
    ? "You already have a pending request for this membership. Check your private conversation for updates."
    : "Your upgrade request has been received. We aim to review it within two to three working days. Check this private conversation for updates.");
  }catch(e){if(!dead)notice(e instanceof Error?e.message:"Request unavailable. Retry this request.");}
  finally{send.disabled=false;select.disabled=false;}})();
 });
 root.querySelector<HTMLFormElement>("#cs-new-form")!.addEventListener("submit",event=>{
  event.preventDefault();
  const submit=(event.currentTarget as HTMLFormElement).querySelector<HTMLButtonElement>("button")!;if(submit.disabled)return;
  const subject=(get("cs-subject") as HTMLInputElement).value.trim();
  const message=(get("cs-description") as HTMLTextAreaElement).value.trim();
  if(subject.length<5||message.length<2){notice("Please include a subject and explanation.");return;}
  void (async()=>{
   submit.disabled=true;notice("Sending your support request…");
   try{
    const res=await request("/api/cedar-support",{action:"open",subject,message});
    if(dead)return;
    (get("cs-new") as HTMLDetailsElement).open=false;
    (get("cs-subject") as HTMLInputElement).value="";
    (get("cs-description") as HTMLTextAreaElement).value="";
    await load();
    await open(res.ticketId);
    notice("Your support request was received.");
   }catch(e){if(!dead)notice(e instanceof Error?e.message:"Could not create the request");}finally{submit.disabled=false;}
  })();
 });
 root.querySelector<HTMLFormElement>("#cs-reply")!.addEventListener("submit",event=>{
  event.preventDefault();
  const message=(get("cs-message") as HTMLTextAreaElement).value.trim();
  const id=current;const submit=(event.currentTarget as HTMLFormElement).querySelector<HTMLButtonElement>("button")!;
  if(!id||message.length<2||submit.disabled)return;submit.disabled=true;
  void (async()=>{
   try{
    await request("/api/cedar-support",{action:"reply",ticketId:id,message});
    if(dead)return;
    if(current===id){(get("cs-message") as HTMLTextAreaElement).value="";await open(id);}
    await load();
    notice("Reply sent.");
   }catch(e){if(!dead)notice(e instanceof Error?e.message:"Could not send reply");}finally{submit.disabled=false;}
  })();
 });
 get("cs-reload").addEventListener("click",()=>{void load();});
 get("cs-back").addEventListener("click",onBack);
 get("cs-logout").addEventListener("click",onLogout);
 void load();
 return()=>{dead=true;document.body.classList.remove("cedar-support-mode");};
}
