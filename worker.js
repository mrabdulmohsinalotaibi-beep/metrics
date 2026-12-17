import {DurableObject} from 'cloudflare:workers';
import assets from './embedded.mjs';
import {handleAuth,lifetime,random} from './auth.mjs';
import {authView} from './auth-view.mjs';
import {syncStorage,syncLimit} from './sync-store.mjs';
import {metricsDropbox} from './dropbox.mjs';

const origin='https://metrics.athat.app', host='metrics.athat.app';
const csp="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const headers={'Cache-Control':'private, no-store','Content-Security-Policy':csp,'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin','X-Robots-Tag':'noindex, nofollow','Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
const names={session:'__Host-athat_metrics_session',flow:'__Host-athat_metrics_flow'};
const id=/^[a-f0-9]{64}$/;
const publicAssets=new Set(['/style.css','/brand.webp','/icon.webp','/manifest.webmanifest','/apple-touch-icon.png','/install-192.png','/install-512.png','/plex-ar-400.woff2','/plex-ar-500.woff2','/plex-ar-600.woff2','/plex-ar-700.woff2','/plex-latin.woff2']);
const text=(body,status)=>new Response(body,{status,headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});
const bin64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
function cookie(req,key){
 const prefix=names[key]+'=';
 const found=(req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(prefix));
 const v=found.length===1?found[0].slice(prefix.length):'';
 return id.test(v)?v:'';
}
function tag(key,value,ttl){return names[key]+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+ttl;}
const go=(path,t)=>{const h=new Headers({...headers,Location:path});if(t)h.append('Set-Cookie',t);return new Response(null,{status:303,headers:h});};
const page=(req,mode,error='',ready=true,flow='',status=200)=>{
 const h=new Headers({...headers,'Content-Type':'text/html; charset=utf-8'});
 if(flow)h.append('Set-Cookie',tag('flow',flow,1800));
 return new Response(req.method==='HEAD'?null:authView(mode,error,ready),{status,headers:h});
};
async function form(req){
 if(req.headers.get('Origin')!==origin||req.headers.get('Sec-Fetch-Site')==='cross-site'||req.headers.get('Content-Type')?.split(';')[0]!=='application/x-www-form-urlencoded')throw Error('origin');
 const rd=req.body?.getReader();if(!rd)throw Error('missing');
 let n=0, chunks=[];
 for(;;){const {value,done}=await rd.read();if(done)break;n+=value.length;if(n>2500){void rd.cancel().catch(()=>{});throw Error('limit');}chunks.push(value);}
 return new URLSearchParams(await new Blob(chunks).text());
}
function escapeText(text){return text.replace(/[&<>]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[ch]));}
function replyAsset(req,path,env){
 if(!Object.hasOwn(assets,path))return text('غير موجود',404);
 const item=assets[path];
 let body=req.method==='HEAD'?null:bin64(item.data);
 if(body&&path==='/index.html'){
  const author=typeof env?.REPORT_AUTHOR==='string'&&env.REPORT_AUTHOR.trim()?env.REPORT_AUTHOR.trim().slice(0,100):'مسؤول التحليل';
  body=new TextDecoder().decode(body).replace('__METRICS_REPORT_AUTHOR__',()=>escapeText(author));
 }
 return new Response(body,{headers:{...headers,'Content-Type':item.type}});
}
export class MetricsAuth extends DurableObject{
 async fetch(r){
  const a=new URL(r.url);
  if(a.hostname!=='metrics-auth.internal')return text('Not found',404);
  if(a.pathname.startsWith('/sync/')||a.pathname.startsWith('/account-sync/'))return syncStorage(this.ctx.storage,r,this.env.AUTH_KEY);
  if(r.method!=='POST')return text('Not found',404);
  if(a.pathname.startsWith('/dropbox/'))return metricsDropbox(this.ctx.storage,r,this.env);
  return handleAuth(this.ctx.storage,a.pathname.slice(1),await r.json(),this.env);
 }
}
async function call(env,op,args={}){
 const stub=env.AUTH.get(env.AUTH.idFromName('metrics-owner-v1'));
 return stub.fetch(new Request('https://metrics-auth.internal/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)}));
}
async function routes(req,env,u){
 const path=u.pathname,method=req.method;
 if(path==='/auth/dropbox/callback'||/^\/api\/dropbox\/(?:status|connect|download|upload|disconnect)$/.test(path)){
  const callback=path==='/auth/dropbox/callback';
  if(method!==(callback?'GET':'POST'))return text('Method not allowed',405);
  if(!callback&&(req.headers.get('Origin')!==origin||req.headers.get('Sec-Fetch-Site')==='cross-site'))return text('غير مصرّح.',403);
  const token=cookie(req,'session');if(!token)return callback?go('/login'):text('غير مصرّح.',401);
  const latest=await call(env,'check',{token});if(!latest.ok)return text('غير مصرّح.',latest.status===503?503:401);
  const stub=env.AUTH.get(env.AUTH.idFromName('metrics-owner-v1'));
  const op=callback?'callback':path.split('/').at(-1);
  const h=new Headers({'X-Metrics-Session':token});
  if(req.headers.has('X-Metrics-Link'))h.set('X-Metrics-Link',req.headers.get('X-Metrics-Link'));
  if(req.headers.has('X-Metrics-Revision'))h.set('X-Metrics-Revision',req.headers.get('X-Metrics-Revision'));
  if(callback&&(!u.searchParams.has('state')||!u.searchParams.has('code')))return go('/?dropbox=error#archive');
  const body=callback?JSON.stringify({state:u.searchParams.get('state'),code:u.searchParams.get('code')}):req.body;
  const r=await stub.fetch(new Request('https://metrics-auth.internal/dropbox/'+op,{method:'POST',headers:h,...(body?{body,duplex:'half'}:{})}));
  if(callback){const result=go('/?dropbox='+(r.ok?'linked':'error')+'#archive');result.headers.set('Referrer-Policy','no-referrer');return result;}
  return new Response(r.body,{status:r.status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
 }
 if(/^\/api\/(?:sync|account-sync)\/(?:key|list|record\/[0-9a-f-]{36})$/.test(path)){
  if(!['GET','PUT','DELETE'].includes(method))return text('Method not allowed',405);
  const site=req.headers.get('Sec-Fetch-Site'), src=req.headers.get('Origin');
  if((path.startsWith('/api/account-sync/')&&site!=='same-origin')||(site&&site!=='same-origin')||(src&&src!==origin)||(method!=='GET'&&src!==origin))return text('غير مصرح.',403);
  if(method==='PUT'&&req.headers.get('Content-Type')!=='application/octet-stream')return text('Bad type',415);
  if(Number(req.headers.get('Content-Length'))>syncLimit)return text('Too large',413);
  const session=cookie(req,'session');
  if(!session)return text('غير مصرح.',401);
  const auth=await call(env,'check',{token:session});
  if(!auth.ok)return text('غير مصرح.',auth.status===503?503:401);
  const stub=env.AUTH.get(env.AUTH.idFromName('metrics-owner-v1'));
  const r=await stub.fetch(new Request('https://metrics-auth.internal'+path.slice(4),{
    method,headers:{'X-Metrics-Revision':req.headers.get('X-Metrics-Revision')??''},
    ...(method==='PUT'?{body:req.body,duplex:'half'}:{})
  }));
  const h=new Headers(headers);
  h.set('Content-Type',r.headers.get('Content-Type')||'application/octet-stream');
  h.set('Vary','Cookie, Sec-Fetch-Site');
  if(r.headers.has('X-Metrics-Revision'))h.set('X-Metrics-Revision',r.headers.get('X-Metrics-Revision'));
  return new Response(r.body,{status:r.status,headers:h});
 }
 if(!['GET','HEAD','POST'].includes(method))return text('Method not allowed',405);
 if(method!=='POST'&&publicAssets.has(path))return replyAsset(req,path);
 const token=cookie(req,'session');
 if(method==='POST'){
  if(!['/login','/setup','/setup/password','/signout'].includes(path))return text('Method not allowed',405);
  let f;try{f=await form(req);}catch{return text('طلب غير صالح.',403);}
  if(path==='/signout'){
   if(token){const r=await call(env,'out',{token});if(!r.ok)return text('تعذّر تسجيل الخروج، جرّب مرة أخرى.',503);}
   return go('/login',tag('session','',0));
  }
  if(path==='/login'){
   const r=await call(env,'login',{email:f.get('email'),password:f.get('password')});
   const x=await r.json();
   if(r.ok&&id.test(x.token||''))return go('/',tag('session',x.token,lifetime));
   const ready=await call(env,'ready').then(y=>y.json());
   return page(req,'login',x.error||'unavailable',ready.ready,'',r.ok?503:r.status);
  }
  const flow=cookie(req,'flow');
  if(!flow)return page(req,'setup','reload',true,random(),400);
  if(path==='/setup'){
   const r=await call(env,'send',{email:f.get('email'),flow}), x=await r.json();
   if(!r.ok)return page(req,'setup',x.error||'unavailable',true,'',r.status);
   return go('/setup/password');
  }
  const password=f.get('password');
  if(password!==f.get('confirm'))return page(req,'verify','mismatch',true,'',400);
  const code=(f.get('code')||'').trim().replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)&15));
  const r=await call(env,'reset',{flow,code,password}),x=await r.json();
  if(r.ok&&id.test(x.token||'')){
   const result=go('/',tag('session',x.token,lifetime));
   result.headers.append('Set-Cookie',tag('flow','',0));
   return result;
  }
  return page(req,'verify',x.error||'unavailable',true,'',r.ok?503:r.status);
 }
 if(path==='/setup')return page(req,'setup','',true,cookie(req,'flow')||random());
 if(path==='/setup/password')return cookie(req,'flow')?page(req,'verify'):go('/setup');
 const auth=token?await call(env,'check',{token}):null;
 if(auth&&auth.status===503)return text('تعذّر التحقق من الجلسة الآن. جرّب مرة أخرى.',503);
 if(path==='/login'){
  if(auth?.ok)return go('/');
  const r=await call(env,'ready'),x=await r.json();
  return page(req,'login',r.ok?'':'unavailable',x.ready,'',r.ok?200:503);
 }
 if(path==='/signout')return auth?.ok?page(req,'signout'):go('/login');
 if(path==='/')return auth?.ok?replyAsset(req,'/index.html',env):go('/login');
 if(path==='/app.js')return auth?.ok?replyAsset(req,path):text('غير مصرّح.',403);
 return text('غير موجود',404);
}
export default {async fetch(req,env){
 const u=new URL(req.url);
 if(u.protocol!=='https:'||u.hostname!==host)return text('Not found',404);
 try{return await routes(req,env,u);}catch{return text('تعذّر إكمال الطلب الآن. جرّب مرة أخرى.',503);}
}};
