import { h,button,card,line,metrics,choice,date,val,download,type Hub,type Row } from "./hubCore";

export function privacy(hub:Hub,data:Row){
  const prefs=data.preferences||{};
  const section=card(hub.pane,"Consent & personalisation",
    "Learning memory is opt-in. These settings also control which optional notifications Cedar may create.");
  const options:Array<[string,string,string]>=[
    ["learnFromGames","Learn from my chess games",
      "Allow personal game patterns to inform later coaching when that feature is connected."],
    ["rememberCoaching","Remember coaching notes",
      "Allow persistent learning notes between study sessions."],
    ["paymentUpdates","Notify me about payments",
      "Show an account notice when a manual or provider transaction is reviewed."],
    ["supportUpdates","Notify me about support replies",
      "Show a notice when Cedar support responds."],
    ["trainingReminders","Enable training reminders",
      "This saves your preference; scheduled reminders are not active yet."]
  ];
  const inputs:Record<string,HTMLInputElement>={};
  for(const [key,name,description] of options){
    const label=h("label","","ch-toggle");
    const text=h("span");
    text.append(h("strong",name),h("small",description));
    const checkbox=h("input");checkbox.type="checkbox";checkbox.checked=Boolean(prefs[key]);
    checkbox.setAttribute("aria-label",name);
    inputs[key]=checkbox;
    label.append(text,checkbox);section.append(label);
  }
  section.append(button("Save my choices",()=>{
    const values:Row={};
    for(const [key] of options)values[key]=inputs[key].checked;
    void hub.mutate(()=>hub.post({action:"preferences",values}),"Your privacy preferences were saved.");
  },"gold"));
  const memories=card(hub.pane,"Coaching learning notes",
    "See what Cedar has recorded about your learning, remove an entry, or delete all notes.");
  if(!data.memories?.length)memories.append(h("p","No saved learning notes for this account.","ch-muted"));
  for(const m of data.memories||[]){
    const row=line(memories,val(m.topic),val(m.summary),val(m.category));
    row.append(button("Delete",()=>{
      if(!window.confirm("Delete this learning note?"))return;
      void hub.mutate(()=>hub.post({action:"privacy_delete_memory",id:m.id}),"Learning note deleted.");
    },"small outline"));
  }
  const note=h("textarea");note.maxLength=600;note.setAttribute("aria-label","Learning note to remember");note.placeholder="An optional learning observation; not an engine verdict";
  const memActions=h("div","","ch-actions");
  memActions.append(button("Save my learning note",()=>{
    if(!prefs.rememberCoaching){hub.announce("Enable and save Remember coaching notes first.");return;}
    void hub.mutate(()=>hub.post({action:"memory_create",category:"habit",topic:"My study observation",summary:note.value}),"Learning note saved.");
  },"outline"));
  memories.append(note,memActions);
  const dataCard=card(hub.pane,"Review and export your data",
    "You can download a bounded recent account snapshot. For a complete access request, contact Cedar support.");
  line(dataCard,"Cloud chats",val(data.conversations?.length||0)+" recent saved conversations");
  line(dataCard,"Archived Cedar games",val(data.archivedCedarGames||0)+" PGNs");
  line(dataCard,"Imported games",val(data.importedGames||0)+" PGNs");
  dataCard.append(button("Download recent data as JSON",()=>{
    hub.announce("Preparing your private data export…");
    void hub.get("export").then(payload=>{
      download("cedar-data-"+new Date().toISOString().slice(0,10)+".json",
        JSON.stringify(payload,null,2),"application/json");
      hub.announce("Recent account data exported. Some historical and provider data may not be included.");
    }).catch(error=>hub.announce(error instanceof Error?error.message:"Export failed."));
  },"gold"));
  const deletion=card(hub.pane,"Erase selected coaching data",
    "Removing data cannot be undone. These controls do not delete your login, legal transaction ledger or security records.");
  const selected=choice("Which data to delete?",[
    ["chats","Cloud study conversations & messages"],
    ["memories","Saved coaching memories"],
    ["imports","Imported games (PGNs)"],
    ["cedar_archives","Completed Cedar AI PGNs"],
    ["training_goals","Personal practice goals"],["connections","Saved public chess usernames"]
  ]);
  deletion.append(selected.label);
  deletion.append(button("Permanently delete selected data",()=>{
    const confirm=window.prompt("This action cannot be undone. Type DELETE to continue:")||"";
    if(confirm!=="DELETE"){hub.announce("Deletion cancelled.");return;}
    const scope=selected.select.value;
    void hub.mutate(async()=>{
      await hub.post({action:"privacy_clear",scope,confirm:"DELETE"});
      if(scope==="chats"){
        // Clear this browser's offline copy too; other devices must also clear local history.
        try{localStorage.removeItem("cedar-coach-history:v1:"+hub.userId);}catch{}
      }
    },"Selected data deleted. Other devices may still have an offline copy.");
  },"danger"));
  const account=card(hub.pane,"Account closure and data requests",
    "For full account deletion, payment-data correction or a complete personal-data export, open a support request. This page does not imply that a formal request was filed automatically.");
  const accActions=h("div","","ch-actions");
  accActions.append(button("Contact privacy support",hub.onSupport,"outline"),
    button("Change login email or password",hub.onAccount,"outline"));
  account.append(accActions);
}
export function notifications(hub:Hub,data:Row){
  const items=Array.isArray(data.notifications)?data.notifications:[];
  const unread=items.filter((x:Row)=>!x.read_at).length;
  metrics(hub.pane,[
    ["Unread notices",val(unread),"From Cedar's account service"],
    ["Recent notices",val(items.length),"Latest 75 available"]
  ]);
  const cardNode=card(hub.pane,"Account activity",
    "Real payment review decisions, staff responses, plan updates and other server-recorded events will appear here.");
  cardNode.append(button("Mark everything as read",()=>{
    void hub.mutate(()=>hub.post({action:"notifications_read_all"}),"All notifications marked as read.");
  },"outline"));
  if(!items.length)cardNode.append(h("p","You have no account notifications yet.","ch-muted"));
  for(const n of items){
    const note=h("article","","ch-notice"+(n.read_at?"":" unread"));
    note.append(h("small",val(n.kind)+" · "+date(n.created_at)),
      h("strong",val(n.title)),h("p",val(n.body)));
    const actions=h("div","","ch-actions");
    if(!n.read_at)actions.append(button("Mark read",()=>{
      void hub.mutate(()=>hub.post({action:"notification_read",id:n.id}));
    },"small"));
    if(n.link==="/?mode=support")actions.append(button("Open support",hub.onSupport,"small outline"));
    else if(n.link==="/?mode=hub&tab=billing")
      actions.append(button("View billing",()=>hub.show("billing"),"small outline"));
    note.append(actions);cardNode.append(note);
  }
}
export function rewards(hub:Hub,data:Row){
  const active=Array.isArray(data.bonuses)?data.bonuses:[];
  const total=active.reduce((n:number,g:Row)=>n+Number(g.credits_remaining||0),0);
  metrics(hub.pane,[
    ["Valid gift credits",val(total),"Unexpired bonuses"],
    ["Bonus grants",val(active.length),"Available for spending"],
    ["Rewarded ads","Not active","Approval still required"]
  ]);
  const bonuses=card(hub.pane,"Your legitimate credit rewards",
    "Owner-issued gifts are time-limited. Gifts spend before standard credits when a metered AI call is allowed.");
  if(!active.length)bonuses.append(h("p","No unexpired promotional credits have been issued.","ch-muted"));
  for(const g of active){
    line(bonuses,val(g.credits_remaining)+" credits remaining",
      val(g.credits_granted)+" originally granted · expires "+date(g.expires_at));
  }
  const ads=card(hub.pane,"Optional watch-to-earn ads",
    "This feature is planned, not live. It will require a compliant rewarded-ad provider and server verification before anybody can receive credits.");
  ads.append(h("div","Unavailable until an approved ad network is connected","ch-disabled"));
  ads.append(button("Explore existing credits",()=>hub.show("billing"),"outline"));
  const history=card(hub.pane,"Reward history","These events come from the real credit ledger.");
  if(!data.history?.length)history.append(h("p","No reward transactions yet.","ch-muted"));
  for(const item of data.history||[]){
    line(history,val(item.event_type).replaceAll("_"," "),date(item.created_at),
      (Number(item.delta)>0?"+":"")+val(item.delta)+" credits");
  }
}
