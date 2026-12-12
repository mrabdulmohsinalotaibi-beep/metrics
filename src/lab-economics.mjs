import {normalize,parseNumber} from './core.mjs';
import {el,table,fmt,downloadRows,wireImport,wireArchive,lineChart,barChart} from './domain-lab-ui.mjs';
import {simulateDID,simulateOLS} from './lab-economics-models.mjs';
import {econModelFields,econModelReport,econModelPanels,econModelCsv,wireEconModels} from './lab-economics-models-ui.mjs';

const requireValid=(v,m)=>{if(!v)throw Error(m);};
const pct=v=>v==null?'—':fmt(v)+'٪';
const gap=null;
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;

// Month keys (year * 12 + zero-based month) avoid timezone and leap-day drift.
export function parseMonth(value){
 if(value instanceof Date){const y=value.getUTCFullYear();return Number.isFinite(y)&&y>=1900&&y<=9999?y*12+value.getUTCMonth():gap;}
 if(typeof value!=='string')return gap;
 const m=normalize(value).match(/^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?$/);
 if(!m)return gap;
 const y=Number(m[1]),mo=Number(m[2]),d=m[3]===undefined?1:Number(m[3]);
 if(y<1900||y>9999||mo<1||mo>12||d<1||d>new Date(Date.UTC(y,mo,0)).getUTCDate())return gap;
 return y*12+mo-1;
}
export const monthLabel=k=>`${Math.floor(k/12)}-${String(k%12+1).padStart(2,'0')}`;
const rate=(current,base)=>base!==undefined&&base>0?(current/base-1)*100:gap;
export function summarizeMonths(rows,{month=0,value=1}={}){
 requireValid(month!==value,'اختر عمودًا للشهر وآخر للقيمة.');
 const m=new Map();let excluded=0;
 for(const r of rows){const k=parseMonth(r[month]);const p=parseNumber(r[value]);
  if(k===gap||!p||p.pct||Math.abs(p.value)>1e12){excluded++;continue;}
  if(m.has(k))throw Error('الشهر '+monthLabel(k)+' مكرر؛ اجمع قيمه أولًا حسب طبيعة المؤشر.');
  m.set(k,p.value);
 }
 requireValid(m.size>=2,'أدخل شهرين صالحين على الأقل بصيغة YYYY-MM وقيم رقمية.');
 const ordered=[...m].sort((a,b)=>a[0]-b[0]);
 const points=ordered.map(([k,y])=>({k,y,mom:rate(y,m.get(k-1)),yoy:rate(y,m.get(k-12))}));
 const first=points[0],last=points.at(-1),missing=last.k-first.k+1-points.length;
 const changes=points.filter((r,i)=>i>0&&points[i-1].k===r.k-1).map(r=>r.y-m.get(r.k-1));
 return {points,excluded,missing,first,last,overall:rate(last.y,first.y),meanChange:changes.length?mean(changes):gap,average:mean(points.map(r=>r.y))};
}

export function simulateEconomics({n=36,seed=1488,base=1200,drift=22,season=110,noise=26}={}){
 requireValid(Number.isInteger(n)&&n>=12&&n<=600,'حجم السلسلة من ١٢ إلى ٦٠٠ شهر.');
 requireValid(Number.isInteger(seed)&&seed>=0&&seed<=4294967295,'البذرة عدد صحيح من ٠ إلى ٤٢٩٤٩٦٧٢٩٥.');
 requireValid([base,drift,season,noise].every(x=>Number.isFinite(x)&&Math.abs(x)<=1e8)&&season>=0&&noise>=0,'راجع القيم المدخلة للتوليد.');
 let x=seed>>>0;const rng=()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return (x+.5)/4294967296;};
 const start=2000*12;
 return {headers:['الشهر','قيمة المؤشر'],rows:Array.from({length:n},(_,i)=>[monthLabel(start+i),Math.round(100*(base+i*drift+season*Math.sin(2*Math.PI*i/12)+noise*(rng()*2-1)))/100])};
}

