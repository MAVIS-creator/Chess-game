import assert from 'node:assert/strict';
import {retrieveCedarKnowledge,teachingKnowledgeQuery,selectTeachingExamples} from '../server/cedar/cedarKnowledge.mjs';
const raw={rules:[{id:'r',title:'Fork',text:'Example'}],games:[{id:'g',white:'A',black:'B',event:'Fixture',date:'?',result:'*',pgn:'1. e4 *',moves:'e2e4',initial_fen:'fixture',source:'example',license:'fixture'}],puzzles:[{id:'p',themes:['fork'],rating:1300,fen:'fixture',url:'https://lichess.org/training/p',license:'CC0-1.0',solution_san:['Nf7+']}]};
const env={CEDAR_KNOWLEDGE_URL:'https://example.invalid',CEDAR_KNOWLEDGE_TOKEN:'fixture-token'};
const fetcher=async(url,options)=>{assert.equal(url.pathname,'/v1/retrieve');assert.equal(options.headers.Authorization,'Bearer fixture-token');return {ok:true,json:async()=>raw};};
let x=await retrieveCedarKnowledge('give me a puzzle',{env,fetcher});assert.equal(x.context.puzzles[0].solution_san,undefined);assert.equal(x.examples[1].solution_san,undefined);assert.equal(x.examples[0].pgn,'1. e4 *');
x=await retrieveCedarKnowledge('explain the fork',{env,fetcher});assert.deepEqual(x.context.puzzles[0].solution_san,['Nf7+']);assert.equal(await retrieveCedarKnowledge('explain',{env:{},fetcher}),null);console.log('Adapter tests passed');

const context={games:[{id:'game:g'}],puzzles:[{id:'puzzle:p'}]};
const examples=[{id:'game:g',type:'game'},{id:'game:other',type:'game'},{id:'puzzle:p',type:'puzzle'}];
const knowledge={context,examples};
assert.equal(teachingKnowledgeQuery('Hello',[]),null);
assert.equal(teachingKnowledgeQuery('Explain queen sacrifices',[]),'Explain queen sacrifices');
assert.match(teachingKnowledgeQuery('Show me one',[{role:'student',text:'Explain a knight fork'}]),/knight fork/);
assert.deepEqual(selectTeachingExamples('Try this. [[example:puzzle:p]] [[example:game:other]]',knowledge,'Explain a fork'),{answer:'Try this.',examples:[examples[2]]});
assert.deepEqual(selectTeachingExamples('Here is a puzzle.',knowledge,'Give me a puzzle').examples,[examples[2]]);
assert.deepEqual(selectTeachingExamples('General advice',knowledge,'How do I improve?').examples,[]);
assert.deepEqual(selectTeachingExamples('Unknown [[example:game:g]]',null,'Show a game').examples,[]);
