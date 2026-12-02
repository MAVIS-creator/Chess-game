import {h,button,card,line,field,choice,date,val,type Hub,type Row} from "./hubCore";
import {getApiAuthHeaders} from "../auth/apiSession";
import {saveImportedCoachGame} from "../coach/importedGames";
import {openings,exercises,openingFen,mateChoices} from "./trainingExercises";

export function training(hub:Hub,data:Row){
 const s=data.stats||{};
 const plan=card(hub.pane,"Your suggested study plan","A practical starting plan based on the available match sample, not a diagnosis of your chess ability.");
 const steps=Number(s.total||0)<5?["Learn opening principles","Practice a mate in one","Play and review a practice game"]:["Review a recent completed game","Practice a tactical exercise","Study an endgame position"];
 steps.forEach((step,i)=>line(plan,(i+1)+". "+step,"Suggested practice"));
 plan.append(button("Review my goals",()=>hub.show("progress"),"outline"));
 const opening=card(hub.pane,"Opening explorer","Four introductory lines. Continue each position on the Coach Arena board.");
 for(const item of openings){
  const row=line(opening,item.name,item.moves.join(" ")+" · "+item.idea);
  row.append(button("Explore position",()=>hub.studyPosition(openingFen(item.moves)),"small"));
 }
 const tactics=card(hub.pane,"Tactical exercise",exercises[0].instruction);
 const choices=mateChoices(exercises[0].fen);
 const select=choice("Choose a move",choices.map(m=>[m.san,m.san]));
 const feedback=h("p","Choose a legal move, then check your answer.");feedback.setAttribute("role","status");
 tactics.append(button("View on board",()=>hub.studyPosition(exercises[0].fen),"outline"),select.label,
 button("Check answer",()=>{feedback.textContent=choices.find(m=>m.san===select.select.value)?.mate?"Correct. That move is checkmate.":"Legal move, but not checkmate. Try another.";},"gold"),feedback);
 const endgames=card(hub.pane,"Endgame trainer","Open legal practice positions and use the coach or exploration board.");
 for(const item of exercises.slice(1)){const row=line(endgames,item.name,item.instruction);row.append(button("Practice",()=>hub.studyPosition(item.fen),"small"));}
}
export function notebook(hub:Hub,data:Row){
 const section=card(hub.pane,"Mistake notebook","Your own learning observations, not automatically classified engine mistakes. Saving notes requires coaching-memory consent.");
 const notes=(data.memories||[]) as Row[];
 if(!notes.length)section.append(h("p","No saved observations yet. Review a game and record something to improve.","ch-muted"));
 for(const note of notes){const row=line(section,val(note.topic),val(note.summary),val(note.category));row.append(button("Delete",()=>{if(window.confirm("Delete this learning note?"))void hub.mutate(()=>hub.post({action:"privacy_delete_memory",id:note.id}),"Note deleted.");},"small outline"));}
 const title=field("Mistake or lesson","text","","e.g. Missed a back-rank threat");title.input.maxLength=100;
 const category=choice("Topic",["opening","tactics","endgame","calculation","strategy","habit"].map(c=>[c,c]));
 const body=h("textarea");body.maxLength=600;body.setAttribute("aria-label","Learning observation");body.placeholder="What happened, and what will you do differently?";
 const noteActions=h("div","","ch-actions");
 noteActions.append(button("Save observation",()=>{void hub.mutate(()=>hub.post({action:"memory_create",topic:title.input.value,category:category.select.value,summary:body.value}),"Observation saved.");},"gold"),button("Memory consent settings",()=>hub.show("privacy"),"outline"),button("Review games",()=>hub.show("library"),"outline"));
 section.append(title.label,category.label,body,noteActions);
}
export function connections(hub:Hub,data:Row){
 const enabled=data.available===true;
 const intro=card(hub.pane,"External chess accounts","Save public usernames and manually import completed games. This is not verified account ownership or OAuth; no passwords or tokens are requested.");
 if(!enabled)intro.append(h("p",String(data.notice||"Persistent account associations are not available yet."),"ch-warning"));
 for(const [platform,name] of [["chesscom","Chess.com"],["lichess","Lichess"]] as const){
  const saved=(data.accounts||[]).find((a:Row)=>a.platform===platform);
  const panel=card(hub.pane,name,saved?"Public username association · unverified":"No saved username");
  const username=field("Public username","text",String(saved?.username||""));username.input.maxLength=30;username.input.autocomplete="off";
  const status=h("p",saved?.last_import_at?"Last import recorded: "+date(saved.last_import_at):"No import recorded.");status.setAttribute("role","status");
  const save=button("Save username",()=>void hub.mutate(()=>hub.post({action:"connection_save",platform,username:username.input.value.trim()}),"Public username saved."),"outline");save.disabled=!enabled;
  const remove=button("Disconnect",()=>{if(window.confirm("Remove the username association? Existing imported games are retained."))void hub.mutate(()=>hub.post({action:"connection_remove",platform}),"Association removed.");},"outline");remove.disabled=!enabled||!saved;
  const sync=button("Import recent completed games",()=>{void (async()=>{
   const value=username.input.value.trim();if(!/^[a-zA-Z0-9_-]{2,30}$/.test(value)){status.textContent="Enter a valid public username.";return;}
   sync.disabled=true;status.textContent="Fetching public completed games…";
   const ctrl=new AbortController();const timeout=window.setTimeout(()=>ctrl.abort(),15000);
   try{
    const headers=await getApiAuthHeaders();const response=await fetch("/api/coach-games?platform="+platform+"&username="+encodeURIComponent(value),{headers,signal:ctrl.signal,cache:"no-store"});
    if(!response.ok)throw Error("Import service unavailable. Please try again later.");
    const result=await response.json();const games=Array.isArray(result.games)?result.games.slice(0,8):[];
    let savedCount=0;
    for(const game of games){if(typeof game.pgn==="string"&&await saveImportedCoachGame({userId:hub.userId,source:platform,pgn:game.pgn,username:value}))savedCount++;}
    if(savedCount&&saved?.username===value&&enabled)await hub.post({action:"connection_imported",platform,username:value}).catch(()=>{});
    status.textContent=savedCount+" of "+games.length+" completed games accepted for saving (including previously saved games). Open Game Library to review.";
   }catch(error){status.textContent=error instanceof Error?error.message:"Import failed.";}
   finally{window.clearTimeout(timeout);sync.disabled=false;}
  })();},"gold");
  const connActions=h("div","","ch-actions");
  connActions.append(save,remove,sync);
  panel.append(username.label,connActions,status,button("Open game library",()=>hub.show("library"),"small outline"));
 }
}
