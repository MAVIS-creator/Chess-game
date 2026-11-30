import {test} from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {testDatabase} from '../scripts/cedar-db-fixture.mjs';
const a='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
test('atomic sandbox payment reconciliation: two users, replay, failure order and refund queue',async()=>{
 const db=await testDatabase();try{
 await db.query('insert into auth.users values($1),($2)',[a,b]);
 const pay=async(user,reference,credits=7)=>(await db.query("insert into coach_payments(user_id,provider,provider_reference,amount_minor_units,currency,purpose,product_id,credits_to_grant,provider_environment) values($1,'bachs',$2,1900,'NGN','credit_pack','fixture-pack',$3,'sandbox') returning id",[user,reference,credits])).rows[0].id;
 const p=await pay(a,'chk_fixture111');await pay(b,'chk_fixture222');
 const event=(id,hash,type='collection.succeeded',checkout='chk_fixture111',charge='ch_fixture111',amount=1900,currency='NGN',environment='sandbox')=>db.query('select coach_reconcile_bachs($1,$2,$3,$4,$5,$6,$7,$8) as result',[id,hash,type,checkout,charge,amount,currency,environment]);
 const [one,two]=await Promise.all([event('evt_fixture111','a'.repeat(64)),event('evt_fixture111','a'.repeat(64))]);assert.equal([one,two].filter(x=>x.rows[0].result.duplicate).length,1);
 assert.equal(Number((await db.query('select available_credits from coach_wallets where user_id=$1',[a])).rows[0].available_credits),7);
 assert.equal((await db.query('select * from coach_wallets where user_id=$1',[b])).rows.length,0,'other user not credited');
 await assert.rejects(event('evt_fixture111','b'.repeat(64),'collection.succeeded','chk_fixture222'),/identity conflict/);
 await assert.rejects(event('evt_fixture333','c'.repeat(64),'collection.succeeded','chk_fixture222','ch_fixture222',999),/mismatch/);
 assert.equal((await event('evt_fixture444','d'.repeat(64),'collection.succeeded','chk_fixture222','ch_fixture222',1900,'NGN','live')).rows[0].result.retry,true);
 await event('evt_failure111','e'.repeat(64),'collection.failed');
 assert.equal((await db.query('select status from coach_payments where id=$1',[p])).rows[0].status,'verified','late failure cannot downgrade fulfilled success');
 const refund=await event('evt_refund111','f'.repeat(64),'refund.paid',null,'ch_fixture111',null,null);assert.equal(refund.rows[0].result.needs_review,true);
 assert.equal(Number((await db.query('select available_credits from coach_wallets where user_id=$1',[a])).rows[0].available_credits),7,'partial refund never invents an automatic reversal');
 const invalid=await pay(b,'chk_noproduct',0);
 await assert.rejects(event('evt_invalid111','0'.repeat(64),'collection.succeeded','chk_noproduct','ch_noproduct'),/fulfilment failed/);
 assert.equal((await db.query('select status from coach_payments where id=$1',[invalid])).rows[0].status,'pending','fulfilment failure rolls event and state back');
 assert.equal((await db.query("select * from coach_bachs_events where event_id='evt_invalid111'")).rows.length,0);
 await db.exec('set role authenticated');await assert.rejects(db.query("select * from coach_bachs_events"),/permission denied/);await db.exec('reset role');
 }finally{await db.close();}
});
