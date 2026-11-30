// Standalone lexical RAG adapter, Node 22+; no packages, APIs, or embedding charges.
import rules from './cedar_rules.json' with {type:'json'};
const stop=new Set('a an the is are was were of to and or for with in on by at as from how what when why can could should i my me do does chess please explain'.split(' '));
function tokens(s){return (String(s).toLowerCase().normalize('NFKD').match(/[a-z0-9]+/g)||[]).filter(t=>!stop.has(t)).map(t=>t==='defence'?'defense':t);}
function counts(ts){const out=new Map(); for(const t of ts)out.set(t,(out.get(t)||0)+1);return out;}
const docs=rules.map(r=>({r,title:counts(tokens(r.title)),body:counts(tokens(r.text+' '+r.tags.join(' ')))}));
const df=new Map();for(const d of docs)for(const t of new Set([...d.title.keys(),...d.body.keys()]))df.set(t,(df.get(t)||0)+1);
export function search(query,{limit=5,approvedIds=null}={}){
  const approved=approvedIds===null?null:new Set(approvedIds); const terms=[...new Set(tokens(query))].slice(0,40);
  if(!terms.length)return [];
  return docs.filter(d=>d.r.runtime_enabled===true && d.r.rights_status==='original_note' && d.r.scope==='original_seed' && d.r.review_status==='owner_approved' && (approved===null||approved.has(d.r.id))).map(d=>({rule:d.r,score:terms.reduce((sum,t)=>sum+Math.log(1+(docs.length+1)/((df.get(t)||0)+1))*(3*Math.log1p(d.title.get(t)||0)+Math.log1p(d.body.get(t)||0)),0)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.rule.id.localeCompare(b.rule.id)).slice(0,Math.min(10,Math.max(1,limit)));
}
// Default includes only owner-approved original rules. Pass a server-controlled allowlist to restrict further.
