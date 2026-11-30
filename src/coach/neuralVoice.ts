import { getApiAuthHeaders } from '../auth/apiSession';
// No cross-user audio cache or public audio URL. Playback is short WAV chunks.
export async function speakNeural(text:string,signal:AbortSignal):Promise<void>{
 if(text.length>600)throw Error("Enhanced voice supports short replies; use browser voice for this response.");
 const headers=await getApiAuthHeaders();
 const response=await fetch('/api/coach-voice',{method:'POST',headers,signal,body:JSON.stringify({text,requestKey:crypto.randomUUID()})});
 if(!response.ok||!response.body)throw Error('Enhanced voice unavailable');
 const reader=response.body.getReader();const decoder=new TextDecoder();let pending='',done=false;
 try{while(true){const part=await reader.read();if(part.done)break;pending+=decoder.decode(part.value,{stream:true});if(pending.length>5000000)throw Error('Voice response too large');
  let end;while((end=pending.indexOf('\n'))>=0){const row=JSON.parse(pending.slice(0,end));pending=pending.slice(end+1);
   if(row.type==='error')throw Error('Voice synthesis stopped');
   if(row.type==='done'){done=true;continue;}
   if(row.type!=='audio'||typeof row.wav!=='string')throw Error('Invalid voice chunk');
   const bytes=Uint8Array.from(atob(row.wav),(c)=>c.charCodeAt(0));
   const url=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));const audio=new Audio(url);
   try{await new Promise<void>((resolve,reject)=>{
     const stop=()=>{audio.pause();reject(new DOMException('Stopped','AbortError'));};
     const finish=(error?:Error)=>{signal.removeEventListener('abort',stop);audio.onended=null;audio.onerror=null;error?reject(error):resolve();};
     audio.onended=()=>finish();audio.onerror=()=>finish(Error('Audio playback failed'));
     signal.addEventListener('abort',stop,{once:true});
     if(signal.aborted){signal.removeEventListener('abort',stop);stop();return;}
     void audio.play().catch(e=>finish(e));
    });}finally{audio.pause();URL.revokeObjectURL(url);}
  }}
  if(!done)throw Error('Incomplete voice turn');
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
