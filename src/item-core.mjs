import {normalize} from './core.mjs';
const header=v=>normalize(v).replace(/[أإآ]/g,'ا').toLowerCase();
const label=v=>normalize(v).slice(0,90);
const question=v=>header(v).replace(/^(?:السؤال|س|question|q|item)[\s#_.-]*(?=\d)/,'').replace(/^0+(?=\d)/,'');
const option=v=>header(v).toUpperCase();
const includes=(matcher,row)=>row.findIndex(v=>matcher.test(header(v)));
const matchers={
 id:/^(?:معرف الطالب|رقم الطالب|رمز الطالب|الرقم|معرف|id|student[ _-]*id)$/,
 item:/^(?:السؤال|رقم السؤال|الفقرة|المفردة|question|item|question id|item id)$/,
 correct:/^(?:الصحيح|الاجابة الصحيحة|البديل الصحيح|المفتاح|correct(?: answer)?|key|answer)$/,
 options:/^(?:البدائل|الخيارات|options|alternatives)$/,
 skill:/^(?:المهارة|مهارة|skill|standard)$/
};
const mapped=(rows,a,b)=>{
 for(let i=0;i<Math.min(rows.length,35);i++){
  const r=rows[i];const x=includes(matchers[a],r),y=b?includes(matchers[b],r):-1;
  if(x>=0&&(!b||y>=0))return {i,r,x,y};
 }
 return null;
};
function quantile(sorted,p){
 const i=(sorted.length-1)*p,f=Math.floor(i);
 return sorted[f]+(sorted[Math.ceil(i)]-sorted[f])*(i-f);
}
const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
export function descriptive(values){
 const a=values.filter(Number.isFinite).sort((a,b)=>a-b);
 if(!a.length)return {n:0,average:null,median:null,sd:null,min:null,max:null,q1:null,q3:null};
 const mu=avg(a);
 return {n:a.length,average:mu,median:quantile(a,.5),sd:a.length>1?Math.sqrt(a.reduce((s,v)=>s+(v-mu)**2,0)/(a.length-1)):null,
  min:a[0],max:a.at(-1),q1:quantile(a,.25),q3:quantile(a,.75)};
}
export function cohortRows(rows,threshold){
 const buckets=new Map();
 for(const row of rows){
  const [g,c]=[row.grade,row.section];if(!g&&!c)continue;
  const k=JSON.stringify([g,c]);if(!buckets.has(k))buckets.set(k,{g,c,scores:[]});
  buckets.get(k).scores.push(row.score);
 }
 return [...buckets.values()].map(({g,c,scores})=>({...descriptive(scores),grade:g,section:c,mastery:scores.filter(s=>s>=threshold).length/scores.length*100}))
  .sort((a,b)=>(a.grade||'').localeCompare(b.grade||'','ar',{numeric:true})||(a.section||'').localeCompare(b.section||'','ar',{numeric:true}));
}
export function followRows(rows,threshold){
 const groups=new Map();
 for(const r of rows){
  if(!r.skill||r.score>=threshold)continue;
  const k=header(r.skill);if(!groups.has(k))groups.set(k,{name:r.skill,count:0,unknown:0,ids:new Set()});
  const g=groups.get(k);g.count++;if(r.id)g.ids.add(r.id);else g.unknown++;
 }
 return [...groups.values()].map(g=>({...g,ids:[...g.ids].sort()})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'ar'));
}
export function prepareItems(answers,keyRows){
 const k=mapped(keyRows,'item','correct'),s=mapped(answers,'id');
 if(!k)throw Error('مفتاح التصحيح يحتاج عمودي «السؤال» و«الإجابة الصحيحة».');
 if(!s)throw Error('كشف الإجابات يحتاج عمود «معرف الطالب»، وعمودًا مستقلًا لكل سؤال.');
 const keyed=new Map(), oi=includes(matchers.options,k.r), si=includes(matchers.skill,k.r);
 for(const row of keyRows.slice(k.i+1)){
  if(!row?.some(x=>normalize(x)))continue;
  const q=question(row[k.x]),correct=option(row[k.y]);
  if(!q||!correct||correct.length>40||correct.includes('|'))throw Error('كل صف في المفتاح يحتاج سؤالًا وإجابة صحيحة واحدة.');
  if(keyed.has(q))throw Error('السؤال «'+label(row[k.x])+'» مكرر في مفتاح التصحيح.');
  const choices=oi<0?[]:[...new Set(normalize(row[oi]).split(/[|،;]/).map(option).filter(Boolean))];
  if(choices.length>30||choices.some(c=>c.length>40))throw Error('افصل بين البدائل بالرمز |، بحد أقصى ٣٠ بديلًا.');
  if(choices.length&&!choices.includes(correct))throw Error('الإجابة الصحيحة للسؤال «'+label(row[k.x])+'» غير موجودة ضمن بدائله.');
  keyed.set(q,{id:q,label:label(row[k.x]),correct,choices,skill:si<0?'':label(row[si])});
 }
 if(keyed.size<2||keyed.size>150)throw Error('أضف من سؤالين إلى ١٥٠ سؤالًا في مفتاح التصحيح.');
 const cols=new Map();
 for(const [i,x] of s.r.entries()){
  const q=question(x);if(i===s.x||!keyed.has(q))continue;
  if(cols.has(q))throw Error('عمود السؤال «'+label(x)+'» مكرر في كشف الإجابات.');
  cols.set(q,i);
 }
 const missing=[...keyed.values()].filter(x=>!cols.has(x.id)).map(x=>x.label);
 if(missing.length)throw Error('لم نجد أعمدة للأسئلة: '+missing.slice(0,8).join('، ')+'؛ طابق عناوين الأسئلة مع المفتاح.');
 const key=[...keyed.values()];
 if(answers.length-s.i>5001)throw Error('قسم الكشف إلى ملفات أصغر؛ حد التحليل الواحد ٥,٠٠٠ طالب.');
 const data=new Map(),quality={duplicates:0,conflicts:0,withoutId:0,invalid:0,blank:0};
 for(const row of answers.slice(s.i+1)){
  if(!row?.some(x=>normalize(x)))continue;
  const id=option(row[s.x]);
  if(!id){quality.withoutId++;continue;}
  if(/^(?:المجموع|الاجمالي|المتوسط|TOTAL|AVERAGE)$/.test(id))continue;
  if(id.length>120)throw Error('حقل معرّف الطالب طويل. استخدم عمود الرموز لا الأسماء أو الملاحظات.');
  const vals=key.map(x=>option(row[cols.get(x.id)]));
  if(vals.some(x=>x.length>40))throw Error('أدخل رمز البديل لا نص السؤال أو إجابة مقالية طويلة.');
  if(data.has(id)){
   const previous=data.get(id);
   if(previous&&previous.every((x,i)=>x===vals[i]))quality.duplicates++;
   else{quality.conflicts+=previous?2:1;data.set(id,null);}
  }else data.set(id,vals);
 }
 const rows=[...data.values()].filter(Boolean);
 if(!rows.length)throw Error('لا توجد استجابات بمعرّفات سليمة بعد استبعاد التكرارات المتعارضة.');
 return {key,rows,quality};
}
function correlation(v,w){
 if(v.length<3)return null;
 const vm=avg(v),wm=avg(w);let xy=0,xx=0,yy=0;
 for(let i=0;i<v.length;i++){const a=v[i]-vm,b=w[i]-wm;xy+=a*b;xx+=a*a;yy+=b*b;}
 return xx&&yy?Math.max(-1,Math.min(1,xy/Math.sqrt(xx*yy))):null;
}
export function analyzeItems(dataset){
 const {key,rows}=dataset, k=key.length, complete=[], counters=key.map(q=>({yes:0,blank:0,invalid:0,observed:0,counts:new Map(q.choices.map(a=>[a,0]))}));
 for(const row of rows){
  const scored=[];
  for(let j=0;j<k;j++){
   const c=counters[j],q=key[j],a=row[j];
   if(!a){c.blank++;scored.push(null);continue;}
   if(q.choices.length&&!c.counts.has(a)){c.invalid++;scored.push(null);continue;}
   if(!c.counts.has(a)&&c.counts.size>=40){c.invalid++;scored.push(null);continue;}
   c.observed++;c.counts.set(a,(c.counts.get(a)||0)+1);
   const value=Number(a===q.correct);c.yes+=value;scored.push(value);
  }
  if(!scored.includes(null))complete.push({scored,total:scored.reduce((a,b)=>a+b,0)});
 }
 const totals=complete.map(x=>x.total),summary=descriptive(totals);
 let pq=0;
 const items=key.map((q,j)=>{
  const c=counters[j],completeScores=complete.map(r=>r.scored[j]),p=complete.length?avg(completeScores):0;
  pq+=p*(1-p);
  return {...q,p:c.observed?c.yes/c.observed:null,pbis:correlation(completeScores,complete.map(x=>x.total-x.scored[j])),observed:c.observed,blank:c.blank,invalid:c.invalid,
   alternatives:[...c.counts].map(([answer,count])=>({answer,count,correct:answer===q.correct,p:c.observed?count/c.observed:null})).sort((a,b)=>Number(b.correct)-Number(a.correct)||a.answer.localeCompare(b.answer,'ar'))};
 });
 const vp=complete.length>1?summary.sd**2*(complete.length-1)/complete.length:0;
 const kr=complete.length>=3&&vp>0?k/(k-1)*(1-pq/vp):null;
 return {items,complete:complete.length,respondents:rows.length,summary,kr,sem:kr!==null&&kr>=0&&kr<=1?summary.sd*Math.sqrt(1-kr):null,quality:dataset.quality};
}
