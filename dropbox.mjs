const prefix='metrics:dropbox:v1:', te=new TextEncoder(), td=new TextDecoder(), limit=196608;
const origin='https://metrics.athat.app', callback=origin+'/auth/dropbox/callback';
const scopes='files.content.read files.content.write', path='/مرصد-الذات-ملخصات.v1.json';
const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const un64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),s=>s.charCodeAt(0));
const digest=async x=>crypto.subtle.digest('SHA-256',te.encode(x));
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const rev=/^[A-Za-z0-9_-]{6,128}$/;
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const failed=(code,status)=>reply({code},status);
const configured=e=>e.METRICS_DROPBOX_ENABLED==='true'&&/^[A-Za-z0-9]{8,64}$/.test(e.METRICS_DROPBOX_APP_KEY||'')&&/^[a-f0-9]{64}$/i.test(e.AUTH_KEY||'');
async function bounded(request,max){const chunks=[];let size=0;const reader=request.body?.getReader();if(!reader)throw Error();
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw Error();chunks.push(value);}
 return new Blob(chunks).text();}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}}
const key=async env=>crypto.subtle.importKey('raw',await digest(prefix+env.AUTH_KEY),'AES-GCM',false,['encrypt','decrypt']);
async function seal(env,value){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 return {iv:b64(iv),data:b64(await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(env),te.encode(value)))};
}
async function open(env,value){return td.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(value.iv)},await key(env),un64(value.data)));}
const tokenResponse=(fetcher,params)=>fetcher('https://api.dropboxapi.com/oauth2/token',{
 method:'POST',body:new URLSearchParams(params),redirect:'error',signal:AbortSignal.timeout(15000),
});
function envelopeValid(e){
 return e?.format==='athat-metrics-dropbox-v1'&&e.salt?.length===22&&e.iv?.length===16&&typeof e.data==='string'&&e.data.length>=22&&[e.salt,e.iv,e.data].every(a=>typeof a==='string'&&/^[A-Za-z0-9_-]+$/.test(a))&&Object.keys(e).length===4;
}
export async function metricsDropbox(store,req,env,fetcher=fetch){
 if(!configured(env))return failed('disabled',503);
 const op=new URL(req.url).pathname.slice('/dropbox/'.length), session=req.headers.get('X-Metrics-Session')||'';
 if(!/^[a-f0-9]{64}$/.test(session))return failed('unauthorized',401);
 const account=prefix+'link', stateKey=prefix+'pending';
 const link=await store.get(account);
 if(op==='status')return reply({linked:!!link,link:link?.id??null});
 if(op==='connect'){
  if(link)return failed('linked',409);
  const state=random(),verifier=random();
  await store.put(stateKey,{state,verifier,binding:b64(await digest(session)),expires:Date.now()+600000});
  const url='https://www.dropbox.com/oauth2/authorize?'+new URLSearchParams({client_id:env.METRICS_DROPBOX_APP_KEY,redirect_uri:callback,response_type:'code',token_access_type:'offline',code_challenge_method:'S256',code_challenge:b64(await digest(verifier)),state,scope:scopes});
  return reply({url});
 }
 if(op==='callback'){
  let input;try{input=JSON.parse(await bounded(req,4096));}catch{return failed('invalid',400);}
  if(link)return failed('linked',409);
  const binding=b64(await digest(session));
  const pending=await store.transaction(async txn=>{
   const p=await txn.get(stateKey);
   if(!p||p.expires<=Date.now()||p.binding!==binding||input?.state!==p.state||typeof input?.code!=='string'||!input.code||input.code.length>2048)return null;
   await txn.delete(stateKey);return p;
  });
  if(!pending)return failed('invalid',400);
  const r=await tokenResponse(fetcher,{grant_type:'authorization_code',client_id:env.METRICS_DROPBOX_APP_KEY,redirect_uri:callback,code:input.code,code_verifier:pending.verifier});
  if(!r.ok)return failed('provider',502);
  const x=await r.json();
  if(typeof x.refresh_token!=='string'||!x.refresh_token||x.refresh_token.length>4096||!scopes.split(' ').every(s=>String(x.scope||'').split(' ').includes(s)))return failed('provider',502);
  const sealed=await seal(env,x.refresh_token);
  const id=random();
  const changed=await store.transaction(async txn=>{if(await txn.get(account))return false;await txn.put(account,{id,sealed});return true;});
  return changed?reply({linked:true,link:id}):failed('linked',409);
 }
 if(!link)return failed('unlinked',409);
 const linkId=req.headers.get('X-Metrics-Link');
 if(linkId!==link.id)return failed('link_changed',409);
 if(!['download','upload','disconnect'].includes(op))return failed('missing',404);
 let data;
 if(op==='upload'){
  try{ data=await bounded(req,limit);if(!envelopeValid(JSON.parse(data)))return failed('invalid',400);}
  catch{return failed('invalid',400);}
 }
 const tr=await tokenResponse(fetcher,{grant_type:'refresh_token',client_id:env.METRICS_DROPBOX_APP_KEY,refresh_token:await open(env,link.sealed)});
 if(!tr.ok){
  const error=await tr.json().catch(()=>null);
  if(error?.error==='invalid_grant'){
   await store.transaction(async txn=>{if((await txn.get(account))?.id===link.id)await txn.delete(account);});
   return op==='disconnect'?reply({linked:false}):failed('link_changed',409);
  }
  return failed('reconnect',502);
 }
 const tk=(await tr.json()).access_token;
 if(typeof tk!=='string'||!tk||tk.length>4096)return failed('provider',502);
 if((await store.get(account))?.id!==link.id)return failed('link_changed',409);
 const hdr={Authorization:'Bearer '+tk};
 if(op==='disconnect'){
  const result=await fetcher('https://api.dropboxapi.com/2/auth/token/revoke',{method:'POST',headers:hdr,redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!result.ok)return failed('provider',502);
  await store.transaction(async txn=>{if((await txn.get(account))?.id===link.id)await txn.delete(account);});
  return reply({linked:false});
 }
 const revision=req.headers.get('X-Metrics-Revision');
 if(op==='upload'&&revision!==''&&!rev.test(revision??''))return failed('invalid',400);
 hdr['Dropbox-API-Arg']=JSON.stringify(op==='download'?{path}:{path,mode:revision?{'.tag':'update',update:revision}:'add',autorename:false,strict_conflict:true,mute:true}).replace(/[^\x20-\x7e]/g,ch=>'\\u'+ch.charCodeAt(0).toString(16).padStart(4,'0'));
 if(op==='upload')hdr['Content-Type']='application/octet-stream';
 const r=await fetcher('https://content.dropboxapi.com/2/files/'+op,{method:'POST',headers:hdr,...(data?{body:data}:{}),redirect:'error',signal:AbortSignal.timeout(15000)});
 if(r.status===409){
  if(op==='upload')return failed('conflict',409);
  const detail=await r.json().catch(()=>null);
  return detail?.error?.['.tag']==='path'&&detail.error.path?.['.tag']==='not_found'?reply({backup:null,revision:''}):failed('provider',502);
 }
 if(!r.ok)return failed('provider',502);
 if(op==='upload'){
  const version=(await r.json()).rev;
  return rev.test(version||'')?reply({revision:version}):failed('provider',502);
 }
 try{
  const version=JSON.parse(r.headers.get('Dropbox-API-Result')).rev;
  const raw=JSON.parse(await bounded(r,limit));
  if(!rev.test(version||'')||!envelopeValid(raw))throw Error();
  return reply({backup:raw,revision:version});
 }catch{return failed('corrupt',502);}
}
