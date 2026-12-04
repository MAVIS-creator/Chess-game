import {Chess} from "chess.js";
import {reviewGame,type GameReview} from "./coachReview";
import {parseScoutingGames,splitStudyPgn,summarizeScouting,buildOpponentStyle,type ScoutingGame,type OpponentStyle} from "./scoutingModel";
type MountOptions={headers:()=>Promise<Record<string,string>>;open:(game:ScoutingGame,ply:number)=>void;practice:(fen:string)=>void; speak:(text:string)=>void;simulate:(style:OpponentStyle)=>void;busy:()=>boolean};
export function mountTournamentLab(root:HTMLElement,options:MountOptions){
 const panel=root.querySelector<HTMLElement>("#coach-tournament-lab")!;
 panel.innerHTML='<strong>♜ Cedar Tournament Lab</strong><p>Prepare before a match using public, completed games. Reports stay in this session and never enter your Chess DNA.</p><label>Opponent username or PGN player name<input id="coach-scout-name" maxlength="100" autocomplete="off" placeholder="Exact player name"></label><div class="coach-scout-actions"><label>Sample size<select id="coach-scout-limit"><option>8</option><option selected>25</option><option>50</option><option>100</option></select></label><button type="button" id="coach-scout-fetch">Find Lichess games</button><button type="button" id="coach-scout-clear">Clear report</button></div><label>Or paste completed PGNs you are authorized to use (up to 100 games)<textarea id="coach-scout-pgn" rows="4" placeholder="[White &quot;Player&quot;] ..."></textarea></label><button type="button" id="coach-scout-paste">Load PGN sample</button><p class="coach-service-explain">No private accounts, ongoing games, or live tournament assistance. Chess.com opponent bulk analysis is not enabled; use permitted PGNs instead.</p><div id="coach-scout-sample"></div><div class="coach-scout-actions"><button type="button" id="coach-scout-analyze" disabled>Analyze next 8 games</button><button type="button" id="coach-scout-cancel" hidden>Cancel</button></div><p id="coach-scout-status" role="status" aria-live="polite"></p><div id="coach-scout-results"></div>';
 const get=<T extends HTMLElement=HTMLElement>(id:string)=>panel.querySelector<T>("#"+id)!;
 let games:ScoutingGame[]=[],reviews=new Map<string,GameReview>(),controller:AbortController|null=null,revision=0,dead=false;
 const status=(t:string)=>get("coach-scout-status").textContent=t;
 const button=(text:string,fn:()=>void)=>{const b=document.createElement("button");b.type="button";b.textContent=text;b.onclick=fn;return b;};
 const line=(parent:HTMLElement,text:string,tag="p")=>{const p=document.createElement(tag);p.textContent=text;parent.append(p);return p;};
 const render=()=>{
  const pane=get("coach-scout-results");pane.replaceChildren();if(!games.length)return;
  const r=summarizeScouting(games,reviews);
  line(pane,r.games.length+" games · "+r.wins+" wins · "+r.draws+" draws · "+r.losses+" losses","h3");
  line(pane,"Sample only — not a rating or a prediction of tournament results.");
  for(const side of ["white","black"] as const){
   line(pane,"Observed opening sequences as "+side,"h4");
   for(const [name,count] of Object.entries(r.openings[side]).sort((a,b)=>b[1]-a[1]))line(pane,name+" · "+count+" game"+(count===1?"":"s"));
   if(!Object.keys(r.openings[side]).length)line(pane,"No games of this color.");
  }
  line(pane,"Stockfish coverage: "+r.examined+" / "+r.total+" opponent half-moves ("+r.reviewedGames+" games with evaluations).","h4");
  for(const [phase,p] of Object.entries(r.phases))line(pane,phase+": "+(p.moves?p.mistakes+" important mistakes, "+p.blunders+" major drops, "+p.moves+" evaluated moves":"not evaluated"));
  for(const side of ["white","black"] as const){const style=buildOpponentStyle(games,side);if(style.sample>=2)pane.append(button("Practice against observed "+side+" style ("+style.sample+" games)",()=>{if(options.busy()){status("Finish the current review first.");return;}options.simulate(style);}));}
  if(!r.examined)return;
  const repeated=Object.entries(r.phases).filter(([,p])=>p.moves>=12&&p.mistakes>=3).sort((a,b)=>b[1].mistakes/b[1].moves-a[1].mistakes/a[1].moves)[0];
  const advice=repeated?"The sample suggests practicing "+repeated[0]+" positions with the most frequently observed errors. This is a limited engine sample, not a permanent weakness.":"No repeated phase weakness established yet. Study specific evaluated positions below.";
  line(pane,advice);pane.append(button("Listen to preparation summary",()=>options.speak(advice+" "+r.examined+" moves were evaluated.")));
  line(pane,"Evidence from completed games","h4");
  for(const {game,point} of r.evidence){
   const card=document.createElement("article");card.className="coach-scout-evidence";
   line(card,game.white+" vs "+game.black+" · "+point.label,"strong");
   line(card,"Engine alternative: "+point.alternative+" · "+point.phase+". Search-based, not a guaranteed win.");
   card.append(button("Review this moment",()=>options.open(game,point.ply-1)));
   const position=new Chess(game.initialFen);for(const san of game.moves.slice(0,point.ply))position.move(san);
   const fen=position.fen();if(!position.isGameOver())card.append(button("Practice responding",()=>options.practice(fen)));
   pane.append(card);
  }
 };
 const finish=()=>{controller=null;get<HTMLButtonElement>("coach-scout-fetch").disabled=false;get<HTMLButtonElement>("coach-scout-paste").disabled=false;get<HTMLButtonElement>("coach-scout-analyze").disabled=!games.length;get("coach-scout-cancel").hidden=true;};
 const clear=()=>{revision++;controller?.abort();controller=null;games=[];reviews.clear();get("coach-scout-sample").replaceChildren();get("coach-scout-results").replaceChildren();status("");finish();};
 const load=(pgns:string[],name:string)=>{games=parseScoutingGames(pgns,name);reviews.clear();get("coach-scout-sample").replaceChildren();for(const g of games)line(get("coach-scout-sample"),g.white+" vs "+g.black+" · "+g.result);status(games.length?games.length+" unique completed games matched. Select Analyze sample for engine evaluation.":"No valid completed games with this exact player name.");render();finish();};
 get("coach-scout-clear").onclick=()=>{clear();get<HTMLInputElement>("coach-scout-name").value="";get<HTMLTextAreaElement>("coach-scout-pgn").value="";};
 get("coach-scout-paste").onclick=()=>{clear();try{load(splitStudyPgn(get<HTMLTextAreaElement>("coach-scout-pgn").value),get<HTMLInputElement>("coach-scout-name").value);}catch(e){status(e instanceof Error?e.message:"Invalid PGNs");}};
 get("coach-scout-fetch").onclick=async()=>{
  const name=get<HTMLInputElement>("coach-scout-name").value.trim();if(!/^[a-zA-Z0-9_-]{2,30}$/.test(name)){status("Enter a valid Lichess username.");return;}
  clear();const c=controller=new AbortController(),epoch=revision;const timer=window.setTimeout(()=>c.abort(),55000);
  get<HTMLButtonElement>("coach-scout-fetch").disabled=true;get<HTMLButtonElement>("coach-scout-paste").disabled=true;get("coach-scout-cancel").hidden=false;status("Finding completed public games…");
  try{const headers=await options.headers();const response=await fetch("/api/coach-games?platform=lichess&username="+encodeURIComponent(name)+"&limit="+get<HTMLSelectElement>("coach-scout-limit").value,{headers,signal:c.signal});if(!response.ok)throw Error("Public game lookup unavailable. Try authorized PGNs.");const result=await response.json();if(dead||epoch!==revision||c.signal.aborted)return;load((Array.isArray(result.games)?result.games:[]).map((g:{pgn:string})=>g.pgn),name);}
  catch{if(!dead&&epoch===revision)status(c.signal.aborted?"Lookup cancelled or timed out.":"Public game lookup unavailable. Try authorized PGNs.");}
  finally{window.clearTimeout(timer);if(!dead&&epoch===revision)finish();}
 };
 get("coach-scout-analyze").onclick=async()=>{
  if(controller||!games.length)return;if(options.busy()){status("Finish or pause the current coaching review first.");return;}
  const c=controller=new AbortController(),epoch=revision;get<HTMLButtonElement>("coach-scout-analyze").disabled=true;get<HTMLButtonElement>("coach-scout-fetch").disabled=true;get<HTMLButtonElement>("coach-scout-paste").disabled=true;get("coach-scout-cancel").hidden=false;
  try{
   let processed=0;for(let i=0;i<games.length&&processed<8;i++){const g=games[i];if(c.signal.aborted||dead||epoch!==revision)break;if(reviews.get(g.key)?.complete)continue;processed++;
    const result=await reviewGame(g.initialFen,g.moves,c.signal,(n,total)=>{if(!dead&&epoch===revision&&!c.signal.aborted)status("Game "+(i+1)+" / "+games.length+" · "+n+" / "+total+" plies");});
    if(dead||epoch!==revision)break;reviews.set(g.key,result);render();}
   if(!dead&&epoch===revision)status(c.signal.aborted?"Analysis stopped. Available findings are shown.":"Analysis batch finished. Select Analyze next 8 games to continue until the sample is covered.");
  }catch{if(!dead&&epoch===revision)status("Analysis could not finish. Available findings are retained.");}
  finally{if(!dead&&epoch===revision)finish();}
 };
 get("coach-scout-cancel").onclick=()=>controller?.abort();
 return {get busy(){return controller!==null;},cancel(){controller?.abort();},dispose(){dead=true;revision++;controller?.abort();games=[];reviews.clear();}};
}
