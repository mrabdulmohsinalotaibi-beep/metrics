import {syncKey,syncMarks,markPushed,applyRemote,loadArchive,jsonValue,parseValue} from './archive.mjs';
import {makeRecovery,importRecovery,keyProbe,verifyProbe,pack,unpack} from './sync-crypto.mjs';

async function api(path,options={},signal){
 const timeout=AbortSignal.timeout(25000);
 const r=await fetch('/api/sync/'+path,{credentials:'same-origin',cache:'no-store',...options,signal:signal?AbortSignal.any([signal,timeout]):timeout});
 if(r.status===401)throw Error('session');
 if(r.status===507||r.status===413)throw Error('size');
 return r;
}
const write=(method,body,v)=>({method,body,headers:{...(body?{'Content-Type':'application/octet-stream'}:{}),...(v!==undefined?{'X-Metrics-Revision':String(v)}:{})}});
const tooOld=()=>!globalThis.CompressionStream||!globalThis.DecompressionStream||!AbortSignal.any||!AbortSignal.timeout;
export function installSync({changed,activeId}){
 const $=s=>document.getElementById('sync-'+s);
 const info=text=>{$('status').textContent=text;};
 let key=null,controller=null,busy=false,action=false,generated='',timer,next=false,activeConflict=false;
 function ui(){
  $('tools').hidden=!key;
  $('start').hidden=!!key;
  $('generation').hidden=!generated;
  $('code-display').value=generated;
 }
 function stage(delay=250){
  if(!key)return;
  clearTimeout(timer);timer=setTimeout(run,delay);
 }
 async function reconcile(signal){
  const r=await api('list',{},signal);
  if(!r.ok)throw Error('network');
  const remote=new Map((await r.json()).map(([id,v,deleted])=>[id,{v,deleted}]));
  const local=await syncMarks();
  let conflicts=false,deferred=false,smaller=false,retry=false,paint=false;
  for(const id of new Set([...local.keys(),...remote.keys()])){
   if(signal.aborted)return;
   const l=local.get(id),s=remote.get(id),v=s?.v??0, base=l?.v??0;
   if(l?.dirty&&v===base){
    try{
     let body=null;
     if(!l.deleted){
      const obj=await loadArchive(id);
      if(obj.entry.unreadable)continue;
      body=await pack(key,id,obj,jsonValue);
     }
     const ack=await api('record/'+id,write(l.deleted?'DELETE':'PUT',body,base),signal);
     if(ack.status===409){retry=true;continue;}
     if(!ack.ok)throw Error('network');
     await markPushed(l,(await ack.json()).v);
    }catch(e){if(e.message==='size'){smaller=true;continue;}if(e.message==='archive not found'){retry=true;continue;}throw e;}
   }else if(s&&v!==base){
    if(activeId()===id){deferred=true;continue;}
    let incoming=null;
    if(!s.deleted){
     const get=await api('record/'+id,{},signal);
     if(get.status===404||Number(get.headers.get('X-Metrics-Revision'))!==v){retry=true;continue;}
     if(!get.ok)throw Error('network');
     incoming=await unpack(key,id,new Uint8Array(await get.arrayBuffer()),parseValue);
    }
    let copy=null;
    if(l?.dirty&&!l.deleted){
     try{copy=await loadArchive(id);}catch{retry=true;continue;}
     copy.entry={...copy.entry,id:crypto.randomUUID(),title:(copy.entry.title||'تحليل').slice(0,80)+' (نسخة تعارض)',updated:Date.now()};
    }
    if(signal.aborted)return;
    if(activeId()===id){deferred=true;continue;}
    if(await applyRemote(id,l?.token??null,v,incoming,copy)){
     paint=true;if(l?.dirty){conflicts=true;if(copy)retry=true;}
    }else retry=true;
   }
  }
  if(paint)void changed();
  if(signal.aborted)return;
  if(conflicts)activeConflict=true;
  if(smaller)info('بعض التحليلات تجاوزت سعة المزامنة، وبقيت محفوظة على جهازك.');
  else if(activeConflict)info('تزامن الأرشيف. عند تعارض التعديلات نحفظ النسختين، ولا نحذف النسخة المعدلة.');
  else if(deferred)info('تزامن الأرشيف. تحديث التحليل المفتوح ينتظر إغلاقه حتى لا تضيع تعديلاتك.');
  else info('آخر مزامنة: '+new Intl.DateTimeFormat('ar-SA',{hour:'numeric',minute:'2-digit'}).format(new Date()));
  if(retry)next=true;
 }
 async function run(){
  if(!key||action||document.visibilityState==='hidden')return;
  if(busy){next=true;return;}
  if(!navigator.onLine){info('غير متصل. التعديلات محفوظة على هذا الجهاز، وتُزامن عند عودة الإنترنت.');return;}
  busy=true;next=false;controller=new AbortController();
  $('now').disabled=true;
  try{
   info('جارٍ مزامنة الأرشيف…');
   const work=()=>reconcile(controller.signal);
   if(navigator.locks)await navigator.locks.request('athat-metrics-sync-v2',{ifAvailable:true},lock=>{if(lock)return work();next=true;});
   else await work();
  }catch(e){if(!controller.signal.aborted)info(e.message==='session'?'انتهت جلسة الحساب. سجّل الدخول لاستئناف المزامنة.':'تعذّرت المزامنة. لم تُحذف التحليلات المحلية، وستتم إعادة المحاولة.');}
  finally{busy=false;controller=null;$('now').disabled=false;if(next&&key)stage(1800);}
 }
 async function link(mode){
  if(action||busy||key)return;
  action=true;$('enable').disabled=$('link').disabled=true;
  try{
   const code=mode==='new'?generated:$('code').value;
   const candidate=await importRecovery(code);
   let p=await api('key');
   if(p.status===404&&mode==='new'){
    const done=await api('key',write('PUT',await keyProbe(candidate)));
    if(!done.ok&&done.status!==409)throw Error('network');
    p=await api('key');
   }
   if(p.status===404)throw Error('not-created');
   if(!p.ok)throw Error('network');
   await verifyProbe(candidate,new Uint8Array(await p.arrayBuffer()));
   await syncKey(candidate);
   key=candidate;generated='';$('code').value='';activeConflict=false;ui();
   info('تم ربط هذا الجهاز.');stage();
  }catch(e){
   if(mode==='new'&&e.message==='wrong-code'){generated='';ui();info('المزامنة مفعّلة من جهاز آخر. استخدم رمز الربط الذي حفظته منه.');}
   else info({'invalid-code':'ألصق رمز الربط كاملًا كما ظهر في جهازك الأول.','wrong-code':'رمز الربط لا يطابق الأرشيف. لم يتغير شيء.','not-created':'فعّل المزامنة من الجهاز الذي فيه أرشيفك أولًا.','session':'انتهت جلسة الحساب. سجّل الدخول ثم حاول.'}[e.message]||'تعذّر ربط الجهاز. حاول مرة أخرى.');
  }finally{action=false;$('enable').disabled=$('link').disabled=false;}
 }
 $('generate').onclick=async()=>{
  if(key||action)return;
  try{
   const r=await api('key');
   if(r.ok){info('المزامنة مفعّلة من جهاز آخر. استخدم رمز الربط المحفوظ.');$('code').focus();return;}
   if(r.status!==404)throw Error();
   generated=makeRecovery();ui();$('code-display').select();
   info('احفظ الرمز في مدير كلمات المرور قبل التفعيل. لا يمكن استرجاعه من الحساب.');
  }catch{info('تعذّر التحقق من إعداد المزامنة. حاول مرة أخرى.');}
 };
 $('enable').onclick=()=>void link('new');
 $('link').onclick=()=>void link('existing');
 $('now').onclick=()=>stage(0);
 $('disconnect').onclick=async()=>{
  if(action||!confirm('إيقاف المزامنة على هذا الجهاز فقط؟ سيبقى أرشيفه المحلي، ويمكن ربطه من جديد بالرمز.'))return;
  action=true;
  try{controller?.abort();await syncKey(null);key=null;clearTimeout(timer);ui();info('المزامنة متوقفة على هذا الجهاز.');}
  catch{info('تعذّر إيقاف المزامنة.');}
  finally{action=false;}
 };
 window.addEventListener('online',()=>stage(0));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)stage(0);});
 setInterval(()=>{if(!document.hidden)stage(0);},60000);
 if(tooOld()){$('start').hidden=true;info('حدّث المتصفح أو Android System WebView لتفعيل المزامنة. الأرشيف المحلي يبقى متاحًا.');}
 else syncKey().then(k=>{key=k;ui();if(k)stage(0);}).catch(()=>info('تعذّر قراءة إعداد المزامنة.'));
 return {changed:()=>stage(700)};
}
