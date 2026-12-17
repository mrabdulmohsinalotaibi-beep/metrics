import {createPreparation} from './data-prep-ui.mjs';
import {pickDataSheet,suggestTableHeader} from './data-prep-core.mjs';
import {installIRT} from './lab-irt.mjs';
import {installAssessmentLanding} from './lab-assessment.mjs';
import {installPsychology} from './lab-psychology.mjs';
import {installEconomics} from './lab-economics.mjs';
import {isDomainArchive,refreshDomainArchives,setDomainArchiveNotifier} from './domain-lab-ui.mjs';
import {installStatLab} from './stat-lab.mjs';
import {installWorkspaceNavigation,showWorkspace} from './workspace-nav.mjs';
import {installSync} from './sync.mjs';
import {installItems} from './items.mjs';
import {descriptive,cohortRows,followRows} from './item-core.mjs';
import {readTablesWithDeadline} from './read-tables.mjs';
import {saveArchive,listArchives,loadArchive,removeArchive} from './archive.mjs';
import {installDropbox} from './dropbox-ui.mjs';
const personalCloud=installDropbox();
document.addEventListener('metrics-dropbox-offer',e=>personalCloud.offer(e.detail)?.click());
import {normalize,headerGuess,guessMap,parseNumber,prepare,pair,mean,groups,distribution,csvCell} from './core.mjs';

