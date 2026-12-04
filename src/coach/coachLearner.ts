import {Chess} from "chess.js";
const pieces=["p","n","b","r","q","k"] as const;
type Piece=typeof pieces[number];
const phases=["opening","middlegame","endgame"] as const;
type Phase=typeof phases[number];
export type LearnerPreferences={learn:boolean;piece:string;playStyle:string;learningStyle:string};
export type LearnerStats={samples:number;choices:Record<Piece,number>;opportunities:Record<Piece,number>;evaluated:Record<Phase,number>;mistakes:Record<Phase,number>};
const counts=<T extends string>(keys:readonly T[])=>Object.fromEntries(keys.map(k=>[k,0])) as Record<T,number>;
export const emptyLearnerStats=():LearnerStats=>({samples:0,choices:counts(pieces),opportunities:counts(pieces),evaluated:counts(phases),mistakes:counts(phases)});
const allowed=(v:unknown,values:readonly string[])=>typeof v==="string"&&values.includes(v)?v:"";
export function cleanLearnerPreferences(value:unknown):LearnerPreferences{
 const p=value&&typeof value==="object"?value as Record<string,unknown>:{};
 return {learn:p.learn===true,piece:allowed(p.piece,pieces),playStyle:allowed(p.playStyle,["attacking","positional","defensive","tactical","endgame"]),learningStyle:allowed(p.learningStyle,["examples","questions","try-first","step-by-step"])};
}
const num=(v:unknown)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0?Math.min(v,100000):0;
export function readLearner(playerId:string){
 try{
  const x=JSON.parse(localStorage.getItem("cedar:learner:v1:"+playerId)||"null"),preferences=cleanLearnerPreferences(x?.preferences),stats=emptyLearnerStats();
  if(preferences.learn){stats.samples=num(x?.stats?.samples);for(const p of pieces){stats.opportunities[p]=Math.min(stats.samples,num(x?.stats?.opportunities?.[p]));stats.choices[p]=Math.min(stats.opportunities[p],num(x?.stats?.choices?.[p]));}for(const phase of phases){stats.evaluated[phase]=num(x?.stats?.evaluated?.[phase]);stats.mistakes[phase]=Math.min(stats.evaluated[phase],num(x?.stats?.mistakes?.[phase]));}}
  return {preferences,stats};
 }catch{return {preferences:cleanLearnerPreferences(null),stats:emptyLearnerStats()};}
}
export function saveLearner(playerId:string,preferences:LearnerPreferences,stats:LearnerStats){try{localStorage.setItem("cedar:learner:v1:"+playerId,JSON.stringify({preferences,stats:preferences.learn?stats:emptyLearnerStats()}));}catch{}}
export function observeMove(stats:LearnerStats,fen:string,san:string){
 try{
  const game=new Chess(fen),available=new Set(game.moves({verbose:true}).map(m=>m.piece)),played=game.move(san);
  if(available.size<2||stats.samples>=100000)return;
  stats.samples++;for(const piece of available)stats.opportunities[piece]++;stats.choices[played.piece]++;
 }catch{}
}
export function observeQuality(stats:LearnerStats,fen:string,mistake:boolean){
 try{const game=new Chess(fen),material=game.board().flat().filter(p=>p&&["q","r","b","n"].includes(p.type)).length;const phase:Phase=material<=6?"endgame":Number(fen.split(" ")[5])<=12?"opening":"middlegame";
 if(stats.evaluated[phase]<100000){stats.evaluated[phase]++;if(mistake)stats.mistakes[phase]++;}}catch{}
}
export function learnerSummary(p:LearnerPreferences,s: LearnerStats){
 const ranked=pieces.filter(k=>s.opportunities[k]>=12&&s.choices[k]>=5).sort((a,b)=>s.choices[b]/s.opportunities[b]-s.choices[a]/s.opportunities[a]);
 const tendency=p.learn&&s.samples>=24?ranked[0]||"": "";
 const weak=p.learn?phases.filter(k=>s.evaluated[k]>=12&&s.mistakes[k]/s.evaluated[k]>=.3).sort((a,b)=>s.mistakes[b]/s.evaluated[b]-s.mistakes[a]/s.evaluated[a])[0]||"":"";
 return {favoritePiece:p.piece,playStyle:p.playStyle,learningStyle:p.learningStyle,learn:p.learn,observedPiece:tendency,observations:p.learn?s.samples:0,practiceFocus:weak};
}
