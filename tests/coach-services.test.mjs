import {test} from 'node:test';import assert from 'node:assert/strict';import {Chess} from 'chess.js';
import {EvidenceCache} from '../server/cedar/_coachCache.js';import {permittedModel,inputBound} from '../server/cedar/_coachCost.js';
import {engineKey,legalPv} from '../server/cedar/_coachEngine.js';import {retrieveChessTheory} from '../server/cedar/coachTheory.js';
import {batchPositions} from '../api/coach-batch.js';import {gameCard,chesscomGames,lichessGames} from '../server/cedar/coach-games.js';
import {verifyBachsSignature,toMinor} from '../api/coach-bachs-webhook.js';import {groundingSources} from '../api/coach-research.js';import {createHmac} from 'node:crypto';

test('public evidence cache coalesces, expires, clones and reports avoided calls',async()=>{let now=0,calls=0;const c=new EvidenceCache({now:()=>now,ttlMs:100,max:2});const k=c.key('fen',{fen:new Chess().fen()});const load=async()=>{calls++;await Promise.resolve();return {pv:['e2e4']};};
 const [a,b]=await Promise.all([c.get(k,load),c.get(k,load)]);a.value.pv.push('bad');assert.deepEqual(b.value.pv,['e2e4']);assert.equal(calls,1);assert.equal(c.metrics.coalesced,1);assert.equal((await c.get(k,load)).cache.hit,true);now=101;await c.get(k,load);assert.equal(calls,2);
 await assert.rejects(c.get('bad',async()=>({exact:false}),x=>x.exact===true));assert.equal(c.rows.has('bad'),false);
});
test('allowlisted exact models only, full context input bound and FEN rule state',()=>{
 assert.equal(permittedModel({enabled:true,model_key:'cedar-lite',provider:'groq',provider_model:'openai/gpt-oss-20b'}),true);
 assert.equal(permittedModel({enabled:true,model_key:'cedar-lite',provider:'groq',provider_model:'arbitrary'}),false);
 assert.equal(permittedModel({enabled:false,model_key:'cedar-flash',provider:'gemini',provider_model:'gemini-2.5-flash'}),false);
 assert.ok(inputBound('context',{q:'♞'.repeat(100)})>=300);
 const g=new Chess();assert.notDeepEqual(engineKey(g.fen(),{depth:12}),engineKey(g.fen().replace(' 0 1',' 99 1'),{depth:12}));
 assert.notDeepEqual(engineKey(g.fen(),{depth:12}),engineKey(g.fen(),{depth:13}));
 assert.deepEqual(legalPv(g.fen(),['e2e4','e7e5','e1e8']),['e2e4','e7e5']);
});
test('legal chess cases and safe source-labelled retrieval',()=>{
 const fools=new Chess();for(const m of ['f3','e5','g4','Qh4#'])fools.move(m);assert.equal(fools.isCheckmate(),true);
 const scholar=new Chess();for(const m of ['e4','e5','Bc4','Nc6','Qh5','Nf6','Qxf7#'])scholar.move(m);assert.equal(scholar.isCheckmate(),true);
 const fork=new Chess('4k3/8/8/3q1r2/8/4N3/8/4K3 w - - 0 1');assert.ok(fork.move('Nf5'));
 const pin=new Chess('4r1k1/8/8/8/8/8/4R3/4K3 w - - 0 1');assert.throws(()=>pin.move('Ra2'));
 const endgameSources=retrieveChessTheory('rook endgame');
 assert.ok(endgameSources.every(source=>source.sourceSha256));
 assert.ok(endgameSources.some(source=>source.attribution==='Cedar original teaching notes'));
 assert.ok(endgameSources.every(source=>['Cedar original teaching notes','Cedar original coaching seed'].includes(source.attribution)));
});
const pgn='[Event "Fixture"]\n[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0';
test('bounded PGN selection and completed-game contracts',()=>{
 assert.equal(batchPositions(pgn).totalPlies,6);assert.ok(batchPositions(pgn).selected.length<=12);assert.throws(()=>batchPositions('1. e4 e5 2. illegal'));
 assert.equal(gameCard(pgn,'a').result,'1-0');assert.equal(gameCard(pgn.replace('1-0','*'),'a'),null);assert.equal(gameCard('[Event "Live game"]\n1.e4 e5 *','a'),null);
});
test('public Chess.com/Lichess parsers with official response fixtures, no external calls',async()=>{
 const native=globalThis.fetch;const seen=[];globalThis.fetch=async(url)=>{seen.push(String(url));return new Response(String(url).endsWith('archives')?JSON.stringify({archives:['https://evil.invalid/data','https://api.chess.com/pub/player/tester/games/2026/11']}):String(url).includes('chess.com')?JSON.stringify({games:[{uuid:'a',pgn},{uuid:'a',pgn}]}):pgn,{headers:{'content-type':'application/json'}});};
 try{assert.equal((await chesscomGames('tester',AbortSignal.timeout(1000))).length,1);assert.equal((await lichessGames('tester',AbortSignal.timeout(1000))).length,1);assert.equal(seen.some(u=>u.includes('evil.invalid')),false);}finally{globalThis.fetch=native;}
});
test('Bachs v1/v2 raw bytes, rotation, timestamp and decimal money',()=>{
 const raw=Buffer.from('{"type":"collection.succeeded"}');const t=String(Math.floor(Date.now()/1000));const secret='LOCAL_FIXTURE_NOT_CREDENTIAL';const sign=createHmac('sha256',secret).update(t+'.').update(raw).digest('hex');
 assert.equal(verifyBachsSignature({headers:{'x-bachs-timestamp':t,'x-bachs-signature':sign}},raw,secret),true);
 assert.equal(verifyBachsSignature({headers:{'x-bachs-signature-v2':`t=${t},v1=${'0'.repeat(64)},v1=${sign}`}},raw,secret),true);
 assert.equal(verifyBachsSignature({headers:{'x-bachs-signature-v2':`t=${t},v1=${sign}`}},Buffer.from('{}'),secret),false);
 assert.equal(verifyBachsSignature({headers:{'x-bachs-timestamp':'1000000000','x-bachs-signature':sign}},raw,secret),false);
 assert.equal(toMinor('0.10'),10);assert.equal(toMinor('19.999'),null);assert.equal(toMinor(-1),null);
});
test('grounded sources must be actual provider metadata HTTPS links',()=>{
 assert.deepEqual(groundingSources({candidates:[{groundingMetadata:{groundingChunks:[{web:{uri:'javascript:bad',title:'bad'}},{web:{uri:'https://example.org/page',title:'Actual metadata'}}]}}]}),[{title:'Actual metadata',url:'https://example.org/page'}]);
});

