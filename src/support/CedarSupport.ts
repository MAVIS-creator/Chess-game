import { getApiAuthHeaders } from "../auth/apiSession";
import "./cedarSupport.css";

type Ticket={id:string;subject:string;status:string;updated_at:string;created_at:string};
type Message={id:string;author_role:"student"|"staff";message:string;created_at:string};
function el<K extends keyof HTMLElementTagNameMap>(tag:K,content="",cls=""):HTMLElementTagNameMap[K]{
 const n=document.createElement(tag);n.textContent=content;n.className=cls;return n;
}
export function mountCedarSupport(root:HTMLElement,onBack:()=>void,initialMembership=""):()=>void {
 let dead=false,current:string|null=null,loading=false;
 document.body.classList.add("cedar-support-mode");
 root.innerHTML=[
  '<main class="cs-shell"><header class="cs-header"><strong>♞ CEDAR CHESS</strong>',
  '<button type="button" id="cs-back">← Back to Cedar</button></header>',
  '<section class="cs-hero"><small>PLAYER HELP</small><h1>Support &amp; appeals.</h1>',
  '<p>Questions about payments, missing credits, gameplay or account restrictions? Contact Cedar support privately.</p></section>',
  '<div class="cs-grid"><aside class="cs-sidebar"><div class="cs-side-title"><h2>My conversations</h2>',
  '<button id="cs-reload" type="button">Refresh</button></div><div id="cs-tickets"></div>',
  '<details id="cs-membership"><summary>＋ Private membership enquiry</summary><form id="cs-membership-form">',
  '<label>Membership<select id="cs-plan"><option value="advanced_daily">Advanced · 24 hours</option><option value="advanced_weekly">Advanced · 7 days</option><option value="master_daily">Master · 24 hours</option><option value="master_weekly">Master · 7 days</option></select></label>',
  '<p class="cs-muted">Your enquiry goes to the Cedar owner. No payment is collected and no plan is activated. Never send passwords, card details or PINs.</p>',
  '<label>Message (optional)<textarea id="cs-membership-note" rows="3" maxlength="1500"></textarea></label><button type="submit">Send private request</button></form></details>',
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
  const response=await fetch(path,{
   method:body?"POST":"GET",headers,body:body?JSON.stringify(body):undefined,cache:"no-store"
  });
  const result=await response.json().catch(()=>({error:"Unexpected response"}));
  if(!response.ok)throw Error(result.error||"Support service unavailable");
  return result;
 }
 async function load(){
  if(loading)return;loading=true;
  const list=get("cs-tickets");list.replaceChildren(el("p","Loading conversations…"));
  try{
   const response=await request("/api/cedar-support");
   if(dead)return;
   list.replaceChildren();
   const tickets=(response.tickets||[]) as Ticket[];
   if(!tickets.length)list.append(el("p","No conversations yet. Create a request below.","cs-muted"));
   for(const ticket of tickets){
    const b=el("button","","cs-ticket");
    b.type="button";
    b.append(el("strong",ticket.subject),el("small",ticket.status+" · "+new Date(ticket.updated_at).toLocaleDateString()));
    b.addEventListener("click",()=>{void open(ticket.id);});list.append(b);
   }
  }catch(e){if(!dead)notice(e instanceof Error?e.message:"Could not load your tickets.");}
  finally{loading=false;}
 }
 async function open(id:string){
  current=id;const box=get("cs-messages");box.replaceChildren(el("p","Loading conversation…"));
  try{
   const result=await request("/api/cedar-support?ticketId="+encodeURIComponent(id));
   if(dead||current!==id)return;
   get("cs-thread-header").replaceChildren(
    el("h2",result.ticket.subject),el("p","Status: "+result.ticket.status));
   box.replaceChildren();
   for(const m of (result.messages||[]) as Message[]){
    const bubble=el("article","","cs-bubble "+(m.author_role==="staff"?"staff":"student"));
    bubble.append(el("small",m.author_role==="staff"?"Cedar support":"You"),
     el("p",m.message));
    box.append(bubble);
   }
   get("cs-reply").hidden=result.ticket.status==="resolved";
  }catch(e){if(!dead)notice(e instanceof Error?e.message:"Could not open this ticket.");}
 }
 const membershipForm=root.querySelector<HTMLFormElement>("#cs-membership-form")!;
 const select=get("cs-plan") as HTMLSelectElement,note=get("cs-membership-note") as HTMLTextAreaElement;
 const send=membershipForm.querySelector<HTMLButtonElement>("button")!,details=get("cs-membership") as HTMLDetailsElement;
 if(Array.from(select.options).some(x=>x.value===initialMembership)){select.value=initialMembership;details.open=true;}
 let key="",plan="";
 membershipForm.addEventListener("submit",event=>{
  event.preventDefault();if(send.disabled)return;
  if(!key||plan!==select.value){key=crypto.randomUUID();plan=select.value;}
  send.disabled=true;select.disabled=true;
  void (async()=>{try{
   const result=await request("/api/cedar-support",{action:"membership_request",plan,requestId:key,message:note.value});
   if(dead)return;key="";note.value="";details.open=false;await load();await open(result.ticketId);
   notice("Request received. Check this private conversation for replies. Do not send money yet.");
  }catch(e){if(!dead)notice(e instanceof Error?e.message:"Request unavailable. Retry this request.");}
  finally{send.disabled=false;select.disabled=false;}})();
 });
 root.querySelector<HTMLFormElement>("#cs-new-form")!.addEventListener("submit",event=>{
  event.preventDefault();
  const subject=(get("cs-subject") as HTMLInputElement).value.trim();
  const message=(get("cs-description") as HTMLTextAreaElement).value.trim();
  if(subject.length<5||message.length<2){notice("Please include a subject and explanation.");return;}
  void (async()=>{
   notice("Sending your support request…");
   try{
    const res=await request("/api/cedar-support",{action:"open",subject,message});
    if(dead)return;
    (get("cs-new") as HTMLDetailsElement).open=false;
    (get("cs-subject") as HTMLInputElement).value="";
    (get("cs-description") as HTMLTextAreaElement).value="";
    await load();
    await open(res.ticketId);
    notice("Your support request was received.");
   }catch(e){if(!dead)notice(e instanceof Error?e.message:"Could not create the request");}
  })();
 });
 root.querySelector<HTMLFormElement>("#cs-reply")!.addEventListener("submit",event=>{
  event.preventDefault();
  const message=(get("cs-message") as HTMLTextAreaElement).value.trim();
  if(!current||message.length<2)return;
  void (async()=>{
   try{
    await request("/api/cedar-support",{action:"reply",ticketId:current,message});
    if(dead)return;
    (get("cs-message") as HTMLTextAreaElement).value="";
    await open(current!);
    await load();
    notice("Reply sent.");
   }catch(e){if(!dead)notice(e instanceof Error?e.message:"Could not send reply");}
  })();
 });
 get("cs-reload").addEventListener("click",()=>{void load();});
 get("cs-back").addEventListener("click",onBack);
 void load();
 return()=>{dead=true;document.body.classList.remove("cedar-support-mode");};
}
