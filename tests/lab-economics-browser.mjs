import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {readFile,cp,mkdtemp,rm} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {tmpdir} from 'node:os';
import esbuild from 'esbuild';
import {zipSync,strToU8,unzipSync,strFromU8} from 'fflate';
import {csvCell} from '../src/core.mjs';

const cwd=new URL('../',import.meta.url),work=await mkdtemp(resolve(tmpdir(),'athat-econ-browse-'));
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const ext={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
async function build(){
 await cp(new URL('public/',cwd),work,{recursive:true});
 for(const n of [400,500,600,700])await cp(new URL('node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-'+n+'-normal.woff2',cwd),resolve(work,'plex-ar-'+n+'.woff2'));
 await cp(new URL('node_modules/@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2',cwd),resolve(work,'plex-latin.woff2'));
 await esbuild.build({absWorkingDir:new URL('.',cwd).pathname,entryPoints:['src/app.mjs'],bundle:true,format:'esm',minify:true,outfile:resolve(work,'app.js'),target:['es2022','safari16.4','chrome105']});
}
const server=createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://localhost'),name=u.pathname==='/'?'index.html':u.pathname.slice(1);
  if(!/^[a-z0-9_.-]+$/i.test(name))throw Error();
  const b=await readFile(resolve(work,name));
  const policy="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'none'";
  res.writeHead(200,{'Content-Type':ext[extname(name)]??'application/octet-stream','Content-Security-Policy':policy});res.end(b);
 }catch{res.writeHead(404).end();}
});
const csv=(rows,bom='﻿')=>Buffer.from(bom+rows.map(r=>r.map(csvCell).join(',')).join('\r\n'));
const ar=s=>new Intl.NumberFormat('ar-SA',{numberingSystem:'arab',maximumFractionDigits:3}).format(s);
const esc=s=>String(s).replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[v]);
async function workbook(){
 const files=unzipSync(await readFile(new URL('synthetic.xlsx',import.meta.url))),NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
 const xml=(p,op)=>files[p]=strToU8(op(strFromU8(files[p])));
 xml('xl/workbook.xml',s=>s.replace('درجات اختبار تجريبي','تعريف الملف').replace('</sheets>','<sheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" name="المبيعات الشهرية" sheetId="2" r:id="rId4"/></sheets>'));
 xml('xl/_rels/workbook.xml.rels',s=>s.replace('</Relationships>','<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet2.xml" Id="rId4"/></Relationships>'));
 xml('[Content_Types].xml',s=>s.replace('</Types>','<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'));
 xml('xl/styles.xml',s=>s.replace('<cellXfs count="1">','<cellXfs count="2">').replace('</cellXfs>','<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>'));
 const asDate=y=>Math.round((y-Date.UTC(1899,11,30))/86400000);
 const sheet=rows=>'<worksheet xmlns="'+NS+'"><sheetData>'+rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((x,j)=>{
  if(x==null)return '';const id='ABCDEFG'[j]+(i+1);
  if(typeof x==='number')return '<c r="'+id+'" t="n"><v>'+x+'</v></c>';
  if(x instanceof Date)return '<c r="'+id+'" s="1" t="n"><v>'+asDate(x)+'</v></c>';
  return '<c r="'+id+'" t="inlineStr"><is><t xml:space="preserve">'+esc(x)+'</t></is></c>';
 }).join('')+'</row>').join('')+'</sheetData></worksheet>';
 files['xl/worksheets/sheet1.xml']=strToU8(sheet([['اسم التقرير'],['اختبار مختبري']]));
 const header=['معرف المتجر','نمو الشهر','التاريخ',null,'المبيعات'];
 const data=Array.from({length:14},(_,i)=>[1001+i,7+i,new Date(Date.UTC(2024,i,1)),null,100+i*10]);
 files['xl/worksheets/sheet2.xml']=strToU8(sheet([[' تقرير شهري للتدريب  '],[],header,...data.slice(0,7),header,...data.slice(7),data[0],['المجموع',99,null,null,2310]]));
 return Buffer.from(zipSync(files));
}
const didCSV=()=>{
 const rows=[[' تقرير السياسة التجريبي '],[],['الوحدة','الفترة','المجموعة','النتيجة']];
 for(let g=0;g<2;g++)for(let i=0;i<12;i++)for(let m=0;m<4;m++)rows.push(['ID-'+g+'-'+i,
 '2024-'+String(m+1).padStart(2,'0')+'-01T00:00:00.000Z',g?'معالج':'مقارن',70+i+2*m+(m>=2?(g?8:0)+i%4*.4:0)]);
 rows.splice(23,0,['الوحدة','الفترة','المجموعة','النتيجة']);
 rows.push(['المجموع','-','ملخص',999]);
 return csv(rows);
};
const olsCSV=()=>{
 const a=[[-2,4],[-1,1],[0,5],[1,1],[2,8],[3,6],[4,9],[5,3],[6,6],[7,2],[8,12],[9,2],[10,1],[12,3]],
 y=[3.2,-.1,3.3,5.7,-.4,9.6,7.2,13,14.1,18.2,8.1,19.2,21.8,23.4];
 const raw=[['نموذج تجريبي'],['المبيعات','الإعلان','السعر'],...a.map(([p,q],i)=>[String(y[i]),String(p),q]),['المجموع',100,235],[9,null,9]];
 return Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from(raw.map(r=>r.join('\t')).join('\r\n'),'utf16le')]);
};

