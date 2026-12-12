import {factorSurvey} from './psych-factor-core.mjs';
import { normalize, parseNumber } from './core.mjs';
import {el, table, fmt, downloadRows, wireImport, wireArchive, lineChart, barChart} from "./domain-lab-ui.mjs";

const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const sq = (a, m = mean(a)) => a.reduce((s, v) => s + (v-m)**2, 0);
const numbersOnly = v => {
  const parsed = parseNumber(v);
  return parsed && !parsed.pct ? parsed.value : null;
};
function correlation(a,b) {
  const x=mean(a), y=mean(b), sx=sq(a,x), sy=sq(b,y);
  return sx && sy ? Math.min(1,Math.max(-1,a.reduce((s,v,i)=>s+(v-x)*(b[i]-y),0)/Math.sqrt(sx*sy))) : null;
}
export function auditSurveyParticipants(rows,index) {
  if(!Number.isInteger(index)||index<0)throw Error('اختر عمود معرّف مشارك موجودًا.');
  let missing=0,repeatedRows=0;
  const seen=new Set(), repeated=new Set();
  for(const row of rows){
    const id=normalize(row[index]);
    if(!id){missing++;continue;}
    if(seen.has(id)){repeatedRows++;repeated.add(id);}
    else seen.add(id);
  }
  return {missing,repeatedRows,duplicateIds:repeated.size};
}
export function scoreSurvey(rows, {indices, reversed = [], min=1, max=5}) {
  const k=indices.length, rev=new Set(reversed);
  if (!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||max<=min||max-min>100||Math.min(min,max)< -10000||max>10000) throw Error('اختر حدّين صحيحين لنطاق الاستجابة (مثال: ١ إلى ٥).');
  if (k<2||k>60||new Set(indices).size!==k||indices.some(i=>!Number.isInteger(i)||i<0)||[...rev].some(i=>!indices.includes(i))) throw Error('اختر بندين إلى ٦٠ بندًا، وحدد العكسي من البنود المختارة فقط.');
  const complete=[], itemIssues=indices.map(index=>({index,missing:0,invalid:0}));
  let missingCases=0,invalidCases=0;
  for (const row of rows) {
    let hasMissing=false,hasInvalid=false;
    const scored=indices.map((i,position)=>{
      const raw=row[i];
      if (!normalize(raw)){itemIssues[position].missing++;hasMissing=true;return null;}
      const x=numbersOnly(raw);
      if (!Number.isInteger(x)||x<min||x>max){itemIssues[position].invalid++;hasInvalid=true;return null;}
      return rev.has(i)?min+max-x:x;
    });
    if (hasMissing)missingCases++;
    if (hasInvalid)invalidCases++;
    if (!(hasMissing||hasInvalid))complete.push(scored);
  }
  const n=complete.length, totals=complete.map(r=>r.reduce((s,x)=>s+x,0)), averages=totals.map(x=>x/k);
  const totalSq=n>1?sq(totals):0;
  const items=indices.map((index,j)=>{
    const a=complete.map(r=>r[j]);const rest=totals.map((v,i)=>v-a[i]);
    return {...itemIssues[j],reverse:rev.has(index),mean:n?mean(a):null,var:n>1?sq(a)/(n-1):null,
      r:n>=3?correlation(a,rest):null};
  });
  const alpha=n>=3&&totalSq>0?k/(k-1)*(1-items.reduce((s,r)=>s+r.var,0)/(totalSq/(n-1))):null;
  const histogram=Array.from({length:Math.min(max-min+1,10)},(_,i)=>({lower:min+(max-min)*i/Math.min(max-min+1,10),upper:min+(max-min)*(i+1)/Math.min(max-min+1,10),count:0}));
  for(const x of averages)histogram[Math.min(histogram.length-1,Math.floor((x-min)*histogram.length/(max-min)))].count++;
  const sorted=[...averages].sort((a,b)=>a-b);
  const half=Math.floor(n/2), median=n?(n%2?sorted[half]:(sorted[half-1]+sorted[half])/2):null;
  return {n,total:rows.length,excluded:rows.length-n,missingCases,invalidCases,k,items,alpha,histogram,
    mean:n?mean(averages):null,median,sd:n>1?Math.sqrt(sq(averages)/(n-1)):null,totals,averages,complete};
}
export function simulateSurvey({n=150,seed=1488}={}) {
  if(!Number.isInteger(n)||n<10||n>5000||!Number.isInteger(seed)||seed<0||seed>4294967295)throw Error('أدخل عددًا صحيحًا من ١٠ إلى ٥٠٠٠، وبذرة صحيحة من ٠ إلى ٤٢٩٤٩٦٧٢٩٥.');
  let s=seed>>>0;
  const rng=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return (s+.5)/4294967296;};
  const normal=()=>Math.sqrt(-2*Math.log(rng()))*Math.cos(2*Math.PI*rng());
  const ordinal=v=>Math.max(1,Math.min(5,Math.round(3+v)));
  const headers=['معرّف افتراضي','تركيز ١','تركيز ٢','تشتت (عكسي)','مثابرة ١','مثابرة ٢','انسحاب (عكسي)'];
  const rows=Array.from({length:n},(_,i)=>{
    const a=normal(),b=.35*a+Math.sqrt(1-.35**2)*normal();
    const v=(z,load)=>ordinal(z*load+normal()*.65);
    return ['SUR-'+String(i+1).padStart(5,'0'),v(a,1),v(a,.9),6-v(a,.95),v(b,1),v(b,.95),6-v(b,.85)];
  });
  return {headers,rows};
}

