import { Chess } from "chess.js";
import { DIFFICULTY_CONFIG,type BotDifficulty } from "../ai/botPersonality";
import type { EngineAnalysisResult } from "../engine/stockfish";

/** Validate engine moves independently and reuse normal difficulty settings.
 * This is assisted practice, not the normal competitive-match decision layer. */
export function practiceMove(fen:string,result:EngineAnalysisResult,difficulty:BotDifficulty){
  const config=DIFFICULTY_CONFIG[difficulty];
  const best=result.candidates.find(c=>c.move===result.bestMove);
  const permitted=best&&!config.forceBestMove
    ? result.candidates.filter(c=>c.mateIn===null&&best.mateIn===null&&
       best.score-c.score>=0&&best.score-c.score<=config.maxEvalLossCp).slice(0,config.maxCandidateCount)
    : [];
  const selected=config.selectionBias==="weak"?permitted.at(-1):config.selectionBias==="balanced"?permitted[Math.min(1,permitted.length-1)]:undefined;
  for(const uci of [selected?.move,result.bestMove,...result.candidates.map(c=>c.move)]){
    if(!uci||!(/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)))continue;
    try{return new Chess(fen).move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});}
    catch{/* Try the next legal engine candidate. */}
  }
  return null;
}
