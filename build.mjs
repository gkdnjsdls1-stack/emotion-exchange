import {readFileSync,writeFileSync,mkdirSync,rmSync} from "node:fs";
import {resolve} from "node:path";
const root=resolve(import.meta.dirname,".."),read=p=>readFileSync(resolve(root,p),"utf8");
const assets=Object.fromEntries(["index.html","app.js","style.css","manifest.webmanifest"].map(f=>[f,read("client/"+f)]));
for(const f of ["icon-192.png","icon-512.png"])assets[f]=readFileSync(resolve(root,"client",f)).toString("base64");
const output="const CLIENT_ASSETS="+JSON.stringify(assets)+";\n"+["catalog.js","api.js","auth.js","entry.js"].map(f=>read("worker/"+f)).join("\n");
rmSync(resolve(root,"dist"),{recursive:true,force:true});mkdirSync(resolve(root,"dist/server"),{recursive:true});
writeFileSync(resolve(root,"dist/server/index.js"),output);
console.log("Built Worker ESM with embedded mobile client");
