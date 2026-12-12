import {normalize} from './core.mjs';
import {el,table,fmt,barChart} from './domain-lab-ui.mjs';
import {estimateDID,multipleOLS,didChoices} from './lab-economics-models.mjs';

const pFmt=p=>p==null?'—':p<.001?'أقل من ٠٫٠٠١':fmt(p);
const ciFmt=ci=>ci?ci.map(fmt).join(' إلى '):'—';
const select=(node,choices,selected='')=>{
 node.replaceChildren(...choices.map(([v,text])=>{const o=el('option',text);o.value=String(v);return o;}));node.value=String(selected);
};
const distinct=(xs,used=[])=>xs.find(x=>!used.includes(x))??'';
const col=field=>field.value!==''?Number(field.value):NaN;
const note=synthetic=>synthetic?' بيانات افتراضية للتدريب فقط.':'';

export const econModelFields=`
 <div id="econ-ols-wrap" hidden>
  <h4>أعمدة الانحدار الخطي المتعدد</h4>
  <div class="lab-fields"><label>الناتج المراد تفسيره<select id="econ-ols-y"></select></label></div>
  <fieldset><legend>المتغيرات التفسيرية (اختر من ٢ إلى ١٠)</legend><p class="fine">اختر أعمدة رقمية. حوّل الفئات إلى أعمدة ترميز مناسبة قبل الرفع.</p><div class="lab-fields" id="econ-ols-x"></div></fieldset>
  <label class="checkbox"><input id="econ-ols-confirm" type="checkbox"> المشاهدات مستقلة وأرغب بفواصل ثقة تقريبية؛ لن أستخدم هذا الاستدلال لسلسلة مترابطة أو بيانات مترابطة داخل مجموعات.</label>
 </div>
 <div id="econ-did-wrap" hidden>
  <h4>أعمدة مجموعة السياسة ومجموعة المقارنة</h4>
  <div class="lab-fields">
   <label>معرّف وحدة تطبيق السياسة<select id="econ-did-unit"></select></label>
   <label>الفترة<select id="econ-did-period"></select></label>
   <label>المجموعة<select id="econ-did-group"></select></label>
   <label>النتيجة الرقمية<select id="econ-did-y"></select></label>
   <label>المجموعة التي طُبقت عليها السياسة<select id="econ-did-treated"></select></label>
   <label>أول فترة طُبقت فيها السياسة<select id="econ-did-post"></select></label>
  </div>
  <p class="fine" id="econ-did-help"></p>
  <label class="checkbox"><input id="econ-did-confirm" type="checkbox"> أُقرّ أن الوحدات مستقلة عند مستوى القرار، وأن المجموعة المقارنة لم تُعالج. أظهر الاستدلال التقريبي عند كفاية عدد الوحدات.</label>
  <p class="fine">هذا المسار يحتاج مجموعتين ثابتتين وبداية تطبيق واحدة للجميع. ضع قياسًا واحدًا لكل وحدة وفترة.</p>
 </div>
`;

