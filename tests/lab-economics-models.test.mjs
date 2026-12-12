import test from 'node:test';
import assert from 'node:assert/strict';
import {multipleOLS,didChoices,estimateDID,simulateOLS,simulateDID} from '../src/lab-economics-models.mjs';
const near=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<=t,JSON.stringify({a,b,t}));
const x=[[-2,4],[-1,1],[0,5],[1,1],[2,8],[3,6],[4,9],[5,3],[6,6],[7,2],[8,12],[9,2],[10,1],[12,3]];
const y=[3.2,-.1,3.3,5.7,-.4,9.6,7.2,13,14.1,18.2,8.1,19.2,21.8,23.4];
const rows=y.map((v,i)=>[v,...x[i]]);
test('multiple OLS standardized QR and HC3 match NumPy lstsq/sandwich × SciPy t',()=>{
 const a=multipleOLS(rows,{y:0,predictors:[1,2],infer:true});
 const refs=[[6.3839138998989045,2.1820011025014465,.013795736971856251,1.581361853989626,11.186465945808184],
 [1.6568891714941336,.20205195512892957,.000005159446723237002,1.212175816687858,2.1016025263004092],
 [-.7796143107017344,.2980515421210868,.024011994992839,-1.4356213318526745,-.12360728955079425]];
 a.coeff.forEach((c,i)=>[c.value,c.se,c.p,...c.ci].forEach((v,j)=>near(v,refs[i][j])));
 near(a.r2,.9151186154598258);near(a.rmse,2.523198019862049);near(a.coeff[1].vif,1.000028082224754);assert.equal(a.cook,2);
});
test('OLS invariant to centering and standardizing predictor with a large offset',()=>{
 const a=multipleOLS(rows,{y:0,predictors:[1,2]});
 const shifted=rows.map(r=>[r[0]+1e6,r[1]*1e-3+1e5,r[2]]);
 const b=multipleOLS(shifted,{y:0,predictors:[1,2]});
 near(a.coeff[1].value,b.coeff[1].value*1e-3,1e-7);near(a.coeff[2].value,b.coeff[2].value,1e-7);near(a.r2,b.r2,1e-7);assert.equal(b.coeff[1].se,null);
});
test('OLS rejects perfect collinearity/constants and excludes blank rather than setting zero',()=>{
 assert.throws(()=>multipleOLS(rows.map(r=>[r[0],r[1],2*r[1]]),{y:0,predictors:[1,2]}),/الترابط/);
 assert.throws(()=>multipleOLS(rows.map(r=>[r[0],r[1],3]),{y:0,predictors:[1,2]}),/ثابت/);
 const a=multipleOLS([...rows,[1,'',9]],{y:0,predictors:[1,2],infer:true});assert.equal(a.excluded,1);assert.equal(a.n,14);
});
const didOpts={unit:0,period:1,group:2,outcome:3,treated:'معالج',firstPost:3};
const didFixture=({count=12}={})=>Array.from({length:2*count},(_,i)=>{
 const g=i>=count?1:0;
 return [1,2,3,4].map(t=>['id-'+i,t,g?'معالج':'مقارن',100+i+2*t+(t>=3?(g?8:0)+(i%4)*.4:0)]);
}).flat();
test('DiD handles several periods, pretrend diagnostics, and Welch on unit differences',()=>{
 const r=estimateDID(didFixture(),{...didOpts,infer:true});near(r.estimate,8);near(r.preGap,0);assert.equal(r.n,24);assert.equal(r.nPre,2);
 // Unit changes are [4, 4.4, 4.8, 5.2] × 3 in control, plus 8 in treatment.
 near(r.uncertainty.df,22);
 near(r.uncertainty.se,Math.sqrt(2*(2.4/11)/12));
 near(r.uncertainty.p,1.7176379689361457e-22,1e-32);
 near(r.uncertainty.ci[0],7.604527922981905,1e-8);near(r.uncertainty.ci[1],8.395472077018095,1e-8);
});
test('DiD keeps descriptive estimates, excludes incomplete units and rejects duplicates/switches',()=>{
 const rows=didFixture({count:4}),r=estimateDID(rows.slice(1),{...didOpts,infer:true});
 assert.equal(r.excludedUnits,1);assert.equal(r.n,7);assert.equal(r.uncertainty,null);
 assert.throws(()=>estimateDID([...rows,rows[0]],didOpts),/تكرر/);
 const switched=rows.map((r,i)=>i===1?[r[0],r[1],'معالج',r[3]]:r);
 assert.throws(()=>estimateDID(switched,didOpts),/تنتقل/);
 assert.equal(estimateDID(didFixture(),didOpts).uncertainty,null);
});
test('DID supports Excel Dates and Arabic before/after, never sorts mixed data blindly',()=>{
 assert.deepEqual(didChoices([[1,'قبل','معالج'],[2,'بعد','مقارن']],{period:1,group:2}).periods,[[0,'قبل'],[1,'بعد']]);
 assert.deepEqual(didChoices([[1,new Date('2024-02-01Z'),'معالج'],[2,'٢٠٢٤-٠١','مقارن']],{period:1,group:2}).periods.map(r=>r[1]),['2024-01','2024-02']);
 assert.deepEqual(didChoices([[1,1,'معالج'],[2,'بعد','مقارن']],{period:1,group:2}).periods,[]);
});
test('DiD dropdown ignores unusable row labels, handles ISO exports and signed relative times',()=>{
 const rows=[['الوحدة','الفترة','المجموعة',null],['id1','2024-01-01T00:00:00.000Z','معالج',1],['id2','2024-02-01T00:00:00.000Z','مقارن',1],['','2024-03-01T00:00:00.000Z','مجموعة غير صالحة',0],['المجموع','-',null,22]];
 const c=didChoices(rows,{period:1,group:2,unit:0});
 assert.equal(c.groups.length,2);
 assert.deepEqual(c.periods.map(r=>r[1]),['2024-01','2024-02']);
 assert.deepEqual(didChoices([[1,"'-1",'مقارن'],[2,1,'معالج']],{period:1,group:2,unit:0}).periods,[[-1,'-1'],[1,'1']]);
});
test('both simulations are reproducible',()=>{assert.deepEqual(simulateOLS({seed:7}),simulateOLS({seed:7}));assert.notDeepEqual(simulateDID({seed:0}),simulateDID({seed:1}));});
