import {el,table,fmt,downloadRows,wireImport,wireArchive,lineChart} from './domain-lab-ui.mjs';
import {binaryMatrix,irtLimits,fitIRT,mhDif,irtDemo,irtAbilities} from './irt-core.mjs';
import {normalize} from './core.mjs';
const setOptions=(s,items,blank)=>{const x=blank?[['',blank],...items]:items;s.replaceChildren(...x.map(([v,t])=>{const o=el('option',t);o.value=v;return o}));};
const cleanLabel=label=>normalize(label).replace(/[أإآ]/g,'ا').toLowerCase().trim();
const groupLabel=label=>/^(?:المجموعة|مجموعة|group|المجموعة المقارنة|المجموعة المرجعية)$/.test(cleanLabel(label));
const metadataLabel=label=>groupLabel(label)||/^(?:(?:رقم|رمز|اسم|معرف|هوية) (?:الطالب|الطالبة|المشارك|المستجيب|السجل)|(?:student|participant|respondent|record) [ _-]?(?:id|name|number)|id|name|الجنس|النوع|gender|sex|الصف|الفصل|المدرسة|المرحلة|grade|class|school|section|الدرجة الكلية|المجموع الكلي|total|total score)$/.test(cleanLabel(label).replace(/[_-]/g,' '));
const synthetic=(d,j)=>d.rows.slice(0,80).filter(r=>['0','1'].includes(normalize(r[j]))).length>=Math.min(d.rows.length,80)*.75;
export function installIRT(root){
 root.classList.add('domain-work');
 root.innerHTML=`<h2>معمل راش ونظرية الاستجابة للمفردة</h2><p>عاير فقرات اختبار ثنائية التصحيح، وقارن أداء الفقرة بين مجموعتين عند مستوى تحصيل قريب. التحليل يجري على هذا الجهاز؛ ولا تُحفظ تقديرات القدرات الفردية في الأرشيف.</p>
 <section class="panel no-print"><h3>١. اختر بيانات الاستجابة</h3><p>صف لكل مشارك، عمود لكل فقرة. استخدم ١ للصحيح و٠ للخاطئ، واترك المفقود فارغًا. أزل أعمدة الأسماء والهوية قبل الاستيراد. التقارير تحفظ المؤشرات الإجمالية فقط، مع عناوين الفقرات. لا تستبعد الصفوف المتطابقة لمجرد تشابه الإجابات؛ قد تخص مشاركين مختلفين.</p>
 <div class="lab-fields"><label>ملف CSV أو Excel<input type="file" data-irt-file accept=".csv,.tsv,.xlsx"></label><label data-irt-sheet-wrap hidden>ورقة العمل<select data-irt-sheet></select></label></div>
 <button type="button" class="button light" data-irt-demo>جرّب كشفًا وهميًا</button> <button type="button" class="button light" data-irt-template>تنزيل مثال CSV</button>
 <p data-irt-source>لا يوجد كشف محدّد.</p></section>
 <section class="panel no-print"><h3>٢. حدّد الفقرات والنموذج</h3><div class="lab-fields"><label>التحليل<select data-irt-model><option value="rasch">راش (1PL، تمييز ثابت = ١)</option><option value="2pl">IRT ثنائي المعلمة (2PL)</option><option value="dif">الأداء التفاضلي (DIF)</option></select></label></div>
 <details open><summary>أعمدة الفقرات المختارة</summary><div class="lab-fields" data-irt-cols></div></details>
 <div data-irt-groups hidden class="lab-fields"><label>عمود المجموعة<select data-irt-group></select></label><label>المجموعة المرجعية<select data-irt-reference></select></label><label>مجموعة المقارنة<select data-irt-focal></select></label></div>
 <p>حدود المختبر: ٢٥٠٠ مشارك و٤٠ فقرة. راش: ٨٠ استجابة كاملة فأكثر، و2PL: ٢٠٠ فأكثر. DIF: ٣٠ في كل مجموعة على الأقل. هذه حدود تشغيلية، وليست ضمانًا لصلاحية التقدير.</p>
 <button type="button" class="button dark" data-irt-run>حلّل الفقرات</button> <button type="button" class="button light" data-irt-export disabled>تصدير المؤشرات CSV</button> <button type="button" class="button light" data-irt-print disabled>طباعة / PDF</button>
 <p role="status" data-irt-status></p></section>
 <section class="panel" data-irt-results hidden></section>
 <section class="panel no-print"><h3>أرشيف التقارير</h3><div class="lab-fields"><label>عنوان التقرير<input data-lab-archive-title maxlength="100" placeholder="عنوان لا يحتوي على بيانات طالب"></label>
 <button type="button" class="button dark" data-lab-archive-save>احفظ التقرير الإجمالي</button></div><div data-lab-archive-list></div></section>`;
 const q=x=>root.querySelector('[data-irt-'+x+']'),status=t=>q('status').textContent=t;
 let data=null,result=null,request=0,abilityMatrix=null;
 const clear=()=>{request++;result=null;abilityMatrix=null;q('results').hidden=true;q('results').replaceChildren();q('export').disabled=q('print').disabled=true;q('run').disabled=false;};
 const model=()=>q('model').value;
 function groups(){
  const col=q('group').value;
  const frequency=new Map();
  if(col!=='')for(const r of data?.rows||[]){const v=normalize(r[Number(col)]);if(v)frequency.set(v,(frequency.get(v)||0)+1);}
  const values=frequency.size<=20?[...frequency]:[];
  setOptions(q('reference'),values.map(([v,c])=>[v,v+' ('+fmt(c)+')']),'اختر المرجعية');
  setOptions(q('focal'),values.map(([v,c])=>[v,v+' ('+fmt(c)+')']),'اختر المقارنة');
  if(values.length===2){q('reference').value=values[0][0];q('focal').value=values[1][0];}
  if(frequency.size>20)status('العمود يحتوي قيمًا كثيرة. اختر عمود مجموعات، لا عمود أسماء أو معرّفات.');
 }
 const updateGroup=()=>{
  const g=q('group').value;
  for(const c of q('cols').querySelectorAll('input')){
   c.disabled=g!==''&&c.value===g;
   if(c.disabled)c.checked=false;
  }
 };
 function use(d){
  clear();data=d;q('source').textContent=d.label+' · '+fmt(d.rows.length)+' صف.';
  const candidates=d.headers.map((label,j)=>[j,label]),binary=candidates.filter(([j,label])=>!metadataLabel(label)&&synthetic(d,j));
  const preferred=new Set(binary.slice(0,irtLimits.items).map(([j])=>j));
  if(binary.length>irtLimits.items)q('source').textContent+=' · ظهر أكثر من ٤٠ عمودًا ثنائيًا؛ اختير أول ٤٠ فقط. راجع اختيارك قبل التحليل.';
  q('cols').replaceChildren(...candidates.map(([j,label])=>{const l=el('label'),i=el('input');i.type='checkbox';i.value=j;i.checked=preferred.has(j);i.addEventListener('change',clear);l.append(i,document.createTextNode(' '+label));return l;}));
  setOptions(q('group'),candidates,'اختر عمودًا');
  const named=candidates.find(([,label])=>groupLabel(label));
  if(named)q('group').value=named[0];
  groups();updateGroup();
 }
 const invalidate=wireImport({file:q('file'),sheet:q('sheet'),sheetWrap:q('sheet-wrap'),status,use});
 q('demo').onclick=()=>{invalidate();use(irtDemo());status('تم تحميل المثال الوهمي. جرّب راش، أو اختر DIF لمراجعة الفقرة الخامسة.');};
 q('template').onclick=()=>{const d=irtDemo();downloadRows('athat-metrics-summary.csv',[d.headers,...d.rows]);};
 q('model').onchange=()=>{clear();q('groups').hidden=model()!=='dif';updateGroup();status('');};
 q('group').onchange=()=>{clear();status('');groups();updateGroup();};q('reference').onchange=q('focal').onchange=clear;
 const displayP=p=>p!=null&&p<.001?'< '+fmt(.001):p;
 function asRows(r){
  if(r.model==='dif')return {headers:['الفقرة','OR المرجعية ÷ المقارنة','ΔMH','χ²','p قبل الضبط','p هولم','المشاركون المشتركون','الطبقات','الحالة'],rows:r.items.map(x=>[x.label,x.or,x.delta,x.chi2,displayP(x.p),displayP(x.adjusted),x.overlap,x.strata,x.status])};
  return {headers:['الفقرة','الصحيحة','التمييز a','الصعوبة b','الحالة'],rows:r.items.map(x=>[x.label,x.correct,x.a,x.b,x.status])};
 }
 function render(r){
  result=r;const out=q('results'), rows=asRows(r);out.hidden=false;q('export').disabled=q('print').disabled=false;
  const statusText='استجابات مكتملة مستخدمة: '+fmt(r.n)+' من '+fmt(r.total)+' · مستبعدة لنقص فقرة: '+fmt(r.missing)+' · مستبعدة لرموز غير ثنائية: '+fmt(r.invalid)+'.';
  out.replaceChildren(el('h3',r.title),el('p',statusText));
  if(r.model==='dif'){
   out.append(el('p','المرجعية: '+fmt(r.nr)+' · المقارنة: '+fmt(r.nf)+' · خارج المجموعتين أو دون مجموعة: '+fmt(r.excluded)+'.'),
    el('p','مانتل–هانزل: المطابقة على مجموع بقية الفقرات، لا الفقرة قيد الاختبار. OR أكبر من ١ يميل لصالح المرجعية؛ لذلك تكون ΔMH سالبة. عُدّلت قيم p المتاحة بطريقة هولم. يُحجب التقدير عند ضعف التداخل. هذه إشارة مراجعة لفرق منتظم محتمل، وليست حكمًا بالتحيز ولا اختبارًا لـ DIF غير المنتظم.'));
  }else{
   out.append(el('p',r.converged?'تقارب التقدير بعد '+fmt(r.iterations)+' دورة · لوغاريتم الإمكان الهامشي: '+fmt(r.loglik):'لم يتقارب الحل؛ حُجبت معلمات الفقرات. جرّب مزيدًا من الاستجابات الصالحة أو راجع نمط الترميز.'),
    el('p','الإمكان الهامشي الأعظمي بخوارزمية EM وشبكة تكامل للقدرة الطبيعية المعيارية؛ a تمييز الفقرة و b صعوبتها على مقياس القدرة. راش هنا بتثبيت التمييز عند ١ (وليس تقديرًا شرطيًا). يُحجب التقدير الحدّي أو النادر. تحقّق مستقلًا من أحادية البعد والاستقلال المحلي والملاءمة؛ التقارب وحده لا يثبت صحة النموذج. لا تُقدّر معلمة التخمين.'));
  }
  out.append(table(rows.headers,rows.rows));
  const points=r.items.filter(x=>Number.isFinite(r.model==='dif'?x.delta:x.b)).map(x=>[x.label,r.model==='dif'?x.delta:x.b]);
  if(points.length)out.append(lineChart(points,r.model==='dif'?'قيمة ΔMH بحسب الفقرة':'صعوبة الفقرات المقدّرة (b)'));
  const estimated=r.model==='dif'?[]:r.items.filter(x=>Number.isFinite(x.a)&&Number.isFinite(x.b));
  if(estimated.length){
   const panel=el('div'),label=el('label','الفقرة لمنحنى الاستجابة '),select=el('select'),chart=el('div');
   label.className='no-print';select.dataset.irtCurve='';label.append(select);panel.append(label,chart);out.append(panel);
   setOptions(select,estimated.map((x,i)=>[i,x.label]));
   const change=()=>{
    const item=estimated[Number(select.value)];
    const points=Array.from({length:25},(_,i)=>{const theta=(i-12)/4;return [fmt(theta),100/(1+Math.exp(-item.a*(theta-item.b)))];});
    chart.replaceChildren(lineChart(points,'منحنى '+item.label+' · احتمال الإجابة الصحيحة (%) مقابل القدرة'));
   };select.onchange=change;change();
  }
  if(r.model!=='dif'&&r.converged&&abilityMatrix&&r.items.every(i=>i.a!=null&&i.b!=null)){
   const box=el('div'),button=el('button','اعرض تقديرات القدرة دون أسماء (EAP)'),save=el('button','نزّل تقديرات القدرة CSV'),preview=el('div');
   box.className='no-print';button.className=save.className='button light';button.type=save.type='button';save.hidden=true;
   const fromFile=Array.isArray(data?.lineNumbers);
   const rowLabel=fromFile?'رقم الصف في الملف':'تسلسل الصف';
   box.append(el('p','تقديرات استكشافية على المقياس المعياري. تظهر دون أسماء أو معرّفات '+(fromFile?'بحسب موضع الصف في الملف الأصلي':'بحسب ترتيب الصف في المثال')+'، ولا تُحفظ أو تتزامن. رقم الصف لا يعني إخفاء الهوية عن من لديه الملف الأصلي. استخدم الانحراف المعياري البعدي لتبيّن عدم اليقين؛ لا تستخدمها لاتخاذ قرارات فردية.'),button,save,preview);
   out.append(box);
   button.onclick=()=>{
    if(!abilityMatrix||result!==r)return;
    const values=irtAbilities(abilityMatrix,r), headers=[rowLabel,'القدرة θ (EAP)','الانحراف المعياري البعدي'];
    const rows=values.map(x=>[x.row,x.theta,x.sd]);
    preview.replaceChildren(el('p','المعاينة لأول '+fmt(Math.min(50,rows.length))+' صفًا؛ التنزيل يشمل جميع الاستجابات المستخدمة.'),table(headers,rows.slice(0,50)));
    save.hidden=false;save.onclick=()=>downloadRows('athat-metrics-summary.csv',[headers,...rows]);
   };
  }
 }
 q('run').onclick=async()=>{
  if(invalidate.pending()){status('اعتمد معاينة الملف الجديد أو تجاهلها قبل التحليل.');return;}
  if(!data){status('استورد كشفًا أو افتح المثال أولًا.');return;}
  clear();const seq=request,chosen=model();q('run').disabled=true;status('جارٍ التحليل محليًا…');
  try{
   const cols=[...q('cols').querySelectorAll('input:checked:not(:disabled)')].map(x=>Number(x.value)),dif=chosen==='dif';
   if(dif&&q('group').value==='')throw Error('حدد عمود المجموعة أولًا.');
   const matrix=binaryMatrix(data,cols,dif?Number(q('group').value):null);
   const r=dif?{model:'dif',...mhDif(matrix,q('reference').value,q('focal').value)}:await fitIRT(matrix,chosen,{yieldControl:async i=>{
    if(seq!==request)throw Error('أُلغي التحليل.');
    status('جارٍ تقدير النموذج · دورة '+fmt(i+1));await new Promise(resolve=>setTimeout(resolve,0));
   }});
   if(seq!==request)return;
   if(dif){let previous=0;const tested=r.items.filter(x=>x.p!=null).sort((a,b)=>a.p-b.p);tested.forEach((x,i)=>x.adjusted=previous=Math.min(1,Math.max(previous,(tested.length-i)*x.p)));}
   abilityMatrix=!dif?matrix:null;
   render({...r,missing:matrix.missing,invalid:matrix.invalid,total:matrix.total,title:dif?'الأداء التفاضلي للفقرات: مانتل–هانزل':chosen==='2pl'?'معايرة الفقرات: النموذج ثنائي المعلمة':'معايرة الفقرات: نموذج راش'});
   status('اكتمل الحساب. راجع حدود التفسير أعلاه.');
  }catch(e){if(seq===request)status(e.message||'تعذّر التحليل.');}
  finally{if(seq===request)q('run').disabled=false;}
 };
 q('print').onclick=()=>{if(result){document.body.classList.remove('item-printing');window.print();}};
 q('export').onclick=()=>{if(result){const {headers,rows}=asRows(result);if(result.model==='dif')rows.forEach((row,i)=>{row[4]=result.items[i].p;row[5]=result.items[i].adjusted;});downloadRows('athat-metrics-summary.csv',[[result.title],['المستخدمة',result.n,'المفقودة',result.missing,'غير الثنائية',result.invalid],headers,...rows]);}};
 wireArchive({root,section:'irt',current:()=>result,restore:r=>{clear();render(r);},status});
}