export const forecastLabels={naive:'آخر قيمة',drift:'اتجاه خطي من أول وآخر قيمة',seasonal:'قيمة الشهر نفسه من السنة الماضية',arima110:'ARIMA(1,1,0) بثابت'};
const baseline=(train,h,key)=>{
 const last=train.at(-1),step=(last-train[0])/(train.length-1);
 return Array.from({length:h},(_,i)=>key==='seasonal'?train[train.length-12+i%12]:key==='drift'?last+step*(i+1):last);
};

// Conditional least squares on first differences: Δy[t] = c + φ Δy[t-1] + e[t].
// This is a fixed, non-seasonal order, not Auto-ARIMA or maximum-likelihood fitting.
export function fitARIMA110(train){
 if(train.length<18)return {error:'يحتاج ARIMA إلى ١٨ شهرًا على الأقل قبل فترة الاختبار.'};
 if(!train.every(Number.isFinite))return {error:'القيم غير صالحة لتقدير نموذج ARIMA.'};
 const d=train.slice(1).map((v,i)=>v-train[i]),x=d.slice(0,-1),y=d.slice(1),mx=mean(x),my=mean(y);
 const xx=x.reduce((s,v)=>s+(v-mx)**2,0), yy=y.reduce((s,v)=>s+(v-my)**2,0);
 const scale=Math.max(1,Math.abs(mx),Math.abs(my));
 if(!(xx>1e-24*x.length*scale**2&&yy>1e-24*y.length*scale**2))return {error:'الفروق الشهرية ثابتة أو شبه ثابتة؛ استُبعد ARIMA.'};
 const xy=x.reduce((s,v,i)=>s+(v-mx)*(y[i]-my),0),phi=xy/xx,c=my-phi*mx;
 if(!Number.isFinite(phi)||Math.abs(phi)>=.98)return {error:'تقدير معامل الفروق في ARIMA غير مستقر أو قريب من جذر الوحدة.'};
 const sse=x.reduce((s,v,i)=>s+((y[i]-my)-phi*(v-mx))**2,0);
 if(!(sse>Math.max(1e-24*y.length*scale**2,1e-12*yy)))return {error:'الفروق تتبع علاقة شبه تامة؛ استُبعد ARIMA لتفادي نموذج غير قابل للتقييم عمليًا.'};
 return {phi,c,longRun:c/(1-phi),lastDifference:d.at(-1),lastLevel:train.at(-1),residualSd:Math.sqrt(sse/(y.length-2))};
}
export function forecastARIMA110(fit,h){
 if(fit.error)throw Error(fit.error);
 const {phi,c}=fit;let {lastDifference,lastLevel}=fit;
 return Array.from({length:h},()=>{lastDifference=c+phi*lastDifference;lastLevel+=lastDifference;return lastLevel;});
}

export function forecastMonthly(series,{horizon=6,holdout=6}={}){
 requireValid(!series.missing,'التنبؤ يحتاج شهورًا متتالية بلا فجوات؛ لا تُعوّض الأشهر الناقصة تلقائيًا.');
 requireValid(Number.isInteger(horizon)&&horizon>=1&&horizon<=12,'أفق التنبؤ من شهر واحد إلى ١٢ شهرًا.');
 requireValid(Number.isInteger(holdout)&&holdout>=1&&holdout<=12,'فترة الاختبار من شهر واحد إلى ١٢ شهرًا.');
 const points=series.points,ys=points.map(p=>p.y),train=ys.slice(0,-holdout),test=ys.slice(-holdout);
 requireValid(train.length>=6,'أبقِ ٦ شهور على الأقل للتدريب قبل فترة الاختبار.');
 requireValid(series.last.k+horizon<10000*12,'أفق التنبؤ يتجاوز نطاق التاريخ المدعوم.');
 const methods=train.length>=12?['naive','drift','seasonal']:['naive','drift'];
 const arimaFit=fitARIMA110(train);if(!arimaFit.error)methods.push('arima110');
 const comparisons=methods.map(key=>{const predictions=key==='arima110'?forecastARIMA110(arimaFit,holdout):baseline(train,holdout,key),diff=test.map((y,i)=>predictions[i]-y);
  return {key,predictions,mae:mean(diff.map(Math.abs)),rmse:Math.sqrt(mean(diff.map(x=>x*x)))};
 }).sort((a,b)=>a.mae-b.mae||a.rmse-b.rmse||methods.indexOf(a.key)-methods.indexOf(b.key));
 const bestValidation=comparisons[0],refit=bestValidation.key==='arima110'?fitARIMA110(ys):null;
 const best=refit?.error?comparisons[1]:bestValidation;
 const future=(best.key==='arima110'?forecastARIMA110(refit,horizon):baseline(ys,horizon,best.key)).map((y,i)=>({k:series.last.k+i+1,y}));
 return {comparisons,best,bestValidation,future,holdout,arimaFit,arimaRefit:refit,start:points.at(-holdout).k,validation:points.slice(-holdout).map((p,i)=>({...p,prediction:best.predictions[i]}))};
}

