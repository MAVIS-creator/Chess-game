// GCP-only future benchmark through the METERED Cedar gateway, not direct GPU.
// Never run until explicit stage approval, reference rights and budget policy.
import fs from 'node:fs/promises';import {performance} from 'node:perf_hooks';
if(!process.argv.includes('--approved-paid-staging')||!process.env.GOOGLE_CLOUD_PROJECT||!process.env.CEDAR_BENCHMARK_SESSION)throw Error('BLOCKED: approved GCP stage and private test-user session required');
const origin=new URL(process.env.CEDAR_BENCHMARK_ORIGIN||'');if(origin.protocol!=='https:'||origin.username||origin.password)throw Error('HTTPS Cedar gateway required');
const cases=['Well spotted! Before taking the rook, what is Black threatening?','That knight fork is a lovely idea. [chuckle] Check that the move is legal first.','You found the pattern! [laugh] Now inspect the opponent’s strongest response.'];
const measurements=[];
for(const text of cases){const started=performance.now();let first=null,seconds=0,chunks=0,complete=false;
 const response=await fetch(new URL('/api/coach-voice',origin),{method:'POST',headers:{Authorization:'Bearer '+process.env.CEDAR_BENCHMARK_SESSION,'Content-Type':'application/json'},body:JSON.stringify({text,requestKey:crypto.randomUUID()}),signal:AbortSignal.timeout(145000)});
 if(!response.ok)throw Error('Benchmark stopped at gateway status '+response.status+'; no retry');
 const reader=response.body.getReader();const decoder=new TextDecoder();let pending='';
 try{while(true){const {value,done}=await reader.read();if(done)break;pending+=decoder.decode(value,{stream:true});let end;while((end=pending.indexOf('\n'))>=0){const row=JSON.parse(pending.slice(0,end));pending=pending.slice(end+1);if(row.type==='audio'){first??=performance.now()-started;seconds+=row.seconds;chunks++;}else if(row.type==='done')complete=true;else throw Error('Benchmark stopped on voice failure; no retry');}}}finally{await reader.cancel().catch(()=>{});}
 if(!complete)throw Error('Incomplete voice turn; no retry');measurements.push({firstAudioMs:first,totalMs:performance.now()-started,audioSeconds:seconds,chunks});
}
const latencies=measurements.map(m=>m.firstAudioMs).sort((a,b)=>a-b);const report={model:'ResembleAI/chatterbox-turbo',measurements,p50FirstAudioMs:latencies[1],p95FirstAudioMs:latencies.at(-1),quality:'HUMAN_LISTENING_REQUIRED_NOT_AN_ACCURACY_SCORE',gpuCost:'Use server operation ledger and actual cloud billing; speech seconds are not GPU seconds.'};
await fs.writeFile(process.env.CEDAR_BENCHMARK_OUTPUT||'/tmp/cedar-voice-benchmark.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