export function wireEconModels(root,getState,clear){
 const $=s=>root.querySelector('#econ-'+s);
 const selectedPredictors=()=>[...$('ols-x').querySelectorAll('input:checked')].map(x=>Number(x.value));
 function predictors(defaults){
  const data=getState(),y=col($('ols-y'));if(!data)return;
  $('ols-x').replaceChildren(...data.headers.map((h,i)=>{
   if(i===y)return null;
   const label=el('label'),input=el('input');label.className='checkbox';input.type='checkbox';input.value=String(i);input.checked=defaults.includes(i);label.append(input, document.createTextNode(normalize(h)||'عمود '+fmt(i+1)));return label;
  }).filter(Boolean));
 }
 function choices(){
  const data=getState();if(!data)return;
  const t=$('did-treated').value,p=$('did-post').value,cs=didChoices(data.rows,{period:col($('did-period')),group:col($('did-group'))});
  const groupLimit=cs.groups.length===2,periodLimit=cs.periods.length>=2&&cs.periods.length<=120;
  select($('did-treated'),[['','اختر المجموعة'],...(groupLimit?cs.groups.map(g=>[g,g]):[])],groupLimit&&cs.groups.includes(t)?t:'');
  const periods=periodLimit?cs.periods.slice(1):[];
  select($('did-post'),[['','اختر أول فترة بعد التطبيق'],...periods],periods.find(x=>String(x[0])===p)?.[0]??'');
  let msg='';
  if(!groupLimit)msg+='اختر عمودًا يحتوي مجموعتين بالضبط. ';
  if(!periodLimit)msg+='اختر من فترتين إلى ١٢٠ فترة بصيغة واحدة: شهر YYYY-MM، رقم مرتب، أو قبل/بعد. ';
  $('did-help').textContent=msg;
 }
 function configure(data){ 
  const list=data.headers.map((h,i)=>[i,normalize(h)||'عمود '+fmt(i+1)]),idx=list.map(r=>r[0]),used=[];
  const pick=(regex)=>{let n=data.headers.findIndex((h,i)=>!used.includes(i)&&regex.test(normalize(h)));if(n<0)n=distinct(idx,used);used.push(n);return n;};
  const dep=data.headers.findIndex(h=>/(المبيعات|النتيجة|المؤشر|sales|outcome|value)/i.test(normalize(h)));
  select($('ols-y'),list,dep>=0?dep:idx[0]);predictors(data.design==='ols'?idx.slice(1):[]);
  select($('did-unit'),list,pick(/^(?:معرف|رمز|الوحدة|الكيان|المتجر|الفرع|unit|id|store)/i));
  select($('did-period'),list,pick(/(?:الفترة|تاريخ|الشهر|period|month|time|date)/i));
  select($('did-group'),list,pick(/(?:المجموعة|الفئة|group|arm|treat)/i));
  select($('did-y'),list,pick(/(?:النتيجة|القيمة|المبيعات|outcome|value|sales)/i));
  $('did-treated').value='';$('did-post').value='';choices();
  if(data.design==='did'){$('did-treated').value='مجموعة السياسة';$('did-post').value='5';}
  $('ols-confirm').checked=data.design==='ols';$('did-confirm').checked=data.design==='did';
 }
 $('ols-y').addEventListener('change',()=>{predictors(selectedPredictors());clear();});
 for(const id of ['did-period','did-group'])$(id).addEventListener('change',()=>{choices();clear();});
 for(const id of ['ols-x','ols-confirm','did-unit','did-y','did-treated','did-post','did-confirm'])$(id).addEventListener('change',clear);
 return {configure};
}