const markup=`
 <header class="section-head no-print"><div><a href="#home">الرئيسية</a><h2 id="econ-heading">الاقتصاد والمؤشرات</h2><p>تابع النمو وتنبأ بالمؤشرات، أو حلّل ارتباط المتغيرات وقيّم تغير النتائج بعد تطبيق سياسة.</p></div></header>
 <div class="lab-inputs no-print">
  <form class="panel" id="econ-generate" aria-label="توليد مؤشر اقتصادي افتراضي">
   <h3>١. ولّد بيانات افتراضية</h3><p class="fine">مثال تدريبي فيه اتجاه وموسمية. لا يمثّل بيانات اقتصادية حقيقية.</p>
   <div class="lab-fields">
    <label>عدد الشهور<input id="econ-n" type="number" required min="12" max="600" step="1" value="36"></label>
    <label>البذرة العشوائية<input id="econ-seed" type="number" required min="0" max="4294967295" step="1" value="1488"></label>
    <label>قيمة البداية<input id="econ-base" type="number" required min="-100000000" max="100000000" step="any" value="1200"></label>
    <label>التغير الشهري المتوقع<input id="econ-drift" type="number" required min="-100000000" max="100000000" step="any" value="22"></label>
    <label>سعة الموسمية السنوية<input id="econ-season" type="number" required min="0" max="100000000" step="any" value="110"></label>
    <label>سعة التذبذب العشوائي<input id="econ-noise" type="number" required min="0" max="100000000" step="any" value="26"></label>
   </div><button type="submit" class="button dark">ولّد مؤشرًا شهريًا</button>
  </form>
  <article class="panel"><h3>أو ارفع بياناتك</h3><p class="fine">ملف XLSX أو CSV أو TSV. للسلسلة الزمنية: صف لكل شهر بصيغة YYYY-MM. للانحدار: صف لكل مشاهدة. ولتقييم السياسة: صف لكل وحدة وفترة.</p>
    <label>ملف البيانات الاقتصادية<input type="file" id="econ-file" accept=".xlsx,.csv,.tsv"></label>
    <label id="econ-sheet-wrap" hidden>ورقة العمل<select id="econ-sheet"></select></label>
    <p class="fine">التحليل يتم على جهازك. عند الحفظ، يُضاف ملخّص التقرير إلى أرشيف الاقتصاد فقط.</p>
    <div class="lab-actions"><button class="button light" type="button" id="econ-ols-demo">ولّد بيانات الانحدار</button><button class="button light" type="button" id="econ-did-demo">ولّد بيانات تقييم سياسة</button></div>
  </article>
 </div>
 <p class="notice no-print" id="econ-status" role="status" aria-live="polite"></p>
 <section class="panel no-print" id="econ-analysis" hidden><h3>٢. اختر المؤشر وطريقة التحليل</h3><p id="econ-source"></p>
  <form id="econ-run-form"><div class="lab-fields">
   <label>نوع التحليل<select id="econ-mode"><option value="trend">الاتجاه والنمو الشهري والسنوي</option><option value="forecast">الاتجاه والنمو والتنبؤ</option><option value="ols">الانحدار الخطي المتعدد</option><option value="did">تقييم سياسة: الفرق في الفروق</option></select></label>
   <label id="econ-month-wrap">عمود الشهر<select id="econ-month"></select></label><label id="econ-value-wrap">عمود قيمة المؤشر<select id="econ-value"></select></label>
   <label id="econ-horizon-wrap" hidden>أفق التنبؤ بالأشهر<input type="number" min="1" max="12" step="1" value="6" id="econ-horizon"></label>
   <label id="econ-holdout-wrap" hidden>عدد أشهر اختبار الدقة<input type="number" min="1" max="12" step="1" value="6" id="econ-holdout"></label>
  </div>${econModelFields}<div class="lab-actions"><button class="button dark" type="submit">حلّل المؤشر</button><button class="button light" type="button" id="econ-raw">نزّل البيانات الخام CSV</button></div></form>
 </section>
 <section class="panel" id="econ-result" hidden aria-labelledby="econ-result-title">
   <h3 id="econ-result-title" tabindex="-1"></h3><p id="econ-report-source"></p><p id="econ-interpretation"></p><div id="econ-metrics"></div><div id="econ-figures"></div><div id="econ-summary-table"></div><div id="econ-forecast-result"></div>
   <div class="lab-actions no-print"><button class="button light" id="econ-csv" type="button">نزّل التقرير CSV</button><button class="button light" id="econ-print" type="button">طباعة / PDF</button></div>
 </section>
 <section class="panel no-print"><h3>أرشيف الاقتصاد</h3><label>اسم التقرير<input data-lab-archive-title maxlength="100" type="text" placeholder="مثال: اتجاه وتوقع المبيعات"></label><div class="lab-actions"><button class="button light" data-lab-archive-save type="button">احفظ التقرير</button></div><div data-lab-archive-list></div></section>
`;

