const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true});
export const syncCap=8*1024*1024;
const plainCap=30*1024*1024;
const probe=enc.encode('ATHAT-M2-OK!');
const aad=id=>enc.encode('athat-metrics-sync/v2/'+id);
export function makeRecovery(){
 const raw=crypto.getRandomValues(new Uint8Array(32));
 return Array.from(raw,v=>v.toString(16).padStart(2,'0')).join('').match(/.{1,8}/g).join('-');
}
export function importRecovery(code){
 const s=code.toLowerCase().replace(/[\s-]/g,'');
 if(!/^[a-f0-9]{64}$/.test(s))throw Error('invalid-code');
 return crypto.subtle.importKey('raw', Uint8Array.from(s.match(/../g),h=>parseInt(h,16)), {name:'AES-GCM'},false,['encrypt','decrypt']);
}
async function seal(key,id,data){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(id)},key,data));
 const all=new Uint8Array(iv.length+cipher.length);all.set(iv);all.set(cipher,iv.length);return all;
}
function unseal(key,id,bytes){
 if(bytes.length<28)throw Error('invalid-cipher');
 return crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12),additionalData:aad(id)},key,bytes.subarray(12));
}
export const keyProbe=key=>seal(key,'key-check',probe);
export async function verifyProbe(key,bytes){
 try{if(dec.decode(await unseal(key,'key-check',bytes))!==dec.decode(probe))throw Error();}
 catch{throw Error('wrong-code');}
}
async function convert(input,transform,limit){
 const reader=new Blob([input]).stream().pipeThrough(transform).getReader();
 const parts=[];let size=0;
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){void reader.cancel().catch(()=>{});throw Error('size');}parts.push(value);}}
 finally{reader.releaseLock();}
 return new Uint8Array(await new Blob(parts).arrayBuffer());
}
export async function pack(key,id,record,replacer){
 const json=enc.encode(JSON.stringify(record,replacer));
 if(json.length>plainCap)throw Error('size');
 return seal(key,id,await convert(json,new CompressionStream('gzip'),syncCap-28));
}
export async function unpack(key,id,bytes,reviver){
 if(bytes.length>syncCap)throw Error('size');
 const data=await convert(await unseal(key,id,bytes),new DecompressionStream('gzip'),plainCap);
 const o=JSON.parse(dec.decode(data),reviver);
 const a=o?.snapshot?.analysis;
 const grade=a?.type==='real'&&Array.isArray(a.first?.rows)&&Array.isArray(o.snapshot.source);
 const items=a?.type==='items'&&o?.entry?.type==='items'&&Array.isArray(a.dataset?.key)&&a.dataset.key.length>=2&&a.dataset.key.length<=150&&
    Array.isArray(a.dataset.rows)&&a.dataset.rows.length<=5000&&a.dataset.rows.every(row=>Array.isArray(row)&&row.length===a.dataset.key.length);
 const kind=o?.entry?.type, summary=o?.snapshot?.result;
 // A domain snapshot carries an explicitly selected report, not the imported worksheet.
 const domain=['domain:statistics','domain:psychology','domain:economics','domain:irt'].includes(kind)&&
   o.snapshot?.kind===kind&&summary&&typeof summary==='object'&&!Array.isArray(summary)&&
   typeof summary.title==='string'&&summary.title.length<=100&&
   data.byteLength<=4*1024*1024;
 if(o?.entry?.id!==id||typeof o.entry.title!=='string'||o.snapshot?.version!==1||(!grade&&!items&&!domain))throw Error('invalid-record');
 return o;
}
