import {voiceRoutes} from "./_voiceRoute.js";
import {coachProviderConfigured,freeCoachProviderReady} from "./_coachProviders.js";
export function adminReadiness(env,control){
 const ready=control?.policy?.enabled===true;
 const rates=Array.isArray(control?.rates)?control.rates:[];
 const verified=new Set(rates.filter(r=>r.enabled&&Date.parse(r.validUntil)>Date.now()).map(r=>r.model));
 const configured=new Set(voiceRoutes(env,{tier:"master",rates:verified}).map(r=>r.key));
 const voice=(key,flag,url)=>({key,enabled:env[flag]==="1",endpointConfigured:Boolean(env[url]),rateVerified:verified.has(key),routingReady:ready&&configured.has(key),runtimeStatus:"not_probed"});
 return {accountingReady:ready,verifiedRateCount:verified.size,aiEnabled:env.COACH_AI_ENABLED==="1",
 providers:["groq","gemini","openrouter"].map(provider=>({provider,credentialConfigured:coachProviderConfigured(provider,env),freeChatReady:freeCoachProviderReady(provider,env),transport:provider==="gemini"?"vertex":"openai-compatible"})),
 voiceEnabled:env.COACH_NEURAL_VOICE_ENABLED==="1",voicePolicy:env.COACH_NEURAL_VOICE_MODE||"natural",
 voices:[voice("cedar-kokoro","COACH_PRIVATE_CPU_ENABLED","COACH_KOKORO_VOICE_URL"),voice("cedar-chatterbox","COACH_PRIVATE_GPU_ENABLED","COACH_VOICE_URL")],
 stockfish:{endpointConfigured:Boolean(env.CHESS_MCP_URL),credentialConfigured:Boolean(env.MCP_AUTH_TOKEN),runtimeStatus:"not_probed"}};
}
