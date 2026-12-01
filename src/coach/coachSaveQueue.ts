import type { SavedCoachChat } from "./coachHistory";
type TombstoneStorage={read:()=>string|null;write:(ids:string[])=>void};
/** Persist deletion intent before hiding a cloud conversation. */
export class CoachSaveQueue {
  private pending=new Map<string,SavedCoachChat|null>();
  private deleted=new Set<string>();
  private durable=new Set<string>();
  private running:Promise<boolean>|null=null;
  constructor(private readonly save:(chat:SavedCoachChat)=>Promise<void>,
              private readonly remove:(id:string)=>Promise<void>,
              private readonly storage?:TombstoneStorage) {
    try{
      const ids:unknown=JSON.parse(storage?.read()||"[]");
      if(Array.isArray(ids))for(const id of ids){
        if(typeof id==="string"&&id.length>0&&id.length<=100){
          this.deleted.add(id);this.durable.add(id);this.pending.set(id,null);
        }
      }
    }catch{/* Storage unavailable; new cloud deletes fail closed. */}
  }
  put(chat:SavedCoachChat){if(!this.deleted.has(chat.id))this.pending.set(chat.id,chat);}
  delete(id:string):boolean {
    const next=new Set(this.durable);next.add(id);
    try{this.storage?.write([...next]);}catch{return false;}
    this.durable=next;this.deleted.add(id);this.pending.set(id,null);return true;
  }
  isDeleted(id:string){return this.deleted.has(id);}
  get hasPending(){return this.pending.size>0||this.running!==null;}
  flush():Promise<boolean>{
    if(this.running)return this.running;
    this.running=this.drain().finally(()=>{this.running=null;});
    return this.running;
  }
  private async drain(){
    while(this.pending.size){
      const [id,chat]=this.pending.entries().next().value!;
      this.pending.delete(id);
      try{
        if(chat)await this.save(chat);
        else{
          await this.remove(id);
          // Keep the in-session tombstone to reject stale responses.
          const next=new Set(this.durable);next.delete(id);
          this.storage?.write([...next]);this.durable=next;
        }
      }catch{
        if(!this.pending.has(id))this.pending.set(id,chat);
        return false;
      }
    }
    return true;
  }
}
