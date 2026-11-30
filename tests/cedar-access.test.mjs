import {test} from "node:test";import assert from "node:assert/strict";
import access from "../server/cedar/cedar-access.js";
test("own-account access remains fail-closed without requiring an admin database key",async()=>{
 const env={...process.env},native=globalThis.fetch;
 try{
  process.env.VITE_SUPABASE_URL="https://fixture.invalid";process.env.VITE_SUPABASE_PUBLISHABLE_KEY="fixture-public";
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;delete process.env.SUPABASE_SECRET_KEY;
  const user="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";let restriction=null,broken=false;
  globalThis.fetch=async(input,init)=>{
   const url=new URL(String(input));assert.equal(url.origin,"https://fixture.invalid");
   assert.equal(new Headers(init.headers).get("Authorization"),"Bearer fixture-session");
   if(url.pathname==="/auth/v1/user")return Response.json({id:user});
   assert.equal(url.searchParams.get("user_id"),"eq."+user);
   if(url.pathname.endsWith("cedar_account_restrictions")){
    if(broken)return Response.json({}, {status:503});return Response.json(restriction?[restriction]:[]);
   }
   if(url.pathname.endsWith("coach_suspensions"))return Response.json([]);
   throw Error("Unexpected request");
  };
  const call=async()=>{const res={setHeader(){},end(body){this.data=JSON.parse(body);}};await access({method:"GET",url:"/api/cedar-access",headers:{authorization:"Bearer fixture-session"}},res);return res;};
  const good=await call();assert.equal(good.statusCode,200);assert.equal(good.data.siteRestricted,false);assert.equal(good.data.adminRole,null);
  restriction={scope:"site",reason:"fixture restriction",expires_at:null};
  assert.equal((await call()).data.siteRestricted,true);
  restriction=null;broken=true;assert.equal((await call()).statusCode,503);
 }finally{globalThis.fetch=native;for(const k of Object.keys(process.env))if(!(k in env))delete process.env[k];Object.assign(process.env,env);}
});
