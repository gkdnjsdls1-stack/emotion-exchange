"use strict";
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let checkoutAttempt=null,pendingAdd=null,renderedCatalog="",renderedQuotes="",renderedOwnListings="",renderedHistory="",renderedInventory="",renderedUsage="",codexMode="discovered",codexQuery="",sellDraft=null;
let ownedQuery="",ownedSort="recent",usageQuery="",usageSort="opened";
let state={signedIn:false,admin:false,balance:null,catalog:[],quotes:[],inventory:[],ownListings:[],history:[],archive:[],receipts:[],palette:[],usageStats:[]},route="market",filter="전체",query="",sort="default",invTab="owned",toastTimer,session=null,mixDraft=null,lastReceipt=null,cart=[],busy=false;
const categories=["전체","거래소 감정","사용자 등록","한정 감정"];
const quoteNameKey=name=>String(name).normalize("NFKC").trim().toLowerCase().replace(/\s+/gu," ");
const fmt=n=>Number(n).toLocaleString("ko-KR")+" E",uid=()=>crypto.randomUUID?.()||Date.now()+"-"+Math.random().toString(36).slice(2);
const reg=e=>e.id.startsWith("B")?e.id.slice(1):e.id.startsWith("S")?"L-"+e.id.slice(1):e.id.startsWith("U")?"U-"+e.id.slice(1,7).toUpperCase():e.id.slice(0,10).toUpperCase();
const dateStr=ts=>new Date(ts).toLocaleString("ko-KR",{dateStyle:"short",timeStyle:"short",timeZone:"Asia/Seoul"});
const login=()=>accountModal(),ensureLogin=()=>{if(state.signedIn)return true;accountModal();return false};
async function api(path,body){const response=await fetch("/api/"+path,{method:body===undefined?"GET":"POST",headers:body===undefined?{}:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),credentials:"same-origin",cache:"no-store"});let data;try{data=await response.json()}catch{throw Error("거래소 연결이 원활하지 않습니다.")}if(!response.ok)throw Error(data.error||"처리 오류");return data}
async function refresh(redraw=false){const next=await api("state"),catalogChanged=JSON.stringify(next.catalog)!==renderedCatalog,quotesChanged=JSON.stringify(next.quotes)!==renderedQuotes,listingsChanged=JSON.stringify(next.ownListings)!==renderedOwnListings,historyChanged=JSON.stringify([next.receipts,next.history])!==renderedHistory,inventoryChanged=JSON.stringify([next.inventory,next.usageStats])!==renderedInventory,usageChanged=JSON.stringify(next.usageStats)!==renderedUsage;state=next;refreshHeader();if(redraw&&!$("#dialog").open){if(route==="market"&&catalogChanged)list();else if(route==="quotes"&&quotesChanged)quotes();else if(route==="codex"&&catalogChanged)codex();else if(route==="inventory"&&invTab==="listings"&&listingsChanged)inventory();else if(route==="inventory"&&invTab==="owned"&&inventoryChanged)drawOwned();else if(route==="inventory"&&invTab==="usage"&&usageChanged)drawUsage();else if(route==="history"&&historyChanged)history()}return next}
function headerStatus(){return state.signedIn?"공동 거래소 연결":"로그인 필요"}
function refreshHeader(){$("#balance").textContent=state.balance===null?"시작":state.balance.toLocaleString("ko-KR");$(".balance b").hidden=!state.signedIn;$(".balance small").hidden=true;$("#ownedCount").textContent=state.inventory.length;$("#cartCount").textContent=cart.length;$("#cartCount").hidden=!cart.length;$("#adminLink").hidden=!state.admin}
function toast(msg){const t=$("#toast");if($("#dialog").open)$("#dialog").append(t);else document.body.append(t);t.textContent=msg;$("#toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("#toast").classList.remove("show"),3800)}
function title(k,h,p,meta=""){return `<div class="page-heading"><div><h1>${h}</h1>${p?'<p>'+p+'</p>':""}</div></div>`}
function pair(a,b){return `<div class="data-pair"><span>${esc(a)}</span><b>${esc(b)}</b></div>`}
function bottle(e,active=false,opts={}){return `<canvas class="bottle" data-bottle="${esc(e.id)}" data-active="${active?1:0}" data-uid="${esc(e.uid||"")}" data-fill="${opts.fill??1}" data-open="${opts.open?1:0}" data-live="${opts.live?1:0}" role="img" aria-label="${esc(e.name)}의 유리 감정 용기"></canvas>`}
function getEmotion(id,uuid){return uuid?(state.inventory.find(e=>e.uid===uuid)||session?.e||mixDraft?.e):state.catalog.find(e=>e.id===id)||state.inventory.find(e=>e.id===id)||mixDraft?.e}
function authNotice(){return state.signedIn?"":state.accountReady===false?'<div class="sign-box"><p>현재 계정 서비스를 준비하고 있습니다. 상점은 둘러볼 수 있습니다.</p></div>':'<div class="sign-box"><p>감정을 보관하려면 익명 계정이 필요합니다.</p><button class="primary wide" data-login>시작하기</button></div>'}
function product(e,inventory=false,metric=""){
 const kind=e.kind==="community"?"익명 등록":e.kind==="special"?"한정판":e.kind==="discovered"?"발견 감정":"";
 const visual=`<div class="visual">${kind?'<span class="kind">'+kind+'</span>':""}${bottle(e,inventory||e.revealed)}</div>`;
 const info=`<div class="product-main"><h3 class="product-name">${esc(e.name)}</h3><div class="product-bottom"><span class="price">${inventory?e.ml+" mL":fmt(e.price)}</span>${!inventory?'<span aria-hidden="true" class="product-arrow">↗</span>':""}</div>${metric?'<p class="product-metric">'+esc(metric)+'</p>':""}</div>`;
 return inventory?`<article class="product"><button type="button" class="owned-detail" data-owned-detail="${esc(e.uid)}" aria-label="${esc(e.name)} 상세 보기">${visual}${info}</button><div class="inventory-actions"><button class="primary" data-use="${e.uid}">개봉</button><button data-resell="${e.uid}">판매</button></div></article>`:`<button class="product product-tap" data-detail="${e.id}" aria-label="${esc(e.name)} ${fmt(e.price)} 상세 보기">${visual}${info}</button>`;
}
let searchOpen=false;
const MARKET_SORTS=[["default","기본순"],["new","신규순"],["popular","매수 많은 순"],["low","낮은 가격순"],["high","높은 가격순"],["name","가나다순"]];
const OWNED_SORTS=[["recent","최근 보관순"],["old","오래 보관순"],["count","보유 많은 순"],["opened","개봉 많은 순"],["ingredients","원료 사용순"],["name","가나다순"]];
const USAGE_SORTS=[["opened","개봉 많은 순"],["ingredients","원료 사용순"],["recent","최근 사용순"],["name","가나다순"]];
function sortOptions(options,selected){return options.map(([id,label])=>`<option value="${id}" ${selected===id?"selected":""}>${label}</option>`).join("")}
function searchSort(inputId,selectId,text,mode,options,placeholder,label){
 return `<div class="search-sort"><input id="${inputId}" type="search" placeholder="${placeholder}" value="${esc(text)}" aria-label="${placeholder}"><select id="${selectId}" aria-label="${label}">${sortOptions(options,mode)}</select></div>`
}
function market(){
 $("#app").innerHTML=`<section class="market-page"><div class="market-top"><h1>감정 고르기</h1><div class="market-tools"><button class="plain-tool" data-nav="quotes">시세</button></div></div>${searchSort("search","marketSort",query,sort,MARKET_SORTS,"감정 이름 검색","상점 정렬")}<div class="filter-row">${categories.map((c,i)=>`<button data-filter="${c}" class="${filter===c?"active":""}" aria-pressed="${filter===c}">${["전체","상점 감정","사람들의 감정","한정판"][i]}</button>`).join("")}</div><div id="editionNotice" class="edition-notice" hidden></div><div id="marketResults" class="sort-results" role="status"></div><div id="products" class="grid"></div></section>`;
 $("#search").oninput=e=>{query=e.target.value;list()};$("#marketSort").onchange=e=>{sort=e.target.value;list()};list()
}
function strip(up,down){return `<button data-nav="quotes"><span class="strip-title">${up.change>0?"상승 지수":"보합 지수"}</span><strong>${esc(up.name)} ${up.index} E</strong><span class="arrow"> · ${up.change>0?"+":""}${up.change}%</span></button><button data-nav="quotes"><span class="strip-title">${down.change<0?"하락 지수":"낮은 지수"}</span><strong>${esc(down.name)} ${down.index} E</strong><span class="arrow"> · ${down.change>0?"+":""}${down.change}%</span></button>`}
function matchCategory(e,c){return c==="전체"||c==="거래소 감정"&&["base","discovered"].includes(e.kind)||c==="사용자 등록"&&e.kind==="community"||c==="한정 감정"&&e.kind==="special"}
function matchesSearch(e,q){
 const key=quoteNameKey(q);return !key||[e.name,e.desc,e.id,e.en,...(e.components||[])].some(x=>x!=null&&quoteNameKey(x).includes(key))||(e.id&&quoteNameKey(reg(e)).includes(key))
}
function rankMarket(catalog,category,q,mode){
 const kindOrder={community:0,special:1,discovered:2,base:3},baseOrder=(a,b)=>(kindOrder[a.kind]??3)-(kindOrder[b.kind]??3);
 const recent=(a,b)=>(b.publishedAt??0)-(a.publishedAt??0)||baseOrder(a,b);
 const name=(a,b)=>a.name.localeCompare(b.name,"ko");
 const arr=catalog.filter(e=>matchCategory(e,category)&&matchesSearch(e,q));
 const compare={default:baseOrder,new:recent,popular:(a,b)=>(b.recentPurchases||0)-(a.recentPurchases||0)||recent(a,b),low:(a,b)=>a.price-b.price||baseOrder(a,b),high:(a,b)=>b.price-a.price||baseOrder(a,b),name:(a,b)=>name(a,b)||baseOrder(a,b)};
 return arr.sort(compare[mode]||baseOrder)
}
function list(){
 if(!$("#products"))return;
 renderedCatalog=JSON.stringify(state.catalog);
 const notice=$("#editionNotice");if(notice){const weekly=state.catalog.find(e=>e.weeklyEdition);notice.hidden=filter!=="한정 감정"||!weekly;if(!notice.hidden)notice.textContent="주간 한정판 3종 · 다음 교체 "+dateStr(weekly.availableUntil)+" (매주 월요일 0시)"}
 const arr=rankMarket(state.catalog,filter,query,sort);
 if($("#marketResults"))$("#marketResults").textContent=arr.length+"개"+(sort==="popular"?" · 최근 7일, 같은 이름 기준":"");
 $("#products").innerHTML=arr.length?arr.map(e=>product(e,false,sort==="popular"?"매수 "+(e.recentPurchases||0)+"병":sort==="new"&&e.publishedAt!=null?"공개 "+dateStr(e.publishedAt):"")).join(""):'<div class="empty" style="grid-column:1/-1">검색 결과가 없습니다.</div>';paintAll()
}
function codex(){
 renderedCatalog=JSON.stringify(state.catalog);
 const discovered=state.catalog.filter(e=>e.kind==="discovered"),base=state.catalog.filter(e=>e.kind==="base"),limited=state.catalog.filter(e=>e.kind==="special");
 $("#app").innerHTML=`<section class="subpage codex-page">${title("EMOTION INDEX","감정 도감","거래소에서 발견하고 기록한 감정들입니다.")}<div class="codex-summary"><div><small>공동 발견</small><strong>${discovered.length}<span> 종</span></strong></div><div><small>아직 발견하지 못한 조합</small><strong>${Math.max(0,(state.discoveryTotal||0)-discovered.length)}<span> 종</span></strong></div></div><div class="codex-tabs">${[["discovered","발견 감정",discovered.length],["base","기본 감정",base.length],["special","현재 한정판",limited.length]].map(([id,label,count])=>`<button data-codex-mode="${id}" class="${codexMode===id?"active":""}">${label} ${count}</button>`).join("")}</div><div class="field"><input type="search" id="codexSearch" aria-label="도감 검색" placeholder="감정 이름 또는 원료 검색" value="${esc(codexQuery)}"></div><div class="codex-list" id="codexList"></div></section>`;
 const redraw=()=>{const key=codexQuery.trim().toLowerCase(),items=state.catalog.filter(e=>e.kind===codexMode&&(!key||[e.name,e.desc,...(e.components||[])].some(x=>String(x).toLowerCase().includes(key))));$("#codexList").innerHTML=items.length?items.map(e=>`<button class="codex-entry" data-detail="${esc(e.id)}"><div class="codex-vessel">${bottle(e,e.revealed)}</div><div class="codex-record"><small>${esc(e.id)} · ${e.kind==="discovered"?"공동 발견":e.kind==="special"?"한정판":"기본 감정"}</small><strong>${esc(e.name)}</strong><p>${esc(e.desc)}</p>${e.components?`<small>${esc(e.components.join(" + "))}</small>`:""}${e.discoveredAt?`<small>최초 발견 ${esc(dateStr(e.discoveredAt))}</small>`:""}</div><span aria-hidden="true">↗</span></button>`).join(""):`<div class="empty"><h3>${key?"검색 결과가 없습니다.":"아직 발견된 감정이 없습니다."}</h3>${!key&&codexMode==="discovered"?'<p>두 감정을 섞어 새로운 조합을 발견해 보세요.</p><button class="primary" data-nav="mix">감정 섞기</button>':""}</div>`;paintAll()};
 $("#codexSearch").oninput=e=>{codexQuery=e.target.value;redraw()};redraw()
}
function palette(){const p=state.palette||[],slots=[...p,...Array.from({length:Math.max(0,8-p.length)},()=>({active:false,color:"#dededc",name:"미보유"}))];return `<section class="palette-card"><div class="palette" role="img" aria-label="나의 감정 색상">${slots.map(x=>`<span title="${esc(x.name)}" style="background:${x.active?x.color:"#dededc"}"></span>`).join("")}</div></section>`}
function usageByName(rows){return new Map((rows||[]).map(row=>[quoteNameKey(row.name),row]))}
function rankOwned(items,stats,q,mode){
 const uses=usageByName(stats),counts=new Map();
 for(const e of items){const key=quoteNameKey(e.name);counts.set(key,(counts.get(key)||0)+1)}
 const count=e=>counts.get(quoteNameKey(e.name))||0,stat=(e,key)=>uses.get(quoteNameKey(e.name))?.[key]||0;
 const recent=(a,b)=>b.acquiredAt-a.acquiredAt||a.name.localeCompare(b.name,"ko");
 const compare={recent,old:(a,b)=>a.acquiredAt-b.acquiredAt||a.name.localeCompare(b.name,"ko"),count:(a,b)=>count(b)-count(a)||recent(a,b),opened:(a,b)=>stat(b,"opened")-stat(a,"opened")||recent(a,b),ingredients:(a,b)=>stat(b,"ingredients")-stat(a,"ingredients")||recent(a,b),name:(a,b)=>a.name.localeCompare(b.name,"ko")||recent(a,b)};
 const metric=e=>mode==="count"?"보유 "+count(e)+"병":mode==="opened"?"개봉 "+stat(e,"opened")+"병":mode==="ingredients"?"원료 사용 "+stat(e,"ingredients")+"병":"";
 return {items:items.filter(e=>matchesSearch(e,q)).sort(compare[mode]||recent),metric}
}
function rankUsage(rows,q,mode){
 const recent=(a,b)=>b.lastUsed-a.lastUsed||a.name.localeCompare(b.name,"ko"),compare={opened:(a,b)=>b.opened-a.opened||recent(a,b),ingredients:(a,b)=>b.ingredients-a.ingredients||recent(a,b),recent,name:(a,b)=>a.name.localeCompare(b.name,"ko")||recent(a,b)};
 return rows.filter(e=>matchesSearch(e,q)).sort(compare[mode]||compare.opened)
}
function drawOwned(){
 const results=$("#ownedResults");if(!results)return;
 renderedInventory=JSON.stringify([state.inventory,state.usageStats]);
 const {items,metric}=rankOwned(state.inventory,state.usageStats,ownedQuery,ownedSort);
 $("#ownedCountLabel").textContent=items.length+"병"+(["opened","ingredients"].includes(ownedSort)?" · 내 전체 사용 기록 기준":"");
 results.innerHTML=items.length?`<div class="grid">${items.map(e=>product(e,true,metric(e))).join("")}</div>`:state.inventory.length?'<div class="empty">검색 결과가 없습니다.</div>':'<div class="empty"><h3>보유 감정이 없습니다.</h3><p>감정을 매수하면 보관함에 등록됩니다.</p><button class="primary" data-nav="market">감정 매수</button></div>';
 paintAll()
}
function drawUsage(){
 const results=$("#usageResults");if(!results)return;
 renderedUsage=JSON.stringify(state.usageStats);
 const rows=state.usageStats||[],items=rankUsage(rows,usageQuery,usageSort);
 $("#usageCountLabel").textContent=items.length+"종 · 총 개봉 "+rows.reduce((n,e)=>n+e.opened,0)+"병 · 조제 원료 "+rows.reduce((n,e)=>n+e.ingredients,0)+"병";
 results.innerHTML=items.length?`<div class="usage-list">${items.map(e=>`<article class="usage-row"><strong>${esc(e.name)}</strong><div><span>개봉 <b>${e.opened}</b>병</span><span>조제 원료 <b>${e.ingredients}</b>병</span></div></article>`).join("")}</div>`:`<div class="empty">${rows.length?"검색 결과가 없습니다.":"개봉하거나 조제에 사용한 감정이 아직 없습니다."}</div>`
}
function inventory(){
 if(!state.signedIn){$("#app").innerHTML='<div class="subpage">'+title("STORAGE","내 감정","")+authNotice()+'</div>';return}let content="";
 if(invTab==="owned")content=searchSort("ownedSearch","ownedSort",ownedQuery,ownedSort,OWNED_SORTS,"보관함 검색","보관함 정렬")+'<div id="ownedCountLabel" class="sort-results" role="status"></div><div id="ownedResults"></div>';
 if(invTab==="usage")content=searchSort("usageSearch","usageSort",usageQuery,usageSort,USAGE_SORTS,"사용한 감정 검색","사용 기록 정렬")+'<div id="usageCountLabel" class="sort-results" role="status"></div><div id="usageResults"></div>';
 if(invTab==="listings")content=listingCards();
 if(invTab==="archive")content=state.archive.length?`<div class="listing-list">${state.archive.map(x=>`<article class="listing-card"><div><h3>${esc(x.name)}</h3><p>${x.available?"개봉한 이야기":"이야기가 철회되었습니다."}</p></div><button data-story="${x.id}" ${x.available?"":"disabled"}>열람</button></article>`).join("")}</div>`:'<div class="empty">개봉한 사용자 이야기가 아직 없습니다.</div>';
 $("#app").innerHTML=`<div class="subpage">${title("STORAGE","내 감정","")}${palette()}<div class="collection-tools"><button class="primary" data-nav="mix">감정 섞기</button><button data-nav="history">거래 기록</button></div><div class="tabbar">${[["owned","보관함"],["usage","사용 기록"],["listings","판매 기록"],["archive","이야기"]].map(([k,n])=>`<button class="${invTab===k?"active":""}" aria-pressed="${invTab===k}" data-inv-tab="${k}">${n}</button>`).join("")}</div>${content}</div>`;
 if(invTab==="owned"){$("#ownedSearch").oninput=e=>{ownedQuery=e.target.value;drawOwned()};$("#ownedSort").onchange=e=>{ownedSort=e.target.value;drawOwned()};drawOwned()}
 else if(invTab==="usage"){$("#usageSearch").oninput=e=>{usageQuery=e.target.value;drawUsage()};$("#usageSort").onchange=e=>{usageSort=e.target.value;drawUsage()};drawUsage()}
 else paintAll()
}
function listingCards(){
 renderedOwnListings=JSON.stringify(state.ownListings);const status={pending:"검수 대기",listed:"진열 중",sold:"판매 완료",rejected:"반려",removed:"철회"};
 return state.ownListings.length?`<div class="listing-list">${state.ownListings.map(l=>`<article class="listing-card own-listing"><div><span class="chip">${status[l.status]||l.status}${l.auto_acquired?" · 거래소 매입":""}</span><h3>${esc(l.name)}</h3><p>${dateStr(l.submitted_at)}${l.status==="listed"&&!l.auto_acquired?" · 자동 매입 예정 "+dateStr(l.approved_at+259200000):""}</p></div>${["pending","listed","sold"].includes(l.status)?`<button data-withdraw="${esc(l.id)}">철회</button>`:""}${l.approved_at!=null?`<div class="listing-documents"><button data-listing-proof="registration" data-listing-id="${esc(l.id)}">감정 등록증</button>${l.auto_acquired||(l.sold_at!=null&&l.sale_paid!=null)?`<button data-listing-proof="sale" data-listing-id="${esc(l.id)}">매각 확인증</button>`:""}</div>`:""}</article>`).join("")}</div>`:'<div class="empty">등록한 감정이 없습니다.</div>'
}
async function openListingProof(id,kind){
 const current=state.receipts.find(r=>r.listingId===id&&r.kind===kind);
 if(current){receipt(current);return}
 try{const data=await api("listing-receipt?id="+encodeURIComponent(id)+"&kind="+encodeURIComponent(kind));receipt(data.receipt)}catch(e){toast(e.message)}
}
function quotes(){renderedQuotes=JSON.stringify(state.quotes);const arr=[...state.quotes].sort((a,b)=>b.change-a.change||a.name.localeCompare(b.name,"ko"));const total=arr.reduce((n,x)=>n+x.buy,0),listCount=arr.reduce((n,x)=>n+x.supply,0);$("#app").innerHTML=`<div class="subpage">${title("MARKET INDEX","감정 시세","같은 이름의 감정의 수요와 공급이 반영됩니다.")}<div class="quote-overview"><span>최근 7일 매수 <b>${total}건</b></span><span>사용자 등록 재고 <b>${listCount}병</b></span></div><div class="quote-heading"><span>감정 이름</span><span>지수 / 등락</span></div><div class="quote-list">${arr.map(q=>`<article class="quote-row"><div class="quote-name"><strong>${esc(q.name)}</strong><small>매수 ${q.buy} · 등록 재고 ${q.supply}${q.seasonal?" · 계절·시간 보정 +"+q.seasonal+"%":""}</small></div><div class="quote-values"><b>${q.index}</b><span>${q.change>0?"+":""}${q.change}%</span></div></article>`).join("")}</div><p class="muted" style="margin-top:16px">지수 100은 기준가이며, 가격은 기준가의 70~130% 안에서 변동합니다. 최근 7일간의 거래 영향은 시간에 따라 줄어듭니다. 시세는 가상의 거래 지표입니다.</p><button class="quiet wide" data-nav="market">← 상점으로</button></div>`}
function history(){renderedHistory=JSON.stringify([state.receipts,state.history]);const rows=state.history;$("#app").innerHTML=`<div class="subpage">${title("TRANSACTION RECORD","거래 내역","계정에 기록된 가상 감정 거래 내역입니다.","총 "+rows.length+"건")}${authNotice()}${rows.length?`<div class="table-wrap"><table><thead><tr><th>거래 일시</th><th>구분</th><th>감정명</th><th>금액</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${dateStr(r.time)}</td><td><span class="tag">${esc(r.type)}</span></td><td>${esc(r.name)}</td><td>${r.amount>0?"+":""}${r.amount.toLocaleString("ko-KR")} E</td></tr>`).join("")}</tbody></table></div>`:'<div class="empty">아직 거래 내역이 없습니다.</div>'}${state.receipts.length?'<h3 style="margin-top:25px">거래 증명서</h3><div class="listing-list">'+state.receipts.map(r=>`<article class="listing-card"><div><h3>${esc(r.items[0]?.name||"감정")}${r.items.length>1?" 외 "+(r.items.length-1)+"병":""}</h3><p>${dateStr(r.time)} · ${r.kind==="mix"?"조제":["registration","sale"].includes(r.kind)?"+"+fmt(r.total):fmt(r.total)}${r.reward?" · +"+fmt(r.reward):""}</p></div><button data-receipt="${r.id}">${receiptPresentation(r).heading}</button></article>`).join("")+'</div>':""}</div>`}
function navigate(to){if(!["market","quotes","inventory","sell","mix","history","admin","codex"].includes(to))return;route=to;closeDialog();$$(".nav button").forEach(b=>{b.classList.toggle("active",(b.dataset.nav===to||(b.dataset.nav==="market"&&to==="quotes")||(b.dataset.nav==="inventory"&&["mix","history"].includes(to))));b.setAttribute("aria-current",b.classList.contains("active")?"page":"false")});({market,quotes,inventory,sell,mix,history,admin,codex})[to]();window.scrollTo({top:0,behavior:"instant"})}
function modal(content){const d=$("#dialog");$("#dialogContent").innerHTML=content;if(!d.open)d.showModal();document.body.style.overflow="hidden";paintAll()}
function modalHead(s){return `<div class="dialog-head"><b id="modalTitle">${esc(s)}</b><button class="close" data-close aria-label="닫기">×</button></div>`}
function closeDialog(){pendingAdd=null;stopSession();if($("#dialog").open)$("#dialog").close();document.body.append($("#toast"));document.body.style.overflow="";if(route==="market"&&renderedCatalog!==JSON.stringify(state.catalog))list()}
$("#dialog").addEventListener("close",()=>{if($("#dialog").open)return;pendingAdd=null;document.body.style.overflow="";document.body.append($("#toast"));stopSession();if(route==="market"&&renderedCatalog!==JSON.stringify(state.catalog))list()});$("#dialog").addEventListener("click",e=>{if(e.target===$("#dialog"))closeDialog()});
function detail(e,owned=false){if(!e)return;const proof=owned&&e.kind==="mixed";const origin=e.kind==="community"?"사람들의 감정":e.kind==="special"?"한정판":e.kind==="mixed"?"조제 감정":e.kind==="discovered"?"발견 감정":"상점 감정";
 const specs=owned?`<div class="owned-specs">${e.property?pair("성질",e.property):""}${e.method?pair("사용 방식",e.method):""}${pair(e.kind==="mixed"?"조제 기준가":"구매가",fmt(e.price))}${e.acquiredAt?pair("보관 일시",dateStr(e.acquiredAt)):""}${Array.isArray(e.components)?pair("조제 원료",e.components.join(" + ")):""}</div>`:"";
 const note=owned?(e.kind==="community"?"밀봉된 이야기는 개봉하면 읽을 수 있습니다.":"개봉하면 감정을 체험할 수 있습니다."):((e.revealed?"구매한 감정의 색이 복원되었습니다.":"구매하면 색이 나타납니다.")+(e.kind==="community"?" 개봉하면 이야기를 읽을 수 있습니다.":""));
 modal(`${modalHead(owned?"보유 감정 정보":"감정 정보")}<div class="detail"><div class="detail-visual">${bottle(e,owned||e.revealed)}</div><section class="detail-info"><h2>${esc(e.name)}</h2><p>${esc(e.desc)}</p><div class="detail-meta"><span>${e.ml} mL · ${origin}</span>${e.tag?'<span>'+esc(e.tag)+'</span>':""}${e.discoveredAt?'<span>최초 발견 '+esc(dateStr(e.discoveredAt))+'</span>':""}${!owned&&e.availableUntil?'<span>판매 종료 '+esc(dateStr(e.availableUntil))+'</span>':""}</div>${specs}${!owned&&e.components?pair("조제 원료",e.components.join(" + ")):""}${!owned&&e.priceMax!=null?`<div class="price-protection">${pair("기준가",fmt(e.basePrice))}${pair("시세 범위",fmt(e.priceMin)+" ~ "+fmt(e.priceMax))}</div>`:""}<p class="detail-note">${note}</p><div class="detail-actions">${owned?`<button class="primary" data-use="${esc(e.uid)}">개봉</button><button data-resell="${esc(e.uid)}">판매</button>`:`<button class="primary" data-add="${e.id}" ${e.mine?"disabled":""}>${e.mine?"내가 등록한 감정":fmt(e.price)+" · 담기"}</button>`}</div>${proof?`<button class="wide quiet" data-mix-proof="${esc(e.uid)}">조제 인수증 보기</button>`:""}${owned&&e.kind==="mixed"&&!e.discoveryId?`<button class="wide quiet" data-submit-mix="${esc(e.uid)}">이 감정을 이야기와 함께 등록</button>`:""}</section></div>`)}
async function openMixProof(id){const existing=state.receipts.find(r=>r.kind==="mix"&&r.holdingId===id);if(existing){receipt(existing);return}try{const data=await api("mix-receipt?id="+encodeURIComponent(id));receipt(data.receipt)}catch(err){toast(err.message)}}
function submitMix(id){const e=state.inventory.find(x=>x.uid===id);if(!e||e.kind!=="mixed")return;sellDraft=e;navigate("sell")}

function addCart(id){if(!state.signedIn){pendingAdd=id;accountModal();return}const e=state.catalog.find(e=>e.id===id);if(!e||e.mine)return;if(cart.length>=10){toast("장바구니는 최대 10병까지 담을 수 있습니다.");return}if(e.kind==="community"&&cart.includes(id)){toast("한 병만 구매할 수 있습니다.");return}cart.push(id);checkoutAttempt=null;refreshHeader();cartModal()}
const RULES=[["excitement","anxiety","고백 직전에 자주 관찰되는 조합입니다."],["longing","sorrow","새벽 시간대 개봉에 유의하십시오."],["courage","anger","행동 전 충분한 교반을 권장합니다."],["calm","motivation","정해진 속도 없이 꾸준히 진행할 수 있는 조합입니다."],["joy","longing","웃다가 울 수 있습니다."],["joy","sorrow","애틋함으로 조제될 가능성이 있는 조합입니다."],["relief","anxiety","상호 감정은 자동 상쇄되지 않습니다."]];
function cartModal(){const all=cart.map((id,i)=>({e:state.catalog.find(e=>e.id===id),i})),valid=all.filter(x=>x.e&&!x.e.mine),total=valid.reduce((n,x)=>n+x.e.price,0),cats=new Set(valid.map(x=>x.e.category)),advice=RULES.filter(([a,b])=>cats.has(a)&&cats.has(b));modal(`${modalHead("장바구니")}<div class="cart-panel">${all.length?all.map(({e,i})=>`<div class="cart-row"><div class="mini-visual">${e?bottle(e,e.revealed):""}</div><div><b>${e?esc(e.name):"매수 불가 — 재고 소진"}</b><small>${e?e.ml+" mL · "+esc(e.type):"장바구니에서 제거하십시오."}</small></div><div class="cart-r"><b>${e?fmt(e.price):"—"}</b><button data-remove-cart="${i}" aria-label="장바구니에서 제거">제거</button></div></div>`).join(""):'<div class="empty">담긴 감정이 없습니다.</div>'}${advice.length?`<div class="cart-alert"><b>조합 안내</b>${advice.map(a=>'<p>'+esc(a[2])+'</p>').join("")}</div>`:""}<div class="cart-total"><span>합계</span><strong>${fmt(total)}</strong></div><button class="primary wide" id="checkoutBtn" ${!all.length||valid.length!==all.length||state.balance<total?"disabled":""}>${state.balance<total?"잔액 부족":"구매하기"}</button><button class="wide quiet" style="margin-top:7px" data-close>상점으로 돌아가기</button></div>`);$("#checkoutBtn").onclick=()=>checkout(valid.map(x=>({id:x.e.id,price:x.e.price})))}
async function checkout(items){if(busy||!ensureLogin())return;busy=true;$("#checkoutBtn").disabled=true;$("#checkoutBtn").textContent="거래 처리 중";try{const signature=JSON.stringify(items);if(!checkoutAttempt||checkoutAttempt.signature!==signature)checkoutAttempt={id:uid(),signature};const r=await api("checkout",{orderId:checkoutAttempt.id,items});cart=[];checkoutAttempt=null;lastReceipt=r.receipt;await refresh();if(route==="market")list();receipt(r.receipt,true)}catch(e){toast(e.message);try{await refresh()}catch{}cartModal()}finally{busy=false}}
function receipt(r,fresh=false){if(!r)return;lastReceipt=r;const gained=fresh?state.inventory.filter(e=>e.purchaseId===r.id):[];if(gained.length){gained.forEach(e=>e.revealAt=performance.now());modal(`${modalHead("구매 완료")}<div class="purchase-reveal reveal immersive">${gained.slice(0,4).map(e=>'<div>'+bottle(e,true,{live:true})+'<strong>'+esc(e.name)+'</strong></div>').join("")}</div><div class="purchase-result"><p>감정이 도착했습니다.</p><button class="primary wide" ${gained.length===1?'data-use="'+gained[0].uid+'"':'data-nav="inventory"'}>${gained.length===1?"개봉하기":"내 감정 보기"}</button><div class="receipt-actions simple"><button id="showReceipt">영수증 보기</button><button data-nav="inventory">나중에 개봉</button></div></div>`);$("#showReceipt").onclick=()=>receipt(r,false);return}
const items=receiptItems(r),volume=items.reduce((n,e)=>n+e.ml,0),advice=r.advice||[],mixed=r.kind==="mix",p=receiptPresentation(r),heading=p.heading;
modal(`${modalHead(heading)}<div class="receipt-wrap"><div class="receipt-paper designed-receipt"><div class="receipt-brand"><span>EMOTION EXCHANGE</span><span>${p.confirmation}</span></div><h2>${heading}</h2><p class="receipt-meta">${esc(p.dateLabel)} ${esc(dateStr(r.time))}<br>${p.numberLabel} 번호 ${esc(receiptCode(r))}</p><div class="receipt-rule"></div>${mixed?`<div class="receipt-ingredients"><div class="receipt-section-label">사용한 원료 <span>${(r.inputs||[]).length}병</span></div>${(r.inputs||[]).map(e=>`<div class="receipt-ingredient"><span class="receipt-chip" ${/^#[0-9a-f]{6}$/i.test(e.color||"")?'style="background:'+e.color+'"':""}></span><span>${esc(e.name)}</span><b>${e.ratio==null?"기록 없음":e.ratio+"%"}</b></div>`).join("")}</div>`:""}<div class="receipt-section-label">${p.subject} <span>${items.length}병 · ${volume} mL</span></div><div class="receipt-specimens">${items.map((e,i)=>`<div class="receipt-item"><div class="receipt-vessel"><canvas data-receipt-bottle="${i}" aria-label="${esc(e.name)} 용기" role="img"></canvas></div><div class="receipt-item-copy"><strong>${esc(e.name)}</strong>${e.desc?`<p>${esc(e.desc)}</p>`:""}<div class="receipt-item-meta"><span>1병 · ${e.ml} mL</span><b>${esc(p.itemLabel||fmt(e.price))}</b></div></div></div>`).join("")}</div><div class="receipt-total"><span>${p.totalLabel}</span><strong>${p.incoming?"+":""}${fmt(r.total)}</strong></div>${p.rows.map(([label,value])=>`<div class="receipt-reward"><span>${esc(label)}</span><b>${esc(value)}</b></div>`).join("")}<div class="receipt-colors">${items.map(e=>`<span style="background:${e.color}"></span>`).join("")}</div>${advice.length?`<div class="receipt-combo"><small>조합 안내</small>${advice.map(a=>`<p>${esc(a)}</p>`).join("")}</div>`:""}<div class="receipt-foot"><span>${p.status}</span><span>가상 거래 · EMOTION EXCHANGE</span></div></div></div><div class="receipt-actions"><button id="downloadReceipt">이미지 저장</button><button id="shareReceipt">공유</button><button class="primary" data-nav="inventory">내 감정</button></div>`);
 $$("[data-receipt-bottle]").forEach(c=>renderCanvas(c,items[Number(c.dataset.receiptBottle)],true,{fill:1}));
 $("#downloadReceipt").onclick=()=>saveReceipt(r,false);$("#shareReceipt").onclick=()=>saveReceipt(r,true)
}
function receiptPresentation(r){
 if(r.kind==="registration")return {heading:"감정 등록증",confirmation:"등록 확인",numberLabel:"등록",dateLabel:"승인 일시",subject:"등록한 감정",itemLabel:"승인 완료",totalLabel:"등록 보상",incoming:true,status:"승인 당시 기록",english:"REGISTERED",rows:[["제출 일시",dateStr(r.submittedAt)]]};
 if(r.kind==="sale")return {heading:"매각 확인증",confirmation:"매각 확인",numberLabel:"매각",dateLabel:"매각 일시",subject:"매각한 감정",itemLabel:r.settlement==="auto"?"자동 매입":"판매 완료",totalLabel:"매각 정산금",incoming:true,status:"정산 완료",english:"SETTLED",rows:r.settlement==="auto"?[["매입 구분","거래소 자동 매입"]]:[["실제 판매가",fmt(r.gross)],["지급 비율","70%"]]};
 if(r.kind==="mix")return {heading:"조제 인수증",confirmation:"조제 확인",numberLabel:"조제",dateLabel:"조제 일시",subject:"조제된 감정",itemLabel:"조제 완료",totalLabel:"추가 조제 비용",status:"조제 완료",english:"COMPOUNDED",rows:r.reward?[["최초 발견 보상","+"+fmt(r.reward)]]:[]};
 return {heading:"감정 인수증",confirmation:"거래 확인",numberLabel:"거래",dateLabel:"거래 일시",subject:"인수한 감정",totalLabel:"결제 금액",status:"결제 완료",english:"RECEIVED",rows:[]}
}
function receiptCode(r){
 if(r.kind==="registration")return "R-"+r.listingId.slice(0,8).toUpperCase();
 if(r.kind==="sale")return "S-"+r.listingId.slice(0,8).toUpperCase();
 return r.kind==="mix"?"M-"+r.id.slice(4,12).toUpperCase():r.id.slice(0,8).toUpperCase()
}
function receiptItems(r){return r.items.map((e,i)=>{
 const historical=state.catalog.find(x=>x.name===e.name&&x.kind!=="community");
 return {...e,id:"R"+String(i+1).padStart(2,"0"),en:"RECEIVED",ml:Number(e.ml)||30,shape:Number.isInteger(e.shape)?e.shape:(historical?.shape??0),desc:e.desc||historical?.desc||"",color:/^#[0-9a-f]{6}$/i.test(e.color)?e.color:"#a0a0a0"}
})}
function receiptCanvas(r){
 const canvas=document.createElement("canvas"),w=1080,m=78,font='"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif',ctx=canvas.getContext("2d"),raw=receiptItems(r),advice=r.advice||[],mixed=r.kind==="mix",p=receiptPresentation(r);
 const set=(size,weight="normal")=>ctx.font=weight+" "+size+"px "+font;
 const wrap=(s,max,size,weight="normal")=>{set(size,weight);let lines=[],line="";for(const ch of String(s)){if(ctx.measureText(line+ch).width>max&&line){lines.push(line);line=ch}else line+=ch}if(line)lines.push(line);return lines};
 const items=raw.map(e=>{const name=wrap(e.name,680,38,"bold"),description=wrap(e.desc,680,29);return {...e,names:name,descriptions:description,rowH:Math.max(195,22+name.length*48+description.length*39+60)}});
 const notes=advice.flatMap(a=>wrap(a,880,30)),inputs=mixed?(r.inputs||[]).map(e=>({...e,lines:wrap(e.name,670,32,"bold")})):[],inputH=mixed?104+inputs.reduce((n,e)=>n+Math.max(56,e.lines.length*42+18),0):0,rewardH=p.rows.length*58,bodyH=items.reduce((n,e)=>n+e.rowH,0),h=Math.max(1350,415+inputH+bodyH+288+rewardH+(notes.length?75+notes.length*42:0)+120);
 canvas.width=w;canvas.height=h;ctx.fillStyle="#ededea";ctx.fillRect(0,0,w,h);ctx.fillStyle="#fff";ctx.fillRect(32,32,w-64,h-64);
 ctx.strokeStyle="#c7c7c3";ctx.lineWidth=2;ctx.strokeRect(32,32,w-64,h-64);ctx.textBaseline="alphabetic";
 const line=(y,dashed=false)=>{ctx.strokeStyle="#c2c2bf";ctx.lineWidth=2;ctx.setLineDash(dashed?[8,8]:[]);ctx.beginPath();ctx.moveTo(m,y);ctx.lineTo(w-m,y);ctx.stroke();ctx.setLineDash([])};
 const text=(value,x,y,size=28,weight="normal",color="#222",align="left")=>{set(size,weight);ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(String(value),x,y)};
 text("EMOTION EXCHANGE",m,96,24,"bold","#555");text(p.confirmation,w-m,96,25,"normal","#555","right");
 text(p.heading,w/2,190,72,"bold","#191919","center");text(p.dateLabel+" "+dateStr(r.time),w/2,244,28,"normal","#666","center");
 text(p.numberLabel+" 번호 "+receiptCode(r),w/2,282,26,"normal","#666","center");line(323);
 let y=377;
 if(mixed){
  text("사용한 원료",m,y,31,"bold");text(inputs.length+"병",w-m,y,27,"normal","#666","right");y+=58;
  for(const e of inputs){ctx.fillStyle=/^#[0-9a-f]{6}$/i.test(e.color||"")?e.color:"#dededb";ctx.fillRect(m,y-26,29,29);e.lines.forEach((ln,i)=>text(ln,m+45,y+i*42,32,"bold"));text(e.ratio==null?"기록 없음":e.ratio+"%",w-m,y,31,"bold","#333","right");y+=Math.max(56,e.lines.length*42+18)}
  line(y-12,true);y+=46
 }
 text(p.subject,m,y,31,"bold");text(items.length+"병 · "+items.reduce((n,e)=>n+e.ml,0)+" mL",w-m,y,27,"normal","#666","right");
 y+=38;
 for(const e of items){
  const art=document.createElement("canvas");renderCanvas(art,e,true,{fill:1});ctx.drawImage(art,m,y+6,184,176);
  let yy=y+35;e.names.forEach(ln=>{text(ln,m+208,yy,38,"bold");yy+=48});
  e.descriptions.forEach(ln=>{text(ln,m+208,yy,29,"normal","#666");yy+=39});
  yy=Math.max(y+146,yy+11);text("1병 · "+e.ml+" mL",m+208,yy,27,"normal","#777");text(p.itemLabel||fmt(e.price),w-m,yy,34,"bold","#222","right");
  y+=e.rowH;line(y,true);y+=0
 }
 y+=68;text(p.totalLabel,m,y,40,"bold");text((p.incoming?"+":"")+fmt(r.total),w-m,y,52,"bold","#191919","right");for(const [label,value] of p.rows){y+=58;text(label,m,y,31,"bold");text(value,w-m,y,32,"bold","#222","right")}y+=37;
 const sw=(w-2*m)/items.length;items.forEach((e,i)=>{ctx.fillStyle=e.color;ctx.fillRect(m+i*sw,y,sw,84)});y+=145;
 if(notes.length){text("조합 안내",m,y,27,"bold","#666");y+=47;notes.forEach(ln=>{text(ln,m,y,30,"normal","#333");y+=42});y+=18}
 line(h-115);text("가상 거래 · 감정거래소",m,h-68,26,"normal","#777");text(p.english,w-m,h-68,24,"bold","#777","right");
 return canvas
}
async function saveReceipt(r,share){try{const canvas=receiptCanvas(r),blob=await new Promise(res=>canvas.toBlob(res,"image/png"));const title=receiptPresentation(r).heading,file=new File([blob],"감정거래소-"+title.replace(/\s/g,"")+".png",{type:"image/png"});if(share&&navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:"감정거래소 "+title});return}const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){if(e.name!=="AbortError")toast("이미지 저장에 실패했습니다.")}}
// A full RGB picker with an HSV surface, keyboard controls, the native picker
// and direct hex entry. All four inputs update one actual selected color.
function colorHexToHSV(hex,previousHue=0){
 const color=/^#[0-9a-f]{6}$/i.test(hex)?hex:"#A0A0A0";
 const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255),max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
 let h=previousHue;
 if(d){h=max===r?(g-b)/d:max===g?(b-r)/d+2:(r-g)/d+4;h=(h*60+360)%360}
 return {h,s:max?d/max:0,v:max}
}
function colorHSVToHex({h,s,v}){
 const C=v*s,X=C*(1-Math.abs(h/60%2-1)),m=v-C,sector=Math.floor(h/60)%6,values=[[C,X,0],[X,C,0],[0,C,X],[0,X,C],[X,0,C],[C,0,X]][sector];
 return "#"+values.map(x=>Math.round((x+m)*255).toString(16).padStart(2,"0")).join("").toUpperCase()
}
function bindSellColor(redraw){
 const input=$("#sellColor"),hex=$("#colorValue"),hue=$("#colorHue"),plane=$("#colorPlane"),marker=$("#colorMarker"),error=$("#colorError"),clamp=v=>Math.min(1,Math.max(0,v));
 let hsv=colorHexToHSV(input.value),drag=null;
 const validity=ok=>{hex.setCustomValidity(ok?"":"6자리 HEX 색상 코드를 입력하십시오.");hex.setAttribute("aria-invalid",String(!ok));error.hidden=ok};
 const reflect=(writeHex=true)=>{
  plane.style.setProperty("--hue",hsv.h+"deg");marker.style.left=(hsv.s*100)+"%";marker.style.top=((1-hsv.v)*100)+"%";marker.style.background=input.value;
  hue.value=String(Math.min(359,Math.round(hsv.h)));if(writeHex)hex.value=input.value.toUpperCase();validity(true);redraw()
 };
 const fromInput=(writeHex=true)=>{hsv=colorHexToHSV(input.value,hsv.h);reflect(writeHex)};
 const commit=()=>{input.value=colorHSVToHex(hsv);reflect()};
 hue.oninput=()=>{hsv.h=Number(hue.value);commit()};
 input.oninput=()=>fromInput();input.onchange=()=>fromInput();
 hex.oninput=()=>{
  const raw=hex.value.trim();if(!/^#?[0-9a-f]{6}$/i.test(raw)){validity(false);return}
  input.value="#"+raw.replace(/^#/,"");fromInput(false)
 };
 hex.onblur=()=>{if(/^#?[0-9a-f]{6}$/i.test(hex.value.trim()))hex.value=input.value.toUpperCase()};
 const point=e=>{const r=plane.getBoundingClientRect();if(!r.width||!r.height)return;hsv.s=clamp((e.clientX-r.left)/r.width);hsv.v=1-clamp((e.clientY-r.top)/r.height);commit()};
 plane.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();drag=e.pointerId;plane.setPointerCapture?.(drag);point(e)};
 plane.onpointermove=e=>{if(drag===e.pointerId)point(e)};
 plane.onpointerup=e=>{if(drag!==e.pointerId)return;point(e);drag=null;plane.releasePointerCapture?.(e.pointerId)};
 plane.onpointercancel=()=>{drag=null};plane.onlostpointercapture=()=>{drag=null};
 plane.onkeydown=e=>{const step=e.shiftKey ? .05 : .01;if(e.key==="ArrowRight")hsv.s=clamp(hsv.s+step);else if(e.key==="ArrowLeft")hsv.s=clamp(hsv.s-step);else if(e.key==="ArrowUp")hsv.v=clamp(hsv.v+step);else if(e.key==="ArrowDown")hsv.v=clamp(hsv.v-step);else return;e.preventDefault();commit()};
 reflect()
}
function sell(){if(!state.signedIn){$("#app").innerHTML='<div class="subpage">'+title("SELL","감정 판매","")+authNotice()+'</div>';return}$("#app").innerHTML=`<div class="subpage">${title("SELL","감정 판매","느꼈던 마음에 이름을 붙여 주세요.")}<form id="sellForm" class="panel sell-panel"><section id="sellStep1"><div class="field"><label for="sellName">감정 이름</label><input id="sellName" maxlength="120" required placeholder="이름이 길어도 괜찮습니다"></div><div class="field"><label for="sellText">그 감정에 관한 이야기</label><textarea id="sellText" required minlength="20" maxlength="800" placeholder="언제, 어떤 마음이었나요?"></textarea><div class="range-labels"><small>20~800자 · 관리자 검수 후 구매자 공개</small><small id="storyCount">0 / 800</small></div></div><button class="primary wide" type="button" id="sellNext">다음 · 감정병 만들기</button><p class="muted">실명, 연락처 등 개인정보는 적지 마세요.</p></section><section id="sellStep2" hidden><div class="sell-custom"><div><div class="field color-field"><label for="sellColor">감정의 색</label><div class="color-editor"><div id="colorPlane" class="color-plane" role="group" tabindex="0" aria-label="채도와 밝기 선택. 좌우 화살표로 채도, 위아래 화살표로 밝기를 조절합니다."><span id="colorMarker" aria-hidden="true"></span></div><label class="picker-caption" for="colorHue">색조</label><input id="colorHue" class="color-hue" type="range" min="0" max="359" step="1" value="0" aria-label="색조"><div class="color-editor-actions"><label class="native-color-control" for="sellColor"><input id="sellColor" type="color" value="#A0A0A0" aria-label="시스템 색상 선택"><span>색상 선택</span></label><div class="hex-color-control"><label for="colorValue">HEX</label><input id="colorValue" type="text" maxlength="7" value="#A0A0A0" required autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="색상 코드 (HEX)"></div></div><small id="colorError" class="color-error" hidden>6자리 색상 코드를 입력해 주세요.</small></div></div><details class="shape-options"><summary>병 모양</summary><select id="sellShape" aria-label="병 모양"><option value="0">구형</option><option value="1">직육면체</option><option value="2">물방울형</option><option value="3">다면체</option><option value="4">장형</option><option value="5">비정형</option><option value="6">편평형</option></select></details></div><div class="sell-art"><canvas id="saleBottle" role="img" aria-label="감정병 미리보기"></canvas><div class="sell-text" id="sellPreview"></div></div></div><div class="sale-summary"><div><small>승인 보상</small><b>+30 E</b></div><div id="projected"><small>현재 기준 판매가</small><b>100 E</b></div></div><p class="muted">판매가는 기준가 100 E의 70~130% 안에서 변동 · 판매 시 가격의 70% 지급 · 승인 후 72시간 미판매 시 30 E 자동 매입</p><details class="sale-rules"><summary>등록 규칙</summary><p>욕설, 비하, 자해·자살 관련 내용이나 개인정보는 등록할 수 없습니다. 슬픔이나 힘든 마음 표현 자체는 허용됩니다. 관리자 승인 후 진열되고, 판매 후에도 이야기를 철회할 수 있습니다. 하루 3건까지 등록할 수 있습니다.</p></details><label class="checkline"><input type="checkbox" id="consent" required> 관리자 검수 및 구매자에게 익명으로 이야기 전달에 동의합니다.</label><button class="primary wide" type="submit">감정병 등록하기</button><button class="quiet wide" type="button" id="sellBack">← 이야기 수정</button></section></form></div>`;
 if(sellDraft){$(".page-heading p").textContent="이름과 색을 불러왔습니다. 기존 조제병은 그대로 보관되며, 새로운 이야기의 공개를 신청합니다.";$("#sellName").value=sellDraft.name;$("#sellColor").value=sellDraft.color;$("#sellShape").value=String(sellDraft.shape);sellDraft=null}
 const redraw=()=>{const color=$("#sellColor").value,quote=state.quotes.find(c=>quoteNameKey(c.name)===quoteNameKey($("#sellName").value)),shape=+$("#sellShape").value;$("#storyCount").textContent=$("#sellText").value.length+" / 800";$("#sellPreview").textContent=$("#sellName").value;$("#projected").innerHTML="<small>현재 기준 판매가</small><b>"+fmt(Math.round(100*(quote?.multiplier||1)))+"</b>";renderCanvas($("#saleBottle"),{id:"NEW",name:$("#sellName").value||"미등록",en:"UNREGISTERED",shape,color,property:"개인 기록"},true,{fill:$("#sellText").value?1:.15,open:true})};["sellShape","sellText","sellName"].forEach(id=>$("#"+id).oninput=redraw);bindSellColor(redraw);
 $("#sellNext").onclick=()=>{if(!$("#sellName").reportValidity()||!$("#sellText").reportValidity())return;$("#sellStep1").hidden=true;$("#sellStep2").hidden=false;$(".page-heading h1").textContent="감정병 만들기";$(".page-heading p").textContent="이 감정만의 색과 병 모양을 정해 주세요.";redraw();window.scrollTo(0,0)};
 $("#sellBack").onclick=()=>{$("#sellStep1").hidden=false;$("#sellStep2").hidden=true;$(".page-heading h1").textContent="감정 판매";$(".page-heading p").textContent="느꼈던 마음에 이름을 붙여 주세요.";window.scrollTo(0,0)};

 $("#sellForm").onsubmit=async ev=>{ev.preventDefault();if(busy||$("#sellStep2").hidden)return;busy=true;const btn=$("#sellForm button[type=submit]");btn.disabled=true;try{const r=await api("submit",{name:$("#sellName").value,story:$("#sellText").value,color:$("#sellColor").value,shape:+$("#sellShape").value,consent:$("#consent").checked});$("#sellPreview").classList.add("fall");$(".sell-art").classList.add("seal-anim");await refresh();invTab="listings";navigate("inventory");toast(r.message)}catch(e){toast(e.message)}finally{busy=false;btn.disabled=false}}}
function withdraw(id){const x=state.ownListings.find(e=>e.id===id);if(!x)return;modal(`${modalHead("감정 등록 철회")}<div class="panel"><h2>${esc(x.name)}</h2><p class="muted">등록 감정 및 이야기를 철회합니다. 이미 판매되었다면 구매자의 이후 열람이 중단됩니다. 기존 거래와 보상은 소급하지 않습니다.</p><div class="detail-actions"><button data-close>취소</button><button class="primary" data-withdraw-confirm="${id}">철회 확정</button></div></div>`)}
async function doWithdraw(id){if(busy)return;busy=true;try{const r=await api("withdraw",{id});await refresh();navigate(route==="sell"?"sell":"inventory");toast(r.message)}catch(e){toast(e.message)}finally{busy=false}}
async function admin(){if(!state.admin){$("#app").innerHTML='<div class="empty">관리자 전용입니다.</div>';return}$("#app").innerHTML='<div class="subpage">'+title("MODERATION / ADMIN","감정 검수","공개 전에 사용자가 등록한 이야기와 신고 내용을 검토하십시오.")+'<div id="adminBody">검수 목록을 불러오는 중입니다.</div></div>';try{const data=await api("admin");if(route!=="admin")return;$("#adminBody").innerHTML=`<h3>신규 등록 ${data.pending.length}건</h3>${data.pending.length?data.pending.map(x=>`<article class="admin-item"><h3>${esc(x.name)}</h3><p>${esc(x.story)}</p><div class="data-pair"><span>제출 시각</span><b>${dateStr(x.submitted_at)}</b></div><div class="detail-actions"><button data-moderate="reject" data-id="${x.id}">반려</button><button class="primary" data-moderate="approve" data-id="${x.id}">승인 및 30 E 지급</button></div></article>`).join(""):'<div class="empty">대기 중인 감정이 없습니다.</div>'}<h3 style="margin-top:26px">구매자 신고 ${data.reports.length}건</h3>${data.reports.length?data.reports.map(x=>`<article class="admin-item"><h3>${esc(x.name)}</h3><span class="chip">${esc(x.reason)}</span><p>${esc(x.story||"철회된 이야기")}</p><div class="detail-actions"><button data-moderate="dismiss" data-id="${x.id}">신고 종결</button><button class="primary" data-moderate="remove" data-id="${x.listing_id}">이야기 철회</button></div></article>`).join(""):'<div class="empty">처리할 신고가 없습니다.</div>'}`}catch(e){if($("#adminBody"))$("#adminBody").textContent=e.message}}
async function moderate(id,decision){if(!state.admin||busy)return;busy=true;try{const r=await api("moderate",{id,decision});await refresh();admin();toast(r.message)}catch(e){toast(e.message)}finally{busy=false}}
function resell(id){const e=state.inventory.find(x=>x.uid===id);if(!e)return;const value=Math.max(10,Math.floor(e.price*.7));modal(`${modalHead("보유 감정 매도")}<div class="panel"><h2>${esc(e.name)}</h2>${pair("거래소 매입 금액",fmt(value))}<p class="muted">매도한 용기는 보관함에서 사라집니다. 동일 감정의 매도하지 않은 구매 기록이 없으면 상점의 색도 다시 무채색으로 돌아갑니다.</p><div class="detail-actions"><button data-close>취소</button><button class="primary" data-confirm-sell="${id}" ${e.id==="S0004"?"disabled":""}>${e.id==="S0004"?"환불 불가 상품":"매도 확정"}</button></div></div>`)}
async function confirmResell(id){if(busy)return;busy=true;try{const r=await api("resell",{id});await refresh();invTab="owned";navigate("inventory");toast("매도 완료 · "+fmt(r.amount)+" 입금")}catch(e){toast(e.message)}finally{busy=false}}
function rgb(hex){return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)]}
function blend(a,b,r){return "#"+rgb(a).map((v,i)=>Math.round(v*r+rgb(b)[i]*(1-r)).toString(16).padStart(2,"0")).join("")}
function mix(){
 mixDraft=null;const arr=state.inventory;if(!state.signedIn){$("#app").innerHTML='<div class="subpage">'+title("COMPOUNDING LAB","감정 조제","계정에 보관된 감정을 사용해 조제합니다.")+authNotice()+'</div>';return}
 $("#app").innerHTML=`<div class="subpage">${title("COMPOUNDING LAB","감정 조제","두 감정의 색과 의미를 새로운 비율로 섞습니다.")}${arr.length<2?'<div class="empty"><h3>조제에 필요한 감정이 부족합니다.</h3><p>보관함에 두 병 이상의 감정이 필요합니다.</p><button class="primary" data-nav="market">감정 매수</button></div>':`<div class="form-grid"><div class="panel"><h2>원료 선택</h2><div class="mix-pickers"><div class="field"><label for="mixA">원료 A</label><div class="mini-visual" id="previewA"></div><select id="mixA">${arr.map(e=>`<option value="${e.uid}">${esc(e.name)}</option>`).join("")}</select></div><div class="field"><label for="mixB">원료 B</label><div class="mini-visual" id="previewB"></div><select id="mixB">${arr.map((e,i)=>`<option value="${e.uid}" ${i===1?"selected":""}>${esc(e.name)}</option>`).join("")}</select></div></div><div class="field"><label for="ratio">혼합 비율</label><input type="range" min="5" max="95" step="5" value="50" id="ratio"><div class="range-labels"><span id="ratioA">A 50%</span><span id="ratioB">B 50%</span></div></div><details class="mix-name-option"><summary>새 감정 이름 직접 지정 (선택)</summary><div class="field"><label for="customName">감정 이름</label><input id="customName" maxlength="120" placeholder="비워 두면 자동으로 정해집니다"></div></details><div class="notice">조제하기를 누르면 원료 두 병이 사용되고, 새 감정 한 병이 자동으로 보관됩니다. 조제 후에는 원료를 되돌릴 수 없습니다.</div><button class="primary wide" style="margin-top:16px" id="mixPreview">조제하기</button></div></div>`}</div>`;if(arr.length<2)return;
 const get=()=>[arr.find(e=>e.uid===$("#mixA").value),arr.find(e=>e.uid===$("#mixB").value)];
 function change(){
  mixDraft=null;const [a,b]=get();$("#previewA").innerHTML=bottle(a,true);$("#previewB").innerHTML=bottle(b,true);
  const r=+$("#ratio").value;$("#ratioA").textContent="A "+r+"%";$("#ratioB").textContent="B "+(100-r)+"%";
  $("#mixPreview").disabled=busy||a.uid===b.uid;$("#mixPreview").textContent=a.uid===b.uid?"서로 다른 용기를 선택하십시오.":"조제하기";paintAll()
 }
 $("#mixA").onchange=change;$("#mixB").onchange=change;$("#ratio").oninput=change;
 $("#mixPreview").onclick=async()=>{
 const [a,b]=get();if(busy||a.uid===b.uid)return;const ratio=+$("#ratio").value,r=ratio/100;
 const e={id:"MIX",uid:uid(),name:"조제 중",en:"COMPOUND",shape:(a.shape+b.shape+1)%7,color:blend(a.color,b.color,r),ml:Math.min(30,a.ml+b.ml)};
 mixDraft={a:a.uid,b:b.uid,e,ratio};const draft=mixDraft,button=$("#mixPreview"),chosenName=$("#customName").value.trim();
  busy=true;button.disabled=true;
  modal(`${modalHead("조제 중")}<div class="mix-result-art"><canvas id="mixBottle" role="img" aria-label="두 감정이 혼합되는 용기"></canvas></div><div class="mix-result-body" aria-live="polite"><h2>감정을 섞고 있습니다.</h2><div class="mix-components"><span>${esc(a.name)} ${ratio}%</span><span>${esc(b.name)} ${100-ratio}%</span></div><p class="muted">새 감정을 보관하는 중입니다.</p></div>`);
  $("#dialog").scrollTop=0;$("#dialog .close").disabled=true;
  const canvas=$("#mixBottle"),start=performance.now(),duration=reduceMotion?0:1250;
  function frame(t){if(route!=="mix"||mixDraft!==draft||!canvas.isConnected||!$("#dialog").open)return;const p=duration?Math.min(1,Math.max(0,(t-start)/duration)):1;renderCanvas(canvas,e,true,{fill:Math.min(1,.25+p*.75),blend:[a.color,b.color],ratio:r,mixProgress:p,time:t});if(p<1)requestAnimationFrame(frame)}
  frame(start);
  const animation=new Promise(resolve=>setTimeout(resolve,duration));
  let saved,discovery,mixProof;
  try{
   const result=await api("mix",{a:draft.a,b:draft.b,ratio:draft.ratio,name:chosenName});discovery=result.discovery;mixProof=result.receipt;
   // Do not repeat the mutation even if refreshing the inventory fails.
   try{await refresh();saved=state.inventory.find(x=>x.uid===result.id)}catch{}
   if(!saved){saved=result.emotion;if(saved){state.inventory=[saved,...state.inventory.filter(x=>x.uid!==draft.a&&x.uid!==draft.b&&x.uid!==result.id)];refreshHeader()}}
   await animation;
   mixDraft=null;
   if(route!=="mix"){toast("조제 완료 · 보관함에 등록되었습니다.");return}
   invTab="owned";navigate("inventory");
   if(saved){
    modal(`${modalHead("조제 결과")}<div class="mix-result-art">${bottle(saved,true)}</div><div class="mix-result-body"><h2>${esc(saved.name)}</h2><p class="muted">${esc(saved.desc)}</p><div class="mix-components"><span>${esc(a.name)} ${ratio}%</span><span>${esc(b.name)} ${100-ratio}%</span></div><p class="mix-confirm-note">원료 두 병이 사용되었으며 새 감정이 보관되었습니다.</p>${discovery?.first?`<div class="discovery-announcement"><b>최초 발견 · +${discovery.reward} E</b><p>이 감정이 모든 이용자의 상점과 감정 도감에 추가되었습니다.</p><button class="wide" data-nav="codex">감정 도감 보기</button></div>`:discovery?'<p class="muted">공동 도감에 등재된 감정입니다.</p>':""}<button class="primary wide" id="viewMix">내 감정 보기</button>${mixProof?'<button class="wide quiet" id="showMixReceipt">조제 인수증 보기</button>':""}</div>`);
    $("#dialog").scrollTop=0;$("#viewMix").onclick=closeDialog;if($("#showMixReceipt"))$("#showMixReceipt").onclick=()=>receipt(mixProof)
   }else toast("조제 완료 · 보관함을 새로고침해 확인하십시오.")
  }catch(err){
   mixDraft=null;
   if(route==="mix"){
    modal(`${modalHead("조제 결과를 확인하지 못했습니다")}<div class="mix-result-body"><p class="mix-error" role="alert">${esc(err.message)}</p><p class="muted">보관함의 원료와 새 감정이 변경되었는지 확인하십시오.</p><button class="primary wide" id="checkMix">보관함 확인</button></div>`);
    $("#dialog").scrollTop=0;$("#checkMix").onclick=async()=>{try{await refresh()}catch{}invTab="owned";navigate("inventory")}
   }else toast(err.message)
  }finally{
   busy=false;if(button.isConnected){const [aa,bb]=get();button.disabled=aa.uid===bb.uid}
  }
 };change()
}
// Glass rendering: shape-specific silhouettes, refracted edge highlights, fluid surfaces and suspended material.
const SHAPES=[
{path:"M144 62 L176 62 L176 85 C199 91 229 111 239 151 C252 202 221 248 174 256 C121 267 76 237 77 185 C77 137 103 105 144 85 Z",cap:[141,38,38,27],bounds:[77,85,242,258],lab:[124,157,72,45]},
{path:"M143 64 L177 64 L177 85 Q210 88 215 105 L215 241 Q215 254 201 254 L119 254 Q105 254 105 241 L105 105 Q109 88 143 85 Z",cap:[139,35,42,32],bounds:[105,85,215,255],lab:[119,163,82,48]},
{path:"M146 65 L174 65 L174 79 C174 110 208 127 226 164 C255 225 216 256 160 256 C102 256 65 222 94 164 C111 127 146 110 146 79 Z",cap:[142,39,36,29],bounds:[84,79,236,258],lab:[125,176,70,43]},
{path:"M139 66 L181 66 L181 85 L224 108 L242 177 L225 245 L208 256 L112 256 L95 245 L78 177 L96 108 L139 85 Z",cap:[135,37,50,32],bounds:[79,86,241,256],lab:[123,164,74,44]},
{path:"M146 64 L174 64 L174 84 Q190 90 196 113 L208 243 Q210 255 198 255 L122 255 Q110 255 112 243 L124 113 Q130 90 146 84 Z",cap:[142,37,36,30],bounds:[110,85,210,256],lab:[132,164,56,47]},
{path:"M143 63 L177 63 L177 83 C193 88 224 105 230 137 C237 172 211 182 214 206 C219 229 238 255 200 256 L120 256 C82 255 101 229 106 206 C109 182 83 172 90 137 C96 105 127 88 143 83 Z",cap:[139,38,42,29],bounds:[89,85,231,258],lab:[127,153,66,40]},
{path:"M136 65 L184 65 L184 99 C221 105 248 128 248 172 L248 220 Q248 255 212 255 L108 255 Q72 255 72 220 L72 172 C72 128 99 105 136 99 Z",cap:[132,39,56,29],bounds:[72,97,248,256],lab:[116,159,88,45]}
];
function colorShade(hex,ratio,alpha=1){let a=rgb(hex);return "rgba("+a.map(x=>Math.round(ratio>=0?x+(255-x)*ratio:x*(1+ratio))).join(",")+","+alpha+")"}
function grad(ctx,x1,y1,x2,y2,stops){let g=ctx.createLinearGradient(x1,y1,x2,y2);stops.forEach(([p,c])=>g.addColorStop(p,c));return g}
function oval(ctx,x,y,rx,ry,color){ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill()}
function round(ctx,x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r)}
function renderCanvas(canvas,e,active=false,opts={}){
if(!canvas)return;
const rect=canvas.getBoundingClientRect(),width=Math.max(1,rect.width||320),height=Math.max(1,rect.height||300),dpr=Math.min(window.devicePixelRatio||1,2);let cw=Math.round(width*dpr),ch=Math.round(height*dpr);if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch}
const ctx=canvas.getContext("2d");ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
let scale=Math.min(width/320,height/300)*.97;ctx.translate((width-320*scale)/2,(height-300*scale)/2);ctx.scale(scale,scale);
const s=SHAPES[e.shape%SHAPES.length]||SHAPES[0],path=new Path2D(s.path),[l,t,r,b]=s.bounds,[cx,cy,capW,capH]=s.cap,[lx,ly,lw,lh]=s.lab,col=active?e.color:"#a0a0a0",fill=opts.fill??1,time=opts.time||0,tilt=opts.tilt||0,top=252-(100+(e.shape===1?15:0))*fill;
let shadow=ctx.createRadialGradient(160,263,1,160,263,102);shadow.addColorStop(0,"rgba(28,28,28,.24)");shadow.addColorStop(.5,"rgba(45,45,45,.10)");shadow.addColorStop(1,"rgba(45,45,45,0)");
ctx.save();ctx.translate(0,263);ctx.scale(1,.16);ctx.translate(0,-263);oval(ctx,160,263,108,102,shadow);ctx.restore();
// Heavy translucent glass; a diffuse body and refracted interior.
ctx.fillStyle=grad(ctx,l,0,r,0,[[0,"rgba(65,65,65,.36)"],[.035,"rgba(255,255,255,.95)"],[.07,"rgba(100,100,100,.24)"],[.14,"rgba(255,255,255,.78)"],[.28,"rgba(225,225,225,.18)"],[.49,"rgba(255,255,255,.28)"],[.72,"rgba(255,255,255,.11)"],[.87,"rgba(99,99,99,.18)"],[.93,"rgba(255,255,255,.88)"],[1,"rgba(65,65,65,.45)"]]);ctx.fill(path);
ctx.save();ctx.clip(path);
// Internal bottle shoulder and bands of light give glass depth.
ctx.fillStyle=grad(ctx,0,64,0,257,[[0,"rgba(30,30,30,.17)"],[.12,"rgba(255,255,255,.55)"],[.29,"rgba(255,255,255,0)"],[.75,"rgba(200,200,200,.09)"],[.94,"rgba(45,45,45,.1)"],[1,"rgba(255,255,255,.65)"]]);ctx.fillRect(l,60,r-l,205);
if(fill>0.015){
const wave=Math.sin(time*.002)*2.5;const angle=(opts.angle||0)*Math.PI/180;
const inv=(x,y)=>[160+(x-160)*Math.cos(angle)+(y-180)*Math.sin(angle),180-(x-160)*Math.sin(angle)+(y-180)*Math.cos(angle)];
const rotated=angle>0.01, surface=rotated?248-95*fill:top;
const left=rotated?-120:l-10,right=rotated?440:r+10, mid=rotated?160:l+(r-l)*.5;
const a=inv(left,surface-wave),p1=inv(left+(mid-left)*.7,surface-8),p2=inv(mid+(right-mid)*.5,surface+8),z=inv(right,surface+wave);
const fluid=new Path2D();fluid.moveTo(...a);fluid.bezierCurveTo(...p1,...p2,...z);fluid.lineTo(...inv(right,rotated?520:b-7));fluid.lineTo(...inv(left,rotated?520:b-7));fluid.closePath();
ctx.save();ctx.clip(fluid);let liquid=grad(ctx,l,top,r,b,[[0,colorShade(col,-.34,.83)],[.11,colorShade(col,.12,.78)],[.29,colorShade(col,.55,.77)],[.55,colorShade(col,.08,.88)],[.77,colorShade(col,-.20,.95)],[.93,colorShade(col,.25,.8)],[1,colorShade(col,-.40,.85)]]);ctx.fillStyle=liquid;ctx.fillRect(l,t-30,r-l,b-t+60);
let depth=grad(ctx,0,top,0,b,[[0,"#ffffff55"],[.12,"#ffffff00"],[.7,"#00000000"],[.98,"#00000025"],[1,"#ffffff70"]]);ctx.fillStyle=depth;ctx.fillRect(l,t-30,r-l,b-t+60);
if(active&&opts.reveal!=null&&opts.reveal<1){const front=b-(b-top+10)*Math.max(0,opts.reveal);const gray=ctx.createLinearGradient(0,front-9,0,front+9);gray.addColorStop(0,"#a9a9a9e8");gray.addColorStop(1,"#a9a9a900");ctx.fillStyle="#a9a9a9e8";ctx.fillRect(l,top-40,r-l,Math.max(0,front-top+31));ctx.fillStyle=gray;ctx.fillRect(l,front-9,r-l,18)}
if(opts.blend){ctx.globalAlpha=(opts.mixProgress==null?1:1-opts.mixProgress)*.76;let g=ctx.createLinearGradient(l,top,r,b);g.addColorStop(0,opts.blend[0]);g.addColorStop(Math.max(.05,opts.ratio-.17),opts.blend[0]);g.addColorStop(Math.min(.95,opts.ratio+.17),opts.blend[1]);g.addColorStop(1,opts.blend[1]);ctx.fillStyle=g;ctx.fillRect(l,t-30,r-l,b-t+60);ctx.globalAlpha=1}
const count=e.property?.includes("발포")?22:e.property?.includes("입자")||e.property?.includes("결정")?16:7;
for(let i=0;i<count;i++){const px=l+15+((i*43.34+e.shape*23)%Math.max(20,r-l-30)),py=b-12-((i*26.4+time*(.006+(i%5)*.002))%Math.max(1,b-top-10)),rr=(i%4+1)*.95;ctx.save();ctx.globalAlpha=i%3===0?.65:.3;if(e.property?.includes("결정")){ctx.translate(px,py);ctx.rotate(i);ctx.fillStyle="#fff";ctx.fillRect(-rr/2,-rr/2,rr,rr)}else{oval(ctx,px,py,rr,rr,"#ffffff90");ctx.strokeStyle="#ffffff83";ctx.lineWidth=.6;ctx.stroke()}ctx.restore()}
ctx.restore();
// Meniscus light and smooth liquid edge.
ctx.beginPath();ctx.moveTo(...a);ctx.bezierCurveTo(...p1,...p2,...z);ctx.strokeStyle=colorShade(col,-.34,.55);ctx.lineWidth=1.7;ctx.stroke();ctx.translate(0,-2);ctx.strokeStyle="#ffffffa8";ctx.lineWidth=1.4;ctx.stroke();ctx.translate(0,2)
}
// Bottom optical lens and faceted edge reflections.
ctx.fillStyle=grad(ctx,0,237,0,257,[[0,"#ffffff00"],[.35,"#ffffff38"],[.53,"#77777730"],[.76,"#ffffff8a"],[.91,"#80808055"],[1,"#ffffffb0"]]);ctx.fillRect(l,235,r-l,24);
ctx.beginPath();ctx.moveTo(l+16,t+12);ctx.bezierCurveTo(l+2,t+60,l+8,b-43,l+23,b-14);ctx.strokeStyle="#ffffffd9";ctx.lineWidth=4.7;ctx.lineCap="round";ctx.stroke();
ctx.beginPath();ctx.moveTo(r-14,t+32);ctx.bezierCurveTo(r-3,t+68,r-10,b-43,r-25,b-13);ctx.strokeStyle="#ffffff9c";ctx.lineWidth=2.4;ctx.stroke();
ctx.beginPath();ctx.moveTo(l+24,t+23);ctx.bezierCurveTo(l+38,t+5,l+55,t+3,150,82);ctx.strokeStyle="#ffffffb8";ctx.lineWidth=2;ctx.stroke();
ctx.fillStyle=grad(ctx,l,0,l+40,0,[[0,"#35353533"],[.17,"#ffffff80"],[.4,"#ffffff00"],[1,"#ffffff00"]]);ctx.fillRect(l,t,40,b-t)
ctx.restore();
ctx.strokeStyle="#8585859c";ctx.lineWidth=1;ctx.stroke(path);ctx.save();ctx.translate(160,160);ctx.scale(.965,.965);ctx.translate(-160,-160);ctx.strokeStyle="#ffffff66";ctx.lineWidth=1;ctx.stroke(path);ctx.restore();
// Collar and brushed-steel stopper
const capY=opts.open?cy-19:cy;
round(ctx,cx-2,cy+capH-1,capW+4,7,1);ctx.fillStyle=grad(ctx,cx,0,cx+capW,0,[[0,"#414141"],[.22,"#ddd"],[.51,"#999"],[.85,"#eee"],[1,"#606060"]]);ctx.fill();
ctx.save();if(opts.angle>20)ctx.globalAlpha=Math.max(0,1-(opts.angle-20)/55);round(ctx,cx,capY,capW,capH,2);ctx.fillStyle=grad(ctx,cx,0,cx+capW,0,[[0,"#464646"],[.07,"#737373"],[.19,"#c2c2c2"],[.31,"#919191"],[.62,"#656565"],[.85,"#a1a1a1"],[.97,"#474747"],[1,"#777"]]);ctx.fill();ctx.save();ctx.clip();for(let x=cx+2;x<cx+capW;x+=2.6){ctx.fillStyle="#ffffff24";ctx.fillRect(x,capY+1,.65,capH-3);ctx.fillStyle="#00000021";ctx.fillRect(x+1,capY+1,.55,capH-3)}ctx.restore();ctx.fillStyle="#ffffff65";ctx.fillRect(cx+2,capY+2,capW-4,1);ctx.fillStyle="#3339";ctx.fillRect(cx,capY+capH-2,capW,1);ctx.restore();
// Museum-grade paper label. Long emotion titles remain in the catalogue; the bottle uses registration codes.
ctx.save();ctx.shadowColor="#00000028";ctx.shadowBlur=2;ctx.shadowOffsetY=1;ctx.fillStyle=grad(ctx,lx,ly,lx+lw,ly,[[0,"#e1e1df"],[.12,"#f9f9f7"],[.8,"#fff"],[1,"#dededc"]]);ctx.fillRect(lx,ly,lw,lh);ctx.restore();ctx.strokeStyle="#9f9f9f8c";ctx.lineWidth=.5;ctx.strokeRect(lx+.3,ly+.3,lw-.6,lh-.6);
ctx.textAlign="center";ctx.fillStyle="#666";ctx.font="5.3px Arial";ctx.fillText("E M O T I O N",160,ly+10);ctx.fillStyle="#292929";ctx.font="bold 10px Arial";ctx.fillText("E-"+reg(e),160,ly+23,lw-8);ctx.strokeStyle="#b3b3b3";ctx.lineWidth=.5;ctx.beginPath();ctx.moveTo(lx+8,ly+28);ctx.lineTo(lx+lw-8,ly+28);ctx.stroke();ctx.font="5.5px Arial";ctx.fillStyle="#555";ctx.fillText(String(e.en||"").slice(0,20),160,ly+37,lw-7);
}
function paintAll(){document.querySelectorAll("canvas.bottle").forEach(c=>{const e=getEmotion(c.dataset.bottle,c.dataset.uid);if(e)renderCanvas(c,e,c.dataset.active==="1",{fill:Number(c.dataset.fill),open:c.dataset.open==="1",reveal:c.closest(".reveal")&&!reduceMotion?0:1})})}
const reduceMotion=matchMedia("(prefers-reduced-motion: reduce)").matches;
let raf,lastFrame=0;
function animate(t){if(!reduceMotion&&t-lastFrame>40){lastFrame=t;$$('canvas[data-live="1"]').forEach(c=>{const e=getEmotion(c.dataset.bottle,c.dataset.uid);if(e)renderCanvas(c,e,c.dataset.active==="1",{fill:session?.e.uid===e.uid?session.fill:Number(c.dataset.fill),open:session?.e.uid===e.uid?session.open:c.dataset.open==="1",time:t,reveal:c.closest(".reveal")&&e.revealAt?Math.min(1,(t-e.revealAt)/1500):1,angle:session?.e.uid===e.uid&&session.pouring?Math.min(110,(Date.now()-session.pourTime)/450*110):0})})}raf=requestAnimationFrame(animate)}
if(!reduceMotion)raf=requestAnimationFrame(animate);
let resizeTimer;window.addEventListener("resize",()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{paintAll();if(lastReceipt&&$("[data-receipt-bottle]")){const items=receiptItems(lastReceipt);$$("[data-receipt-bottle]").forEach(c=>renderCanvas(c,items[Number(c.dataset.receiptBottle)],true,{fill:1}))}if(route==="sell"&&$("#sellText"))$("#sellText").dispatchEvent(new Event("input"));if(route==="mix"&&$("#mixBottle")&&mixDraft)renderCanvas($("#mixBottle"),mixDraft.e,true,{fill:1});},150)});
// Emotion use: cap, pour, a short original visual or textual scene.
function stopSession(){if(session){if(session.orientation)window.removeEventListener("deviceorientation",session.orientation);if(session.timer)clearInterval(session.timer);if(session.timeout)clearTimeout(session.timeout);session=null}}
function use(id){const e=state.inventory.find(x=>x.uid===id);if(!e)return;stopSession();session={e,fill:1,open:false,pouring:false,timer:null,startY:null};
modal(`${modalHead("개봉 / E-"+reg(e))}<div class="use-area" id="useArea" style="--emotion:${e.color}">${bottle(e,true,{live:true})}<div class="pour-stream"></div><span class="pour-value" id="liquidLeft">${e.ml} / ${e.ml} mL</span></div><div class="use-info"><div class="kicker">사용 방식 / ${esc(e.method)}</div><h2>${esc(e.name)}</h2><p id="useInstructions">용기의 뚜껑을 개봉하십시오.</p><div class="use-buttons" id="useButtons"><button class="primary" id="uncap">뚜껑 열기</button><button data-close>나중에 사용</button></div></div>`);
const canvas=$("#useArea canvas");$("#uncap").onclick=()=>{if(!session)return;session.open=true;renderCanvas(canvas,e,true,{fill:1,open:true});$("#useInstructions").textContent=e.method==="희석형"?"물 한 잔을 준비해도 좋습니다. 휴대폰을 기울이거나 용기를 드래그하여 화면 안의 감정을 따르십시오. 실제 액체가 나오는 것은 아닙니다.":e.method==="호흡형"?"용기를 비우고 호흡 장면을 시작하십시오.":"개봉한 감정을 따라 사용 경험을 시작하십시오.";$("#useButtons").innerHTML=`<button class="primary" id="pourButton">${e.method==="희석형"?"감정 따르기":"감정 사용"}</button>${e.method==="희석형"?'<button id="tiltButton">기울이기 센서 사용</button>':""}`;$("#pourButton").onclick=pour;if($("#tiltButton"))$("#tiltButton").onclick=enableTilt};
canvas.addEventListener("pointerdown",ev=>{if(!session?.open)return;session.startY={x:ev.clientX,y:ev.clientY};canvas.setPointerCapture?.(ev.pointerId)});
canvas.addEventListener("pointermove",ev=>{if(!session?.startY||session.pouring)return;if(Math.hypot(ev.clientX-session.startY.x,ev.clientY-session.startY.y)>32)pour()});
canvas.addEventListener("pointerup",()=>{if(session)session.startY=null})
}
async function enableTilt(){if(!session)return;if(typeof DeviceOrientationEvent==="undefined"){toast("이 기기에는 기울이기 센서가 없습니다. 따르기 버튼을 사용하십시오.");return}try{if(typeof DeviceOrientationEvent.requestPermission==="function"){const permission=await DeviceOrientationEvent.requestPermission();if(permission!=="granted"){toast("센서 권한이 없어 버튼으로 사용할 수 있습니다.");return}}if(!session)return;if(session.orientation)window.removeEventListener("deviceorientation",session.orientation);session.orientation=ev=>{if(Math.abs(ev.gamma||0)>32||Math.abs(ev.beta||0)>65)pour()};window.addEventListener("deviceorientation",session.orientation);$("#useInstructions").textContent="기기를 옆으로 기울이십시오. 센서가 작동하지 않으면 따르기 버튼을 사용할 수 있습니다.";toast("기울이기 센서 대기 중")}catch{toast("센서 사용이 제한되어 있습니다. 따르기 버튼을 사용하십시오.")}}
const scenes={
joy:{heading:"조금 웃어도 되는 순간",text:"직원: 기쁨 30 mL가 맞으십니까? 고객: 네. 근데 혹시 행복은 대용량으로 안 파나요? 직원: 저희도 그걸 알고 있으면 좋겠네요.",caption:"말끔하게 정리된 기쁨은 아니더라도, 잠깐 미소가 나면 됩니다."},
calm:{heading:"지금은 아무것도 추가하지 않아도 됩니다.",text:"원형이 커질 때 편하게 숨을 들이쉬고, 작아질 때 자연스럽게 내쉬어 보십시오. 자신의 호흡에 맞추어도 됩니다.",caption:"준비되었을 때 마치십시오."},
memory:{heading:"다시 오지 않는 오후",text:"학교가 끝나고, 골목을 돌아 집으로 가던 길. 문을 열기 전 이미 저녁 냄새가 났다. 그때는 그것이 특별하다고 생각하지 않았다.",caption:"떠오르는 장면이 있다면 잠시 바라보십시오."},
courage:{heading:"준비가 끝나기 전에 시작해도 됩니다.",text:"한 발짝. 그 다음 한 발짝. 두려움 없이 걷는 것이 아니라, 두려움을 데리고 걷는 일.",caption:"지금 가능한 가장 작은 시작을 떠올려 보십시오."},
relief:{heading:"잠깐, 이제 내려놓아도 됩니다.",text:"어깨의 힘을 풀고, 손에 쥔 것을 느슨하게 놓아 보십시오. 자신의 속도로 숨을 내쉬십시오.",caption:"지금 이 순간은 아무것도 해결하지 않아도 됩니다."},
curious:{heading:"이상한 기록 한 건",text:"어느 날 엘리베이터 버튼에 존재하지 않는 층이 나타났다. 지하 2층과 1층 사이, 아무 층도 없어야 할 자리에 ‘어제’라고 적혀 있었다.",caption:"버튼을 누르면 어디로 가게 될까요?",question:true},
sad:{heading:"빈 자리",text:"두 사람이 앉아 있던 의자에 이제 한 사람만 앉는다. 빈 자리는 그대로지만, 그곳에 있었던 시간이 사라지는 것은 아니다.",caption:"느껴지는 마음에 이름을 붙이지 않아도 됩니다."},
anger:{heading:"여기까지.",text:"넘지 말아야 할 선. 나도 지킬 것이 있다. 그 경계를 발견하게 해 준 마음을 알아차려 보십시오.",caption:"떠오르는 감정과 실제 행동은 다를 수 있습니다."},
excite:{heading:"아직 열어 보지 않은 편지",text:"내일 도착할 기차표, 첫 장을 펼치지 않은 책, 아직 만나지 못한 사람. 지금은 가능성이 가장 넓게 펼쳐져 있는 순간.",caption:"기다려지는 것이 무엇인지 떠올려 보십시오."},
awe:{heading:"하나의 점에서 바라보는 우주",text:"수없이 많은 별. 그 중 하나에 기대어 떠 있는 작은 행성. 그 위의 한 도시, 한 방, 그리고 지금의 당신.",caption:"잠시 시선을 멀리 두어 보십시오."},
pride:{heading:"아무도 모르는 기록",text:"다른 사람에게는 평범한 하루였을지 모릅니다. 하지만 당신은 알고 있습니다. 어제 넘지 못했던 작은 문턱을 오늘 넘어섰다는 것을.",caption:"그 작은 차이를 기억해 보십시오."},
nostalgia:{heading:"보고 싶은 시절, 돌아가고 싶지는 않은 시절.",text:"오래된 창문 너머의 여름. 그때의 내가 잘 지냈으면 좋겠다고 생각했다. 다시 살고 싶지는 않지만, 한 번쯤 바라보고 싶었다.",caption:"기억 속의 장소를 잠시 떠올려 보십시오."}
};
scenes.anxiety={heading:"아직 도착하지 않은 내일",text:"종이 위에 지금 알고 있는 것 하나와 아직 알 수 없는 것 하나를 나누어 써 보세요. 모르는 것은 모르는 채로 두어도 됩니다.",caption:"지금 겪는 감정을 없애려고 애쓰지 않아도 됩니다."};
scenes.motivation={heading:"시작하는 데 필요한 만큼만",text:"아주 작은 일 하나를 떠올리세요. 책을 펼치거나, 물 한 잔을 준비하거나, 메모 한 줄을 쓰는 것처럼.",caption:"거창한 각오보다 작은 시작도 충분합니다."};
function pour(){if(!session||session.pouring||!session.open)return;const current=session;current.pouring=true;current.pourTime=Date.now();if(current.orientation)window.removeEventListener("deviceorientation",current.orientation);$("#useArea").classList.add("pouring");$("#useInstructions").textContent="감정을 사용하고 있습니다.";$$('#useButtons button').forEach(b=>b.disabled=true);let started=Date.now();current.timer=setInterval(async()=>{if(session!==current)return;current.fill=Math.max(0,1-(Date.now()-started)/1700);$("#liquidLeft").textContent=Math.ceil(current.e.ml*current.fill)+" / "+current.e.ml+" mL";if(reduceMotion)renderCanvas($("#useArea canvas"),current.e,true,{fill:current.fill,open:true});if(current.fill===0){clearInterval(current.timer);current.timer=null;try{const r=await api("use",{id:current.e.uid});await refresh();if(session!==current)return;if(route==="inventory")inventory();if(r.story!==null)storyExperience({name:r.emotion.name,color:r.emotion.color,story:r.story,holdingId:r.holdingId,available:!!r.story});else experience(r.emotion)}catch(e){if(session===current){toast(e.message);closeDialog();if(route==="inventory")inventory()}}}},40)}
function experience(e){stopSession();const s=e.scene||scenes[e.experience]||{heading:e.name,text:e.desc,caption:"이 조합을 통해 어떤 기억이나 감각이 떠오르는지 잠시 느껴 보십시오."};let art='<div class="orb" aria-hidden="true"></div>',extra="";
 if(e.experience==="awe")art='<div class="stars" aria-hidden="true">'+Array.from({length:65},(_,i)=>`<i style="left:${(i*31.7)%100}%;top:${(i*17.83)%100}%;width:${i%4+1}px;height:${i%4+1}px;animation-delay:${i%7*.3}s"></i>`).join("")+'</div>';
 else if(["memory","nostalgia"].includes(e.experience))art='<div class="scene"><div class="memory-scene"></div></div>';
 else if(e.experience==="joy")art='<div class="scene"><div class="comic"><span>행복은 대용량으로 안 파나요?</span><b aria-hidden="true">·ᴗ·</b><span>저희도 그걸 알고 있으면 좋겠네요.</span></div></div>';
 else if(e.experience==="curious")extra='<button id="curiousAnswer">기록의 다음 장 열기</button><p id="curiousEnding" class="reveal-line" hidden>문이 열렸고, 엘리베이터 안에는 어제 놓고 온 기회가 놓여 있었다. 이번에는 가지고 갈 수 있을까?</p>';
 modal(`${modalHead("사용 완료 / 감정 체험")}<section class="experience ${e.experience==="awe"?"cosmic":""}" style="--emotion:${e.color}">${art}<h2 class="reveal-line">${esc(s.heading)}</h2><p class="reveal-line">${esc(s.text)}</p>${extra}</section><div class="use-info"><p>${esc(s.caption)}</p><div class="use-buttons"><button class="primary" data-nav="inventory">내 감정으로</button><button id="returnToStore">상점으로 돌아가기</button></div></div>`);$("#returnToStore").onclick=()=>{filter="전체";query="";searchOpen=false;sort="default";navigate("market")};if($("#curiousAnswer"))$("#curiousAnswer").onclick=()=>{$("#curiousAnswer").hidden=true;$("#curiousEnding").hidden=false}}
