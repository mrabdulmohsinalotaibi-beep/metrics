import {wireImport} from './domain-lab-ui.mjs';
import {cleanTable,pickDataSheet,suggestTableHeader,preparationRisk} from './data-prep-core.mjs';
import {showWorkspace} from './workspace-nav.mjs';
import {prepareItems,analyzeItems} from './item-core.mjs';
import {csvCell} from './core.mjs';
import {readTablesWithDeadline} from './read-tables.mjs';

export function installItems({save,onChanged}){
 const $=s=>document.getElementById('item-'+s),make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const fmt=new Intl.NumberFormat('ar-SA',{maximumFractionDigits:2});
 const n=x=>Number.isFinite(x)?fmt.format(x):'—', pct=x=>Number.isFinite(x)?n(100*x)+'٪':'—';
 let results=null,dataset=null,current=null,demo=false,writing=Promise.resolve(),generation=0;
 const tell=text=>{$('message').textContent=text;};
 const header=(tr,h)=>{const th=make('th',h);th.scope='col';tr.append(th);};
 const saveCSV=(name,rows)=>{
  const b=new Blob(['\ufeff',rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(b),a=make('a');a.href=url;a.download=/\bwv\b/i.test(navigator.userAgent)?'athat-metrics-summary.csv':name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 function table(labels,rows){
  const div=make('div',undefined,'table-wrap'),t=make('table'),thead=make('thead'),tr=make('tr'),b=make('tbody');
  for(const h of labels)header(tr,h);thead.append(tr);t.append(thead,b);div.append(t);
  for(const row of rows){const r=make('tr');row.forEach(v=>r.append(make('td',v)));b.append(r);}
  return div;
 }
 function metric(l,v,detail){const m=make('article',undefined,'metric');m.append(make('span',l),make('strong',v),make('small',detail));return m;}
 function paint(){
  $('results').hidden=!results;$('print').disabled=$('csv').disabled=!results;
  $('save').disabled=!results||demo;
  if(!results)return;
  const r=results, counts=r.items;
  $('report-name').textContent=$('title').value.trim()||(demo?'مثال تجريبي':'تحليل جودة الاختبار');
  $('report-note').textContent=$('note').value.trim();
  $('report-note').hidden=!$('report-note').textContent;
  $('author').textContent=document.querySelector('#print-prepared-by')?.textContent||'';
  $('date').textContent=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{dateStyle:'long',timeZone:'Asia/Riyadh'}).format(new Date());
  $('metrics').replaceChildren(metric('الطلاب',n(r.respondents),'بعد استبعاد التكرار المتعارض'),metric('مكتملة وصالحة',n(r.complete),'تدخل في التمييز والثبات'),
   metric('الثبات KR-20',n(r.kr),r.kr===null?'غير قابل للحساب':'للاستجابات المكتملة فقط'),metric('متوسط الدرجة',n(r.summary.average),r.complete?'من '+n(counts.length):'لا توجد استجابات مكتملة'));
  const blanks=counts.reduce((s,x)=>s+x.blank,0), invalid=counts.reduce((s,x)=>s+x.invalid,0),q=r.quality;
  $('quality').textContent='الاستجابات الفارغة: '+n(blanks)+'؛ غير المطابقة للبدائل: '+n(invalid)+'؛ صفوف بلا معرّف: '+n(q.withoutId)+'؛ تكرارات مطابقة: '+n(q.duplicates)+'؛ صفوف متعارضة: '+n(q.conflicts)+'.';
  $('method').textContent='نسبة الصحيحة من الإجابات الصالحة للسؤال (ارتفاعها يعني سؤالًا أسهل). التمييز هو ارتباط إجابة السؤال بمجموع بقية الأسئلة. الثبات والتمييز يحسبان للمكتمل فقط. '+(r.complete<30?'العينة المكتملة صغيرة؛ المؤشرات استكشافية. ':'')+(r.kr!==null&&r.kr<0?'الثبات سالب؛ راجع المفتاح واتساق الأسئلة. ':'')+(r.sem!==null?'خطأ القياس المعياري: '+n(r.sem)+' درجة.':'');
  const small=counts.filter(x=>x.pbis!==null&&x.pbis<0);
  $('signal').textContent=small.length?'راجع مفتاح التصحيح وصياغة الأسئلة ذات التمييز السالب: '+small.slice(0,6).map(x=>x.label).join('، ')+'.':'لا يوجد تمييز سالب بين القيم المتاحة.';
  $('table').replaceChildren(table(['السؤال','المهارة','الإجابات الصالحة','نسبة الصحيحة','التمييز المصحّح','فارغة / غير صالحة'],counts.map(q=>[q.label,q.skill||'—',n(q.observed),pct(q.p),n(q.pbis),n(q.blank)+' / '+n(q.invalid)])));
  const detailSelect=$('detail-select'),old=detailSelect.value;
  detailSelect.replaceChildren(...counts.map(q=>{const o=make('option',q.label);o.value=q.id;return o;}));if(counts.some(q=>q.id===old))detailSelect.value=old;
  details();
 }
 function details(){
  const q=results?.items.find(x=>x.id===$('detail-select').value);
  if(!q)return;
  $('detail-note').textContent=q.choices.length?'البدائل المدرجة في المفتاح تظهر حتى لو لم يخترها أحد.':'المفتاح لا يسرد البدائل؛ تظهر الإجابات التي وردت في الكشف فقط.';
  $('detail').replaceChildren(table(['البديل','نوعه','عدد الاختيارات','نسبته'],q.alternatives.map(x=>[x.answer,x.correct?'صحيح':'مشتّت',n(x.count),pct(x.p)])));
 }
 const inputs=new Map(),pendingFiles=new WeakMap(),resets=[];
 for(const target of ['answers','key']){
  const file=$(target),wrap=make('label','ورقة العمل'),sheet=make('select');wrap.hidden=true;wrap.append(sheet);file.parentElement.after(wrap);
  file.addEventListener('change',()=>{if(file.files?.[0]){pendingFiles.set(file,file.files[0]);inputs.delete(file);current=null;}},{capture:true});
  resets.push(wireImport({file,sheet,sheetWrap:wrap,status:tell,use:p=>{inputs.set(file,[p.headers,...p.rows]);pendingFiles.delete(file);current=null;},announce:'تمت قراءة الملف. راجع المعاينة واضغط «تحليل جودة الاختبار».'}));
 }
 async function fileRows(input){
  if(inputs.has(input))return inputs.get(input);
  const file=pendingFiles.get(input)||input.files?.[0];
  if(!file)throw Error('اختر ملف الإجابات ومفتاح التصحيح أولًا.');
  const sheets=await readTablesWithDeadline(file),index=pickDataSheet(sheets);
  if(index<0)throw Error('الملف فارغ.');
  const raw=sheets[index].data,s=suggestTableHeader(raw);
  const first=cleanTable(raw),question=preparationRisk(first,s);if(question)throw Error(question);return [first.headers,...first.rows];
 }
 function persist(){
  if(demo||!dataset||!results)return Promise.resolve();
  const now=Date.now();
  current={...(current||{id:crypto.randomUUID(),created:now}),title:$('title').value.trim()||'تحليل جودة الاختبار',updated:now,type:'items',sampleCount:results.respondents,paired:false};
  const entry={...current},snapshot={version:1,analysis:{type:'items',dataset},settings:{note:$('note').value.trim()}};
  writing=writing.catch(()=>{}).then(()=>save(entry,snapshot)).then(()=>{if(current?.id===entry.id)tell('حُفظ تحليل الاختبار في الأرشيف.');onChanged();}).catch(()=>{if(current?.id===entry.id)tell('تعذّر الحفظ. بيانات الصفحة ما زالت متاحة، حاول مرة أخرى.');});
  return writing;
 }
 function run(data,isDemo=false){
  dataset=data;results=analyzeItems(data);demo=isDemo;
  if(isDemo)current=null;
  paint();if(!isDemo)void persist();else tell('هذه بيانات وهمية للتجربة، ولا تُحفظ في أرشيفك.');
 }
 $('run').onclick=async()=>{
  const g=++generation;$('run').disabled=true;tell('جارٍ قراءة البيانات على هذا الجهاز…');
  try{const [a,k]=await Promise.all([fileRows($('answers')),fileRows($('key'))]);if(g===generation){
   if(current&&($('answers').files.length||$('key').files.length))current=null;
   run(prepareItems(a,k));
  }}catch(e){if(g===generation)tell(e.message||'تعذّرت قراءة الملفات.');}
  finally{$('run').disabled=false;}
 };
 $('clear').onclick=()=>reset();
 function reset(){
  generation++;current=null;dataset=results=null;demo=false;
  for(const id of ['title','note','answers','key'])$(id).value='';
  for(const rerender of resets)rerender();inputs.clear();for(const id of ['answers','key'])pendingFiles.delete($(id));
  tell('');paint();onChanged();
 }
 const keys=[['Q1','A','A|B|C|D','قراءة'],['Q2','B','A|B|C|D','قراءة'],['Q3','C','A|B|C|D','استدلال'],['Q4','D','A|B|C|D','استدلال'],['Q5','A','A|B|C|D','قراءة']];
 const exKey=[['السؤال','الإجابة الصحيحة','البدائل','المهارة'],...keys];
 const exAnswers=[['معرف الطالب',...keys.map(k=>k[0])],...Array.from({length:36},(_,i)=>['TEST-'+(i+1),...keys.map((q,j)=>i>=j*3&&(i+j*3)%9>j?q[1]:'ABCD'[(i*3+j)%4])])];
 $('demo').onclick=()=>{reset();$('title').value='مثال: اختبار قصير';run(prepareItems(exAnswers,exKey),true);};
 $('answers-template').onclick=()=>saveCSV('athat-item-answers.csv',exAnswers);
 $('key-template').onclick=()=>saveCSV('athat-answer-key.csv',exKey);
 $('detail-select').onchange=details;
 $('save').onclick=()=>{paint();void persist();};
 for(const id of ['title','note'])$(id).addEventListener('change',()=>{paint();if(current)void persist();});
 $('csv').onclick=()=>{
  if(!results)return;
  const r=results;
  saveCSV('athat-metrics-summary.csv',[['مرصد الذات', $('title').value||'تحليل جودة الاختبار'],['الطلاب',r.respondents],['مكتملة وصالحة',r.complete],['KR-20',r.kr],
   ['السؤال','المهارة','الإجابات الصالحة','نسبة الصحيحة (%)','التمييز المصحّح','فارغة','غير صالحة'],
   ...r.items.map(x=>[x.label,x.skill,x.observed,x.p===null?null:x.p*100,x.pbis,x.blank,x.invalid]),[],['السؤال','البديل','نوعه','الاختيارات','النسبة (%)'],
   ...r.items.flatMap(q=>q.alternatives.map(x=>[q.label,x.answer,x.correct?'صحيح':'مشتت',x.count,x.p===null?null:x.p*100]))]);
 };
 function print(){
  if(!results)return;
  paint();document.body.classList.add('item-printing');window.print();
 }
 $('print').onclick=print;
 window.addEventListener('afterprint',()=>document.body.classList.remove('item-printing'));
 return {active:id=>current?.id===id,deleted:id=>{if(current?.id===id)reset();},
  open(entry,snapshot,wantPrint=false){
   const d=snapshot.analysis?.dataset;
   if(snapshot.version!==1||snapshot.analysis?.type!=='items'||!Array.isArray(d?.key)||!Array.isArray(d?.rows))throw Error('bad item archive');
   generation++;$('answers').value=$('key').value='';current=entry;demo=false;dataset=d;results=analyzeItems(d);
   $('title').value=entry.title;$('note').value=snapshot.settings?.note||'';paint();tell('مفتوح من الأرشيف. تقدر تعدّل الاسم والملاحظات أو تعيد التحليل بملفات أخرى.');
   if(wantPrint)print();else showWorkspace('item-studio');
  },flush:()=>writing};
}
