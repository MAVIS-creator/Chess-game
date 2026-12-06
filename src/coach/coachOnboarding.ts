import {Chess} from "chess.js";
import {renderFlatPiece} from "../render/flatPieceArtwork";
import type {PieceRole} from "../game/types";
import {drawCoachArrow} from "./coachPresentation";
/** Guided, device-local tour. The demo board is independent of the actual game. */
const steps=[
 ["Welcome to Coach Arena","♞",".coach-hero","Cedar helps you become a stronger version of yourself. Ask a question, play a practice game or study at your own pace."],
 ["Your interactive board","♜","#coach-board","Drag a piece to a legal square, or tap the piece and then its destination. Try the sample opening below. Analyze position explains the current board. Explore position lets you move both sides freely."],
 ["Practice with your coach","♟",".coach-match-setup","Choose your side and opponent difficulty, then start a coached game. Cedar plays the opposing pieces, watches your moves and may pause at mistakes so you can try again."],
 ["Talk to Cedar","✦",".coach-latest","The latest reply appears above your board. Ask questions in your own words. Cedar brings relevant master games and puzzles into its replies. Choose a supported reasoning effort for deeper questions."],
 ["Voice and Live Talk","◉","#coach-live-toggle","Start Live Talk and grant microphone permission to speak. Say wait or ask a new question while Cedar speaks when your browser supports interruption. End Live Talk to release the microphone. Cedar speaks new replies automatically and displays captions with speech. Use Listen on any message to replay it. Enhanced voices depend on your plan and connection."],
 ["Import PGN or FEN","⇧",'[data-open-import="pgn"]',"Upload a completed game PGN or paste notation. FEN opens a single position. Choose White or Black for guided replay, or select Manual review to study at your pace."],
 ["Import from Chess.com","↗",'[data-open-import="chesscom"]',"Tap Chess.com games, enter a public player username and select Find games. Pick a recently completed public match and confirm the side to study. No Chess.com password is needed."],
 ["Import from Lichess","↗",'[data-open-import="lichess"]',"Tap Lichess games, enter a public player username and select Find games. Choose a completed public match. If history is unavailable, export a PGN on Lichess and upload it here."],
 ["Replay and saved games","▤",".coach-playback","Step through moves using replay controls. Review full game identifies turning points. Tournament Lab analyzes a sample of public completed opponent games for preparation only. My Cedar Games and Previously imported games reopen studies; Saved chats restores conversations."],
 ["Make Cedar your own","◇","#coach-setup","Next, choose how you want to learn. If unsure, take the optional placement check or let Cedar learn from your practice as you play."]
] as const;

