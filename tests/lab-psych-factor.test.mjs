import test from 'node:test';
import assert from 'node:assert/strict';
import {factorSurvey} from '../src/psych-factor-core.mjs';
import {simulateSurvey,scoreSurvey} from '../src/lab-psychology.mjs';

const sim=simulateSurvey({n:500,seed:1488});
const narrow=scoreSurvey(sim.rows,{indices:[1,2,3],reversed:[3]}).complete;
const broad=scoreSurvey(sim.rows,{indices:[1,2,3,4,5,6],reversed:[3,6]}).complete;
const near=(got,want,tol)=>assert.ok(Math.abs(got-want)<tol,JSON.stringify({got,want,tol}));

test('omega matches independent SciPy optimum; df=0 does not imply a goodness of fit',()=>{
 const r=factorSurvey(narrow,{mode:'cfa'});
 assert.equal(r.df,0);
 assert.equal(r.pValue,null);
 assert.equal(r.rmsea,null);
 assert.equal(r.cfi,null);
 near(r.omega,0.8372296041743027,1e-5);
});

test('CFA discrepancy and chi-square match independently optimized values; unsupported omega hidden',()=>{
 const r=factorSurvey(broad,{mode:'cfa'});
 assert.equal(r.df,9);
 near(r.f,1.0249614275189431,2e-7);
 near(r.pValue/2.0245793240610095e-104,1,1e-4);
 near(r.srmr,0.19747127311081195,1e-5);
 assert.equal(r.omega,null);
});

test('two-factor maximum likelihood fit checked against SciPy, Varimax interpretable',()=>{
 const r=factorSurvey(broad,{mode:'efa',k:2});
 near(r.f,0.012043655963720035,2e-7);
 near(r.srmr,0.008595307876313943,1e-5);
 assert.equal(r.df,4);
 for(const row of r.loadings.slice(0,3)) assert.ok(Math.abs(row[0])>.7&&Math.abs(row[1])<.3);
 for(const row of r.loadings.slice(3)) assert.ok(Math.abs(row[1])>.7&&Math.abs(row[0])<.3);
 assert.equal(r.omega,null);
});

test('exact one-factor population correlation recovers loadings and nonzero reliability',()=>{
 const signs=Array.from({length:64},(_,i)=>Array.from({length:5},(_,j)=>i&(1<<j)?1:-1));
 const params=[.55,.65,.75,.85],raw=signs.map(row=>params.map((l,j)=>l*row[0]+Math.sqrt(1-l*l)*row[j+1]));
 const r=factorSurvey(raw,{mode:'cfa'});
 assert.equal(r.df,2);assert.ok(r.pValue>.999);assert.ok(r.cfi>.9999&&r.rmsea<1e-6);
 r.loadings.forEach((row,i)=>near(row[0],params[i],2e-4));
 const L=params.reduce((a,x)=>a+x,0)**2,U=params.reduce((a,x)=>a+1-x*x,0);
 near(r.omega,L/(L+U),1e-5);
});

test('undefined models and singular data blocked',()=>{
 assert.throws(()=>factorSurvey(narrow.slice(0,19),{mode:'cfa'}),/استجابة/);
 assert.throws(()=>factorSurvey(broad,{mode:'efa',k:4}),/درجات حرية/);
 assert.throws(()=>factorSurvey(narrow.map(r=>[r[0],r[1],r[0]]),{mode:'cfa'}),/مفردة/);
 assert.throws(()=>factorSurvey(narrow.map(r=>[r[0],r[1],2]),{mode:'cfa'}),/بلا تباين/);
});
