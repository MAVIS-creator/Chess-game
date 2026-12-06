/**
 * Fast deterministic Cedar palette audit. Guarantees chosen text/surface
 * token pairs meet WCAG AA normal-text contrast without screenshot or network.
 * This DOES NOT replace rendered browser accessibility testing.
 */
import fs from "node:fs";
const pairs=[
  ["Stitch body text", "#183747", "#F5F8FA",4.5],
  ["Stitch muted match labels", "#4A6575", "#F5F8FA",4.5],
  ["Stitch selected side", "#0B4A37", "#E6F4EF",4.5],
  ["Stitch primary action", "#FFFFFF", "#13795B",4.5],
  ["Standard muted label","#435f70","#ffffff",4.5],
  ["Muted on cool card","#435f70","#edf6fb",4.5],
  ["Muted on pale green","#435f70","#e9f8f0",4.5],
  ["Admin/helper text","#445f70","#ffffff",4.5],
  ["Public supporting text","#45616f","#ffffff",4.5],
  ["Green primary button text","#ffffff","#127d55",4.5],
  ["Blue secondary button text","#ffffff","#1768ab",4.5],
  ["Green link on white","#11734e","#ffffff",4.5],
  ["Pending bank review text","#79560e","#ffffff",4.5],
  ["Danger text on white","#a73444","#ffffff",4.5],
  ["Dark body text","#e4f0e9","#101d19",4.5],
  ["Dark muted text","#b5c9bf","#192b24",4.5],
  ["Dark green accent","#80d9a9","#203b30",4.5],
  ["Dark blue accent","#91cafa","#20353f",4.5],
  ["Dark danger","#ffb2a9","#402725",4.5],
  ["Dark warning","#f7cf83","#3d3221",4.5]
];
function luminance(hex){
  const cleaned=hex.replace("#","");
  const channels=[0,2,4].map(i=>parseInt(cleaned.slice(i,i+2),16)/255);
  return channels.map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4)
    .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
}
function contrast(foreground,background){
  const a=luminance(foreground),b=luminance(background);
  return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}
let failures=0;
for(const [label,ink,paper,min] of pairs){
  const actual=contrast(ink,paper);
  if(actual<min){
    console.error("FAIL:",label,actual.toFixed(2),"<",min);failures++;
  }
}
const cssPaths=[
 "src/public/public.css","src/hub/cedarHub.css",
 "src/admin/cedarAdmin.css","src/support/cedarSupport.css",
 "src/coach/coach.css","src/cedarTheme.css"
];
for(const path of cssPaths){
 const css=fs.readFileSync(path,"utf8");
 if(!css.includes("#435f70")&&!css.includes("#445f70")&&
    !css.includes("#45616f")&&!css.includes("#425f6f")){
  console.error("FAIL: missing readable helper text rules in "+path);
  failures++;
 }
}
if(failures){console.error("Cedar contrast-token test failed ("+failures+")");process.exit(1);}
console.log("Cedar: all "+pairs.length+" sample light and dark theme contrast pairs pass WCAG AA normal text. Live browser checks still required.");
