import { Chess } from "chess.js";
import { DIFFICULTY_CONFIG,type BotDifficulty } from "../ai/botPersonality";
import { selectCandidateByDifficulty } from "../ai/selectCandidateByDifficulty";
import type { EngineAnalysisResult } from "../engine/stockfish";
/** Apply the normal opponent's candidate policy to legal, bounded practice candidates. */
export function practiceMove(fen:string,result:EngineAnalysisResult,difficulty:BotDifficulty,random:()=>number=Math.random){
 const config=DIFFICULTY_CONFIG[difficulty];
 const best=result.candidates.find(c=>c.move===result.bestMove);
 const permitted=best?[best,...result.candidates.filter(c=>c.move!==best.move&&c.mateIn===null&&best.mateIn===null&&best.score-c.score>=0&&best.score-c.score<=config.maxEvalLossCp)].slice(0,config.maxCandidateCount):[];
 const selected=selectCandidateByDifficulty(difficulty,permitted,random);
 for(const uci of [selected?.move,result.bestMove,...result.candidates.map(c=>c.move)]){
  if(!uci||!(/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)))continue;
  try{return new Chess(fen).move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});}
  catch{/* Try another legal engine candidate. */}
 }
 return null;
}
