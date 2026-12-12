import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMonth,monthLabel,summarizeMonths,simulateEconomics,forecastMonthly} from '../src/lab-economics.mjs';

const start=2021*12;
const make=(n,f)=>Array.from({length:n},(_,i)=>[monthLabel(start+i),f(i)]);
const tol=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,`${x} != ${y}`);
test('accepts Excel Dates and Arabic ISO strings, rejects invalid dates and arbitrary serials',()=>{
 assert.equal(parseMonth('٢٠٢٤-٠٢-٢٩'),2024*12+1);
 assert.equal(parseMonth('۲۰۲۴/۲'),2024*12+1);
 assert.equal(parseMonth(new Date(Date.UTC(2024,1,1))),2024*12+1);
 assert.equal(parseMonth('2023-02-29'),null);
 assert.equal(parseMonth(44927),null);
});
test('calculates MoM and YoY from exact comparator months, not prior rows',()=>{
 const a=summarizeMonths(make(14,i=>100+i*10).filter((_,i)=>i!==11).reverse());
 assert.equal(a.missing,1);
 assert.equal(a.points.at(-2).mom,null);
 tol(a.points.at(-2).yoy,120);
 tol(a.last.mom,(230/220-1)*100);
});
test('excludes invalid values, refuses duplicates, leaves zero and negative baselines undefined',()=>{
 const a=summarizeMonths([['2024-01',0],['2024-02','25'],['2024-03',-2],['2024-04',5],['2024-05','']]);
 assert.equal(a.excluded,1);
 assert.equal(a.overall,null);
 assert.equal(a.points[1].mom,null);
 assert.equal(a.points[3].mom,null);
 assert.throws(()=>summarizeMonths([['2024-01',1],['2024-01-25',2]]),/مكرر/);
});
test('chronological validation never leaks future observations into candidate predictions',()=>{
 let a=summarizeMonths(make(21,i=>i<18?20+i*2:40+i));
 const r=forecastMonthly(a,{horizon:3,holdout:3});
 assert.equal(r.start,a.points[18].k);
 const drift=r.comparisons.find(x=>x.key==='drift');
 assert.deepEqual(drift.predictions,[56,58,60]);
 tol(drift.mae,1);
 a=summarizeMonths(make(21,i=>i<18?20+i*2:400+i));
 const newer=forecastMonthly(a,{horizon:3,holdout:3});
 assert.deepEqual(newer.comparisons.find(x=>x.key==='drift').predictions,drift.predictions);
});
test('picks exact seasonal naïve and repeats yearly pattern after refitting',()=>{
 const a=summarizeMonths(make(36,i=>100+(i%12)*i%12));
 const r=forecastMonthly(a,{horizon:12,holdout:6});
 assert.equal(r.best.key,'seasonal');
 assert.equal(r.best.mae,0);
 assert.deepEqual(r.future.map(x=>x.y),a.points.slice(-12).map(x=>x.y));
});
test('forecast refuses gaps and undersized train and simulation seed is reproducible',()=>{
 const a=summarizeMonths(make(12,i=>i).filter((_,i)=>i!==5));
 assert.throws(()=>forecastMonthly(a),/فجوات/);
 assert.throws(()=>forecastMonthly(summarizeMonths(make(8,i=>i))),/تدريب/);
 assert.deepEqual(simulateEconomics(),simulateEconomics());
 assert.notDeepEqual(simulateEconomics({seed:0}),simulateEconomics({seed:1}));
});