function storyExperience(x){stopSession();modal(`${modalHead("밀봉 기록 개봉")}<div class="experience" style="--emotion:${x.color||"#9d9d9d"}"><div class="story-paper reveal-line"><div class="color-edge" style="background:${x.color||"#999"}"></div><div class="story-note">익명의 감정 기탁자 / 개봉 기록</div><h2>${esc(x.name)}</h2><p>${x.available?esc(x.story):"등록자가 이야기를 철회하여 열람할 수 없습니다."}</p></div></div><div class="use-info"><p>이 감정과 이야기는 익명으로 전달되었습니다. 받은 이야기에서 다시 열람할 수 있습니다.</p><div class="use-buttons"><button class="primary" data-nav="inventory">내 감정</button>${x.available?`<button data-report="${x.holdingId}">이야기 신고</button>`:""}</div></div>`)}
async function readStory(id){try{const data=await api("story?id="+encodeURIComponent(id));const a=state.archive.find(x=>x.id===id);storyExperience({...data,color:a?.color})}catch(e){toast(e.message)}}
function report(id){modal(`${modalHead("이야기 신고")}<div class="panel"><h2>신고 사유 선택</h2><p class="muted">거래소의 관리자가 검토합니다. 구매자의 신원은 등록자에게 공개되지 않습니다.</p><select style="width:100%" id="reason">${["욕설 또는 비하","자해·자살 관련 내용","개인정보","기타 부적절한 내용"].map(x=>`<option>${x}</option>`).join("")}</select><button class="primary wide" style="margin-top:15px" id="reportConfirm">신고 접수</button></div>`);$("#reportConfirm").onclick=async()=>{try{const r=await api("report",{holdingId:id,reason:$("#reason").value});closeDialog();toast(r.message)}catch(e){toast(e.message)}}}
document.addEventListener("click",e=>{const b=e.target.closest("button");if(!b||b.disabled)return;const d=b.dataset;if(d.nav)navigate(d.nav);else if(d.filter){filter=d.filter;market()}else if(d.codexMode){codexMode=d.codexMode;codex()}else if(d.submitMix)submitMix(d.submitMix);else if(d.mixProof)openMixProof(d.mixProof);else if(d.listingProof)openListingProof(d.listingId,d.listingProof);else if(d.detail)detail(state.catalog.find(e=>e.id===d.detail));else if(d.ownedDetail)detail(state.inventory.find(e=>e.uid===d.ownedDetail),true);else if(d.add)addCart(d.add);else if("cart" in d)cartModal();else if("removeCart" in d){cart.splice(+d.removeCart,1);checkoutAttempt=null;refreshHeader();cartModal()}else if(d.use)use(d.use);else if(d.resell)resell(d.resell);else if(d.confirmSell)confirmResell(d.confirmSell);else if(d.invTab){invTab=d.invTab;inventory()}else if(d.receipt)receipt(state.receipts.find(x=>x.id===d.receipt));else if(d.withdraw)withdraw(d.withdraw);else if(d.withdrawConfirm)doWithdraw(d.withdrawConfirm);else if(d.moderate)moderate(d.id,d.moderate);else if(d.story)readStory(d.story);else if(d.report)report(d.report);else if("login" in d)login();else if("account" in d)accountModal();else if("retry" in d)init();else if("close" in d)closeDialog()});
function afterLogin(){const id=pendingAdd;pendingAdd=null;closeDialog();navigate(route==="admin"?"market":route);if(id)addCart(id)}
function accountModal(){
 if(!state.signedIn){
 if(state.accountReady===false){modal(modalHead("계정 서비스 안내")+'<div class="panel auth-panel"><p>현재 계정 서비스를 준비하고 있습니다. 잠시 후 다시 이용해 주세요.</p><button class="wide" data-close>상점 둘러보기</button></div>');return}
 modal(modalHead("시작하기")+'<div class="panel auth-panel"><p>이메일이나 실명 없이 감정을 모을 수 있습니다.</p><button class="primary wide" id="newAccount">시작하기</button><div class="auth-separator"><span>기존 계정</span></div><form id="loginForm"><div class="field"><label for="recoveryInput">복구 코드</label><input id="recoveryInput" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" required placeholder="EEO-..."></div><button class="wide" type="submit">기존 계정으로 로그인</button></form><p class="muted">복구 코드는 다른 휴대폰에서 같은 계정으로 들어가는 비밀번호 역할을 합니다.</p></div>');
 $("#newAccount").onclick=async()=>{if(busy)return;busy=true;$("#newAccount").disabled=true;try{const r=await api("auth/signup",{});await refresh();showRecovery(r.recovery,"새 계정 생성 완료")}catch(e){toast(e.message)}finally{busy=false;if($("#newAccount"))$("#newAccount").disabled=false}};
 $("#loginForm").onsubmit=async ev=>{ev.preventDefault();if(busy)return;busy=true;try{await api("auth/login",{code:$("#recoveryInput").value});cart=[];checkoutAttempt=null;await refresh();afterLogin();toast("로그인되었습니다.")}catch(e){toast(e.message)}finally{busy=false}};
 return;
 }
 modal(modalHead("계정 관리")+'<div class="panel auth-panel"><h2>내 계정</h2>'+pair("보유 잔액",fmt(state.balance))+'<div class="collection-tools"><button data-nav="history">거래 기록</button><button data-nav="quotes">감정 시세</button></div><p class="muted">다른 기기에서 같은 보관함을 이용하려면 복구 코드를 입력하십시오. 코드는 서버에 평문으로 저장되지 않습니다.</p><button class="wide" id="rotateRecovery">새 복구 코드 발급</button><p class="muted">발급 시 기존 복구 코드와 다른 기기의 로그인이 만료됩니다.</p>'+(state.admin?'<button class="primary wide" data-nav="admin">관리자 검수</button>':'<button class="wide" id="claimAdmin">관리자 등록</button>')+'<button class="wide quiet" id="logout" style="margin-top:12px">로그아웃</button><p class="muted">E는 가상 화폐입니다. 실제 결제·환금은 없으며 감정 체험은 예술적 설정입니다.</p></div>');
 $("#rotateRecovery").onclick=()=>{modal(modalHead("복구 코드 교체 확인")+'<div class="panel auth-panel"><p>기존 코드와 다른 기기의 로그인은 더 이상 사용할 수 없게 됩니다. 새 복구 코드를 안전한 곳에 저장하십시오.</p><div class="detail-actions"><button data-close>취소</button><button class="primary" id="rotateConfirm">교체하기</button></div></div>');$("#rotateConfirm").onclick=async()=>{try{const r=await api("auth/rotate",{});showRecovery(r.recovery,"복구 코드 교체 완료")}catch(e){toast(e.message)}}};
 if($("#claimAdmin"))$("#claimAdmin").onclick=()=>{modal(modalHead("관리자 등록")+'<form id="adminClaimForm" class="panel auth-panel"><div class="field"><label for="adminCode">운영자 등록 코드</label><input id="adminCode" type="password" autocomplete="off" required></div><button type="submit" class="primary wide">관리자로 등록</button><p class="muted">배포자가 Cloudflare에서 설정한 비공개 코드입니다. 관리자 등록은 한 계정에만 가능합니다.</p></form>');$("#adminClaimForm").onsubmit=async ev=>{ev.preventDefault();try{await api("auth/claim",{code:$("#adminCode").value});await refresh();closeDialog();navigate("admin");toast("관리자 등록 완료")}catch(e){toast(e.message)}}};
 $("#logout").onclick=async()=>{try{await api("auth/logout",{});state={signedIn:false,catalog:[],quotes:[],balance:null,inventory:[],ownListings:[],history:[],archive:[],palette:[],receipts:[]};cart=[];checkoutAttempt=null;pendingAdd=null;ownedQuery="";usageQuery="";ownedSort="recent";usageSort="opened";invTab="owned";await refresh();closeDialog();navigate("market");toast("로그아웃되었습니다.")}catch(e){toast(e.message)}};
}
function showRecovery(code,heading){modal(modalHead(heading)+'<div class="panel auth-panel"><h2>복구 코드를 저장하십시오.</h2><p>이 코드는 다른 기기에서 같은 계정에 접속하는 유일한 수단입니다. 다른 사람에게 공유하지 마십시오.</p><input class="recovery-code" id="newCode" readonly value="'+esc(code)+'"><button class="wide" id="copyCode">복구 코드 복사</button><p class="muted">분실하면 로그인이 유지된 기기에서 새 코드를 발급받을 수 있습니다. 모든 기기에서 로그아웃된 상태라면 복구할 수 없습니다.</p><button class="primary wide" id="continueAfterCode">시작하기</button></div>');$("#copyCode").onclick=async()=>{try{await navigator.clipboard.writeText(code);toast("복구 코드를 복사했습니다.")}catch{$("#newCode").select();toast("코드를 선택하여 직접 복사하십시오.")}};$("#continueAfterCode").onclick=afterLogin;
}
async function init(){try{await refresh();market()}catch(e){$("#app").innerHTML='<div class="empty"><h3>거래소에 연결하지 못했습니다.</h3><p>'+esc(e.message)+'</p><button data-retry>다시 연결</button></div>'}}
init();setInterval(()=>{if(document.visibilityState==="visible"&&!busy)refresh(true).catch(()=>{})},15000);document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&!busy)refresh(true).catch(()=>{})});
