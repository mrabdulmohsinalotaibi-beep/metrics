import {normalize,parseNumber} from './core.mjs';

// Accept a leading CSV spreadsheet-protection apostrophe only for a validated signed
// numeric scalar. Never remove it from text identifiers, formulas, or expressions.
export function economicNumber(value){
 let p=parseNumber(value);
 if(!p&&typeof value==='string'){
  const s=normalize(value);
  if(/^'[+−-]/.test(s))p=parseNumber(s.slice(1));
 }
 return p&&!p.pct&&Math.abs(p.value)<=1e12?p.value:null;
}
export function parseEconomicsMonth(value){
 if(value instanceof Date){
  const y=value.getUTCFullYear();
  return Number.isFinite(y)&&y>=1900&&y<=9999?y*12+value.getUTCMonth():null;
 }
 if(typeof value!=='string')return null;
 const s=normalize(value);
 // The shared preparation export serializes Date cells as ISO UTC timestamps.
 // Use the stated calendar date for textual values; do not shift the labeled month.
 const simple=s.match(/^(\d{4})([-/])(\d{1,2})(?:\2(\d{1,2}))?$/);
 const iso=!simple&&s.match(/^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i);
 if(!simple&&!iso)return null;
 const y=Number(simple?simple[1]:iso[1]),mo=Number(simple?simple[3]:iso[2]),d=Number(simple?(simple[4]??1):iso[3]);
 if(y<1900||y>9999||mo<1||mo>12||d<1||d>new Date(Date.UTC(y,mo,0)).getUTCDate())return null;
 return y*12+mo-1;
}
export const economicMonthLabel=k=>`${Math.floor(k/12)}-${String(k%12+1).padStart(2,'0')}`;

const canonical=v=>normalize(v).replace(/[أإآ]/g,'ا').toLowerCase();
export function suggestEconomicFields(headers,rows){
 const rank=(i,re,exact)=>exact.test(canonical(headers[i]))?3:re.test(canonical(headers[i]))?1:0;
 const samples=rows.slice(0,100);
 const visits=headers.map((_,i)=>{
  const dates=samples.reduce((s,r)=>s+Number(parseEconomicsMonth(r[i])!==null),0);
  const monthName=rank(i,/(شهر|تاريخ|الفترة|month|date|period)/i,/^(?:(?:رقم )?الشهر|التاريخ|الفترة|month|date|period)$/i);
  const nums=samples.reduce((s,r)=>s+Number(economicNumber(r[i])!==null),0);
  const valName=rank(i,/(قيمة|مبيعات|الايراد|الناتج|مؤشر|value|sales|revenue|index|outcome)/i,/^(?:قيمة المؤشر|المؤشر|المبيعات|القيمة|النتيجة|القيمة الفعلية|value|sales|revenue|index|outcome)$/i);
  const identifier=/(?:^(?:id|code|رمز|معرف|رقم)$|^(?:رقم|معرف|رمز)\s+(?:الفرع|المدرسة|المتجر|الوحدة|المؤشر)|(?:^|[_ ])id$)/i.test(canonical(headers[i]));
  return {i,dates,monthName,nums,valName,identifier};
 });
 const ms=visits.filter(o=>o.dates>0||o.monthName>0).sort((a,b)=>b.dates-a.dates||b.monthName-a.monthName||a.i-b.i);
 const month=ms[0]?.i??0;
 const vs=visits.filter(o=>o.i!==month&&o.nums>0).sort((a,b)=>Number(a.identifier)-Number(b.identifier)||b.valName-a.valName||b.nums-a.nums||a.i-b.i);
 return {month,value:vs[0]?.i??(month===0?1:0)};
}
export const serializeEconomicDates=rows=>rows.map(row=>row.map(v=>v instanceof Date?(Number.isFinite(v.getTime())?v.toISOString():null):v));
