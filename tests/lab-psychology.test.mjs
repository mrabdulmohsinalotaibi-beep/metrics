import test from 'node:test';
import assert from 'node:assert/strict';
import {auditSurveyParticipants,scoreSurvey,simulateSurvey} from '../src/lab-psychology.mjs';
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,[a,b]);
test('perfect coherence only after correct reverse scoring',()=>{
 const raw=[[1,5],[2,4],[3,3],[4,2],[5,1]];
 const a=scoreSurvey(raw,{indices:[0,1],reversed:[1]});
 close(a.alpha,1);close(a.mean,3);close(a.median,3);close(a.sd,Math.sqrt(2.5));
 assert.deepEqual(a.items.map(x=>x.r),[1,1]);assert.equal(a.histogram.reduce((s,x)=>s+x.count,0),5);
 const b=scoreSurvey(raw,{indices:[0,1]});
 assert.equal(b.alpha,null);assert.deepEqual(b.items.map(x=>x.r),[-1,-1]);
});
test('matches independently calculated variance example and preserves negative alpha',()=>{
 const raw=[[1,4],[2,2],[3,3],[4,2],[5,4]];const z=scoreSurvey(raw,{indices:[0,1]});
 close(z.alpha,0);close(z.items[0].r,0);close(z.mean,3);
 const neg=scoreSurvey([[1,5],[2,4],[3,2],[4,2],[5,1]],{indices:[0,1]});
 assert.ok(neg.alpha<0);
});
test('complete-case and invalid values stay distinct; Arabic digits work',()=>{
 const z=scoreSurvey([['١','٥'],[2,4],[3,null],[1,5.5],['',9]],{indices:[0,1],reversed:[1]});
 assert.deepEqual([z.total,z.n,z.excluded,z.missingCases,z.invalidCases],[5,2,3,2,2]);
 assert.deepEqual(z.averages,[1,2]);assert.equal(z.alpha,null);
 assert.deepEqual(z.items.map(r=>[r.missing,r.invalid]),[[1,0],[1,2]]);
});
test('seed reproducible and subscale works',()=>{
 const x=simulateSurvey({n:200,seed:51});assert.deepEqual(x,simulateSurvey({n:200,seed:51}));
 assert.notDeepEqual(x,simulateSurvey({n:200,seed:52}));
 const s=scoreSurvey(x.rows,{indices:[1,2,3],reversed:[3]});
 assert.equal(s.n,200);assert.ok(s.alpha>.6&&s.alpha<1);
 assert.throws(()=>scoreSurvey(x.rows,{indices:[1,2],reversed:[3]}),/العكسي/);
});

test('participant audit distinguishes identically answered rows from repeated IDs and preserves leading zero',()=>{
 const raw=[['٠٠١',2,4],['002',2,4],['1',2,4],[null,2,4],[' 001 ',3,3],['001',2,4]];
 assert.deepEqual(auditSurveyParticipants(raw,0),{missing:1,repeatedRows:2,duplicateIds:1});
 assert.throws(()=>auditSurveyParticipants(raw,-1),/معرّف مشارك/);
});
