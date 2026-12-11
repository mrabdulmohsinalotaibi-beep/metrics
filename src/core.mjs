export const normalize = v => String(v ?? '').normalize('NFKC')
  .replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15))
  .replace(/[\u0640\u064B-\u065F\u0670\u200E\u200F]/g,'').trim().replace(/\s+/g,' ');
const blank=v=>v===null||v===undefined||(typeof v==='string'&&!normalize(v));
const heads={
 id:/^(?:(?:رقم|معرف|رمز|كود)\s*(?:الطالب|الطالبة|طالب)?|السجل المدني|الهوية(?: الوطنية)?|رقم الهوية(?: الوطنية)?|student[ _-]*id|id|student code)$/i,
 score:/^(?:الدرجة(?: المحصلة| الفعلية| النهائية| الكلية)?|درجة(?: الطالب| الاختبار)?|المجموع(?: الكلي)?|النتيجة|النسبة(?: المئوية)?|نسبة(?: الاتقان)?|score|marks?|grade|result|percent(?:age)?|total)(?:\s*[%٪])?$/i,
 max:/^(?:الدرجة (?:العظمى|القصوى|الممكنة)|اقصى درجة|من|من كم|النهاية العظمى|maximum|max|max score|out of|possible)$/i,
 grade:/^(?:الصف(?: الدراسي)?|المرحلة|grade level|year group|level)$/i,
 section:/^(?:الفصل(?: الدراسي)?|الشعبة|class|section|group)$/i,
 skill:/^(?:المهارة|مهارة|المجال|المعيار|المؤشر|skill|strand|domain|standard)$/i,
};
const canon=v=>normalize(v).replace(/[أإآ]/g,'ا');
const code=v=>normalize(v).toUpperCase();
const endRow=/^(?:الإجمالي|الاجمالي|المجموع(?: الكلي)?|المتوسط(?: العام)?|المعدل(?: العام)?|الملخص|total|average|grand total|summary)\s*[:：]?$/i;
function total(row){return (row||[]).slice(0,4).some(v=>typeof v==='string'&&endRow.test(normalize(v)));}
export function headerGuess(rows){
 let best=-1, at=0;
 for (let i=0;i<Math.min(rows.length,35);i++){
  const h=rows[i]||[], clean=h.filter(v=>typeof v==='string'&&!blank(v));
  const signals=Object.entries(heads).reduce((n,[k,p])=>n+(clean.some(v=>p.test(canon(v)))?(k==='score'?8:3):0),0);
  const score=Math.min(5,clean.length)*0.3+signals;
  if(score>best){best=score;at=i;}
 }
 return at;
}
export function guessMap(headers){
 return Object.fromEntries(Object.entries(heads).map(([k,re])=>{
  const hits=headers.map((v,i)=>re.test(canon(v))?i:-1).filter(i=>i>=0);
  return [k,hits.length===1?String(hits[0]):''];
 }));
}
export function parseNumber(v){
 if(typeof v==='number')return Number.isFinite(v)?{value:v,pct:false}:null;
 if(typeof v!=='string')return null;
 const s=normalize(v).replace(/٫/g,'.').replace(/٬/g,'').replace(/−/g,'-');
 const pct=/[%٪]$/.test(s);let n=s.replace(/[%٪]$/,'').trim();
 if(!n)return null;
 if(/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(n))n=n.replace(/,/g,'');
 else if(/^[+-]?\d+,\d{1,2}$/.test(n))n=n.replace(',','.');
 if(!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(n))return null;
 const value=Number(n);return Number.isFinite(value)?{value,pct}:null;
}
export function parseDelimited(raw){
 const lines=raw.replace(/^\uFEFF/,'');
 if(lines.includes('\u0000'))throw Error('ترميز الملف غير مدعوم. احفظه بصيغة CSV UTF-8.');
 const start=lines.split(/\r?\n/).filter(v=>v.trim()).slice(0,20);
 function count(line,sep){let inQuote=false,n=0;for(const c of line){if(c==='"')inQuote=!inQuote;else if(!inQuote&&c===sep)n++;}return n;}
 const modes=[',',';','\t'].map(sep=>{const hist=new Map();for(const l of start){const n=count(l,sep);if(n)hist.set(n,(hist.get(n)||0)+1)};return {sep,rank:Math.max(0,...[...hist].map(([n,frequency])=>frequency*100+Math.min(n,99)))};});
 const delim=modes.sort((a,b)=>b.rank-a.rank)[0].sep;
 const rows=[];let row=[],s='',quoted=false;
 for(let i=0;i<lines.length;i++){
  const c=lines[i];
  if(quoted){if(c==='"'){if(lines[i+1]==='"'){s+='"';i++;}else quoted=false;}else s+=c;continue;}
  if(c==='"'&&!s){quoted=true;continue;}
  if(c===delim){row.push(s);s='';if(row.length>300)throw Error('الملف يتجاوز ٣٠٠ عمود.');continue;}
  if(c==='\r'||c==='\n'){if(c==='\r'&&lines[i+1]==='\n')i++;row.push(s);rows.push(row);row=[];s='';if(rows.length>50000)throw Error('الملف يتجاوز ٥٠ ألف صف.');continue;}s+=c;
 }
 if(quoted)throw Error('الملف يحتوي على حقل CSV غير مغلق.');
 if(row.length||s)rows.push([...row,s]);
 if(rows.length>50000)throw Error('الملف يتجاوز ٥٠ ألف صف.');
 return rows;
}
export function prepare(rows,m={}){
 if(m.score===''||m.score===undefined)throw Error('اختر عمود الدرجة أولًا.');
 const ignored={blank:0,summary:0,missing:0,invalid:0,duplicates:0,conflict:0,withoutId:0};
 const accepted=[], slots=new Map();
 const get=(row,key)=>m[key]!==''&&m[key]!==undefined?row[Number(m[key])]:null;
 for(const row of rows.slice(Number(m.header)+1)){
  if(!row?.length||row.every(blank)){ignored.blank++;continue;}
  if(total(row)){ignored.summary++;continue;}
  const raw=get(row,'score');if(blank(raw)){ignored.missing++;continue;}
  const format=typeof raw==='string'?normalize(raw).match(/^(.+?)\s*\/\s*(.+)$/):null;
  const numerator=parseNumber(format?format[1]:raw);
  const denominator=format?parseNumber(format[2]):m.mode==='column'?parseNumber(get(row,'max')):m.mode==='constant'?parseNumber(m.constant):null;
  let value;
  if(numerator?.pct&&!format)value=numerator.value;
  else if(denominator&&!denominator.pct&&denominator.value>0&&numerator&&!numerator.pct)value=numerator.value/denominator.value*100;
  else if(!format&&numerator&&m.mode==='fraction')value=numerator.value*100;
  else if(!format&&numerator&&m.mode==='percent')value=numerator.value;
  if(!Number.isFinite(value)||value<0||value>100){ignored.invalid++;continue;}
  const id=code(get(row,'id')), grade=normalize(get(row,'grade')), section=normalize(get(row,'section')), skill=normalize(get(row,'skill'));
  const o={id,grade,section,skill,score:value};
  if(!id){ignored.withoutId++;accepted.push(o);continue;}
  const key=JSON.stringify([id,canon(skill)]);
  if(!slots.has(key)){slots.set(key,o);continue;}
  const old=slots.get(key);
  if(old&&old.score===value&&old.grade===grade&&old.section===section){ignored.duplicates++;continue;}
  ignored.conflict+=old?2:1;
  slots.set(key,null);
 }
 return {rows:[...accepted,...[...slots.values()].filter(Boolean)],ignored};
}
export const mean=rows=>rows.length?rows.reduce((s,r)=>s+r.score,0)/rows.length:null;
export function pair(left,right){
 const first=new Map(left.filter(x=>x.id).map(x=>[JSON.stringify([x.id,canon(x.skill)]),x]));
 const next=right.filter(x=>x.id);
 return next.flatMap(y=>{const x=first.get(JSON.stringify([y.id,canon(y.skill)]));return x?[{...y,before:x.score,delta:y.score-x.score}]:[];});
}
export function groups(rows,threshold){
 const keys=new Map();for(const r of rows){const key=r.skill||r.grade||r.section||'جميع النتائج';if(!keys.has(key))keys.set(key,[]);keys.get(key).push(r);}
 return [...keys].map(([name,arr])=>({name,n:arr.length,average:mean(arr),mastery:arr.filter(x=>x.score>=threshold).length})).sort((a,b)=>(a.mastery/a.n)-(b.mastery/b.n)||a.name.localeCompare(b.name,'ar'));
}
export function distribution(rows,key='score'){
 const ranges=[{label:'أقل من ٥٠',n:0},{label:'٥٠–٥٩',n:0},{label:'٦٠–٦٩',n:0},{label:'٧٠–٧٩',n:0},{label:'٨٠–٨٩',n:0},{label:'٩٠–١٠٠',n:0}];
 for(const r of rows){const v=r[key];if(Number.isFinite(v))ranges[Math.max(0,Math.min(5,Math.floor(v/10)-4))].n++;}
 return ranges;
}
export function csvCell(value){
 let s=String(value??'');if(typeof value==='string'&&/^(?:\s|[\u200b-\u200f\u202a-\u202e\ufeff])*[=+@-]/u.test(s))s="'"+s;
 return '"'+s.replace(/"/g,'""')+'"';
}
