import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanTable,suggestTableHeader,pickDataSheet,reshapeGradeTable,preparationRisk} from '../src/data-prep-core.mjs';
import {parseDelimited,prepare,guessMap} from '../src/core.mjs';
const messy=parseDelimited('كشف الدرجات لفصل دراسي\n\nمعرف الطالب ; الصف ; الرياضيات ; العلوم ; \n 0007 ; أول متوسط ; ٨٠ ;  ; \n0008;أول متوسط;0;90;\n\nمعرف الطالب;الصف;الرياضيات;العلوم;\n0008;أول متوسط;0;90;\nالمجموع;;80;90;');
test('Arabic title, extra columns, whitespace and actual source numbers',()=>{
 const suggested=suggestTableHeader(messy);assert.equal(suggested.index,2);assert(suggested.strong);
 const r=cleanTable(messy);assert.deepEqual(r.headers,['معرف الطالب','الصف','الرياضيات','العلوم']);
 assert.equal(r.rows[0][0],'0007');assert.deepEqual(r.lineNumbers,[4,5,7,8,9]);
 assert.equal(r.diagnostics.blanks,1);assert.equal(r.diagnostics.totals,1);assert.equal(r.diagnostics.repeated,1);assert.equal(r.diagnostics.duplicates,1);
 assert.equal(messy[3][0],' 0007 ');
});
test('optional clean and grade distribution do not impute, scale, or drop zero',()=>{
 const p=cleanTable(messy,{totals:true,repeated:true,duplicates:true});assert.equal(p.rows.length,2);
 const r=reshapeGradeTable(p,[2,3],100);assert.equal(r.rows.length,3);assert.deepEqual(r.missing,[[4,'العلوم']]);assert.equal(r.rows[1][3],0);assert.equal(r.rows[0][0],'0007');
 const report=prepare([r.headers,...r.rows],{header:0,...guessMap(r.headers),mode:'column'});assert.equal(report.rows.length,3);assert.equal(report.ignored.conflict,0);
});
test('rejects ambiguous maxima and reports invalid values instead of guessing',()=>{
 const p=cleanTable([['اسم','مادة ١','مادة ٢'],['طالب',120,'غير موجود'],['آخر',50,'40%']]);
 assert.throws(()=>reshapeGradeTable(p,[1,2],0),/العظمى/);
 const r=reshapeGradeTable(p,[1,2],100);assert.equal(r.rows.length,1);assert.equal(r.invalid.length,3);assert(r.noId);
});
test('manual bounds and double header, duplicate headings stay distinct',()=>{
 const p=cleanTable([['غلاف'],['السنة','الدرجة','الدرجة'],['العنوان','2025','2025'],[' 01 ',5,8],['ملاحظة']],{index:1,end:4,two:true});
 assert.deepEqual(p.headers,['السنة / العنوان','الدرجة / 2025','الدرجة / 2025 (2)']);
 assert.deepEqual(p.rows,[['01',5,8]]);assert.equal(p.diagnostics.tail,1);
});
test('does not pick numeric values as recognized titles',()=>assert.equal(suggestTableHeader([[1,2],[3,4]]).strong,false));
test('grade sheet prioritizes recognizable grades instead of reading cover',()=>assert.equal(pickDataSheet([{data:[['مدخل','ملاحظة'],['هذه الورقة غلاف','شيء ما']]},{data:messy},{data:[['رمز الطالب','الصف','الدرجة','الدرجة العظمى'],['S1','3',44,50]]}],{grade:true}),2));
test('stable numeric sort keeps blanks last and source row numbers',()=>{const r=cleanTable([['معرف الطالب','الدرجة'],['أ','٩'],['ب','20'],['ج',''],['د','٠']],{sort:1,desc:true});assert.deepEqual(r.rows.map(x=>x[0]),['ب','أ','د','ج']);assert.deepEqual(r.lineNumbers,[3,2,5,4]);});

test('cover does not outrank a proper structured dataset',()=>{const rows=Array.from({length:50},(_,i)=>['2024-01',i]);assert.equal(pickDataSheet([{data:[['الشهر','المبيعات'],['مثال',10]]},{data:[['الشهر','المبيعات'],...rows]}]),1);});
test('summary and repeated headers require review without deleting identical observations',()=>{const raw=[['المجموعة','القيمة'],['أ',5],['أ',5],['المجموعة','القيمة'],['المجموع',10]];const hint=suggestTableHeader(raw),r=cleanTable(raw);assert.match(preparationRisk(r,hint),/إجماليات/);const c=cleanTable(raw,{totals:true,repeated:true});assert.equal(preparationRisk(c,hint),'');assert.equal(c.rows.length,2);assert.equal(c.diagnostics.duplicates,1);});
test('second header block is flagged with its source row',()=>{const r=cleanTable([['الشهر','المبيعات'],['2024-01',4],['2024-02',7],['المجموعة','القيمة'],['أ',3]],{index:0});assert.deepEqual(r.diagnostics.discontinuities,[4]);assert.match(preparationRisk(r,{strong:true}),/عناوين أخرى/);});

test('failed local file reads time out instead of spinning indefinitely',async()=>{
 const {readTablesWithDeadline}=await import('../src/read-tables.mjs');
 await assert.rejects(readTablesWithDeadline({name:'file.csv',size:10,arrayBuffer:()=>new Promise(()=>{})},10),/تأخرت قراءة الملف/);
});
test('CSV with Excel UTF-16 little endian BOM is readable',async()=>{
 const {readTablesWithDeadline}=await import('../src/read-tables.mjs');
 const bytes=Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from('رقم الطالب\tالدرجة\n001\t0','utf16le')]);
 const [s]=await readTablesWithDeadline(new File([bytes],'excel.tsv'));
 assert.deepEqual(s.data,[['رقم الطالب','الدرجة'],['001','0']]);
});
