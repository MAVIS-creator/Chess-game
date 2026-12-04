import {Chess} from "chess.js";
/** A model hint is not engine proof. Return only a single legal move for this exact position. */
export function extractCoachBoardAction(answer,fen){
 const text=String(answer||"");const markers=[...text.matchAll(/\[\[move:([^\]\n]*)\]\]/gi)];
 const clean=text.replace(/\[\[move:[^\]\n]*\]\]/gi,"").trim();
 let boardAction=null;
 if(markers.length===1&&/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(markers[0][1])){
   const uci=markers[0][1];
   try{const game=new Chess(fen);const move=game.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});if(move)boardAction={fen,uci};}catch{}
 }
 return {answer:clean,boardAction};
}
