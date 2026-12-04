import {Chess} from "chess.js";
import {reviewGame,type GameReview,type ReviewPhase,type ReviewPoint} from "./coachReview";
export type StudySide="white"|"black";
export type ScoutingGame={pgn:string;white:string;black:string;side:StudySide;result:string;initialFen:string;moves:string[];opening:string;key:string};
export type ScoutingReport={games:ScoutingGame[];wins:number;draws:number;losses:number;openings:Record<StudySide,Record<string,number>>;phases:Record<ReviewPhase,{moves:number;mistakes:number;blunders:number}>;examined:number;total:number;evidence:Array<{game:ScoutingGame;point:ReviewPoint}>;reviewedGames:number};
const completed=new Set(["1-0","0-1","1/2-1/2"]);
export function parseScoutingGames(input:string[],username:string):ScoutingGame[]{
 const target=username.trim().toLowerCase();if(!target||target.length>100)throw Error("Enter the player's exact public username or PGN player name.");
 const output:ScoutingGame[]=[],seen=new Set<string>();
 for(const pgn of input.slice(0,8)){
  if(typeof pgn!=="string"||pgn.length>100000)continue;
  try{
   const chess=new Chess();chess.loadPgn(pgn);const h=chess.getHeaders();
   if(!completed.has(h.Result||"")||!/\s(?:1-0|0-1|1\/2-1\/2)\s*$/.test(pgn.trim())||/\b(?:in progress|playing now|live game)\b/i.test(h.Event||""))continue;
   const white=h.White||"",black=h.Black||"",w=white.trim().toLowerCase()===target,b=black.trim().toLowerCase()===target;
   if(w===b)continue;
   const side=w?"white":"black",moves=chess.history(),initialFen=h.FEN||new Chess().fen();
   if(!moves.length||moves.length>400)continue;
   const replay=new Chess(initialFen),canonical:string[]=[];
   for(const san of moves){const m=replay.move(san);canonical.push(m.from+m.to+(m.promotion||""));}
   const key=JSON.stringify([initialFen,canonical,h.Result,side]);
   if(seen.has(key))continue;seen.add(key);
   // Opening label is an observed prefix, not a guessed ECO classification.
   const opening=initialFen===new Chess().fen()?(moves.slice(0,4).join(" ")+(moves.length>4?" …":"")):"Custom starting position";
   output.push({pgn,white,black,side,result:h.Result,initialFen,moves,opening,key});
  }catch{}
 }
 return output;
}
export function splitStudyPgn(text:string):string[]{
 if(text.length>200000)throw Error("Paste up to 200 KB of completed PGNs.");
 return text.trim().split(/(?=^\[Event\s+")/m).map(s=>s.trim()).filter(Boolean).slice(0,8);
}
export function summarizeScouting(games:ScoutingGame[],reviews:Map<string,GameReview>):ScoutingReport{
 const report:ScoutingReport={games,wins:0,draws:0,losses:0,openings:{white:{},black:{}},phases:{opening:{moves:0,mistakes:0,blunders:0},middlegame:{moves:0,mistakes:0,blunders:0},endgame:{moves:0,mistakes:0,blunders:0}},examined:0,total:0,evidence:[],reviewedGames:0};
 for(const game of games){
  if(game.result==="1/2-1/2")report.draws++;else if(game.result===(game.side==="white"?"1-0":"0-1"))report.wins++;else report.losses++;
  const row=report.openings[game.side];row[game.opening]=(row[game.opening]||0)+1;
  const position=new Chess(game.initialFen);
  for(const san of game.moves){if(position.turn()===(game.side==="white"?"w":"b"))report.total++;position.move(san);}
  const review=reviews.get(game.key);if(!review)continue;
  if(review.evaluations.length)report.reviewedGames++;
  for(const e of review.evaluations){if(e.side!==game.side)continue;report.examined++;const p=report.phases[e.phase];p.moves++;if(e.mistake)p.mistakes++;if(e.blunder)p.blunders++;}
  for(const point of review.allPoints.filter(p=>p.side===game.side))report.evidence.push({game,point});
 }
 report.evidence.sort((a,b)=>b.point.loss-a.point.loss);
 report.evidence=report.evidence.slice(0,10);
 return report;
}
type MountOptions={headers:()=>Promise<Record<string,string>>;open:(game:ScoutingGame,ply:number)=>void;practice:(fen:string)=>void; speak:(text:string)=>void;busy:()=>boolean};
export function mountTournamentLab(root:HTMLElement,options:MountOptions){
 const panel=root.querySelector<HTMLElement>("#coach-tournament-lab")!;
 panel.innerHTML='<strong>♜ Cedar Tournament Lab</strong><p>Prepare before a match using public, completed games. Reports stay in this session and never enter your Chess DNA.</p><label>Opponent username or PGN player name<input id="coach-scout-name" maxlength="100" autocomplete="off" placeholder="Exact player name"></label><div class="coach-scout-actions"><button type="button" id="coach-scout-fetch">Find Lichess games</button><button type="button" id="coach-scout-clear">Clear report</button></div><label>Or paste completed PGNs you are authorized to use (up to 8 games)<textarea id="coach-scout-pgn" rows="4" placeholder="[White &quot;Player&quot;] ..."></textarea></label><button type="button" id="coach-scout-paste">Load PGN sample</button><p class="coach-service-explain">No private accounts, ongoing games, or live tournament assistance. Chess.com opponent bulk analysis is not enabled; use permitted PGNs instead.</p><div id="coach-scout-sample"></div><div class="coach-scout-actions"><button type="button" id="coach-scout-analyze" disabled>Analyze sample</button><button type="button" id="coach-scout-cancel" hidden>Cancel</button></div><p id="coach-scout-status" role="status" aria-live="polite"></p><div id="coach-scout-results"></div>';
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
  clear();const c=controller=new AbortController(),epoch=revision;const timer=window.setTimeout(()=>c.abort(),12000);
  get<HTMLButtonElement>("coach-scout-fetch").disabled=true;get<HTMLButtonElement>("coach-scout-paste").disabled=true;get("coach-scout-cancel").hidden=false;status("Finding completed public games…");
  try{const headers=await options.headers();const response=await fetch("/api/coach-games?platform=lichess&username="+encodeURIComponent(name),{headers,signal:c.signal});if(!response.ok)throw Error("Public game lookup unavailable. Try authorized PGNs.");const result=await response.json();if(dead||epoch!==revision||c.signal.aborted)return;load((Array.isArray(result.games)?result.games:[]).map((g:{pgn:string})=>g.pgn),name);}
  catch{if(!dead&&epoch===revision)status(c.signal.aborted?"Lookup cancelled or timed out.":"Public game lookup unavailable. Try authorized PGNs.");}
  finally{window.clearTimeout(timer);if(!dead&&epoch===revision)finish();}
 };
 get("coach-scout-analyze").onclick=async()=>{
  if(controller||!games.length)return;if(options.busy()){status("Finish or pause the current coaching review first.");return;}
  const c=controller=new AbortController(),epoch=revision;get<HTMLButtonElement>("coach-scout-analyze").disabled=true;get<HTMLButtonElement>("coach-scout-fetch").disabled=true;get<HTMLButtonElement>("coach-scout-paste").disabled=true;get("coach-scout-cancel").hidden=false;
  try{
   for(let i=0;i<games.length;i++){const g=games[i];if(c.signal.aborted||dead||epoch!==revision)break;if(reviews.get(g.key)?.complete)continue;
    const result=await reviewGame(g.initialFen,g.moves,c.signal,(n,total)=>{if(!dead&&epoch===revision&&!c.signal.aborted)status("Game "+(i+1)+" / "+games.length+" · "+n+" / "+total+" plies");});
    if(dead||epoch!==revision)break;reviews.set(g.key,result);render();}
   if(!dead&&epoch===revision)status(c.signal.aborted?"Analysis stopped. Available findings are shown.":"Sample analysis finished. See coverage and evidence below.");
  }catch{if(!dead&&epoch===revision)status("Analysis could not finish. Available findings are retained.");}
  finally{if(!dead&&epoch===revision)finish();}
 };
 get("coach-scout-cancel").onclick=()=>controller?.abort();
 return {get busy(){return controller!==null;},cancel(){controller?.abort();},dispose(){dead=true;revision++;controller?.abort();games=[];reviews.clear();}};
}
