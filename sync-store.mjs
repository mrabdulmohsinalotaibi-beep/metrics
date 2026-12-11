// The object receives opaque encrypted envelopes only, never a report or recovery key.
export const syncLimit=8*1024*1024;
const chunk=96*1024, entryLimit=300, totalLimit=48*1024*1024;
const names=prefix=>({check:prefix+'check',head:prefix+'h:',part:prefix+'p:',count:prefix+'capacity'});
const te=new TextEncoder();
async function accountKey(secret){
 const k=await crypto.subtle.importKey('raw',te.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return crypto.subtle.sign('HMAC',k,te.encode('athat-metrics:auto-sync:owner:v1'));
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const send=(message,status=200)=>Response.json(message,{status});
export async function bounded(body,limit){
 if(!body)throw Error('empty');
 const r=body.getReader(),parts=[];let size=0;
 try{for(;;){const {value,done}=await r.read();if(done)break;size+=value.length;if(size>limit){void r.cancel().catch(()=>{});throw Error('size');}parts.push(value);}}
 finally{r.releaseLock();}
 const bytes=new Uint8Array(size);let off=0;
 for(const p of parts){bytes.set(p,off);off+=p.length;}
 return bytes;
}
export async function syncStorage(storage,r,secret){
 const u=new URL(r.url), [_,base,action,id]=u.pathname.split('/');
 const account=base==='account-sync',keys=names(account?'ms3:':'ms2:');
 if(!account&&base!=='sync')return send({},404);
 if(account&&!/^[0-9a-f]{64}$/.test(secret??''))return send({},503);
 if(action==='key'&&account){
  if(r.method!=='GET')return send({},405);
  return new Response(await accountKey(secret),{headers:{'Content-Type':'application/octet-stream','Cache-Control':'no-store'}});
 }
 if(action==='key'){
  if(r.method==='GET'){const data=await storage.get(keys.check);return data?new Response(data):send({},404);}
  if(r.method!=='PUT')return send({},405);
  let data;try{data=await bounded(r.body,256);}catch{return send({},413);}
  if(data.length!==40)return send({},400);
  return storage.transaction(async tx=>{
   if(await tx.get(keys.check))return send({},409);
   await tx.put(keys.check,data);
   return send({},201);
  });
 }
 if(!account&&!await storage.get(keys.check))return send({},412);
 if(action==='list'&&r.method==='GET'){
  const map=await storage.list({prefix:keys.head,limit:entryLimit+1});
  return send([...map].map(([k,row])=>[k.slice(keys.head.length),row.v,row.deleted]));
 }
 if(action!=='record'||!uuid.test(id??''))return send({},404);
 const head=keys.head+id,part=i=>keys.part+id+':'+i;
 if(r.method==='GET'){
  // Read head and its chunks in the same transactional snapshot.
  return storage.transaction(async tx=>{
   const h=await tx.get(head);
   if(!h||h.deleted)return send({},404);
   const parts=await tx.get(Array.from({length:h.parts},(_,i)=>part(i)));
   const buf=new Uint8Array(h.size);let off=0;
   for(let i=0;i<h.parts;i++){const p=parts.get(part(i));if(!(p instanceof Uint8Array))return send({},503);buf.set(p,off);off+=p.length;}
   if(off!==h.size)return send({},503);
   return new Response(buf,{headers:{'X-Metrics-Revision':String(h.v)}});
  });
 }
 if(r.method!=='PUT'&&r.method!=='DELETE')return send({},405);
 const rev=r.headers.get('X-Metrics-Revision');
 if(!/^(0|[1-9][0-9]{0,8})$/.test(rev??''))return send({},400);
 const deleted=r.method==='DELETE';
 let bytes;try{bytes=deleted?new Uint8Array(0):await bounded(r.body,syncLimit);}catch{return send({},413);}
 if(!deleted&&bytes.length<29)return send({},400);
 return storage.transaction(async tx=>{
  const old=await tx.get(head);
  if(Number(rev)!==(old?.v??0))return send({},409);
  if(deleted&&!old)return send({v:0},200);
  const cap=await tx.get(keys.count)??{entries:0,bytes:0};
  const nextCap={entries:cap.entries+(old?0:1),bytes:cap.bytes-(old?.size??0)+bytes.length};
  if(nextCap.entries>entryLimit||nextCap.bytes>totalLimit)return send({},507);
  const parts=Math.ceil(bytes.length/chunk),v=Number(rev)+1;
  const writes={[head]:{v,deleted,parts,size:bytes.length},[keys.count]:nextCap};
  for(let i=0;i<parts;i++)writes[part(i)]=bytes.slice(i*chunk,(i+1)*chunk);
  // Legacy storage accepts at most 128 keys per batch; 8 MiB uses at most 86 chunks.
  await tx.put(writes);
  if((old?.parts??0)>parts)await tx.delete(Array.from({length:old.parts-parts},(_,i)=>part(parts+i)));
  return send({v});
 });
}