export function econModelReport(root,state,mode){
 const $=s=>root.querySelector('#econ-'+s);
 if(mode==='ols'){
  const y=col($('ols-y')),predictors=[...$('ols-x').querySelectorAll('input:checked')].map(x=>Number(x.value));
  const r=multipleOLS(state.rows,{y,predictors,infer:$('ols-confirm').checked});
  const labels=['الثابت',...predictors.map(i=>state.headers[i])];
  const rows=r.coeff.map((c,i)=>[labels[i],c.value,c.se,pFmt(c.p),ciFmt(c.ci),c.vif]);
  const display=[...r.coeff.entries()].slice(1).sort((a,b)=>((a[1].p??1)-(b[1].p??1)))[0];
  const [i,b]=display;
  let insight='المتغير التابع: '+state.headers[y]+'. عند ثبات بقية المتغيرات، معامل «'+labels[i]+'» '+fmt(b.value)+' وحدة من الناتج لكل وحدة إضافية منه. لا يثبت النموذج السببية أو دقته على بيانات جديدة.';
  if(r.noInference)insight+=' لم نعرض قيَم p وفواصل الثقة: '+r.noInference;
  else insight+=' فواصل الثقة وقيم p تقريبية؛ الانحرافات المعيارية مصححة لعدم تجانس التباين بطريقة HC3، ولا تصحح الاعتماد بين الصفوف.';
  if(r.coeff.some(c=>c.vif>=5))insight+=' يظهر تضخم تباين ملحوظ في بعض المعاملات؛ راجع ارتباط المتغيرات التفسيرية.';
  if(r.excluded)insight+=' استُبعدت الصفوف غير المكتملة دون تعويض القيم.';
  return {kind:'ols',n:r.n,title:'الانحدار الخطي المتعدد',source:state.source,insight:insight+note(state.synthetic),
   metrics:[['عدد المشاهدات المستخدمة',r.n],['الصفوف المستبعدة',r.excluded],['درجات حرية البواقي',r.df],['معامل التحديد R²',r.r2],['معامل التحديد المعدل',r.adjustedR2],['الانحراف المعياري للبواقي',r.rmse],['مشاهدات بنفوذ مرتفع (رافعة > 2p/n)',r.highLeverage],['مشاهدات للمراجعة (مسافة كوك > 4/n)',r.cook]],
   modelHeaders:['المتغير','المعامل','الخطأ المعياري HC3','قيمة p','فاصل ثقة ٩٥٪','تضخم التباين VIF'],modelRows:rows,
   diagnosticRows:r.residualBins.map((b,i)=>[i+1,b.n,b.fitted,b.residual,b.rmse])};
 }
 const r=estimateDID(state.rows,{unit:col($('did-unit')),period:col($('did-period')),group:col($('did-group')),outcome:col($('did-y')),firstPost:col($('did-post')),treated:$('did-treated').value,infer:$('did-confirm').checked});
 let insight='تغيرت مجموعة «'+r.treated+'» بمقدار '+fmt(r.trChange)+'، ومجموعة «'+r.control+'» بمقدار '+fmt(r.coChange)+'؛ الفرق في التغير '+fmt(r.estimate)+' من وحدة النتيجة.';
 insight+=r.preGap==null?' فترة قبل واحدة لا تسمح بفحص الاتجاهات السابقة.':' تغيّرت الفجوة من أول فترة قبل التطبيق إلى آخرها بمقدار '+fmt(r.preGap)+'. هذا فحص وصفي لا يثبت توازي المسارات.';
 insight+=' لا تفسّره كأثر سببي إلا مع افتراض أن الاتجاهين كانا سيتوازيان دون السياسة، وأن لا أثر استباقيًا أو انتقالًا للأثر أو تغيرًا متزامنًا خاصًا بإحدى المجموعتين.';
 if(r.excludedUnits)insight+=' استُبعدت وحدات ناقصة؛ قد يغيّر ذلك الوحدات التي تنطبق عليها النتيجة.';
 if(r.noInference)insight+=' لم نعرض الاستدلال: '+r.noInference;
 else insight+=' فاصل الثقة تقريبي بطريقة ويلش على تغيّر كل وحدة، ولا يعالج الترابط بين وحدات القرار.';
 return {kind:'did',n:r.n,title:'الفرق في الفروق لتقييم سياسة',source:state.source,insight:insight+note(state.synthetic),firstPost:r.firstPost,
  metrics:[['وحدات مجموعة السياسة',r.nt],['وحدات مجموعة المقارنة',r.nc],['وحدات غير مكتملة استُبعدت',r.excludedUnits],['صفوف ناقصة أو غير صالحة',r.excludedRows],['عدد الفترات قبل التطبيق',r.nPre],['عدد الفترات بعد التطبيق',r.nPost],['الفرق في الفروق',r.estimate],['فاصل ثقة ٩٥٪',ciFmt(r.uncertainty?.ci)],['قيمة p',pFmt(r.uncertainty?.p)]],
  modelHeaders:['المجموعة','متوسط قبل التطبيق','متوسط بعد التطبيق','التغيّر'],
  modelRows:[[r.treated,r.treatedBefore,r.treatedAfter,r.trChange],[r.control,r.controlBefore,r.controlAfter,r.coChange]],
  trendHeaders:['الفترة','التوقيت',r.treated,r.control],trendRows:r.series.map(x=>[x.label,x.phase,x.treated,x.control])};
}

