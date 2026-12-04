/** Only escaped inline Markdown is rendered; never insert model-provided HTML. */
const escapeHtml=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const cues=/\[(laugh|chuckle|sigh|gasp|cough|groan|sniff|clear[ _]throat|shush|advertisement|angry|crying|dramatic|fear|happy|narration|sarcastic|surprised|whispering)\]/gi;
export const displayCoachText=(text:string)=>text.replace(cues,"").replace(/ {2,}/g," ").trim();
export function coachReplyHtml(text:string){
  return escapeHtml(displayCoachText(text))
    .replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>")
    .replace(/__([^_\n]+)__/g,"<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,!?;:)]|$)/g,"$1<em>$2</em>")
    .replace(/`([^`\n]+)`/g,"<code>$1</code>");
}
export function coachSpeechText(text:string,expressive=false){
  return (expressive?text:displayCoachText(text)).replace(/\[([^\]\n]+)\]\(https?:\/\/[^\s)]+\)/g,"$1")
    .replace(/\*\*|__|`+/g,"").replace(/(^|\s)[#>*-]+\s+/gm,"$1")
    .replace(/\*([^*\n]+)\*/g,"$1").trim();
}
export type ArrowKind="suggestion"|"replay"|"mistake";
export function coachArrowPoints(from:string,to:string,flipped:boolean):{x:number;y:number}[]{
  const square=(s:string)=>{const file="abcdefgh".indexOf(s[0]),rank=Number(s[1]);return {x:(flipped?7-file:file)+.5,y:(flipped?rank-1:8-rank)+.5};};
  if(!/^[a-h][1-8]$/.test(from)||!/^[a-h][1-8]$/.test(to)||from===to)return [];
  const a=square(from),b=square(to),dx=b.x-a.x,dy=b.y-a.y;
  if(Math.abs(dx)*Math.abs(dy)===2)return [a,Math.abs(dx)===2?{x:b.x,y:a.y}:{x:a.x,y:b.y},b];
  return [a,b];
}
export function drawCoachArrow(grid:HTMLElement,from:string,to:string,flipped:boolean,kind:ArrowKind){
  grid.querySelector(".coach-move-arrow")?.remove();
  const points=coachArrowPoints(from,to,flipped);if(points.length<2)return;
  const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
  svg.setAttribute("class","coach-move-arrow");svg.setAttribute("viewBox","0 0 8 8");svg.setAttribute("aria-hidden","true");
  svg.dataset.from=from;svg.dataset.to=to;svg.dataset.kind=kind;
  const color=kind==="suggestion"?"#1465c4":kind==="mistake"?"#c53b38":"#d88b1d";
  const a=points[0],tip=points.at(-1)!,prev=points.at(-2)!,len=Math.hypot(tip.x-prev.x,tip.y-prev.y),ux=(tip.x-prev.x)/len,uy=(tip.y-prev.y)/len;
  const end={x:tip.x-ux*.34,y:tip.y-uy*.34};
  const line=[...points.slice(0,-1),end].map(p=>p.x+","+p.y).join(" ");
  for(const [stroke,width] of [["#fff8e9",".29"],[color,".19"]]){
    const p=document.createElementNS(ns,"polyline");p.setAttribute("points",line);p.setAttribute("fill","none");p.setAttribute("stroke",stroke);p.setAttribute("stroke-width",width);p.setAttribute("stroke-linecap","round");p.setAttribute("stroke-linejoin","round");svg.append(p);
  }
  const head=document.createElementNS(ns,"polygon");head.setAttribute("points",[[tip.x,tip.y],[end.x-uy*.21,end.y+ux*.21],[end.x+uy*.21,end.y-ux*.21]].map(p=>p.join(",")).join(" "));head.setAttribute("fill",color);head.setAttribute("stroke","#fff8e9");head.setAttribute("stroke-width",".055");head.setAttribute("stroke-linejoin","round");svg.append(head);
  const origin=document.createElementNS(ns,"circle");origin.setAttribute("cx",String(a.x));origin.setAttribute("cy",String(a.y));origin.setAttribute("r",".18");origin.setAttribute("fill",color);origin.setAttribute("stroke","#fff8e9");origin.setAttribute("stroke-width",".055");svg.append(origin);
  grid.append(svg);
}
