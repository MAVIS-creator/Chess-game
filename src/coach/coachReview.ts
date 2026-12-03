import { Chess } from "chess.js";
import { StockfishEngine } from "../engine/stockfish";
import type { EngineCandidateMove } from "../engine/candidateMoves";

export type ReviewHeaders = Partial<Record<"White"|"Black"|"Event"|"Date"|"Termination"|"Result",string>>;
export type ReviewPoint = { ply:number; san:string; alternative:string; loss:number; mateLost:boolean };
export type GameReview = { points:ReviewPoint[]; examined:number; total:number; complete:boolean };
type Snapshot = { score:number; best:string|null; mate:number|null };

export function reviewHeaders(headers:Record<string,unknown>):ReviewHeaders {
  const out:ReviewHeaders={};
  for(const key of ["White","Black","Event","Date","Termination","Result"] as const){
    if(typeof headers[key]==="string")out[key]=(headers[key] as string).slice(0,160);
  }
  if(out.Result&&!["1-0","0-1","1/2-1/2","*"].includes(out.Result))delete out.Result;
  return out;
}
export function questionIntent(q:string,imported:boolean):"game"|"position"|"conversation" {
  if (/\b(?:review|analy[sz]\w*|explain)\b.*\b(?:whole|entire|full|completed|championship|game)\b|\b(?:game|match)\b.*\b(?:draw|blunder|mistake|turning point|missed win|why|won|lost)\b|\b(?:why|how)\b.*\b(?:draw|drawn)\b/i.test(q) ||
      (imported&&/\b(?:blunder|turning point|missed win|ended|drawn|draw|before)\b/i.test(q)))return "game";
  if (/\b(?:best|strongest|valuable|good|better|next)\s+move\b|\b(?:position|blunder|mistake|evaluation|variation|threat|sacrifice|candidate|continuation|hint|analy[sz]\w*|checkmate|endgame)\b|\b(?:what|where|which|how)\b.{0,70}\b(?:should|could|can|would)\b.{0,55}\b(?:do|play|move|take|attack|defend|win|capture)\b|\b(?:what|why)\b.{0,45}\b(?:you|i|we)\b.{0,35}\b(?:move|play|planning|played|missed|do now)\b/i.test(q))return "position";
  return "conversation";
}
export function legalMoveFromUci(fen:string,uci:string) {
  try{return new Chess(fen).move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});}catch{return null;}
}
function usable(candidate:EngineCandidateMove|undefined):candidate is EngineCandidateMove {
  return !!candidate&&candidate.depth>=8&&Number.isFinite(candidate.score);
}
/** Full browser-local pass, reusing each position's score for adjacent moves.
 * No per-move LLM requests. Every verdict is search-limited, not a proof. */
export async function reviewGame(initialFen:string,moves:string[],signal:AbortSignal,onProgress:(n:number,total:number)=>void):Promise<GameReview>{
  const game=new Chess(initialFen), positions=[game.fen()], sans:string[]=[];
  for(const san of moves.slice(0,400)){sans.push(game.move(san).san);positions.push(game.fen());}
  const worker=new StockfishEngine(),points:ReviewPoint[]=[];
  let previous:Snapshot|null=null,examined=0;
  const stop=()=>worker.dispose();signal.addEventListener("abort",stop,{once:true});
  try{
    const replay=new Chess(initialFen);
    for(let i=0;i<positions.length;i++){
      if(signal.aborted)break;
      if(i)replay.move(sans[i-1]);
      let current:Snapshot|null=null;
      if(replay.isCheckmate())current={score:-100000,best:null,mate:0};
      else if(replay.isDraw())current={score:0,best:null,mate:null};
      else try{
        const result=await worker.analyzeLocalPosition({fen:positions[i],depth:10,multiPv:1,moveTimeMs:180,timeoutMs:1800});
        const c=result.candidates.find(x=>x.move===result.bestMove);
        if(usable(c)&&legalMoveFromUci(positions[i],result.bestMove))current={score:c.score,best:result.bestMove,mate:c.mateIn};
      }catch{/* Failed positions remain unscored. */}
      if(signal.aborted)break;
      if(i&&previous&&current){
        examined++;
        const alternative=previous.best&&legalMoveFromUci(positions[i-1],previous.best);
        const mateLost=previous.mate!==null&&previous.score>0&&!(current.mate!==null&&current.score<0);
        const loss=previous.mate===null&&current.mate===null?Math.max(0,previous.score+current.score):0;
        if(alternative&&alternative.san!==sans[i-1]&&(mateLost||loss>=150))
          points.push({ply:i,san:sans[i-1],alternative:alternative.san,loss,mateLost});
      }
      previous=current;
      onProgress(Math.min(i,sans.length),sans.length);
    }
  }finally{signal.removeEventListener("abort",stop);worker.dispose();}
  return {points:points.sort((a,b)=>Number(b.mateLost)-Number(a.mateLost)||b.loss-a.loss).slice(0,6),examined,total:sans.length,complete:!signal.aborted&&examined===sans.length&&moves.length<=400};
}
export function reviewSummary(review:GameReview,result?:string):string {
  const prefix=result==="1/2-1/2"?"The PGN records a draw. ":result==="1-0"?"White won the recorded game. ":result==="0-1"?"Black won the recorded game. ":"";
  const coverage="I compared "+review.examined+" of "+review.total+" moves with Stockfish's quick local search.";
  if(!review.points.length)return prefix+coverage+" I didn't find a large verified evaluation drop in those comparisons. That doesn't prove a win was available.";
  const details=review.points.slice(0,3).map(p=> "Move "+Math.ceil(p.ply/2)+(p.ply%2?" (White)":" (Black)")+": "+p.san+"; Stockfish preferred "+p.alternative+(p.mateLost?" (a previously reported mating line disappeared)":" (about "+(p.loss/100).toFixed(1)+" pawns of evaluation lost)")+".").join(" ");
  return prefix+coverage+" "+details+" These are search-limited candidates, not proof of a forced win. Select a turning point to study why.";
}
