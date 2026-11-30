import { Chess } from 'chess.js';
import { randomUUID } from 'node:crypto';
import { requirePlayer,sendJson } from '../server/cedar/_auth.js';
import { coachDb } from '../server/cedar/_coachData.js';
import { engineEvidence } from '../server/cedar/_coachEngine.js';
export function batchPositions(pgn){
 if(typeof pgn!=='string'||pgn.length>200000)throw Error('PGN too large');const game=new Chess();game.loadPgn(pgn);const history=game.history({verbose:true});
 if(!history.length||history.length>400)throw Error('Review requires1–400 legal plies');
 const unique=[...new Map(history.map((m,i)=>[m.before,{fen:m.before,ply:i+1,played:m.san}])).values()];
 return {totalPlies:history.length,uniquePositions:unique.length,selected:Array.from({length:Math.min(12,unique.length)},(_,i)=>unique[Math.floor(i*unique.length/Math.min(12,unique.length))])};
}
export default async function handler(req,res){
 if(req.method!=='POST')return sendJson(res,405,{error:'POST required'});const user=await requirePlayer(req,res);if(!user)return;
 let plan,p;try{p=typeof req.body==='string'?JSON.parse(req.body):req.body;plan=batchPositions(p.pgn);}catch{return sendJson(res,400,{error:'Use a legal PGN of up to400 plies.'});}
 const db=coachDb();if(!db)return sendJson(res,503,{error:'Batch queue unavailable; use single-position local analysis.'});
 const key=/^[0-9a-f-]{36}$/i.test(p.requestKey||'')?p.requestKey:randomUUID();
 const {data:slot,error}=await db.rpc('coach_begin_batch',{p_user:user.id,p_key:key});
 if(error||!slot?.allowed)return sendJson(res,429,{error:'Batch queue or daily review limit reached.'});
 const abort=new AbortController();const timer=setTimeout(()=>abort.abort(),20000);const close=()=>{if(!res.writableEnded)abort.abort();};res.once?.('close',close);let success=false;
 res.statusCode=200;res.setHeader('Content-Type','application/x-ndjson');res.setHeader('Cache-Control','no-store');
 try{for(const row of plan.selected){if(abort.signal.aborted)break;const result=await engineEvidence(row.fen,{time_ms:500,depth:12,multipv:1},{signal:abort.signal});if(abort.signal.aborted)break;res.write(JSON.stringify({type:'position',...row,evidence:result.value,cache:result.cache})+'\n');}
  success=!abort.signal.aborted;
 }catch{success=false;}finally{clearTimeout(timer);res.off?.('close',close);const {error}=await db.rpc('coach_finish_batch',{p_user:user.id,p_key:key,p_success:success});if(error)success=false;}
 if(!res.destroyed)res.end(JSON.stringify({type:success?'done':'error',totalPlies:plan.totalPlies,uniquePositions:plan.uniquePositions,selected:plan.selected.length,completeGame:false,notice:'Bounded position sample; not full-game accuracy or a blunder score.'})+'\n');
}
