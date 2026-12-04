// Render the existing Cedar favicon silhouette and colors into installable PNGs.
// Pure Node, no runtime dependency or new image service.
import {deflateSync} from "node:zlib";
import {writeFile} from "node:fs/promises";
const shape=[[64,20],[72,31],[66,37],[76,44],[68,54],[82,66],[75,76],[80,92],[48,92],[53,76],[46,66],[60,54],[52,44],[62,37],[56,31]];
function inside(x,y,poly){let hit=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [a,b]=poly[i],[c,d]=poly[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;}return hit;}
const rounded=(x,y,left,top,width,height,r)=>{const cx=Math.max(left+r,Math.min(left+width-r,x)),cy=Math.max(top+r,Math.min(top+height-r,y));return x>=left&&x<=left+width&&y>=top&&y<=top+height&&(x-cx)**2+(y-cy)**2<=r*r;};
const mix=(a,b,t)=>a.map((n,i)=>Math.round(n+(b[i]-n)*t));
function pixel(x,y){let rgb=mix([42,29,21],[18,13,10],(x+y)/256);if(rounded(x,y,17,17,94,94,21)&&!rounded(x,y,20,20,88,88,18))rgb=[92,61,40];if(inside(x,y,shape))rgb=mix([242,214,170],[187,120,64],y/128);if(rounded(x,y,43,95,42,8,4))rgb=[233,201,154];return rgb;}
function crc(buffer){let c=0xffffffff;for(const b of buffer){c^=b;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
function chunk(type,data){const t=Buffer.from(type),length=Buffer.alloc(4),checksum=Buffer.alloc(4);length.writeUInt32BE(data.length);checksum.writeUInt32BE(crc(Buffer.concat([t,data])));return Buffer.concat([length,t,data,checksum]);}
for(const n of [192,512]){
 const rows=Buffer.alloc((1+n*3)*n),header=Buffer.alloc(13);header.writeUInt32BE(n,0);header.writeUInt32BE(n,4);header[8]=8;header[9]=2;
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const rgb=pixel((x+.5)*128/n,(y+.5)*128/n);for(let c=0;c<3;c++)rows[y*(1+n*3)+1+x*3+c]=rgb[c];}
 await writeFile("dist/cedar-icon-"+n+".png",Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",header),chunk("IDAT",deflateSync(rows)),chunk("IEND",Buffer.alloc(0))]));
}