const $=s=>document.getElementById(s), nums=new Intl.NumberFormat('ar-SA',{maximumFractionDigits:1});
const n=v=>v===null||v===undefined?'—':nums.format(v), pc=v=>v===null||v===undefined?'—':n(v)+'٪';
function node(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
const source=[null,null], seq=[0,0], gradedPrep=new WeakMap();
const currentRows=s=>gradedPrep.get(s)?.data||s.sheets[s.sheet].data;
const snapshotInputs=()=>structuredClone(source.map(s=>!s||!s.prepMode?s:{name:s.name,sheet:0,sheets:[{sheet:s.sheets[s.sheet].sheet,data:currentRows(s)}],mapping:s.mapping}));
const phase=['idle','idle'], remembered=new Map();
let analysis=null, visible=null;
let archiveEntry=null, archiveInputs=null, queuedSnapshot=null, archiveTimer, archiveSeq=0, archiveBusy=false;
let archiveWrites=Promise.resolve();
const archiveSync=installSync({changed:()=>{void paintArchive();refreshDomainArchives();},isActive:id=>archiveEntry?.id===id||items.active(id)});
const items=installItems({save:saveArchive,onChanged:()=>{archiveSync.changed();void paintArchive();}});
const archiveDate = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',timeZone:'Asia/Riyadh'});

const labelNames={score:'عمود الدرجة',id:'معرّف الطالب',max:'عمود الدرجة العظمى',grade:'الصف',section:'الفصل',skill:'اسم المهارة'};
const modes=[['','اختر المقياس'],['percent','درجة من ١٠٠ أو قيمة مكتوبة مع ٪'],['fraction','نسبة عشرية من ٠ إلى ١ (مثل ٠٫٨٥)'],['constant','درجة عظمى ثابتة'],['column','الدرجة العظمى في عمود'],['ratio','القيمة مكتوبة درجة / مجموع']];
function options(select,list,val=''){select.replaceChildren(...list.map(([value,text])=>{const o=node('option',text);o.value=String(value);return o;}));select.value=String(val);}
function field(root,label,id,list,chosen){const l=node('label',label),s=node('select');s.id=id;l.htmlFor=id;options(s,list,chosen);l.append(s);root.append(l);return s;}
function tell(message){$('notice').textContent=message;}
function checkRows(rows){
 if(rows.length>50001||rows.some(r=>r.length>300))throw Error('يقبل المرصد حتى ٥٠ ألف صف و٣٠٠ عمود لكل ورقة.');
 if(!rows.some(r=>r.some(v=>v!==null&&normalize(v))))throw Error('هذه الورقة فارغة. اختر ورقة فيها بيانات.');
}
async function fileChanged(i,file){
 if(!file)return;
 const run=++seq[i];source[i]=null;phase[i]='loading';
 if(analysis?.type==='demo'){analysis=null;resetFilters();render();}
 $('map'+i).replaceChildren(node('p','جارٍ قراءة الملف على جهازك…'));
 try{
  const sheets=await readTablesWithDeadline(file);
  if(run!==seq[i])return;
  if(!sheets.length)throw Error('الملف ما يحتوي على أوراق.');
  const picked=pickDataSheet(sheets,{grade:true});
  if(picked<0)throw Error('ما فيه ورقة تحتوي على عناوين وبيانات.');
  source[i]={name:file.name,sheets,sheet:picked,mapping:null,prepMode:true};
  phase[i]='ready';buildMapping(i);
  tell('راجع الأعمدة المقترحة، ثم اضغط «حلّل النتائج».');
 }catch(e){
  if(run!==seq[i])return;
  phase[i]='failed';
  $('map'+i).replaceChildren(node('p',e instanceof TypeError?'تعذّرت قراءة الملف. إذا كان CSV، احفظه بترميز UTF-8.':String(e.message||'تعذّرت قراءة الملف.'),'notice'));
  $('map'+i).append(removeButton(i));
  tell('ما أُضيف الملف إلى التحليل.');
 }
}
function removeButton(i){
 const b=node('button','إزالة الملف','button light');b.type='button';b.addEventListener('click',()=>{
  seq[i]++;phase[i]='idle';source[i]=null;$('file'+i).value='';$('map'+i).replaceChildren();
  if(analysis?.type==='real'){analysis=null;resetFilters();render();}
  tell('');
 });return b;
}
function buildMapping(i){
 const s=source[i], root=$('map'+i), raw=s.sheets[s.sheet].data;
 root.replaceChildren(node('p',s.name,'filename'),removeButton(i));
 if(s.sheets.length>1){
  const sl=field(root,'ورقة العمل','sheet'+i,s.sheets.map((q,num)=>[num,normalize(q.sheet).slice(0,75)]),s.sheet);
  sl.addEventListener('change',()=>{s.sheet=Number(sl.value);s.mapping=null;gradedPrep.delete(s);buildMapping(i);});
 }
 const proposed=suggestTableHeader(raw),prev=gradedPrep.get(s);
 const apply=(p,message)=>{gradedPrep.set(s,{data:[p.headers,...p.rows],options:p.options});s.prepMode=true;s.mapping=null;buildMapping(i);tell(message);};
 const prep=createPreparation({host:root,raw,initial:prev?.options,grade:true,onApply:apply,review:!proposed.strong||proposed.index>0});
 if(s.prepMode&&!prev&&prep.prepared&&proposed.strong)gradedPrep.set(s,{data:[prep.prepared.headers,...prep.prepared.rows],options:prep.prepared.options});
 if(s.prepMode&&!gradedPrep.has(s)){s.mapping=null;root.append(node('p','راجع المعاينة واعتمد العناوين أولًا.','notice'));return;}
 const rows=currentRows(s);
 try{checkRows(rows);}catch(e){s.mapping=null;root.append(node('p',e.message,'notice'));return;}
 const m=s.mapping??{header:s.prepMode?0:headerGuess(rows)};
 if(!s.prepMode){const headerField=field(root,'رقم صف العناوين','header'+i,rows.slice(0,Math.min(100,rows.length)).map((row,j)=>[j,'صف '+n(j+1)+(j===m.header?' (محدد)':'')]),m.header);headerField.addEventListener('change',()=>{s.mapping={header:Number(headerField.value)};buildMapping(i);});}
 const headers=rows[m.header]??[];s.signature=JSON.stringify(headers.map(v=>normalize(v).slice(0,100)));
 const choices=[['','غير محدد'],...headers.map((v,j)=>[j,(normalize(v).slice(0,72)||('عمود '+n(j+1)))+' · '+n(j+1)])];
 if(m.score===undefined){
  Object.assign(m,guessMap(headers));
  const column=m.score===''?[]:rows.slice(m.header+1).map(r=>r[Number(m.score)]).filter(v=>normalize(v)).slice(0,60);
  const looksFraction=column.length>0&&column.every(v=>{const p=parseNumber(v);return p&&!p.pct&&p.value>=0&&p.value<=1;})&&column.some(v=>parseNumber(v).value%1!==0);
  if(m.max!=='')m.mode='column';
  else if(column.length&&column.every(v=>parseNumber(v)?.pct))m.mode='percent';
  else if(column.length&&column.every(v=>typeof v==='string'&&v.includes('/')))m.mode='ratio';
  else if(!looksFraction&&/(النسبة|نسبة|%|٪|percent)/i.test(normalize(headers[Number(m.score)])))m.mode='percent';
  else m.mode='';
  m.constant='';
  if(remembered.has(s.signature))Object.assign(m,remembered.get(s.signature));
 }
 s.mapping=m;const grid=node('div',undefined,'mapping-grid');root.append(grid);
 const attach=(p,k,choice)=>{const e=field(p,labelNames[k],k+i,choices,choice);e.addEventListener('change',()=>{m[k]=e.value;});return e;};
 attach(grid,'score',m.score);attach(grid,'id',m.id);
 const mode=field(grid,'مقياس الدرجة','mode'+i,modes,m.mode);
 const limit=node('div');grid.append(limit);
 function sync(){
  limit.replaceChildren();
  if(m.mode==='column')attach(limit,'max',m.max);
  if(m.mode==='constant'){
   const l=node('label','الدرجة العظمى الثابتة'),f=node('input');f.id='constant'+i;l.htmlFor=f.id;f.type='text';f.inputMode='decimal';f.value=m.constant;f.addEventListener('input',()=>{m.constant=f.value;});l.append(f);limit.append(l);
  }
 }
 mode.addEventListener('change',()=>{m.mode=mode.value;sync();});sync();
 const detail=node('details');detail.append(node('summary','الصف والفصل والمهارة (اختياري)'));
 const second=node('div',undefined,'mapping-grid');for(const k of ['grade','section','skill'])attach(second,k,m[k]);detail.append(second);root.append(detail);
}
function fromFile(s){
 if(!s?.mapping)throw Error('اختر ورقة فيها درجات وحدد الأعمدة.');
 const m=s.mapping;
 if(!m.mode)throw Error('حدّد مقياس الدرجة. المرصد ما يخمّن الدرجة العظمى.');
 if(m.mode==='column'&&m.max==='')throw Error('حدّد عمود الدرجة العظمى.');
 if(m.mode==='constant'){const x=parseNumber(m.constant);if(!x||x.pct||x.value<=0)throw Error('أدخل درجة عظمى صالحة.');}
 if(m.score!==''&&m.score===m.id)throw Error('اختر عمودًا مختلفًا لمعرّف الطالب.');
 return prepare(currentRows(s),m);
}
function resetFilters(){
 options($('grade-filter'),[['','جميع الصفوف']]);
 options($('section-filter'),[['','جميع الفصول']]);
 $('threshold').value='80';$('comparable').checked=false;$('plan').value='';
}
function unique(a,key){return [...new Set(a.map(r=>r[key]).filter(Boolean))].sort((x,y)=>x.localeCompare(y,'ar',{numeric:true}));}
function setup(){
 resetFilters();
 const ref=(analysis.second||analysis.first).rows;
 options($('grade-filter'),[['','جميع الصفوف'],...unique(ref,'grade').map(v=>[v,v])]);
 refreshSections();
 $('comparable').checked=analysis.type==='demo'&&!!analysis.second;
 render();
}
function refreshSections(){
 if(!analysis)return;
 const rows=(analysis.second||analysis.first).rows.filter(r=>!$('grade-filter').value||r.grade===$('grade-filter').value);
 options($('section-filter'),[['','جميع الفصول'],...unique(rows,'section').map(v=>[v,v])]);
}
function run(){
 try{
  if(phase.includes('loading'))throw Error('انتظر حتى تكتمل قراءة الملف.');
  if(phase.includes('failed'))throw Error('صحح الملف الذي تعذرت قراءته أو أزله قبل التحليل.');
  if(!source[0])throw Error('اختر ملف القياس الأول قبل بدء التحليل.');
  const first=fromFile(source[0]),second=source[1]?fromFile(source[1]):null;
  for(const file of source.filter(Boolean)){
   const {header,...values}=file.mapping;
   if(remembered.size>=12)remembered.delete(remembered.keys().next().value);
   remembered.set(file.signature,values);
  }
  const previous=analysis?.type==='real'?workspaceSettings():null;
  analysis={type:'real',first,second};
  archiveInputs=snapshotInputs();
  setup();
  if(previous)restoreSettings(previous);
  if(first.rows.length||second?.rows.length)queueArchive(true);
  else {$('archive-copy').hidden=true;}

  tell(first.rows.length?'حلّل المرصد البيانات على جهازك. راجع ملخص الجودة قبل اعتماد النتائج.':'ما وجدنا درجات صالحة. راجع مقياس الدرجات وملخص الجودة.');
  showWorkspace('analysis');
 }catch(e){tell(e.message);}
}
function sample(move=false){
 clear(false);const first=[],second=[],skills=['قراءة الرسوم البيانية','حل المسائل اللفظية','العمليات على الكسور','استخراج المعلومات'];
 for(let i=0;i<30;i++)for(let j=0;j<skills.length;j++){
  const score=Math.min(98,39+j*7+(i*17+j*7)%37);
  const row={id:'DEMO-'+(i+1),grade:i<15?'أول متوسط':'ثاني متوسط',section:i%2?'٢':'١',skill:skills[j],score};
  first.push(row);second.push({...row,score:Math.min(100,score+5+(i*13+j*11)%17-(i%9===0?8:0))});
 }
 analysis={type:'demo',first:{rows:first,ignored:{}},second:{rows:second,ignored:{}}};setup();
 if(move)showWorkspace('analysis');
}
function clear(confirm=true){
 if(confirm&&(source.some(Boolean)||analysis?.type==='real')&&!window.confirm('تمسح الملفات والنتائج من هذه الصفحة؟ ملفاتك الأصلية ما تتغيّر.'))return;
 flushArchive();
 archiveEntry=null;archiveInputs=null;$('archive-title').value='';$('archive-period').value='';$('archive-copy').hidden=true;$('archive-save').textContent='';
 for(let i=0;i<2;i++){seq[i]++;phase[i]='idle';source[i]=null;$('file'+i).value='';$('map'+i).replaceChildren();}
 analysis=null;visible=null;remembered.clear();resetFilters();tell('');render();
 void paintArchive();
}
function metric(label,value,detail){const e=node('article',undefined,'metric');e.append(node('span',label),node('strong',value),node('small',detail));return e;}
function qualityDisplay(){
 const q=$('quality-content');q.replaceChildren();
 const stats={blank:'صفوف فارغة',summary:'صفوف إجماليات',missing:'درجات غير متوفرة',invalid:'درجات غير صالحة للمقياس',duplicates:'تكرارات مطابقة استُبعدت',conflict:'صفوف متعارضة استُبعدت',withoutId:'نتائج بلا معرّف (خارج المطابقة)'};
 [analysis.first,analysis.second].filter(Boolean).forEach((part,i)=>{
  q.append(node('h3',i?'القياس الثاني':'القياس الأول'));const ul=node('ul');
  ul.append(node('li',n(part.rows.length)+' نتيجة صالحة'));
  for(const [k,v] of Object.entries(part.ignored))if(v)ul.append(node('li',n(v)+' '+stats[k]));
  q.append(ul);
 });
 if(analysis.second)q.append(node('p','المطابقة تستخدم معرّف الطالب والمهارة إن وُجدت، من دون تخمين الأسماء. تُستخدم تصنيفات الملف الثاني في المقارنة.','small'));
}
function render(){
 for(const id of ['filters','visuals','quality','edit-action','advanced-grades','results-next'])$(id).hidden=!analysis;
 $('pdf').disabled=$('csv').disabled=!analysis;
 if(!analysis){$('cards').replaceChildren();$('action').replaceChildren(node('p','يظهر المقترح هنا بعد تحليل كشف الدرجات.'));$('cohort').textContent='اختر ملفًا أو شاهد المثال التجريبي.';$('source').textContent='لا يوجد تحليل';return;}
 const {first,second,type}=analysis;
 const limit=$('threshold').valueAsNumber;
 const threshold=Number.isFinite(limit)?Math.min(100,Math.max(0,limit)):80;
 const g=$('grade-filter').value,c=$('section-filter').value;
 const inFilter=r=>(!g||r.grade===g)&&(!c||r.section===c);
 const ref=(second||first).rows.filter(inFilter);
 const match=second?pair(first.rows,ref):[];
 const percent=ref.length?ref.filter(r=>r.score>=threshold).length/ref.length*100:null;
 const comparable=!!second&&$('comparable').checked;
 $('compare-check').hidden=!second;
 $('source').textContent=type==='demo'?'بيانات تجريبية':'تحليل محلي';
 $('cohort').textContent=second?(comparable&&match.length?'المقارنة مبنية على '+n(match.length)+' نتيجة مطابقة. التوزيع والإتقان يعرضان القياس الثاني.':'التوزيع والإتقان للقياس الثاني. '+(match.length?'اعتمد قابلية المقارنة لإظهار الفرق.':'لا توجد نتائج مشتركة بمعرّف صالح.')):'درجات الملف الأول بعد استبعاد القيم غير الصالحة.';
 const studentCount=new Set(ref.filter(r=>r.id).map(r=>r.id)).size;
 const delta=comparable&&match.length?mean(match.map(r=>({score:r.delta}))):null;
 const group=groups(ref,threshold);
 const diagnostics=descriptive(ref.map(x=>x.score)),cohorts=cohortRows(ref,threshold);
 visible={ref,group,delta,threshold,comparable,diagnostics,cohorts};
 paintGradeDetails(ref,threshold,diagnostics,cohorts,comparable?match:[]);
 $('cards').replaceChildren(metric('النتائج الصالحة',n(ref.length),studentCount?n(studentCount)+' معرّفًا مختلفًا':'عدد الدرجات المتاحة'),metric('متوسط الدرجة',pc(mean(ref)),'من ١٠٠ بعد توحيد المقياس'),metric('نسبة الإتقان',pc(percent),'الحد '+pc(threshold)),metric(second?'متوسط الفرق':'دون حد الإتقان',second?(delta===null?'—':(delta>0?'+':'')+n(delta)):n(ref.filter(r=>r.score<threshold).length),second?(delta===null?'غير معتمد أو غير متاح':'نقطة مئوية، للمطابقين فقط'):'عدد النتائج'));
 const ds=distribution(ref), peak=Math.max(1,...ds.map(d=>d.n));
 $('chart').replaceChildren(...ds.map(x=>{const row=node('div',undefined,'bar-row'),track=node('div',undefined,'track'),fill=node('i');fill.style.width=(x.n/peak*100)+'%';track.append(fill);row.append(node('span',x.label),track,node('span',n(x.n)));return row;}));
 $('group-title').textContent=ref.some(r=>r.skill)?'إتقان المهارات':'الإتقان حسب المجموعة';
 const wrap=node('div',undefined,'table-wrap'),tbl=node('table'),thead=node('thead'),tbody=node('tbody'),tr=node('tr');
 for(const h of ['المجموعة / المهارة','النتائج','المتوسط','الإتقان']){const th=node('th',h);th.scope='col';tr.append(th);}
 thead.append(tr);tbl.append(thead,tbody);wrap.append(tbl);
 for(const item of group){const row=node('tr');for(const v of [item.name,n(item.n),pc(item.average),pc(item.mastery/item.n*100)])row.append(node('td',v));tbody.append(row);}
 $('groups').replaceChildren(group.length?wrap:node('p','ما فيه نتائج صالحة ضمن الاختيار.'));
 qualityDisplay();
 const action=$('action');action.replaceChildren();
 if(!ref.length)action.append(node('p','لا توجد نتائج في الاختيار الحالي. راجع ملخص الجودة أو غيّر المرشحات.'));
 else if(!ref.some(r=>r.skill))action.append(node('p','هذا الكشف لا يحتوي على مهارات محددة. استخدم النتيجة لتحديد مجموعة المتابعة، ولا تنسب الضعف إلى مهارة بعينها.'));
 else{
  const worst=groups(ref.filter(r=>r.skill),threshold).find(x=>x.mastery<x.n);
  if(worst)action.append(node('strong','مرشّح للمراجعة: '+worst.name),node('p','بلغ الإتقان '+n(worst.mastery)+' من '+n(worst.n)+'. راجع أمثلة من الإجابات، وحدّد تدريبًا قصيرًا، ثم أعد القياس بأداة تقيس المهارة نفسها. هذا اقتراح للمراجعة، وليس حكمًا على الطلاب.'));
  else action.append(node('p','النتائج المسجلة للمهارات بلغت الحد المحدد. راجع الحالات غير المرصودة في ملخص الجودة قبل التعميم.'));
 }
 if(second&&comparable&&match.length)action.append(node('p','الفرق وصفي ولا يثبت أن التدخل هو سبب التغيّر.','small'));
}
function tableFor(labels,rows){
 const wrap=node('div',undefined,'table-wrap'),t=node('table'),head=node('thead'),ht=node('tr'),body=node('tbody');
 for(const label of labels){const th=node('th',label);th.scope='col';ht.append(th);}
 head.append(ht);
 for(const r of rows){const tr=node('tr');for(const v of r)tr.append(node('td',v));body.append(tr);}
 t.append(head,body);wrap.append(t);return wrap;
}
function paintGradeDetails(ref,threshold,d,cohorts,matched){
 const row=[pc(d.median),n(d.sd),pc(d.q1),pc(d.q3),d.min===null?'—':pc(d.min)+' إلى '+pc(d.max)];
 $('descriptive-grades').replaceChildren(tableFor(['الوسيط','الانحراف المعياري','الربيع الأول','الربيع الثالث','النطاق'],[row]));
 $('cohorts-panel').hidden=!cohorts.length;
 $('cohort-table').replaceChildren(tableFor(['الصف','الفصل','النتائج','المتوسط','الوسيط','الإتقان'],cohorts.map(x=>[x.grade||'—',x.section||'—',n(x.n),pc(x.average),pc(x.median),pc(x.mastery)])));
 $('paired-panel').hidden=!matched.length;
 if(matched.length){
  const pos=matched.filter(x=>x.delta>1e-9).length,neg=matched.filter(x=>x.delta< -1e-9).length;
  const before=matched.reduce((a,x)=>a+x.before,0)/matched.length,after=mean(matched);
  $('paired-detail').replaceChildren(tableFor(['القبلية','البعدية','تحسّن','لم يتغيّر','تراجع'],[[pc(before),pc(after),n(pos),n(matched.length-pos-neg),n(neg)]]));
 }
 const follow=followRows(ref,threshold);
 $('follow-panel').hidden=!follow.length;$('follow-list').replaceChildren();
 if(follow.length){
  const text=node('p','النتائج دون حد '+pc(threshold)+' قد تشير إلى حاجة للمتابعة، وليست تشخيصًا. القائمة على الشاشة فقط.','small');
  const list=node('ul');
  for(const g of follow.slice(0,35)){
   const li=node('li'),inner=node('details');
   inner.append(node('summary',g.name+' · '+n(g.count)+' دون الحد'),node('p',g.ids.length?g.ids.slice(0,100).join('، ')+(g.ids.length>100?'…':''):'لا توجد معرّفات في الكشف.'));
   if(g.unknown)inner.append(node('p',n(g.unknown)+' نتيجة بلا معرّف.'));
   li.append(inner);list.append(li);
  }
  $('follow-list').append(text,list);
 }
}
function exportCsv(){
 if(!visible)return;
 const rows=[['ATHAT Metrics',analysis.type==='demo'?'بيانات تجريبية':'ملخص محلي'],['حد الإتقان',visible.threshold],['الصف',$('grade-filter').value||'الكل'],['الفصل',$('section-filter').value||'الكل'],['المجموعة / المهارة','عدد النتائج','المتوسط من 100','نسبة الإتقان من 100'],...visible.group.map(x=>[x.name,x.n,Math.round(x.average*100)/100,Math.round(x.mastery/x.n*10000)/100])];
 const {diagnostics:d,cohorts}=visible;
 rows.push([],['الفترة الدراسية',$('archive-period').value.trim()],['الوسيط',d.median],['الانحراف المعياري',d.sd],['الربيع الأول',d.q1],['الربيع الثالث',d.q3],
  ['الصف','الفصل','النتائج','المتوسط','الوسيط','الإتقان (%)'],...cohorts.map(x=>[x.grade,x.section,x.n,x.average,x.median,x.mastery]));
 if(visible.delta!==null)rows.push(['متوسط الفرق للمطابقين (نقطة مئوية)',Math.round(visible.delta*100)/100]);
 const blob=new Blob(['\ufeff',rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob);
 const a=node('a');a.href=url;a.download='athat-metrics-summary.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
for(let i=0;i<2;i++){
 const control=$('file'+i),drop=$('drop'+i);
 control.addEventListener('change',()=>{if(control.files[0])void fileChanged(i,control.files[0]);});
 drop.addEventListener('dragover',ev=>{ev.preventDefault();drop.classList.add('drag');});
 drop.addEventListener('dragleave',()=>drop.classList.remove('drag'));
 drop.addEventListener('drop',ev=>{ev.preventDefault();drop.classList.remove('drag');if(ev.dataTransfer?.files[0])void fileChanged(i,ev.dataTransfer.files[0]);});
}
$('filters').addEventListener('submit',e=>e.preventDefault());
$('demo').addEventListener('click',()=>{if(!source.some(Boolean)||window.confirm('تستبدل قراءة الملفات بالمثال التجريبي؟'))sample(true);});
$('clear').addEventListener('click',()=>clear());
$('run').addEventListener('click',run);
$('threshold').addEventListener('input',()=>{render();queueArchive();});
$('grade-filter').addEventListener('change',()=>{refreshSections();render();queueArchive();});
$('section-filter').addEventListener('change',()=>{render();queueArchive();});
$('comparable').addEventListener('change',()=>{render();queueArchive();});
$('plan').addEventListener('input',()=>queueArchive());
$('plan').addEventListener('change',()=>flushArchive());
$('archive-period').addEventListener('change',()=>{if(archiveEntry)queueArchive(true);});
$('archive-title').addEventListener('input',()=>queueArchive());
$('archive-title').addEventListener('change',()=>{
 if(archiveEntry&&!$('archive-title').value.trim())$('archive-title').value=archiveEntry.title;
 flushArchive();
});
$('archive-copy').addEventListener('click',()=>{
 if(analysis?.type!=='real'||!archiveEntry)return;
 flushArchive();
 const title=($('archive-title').value.trim()||archiveEntry.title||'تحليل النتائج');
 archiveEntry=null;
 $('archive-title').value=('نسخة من '+title).slice(0,100);
 queueArchive(true);
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushArchive();});
window.addEventListener('pagehide',flushArchive);

$('csv').addEventListener('click',exportCsv);
function workspaceSettings(){
 return {period:$('archive-period').value.trim(),threshold:$('threshold').value,grade:$('grade-filter').value,section:$('section-filter').value,comparable:$('comparable').checked,plan:$('plan').value};
}
function restoreSettings(saved={}){
 if(typeof saved.period==='string')$('archive-period').value=saved.period.slice(0,70);
 const has=(id,v)=>[...$(id).options].some(o=>o.value===v);
 const b=Number(saved.threshold);
 $('threshold').value=saved.threshold!==''&&Number.isFinite(b)&&b>=0&&b<=100?String(b):'80';
 if(has('grade-filter',saved.grade))$('grade-filter').value=saved.grade;
 refreshSections();
 if(has('section-filter',saved.section))$('section-filter').value=saved.section;
 $('comparable').checked=Boolean(analysis?.second&&saved.comparable);
 $('plan').value=typeof saved.plan==='string'?saved.plan.slice(0,2500):'';
 render();
}
function queueArchive(immediate=false){
 if(analysis?.type!=='real'||!archiveInputs||!(analysis.first.rows.length||analysis.second?.rows.length))return;
 if(!archiveEntry){
  const now=Date.now();
  const title=$('archive-title').value.trim().slice(0,100)||(analysis.second?'مقارنة قياسين':'تحليل نتائج اختبار')+' '+archiveDate.format(now);
  archiveEntry={id:crypto.randomUUID(),title,created:now};
  $('archive-title').value=title;
 }
 $('archive-copy').hidden=false;
 const title=$('archive-title').value.trim().slice(0,100)||archiveEntry.title;
 archiveEntry={...archiveEntry,title,period:$('archive-period').value.trim(),updated:Date.now(),sampleCount:(analysis.second||analysis.first).rows.length,paired:Boolean(analysis.second)};
 queuedSnapshot={entry:{...archiveEntry},snapshot:{version:1,analysis,source:archiveInputs,settings:workspaceSettings()}};
 $('archive-save').textContent='جارٍ حفظ التحليل على جهازك…';
 clearTimeout(archiveTimer);
 if(immediate)void flushArchive();else archiveTimer=setTimeout(flushArchive,430);
}
function flushArchive(){
 clearTimeout(archiveTimer);
 if(!queuedSnapshot)return archiveWrites;
 const {entry,snapshot}=queuedSnapshot;queuedSnapshot=null;
 archiveWrites=archiveWrites.then(async()=>{
  try{
   await saveArchive(entry,snapshot);
   archiveSync.changed();
   if(archiveEntry?.id===entry.id&&!queuedSnapshot)$('archive-save').textContent='محفوظ في أرشيف هذا المتصفح.';
   void paintArchive();
  }catch(e){
   if(archiveEntry?.id===entry.id)$('archive-save').textContent=e?.message==='archive too large'?'لم يُحفظ التحليل: حجم البيانات أكبر من سعة الأرشيف لهذا الملف.':'لم يُحفظ التحليل: تعذّر استخدام تخزين هذا المتصفح.';
  }
 });
 return archiveWrites;
}
async function paintArchive(){
 const turn=++archiveSeq, list=$('archive-list'), msg=$('archive-message');
 try{
  const records=(await listArchives()).filter(e=>!isDomainArchive(e));
  if(turn!==archiveSeq)return;
  fillPeriods(records);paintRecent(records);
  if(!records.length){list.replaceChildren(node('p','ما فيه تحليلات محفوظة. بعد تحليل ملف حقيقي، يظهر هنا تلقائيًا.','archive-empty'));return;}
  list.replaceChildren(...records.map(entry=>{
   const card=node('article',undefined,'archive-card');card.dataset.current=String(archiveEntry?.id===entry.id||items.active(entry.id));
   const content=node('div'), actions=node('div',undefined,'archive-card-actions');
   content.append(node('h3',entry.title||'تحليل يتعذّر فتحه'));
   if(!entry.unreadable)content.append(node('p',n(entry.sampleCount)+(entry.type==='items'?' طالبًا، جودة اختبار':' نتيجة، '+(entry.paired?'قياسان':'قياس واحد'))+(entry.period?' · '+entry.period:'')+(entry.updated?' · آخر تعديل '+archiveDate.format(entry.updated):'')));
   if(!entry.unreadable){
    const open=node('button','فتح وتعديل','button dark'), print=node('button','طباعة التحليل','button light');open.type=print.type='button';
    open.addEventListener('click',()=>openReport(entry.id));print.addEventListener('click',()=>openReport(entry.id,true));actions.append(open,print);const backup=personalCloud.offer(entry.id);if(backup)actions.append(backup);
   }
   const del=node('button','حذف','button light archive-danger');del.type='button';del.addEventListener('click',()=>deleteReport(entry.id));actions.append(del);
   card.append(content,actions);return card;
  }));
 }catch{if(turn===archiveSeq){msg.textContent='تعذّر فتح الأرشيف المحلي. تحقق أن التخزين في المتصفح متاح.';}}
}
async function openReport(id,print=false){
 if(archiveBusy)return;archiveBusy=true;
 const msg=$('archive-message');
 try{
  await flushArchive();await items.flush();
  const {entry,snapshot}=await loadArchive(id);
  if(snapshot.analysis?.type==='items'){items.open(entry,snapshot,print);msg.textContent='';void paintArchive();return;}
  if(snapshot?.version!==1||!Array.isArray(snapshot.source)||snapshot.analysis?.type!=='real'||!Array.isArray(snapshot.analysis.first?.rows))throw Error('archive format');
  for(let i=0;i<2;i++){
   seq[i]++;source[i]=snapshot.source[i]??null;phase[i]=source[i]?'ready':'idle';$('file'+i).value='';$('map'+i).replaceChildren();
   if(source[i])buildMapping(i);
  }
  archiveInputs=snapshotInputs();archiveEntry=entry;analysis=snapshot.analysis;
  setup();restoreSettings(snapshot.settings);
  $('archive-title').value=entry.title;
  $('archive-copy').hidden=false;$('archive-save').textContent='مفتوح من الأرشيف. تحفظ التعديلات هنا.';
  tell('رجع التحليل والكشوف المحفوظة. لتغيير الأعمدة أو البيانات، اضغط «حلّل النتائج» بعد التعديل.');
  msg.textContent='';void paintArchive();
  if(print){document.body.classList.remove('item-printing');preparePrint();window.print();}
  else showWorkspace('import');
 }catch{msg.textContent='تعذّر فتح هذا التحليل المحفوظ.';}
 finally{archiveBusy=false;}
}
async function deleteReport(id){
 if(archiveBusy||!window.confirm('تحذف هذا التحليل من الأرشيف؟ إذا كانت المزامنة مفعّلة، ينتقل الحذف إلى أجهزتك الأخرى. ملفات Excel الأصلية لا تتغير.'))return;
 archiveBusy=true;
 try{
  await flushArchive();await items.flush();await removeArchive(id);items.deleted(id);archiveSync.changed();
  if(archiveEntry?.id===id)clear(false);
  $('archive-message').textContent='حُذف التحليل من الأرشيف.';
  void paintArchive();
 }catch{$('archive-message').textContent='تعذّر حذف التحليل.';}
 finally{archiveBusy=false;}
}
function preparePrint(){
 const note=$('plan').value.trim(), now=new Date();
 $('printed-plan').textContent=note;$('printed-plan-block').hidden=!note;
 try{$('print-date').textContent=new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Riyadh'}).format(now);}
 catch{$('print-date').textContent=new Intl.DateTimeFormat('ar-SA',{day:'numeric',month:'long',year:'numeric'}).format(now);}
 $('print-type').textContent=analysis?.second?'قياس قبلي وبعدي':'قياس واحد';
 const title=analysis?.type==='real'?($('archive-title').value.trim().slice(0,100)||archiveEntry?.title||''):'';
 $('print-archive-name').textContent=title;$('print-archive-name').hidden=!title;
 $('print-scope').textContent=($('grade-filter').value||'جميع الصفوف')+'، '+($('section-filter').value||'جميع الفصول');
 $('print-threshold').textContent=visible?pc(visible.threshold):'—';
 $('print-source').textContent=analysis?.type==='demo'?'بيانات تجريبية':'ملخص إجمالي';
 const issues=[['missing','غير متوفرة'],['invalid','خارج مقياس الدرجة أو غير مقروءة'],['conflict','متعارضة']].flatMap(([k,label])=>{
  const count=[analysis?.first,analysis?.second].filter(Boolean).reduce((sum,source)=>sum+(source.ignored?.[k]||0),0);
  return count?[n(count)+' '+label]:[];
 });
 $('print-quality').hidden=!issues.length;
 $('print-quality').textContent=issues.length?'جودة البيانات في الكشوف المستوردة: سجلات لم تدخل في التحليل ('+issues.join('، ')+').':'';
}
function paintRecent(records){
 const recent=$('recent-list'),entries=records.filter(r=>!r.unreadable).slice(0,3);
 if(!entries.length){recent.replaceChildren(node('p','ما فيه تحليلات محفوظة حتى الآن.'));return;}
 recent.replaceChildren(...entries.map(r=>{const b=node('button',r.title,'button light recent-open');b.type='button';b.addEventListener('click',()=>openReport(r.id));return b;}));
}
function fillPeriods(records){
 const eligible=records.filter(x=>!x.unreadable&&x.type!=='items');
 $('archive-compare').hidden=eligible.length<2;
 const choices=eligible.map(x=>[x.id,x.period?x.period+' · '+x.title:x.title]);
 const left=$('period-a'),right=$('period-b');
 const a=eligible.some(x=>x.id===left.value)?left.value:eligible[0]?.id||'';
 const b=eligible.some(x=>x.id===right.value&&x.id!==a)?right.value:eligible.find(x=>x.id!==a)?.id||'';
 options(left,choices,a);options(right,choices,b);
}
$('period-run').addEventListener('click',async()=>{
 const target=$('period-results'),a=$('period-a').value,b=$('period-b').value,l=$('period-limit').valueAsNumber;
 if(!a||!b||a===b){target.textContent='اختر تحليلين مختلفين من الأرشيف.';return;}
 if(!Number.isFinite(l)||l<0||l>100){target.textContent='حد الإتقان من صفر إلى ١٠٠.';return;}
 try{
  await flushArchive();
  const pair=await Promise.all([a,b].map(loadArchive));
  const rows=pair.map(({entry,snapshot})=>{
   const r=(snapshot.analysis.second||snapshot.analysis.first).rows,d=descriptive(r.map(x=>x.score));
   return [entry.period||'—',entry.title,n(r.length),pc(d.average),pc(d.median),r.length?pc(r.filter(x=>x.score>=l).length/r.length*100):'—'];
  });
  target.replaceChildren(tableFor(['الفترة','التحليل','النتائج','المتوسط','الوسيط','الإتقان'],rows));
 }catch{target.textContent='تعذّر فتح أحد التحليلين. أعد اختيار التحليلات من الأرشيف.';}
});
window.addEventListener('beforeprint',preparePrint);
$('pdf').addEventListener('click',()=>{document.body.classList.remove('item-printing');preparePrint();window.print();});
installWorkspaceNavigation();
render();
void paintArchive();
const syncStatus=$('sync-status'),homeStatus=$('home-sync-status');
new MutationObserver(()=>{homeStatus.textContent=syncStatus.textContent;}).observe(syncStatus,{childList:true,characterData:true,subtree:true});

setDomainArchiveNotifier(()=>archiveSync.changed());
installStatLab();
installAssessmentLanding($('assessment'));
installIRT($('irt'));
installPsychology($('psychology'));
installEconomics($('economics'));
