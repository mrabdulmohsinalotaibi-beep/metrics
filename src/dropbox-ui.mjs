import {loadArchive,syncKey} from './archive.mjs';
import {anonymousSummary,mergeSummaries,openSummaries,randomSalt,sealSummaries,unlockKey} from './dropbox-core.mjs';

const vault='metrics-dropbox-v1'; 
const label={grades:'تحليل درجات',items:'جودة الاختبار','domain:stat-lab':'المختبر العام','domain:psychology':'الاستبانات','domain:economics':'الاقتصاد'};
const node=(tag,t)=>{const n=document.createElement(tag);n.textContent=t;return n;};
export function installDropbox(){
 const $=id=>document.getElementById('metrics-dropbox-'+id);
 const pane=$('pane');if(!pane)return {offer(){}};
 let active=null, linked=null, busy=false;
 const status=t=>{$('status').textContent=t;};
 let known=false;
 function view(){
  $('connect').hidden=!!linked||!known;
  $('unlock').hidden=!linked||!!active;
  $('sync').hidden=!active;
  $('disable').hidden=!active;
  $('disconnect').hidden=!linked;
 }
 function render(rows){
  const out=$('results');out.replaceChildren();
  for(const r of rows.slice().sort((a,b)=>b.updated-a.updated).slice(0,100)){
   const sum=r.mean===null?'':'، متوسط تقريبي '+r.mean+'٪';
   out.append(node('li',label[r.kind]+' · '+r.band+' مشاركًا'+sum+' · '+new Intl.DateTimeFormat('ar-SA').format(new Date(r.updated))));
  }
 }
 async function api(op,body,revision){
  const headers={...(linked?{'X-Metrics-Link':linked}:{}),...(revision!==undefined?{'X-Metrics-Revision':revision}:{})};
  if(body)headers['Content-Type']='application/json';
  const r=await fetch('/api/dropbox/'+op,{method:'POST',headers,...(body?{body:JSON.stringify(body)}:{})});
  const x=await r.json().catch(()=>null);
  if(!r.ok||!x)throw Error(x?.code||'unavailable');
  return x;
 }
 const issue=e=>{
  const messages={disabled:'خدمة Dropbox ليست مفعّلة للنشر بعد.',reconnect:'تعذّر تجديد الاتصال بـ Dropbox. تحقّق من الربط.',conflict:'تغيّرت النسخة على جهاز آخر. ستُراجع عند المزامنة التالية.',phrase:'اكتب عبارة استعادة لا تقل عن ١٢ حرفًا تقريبًا.',link_changed:'تغيّر ربط Dropbox. أعد تحميل الصفحة.'};
  return messages[e?.message]||'تعذّر إتمام العملية. لم تُعدّل التحليلات الأصلية. تحقّق من الاتصال وعبارة الاستعادة.';
 };
 async function run(f){
  if(busy)return;busy=true;
  try{await f();}catch(e){status(issue(e));}finally{busy=false;view();}
 }
 async function round(remote){
  if(!active||!navigator.onLine)return;
  if(!remote&&!(await syncKey(undefined,vault))?.key){active=null;render([]);return;}
  const remoteState=remote||await api('download');
  if(!remoteState.backup&&active.revision)throw Error('conflict'); 
  if(remoteState.backup&&remoteState.backup.salt!==active.salt)throw Error('phrase');
  const cloud=remoteState.backup?await openSummaries(remoteState.backup,active.key):[];
  const pending=[];
  for(const id of active.selected){
   const stored=await loadArchive(id).catch(()=>null);
   const r=stored&&anonymousSummary(stored.entry,stored.snapshot);
   if(r)pending.push(r);
  }
  const recovered=mergeSummaries(mergeSummaries(active.recovered,cloud),pending);
  const next=mergeSummaries(cloud,pending);
  let revision=remoteState.revision;
  if(JSON.stringify(cloud)!==JSON.stringify(next)){
   revision=(await api('upload',await sealSummaries(next,active.key,active.salt),revision)).revision;
  }else if(!remoteState.backup){
   // Establish the encryption salt without copying any report.
   revision=(await api('upload',await sealSummaries([],active.key,active.salt),'')).revision;
  }
  const updated={...active,revision,recovered};
  await syncKey(updated,vault);active=updated;render(recovered);
  status('تم التحقق من نسخة Dropbox. تُجلب الملخصات هنا دون استبدال الأرشيف الأصلي.');
 }
 async function start(){
  return run(async()=>{
   const info=await api('status');known=true;linked=info.link;
   const config=await syncKey(undefined,vault);
   if(config?.key&&linked&&config.link===linked){active=config;render(config.recovered);await round();}
   else if(linked)status('مرتبط. افتح المزامنة بعبارة الاستعادة الخاصة بمرصد الذات.');
   else status('الربط اختياري. لن يُرفع أي شيء قبل تفعيلك له.');
  });
 }
 $('connect').onclick=()=>run(async()=>{const x=await api('connect');const target=new URL(x.url);if(target.origin!=='https://www.dropbox.com'||target.pathname!=='/oauth2/authorize')throw Error();location.assign(target.href);});
 $('unlock').onsubmit=e=>{e.preventDefault();void run(async()=>{
  const phrase=$('phrase').value;$('phrase').value='';
  const remote=await api('download'),salt=remote.backup?.salt||randomSalt();
  const key=await unlockKey(phrase,salt);
  const recovered=remote.backup?await openSummaries(remote.backup,key):[];
  active={link:linked,key,salt,selected:[],recovered,revision:remote.revision};
  try{await round(remote);}catch(e){active=null;throw e;}
 });};
 $('sync').onclick=()=>run(()=>round());
 $('disable').onclick=()=>run(async()=>{
  await syncKey(null,vault);active=null;render([]);
  status('أوقفت المزامنة على هذا الجهاز. لم تُحذف نسخة Dropbox أو التحليلات الأصلية.');
 });
 $('disconnect').onclick=()=>run(async()=>{
  if(!confirm('تفصل الربط؟ تبقى النسخة السحابية والتحليلات الأصلية دون حذف.'))return;
  await api('disconnect');linked=null;active=null;await syncKey(null,vault);render([]);status('انفصل حساب Dropbox.');
 });
 pane.addEventListener('toggle',()=>{if(pane.open&&!known)void start();});
 const wake=()=>{if(active&&document.visibilityState==='visible')void run(()=>round());};
 setInterval(wake,60000);window.addEventListener('online',wake);document.addEventListener('visibilitychange',wake);
 if(location.hash==='#archive'&&location.search.includes('dropbox=')){pane.open=true;if(new URLSearchParams(location.search).get('dropbox')==='error')status('لم يكتمل الربط. حاول من جديد.');}
 void syncKey(undefined,vault).then(saved=>{if(saved?.key)void start();}).catch(()=>{});
 return {
  offer(id){
   const button=node('button','إدراج ملخص مجهّل في سحابتي');
   button.type='button';button.className='button light';
   button.onclick=()=>{
    location.hash='archive';pane.open=true;
    setTimeout(()=>pane.scrollIntoView({block:'start'}),150);
    if(!active){if(known)status('فعّل Dropbox أولًا، ثم أعد اختيار هذا الملخص.');return;}
    void run(async()=>{
     const stored=await loadArchive(id);
     if(!anonymousSummary(stored.entry,stored.snapshot)){status('لم يُرفع شيء: يلزم ملخص مدعوم لعشرة مشاركين على الأقل؛ في الدرجات تُحسب المعرّفات المميزة محليًا فقط.');return;}
     if(!active.selected.includes(id)){
      if(active.selected.length>=500)throw Error('capacity');
      active={...active,selected:[...active.selected,id]};await syncKey(active,vault);
     }
     status('أُدرج الملخص للنسخ. سوف يُرفع عند توفر الاتصال.');
     await round();
    });
   };
   return button;
  }
 };
}
