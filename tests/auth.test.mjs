import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {handleAuth} from '../auth.mjs';
const origin='https://metrics.athat.app';
const modCtx=vm.createContext({Response,Request,Headers,URL,URLSearchParams,Blob,TextEncoder,TextDecoder,crypto,atob,Date});
const m=new vm.SourceTextModule(await readFile(new URL('../worker.js',import.meta.url),'utf8'),{context:modCtx});
await m.link(async id=>{
 if(id==='cloudflare:workers')return new vm.SyntheticModule(['DurableObject'],function(){this.setExport('DurableObject',class{});},{context:modCtx});
 return new vm.SourceTextModule(await readFile(new URL('../'+id.slice(2),import.meta.url),'utf8'),{context:modCtx});
});await m.evaluate();
const worker=m.namespace.default;
function setup(){
 const fields=new Map(),mails=[];
 const db={async get(k){return structuredClone(fields.get(k));},async put(k,v){fields.set(k,structuredClone(v));},async delete(k){for(const x of Array.isArray(k)?k:[k])fields.delete(x);},async list({prefix,limit}){return new Map([...fields].filter(([k])=>k.startsWith(prefix)).slice(0,limit));}};
 let queue=Promise.resolve();db.transaction=function(fn){const p=queue.then(()=>fn(this));queue=p.catch(()=>{});return p;};
 const env={REPORT_AUTHOR:'أ. صاحب التقرير <تجريبي>',OWNER_EMAIL:'owner@example.invalid',AUTH_KEY:'c'.repeat(64),OTP_FROM:'login@example.invalid',OTP_EMAIL:{send:async v=>mails.push(v)}};
 env.AUTH={idFromName:s=>s,get:()=>({fetch:async r=>handleAuth(db,new URL(r.url).pathname.slice(1),await r.json(),env)})};
 const doReq=async(path,{cookie,form,src=origin,site='same-origin'}={})=>worker.fetch(new Request(origin+path,{method:form?'POST':'GET',headers:{...(cookie?{Cookie:cookie}:{}),...(form?{Origin:src,'Content-Type':'application/x-www-form-urlencoded','Sec-Fetch-Site':site}:{})},...(form?{body:new URLSearchParams(form)}:{})}),env);
 return {fields,mails,env,doReq,db};
}
const ck=(r,index=0)=>r.headers.getSetCookie()[index].split(';')[0];
test('native owner setup, protected workspace, password only, reset/revoke and logout',async()=>{
 const {doReq,mails,env,fields}=setup();
 const first=await doReq('/');
 assert.equal(first.status,303);assert.equal(first.headers.get('location'),'/login');
 assert.equal((await doReq('/app.js')).status,403);
 assert.equal((await doReq('/style.css')).status,200);
 const login=await doReq('/login');const loginHTML=await login.text();assert.match(loginHTML,/عيّن كلمة المرور لأول مرة/);assert.match(loginHTML,/rel="apple-touch-icon" sizes="180x180"/);
 const icon=await doReq('/apple-touch-icon.png?v=3');assert.equal(icon.status,200);assert.equal(icon.headers.get('content-type'),'image/png');const bytes=new DataView(await icon.arrayBuffer());assert.equal(bytes.getUint32(16),180);assert.equal(bytes.getUint32(20),180);
 const manifest=await doReq('/manifest.webmanifest?v=3');assert.equal(manifest.status,200);const app=await manifest.json();assert.equal(app.display,'standalone');assert.equal(app.start_url,'/');assert.deepEqual(app.icons.map(i=>i.sizes),['192x192','512x512']);
 assert.equal((await doReq('/plex-ar-700.woff2')).headers.get('content-type'),'font/woff2');
 const setupPage=await doReq('/setup');const flow=ck(setupPage);assert.match(setupPage.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Lax/);
 assert.equal((await doReq('/setup',{cookie:flow,form:{email:'other@example.invalid'}})).status,303);
 assert.equal(mails.length,0);
 assert.equal((await doReq('/setup',{cookie:flow,form:{email:env.OWNER_EMAIL},src:'https://else.invalid'})).status,403);
 assert.equal((await doReq('/setup',{cookie:flow,form:{email:env.OWNER_EMAIL}})).status,303);
 assert.equal(mails.length,1);
 const code=mails[0].text.match(/\b\d{6}\b/)[0],password='Synthetic workspace passphrase';
 const payload={code,password,confirm:password};
 const other=ck(await doReq('/setup'));
 assert.equal((await doReq('/setup/password',{cookie:other,form:payload})).status,401);
 assert.equal((await doReq('/setup/password',{cookie:flow,form:{...payload,confirm:'different'}})).status,400);
 const enabled=await doReq('/setup/password',{cookie:flow,form:payload});
 assert.equal(enabled.status,303);assert.equal(enabled.headers.get('location'),'/');
 assert.equal(enabled.headers.getSetCookie().length,2);
 const session=ck(enabled);
 assert.notEqual(fields.get('credential').verify,password);
 assert.equal(fields.get('credential').verify.length,64);
 assert.equal((await doReq('/setup/password',{cookie:flow,form:payload})).status,401);
 const workspace=await (await doReq('/',{cookie:session})).text();assert.match(workspace,/من الدرجات/);assert.match(workspace,/أ\. صاحب التقرير &lt;تجريبي&gt;/);assert.doesNotMatch(workspace,/__METRICS_REPORT_AUTHOR__/);assert.match(workspace,/rel="apple-touch-icon" sizes="180x180"/);
 assert.equal((await doReq('/app.js',{cookie:session})).status,200);
 const normal=await doReq('/login',{form:{email:env.OWNER_EMAIL,password}});
 assert.equal(normal.status,303);assert.equal(mails.length,1);
 const otherSession=ck(normal);
 assert.equal((await doReq('/signout',{cookie:session,form:{},src:'https://else.invalid'})).status,403);
 assert.equal((await doReq('/signout',{cookie:session,form:{}})).status,303);
 assert.equal((await doReq('/',{cookie:session})).status,303);
 assert.equal((await doReq('/',{cookie:otherSession})).status,200);
 const quota=fields.get('send-quota');fields.set('send-quota',quota.map(t=>t-120000));
 const changedFlow=ck(await doReq('/setup'));
 assert.equal((await doReq('/setup',{cookie:changedFlow,form:{email:env.OWNER_EMAIL}})).status,303);
 const fresh=mails.at(-1).text.match(/\b\d{6}\b/)[0];
 const newPass='Replacement workspace passphrase';
 assert.equal((await doReq('/setup/password',{cookie:changedFlow,form:{code:fresh,password:newPass,confirm:newPass}})).status,303);
 assert.equal((await doReq('/',{cookie:otherSession})).status,303);
 assert.equal((await doReq('/login',{form:{email:env.OWNER_EMAIL,password}})).status,401);
});
test('OTP and password attempts are limited without revealing the email on send',async()=>{
 const {doReq,env,mails}=setup();const flow=ck(await doReq('/setup'));
 await doReq('/setup',{cookie:flow,form:{email:env.OWNER_EMAIL}});
 assert.equal((await doReq('/setup',{cookie:flow,form:{email:env.OWNER_EMAIL}})).status,429);
 const real=mails[0].text.match(/\b\d{6}\b/)[0],wrong=real==='111111'?'222222':'111111',pw='Long test password phrase';
 for(let i=0;i<5;i++)assert.equal((await doReq('/setup/password',{cookie:flow,form:{code:wrong,password:pw,confirm:pw}})).status,401);
 assert.equal((await doReq('/setup/password',{cookie:flow,form:{code:real,password:pw,confirm:pw}})).status,401);
 for(let i=0;i<8;i++)assert.equal((await doReq('/login',{form:{email:env.OWNER_EMAIL,password:pw}})).status,401);
 assert.equal((await doReq('/login',{form:{email:env.OWNER_EMAIL,password:pw}})).status,429);
});
test('sync route rejects anonymous and cross-origin requests',async()=>{
 const {env,doReq}=setup();
 for(const path of ['/api/sync/key','/api/sync/list','/api/sync/record/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa']){
  assert.equal((await doReq(path)).status,401);
  const cross=new Request(origin+path,{method:'PUT',headers:{Origin:'https://other.invalid','Sec-Fetch-Site':'cross-site','Content-Type':'application/octet-stream'},body:new Uint8Array(40)});
  assert.equal((await worker.fetch(cross,env)).status,403);
 }
});
