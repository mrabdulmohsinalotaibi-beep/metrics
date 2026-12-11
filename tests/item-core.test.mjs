import test from 'node:test';
import assert from 'node:assert/strict';
import {descriptive,cohortRows,followRows,prepareItems,analyzeItems} from '../src/item-core.mjs';

const key=[['رقم السؤال','الإجابة الصحيحة','الخيارات','المهارة'],['س١','ب','أ|ب|ج','قراءة'],['س٢','ج','أ|ب|ج','قراءة'],['س٣','أ','أ|ب|ج','استدلال']];
const h=['اسم الطالب','معرف الطالب','Q1','Q2','Q3'];
const row=(id,a,b,c)=>['اسم غير مطلوب',id,a,b,c];
test('Arabic/English headings, leading zero IDs, item difficulty and corrected point-biserial',()=>{
 const csv=[['كشف النتائج'],h,row('0001','ب','ج','أ'),row('0002','ب','ج','أ'),row('0003','ب','ج','أ'),row('0004','أ','ب','ج'),row('0005','أ','ب','ج'),row('0006','أ','ب','ج')];
 const input=prepareItems(csv,key);
 assert.doesNotMatch(JSON.stringify(input),/اسم غير مطلوب|0001/);
 const r=analyzeItems(input);
 assert.equal(r.complete,6);assert.equal(r.items[0].p,.5);
 assert.equal(r.items[1].pbis,1);assert.equal(r.kr,1);assert.equal(r.sem,0);
 assert.equal(r.items[0].alternatives.find(x=>x.answer==='ج').count,0);
});
test('omissions, unrecognized alternatives, duplicates, and conflicts do not become zero',()=>{
 const csv=[h,row('1','ب','ج','أ'),row('01','أ','ب','ج'),row('2','ب','','أ'),row('3','ب','د','أ'),row('3','ب','د','أ'),row('4','ب','ج','أ'),row('4','أ','ب','ج'),row('','ب','ج','أ')];
 const r=analyzeItems(prepareItems(csv,key));
 assert.equal(r.respondents,4);assert.equal(r.complete,2);assert.equal(r.kr,null);
 assert.equal(r.items[1].blank,1);assert.equal(r.items[1].invalid,1);assert.equal(r.items[1].p,.5);
 assert.deepEqual([r.quality.duplicates,r.quality.conflicts,r.quality.withoutId],[1,2,1]);
 assert.throws(()=>prepareItems([['student_id','Q1','Q2'],['x','ب','ج']],key),/لم نجد أعمدة/);
 const broken=structuredClone(key);broken[1][1]='ز';
 assert.throws(()=>prepareItems(csv,broken),/غير موجودة/);
});
test('constant item makes corrected discrimination unavailable; negative reliability is not clamped',()=>{
 const r=analyzeItems(prepareItems([h,row('1','أ','ج','أ'),row('2','ب','ب','أ'),row('3','أ','ج','أ'),row('4','ب','ب','أ')],key));
 assert.equal(r.items[0].pbis,-1);assert.equal(r.items[2].pbis,null);assert.equal(r.kr,null);
 const variable=analyzeItems(prepareItems([h,row('1','أ','ج','أ'),row('2','ب','ب','ج'),row('3','أ','ج','أ'),row('4','ب','ب','ج')],key));
 assert.ok(variable.kr<0);assert.equal(variable.sem,null);
});
test('quartiles, grouped comparisons, and follow-up only for actual skills',()=>{
 const s=descriptive([100,0,50,50]);assert.deepEqual([s.min,s.q1,s.median,s.q3,s.max],[0,37.5,50,62.5,100]);
 assert.equal(descriptive([80]).sd,null);
 const rows=[{id:'A',grade:'أول',section:'1',skill:'قراءة',score:60},{id:'B',grade:'أول',section:'1',skill:'قراءة',score:90},{id:'C',grade:'أول',section:'2',skill:'',score:50}];
 assert.equal(cohortRows(rows,80)[0].mastery,50);
 assert.deepEqual(followRows(rows,80)[0].ids,['A']);
 assert.equal(followRows(rows.map(r=>({...r,skill:''})),80).length,0);
});
