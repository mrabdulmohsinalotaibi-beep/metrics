import test from 'node:test';
import assert from 'node:assert/strict';
import {binaryMatrix,fitIRT,mhDif,irtDemo} from '../src/irt-core.mjs';
const sample=()=>binaryMatrix(irtDemo(),[1,2,3,4,5,6,7,8],0);
const approx=(x,y,t)=>assert.ok(Math.abs(x-y)<t,`got ${x}, expected ${y}`);
test('Rasch and 2PL match an independent SciPy direct marginal likelihood optimization',async()=>{
 const m=sample(),r=await fitIRT(m,'rasch'),f=await fitIRT(m,'2pl');
 // scipy.optimize.minimize (L-BFGS-B) on all raw response rows with 41 Gauss–Hermite nodes.
 assert.ok(r.converged&&f.converged);assert.equal(r.n,650);
 approx(r.loglik,-3086.0854635481146,.005);approx(f.loglik,-3072.0782033785217,.005);
 const rb=[-1.03824439,-1.08253391,-.73428408,-.09074985,.89974106,.573387,.98543263,1.25659811];
 const a=[1.05907757,1.05638209,1.16146062,1.73550231,.8732761,.82193058,1.48707652,1.15052247];
 const b=[-.98721195,-1.0311192,-.65697671,-.06563096,.98253033,.65534893,.76141721,1.13044034];
 r.items.forEach((x,i)=>{assert.equal(x.a,1);approx(x.b,rb[i],.002);});
 f.items.forEach((x,i)=>{approx(x.a,a[i],.002);approx(x.b,b[i],.002);});
});
test('Mantel–Haenszel matches independent calculation with SciPy chi-square tail',()=>{
 const r=mhDif(sample(),'مرجعية','مقارنة'),x=r.items[4];
 assert.equal(r.nr,325);assert.equal(r.nf,325);
 approx(x.or,3.432446344696765,1e-9);approx(x.chi2,43.93494502637491,1e-9);approx(x.p,3.394734765337254e-11,3e-13);
 assert.ok(x.delta<0);assert.ok(r.items.every(y=>y.p>=x.p));
});
test('strict 0 and 1 parsing, missing rows, sample limits and nonconvergence withholding',async()=>{
 const m=binaryMatrix({headers:['أ','ب','ج'],rows:[['٠','١',1],[0,1,''],[0,true,1],[0,1,3]]},[0,1,2],null);
 assert.deepEqual(Array.from(m.rows[0]),[0,1,1]);assert.equal(m.missing,1);assert.equal(m.invalid,2);
 await assert.rejects(()=>fitIRT(m,'rasch'),/أقل/);
 assert.throws(()=>mhDif(sample(),'مرجعية','غائبة'),/٣٠/);
 const fail=await fitIRT(sample(),'2pl',{limit:2});
 assert.equal(fail.converged,false);assert.ok(fail.items.every(x=>x.a===null&&x.b===null));assert.equal(fail.loglik,null);
});
test('constant items and sparse context are withheld, never guessed',async()=>{
 const m=sample();m.rows.forEach(r=>r[0]=1);
 const r=await fitIRT(m);assert.equal(r.items[0].b,null);
 const d=mhDif(m,'مرجعية','مقارنة');assert.equal(d.items[0].or,null);
});
test('EAP uses the model scale, with symmetric posterior estimates and positive uncertainty',async()=>{
 const {irtAbilities}=await import('../src/irt-core.mjs');
 const matrix={labels:['أ','ب','ج'],rows:[Uint8Array.of(1,1,1),Uint8Array.of(0,0,0)],ordinals:[4,7]};
 const fit={converged:true,items:matrix.labels.map(()=>({a:1,b:0}))};
 const [first,second]=irtAbilities(matrix,fit);
 assert.equal(first.row,4);assert.equal(second.row,7);assert.ok(first.theta>0&&second.theta<0);
 approx(first.theta,-second.theta,1e-10);approx(first.sd,second.sd,1e-10);assert.ok(first.sd>0);
 assert.throws(()=>irtAbilities(matrix,{...fit,converged:false}),/محجوبة/);
});
test('prepared response matrix keeps original line numbers after skipped incomplete rows',()=>{
 const m=binaryMatrix({headers:['Q1','Q2','Q3'],rows:[[0,1,0],[1,'',0],[1,0,1]],lineNumbers:[14,7,22]},[0,1,2],null);
 assert.deepEqual(m.ordinals,[14,22]);
});
