// Gaussian ML common-factor estimation via the EM updates of Rubin & Thayer (1982),
// DOI 10.1007/BF02293851. This is not PCA, ordinal CFA, or WLSMV.
const zero=(r,c)=>Array.from({length:r},()=>Array(c).fill(0));
const eye=n=>zero(n,n).map((row,i)=>{row[i]=1;return row;});
const tr=a=>a[0].map((_,j)=>a.map(row=>row[j]));
const mul=(a,b)=>a.map(row=>b[0].map((_,j)=>row.reduce((s,v,k)=>s+v*b[k][j],0)));
const add=(a,b)=>a.map((row,i)=>row.map((v,j)=>v+b[i][j]));
const sub=(a,b)=>a.map((row,i)=>row.map((v,j)=>v-b[i][j]));
function chol(a){
 const n=a.length,L=zero(n,n);let logdet=0;
 for(let i=0;i<n;i++)for(let j=0;j<=i;j++){
  let v=a[i][j];for(let k=0;k<j;k++)v-=L[i][k]*L[j][k];
  if(i===j){if(!Number.isFinite(v)||v<1e-11)throw Error('مصفوفة الارتباط مفردة أو شبه مفردة. راجع البنود الثابتة أو المكررة.');L[i][j]=Math.sqrt(v);logdet+=Math.log(v);}
  else L[i][j]=v/L[j][j];
 }
 function solve(B){
  const x=zero(n,B[0].length);
  for(let i=0;i<n;i++) for(let j=0;j<B[0].length;j++){let v=B[i][j];for(let k=0;k<i;k++)v-=L[i][k]*x[k][j];x[i][j]=v/L[i][i];}
  for(let i=n-1;i>=0;i--)for(let j=0;j<B[0].length;j++){let v=x[i][j];for(let k=i+1;k<n;k++)v-=L[k][i]*x[k][j];x[i][j]=v/L[i][i];}
  return x;
 }
 return {solve,logdet};
}
export function symmetricEigen(S) {
 const n=S.length,A=S.map(r=>[...r]),V=eye(n);
 for(let iter=0;iter<80*n*n;iter++){
  let m=0,p=0,q=1;
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(Math.abs(A[i][j])>m){m=Math.abs(A[i][j]);p=i;q=j;}
  if(m<1e-12)return Array.from({length:n},(_,i)=>({value:A[i][i],vector:V.map(r=>r[i])})).sort((a,b)=>b.value-a.value);
  const angle=.5*Math.atan2(2*A[p][q],A[q][q]-A[p][p]),c=Math.cos(angle),s=Math.sin(angle),a=A[p][p],b=A[q][q],w=A[p][q];
  for(let i=0;i<n;i++)if(i!==p&&i!==q){const x=A[i][p],y=A[i][q];A[i][p]=A[p][i]=c*x-s*y;A[i][q]=A[q][i]=s*x+c*y;}
  A[p][p]=c*c*a+s*s*b-2*c*s*w;A[q][q]=s*s*a+c*c*b+2*c*s*w;A[p][q]=A[q][p]=0;
  for(const row of V){const x=row[p],y=row[q];row[p]=c*x-s*y;row[q]=s*x+c*y;}
 }
 throw Error('تعذر استخراج القيم الذاتية بدقة.');
}
const implied=(L,P)=>mul(L,tr(L)).map((row,i)=>row.map((x,j)=>x+(i===j?P[i]:0)));
function discrepancy(S,model,logS){
 const d=chol(model),sol=d.solve(S);
 return Math.max(0,d.logdet-logS+sol.reduce((s,row,i)=>s+row[i],0)-S.length);
}
const floor=.005;
export function mlFitCorrelation(S,k) {
 const p=S.length,logS=chol(S).logdet,eig=symmetricEigen(S),I=eye(k),candidates=[];
 for(const initialUnique of [.34,.63,.82]){
  let L=Array.from({length:p},(_,i)=>eig.slice(0,k).map(e=>e.vector[i]*Math.sqrt(Math.max(.02,e.value-initialUnique))));
  let P=L.map(r=>Math.max(.08,1-r.reduce((s,v)=>s+v*v,0)));
  let last=Infinity,converged=false,iterations=0;
  for(let iter=0;iter<2200;iter++){
   iterations=iter+1;
   const LP=L.map((r,i)=>r.map(x=>x/P[i])),M=add(I,mul(tr(L),LP));
   const B=chol(M).solve(tr(LP));const SB=mul(S,tr(B));
   const E=add(sub(I,mul(B,L)),mul(B,SB));
   const nextL=tr(chol(E.map((row,i)=>row.map((v,j)=>(v+E[j][i])/2))).solve(tr(SB)));
   const nextP=nextL.map((row,i)=>Math.max(floor,1-row.reduce((s,v,j)=>s+v*SB[i][j],0)));
   const diff=nextL.reduce((m,row,i)=>Math.max(m,...row.map((v,j)=>Math.abs(v-L[i][j])),Math.abs(nextP[i]-P[i])),0);
   L=nextL;P=nextP;
   if(iter%5===4&&diff<.00015){const f=discrepancy(S,implied(L,P),logS);if(Math.abs(last-f)<1e-9){converged=true;break;}last=f;}
  }
  const model=implied(L,P);candidates.push({L,P,model,f:discrepancy(S,model,logS),converged,iterations});
 }
 const best=candidates.sort((a,b)=>a.f-b.f)[0];
 if(!best.converged)throw Error('النموذج لم يتقارب؛ لا يُعرض تقدير غير مستقر. جرّب عدد عوامل مختلفًا أو راجع البنود.');
 const {L,P,model,f,iterations}=best;
 return {L,P,model,f,eig,logS,iterations,boundary:P.some(v=>v<=floor+.00005)};
}
export function rotateVarimax(L) {
 const p=L.length,k=L[0].length;
 const norms=L.map(r=>Math.hypot(...r)||1),A=L.map((r,i)=>r.map(v=>v/norms[i]));
 if(k>1)for(let iter=0;iter<100;iter++){
  let largest=0;
  for(let a=0;a<k;a++)for(let b=a+1;b<k;b++){
   let su=0,sv=0,suu=0,svv=0,suv=0;
   for(const row of A){const x=row[a],y=row[b],u=x*x-y*y,v=2*x*y;su+=u;sv+=v;suu+=u*u;svv+=v*v;suv+=u*v;}
   const alpha=.25*Math.atan2(2*(suv-su*sv/p),(suu-su*su/p)-(svv-sv*sv/p));
   if(Math.abs(alpha)<1e-7)continue;
   const c=Math.cos(alpha),s=Math.sin(alpha);largest=Math.max(largest,Math.abs(alpha));
   for(const row of A){const x=row[a],y=row[b];row[a]=c*x+s*y;row[b]=-s*x+c*y;}
  }
  if(largest<1e-6)break;
 }
 const R=A.map((r,i)=>r.map(v=>v*norms[i]));
 const columns=tr(R).map(a=>{
  const peak=a.reduce((m,v)=>Math.abs(v)>Math.abs(m)?v:m,0);
  return {values:peak<0?a.map(x=>-x):a,ss:a.reduce((s,v)=>s+v*v,0)};
 }).sort((a,b)=>b.ss-a.ss);
 return tr(columns.map(x=>x.values));
}
// Regularized upper incomplete gamma for the chi-square survival probability.
const G=[676.5203681218851,-1259.1392167224028,771.3234287776531,-176.6150291621406,12.507343278686905,-.13857109526572012,9.984369578019572e-6,1.5056327351493116e-7];
function lg(z){z--;let x=.99999999999980993;for(let i=0;i<G.length;i++)x+=G[i]/(z+i+1);const t=z+7.5;return .5*Math.log(2*Math.PI)+(z+.5)*Math.log(t)-t+Math.log(x);}
const clamp=p=>Math.max(0,Math.min(1,p));
function gammaQ(a,x){
 if(x===0)return 1;
 const wt=Math.exp(a*Math.log(x)-x-lg(a));
 if(x<a+1){let v=1/a,r=v;for(let i=1;i<10000;i++){v*=x/(a+i);r+=v;if(Math.abs(v)<Math.abs(r)*1e-13)return clamp(1-wt*r);}}
 else {let b=x+1-a,c=1e300,d=1/b,h=d;for(let i=1;i<10000;i++){const v=-i*(i-a);b+=2;d=1/Math.max(1e-300,b+v*d);c=Math.max(1e-300,b+v/c);const f=d*c;h*=f;if(Math.abs(f-1)<1e-13)return clamp(wt*h);}}
 throw Error('لم يتقارب تقريب توزيع كاي تربيع.');
}
export function factorSurvey(complete,{mode,k=1}) {
 if(!['efa','cfa'].includes(mode))throw Error('حدّد نوع التحليل العاملي.');
 const n=complete.length,p=complete[0]?.length??0;
 if(p<3||p>30||n<Math.max(20,p+2)||complete.some(row=>row.length!==p||row.some(x=>!Number.isFinite(x))))throw Error('التحليل العاملي يحتاج ٣ إلى ٣٠ بندًا و٢٠ استجابة مكتملة على الأقل، على أن يكون عدد الأفراد أكبر من عدد البنود باثنين على الأقل.');
 if(mode==='cfa')k=1;
 if(!Number.isInteger(k)||k<1||k>6||k>=p)throw Error('اختر عدد عوامل صحيحًا من ١ إلى ٦ وأقل من عدد البنود.');
 const df=((p-k)**2-p-k)/2;
 if(df<0||(mode==='efa'&&df===0))throw Error('عدد العوامل كبير بالنسبة لعدد البنود؛ النموذج غير معرّف أو لا يترك درجات حرية. اختر عوامل أقل أو بنودًا أكثر.');
 const means=Array(p).fill(0);for(const row of complete)row.forEach((v,i)=>means[i]+=v/n);
 const cov=zero(p,p);
 for(const row of complete)for(let i=0;i<p;i++)for(let j=0;j<=i;j++)cov[i][j]+=(row[i]-means[i])*(row[j]-means[j])/(n-1);
 const sd=cov.map((row,i)=>Math.sqrt(row[i]));if(sd.some(x=>x<1e-9))throw Error('أحد البنود بلا تباين. استبعد البند الثابت قبل التحليل.');
 const S=cov.map((row,i)=>row.map((v,j)=>i===j?1:(i>=j?v:cov[j][i])/(sd[i]*sd[j])));
 const fit=mlFitCorrelation(S,k),L=rotateVarimax(fit.L),f=fit.f;
 const df0=p*(p-1)/2,ch=(n-1)*f,ch0=(n-1)*-fit.logS;
 const stdSq=S.reduce((sum,r,i)=>sum+r.reduce((s,x,j)=>j<=i?s+(x-fit.model[i][j])**2:s,0),0);
 const srmr=Math.sqrt(stdSq/(p*(p+1)/2));
 const lambda=L.map((row,i)=>row[0]*sd[i]),s=sum(lambda),variation=fit.P.reduce((t,x,i)=>t+x*sd[i]**2,0);
 const cfiDen=Math.max(ch-df,ch0-df0,0),pValue=mode==='cfa'&&df>0&&!fit.boundary?gammaQ(df/2,ch/2):null;
 const omega=mode==='cfa'&&!fit.boundary&&(pValue===null||pValue>=.05)?s*s/(s*s+variation):null;
 return {mode,k,n,p,df,f,chiSquare:mode==='cfa'&&df>0&&!fit.boundary?ch:null,pValue,rmsea:mode==='cfa'&&df>0&&!fit.boundary?Math.sqrt(Math.max(0,(ch/df-1)/(n-1))):null,cfi:mode==='cfa'&&df>0&&!fit.boundary&&cfiDen>0?clamp(1-Math.max(ch-df,0)/cfiDen):null,srmr,omega,boundary:fit.boundary,
  lowSample:n<Math.max(60,5*p),loadings:L,unique:fit.P,eigenvalues:fit.eig.map(e=>e.value)};
}
const sum=a=>a.reduce((s,v)=>s+v,0);
