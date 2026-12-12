import {suggestTableHeader,cleanTable,reshapeGradeTable} from './data-prep-core.mjs';
import {csvCell,normalize,parseNumber,guessMap} from './core.mjs';
const ar=new Intl.NumberFormat('ar-SA');
const fmt=n=>ar.format(n);
const e=(tag,t)=>{const x=document.createElement(tag);if(t!=null)x.textContent=t;return x;};
const button=(t,f)=>{const x=e('button',t);x.type='button';x.className='button light';x.addEventListener('click',f);return x;};
function csv(rows){
 // Pure signed numbers are data, not spreadsheet formulas. Preserve their usable CSV representation.
 const literal=v=>{if(v instanceof Date)return csvCell(v.toISOString());if(typeof v==='string'&&/^[+−-]/.test(v)){const n=parseNumber(v);if(n)return n.pct?'"'+n.value+'%"':csvCell(n.value);}return csvCell(v);};
 const data=rows.map(r=>r.map(literal).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob(['\ufeff',data],{type:'text/csv;charset=utf-8'})),a=e('a');a.href=url;a.download=(window.__athatNativeReady||/\bwv\b/i.test(navigator.userAgent))?'athat-metrics-summary.csv':'athat-clean-data.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function control(label,options={}){
 const l=e('label'),input=e('input');l.append(e('span',label),input);Object.assign(input,options);return [l,input];
}
function toggle(label){
 const x=e('label'),i=e('input');i.type='checkbox';x.className='prep-toggle';x.append(i,e('span',label));return [x,i];
}
function visualTable(headers,rows){
 const box=e('div'),t=e('table'),thead=e('thead'),th=e('tr'),body=e('tbody');box.className='lab-table';
 for(const h of headers){const p=e('th',h);p.scope='col';th.append(p);}thead.append(th);
 for(const r of rows){const tr=e('tr');for(const v of r)tr.append(e('td',v instanceof Date?String(v.toISOString()).slice(0,10):v??''));body.append(tr);}t.append(thead,body);box.append(t);return box;
}
export function createPreparation({host,raw,initial=null,grade=false,onApply,review=false}){
 const suggestion=suggestTableHeader(raw),info=e('p'),status=e('p'),profile=e('p'),panel=e('details'),fields=e('div'),flags=e('div'),controls=e('div'),reviewArea=e('div'),wide=e('div'),quality=e('details');
 panel.className='data-prep';panel.open=review;panel.append(e('summary','معاينة وتنظيف البيانات'));
 info.className=profile.className='prep-note';status.setAttribute('role','status');status.className='notice';
 fields.className='lab-fields';flags.className='prep-flags';controls.className='lab-actions';wide.className='prep-wide';
 const [a,start]=control('رقم صف العناوين في الملف',{type:'number',min:'1',max:String(raw.length-1),value:String((initial?.index??suggestion.index)+1)});
 const [b,end]=control('آخر صف يُستخدم',{type:'number',min:'2',max:String(raw.length),value:String(initial?.end??raw.length)});
 const [c,two]=toggle('ادمج صفَّي العناوين المتتاليين');
 const [d,totals]=toggle('استبعد صفوف الإجماليات المعروفة');
 const [j,repeated]=toggle('استبعد العناوين المكررة وسط الجدول');
 const [f,duplicates]=toggle('استبعد الصفوف المطابقة تمامًا');
 two.checked=!!initial?.two;totals.checked=!!initial?.totals;repeated.checked=!!initial?.repeated;duplicates.checked=!!initial?.duplicates;
 const sortLabel=e('label','الفرز (اختياري)'),sort=e('select');sortLabel.append(sort);
 const [descLabel,desc]=toggle('فرز تنازلي');desc.checked=!!initial?.desc;
 sort.dataset.initial=initial?.sort==null?'':String(initial.sort);
 fields.append(a,b,sortLabel);flags.append(descLabel);flags.append(c,d,j,f);panel.append(info,fields,flags,controls,profile,status,reviewArea,quality,wide);
 const title=e('summary','جودة الأعمدة والقيم الناقصة');quality.append(title);
 info.textContent='الأصل لا يتغيّر. نحذف الفراغات الكاملة ونزيل المسافات الزائدة، بدون تحويل الخلية الفارغة إلى صفر. راجع العناوين قبل اعتماد التغييرات.';
 let latest=null,pending=null;
 const options=()=>({index:start.valueAsNumber-1,end:end.valueAsNumber,two:two.checked,totals:totals.checked,repeated:repeated.checked,duplicates:duplicates.checked,sort:sort.value===''?(sort.dataset.initial===''?null:Number(sort.dataset.initial)):Number(sort.value),desc:desc.checked});
 function summarize(prep){
  const x=prep.diagnostics;
  profile.textContent=fmt(prep.rows.length)+' صف · '+fmt(prep.headers.length)+' عمود · '+fmt(x.missing)+' خلية ناقصة. '+(x.blanks?'صفوف فارغة أزيلت: '+fmt(x.blanks)+'. ':'')+(x.pre?'صفوف قبل العناوين: '+fmt(x.pre)+'. ':'')+(x.tail?'صفوف بعد النطاق: '+fmt(x.tail)+'. ':'')+(x.totals?'إجماليات مرصودة: '+fmt(x.totals)+'، المستبعدة '+fmt(x.removedTotals)+'. ':'')+(x.repeated?'عناوين مكررة: '+fmt(x.repeated)+'، المستبعدة '+fmt(x.removedRepeated)+'. ':'')+(x.duplicates?'صفوف مطابقة: '+fmt(x.duplicates)+'، المستبعدة '+fmt(x.removedDuplicates)+'. ':'')+(x.inferred||x.columnsChanged?'عناوين فارغة أو مكررة سُمّيت للتمييز. ':'');
  if(x.discontinuities.length)profile.textContent+=' عناوين أخرى محتملة عند الصفوف '+x.discontinuities.map(fmt).join('، ')+'. حدّد نهاية النطاق إذا كانت جداول مستقلة.';
  reviewArea.replaceChildren(visualTable(['الصف في المصدر',...prep.headers.slice(0,18)],prep.rows.slice(0,8).map((r,i)=>[prep.lineNumbers[i],...r.slice(0,18)])));
  quality.replaceChildren(title,visualTable(['العمود','موجود','ناقص','نوع القيم المرصود'],prep.columnMeta.map(x=>[x.name,fmt(x.present),fmt(x.missing),Object.entries(x.kinds).map(([label,count])=>label+': '+fmt(count)).join('، ')||'—'])));
  if(prep.headers.length>18)reviewArea.prepend(e('p','المعاينة تعرض أول ١٨ عمودًا فقط.'));
 }
 function preview(showMessage=true){
  try{const o=options(),base=cleanTable(raw,{...o,sort:null});sort.dataset.initial='';const value=o.sort!=null&&o.sort<base.headers.length?o.sort:null;sort.replaceChildren(...[['','ترتيب الملف الأصلي'],...base.headers.map((v,i)=>[i,v])].map(([x,t])=>{const b=e('option',t);b.value=x;return b;}));sort.value=value??'';latest=value==null?base:cleanTable(raw,{...o,sort:value});pending=null;status.textContent=showMessage?'هذه معاينة فقط؛ اضغط «اعتمد البيانات» لتطبيقها.':'';summarize(latest);renderWide();}
  catch(err){latest=pending=null;profile.textContent='';reviewArea.replaceChildren();quality.replaceChildren(title);wide.replaceChildren();status.textContent=err.message;}
  return latest;
 }
 function renderWide(){
  wide.replaceChildren();if(!grade||!latest)return;
  const details=e('details'),summary=e('summary','حوّل أعمدة المواد إلى درجات قابلة للتحليل'),desc=e('p','إذا كل مادة في عمود: حدّد المواد، واكتب درجتها العظمى المشتركة. لا تخلط مواد بسلالم مختلفة في تحويل واحد.');
  const [wrap,max]=control('الدرجة العظمى المشتركة',{type:'number',min:'.001',step:'any',placeholder:'مثال: 100'});
  const grid=e('div');grid.className='lab-fields';const m=guessMap(latest.headers),meta=new Set(Object.values(m).filter(v=>v!=='').map(Number));const inputs=[];
  latest.headers.forEach((h,i)=>{
   if(meta.has(i)||!latest.rows.slice(0,100).some(r=>!!parseNumber(r[i])))return;
   const [label,input]=toggle(h);grid.append(label);inputs.push([i,input]);
  });
  if(inputs.length<2)return;
  const generated=e('div');let confirmed=null;
  const reset=()=>{confirmed=null;generated.replaceChildren();};max.addEventListener('input',reset);for(const [,input] of inputs)input.addEventListener('change',reset);
  details.append(summary,desc,wrap,grid,button('عاين توزيع المواد',()=>{
   try{confirmed=reshapeGradeTable(latest,inputs.filter(([,x])=>x.checked).map(([i])=>i),max.valueAsNumber);const r=confirmed;
    const note=e('p',fmt(r.rows.length)+' نتيجة صالحة · '+fmt(r.missing.length)+' درجة فارغة · '+fmt(r.invalid.length)+' غير صالحة.'+(r.noId?' ما لقيت معرّف طالب معتمدًا؛ المقارنة لن تعرف أن الصفوف لنفس الطالب.':''));
    generated.replaceChildren(note,visualTable(r.headers,r.rows.slice(0,7)));
    if(r.invalid.length)generated.append(visualTable(['صف غير صالح','المادة'],r.invalid.slice(0,10)));
    generated.append(button('نزّل التوزيع CSV',()=>{if(confirmed===r)csv([r.headers,...r.rows]);}),button('اعتمد توزيع المواد',()=>{if(confirmed===r){pending={...latest,headers:r.headers,rows:r.rows};onApply(pending,'تحويل المواد: '+note.textContent);}}));
   }catch(err){confirmed=null;generated.replaceChildren(e('p',err.message));}
  }),generated);
  wide.append(details);
 }
 controls.append(button('حدّث المعاينة',()=>preview()),button('اعتمد البيانات',()=>{const p=preview(false);if(p)onApply(p,'اعتمدت البيانات بعد المعاينة.');}),button('نزّل النسخة النظيفة CSV',()=>{const p=pending||latest;if(!p){status.textContent='حدّث المعاينة أولًا.';return;}csv([p.headers,...p.rows]);}));
 for(const i of [start,end,two,totals,repeated,duplicates,sort,desc])i.addEventListener('change',()=>preview());
 host.append(panel);const prepared=preview(false);if(prepared&&!suggestion.strong)status.textContent='شكل العناوين غير واضح. راجع رقم صف العناوين قبل التحليل.';
 return {prepared,panel};
}