const nullable=v=>v??'';
function makeReport(series,future,source,synthetic){
 const {points,first,last,overall,meanChange,average,missing,excluded}=series;
 let insight='الفترة من '+monthLabel(first.k)+' إلى '+monthLabel(last.k)+'. '; 
 if(overall!=null) insight+=(overall===0?'القيمة الأخيرة تساوي الأولى. ':'تغيرت القيمة الأخيرة عن الأولى بنسبة '+pct(overall)+'. ');
 else insight+='لا تُحسب نسبة التغير الإجمالية لأن قيمة البداية ليست موجبة. ';
 if(missing)insight+='يوجد '+fmt(missing)+' شهرًا غير متوفر؛ الرسم يعرض القيم المرصودة فقط ولا يعوّض الناقص. ';
 if(future){
  const f=future.bestValidation??future.best;
  insight+='الأقل خطأً في فترة الاختبار المحددة: '+forecastLabels[f.key]+'، بمتوسط خطأ مطلق '+fmt(f.mae)+' من وحدة المؤشر. ';
  if(future.arimaRefit?.error)insight+='تعذّرت إعادة ملاءمة هذا النموذج على كامل السلسلة؛ استُخدمت الطريقة التالية في الترتيب للتنبؤ. ';
  insight+='التوقعات نقطية، بلا فواصل تنبؤ، ولا تقيس أثر سياسة. ';
 }
 if(synthetic)insight+='هذه بيانات افتراضية للتدريب، ولا تُستخدم لاتخاذ قرار فعلي.';
 return {title:future?'تقرير اتجاه المؤشر والتنبؤ الشهري':'تقرير اتجاه المؤشر والنمو',source,synthetic,insight,n:points.length,missing,
  metrics:[['عدد الأشهر الصالحة',points.length],['صفوف غير صالحة استُبعدت',excluded],['الأشهر المفقودة داخل الفترة',missing],['متوسط قيمة المؤشر',average],['متوسط الفروق بين الأشهر المتتالية',meanChange],['التغير من أول شهر إلى آخر شهر',pct(overall)]],
  summary:points.slice(-120).map(p=>[monthLabel(p.k),p.y,p.mom,p.yoy]),forecast:future?{best:forecastLabels[future.best.key],start:monthLabel(future.start),holdout:future.holdout,comparison:future.comparisons.map(r=>[forecastLabels[r.key],r.mae,r.rmse]),future:future.future.map(r=>[monthLabel(r.k),r.y]),validation:future.validation.map(r=>[monthLabel(r.k),r.y,r.prediction]),
   arimaDetail:future.arimaFit.error||('ARIMA(1,1,0) غير موسمي؛ يتنبأ بفرق الشهر من فرق الشهر السابق وثابت، بتقدير المربعات الصغرى الشرطي. معامل الفروق في التدريب: '+fmt(future.arimaFit.phi)+(future.arimaRefit&&!future.arimaRefit.error?'؛ وبعد إعادة الملاءمة: '+fmt(future.arimaRefit.phi):'')+'.')}:null};
}

