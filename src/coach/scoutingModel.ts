import {Chess} from "chess.js";
import type {GameReview,ReviewPhase,ReviewPoint} from "./coachReview";
export type StudySide="white"|"black";
export type ScoutingGame={pgn:string;white:string;black:string;side:StudySide;result:string;initialFen:string;moves:string[];opening:string;key:string};
export type ScoutingReport={games:ScoutingGame[];wins:number;draws:number;losses:number;openings:Record<StudySide,Record<string,number>>;phases:Record<ReviewPhase,{moves:number;mistakes:number;blunders:number}>;examined:number;total:number;evidence:Array<{game:ScoutingGame;point:ReviewPoint}>;reviewedGames:number};
const completed=new Set(["1-0","0-1","1/2-1/2"]);
export function parseScoutingGames(input:string[],username:string):ScoutingGame[]{
 const target=username.trim().toLowerCase();if(!target||target.length>100)throw Error("Enter the player's exact public username or PGN player name.");
 const output:ScoutingGame[]=[],seen=new Set<string>();
 for(const pgn of input.slice(0,100)){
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
 if(text.length>1000000)throw Error("Paste up to 1 MB of completed PGNs.");
 return text.trim().split(/(?=^\[Event\s+")/m).map(s=>s.trim()).filter(Boolean).slice(0,100);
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

export type OpponentStyle={side:StudySide;sample:number;book:Map<string,Map<string,number>>;pieceCounts:Record<string,number>;captures:number;checks:number;choices:number};
const positionKey=(fen:string)=>fen.split(" ").slice(0,4).join(" ");
export function buildOpponentStyle(games:ScoutingGame[],side:StudySide):OpponentStyle{
 const style:OpponentStyle={side,sample:0,book:new Map(),pieceCounts:{p:0,n:0,b:0,r:0,q:0,k:0},captures:0,checks:0,choices:0};
 for(const g of games.filter(g=>g.side===side)){
  style.sample++;const game=new Chess(g.initialFen);
  for(let i=0;i<g.moves.length;i++){
   const fen=game.fen(),own=game.turn()===(side==="white"?"w":"b"),m=game.move(g.moves[i]);
   if(!own)continue;style.choices++;style.pieceCounts[m.piece]++;if(m.captured)style.captures++;if(game.isCheck())style.checks++;
   if(i<20){const key=positionKey(fen),row=style.book.get(key)||new Map<string,number>(),uci=m.from+m.to+(m.promotion||"");row.set(uci,(row.get(uci)||0)+1);style.book.set(key,row);}
  }
 }
 return style;
}
export function chooseStyleMove(fen:string,style:OpponentStyle,result:{bestMove:string;candidates:{move:string;score:number;mateIn:number|null;depth:number}[]}){
 const game=new Chess(fen);if(game.turn()!==(style.side==="white"?"w":"b"))return null;
 const best=result.candidates.find(c=>c.move===result.bestMove);
 if(!best||best.depth<8||!Number.isFinite(best.score))return null;
 const observed=style.book.get(positionKey(fen));
 const candidates=result.candidates.filter(c=>c.depth>=8&&Number.isFinite(c.score)&&(c.move===best.move||(c.mateIn===null&&best.mateIn===null&&best.score-c.score>=0&&best.score-c.score<=45)));
 const ranked=candidates.flatMap(c=>{try{
  const board=new Chess(fen),m=board.move({from:c.move.slice(0,2),to:c.move.slice(2,4),promotion:c.move[4]});
  const frequency=observed?.get(c.move)||0,weight=frequency*10+(style.pieceCounts[m.piece]||0)/Math.max(1,style.choices)+(m.captured?style.captures/Math.max(1,style.choices):0)+(board.isCheck()?style.checks/Math.max(1,style.choices):0)-(best.score-c.score)/100;
  return [{m,weight}];
 }catch{return [];}});
 return ranked.sort((a,b)=>b.weight-a.weight)[0]?.m||null;
}
