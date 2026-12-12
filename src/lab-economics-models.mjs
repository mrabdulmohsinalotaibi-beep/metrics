import {normalize,parseNumber} from './core.mjs';
import {studentTwoSidedP as tp,student95Critical as tCritical} from './stat-lab-core.mjs';
const valid=(c,m)=>{if(!c)throw Error(m);};
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const dot=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s;};
const variance=a=>{const m=avg(a);return a.reduce((s,x)=>s+(x-m)**2,0)/(a.length-1);};
const numeric=v=>{const p=parseNumber(v);return p&&!p.pct&&Math.abs(p.value)<=1e12?p.value:null;};
const upperSolve=(R,a)=>{const x=new Float64Array(a.length);for(let i=a.length-1;i>=0;i--){let s=a[i];for(let j=i+1;j<a.length;j++)s-=R[i][j]*x[j];x[i]=s/R[i][i];}return x;};

// Center and scale regressors, then use re-orthogonalized QR; do not form X'X for fitting.
export function multipleOLS(rows,{y,predictors,infer=false}={}){
 valid(Number.isInteger(y)&&y>=0&&Array.isArray(predictors)&&predictors.length>=2&&predictors.length<=10&&predictors.every(i=>Number.isInteger(i)&&i>=0)&&new Set([y,...predictors]).size===predictors.length+1,'اختر ناتجًا رقميًا ومن متغيرين إلى عشرة متغيرات تفسيرية مختلفة.');
 const usable=[];for(const row of rows){const a=[y,...predictors].map(i=>numeric(row[i]));if(a.every(v=>v!==null))usable.push(a);}
 const n=usable.length,p=predictors.length+1,df=n-p;
 valid(df>=2,'عدد الصفوف الكاملة غير كافٍ بالنسبة إلى عدد متغيرات النموذج.');
 const mu=Array.from({length:p},(_,j)=>usable.reduce((s,a)=>s+a[j],0)/n);
 const yy=Float64Array.from(usable,r=>r[0]-mu[0]),tss=dot(yy,yy);
 valid(tss>0,'عمود النتيجة ثابت، فلا يمكن تفسير التباين.');
 const z=[new Float64Array(n).fill(1)],scale=[1],sq=Math.sqrt(n);
 for(let j=1;j<p;j++){const c=Float64Array.from(usable,r=>r[j]-mu[j]),s=Math.sqrt(dot(c,c)/n);valid(s>0,'أحد المتغيرات التفسيرية ثابت؛ أزله من النموذج.');scale[j]=s;for(let i=0;i<n;i++)c[i]/=s;z.push(c);}
 const R=Array.from({length:p},()=>new Float64Array(p)),Q=[];
 for(let j=0;j<p;j++){const v=Float64Array.from(z[j]);for(let pass=0;pass<2;pass++)for(let k=0;k<j;k++){const c=dot(Q[k],v);R[k][j]+=c;for(let i=0;i<n;i++)v[i]-=c*Q[k][i];}
  const l=Math.sqrt(dot(v,v));valid(l>sq*1e-8,'المتغيرات التفسيرية مكررة أو شديدة الترابط؛ أزل المتغير المتداخل.');
  R[j][j]=l;for(let i=0;i<n;i++)v[i]/=l;Q.push(v);
 }
 const b=upperSolve(R,Q.map(q=>dot(q,yy))),rinv=Array.from({length:p},()=>new Float64Array(p));
 for(let j=0;j<p;j++){const e=new Float64Array(p);e[j]=1;const s=upperSolve(R,e);for(let i=0;i<p;i++)rinv[i][j]=s[i];}
 const theta=[mu[0]+b[0],...Array.from({length:p-1},(_,i)=>b[i+1]/scale[i+1])];
 for(let j=1;j<p;j++)theta[0]-=theta[j]*mu[j];
 // A maps standardized coefficients to input units. Apply A R^-1 directly to each score vector for the HC3 diagonal.
 const invRaw=rinv.map((r,i)=>Float64Array.from(r,v=>v/scale[i]));
 for(let j=1;j<p;j++)for(let k=0;k<p;k++)invRaw[0][k]-=mu[j]*invRaw[j][k];
 const sseParts=[],fit=[],leverage=[],influences=Array.from({length:p},()=>0);let highLeverage=0,maxLeverage=0,unstable=false;
 for(let i=0;i<n;i++){let pred=0,h=0;for(let j=0;j<p;j++){pred+=z[j][i]*b[j];h+=Q[j][i]**2;}
  const e=yy[i]-pred;fit.push({fitted:mu[0]+pred,residual:e});sseParts.push(e*e);leverage.push(h);maxLeverage=Math.max(maxLeverage,h);if(h>2*p/n)highLeverage++;
  if(1-h<=1e-9){unstable=true;continue;}
  for(let j=0;j<p;j++){let influence=0;for(let k=0;k<p;k++)influence+=invRaw[j][k]*Q[k][i];influences[j]+=(e*influence/(1-h))**2;}
 }
 const sse=sseParts.reduce((s,e)=>s+e,0),rmse=Math.sqrt(sse/df);
 const r2=1-sse/tss,adjustedR2=1-(1-r2)*(n-1)/df;
 const cook=rmse>0?leverage.filter((h,i)=>h<1&&sseParts[i]*h/(p*rmse**2*(1-h)**2)>4/n).length:0;
 const modelInference=infer&&df>=8&&!unstable&&sse/tss>1e-24,crit=modelInference?tCritical(df):null;
 const coeff=theta.map((value,j)=>{const vif=j?Math.max(1,n*dot(rinv[j],rinv[j])):null,
   se=modelInference&&influences[j]>0?Math.sqrt(influences[j]):null;
  return {value,vif,se,p:se?tp(value/se,df):null,ci:se?[value-crit*se,value+crit*se]:null};
 });
 // Report grouped residuals only: no unit IDs or row-level fitted/predicted values retained.
 fit.sort((a,b)=>a.fitted-b.fitted);
 const groupCount=Math.min(10,Math.floor(n/4)),residualBins=Array.from({length:groupCount},(_,j)=>{
  const g=fit.slice(Math.floor(n*j/groupCount),Math.floor(n*(j+1)/groupCount));
  return {fitted:avg(g.map(r=>r.fitted)),residual:avg(g.map(r=>r.residual)),rmse:Math.sqrt(avg(g.map(r=>r.residual**2))),n:g.length};
 });
 const noInference=!infer?'لم يُؤكّد استقلال المشاهدات.':df<8?'درجات الحرية أقل من ٨.':unstable?'إحدى المشاهدات ذات نفوذ مرتفع جدًا.':!modelInference?'الملاءمة شبه تامة؛ لا نقدّر عدم اليقين هنا.':null;
 return {n,excluded:rows.length-n,df,coeff,r2,adjustedR2,rmse,highLeverage,maxLeverage,cook,residualBins,noInference};
}

