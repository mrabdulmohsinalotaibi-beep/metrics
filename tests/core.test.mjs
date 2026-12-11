import test from 'node:test';
import assert from 'node:assert/strict';
import {headerGuess,guessMap,parseNumber,parseDelimited,prepare,pair,groups,distribution,csvCell} from '../src/core.mjs';
test('Arabic sources, title rows, semicolon CSV and leading-zero IDs',()=>{
 const rows=parseDelimited('\ufeffكشف قياس\n\nرقم الطالب;الدرجة المحصلة;الدرجة العظمى;الصف\n٠٠٧;١٧;٢٠;أول\n008;٠;٢٠;أول\nالمجموع;17;40;');
 assert.equal(headerGuess(rows),2);
 assert.equal(guessMap(rows[2]).score,'1');
 const data=prepare(rows,{header:2,...guessMap(rows[2]),mode:'column'});
 assert.deepEqual(data.rows.map(r=>[r.id,r.score]),[['007',85],['008',0]]);
 assert.equal(data.ignored.summary,1);
 assert.deepEqual(parseNumber('٨٥٫٥٪'),{value:85.5,pct:true});
 assert.equal(parseNumber('غياب'),null);
});
test('Missing scores and conflicts are not interpreted as zero or paired',()=>{
 const rows=[['id','score'],['01','0'],['02',''],['03','76'],['03','78'],['04','99'],['04','99'],['05','102']];
 const result=prepare(rows,{header:0,id:'0',score:'1',mode:'percent'});
 assert.deepEqual(result.rows.map(x=>[x.id,x.score]),[['01',0],['04',99]]);
 assert.equal(result.ignored.conflict,2);
 assert.equal(result.ignored.duplicates,1);
 assert.equal(result.ignored.missing,1);
 assert.equal(result.ignored.invalid,1);
 assert.deepEqual(pair(result.rows,[{id:'04',score:100},{id:'4',score:50}]).map(x=>x.delta),[1]);
});
test('Skill rows pair separately, summarize by skill, CSV escapes spreadsheet formulas',()=>{
 const rows=[['id','skill','score'],['01','أ','0.8'],['01','ب','0.7'],['02','ب','0.6']];
 const a=prepare(rows,{header:0,id:'0',score:'2',skill:'1',mode:'fraction'}).rows;
 assert.equal(a.length,3);
 assert.equal(pair(a,[{...a[1],score:90}])[0].before,70);
 assert.equal(groups(a,80)[0].mastery,0);
 assert.equal(distribution(a).reduce((s,r)=>s+r.n,0),3);
 assert.equal(csvCell('=1+1'),"\"'=1+1\"");
});
