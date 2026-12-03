import {GoogleAuth} from "google-auth-library";
import {vercelAccessToken} from "./_googleIdentity.js";
// Server only. Keep legacy Vercel variable names compatible without copying
// secrets to the browser, logs, HTTP response, or a second environment variable.
// Registry-selected Coach models remain fixed by the SQL/rate allowlist.
const credential=(env,primary,legacy)=>[env[primary],env[legacy]].find(v=>typeof v==="string"&&v.trim())?.trim()||"";
export function coachProviderConfig(provider,env=process.env){
 if(provider==="groq")return {url:"https://api.groq.com/openai/v1/chat/completions",key:credential(env,"COACH_GROQ_API_KEY","VITE_GROQ_API_KEY")};
 if(provider==="openrouter")return {url:"https://openrouter.ai/api/v1/chat/completions",key:credential(env,"COACH_OPENROUTER_API_KEY","VITE_OPENROUTER_API_KEY")};
 // Gemini Coach runs on Vertex, not the legacy Gemini Developer API.
 // A project ID is configuration, not proof of ADC credentials or IAM access.
 if(provider==="gemini"){const project=env.CEDAR_VERTEX_PROJECT_ID||"";return /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project)?{project,transport:"vertex"}:null;}
 return null;
}
export function coachProviderConfigured(provider,env=process.env){
 const config=coachProviderConfig(provider,env);
 return Boolean(config&&(config.key||config.project));
}
export async function vertexRequest(project,model,{auth=null,oidcToken,fetcher=fetch}={}){
 if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project||"")||!/^gemini-[a-z0-9.-]{1,80}$/.test(model||""))throw Error("Invalid Vertex configuration");
 const url="https://aiplatform.googleapis.com/v1/projects/"+encodeURIComponent(project)+"/locations/global/publishers/google/models/"+encodeURIComponent(model)+":generateContent";
 let headers;
 if(!auth&&oidcToken&&process.env.CEDAR_VOICE_WIF_AUDIENCE){
  const token=await vercelAccessToken(oidcToken,fetcher);
  headers=new Headers({Authorization:"Bearer "+token});
 }else{
  const client=await (auth||new GoogleAuth({scopes:["https://www.googleapis.com/auth/cloud-platform"]})).getClient();
  headers=new Headers(await client.getRequestHeaders(url));
 }
 if(!/^Bearer\s+\S+$/i.test(headers.get("Authorization")||""))throw Error("Vertex identity unavailable");
 headers.set("Content-Type","application/json");
 return {url,headers};
}

// Account-level free Groq plan is not encoded in the API key or model name.
// Fail closed until the owner verifies the key's organization is on Free.
export function freeCoachProviderReady(provider,env=process.env){
 if(provider==="groq")return env.COACH_GROQ_FREE_ONLY_CONFIRMED==="1"&&coachProviderConfigured(provider,env);
 if(provider==="openrouter")return coachProviderConfigured(provider,env);
 return false;
}
// Only the server-verified reservation tier can raise reasoning effort.
export function coachReasoningEffort(requested,tier){
 const levels=["low","medium","high"];
 const cap=tier==="master"||tier==="ultra"?2:tier==="advanced"?1:0;
 const index=levels.indexOf(requested);
 return levels[Math.min(cap,Math.max(0,index))];
}
export function freeCoachBody(provider,model,system,context,maxTokens,reasoningEffort="low"){
 const allowed=provider==="groq"&&["openai/gpt-oss-20b","openai/gpt-oss-120b"].includes(model)||provider==="openrouter"&&model==="openrouter/free";
 if(!allowed)throw Error("Non-free chat route rejected");
 return {model,temperature:0.45,max_tokens:maxTokens,
  ...(provider==="openrouter"?{provider:{max_price:{prompt:0,completion:0}},usage:{include:true}}:{reasoning_effort:["low","medium","high"].includes(reasoningEffort)?reasoningEffort:"low"}),
  messages:[{role:"system",content:system},{role:"user",content:JSON.stringify(context)}]};
}
