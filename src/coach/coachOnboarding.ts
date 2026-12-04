/** Account-scoped device-local tour. Never changes the current game. */
const steps=[
 ["Welcome to Coach Arena","♞",".coach-hero","Cedar helps you become a stronger version of yourself. Ask a question, play a practice game or study at your own pace."],
 ["Your interactive board","♜","#coach-board","Tap a piece, then a legal destination. Analyze position explains the current board. Explore position lets you move both sides freely."],
 ["Practice with your coach","♟",".coach-match-setup","Choose your side and opponent difficulty, then start a coached game. Cedar plays the opposing pieces, watches your moves and may pause at mistakes so you can try again."],
 ["Talk to Cedar","✦","#coach-question","Ask questions in your own words. Cedar brings relevant master games and puzzles into its replies. Choose a supported reasoning effort for deeper questions."],
 ["Voice and Live Talk","◉","#coach-live-toggle","Start Live Talk and grant microphone permission to speak. Say wait or ask a new question while Cedar speaks when your browser supports interruption. End Live Talk to release the microphone. Cedar speaks new replies automatically. Use Listen on any message to replay it. Enhanced voices depend on your plan and connection."],
 ["Import PGN or FEN","⇧",'[data-open-import="pgn"]',"Upload a completed game PGN or paste notation. FEN opens a single position. Choose White or Black for guided replay, or select Manual review to study at your pace."],
 ["Import from Chess.com","↗",'[data-open-import="chesscom"]',"Tap Chess.com games, enter a public player username and select Find games. Pick a recently completed public match and confirm the side to study. No Chess.com password is needed."],
 ["Import from Lichess","↗",'[data-open-import="lichess"]',"Tap Lichess games, enter a public player username and select Find games. Choose a completed public match. If history is unavailable, export a PGN on Lichess and upload it here."],
 ["Replay and saved games","▤",".coach-playback","Step through moves using replay controls. Review full game identifies turning points. Tournament Lab analyzes a sample of public completed opponent games for preparation only. My Cedar Games and Previously imported games reopen studies; Saved chats restores conversations."],
 ["Make Cedar your own","◇","#coach-setup","Next, choose how you want to learn. If unsure, take the optional placement check or let Cedar learn from your practice as you play."]
] as const;
export function mountCoachTour(root:HTMLElement,playerId:string,onFinish:()=>void){
 const key="cedar:coach-arena-tour:v1:"+playerId;
 let completed=false;try{completed=localStorage.getItem(key)==="1";}catch{}
 let index=0,marked:Element|null=null,disposed=false;
 const dialog=document.createElement("dialog");dialog.className="coach-tour-dialog";dialog.id="coach-tour-dialog";dialog.setAttribute("aria-labelledby","coach-tour-title");
 dialog.innerHTML='<div class="coach-tour-header"><span>CEDAR · GETTING STARTED</span><button type="button" id="coach-tour-skip">Skip tour</button></div><progress id="coach-tour-progress" aria-label="Tour progress"></progress><div class="coach-tour-icon" aria-hidden="true"></div><small id="coach-tour-step"></small><h2 id="coach-tour-title"></h2><p id="coach-tour-description"></p><div class="coach-tour-actions"><button type="button" id="coach-tour-back">Back</button><button type="button" id="coach-tour-next">Next</button></div>';
 root.append(dialog);
 const get=<T extends HTMLElement=HTMLElement>(id:string)=>dialog.querySelector<T>("#"+id)!;
 const clear=()=>{marked?.classList.remove("coach-tour-highlight");marked=null;};
 const render=()=>{
  clear();const [title,icon,target,description]=steps[index];marked=root.querySelector(target);if(marked){marked.classList.add("coach-tour-highlight");if(index>0)marked.scrollIntoView({block:"center",behavior:"auto"});}
  get("coach-tour-step").textContent="Step "+(index+1)+" of "+steps.length;get("coach-tour-title").textContent=title;get("coach-tour-description").textContent=description;dialog.querySelector(".coach-tour-icon")!.textContent=icon;
  const progress=get<HTMLProgressElement>("coach-tour-progress");progress.max=steps.length;progress.value=index+1;
  get<HTMLButtonElement>("coach-tour-back").disabled=index===0;get("coach-tour-next").textContent=index===steps.length-1?"Personalize my coach":"Next";
 };
 const finish=()=>{if(disposed||!dialog.open)return;completed=true;try{localStorage.setItem(key,"1");}catch{}clear();dialog.close();onFinish();};
 get("coach-tour-next").onclick=()=>{if(index===steps.length-1)finish();else{index++;render();}};
 get("coach-tour-back").onclick=()=>{if(index>0){index--;render();}};
 get("coach-tour-skip").onclick=finish;dialog.addEventListener("cancel",e=>{e.preventDefault();finish();});
 return {get completed(){return completed;},get open(){return dialog.open;},start(){if(disposed||dialog.open)return;index=0;dialog.showModal();render();},dispose(){disposed=true;clear();if(dialog.open)dialog.close();dialog.remove();}};
}
