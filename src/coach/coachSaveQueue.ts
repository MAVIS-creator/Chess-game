import type { SavedCoachChat } from "./coachHistory";

/** Coalesce per conversation, serialize writes and deletes, retain failed work
 * for a later flush. A newer snapshot must never be lost behind an active write. */
export class CoachSaveQueue {
  private pending=new Map<string,SavedCoachChat|null>();
  private deleted=new Set<string>();
  private running:Promise<boolean>|null=null;
  constructor(private readonly save:(chat:SavedCoachChat)=>Promise<void>,
              private readonly remove:(id:string)=>Promise<void>) {}
  put(chat:SavedCoachChat) {
    if(!this.deleted.has(chat.id))this.pending.set(chat.id,chat);
  }
  delete(id:string) {this.deleted.add(id);this.pending.set(id,null);}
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
      try{if(chat)await this.save(chat);else await this.remove(id);}
      catch{
        if(!this.pending.has(id))this.pending.set(id,chat);
        return false;
      }
    }
    return true;
  }
}