let b;
try{
 await build();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 b=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
 const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,acceptDownloads:true});
 p.setDefaultTimeout(9500);
 const faults=[];p.on('pageerror',e=>faults.push(e.message));p.on('request',r=>{const url=r.url();if(url.startsWith('http')&&!url.startsWith(base))faults.push(url);});
 const $=s=>p.locator('#econ-'+s),sect=p.locator('#economics'),prep=()=>sect.locator('.import-prep');
 const btn=name=>sect.getByRole('button',{name,exact:true});
 const run=()=>btn('حلّل المؤشر').click();
 const download=async target=>{const d=p.waitForEvent('download');await target.click();return await readFile(await (await d).path());};
 const upload=async(name,buffer)=>{
  const before=await prep().locator('details').first().count()?await prep().locator('details').first().elementHandle():null;
  await $('file').setInputFiles({name,mimeType:name.endsWith('xlsx')?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/plain',buffer});
  if(before)await p.waitForFunction(e=>!e.isConnected,before);
  await prep().getByText('معاينة وتنظيف البيانات',{exact:true}).waitFor();
 };
 const approve=async()=>{if(await prep().locator('details').first().getAttribute('open')===null)await prep().locator('summary').first().click();await prep().getByRole('button',{name:'اعتمد البيانات',exact:true}).click();};
 const result=()=> $('result').waitFor();
 const metric=async(name,v)=>{const row=$('metrics').locator('tr').filter({hasText:name});assert.equal(await row.locator('td').last().textContent(),typeof v==='number'?ar(v):v);};
 await p.goto(base+'/#economics');await $('heading').waitFor();
 // Prove a new dirty sheet does not silently override an approved analysis.
 await btn('ولّد مؤشرًا شهريًا').click();await run();await result();await metric('عدد الأشهر الصالحة',36);
 await upload('messy-economics.xlsx',await workbook());
 assert.equal(await $('sheet').locator('option:checked').textContent(),'المبيعات الشهرية');
 assert.match(await $('status').textContent(),/لم يُستبدل الكشف المعتمد/);
 await metric('عدد الأشهر الصالحة',36);
 await run();assert.match(await $('status').textContent(),/اعتمد معاينة الملف الجديد أو تجاهلها/);await metric('عدد الأشهر الصالحة',36);
 for(const flag of ['استبعد صفوف الإجماليات المعروفة','استبعد العناوين المكررة وسط الجدول','استبعد الصفوف المطابقة تمامًا'])await prep().getByLabel(flag).check();
 await approve();
 assert.equal(await $('month').locator('option:checked').textContent(),'التاريخ');
 assert.equal(await $('value').locator('option:checked').textContent(),'المبيعات');
 await run();await result();await metric('عدد الأشهر الصالحة',14);await metric('صفوف غير صالحة استُبعدت',0);
 const last=$('summary-table').locator('tbody tr').last();
 assert.deepEqual(await last.locator('td').allTextContents(),['2025-02',ar(230),ar((230/220-1)*100),ar((230/110-1)*100)]);
 const raw=await download(btn('نزّل البيانات الخام CSV'));
 assert.match(raw.toString('utf8'),/2024-01-01T00:00:00.000Z/);
 const clean=await download(prep().getByRole('button',{name:'نزّل النسخة النظيفة CSV',exact:true}));
 assert.match(clean.toString('utf8'),/2025-02-01T00:00:00.000Z/);
 for(const [name,bytes] of [['replay-econ.csv',raw],['clean-econ.csv',clean]]){
  await upload(name,bytes);await approve();await run();await result();await metric('عدد الأشهر الصالحة',14);
 }
 await $('mode').selectOption('forecast');await run();await result();
 assert.match(await $('forecast-result').textContent(),/١٨ شهرًا/);
 await $('horizon').fill('13');await $('mode').selectOption('trend');assert.equal(await $('horizon').isDisabled(),true);await run();await result();await metric('عدد الأشهر الصالحة',14);
 await btn('ولّد مؤشرًا شهريًا').click();await $('mode').selectOption('forecast');await $('horizon').fill('6');await run();await result();
 assert.match(await $('forecast-result').textContent(),/ARIMA\(1,1,0\)/);
 assert.equal(await $('forecast-result').locator('table').first().locator('tbody tr').count(),4);
 // DiD unremoved template rows must not appear as treatment arms.
 await upload('policy.csv',didCSV());await approve();await $('mode').selectOption('did');
 assert.deepEqual(await $('did-treated').locator('option').allTextContents(),['اختر المجموعة','معالج','مقارن'].sort((a,b)=>a.startsWith('اختر')?-1:b.startsWith('اختر')?1:a.localeCompare(b,'ar')));
 await $('did-treated').selectOption('معالج');await $('did-post').selectOption({label:'2024-03'});
 assert.equal(await $('did-confirm').isChecked(),false);await run();await result();await metric('الفرق في الفروق',8);await metric('صفوف ناقصة أو غير صالحة',2);
 const ciRow=$('metrics').locator('tr').filter({hasText:'فاصل ثقة'});assert.equal(await ciRow.locator('td').last().textContent(),'—');
 await $('did-confirm').check();await run();await result();assert.notEqual(await ciRow.locator('td').last().textContent(),'—');
 assert.equal(await $('figures').locator('svg polyline').count(),2);
 await btn('ولّد بيانات تقييم سياسة').click();await run();await result();await metric('وحدات مجموعة السياسة',30);
 // A Unicode-tab Excel export with heading preamble, reversed signs, footer and missing row.
 await upload('regression.tsv',olsCSV());await prep().getByLabel('استبعد صفوف الإجماليات المعروفة').check();await approve();
 await $('mode').selectOption('ols');
 await $('ols-x').getByLabel('الإعلان',{exact:true}).check();await $('ols-x').getByLabel('السعر',{exact:true}).check();
 assert.equal(await $('ols-confirm').isChecked(),false);await run();await result();
 await metric('عدد المشاهدات المستخدمة',14);await metric('الصفوف المستبعدة',1);
 const coefficient=$('summary-table').locator('tr').filter({hasText:'الإعلان'}).locator('td').nth(1);
 assert.equal(await coefficient.textContent(),ar(1.6568891714941336));
 await upload('regression-replay.csv',await download(btn('نزّل البيانات الخام CSV')));await approve();
 await $('ols-x').getByLabel('الإعلان',{exact:true}).check();await $('ols-x').getByLabel('السعر',{exact:true}).check();await run();await result();await metric('عدد المشاهدات المستخدمة',14);
 assert.equal(await coefficient.textContent(),ar(1.6568891714941336));
 await btn('ولّد بيانات الانحدار').click();await run();await result();await metric('عدد المشاهدات المستخدمة',120);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
 await sect.locator('input[data-lab-archive-title]').fill('تقرير مختبر الانحدار');await sect.locator('[data-lab-archive-save]').click();
 await sect.getByText('تقرير مختبر الانحدار',{exact:true}).waitFor();
 await p.reload();await sect.getByRole('button',{name:'فتح التقرير',exact:true}).click();await result();assert.match(await $('result-title').textContent(),/تقرير مختبر الانحدار/);
 const pdf=await p.pdf({format:'A4',preferCSSPageSize:true,printBackground:true});assert(pdf.length>10000);
 await p.goto(base+'/#archive');assert.equal(await p.locator('#archive-list').getByText('تقرير مختبر الانحدار',{exact:true}).count(),0);
 await p.goto(base+'/#economics');p.once('dialog',d=>d.accept());await sect.getByRole('button',{name:'حذف',exact:true}).click();await sect.getByText('لا توجد تقارير محفوظة في هذا القسم.',{exact:true}).waitFor();
 assert.deepEqual(faults,[]);
 console.log('PASS Economics real UI: multilingual XLSX/CSV + UTF-16 TSV, safe approval/cleanup/roundtrip, four modes, ARIMA, OLS, DiD, archive/print, 390px Chromium.');
}finally{await b?.close();server.close();await rm(work,{recursive:true,force:true});}
