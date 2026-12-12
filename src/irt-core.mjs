import {normalize} from './core.mjs';

const Q=Array.from({length:31},(_,i)=>(i-15)*.32), W=Q.map(x=>Math.exp(-x*x/2)), sumW=W.reduce((x,y)=>x+y), LW=W.map(w=>Math.log(w/sumW));
const logit=x=>1/(1+Math.exp(-x)), soft=x=>Math.max(0,x)+Math.log1p(Math.exp(-Math.abs(x)));
export const irtLimits={rasch:80,two:200,items:40,rows:2500};
export function binaryMatrix(data,columns,groupColumn){
 if(columns.length<3||columns.length>irtLimits.items)throw Error('اختر من ٣ إلى ٤٠ فقرة؛ اختبار DIF يحتاج ٤ فقرات على الأقل.');
 if(data.rows.length>irtLimits.rows)throw Error('حد هذا المختبر ٢٥٠٠ صف. جهّز عينة مناسبة بدل حذف حالات انتقائيًا.');
 if(new Set(columns).size!==columns.length||columns.includes(groupColumn))throw Error('اختر أعمدة فقرات مختلفة عن عمود المجموعة.');
 const rows=[],groups=[],ordinals=[];let missing=0,invalid=0;
 for(const [index,r] of data.rows.entries()){
  const values=columns.map(j=>normalize(r[j]));
  if(values.some(x=>x!==''&&x!=='0'&&x!=='1')){invalid++;continue;}
  if(values.some(x=>x==='')){missing++;continue;}
  rows.push(Uint8Array.from(values,Number));groups.push(groupColumn==null?'':normalize(r[groupColumn]));ordinals.push(data.lineNumbers?.[index]??index+1);
 }
 return {rows,groups,ordinals,n:rows.length,missing,invalid,total:data.rows.length,labels:columns.map(j=>data.headers[j])};
}
function start(matrix,model){
 const rows=matrix.rows,n=rows.length,j=matrix.labels.length,totals=Array(j).fill(0);
 const patterns=new Map();
 for(const r of rows){
  const key=r.join(''),old=patterns.get(key);
  if(old)old.count++;else patterns.set(key,{r,count:1});
  for(let k=0;k<j;k++)totals[k]+=r[k];
 }
 if(n<(model==='2pl'?irtLimits.two:irtLimits.rasch))throw Error('عينة الاستجابات الكاملة أقل من الحد التشغيلي: '+(model==='2pl'?200:80)+' مشاركًا لهذا النموذج.');
 const good=totals.map((x,i)=>x>=5&&n-x>=5?i:-1).filter(i=>i>=0);
 if(good.length<3)throw Error('يلزم ثلاث فقرات على الأقل فيها خمس إجابات صحيحة وخمس خاطئة أو أكثر لكل فقرة.');
 const pats=[...patterns.values()].map(({r,count})=>({ones:good.flatMap((k,index)=>r[k]?[index]:[]),count}));
 const params=good.map(i=>({a:1,d:Math.log((totals[i]+.5)/(n-totals[i]+.5))}));
 return {good,pats,params,totals,n};
}
function expectation(pats,params,collect=true){
 const p=params.map(({a,d})=>Q.map(x=>d+a*x)), base=Q.map((_,q)=>LW[q]-p.reduce((v,z)=>v+soft(z[q]),0));
 const nn=new Float64Array(Q.length), successes=p.map(()=>new Float64Array(Q.length));
 const t=new Float64Array(Q.length);let ll=0;
 for(const {ones,count} of pats){
  let max=-Infinity;
  for(let q=0;q<Q.length;q++){let z=base[q];for(const k of ones)z+=p[k][q];t[q]=z;max=Math.max(max,z);}
  let s=0;for(let q=0;q<Q.length;q++)s+=t[q]=Math.exp(t[q]-max);
  ll+=(max+Math.log(s))*count;
  if(collect)for(let q=0;q<Q.length;q++){const w=t[q]*count/s;nn[q]+=w;for(const k of ones)successes[k][q]+=w;}
 }
 return {nn,successes,ll};
}
function update(current,nn,y,free){
 let {a,d}=current;
 const value=(a,d)=>Q.reduce((total,x,i)=>total+y[i]*(a*x+d)-nn[i]*soft(a*x+d),0);
 for(let iter=0;iter<20;iter++){
  let ga=0,gd=0,aa=0,ad=0,dd=0;
  Q.forEach((x,q)=>{const p=logit(a*x+d),e=y[q]-nn[q]*p,w=nn[q]*p*(1-p);ga+=e*x;gd+=e;aa+=w*x*x;ad+=w*x;dd+=w;});
  const det=aa*dd-ad*ad;
  if(dd<1e-10||free&&det<1e-10)break;
  const da=free?(dd*ga-ad*gd)/det:0,delta=free?(aa*gd-ad*ga)/det:gd/dd,old=value(a,d);
  if(Math.max(Math.abs(da),Math.abs(delta))<1e-7)break;
  let improved=false;
  for(let step=1;step>=1/1024;step/=2){
   const a1=Math.min(4,Math.max(.15,a+step*da)),d1=Math.min(7,Math.max(-7,d+step*delta));
   if(Math.max(Math.abs(a1-a),Math.abs(d1-d))<1e-8)return {a,d};
   if(value(a1,d1)>=old-1e-9){a=a1;d=d1;improved=true;break;}
  }
  if(!improved)break;
 }
 return {a,d};
}
export async function fitIRT(matrix,model='rasch',{yieldControl=()=>{},limit=250}={}){
 if(model!=='rasch'&&model!=='2pl')throw Error('نموذج غير مدعوم.');
 const {good,pats,totals,n,params:initial}=start(matrix,model);let params=initial,converged=false,last=-Infinity,iterations=0;
 for(let i=0;i<limit;i++){
  if(i%4===0)await yieldControl(i);
  const e=expectation(pats,params);
  if(!Number.isFinite(e.ll)||e.ll<last-1e-5)break;
  const next=params.map((v,j)=>update(v,e.nn,e.successes[j],model==='2pl'));
  const change=Math.max(...params.map((v,j)=>Math.max(Math.abs(v.a-next[j].a),Math.abs(v.d-next[j].d))));
  if(i>1&&change<3e-4&&e.ll-last<1e-6*n){converged=true;last=e.ll;iterations=i+1;break;}
  params=next;last=e.ll;iterations=i+1;
 }
 const items=matrix.labels.map((label,j)=>{
  const k=good.indexOf(j),p=params[k],boundary=p&&(Math.abs(p.d)>=6.999||model==='2pl'&&(p.a<=.151||p.a>=3.999));
  return {label,correct:totals[j],a:converged&&p&&!boundary?p.a:null,b:converged&&p&&!boundary?-p.d/p.a:null,status:k<0?'استجابات غير كافية في إحدى الفئتين':!converged?'لم يتقارب النموذج':boundary?'بلغ حد التقدير':'مقدّر'};
 });
 return {model,n,converged,iterations,loglik:converged?last:null,items};
}
// EAP estimates are local, on the same N(0,1) scale as the calibrated model.
export function irtAbilities(matrix,fit){
 if(!fit?.converged||fit.items.length!==matrix.labels.length||fit.items.some(x=>!Number.isFinite(x.a)||!Number.isFinite(x.b)))throw Error('لا تقدّر القدرات مع فقرات محجوبة أو نموذج غير متقارب.');
 const p=fit.items.map(({a,b})=>Q.map(x=>a*(x-b))), base=Q.map((_,q)=>LW[q]-p.reduce((v,z)=>v+soft(z[q]),0));
 const out=[];
 for(const [index,r] of matrix.rows.entries()){
  const logs=base.map((z,q)=>r.reduce((v,y,i)=>v+y*p[i][q],z)), max=Math.max(...logs);
  const weights=logs.map(x=>Math.exp(x-max)),mass=weights.reduce((a,b)=>a+b);
  const theta=Q.reduce((v,x,i)=>v+x*weights[i],0)/mass;
  const sd=Math.sqrt(Q.reduce((v,x,i)=>v+(x-theta)**2*weights[i],0)/mass);
  out.push({row:matrix.ordinals?.[index]??index+1,theta,sd});
 }
 return out;
}
const erfc=x=>{const t=1/(1+.3275911*x);return Math.min(1,Math.max(0,(((((1.061405429*t-1.453152027)*t+1.421413741)*t-.284496736)*t+.254829592)*t)*Math.exp(-x*x)));};
export function mhDif(matrix,reference,focal){
 if(!reference||!focal||reference===focal)throw Error('اختر مجموعتين مختلفتين من عمود المجموعة.');
 const {rows,groups,labels}=matrix,j=labels.length;
 if(j<4)throw Error('تحليل DIF يحتاج أربع فقرات على الأقل.');
 const chosen=rows.flatMap((r,i)=>groups[i]===reference||groups[i]===focal?[{r,g:groups[i]===reference?0:1,total:r.reduce((x,y)=>x+y,0)}]:[]);
 const nr=chosen.filter(r=>!r.g).length,nf=chosen.length-nr;
 if(nr<30||nf<30)throw Error('يلزم ٣٠ استجابة كاملة على الأقل في كل مجموعة؛ العينة الأكبر أدق.');
 return {n:chosen.length,nr,nf,excluded:rows.length-chosen.length,items:labels.map((label,k)=>{
  const bins=Array.from({length:j},()=>[0,0,0,0]);
  for(const {r,g,total} of chosen)bins[total-r[k]][2*g+Number(!r[k])]++;
  let top=0,bottom=0,dev=0,var0=0,overlap=0,strata=0,usedR=0,usedF=0;
  for(const [a,b,c,d] of bins){
   const ar=a+b,fr=c+d,correct=a+c,wrong=b+d,n=ar+fr;
   if(!ar||!fr||!correct||!wrong||n<=1)continue;
   top+=a*d/n;bottom+=b*c/n;dev+=a-ar*correct/n;var0+=ar*fr*correct*wrong/(n*n*(n-1));strata++;overlap+=n;usedR+=ar;usedF+=fr;
  }
  if(!top||!bottom||!var0||strata<2||usedR<10||usedF<10)return {label,or:null,delta:null,chi2:null,p:null,overlap,strata,status:'طبقات مشتركة أو خلايا غير كافية'};
  const chi2=Math.max(0,Math.abs(dev)-.5)**2/var0, or=top/bottom;
  return {label,or,delta:-2.35*Math.log(or),chi2,p:erfc(Math.sqrt(chi2/2)),overlap,strata,status:'مقدّر'};
 })};
}
export function irtDemo(n=650){
 let state=45;
 const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return (state+.5)/4294967296;};
 const a=[.75,1,1.25,1.5,1.05,.9,1.3,1.1],b=[-1.3,-.9,-.6,-.1,.25,.6,.9,1.2];
 const rows=Array.from({length:n},(_,i)=>{
  const theta=Math.sqrt(-2*Math.log(random()))*Math.cos(2*Math.PI*random()),f=Boolean(i%2);
  return [f?'مقارنة':'مرجعية',...a.map((v,j)=>Number(random()<logit(v*(theta-b[j])-(j===4&&f?1.35:0))))];
 });
 return {headers:['المجموعة',...a.map((_,j)=>'فقرة '+(j+1))],rows,label:'مثال اصطناعي؛ الفقرة الخامسة تتضمن فرقًا مصطنعًا بين المجموعتين'};
}