export function installEconomics(root){
 if(!root)return;
 root.insertAdjacentHTML('afterbegin',markup);
 const $=name=>root.querySelector('#econ-'+name);
 let state=null,result=null;
 const status=m=>$('status').textContent=m;
 const clear=()=>{result=null;$('result').hidden=true;};
 const simSource='بيانات افتراضية مولّدة على هذا الجهاز';
 const models=wireEconModels(root,()=>state,clear);
 function modeChanged(){const mode=$('mode').value,isSeries=mode==='trend'||mode==='forecast';
  $('month-wrap').hidden=$('value-wrap').hidden=!isSeries;
  $('horizon-wrap').hidden=$('holdout-wrap').hidden=mode!=='forecast';
  $('ols-wrap').hidden=mode!=='ols';$('did-wrap').hidden=mode!=='did';clear();
 }
 function render(report){
  result=report;$('result-title').textContent=report.title;$('report-source').textContent=report.source;
  $('interpretation').textContent=report.insight;
  $('metrics').replaceChildren(table(['المؤشر','القيمة'],report.metrics));
  if(report.kind==='ols'||report.kind==='did'){
   const model=econModelPanels(report);$('figures').replaceChildren(model.chart);$('summary-table').replaceChildren(model.model);
   $('forecast-result').replaceChildren(...model.extra);$('result').hidden=false;return;
  }
  const a=report.summary,chartRows=a.slice(-48);
  const observedGraph=report.missing?barChart:lineChart;
  $('figures').replaceChildren(observedGraph(chartRows.map(x=>x.slice(0,2)),'قيمة المؤشر: آخر '+fmt(chartRows.length)+' شهرًا مرصودًا'));
  const growth=a.filter(x=>x[2]!=null).slice(-12);
  if(growth.length)$('figures').append(barChart(growth.map(x=>[x[0],x[2]]),'التغير الشهري (٪): آخر '+fmt(growth.length)+' قيمة صالحة'));
  $('summary-table').replaceChildren(el('h4','آخر '+fmt(Math.min(a.length,24))+' شهرًا مرصودًا'),table(['الشهر','قيمة المؤشر','التغير الشهري (٪)','التغير السنوي (٪)'],a.slice(-24)));
  const f=report.forecast;
  $('forecast-result').replaceChildren();
  if(f)$('forecast-result').append(el('h4','اختبار الدقة على فترة لاحقة'),el('p','من '+f.start+'، '+fmt(f.holdout)+' أشهر دون تدريب عليها. نقيس الخطأ بوحدة المؤشر.'),table(['الطريقة','متوسط الخطأ المطلق MAE','جذر متوسط مربع الخطأ RMSE'],f.comparison),...(f.arimaDetail?[el('p',f.arimaDetail)]:[]),el('p','نتائج فترة الاختبار للطريقة المستخدمة: '+f.best),table(['شهر الاختبار','القيمة الفعلية','التنبؤ'],f.validation),el('h4','التوقع للأشهر التالية: '+f.best),lineChart(f.future,'تنبؤات نقطية: '+f.best),table(['الشهر','القيمة المتوقعة'],f.future));
  $('result').hidden=false;
 }
 function options(s,headers){s.replaceChildren(...headers.map((h,j)=>{const o=el('option',normalize(h)||'عمود '+fmt(j+1));o.value=String(j);return o;}));}
 function use({headers,rows,label},synthetic=false,design=null){
  if(headers.length<2)throw Error('يحتاج الملف عمودين على الأقل.');
  state={headers,rows,synthetic,design,source:synthetic?simSource:'بيانات مستوردة محليًا'+(label?' من '+String(label).slice(0,70):'')};
  options($('month'),headers);options($('value'),headers);
  const month=headers.findIndex(h=>/(شهر|تاريخ|الفترة|month|date|period)/i.test(normalize(h))),selected=Math.max(month,0);
  $('month').value=String(selected);$('value').value=String(selected===0?1:0);
  if(design)$('mode').value=design;
  models.configure(state);modeChanged();$('source').textContent=state.source+'؛ '+fmt(rows.length)+' صف.';$('analysis').hidden=false;
 }
 const resetImport=wireImport({file:$('file'),sheet:$('sheet'),sheetWrap:$('sheet-wrap'),status,use});
 wireArchive({root,section:'economics',current:()=>result,restore:r=>{resetImport();state=null;$('analysis').hidden=true;render(r);status('فُتح التقرير من الأرشيف.');},status});
 const number=id=>{const v=$(id).value.trim();return v?Number(v):NaN;};
 $('generate').addEventListener('submit',e=>{e.preventDefault();try{const data=simulateEconomics({n:number('n'),seed:number('seed'),base:number('base'),drift:number('drift'),season:number('season'),noise:number('noise')});resetImport();use(data,true,$('mode').value==='forecast'?'forecast':'trend');status('تولدت البيانات الافتراضية. اختر التحليل.');}catch(err){status(err.message);}});
 for(const [mode,generator] of [['ols',simulateOLS],['did',simulateDID]])$(mode+'-demo').addEventListener('click',()=>{
  try{const data=generator({seed:number('seed')});resetImport();use(data,true,mode);status('تولدت بيانات التدريب الافتراضية. اضغط «حلّل المؤشر».');}catch(err){status(err.message);}
 });
 $('mode').addEventListener('change',modeChanged);
 for(const id of ['month','value','horizon','holdout'])$(id).addEventListener('change',clear);
 $('run-form').addEventListener('submit',e=>{e.preventDefault();clear();if(!state)return;
  try{const mode=$('mode').value;
   if(mode==='ols'||mode==='did')render(econModelReport(root,state,mode));
   else{const monthly=summarizeMonths(state.rows,{month:number('month'),value:number('value')});
    const future=mode==='forecast'?forecastMonthly(monthly,{horizon:number('horizon'),holdout:number('holdout')}):null;
    render(makeReport(monthly,future,state.source,state.synthetic));}
   status('تم تحليل المؤشر.');$('result-title').focus({preventScroll:true});
  }catch(e){status(e.message);}
 });
 $('raw').addEventListener('click',()=>state&&downloadRows(state.synthetic?'athat-simulated-economics.csv':'athat-selected-economics.csv',[state.headers,...state.rows]));
 $('csv').addEventListener('click',()=>{if(!result)return;const r=result,f=r.forecast;
  const body=r.kind==='ols'||r.kind==='did'?econModelCsv(r):[[],['الشهر','قيمة المؤشر','التغير الشهري (٪)','التغير السنوي (٪)'],...r.summary.map(a=>a.map(nullable)),...(f?[[],['مدة الاختبار',f.holdout],['بداية الاختبار',f.start],['طريقة التنبؤ',f.best],...(f.arimaDetail?[['طريقة ARIMA',f.arimaDetail]]:[]),['الطريقة','MAE','RMSE'],...f.comparison,[],['شهر الاختبار','القيمة الفعلية','التنبؤ'],...f.validation,[],['الشهر','القيمة المتوقعة'],...f.future]:[])];
  downloadRows('athat-economics-report.csv',[[r.title],[r.source],[r.insight],[],...r.metrics,...body]);
 });
 $('print').addEventListener('click',()=>{if(result)window.print();});
}
