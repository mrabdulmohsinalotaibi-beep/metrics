import assets from './embedded.mjs';

const host='metrics.athat.app';
const csp="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const headers={'Cache-Control':'private, no-store','Content-Security-Policy':csp,'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
const text=(body,status)=>new Response(body,{status,headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
const bin64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const unurl=s=>bin64(s.replace(/-/g,'+').replace(/_/g,'/'));
const decoder=new TextDecoder('utf-8',{fatal:true});
const b64JSON=s=>JSON.parse(decoder.decode(unurl(s)));
let keysCache, lastTry=0;
async function keys(origin,code,now){
 if(keysCache?.issuer===origin&&keysCache.until>now&&(keysCache.keys.some(k=>k.kid===code)||now-lastTry<60))return keysCache.keys;
 if(now-lastTry<8)return [];
 lastTry=now;
 const r=await fetch(origin+'/cdn-cgi/access/certs',{redirect:'error',signal:AbortSignal.timeout(4500)});
 if(!r.ok)return [];
 const payload=await r.json();
 if(!Array.isArray(payload.keys)||payload.keys.length>40)return [];
 keysCache={issuer:origin,keys:payload.keys,until:now+1200};
 return keysCache.keys;
}
export async function ownerSession(req,env){
 const raw=req.headers.get('Cf-Access-Jwt-Assertion')||'';
 const origin=env.ACCESS_ISSUER,aud=env.ACCESS_AUDIENCE,owner=env.OWNER_EMAIL;
 if(!origin||!aud||!owner||!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(origin)||raw.length>12000)return false;
 try{
  const s=raw.split('.');if(s.length!==3||s.some(p=>!p||!/^[a-zA-Z0-9_-]+$/.test(p)))return false;
  const h=b64JSON(s[0]),p=b64JSON(s[1]),now=Math.floor(Date.now()/1000);
  if(h.alg!=='RS256'||typeof h.kid!=='string'||h.kid.length>128||p.iss!==origin||!Array.isArray(p.aud)||!p.aud.includes(aud)||!(Number.isFinite(p.exp)&&p.exp>now)||
    (p.nbf!==undefined&&(!Number.isFinite(p.nbf)||p.nbf>now+30))||typeof p.email!=='string'||p.email.toLowerCase()!==owner.toLowerCase())return false;
  const signer=(await keys(origin,h.kid,now)).find(k=>k.kid===h.kid&&k.kty==='RSA');
  if(!signer)return false;
  const key=await crypto.subtle.importKey('jwk',signer,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  return await crypto.subtle.verify({name:'RSASSA-PKCS1-v1_5'},key,unurl(s[2]),new TextEncoder().encode(s[0]+'.'+s[1]));
 }catch{return false;}
}
export default {async fetch(req,env){
 const u=new URL(req.url);
 if(u.protocol!=='https:'||u.hostname!==host)return text('Not found',404);
 if(!['GET','HEAD'].includes(req.method))return text('Method not allowed',405);
 if(!await ownerSession(req,env))return text('هذه مساحة شخصية. سجّل الدخول عبر الرابط المعتمد.',403);
 const path=u.pathname==='/'?'/index.html':u.pathname;
 if(!Object.hasOwn(assets,path))return text('غير موجود',404);
 const item=assets[path];
 return new Response(req.method==='HEAD'?null:bin64(item.data),{headers:{...headers,'Content-Type':item.type}});
}};
