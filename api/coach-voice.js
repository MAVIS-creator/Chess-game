import { coachAvailability } from '../server/cedar/_coachAvailability.js';
import { createHash,randomUUID } from 'node:crypto';
import { requirePlayer,sendJson,allowRequest } from '../server/cedar/_auth.js';
import { coachDb,getCoachAccount } from '../server/cedar/_coachData.js';
import { beginOperation,settleOperation } from '../server/cedar/_coachCost.js';
import { privateCloudHeaders } from '../server/cedar/_googleIdentity.js';
import { voiceRoutes,voiceText } from '../server/cedar/_voiceRoute.js';
export default async function handler(req,res){
 if(req.method!=='POST')return sendJson(res,405,{error:'POST required.'});
 const user=await requirePlayer(req,res);if(!user)return;
 if(process.env.COACH_NEURAL_VOICE_ENABLED!=='1')return sendJson(res,503,{fallback:true,error:'Enhanced voice is inactive. Browser voice remains available.'});
 let p;try{p=typeof req.body==='string'?JSON.parse(req.body):req.body;}catch{return sendJson(res,400,{error:'Invalid voice turn.'});}
 const gpuAction=p?.action==='prepare_expressive'||p?.action==='expressive_status';
 if(!allowRequest(user.id,gpuAction?'gpu-status':'voice',gpuAction?12:4,60000))
  return sendJson(res,429,{error:'Please wait before another voice request.'});
 const preparing=p?.action==='prepare';
 if(!preparing&&!gpuAction&&(typeof p?.text!=='string'||!p.text.trim()||p.text.length>600))return sendJson(res,400,{error:'Voice text must be 1–600 characters.'});
 const db=coachDb();if(!db)return sendJson(res,503,{fallback:true,error:'Voice accounting unavailable.'});
 let account;
 try{account=await getCoachAccount(db,user.id);}catch{return sendJson(res,503,{fallback:true,error:'Voice entitlement unavailable.'});}
 if(gpuAction){
  const available=process.env.COACH_GPU_BROWSER_PREPARE_ENABLED==='1' &&
   ['master','ultra'].includes(account.tier) && account.neuralVoiceModes?.includes('expressive');
  const route=available&&voiceRoutes(process.env,{tier:account.tier,preference:'expressive'}).find(item=>item.mode==='expressive');
  if(!route)return sendJson(res,403,{state:'unavailable',fallback:true});
  try{
   const headers=await privateCloudHeaders(route.target,{oidcToken:req.headers?.['x-vercel-oidc-token']||process.env.VERCEL_OIDC_TOKEN});
   const getStatus=async()=>{
    const result=await fetch(route.target+'/health',{headers,signal:AbortSignal.timeout(4500),cache:'no-store'});
    return result.ok?result.json():null;
   };
   let status=await getStatus();
   if(status?.state==='stopped'&&status.model===route.model&&status.revision===route.revision&&
      status.last_started_at&&status.last_stopped_at){
    const {data:settlement,error}=await db.rpc('cedar_settle_gpu_boot',{
     p_started:status.last_started_at,p_stopped:status.last_stopped_at
    });
    if(error||settlement==='pending')return sendJson(res,503,{state:'unavailable',fallback:true});
   }
   if(p.action==='prepare_expressive'&&status?.state==='stopped'){
    if(status.model!==route.model||status.revision!==route.revision||!status.last_started_at||!status.last_stopped_at)
     return sendJson(res,503,{state:'unavailable',fallback:true});
    const {data:reserve,error}=await db.rpc('cedar_reserve_gpu_boot',{p_user:user.id,p_key:randomUUID()});
    if(error||reserve?.allowed!==true)return sendJson(res,503,{state:'unavailable',fallback:true});
    if(reserve.shared)status={model:route.model,revision:route.revision,state:'starting_vm'};
    else {
     const response=await fetch(route.target+'/prepare',{method:'POST',headers,signal:AbortSignal.timeout(12000)});
     status=response.ok?await response.json():null;
    }
   }
   if(status?.model!==route.model||status?.revision!==route.revision)
    return sendJson(res,503,{state:'unavailable',fallback:true});
   const state=['stopped','starting_vm','starting_container','loading_model','ready','busy','stopping'].includes(status.state)
    ?status.state:'unavailable';
   const retryable=state==='unavailable'&&status.vm_status==='RUNNING'&&
     ['network_timeout','network_error'].includes(status.reason);
   return sendJson(res,200,{state,ready:state==='ready'&&status.ready===true,retryable,fallback:state!=='ready'});
  }catch{return sendJson(res,503,{state:'unavailable',fallback:true});}
 }
 const preference=preparing?'natural':['auto','natural','expressive','browser'].includes(p?.preference)?p.preference:'auto';
 if(preparing&&process.env.COACH_VOICE_PREPARE_ENABLED!=='1')return sendJson(res,503,{fallback:true});
 // Availability from the server account is rate- and entitlement-gated.
 const modes=new Set(account.neuralVoiceModes||[]);
 const candidates=account.neuralVoiceReady?voiceRoutes(process.env,{tier:account.tier,preference,text:preparing?'':p.text}).filter(v=>modes.has(v.mode)):[];
 let voice,headers,target;
 // Only fall back to another paid backend before reserving/sending synthesis.
 for(const candidate of candidates){
  if(preparing&&candidate.mode!=='natural')continue;
  try{
   const candidateTarget=new URL(candidate.target).origin;
   const candidateHeaders=await privateCloudHeaders(candidateTarget,{oidcToken:req.headers?.['x-vercel-oidc-token']||process.env.VERCEL_OIDC_TOKEN});
   if(candidate.mode==='expressive'){
    const response=await fetch(candidateTarget+'/health',{headers:candidateHeaders,signal:AbortSignal.timeout(4500),cache:'no-store'});
    const health=response.ok?await response.json():null;
    if(health?.state!=='ready'||health.ready!==true||health.model!==candidate.model||health.revision!==candidate.revision)continue;
   }
   target=candidateTarget;headers=candidateHeaders;voice=candidate;break;
  }
  catch{/* No inference was sent. Try the next configured route. */}
 }
 if(!voice)return sendJson(res,503,{fallback:true,error:'Enhanced voice is unavailable for this account.'});
 const synthesisText=preparing?'':voiceText(p.text,voice.mode);
 if(!preparing&&!synthesisText)return sendJson(res,400,{error:'Voice text must contain a reply.'});
 const key=/^[0-9a-f-]{36}$/i.test(p.requestKey||'')?p.requestKey:randomUUID();let operation;
 const secondsBound=preparing?45:120;
 try{operation=await beginOperation(db,user.id,key,voice.key,preparing?'voice_prepare':'voice',{seconds:secondsBound});}catch(error){return sendJson(res,429,{fallback:true,error:'Voice could not start this turn.',code:coachAvailability(error)});}
 if(preparing){
  const start=performance.now();
  let outcome='uncertain';
  let elapsed=null;
  const controller=new AbortController();
  const close=()=>controller.abort();
  const timer=setTimeout(close,secondsBound*1000);
  res.once?.('close',close);
  try{
   const response=await fetch(target+'/health',{headers,signal:controller.signal,cache:'no-store'});
   const status=response.ok?await response.json():null;
   if(status?.ready===true&&status.model===voice.model&&status.revision===voice.revision){
    elapsed=(performance.now()-start)/1000;
    if(elapsed<=secondsBound)outcome='success';
   }
  }catch{ /* An attempted Cloud Run request can accrue cost. */ }
  finally{clearTimeout(timer);res.off?.('close',close);}
  try{await settleOperation(db,operation.operation_id,{outcome,inputTokens:0,outputTokens:0,seconds:elapsed,audioSeconds:0});}
  catch{outcome='uncertain';}
  if(!res.destroyed)return sendJson(res,outcome==='success'?200:503,{ready:outcome==='success',fallback:outcome!=='success'});
  return;
 }
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),125000);let sent=false,success=false,runtime=null,audio=0,bytes=0,retryNatural=false;
 const close=()=>{if(!res.writableEnded)controller.abort();};res.once?.('close',close);
 const upstreamStarted=performance.now();
 try{
  sent=true;
  const response=await fetch(target+'/synthesize',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({text:synthesisText,request_id:operation.operation_id,text_sha256:createHash('sha256').update(synthesisText).digest('hex')}),signal:controller.signal});
  if(!response.ok){
   const failure=voice.mode==='expressive'&&(response.status===429||response.status===503)
     ?await response.json().catch(()=>null):null;
   // A busy worker refuses before inference. A proxy readiness rejection
   // contains a state and also occurs before forwarding the request.
   if(failure?.fallback===true&&(response.status===429||typeof failure.state==='string')){
    sent=false;retryNatural=true;
   }
   throw Error('Voice synthesis unavailable');
  }
  res.statusCode=200;res.setHeader('Content-Type','application/x-ndjson');res.setHeader('Cache-Control','no-store');res.setHeader('X-Cedar-Voice-Mode',voice.mode);
  const reader=response.body.getReader();let pending='';const decoder=new TextDecoder();
  try{while(true){const {value,done}=await reader.read();if(done)break;bytes+=value.length;if(bytes>5000000)throw Error('Audio response exceeds limit');pending+=decoder.decode(value,{stream:true});
   let end;while((end=pending.indexOf('\n'))>=0){const raw=pending.slice(0,end);pending=pending.slice(end+1);if(!raw)continue;const row=JSON.parse(raw);
    if(row.type==='audio'){
     if(success)throw Error('Audio after completion');
     if(row.request_id!==operation.operation_id||row.model!==voice.model||row.revision!==voice.revision||!Number.isFinite(row.seconds)||row.seconds<=0||audio+row.seconds>120||typeof row.wav!=='string'||!/^UklGR/.test(row.wav))throw Error('Untrusted audio contract');
     if(audio===0)row.gatewayFirstAudioMs=Math.round(performance.now()-upstreamStarted);
     audio+=row.seconds;res.write(JSON.stringify(row)+'\n');
    }else if(row.type==='done'){if(row.request_id!==operation.operation_id||Math.abs(row.audio_seconds-audio)>0.001||!Number.isFinite(row.audio_seconds)||!Number.isFinite(row.runtime_seconds)||row.runtime_seconds<0||row.runtime_seconds>120||audio<=0)throw Error('Voice usage mismatch');runtime=row.runtime_seconds;success=true;}
    else throw Error('Voice service failed');
   }}
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  if(!success||pending.trim())throw Error('Incomplete voice stream');
 }catch{success=false;}finally{
  clearTimeout(timer);res.off?.('close',close);
  // Cloud Run charges for request wall time, including startup and streaming.
  // If the request exceeds its reservation, settlement keeps the full hold.
  const billableSeconds = voice.mode === 'natural' && runtime !== null
    ? Math.max(runtime,(performance.now()-upstreamStarted)/1000)
    : runtime;
  try{await settleOperation(db,operation.operation_id,{outcome:success?'success':sent?'uncertain':'not_sent',inputTokens:0,outputTokens:0,seconds:billableSeconds,audioSeconds:audio});}
  catch{success=false;retryNatural=false;}
 }
 if(res.headersSent){if(!res.destroyed)res.end(JSON.stringify({type:success?'done':'error',message:success?'Voice turn complete.':'Voice stopped; financial accounting retained conservatively.'})+'\n');}
 else return sendJson(res,503,{fallback:true,...(retryNatural?{fallbackMode:'natural'}:{}),error:'Enhanced voice unavailable; use browser voice.'});
}