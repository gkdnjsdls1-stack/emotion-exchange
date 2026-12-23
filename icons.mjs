// Programmatically draw the original monochrome exchange mark, not a third-party icon.
import {deflateSync} from "node:zlib";
import {writeFileSync} from "node:fs";
import {resolve} from "node:path";
const root=resolve(import.meta.dirname,"../client");
const table=Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
const crc=buf=>{let c=0xffffffff;for(const b of buf)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0};
const chunk=(name,data)=>{const type=Buffer.from(name),body=Buffer.concat([type,data]),out=Buffer.alloc(12+data.length);out.writeUInt32BE(data.length);body.copy(out,4);out.writeUInt32BE(crc(body),8+data.length);return out};
function pixel(x,y){
 const bg=248,a=Math.max(Math.abs(x-.5),Math.abs(y-.5)); if(a>.28)return bg; if(a>.271)return 32;
 const diamonds=[[.395,.395,33],[.605,.395,159],[.395,.605,247],[.605,.605,200]];
 for(const [cx,cy,fill] of diamonds){const d=Math.abs(x-cx)+Math.abs(y-cy);if(d<.092)return d>.081?44:fill}
 return bg
}
for(const n of [192,512]){const raw=Buffer.alloc(n*(n*3+1));for(let y=0;y<n;y++){const row=y*(n*3+1);for(let x=0;x<n;x++){let v=0;for(const a of [.25,.75])for(const b of [.25,.75])v+=pixel((x+a)/n,(y+b)/n);raw.fill(Math.round(v/4),row+1+x*3,row+4+x*3)}}const header=Buffer.alloc(13);header.writeUInt32BE(n,0);header.writeUInt32BE(n,4);header[8]=8;header[9]=2;const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",header),chunk("IDAT",deflateSync(raw)),chunk("IEND",Buffer.alloc(0))]);writeFileSync(resolve(root,`icon-${n}.png`),png)}
