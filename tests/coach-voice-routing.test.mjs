import test from 'node:test';
import assert from 'node:assert/strict';
import {voiceRoutes,voiceRoute,voiceText} from '../server/cedar/_voiceRoute.js';
const env={COACH_NEURAL_VOICE_ENABLED:'1',COACH_NEURAL_VOICE_MODE:'by-plan',COACH_PRIVATE_CPU_ENABLED:'1',COACH_PRIVATE_GPU_ENABLED:'1',COACH_KOKORO_VOICE_URL:'https://kokoro.example',COACH_VOICE_URL:'https://chatterbox.example'};
const rates=new Set(['cedar-kokoro','cedar-chatterbox']);
test('plan-aware voice selection, verified rates and safe fallback',()=>{
 assert.deepEqual(voiceRoutes(env,{tier:'lite',rates}),[]);
 assert.equal(voiceRoute(env,{tier:'advanced',rates,preference:'expressive'}).key,'cedar-kokoro');
 assert.deepEqual(voiceRoutes(env,{tier:'master',rates}).map(x=>x.mode),['expressive','natural']);
 assert.equal(voiceRoute(env,{tier:'ultra',rates,preference:'natural'}).mode,'natural');
 assert.equal(voiceRoute(env,{tier:'master',rates:new Set(['cedar-kokoro'])}).mode,'natural');
 assert.equal(voiceRoute(env,{tier:'master',rates:new Set()}),null);
 assert.equal(voiceRoute(env,{tier:'master',rates,preference:'browser'}),null);
 assert.equal(voiceRoute({...env,COACH_PRIVATE_GPU_ENABLED:'0'},{tier:'master',rates}).mode,'natural');
 assert.equal(voiceRoute({...env,COACH_VOICE_URL:'http://insecure'},{tier:'master',rates}).mode,'natural');
 assert.equal(voiceRoute({...env,COACH_NEURAL_VOICE_ENABLED:'0'},{tier:'master',rates}),null);
});
test('expressive cue allowlist and browser/natural cleanup',()=>{
 const text='[laugh] Nice move! [chuckle] [gasp] Keep going.';
 assert.equal(voiceText(text,'expressive'),'[laugh] Nice move! Keep going.');
 assert.equal(voiceText(text,'natural'),'Nice move! Keep going.');
 assert.equal(voiceText('[sigh] Try again.','browser'),'Try again.');
 assert.equal(voiceText('[sigh] [clear_throat] Easy now. [chuckle] Good find. [laugh]','expressive'),'Easy now. [chuckle] Good find.');
 assert.equal(voiceText('[whispering] Watch the knight. [fear]', 'expressive'), 'Watch the knight.');
 assert.equal(voiceText('Study the fork [cedar-original-017].','natural'),'Study the fork [cedar-original-017].');
});
test('automatic voice permits the premium worker on both neutral and expressive replies',()=>{
 assert.equal(voiceRoute(env,{tier:'master',rates,text:'Castle early.'}).key,'cedar-chatterbox');
 assert.equal(voiceRoute(env,{tier:'ultra',rates,text:'[gasp] A fork!'}).key,'cedar-chatterbox');
 assert.deepEqual(voiceRoutes(env,{tier:'master',rates,text:'Nice fork! [chuckle]'}).map(x=>x.key),['cedar-chatterbox','cedar-kokoro']);
 assert.equal(voiceRoute(env,{tier:'advanced',rates,text:'Nice fork! [chuckle]'}).key,'cedar-kokoro');
});
