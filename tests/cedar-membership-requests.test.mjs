import {test} from "node:test";import assert from "node:assert/strict";
import {planName,membershipSubject,mayRead,alertPayload,directCheckoutEnabled} from "../server/cedar/_membershipRequests.js";
test("membership requests use known plans, owner-only staff access and private alerts",()=>{
 assert.equal(planName("advanced_weekly"),"Cedar Advanced · 7 days");assert.equal(planName("__proto__"),null);
 const t={user_id:"player",subject:"[Membership request] Cedar Advanced"};
 assert.ok(membershipSubject(t.subject));assert.ok(mayRead(t,"player",null));assert.ok(mayRead(t,"owner","owner"));
 for(const role of [null,"support","moderator"])assert.equal(mayRead(t,"other",role),false);
 assert.ok(mayRead({...t,subject:"Help"},"other","support"));
 const p=alertPayload("owner@example.invalid","sender@example.invalid");assert.equal(p.to[0].email,"owner@example.invalid");assert.ok(!p.htmlContent.includes("owner@example.invalid"));
 const prev=process.env.COACH_PAYMENT_MODE;try{delete process.env.COACH_PAYMENT_MODE;assert.equal(directCheckoutEnabled(),false);}finally{if(prev!==undefined)process.env.COACH_PAYMENT_MODE=prev;}
});
