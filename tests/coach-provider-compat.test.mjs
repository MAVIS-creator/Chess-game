import {test} from "node:test";
import assert from "node:assert/strict";
import {coachProviderConfig,coachProviderConfigured,vertexRequest} from "../server/cedar/_coachProviders.js";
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
});
