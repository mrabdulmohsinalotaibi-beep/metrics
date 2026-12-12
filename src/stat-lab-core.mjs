// Local statistical laboratory: deterministic simulations and complete-case inference.
export const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const ss=(a,m=avg(a))=>a.reduce((s,x)=>s+(x-m)**2,0);
const vari=a=>ss(a)/(a.length-1);
export function summary(a){
 if(!a.length)throw Error('ما فيه قيم رقمية صالحة.');
 const s=[...a].sort((x,y)=>x-y),q=p=>{const x=(s.length-1)*p,i=Math.floor(x);return s[i]+(s[Math.ceil(x)]-s[i])*(x-i);};
 return {n:a.length,mean:avg(a),sd:a.length>1?Math.sqrt(vari(a)):null,min:s[0],q1:q(.25),median:q(.5),q3:q(.75),max:s.at(-1)};
}
const lanc=[676.5203681218851,-1259.1392167224028,771.3234287776531,-176.6150291621406,12.507343278686905,-.13857109526572012,9.984369578019572e-6,1.5056327351493116e-7];
function lg(z){if(z<.5)return Math.log(Math.PI/Math.sin(Math.PI*z))-lg(1-z);z--;let x=.99999999999980993;for(let i=0;i<lanc.length;i++)x+=lanc[i]/(z+i+1);let t=z+7.5;return .5*Math.log(2*Math.PI)+(z+.5)*Math.log(t)-t+Math.log(x);}
function cf(a,b,x){let c=1,d=1-(a+b)*x/(a+1);const tiny=1e-300;const pin=z=>Math.abs(z)<tiny?tiny:z;d=1/pin(d);let h=d;for(let m=1;m<=500;m++){let j=2*m;for(const [j0,v] of [m*(b-m)*x/((a+j-1)*(a+j)),-(a+m)*(a+b+m)*x/((a+j)*(a+j+1))].entries()){d=1/pin(1+v*d);c=pin(1+v/c);const delta=d*c;h*=delta;if(j0===1&&Math.abs(delta-1)<2e-13)return h;}}throw Error('لم يتقارب الحساب الإحصائي.');}
const prob=p=>Math.max(0,Math.min(1,p));
function beta(x,a,b){if(x<=0)return 0;if(x>=1)return 1;const k=Math.exp(lg(a+b)-lg(a)-lg(b)+a*Math.log(x)+b*Math.log1p(-x));return prob(x<(a+1)/(a+b+2)?k*cf(a,b,x)/a:1-k*cf(b,a,1-x)/b);}
function gammaQ(a,x){if(x<=0)return 1;const wt=Math.exp(a*Math.log(x)-x-lg(a));if(x<a+1){let v=1/a,r=v;for(let i=1;i<10000;i++){v*=x/(a+i);r+=v;if(Math.abs(v)<Math.abs(r)*1e-13)return prob(1-wt*r);}}else{let b=x+1-a,c=1e300,d=1/b,h=d;for(let i=1;i<10000;i++){const v=-i*(i-a);b+=2;d=1/Math.max(1e-300,b+v*d);c=Math.max(1e-300,b+v/c);const z=d*c;h*=z;if(Math.abs(z-1)<1e-13)return prob(wt*h);}}throw Error('لم يتقارب حساب كاي تربيع.');}
const tp=(t,d)=>beta(d/(d+t*t),d/2,.5);
const crit=d=>{let lo=0,hi=64;for(let i=0;i<65;i++){let m=(lo+hi)/2;if(tp(m,d)>.05)lo=m;else hi=m;}return (lo+hi)/2;};
const ci=(est,se,df)=>[est-crit(df)*se,est+crit(df)*se];
const enough=(p,msg)=>{if(!p)throw Error(msg);};
export function analyze(kind,raw,targets){
 const get=(r,i)=>targets.number(r[i]),cat=(r,i)=>targets.category(r[i]);
 const {x,y}=targets, data=[],groups=new Map(), cats=new Map();let used=0;
 for(const row of raw){const a=get(row,x);if(kind==='describe'){if(a!==null){data.push([a]);used++;}}else if(kind==='paired'||kind==='correlation'){const b=get(row,y);if(a!==null&&b!==null){data.push([a,b]);used++;}}else if(kind==='welch'||kind==='anova'){const b=cat(row,y);if(a!==null&&b){if(!groups.has(b))groups.set(b,[]);groups.get(b).push(a);used++;}}else if(kind==='chi'){const a=cat(row,x),b=cat(row,y);if(a&&b){if(!cats.has(a))cats.set(a,new Map());const m=cats.get(a);m.set(b,(m.get(b)||0)+1);used++;}}}
 const z={kind,used,excluded:raw.length-used};
 if(kind==='describe'){const a=data.map(p=>p[0]);return {...z,s:summary(a),data:a};}
 if(kind==='paired'){enough(used>=3,'اختبار العينات المرتبطة يحتاج ٣ أزواج كاملة على الأقل.');const d=data.map(([a,b])=>b-a),m=avg(d),sd=Math.sqrt(vari(d));enough(sd>0,'فروق الأزواج ثابتة؛ لا يمكن حساب اختبار t.');const se=sd/Math.sqrt(used),df=used-1,t=m/se;return {...z,t,df,p:tp(t,df),effect:m/sd,delta:m,ci:ci(m,se,df),data:d,means:[avg(data.map(a=>a[0])),avg(data.map(a=>a[1]))]};}
 if(kind==='welch'||kind==='anova'){
  const entries=[...groups].sort(([a],[b])=>a.localeCompare(b,'ar'));
  enough(kind==='welch'?entries.length===2:entries.length>=3&&entries.length<=15,kind==='welch'?'اختر عمود مجموعة فيه مجموعتان بالضبط.':'اختر من ٣ إلى ١٥ مجموعة.');
  enough(entries.every(([,a])=>a.length>=2),'كل مجموعة تحتاج قيمتين رقميتين على الأقل.');
  const rows=entries.map(([name,a])=>({name,...summary(a)}));
  if(kind==='welch'){const [a,b]=entries.map(x=>x[1]),v1=vari(a)/a.length,v2=vari(b)/b.length,se=Math.sqrt(v1+v2);
   enough(se>0,'تباين المجموعتين صفر؛ لا يمكن حساب اختبار ويلش.');
   const df=(v1+v2)**2/(v1*v1/(a.length-1)+v2*v2/(b.length-1)),m=avg(b)-avg(a),t=m/se;
   return {...z,rows,t,df,p:tp(t,df),delta:m,ci:ci(m,se,df)};
  }
  const m=rows.reduce((s,r)=>s+r.mean*r.n,0)/used,k=rows.length,between=rows.reduce((s,r)=>s+r.n*(r.mean-m)**2,0),within=entries.reduce((s,[,a])=>s+ss(a),0);
  enough(within>0,'التباين داخل المجموعات صفر؛ لا يمكن حساب ANOVA.');
  const d1=k-1,d2=used-k,f=(between/d1)/(within/d2);
  return {...z,rows,f,df:d1,df2:d2,p:beta(d2/(d2+d1*f),d2/2,d1/2),effect:between/(between+within)};
 }
 if(kind==='correlation'){
  enough(used>=4,'الارتباط والانحدار يحتاجان أربعة أزواج كاملة على الأقل.');
  const a=data.map(r=>r[0]),b=data.map(r=>r[1]),mx=avg(a),my=avg(b),sx=ss(a,mx),sy=ss(b,my);enough(sx>0&&sy>0,'أحد العمودين ثابت؛ لا يمكن تقدير الارتباط.');
  const cov=data.reduce((s,[x,y])=>s+(x-mx)*(y-my),0),r=Math.max(-1,Math.min(1,cov/Math.sqrt(sx*sy))),df=used-2,b1=cov/sx,b0=my-b1*mx;
  const err=data.reduce((s,[x,y])=>s+(y-(b0+b1*x))**2,0),se=Math.sqrt(err/df/sx);
  return {...z,data,r,r2:r*r,b0,b1,df,p:Math.abs(r)===1?0:tp(r*Math.sqrt(df/(1-r*r)),df),ci:ci(b1,se,df)};
 }
 if(kind==='chi'){const labels=[...cats.keys()],cols=[...new Set([...cats.values()].flatMap(c=>[...c.keys()]))];enough(labels.length>=2&&cols.length>=2&&labels.length<=12&&cols.length<=12,'كل متغير فئوي يحتاج من فئتين إلى ١٢ فئة.');const rows=labels.map(name=>cols.map(v=>cats.get(name).get(v)||0)),ct=cols.map((_,j)=>rows.reduce((s,r)=>s+r[j],0));let f=0,low=0,min=Infinity;for(const row of rows){const rt=row.reduce((s,x)=>s+x,0);row.forEach((v,j)=>{const e=rt*ct[j]/used;min=Math.min(min,e);low+=e<5;f+=(v-e)**2/e;});}const df=(labels.length-1)*(cols.length-1),valid=min>=1&&low/(labels.length*cols.length)<=.2;return {...z,labels,cols,rows,f,df,p:valid?gammaQ(df/2,f/2):null,min,low,effect:Math.sqrt(f/(used*Math.min(labels.length-1,cols.length-1)))};}
 throw Error('اختر أسلوب التحليل.');
}
export function simulate({n,seed,design,mean,sd,signal}){
 enough(Number.isInteger(n)&&n>=10&&n<=5000&&Number.isInteger(seed)&&seed>=0&&seed<=4294967295&&Number.isFinite(mean)&&Math.abs(mean)<=100000&&sd>0&&sd<=10000&&Number.isFinite(signal)&&Math.abs(signal)<=10000,'راجع حجم العينة والبذرة وحدود إعدادات التوليد.');
 let s=seed>>>0;const rnd=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return (s+.5)/4294967296;};const norm=()=>Math.sqrt(-2*Math.log(rnd()))*Math.cos(2*Math.PI*rnd());
 const num=x=>Math.round(x*100)/100, rows=[];
 const headers=design==='paired'?['معرف افتراضي','قبلي','بعدي']:design==='correlation'?['معرف افتراضي','المتغير س','المتغير ص']:design==='chi'?['معرف افتراضي','المجموعة','الاستجابة']:design==='describe'?['معرف افتراضي','القيمة']:['معرف افتراضي','القيمة','المجموعة'];
 for(let i=0;i<n;i++){const a=norm(),b=norm(),x=mean+sd*a,id='SIM-'+String(i+1).padStart(5,'0'),g=i%(design==='anova'?3:2),group=['أ','ب','ج'][g];let r;
  if(design==='paired')r=[id,num(x),num(x+signal+.65*sd*b)];
  else if(design==='correlation'){const rho=Math.max(-.99,Math.min(.99,signal));r=[id,num(x),num(mean+sd*(rho*a+Math.sqrt(1-rho*rho)*b))];}
  else if(design==='chi'){const p=Math.max(.02,Math.min(.98,.5+(g===0?-.5:.5)*signal));r=[id,group,rnd()<p?'نعم':'لا'];}
  else if(design==='describe')r=[id,num(x)];
  else r=[id,num(x+signal*g),group]; rows.push(r);
 }return {headers,rows};
}export const studentTwoSidedP=tp;
export const student95Critical=crit;
