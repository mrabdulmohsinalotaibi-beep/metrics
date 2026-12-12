import {normalize,guessMap,parseNumber} from './core.mjs';

const limitRows=50000,limitCols=300;
const footer=/^(?:الاجمالي|مجموع|المجموع|المجموع الكلي|متوسط|المتوسط|المعدل|ملخص|اجمالي عام|grand total|total|average|summary)\s*[:：]?$/i;
const known=/^(?:معرف|رقم|رمز|اسم)(?:\s+(?:الطالب|الطالبة|المشارك|الوحدة))?$|^(?:الشهر|الفترة|السنة|المجموعة|الصف|الفصل|الشعبة|المهارة|السؤال|الفقرة|البدائل|الاجابة الصحيحة|المؤشر|القيمة|المبيعات|النتيجة|الدرجة|الدرجة العظمى|الرياضيات|العلوم|اللغة العربية|[pqi]\d{1,3}|(?:item|q)[ _-]?\d{1,3}|id|date|month|group|period|outcome|score|value|student id)$/i;
const canonical=v=>normalize(v).replace(/[أإآ]/g,'ا');
const empt=v=>v==null||(typeof v==='string'&&!v.trim());
const isEmpty=r=>!(r||[]).some(v=>!empt(v));
const valueKind=v=>v instanceof Date?'تاريخ':parseNumber(v)?'رقمي':typeof v==='boolean'?'منطقي':'نص';
const trim=v=>typeof v==='string'?v.trim():v;
export function suggestTableHeader(rows){
 if(!Array.isArray(rows)||rows.length<2)return {index:0,strong:false};
 const view=[];for(let i=0;i<Math.min(rows.length,400)&&view.length<65;i++)if(!isEmpty(rows[i]))view.push({i,r:rows[i]});
 let best=null;const candidateShapes=new Set();
 for(let k=0;k<view.length-1;k++){
  const {i,r}=view[k],cells=r.map((v,j)=>({v,j})).filter(a=>!empt(a.v));
  const ts=cells.filter(a=>typeof a.v==='string'&&!parseNumber(a.v)),distinct=new Set(ts.map(a=>canonical(a.v)));
  if(ts.length===0||ts.length<cells.length*.55)continue;
  const shape=JSON.stringify(ts.map(c=>[c.j,canonical(c.v)]));if(candidateShapes.has(shape))continue;candidateShapes.add(shape);
  const keys=ts.filter(a=>known.test(canonical(a.v))).length,avg=next=>next.reduce((s,v)=>s+v,0)/Math.max(1,next.length);
  const below=view.slice(k+1,k+7).map(x=>x.r),coverage=avg(below.map(a=>cells.filter(c=>!empt(a[c.j])).length/cells.length));
  const nt=avg(below.map(a=>ts.filter(c=>valueKind(a[c.j])==='رقمي'||a[c.j] instanceof Date).length/ts.length));
  const duplicate=ts.length-distinct.size;
  const score=Math.min(keys,5)*5+Math.min(ts.length,7)*.65+coverage*2+nt*4-duplicate*1.5-(cells.length===1&&below.some(a=>a.filter(x=>!empt(x)).length>1)?7:0)-Math.min(k,100)*.045;
  if(best===null||score>best.score)best={index:i,score,strong:keys>=2||ts.length>=2&&ts.length===cells.length&&nt>=.3&&coverage>=.5};
 }
 return best??{index:view[0]?.i??0,strong:false,score:0};
}
export function pickDataSheet(sheets,{grade=false}={}){
 let fallback=-1,best=-1,bestPoints=-Infinity;
 sheets.forEach((s,i)=>{
  if(!Array.isArray(s.data)||s.data.filter(r=>!isEmpty(r)).length<2)return;
  if(fallback<0)fallback=i;
  const g=suggestTableHeader(s.data);
  if(!grade&&!g.strong)return;
  const count=s.data.slice(g.index+1).reduce((n,row)=>n+(!isEmpty(row)&&row.filter(x=>!empt(x)).length>=2?1:0),0);
  const sample=s.data.slice(g.index+1,g.index+26);
  const concrete=sample.filter(r=>r.some(v=>parseNumber(v)||v instanceof Date)).length;
  const evidence=Math.min(9,Math.log2(1+count)*1.25)+Math.min(4,concrete*.4);
  let points=(g.score||0)*.25+evidence;
  if(grade){const m=guessMap(s.data[g.index]||[]);points+=(m.score!==''?20:0)+(m.id!==''?10:0)+(m.grade!==''?3:0)+(m.max!==''?3:0);}
  if(points>bestPoints){best=i;bestPoints=points;}
 });return best<0?fallback:best;
}
export function preparationRisk(prep,hint){
 if(!prep)return 'تعذّر تجهيز الورقة. غيّر النطاق ثم حدّث المعاينة.';
 const d=prep.diagnostics;
 if(!hint.strong)return 'العناوين غير واضحة. راجع صف العناوين ثم اعتمد البيانات.';
 if(d.discontinuities.length)return 'رُصدت عناوين أخرى وسط الجدول. اختر نطاق الجدول الذي تريد تحليله، ثم اعتمد البيانات.';
 if(d.totals>d.removedTotals||d.repeated>d.removedRepeated)return 'توجد إجماليات أو عناوين مكررة. راجع استبعادها ثم اعتمد البيانات قبل التحليل.';
 return '';
}
export function cleanTable(input,opts={}){
 if(!Array.isArray(input)||input.length>limitRows+2||input.some(r=>!Array.isArray(r)||r.length>limitCols))throw Error('حد الورقة ٥٠ ألف صف بيانات و٣٠٠ عمود.');
 const auto=suggestTableHeader(input),start=opts.index??auto.index,end=opts.end??input.length,count=opts.two?2:1;
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>input.length||start+count>=end)throw Error('حدّد صف العناوين ونهاية النطاق بحيث يبقى صف بيانات واحد على الأقل.');
 const width=input.slice(start,end).reduce((m,r)=>Math.max(m,r.length),0);
 const active=Array(width).fill(false);for(let i=start;i<end;i++)input[i].forEach((v,j)=>{if(!empt(v))active[j]=true;});
 const cols=Array.from({length:width},(_,i)=>i).filter(i=>active[i]);
 if(!cols.length)throw Error('الورقة لا تحتوي أعمدة قابلة للقراءة.');
 const allNames=new Set();let inferred=0,columnsChanged=0;
 const headers=cols.map(j=>{
  const a=normalize(input[start]?.[j]),b=opts.two?normalize(input[start+1]?.[j]):'';
  if(!a&&!b)inferred++;
  const base=((a&&b&&a!==b?a+' / '+b:a||b)||'عمود '+(j+1)).slice(0,160);
  let name=base,k=1;while(allNames.has(canonical(name)))name=base+' ('+(++k)+')';
  if(name!==base)columnsChanged++;allNames.add(canonical(name));return name;
 });
 const rows=[],lineNumbers=[],seen=new Set(),d={pre:start,tail:input.length-end,blanks:0,trimmed:0,duplicates:0,removedDuplicates:0,totals:0,removedTotals:0,repeated:0,removedRepeated:0,emptyCols:width-cols.length,inferred,columnsChanged,missing:0,discontinuities:[]};
 const sourceHeaders=cols.map(j=>canonical(input[start]?.[j]));
 const columnMeta=headers.map((name,j)=>({name,index:cols[j]+1,present:0,missing:0,kinds:{}}));
 for(let i=start+count;i<end;i++){
  const original=input[i];if(isEmpty(original)){d.blanks++;continue;}
  const r=cols.map(j=>trim(original[j]??null));for(let k=0;k<r.length;k++)if(r[k]!==undefined&&typeof original[cols[k]]==='string'&&r[k]!==original[cols[k]])d.trimmed++;
  const first=r.findIndex(v=>!empt(v)),total=first>=0&&first<3&&footer.test(canonical(r[first]));
  const repeat=!opts.two&&sourceHeaders.filter(x=>x).length>=2&&r.every((v,k)=>canonical(v)===sourceHeaders[k]);
  const key=JSON.stringify(r.map(v=>empt(v)?null:v instanceof Date?['date',v.getTime()]:v)),dup=seen.has(key);seen.add(key);
  if(total)d.totals++;if(repeat)d.repeated++;if(dup)d.duplicates++;
  if(!repeat&&!total&&d.discontinuities.length<8){
   const present=r.filter(v=>!empt(v));
   if(present.length>=2&&present.every(v=>typeof v==='string'&&!parseNumber(v))&&new Set(present.map(canonical).filter(v=>known.test(v))).size>=2)d.discontinuities.push(i+1);
  }
  if(total&&opts.totals){d.removedTotals++;continue;}if(repeat&&opts.repeated){d.removedRepeated++;continue;}if(dup&&opts.duplicates){d.removedDuplicates++;continue;}
  rows.push(r);lineNumbers.push(i+1);
  r.forEach((v,k)=>{const c=columnMeta[k];if(empt(v)){d.missing++;c.missing++;}else{c.present++;const kind=valueKind(v);c.kinds[kind]=(c.kinds[kind]||0)+1;}});
 }
 if(opts.sort!=null){
  if(!Number.isInteger(opts.sort)||opts.sort<0||opts.sort>=headers.length)throw Error('اختر عمود فرز موجودًا.');
  const sorter=new Intl.Collator('ar',{numeric:true,sensitivity:'base'}),j=opts.sort,order=rows.map((row,i)=>({row,i}));
  const param=v=>v instanceof Date?[0,v.getTime()]:parseNumber(v)?[1,parseNumber(v).value]:[2,String(v??'')];
  order.sort((a,b)=>{const a0=a.row[j],b0=b.row[j];if(empt(a0)||empt(b0))return Number(empt(a0))-Number(empt(b0))||a.i-b.i;const [ka,va]=param(a0),[kb,vb]=param(b0);return (opts.desc?-1:1)*(ka-kb||(ka===2?sorter.compare(va,vb):va-vb))||a.i-b.i;});
  const origins=[...lineNumbers];order.forEach((v,i)=>{rows[i]=v.row;lineNumbers[i]=origins[v.i];});
 }
 if(!rows.length)throw Error('لا توجد صفوف بيانات ضمن النطاق بعد التنظيف.');
 if(rows.length>limitRows)throw Error('اختر نطاقًا لا يتجاوز ٥٠ ألف صف بيانات.');
 return {headers,rows,cols,lineNumbers,known:auto.strong,diagnostics:d,columnMeta,options:{index:start,end,two:!!opts.two,totals:!!opts.totals,repeated:!!opts.repeated,duplicates:!!opts.duplicates,sort:opts.sort??null,desc:!!opts.desc}};
}
export function reshapeGradeTable(clean,selected,scale){
 if(!Number.isFinite(scale)||scale<=0||scale>1e7)throw Error('اكتب الدرجة العظمى المشتركة للمواد المختارة.');
 if(!Array.isArray(selected)||selected.length<2||new Set(selected).size!==selected.length||selected.some(i=>!Number.isInteger(i)||!clean.headers[i]))throw Error('اختر عمودين على الأقل من أعمدة درجات المواد.');
 if(clean.rows.length*selected.length>limitRows)throw Error('التحويل سيتجاوز ٥٠ ألف نتيجة. قلّل المواد أو نطاق الصفوف.');
 const m=guessMap(clean.headers),meta=['id','grade','section'].filter(k=>m[k]!==''&&!selected.includes(Number(m[k])));
 const heads={id:'معرف الطالب',grade:'الصف',section:'الشعبة'};
 const rows=[],invalid=[],missing=[];
 clean.rows.forEach((r,i)=>{for(const j of selected){const v=r[j];if(empt(v)){missing.push([clean.lineNumbers[i],clean.headers[j]]);continue;}const p=parseNumber(v);if(!p||p.pct||p.value<0||p.value>scale){invalid.push([clean.lineNumbers[i],clean.headers[j]]);continue;}
  rows.push([...meta.map(k=>r[Number(m[k])]),clean.headers[j],p.value,scale]);}});
 if(!rows.length)throw Error('لا توجد درجات صالحة للمواد المختارة وبالمقياس المحدد.');
 return {headers:[...meta.map(k=>heads[k]),'المهارة','الدرجة','الدرجة العظمى'],rows,missing,invalid,noId:!meta.includes('id')};
}