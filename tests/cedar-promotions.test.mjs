import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { promotionCode,giftMailPayload } from "../server/cedar/_membership.js";
const owner="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",a="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",b="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
test("promotion hash normalization and safe branded mail",()=>{
 assert.deepEqual(promotionCode("  abcd-1234-efgh "),promotionCode("ABCD-1234-EFGH"));
 assert.equal(promotionCode("short"),null);
 assert.equal(promotionCode("ABCD-1234-EFGH").hint,"EFGH");
 const payload=giftMailPayload({id:a,title:"Cedar credit gift",body:"<script>alert(1)</script>"},"fixture@example.invalid","sender@example.invalid");
 assert.equal(payload.headers.IdempotencyKey,a);
 assert.ok(payload.htmlContent.includes("&lt;script&gt;"));
 assert.ok(!payload.htmlContent.includes("<script>"));
});

// Isolated PostgreSQL-compatible contract fixture; existing hosted gifting RPC is separately role-checked.
test("atomic complimentary redemption and email queue contract",async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create schema auth; create table auth.users(id uuid primary key);
 create role anon; create role authenticated; create role service_role;
 create table public.coach_plans(id text primary key,enabled boolean);
 create table public.coach_admin_roles(user_id uuid primary key,role text);
 create table public.cedar_notifications(id uuid primary key default gen_random_uuid(),user_id uuid,kind text,title text,body text,link text,dedupe_key text unique);
 create table public.fixture_gifts(id uuid primary key default gen_random_uuid(),user_id uuid,gift_key uuid unique);
 create function public.coach_admin_mutation(p_actor uuid,p_target uuid,p_action text,p_reason text,p_key uuid,p_amount integer,p_hours integer,p_plan text)
 returns jsonb language plpgsql as $$
 declare v uuid;
 begin
 if not exists(select 1 from public.coach_admin_roles where user_id=p_actor and role='owner') or
 (p_action='grant_plan' and not exists(select 1 from public.coach_plans where id=p_plan and enabled)) then return jsonb_build_object('ok',false);end if;
 insert into public.fixture_gifts(user_id,gift_key) values(p_target,p_key) returning id into v;
 insert into public.cedar_notifications(user_id,kind,title,body,dedupe_key) values(p_target,'plan','Gift','Fixture',case when p_action='grant_plan' then 'cedar_plan:' else 'cedar_bonus:' end||v::text);
 return jsonb_build_object('ok',true,'reference',v);
 end $$;
 insert into coach_plans values('advanced',true),('master',false);`);
 await db.query("insert into auth.users values($1),($2),($3)",[owner,a,b]);
 await db.query("insert into coach_admin_roles values($1,'owner')",[owner]);
 await db.exec(readFileSync(new URL("../supabase/pending/cedar_membership_promotions.sql",import.meta.url),"utf8"));
 const call=async(fn,args)=>(await db.query("select "+fn+"("+args.map((_,i)=>"$"+(i+1)).join(",")+") as result",args)).rows[0].result;
 const create=(actor,hash,kind="credits",plan=null,credits=5,max=1)=>call("cedar_create_promotion",[actor,hash,"ABCD","Test campaign",kind,plan,credits,24,max,7]);
 const hash="a".repeat(64);
 assert.equal((await create(a,hash)).reason,"owner_required");
 const promo=await create(owner,hash);assert.equal(promo.ok,true);
 assert.equal((await create(owner,hash)).reason,"code_already_exists");
 const redeem=(user,key=hash)=>call("cedar_redeem_promotion",[user,key]);
 assert.equal((await redeem(a)).ok,true);
 assert.equal((await redeem(a)).duplicate,true);
 assert.equal((await redeem(b)).ok,false);
 assert.equal(Number((await db.query("select count(*) as n from fixture_gifts")).rows[0].n),1);
 assert.equal(Number((await db.query("select count(*) as n from cedar_email_outbox")).rows[0].n),1);
 const disabled=await create(owner,"b".repeat(64),"plan","master",0,3);
 assert.equal(disabled.ok,true);
 assert.equal((await redeem(b,"b".repeat(64))).reason,"reward_unavailable");
 assert.equal((await call("cedar_disable_promotion",[owner,disabled.id])).ok,true);
 assert.equal((await redeem(b,"b".repeat(64))).ok,false);
 await db.exec("set role authenticated");
 await assert.rejects(db.query("select * from cedar_promotions"),/permission denied/);
 await assert.rejects(redeem(a),/permission denied/);
 await db.exec("reset role");
 }finally{await db.close();}
});
