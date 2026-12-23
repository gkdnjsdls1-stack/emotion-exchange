import test from "node:test";import assert from "node:assert/strict";import {createHash} from "node:crypto";import {createDB} from "../scripts/d1-shim.mjs";import worker from "../dist/server/index.js";
const AUTH_PEPPER="test-only-secret-abcdefghijklmnopqrstuvwxyz-0123456789";
const ADMIN_CLAIM_CODE="test-only-admin-0123456789-abcdefghijklmnopqrstuvwxyz";
function fixture(){
 const DB=createDB(),env={DB,AUTH_PEPPER,ADMIN_CLAIM_CODE},users={},cookies={},recoveries={};
 async function raw(path,body,cookie,extra={}){
  const headers=new Headers(extra);if(cookie)headers.set("Cookie",cookie);if(body!==undefined)headers.set("Content-Type","application/json");
  const r=await worker.fetch(new Request("https://exchange.test/api/"+path,{method:body===undefined?"GET":"POST",headers,body:body===undefined?undefined:JSON.stringify(body)}),env);
  return {status:r.status,cookie:r.headers.get("Set-Cookie")?.split(";")[0],...await r.json()}
 }
 async function request(user,path,body){
  if(user&&!cookies[user]){
   const signup=await raw("auth/signup",{},null);assert.equal(signup.status,201);cookies[user]=signup.cookie;recoveries[user]=signup.recovery;
   users[user]=DB.sqlite.prepare("SELECT id FROM identities ORDER BY rowid DESC LIMIT 1").get().id;
   if(user==="owner")assert.equal((await raw("auth/claim",{code:ADMIN_CLAIM_CODE},cookies[user])).status,200);
  }
  return raw(path,body,cookies[user])
 }
 return {DB,request,raw,users,cookies,recoveries,env}
}
const submission={name:"오후의 가벼운 발걸음",story:"퇴근길에 작은 화분을 보고 오래 걸었던 골목의 잔잔한 기억이 떠오른 이야기입니다.",color:"#88BB99",shape:1,consent:true};
test("shared market, moderator gating, account funds, sealed story, one-copy checkout, reporting",async()=>{const {request,DB}=fixture();
 assert.equal((await request(null,"state")).signedIn,false);assert.equal((await request(null,"submit",submission)).status,401);
 assert.equal((await request("seller","submit",{...submission,story:"씨발 ".repeat(15)})).status,400);
 assert.equal((await request("seller","submit",submission)).status,200);
 const before=await request("buyer","state");assert(!before.catalog.some(x=>x.name===submission.name));assert.equal((await request("seller","state")).balance,1000);
 assert.equal((await request("buyer","admin")).status,403);
 assert.equal((await request("buyer","moderate",{id:"bogus",decision:"approve"})).status,403);
 const admin=await request("owner","admin");assert.equal(admin.pending.length,1);
 const id=admin.pending[0].id;assert.equal((await request("owner","moderate",{id,decision:"approve"})).status,200);
 assert.equal((await request("seller","state")).balance,1030);
 await request("owner","moderate",{id,decision:"approve"});assert.equal((await request("seller","state")).balance,1030);
 const listing=(await request("buyer","state")).catalog.find(x=>x.name===submission.name);assert(listing);assert(!("story" in listing));assert(!("creator" in listing));
 assert.equal((await request("seller","checkout",{orderId:"self",items:[{id:listing.id,price:listing.price}]})).status,409);
 const purchase=await request("buyer","checkout",{orderId:"buy1",items:[{id:listing.id,price:listing.price}]});assert.equal(purchase.status,200);assert.equal(purchase.receipt.total,listing.price);assert(!JSON.stringify(purchase).includes(submission.story));
 assert.equal((await request("seller","state")).balance,1030+Math.floor(listing.price*.7));
 assert.equal((await request("buyer","state")).balance,1000-listing.price);
 assert.equal((await request("buyer","checkout",{orderId:"buy1",items:[{id:listing.id,price:listing.price}]})).status,200);
 assert.equal((await request("buyer2","checkout",{orderId:"buy2",items:[{id:listing.id,price:listing.price}]})).status,409);
 assert(!((await request("buyer2","state")).catalog.some(x=>x.id===listing.id)));
 const h=(await request("buyer","state")).inventory[0];assert.equal(h.color,submission.color.toUpperCase());assert(!JSON.stringify(h).includes(submission.story));
 assert.equal((await request("buyer","story?id="+h.uid)).status,404);
 assert.equal((await request("buyer2","use",{id:h.uid})).status,409);
 const used=await request("buyer","use",{id:h.uid});assert.equal(used.story,submission.story);
 assert.equal((await request("buyer","story?id="+h.uid)).story,submission.story);
 assert.equal((await request("buyer","report",{holdingId:h.uid,reason:"개인정보"})).status,200);
 assert.equal((await request("owner","admin")).reports.length,1);
 await request("owner","moderate",{id,decision:"remove"});assert.equal((await request("buyer","story?id="+h.uid)).available,false);
 DB.sqlite.close()});
test("72h system acquisition, registration limit, no duplicate rewards, price changes, mix, sell, palette",async()=>{const {request,DB}=fixture();
 await request("seller","submit",submission);const [{id}]=(await request("owner","admin")).pending;await request("owner","moderate",{id,decision:"approve"});DB.sqlite.prepare("UPDATE listings SET approved_at=? WHERE id=?").run(Date.now()-4*86400000,id);
 let s=await request("seller","state");assert.equal(s.balance,1060);assert.equal(s.ownListings[0].auto_acquired,1);assert.equal((await request("seller","state")).balance,1060);
 const st=await request("buyer","state");const listing=st.catalog.find(x=>x.name===submission.name);
 await request("buyer","checkout",{orderId:"autoBuy",items:[{id:listing.id,price:listing.price}]});assert.equal((await request("seller","state")).balance,1060);
 for(let i=0;i<2;i++)assert.equal((await request("seller","submit",{...submission,name:"등록 감정 "+i})).status,200);
 assert.equal((await request("seller","submit",{...submission,name:"네번째 감정"})).status,429);
 const q=await request("buyer","state");let joy=q.catalog.find(e=>e.name==="기쁨"),sad=q.catalog.find(e=>e.name==="슬픔");
 const paid=await request("buyer","checkout",{orderId:"mixBuy",items:[{id:joy.id,price:joy.price},{id:sad.id,price:sad.price}]});assert.equal(paid.status,200);
 const owns=(await request("buyer","state")).inventory;const a=owns.find(e=>e.name==="기쁨"),b=owns.find(e=>e.name==="슬픔");
 assert.equal((await request("buyer","mix",{a:a.uid,b:a.uid,ratio:50})).status,400);
 assert.equal((await request("buyer","mix",{a:a.uid,b:b.uid,ratio:50})).status,200);
 let result=(await request("buyer","state"));let mixed=result.inventory.find(x=>x.name==="애틋함");assert(mixed);assert(!result.inventory.some(e=>e.uid===a.uid));assert.equal((await request("buyer","resell",{id:mixed.uid})).status,200);result=await request("buyer","state");assert(!result.inventory.some(e=>e.uid===mixed.uid));assert.equal(result.palette.find(e=>e.color===mixed.color).active,false);
 DB.sqlite.close()});
test("insufficient balance atomic and stale quote rejected",async()=>{const {request,DB,users}=fixture();let s=await request("buyer","state"),e=s.catalog.find(x=>x.name==="기쁨");DB.sqlite.prepare("UPDATE accounts SET balance=0 WHERE id=?").run(users.buyer);assert.equal((await request("buyer","checkout",{orderId:"poor",items:[{id:e.id,price:e.price}]})).status,409);assert.equal((await request("buyer","state")).inventory.length,0);assert.equal(DB.sqlite.prepare("SELECT count(*) n FROM actions").get().n,0);assert.equal((await request("buyer","checkout",{orderId:"badprice",items:[{id:e.id,price:e.price-1}]})).status,409);DB.sqlite.close()});
test("public browsing, secret-code accounts, cross-device sync, forged identity denied, session rotation and CSRF",async()=>{
 const {DB,request,raw,users,cookies,recoveries}=fixture();
 const anonymous=await raw("state",undefined,null,{"oai-authenticated-user-id":"forged","oai-authenticated-user-email":"owner@example.test"});
 assert.equal(anonymous.signedIn,false);
 assert.equal((await raw("submit",submission,null,{"oai-authenticated-user-id":"forged"})).status,401);
 const signed=await request("buyer","state");assert.equal(signed.signedIn,true);
 assert(recoveries.buyer.startsWith("EEO-"));assert(!DB.sqlite.prepare("SELECT recovery_hash FROM identities WHERE id=?").get(users.buyer).recovery_hash.includes(recoveries.buyer));
 const second=await raw("auth/login",{code:recoveries.buyer});assert.equal(second.status,200);assert.notEqual(second.cookie,cookies.buyer);
 const e=signed.catalog.find(e=>e.name==="기쁨");await request("buyer","checkout",{orderId:"device1",items:[{id:e.id,price:e.price}]});
 const device2=await raw("state",undefined,second.cookie);assert.equal(device2.inventory.length,1);assert.equal(device2.balance,1000-e.price);
 assert.equal((await raw("submit",submission,cookies.buyer,{"Origin":"https://malicious.test","Sec-Fetch-Site":"cross-site"})).status,403);
 assert.equal((await raw("auth/claim",{code:"incorrect"},cookies.buyer)).status,403);
 await request("owner","state");assert.equal((await raw("auth/claim",{code:ADMIN_CLAIM_CODE},cookies.buyer)).status,409);
 const rotate=await raw("auth/rotate",{},cookies.buyer);assert.equal(rotate.status,200);assert.notEqual(rotate.recovery,recoveries.buyer);
 assert.equal((await raw("state",undefined,second.cookie)).signedIn,false);
 assert.equal((await raw("auth/login",{code:recoveries.buyer})).status,401);
 assert.equal((await raw("auth/login",{code:rotate.recovery})).status,200);
 await raw("auth/logout",{},cookies.buyer);assert.equal((await raw("state",undefined,cookies.buyer)).signedIn,false);DB.sqlite.close()
});

