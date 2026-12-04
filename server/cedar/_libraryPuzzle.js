import {createCipheriv,createDecipheriv,randomBytes} from "node:crypto";
import {Chess} from "chess.js";

const uci=/^[a-h][1-8][a-h][1-8][qrbn]?$/;
function puzzleKey(){
 const value=process.env.CEDAR_LIBRARY_PUZZLE_KEY;
 return /^[a-f0-9]{64}$/i.test(value||"")?Buffer.from(value,"hex"):null;
}
function encode(key,player,puzzle){
 const nonce=randomBytes(12);
 const cipher=createCipheriv("aes-256-gcm",key,nonce);
 cipher.setAAD(Buffer.from(player));
 const payload=Buffer.concat([cipher.update(JSON.stringify(puzzle)),cipher.final()]);
 return Buffer.concat([nonce,cipher.getAuthTag(),payload]).toString("base64url");
}
export function startPuzzle(player,fen,moves){
 const key=puzzleKey();
 if(!key||!player||typeof fen!=="string"||!Array.isArray(moves)||!moves.length||moves.length>32||!moves.every(x=>uci.test(x)))return;
 return encode(key,player,{fen,moves,expires:Date.now()+1800000});
}
export function playLibraryPuzzle(player,token,attempt){
 const key=puzzleKey();
 if(!key||typeof token!=="string"||token.length>1024||typeof attempt!=="string"||attempt.length>12)return null;
 let puzzle,board;
 try{
  const raw=Buffer.from(token,"base64url");
  const decipher=createDecipheriv("aes-256-gcm",key,raw.subarray(0,12));
  decipher.setAAD(Buffer.from(player));
  decipher.setAuthTag(raw.subarray(12,28));
  puzzle=JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)),decipher.final()]).toString());
  if(puzzle.expires<=Date.now()||!puzzle.moves.length)return null;
  board=new Chess(puzzle.fen);
 }catch{return null;}
 let move;
 try{move=board.move(attempt.trim());}catch{return {correct:false,fen:puzzle.fen};}
 const played=move.from+move.to+(move.promotion||"");
 if(played!==puzzle.moves[0])return {correct:false,fen:puzzle.fen};
 const reply=puzzle.moves[1];
 if(reply)board.move({from:reply.slice(0,2),to:reply.slice(2,4),promotion:reply[4]});
 const remaining=puzzle.moves.slice(2),fen=board.fen();
 return {correct:true,fen,done:!remaining.length,
  ...(remaining.length?{token:encode(key,player,{...puzzle,fen,moves:remaining})}:{})};
}
