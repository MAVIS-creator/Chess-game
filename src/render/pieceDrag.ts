/** Pointer-based chess drag shared by mouse, pen and touch. No HTML drag API.
 * The caller owns legality, turn state and promotion. Tap and keyboard click
 * remain native; only an actual drag consumes the subsequent pointer click. */
export type DragOffer={targets:readonly string[];drop:(to:string)=>void};
export function bindPieceDrag(board:HTMLElement,offer:(from:string)=>DragOffer|null):()=>void{
 const lifetime=new AbortController();const options={signal:lifetime.signal};
 let active:{id:number;x:number;y:number;from:string;cell:HTMLElement;slot:HTMLElement;offer:DragOffer;ghost:HTMLElement|null;marks:HTMLElement[]}|null=null;
 let suppressUntil=0;
 const squareAt=(x:number,y:number)=>{const cell=document.elementFromPoint(x,y)?.closest<HTMLElement>("button[data-square]");return cell&&board.contains(cell)?cell:null;};
 function clear(){
  const a=active;if(!a)return;active=null;a.ghost?.remove();a.cell.classList.remove("cedar-drag-origin");a.marks.forEach(c=>c.classList.remove("cedar-drag-target","cedar-drag-over"));
  if(board.hasPointerCapture(a.id))try{board.releasePointerCapture(a.id);}catch{}
 }
 board.addEventListener("pointerdown",e=>{
  if(active||!e.isPrimary||e.button!==0)return;
  suppressUntil=0;
  const cell=(e.target as Element)?.closest<HTMLElement>("button[data-square]");
  if(!cell||!board.contains(cell)||!cell.dataset.square)return;
  const slot=cell.querySelector<HTMLElement>(".flat-piece-slot");if(!slot?.firstElementChild)return;
  const proposal=offer(cell.dataset.square);if(!proposal||!proposal.targets.length)return;
  active={id:e.pointerId,x:e.clientX,y:e.clientY,from:cell.dataset.square,cell,slot,offer:proposal,ghost:null,marks:[]};
 },options);
 window.addEventListener("pointermove",e=>{
  const a=active;if(!a||e.pointerId!==a.id)return;
  if(!a.cell.isConnected||!board.isConnected){clear();return;}
  if(!a.ghost){
   if(Math.hypot(e.clientX-a.x,e.clientY-a.y)<7)return;
   const rect=a.slot.getBoundingClientRect();const ghost=a.slot.cloneNode(true) as HTMLElement;
   ghost.className="cedar-drag-ghost";ghost.setAttribute("aria-hidden","true");ghost.style.width=rect.width+"px";ghost.style.height=rect.height+"px";
   document.body.append(ghost);a.ghost=ghost;a.cell.classList.add("cedar-drag-origin");
   for(const c of board.querySelectorAll<HTMLElement>("button[data-square]"))if(a.offer.targets.includes(c.dataset.square||"")){c.classList.add("cedar-drag-target");a.marks.push(c);}
   try{board.setPointerCapture(e.pointerId);}catch{}
  }
  e.preventDefault();a.ghost.style.left=e.clientX+"px";a.ghost.style.top=e.clientY+"px";
  const target=squareAt(e.clientX,e.clientY);a.marks.forEach(c=>c.classList.toggle("cedar-drag-over",c===target));
 },{...options,passive:false});
 window.addEventListener("pointerup",e=>{
  const a=active;if(!a||e.pointerId!==a.id)return;
  const to=a.ghost&&a.cell.isConnected?squareAt(e.clientX,e.clientY)?.dataset.square:undefined;
  if(a.ghost){suppressUntil=performance.now()+400;e.preventDefault();}
  clear();
  if(to&&to!==a.from&&a.offer.targets.includes(to))a.offer.drop(to);
 },options);
 window.addEventListener("pointercancel",e=>{if(active?.id===e.pointerId)clear();},options);
 window.addEventListener("blur",clear,options);
 board.addEventListener("lostpointercapture",e=>{if(e.target===board&&active?.id===e.pointerId)clear();},options);
 board.addEventListener("click",e=>{if(e.detail!==0&&performance.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation();suppressUntil=0;}},{...options,capture:true});
 return ()=>{clear();lifetime.abort();};
}
