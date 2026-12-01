export type View = "overview"|"billing"|"progress"|"library"|"privacy"|"notifications"|"rewards"|"help"|"training"|"connections"|"notebook";
export type Row = Record<string,any>;
export interface Hub {
  root: HTMLElement;
  pane: HTMLElement;
  userId: string;
  onBack: ()=>void;
  onCoach: ()=>void;
  onSupport: ()=>void;
  onAccount: ()=>void;
  announce: (message:string)=>void;
  show: (view:View)=>void;
  get: (view:View|"export")=>Promise<Row>;
  post: (body:Row)=>Promise<Row>;
  mutate: (fn:()=>Promise<unknown>,success?:string)=>Promise<void>;
  study: (pgn?:string,colour?:"white"|"black"|"unknown")=>void;
  studyPosition: (fen:string)=>void;
}
export function h<K extends keyof HTMLElementTagNameMap>(tag:K,value="",cls=""):HTMLElementTagNameMap[K] {
  const e=document.createElement(tag);
  e.textContent=value;
  if(cls)e.className=cls;
  return e;
}
export function button(title:string,fn:()=>void,style=""):HTMLButtonElement {
  const b=h("button",title,"ch-button "+style);
  b.type="button";b.addEventListener("click",fn);
  return b;
}
export function field(title:string,type="text",value="",placeholder="") {
  const label=h("label","","ch-field"),input=h("input");
  input.type=type;input.value=value;input.placeholder=placeholder||title;
  label.append(h("small",title),input);
  return {label,input};
}
export function choice(title:string,values:Array<[string,string]>,selected="") {
  const label=h("label","","ch-field"),select=h("select");
  for(const [value,name] of values){const o=h("option",name);o.value=value;select.append(o);}
  if(selected)select.value=selected;
  label.append(h("small",title),select);
  return{label,select};
}
export function card(parent:HTMLElement,title:string,description=""):HTMLElement {
  const c=h("section","","ch-card");
  c.append(h("h2",title));
  if(description)c.append(h("p",description,"ch-muted"));
  parent.append(c);return c;
}
export function line(parent:HTMLElement,title:string,description:string,chip="") {
  const row=h("div","","ch-line"),descriptionBox=h("div");
  descriptionBox.append(h("strong",title),h("small",description));
  row.append(descriptionBox);
  if(chip)row.append(h("span",chip,"ch-chip"));
  parent.append(row);return row;
}
export function metrics(parent:HTMLElement,items:Array<[string,string,string]>) {
  const container=h("div","","ch-metrics");
  for(const [title,value,description] of items){
    const tile=h("div","","ch-metric");
    tile.append(h("small",title),h("strong",value),h("span",description));
    container.append(tile);
  }
  parent.append(container);
}
export function date(s:any):string {
  if(!s)return "Not set";
  const d=new Date(String(s));
  return Number.isNaN(d.getTime())?"Unknown":d.toLocaleString();
}
export function money(minor:any,currency="NGN"):string {
  try{return new Intl.NumberFormat("en-NG",{style:"currency",currency}).format(Number(minor||0)/100);}
  catch{return currency+" "+(Number(minor||0)/100).toFixed(2);}
}
export const val=(v:any):string=>v===null||v===undefined?"—":String(v);
export function download(filename:string,contents:string,type="text/plain") {
  const blob=new Blob([contents],{type}),url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=filename;a.style.display="none";document.body.append(a);a.click();a.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export const categories=["opening","tactics","endgame","calculation","strategy","habit"];
