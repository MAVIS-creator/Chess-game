import {test} from "node:test";
import assert from "node:assert/strict";
import {coachProviderConfig,coachProviderConfigured,vertexRequest,freeCoachProviderReady,freeCoachBody,coachReasoningEffort} from "../server/cedar/_coachProviders.js";
import {permittedModel} from "../server/cedar/_coachCost.js";
test("existing server-side VITE credentials remain compatible, optional overrides win",()=>{
 const env={VITE_GROQ_API_KEY:"legacy-groq",VITE_OPENROUTER_API_KEY:"legacy-router",VITE_GEMINI_API_KEY:"legacy-gemini",VITE_GROQ_MODEL:"unmetered-model"};
 assert.equal(coachProviderConfig("groq",env).key,"legacy-groq");
 assert.equal(coachProviderConfig("openrouter",env).key,"legacy-router");
 assert.equal(coachProviderConfig("groq",{...env,COACH_GROQ_API_KEY:"dedicated"}).key,"dedicated");
 assert.equal(coachProviderConfig("groq",{...env,COACH_GROQ_API_KEY:" "}).key,"legacy-groq");
 assert.equal(coachProviderConfigured("gemini",env),false);
 assert.equal(coachProviderConfigured("gemini",{...env,CEDAR_VERTEX_PROJECT_ID:"cedar-fixture-project"}),true);
 assert.equal(coachProviderConfigured("unknown",env),false);
 assert.equal(permittedModel({enabled:true,model_key:"cedar-lite",provider:"groq",provider_model:env.VITE_GROQ_MODEL}),false);
});
test("Vertex uses fixed global Google endpoint and OAuth headers; never AI Studio key or arbitrary endpoint",async()=>{
 let asked="";
 const auth={getClient:async()=>({getRequestHeaders:async url=>{asked=url;return new Headers({Authorization:"Bearer fixture-token"});}})};
 const result=await vertexRequest("cedar-fixture-project","gemini-2.5-flash",{auth});
 assert.equal(result.url,"https://aiplatform.googleapis.com/v1/projects/cedar-fixture-project/locations/global/publishers/google/models/gemini-2.5-flash:generateContent");
 assert.equal(asked,result.url);assert.equal(result.headers.get("Authorization"),"Bearer fixture-token");assert.equal(result.headers.get("x-goog-api-key"),null);
 await assert.rejects(vertexRequest("https://wrong.example","gemini-2.5-flash",{auth}),/Invalid Vertex/);
 await assert.rejects(vertexRequest("cedar-fixture-project","gemini-2.5-flash",{auth:{getClient:async()=>({getRequestHeaders:async()=>new Headers()})}}),/Vertex identity unavailable/);
 const prevWif=process.env.CEDAR_VOICE_WIF_AUDIENCE;
 process.env.CEDAR_VOICE_WIF_AUDIENCE="//iam.googleapis.com/projects/123/locations/global/workloadIdentityPools/cedar/providers/vercel";
 try{
  const wifResult=await vertexRequest("cedar-fixture-project","gemini-3.5-flash-lite",{
   oidcToken:"a.b.c",
   fetcher:async()=>({ok:true,json:async()=>({access_token:"wif-access-token"})})
  });
  assert.equal(wifResult.url,"https://aiplatform.googleapis.com/v1/projects/cedar-fixture-project/locations/global/publishers/google/models/gemini-3.5-flash-lite:generateContent");
  assert.equal(wifResult.headers.get("Authorization"),"Bearer wif-access-token");
 }finally{
  if(prevWif===undefined)delete process.env.CEDAR_VOICE_WIF_AUDIENCE;else process.env.CEDAR_VOICE_WIF_AUDIENCE=prevWif;
 }
});

test("free-only routes require Groq account confirmation and reject all paid models",()=>{
 const env={VITE_GROQ_API_KEY:"fixture",VITE_OPENROUTER_API_KEY:"fixture",CEDAR_VERTEX_PROJECT_ID:"cedar-fixture-project"};
 assert.equal(freeCoachProviderReady("groq",env),false);
 assert.equal(freeCoachProviderReady("groq",{...env,COACH_GROQ_FREE_ONLY_CONFIRMED:"1"}),true);
 assert.equal(freeCoachProviderReady("openrouter",env),true);
 assert.equal(freeCoachProviderReady("gemini",env),false);
 assert.equal(permittedModel({enabled:true,model_key:"cedar-deep",provider:"groq",provider_model:"openai/gpt-oss-120b"}),true);
 assert.equal(permittedModel({enabled:true,model_key:"cedar-master",provider:"openrouter",provider_model:"openrouter/free"}),true);
 assert.equal(permittedModel({enabled:true,model_key:"cedar-master",provider:"openrouter",provider_model:"openai/gpt-4.1"}),false);
 assert.equal(permittedModel({enabled:true,model_key:"cedar-flash",provider:"gemini",provider_model:"gemini-2.5-flash"}),false);
 const body=freeCoachBody("openrouter","openrouter/free","sys",{},240);
 assert.deepEqual(body.provider.max_price,{prompt:0,completion:0});
 assert.equal(body.model,"openrouter/free");assert.equal(body.models,undefined);
 assert.throws(()=>freeCoachBody("openrouter","openrouter/auto","sys",{},240),/Non-free/);
 assert.throws(()=>freeCoachBody("openrouter","openai/gpt-4.1","sys",{},240),/Non-free/);
 assert.throws(()=>freeCoachBody("gemini","gemini-2.5-flash","sys",{},240),/Non-free/);
});

test("reasoning effort is clamped to the server-verified subscription and supported by GPT-OSS",()=>{
 assert.equal(coachReasoningEffort("high","lite"),"low");
 assert.equal(coachReasoningEffort("high","advanced"),"medium");
 assert.equal(coachReasoningEffort("high","master"),"high");
 assert.equal(coachReasoningEffort("medium","ultra"),"medium");
 assert.equal(coachReasoningEffort("high",undefined),"low");
 assert.equal(coachReasoningEffort("invalid","ultra"),"low");
 for(const model of ["openai/gpt-oss-20b","openai/gpt-oss-120b"]){
  for(const effort of ["low","medium","high"]){
   const body=freeCoachBody("groq",model,"sys",{},240,effort);
   assert.equal(body.model,model);assert.equal(body.reasoning_effort,effort);
   assert.equal(body.max_tokens,240);
  }
 }
 assert.equal(freeCoachBody("groq","openai/gpt-oss-20b","sys",{},240).reasoning_effort,"low");
 const router=freeCoachBody("openrouter","openrouter/free","sys",{},240,"high");
 assert.equal(router.reasoning_effort,undefined);
 assert.deepEqual(router.provider.max_price,{prompt:0,completion:0});
});
