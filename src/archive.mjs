const dbName='athat-metrics-archive';
const metaStore='entries', dataStore='reports', keyStore='device', syncStore='sync', accountStore=keyStore;
const storeFor=mode=>mode==='account-sync'?accountStore:syncStore;
const markerKey=(s,id)=>s.name===accountStore?'auto:v1:'+id:id;
const putMarker=(s,m)=>s.name===accountStore?s.put(m,markerKey(s,m.id)):s.put(m);
const encode=new TextEncoder(),decode=new TextDecoder('utf-8',{fatal:true});
let opened, keyPending;
function request(r){return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error('storage'));});}
function finish(t){return new Promise((resolve,reject)=>{t.oncomplete=()=>resolve();t.onabort=()=>reject(t.error||Error('storage'));t.onerror=()=>reject(t.error||Error('storage'));});}
function db(){
 if(!opened){opened=new Promise((resolve,reject)=>{
  const r=indexedDB.open(dbName,2);
  r.onupgradeneeded=e=>{const d=r.result;if(e.oldVersion<1){d.createObjectStore(metaStore,{keyPath:'id'});d.createObjectStore(dataStore,{keyPath:'id'});d.createObjectStore(keyStore);}if(e.oldVersion<2)d.createObjectStore(syncStore,{keyPath:'id'});};
  r.onerror=()=>reject(r.error||Error('storage'));
  r.onblocked=()=>reject(Error('blocked'));
  r.onsuccess=()=>{const d=r.result;d.onversionchange=()=>{d.close();opened=undefined;keyPending=undefined;};resolve(d);};
 }).catch(e=>{opened=undefined;throw e;});}
 return opened;
}
async function selectKey(existingOnly=false){
 const d=await db(), existing=await request(d.transaction(keyStore).objectStore(keyStore).get('v1'));
 if(existing)return existing;
 if(existingOnly)throw Error('archive key missing');
 const candidate=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const tx=d.transaction(keyStore,'readwrite'),s=tx.objectStore(keyStore);
 const done=finish(tx);
 let chosen;
 const read=s.get('v1');
 read.onsuccess=()=>{chosen=read.result||candidate;if(!read.result)s.add(candidate,'v1');};
 await done;
 if(!chosen)throw Error('storage');
 return chosen;
}
function key(existingOnly=false){
 if(!keyPending)keyPending=selectKey(existingOnly).catch(e=>{keyPending=undefined;throw e;});
 return keyPending;
}
export function jsonValue(key,v){const orig=this?.[key];return orig instanceof Date?{__metricsDate:orig.toISOString()}:v;}
export function parseValue(k,v){return v&&typeof v==='object'&&Object.keys(v).length===1&&typeof v.__metricsDate==='string'?new Date(v.__metricsDate):v;}
const aad=(id,kind)=>encode.encode('athat-metrics-v1:'+kind+':'+id);
async function seal(k,id,kind,value){
 const bytes=encode.encode(JSON.stringify(value,jsonValue));
 if(bytes.byteLength>30*1024*1024)throw Error('archive too large');
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(id,kind)},k,bytes);
 return {iv,cipher};
}
async function unseal(k,id,kind,row){
 const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:aad(id,kind)},k,row.cipher);
 return JSON.parse(decode.decode(raw),parseValue);
}
export async function saveArchive(entry,snapshot){
 const d=await db(),k=await key();
 const [sealedSummary,sealedData]=await Promise.all([seal(k,entry.id,'header',entry),seal(k,entry.id,'data',snapshot)]);
 const t=d.transaction([metaStore,dataStore,syncStore,accountStore],'readwrite'),done=finish(t);
 touch(t,entry.id,false);touch(t,entry.id,false,accountStore);
 t.objectStore(metaStore).put({id:entry.id,...sealedSummary});
 t.objectStore(dataStore).put({id:entry.id,...sealedData});
 await done;
}
export async function listArchives(){
 const d=await db(), records=await request(d.transaction(metaStore).objectStore(metaStore).getAll());
 if(!records.length)return [];
 const k=await key(true);
 const entries=await Promise.all(records.map(r=>unseal(k,r.id,'header',r).catch(()=>({id:r.id,unreadable:true}))));
 return entries.sort((a,b)=>(b.updated||0)-(a.updated||0));
}
export async function loadArchive(id){
 const d=await db(), t=d.transaction([metaStore,dataStore]);
 const [meta,data]=await Promise.all([request(t.objectStore(metaStore).get(id)),request(t.objectStore(dataStore).get(id))]);
 if(!meta||!data)throw Error('archive not found');
 const k=await key(true);
 return {
  entry:await unseal(k,id,'header',meta),
  snapshot:await unseal(k,id,'data',data),
 };
}
export async function removeArchive(id){
 const d=await db(),t=d.transaction([metaStore,dataStore,syncStore,accountStore],'readwrite'),done=finish(t);
 touch(t,id,true);touch(t,id,true,accountStore);
 t.objectStore(metaStore).delete(id);t.objectStore(dataStore).delete(id);
 await done;
}
function touch(t,id,deleted,store=syncStore){
 const s=t.objectStore(store),r=s.get(markerKey(s,id));
 r.onsuccess=()=>putMarker(s,{id,v:r.result?.v??0,token:crypto.randomUUID(),dirty:true,deleted});
}
export async function syncKey(value,name='sync-v2'){
 const d=await db();
 if(value===undefined)return request(d.transaction(keyStore).objectStore(keyStore).get(name));
 const t=d.transaction(keyStore,'readwrite'),done=finish(t),s=t.objectStore(keyStore);
 if(value===null)s.delete(name);else s.put(value,name);
 await done;
}
export async function syncMarks(mode){
 const store=storeFor(mode),d=await db(),t=d.transaction([metaStore,store]);
 const [ids,marks]=await Promise.all([request(t.objectStore(metaStore).getAllKeys()),request(t.objectStore(store).getAll())]);
 const map=new Map(marks.filter(m=>m&&typeof m.id==='string'&&typeof m.dirty==='boolean').map(m=>[m.id,m]));
 for(const id of ids)if(!map.has(id))map.set(id,{id,v:0,token:null,dirty:true,deleted:false});
 return map;
}
export async function markPushed(mark,v,mode){
 const store=storeFor(mode),d=await db(),t=d.transaction(store,'readwrite'),done=finish(t),s=t.objectStore(store),r=s.get(markerKey(s,mark.id));
 r.onsuccess=()=>{
  const now=r.result??mark;
  if(now.v===mark.v)putMarker(s,{...now,v,dirty:now.token!==mark.token});
 };
 await done;
}
export async function applyRemote(id,token,v,record,copy,mode){
 const d=await db();
 const k=record||copy?await key():null;
 const prepare=async o=>o&&({id:o.entry.id,meta:await seal(k,o.entry.id,'header',o.entry),data:await seal(k,o.entry.id,'data',o.snapshot)});
 const [a,b]=await Promise.all([prepare(record),prepare(copy)]);
 const t=d.transaction([metaStore,dataStore,syncStore,accountStore],'readwrite'),done=finish(t);
 const meta=t.objectStore(metaStore),data=t.objectStore(dataStore),s=t.objectStore(storeFor(mode)),r=s.get(markerKey(s,id));
 let changed=false;
 r.onsuccess=()=>{
  if((r.result?.token??null)!==token)return;
  const put=o=>{meta.put({id:o.id,...o.meta});data.put({id:o.id,...o.data});};
  if(a)put(a);else{meta.delete(id);data.delete(id);}
  if(mode==='sync')touch(t,id,!a,accountStore);
  if(b){put(b);putMarker(s,{id:b.id,v:0,token:crypto.randomUUID(),dirty:true,deleted:false});if(mode==='sync')touch(t,b.id,false,accountStore);}
  putMarker(s,{id,v,token:crypto.randomUUID(),dirty:false,deleted:!a});changed=true;
 };
 await done;
 return changed;
}