test("free-form names, exact-name quotes, privacy, and stock on mobile",async()=>{
 const {DB,request,env}=fixture();
 let initial=await request(null,"state");
 assert.equal(initial.accountReady,true);
 assert(initial.quotes.every(q=>!("color" in q)));
 assert(initial.catalog.every(e=>e.color==="#A0A0A0"));
 let originalCalm=initial.quotes.find(q=>q.id==="calm");
 await request("seller","submit",{...submission,name:"지루함"});
 await request("seller","submit",{...submission,name:"  지루함  ",category:"calm"});
 const long="지루함이 사라진 순간 처음 느껴보는 아주 낯설고 이름 붙이기 어려운 마음";
 await request("seller","submit",{...submission,name:long});
 assert(!(await request(null,"state")).quotes.some(q=>q.name==="지루함"||q.name===long));
 for(const row of (await request("owner","admin")).pending) await request("owner","moderate",{id:row.id,decision:"approve"});
 const s=await request("buyer","state"),q=s.quotes.find(q=>q.name==="지루함");
 assert.equal(q.id,"name:지루함");assert.equal(q.supply,2);assert.equal(q.list,2);
 assert.equal(s.quotes.find(q=>q.name===long).supply,1);
 assert.equal(s.quotes.find(q=>q.id==="calm").index,originalCalm.index);
 const e=s.catalog.find(e=>e.name==="지루함");assert.equal(e.price,q.index);assert.equal(e.color,"#A0A0A0");
 assert.equal((await request("buyer","checkout",{orderId:"customname",items:[{id:e.id,price:e.price}]})).status,200);
 const next=await request("buyer","state"),nextQuote=next.quotes.find(q=>q.name==="지루함");
 assert.equal(nextQuote.buy,1);assert.equal(nextQuote.supply,1);assert(nextQuote.index>q.index);
 assert.equal(next.inventory[0].color,submission.color);
 const longId=(await request("seller","state")).ownListings.find(x=>x.name===long).id;
 await request("seller","withdraw",{id:longId});
 assert(!(await request(null,"state")).quotes.some(q=>q.name===long));
 delete env.AUTH_PEPPER;assert.equal((await request(null,"state")).accountReady,false);
 DB.sqlite.close()
});

test("purchased store colors are account-private, persist after opening and revert after selling every copy",async()=>{
 const {DB,request,raw,cookies,recoveries}=fixture();
 const find=(s,id)=>s.catalog.find(e=>e.id===id);
 let s=await request("collector","state"),joy=find(s,"B0001"),calm=find(s,"B0002");
 assert.equal(joy.color,"#A0A0A0");assert.equal(joy.revealed,false);
 assert.equal((await request("collector","checkout",{orderId:"colors",items:[{id:joy.id,price:joy.price},{id:calm.id,price:calm.price},{id:calm.id,price:calm.price}]})).status,200);
 s=await request("collector","state");
 assert.equal(find(s,joy.id).color,"#F2C94C");assert.equal(find(s,joy.id).revealed,true);assert.equal(find(s,calm.id).color,"#8BBFAE");
 assert.equal(find(s,"B0003").color,"#A0A0A0");
 assert.equal(find(await request("other","state"),joy.id).revealed,false);
 assert.equal(find(await request(null,"state"),joy.id).color,"#A0A0A0");
 const j=s.inventory.find(e=>e.id===joy.id),copies=s.inventory.filter(e=>e.id===calm.id);
 assert.equal((await request("collector","use",{id:j.uid})).status,200);
 assert.equal(find(await request("collector","state"),joy.id).revealed,true);
 await request("collector","resell",{id:copies[0].uid});
 assert.equal(find(await request("collector","state"),calm.id).revealed,true);
 await request("collector","resell",{id:copies[1].uid});
 s=await request("collector","state");assert.equal(find(s,calm.id).revealed,false);assert.equal(find(s,calm.id).color,"#A0A0A0");assert.equal(find(s,joy.id).revealed,true);
 const login=await raw("auth/login",{code:recoveries.collector});assert.equal(login.status,200);
 s=await raw("state",undefined,login.cookie);assert.equal(find(s,joy.id).color,"#F2C94C");
 DB.sqlite.close()
});
test("100 limited editions: 3 rotate at Monday midnight KST, stable dates, calendar editions preserved",async()=>{
 const {DB,request}=fixture(),original=Date.now,day=86400000,week=7*day;
 let ts=Date.UTC(2026,11,20,15);Date.now=()=>ts;
 const weekly=s=>s.catalog.filter(e=>e.weeklyEdition);
 try{
  const seen=new Set(),names=new Set(),firstStart=ts;
  for(let i=0;i<32;i++){
   ts=firstStart+i*week;const s=await request(null,"state"),items=weekly(s);assert.equal(items.length,3);
   assert.equal(new Set(items.map(e=>e.id)).size,3);assert(items.every(e=>e.availableUntil===ts+week&&e.color==="#A0A0A0"&&e.desc));
   for(const e of items){seen.add(e.id);names.add(e.name)}
   ts+=week-1;const last=weekly(await request(null,"state"));assert.deepEqual(last.map(e=>e.id),items.map(e=>e.id));
   ts+=1;const next=weekly(await request(null,"state"));assert(next.every(e=>!items.some(old=>old.id===e.id)))
  }
  assert.equal(seen.size,95);assert.equal(names.size,95);
  ts=Date.UTC(2026,11,20,14,59);let s=await request(null,"state");
  assert(s.catalog.some(e=>e.id==="S0006"));assert(s.catalog.some(e=>e.id==="S0003"));assert(s.catalog.some(e=>e.id==="S0007"));
  ts=Date.UTC(2026,11,20,15);s=await request(null,"state");
  assert(s.catalog.some(e=>e.id==="S0002"));assert(!s.catalog.some(e=>e.id==="S0006"));
  ts=Date.UTC(2026,11,24,15);assert((await request(null,"state")).catalog.some(e=>e.id==="S0005"));
  ts=Date.UTC(2027,1,28,15);s=await request(null,"state");assert(!s.catalog.some(e=>["S0003","S0007"].includes(e.id)));
  // An edition purchased before its sale ends stays intact in the buyer's inventory.
  ts=firstStart;const item=weekly(await request("buyer","state"))[0];
  assert.equal((await request("buyer","checkout",{orderId:"limited-edition",items:[{id:item.id,price:item.price}]})).status,200);
  ts=firstStart+week;assert(!(await request("buyer","state")).catalog.some(e=>e.id===item.id));
  const own=(await request("buyer","state")).inventory.find(e=>e.id===item.id);assert(own);assert.equal(own.name,item.name);assert.notEqual(own.color,"#A0A0A0");
  assert.equal((await request("buyer","checkout",{orderId:"expired",items:[{id:item.id,price:item.price}]})).status,409);
 }finally{Date.now=original;DB.sqlite.close()}
});

test("first base joy purchase raises its price by only 1 E; mixing returns the canonical saved bottle",async()=>{
 const {request,DB}=fixture();
 try{
  const before=await request("mixer","state"),joy=before.catalog.find(e=>e.id==="B0001"),sad=before.catalog.find(e=>e.name==="슬픔");
  assert.equal(joy.price,50);
  assert.equal((await request("mixer","checkout",{orderId:"first-joy",items:[{id:joy.id,price:joy.price},{id:sad.id,price:sad.price}]})).status,200);
  const next=await request("mixer","state");
  assert.equal(next.catalog.find(e=>e.id===joy.id).price,51);
  const a=next.inventory.find(e=>e.id===joy.id),b=next.inventory.find(e=>e.id===sad.id);
  const result=await request("mixer","mix",{a:a.uid,b:b.uid,ratio:50,name:"애틋함"});
  assert.equal(result.status,200);assert.equal(result.emotion.uid,result.id);assert.equal(result.emotion.name,"애틋함");
  assert.equal(result.emotion.shape,(a.shape+b.shape+1)%7);assert.equal(result.emotion.components.join("|"),"기쁨|슬픔");
  const after=await request("mixer","state");
  assert.equal(after.inventory.length,1);assert.deepEqual(after.inventory[0],result.emotion);
  assert.equal(after.balance,next.balance+30);assert.equal(result.discovery.first,true);assert.equal(result.discovery.reward,30);
  assert.equal((await request("mixer","mix",{a:a.uid,b:b.uid,ratio:50})).status,409);
  assert.equal((await request("mixer","state")).inventory.length,1);
 }finally{DB.sqlite.close()}
});