const roles:Record<string,PieceRole>={p:"pawn",n:"knight",b:"bishop",r:"rook",q:"queen",k:"king"};
const demoMoves=["e4","e5","Nf3"];
const demoLabels=["White: move the pawn from e2 to e4.","Black: respond with e7 to e5.","White: develop the knight from g1 to f3.","Opening complete. The knight attacks the e5 pawn."];
export function mountCoachTour(root:HTMLElement,playerId:string,onFinish:()=>void,onStart?:()=>void){
 const key="cedar:coach-arena-tour:v1:"+playerId,voiceKey="cedar:tour-narration:v1";
 let completed=false,muted=false;try{completed=localStorage.getItem(key)==="1";muted=localStorage.getItem(voiceKey)==="off";}catch{}
 let index=0,marked:Element|null=null,disposed=false,utterance:SpeechSynthesisUtterance|null=null,epoch=0,demoPly=0,frame=0,priorFocus:HTMLElement|null=null;
 const dialog=document.createElement("dialog");dialog.className="coach-tour-dialog";dialog.id="coach-tour-dialog";dialog.setAttribute("aria-labelledby","coach-tour-title");dialog.setAttribute("aria-describedby","coach-tour-description");
 dialog.innerHTML='<div class="coach-tour-header"><span>CEDAR · GETTING STARTED</span><button type="button" id="coach-tour-skip">Skip tour</button></div><progress id="coach-tour-progress" aria-label="Tour progress"></progress><small id="coach-tour-step"></small><h2 id="coach-tour-title"></h2><p id="coach-tour-description"></p><div id="coach-tour-demo" hidden><div class="coach-tour-demo-board" aria-label="Independent sample chess position"></div><div><strong>Try an opening</strong><p id="coach-tour-demo-label"></p><button type="button" id="coach-tour-demo-next">Play sample move</button></div></div><div class="coach-tour-audio"><button type="button" id="coach-tour-listen">Play narration</button><button type="button" id="coach-tour-mute" aria-pressed="false">Mute</button><span id="coach-tour-audio-status" role="status"></span></div><div class="coach-tour-actions"><button type="button" id="coach-tour-back">Back</button><button type="button" id="coach-tour-next">Next</button></div>';
 root.append(dialog);
 const get=<T extends HTMLElement=HTMLElement>(id:string)=>dialog.querySelector<T>("#"+id)!;
 const clear=()=>{marked?.classList.remove("coach-tour-highlight");marked=null;};
 const stopVoice=()=>{epoch++;if(utterance){utterance.onend=null;utterance.onerror=null;utterance.onstart=null;utterance=null;window.speechSynthesis?.cancel();}get("coach-tour-listen").textContent="Play narration";};
 const narrate=(text:string)=>{
  stopVoice();if(muted||!dialog.open)return;
  if(!("speechSynthesis" in window)||!("SpeechSynthesisUtterance" in window)){get("coach-tour-audio-status").textContent="Narration unavailable · read the guide";return;}
  const u=new SpeechSynthesisUtterance(text),id=epoch;utterance=u;u.lang="en-US";u.rate=.95;
  const voices=window.speechSynthesis.getVoices();u.voice=voices.find(v=>/^en/i.test(v.lang)&&/Samantha|Jenny|Aria|Zira|Victoria|female/i.test(v.name))||voices.find(v=>/^en/i.test(v.lang))||null;
  get("coach-tour-listen").textContent="Stop narration";get("coach-tour-audio-status").textContent="Preparing narration…";
  const done=(failed:boolean)=>{if(epoch!==id)return;utterance=null;get("coach-tour-listen").textContent="Play narration";get("coach-tour-audio-status").textContent=failed?"Tap Play narration to retry":"Narration finished";};
  u.onstart=()=>{if(epoch===id)get("coach-tour-audio-status").textContent="Speaking…";};
  u.onend=()=>done(false);u.onerror=()=>done(true);
  try{window.speechSynthesis.speak(u);}catch{done(true);}
 };
 const renderDemo=()=>{
  const demo=get("coach-tour-demo");demo.hidden=index!==1;if(demo.hidden)return;
  const game=new Chess();for(const move of demoMoves.slice(0,demoPly))game.move(move);
  const grid=demo.querySelector<HTMLElement>(".coach-tour-demo-board")!;grid.replaceChildren();
  for(const [r,row] of game.board().entries())for(const [c,piece] of row.entries()){
   const cell=document.createElement("div");cell.className="coach-tour-demo-square "+((r+c)%2?"dark":"light");
   if(piece)cell.innerHTML=renderFlatPiece(piece.color==="w"?"white":"black",roles[piece.type]);grid.append(cell);
  }
  const last=game.history({verbose:true}).at(-1);
  if(last)drawCoachArrow(grid,last.from,last.to,false,"suggestion");
  else drawCoachArrow(grid,"e2","e4",false,"suggestion");
  get("coach-tour-demo-label").textContent=demoLabels[demoPly];get("coach-tour-demo-next").textContent=demoPly===demoMoves.length?"Reset example":"Play sample move";
 };
 const place=()=>{
  if(!dialog.open)return;
  const rect=marked?.getBoundingClientRect(),w=window.innerWidth,h=window.innerHeight;
  dialog.classList.toggle("coach-tour-wide",w>=900);
  const dw=dialog.offsetWidth,dh=dialog.offsetHeight,gap=12;
  let x=(w-dw)/2,y=h-dh-gap;
  if(rect){
   if(w>=900&&w-rect.right>=dw+gap*2){x=rect.right+gap;y=Math.min(Math.max(gap,rect.top),h-dh-gap);}
   else if(w>=900&&rect.left>=dw+gap*2){x=rect.left-dw-gap;y=Math.min(Math.max(gap,rect.top),h-dh-gap);}
   else if(rect.bottom+dh+gap*2<=h){y=rect.bottom+gap;}
   else if(rect.top>=dh+gap*2){y=rect.top-dh-gap;}
   else{y=rect.top+rect.height/2>h/2?gap:h-dh-gap;}
  }
  dialog.style.left=Math.max(gap,Math.min(w-dw-gap,x))+"px";dialog.style.top=Math.max(gap,Math.min(h-dh-gap,y))+"px";
 };
 const schedule=()=>{window.cancelAnimationFrame(frame);frame=window.requestAnimationFrame(place);};
 const render=()=>{
  clear();stopVoice();demoPly=0;const [title,,target,description]=steps[index];marked=root.querySelector(target);if(marked){marked.classList.add("coach-tour-highlight");marked.scrollIntoView({block:"center",behavior:"auto"});}
  get("coach-tour-step").textContent="Step "+(index+1)+" of "+steps.length;get("coach-tour-title").textContent=title;get("coach-tour-description").textContent=description;
  const progress=get<HTMLProgressElement>("coach-tour-progress");progress.max=steps.length;progress.value=index+1;
  get<HTMLButtonElement>("coach-tour-back").disabled=index===0;get("coach-tour-next").textContent=index===steps.length-1?"Personalize my coach":"Next";
  get("coach-tour-mute").setAttribute("aria-pressed",String(muted));get("coach-tour-mute").textContent=muted?"Unmute":"Mute";get("coach-tour-audio-status").textContent=muted?"Narration muted":"";
  renderDemo();place();schedule();narrate(description);
 };
 const lifecycle=new AbortController();
 const opts={signal:lifecycle.signal};
 window.addEventListener("resize",schedule,opts);window.addEventListener("scroll",schedule,{...opts,capture:true,passive:true});
 document.addEventListener("visibilitychange",()=>{if(document.hidden)stopVoice();},opts);
 // Keep the current match untouched while the guide is active. The real UI
 // stays visible and scrollable, while sample interactions happen in the guide.
 root.addEventListener("click",e=>{if(dialog.open&&!dialog.contains(e.target as Node)){e.preventDefault();e.stopImmediatePropagation();}}, {...opts,capture:true});
 const finish=()=>{if(disposed||!dialog.open)return;completed=true;try{localStorage.setItem(key,"1");}catch{}stopVoice();clear();dialog.close();priorFocus?.focus({preventScroll:true});onFinish();};
 get("coach-tour-next").onclick=()=>{if(index===steps.length-1)finish();else{index++;render();}};
 get("coach-tour-back").onclick=()=>{if(index>0){index--;render();}};
 get("coach-tour-skip").onclick=finish;
 get("coach-tour-listen").onclick=()=>{if(utterance){stopVoice();get("coach-tour-audio-status").textContent="Narration stopped";}else if(!muted)narrate(steps[index][3]);};
 get("coach-tour-mute").onclick=()=>{muted=!muted;try{localStorage.setItem(voiceKey,muted?"off":"on");}catch{}get("coach-tour-mute").setAttribute("aria-pressed",String(muted));get("coach-tour-mute").textContent=muted?"Unmute":"Mute";if(muted){stopVoice();get("coach-tour-audio-status").textContent="Narration muted";}else narrate(steps[index][3]);};
 get("coach-tour-demo-next").onclick=()=>{demoPly=demoPly===demoMoves.length?0:demoPly+1;renderDemo();narrate(demoLabels[demoPly]);schedule();};
 dialog.addEventListener("cancel",e=>{e.preventDefault();finish();});dialog.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();finish();}});
 return {get completed(){return completed;},get open(){return dialog.open;},start(){if(disposed||dialog.open)return;onStart?.();priorFocus=document.activeElement as HTMLElement|null;index=0;dialog.show();render();get("coach-tour-next").focus({preventScroll:true});},dispose(){disposed=true;stopVoice();clear();window.cancelAnimationFrame(frame);lifecycle.abort();if(dialog.open)dialog.close();dialog.remove();}};
}