const usableLabel=v=>v==null||v instanceof Date?'':normalize(v);
function keyPeriod(raw){
 if(raw instanceof Date){const y=raw.getUTCFullYear();return y>=1900&&y<=9999?{type:'month',k:y*12+raw.getUTCMonth(),label:y+'-'+String(raw.getUTCMonth()+1).padStart(2,'0')}:null;}
 const s=usableLabel(raw),m=s.match(/^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?$/);
 if(m){const y=+m[1],mo=+m[2],d=+(m[3]||1);return y>=1900&&y<=9999&&mo>=1&&mo<=12&&d>=1&&d<=new Date(Date.UTC(y,mo,0)).getUTCDate()?{type:'month',k:y*12+mo-1,label:y+'-'+String(mo).padStart(2,'0')}:null;}
 if(/^-?\d{1,9}$/.test(s))return {type:'numeric',k:Number(s),label:String(Number(s))};
 if(/^(قبل|قبلي|pre|before)$/i.test(s))return {type:'relative',k:0,label:'قبل'};
 if(/^(بعد|بعدي|post|after)$/i.test(s))return {type:'relative',k:1,label:'بعد'};
 return null;
}
export function didChoices(rows,{period,group}){
 const map=new Map(),groups=new Set(),type=new Set();
 for(const r of rows){const d=keyPeriod(r[period]),g=usableLabel(r[group]);if(g)groups.add(g);
  if(d){type.add(d.type);map.set(d.k,d.label);}
 }
 return {periods:type.size===1?[...map].sort((a,b)=>a[0]-b[0]):[],groups:[...groups].sort((a,b)=>a.localeCompare(b,'ar'))};
}
export function estimateDID(rows,{unit,period,group,outcome,firstPost,treated,infer=false}={}){
 valid([unit,period,group,outcome].every(i=>Number.isInteger(i)&&i>=0)&&new Set([unit,period,group,outcome]).size===4,'اختر أربعة أعمدة مختلفة: الوحدة والفترة والمجموعة والنتيجة.');
 valid(Number.isInteger(firstPost)&&treated,'حدد المجموعة التي طُبقت عليها السياسة وأول فترة بعدها.');
 const units=new Map(),times=new Map(),groups=new Set(),types=new Set();let excluded=0;
 for(const r of rows){const u=usableLabel(r[unit]),d=keyPeriod(r[period]),g=usableLabel(r[group]),y=numeric(r[outcome]);
  if(!u||!d||!g){excluded++;continue;}
  types.add(d.type);times.set(d.k,d.label);groups.add(g);
  if(!units.has(u))units.set(u,{group:g,vals:new Map()});
  const b=units.get(u);valid(b.group===g,'وحدة واحدة تنتقل بين المجموعات؛ هذا المسار يتطلب مجموعتين ثابتتين.');
  valid(!b.vals.has(d.k),'تكرر قياس الوحدة نفسها في الفترة نفسها. أزل التكرار أو جمّع القياسات قبل التحليل.');
  b.vals.set(d.k,y);if(y==null)excluded++;
 }
 valid(types.size===1,'استخدم صيغة فترات واحدة: أشهر، أعداد مرتبة، أو قبل/بعد.');
 valid(groups.size===2&&groups.has(treated),'يلزم مجموعتان بالضبط: مجموعة سياسة ومجموعة مقارنة.');
 valid(times.has(firstPost),'أول فترة بعد السياسة ليست موجودة بالبيانات.');
 const control=[...groups].find(x=>x!==treated),periods=[...times.keys()].sort((a,b)=>a-b),pre=periods.filter(x=>x<firstPost),post=periods.filter(x=>x>=firstPost);
 valid(pre.length&&post.length,'لا توجد بيانات قبل بداية السياسة وبعدها.');
 valid(periods.length<=120,'اختر نافذة من ١٢٠ فترة أو أقل لإجراء هذه المقارنة.');
 const full=[...units.values()].filter(u=>periods.every(k=>u.vals.get(k)!=null));
 const Tr=full.filter(x=>x.group===treated),Co=full.filter(x=>x.group===control);
 valid(Tr.length>=2&&Co.length>=2,'بعد الاستبعاد، تحتاج كل مجموعة وحدتين كاملتين على الأقل في كل الفترات.');
 const delta=z=>avg(post.map(p=>z.vals.get(p)))-avg(pre.map(p=>z.vals.get(p)));
 const da=Tr.map(delta),db=Co.map(delta),trChange=avg(da),coChange=avg(db),estimate=trChange-coChange;
 const series=periods.map(k=>({label:times.get(k),phase:k<firstPost?'قبل':'بعد',treated:avg(Tr.map(u=>u.vals.get(k))),control:avg(Co.map(u=>u.vals.get(k)))}));
 const prior=series.filter(x=>x.phase==='قبل'),preGap=prior.length>=2?(prior.at(-1).treated-prior.at(-1).control)-(prior[0].treated-prior[0].control):null;
 const a=variance(da)/Tr.length,b=variance(db)/Co.length,se=Math.sqrt(a+b);
 let uncertainty=null;
 const noInference=!infer?'لم يُؤكّد استقلال الوحدات عند مستوى تطبيق السياسة.':Math.min(Tr.length,Co.length)<10?'أقل من ١٠ وحدات مستقلة في إحدى المجموعتين.':!(se>0)?'تغيرات الوحدات ثابتة؛ لا يمكن تقدير عدم اليقين.':null;
 if(!noInference){const df=(a+b)**2/(a*a/(Tr.length-1)+b*b/(Co.length-1)),c=tCritical(df);uncertainty={df,se,p:tp(estimate/se,df),ci:[estimate-c*se,estimate+c*se]};}
 return {n:full.length,excludedRows:excluded,excludedUnits:units.size-full.length,treated,control,nt:Tr.length,nc:Co.length,firstPost:times.get(firstPost),nPre:pre.length,nPost:post.length,
  treatedBefore:avg(prior.map(r=>r.treated)),controlBefore:avg(prior.map(r=>r.control)),
  treatedAfter:avg(series.filter(r=>r.phase==='بعد').map(r=>r.treated)),controlAfter:avg(series.filter(r=>r.phase==='بعد').map(r=>r.control)),
  trChange,coChange,estimate,series,preGap,uncertainty,noInference};
}
function seeded(seed){
 valid(Number.isInteger(seed)&&seed>=0&&seed<=4294967295,'البذرة عدد صحيح من ٠ إلى ٤٢٩٤٩٦٧٢٩٥.');
 let s=seed>>>0;return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return (s+.5)/4294967296;};
}
const round=x=>Math.round(x*100)/100;
export function simulateOLS({n=120,seed=1488}={}){
 valid(Number.isInteger(n)&&n>=12&&n<=5000,'حجم عينة الانحدار من ١٢ إلى ٥٠٠٠ صف.');const r=seeded(seed);
 return {headers:['المبيعات','الإعلان','السعر','عدد الفروع'],rows:Array.from({length:n},()=>{
  const a=20+40*r(),b=10+15*r(),c=1+Math.floor(7*r()),e=(r()-.5)*(2+.13*a);
  return [round(120+2.5*a-3*b+7*c+e),round(a),round(b),c];})};
}
export function simulateDID({units=30,seed=1488,effect=10}={}){
 valid(Number.isInteger(units)&&units>=4&&units<=500&&Number.isFinite(effect)&&Math.abs(effect)<=1e8,'عدد الوحدات لكل مجموعة من ٤ إلى ٥٠٠، وأثر صالح.');
 const r=seeded(seed),rows=[];for(let g=0;g<2;g++)for(let u=0;u<units;u++){
  const base=60+g*18+8*(r()-.5);
  for(let k=0;k<8;k++){const level=base+3*k+(g&&k>=4?effect:0)+5*(r()-.5);
   rows.push(['SIM-'+g+'-'+(u+1),k+1,g?'مجموعة السياسة':'مجموعة المقارنة',round(level)]);}
 }return {headers:['الوحدة','الفترة','المجموعة','النتيجة'],rows};
}
