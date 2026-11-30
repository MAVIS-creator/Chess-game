import { createHash,randomUUID } from 'node:crypto';
import { requirePlayer,sendJson,allowRequest } from '../server/cedar/_auth.js';
import { coachDb } from '../server/cedar/_coachData.js';
import { beginOperation,settleOperation } from '../server/cedar/_coachCost.js';
import { privateCloudHeaders } from '../server/cedar/_googleIdentity.js';
export default async function handler(req,res){
 if(req.method!=='POST')return sendJson(res,405,{error:'POST required.'});
 const user=await requirePlayer(req,res);if(!user)return;
 if(process.env.COACH_NEURAL_VOICE_ENABLED!=='1'||process.env.COACH_PRIVATE_GPU_ENABLED!=='1')return sendJson(res,503,{fallback:true,error:'Enhanced voice is inactive. Browser voice remains available.'});
 if(!allowRequest(user.id,'voice',4,60000))return sendJson(res,429,{error:'Please wait before another voice turn.'});
 let p;try{p=typeof req.body==='string'?JSON.parse(req.body):req.body;}catch{return sendJson(res,400,{error:'Invalid voice turn.'});}
 if(typeof p?.text!=='string'||!p.text.trim()||p.text.length>600)return sendJson(res,400,{error:'Voice text must be 1–600 characters.'});
 const db=coachDb();if(!db)return sendJson(res,503,{fallback:true,error:'Voice accounting unavailable.'});
 let headers,target;try{target=new URL(process.env.COACH_VOICE_URL).origin;headers=await privateCloudHeaders(target);}catch{return sendJson(res,503,{fallback:true,error:'Private voice identity is unavailable.'});}
 const key=/^[0-9a-f-]{36}$/i.test(p.requestKey||'')?p.requestKey:randomUUID();let operation;
 try{operation=await beginOperation(db,user.id,key,'cedar-chatterbox','voice',{seconds:120});}catch{return sendJson(res,429,{fallback:true,error:'Voice entitlement, budget or concurrency limit.'});}
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),125000);let sent=false,success=false,runtime=null,audio=0,bytes=0;
 const close=()=>{if(!res.writableEnded)controller.abort();};res.once?.('close',close);
 try{
  sent=true;
  const response=await fetch(target+'/synthesize',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({text:p.text,request_id:operation.operation_id,text_sha256:createHash('sha256').update(p.text).digest('hex')}),signal:controller.signal});
  if(!response.ok)throw Error('Voice synthesis unavailable');
  res.statusCode=200;res.setHeader('Content-Type','application/x-ndjson');res.setHeader('Cache-Control','no-store');
  const reader=response.body.getReader();let pending='';const decoder=new TextDecoder();
  try{while(true){const {value,done}=await reader.read();if(done)break;bytes+=value.length;if(bytes>5000000)throw Error('Audio response exceeds limit');pending+=decoder.decode(value,{stream:true});
   let end;while((end=pending.indexOf('\n'))>=0){const raw=pending.slice(0,end);pending=pending.slice(end+1);if(!raw)continue;const row=JSON.parse(raw);
    if(row.type==='audio'){
     if(row.request_id!==operation.operation_id||row.model!=='ResembleAI/chatterbox-turbo'||row.revision!=='749d1c1a46eb10492095d68fbcf55691ccf137cd'||!Number.isFinite(row.seconds)||row.seconds<=0||audio+row.seconds>120||typeof row.wav!=='string'||!/^UklGR/.test(row.wav))throw Error('Untrusted audio contract');
     audio+=row.seconds;res.write(JSON.stringify(row)+'\n');
    }else if(row.type==='done'){if(row.request_id!==operation.operation_id||row.audio_seconds!==audio||!Number.isFinite(row.runtime_seconds)||row.runtime_seconds>120)throw Error('Voice usage mismatch');runtime=row.runtime_seconds;success=true;}
    else throw Error('Voice service failed');
   }}
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  if(!success||pending.trim())throw Error('Incomplete voice stream');
 }catch{success=false;}finally{
  clearTimeout(timer);res.off?.('close',close);
  try{await settleOperation(db,operation.operation_id,{outcome:success?'success':sent?'uncertain':'not_sent',inputTokens:0,outputTokens:0,seconds:runtime,audioSeconds:audio});}
  catch{success=false;}
 }
 if(res.headersSent){if(!res.destroyed)res.end(JSON.stringify({type:success?'done':'error',message:success?'Voice turn complete.':'Voice stopped; financial accounting retained conservatively.'})+'\n');}
 else return sendJson(res,503,{fallback:true,error:'Enhanced voice unavailable; use browser voice.'});
}
