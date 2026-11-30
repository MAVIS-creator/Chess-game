import { Chess } from 'chess.js';
import { allowRequest, requirePlayer, sendJson } from '../server/cedar/_auth.js';
import { engineEvidence } from '../server/cedar/_coachEngine.js';
const clamp=(n,min,max,fallback)=>Number.isFinite(Number(n))?Math.min(max,Math.max(min,Math.round(Number(n)))):fallback;
export default async function handler(req,res){
 if(req.method!=='POST'){res.setHeader('Allow','POST');return sendJson(res,405,{error:'POST required.'});}
 const user=await requirePlayer(req,res);if(!user)return;
 if(!allowRequest(user.id,'engine',90,60000))return sendJson(res,429,{error:'Too many engine requests.'});
 let p;try{p=typeof req.body==='string'?JSON.parse(req.body):req.body||{};if(typeof p.fen!=='string'||!p.fen.trim()||p.fen.length>120)throw Error();p.fen=p.fen.trim();new Chess(p.fen);}catch{return sendJson(res,400,{error:'A legal FEN is required.'});}
 const table=p.mode==='tablebase';const settings=table?{mode:'tablebase'}:{time_ms:clamp(p.timeMs,50,12000,1200),multipv:clamp(p.multiPv,1,5,3),depth:p.depth==null?null:clamp(p.depth,1,40,16)};
 try{const result=await engineEvidence(p.fen,settings);return sendJson(res,200,{...result.value,cache:result.cache,source:table?'gcp-syzygy':'gcp-stockfish19'});}
 catch{return sendJson(res,503,{error:'Remote engine unavailable.',available:false,exact:false,fallback:true});}
}
