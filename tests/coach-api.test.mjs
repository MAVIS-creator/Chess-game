// Actual API handlers and supabase-js REST transport; providers/auth are fixtures.
import {test} from 'node:test';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';import {randomUUID,createHmac} from 'node:crypto';import {Chess} from 'chess.js';
import engine from '../api/engine.js';import coach from '../api/coach.js';import payments from '../api/coach-payments.js';import webhook from '../api/coach-bachs-webhook.js';import admin from '../api/coach-admin-payments.js';import {testDatabase} from '../scripts/cedar-db-fixture.mjs';
const a='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
async function invoke(handler,body,user='a',extra={}){const req={method:'POST',url:'/api/coach',headers:{host:'localhost',origin:'http://localhost',authorization:'Bearer '+user},body,...extra};const res=new EventEmitter();res.headers={};res.setHeader=(k,v)=>res.headers[k]=v;res.end=text=>{res.writableEnded=true;res.data=JSON.parse(text);};await handler(req,res);return res;}
test('API auth → Supabase quota/cost RPC → provider → settlement; payment ownership and sandbox fixtures',async()=>{
 const native=globalThis.fetch,old={...process.env};const db=await testDatabase();let fail=false,providerCalls=0;
 Object.assign(process.env,{VITE_SUPABASE_URL:'https://cedar-fixture.supabase.co',VITE_SUPABASE_PUBLISHABLE_KEY:'fixture-public',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',COACH_AI_ENABLED:'1',COACH_GROQ_FREE_ONLY_CONFIRMED:'1',COACH_GROQ_API_KEY:'fixture-not-credential',MCP_AUTH_TOKEN:'',COACH_PAYMENT_MODE:'direct',COACH_BACHS_CHECKOUT_ENABLED:'1',COACH_BACHS_WEBHOOK_ENABLED:'1',COACH_BACHS_LIVE_ENABLED:'0',BACHS_WEBHOOK_SECRET:'local-fixture-only',BACHS_ACCOUNT_ID:'acct_fixture'});
 await db.exec('alter table auth.users add column email_confirmed_at timestamptz');
 await db.query('insert into auth.users(id,email_confirmed_at) values($1,now()),($2,now())',[a,b]);
 for(const name of ['cedar_owner_ultra.sql','cedar_free_chat.sql'])await db.exec(readFileSync(new URL('../supabase/pending/'+name,import.meta.url),'utf8'));
 await db.exec("create table coach_payment_products(id text primary key,name text,purpose text,plan_id text,credits integer,duration_hours integer,amount_minor_units bigint,currency text,enabled boolean);insert into coach_payment_products values('fixture-pack','Fixture pack','credit_pack',null,3,0,2100,'NGN',true)");await db.exec("update coach_cost_policy set enabled=true;update coach_models set enabled=true where model_key='cedar-lite';update coach_provider_rates set enabled=true,valid_until=now()+interval '1 day' where model_key='cedar-lite'");
 globalThis.fetch=async(input,init={})=>{
  const url=new URL(String(input));const path=url.pathname;let result;
  if(url.hostname==='sandbox-api.bachs.io'){const payload=JSON.parse(init.body);assert.equal(payload.pricing.amount,'21.00');assert.equal(payload.metadata.cedar_user_id,a);return Response.json({checkout_id:'chk_newfixture',checkout_url:'https://checkout.bachs.io/c/Fixture123',status:'open'});}
  if(url.hostname==='api.groq.com'){const payload=JSON.parse(init.body);assert.equal(payload.model,'openai/gpt-oss-20b');assert.equal(payload.reasoning_effort,'low');providerCalls++;if(fail)throw Error('Fixture timeout');return Response.json({choices:[{message:{content:'A fork attacks two targets.'}}],usage:{prompt_tokens:800,completion_tokens:20}});}
  if(url.hostname!=='cedar-fixture.supabase.co')throw Error('Unexpected network '+url.hostname);
  const headers=new Headers(init.headers);
  if(path==='/auth/v1/user'){const who=headers.get('authorization');return who==='Bearer a'||who==='Bearer b'?Response.json({id:who.endsWith('a')?a:b}):Response.json({}, {status:401});}
  const name=path.split('/').at(-1);
  if(path.includes('/rpc/')){const args=JSON.parse(init.body||'{}');const keys=Object.keys(args);const r=await db.query('select '+name+'('+keys.map((k,i)=>k+'=> $'+(i+1)).join(',')+') as result',Object.values(args));result=r.rows[0].result;}
  else if(['cedar_account_restrictions','coach_suspensions','cedar_player_preferences'].includes(name)){result=[];}
  else if(name==='coach_admin_roles'){result=[];}
  else if(init.method==='POST'){
   const payload=JSON.parse(init.body);const row=(await db.query('insert into '+name+'('+Object.keys(payload).map(k=>'"'+k+'"').join(',')+') values('+Object.keys(payload).map((_,i)=>'$'+(i+1)).join(',')+') returning *',Object.values(payload))).rows[0];result=row;
  }
  else if(init.method==='PATCH'){
   const payload=JSON.parse(init.body);const entries=Object.entries(payload);const filters=[...url.searchParams].filter(([k,v])=>v.startsWith('eq.'));const sql='update '+name+' set '+entries.map(([k],i)=>'"'+k+'"=$'+(i+1)).join(',')+' where '+filters.map(([k],i)=>'"'+k+'"=$'+(entries.length+i+1)).join(' and ')+' returning *';result=(await db.query(sql,[...entries.map(([,v])=>v),...filters.map(([,v])=>v==='eq.true'?true:v==='eq.false'?false:v.slice(3))])).rows;
  }
  else{const filters=[...url.searchParams].filter(([k,v])=>v.startsWith('eq.'));const where=filters.map(([k],i)=>'"'+k+'"=$'+(i+1)).join(' and ');const query='select * from '+name+(where?' where '+where:'');result=(await db.query(query,filters.map(([,v])=>v==='eq.true'?true:v==='eq.false'?false:v.slice(3)))).rows;}
  return Response.json(result);
 };
 try{
  assert.equal((await invoke(engine,{})).statusCode,400,'missing FEN cannot silently analyze the initial position');
  process.env.COACH_AI_ENABLED='0';
  const lookup={action:'theory',question:'minority attack'};
  const theory=await invoke(coach,lookup);
  assert.equal(theory.statusCode,200);
  assert.equal(theory.data.provider,'cedar-theory');
  assert.ok(theory.data.sources.some(source=>source.attribution==='Cedar original coaching seed'));
  assert.equal(providerCalls,0);
  assert.equal((await invoke(coach,lookup,'invalid')).statusCode,401);
  process.env.COACH_AI_ENABLED='1';
  const turn={question:'Explain a fork',fen:new Chess().fen(),modelKey:'cedar-lite',requestKey:randomUUID()};
  const response=await invoke(coach,turn);assert.equal(response.statusCode,200);assert.equal(response.data.provider,'groq');assert.equal(response.data.engineVerified,false);assert.equal(response.data.creditsUsed,1);
  const paid=(await db.query('select reserved_microusd,charged_microusd from coach_cost_operations')).rows;assert.equal(paid.length,1);assert.equal(Number(paid[0].reserved_microusd),0);assert.equal(Number(paid[0].charged_microusd),0);
  process.env.COACH_GROQ_FREE_ONLY_CONFIRMED='0';assert.equal((await invoke(coach,{...turn,requestKey:randomUUID()},'b')).statusCode,503);assert.equal(providerCalls,1);process.env.COACH_GROQ_FREE_ONLY_CONFIRMED='1';
  const duplicate=await invoke(coach,turn);assert.equal(duplicate.statusCode,429);assert.equal(providerCalls,1);
  assert.equal((await invoke(coach,{...turn,requestKey:randomUUID(),modelKey:'cedar-master'})).statusCode,403);
  assert.equal((await invoke(coach,turn,'invalid')).statusCode,401);
  fail=true;assert.equal((await invoke(coach,{...turn,requestKey:randomUUID()})).statusCode,503);
  assert.equal(Number((await db.query('select available_credits from coach_wallets where user_id=$1',[a])).rows[0].available_credits),9);
  assert.equal((await db.query("select count(*) as count from coach_cost_operations where status='uncertain'")).rows[0].count,1);
  await db.query("insert into coach_payments(user_id,provider,provider_reference,amount_minor_units,purpose,product_id,credits_to_grant,provider_environment) values($1,'bachs','chk_apifixture',1900,'credit_pack','fixture',5,'sandbox')",[b]);
  const own=await invoke(payments,undefined,'a',{method:'GET'});assert.equal(own.data.payments.length,0,'user A cannot list B payments');
  assert.equal((await invoke(payments,undefined,'b',{method:'GET'})).data.payments.length,1);
  assert.equal((await invoke(admin,{},'a')).statusCode,403,'ordinary account cannot approve manual transfers');
  const body={id:'evt_apifixture',type:'collection.succeeded',organization_id:'acct_fixture',data:{checkout_id:'chk_apifixture',charge_id:'ch_apifixture',status:'SUCCEEDED',amount:'19.00',currency:'NGN'}};
  const raw=Buffer.from(JSON.stringify(body)),t=String(Math.floor(Date.now()/1000));const signature=createHmac('sha256',process.env.BACHS_WEBHOOK_SECRET).update(t+'.').update(raw).digest('hex');
  const headers={'x-bachs-timestamp':t,'x-bachs-signature':signature};
  assert.equal((await invoke(webhook,undefined,'a',{rawBody:raw,headers})).statusCode,200);
  const repeated=await invoke(webhook,undefined,'a',{rawBody:raw,headers});assert.equal(repeated.data.duplicate,true);
  assert.equal(Number((await db.query('select available_credits from coach_wallets where user_id=$1',[b])).rows[0].available_credits),5);
  assert.equal((await invoke(webhook,undefined,'a',{rawBody:Buffer.from('{}'),headers})).statusCode,400);
  process.env.BACHS_API_KEY='sk_sandbox_fixture_not_real';process.env.COACH_PUBLIC_ORIGIN='https://cedar-fixture.invalid';
  process.env.COACH_PAYMENT_MODE='request';
  assert.equal((await invoke(payments,{productId:'fixture-pack',method:'bachs'},'a')).statusCode,403);
  assert.equal((await invoke(payments,undefined,'a',{method:'GET'})).data.checkoutEnabled,false);
  process.env.COACH_PAYMENT_MODE='direct';
  const checkout=await invoke(payments,{productId:'fixture-pack',method:'bachs',userId:b},'a');
  assert.equal(checkout.statusCode,201,JSON.stringify(checkout.data));assert.equal(checkout.data.checkoutUrl,'https://checkout.bachs.io/c/Fixture123');
  const pending=(await db.query("select user_id,status,provider_environment from coach_payments where provider_reference='chk_newfixture'")).rows[0];
  assert.equal(pending.user_id,a);assert.equal(pending.status,'pending');assert.equal(pending.provider_environment,'sandbox');
  assert.equal(Number((await db.query('select available_credits from coach_wallets where user_id=$1',[a])).rows[0].available_credits),9,'browser checkout return cannot grant credits');
 }finally{globalThis.fetch=native;for(const k of Object.keys(process.env))if(!(k in old))delete process.env[k];Object.assign(process.env,old);await db.close();}
});
