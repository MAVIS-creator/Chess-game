import { createHash } from 'node:crypto';
// Public evidence only. Never put dialogue, private PGN, JWT or audio here.
export class EvidenceCache {
  constructor({ttlMs=3600000,max=128,now=Date.now}={}){this.ttl=ttlMs;this.max=max;this.now=now;this.rows=new Map();this.pending=new Map();this.metrics={hit:0,miss:0,coalesced:0,evicted:0};}
  key(namespace,value){return namespace+':'+createHash('sha256').update(JSON.stringify(value)).digest('hex');}
  async get(key,load,valid=()=>true){
    const old=this.rows.get(key);
    if(old&&old.until>this.now()){this.metrics.hit++;return {value:structuredClone(old.value),cache:{hit:true,storedAt:old.storedAt}};}
    if(this.pending.has(key)){this.metrics.coalesced++;return structuredClone(await this.pending.get(key));}
    this.metrics.miss++;
    const task=(async()=>{const value=await load();if(!valid(value))throw Error('Invalid evidence');
      if(this.rows.size>=this.max){this.rows.delete(this.rows.keys().next().value);this.metrics.evicted++;}
      const storedAt=new Date(this.now()).toISOString();this.rows.set(key,{value:structuredClone(value),until:this.now()+this.ttl,storedAt});
      return {value,cache:{hit:false,storedAt}};})();
    this.pending.set(key,task);
    try{return await task;}finally{this.pending.delete(key);}
  }
}
