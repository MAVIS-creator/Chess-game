import test from "node:test";
import assert from "node:assert/strict";
import {giftMailPayload,sendQueuedGiftEmail} from "../server/cedar/_membership.js";

test("expiry notice is private, retry-safe after acceptance, and skips renewed access",async()=>{
  const expiry=Date.now()+1800000;
  const notification={
    id:"11111111-1111-4111-8111-111111111111",user_id:"player",kind:"plan",
    title:"Cedar membership expires soon",body:"Cedar Master expires on 2026-12-03 18:00 UTC. <fixture>",
    dedupe_key:"cedar_entitlement_expiry:22222222-2222-4222-8222-222222222222:"+expiry/1000+":upcoming"
  };
  const saved={...process.env};
  process.env.CEDAR_TRANSACTIONAL_EMAIL_ENABLED="1";
  process.env.CEDAR_BREVO_API_KEY="fixture";
  process.env.CEDAR_MAIL_FROM="cedar@example.invalid";
  let status="queued",renewal=false,sent=0,retries=0;
  const db={
    from(table){
      let update, expected;
      const q={
        update(value){update=value;return q;}, eq(field,value){if(field==="status")expected=value;return q;},
        select(){return q;},in(){return q;},lte(){return q;},
        async gt(){return {count:renewal?1:0};},
        async maybeSingle(){
          if(table==="cedar_notifications")return {data:notification};
          if(table==="coach_entitlements")return {data:{plan_id:"master",expires_at:new Date(expiry).toISOString(),status:"active"}};
          if(expected!==status)return {data:null};
          status=update.status;return {data:{notification_id:notification.id,retry_count:retries}};
        },
        then(resolve){if(expected===status){status=update.status;retries=update.retry_count??retries;}resolve({error:null});}
      };
      return q;
    },
    auth:{admin:{async getUserById(){return {data:{user:{email:"player@example.invalid",email_confirmed_at:"fixture"}}};}}}
  };
  try{
    const payload=giftMailPayload(notification,"player@example.invalid","cedar@example.invalid");
    assert.match(payload.htmlContent,/Cedar Master expires on 2026-12-03 18:00 UTC/);
    assert.match(payload.htmlContent,/&lt;fixture&gt;/);
    assert.match(payload.htmlContent,/tab=billing/);
    const deliver=async(_url,request)=>{
      sent++;
      assert.equal(JSON.parse(request.body).headers.IdempotencyKey,notification.id);
      return Response.json({messageId:"fixture"});
    };
    assert.equal((await sendQueuedGiftEmail(db,notification.id,deliver)).emailStatus,"accepted");
    assert.equal((await sendQueuedGiftEmail(db,notification.id,deliver)).emailStatus,"not_queued");
    renewal=true;status="queued";
    assert.equal((await sendQueuedGiftEmail(db,notification.id,deliver)).emailStatus,"needs_review");
    assert.equal(sent,1);
    renewal=false;status="queued";
    const limited=async()=>new Response(null,{status:429});
    assert.equal((await sendQueuedGiftEmail(db,notification.id,limited)).emailStatus,"retry_queued");
    assert.equal((await sendQueuedGiftEmail(db,notification.id,limited)).emailStatus,"needs_review");
    assert.equal(retries,1);
  }finally{
    for(const key of ["CEDAR_TRANSACTIONAL_EMAIL_ENABLED","CEDAR_BREVO_API_KEY","CEDAR_MAIL_FROM"]){
      if(saved[key]===undefined)delete process.env[key];
      else process.env[key]=saved[key];
    }
  }
});
