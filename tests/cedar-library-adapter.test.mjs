import assert from 'node:assert/strict';
import {retrieveCedarKnowledge} from '../server/cedar/cedarKnowledge.mjs';
const raw={rules:[{id:'r',title:'Fork',text:'Example'}],games:[{id:'g',white:'A',black:'B',event:'Fixture',date:'?',result:'*',pgn:'1. e4 *',moves:'e2e4',initial_fen:'fixture',source:'example',license:'fixture'}],puzzles:[{id:'p',themes:['fork'],rating:1300,fen:'fixture',url:'https://lichess.org/training/p',license:'CC0-1.0',solution_san:['Nf7+']}]};
const env={CEDAR_KNOWLEDGE_URL:'https://example.invalid',CEDAR_KNOWLEDGE_TOKEN:'fixture-token'};
const fetcher=async(url,options)=>{assert.equal(url.pathname,'/v1/retrieve');assert.equal(options.headers.Authorization,'Bearer fixture-token');return {ok:true,json:async()=>raw};};
let x=await retrieveCedarKnowledge('give me a puzzle',{env,fetcher});assert.equal(x.context.puzzles[0].solution_san,undefined);assert.equal(x.examples[1].solution_san,undefined);assert.equal(x.examples[0].pgn,'1. e4 *');
x=await retrieveCedarKnowledge('explain the fork',{env,fetcher});assert.deepEqual(x.context.puzzles[0].solution_san,['Nf7+']);assert.equal(await retrieveCedarKnowledge('explain',{env:{},fetcher}),null);console.log('Adapter tests passed');
