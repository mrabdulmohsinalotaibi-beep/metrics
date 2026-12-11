import {syncKey,syncMarks,markPushed,applyRemote,loadArchive,jsonValue,parseValue} from './archive.mjs';
import {pack,unpack} from './sync-crypto.mjs';

const ACCOUNT='account-sync',LEGACY='sync';
async function api(mode,path,options={},signal){
 const timeout=AbortSignal.timeout(25000);
 const r=await fetch('/api/'+mode+'/'+path,{credentials:'same-origin',cache:'no-store',...options,signal:signal?AbortSignal.any([signal,timeout]):timeout});
 if(r.status===401)throw Error('session');
 if(r.status===507||r.status===413)throw Error('size');
 return r;
}
const write=(method,body,v)=>({method,body,headers:{...(body?{'Content-Type':'application/octet-stream'}:{}),...(v!==undefined?{'X-Metrics-Revision':String(v)}:{})}});
const disabled=()=>!globalThis.CompressionStream||!globalThis.DecompressionStream||!AbortSignal.any||!AbortSignal.timeout;

export function installSync({changed,isActive}){
 const info=text=>{document.getElementById('sync-status').textContent=text;};
 let key=null,busy=false,timer,next=false,activeConflict=false,legacyDone=false,retries=0;
 const unavailable=disabled();
 function stage(delay=300){
  if(unavailable)return;
  clearTimeout(timer);timer=setTimeout(run,delay);
 }
 async function reconcile(mode,secret,signal,{readOnly=false,skip=new Set()}={}){
  const r=await api(mode,'list',{},signal);
  if(readOnly&&r.status===412)return {};
  if(!r.ok)throw Error('network');
  const remote=new Map((await r.json()).map(([id,v,deleted])=>[id,{v,deleted}]));
  const local=await syncMarks(mode);
  let conflicts=false,deferred=false,smaller=false,retry=false,paint=false;
  for(const id of new Set([...local.keys(),...remote.keys()])){
   if(skip.has(id))continue;
   if(signal.aborted)throw Error('cancelled');
   const l=local.get(id),s=remote.get(id),v=s?.v??0, base=l?.v??0;
   if(l?.dirty&&v===base&&!readOnly){
    try{
     let body=null;
     if(!l.deleted){
      const obj=await loadArchive(id);
      if(obj.entry.unreadable)continue;
      body=await pack(secret,id,obj,jsonValue);
     }
     const ack=await api(mode,'record/'+id,write(l.deleted?'DELETE':'PUT',body,base),signal);
     if(ack.status===409){retry=true;continue;}
     if(!ack.ok)throw Error('network');
     await markPushed(l,(await ack.json()).v,mode);
    }catch(e){if(e.message==='size'){smaller=true;continue;}if(e.message==='archive not found'){retry=true;continue;}throw e;}
   }else if(s&&v!==base){
    if(isActive(id)){deferred=true;continue;}
    let incoming=null;
    if(!s.deleted){
     const get=await api(mode,'record/'+id,{},signal);
     if(get.status===404){retry=true;continue;}
     if(!get.ok)throw Error('network');
     if(Number(get.headers.get('X-Metrics-Revision'))!==v){retry=true;continue;}
     incoming=await unpack(secret,id,new Uint8Array(await get.arrayBuffer()),parseValue);
    }
    let copy=null;
    if(l?.dirty&&!l.deleted){
     try{copy=await loadArchive(id);}catch{retry=true;continue;}
     copy.entry={...copy.entry,id:crypto.randomUUID(),title:(copy.entry.title||'تحليل').slice(0,80)+' (نسخة تعارض)',updated:Date.now()};
    }
    if(signal.aborted)throw Error('cancelled');
    if(isActive(id)){deferred=true;continue;}
    if(await applyRemote(id,l?.token??null,v,incoming,copy,mode)){
     paint=true;if(l?.dirty){conflicts=true;if(copy&&!readOnly)retry=true;}
    }else retry=true;
   }
  }
  if(paint)void changed();
  return {conflicts,deferred,smaller,retry};
 }
 async function migrateLegacy(signal){
  if(legacyDone)return {};
  if(await syncKey(undefined,'legacy-v2-drained')){legacyDone=true;return {};}
  const legacyKey=await syncKey();
  let result={};
  if(legacyKey){
   const remote=await api(ACCOUNT,'list',{},signal);
   if(!remote.ok)throw Error('network');
   const skip=new Set((await remote.json()).map(([id])=>id));
   result=await reconcile(LEGACY,legacyKey,signal,{readOnly:true,skip});
  }
  if(!result.deferred&&!result.retry){await syncKey(true,'legacy-v2-drained');legacyDone=true;}
  return result;
 }
 async function loadAccountKey(signal){
  const r=await api(ACCOUNT,'key',{},signal);
  if(!r.ok)throw Error('network');
  const bytes=new Uint8Array(await r.arrayBuffer());
  try{
   if(bytes.length!==32)throw Error('invalid-key');
   return await crypto.subtle.importKey('raw',bytes,{name:'AES-GCM'},false,['encrypt','decrypt']);
  }finally{bytes.fill(0);}
 }
 async function run(){
  if(unavailable||document.visibilityState==='hidden')return;
  if(busy){next=true;return;}
  if(!navigator.onLine){info('غير متصل. التغييرات تبقى على هذا الجهاز وتُزامن بعد عودة الإنترنت.');return;}
  busy=true;next=false;
  const controller=new AbortController(),signal=controller.signal;
  try{
   info('جارٍ مزامنة الأرشيف تلقائيًا…');
   const work=async()=>{
    if(!key)key=await loadAccountKey(signal);
    let legacy={};
    try{legacy=await migrateLegacy(signal);}catch{legacy={failed:true};}
    const result=await reconcile(ACCOUNT,key,signal);
    activeConflict||=!!result.conflicts||!!legacy.conflicts;
    if(result.smaller)info('بعض التحليلات تجاوزت سعة المزامنة وبقيت محفوظة محليًا.');
    else if(legacy.failed)info('تمت المزامنة، لكن تعذر نسخ بعض بيانات المزامنة القديمة من هذا الجهاز.');
    else if(activeConflict)info('تزامن الأرشيف. تم الاحتفاظ بنسخة منفصلة عند تعارض التعديلات.');
    else if(result.deferred||legacy.deferred)info('تزامن الأرشيف. التحليل المفتوح يُحدّث بعد إغلاقه لحماية تعديلاتك.');
    else info('آخر مزامنة: '+new Intl.DateTimeFormat('ar-SA',{hour:'numeric',minute:'2-digit'}).format(new Date()));
    if(result.retry||legacy.retry)next=true;
   };
   if(navigator.locks)await navigator.locks.request('athat-metrics-account-v3',{ifAvailable:true},lock=>{if(lock)return work();next=true;});
   else await work();
  }catch(e){
   if(e.message==='session'){key=null;info('انتهت جلسة الحساب. سجّل الدخول لاستئناف المزامنة.');}
   else if(!signal.aborted)info('تعذّرت المزامنة. لم تُحذف تحليلاتك المحلية، وستتم إعادة المحاولة.');
  }finally{
   busy=false;
   if(next&&retries<3){retries++;stage(1800);}else retries=0;
  }
 }
 if(unavailable)info('حدّث المتصفح أو Android System WebView للمزامنة. الأرشيف المحلي يبقى متاحًا.');
 else{
  window.addEventListener('online',()=>stage(0));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)stage(0);});
  window.addEventListener('pagehide',()=>{key=null;});
  window.addEventListener('pageshow',()=>stage(0));
  setInterval(()=>{if(!document.hidden)stage(0);},60000);
  stage(0);
 }
 return {changed:()=>stage(350)};
}
