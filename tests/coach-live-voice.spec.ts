import assert from 'node:assert/strict';
import {CoachLiveVoice} from '../src/coach/coachLiveVoice';
let recognizers:FakeRecognition[]=[],utterances:any[]=[],spoken=0;
class FakeRecognition {lang='';continuous=false;interimResults=false;onresult:any;onerror:any;onend:any;start(){recognizers.push(this);}stop(){this.onend?.();}}
(globalThis as any).window={SpeechRecognition:FakeRecognition,SpeechSynthesisUtterance:class{},speechSynthesis:{cancel(){},getVoices(){return []},speak(u:any){utterances.push(u)}},setTimeout,clearTimeout};
(globalThis as any).SpeechSynthesisUtterance=class{constructor(public text:string){}};
const statuses:string[]=[];let signal:AbortSignal|undefined;
const voice=new CoachLiveVoice(async(_text,s)=>{signal=s;spoken++;},s=>statuses.push(s));
assert.equal(voice.start(),true);
const recognition=recognizers.at(-1)!;
recognition.onresult({results:[Object.assign([{transcript:'Explain a fork'}],{isFinal:true})]});
await Promise.resolve();assert.equal(spoken,1);
voice.interrupt();assert.equal(signal?.aborted,true);
voice.stop();assert.equal(voice.active,false);
voice.start();voice.speakReply('A fork attacks two targets.');const stale=utterances.at(-1);voice.stop();voice.start();stale.onend();assert.equal(voice.active,true);
recognizers.at(-1)!.onerror({error:'not-allowed'});assert.equal(voice.active,false);assert.ok(statuses.some(s=>s.includes('permission was denied')));
const enhanced=new CoachLiveVoice(async()=>{},()=>{},()=>async(_t,s)=>{assert.equal(s.aborted,false);});
enhanced.start();enhanced.speakReply('Well spotted! [chuckle]');await new Promise(r=>setTimeout(r,2));enhanced.stop();
console.log('Voice lifecycle: cancellation, stale speech, no echo and microphone denial passed');
