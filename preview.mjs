// Local-only QA preview. Never deploy this adapter; Wrangler uses the real D1 binding.
import "./build.mjs";
import {createServer} from "node:http";
import {createDB} from "./d1-shim.mjs";
import {randomBytes} from "node:crypto";
const worker=(await import("../dist/server/index.js")).default;
const args=process.argv.slice(2),flag=(name,def)=>args.includes(name)?args[args.indexOf(name)+1]:def,port=+flag("--port","4173"),host=flag("--host","127.0.0.1");
const DB=createDB(),AUTH_PEPPER=randomBytes(32).toString("hex"),ADMIN_CLAIM_CODE=randomBytes(32).toString("hex");
createServer(async(req,res)=>{try{const headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v!==undefined)headers.set(k,Array.isArray(v)?v.join(","):v);const origin=headers.get("origin");const localOrigin=origin&&/^http:\/\/(?:127\.0\.0\.1|localhost|terminal\.local)(?::\d+)?$/.test(origin)?origin:"http://"+(req.headers.host||"127.0.0.1:"+port);const url=new URL(req.url,localOrigin);const chunks=[];for await(const chunk of req)chunks.push(chunk);const init={method:req.method,headers};if(chunks.length)init.body=Buffer.concat(chunks);const response=await worker.fetch(new Request(url,init),{DB,AUTH_PEPPER,ADMIN_CLAIM_CODE});res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()))}catch(e){res.writeHead(500);res.end("Local preview error")}}).listen(port,host,()=>console.log("Local preview running (in-memory; resets on restart)"));