export function installPsychology(root) {
  if (!root) return;
  root.innerHTML = `
    <header class="section-head no-print"><div><a href="#home">الرئيسية</a><h2 id="psy-heading">علم النفس والاستبانات</h2><p>احسب درجة بُعد محدد، وافحص اتساق بنوده ووزّع الدرجات. ليس أداة تشخيص.</p></div></header>
    <div class="lab-inputs no-print">
      <form class="panel" id="psy-demo" aria-label="توليد بيانات استبانة">
        <h3>ولّد استجابات افتراضية</h3><p class="fine">استبانة تجريبية ببعدين: التركيز والمثابرة، ولكل بُعد بند عكسي. اختر البنود كلها لتجربة التحليل الاستكشافي بعاملين.</p>
        <div class="lab-fields"><label>حجم العينة<input id="psy-n" type="number" min="10" max="5000" value="150" required></label><label>البذرة العشوائية<input id="psy-seed" type="number" min="0" max="4294967295" value="1488" required></label></div>
        <button class="button dark" type="submit">ولّد الاستجابات</button>
      </form>
      <div class="panel"><h3>أو استورد الاستبانة</h3><p class="fine">صف لكل شخص وعمود لكل بند. استخدم ترميزًا رقميًا مثل ١ إلى ٥. إذا فيه عنوان تقرير قبل أسماء الأعمدة، راجع صف العناوين في المعاينة.</p>
        <label>ملف البيانات<input id="psy-file" type="file" accept=".xlsx,.csv,.tsv"></label><label id="psy-sheet-wrap" hidden>ورقة العمل<select id="psy-sheet"></select></label>
        <p class="fine">المعالجة على جهازك. عند الحفظ في الأرشيف تُحفَظ النتائج الإجمالية فقط، بدون صفوف المشاركين. لا تستبعد الاستجابات المتطابقة لمجرد تشابه الإجابات؛ قد تكون لأشخاص مختلفين.</p>
      </div>
    </div>
    <p id="psy-status" class="notice no-print" role="status" aria-live="polite"></p>
    <form id="psy-config" class="panel no-print" aria-label="اختيار بنود المقياس" hidden>
      <h3>اختر البُعد وبنوده</h3><p id="psy-source"></p>
      <div class="lab-fields"><label>اسم البُعد<input id="psy-title" maxlength="90" placeholder="مثال: التركيز"></label><label>أدنى استجابة<input id="psy-min" type="number" step="1" value="1" required></label><label>أعلى استجابة<input id="psy-max" type="number" step="1" value="5" required></label><label>معرّف المشارك (اختياري)<select id="psy-participant"></select></label></div>
      <p class="fine">اختر البنود وحدد ما يحتاج قلب الترميز (مثل ١ إلى ٥: تتحول ١ إلى ٥). تحديد عمود المعرّف يفحص تكرار المشاركين بدون عرض معرّفاتهم في التقرير.</p>
      <div id="psy-presets" class="lab-actions" hidden><button id="psy-focus" type="button" class="button light">مثال التركيز</button><button id="psy-persist" type="button" class="button light">مثال المثابرة</button><button id="psy-both" type="button" class="button light">استكشاف البُعدين</button></div>
      <div class="lab-table"><table><thead><tr><th scope="col">اسم العمود</th><th scope="col">بند ضمن البُعد</th><th scope="col">بند عكسي</th></tr></thead><tbody id="psy-items"></tbody></table></div>
      <div class="lab-fields">
        <label>طريقة التحليل<select id="psy-method"><option value="score">احتساب الدرجات والثبات</option><option value="efa">التحليل العاملي الاستكشافي EFA</option><option value="cfa">تحليل توكيدي أحادي العامل وأوميغا</option></select></label>
        <label id="psy-factors-wrap" hidden>عدد العوامل المحدد مسبقًا<input id="psy-factors" type="number" min="1" max="6" value="2" required disabled></label>
      </div>
      <p id="psy-method-hint" class="fine">نتائج النموذج العاملي اختيارية، ولا تغيّر ترميز البنود.</p>
      <div class="lab-actions"><button class="button dark" type="submit">حلّل البُعد</button><button id="psy-raw" class="button light" type="button" hidden>نزّل الاستجابات الافتراضية CSV</button></div>
    </form>
    <section class="panel" id="psy-result" hidden aria-labelledby="psy-result-title">
      <div class="lab-actions no-print"><button id="psy-export" type="button" class="button light">نزّل النتائج CSV</button><button id="psy-print" type="button" class="button light">طباعة / PDF</button><button data-lab-archive-save type="button" class="button dark">احفظ التقرير</button></div>
      <p class="print-only">مرصد الذات للقياس والتقويم</p><h3 id="psy-result-title" tabindex="-1"></h3><p id="psy-result-source"></p>
      <p id="psy-interpretation"></p><div id="psy-summary"></div><div id="psy-chart"></div><h4>مراجعة البنود</h4><div id="psy-item-results"></div><div id="psy-model" hidden></div>
    </section>
    <section class="panel no-print" aria-label="أرشيف علم النفس والاستبانات"><h3>أرشيف علم النفس والاستبانات</h3><div data-lab-archive-list></div></section>`;
  const $=id=>root.querySelector('#psy-'+id), status=message=>{$('status').textContent=message;};
  let source=null,result=null, controls=[];
  function clearResult() {result=null;$('result').hidden=true;}
  function applyPreset(key) {
    if(source?.type!=='sim')return;
    const idx=key==='focus'?[1,2,3]:key==='both'?[1,2,3,4,5,6]:[4,5,6], reversed=[3,6].filter(i=>idx.includes(i));
    $('title').value=key==='focus'?'التركيز':key==='both'?'بُعدا التركيز والمثابرة':'المثابرة';$('min').value='1';$('max').value='5';
    controls.forEach((c,i)=>{c.selected.checked=!c.selected.disabled&&idx.includes(i);c.reverse.disabled=!c.selected.checked;c.reverse.checked=c.selected.checked&&reversed.includes(i);});
    if(key==='both'){$('method').value='efa';$('factors').value='2';}else $('method').value='score';
    methodChanged();
  }
  function participantChanged(){
    const id=$('participant').value===''?-1:Number($('participant').value);
    controls.forEach((c,i)=>{
      c.selected.disabled=i===id;
      if(i===id){c.selected.checked=false;c.reverse.checked=false;}
      c.reverse.disabled=!c.selected.checked;
    });
    clearResult();
  }
  function use(data,type) {
    source={...data,type};
    const fragment=document.createDocumentFragment();
    controls=data.headers.map((h,i)=>{
      const tr=el('tr'),label=el('th',h),a=el('td'),b=el('td'),selected=el('input'),reverse=el('input');
      label.scope='row';selected.type=reverse.type='checkbox';selected.setAttribute('aria-label','استخدم البند '+h);reverse.setAttribute('aria-label','اعكس البند '+h);reverse.disabled=true;
      selected.addEventListener('change',()=>{reverse.disabled=!selected.checked;if(!selected.checked)reverse.checked=false;clearResult();});
      reverse.addEventListener('change',clearResult);a.append(selected);b.append(reverse);tr.append(label,a,b);fragment.append(tr);return {selected,reverse};
    });
    const pick=el('option','بدون معرّف / كل صف مشارك مستقل');pick.value='';
    const idSelector=$('participant');idSelector.replaceChildren(pick,...data.headers.map((h,i)=>{const o=el('option',h);o.value=i;return o;}));
    const candidates=data.headers.flatMap((h,i)=>/^(?:معرف المشارك|معرف المشاركة|رمز المشارك|رقم المشارك|معرف افتراضي|participant[ _]id|respondent[ _]id|id)$/i.test(normalize(h))?[i]:[]);
    idSelector.value=candidates.length===1?String(candidates[0]):'';
    participantChanged();
    $('method').value='score';methodChanged();$('items').replaceChildren(fragment); $('title').value=''; $('config').hidden=false; $('raw').hidden=type!=='sim';$('presets').hidden=type!=='sim';clearResult();
    $('source').textContent=(type==='sim'?'بيانات افتراضية':'ملف مستورد')+' · '+fmt(data.rows.length)+' استجابة';
    if(type==='sim')applyPreset('focus');
    status(type==='sim'?'تم توليد الاستجابات واختيار بنود التركيز. تقدر تبدّل إلى المثابرة.':'تمت القراءة. اختر أعمدة البنود ولا تحدد عمود المعرّف.');
  }
  function methodChanged(){
    const mode=$('method').value,factors=$('factors');
    $('factors-wrap').hidden=factors.disabled=mode!=='efa';
    $('method-hint').textContent=mode==='efa'?'نموذج عوامل مشتركة بطريقة الإمكان الأعظم ودوران Varimax المتعامد. اختر عدد العوامل؛ الرسم يساعدك على مراجعته. ليس تحليل المكونات الرئيسية.':mode==='cfa'?'اختبر هل يوافق نموذج عامل واحد محدد من قبل استجابات البنود. تقدير أوميغا مشروط بملاءمة هذا النموذج.':'نتائج النموذج العاملي اختيارية، ولا تغيّر ترميز البنود.';
    clearResult();
  }
  function pDisplay(p){return p===null?null:p<.001?'أقل من ٠٫٠٠١':new Intl.NumberFormat('ar-SA',{maximumFractionDigits:5,numberingSystem:'arab'}).format(p);}
  const modelName=m=>m.mode==='efa'?'التحليل العاملي الاستكشافي (ML + Varimax)':'التحليل العاملي التوكيدي الأحادي (ML)';
  function modelRows(m){
   const rows=[['العوامل',m.k],['البنود',m.p],['الاستجابات المكتملة',m.n],['درجات الحرية',m.df],['جذر متوسط مربعات البواقي المعيارية SRMR',m.srmr]];
   if(m.mode==='cfa')rows.push(['كاي تربيع للنموذج',m.chiSquare],['قيمة p',pDisplay(m.pValue)],['مؤشر RMSEA',m.rmsea],['مؤشر CFI',m.cfi],['أوميغا أحادي البُعد',m.omega]);
   return rows;
  }
  const loadingHeaders=m=>['البند',...Array.from({length:m.k},(_,i)=>'العامل '+fmt(i+1)),'التباين الفريد'];
  const loadingRows=m=>m.loadings.map((row,i)=>[m.names[i],...row,m.unique[i]]);
  function describeModel(m){
   let note=m.mode==='efa'?'التحميلات تصف ارتباط البنود بالعوامل المقدّرة. عوامل Varimax متعامدة بحكم طريقة الدوران. الرسم يعرض القيم الذاتية لمصفوفة الارتباط، مو اختيارًا آليًا لعدد العوامل.':'التحميلات من نموذج مفترض بعامل واحد وبواقي غير مترابطة. مؤشرات المطابقة ليست حكمًا حاسمًا بمفردها.';
   if(m.mode==='efa'&&m.k>1)note+=' لا تفسّر ألفا لجميع البنود كثبات بُعد واحد؛ افحص كل بُعد على حدة.';
   if(m.mode==='cfa'&&m.df===0)note+=' درجات الحرية صفر (نموذج محدد تمامًا)، لذا لا يمكن اختبار مطابقته الكلية أو اعتبار المؤشرات دليلًا على أحادية البُعد.';
   if(m.mode==='cfa'&&m.pValue!==null&&m.pValue<.05)note+=' اختبار المطابقة يشير إلى عدم كفاية نموذج العامل الواحد وفق افتراضاته؛ لم تُعرض أوميغا حتى لا يُفسّر تقديرها على أساس نموذج غير مدعوم.';
   if(m.boundary)note+=' بلغ تباين فريد لبند حدّ التقدير العددي؛ راجع التشابه الزائد بين البنود أو مواصفات النموذج. مؤشرات الاستدلال وأوميغا محجوبتان عند هذا الحد.';
   if(m.lowSample)note+=' العينة محدودة نسبيًا؛ قد لا تكون التحميلات مستقرة.';
   return note+' التقدير يعامل الترميز الرقمي كمتغيرات مستمرة ويستخدم الحالات المكتملة؛ ليس CFA رتبيًا أو تقديرًا متينًا لعدم الطبيعية.';
  }
  function reportRows(r) {
    return [['البنود',r.k],['عدد الاستجابات',r.total],['الاستجابات المكتملة المستخدمة',r.n],['المستبعدة (الإجمالي دون تكرار)',r.excluded],['تتضمن إجابة ناقصة',r.missingCases],['تتضمن إجابة خارج المقياس أو غير رقمية',r.invalidCases],['متوسط درجة الفرد',r.mean],['وسيط درجات الأفراد',r.median],['الانحراف المعياري لدرجات الأفراد',r.sd],['ألفا كرونباخ',r.alpha]];
  }
  const itemHeaders=['البند','الترميز','المتوسط','ارتباط البند ببقية البنود','الناقصة','غير الصالحة'];
  const itemRows=r=>r.items.map(x=>[x.name,x.reverse?'عكسي':'مباشر',x.mean,x.r,x.missing,x.invalid]);
  function render(r) {
    result=r;$('result-title').textContent=r.title;$('result-source').textContent=r.source;$('interpretation').textContent=r.sentence;
    $('summary').replaceChildren(table(['المؤشر','القيمة'],reportRows(r)));
    $('item-results').replaceChildren(table(itemHeaders,itemRows(r)));
    $('chart').replaceChildren();
    if (r.n) $('chart').append(barChart(r.histogram.map(x=>[fmt(x.lower)+'–'+fmt(x.upper),x.count]),'توزيع متوسط درجات الأفراد'));
    $('model').replaceChildren();
    const m=r.factor;
    if(m){
     $('model').append(el('h4',modelName(m)),el('p',m.notes),table(['مؤشر النموذج','القيمة'],modelRows(m)),table(loadingHeaders(m),loadingRows(m)));
     if(m.mode==='efa')$('model').append(lineChart(m.eigenvalues.map((v,i)=>[fmt(i+1),v]),'القيم الذاتية لمصفوفة ارتباط البنود'));
    }else if(r.factorIssue)$('model').append(el('h4','لم يكتمل النموذج العاملي'),el('p',r.factorIssue));
    $('model').hidden=!(m||r.factorIssue);
    $('result').hidden=false;
  }
  wireArchive({root,section:'psychology',current:()=>result,restore:render,status});
  const cancelImport=wireImport({file:$('file'),sheet:$('sheet'),sheetWrap:$('sheet-wrap'),status,use:data=>use(data,'file')});
  $('demo').addEventListener('submit',e=>{
    e.preventDefault();
    try {const data=simulateSurvey({n:Number($('n').value),seed:Number($('seed').value)});cancelImport();use(data,'sim');}
    catch(err){status(err.message);}
  });
  $('focus').addEventListener('click',()=>{applyPreset('focus');status('تم اختيار بنود التركيز الثلاثة.');});
  $('participant').addEventListener('change',participantChanged);
  $('method').addEventListener('change',methodChanged);$('factors').addEventListener('input',clearResult);
  $('both').addEventListener('click',()=>{applyPreset('both');status('تم اختيار بنود البُعدين للاستكشاف.');});
  $('persist').addEventListener('click',()=>{applyPreset('persist');status('تم اختيار بنود المثابرة الثلاثة.');});
  for(const id of ['title','min','max'])$(id).addEventListener('input',clearResult);
  $('config').addEventListener('submit',e=>{
    e.preventDefault();if(cancelImport.pending()){status('اعتمد معاينة الملف الجديد أو تجاهلها قبل التحليل.');return;}
    if(!source)return;
    clearResult();
    try {
      const indices=controls.flatMap((c,i)=>c.selected.checked?[i]:[]),reversed=controls.flatMap((c,i)=>c.reverse.checked?[i]:[]);
      const min=Number($('min').value),max=Number($('max').value);
      const participant=$('participant').value;
      const identities=participant===''?null:auditSurveyParticipants(source.rows,Number(participant));
      if(identities?.duplicateIds)throw Error('أوقفنا التحليل لوجود '+fmt(identities.duplicateIds)+' معرّف مشارك مكرر ('+fmt(identities.repeatedRows)+' صف إضافي). راجع التكرار في المصدر، حتى لا تُحتسب إجابة الشخص مرتين.');
      const {totals,averages,complete,...summary}=scoreSurvey(source.rows,{indices,reversed,min,max});
      summary.items=summary.items.map(x=>({...x,name:source.headers[x.index]}));
      const type=source.type, title=normalize($('title').value)||'البُعد المختار';
      const descriptor=(type==='sim'?'بيانات افتراضية':'ملف مستورد')+' · نطاق الاستجابة من '+fmt(min)+' إلى '+fmt(max);
      const score=summary.n?'درجة كل فرد هي متوسط بنوده المختارة بعد عكس الترميز. متوسط الأفراد '+fmt(summary.mean)+'.':'لم توجد استجابات كاملة ضمن نطاق الترميز. راجع البنود وقيمها قبل تفسير النتائج.';
      const alpha=summary.alpha===null?' لم تُحسب ألفا: تحتاج إلى ثلاث استجابات مكتملة فأكثر وتباين غير صفري في المجموع.':summary.alpha<0?' ألفا سالبة؛ راجع اتجاه البنود وترميزها وتجانس البُعد.':' ألفا كرونباخ = '+fmt(summary.alpha)+'. تقدّر الاتساق الداخلي لهذه العينة، ولا تثبت الصدق أو أحادية البُعد.';
      const neg=summary.items.filter(x=>x.r!=null&&x.r<0).length;
      const sentence=score+alpha+(neg?' يوجد '+fmt(neg)+' بند ارتباطه سالب مع مجموع بقية البنود؛ راجع ترميزه ومضمونه.':'')+
        ' استُبعد الصف إذا فقد إجابة في أي بند مختار أو احتوى على قيمة غير صالحة. وقد يظهر الصف نفسه في عدّاد الناقصة وعدّاد غير الصالحة.'+
        (identities===null?' لم يُحدد معرّف مشارك؛ يفترض التحليل أن كل صف لشخص مستقل.':identities.missing?' تعذّر فحص التكرار في '+fmt(identities.missing)+' صف بلا معرّف؛ لم يُستبعد الصف لهذا السبب وحده.':' لم تظهر معرّفات مشاركين مكررة.')+
        (type==='sim'?' هذه محاكاة وليست نتائج لأفراد حقيقيين.':'');
      const mode=$('method').value;
      let factor=null,factorIssue=null;
      if(mode!=='score')try{
       factor=factorSurvey(complete,{mode,k:Number($('factors').value)});
       factor.names=summary.items.map(x=>x.name);factor.notes=describeModel(factor);
      }catch(err){factorIssue=normalize(err.message);}
      render({...summary,title,source:descriptor,sentence,simulation:type==='sim',factor,factorIssue});
      status(factorIssue?'عُرضت نتائج الدرجات. النموذج العاملي غير متاح لهذه البيانات.':summary.n?'تم تحليل البُعد.':'اكتمل فحص البيانات، ولا توجد درجات صالحة للحساب.');
      $('result-title').focus({preventScroll:true});
    } catch(err){status(err.message);}
  });
  $('raw').addEventListener('click',()=>{if(source?.type==='sim')downloadRows('athat-survey-simulated.csv',[source.headers,...source.rows]);});
  $('export').addEventListener('click',()=>{
    if(!result)return;
    const m=result.factor, extra=m?[[],['النموذج',modelName(m)],['تفسير النموذج',m.notes],...modelRows(m),[],loadingHeaders(m),...loadingRows(m)]:result.factorIssue?[['النموذج غير متاح',result.factorIssue]]:[];
    downloadRows('athat-survey-report.csv',[['البُعد',result.title],['المصدر',result.source],['التفسير',result.sentence],[],['المؤشر','القيمة'],...reportRows(result),[],itemHeaders,...itemRows(result),...extra]);
  });
  $('print').addEventListener('click',()=>{if(result)window.print();});
}
