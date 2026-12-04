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

test("Brevo SMTP uses verified implicit TLS and retries only explicit temporary rejections",async()=>{
  const {expirationSmtpOptions,deliverExpirationSmtp}=await import("../supabase/functions/_shared/expiration-smtp.mjs");
  const options=expirationSmtpOptions("fixture","fixture");
  assert.equal(options.host,"smtp-relay.brevo.com");
  assert.equal(options.port,465);
  assert.equal(options.secure,true);
  assert.equal(options.tls.rejectUnauthorized,true);
  const payload=giftMailPayload({id:"notice-1",title:"Your membership expired",body:"Fixture",dedupe_key:"cedar_entitlement_expiry:fixture"},
    "player@example.invalid","cedar@example.invalid");
  const deliver=async message=>{
    assert.equal(message.messageId,"<cedar-expiry-notice-1@chess.klyvex-studios.tech>");
    assert.equal(message.to[0].email,"player@example.invalid");
    assert.equal(message.disableFileAccess,true);
    assert.equal(message.disableUrlAccess,true);
    return {accepted:["player@example.invalid"],messageId:message.messageId};
  };
  assert.equal((await deliverExpirationSmtp({sendMail:deliver},payload)).messageId,"<cedar-expiry-notice-1@chess.klyvex-studios.tech>");
  for(const [exception,expected] of [
    [{responseCode:451},{retryable:true,failure:"smtp_response_451"}],
    [{responseCode:550},{retryable:false,failure:"smtp_response_550"}],
    [{code:"ETIMEDOUT"},{failure:"provider_result_unknown"}],
  ]){
    assert.deepEqual(await deliverExpirationSmtp({sendMail:async()=>{throw exception;}},payload),expected);
  }
});
