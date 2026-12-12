import {wireArchive} from './domain-lab-ui.mjs';
import {simulate,analyze} from './stat-lab-core.mjs';
import {readTables} from './read-tables.mjs';
import {csvCell,normalize,parseNumber} from './core.mjs';
const $=id=>document.getElementById(id),num=new Intl.NumberFormat('ar-SA',{maximumFractionDigits:3,numberingSystem:'arab'}), fmt=x=>x==null?'—':num.format(x);
const known={describe:'وصف التوزيع',paired:'اختبار t للقياسات المترابطة',welch:'اختبار t لويلش لمجموعتين مستقلتين',anova:'تحليل التباين الأحادي ANOVA',correlation:'ارتباط بيرسون وانحدار خطي بسيط',chi:'اختبار كاي تربيع للاستقلال'};
const hint={describe:'اختر عمودًا رقميًا؛ لا يُجرى اختبار دلالة.',paired:'اختر القياس الأول ثم الثاني. كل صف يمثل الشخص نفسه، والفرق هو الثاني ناقص الأول.',welch:'اختر عمودًا رقميًا وعمود مجموعة بفئتين مستقلتين.',anova:'اختر عمودًا رقميًا وعمود مجموعة بثلاث فئات مستقلة أو أكثر.',correlation:'اختر متغيرًا تفسيريًا ثم متغيرًا رقميًا تابعًا. الانحدار الخطي لا يثبت السببية.',chi:'اختر متغيرين فئويين. كل صف يمثل مشاهدة مستقلة.'};
const svgNS='http://www.w3.org/2000/svg';
const bounds=(data,start=[Infinity,-Infinity])=>data.reduce(([a,b],x)=>[Math.min(a,x),Math.max(b,x)],start);
function el(tag,value){const e=document.createElement(tag);if(value!=null)e.textContent=value;return e;}
function svg(tag,attrs,label){const e=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(label)e.textContent=label;return e;}
function table(headers,rows){const t=el('table'),th=el('thead'),h=el('tr'),b=el('tbody'),box=el('div');box.className='lab-table';for(const x of headers){const c=el('th',x);c.scope='col';h.append(c);}th.append(h);for(const r of rows){const tr=el('tr');for(const v of r)tr.append(el('td',typeof v==='number'?fmt(v):(v??'—')));b.append(tr);}t.append(th,b);box.append(t);return box;}
function labels(sel,list){sel.replaceChildren(...list.map(([value,label])=>{const e=el('option',label);e.value=value;return e;}));}
function chart(z, xname,yname){
 const g=svg('svg',{viewBox:'0 0 560 270',role:'img','aria-labelledby':'lab-graph-title'}),x0=66,y0=218,w=465,h=185;
 const title=z.kind==='correlation'?'مخطط تبعثر وخط الانحدار':z.rows&&z.kind!=='chi'?'متوسط كل مجموعة':z.kind==='chi'?'التكرارات حسب فئات المتغير الأول':z.kind==='paired'?'توزيع فروق القياس':'توزيع القيم';
 g.append(svg('title',{id:'lab-graph-title'},title),svg('path',{d:`M${x0} ${y0-h}V${y0}H${x0+w}`,stroke:'#55586a',fill:'none'}));
 const tick=(x,y,t)=>g.append(svg('text',{x,y,'text-anchor':'middle',fill:'#34384b',direction:'ltr','font-size':11},t));
 if(z.kind==='correlation'){
  const [a,b]=bounds(z.data.map(q=>q[0])),[c,d]=bounds(z.data.map(q=>q[1]).concat(z.b0+z.b1*a,z.b0+z.b1*b));
  const X=x=>x0+w*(x-a)/(b-a),Y=y=>y0-h*(y-c)/(d-c);
  for(const [x,y] of z.data.filter((_,i)=>i%Math.ceil(z.used/700)===0))g.append(svg('circle',{cx:X(x),cy:Y(y),r:2.6,fill:'#782349','fill-opacity':.55}));
  g.append(svg('line',{x1:X(a),y1:Y(z.b0+z.b1*a),x2:X(b),y2:Y(z.b0+z.b1*b),stroke:'#172541','stroke-width':2}));
  tick(x0,235,fmt(a));tick(x0+w,235,fmt(b));tick(x0-25,39,fmt(d));tick(x0-25,y0,fmt(c));
  return [g,title+' · س: '+xname+' · ص: '+yname+(z.used>700?' · عرض عينة من النقاط فقط؛ الحساب يشمل الكل.':'')];
 }
 let bars,min=0,max=0,shortLabels=false;
 if(z.kind==='chi'){bars=z.rows.map((r,i)=>[z.labels[i],r.reduce((s,v)=>s+v,0)]);}
 else if(z.rows){bars=z.rows.map(r=>[r.name,r.mean]);}
 else {const a=z.data,[lo,hi]=bounds(a);const n=lo===hi?1:Math.min(10,Math.max(4,Math.ceil(Math.sqrt(a.length)))),by=Array(n).fill(0);
  const span=hi-lo;for(const x of a)by[span?Math.min(n-1,Math.floor((x-lo)/span*n)):0]++;
  bars=by.map((x,i)=>[fmt(lo+span*i/n),x]);shortLabels=true;
  tick(x0+w,254,fmt(hi));
 }
 min=Math.min(0,...bars.map(b=>b[1]));max=Math.max(0,...bars.map(b=>b[1]));if(max===min)max=min+1;
 const Y=y=>y0-h*(y-min)/(max-min),base=Y(0),bw=w/bars.length;
 g.append(svg('line',{x1:x0,x2:x0+w,y1:base,y2:base,stroke:'#bbb'}));
 const colors=['#782349','#285e8d','#417552','#a06429','#604b9a','#276765','#973f35','#45546b','#474747','#786315','#805573','#3a2a6f'];
 bars.forEach(([label,v],i)=>{const x=x0+(i+.5)*bw;const rect=(from,to,fill)=>g.append(svg('rect',{x:x-bw*.31,y:Math.min(Y(from),Y(to)),width:bw*.62,height:Math.abs(Y(from)-Y(to)),fill}));if(z.kind==='chi'){let so=0;z.rows[i].forEach((n,k)=>{rect(so,so+n,colors[k]);so+=n;});}else rect(0,v,colors[0]);tick(x,234,shortLabels?label:(label.length<=8?label:String(i+1)));});
 tick(x0-24,37,fmt(max));tick(x0-24,y0,fmt(min));
 return [g,title+(bars.some(([l])=>!shortLabels&&l.length>8)?' · المجموعات الطويلة تظهر بأرقام حسب ترتيب الجدول.':''),z.kind==='chi'?z.cols.map((name,i)=>[name,colors[i]]):[]];
}
function download(name,body){const url=URL.createObjectURL(new Blob(['\ufeff',body],{type:'text/csv;charset=utf-8'}));const a=el('a');a.href=url;a.download=window.__athatNativeReady?'athat-metrics-summary.csv':name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);}
function delimited(rows){return rows.map(r=>r.map(csvCell).join(',')).join('\r\n');}
const numeric=v=>{const n=parseNumber(v);return n&&!n.pct&&Math.abs(n.value)<=1e12?n.value:null;};
const category=v=>normalize(v).slice(0,120);
export function installStatLab(){
 if(!$('stat-lab'))return;
 let state=null,result=null,tables=[],seq=0,suggested='';
 const status=m=>$('lab-status').textContent=m;
 const resultBox=$('lab-result');
 wireArchive({root:$('stat-lab'),section:'statistics',current:()=>result,restore:r=>{result=r;$('lab-result-title').textContent=r.method;$('lab-result-source').textContent=r.source;$('lab-interpretation').textContent=r.sentence;$('lab-result-table').replaceChildren(table(['المؤشر','القيمة'],r.rows));$('lab-breakdown').replaceChildren(...(r.breakdown?[table(r.breakdown.headers,r.breakdown.rows)]:[]));$('lab-chart').replaceChildren(el('figcaption','حُفظ الملخص فقط، دون الرسم المرتبط بالبيانات الخام.'));resultBox.hidden=false;},status});
 function clearResult(){result=null;$('lab-result').hidden=true;}
 function methodChanged(){const k=$('lab-method').value;$('lab-hint').textContent=hint[k];$('lab-y-wrap').hidden=k==='describe';clearResult();}
 function simSettings(){const k=$('lab-design').value;$('lab-signal-wrap').hidden=k==='describe';$('lab-mean-wrap').hidden=$('lab-sd-wrap').hidden=k==='chi';$('lab-signal-label').textContent=k==='correlation'?'ارتباط مستهدف من −٠٫٩٩ إلى ٠٫٩٩':k==='chi'?'فرق احتمال «نعم» من −٠٫٩٦ إلى ٠٫٩٦':k==='paired'?'فرق متوسط مستهدف (بعدي ناقص قبلي)':'فرق المتوسط المستهدف بين المجموعات المتجاورة';
  const e=$('lab-signal');e.min=k==='correlation'?'-.99':k==='chi'?'-.96':'-10000';e.max=k==='correlation'?'.99':k==='chi'?'.96':'10000';e.value=k==='correlation'?'.55':k==='chi'?'.28':'5';
 }
 function use(data,type,design){state={...data,type};const list=data.headers.map((h,i)=>[i,normalize(h)||('عمود '+fmt(i+1))]);labels($('lab-x'),list);labels($('lab-y'),list);$('lab-method').value=design||suggested||'describe';$('lab-x').value=data.headers.length>1&&data.headers[0]==='معرف افتراضي'?'1':'0';$('lab-y').value=data.headers.length>2&&data.headers[0]==='معرف افتراضي'?'2':'1';$('lab-analysis').hidden=false;
  $('lab-preview').replaceChildren(table(data.headers,data.rows.slice(0,10)));$('lab-source').textContent=(type==='sim'?'بيانات افتراضية مولّدة، وليست نتائج فعلية':'ملف مستورد؛ المعالجة محلية')+' · '+fmt(data.rows.length)+' صف';$('lab-raw').hidden=false;methodChanged();
 }
 function sheet(index){const first=tables[index];if(!first)throw Error('اختر ورقة صالحة.');const lines=first.data.filter(r=>r.some(v=>normalize(v)));if(lines.length<2||lines.length>50001||lines.some(r=>r.length>300))throw Error('تأكد أن أول صف غير فارغ هو العناوين وأن الملف لا يتجاوز ٥٠ ألف صف و٣٠٠ عمود.');let width=0;for(const a of lines)width=Math.max(width,a.length);use({headers:Array.from({length:width},(_,i)=>normalize(lines[0][i])||'عمود '+fmt(i+1)),rows:lines.slice(1)},'file');status('تمت قراءة الملف. اختر التحليل والأعمدة.');}
 $('lab-form').addEventListener('submit',e=>{e.preventDefault();++seq;try{const val=id=>Number($(id).value),k=$('lab-design').value;if(!['lab-n','lab-seed'].every(id=>$(id).value.trim()))throw Error('أدخل حجم العينة والبذرة.');use(simulate({n:val('lab-n'),seed:val('lab-seed'),design:k,mean:val('lab-mean'),sd:val('lab-sd'),signal:val('lab-signal')}),'sim',k);$('lab-sheet-wrap').hidden=true;status('تم توليد البيانات. تقدر تحللها أو تنزّلها خام.');}catch(e){status(e.message);}});
 $('lab-upload').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;const s=++seq;status('جارٍ قراءة الملف…');let timer;try{const input=await Promise.race([readTables(f),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('تأخرت القراءة. جرّب ملفًا محفوظًا في التنزيلات أو صيغة CSV.')),15000);})]);if(s!==seq)return;tables=input;const i=tables.findIndex(q=>q.data.filter(r=>r.some(v=>normalize(v))).length>1);if(i<0)throw Error('ما فيه ورقة تضم عناوين وبيانات.');labels($('lab-sheet'),tables.map((q,j)=>[j,q.sheet]));$('lab-sheet').value=i;$('lab-sheet-wrap').hidden=tables.length<2;sheet(i);}catch(e){if(s===seq)status('لم يُستبدل الكشف الحالي. '+e.message);}finally{clearTimeout(timer);e.target.value='';}});
 $('lab-sheet').addEventListener('change',()=>{try{sheet(Number($('lab-sheet').value));}catch(e){status('لم يُستبدل الكشف الحالي. '+e.message);}});
 $('lab-design').addEventListener('change',simSettings);simSettings();
 for(const b of document.querySelectorAll('[data-lab-choice]')){
  b.setAttribute('aria-pressed','false');
  b.addEventListener('click',()=>{
   suggested=b.dataset.labChoice;
   for(const button of document.querySelectorAll('[data-lab-choice]'))button.setAttribute('aria-pressed',String(button===b));
   if($('lab-design').value!==suggested){$('lab-design').value=suggested;simSettings();}
   $('lab-question-note').textContent=known[suggested]+': '+hint[suggested]+(state?' راجع الأعمدة ثم اضغط «حلّل وارسم».':' ولّد مثالًا أو استورد ملفًا للبدء.');
   if(state){$('lab-method').value=suggested;methodChanged();}
  });
 }
 $('lab-method').addEventListener('change',methodChanged);for(const id of ['lab-x','lab-y'])$(id).addEventListener('change',clearResult);
 $('lab-raw').addEventListener('click',()=>state&&download(state.type==='sim'?'athat-simulated-data.csv':'athat-selected-data.csv',delimited([state.headers,...state.rows])));
 $('lab-run').addEventListener('click',()=>{clearResult();try{
  if(!state)return;const k=$('lab-method').value,x=Number($('lab-x').value),y=Number($('lab-y').value);if(k!=='describe'&&x===y)throw Error('اختر عمودين مختلفين.');
  const z=analyze(k,state.rows,{x,y,number:numeric,category});
  const rows=[['عدد السجلات المستخدمة',z.used],['المستبعدة لنقص القيم أو عدم صلاحيتها',z.excluded]];
  const range=r=>r.map(fmt).join(' إلى ');
  let sentence='';
  if(k==='describe'){for(const [label,h] of [['المتوسط','mean'],['الوسيط','median'],['الانحراف المعياري للعينة','sd'],['أدنى قيمة','min'],['الربيع الأول','q1'],['الربيع الثالث','q3'],['أعلى قيمة','max']])rows.push([label,z.s[h]]);sentence='متوسط القيم '+fmt(z.s.mean)+' والوسيط '+fmt(z.s.median)+'. نصف القيم يقع بين الربيعين '+fmt(z.s.q1)+' و'+fmt(z.s.q3)+'. هذا وصف للعينة، وليس اختبار دلالة.';}
  else {
   if(z.df!=null)rows.push(['درجات الحرية',z.df2?fmt(z.df)+' / '+fmt(z.df2):z.df]);
   if(z.t!=null)rows.push(['إحصاء t',z.t]);
   if(z.f!=null)rows.push([k==='chi'?'إحصاء χ²':'إحصاء F',z.f]);
   rows.push(['قيمة p',z.p===null?'لم تُعرض لضعف التكرارات المتوقعة':z.p<.001?'أقل من ٠٫٠٠١':fmt(z.p)]);
   const evidence=z.p===null?'بعض التكرارات المتوقعة صغيرة؛ الاعتماد على تقريب كاي تربيع هنا غير مناسب.':z.p<.05?'النتيجة دالة إحصائيًا عند مستوى ٠٫٠٥ إذا تحققت افتراضات الاختبار.':'لا توجد أدلة كافية عند مستوى ٠٫٠٥. هذا لا يثبت غياب الفرق أو العلاقة.';
   if(k==='paired'||k==='welch'){rows.push(['فرق المتوسط',z.delta],['فاصل الثقة ٩٥٪ للفرق',range(z.ci)]);if(k==='paired')rows.push(['حجم الأثر dᶻ',z.effect]);sentence=(k==='paired'?'فرق المتوسط (الثاني ناقص الأول)':'فرق المتوسط ('+z.rows[1].name+' ناقص '+z.rows[0].name+')')+' = '+fmt(z.delta)+'. '+evidence+' راجع الاستقلال بين '+(k==='paired'?'الأزواج وشكل توزيع الفروق.':'الأفراد وشكل التوزيع داخل المجموعتين.');}
   if(k==='anova'){rows.push(['حجم الأثر η²',z.effect]);sentence=evidence+' اختبار التباين لا يحدد أي المجموعات تختلف. راجع استقلال المشاهدات وتقارب التباين وشكل التوزيع داخل المجموعات.';}
   if(k==='correlation'){rows.push(['ارتباط بيرسون r',z.r],['معامل التحديد R²',z.r2],['الميل',z.b1],['الثابت',z.b0],['فاصل الثقة ٩٥٪ للميل',range(z.ci)]);sentence='الارتباط '+(z.r>0?'موجب':z.r<0?'سالب':'صفري في العينة')+' (r = '+fmt(z.r)+'). '+evidence+' افحص الشكل الخطي والقيم المتطرفة واستقلال المشاهدات وافتراضات أخطاء الانحدار. الارتباط لا يثبت السببية.';}
   if(k==='chi'){rows.push(['معامل كرامر V',z.effect],['خلايا بتكرار متوقع أقل من ٥',z.low]);sentence=evidence+' الاختبار يقيس الارتباط بين فئات المتغيرين ولا يثبت السببية.';}
  }
  if(state.type==='sim')sentence+=' هذه نتائج محاكاة؛ لا تُعمّم على طلاب أو مجتمع حقيقي.';
  $('lab-result-title').textContent=known[k];$('lab-result-source').textContent=$('lab-source').textContent;$('lab-interpretation').textContent=sentence;
  $('lab-result-table').replaceChildren(table(['المؤشر','القيمة'],rows));
  const breakdown=k==='chi'?{headers:['الفئة',...z.cols],rows:z.rows.map((r,i)=>[z.labels[i],...r])}:z.rows?{headers:['المجموعة','العدد','المتوسط','الانحراف المعياري'],rows:z.rows.map(r=>[r.name,r.n,r.mean,r.sd])}:null;
  $('lab-breakdown').replaceChildren(...(breakdown?[table(breakdown.headers,breakdown.rows)]:[]));
  const [g,caption,keys]=chart(z,state.headers[x],state.headers[y]);$('lab-chart').replaceChildren(el('figcaption',caption),g);if(keys?.length){const k=el('div');k.className='lab-legend';for(const [name,color] of keys){const label=el('span',name),sw=svg('svg',{viewBox:'0 0 12 12',width:12,height:12,'aria-hidden':'true'});sw.append(svg('rect',{x:0,y:0,width:12,height:12,fill:color}));label.prepend(sw);k.append(label);}$('lab-chart').append(k);}
  result={rows,sentence,method:known[k],title:known[k],used:z.used,source:$('lab-result-source').textContent,breakdown};$('lab-result').hidden=false;status('تم التحليل.');$('lab-result-title').focus({preventScroll:true});
 }catch(e){status(e.message);}});
 $('lab-report').addEventListener('click',()=>result&&download('athat-stat-results.csv',delimited([['المصدر',$('lab-result-source').textContent],['الأسلوب',result.method],...result.rows,['التفسير',result.sentence]])));
 $('lab-print').addEventListener('click',()=>{if(result){document.body.classList.remove('item-printing');window.print();}});
}
