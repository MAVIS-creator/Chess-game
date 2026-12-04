import { getApiAuthHeaders } from "../auth/apiSession";
import { h,button,card,type Hub,type View,type Row } from "./hubCore";
import { overview,help } from "./hubHome";
import { billing,progress,library } from "./hubLearning";
import { training,connections,notebook } from "./hubTraining";
import { privacy,notifications,rewards } from "./hubPersonal";
import "./cedarHub.css";

type Controls={
  userId:string;onBack:()=>void;onCoach:()=>void;onSupport:()=>void;onAccount:()=>void;onLogout:()=>void;
};
const pages:Array<[View,string,string,string]>=[
  ["overview","Overview","Your dashboard","♞"],
  ["billing","Billing & credits","Plans and passes","◈"],
  ["progress","Progress & training","Chess improvement","♜"],
  ["library","Game library","PGNs and imports","▤"],
  ["training","Training","Lessons and practice","♟"],
  ["connections","Connected accounts","Public chess usernames","↔"],
  ["notebook","Mistake notebook","Personal learning notes","✎"],
  ["notifications","Notifications","Account updates","◌"],
  ["rewards","Rewards","Valid credit gifts","✦"],
  ["privacy","Privacy & data","Consent and control","◇"],
  ["help","Help & policies","Answers and support","?"]
];
export function mountCedarHub(root:HTMLElement,controls:Controls,initial:View="overview"):()=>void {
  let dead=false,serial=0,current:View=initial;
  document.body.classList.add("cedar-hub-mode");
  root.innerHTML=[
    '<main class="ch-shell">',
    '<header class="ch-top"><div class="ch-brand"><span class="ch-brand-piece">♞</span>',
    '<div><strong>CEDAR CHESS</strong><small>PLAYER ACCOUNT</small></div></div>',
    '<div class="ch-header-actions"><button type="button" id="ch-menu-toggle" aria-controls="ch-nav" aria-expanded="false">☰ Menu</button><button type="button" id="ch-coach">Coach Arena</button>',
    '<button type="button" id="ch-notifications"><span aria-hidden="true">🔔</span> Notifications</button><button type="button" id="ch-play">← Back to Play</button><button id="ch-logout" type="button" data-cedar-logout>Sign out</button></div></header>',
    '<section class="ch-hero"><div><small class="ch-eyebrow">YOUR CHESS SPACE</small>',
    '<h1>Every move counts.</h1>',
    '<p>Your chess journey, learning, memberships and personal data in one place.</p></div>',
    '<div class="ch-hero-piece" aria-hidden="true">♜</div></section>',
    '<div class="ch-frame"><nav id="ch-nav" class="ch-nav" aria-label="Cedar account pages"></nav>',
    '<div class="ch-main"><div class="ch-page-head"><div><small id="ch-subtitle">YOUR CEDAR ACCOUNT</small>',
    '<h2 id="ch-heading">Overview</h2></div><button id="ch-refresh" type="button">Refresh</button></div>',
    '<p id="ch-flash" role="status" aria-live="polite"></p>',
    '<div id="ch-content" class="ch-content"></div></div></div>',
    '<footer class="ch-footer"><span>CEDAR CHESS · Built for better moves</span>',
    '<span>Private account area · Prices in NGN unless stated</span></footer></main>'
  ].join("");
  const pane=root.querySelector<HTMLElement>("#ch-content")!;
  const flash=root.querySelector<HTMLElement>("#ch-flash")!;
  const heading=root.querySelector<HTMLElement>("#ch-heading")!;
  const subtitle=root.querySelector<HTMLElement>("#ch-subtitle")!;
  const announce=(message:string)=>{if(!dead)flash.textContent=message;};
  const request=async(path:string,body?:Row):Promise<Row>=>{
    const headers=await getApiAuthHeaders();
    if(!headers.Authorization)throw Error("Sign in to manage your Cedar account.");
    const controller=new AbortController();
    const timer=window.setTimeout(()=>controller.abort(),15000);
    try {
      const response=await fetch(path,{method:body?"POST":"GET",headers,
        body:body?JSON.stringify(body):undefined,cache:"no-store",signal:controller.signal});
      const result=await response.json().catch(()=>({error:"Unexpected server response."}));
      if(!response.ok)throw Error(result.error||"Cedar could not finish this action.");
      return result as Row;
    }catch(error){
      if(controller.signal.aborted)throw Error(body?"The action timed out. Refresh to check its result before retrying.":"The account service timed out. Please retry.");
      throw error;
    }finally{window.clearTimeout(timer);}
  };
  const get=(view:View|"export")=>request("/api/cedar-hub?section="+view);
  const post=(payload:Row)=>request("/api/cedar-hub",payload);
  const study=(pgn?:string,colour:"white"|"black"|"unknown"="unknown")=>{
    if(pgn){
      try{sessionStorage.setItem("cedar:pending-study-pgn",pgn);sessionStorage.setItem("cedar:pending-study-colour",colour);}
      catch{announce("Could not open cross-page review. Download the game PGN instead.");return;}
    }
    controls.onCoach();
  };
  const hub:Hub={
    root,pane,userId:controls.userId,onBack:controls.onBack,
    onCoach:controls.onCoach,onAccount:controls.onAccount,onSupport:controls.onSupport,
    announce,get,post,study,
    studyPosition(fen){try{sessionStorage.setItem("cedar:pending-study-fen:"+controls.userId,fen);controls.onCoach();}catch{announce("Unable to open position. Copy its FEN into Coach Arena.");}},
    show(view){void load(view);},
    async mutate(fn,success="Saved successfully"){
      announce("Saving account changes…");
      try{await fn();await load(current);announce(success);}
      catch(error){announce(error instanceof Error?error.message:"Unable to save changes.");}
    }
  };
  const bell=root.querySelector<HTMLButtonElement>("#ch-notifications")!;
  bell.addEventListener("click",()=>hub.show("notifications"));
  const updateBell=(seq:number)=>{
    void request("/api/cedar-hub?section=notification-count").then(({unread})=>{
      if(dead||seq!==serial)return;
      bell.replaceChildren(h("span","🔔"),document.createTextNode(unread>0?" Notifications ("+unread+")":" Notifications"));
      bell.firstElementChild?.setAttribute("aria-hidden","true");
    }).catch(()=>{ /* Keep navigation available while the count is unavailable. */ });
  };
  const nav=root.querySelector<HTMLElement>("#ch-nav")!;
  const toggle=root.querySelector<HTMLButtonElement>("#ch-menu-toggle")!;
  const setMenu=(open:boolean)=>{nav.classList.toggle("ch-nav-open",open);toggle.setAttribute("aria-expanded",String(open));};
  toggle.addEventListener("click",()=>setMenu(toggle.getAttribute("aria-expanded")!=="true"));
  root.addEventListener("keydown",event=>{if(event.key==="Escape"&&nav.classList.contains("ch-nav-open")){setMenu(false);toggle.focus();}});
  const group=(label:string)=>nav.append(h("div",label,"ch-nav-group"));
  const shortcut=(label:string,action:()=>void)=>{
    const b=h("button",label,"ch-nav-item ch-nav-shortcut");b.type="button";
    b.addEventListener("click",()=>{setMenu(false);action();});nav.append(b);
  };
  group("Workspace");
  shortcut("Play chess",controls.onBack);
  shortcut("Coach Arena",controls.onCoach);
  const ordered:View[]=["overview","progress","training","notebook","library","connections","billing","notifications","rewards","privacy","help"];
  for(const key of ordered){
    const [view,title,sub,icon]=pages.find(p=>p[0]===key)!;
    if(view==="progress")group("Learning & library");
    if(view==="billing")group("Account");
    const b=h("button","","ch-nav-item");b.type="button";b.dataset.view=view;
    b.append(h("span",icon,"ch-nav-icon"));
    const copy=h("span","","ch-nav-copy");
    copy.append(h("strong",title),h("small",sub));b.append(copy);
    b.addEventListener("click",()=>{setMenu(false);void load(view);});nav.append(b);
  }
  shortcut("Account settings",controls.onAccount);
  shortcut("Contact support",controls.onSupport);
  const news=h("a","Changelog & releases","ch-nav-item ch-nav-shortcut");news.href="/changelog";nav.append(news);
  // The link is a convenience only: the admin API independently enforces RBAC.
  void request("/api/cedar-admin-access").then(data=>{
    if(dead||data.allowed!==true)return;
    const a=h("a","Administration","ch-nav-item ch-staff-link");a.href="/admin";nav.append(a);
  }).catch(()=>{ /* Ordinary users and unavailable services get no staff link. */ });
  async function load(view:View){
    if(!pages.some(x=>x[0]===view))view="overview";
    current=view;const seq=++serial;
    const p=pages.find(x=>x[0]===view)!;
    heading.textContent=p[1];subtitle.textContent=p[2].toUpperCase();
    document.title=p[1]+" | Cedar Chess";
    announce("");
    window.history.replaceState(null,"","/app?mode=hub&tab="+view);
    for(const b of root.querySelectorAll<HTMLButtonElement>("[data-view]")){
      const selected=b.dataset.view===view;
      b.classList.toggle("active",selected);
      b.setAttribute("aria-current",selected?"page":"false");
    }
    pane.replaceChildren(h("p","Loading "+p[1].toLowerCase()+"…","ch-loading"));
    try{
      const data=view==="help"?{}:await get(view==="training"||view==="notebook"?"progress":view);
      if(dead||seq!==serial)return;
      pane.replaceChildren();
      const views={
        overview,help,billing,progress,library,privacy,notifications,rewards,training,connections,notebook
      };
      views[view](hub,data);
      updateBell(seq);
    }catch(error){
      if(dead||seq!==serial)return;
      pane.replaceChildren();
      const retry=card(pane,"This page is temporarily unavailable",
        "Your saved chess game and other local information have not been erased.");
      retry.append(button("Retry",()=>{void load(current);},"gold"));
      announce(error instanceof Error?error.message:"Please try again.");
    }
  }
  root.querySelector<HTMLElement>("#ch-play")!.addEventListener("click",controls.onBack);
  root.querySelector<HTMLElement>("#ch-logout")!.addEventListener("click",controls.onLogout);
  root.querySelector<HTMLElement>("#ch-coach")!.addEventListener("click",()=>study());
  root.querySelector<HTMLElement>("#ch-refresh")!.addEventListener("click",()=>{void load(current);});
  void load(initial);
  return()=>{dead=true;serial++;document.body.classList.remove("cedar-hub-mode");};
}
