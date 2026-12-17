const encode=new TextEncoder(), decode=new TextDecoder(), magic='athat-metrics-dropbox-v1';
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const to64=a=>{let s='';a=new Uint8Array(a);for(let i=0;i<a.length;i+=4096)s+=String.fromCharCode(...a.subarray(i,i+4096));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
const from64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),x=>x.charCodeAt(0));
const allowed=new Set(['grades','items','domain:stat-lab','domain:psychology','domain:economics']);
const size=n=>n<25?'10–24':n<50?'25–49':n<100?'50–99':'100+';
export function anonymousSummary(entry,snapshot){
 if(!uuid.test(entry?.id||'')||!Number.isSafeInteger(entry.updated)||entry.updated<0||entry.updated>8640000000000000)return null;
 const kind=entry.type||'grades';
 if(!allowed.has(kind))return null;
 let band, mean=null;
 if(kind==='grades'){
  const rows=(snapshot?.analysis?.second||snapshot?.analysis?.first)?.rows;
  if(!Array.isArray(rows)||snapshot.analysis.type!=='real')return null;
  const participants=new Map();
  for(const r of rows){
   if(typeof r?.id!=='string'||!r.id||!Number.isFinite(r.score)||r.score<0||r.score>100)continue;
   const [sum,n]=participants.get(r.id)||[0,0];participants.set(r.id,[sum+r.score,n+1]);
  }
  if(participants.size<10)return null;
  band=size(participants.size);
  mean=Math.round([...participants.values()].reduce((a,[sum,n])=>a+sum/n,0)/participants.size/5)*5;
 }else{
  const n=entry.sampleCount;
  if(!Number.isSafeInteger(n)||n<10)return null;
  band=size(n);
 }
 return {id:entry.id,kind,band,mean,updated:entry.updated};
}
function valid(r){
 return r&&Object.keys(r).length===5&&uuid.test(r.id||'')&&allowed.has(r.kind)&&['10–24','25–49','50–99','100+'].includes(r.band)&&Number.isSafeInteger(r.updated)&&r.updated>=0&&r.updated<=8640000000000000&&(r.kind==='grades'?Number.isInteger(r.mean)&&r.mean>=0&&r.mean<=100&&r.mean%5===0:r.mean===null);
}
export function mergeSummaries(existing,incoming){
 if(!Array.isArray(existing)||!Array.isArray(incoming)||existing.length>500||incoming.length>500)throw Error('invalid');
 const map=new Map();
 for(const r of [...existing,...incoming]){
  if(!valid(r))throw Error('invalid');
  if(!map.has(r.id)||map.get(r.id).updated<r.updated)map.set(r.id,r);
 }
 if(map.size>500)throw Error('capacity');
 return [...map.values()].sort((a,b)=>a.id.localeCompare(b.id));
}
export function randomSalt(){return to64(crypto.getRandomValues(new Uint8Array(16)));}
export async function unlockKey(phrase,salt){
 const bytes=encode.encode(phrase);
 if(bytes.byteLength<12||bytes.byteLength>512||!/^[A-Za-z0-9_-]{22}$/.test(salt))throw Error('phrase');
 const base=await crypto.subtle.importKey('raw',bytes,'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt:from64(salt),iterations:650000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function sealSummaries(rows,key,salt){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encode.encode(magic+':'+salt)},key,encode.encode(JSON.stringify(mergeSummaries([],rows))));
 return {format:magic,salt,iv:to64(iv),data:to64(data)};
}
export async function openSummaries(o,key){
 if(o?.format!==magic)throw Error('invalid');
 const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(o.iv),additionalData:encode.encode(magic+':'+o.salt)},key,from64(o.data));
 return mergeSummaries([],JSON.parse(decode.decode(data)));
}
