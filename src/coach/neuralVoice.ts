import { getApiAuthHeaders } from '../auth/apiSession';
export class NeuralVoiceError extends Error {
 constructor(readonly played: boolean, cause: unknown, readonly code?: string) {
  super('Enhanced voice unavailable', {cause});
 }
}

export async function prepareNeural(signal: AbortSignal): Promise<void> {
 const headers=await getApiAuthHeaders();
 const response=await fetch('/api/coach-voice',{method:'POST',headers,signal,
  body:JSON.stringify({action:'prepare',requestKey:crypto.randomUUID()})});
 if(!response.ok)throw Error('Voice preparation unavailable');
}

export async function prepareExpressive(signal: AbortSignal, onState: (state: string)=>void) {
 const headers=await getApiAuthHeaders();
 const request=async(action:string)=>{
  const response=await fetch('/api/coach-voice',{method:'POST',headers,signal,body:JSON.stringify({action})});
  if(!response.ok)throw Error('Enhanced preparation unavailable');
  return await response.json() as {state:string;ready:boolean;retryable?:boolean};
 };
 let status=await request('prepare_expressive');
 const started=performance.now();
 const deadline=started+7*60_000;
 while(!signal.aborted){
  onState(status.state);
  if(status.ready)return;
  if((['stopped','stopping'].includes(status.state)&&performance.now()>started+25_000)||
    (status.state==='unavailable'&&!status.retryable)||performance.now()>=deadline)
   throw Error('Enhanced preparation unavailable');
  await new Promise<void>(resolve=>window.setTimeout(resolve,6000));
  if(signal.aborted)return;
  status=await request('expressive_status');
 }
}

function measure(name: string, start: number) {
 try{
  performance.clearMeasures(name);
  performance.measure(name,{start,end:performance.now()});
 }catch{ /* Audio playback must work without User Timing support. */ }
}

// No cross-user audio cache or public audio URL. Playback is short WAV chunks.
async function speakNeuralChunk(text:string,callerSignal:AbortSignal,preference="auto",onPlayback?:(mode:string,firstAudioMs:number)=>void):Promise<void>{
 let played=false;
 let code: string | undefined;
 const deadline = new AbortController();
 const signal = AbortSignal.any([callerSignal, deadline.signal]);
 const firstAudioLimit = window.setTimeout(() => deadline.abort(), 18000);
 try {
 if(text.length>600)throw Error("Enhanced voice supports short replies; use browser voice for this response.");
 const headers=await getApiAuthHeaders();
 const sent=performance.now();
 const begin=(mode:string)=>fetch('/api/coach-voice',{method:'POST',headers,signal,
  body:JSON.stringify({text,preference:mode,requestKey:crypto.randomUUID()})});
 let response=await begin(preference);
 if(!response.ok){
  let problem=await response.json().catch(()=>null);
  // Only retry if the gateway verified that the expressive worker declined
  // before inference. No response body has been played at this point.
  if(preference!=="natural"&&problem?.fallbackMode==="natural"&&!signal.aborted){
   response=await begin("natural");
   problem=response.ok?null:await response.json().catch(()=>null);
  }
  if(!response.ok){
   if(typeof problem?.code==='string')code=problem.code;
   throw Error('Enhanced voice unavailable');
  }
 }
 if(!response.body)throw Error('Enhanced voice unavailable');
 const mode=response.headers.get('X-Cedar-Voice-Mode')||'natural';
 const reader=response.body.getReader();const decoder=new TextDecoder();let pending='',done=false;
 try{while(true){const part=await reader.read();if(part.done)break;pending+=decoder.decode(part.value,{stream:true});if(pending.length>5000000)throw Error('Voice response too large');
  let end;while((end=pending.indexOf('\n'))>=0){const row=JSON.parse(pending.slice(0,end));pending=pending.slice(end+1);
   if(row.type==='error')throw Error('Voice synthesis stopped');
   if(row.type==='done'){done=true;continue;}
   if(done||row.type!=='audio'||typeof row.wav!=='string')throw Error('Invalid voice chunk');
   if(!played)measure('cedar.voice.first-chunk',sent);
   if(!played&&Number.isFinite(row.gatewayFirstAudioMs)&&row.gatewayFirstAudioMs>=0&&row.gatewayFirstAudioMs<=performance.now()-sent){
     measure('cedar.voice.client-gateway-overhead',sent+row.gatewayFirstAudioMs);
   }
   const bytes=Uint8Array.from(atob(row.wav),(c)=>c.charCodeAt(0));
   const url=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));const audio=new Audio(url);
   try{await new Promise<void>((resolve,reject)=>{
     const stop=()=>{audio.pause();finish(new DOMException('Stopped','AbortError'));};
     const finish=(error?:Error)=>{signal.removeEventListener('abort',stop);audio.onended=null;audio.onerror=null;audio.onplaying=null;error?reject(error):resolve();};
     audio.onended=()=>finish();audio.onerror=()=>finish(Error('Audio playback failed'));
     audio.onplaying=()=>{if(!played){played=true;window.clearTimeout(firstAudioLimit);measure('cedar.voice.first-playback',sent);onPlayback?.(mode,performance.now()-sent);}};
     signal.addEventListener('abort',stop,{once:true});
     if(signal.aborted){signal.removeEventListener('abort',stop);stop();return;}
     void audio.play().catch(e=>finish(e));
    });}finally{audio.pause();URL.revokeObjectURL(url);}
  }}
  if(!done||pending.trim())throw Error('Incomplete voice turn');
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 }catch(error){throw new NeuralVoiceError(played,error,code);}
 finally{window.clearTimeout(firstAudioLimit);}
}

/** Long replies are played in order, with no repeated already-played segment. */
export async function speakNeural(text:string,signal:AbortSignal,preference="auto",onPlayback?:(mode:string,firstAudioMs:number)=>void):Promise<void>{
  const chunks:string[]=[];let remaining=text.trim();
  while(remaining.length>580){
    let cut=remaining.lastIndexOf(". ",580);
    if(cut<120)cut=remaining.lastIndexOf(" ",580);
    if(cut<1)cut=580;else cut++;
    chunks.push(remaining.slice(0,cut).trim());remaining=remaining.slice(cut).trim();
  }
  if(remaining)chunks.push(remaining);
  let played=false;const started=performance.now();
  for(const chunk of chunks){
    if(signal.aborted)throw new NeuralVoiceError(played,new DOMException("Stopped","AbortError"));
    try{await speakNeuralChunk(chunk,signal,preference,(mode)=>{if(!played)onPlayback?.(mode,performance.now()-started);played=true;});}
    catch(error){throw new NeuralVoiceError(played||(error instanceof NeuralVoiceError&&error.played),error,error instanceof NeuralVoiceError?error.code:undefined);}
  }
}
