import { Chess } from "chess.js";

export function coachingIntent(question, imported=false) {
  const q=String(question||"").toLowerCase();
  if (/\b(?:review|analy[sz]\w*|explain)\b.*\b(?:whole|entire|full|completed|championship|game)\b|\b(?:game|match)\b.*\b(?:draw|blunder|mistake|turning point|missed win|why|won|lost)\b|\b(?:why|how)\b.*\b(?:draw|drawn)\b/.test(q) ||
      (imported && /\b(?:blunder|turning point|missed win|ended|drawn|draw|before)\b/.test(q))) return "game";
  if (/\b(?:best|strongest|valuable|good|better|next)\s+move\b|\b(?:position|blunder|mistake|evaluation|variation|threat|sacrifice|candidate|continuation|hint|analy[sz]\w*|checkmate|endgame)\b|\b(?:what|where|which|how)\b.{0,70}\b(?:should|could|can|would)\b.{0,55}\b(?:do|play|move|take|attack|defend|win|capture)\b|\b(?:what|why)\b.{0,45}\b(?:you|i|we)\b.{0,35}\b(?:move|play|planning|played|missed|do now)\b/.test(q)) return "position";
  return "conversation";
}

export function gameContext(raw, currentFen) {
  if(!raw || typeof raw.initialFen!=="string" || raw.initialFen.length>120 ||
     !Array.isArray(raw.moves) || raw.moves.length>400 ||
     !Number.isInteger(raw.ply) || raw.ply<0 || raw.ply>raw.moves.length) return null;
  try {
    const board=new Chess(raw.initialFen), moves=[], positions=[board.fen()];
    for(const san of raw.moves){
      if(typeof san!=="string"||san.length>20)return null;
      moves.push(board.move(san,{strict:true}).san); positions.push(board.fen());
    }
    if(positions[raw.ply]!==currentFen)return null;
    const headers={};
    for(const key of ["White","Black","Event","Date","Termination","Result"]){
      const value=raw.headers?.[key];
      if(typeof value==="string"&&value.length<=160) headers[key]=value;
    }
    if(!["1-0","0-1","1/2-1/2","*"].includes(headers.Result))delete headers.Result;
    const finalRuleResult=board.isCheckmate()?(board.turn()==="w"?"0-1":"1-0"):board.isDraw()?"1/2-1/2":null;
    return {headers, moves, positions, ply:raw.ply, finalRuleResult, declaredResult:headers.Result||null,
      finalFen:board.fen(), resultConflict:Boolean(finalRuleResult&&headers.Result&&headers.Result!=="*"&&headers.Result!==finalRuleResult)};
  } catch {return null;}
}

export function conciseGameContext(game, intent) {
  if(!game)return null;
  return {headers:game.headers, declared_result:game.declaredResult, final_rule_result:game.finalRuleResult,
    result_conflict:game.resultConflict, current_ply:game.ply, total_plies:game.moves.length,
    final_fen:game.finalFen, moves:intent==="game"?game.moves:game.moves.slice(Math.max(0,game.ply-40),game.ply)};
}
