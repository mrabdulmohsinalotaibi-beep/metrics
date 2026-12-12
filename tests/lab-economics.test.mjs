import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMonth,monthLabel,summarizeMonths,simulateEconomics,forecastMonthly,fitARIMA110,forecastARIMA110} from '../src/lab-economics.mjs';
import {economicNumber,suggestEconomicFields,serializeEconomicDates} from '../src/lab-economics-values.mjs';
import {csvCell,parseDelimited} from '../src/core.mjs';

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
test('Excel date CSV roundtrip preserves month and signed values with spreadsheet protection',()=>{
 const rows=[[new Date('2024-01-01T00:00:00.000Z'),' ١٠٠ '],['٢٠٢٤-٠٢-٠١T00:00:00Z','-٢٥']];
 const csv=serializeEconomicDates(rows).map(r=>r.map(csvCell).join(',')).join('\r\n');
 assert.match(csv,/2024-01-01T00:00:00.000Z/);assert.match(csv,/'-٢٥/);
 const re=summarizeMonths(parseDelimited(csv));assert.deepEqual(re.points.map(r=>r.y),[100,-25]);
 assert.equal(parseMonth('2024-01-31T23:15:00-05:00'),2024*12);
 assert.equal(parseMonth('2024-02-30T00:00:00Z'),null);
 assert.equal(parseMonth('2024-02-01T27:00:00Z'),null);
 assert.equal(economicNumber("'-1+SUM(A1)"),null);
 assert.equal(economicNumber("'-١٬٢٥٠٫٥"),-1250.5);
});
test('suggests actual date and measure instead of numeric identifier or vaguely named growth column',()=>{
 const s=suggestEconomicFields(['معرف المتجر','نمو الشهر','التاريخ','المبيعات'],[
  [1001,.1,new Date('2024-01-01Z'),110],[1002,.05,'2024-02-01T00:00:00.000Z','120'],
  ['ملخص','٢٠٢٤-٠١','الفترة السابقة','—']
 ]);
 assert.deepEqual(s,{month:2,value:3});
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

const arimaFixture=()=>{
 let seed=5, y=72, d=1;const levels=[71,y];
 for(let i=0;i<42;i++){seed=(Math.imul(1664525,seed)+1013904223)>>>0;d=.25+.85*d+((seed+.5)/4294967296*2-1)*1.2;y+=d;levels.push(y);}
 return levels;
};
test('fixed ARIMA(1,1,0) conditional coefficients, validation and forecast match SciPy/NumPy',()=>{
 // Independent reference: scipy.stats.linregress of adjacent numpy.diff values,
 // with closed-form geometric forecast increments and numpy.cumsum for levels.
 const y=arimaFixture(), fit=fitARIMA110(y.slice(0,-6));
 tol(fit.phi,.6941179799692654);tol(fit.c,.45988333100831036);
 const expected=[126.24331706200611,127.82094622419713,129.37589032240606,130.9150883098283,132.4433566386389,133.9640384948922];
 forecastARIMA110(fit,6).forEach((v,i)=>tol(v,expected[i]));
 const r=forecastMonthly(summarizeMonths(make(y.length,i=>y[i])),{horizon:4,holdout:6});
 assert.equal(r.best.key,'arima110');assert.equal(r.comparisons.length,4);tol(r.best.mae,1.7392884645098217);
 tol(r.arimaRefit.phi,.6838642314050691);tol(r.arimaRefit.c,.5092914483099533);
 const future=[138.9572427356658,140.88235129747176,142.70815563277245,144.46604935953886];
 r.future.forEach((o,i)=>tol(o.y,future[i]));
});
test('ARIMA rejects constant/unstable/short training; unstable full refit safely falls back without changing validation forecasts',()=>{
 assert.match(fitARIMA110(Array.from({length:17},(_,i)=>i)).error,/١٨/);
 assert.match(fitARIMA110(Array.from({length:20},(_,i)=>i*2)).error,/ثابتة/);
 assert.match(fitARIMA110(Array.from({length:20},(_,i)=>2**i)).error,/مستقر/);
 const y=arimaFixture(), before=forecastMonthly(summarizeMonths(make(y.length,i=>y[i])));
 y[y.length-1]=y.at(-2)+20;
 const after=forecastMonthly(summarizeMonths(make(y.length,i=>y[i])));
 assert.deepEqual(before.comparisons.find(x=>x.key==='arima110').predictions,after.comparisons.find(x=>x.key==='arima110').predictions);
 assert.equal(after.bestValidation.key,'arima110');assert.equal(after.best.key,'drift');assert.match(after.arimaRefit.error,/مستقر/);
});
