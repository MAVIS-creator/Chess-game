// CPU-only existing Stockfish; optional public completed-game metadata fetches.
import {spawn} from 'node:child_process';import {performance} from 'node:perf_hooks';import fs from 'node:fs/promises';import {Chess} from 'chess.js';
import {chesscomGames,lichessGames} from '../server/cedar/coach-games.js';
const output=process.env.CEDAR_BENCHMARK_OUTPUT||'/tmp/cedar-benchmark.json';
const result={mode:'LOCAL_EXISTING_STOCKFISH19_CPU_NO_PAID_MODELS',providerBenchmarks:{groq:'BLOCKED_DISABLED_NO_TEST_BUDGET',chatterbox:'BLOCKED_VOICE_REFERENCE_AND_PAID_STAGE',kokoro:'METADATA_ONLY',advanced:'DISABLED',master:'DISABLED'},engine:[]};
const child=spawn(process.execPath,['node_modules/stockfish/bin/stockfish-19-lite-single.js'],{stdio:['pipe','pipe','pipe']});
let pending='',listeners=[];const deadline=setTimeout(()=>child.kill(),15000);
child.stdout.on('data',d=>{pending+=d;const lines=pending.split('\n');pending=lines.pop();for(const line of lines)for(const fn of [...listeners])fn(line);});
const wait=(predicate)=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>{listeners=listeners.filter(x=>x!==fn);reject(Error('Engine benchmark timeout'));},6000);const fn=line=>{if(predicate(line)){clearTimeout(timer);listeners=listeners.filter(x=>x!==fn);resolve(line);}};listeners.push(fn);});
try{
 const ready=wait(l=>l==='uciok');child.stdin.write('uci\n');await ready;
 for(const fen of [new Chess().fen(),'7k/8/8/8/8/8/5K2/6R1 w - - 0 1']){
  const synchronized=wait(l=>l==='readyok');child.stdin.write('isready\n');await synchronized;
  const start=performance.now(),best=wait(l=>l.startsWith('bestmove '));child.stdin.write('position fen '+fen+'\ngo movetime 250\n');const answer=await best;const uci=answer.split(' ')[1];const game=new Chess(fen);const legal=Boolean(game.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]}));result.engine.push({fen,move:uci,legal,latencyMs:Math.round(performance.now()-start)});
 }
 if(process.argv.includes('--public-imports')){
  result.publicImports=[];
  for(const [platform,user,load] of [['chesscom','erik',chesscomGames],['lichess','thibault',lichessGames]]){
   const began=performance.now();try{const games=await load(user,AbortSignal.timeout(12000));result.publicImports.push({platform,user,completedGames:games.length,legalReplays:games.every(g=>{const c=new Chess();c.loadPgn(g.pgn);return c.history().length>0}),latencyMs:Math.round(performance.now()-began)});}catch(e){result.publicImports.push({platform,user,status:'UNAVAILABLE',reason:String(e)});}
  }
 }
}finally{clearTimeout(deadline);child.stdin.end('quit\n');child.kill();await fs.writeFile(output,JSON.stringify(result,null,2));}
console.log(JSON.stringify(result,null,2));
