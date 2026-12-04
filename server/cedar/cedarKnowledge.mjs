import {startPuzzle} from "./_libraryPuzzle.js";
import {privateCloudHeaders} from "./_googleIdentity.js";
/** Server-side adapter for existing Cedar API. Never import in client bundles. */
export async function retrieveCedarKnowledge(question,{rating=1500,theme,limit=3,env=process.env,fetcher=fetch,oidcToken,playerId}={}){
 const base=env.CEDAR_KNOWLEDGE_URL,token=env.CEDAR_KNOWLEDGE_TOKEN;
 if(!base)return null;
 try{
  const url=new URL('/v1/retrieve',base);
  if(url.protocol!=='https:'&&url.hostname!=='127.0.0.1')return null;
  const authorization=token?{Authorization:"Bearer "+token}:await privateCloudHeaders(new URL(base).origin,{oidcToken,fetcher});
  const response=await fetcher(url,{method:'POST',headers:{'Content-Type':'application/json',...authorization},body:JSON.stringify({query:String(question).slice(0,500),rating,theme,limit}),signal:AbortSignal.timeout(2500)});
  if(!response.ok)return null;
  const raw=await response.json();
  if(!Array.isArray(raw.rules)||!Array.isArray(raw.games)||!Array.isArray(raw.puzzles))return null;
  // IDs and the actual records stay outside the LLM prompt; never let the model fabricate board actions.
  const examples=[...raw.games.slice(0,3).map(g=>({id:'game:'+g.id,type:'game',title:g.white+' vs '+g.black,event:g.event,date:g.date,result:g.result,source:g.source,license:g.license,pgn:g.pgn})),...raw.puzzles.slice(0,3).map(p=>({id:'puzzle:'+p.id,type:'puzzle',title:p.themes.join(', '),rating:p.rating,fen:p.fen,source:p.url,license:p.license,token:startPuzzle(playerId,p.fen,p.solution_uci)}))];
  const practice=/\b(puzzle|challenge|quiz|test me|practice|exercise|let me try)\b/i.test(question);
  const context={rules:raw.rules.slice(0,3).map(x=>({id:x.id,title:x.title,text:String(x.text).slice(0,700)})),games:raw.games.slice(0,2).map(g=>({id:'game:'+g.id,white:g.white,black:g.black,event:g.event,date:g.date,result:g.result,opening:g.opening,tags:g.tags,initial_fen:g.initial_fen,uci:String(g.moves).split(' ').slice(0,60),source:g.source,license:g.license})),puzzles:raw.puzzles.slice(0,2).map(p=>({id:'puzzle:'+p.id,fen:p.fen,rating:p.rating,themes:p.themes,url:p.url,...(practice?{}:{solution_san:p.solution_san.slice(0,16)})}))};
  return {context,examples};
 }catch{return null;}
}

/** Recover short follow-ups without treating every casual chat as a search. */
export function teachingKnowledgeQuery(question,dialogue=[],intent="conversation"){
 const q=String(question).trim().slice(0,500);
 const topic=/\b(chess|games?|puzzles?|practice|exercises?|examples?|tactics?|replay|openings?|middlegame|endgame|forks?|pins?|skewers?|castl\w*|gambits?|promotions?|sacrific\w*|checkmates?|king|queen|rook|bishop|knight|pawns?|defen[cs]\w*|attack\w*|position\w*|strategy|strategic|grandmaster|fischer|kasparov|carlsen|capablanca|polgar|stalemate|development|initiative|zugzwang|opposition|discovered|traps?|combinations?)\b/i;
 const follow=/^(?:yes(?:[, ]+please)?|sure|okay|ok|go ahead|show me(?: one| that| how)?|give me one|let me try|demonstrate(?: it| that)?|what about (?:that|it)|how does (?:that|it) work|explain (?:that|it)|another one)[.!? ]*$/i;
 const prior=[...dialogue].reverse().find(m=>m.role==="student"&&topic.test(m.text||""));
 if(follow.test(q)&&prior)return (q+" — "+prior.text).slice(0,500);
 return intent!=="conversation"||topic.test(q)?q:null;
}
/** Only offer records included in this turn's prompt. Model tags are never speech or UI text. */
export function selectTeachingExamples(answer,library,question){
 const examples=Array.isArray(library?.examples)?library.examples:[];
 const allowed=new Set([...(library?.context?.games||[]),...(library?.context?.puzzles||[])].map(x=>x.id));
 const found=[];
 const clean=String(answer).replace(/\[\[example:([^\]\r\n]{1,150})\]\]/gi,(_,id)=>{if(allowed.has(id)&&!found.includes(id))found.push(id);return "";}).trim();
 const selected=found.map(id=>examples.find(x=>x.id===id)).filter(Boolean);
 if(!selected.length){
  const q=String(question);
  const kind=/\b(puzzle|exercise|challenge|quiz|test me|let me try)\b/i.test(q)?"puzzle":/\b(?:show|demonstrate|bring up|find|teach|study|replay|example|illustrat\w*)\b/i.test(q)?"game":null;
  const first=kind&&examples.find(x=>x.type===kind&&allowed.has(x.id));
  if(first)selected.push(first);
 }
 return {answer:clean,examples:selected.slice(0,2)};
}
