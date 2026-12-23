// Anonymous account authentication. No usernames, email, password or raw recovery secrets are stored.
const SESSION_SECONDS=90*24*3600;
function authReady(env){return typeof env.AUTH_PEPPER==="string"&&env.AUTH_PEPPER.length>=32}
function tokenBytes(n=32){const b=crypto.getRandomValues(new Uint8Array(n));return btoa(String.fromCharCode(...b)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")}
async function authHash(env,text){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(env.AUTH_PEPPER),{name:"HMAC",hash:"SHA-256"},false,["sign"]);const mac=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(text));return [...new Uint8Array(mac)].map(v=>v.toString(16).padStart(2,"0")).join("")}
function safeEq(a,b){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0}
const cookieValue=(request,name)=>{const m=(request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="));return m?m.slice(name.length+1):""};
const sessionCookie=(value,age=SESSION_SECONDS)=>"eeo_session="+value+"; Path=/; Max-Age="+age+"; HttpOnly; Secure; SameSite=Strict";
const authReply=(data,status=200,cookie)=>{const response=asJson(data,status);if(cookie)response.headers.set("Set-Cookie",cookie);return response};
function sameOriginPost(request){if(request.method!=="POST")fail("POST 요청만 지원합니다.",405);const site=request.headers.get("Sec-Fetch-Site"),origin=request.headers.get("Origin");if((site&&site!=="same-origin"&&site!=="none")||(origin&&origin!==new URL(request.url).origin)||!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json"))fail("허용되지 않는 요청입니다.",403)}
async function getIdentity(request,env){
 if(!authReady(env)||!env.DB)return null;
 const token=cookieValue(request,"eeo_session");if(!/^[A-Za-z0-9_-]{43}$/.test(token))return null;
 const tokenHash=await authHash(env,"session:"+token);
 const row=await first(env.DB,"SELECT i.id,i.is_admin FROM sessions s JOIN identities i ON i.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?",tokenHash,now());
 return row?{id:row.id,admin:row.is_admin===1,sessionHash:tokenHash}:null
}
async function limitAuth(request,env,kind,limit,windowMs){
 const ts=now(),window=Math.floor(ts/windowMs),ip=request.headers.get("CF-Connecting-IP")||"no-edge-ip";
 // Keyed one-way digest; never persist the visitor's raw IP address.
 const k=await authHash(env,"rate:"+kind+":"+window+":"+ip);
 const row=await first(env.DB,"INSERT INTO auth_limits(k,count,expires_at) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET count=count+1 RETURNING count",k,(window+1)*windowMs);
 if(row.count>limit)fail("요청 횟수가 많습니다. 잠시 후 다시 시도해 주십시오.",429)
}
async function newSession(env,user,ts){
 const token=tokenBytes(32),hash=await authHash(env,"session:"+token);
 await run(env.DB,"INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)",hash,user,ts,ts+SESSION_SECONDS*1000);
 return sessionCookie(token)
}
async function authApi(request,env,identity){
 try{
  if(!authReady(env)||!env.DB)fail("운영자가 인증 설정을 완료해야 계정을 사용할 수 있습니다.",503);
  sameOriginPost(request);
  const path=new URL(request.url).pathname,body=await jsonBody(request),ts=now();
  if(!body||typeof body!=="object")fail("잘못된 요청입니다.");
  if(path==="/api/auth/signup"){
   if(identity)fail("이미 로그인되어 있습니다.");
   await limitAuth(request,env,"signup",12,DAY);
   const id=uid(),recovery="EEO-"+tokenBytes(24),hash=await authHash(env,"recovery:"+recovery);
   await env.DB.batch([dbp(env.DB,"INSERT INTO identities(id,recovery_hash,created_at) VALUES(?,?,?)",id,hash,ts),dbp(env.DB,"INSERT INTO accounts(id,created_at) VALUES(?,?)",id,ts)]);
   return authReply({recovery,message:"익명 계정이 생성되었습니다.",balance:1000},201,await newSession(env,id,ts))
  }
  if(path==="/api/auth/login"){
   await limitAuth(request,env,"login",30,600000);
   const code=clean(body.code,80).replace(/\s/g,"");
   if(!/^EEO-[A-Za-z0-9_-]{32}$/.test(code))fail("유효하지 않은 복구 코드입니다.",401);
   const hash=await authHash(env,"recovery:"+code),row=await first(env.DB,"SELECT id FROM identities WHERE recovery_hash=?",hash);
   if(!row)fail("유효하지 않은 복구 코드입니다.",401);
   if(identity&&identity.id!==row.id)await run(env.DB,"DELETE FROM sessions WHERE token_hash=?",identity.sessionHash);
   return authReply({message:"로그인되었습니다."},200,await newSession(env,row.id,ts))
  }
  if(path==="/api/auth/logout"){
   if(identity)await run(env.DB,"DELETE FROM sessions WHERE token_hash=?",identity.sessionHash);
   return authReply({message:"로그아웃되었습니다."},200,sessionCookie("",0))
  }
  if(!identity)fail("로그인 후 이용하십시오.",401);
  if(path==="/api/auth/rotate"){
   await limitAuth(request,env,"rotate",8,600000);
   const recovery="EEO-"+tokenBytes(24),hash=await authHash(env,"recovery:"+recovery);
   await env.DB.batch([dbp(env.DB,"UPDATE identities SET recovery_hash=? WHERE id=?",hash,identity.id),dbp(env.DB,"DELETE FROM sessions WHERE user_id=? AND token_hash<>?",identity.id,identity.sessionHash)]);
   return authReply({recovery,message:"복구 코드가 교체되었습니다. 이전 코드와 다른 기기의 로그인은 만료되었습니다."})
  }
  if(path==="/api/auth/claim"){
   await limitAuth(request,env,"admin",8,600000);
   if(identity.admin)return authReply({message:"이미 관리자입니다."});
   if(typeof env.ADMIN_CLAIM_CODE!=="string"||env.ADMIN_CLAIM_CODE.length<32)fail("관리자 등록 코드가 설정되지 않았습니다.",503);
   const code=clean(body.code,256);
   if(!safeEq(await authHash(env,"admin:"+code),await authHash(env,"admin:"+env.ADMIN_CLAIM_CODE)))fail("관리자 등록 코드가 올바르지 않습니다.",403);
   try{await run(env.DB,"UPDATE identities SET is_admin=1 WHERE id=?",identity.id)}catch{fail("이미 다른 관리자 계정이 등록되어 있습니다.",409)}
   return authReply({message:"관리자로 등록되었습니다."})
  }
  fail("경로를 찾을 수 없습니다.",404)
 }catch(err){if(err instanceof Problem)return authReply({error:err.message},err.status);console.error("auth error",String(err?.message||err).slice(0,100));return authReply({error:"계정 처리에 실패했습니다. 잠시 후 다시 시도해 주십시오."},500)}
}
async function housekeeping(env){if(!env.DB)return;const ts=now();await autoAcquire(env.DB,ts);await run(env.DB,"DELETE FROM sessions WHERE expires_at<=?",ts);await run(env.DB,"DELETE FROM auth_limits WHERE expires_at<=?",ts);await run(env.DB,"DELETE FROM events WHERE created_at<?",ts-30*DAY)}