test('Cloud Run bridge uses a Google audience token, including WIF impersonation',async()=>{
 const {privateCloudHeaders}=await import('../server/cedar/_googleIdentity.js');
 await assert.rejects(privateCloudHeaders('https://evil.invalid/',{auth:{}}),/Private Cloud Run/);
 const provider=process.env.CEDAR_VOICE_WIF_AUDIENCE;
 delete process.env.CEDAR_VOICE_WIF_AUDIENCE;
 const old=process.env.CEDAR_VOICE_INVOKER_SERVICE_ACCOUNT;process.env.CEDAR_VOICE_INVOKER_SERVICE_ACCOUNT='voice@fixture-project.iam.gserviceaccount.com';
 try{let target;const result=await privateCloudHeaders('https://voice-fixture.run.app',{
  auth:{getClient:async()=>({type:'external_account'})},makeImpersonated:options=>{target=options.targetPrincipal;return {fetchIdToken:async(audience,options)=>{assert.equal(audience,'https://voice-fixture.run.app');assert.equal(options.includeEmail,true);return 'fixture-google-id-token';}};}});
  assert.equal(target,process.env.CEDAR_VOICE_INVOKER_SERVICE_ACCOUNT);assert.equal(result.Authorization,'Bearer fixture-google-id-token');
 }finally{
  if(old===undefined)delete process.env.CEDAR_VOICE_INVOKER_SERVICE_ACCOUNT;else process.env.CEDAR_VOICE_INVOKER_SERVICE_ACCOUNT=old;
  if(provider!==undefined)process.env.CEDAR_VOICE_WIF_AUDIENCE=provider;
 }
});