const svg=(tag,attrs)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
function didChart(report){
 const f=el('figure');f.className='domain-chart';
 const trend=report.trendRows,g=svg('svg',{viewBox:'0 0 570 260',role:'img','aria-label':'متوسط النتيجة لكل فترة بحسب المجموعة'});
 f.append(el('figcaption','متوسط النتيجة حسب ترتيب الفترات (الخط المتقطع: بداية التطبيق)'),g);
 const L=65,R=552,T=18,B=210;
 const vals=trend.flatMap(r=>r.slice(2)),lo=Math.min(...vals),hi=Math.max(...vals),span=hi-lo;
 const xp=i=>L+(R-L)*i/(trend.length-1),yp=y=>span?B-(B-T)*(y-lo)/span:(B+T)/2;
 const t=(x,y,label)=>{const e=svg('text',{x,y,'text-anchor':'middle',fill:'#38445a','font-size':11});e.textContent=label;g.append(e);};
 for(let i=0;i<(span?5:1);i++){const v=lo+span*i/4, y=yp(v);g.append(svg('line',{x1:L,x2:R,y1:y,y2:y,stroke:'#ded5dd'}));t(32,y+4,fmt(v));}
 const index=trend.findIndex(r=>r[0]===report.firstPost);
 if(index>0)g.append(svg('line',{x1:xp(index),x2:xp(index),y1:T,y2:B,stroke:'#474860','stroke-dasharray':'4 3'}));
 const jump=Math.max(1,Math.ceil(trend.length/6));
 for(let i=0;i<trend.length;i++)if(i===trend.length-1||i%jump===0&&trend.length-i>jump*.66)t(xp(i),230,trend[i][0]);
 const colors=['#782349','#176385'];for(let j=0;j<2;j++){
  const points=trend.map((r,i)=>xp(i)+','+yp(r[j+2]));g.append(svg('polyline',{points:points.join(' '),fill:'none',stroke:colors[j],'stroke-width':2.8,'stroke-dasharray':j?'7 4':'none'}));
  if(trend.length<=24)trend.forEach((r,i)=>g.append(svg('circle',{cx:xp(i),cy:yp(r[j+2]),r:2.3,fill:colors[j]})));
 }
 f.append(el('p','الخط المتصل: '+report.trendHeaders[2]+'؛ الخط المتقطع المائل: '+report.trendHeaders[3]+'.'));
 return f;
}
export function econModelPanels(report){
 if(report.kind==='ols')return {chart:barChart(report.diagnosticRows.map(r=>[String(r[0]),r[3]]),'متوسط البواقي لكل شريحة مرتبة بالقيمة المتوقعة'),
  model:table(report.modelHeaders,report.modelRows),
  extra:[el('h4','تشخيص البواقي المجمّعة'),table(['الشريحة','العدد','متوسط الملاءمة','متوسط البواقي','جذر متوسط مربع البواقي'],report.diagnosticRows)]};
 if(report.kind==='did')return {chart:didChart(report),model:table(report.modelHeaders,report.modelRows),extra:[el('h4','متوسطات المجموعتين حسب الفترة'),table(report.trendHeaders,report.trendRows)]};
}
export function econModelCsv(r){
 return [[],r.modelHeaders,...r.modelRows,...(r.kind==='ols'?[[],['الشريحة','العدد','متوسط الملاءمة','متوسط البواقي','جذر متوسط مربع البواقي'],...r.diagnosticRows]:[[],r.trendHeaders,...r.trendRows])];
}
