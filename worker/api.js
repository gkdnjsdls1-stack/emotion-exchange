const DAY=86400000;
const now=()=>Date.now(), uid=()=>crypto.randomUUID();
const asJson=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
class Problem extends Error{constructor(message,status=400){super(message);this.status=status}}
const fail=(message,status=400)=>{throw new Problem(message,status)};
const dbp=(db,sql,...args)=>db.prepare(sql).bind(...args);
const all=async(db,sql,...args)=>(await dbp(db,sql,...args).all()).results||[];
const first=(db,sql,...args)=>dbp(db,sql,...args).first();
const run=(db,sql,...args)=>dbp(db,sql,...args).run();
function normalized(s){return s.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}\u200b-\u200f\u2060\ufeff]/gu,"")}
function validateText(name,story=""){
 const combined=(name+" "+story).normalize("NFKC"),n=normalized(combined);
 const block=["씨발","시발","ㅅㅂ","개새끼","좆","병신","ㅂㅅ","꺼져","미친년","미친놈","니애미","니엄마","ㅈ같","fuck","shit","bitch","cunt","자살","자해","죽고싶","죽어버려","죽어버릴","목숨끊","극단적선택","스스로죽","suicide","selfharm","killyourself"];
 if(block.some(x=>n.includes(normalized(x))))fail("공개 거래에 적합하지 않은 표현이 포함되어 있습니다. 욕설, 비하, 자해·자살 관련 내용은 등록할 수 없습니다. 힘든 감정 자체는 등록할 수 있습니다.");
 if(/https?:\/\/|www\.|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:\+?82[-\s]?)?0?1[016789][-\s.]?\d{3,4}[-\s.]?\d{4}|\d{6}\s*[- ]\s*[1-4]\d{6}/i.test(combined))fail("연락처, 이메일, 링크 또는 개인 식별 정보는 입력할 수 없습니다.");
}
function clean(s,max,required=true){if(typeof s!=="string")s="";s=s.normalize("NFKC").trim();if(required&&!s)fail("필수 항목을 입력하십시오.");if(s.length>max)fail("입력 가능한 길이를 초과했습니다.");return s}
const catById=id=>CATEGORIES.find(c=>c.id===id);
// The name is the market identifier, not a required emotional taxonomy.
const nameToken=name=>String(name).normalize("NFKC").trim().toLowerCase().replace(/\s+/gu," ");
const standardQuotes=new Map();
for(const e of BASE_EMOTIONS)standardQuotes.set(nameToken(e.name),{id:e.category,name:e.name,seasonalKey:e.category});
for(const e of SPECIALS)standardQuotes.set(nameToken(e.name),{id:"special:"+e.id,name:e.name,seasonalKey:e.category});
function emotionKey(name){const token=nameToken(name);return standardQuotes.get(token)?.id||"name:"+token}
function quoteDef(name){return standardQuotes.get(nameToken(name))||{id:emotionKey(name),name,seasonalKey:null}}
// Only authored recipes whose canonical ingredients are public can enter the shared shop.
const DISCOVERY_PRODUCTS=new Map(),DISCOVERY_PAIRS=new Map();
for(const [key,[name,desc]] of Object.entries(RECIPES)){
 const components=key.split("|"),sources=components.map(n=>BASE_EMOTIONS.find(e=>e.name===n)||DISCOVERY_PRODUCTS.get(n));
 if(sources.some(e=>!e)||standardQuotes.has(nameToken(name)))continue;
 const id="D"+String(DISCOVERY_PRODUCTS.size+1).padStart(4,"0"),[a,b]=sources;
 const def={id,kind:"discovered",name,en:"DISCOVERY",type:"발견 감정",category:emotionKey(name),color:blend(a.color,b.color,.5),shape:(a.shape+b.shape+1)%7,desc,property:"표준 조제액 · 50:50",method:"개봉형",experience:"compound",scene:sceneFor(name,components),ml:Math.min(30,a.ml+b.ml),basePrice:100,stock:null,components,sourceIds:sources.map(e=>e.id)};
 DISCOVERY_PRODUCTS.set(name,def);DISCOVERY_PAIRS.set(def.sourceIds.slice().sort().join("|"),def)
}
// Attach a Korean particle using the final Hangul syllable's jongseong.
// For unfamiliar scripts, punctuation or symbols use the unambiguous noun 감정.
function withParticle(value,closed,open){
 const word=String(value??"").normalize("NFC").trim(),last=Array.from(word).at(-1)||"",code=last.codePointAt(0);
 if(code>=0xAC00&&code<=0xD7A3)return word+((code-0xAC00)%28?closed:open);
 if(/^[0-9]$/.test(last))return word+("013678".includes(last)?closed:open);
 return "‘"+word+"’ 감정"+closed
}
// This reproduces the exact old auto-generated text, solely for legacy detection.
function oldParticle(value,closed){return value+closed}
function sceneFor(name,components=[],ratio){
 const found=COMPOUND_SCENES[name];if(found)return {heading:found[0],text:found[1],caption:found[2]};
 const [a="한 감정",b="다른 감정"]=components;
 if(a===b)return {heading:name,text:`${withParticle(a,"이","가")} 한 번 더 찾아온다. 같은 마음도 서로 다른 순간의 기억을 품을 수 있다. 두 순간을 천천히 떠올려 본다.`,caption:"같은 이름 아래 서로 다른 기억이 남을 수 있다."};
 const dominant=Number.isFinite(ratio)&&(ratio>=70||ratio<=30),main=ratio>=50?a:b,sub=ratio>=50?b:a;
 return {heading:name,text:dominant?`${main}의 마음이 더 크게 느껴지는 하루. 그 사이에 ${sub}의 순간이 아주 작게 섞여 있다. 어느 한쪽이 꼭 사라져야 하는 것은 아니다.`:`${withParticle(a,"이","가")} 찾아온 순간을 떠올려 본다. 그리고 ${b}도 마음 한편에 함께 있다고 상상해 본다. 서로 다른 마음이 하나의 순간 안에 공존할 수 있다.`,caption:`지금 당신에게 ${withParticle(a,"과","와")} ${withParticle(b,"은","는")} 어떤 의미인가요?`};
}
function qualifyingDiscovery(a,b,ratio,name){
 const def=DISCOVERY_PAIRS.get([a.id,b.id].sort().join("|"));
 return def&&ratio>=35&&ratio<=65&&def.name===name?def:null
}
function localKST(ts){const d=new Date(ts+9*3600000);return {weekday:d.getUTCDay(),hour:d.getUTCHours(),month:d.getUTCMonth()+1}}
const KST_OFFSET=9*3600000,WEEK=7*DAY,EDITION_ANCHOR=Date.UTC(2026,11,21)-KST_OFFSET;
const CALENDAR_EDITION_IDS=new Set(["S0002","S0003","S0005","S0006","S0007"]);
const WEEKLY_EDITIONS=SPECIALS.filter(e=>!CALENDAR_EDITION_IDS.has(e.id));
const mod=(a,n)=>((a%n)+n)%n;
function specialWeek(ts){
 const shifted=new Date(ts+KST_OFFSET);
 const start=Math.floor((ts+KST_OFFSET)/DAY)*DAY-KST_OFFSET-mod(shifted.getUTCDay()+6,7)*DAY;
 return {start,end:start+WEEK,index:Math.floor((start-EDITION_ANCHOR)/WEEK)};
}
function specials(ts){
 const {weekday,hour,month}=localKST(ts),week=specialWeek(ts);
 const d=new Date(ts+KST_OFFSET),dayEnd=(Math.floor((ts+KST_OFFSET)/DAY)+1)*DAY-KST_OFFSET,dayStart=dayEnd-DAY,year=d.getUTCFullYear();
 const weekItems=Array.from({length:3},(_,i)=>({...WEEKLY_EDITIONS[mod(week.index*3+i,WEEKLY_EDITIONS.length)],weeklyEdition:true,availableFrom:week.start,availableUntil:week.end}));
 const calendarItems=SPECIALS.filter(e=>(e.id==="S0002"&&weekday===1)||(e.id==="S0003"&&[12,1,2].includes(month))||(e.id==="S0005"&&weekday===5)||(e.id==="S0006"&&weekday===0&&hour>=18)||(e.id==="S0007"&&month===12)).map(e=>({...e,weeklyEdition:false,availableFrom:e.id==="S0003"?Date.UTC(month===12?year:year-1,11,1)-KST_OFFSET:e.id==="S0007"?Date.UTC(year,11,1)-KST_OFFSET:e.id==="S0006"?dayStart+18*3600000:dayStart,availableUntil:e.id==="S0003"?Date.UTC(month===12?year+1:year,2,1)-KST_OFFSET:e.id==="S0007"?Date.UTC(year+1,0,1)-KST_OFFSET:dayEnd}));
 return [...weekItems,...calendarItems];
}
async function ensure(db,user,ts){if(user)await run(db,"INSERT OR IGNORE INTO accounts(id,created_at) VALUES(?,?)",user,ts)}
async function autoAcquire(db,ts){await run(db,"UPDATE listings SET auto_acquired=1 WHERE status='listed' AND auto_acquired=0 AND approved_at<=?",ts-3*DAY)}
function seasonal(cat,ts){const {weekday,hour,month}=localKST(ts);if(cat==="motivation"&&weekday===1&&hour<12)return .26;if(cat==="excitement"&&weekday===5&&hour>=16)return .2;if(cat==="anxiety"&&weekday===0&&hour>=18)return .18;if(cat==="longing"&&month===12)return .13;if(cat==="calm"&&hour>=22)return .15;return 0}
// The exchange is a fictional store, not an investment market. Keep prices
// within 70–130% of each product's reference price, including seasonal effects.
const PRICE_FLOOR=.70,PRICE_CEILING=1.30,PRICE_WINDOW=7*DAY;
function stableMultiplier(buy,list,sell,supply,seasonalBonus){
 const pressure=list+sell+supply;
 const demand=.24*buy/(buy+8),supplyDiscount=.30*pressure/(pressure+10);
 return Math.max(PRICE_FLOOR,Math.min(PRICE_CEILING,1+seasonalBonus+demand-supplyDiscount))
}
function stablePrice(base,multiplier){
 const priceMin=Math.max(20,Math.ceil(base*PRICE_FLOOR-1e-8)),priceMax=Math.max(20,Math.floor(base*PRICE_CEILING+1e-8));
 return {priceMin,priceMax,price:Math.max(priceMin,Math.min(priceMax,Math.round(base*multiplier)))}
}
async function marketData(db,ts){
 // Price influence fades linearly by age over seven days, evaluated in hourly
 // increments to prevent quotes drifting while a customer checks out.
 const priceTime=Math.floor(ts/3600000)*3600000;
 const events=await all(db,"SELECT category,kind,count(*) AS count,SUM(MAX(0.0,MIN(1.0,1.0-(?-created_at)*1.0/?))) AS weight FROM events WHERE created_at>=? AND created_at<=? GROUP BY category,kind",priceTime,PRICE_WINDOW,ts-PRICE_WINDOW,ts);
 // Only names that actually went on display can enter public quotes. Pending,
 // rejected and withdrawn stories never introduce a new public name.
 const listed=await all(db,"SELECT name, sum(CASE WHEN status='listed' THEN 1 ELSE 0 END) AS count FROM listings WHERE status='listed' OR (status='sold' AND sold_at>=?) GROUP BY name",ts-7*DAY);
 const discoveredRows=await all(db,"SELECT name,discovered_at FROM discoveries ORDER BY discovered_at DESC"),discovered=discoveredRows.flatMap(row=>{const d=DISCOVERY_PRODUCTS.get(row.name);if(!d)return [];const {sourceIds,...e}=d;return [{...e,discoveredAt:row.discovered_at,tag:"공동 발견 · 상시 공급"}]});
 const activeSpecials=specials(ts),defs=new Map([...BASE_EMOTIONS,...activeSpecials,...discovered].map(e=>{const d=quoteDef(e.name);return [d.id,d]})),supplyByKey=new Map(),statsByKey=new Map();
 for(const l of listed){const d=quoteDef(l.name);if(!defs.has(d.id))defs.set(d.id,d);supplyByKey.set(d.id,(supplyByKey.get(d.id)||0)+Number(l.count||0))}
 for(const e of events){let stats=statsByKey.get(e.category);if(!stats){stats={buy:0,list:0,sell:0,weighted:{buy:0,list:0,sell:0}};statsByKey.set(e.category,stats)}stats[e.kind]=Number(e.count);stats.weighted[e.kind]=Number(e.weight)||0}
 const quotes=[...defs.values()].map(c=>{
  const stats=statsByKey.get(c.id)||{buy:0,list:0,sell:0,weighted:{buy:0,list:0,sell:0}},supply=supplyByKey.get(c.id)||0;
  const seasonalBonus=c.seasonalKey?seasonal(c.seasonalKey,ts)*.4:0;
  const adj=stableMultiplier(stats.weighted.buy,stats.weighted.list,stats.weighted.sell,supply,seasonalBonus);
  return {id:c.id,name:c.name,buy:stats.buy,list:stats.list,sell:stats.sell,supply,seasonal:Math.round(seasonalBonus*100),index:Math.round(adj*100),change:Math.round((adj-1)*100),multiplier:adj}
 });
 const rates=new Map(quotes.map(q=>[q.id,q.multiplier]));
 const priced=e=>{const marketKey=emotionKey(e.name);return {...e,marketKey,publishedAt:e.approvedAt??e.discoveredAt??e.availableFrom??null,recentPurchases:statsByKey.get(marketKey)?.buy||0,...stablePrice(e.basePrice,rates.get(marketKey)||1)}};
 const publicRows=await all(db,"SELECT id,creator,name,category,color,shape,approved_at,auto_acquired FROM listings WHERE status='listed' ORDER BY approved_at DESC LIMIT 250");
 const community=publicRows.map(l=>priced({id:"U"+l.id,kind:"community",name:l.name,en:"PRIVATE STORY",type:"사용자 등록",category:emotionKey(l.name),color:l.color,shape:l.shape,desc:"개봉 후 등록자의 실제 이야기를 열람할 수 있습니다.",tag:l.auto_acquired?"거래소 매입 · 재고 1병":"익명 기탁 · 재고 1병",property:"개인 기록 · 밀봉",method:"개봉형",experience:"story",ml:30,basePrice:100,stock:1,approvedAt:l.approved_at,creator:l.creator,sourceListing:l.id}));
 return {catalog:[...BASE_EMOTIONS.map(priced),...activeSpecials.map(priced),...discovered.map(priced),...community],quotes,discoveryTotal:DISCOVERY_PRODUCTS.size}
}
function publicCatalog(data,user,unlocked=new Set()){return data.catalog.map(({creator,sourceListing,...e})=>{const revealed=!!user&&unlocked.has(e.id);return {...e,color:revealed?e.color:"#A0A0A0",revealed,mine:!!user&&creator===user}})}
function heldDto(row){const e=correctedLegacyMix(JSON.parse(row.emotion_json));if(e.kind==="mixed"){
 const ratio=Number(String(e.property||"").match(/(\d+):(\d+)/)?.[1]),def=DISCOVERY_PRODUCTS.get(e.name);
 if(!e.discoveryId&&def&&ratio>=35&&ratio<=65&&Array.isArray(e.components)&&e.components.slice().sort().join("|")===def.components.slice().sort().join("|")){e.id=def.id;e.discoveryId=def.id}
 if(!e.scene)e.scene=sceneFor(e.name,e.components,ratio)
 }return {...e,uid:row.id,price:row.paid,acquiredAt:row.acquired_at,sourceListing:row.listing_id||null,purchaseId:row.purchase_id||null,status:row.status}}
