import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {testDatabase} from '../scripts/cedar-db-fixture.mjs';
const call=async(db,fn,args)=>(await db.query('select '+fn+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as result',args)).rows[0].result;
const load=name=>readFileSync(new URL('../supabase/pending/'+name,import.meta.url),'utf8');
test('pending owner migration preserves role, daily grants, uncertain voice and spending gates',async()=>{
 const db=await testDatabase();try{
 const [owner,ordinary,unconfirmed]=Array.from({length:3},()=>randomUUID());
 await db.exec('alter table auth.users add column email_confirmed_at timestamptz');
 await db.query('insert into auth.users(id,email_confirmed_at) values($1,now()),($2,now()),($3,null)',[owner,ordinary,unconfirmed]);
 await db.exec("update coach_cost_policy set enabled=true; insert into coach_provider_rates values('cedar-lite','groq','openai/gpt-oss-20b',100000,500000,0,'https://fixture.invalid','TEST',now()+interval '1 day',true),('cedar-chatterbox','gcp','ResembleAI/chatterbox-turbo',0,0,300,'https://fixture.invalid','TEST',now()+interval '1 day',true)");
 const begin=(u,model='cedar-lite',kind='chat',seconds=0)=>call(db,'coach_begin_operation',[u,randomUUID(),model,kind,1000,240,seconds]);
 const finish=(op,outcome)=>call(db,'coach_finish_operation',[op.operation_id,outcome,0,0,0,0]);
 const first=await begin(owner);assert.equal(first.tier,'lite');await finish(first,'success');
 await db.exec(load('cedar_owner_ultra.sql'));
 await db.query("insert into coach_admin_roles(user_id,role) values($1,'owner'),($2,'owner')",[owner,unconfirmed]);
 assert.equal(await call(db,'coach_owner_ultra',[owner]),true);
 assert.equal(await call(db,'coach_owner_ultra',[ordinary]),false);
 assert.equal(await call(db,'coach_owner_ultra',[unconfirmed]),false);
 await db.exec('set role service_role');
 assert.equal(await call(db,'coach_owner_ultra',[owner]),true);
 assert.equal(await call(db,'coach_owner_ultra',[ordinary]),false);
 assert.equal(await call(db,'coach_owner_ultra',[unconfirmed]),false);
 await assert.rejects(db.query('select email_confirmed_at from auth.users'),/permission denied/);
 await db.exec('reset role');
 assert.equal((await begin(ordinary,'cedar-chatterbox','voice',120)).reason,'voice_upgrade_required');
 assert.equal((await begin(unconfirmed,'cedar-chatterbox','voice',120)).reason,'voice_upgrade_required');
 const promoted=await begin(owner);assert.equal(promoted.tier,'master');await finish(promoted,'success');
 assert.equal(Number((await db.query("select count(*) n from coach_credit_ledger where user_id=$1 and event_type='daily_grant'",[owner])).rows[0].n),1);
 await db.exec("update coach_plans set daily_voice_seconds=120 where id='master'");
 const voice=await begin(owner,'cedar-chatterbox','voice',120);assert.equal(voice.allowed,true);await finish(voice,'uncertain');
 assert.equal((await begin(owner,'cedar-chatterbox','voice',120)).reason,'voice_limit');
 await db.query('delete from coach_admin_roles where user_id=$1',[owner]);
 assert.equal(await call(db,'coach_owner_ultra',[owner]),false);
 assert.equal((await begin(owner,'cedar-chatterbox','voice',120)).reason,'voice_upgrade_required');
 const revoked=await begin(owner);assert.equal(revoked.tier,'lite');await finish(revoked,'success');
 assert.equal(Number((await db.query("select count(*) n from coach_credit_ledger where user_id=$1 and event_type='daily_grant'",[owner])).rows[0].n),1);
 assert.equal((await db.query("select enabled from coach_plans where id='master'")).rows[0].enabled,false);
 await db.exec('update coach_cost_policy set enabled=false');assert.equal((await begin(owner)).reason,'cost_policy_disabled');
 await db.exec('set role authenticated');await assert.rejects(call(db,'coach_owner_ultra',[owner]),/permission denied/);await db.exec('reset role');
 // Rehearse function-level rollback using the captured production definitions.
 await db.exec(readFileSync(new URL('../supabase/rollback/cedar_owner_ultra_pre_activation.sql',import.meta.url),'utf8'));
 assert.equal((await db.query("select to_regprocedure('public.coach_owner_ultra(uuid)') is null as removed")).rows[0].removed,true);
 assert.equal((await begin(owner)).reason,'cost_policy_disabled');
 assert.equal(Number((await db.query("select count(*) n from coach_credit_ledger where user_id=$1 and event_type='daily_grant'",[owner])).rows[0].n),1);
 }finally{await db.close();}
});
test('pending external accounts migration is service-only and cascades on account deletion',async()=>{
 const db=await testDatabase();try{
 await db.exec(load('cedar_external_accounts.sql'));
 const user=randomUUID();await db.query('insert into auth.users values($1)',[user]);
 await db.query("insert into cedar_external_accounts(user_id,platform,username) values($1,'lichess','example-user')",[user]);
 await assert.rejects(db.query("insert into cedar_external_accounts(user_id,platform,username) values($1,'invalid','example-user')",[user]));
 await db.exec('set role authenticated');await assert.rejects(db.query('select * from cedar_external_accounts'),/permission denied/);await db.exec('reset role');
 await db.query('delete from auth.users where id=$1',[user]);assert.equal((await db.query('select * from cedar_external_accounts')).rows.length,0);
 }finally{await db.close();}
});