test("mix client starts a single transaction immediately and shows the saved-result sheet after animation",async()=>{
 const {readFileSync}=await import("node:fs"),{runInNewContext}=await import("node:vm");
 const source=readFileSync(new URL("../client/app.js",import.meta.url),"utf8");
 const elements=new Map(),calls=[],frames=[],draws=[],timers=[];let finishMix,openedProof;
 const make=(extra={})=>({value:"",innerHTML:"",textContent:"",isConnected:true,hidden:false,disabled:false,...extra});
 for(const id of ["#app","#previewA","#previewB","#ratioA","#ratioB","#mixPreview"])elements.set(id,make());
 elements.set("#mixA",make({value:"a"}));elements.set("#mixB",make({value:"b"}));elements.set("#ratio",make({value:"50"}));elements.set("#customName",make());
 const dialog=make({open:false,scrollTop:90});elements.set("#dialog",dialog);
 const a={uid:"a",id:"B1",name:"기쁨",shape:0,color:"#F2C94C",ml:30},b={uid:"b",id:"B2",name:"슬픔",shape:1,color:"#7799CC",ml:30};
 const saved={uid:"result",id:"M1",name:"나만의 애틋함",desc:"행복했던 순간이 지나갔음을 알 때의 마음.",shape:2,color:"#b5b18c",ml:30},proof={id:"MIX-result",kind:"mix",items:[saved],inputs:[{name:a.name,ratio:50},{name:b.name,ratio:50}],total:0};
 const context={
  state:{inventory:[a,b],quotes:[],signedIn:true},route:"mix",mixDraft:null,busy:false,invTab:"",
  $:id=>elements.get(id),title:()=>"",authNotice:()=>"",esc:String,uid:()=>"preview",bottle:e=>'<canvas data-uid="'+e.uid+'"></canvas>',paintAll:()=>{},
  modalHead:s=>"<header>"+s+"</header>",modal:html=>{dialog.open=true;dialog.innerHTML=html;for(const match of html.matchAll(/id="([^"]+)"/g))elements.set("#"+match[1],make());elements.set("#dialog .close",make());if(html.includes('id="customName"'))elements.get("#customName").value="애틋함"},
  closeDialog:()=>{dialog.open=false},navigate:route=>{context.route=route;dialog.open=false},toast:msg=>{throw Error(msg)},refreshHeader:()=>{},
  renderCanvas:(canvas,emotion,active,opts)=>draws.push({canvas,emotion,active,opts}),performance:{now:()=>100},reduceMotion:false,requestAnimationFrame:fn=>frames.push(fn),setTimeout:fn=>timers.push(fn),
  api:async(path,data)=>{calls.push({path,data});return new Promise(resolve=>{finishMix=()=>resolve({id:saved.uid,emotion:saved,receipt:proof})})},
  refresh:async()=>{context.state.inventory=[saved]},receipt:r=>{openedProof=r}
 };
 runInNewContext(source.slice(source.indexOf("function rgb("),source.indexOf("// Glass rendering:"))+"\nmix();",context);
 assert(!elements.get("#app").innerHTML.includes('id="mixBottle"'));
 assert(elements.get("#app").innerHTML.includes("원료 두 병이 사용되고"));
 elements.get("#customName").value=saved.name;const promise=elements.get("#mixPreview").onclick();
 assert(dialog.open);assert(dialog.innerHTML.includes("조제 중"));assert.equal(dialog.scrollTop,0);assert(dialog.innerHTML.includes("mix-result-art"));
 assert.equal(calls.length,1);assert.equal(calls[0].data.name,saved.name);assert.equal(elements.get("#mixPreview").disabled,true);
 await elements.get("#mixPreview").onclick();assert.equal(calls.length,1);
 frames.shift()(1600);assert.equal(draws.at(-1).opts.fill,1);assert.equal(draws.at(-1).opts.mixProgress,1);
 timers.shift()();finishMix();await promise;
 assert.equal(calls.length,1);assert.equal(context.state.inventory.length,1);assert.equal(context.route,"inventory");assert(dialog.open);assert(dialog.innerHTML.includes("조제 결과"));assert(dialog.innerHTML.includes(saved.name));assert(dialog.innerHTML.includes('data-uid="result"'));
 assert(!dialog.innerHTML.includes("등록 및 보관"));assert(dialog.innerHTML.includes("조제 인수증 보기"));elements.get("#showMixReceipt").onclick();assert.equal(openedProof,proof);
 elements.get("#viewMix").onclick();assert(!dialog.open);
});

test("shared discoveries, one-time reward, private custom names, chained recipes, and enhanced receipts",async()=>{
 const {request,DB}=fixture();
 async function buy(user,names,id){
  const s=await request(user,"state"),items=names.map(name=>{const item=s.catalog.find(e=>e.name===name);assert(item,name);return {id:item.id,price:item.price}});
  const purchase=await request(user,"checkout",{orderId:id,items});assert.equal(purchase.status,200);assert(purchase.receipt.items.every(x=>Number.isInteger(x.shape)&&x.desc&&x.kind));assert(!JSON.stringify(purchase.receipt).includes("creator"));
  const next=await request(user,"state");return next.inventory.filter(e=>e.purchaseId===id)
 }
 try{
  const empty=await request(null,"state");assert.equal(empty.catalog.filter(e=>e.kind==="discovered").length,0);assert(empty.discoveryTotal>=15);
  const [joy,calm]=await buy("first",["기쁨","평온"],"first-full"),pre=await request("first","state");
  const result=await request("first","mix",{a:joy.uid,b:calm.uid,ratio:50});
  assert.equal(result.status,200);assert.equal(result.emotion.name,"충만함");assert.equal(result.discovery.first,true);assert.equal(result.discovery.reward,30);assert(result.emotion.scene.text.includes("햇살"));
  const signed=await request("first","state"),pub=await request(null,"state"),def=pub.catalog.find(e=>e.name==="충만함");
  assert.equal(signed.balance,pre.balance+30);assert.equal(def.kind,"discovered");assert.equal(def.color,"#A0A0A0");assert.equal(def.revealed,false);assert(!("discoverer" in def));assert(!("sourceIds" in def));assert.equal(signed.catalog.find(e=>e.id===def.id).revealed,true);
  const others=await buy("second",["충만함","그리움"],"chained"),chain=await request("second","mix",{a:others[0].uid,b:others[1].uid,ratio:50});
  assert.equal(chain.emotion.name,"충만한 아쉬움");assert.equal(chain.discovery.first,true);
  assert((await request(null,"state")).catalog.some(e=>e.name==="충만한 아쉬움"));
  const repeat=await buy("second",["기쁨","평온"],"repeat-full"),beforeRepeat=await request("second","state");
  const repeated=await request("second","mix",{a:repeat[0].uid,b:repeat[1].uid,ratio:50});
  assert.equal(repeated.discovery.first,false);assert.equal(repeated.discovery.reward,0);assert.equal((await request("second","state")).balance,beforeRepeat.balance);
  assert.equal((await request(null,"state")).catalog.filter(e=>e.name==="충만함").length,1);
  const own=await buy("second",["기쁨","평온"],"private"),privateMix=await request("second","mix",{a:own[0].uid,b:own[1].uid,ratio:50,name:"나만의 비공개 일요일"});
  assert.equal(privateMix.discovery,null);assert(!(await request(null,"state")).catalog.some(e=>e.name===privateMix.emotion.name));
  const used=await request("second","use",{id:privateMix.id});assert(used.emotion.scene.text);assert.equal(used.emotion.scene.heading,"나만의 비공개 일요일");
  const unknown=await buy("second",["슬픔","호기심"],"unknown"),custom=await request("second","mix",{a:unknown[0].uid,b:unknown[1].uid,ratio:50});
  assert.equal(custom.discovery,null);assert(custom.emotion.desc.includes("슬픔"));assert(custom.emotion.desc.includes("호기심"));assert(custom.emotion.scene.text.includes("슬픔"));assert(custom.emotion.scene.text.includes("호기심"));
 }finally{DB.sqlite.close()}
});

test("legacy migration recognizes the earliest completed canonical recipe only once",async()=>{
 const {DatabaseSync}=await import("node:sqlite"),{readFileSync}=await import("node:fs");
 const sqlite=new DatabaseSync(":memory:");
 try{
  sqlite.exec(readFileSync(new URL("../migrations/0001_exchange.sql",import.meta.url),"utf8"));
  sqlite.exec("INSERT INTO accounts(id,created_at) VALUES('old',1),('later',2)");
  const statement=sqlite.prepare("INSERT INTO holdings(id,user_id,emotion_json,category,name,color,paid,acquired_at,status) VALUES(?,?,?,?,?,?,?,?,?)");
  const payload=JSON.stringify({kind:"mixed",name:"충만함",components:["기쁨","평온"],property:"혼합액 · 50:50",scene:null});
  statement.run("first","old",payload,"name:충만함","충만함","#aaabbb",50,3,"used");
  statement.run("second","later",payload,"name:충만함","충만함","#aaabbb",50,7,"active");
  statement.run("private","old",JSON.stringify({kind:"mixed",name:"비공개",components:["기쁨","평온"]}),"name:비공개","비공개","#aaabbb",50,8,"active");
  sqlite.exec(readFileSync(new URL("../migrations/0003_discoveries.sql",import.meta.url),"utf8"));
  assert.equal(sqlite.prepare("SELECT count(*) n FROM discoveries").get().n,1);assert.equal(sqlite.prepare("SELECT discoverer FROM discoveries").get().discoverer,"old");
  assert.equal(sqlite.prepare("SELECT balance FROM accounts WHERE id='old'").get().balance,1030);
  assert.equal(sqlite.prepare("SELECT balance FROM accounts WHERE id='later'").get().balance,1000);
  sqlite.exec("INSERT OR IGNORE INTO discoveries(name,discoverer,first_holding_id,discovered_at) VALUES('충만함','later','second',9)");
  assert.equal(sqlite.prepare("SELECT balance FROM accounts WHERE id='later'").get().balance,1000);
 }finally{sqlite.close()}
});

test("codex records, use-experience return button, and receipt export render the intended data",async()=>{
 const {readFileSync}=await import("node:fs"),{runInNewContext}=await import("node:vm");
 const source=readFileSync(new URL("../client/app.js",import.meta.url),"utf8");
 const found={id:"D0003",name:"충만함",kind:"discovered",desc:"지금이 충분한 마음.",color:"#BFC17D",shape:2,ml:30,price:100,components:["기쁨","평온"],discoveredAt:123,scene:{heading:"지금 가진 것으로 충분하다",text:"햇살과 차 한 잔.",caption:"작은 충분함."}};
 const elements=new Map();
 const $=id=>{if(!elements.has(id))elements.set(id,{value:"",innerHTML:""});return elements.get(id)};
 let html="",navigated="",drawn=[],printed=[];
 const mockCanvas=()=>{const ctx={measureText:s=>({width:String(s).length*20}),fillText:s=>printed.push(s),fillRect(){},strokeRect(){},setLineDash(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},drawImage(){drawn.push("bottle")}};return {getContext:()=>ctx,width:0,height:0}};
 const context={state:{catalog:[found],discoveryTotal:29,inventory:[]},renderedCatalog:"",codexMode:"discovered",codexQuery:"",title:(_,h)=>h,
  $, $$:()=>[],esc:String,bottle:e=>"<canvas>"+e.name+"</canvas>",paintAll(){},dateStr:()=>"2026. 12. 23.",fmt:n=>n+" E",lastReceipt:null,
  document:{createElement:mockCanvas},renderCanvas(){},modalHead:s=>"<header>"+s+"</header>",modal:s=>{html=s},stopSession(){},navigate:s=>{navigated=s},filter:"한정 감정",query:"검색",searchOpen:true,sort:"low",scenes:{},saveReceipt(){}};
 runInNewContext(source.slice(source.indexOf("function codex()"),source.indexOf("function palette()"))+"\ncodex();",context);
 assert($("#app").innerHTML.includes("감정 도감"));assert($("#codexList").innerHTML.includes("충만함"));assert($("#codexList").innerHTML.includes("기쁨 + 평온"));
 runInNewContext(source.slice(source.indexOf("function experience(e)"),source.indexOf("function storyExperience"))+"\nexperience(state.catalog[0]);",context);
 assert(html.includes("햇살과 차 한 잔"));assert(html.includes("상점으로 돌아가기"));$("#returnToStore").onclick();assert.equal(navigated,"market");assert.equal(context.filter,"전체");
 context.r={id:"receipt1",time:123,total:100,items:[found],advice:["테스트 조합 안내"]};
 runInNewContext(source.slice(source.indexOf("function receipt(r,"),source.indexOf("async function saveReceipt"))+"\nreceipt(r);var output=receiptCanvas(r);",context);
 assert(html.includes("감정 인수증"));assert(html.includes("지금이 충분한 마음"));assert(html.includes("30 mL"));assert(html.includes("100 E"));assert(html.includes("테스트 조합 안내"));
 assert.equal(context.output.width,1080);assert(context.output.height>=1350);assert(printed.includes("감정 인수증"));assert(printed.includes("충만함"));assert.equal(drawn.length,1);
 context.r={...context.r,id:"MIX-ABCDEFGH",kind:"mix",total:0,reward:30,inputs:[{name:"기쁨",ratio:55,color:"#f2c94c"},{name:"평온",ratio:45,color:"#8bbfae"}]};
 runInNewContext("receipt(r);var mixedExport=receiptCanvas(r);",context);
 assert(html.includes("조제 인수증"));assert(html.includes("기쁨"));assert(html.includes("55%"));assert(html.includes("45%"));assert(html.includes("최초 발견 보상"));assert(html.includes("+30 E"));assert(html.includes("추가 조제 비용"));
 assert(printed.includes("조제 인수증"));assert(printed.includes("55%"));assert(printed.includes("+30 E"));assert.equal(context.mixedExport.width,1080);
 context.r={id:"REG-ABCDEF123",listingId:"ABCDEF123",kind:"registration",time:234,submittedAt:123,total:30,items:[{...found,name:"직접 이름 붙인 감정",desc:"관리자 검수를 거쳐 등록된 감정입니다."}]};
 printed=[];runInNewContext("receipt(r);var regExport=receiptCanvas(r);",context);
 assert(html.includes("감정 등록증"));assert(html.includes("승인 일시"));assert(html.includes("등록 번호 R-ABCDEF12"));assert(html.includes("+30 E"));assert(html.includes("제출 일시"));assert(printed.includes("감정 등록증"));assert(printed.includes("등록 보상"));assert(printed.includes("+30 E"));assert.equal(context.regExport.width,1080);
 context.r={...context.r,id:"SALE-ABCDEF123",kind:"sale",settlement:"buyer",gross:89,total:62};
 printed=[];runInNewContext("receipt(r);var saleExport=receiptCanvas(r);",context);
 assert(html.includes("매각 확인증"));assert(html.includes("실제 판매가"));assert(html.includes("89 E"));assert(html.includes("+62 E"));assert(html.includes("70%"));assert(printed.includes("매각 확인증"));assert(printed.includes("+62 E"));assert(printed.includes("89 E"));assert.equal(context.saleExport.width,1080);
 context.r={...context.r,settlement:"auto",gross:undefined,total:30};
 printed=[];runInNewContext("receipt(r);receiptCanvas(r);",context);
 assert(html.includes("거래소 자동 매입"));assert(!html.includes("실제 판매가"));assert(printed.includes("거래소 자동 매입"));assert(printed.includes("+30 E"));assert(!printed.includes("70%"));
});

test("mix receipts record materials, ratio, result and earned reward; remain readable after use and support legacy results",async()=>{
 const {request,DB}=fixture();
 try{
  const start=await request("mixer","state"),joy=start.catalog.find(e=>e.name==="기쁨"),calm=start.catalog.find(e=>e.name==="평온");
  assert.equal((await request("mixer","checkout",{orderId:"mix-proof-buy",items:[{id:joy.id,price:joy.price},{id:calm.id,price:calm.price}]})).status,200);
  const inventory=(await request("mixer","state")).inventory;
  const a=inventory.find(e=>e.name==="기쁨"),b=inventory.find(e=>e.name==="평온");
  const mix=await request("mixer","mix",{a:a.uid,b:b.uid,ratio:55});assert.equal(mix.status,200);
  const r=mix.receipt;
  assert.equal(r.kind,"mix");assert.equal(r.holdingId,mix.id);assert.equal(r.id,"MIX-"+mix.id);assert.equal(r.total,0);assert.equal(r.reward,30);
  assert.deepEqual(r.inputs.map(x=>[x.name,x.ratio]),[["기쁨",55],["평온",45]]);
  assert.equal(r.items[0].name,"충만함");assert.equal(r.items[0].color,mix.emotion.color);assert.equal(r.items[0].price,0);assert(!("scene" in r.items[0]));
  const next=await request("mixer","state");assert.deepEqual(next.receipts.find(x=>x.id===r.id),r);assert.equal(next.receipts.length,2);
  assert.equal((await request("other","mix-receipt?id="+mix.id)).status,404);assert.equal((await request(null,"mix-receipt?id="+mix.id)).status,401);
  assert.equal((await request("mixer","use",{id:mix.id})).status,200);
  assert.deepEqual((await request("mixer","mix-receipt?id="+mix.id)).receipt,r);
  assert.equal((await request("mixer","mix",{a:a.uid,b:b.uid,ratio:55})).status,409);
  assert.equal(DB.sqlite.prepare("SELECT count(*) n FROM actions WHERE kind='mix'").get().n,1);
  // An old holding predates persisted mix receipts; reconstruct its accurate record
  // even if the bottle is already opened. Do not create a new transaction/reward.
  DB.sqlite.prepare("DELETE FROM actions WHERE id=?").run(r.id);
  const legacy=(await request("mixer","mix-receipt?id="+mix.id)).receipt;
  assert.equal(legacy.reward,30);assert.equal(legacy.total,0);assert.deepEqual(legacy.inputs.map(x=>[x.name,x.ratio]),[["기쁨",55],["평온",45]]);
  assert.equal(legacy.inputs[0].color,undefined);assert.equal((await request("mixer","state")).receipts.filter(x=>x.holdingId===mix.id).length,1);
  assert.equal((await request("mixer","state")).balance,next.balance);
 }finally{DB.sqlite.close()}
});

test("registration and settlement certificates reflect actual approvals and proceeds, with owner-only access and no duplicate rewards",async()=>{
 const {request,DB,users,raw,cookies,recoveries}=fixture();
 const get=(user,id,kind)=>request(user,"listing-receipt?id="+id+"&kind="+kind),find=(s,id,kind)=>s.receipts.find(r=>r.listingId===id&&r.kind===kind);
 const original=Date.now,day=86400000;let clock=Date.UTC(2026,11,23,9);Date.now=()=>clock;
 try{
  await request("seller","submit",submission);
  await request("seller","submit",{...submission,name:"자동 매입 감정",color:"#D9AABB",shape:4});
  await request("seller","submit",{...submission,name:"반려 감정"});
  const rows=(await request("owner","admin")).pending;
  const id=rows.find(r=>r.name===submission.name).id,autoId=rows.find(r=>r.name==="자동 매입 감정").id,rejectId=rows.find(r=>r.name==="반려 감정").id;
  assert.equal((await get("seller",id,"registration")).status,404);
  assert.equal((await request("seller","state")).receipts.length,0);
  clock+=1000;
  await request("owner","moderate",{id,decision:"approve"});
  await request("owner","moderate",{id:autoId,decision:"approve"});
  await request("owner","moderate",{id:rejectId,decision:"reject"});
  const state=await request("seller","state"),r=find(state,id,"registration");
  assert.equal(state.balance,1060);assert.equal(r.id,"REG-"+id);assert.equal(r.total,30);assert.equal(r.time,clock);assert.equal(r.submittedAt,clock-1000);
  assert.equal(r.items[0].name,submission.name);assert.equal(r.items[0].shape,submission.shape);assert.equal(r.items[0].color,submission.color);
  assert(!JSON.stringify(r).includes(submission.story));assert(!JSON.stringify(r).includes(users.seller));
  assert.equal((await get("seller",id,"sale")).status,404);assert.equal((await get("seller",rejectId,"registration")).status,404);
  assert.equal((await get("owner",id,"registration")).status,404);assert.equal((await get("buyer",id,"registration")).status,404);assert.equal((await get(null,id,"registration")).status,401);
  assert.deepEqual((await get("seller",id,"registration")).receipt,r);
  await request("owner","moderate",{id,decision:"approve"});
  const item=(await request("buyer","state")).catalog.find(e=>e.id==="U"+id);assert(item);
  clock+=500;
  assert.equal((await request("buyer","checkout",{orderId:"settle-actual",items:[{id:item.id,price:item.price}]})).status,200);
  const after=await request("seller","state"),sale=find(after,id,"sale");
  assert.equal(sale.id,"SALE-"+id);assert.equal(sale.settlement,"buyer");assert.equal(sale.gross,item.price);assert.equal(sale.total,Math.floor(item.price*7/10));assert.equal(sale.time,clock);
  assert.equal(after.balance,1060+sale.total);assert(!JSON.stringify(sale).includes(users.buyer));assert(!JSON.stringify(sale).includes(submission.story));
  assert.equal((await get("buyer",id,"sale")).status,404);
  await request("buyer","use",{id:(await request("buyer","state")).inventory[0].uid});
  await request("seller","withdraw",{id});
  assert.deepEqual((await get("seller",id,"registration")).receipt,r);assert.deepEqual((await get("seller",id,"sale")).receipt,sale);
  clock+=3*day;
  const auto=(await get("seller",autoId,"sale")).receipt;
  assert.equal(auto.settlement,"auto");assert.equal(auto.total,30);assert.equal(auto.gross,undefined);assert.equal(auto.time,r.time+3*day);
  const autoItem=(await request("buyer","state")).catalog.find(e=>e.id==="U"+autoId);
  assert.equal((await request("buyer","checkout",{orderId:"settle-auto",items:[{id:autoItem.id,price:autoItem.price}]})).status,200);
  const final=await request("seller","state");assert.equal(final.balance,after.balance+30);assert.deepEqual(find(final,autoId,"sale"),auto);assert.equal(final.receipts.length,4);
  const actualLedger=final.history.filter(x=>["등록 보상","판매 보상","자동 매입"].includes(x.type));
  assert.equal(final.receipts.reduce((n,x)=>n+x.total,0),actualLedger.reduce((n,x)=>n+x.amount,0));
  const secondDevice=await raw("auth/login",{code:recoveries.seller});
  assert.equal(secondDevice.status,200);
  assert.deepEqual((await raw("listing-receipt?id="+autoId+"&kind=sale",undefined,secondDevice.cookie)).receipt,auto);
  assert.equal((await get("seller",autoId,"sale")).status,200);
  assert.equal((await request("seller","state")).balance,final.balance);
 }finally{Date.now=original;DB.sqlite.close()}
});

test("only eligible listing cards expose document buttons; archived documents can be opened on demand",async()=>{
 const {readFileSync}=await import("node:fs"),{runInNewContext}=await import("node:vm");
 const source=readFileSync(new URL("../client/app.js",import.meta.url),"utf8");
 const base={name:"기록한 마음",submitted_at:1,approved_at:null,sold_at:null,sale_paid:null,auto_acquired:0},card=(id,status,extra={})=>({...base,id,status,...extra});
 const elements=[],opened=[],paths=[],reg={id:"REG-accepted",listingId:"accepted",kind:"registration"},sale={id:"SALE-auto",listingId:"auto",kind:"sale"};
 const context={state:{ownListings:[card("pending","pending"),card("rejected","rejected"),card("accepted","listed",{approved_at:2}),card("auto","listed",{approved_at:2,auto_acquired:1}),card("sold","removed",{approved_at:2,sold_at:3,sale_paid:80})],receipts:[reg]},renderedOwnListings:"",dateStr:String,esc:String,
  receipt:r=>opened.push(r),api:async path=>{paths.push(path);return {receipt:sale}},toast:e=>{throw Error(e)}};
 runInNewContext(source.slice(source.indexOf("function listingCards()"),source.indexOf("function quotes()"))+"\nvar markup=listingCards()",context);
 const html=context.markup;assert(!html.includes('data-listing-proof="registration" data-listing-id="pending"'));assert(!html.includes('data-listing-proof="registration" data-listing-id="rejected"'));
 assert(html.includes('data-listing-proof="registration" data-listing-id="accepted"'));assert(!html.includes('data-listing-proof="sale" data-listing-id="accepted"'));
 assert(html.includes('data-listing-proof="sale" data-listing-id="auto"'));assert(html.includes('data-listing-proof="sale" data-listing-id="sold"'));
 await runInNewContext('openListingProof("accepted","registration")',context);assert.deepEqual(opened,[reg]);assert.equal(paths.length,0);
 await runInNewContext('openListingProof("auto","sale")',context);assert.deepEqual(opened,[reg,sale]);assert.deepEqual(paths,["listing-receipt?id=auto&kind=sale"]);
});

test("public newness and recent purchase counts, and lifetime private opening/ingredient usage are based on actual records",async()=>{
 const {request,DB,users,raw,recoveries}=fixture(),original=Date.now,day=86400000;
 let clock=Date.UTC(2026,11,23,8);Date.now=()=>clock;
 const find=(s,name)=>s.catalog.find(e=>e.name===name);
 async function buy(user,names,id){
  const s=await request(user,"state");
  const items=names.map(name=>{const e=find(s,name);assert(e);return {id:e.id,price:e.price}});
  assert.equal((await request(user,"checkout",{orderId:id,items})).status,200);
  return (await request(user,"state")).inventory.filter(e=>e.purchaseId===id)
 }
 try{
  const start=await request(null,"state");
  assert.equal(find(start,"기쁨").publishedAt,null);assert.equal(find(start,"기쁨").recentPurchases,0);
  for(const e of start.catalog.filter(x=>x.kind==="special")){assert(e.publishedAt<=clock);assert(e.publishedAt<e.availableUntil)}
  await request("seller","submit",{...submission,name:"기쁨"});const [{id}]=(await request("owner","admin")).pending;
  assert(!(await request(null,"state")).catalog.some(e=>e.id==="U"+id));
  clock+=500;await request("owner","moderate",{id,decision:"approve"});
  const community=(await request(null,"state")).catalog.find(e=>e.id==="U"+id);assert.equal(community.publishedAt,clock);
  clock+=500;
  const held=await buy("collector",["기쁨","기쁨","기쁨","평온","평온","슬픔"],"usage-rank-buy");
  const [j1,j2,j3]=held.filter(e=>e.name==="기쁨"),[c1,c2]=held.filter(e=>e.name==="평온"),sad=held.find(e=>e.name==="슬픔");
  assert.equal((await request("collector","use",{id:j1.uid})).status,200);
  assert.equal((await request("collector","use",{id:j2.uid})).status,200);
  clock+=500;
  const mix=await request("collector","mix",{a:j3.uid,b:c1.uid,ratio:50});assert.equal(mix.status,200);
  assert.equal((await request("collector","mix",{a:mix.id,b:c2.uid,ratio:50})).status,200);
  assert.equal((await request("collector","resell",{id:sad.uid})).status,200);
  const shared=await request(null,"state"),personal=await request("collector","state");
  assert.equal(find(shared,"기쁨").recentPurchases,3);assert.equal(find(shared,"평온").recentPurchases,2);
  assert.equal(shared.catalog.find(e=>e.id==="U"+id).recentPurchases,3); // same-name demand
  assert.equal(find(shared,"충만함").publishedAt,clock);
  const stats=name=>personal.usageStats.find(e=>e.name===name);
  assert.equal(stats("기쁨").opened,2);assert.equal(stats("기쁨").ingredients,1);
  assert.equal(stats("평온").opened,0);assert.equal(stats("평온").ingredients,2);
  assert.equal(stats("충만함").ingredients,1);assert.equal(stats("슬픔"),undefined);
  assert(!personal.inventory.some(e=>e.name==="기쁨"||e.name==="평온"));
  assert.deepEqual(shared.usageStats,[]);assert.deepEqual((await request("seller","state")).usageStats,[]);
  const logged=await raw("auth/login",{code:recoveries.collector});assert.equal(logged.status,200);
  assert.deepEqual((await raw("state",undefined,logged.cookie)).usageStats,personal.usageStats);
  clock+=8*day;
  const later=await request("collector","state");assert.equal(find(later,"기쁨").recentPurchases,0);assert.deepEqual(later.usageStats,personal.usageStats);
 }finally{Date.now=original;DB.sqlite.close()}
});

test("mobile shop and storage controls use real sort keys, combine with search, and rank consumed emotions without mutating state",async()=>{
 const {readFileSync}=await import("node:fs"),{runInNewContext}=await import("node:vm");
 const source=readFileSync(new URL("../client/app.js",import.meta.url),"utf8");
 const elements=new Map(),$=id=>{if(!elements.has(id))elements.set(id,{innerHTML:"",textContent:"",hidden:false});return elements.get(id)};
 const items=[{id:"B1",name:"기쁨",kind:"base",price:50,publishedAt:null,recentPurchases:8},{id:"U123",name:"기쁨 뒤의 마음",kind:"community",price:70,publishedAt:20,recentPurchases:0},{id:"S1",name:"한정 감정",kind:"special",price:100,publishedAt:10,recentPurchases:2},{id:"D1",name:"충만함",kind:"discovered",price:90,publishedAt:30,recentPurchases:5,components:["기쁨","평온"]}];
 const stored=[{...items[0],uid:"a",acquiredAt:20},{...items[0],uid:"b",acquiredAt:10},{...items[3],uid:"c",acquiredAt:30},{...items[1],uid:"d",acquiredAt:40}];
 const stats=[{name:"기쁨",opened:3,ingredients:1,lastUsed:10},{name:"충만함",opened:0,ingredients:7,lastUsed:50},{name:"슬픔",opened:2,ingredients:9,lastUsed:60}];
 const context={state:{signedIn:true,catalog:items,inventory:stored,usageStats:stats,ownListings:[],archive:[]},categories:["전체","거래소 감정","사용자 등록","한정 감정"],query:"",filter:"전체",sort:"default",invTab:"owned",ownedQuery:"",ownedSort:"recent",usageQuery:"",usageSort:"opened",renderedCatalog:"",renderedInventory:"",renderedUsage:"",quoteNameKey:s=>String(s).normalize("NFKC").trim().toLowerCase().replace(/\s+/gu," "),reg:e=>e.id,dateStr:String,product:(e,owned,metric)=>e.id+" "+metric,esc:String,palette:()=>"",title:()=>"",authNotice:()=>"",paintAll(){},$};
 runInNewContext(source.slice(source.indexOf("const MARKET_SORTS"),source.indexOf("function codex()"))+"\n"+source.slice(source.indexOf("function usageByName"),source.indexOf("function listingCards()"))+"\nmarket();",context);
 assert($("#app").innerHTML.includes('id="marketSort"'));assert($("#app").innerHTML.includes("신규순"));assert($("#app").innerHTML.includes("매수 많은 순"));
 $("#marketSort").onchange({target:{value:"new"}});assert($("#products").innerHTML.startsWith("D1"));assert($("#products").innerHTML.includes("공개 30"));
 $("#marketSort").onchange({target:{value:"popular"}});assert($("#products").innerHTML.startsWith("B1"));assert($("#products").innerHTML.includes("매수 8병"));
 $("#search").oninput({target:{value:"기쁨"}});assert($("#products").innerHTML.includes("B1"));assert($("#products").innerHTML.includes("D1"));assert(!$("#products").innerHTML.includes("S1"));
 context.filter="사용자 등록";runInNewContext("list();",context);assert($("#products").innerHTML.startsWith("U123"));assert(!$("#products").innerHTML.includes("D1"));
 assert.deepEqual(items.map(e=>e.id),["B1","U123","S1","D1"]);
 runInNewContext("inventory();",context);assert($("#app").innerHTML.includes('id="ownedSort"'));assert($("#app").innerHTML.includes("사용 기록"));
 $("#ownedSort").onchange({target:{value:"count"}});assert($("#ownedResults").innerHTML.indexOf("B1")<$("#ownedResults").innerHTML.indexOf("D1"));assert($("#ownedResults").innerHTML.includes("보유 2병"));
 $("#ownedSort").onchange({target:{value:"ingredients"}});assert($("#ownedResults").innerHTML.indexOf("D1")<$("#ownedResults").innerHTML.indexOf("B1"));assert($("#ownedResults").innerHTML.includes("원료 사용 7병"));
 $("#ownedSearch").oninput({target:{value:"충만함"}});assert($("#ownedResults").innerHTML.includes("D1"));assert(!$("#ownedResults").innerHTML.includes("B1"));
 context.invTab="usage";runInNewContext("inventory();",context);assert($("#app").innerHTML.includes('id="usageSort"'));assert($("#usageResults").innerHTML.indexOf("기쁨")<$("#usageResults").innerHTML.indexOf("슬픔"));
 $("#usageSort").onchange({target:{value:"ingredients"}});assert($("#usageResults").innerHTML.indexOf("슬픔")<$("#usageResults").innerHTML.indexOf("충만함"));assert($("#usageCountLabel").textContent.includes("총 개봉 5병"));
 $("#usageSearch").oninput({target:{value:"슬픔"}});assert($("#usageResults").innerHTML.includes("슬픔"));assert(!$("#usageResults").innerHTML.includes("기쁨"));
 assert.deepEqual(stored.map(e=>e.uid),["a","b","c","d"]);
});

test("automatic Korean mix grammar selects particles for both batch ratios, descriptions, scenes and same-name concentration",async()=>{
 const {request,DB}=fixture();
 async function mix(names,ratio,id,name){
  const s=await request("grammar","state"),items=names.map(n=>{const e=s.catalog.find(e=>e.name===n);assert(e,n);return {id:e.id,price:e.price}});
  assert.equal((await request("grammar","checkout",{orderId:id,items})).status,200);
  const picked=(await request("grammar","state")).inventory.filter(e=>e.purchaseId===id);
  // Preserve the order supplied to the test even when SQLite ties timestamps.
  const a=picked.find(e=>e.name===names[0]),b=picked.find(e=>e.name===names[1]&&e.uid!==a.uid);
  const result=await request("grammar","mix",{a:a.uid,b:b.uid,ratio,...(name?{name}:{})});
  assert.equal(result.status,200,result.error);return result;
 }
 try{
  const minor=await mix(["안도","호기심"],20,"grammar-vowel-minor");
  assert.equal(minor.emotion.name,"안도가 살짝 스민 호기심");assert.equal(minor.receipt.items[0].name,minor.emotion.name);
  assert(minor.emotion.desc.startsWith("호기심이 주된 마음이지만"));assert(minor.emotion.scene.caption.includes("안도와 호기심은"));
  const major=await mix(["안도","호기심"],80,"grammar-vowel-major");
  assert.equal(major.emotion.name,"호기심이 살짝 스민 안도");assert(major.emotion.desc.startsWith("안도가 주된 마음이지만"));
  const balanced=await mix(["안도","호기심"],50,"grammar-balanced");
  assert.equal(balanced.emotion.name,"안도와 호기심 사이의 마음");assert(balanced.emotion.desc.startsWith("안도와 호기심이"));assert(balanced.emotion.scene.text.startsWith("안도가 찾아온"));
  const reverse=await mix(["호기심","안도"],50,"grammar-reverse");
  assert.equal(reverse.emotion.name,"호기심과 안도 사이의 마음");assert(reverse.emotion.desc.startsWith("호기심과 안도가"));assert(reverse.emotion.scene.caption.includes("호기심과 안도는"));
  const same=await mix(["안도","안도"],50,"grammar-same-vowel");assert.equal(same.emotion.name,"안도의 농축");assert(same.emotion.desc.startsWith("안도를 두 번"));assert(same.emotion.scene.text.startsWith("안도가 한 번"));
  const sameClosed=await mix(["호기심","호기심"],50,"grammar-same-closed");assert(sameClosed.emotion.desc.startsWith("호기심을 두 번"));assert(sameClosed.emotion.scene.text.startsWith("호기심이 한 번"));
  // A user's own label is never rewritten solely for looking like the old typo.
  const custom=await mix(["안도","호기심"],20,"grammar-explicit-name","안도이 살짝 스민 호기심");
  assert.equal(custom.emotion.name,"안도이 살짝 스민 호기심");
  assert.equal((await request("grammar","state")).inventory.find(e=>e.uid===custom.id).name,custom.emotion.name);
  assert.equal((await request("grammar","mix-receipt?id="+custom.id)).receipt.items[0].name,custom.emotion.name);
  const used=await request("grammar","use",{id:minor.id});assert.equal(used.emotion.name,minor.emotion.name);assert.equal(used.emotion.scene.caption,minor.emotion.scene.caption);
 }finally{DB.sqlite.close()}
});

test("legacy bad automatic title and saved receipt are corrected at read time without new transactions or modifications to a custom name",async()=>{
 const {request,DB,users}=fixture();
 try{
  const s=await request("old-grammar","state"),user=users["old-grammar"],now=Date.now();
  const original={id:"MLEGACY",kind:"mixed",category:"name:안도이 살짝 스민 호기심",marketKey:"name:안도이 살짝 스민 호기심",name:"안도이 살짝 스민 호기심",color:"#AABBCC",shape:0,ml:30,components:["안도","호기심"],property:"혼합액 · 20:80",desc:"호기심이 주된 마음이지만 그 안에 안도도 조금 남아 있는 상태.",scene:{heading:"안도이 살짝 스민 호기심",text:"이전 체험 문구",caption:"지금 당신에게 안도과 호기심은 어떤 의미인가요?"}};
  const add=DB.sqlite.prepare("INSERT INTO holdings(id,user_id,emotion_json,category,name,color,paid,acquired_at) VALUES(?,?,?,?,?,?,?,?)");
  add.run("old-bottle",user,JSON.stringify(original),original.category,original.name,original.color,80,now);
  const custom={...original,id:"MOTHER",name:"내가 직접 지은 안도의 이름",scene:{...original.scene,heading:"내가 직접 지은 안도의 이름"}};
  add.run("old-custom",user,JSON.stringify(custom),custom.category,custom.name,custom.color,80,now);
  const r={id:"MIX-old-bottle",kind:"mix",holdingId:"old-bottle",time:now,total:0,reward:0,advice:[],items:[{name:original.name,desc:original.desc,kind:"mixed",ml:30,color:original.color,shape:0,price:0}],inputs:[{name:"안도",ratio:20,color:"#A7BDE3"},{name:"호기심",ratio:80,color:"#C9A5E2"}]};
  DB.sqlite.prepare("INSERT INTO actions(id,kind,user_id,total,created_at,receipt) VALUES(?,'mix',?,0,?,?)").run(r.id,user,now,JSON.stringify(r));
  const state=await request("old-grammar","state"),fixed=state.inventory.find(e=>e.uid==="old-bottle");
  assert.equal(fixed.name,"안도가 살짝 스민 호기심");assert.equal(fixed.scene.heading,fixed.name);assert(fixed.scene.caption.includes("안도와 호기심은"));
  assert.equal(state.inventory.find(e=>e.uid==="old-custom").name,custom.name);
  const proof=state.receipts.find(r=>r.holdingId==="old-bottle");assert.equal(proof.items[0].name,fixed.name);assert.equal(proof.time,r.time);assert.equal(proof.total,r.total);assert.deepEqual(proof.inputs,r.inputs);
  assert.deepEqual((await request("old-grammar","mix-receipt?id=old-bottle")).receipt,proof);
  assert.equal((await request("old-grammar","use",{id:"old-bottle"})).emotion.name,fixed.name);
  // Re-reading an old receipt does not alter the original financial record.
  assert.equal(DB.sqlite.prepare("SELECT name FROM holdings WHERE id='old-bottle'").get().name,original.name);
  assert.equal(JSON.parse(DB.sqlite.prepare("SELECT receipt FROM actions WHERE id=?").get(r.id).receipt).items[0].name,original.name);
  assert.equal((await request("old-grammar","state")).balance,s.balance);
 }finally{DB.sqlite.close()}
});

test("protected pricing stays within 70–130% even under extreme demand or supply, and fades gradually",async()=>{
 const {request,DB}=fixture(),original=Date.now,day=86400000;let clock=Date.UTC(2026,11,21,0);Date.now=()=>clock; // Monday KST
 const product=(s,name)=>s.catalog.find(e=>e.name===name),quote=(s,id)=>s.quotes.find(q=>q.id===id);
 const add=DB.sqlite.prepare("INSERT INTO events(category,kind,created_at) VALUES(?,?,?)");
 const event=(category,kind,n)=>{for(let i=0;i<n;i++)add.run(category,kind,clock)};
 try{
  const initial=await request(null,"state"),joy=product(initial,"기쁨");assert.equal(joy.price,50);assert.equal(joy.priceMin,35);assert.equal(joy.priceMax,65);
  event("joy","buy",1);
  const first=await request(null,"state");assert.equal(product(first,"기쁨").price,51);assert.equal(quote(first,"joy").buy,1);
  event("joy","buy",9);
  const ten=await request(null,"state");assert.equal(quote(ten,"joy").buy,10);assert(product(ten,"기쁨").price>51);assert(product(ten,"기쁨").price<60);
  assert(quote(ten,"joy").multiplier-quote(first,"joy").multiplier<9*(quote(first,"joy").multiplier-1));
  clock+=4*day;const fourDays=await request(null,"state");assert.equal(quote(fourDays,"joy").buy,10);assert(product(fourDays,"기쁨").price<product(ten,"기쁨").price);assert(product(fourDays,"기쁨").price>50);
  clock+=4*day;const expired=await request(null,"state");assert.equal(quote(expired,"joy").buy,0);assert.equal(product(expired,"기쁨").price,50);
  // Force the original peak-pressure scenario; Monday seasonality is included.
  clock=Date.UTC(2027,0,4,0);
  event("motivation","buy",1500);event("joy","buy",1500);event("calm","sell",1700);
  const extreme=await request(null,"state");
  assert.equal(quote(extreme,"motivation").index,130);assert.equal(product(extreme,"의욕").price,65);
  assert.equal(product(extreme,"평온").price,35);
  assert(product(extreme,"기쁨").price<=65);
  for(const e of extreme.catalog){assert(e.price>=e.priceMin&&e.price<=e.priceMax,e.name);assert(e.priceMin>=e.basePrice*.70-1e-8);assert(e.priceMax<=e.basePrice*1.30+1e-8)}
  assert(extreme.quotes.every(q=>q.index>=70&&q.index<=130));
  const current=product(extreme,"의욕");const purchase=await request("protected-buyer","checkout",{orderId:"bounded-price",items:[{id:current.id,price:current.price}]});
  assert.equal(purchase.status,200);assert.equal(purchase.receipt.total,65);assert.equal((await request("protected-buyer","state")).balance,935);
  clock+=8*day;assert.equal((await request("protected-buyer","state")).receipts.find(r=>r.id==="bounded-price").total,65);
 }finally{Date.now=original;DB.sqlite.close()}
});

test("full color selector synchronizes hue and touch plane, keyboard, native picker, and arbitrary hex input",async()=>{
 const {readFileSync}=await import("node:fs"),{runInNewContext}=await import("node:vm");
 const source=readFileSync(new URL("../client/app.js",import.meta.url),"utf8");
 const elements=new Map();let draws=0;
 function $(id){if(!elements.has(id))elements.set(id,{value:"",hidden:false,style:{setProperty(k,v){this[k]=v}},setAttribute(k,v){this[k]=v},setCustomValidity(v){this.validation=v},getBoundingClientRect(){return {left:10,top:20,width:200,height:100}},setPointerCapture(){},releasePointerCapture(){}});return elements.get(id)}
 $("#sellColor").value="#A0A0A0";
 const context={$,redraw:()=>{draws++}};
 runInNewContext(source.slice(source.indexOf("function colorHexToHSV"),source.indexOf("function sell()"))+"\nbindSellColor(redraw);",context);
 assert.equal($("#colorValue").value,"#A0A0A0");assert.equal($("#colorError").hidden,true);
 const hue=$("#colorHue"),plane=$("#colorPlane"),input=$("#sellColor"),hex=$("#colorValue"),marker=$("#colorMarker");
 hue.value="120";hue.oninput();
 const event=(x,y)=>({button:0,pointerId:1,clientX:x,clientY:y,preventDefault(){}});
 plane.onpointerdown(event(210,20));assert.equal(hex.value,"#00FF00");assert.equal(input.value.toUpperCase(),hex.value);
 plane.onpointermove(event(110,70));plane.onpointerup(event(110,70));assert.equal(hex.value,"#408040");assert.equal(marker.style.left,"50%");assert.equal(marker.style.top,"50%");
 hex.value="12aBeF";hex.oninput();hex.onblur();assert.equal(input.value.toUpperCase(),"#12ABEF");assert.equal(hex.value,"#12ABEF");assert.equal($("#colorError").hidden,true);
 hex.value="#??";hex.oninput();assert.equal($("#colorError").hidden,false);assert(hex.validation);assert.equal(input.value.toUpperCase(),"#12ABEF");
 input.value="#fbd810";input.oninput();assert.equal(hex.value,"#FBD810");assert.equal(hex.validation,"");assert.equal($("#colorError").hidden,true);
 plane.onkeydown({key:"ArrowDown",shiftKey:true,preventDefault(){}});assert.notEqual(input.value.toUpperCase(),"#FBD810");assert.equal(hex.value,input.value.toUpperCase());
 const roundTrip=runInNewContext('["#000000","#FFFFFF","#A0A0A0","#010203","#1234AB","#FF00FF","#37E7C8","#0011CD"].map(hex=>colorHSVToHex(colorHexToHSV(hex)))',context);
 assert.deepEqual([...roundTrip],["#000000","#FFFFFF","#A0A0A0","#010203","#1234AB","#FF00FF","#37E7C8","#0011CD"]);assert(draws>=6)
});

test("a freely selected RGB color remains accurate through submission, approval, purchase and receipt",async()=>{
 const {request,DB}=fixture();try{
  const customColor="#2F17CD",name="보랏빛 마음의 기록";
  assert.equal((await request("color-seller","submit",{...submission,name,color:customColor})).status,200);
  const entry=(await request("owner","admin")).pending.find(x=>x.name===name);
  await request("owner","moderate",{id:entry.id,decision:"approve"});
  const s=await request("color-buyer","state"),e=s.catalog.find(x=>x.name===name);
  assert.equal(e.color,"#A0A0A0");
  const purchase=await request("color-buyer","checkout",{orderId:"color-rgb",items:[{id:e.id,price:e.price}]});
  assert.equal(purchase.status,200);assert.equal(purchase.receipt.items[0].color,customColor);
  assert.equal((await request("color-buyer","state")).inventory.find(x=>x.name===name).color,customColor);
  assert.equal((await request("color-seller","listing-receipt?id="+entry.id+"&kind=registration")).receipt.items[0].color,customColor)
 }finally{DB.sqlite.close()}
});

test("one-time existing owner reset: same login and sessions, fresh personal data, unchanged market and other users",async()=>{
 const {readFileSync}=await import("node:fs");
 const migration=readFileSync(new URL("../migrations/0004_reset_admin_personal_account.sql",import.meta.url),"utf8");
 const {DB,request,raw,users,cookies,recoveries}=fixture(),sql=DB.sqlite;
 try{
  // Simulate an already deployed database, before the new reset migration.
  sql.exec("DROP TABLE owner_personal_reset_20261224");
  await request("owner","state");
  const oldId=users.owner;
  const second=await raw("auth/login",{code:recoveries.owner});
  assert.equal(second.status,200);
  const ownerStory={...submission,name:"관리자의 오래된 기록"};
  assert.equal((await request("owner","submit",ownerStory)).status,200);
  assert.equal((await request("owner","submit",{...submission,name:"아직 검수 전인 감정"})).status,200);
  assert.equal((await request("seller","submit",submission)).status,200);
  const pending=(await request("owner","admin")).pending;
  const ownerListing=pending.find(x=>x.name===ownerStory.name).id,otherListing=pending.find(x=>x.name===submission.name).id;
  for(const id of [ownerListing,otherListing])assert.equal((await request("owner","moderate",{id,decision:"approve"})).status,200);
  const otherBefore=await request("buyer","state"),ownerProduct=otherBefore.catalog.find(x=>x.id==="U"+ownerListing);
  assert.equal((await request("buyer","checkout",{orderId:"preserve-other",items:[{id:ownerProduct.id,price:ownerProduct.price}]})).status,200);
  const ownerBefore=await request("owner","state");
  const elements=[ownerBefore.catalog.find(x=>x.id==="U"+otherListing),ownerBefore.catalog.find(x=>x.id==="B0001"),ownerBefore.catalog.find(x=>x.name==="슬픔")];
  assert.equal((await request("owner","checkout",{orderId:"before-reset",items:elements.map(e=>({id:e.id,price:e.price}))})).status,200);
  const inv=(await request("owner","state")).inventory;
  const ownedStory=inv.find(x=>x.id==="U"+otherListing);
  assert.equal((await request("owner","use",{id:ownedStory.uid})).status,200);
  const mixed=await request("owner","mix",{a:inv.find(x=>x.name==="기쁨").uid,b:inv.find(x=>x.name==="슬픔").uid,ratio:50});
  assert.equal(mixed.status,200);assert.equal(mixed.discovery.first,true);
  const beforeReset=await request("owner","state");
  assert(beforeReset.inventory.length && beforeReset.palette.length && beforeReset.archive.length && beforeReset.receipts.length && beforeReset.history.length && beforeReset.ownListings.length && beforeReset.usageStats.length);
  const otherState=await request("buyer","state"),sellerState=await request("seller","state"),anonymous=await request(null,"state");
  const oldHash=sql.prepare("SELECT recovery_hash FROM identities WHERE id=?").get(oldId).recovery_hash;
  const snapshotTables=["accounts","listings","holdings","actions","consumption","ledger","events","reports","discoveries"];
  const snapshot=Object.fromEntries(snapshotTables.map(t=>[t,sql.prepare("SELECT * FROM "+t+" ORDER BY rowid").all()]));
  sql.exec(migration);
  assert.equal(sql.prepare("PRAGMA foreign_key_check").all().length,0);
  const admin=sql.prepare("SELECT * FROM identities WHERE is_admin=1").get();
  assert.notEqual(admin.id,oldId);assert.equal(admin.recovery_hash,oldHash);
  assert.equal(sql.prepare("SELECT count(*) n FROM identities WHERE id=?").get(oldId).n,0);
  assert.equal(sql.prepare("SELECT count(*) n FROM sessions WHERE user_id=?").get(admin.id).n,2);
  assert.equal(sql.prepare("SELECT recovery_hash FROM owner_personal_reset_20261224").get().recovery_hash,null);
  for(const t of snapshotTables){
   const rows=sql.prepare("SELECT * FROM "+t+" ORDER BY rowid").all();
   assert.deepEqual(t==="accounts"?rows.filter(x=>x.id!==admin.id):rows,snapshot[t],t);
  }
  function fresh(s){
   assert.equal(s.signedIn,true);assert.equal(s.admin,true);assert.equal(s.balance,1000);
   for(const k of ["inventory","palette","ownListings","history","archive","receipts","usageStats"])assert.deepEqual(s[k],[],k);
   assert(s.catalog.every(e=>e.color==="#A0A0A0"));
  }
  fresh(await request("owner","state"));fresh(await raw("state",undefined,second.cookie));
  const login=await raw("auth/login",{code:recoveries.owner});assert.equal(login.status,200);
  fresh(await raw("state",undefined,login.cookie));
  assert.equal((await request("owner","admin")).pending.length,1);
  assert.equal((await request("owner","mix-receipt?id="+mixed.id)).status,404);
  assert.equal((await request("owner","story?id="+ownedStory.uid)).status,404);
  assert.deepEqual(await request("buyer","state"),otherState);
  assert.deepEqual(await request("seller","state"),sellerState);
  assert.deepEqual(await request(null,"state"),anonymous);
  const theirBottle=otherState.inventory.find(x=>x.id==="U"+ownerListing);
  assert.equal((await request("buyer","use",{id:theirBottle.uid})).story,ownerStory.story);
  const freshJoy=(await request("owner","state")).catalog.find(x=>x.id==="B0001");
  assert.equal((await request("owner","checkout",{orderId:"after-reset",items:[{id:freshJoy.id,price:freshJoy.price}]})).status,200);
  const afterBuy=await request("owner","state");
  sql.exec(migration);
  assert.deepEqual(await request("owner","state"),afterBuy);
  assert.equal(sql.prepare("SELECT id FROM identities WHERE is_admin=1").get().id,admin.id);
 }finally{sql.close()}
});

test("owner reset migration skips fresh installations and cannot reset a later owner",async()=>{
 const {readFileSync}=await import("node:fs"),migration=readFileSync(new URL("../migrations/0004_reset_admin_personal_account.sql",import.meta.url),"utf8");
 const {DB,request,users}=fixture();
 try{
  assert.equal(DB.sqlite.prepare("SELECT old_id FROM owner_personal_reset_20261224").get().old_id,null);
  const state=await request("owner","state"),e=state.catalog.find(e=>e.id==="B0001");
  assert.equal((await request("owner","checkout",{orderId:"new-owner",items:[{id:e.id,price:e.price}]})).status,200);
  const before=await request("owner","state");
  DB.sqlite.exec(migration);
  assert.deepEqual(await request("owner","state"),before);
  assert.equal(DB.sqlite.prepare("SELECT id FROM identities WHERE is_admin=1").get().id,users.owner);
 }finally{DB.sqlite.close()}
});
