import {pickDataSheet,suggestTableHeader,preparationRisk} from './data-prep-core.mjs';
import {createPreparation} from './data-prep-ui.mjs';
import {readTablesWithDeadline} from './read-tables.mjs';
import {normalize,csvCell} from './core.mjs';
import {listArchives,loadArchive,saveArchive,removeArchive} from './archive.mjs';
const arabic=new Intl.NumberFormat('ar-SA',{maximumFractionDigits:3,numberingSystem:'arab'});
export const fmt=n=>n==null?'—':arabic.format(n);
export function el(tag,text){const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;}
export function table(headers,rows){const wrapper=el('div'),t=el('table'),head=el('thead'),h=el('tr'),body=el('tbody');wrapper.className='lab-table';
 for(const label of headers){const c=el('th',label);c.scope='col';h.append(c);}head.append(h);
 for(const row of rows){const tr=el('tr');for(const v of row)tr.append(el('td',typeof v==='number'?fmt(v):(v??'—')));body.append(tr);}t.append(head,body);wrapper.append(t);return wrapper;
}
export function downloadRows(filename,rows){
 const u=URL.createObjectURL(new Blob(['\ufeff',rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const a=el('a');a.href=u;a.download=window.__athatNativeReady?'athat-metrics-summary.csv':filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);
}
export function wireImport({file,sheet,sheetWrap,status,use,announce='تم استيراد البيانات. راجع الأعمدة قبل التحليل.'}){
 let seq=0,tables=[],waiting=false;
 const preview=el('div');preview.className='import-prep';
 sheetWrap.after(preview);
 function open(i,data=tables){
  const source=data[i];if(!source)throw Error('اختر ورقة صالحة.');
  const root=el('div'),hint=suggestTableHeader(source.data);
  const deliver=(p,message)=>{use({headers:p.headers,rows:p.rows,lineNumbers:p.lineNumbers,label:'بيانات مستوردة'});waiting=false;dismiss.remove();status(message||announce);};
  const dismiss=el('button','تجاهل المعاينة');dismiss.className='button light';dismiss.type='button';dismiss.onclick=()=>{reset();status('تجاهلت المعاينة ولم يتغيّر الكشف المعتمد.');};
  const r=createPreparation({host:root,raw:source.data,review:!hint.strong||hint.index>0,onApply:deliver});
  preview.replaceChildren(root);
  const reason=preparationRisk(r.prepared,hint);
  if(!reason)deliver(r.prepared,announce);
  else{waiting=true;r.panel.open=true;r.panel.append(dismiss);status(reason+' لم يُستبدل الكشف المعتمد بعد.');}
 }
 file.addEventListener('change',async()=>{const f=file.files[0];if(!f)return;const s=++seq;waiting=true;status('جارٍ قراءة الملف…');try{
  const data=await readTablesWithDeadline(f);
  if(s!==seq)return;const i=pickDataSheet(data);open(i,data);tables=data;
  sheet.replaceChildren(...tables.map((t,j)=>{const o=el('option',t.sheet);o.value=j;return o;}));sheet.value=i;sheetWrap.hidden=tables.length<2;
 }catch(e){if(s===seq){waiting=false;status('لم يُستبدل الكشف الحالي. '+e.message);}}finally{if(s===seq)file.value='';}});
 sheet.addEventListener('change',()=>{waiting=true;try{open(Number(sheet.value));}catch(e){waiting=false;status('لم يُستبدل الكشف الحالي. '+e.message);}});
 function reset(){++seq;waiting=false;file.value='';sheetWrap.hidden=true;preview.replaceChildren();}
 reset.pending=()=>waiting;return reset;
}
const svg=(tag,attrs={})=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
function plot(points,title,mode){
 const f=el('figure'),g=svg('svg',{viewBox:'0 0 570 250',role:'img','aria-label':title});
 f.className='domain-chart';f.append(el('figcaption',title),g);
 const p=points.filter(x=>Number.isFinite(x[1]));if(!p.length)return f;
 const [l,r,t,b]=[55,548,18,208];
 let min=mode==='bar'?0:Infinity,max=mode==='bar'?0:-Infinity;
 for(const [,y] of p){min=Math.min(min,y);max=Math.max(max,y);}
 const span=max-min||1,Y=y=>min===max?(t+b)/2:b-(b-t)*(y-min)/span;
 const x=i=>mode==='bar'?l+(r-l)*(i+.5)/p.length:l+(r-l)*(p.length===1?.5:i/(p.length-1));
 function tx(x,y,label){const e=svg('text',{x,y,'text-anchor':'middle',fill:'#40435a','font-size':11});e.textContent=label;g.append(e);}
 for(let j=0;j<5;j++){const v=min+(max-min)*j/4,y=Y(v);g.append(svg('line',{x1:l,y1:y,x2:r,y2:y,stroke:'#ddd5db'}));tx(27,y+4,fmt(v));if(min===max)break;}
 if(mode==='line'){const coords=p.map((a,i)=>x(i)+','+Y(a[1]));g.append(svg('polyline',{points:coords.join(' '),fill:'none',stroke:'#782349','stroke-width':2}));if(p.length===1)g.append(svg('circle',{cx:x(0),cy:Y(p[0][1]),r:4,fill:'#782349'}));}
 else {const w=(r-l)/p.length*.62,zero=min===max?b:Y(0);p.forEach((a,i)=>g.append(svg('rect',{x:x(i)-w/2,y:Math.min(zero,Y(a[1])),width:w,height:Math.abs(zero-Y(a[1])),fill:'#782349'})));}
 const jump=Math.max(1,Math.ceil(p.length/6));p.forEach(([label],i)=>{if(i===0||i===p.length-1||(i%jump===0&&i+jump/2<p.length-1))tx(x(i),228,String(label).slice(0,16));});
 return f;
}
export const lineChart=(points,title)=>plot(points,title,'line');
export const barChart=(points,title)=>plot(points,title,'bar');
let notifyArchive=()=>{};const refreshers=[];
export function setDomainArchiveNotifier(cb){notifyArchive=cb;}
export function refreshDomainArchives(){for(const ref of refreshers)void ref();}
export const isDomainArchive=entry=>String(entry?.type||'').startsWith('domain:');
export function wireArchive({root,section,current,restore,status}){
 const btn=root.querySelector('[data-lab-archive-save]'),list=root.querySelector('[data-lab-archive-list]'),name=root.querySelector('input[data-lab-archive-title]');
 if(!btn||!list)return ()=>{};
 const type='domain:'+section;let seq=0;
 async function refresh(){const v=++seq;try{const entries=(await listArchives()).filter(r=>r.type===type);
  if(v!==seq)return;
  if(!entries.length){list.replaceChildren(el('p','لا توجد تقارير محفوظة في هذا القسم.'));return;}
  list.replaceChildren(...entries.map(entry=>{const box=el('article'),label=el('strong',entry.title),open=el('button','فتح التقرير'),del=el('button','حذف');box.className='archive-card';open.className='button light';del.className='button light archive-danger';open.type=del.type='button';
   open.addEventListener('click',async()=>{try{const {entry:e,snapshot:s}=await loadArchive(entry.id);if(e.type!==type||s.kind!==type||s.version!==1)throw Error('نوع التقرير غير مطابق.');restore(s.result);if(name)name.value=e.title;status('تم فتح التقرير من أرشيف القسم.');}catch(e){status('تعذّر فتح التقرير: '+e.message);}});
   del.addEventListener('click',async()=>{if(!confirm('تحذف هذا التقرير من أرشيف القسم؟'))return;try{await removeArchive(entry.id);notifyArchive();await refresh();status('حُذف التقرير.');}catch{status('تعذّر حذف التقرير.');}});
   const cloud=button('إدراج ملخص مجهّل في سحابتي',()=>document.dispatchEvent(new CustomEvent('metrics-dropbox-offer',{detail:entry.id})));
   box.append(label,open,del,cloud);return box;
  }));
 }catch{if(v===seq)list.replaceChildren(el('p','تعذّر قراءة الأرشيف المحلي.'));}}
 btn.addEventListener('click',async()=>{const r=current();if(!r){status('حلّل البيانات أولًا.');return;}btn.disabled=true;
  try{const title=String(name?.value?.trim()||r.title||'تقرير إحصائي').slice(0,100),updated=Date.now(),id=crypto.randomUUID();
   await saveArchive({id,title,type,updated,sampleCount:Number(r.n||r.used)||0},{version:1,kind:type,result:{...r,title}});
   notifyArchive();await refresh();status('حُفظ ملخص التقرير مشفّرًا في أرشيف القسم.');}catch{status('تعذّر حفظ التقرير على هذا الجهاز.');}finally{btn.disabled=false;}
 });
 refreshers.push(refresh);void refresh();return refresh;
}