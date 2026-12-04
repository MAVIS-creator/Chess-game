import { Chess } from "chess.js";
import type { EngineAnalysisRequest, EngineAnalysisResult } from "../engine/stockfish";
function legalMoveFromUci(fen:string,uci:string){
 if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci))return null;
 try{return new Chess(fen).move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});}catch{return null;}
}
export type Search=(request:EngineAnalysisRequest)=>Promise<EngineAnalysisResult>;
export type LessonPosition={fen:string;score:number;mate:number|null;best:string|null;pv:string[];depth:number;second:number|null};
export type Lesson={kind:"mistake"|"blunder"|"missed-mate";played:string;alternative:string;fen:string;pv:string[];message:string};
export async function lessonSearch(fen:string,search:Search,multiPv=1):Promise<LessonPosition|null>{
 const game=new Chess(fen);
 if(game.isCheckmate())return {fen,score:-100000,mate:0,best:null,pv:[],depth:99,second:null};
 if(game.isDraw())return {fen,score:0,mate:null,best:null,pv:[],depth:99,second:null};
 try{
  const result=await search({fen,depth:13,multiPv,moveTimeMs:multiPv>1?600:350,timeoutMs:2500});
  const c=result.candidates.find(x=>x.move===result.bestMove);
  if(!c||c.depth<9||!Number.isFinite(c.score)||!legalMoveFromUci(fen,c.move))return null;
  const second=result.candidates.find(x=>x.move!==c.move&&x.depth>=9);
  return {fen,score:c.score,mate:c.mateIn,best:c.move,pv:c.pv,depth:c.depth,second:second?.score??null};
 }catch{return null;}
}
export function legalVariation(fen:string,pv:string[]){
 const game=new Chess(fen),positions=[game.fen()],moves:string[]=[];
 for(const uci of pv.slice(0,40)){
  if(game.isGameOver())break;
  const move=legalMoveFromUci(game.fen(),uci);if(!move)break;
  moves.push(game.move({from:move.from,to:move.to,promotion:move.promotion}).san);positions.push(game.fen());
 }
 return {positions,moves,checkmate:game.isCheckmate(),draw:game.isDraw(),winner:game.isCheckmate()?(game.turn()==="w"?"Black":"White"):null};
}
function plan(fen:string,uci:string){
 const move=legalMoveFromUci(fen,uci);if(!move)return "";
 const game=new Chess(fen);game.move(move.san);
 const pieces={p:"pawn",n:"knight",b:"bishop",r:"rook",q:"queen",k:"king"};
 return move.captured?"It captures the "+pieces[move.captured]+" on "+move.to+".":game.isCheck()?"It gives check and forces a response.":move.san.startsWith("O-O")?"Castling improves king safety and brings the rook into play.":move.piece==="p"&&["d4","e4","d5","e5"].includes(move.to)?"It occupies the center.":"Look at the squares the "+pieces[move.piece]+" would control from "+move.to+".";
}
export function compareLesson(before:LessonPosition|null,after:LessonPosition|null,played:string,threshold=120):Lesson|null{
 if(!before?.best||!after||before.depth<9||after.depth<9)return null;
 const alt=legalMoveFromUci(before.fen,before.best);
 if(!alt||alt.san===played)return null;
 try{const check=new Chess(before.fen);check.move(played);if(check.fen()!==after.fen)return null;}catch{return null;}
 const lostMate=before.mate!==null&&before.mate>0&&!(after.mate!==null&&after.score<0);
 const allowedMate=after.mate!==null&&after.mate>0&&!(before.mate!==null&&before.score<0);
 const loss=before.mate===null&&after.mate===null?Math.max(0,before.score+after.score):null;
 if(!lostMate&&!allowedMate&&(loss===null||loss<threshold))return null;
 const kind=lostMate?"missed-mate":allowedMate||(loss!==null&&loss>=250)?"blunder":"mistake";
 const punish=after.best?legalMoveFromUci(after.fen,after.best):null;
 const reason=lostMate?"The earlier search found a mating line that is no longer found.":allowedMate?"Stockfish now finds a mating attack for the opponent.":punish?.captured?"The opponent can capture on "+punish.to+" with "+punish.san+".":punish?"The opponent can respond with "+punish.san+".":"The resulting position is less favorable in this search.";
 return {kind,played,alternative:alt.san,fen:before.fen,pv:before.pv[0]===before.best?before.pv:[before.best],message:(kind==="blunder"?"Careful, this is a major mistake. ":kind==="missed-mate"?"Here is a missed mating opportunity. ":"Let’s look at this decision. ")+played+" gives up an opportunity. "+reason+" Consider "+alt.san+". "+plan(before.fen,before.best)+" Explore the suggested line, then compare it with the original. This is a search-based suggestion, not a guaranteed win."};
}
export function proactiveHint(position:LessonPosition|null):{text:string;uci:string}|null{
 if(!position?.best)return null;
 const game=new Chess(position.fen),move=legalMoveFromUci(position.fen,position.best);if(!move)return null;
 const mating=position.mate!==null&&position.mate>0&&position.mate<=5;
 const urgent=game.inCheck()||position.score<=-150||mating;
 const only=position.second!==null&&position.score-position.second>=160;
 if(!urgent&&!only)return null;
 return {uci:position.best,text:(game.inCheck()?"Your king is in check. First find a safe response. ":mating?"There may be a mating opportunity. Look at forcing moves. ":position.score<=-150?"This position needs careful defense. Check the opponent’s threats before moving. ":"This is an important choice: one move stands out in the search. ")+"Try looking at "+move.san+". "+plan(position.fen,position.best)+" Can you see why it might help?"};
}
