import { Chess } from 'chess.js';
import { EvidenceCache } from './_coachCache.js';
const engineCache=new EvidenceCache({ttlMs:3600000});
const tableCache=new EvidenceCache({ttlMs:30*86400000});
export function engineKey(fen,settings){return {fen:new Chess(fen).fen(),engine:process.env.STOCKFISH_BUILD_ID||'chatgpt-stockfish-00009-njl',source:process.env.CHESS_MCP_URL||'existing-stockfish19',...settings};}
export async function engineEvidence(fen,settings,{signal}={}) {
 const target=(process.env.CHESS_MCP_URL||'https://chatgpt-stockfish-567370443508.us-central1.run.app').replace(/\/$/,'');
 if(!process.env.MCP_AUTH_TOKEN)throw Error('Engine unavailable');
 const table=settings.mode==='tablebase';const cache=table?tableCache:engineCache;
 const identity=engineKey(fen,settings);
 return cache.get(cache.key(table?'syzygy-v1':'engine',identity),async()=>{
  const timeout=AbortSignal.timeout(Math.min(16000,(settings.time_ms||650)+3000));
  const response=await fetch(target+(table?'/api/tablebase':'/api/analyze'),{
   method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.MCP_AUTH_TOKEN},
   body:JSON.stringify({fen:identity.fen,...settings}),signal:signal?AbortSignal.any([signal,timeout]):timeout});
  if(!response.ok)throw Error('Engine unavailable');return response.json();
 },r=>table?r.exact===true&&r.available===true:legalLine(identity.fen,r.best_move_uci));
}
export function legalLine(fen,uci){try{if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci))return false;return Boolean(new Chess(fen).move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]}));}catch{return false;}}
export const engineCacheMetrics=()=>({engine:{...engineCache.metrics},tablebase:{...tableCache.metrics}});

export function legalPv(fen,pv){const game=new Chess(fen),out=[];for(const uci of pv||[]){if(!legalLine(game.fen(),uci))break;game.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});out.push(uci);if(out.length>=8)break;}return out;}