function mixReceiptItem(e){return {name:e.name,color:e.color,price:0,ml:e.ml,shape:e.shape,desc:e.desc,kind:"mixed"}}
function legacyMixReceipt(row){
 const e=heldDto(row),ratio=Number(String(e.property||"").match(/(\d+):(\d+)/)?.[1]),valid=Number.isFinite(ratio)&&ratio>=5&&ratio<=95;
 return {id:"MIX-"+row.id,kind:"mix",holdingId:row.id,time:row.acquired_at,total:0,items:[mixReceiptItem(e)],inputs:(e.components||[]).map((name,i)=>({name,ratio:valid?(i===0?ratio:100-ratio):null})),reward:Number(row.reward)||0,advice:[]}
}
// Listing documents are derived from the durable approval and transfer records.
// The story and all buyer/account identifiers are intentionally excluded.
const LISTING_PROOF_FIELDS="l.id,l.name,l.category,l.color,l.shape,l.status,l.submitted_at,l.approved_at,l.auto_acquired,l.sold_at,CASE WHEN l.auto_acquired=0 THEN h.paid END AS sale_paid";
const LISTING_PROOF_JOIN=" FROM listings l LEFT JOIN holdings h ON h.listing_id=l.id ";
function listingReceipts(l){
 if(l.approved_at==null)return [];
 const base={listingId:l.id,items:[{name:l.name,color:l.color,shape:l.shape,ml:30,kind:"community",desc:"관리자 검수를 거쳐 등록된 감정입니다."}],advice:[]};
 const registration={...base,id:"REG-"+l.id,kind:"registration",time:l.approved_at,submittedAt:l.submitted_at,total:30};
 // The approval and acquisition triggers credit 30 E each. A direct community
 // purchase credits 70% of the original holding's paid amount, not today's quote.
 // When the exchange already acquired the listing, a later buyer never pays
 // another settlement to the original author.
 if(l.auto_acquired)return [registration,{...base,id:"SALE-"+l.id,kind:"sale",time:l.approved_at+3*DAY,settlement:"auto",total:30}];
 if(l.sold_at!=null&&l.sale_paid!=null)return [registration,{...base,id:"SALE-"+l.id,kind:"sale",time:l.sold_at,settlement:"buyer",gross:l.sale_paid,total:Math.floor(l.sale_paid*7/10)}];
 return [registration]
}
async function stateData(db,user,admin,ts,market){
 market=market||await marketData(db,ts);
 if(!user)return {signedIn:false,admin:false,balance:null,catalog:publicCatalog(market,null),quotes:market.quotes,discoveryTotal:market.discoveryTotal,inventory:[],ownListings:[],history:[],archive:[],receipts:[],usageStats:[]};
 const [acc,holds,own,history,archive,receipts,paletteRows,unlockedRows,legacyDiscoveries,legacyMixes,usageRows]=await Promise.all([
 first(db,"SELECT balance FROM accounts WHERE id=?",user),
 all(db,"SELECT * FROM holdings WHERE user_id=? AND status='active' ORDER BY acquired_at DESC LIMIT 250",user),
 all(db,"SELECT "+LISTING_PROOF_FIELDS+LISTING_PROOF_JOIN+"WHERE l.creator=? ORDER BY l.submitted_at DESC LIMIT 100",user),
 all(db,"SELECT kind AS type,name,amount,created_at AS time FROM ledger WHERE user_id=? ORDER BY id DESC LIMIT 150",user),
 all(db,"SELECT h.id,h.name,h.color,h.status,h.listing_id,l.status AS listing_status FROM holdings h JOIN listings l ON l.id=h.listing_id WHERE h.user_id=? AND h.status IN ('used','mixed') ORDER BY h.acquired_at DESC LIMIT 100",user),
 all(db,"SELECT id,receipt FROM actions WHERE user_id=? AND receipt IS NOT NULL AND kind IN ('buy','mix') ORDER BY created_at DESC LIMIT 50",user),
 all(db,"SELECT name,color,status,acquired_at,purchase_id FROM holdings WHERE user_id=? ORDER BY acquired_at DESC LIMIT 20",user),
 all(db,"SELECT DISTINCT json_extract(emotion_json,'$.id') AS emotion_id FROM holdings WHERE user_id=? AND (purchase_id IS NOT NULL OR json_extract(emotion_json,'$.discoveryId') IS NOT NULL) AND status IN ('active','used','mixed')",user),
 all(db,"SELECT d.name FROM discoveries d JOIN holdings h ON h.id=d.first_holding_id WHERE h.user_id=? AND h.status IN ('active','used','mixed')",user),
 all(db,"SELECT h.*,CASE WHEN d.first_holding_id IS NOT NULL THEN 30 ELSE 0 END AS reward FROM holdings h LEFT JOIN discoveries d ON d.first_holding_id=h.id WHERE h.user_id=? AND json_extract(h.emotion_json,'$.kind')='mixed' AND NOT EXISTS (SELECT 1 FROM actions a WHERE a.id='MIX-'||h.id AND a.kind='mix') ORDER BY h.acquired_at DESC LIMIT 50",user),
 all(db,"SELECT h.name,SUM(CASE WHEN c.kind='used' THEN 1 ELSE 0 END) AS opened,SUM(CASE WHEN c.kind='mixed' THEN 1 ELSE 0 END) AS ingredients,MAX(c.created_at) AS last_used FROM holdings h JOIN consumption c ON c.holding_id=h.id WHERE h.user_id=? AND c.kind IN ('used','mixed') GROUP BY h.name",user)
 ]);
 // Account-private lifetime use counts include consumed bottles, independent of
 // the 150-entry transaction history and the current inventory limit.
 const usage=new Map();
 for(const row of usageRows){const key=nameToken(row.name),stat=usage.get(key)||{name:row.name,opened:0,ingredients:0,lastUsed:0};stat.opened+=Number(row.opened);stat.ingredients+=Number(row.ingredients);stat.lastUsed=Math.max(stat.lastUsed,Number(row.last_used));usage.set(key,stat)}
 const usageStats=[...usage.values()].sort((a,b)=>b.lastUsed-a.lastUsed||a.name.localeCompare(b.name,"ko"));
 const paletteRaw=[...paletteRows.map(x=>({name:x.name,color:x.color,active:x.status==="active"||(!!x.purchase_id&&["used","mixed"].includes(x.status)),time:x.acquired_at})),...own.map(x=>({name:x.name,color:x.color,active:["pending","listed"].includes(x.status)&&!x.auto_acquired,time:x.submitted_at}))].sort((a,b)=>b.time-a.time);const palette=[];for(const x of paletteRaw){const old=palette.find(q=>q.color===x.color);if(old){old.active=old.active||x.active;continue}palette.push(x)} 
 const pending=admin?Number((await first(db,"SELECT count(*) AS n FROM listings WHERE status='pending'")).n):0;
 return {signedIn:true,admin,adminPending:pending,palette:palette.slice(0,12),balance:acc.balance,catalog:publicCatalog(market,user,new Set([...unlockedRows.map(r=>r.emotion_id),...legacyDiscoveries.map(r=>DISCOVERY_PRODUCTS.get(r.name)?.id).filter(Boolean),...holds.map(heldDto).map(e=>e.discoveryId).filter(Boolean)])),quotes:market.quotes,discoveryTotal:market.discoveryTotal,inventory:holds.map(heldDto),usageStats,ownListings:own,history,archive:archive.map(a=>({id:a.id,name:a.name,color:a.color,available:a.listing_status!=="removed"})),receipts:[...receipts.map(r=>correctedMixReceipt(JSON.parse(r.receipt))),...legacyMixes.map(legacyMixReceipt),...own.flatMap(listingReceipts)].sort((a,b)=>b.time-a.time).slice(0,50)};
}
async function owned(db,user,id){const r=await first(db,"SELECT * FROM holdings WHERE id=? AND user_id=? AND status='active'",id,user);if(!r)fail("보유 중인 감정이 아니거나 이미 처리되었습니다.",409);return r}
function recipe(a,b,r,particle=withParticle){
 const dom=r>=.5?a:b,sub=r>=.5?b:a;let name,desc;
 const known=RECIPES[a.name+"|"+b.name]||RECIPES[b.name+"|"+a.name]||RECIPES[catById(a.category)?.name+"|"+catById(b.category)?.name]||RECIPES[catById(b.category)?.name+"|"+catById(a.category)?.name];
 if(a.name===b.name){name=a.name+"의 농축";desc=particle(a.name,"을","를")+" 두 번 모아 그 감각이 짙어진 상태."}
 else if(r>=.7||r<=.3){name=particle(sub.name,"이","가")+" 살짝 스민 "+dom.name;desc=particle(dom.name,"이","가")+" 주된 마음이지만 그 안에 "+sub.name+"도 조금 남아 있는 상태."}
 else if(known){[name,desc]=known}
 else{name=particle(a.name,"과","와")+" "+b.name+" 사이의 마음";desc=particle(a.name,"과","와")+" "+particle(b.name,"이","가")+" 같은 순간에 공존하는 복합적인 마음."}
 // Older versions truncated free-form names mid-word. Keep legacy matching
 // exact, but give new over-length combinations a whole, grammatical title.
 if(particle===withParticle&&name.length>120){
  const short=value=>Array.from(value).slice(0,38).join("")+(Array.from(value).length>38?"…":"");
  name=a.name===b.name?"감정 ‘"+short(a.name)+"’의 농축":r>=.7||r<=.3?"감정 ‘"+short(sub.name)+"’의 흔적이 스민 ‘"+short(dom.name)+"’":"‘"+short(a.name)+"’ 감정과 ‘"+short(b.name)+"’ 감정의 조합";
  if(name.length>120)name=a.name===b.name?"같은 감정의 농축":"두 감정의 조합";
 }
 return {name:name.slice(0,120),desc}
}
function correctedLegacyMix(e){
 if(e.kind!=="mixed"||e.grammarVersion===2||!Array.isArray(e.components)||e.components.length!==2||!e.components.every(x=>typeof x==="string"&&x))return e;
 const ratio=Number(String(e.property||"").match(/(\d+):(\d+)/)?.[1]);
 if(!Number.isFinite(ratio)||ratio<5||ratio>95)return e;
 const [a,b]=e.components.map(name=>({name,category:emotionKey(name)}));
 const before=recipe(a,b,ratio/100,oldParticle),after=recipe(a,b,ratio/100);
 // Never broadly replace substrings in someone else's title. A legacy title
 // is corrected only when it exactly matches the old generated recipe.
 const name=e.name===before.name?after.name:e.name;
 const desc=e.desc===before.desc?after.desc:e.desc;
 const scene=sceneFor(after.name,e.components,ratio);if(name!==after.name)scene.heading=name;
 return {...e,name,desc,scene,...(name!==e.name?{category:emotionKey(name),marketKey:emotionKey(name)}:{})}
}
function correctedMixReceipt(r){
 if(r.kind!=="mix"||r.grammarVersion===2||r.inputs?.length!==2||r.items?.length!==1)return r;
 const ratio=r.inputs[0].ratio;
 if(typeof ratio!=="number"||!Number.isFinite(ratio)||ratio+r.inputs[1].ratio!==100)return r;
 const old=r.items[0],e=correctedLegacyMix({...old,kind:"mixed",components:r.inputs.map(x=>x.name),property:"혼합액 · "+ratio+":"+(100-ratio)});
 return {...r,items:[{...old,name:e.name,desc:e.desc}]}
}
function blend(a,b,r){const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));return "#"+rgb(a).map((x,i)=>Math.round(x*r+rgb(b)[i]*(1-r)).toString(16).padStart(2,"0")).join("")}
function cartAdvice(items){const set=new Set(items.map(e=>e.category));return CART_RULES.filter(([a,b])=>set.has(a)&&set.has(b)).map(x=>x[2])}
function toHolding(e){const {creator,sourceListing,mine,stock,basePrice,recentPurchases,priceMin,priceMax,...out}=e;return out}
async function jsonBody(request){if((Number(request.headers.get("Content-Length"))||0)>20000)fail("요청 크기가 너무 큽니다.",413);const s=await request.text();if(s.length>20000)fail("요청 크기가 너무 큽니다.",413);try{return JSON.parse(s)}catch{fail("잘못된 요청입니다.")}}
async function api(request,env,identity){
 const db=env.DB;if(!db)return asJson({error:"공동 거래소 DB가 연결되지 않았습니다."},503);
 const path=new URL(request.url).pathname,method=request.method,ts=now(),user=identity?.id||null,admin=identity?.admin===true;
 try{
  if(method!=="GET"&&method!=="POST")fail("지원하지 않는 요청입니다.",405);
  if(method==="POST"){if(!user)fail("로그인 후 이용하십시오.",401);sameOriginPost(request)}
  await ensure(db,user,ts);await autoAcquire(db,ts);
  if(method==="GET"){
   if(path==="/api/state")return asJson({...await stateData(db,user,admin,ts),accountReady:authReady(env)});
   if(!user)fail("로그인 후 이용하십시오.",401);
   if(path==="/api/mix-receipt"){
    const id=clean(new URL(request.url).searchParams.get("id"),80);
    const row=await first(db,"SELECT receipt FROM actions WHERE id=? AND user_id=? AND kind='mix'","MIX-"+id,user);
    if(row?.receipt)return asJson({receipt:correctedMixReceipt(JSON.parse(row.receipt))});
    const old=await first(db,"SELECT h.*,CASE WHEN d.first_holding_id IS NOT NULL THEN 30 ELSE 0 END AS reward FROM holdings h LEFT JOIN discoveries d ON d.first_holding_id=h.id WHERE h.id=? AND h.user_id=? AND json_extract(h.emotion_json,'$.kind')='mixed'",id,user);
    if(!old)fail("보유 계정의 조제 기록을 찾을 수 없습니다.",404);
    return asJson({receipt:legacyMixReceipt(old)})
   }
   if(path==="/api/listing-receipt"){
    const params=new URL(request.url).searchParams,id=clean(params.get("id"),80),kind=params.get("kind");
    if(!["registration","sale"].includes(kind))fail("올바른 증명서 유형을 선택하십시오.");
    const row=await first(db,"SELECT "+LISTING_PROOF_FIELDS+LISTING_PROOF_JOIN+"WHERE l.id=? AND l.creator=?",id,user);
    const receipt=row&&listingReceipts(row).find(r=>r.kind===kind);
    if(!receipt)fail("발급 가능한 감정 기록을 찾을 수 없습니다.",404);
    return asJson({receipt})
   }
   if(path==="/api/story"){const id=new URL(request.url).searchParams.get("id");const h=await first(db,"SELECT h.name,h.status,h.listing_id,l.story,l.status AS listing_status FROM holdings h JOIN listings l ON l.id=h.listing_id WHERE h.id=? AND h.user_id=? AND h.status IN ('used','mixed')",id,user);if(!h)fail("개봉한 이야기만 열람할 수 있습니다.",404);return asJson({name:h.name,story:h.listing_status==="removed"?"":h.story,available:h.listing_status!=="removed"&&!!h.story,listingId:h.listing_id,holdingId:id})}
   if(path==="/api/admin"){if(!admin)fail("관리자 전용입니다.",403);const pending=await all(db,"SELECT id,name,story,category,color,submitted_at FROM listings WHERE status='pending' ORDER BY submitted_at ASC LIMIT 150");const reports=await all(db,"SELECT r.id,r.reason,r.created_at,r.listing_id,l.name,l.story,l.status FROM reports r JOIN listings l ON l.id=r.listing_id WHERE r.resolved=0 ORDER BY r.created_at ASC LIMIT 100");return asJson({pending,reports})}
   fail("경로를 찾을 수 없습니다.",404)
  }
  const body=await jsonBody(request);if(!body||typeof body!=="object")fail("잘못된 요청입니다.");
  if(path==="/api/submit"){
   const name=clean(body.name,120),story=clean(body.story,800),category=emotionKey(name),color=clean(body.color,7);if(story.length<20)fail("관련 이야기를 20자 이상 적어 주십시오.");if(body.consent!==true)fail("이야기 전달 동의가 필요합니다.");if(!/^#[0-9a-f]{6}$/i.test(color))fail("색상이 올바르지 않습니다.");validateText(name,story);
   await run(db,"INSERT INTO listings(id,creator,name,story,category,color,shape,submitted_at) VALUES(?,?,?,?,?,?,?,?)",uid(),user,name,story,category,color.toUpperCase(),Math.min(6,Math.max(0,Math.trunc(Number(body.shape)||0))),ts);
   return asJson({message:"검수 신청 완료. 승인 시 30 E가 입금됩니다."})
  }
  if(path==="/api/checkout"){
   const orderId=clean(body.orderId,80);if(!/^[A-Za-z0-9_-]+$/.test(orderId))fail("잘못된 거래 번호입니다.");
   const existing=await first(db,"SELECT user_id,receipt,kind FROM actions WHERE id=?",orderId);if(existing){if(existing.user_id!==user||existing.kind!=="buy")fail("잘못된 거래 번호입니다.",409);return asJson({receipt:JSON.parse(existing.receipt)})}
   if(!Array.isArray(body.items)||!body.items.length||body.items.length>10)fail("장바구니에는 최대 10병을 담을 수 있습니다.");
   const market=await marketData(db,ts),items=body.items.map(x=>{const e=market.catalog.find(e=>e.id===x.id);if(!e||e.creator===user)fail("이미 판매되었거나 매수할 수 없는 감정이 있습니다.",409);if(e.price!==x.price)fail("시세가 변경되었습니다. 장바구니의 가격을 확인해 주십시오.",409);return e});
   if(new Set(items.filter(x=>x.kind==="community").map(x=>x.id)).size!==items.filter(x=>x.kind==="community").length)fail("사용자 감정은 한 병만 매수할 수 있습니다.");
   const total=items.reduce((a,b)=>a+b.price,0);
   const receipt={id:orderId,time:ts,total,items:items.map(e=>({name:e.name,color:e.color,price:e.price,ml:e.ml,shape:e.shape,desc:e.desc,kind:e.kind})),advice:cartAdvice(items)};
   const stmts=[dbp(db,"INSERT INTO actions(id,kind,user_id,total,created_at,receipt) VALUES(?,'buy',?,?,?,?)",orderId,user,total,ts,JSON.stringify(receipt))];
   for(const e of items){const h=toHolding(e);stmts.push(dbp(db,"INSERT INTO holdings(id,user_id,listing_id,emotion_json,category,name,color,paid,acquired_at,purchase_id) VALUES(?,?,?,?,?,?,?,?,?,?)",uid(),user,e.sourceListing||null,JSON.stringify(h),e.marketKey,e.name,e.color,e.price,ts,orderId),dbp(db,"INSERT INTO ledger(user_id,kind,name,amount,created_at) VALUES(?,'매수',?,?,?)",user,e.name,-e.price,ts),dbp(db,"INSERT INTO events(category,kind,created_at) VALUES(?,'buy',?)",e.marketKey,ts))}
   await db.batch(stmts);return asJson({receipt})
  }
  if(path==="/api/use"){
   const id=clean(body.id,80),h=await owned(db,user,id);await run(db,"INSERT INTO consumption(holding_id,user_id,kind,created_at) VALUES(?,?,'used',?)",id,user,ts);
   let story=null;if(h.listing_id){const l=await first(db,"SELECT story,status FROM listings WHERE id=?",h.listing_id);story=l?.status==="removed"?"":l?.story||""}
   return asJson({emotion:heldDto(h),story,holdingId:id})
  }
  if(path==="/api/resell"){
   const id=clean(body.id,80),h=await owned(db,user,id);if(JSON.parse(h.emotion_json).id==="S0004")fail("이 상품은 환불 불가 설정입니다.");
   const amount=Math.max(10,Math.floor(h.paid*.7));await run(db,"INSERT INTO consumption(holding_id,user_id,kind,amount,created_at) VALUES(?,?,'sold',?,?)",id,user,amount,ts);return asJson({amount})
  }
  if(path==="/api/mix"){
   const a=clean(body.a,80),b=clean(body.b,80),ratio=Number(body.ratio);if(a===b||!Number.isFinite(ratio)||ratio<5||ratio>95||ratio%5!==0)fail("서로 다른 원료와 유효한 혼합 비율을 선택하십시오.");
   const [ha,hb]=await Promise.all([owned(db,user,a),owned(db,user,b)]),ea=heldDto(ha),eb=heldDto(hb),r=ratio/100,rec=recipe(ea,eb,r);const name=clean(body.name||rec.name,120);validateText(name);
   const def=qualifyingDiscovery(ea,eb,ratio,name),components=[ea.name,eb.name];
   const scene=sceneFor(rec.name,components,ratio);if(name!==rec.name)scene.heading=name;
   const e={id:def?.id||"M"+uid().slice(0,8),kind:"mixed",grammarVersion:2,category:emotionKey(name),marketKey:emotionKey(name),name,en:"COMPOUND",type:"조제 감정",shape:(ea.shape+eb.shape+1)%7,color:blend(ea.color,eb.color,r),desc:rec.desc,property:"혼합액 · "+ratio+":"+(100-ratio),method:"개봉형",experience:"compound",scene,ml:Math.min(30,ea.ml+eb.ml),price:Math.round((ha.paid+hb.paid)/2),components,...(def?{discoveryId:def.id}:{})};
   const id=uid(),stmts=[dbp(db,"INSERT INTO consumption(holding_id,user_id,kind,created_at) VALUES(?,?,'mixed',?)",a,user,ts),dbp(db,"INSERT INTO consumption(holding_id,user_id,kind,created_at) VALUES(?,?,'mixed',?)",b,user,ts),dbp(db,"INSERT INTO holdings(id,user_id,emotion_json,category,name,color,paid,acquired_at) VALUES(?,?,?,?,?,?,?,?)",id,user,JSON.stringify(e),e.category,e.name,e.color,e.price,ts),dbp(db,"INSERT INTO ledger(user_id,kind,name,amount,created_at) VALUES(?,'조제',?,0,?)",user,name,ts)];
   if(def)stmts.push(dbp(db,"INSERT OR IGNORE INTO discoveries(name,discoverer,first_holding_id,discovered_at) VALUES(?,?,?,?)",name,user,id,ts));
   const receipt={id:"MIX-"+id,kind:"mix",grammarVersion:2,holdingId:id,time:ts,total:0,items:[mixReceiptItem(e)],inputs:[{name:ea.name,ratio,color:ea.color,ml:ea.ml},{name:eb.name,ratio:100-ratio,color:eb.color,ml:eb.ml}],reward:0,advice:[]};
   stmts.push(dbp(db,"INSERT INTO actions(id,kind,user_id,total,created_at,receipt) VALUES(?,'mix',?,0,?,json_set(?,'$.reward',CASE WHEN EXISTS(SELECT 1 FROM discoveries WHERE first_holding_id=?) THEN 30 ELSE 0 END))",receipt.id,user,ts,JSON.stringify(receipt),id));
   await db.batch(stmts);
   const record=await first(db,"SELECT receipt FROM actions WHERE id=? AND user_id=?",receipt.id,user),savedReceipt=JSON.parse(record.receipt),firstDiscovery=savedReceipt.reward>0;
   return asJson({message:"조제 완료",id,emotion:{...e,uid:id,acquiredAt:ts,sourceListing:null,purchaseId:null,status:"active"},discovery:def?{id:def.id,name,first:firstDiscovery,reward:savedReceipt.reward}:null,receipt:savedReceipt})
  }
  if(path==="/api/withdraw"){
   const id=clean(body.id,80);const row=await first(db,"SELECT * FROM listings WHERE id=? AND creator=? AND status<>'removed'",id,user);if(!row)fail("해당 등록 감정을 찾을 수 없습니다.",404);await run(db,"UPDATE listings SET status='removed',story='' WHERE id=? AND creator=?",id,user);return asJson({message:"이야기가 철회되었습니다."})
  }
  if(path==="/api/report"){
   const id=clean(body.holdingId,80),reason=clean(body.reason,100);if(!["욕설 또는 비하","자해·자살 관련 내용","개인정보","기타 부적절한 내용"].includes(reason))fail("신고 사유를 선택하십시오.");
   const h=await first(db,"SELECT listing_id FROM holdings WHERE id=? AND user_id=? AND listing_id IS NOT NULL AND status IN ('used','mixed')",id,user);if(!h)fail("열람한 이야기만 신고할 수 있습니다.");
   await run(db,"INSERT OR IGNORE INTO reports(id,listing_id,buyer,reason,created_at) VALUES(?,?,?,?,?)",uid(),h.listing_id,user,reason,ts);return asJson({message:"신고가 접수되었습니다."})
  }
  if(path==="/api/moderate"){
   if(!admin)fail("관리자 전용입니다.",403);const id=clean(body.id,80),decision=body.decision;
   if(decision==="approve"){const listing=await first(db,"SELECT name FROM listings WHERE id=? AND status='pending'",id);if(listing)await run(db,"UPDATE listings SET status='listed',approved_at=?,category=? WHERE id=? AND status='pending'",ts,emotionKey(listing.name),id)}
   else if(decision==="reject")await run(db,"UPDATE listings SET status='rejected',story='' WHERE id=? AND status='pending'",id);
   else if(decision==="remove"){await db.batch([dbp(db,"UPDATE listings SET status='removed',story='' WHERE id=?",id),dbp(db,"UPDATE reports SET resolved=1 WHERE listing_id=?",id)])}
   else if(decision==="dismiss")await run(db,"UPDATE reports SET resolved=1 WHERE id=?",id);
   else fail("처리 유형을 확인하십시오.");return asJson({message:"검수 처리 완료"})
  }
  fail("경로를 찾을 수 없습니다.",404)
 }catch(err){if(err instanceof Problem)return asJson({error:err.message},err.status);const msg=String(err?.message||err);if(msg.includes("daily_limit"))return asJson({error:"오늘의 등록 한도(3건)에 도달했습니다."},429);if(msg.includes("CHECK constraint")&&msg.includes("balance"))return asJson({error:"보유 잔액이 부족합니다."},409);if(/unavailable|not_active|UNIQUE constraint|constraint failed/i.test(msg))return asJson({error:"다른 거래가 먼저 처리되었거나 잔액이 부족합니다. 새로 조회해 주십시오."},409);console.error("transaction error",msg.slice(0,180));return asJson({error:"거래소 처리 오류입니다. 잠시 후 다시 시도해 주십시오."},500)}
}