test('voice routing is server-controlled and fails closed', async () => {
 const { voiceRoute } = await import('../server/cedar/_voiceRoute.js');
 assert.equal(voiceRoute({COACH_NEURAL_VOICE_MODE:'natural',COACH_PRIVATE_CPU_ENABLED:'1'}),null);
 const cpu={COACH_NEURAL_VOICE_ENABLED:'1',COACH_NEURAL_VOICE_MODE:'natural',COACH_PRIVATE_CPU_ENABLED:'1',COACH_KOKORO_VOICE_URL:'https://voice.run.app'};
 assert.equal(voiceRoute(cpu).key,'cedar-kokoro');
 assert.equal(voiceRoute({...cpu,COACH_NEURAL_VOICE_MODE:'basic'}),null);
 assert.equal(voiceRoute({...cpu,COACH_NEURAL_VOICE_MODE:'expressive'}),null);
 assert.equal(voiceRoute({...cpu,COACH_NEURAL_VOICE_MODE:undefined}).key,'cedar-kokoro');
 const gpu={COACH_NEURAL_VOICE_ENABLED:'1',COACH_PRIVATE_GPU_ENABLED:'1',COACH_VOICE_URL:'https://voice.run.app'};
 assert.equal(voiceRoute(gpu),null);
 assert.equal(voiceRoute({...gpu,COACH_NEURAL_VOICE_MODE:'expressive'}).key,'cedar-chatterbox');
});

test('Vercel federation exchanges only for the named invoker and audience', async () => {
 const {privateCloudHeaders}=await import('../server/cedar/_googleIdentity.js');
 const provider=process.env.CEDAR_VOICE_WIF_AUDIENCE;
 const account=process.env.CEDAR_VOICE_INVOKER_SERVICE_ACCOUNT;
 process.env.CEDAR_VOICE_WIF_AUDIENCE='//iam.googleapis.com/projects/123/locations/global/workloadIdentityPools/cedar/providers/vercel';
 process.env.CEDAR_VOICE_INVOKER_SERVICE_ACCOUNT='invoker@fixture.iam.gserviceaccount.com';
 try {
  const calls=[];
  const fetcher=async (url, options)=>{
   calls.push({url,options});
   return {ok:true,json:async()=>calls.length===1?{access_token:'federated'}:{token:'google-signed'}};
  };
  const identity=await privateCloudHeaders('https://cedar.run.app',{oidcToken:'a.b.c',fetcher});
  assert.equal(identity.Authorization,'Bearer google-signed');
  assert.equal(calls[0].options.body.get('audience'),process.env.CEDAR_VOICE_WIF_AUDIENCE);
  assert.match(calls[1].url,/invoker%40fixture\.iam\.gserviceaccount\.com:generateIdToken$/);
  assert.deepEqual(JSON.parse(calls[1].options.body),{audience:'https://cedar.run.app',includeEmail:true});
  await assert.rejects(privateCloudHeaders('https://cedar.run.app',{fetcher}),/Vercel voice identity required/);
  assert.equal(calls.length,2);
 } finally {
  if(provider===undefined)delete process.env.CEDAR_VOICE_WIF_AUDIENCE;else process.env.CEDAR_VOICE_WIF_AUDIENCE=provider;
  if(account===undefined)delete process.env.CEDAR_VOICE_INVOKER_SERVICE_ACCOUNT;else process.env.CEDAR_VOICE_INVOKER_SERVICE_ACCOUNT=account;
 }
});
