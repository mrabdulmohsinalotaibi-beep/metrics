import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {strToU8,zipSync} from 'fflate';
import {normalize} from '../src/core.mjs';
import {simulateSurvey} from '../src/lab-psychology.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const script=(await build({entryPoints:[new URL('../src/app.mjs',import.meta.url).pathname],bundle:true,format:'esm',write:false,platform:'browser',target:['es2022','safari16.4','chrome105']})).outputFiles[0].contents;
const mime={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css',webp:'image/webp',woff2:'font/woff2'};
const server=createServer(async(req,res)=>{try{
 const f=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html',ext=f.split('.').at(-1);
 const data=f==='app.js'?script:await readFile(new URL('../public/'+f,import.meta.url));
 res.writeHead(200,{'Content-Type':mime[ext],'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'none'"});res.end(f==='index.html'?data.toString().replace('__METRICS_REPORT_AUTHOR__','المرصد التجريبي'):data);
}catch{res.writeHead(404).end();}});
const data=simulateSurvey({n:500,seed:1488}),headers=['معرف المشارك','تركيز ١','تركيز ٢','تشتت (عكسي)','مثابرة ١','مثابرة ٢','انسحاب (عكسي)'];
const cases=data.rows;
const xmlNs='http://schemas.openxmlformats.org/spreadsheetml/2006/main', relNs='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const xmlEsc=s=>String(s).replace(/[<>&"']/g,m=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[m]));
function sheetXml(rows){return `<worksheet xmlns="${xmlNs}"><sheetData>${rows.map((row,i)=>`<row r="${i+1}">${row.map((v,j)=>{if(v==null)return '';const c=String.fromCharCode(65+j)+(i+1);
 return typeof v==='number'?`<c r="${c}"><v>${v}</v></c>`:`<c r="${c}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
}).join('')}</row>`).join('')}</sheetData></worksheet>`;}
function fixture(rows){
 const rels='http://schemas.openxmlformats.org/package/2006/relationships',types='http://schemas.openxmlformats.org/package/2006/content-types';
 const files={
  '[Content_Types].xml':`<Types xmlns="${types}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
  '_rels/.rels':`<Relationships xmlns="${rels}"><Relationship Id="rId1" Type="${relNs}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  'xl/workbook.xml':`<workbook xmlns="${xmlNs}" xmlns:r="${relNs}"><sheets><sheet name="تعليمات" sheetId="1" r:id="rId1"/><sheet name="الاستجابات" sheetId="2" r:id="rId2"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels':`<Relationships xmlns="${rels}"><Relationship Id="rId1" Type="${relNs}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${relNs}/worksheet" Target="worksheets/sheet2.xml"/></Relationships>`,
  'xl/worksheets/sheet1.xml':sheetXml([['ورقة تعليمات فقط']]),'xl/worksheets/sheet2.xml':sheetXml(rows)
 };
 return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([p,s])=>[p,strToU8(s)]))));
}
const messy=[['كشف الاستجابات (بيانات اختبارية)'],[],headers,...cases.slice(0,220),[],headers, ...cases.slice(220), cases[0],['MISSING',3,null,4,3,3,3],['INVALID',1,9,4,3,3,3],['المجموع',0,0,0,0,0,0]];
const CSV=rows=>Buffer.from('\ufeff'+rows.map(r=>r.map(s=>s??'').join(';')).join('\r\n'));
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const b=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
 p.setDefaultTimeout(5500);const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const base='http://127.0.0.1:'+server.address().port;
 await p.goto(base); await p.getByRole('link',{name:/علم النفس والاستبانات/}).click();
 await p.locator('#psychology[data-active=true]').waitFor();
 const submit=p.getByRole('button',{name:'حلّل البُعد',exact:true}), method=p.locator('#psy-method'), result=p.locator('#psy-result');
 const prepare=async (name,mimeType,buffer)=>{
  await p.locator('#psy-file').setInputFiles({name,mimeType,buffer});
  const prep=p.locator('#psychology .data-prep');await prep.waitFor();
  assert.equal(await prep.getByLabel('رقم صف العناوين في الملف').inputValue(),'3');
  for(const label of ['استبعد صفوف الإجماليات المعروفة','استبعد العناوين المكررة وسط الجدول','استبعد الصفوف المطابقة تمامًا'])
   await prep.getByLabel(label).check();
  await prep.getByRole('button',{name:'اعتمد البيانات'}).click();
  await p.getByText('اعتمدت البيانات بعد المعاينة.',{exact:true}).waitFor();
 };
 const select=async names=>{for(const n of names)await p.getByRole('checkbox',{name:'استخدم البند '+normalize(n),exact:true}).check();};
 const reverse=async name=>p.getByRole('checkbox',{name:'اعكس البند '+normalize(name),exact:true}).check();
 await prepare('messy-survey.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',fixture(messy));
 assert.equal(await p.locator('#psy-sheet option:checked').textContent(),'الاستجابات');
 await select(headers.slice(1));await reverse(headers[3]);await reverse(headers[6]);
 await p.locator('#psy-title').fill('تحليل تجريبي من إكسل');
 await submit.click(); await result.waitFor();
 assert.match(await p.locator('#psy-summary tr').filter({hasText:'الاستجابات المكتملة المستخدمة'}).innerText(),/٥٠٠/);
 assert.match(await p.locator('#psy-summary tr').filter({hasText:'المستبعدة'}).innerText(),/٢/);
 await method.selectOption('efa');await p.locator('#psy-factors').fill('2');await submit.click();
 await p.getByText('التحليل العاملي الاستكشافي (ML + Varimax)',{exact:true}).waitFor();
 assert.equal(await p.locator('#psy-model svg').count(),1);
 assert.equal(await p.locator('#psy-model tbody').last().locator('tr').count(),6);
 await p.locator('#psy-factors').fill('9');
 await method.selectOption('score');await submit.click();await result.waitFor();
 assert.equal(await p.locator('#psy-model').isVisible(),false);
 await prepare('messy-survey.csv','text/csv',CSV(messy.map((r,i)=>i===4?r.map(x=>typeof x==='number'?String(x).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]):x):r)));
 await select(headers.slice(1,4));await reverse(headers[3]);
 await p.locator('#psy-title').fill('تحليل توكيدي من CSV');
 await method.selectOption('cfa');await submit.click();
 await p.getByText('التحليل العاملي التوكيدي الأحادي (ML)',{exact:true}).waitFor();
 await p.getByText('أوميغا أحادي البُعد',{exact:true}).waitFor();
 assert.match(await p.locator('#psy-model tr').filter({hasText:'أوميغا أحادي البُعد'}).innerText(),/٠٫٨٣٧/);
 assert.match(await p.locator('#psy-model').textContent(),/درجات الحرية صفر/);
 assert.match(await p.locator('#psy-summary tr').filter({hasText:'الاستجابات المكتملة المستخدمة'}).innerText(),/٥٠٠/);
 const dl=p.waitForEvent('download');await p.locator('#psy-export').click();const csv=await readFile(await (await dl).path(),'utf8');
 assert.match(csv,/أوميغا/);assert.doesNotMatch(csv,/SUR-00001|MISSING|INVALID/);
 const pdf=await p.pdf({format:'A4',preferCSSPageSize:true,printBackground:true});assert.ok(pdf.length>12000);
 await p.locator('#psychology [data-lab-archive-save]').click();
 await p.getByText('حُفظ ملخص التقرير مشفّرًا في أرشيف القسم.',{exact:true}).waitFor();
 await p.locator('#psychology [data-lab-archive-list] .archive-card').filter({hasText:'تحليل توكيدي من CSV'}).waitFor();
 await p.reload();
 await p.locator('#psychology [data-lab-archive-list] .archive-card').filter({hasText:'تحليل توكيدي من CSV'}).getByRole('button',{name:'فتح التقرير'}).click();
 await p.getByText('أوميغا أحادي البُعد',{exact:true}).waitFor();
 assert.match(await p.locator('#psy-model tr').filter({hasText:'أوميغا أحادي البُعد'}).innerText(),/٠٫٨٣٧/);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
 const duplicate=[headers.slice(0,3),['0001',2,4],['0002',2,4],['0001',4,3],[null,3,2]];
 await p.locator('#psy-file').setInputFiles({name:'duplicate.csv',mimeType:'text/csv',buffer:CSV(duplicate)});
 await p.getByText('تم استيراد البيانات. راجع الأعمدة قبل التحليل.',{exact:true}).waitFor();
 assert.equal(await p.locator('#psy-participant').inputValue(),'0');
 assert.equal(await p.getByRole('checkbox',{name:'استخدم البند معرف المشارك',exact:true}).isDisabled(),true);
 await select(headers.slice(1,3));await submit.click();
 await p.getByText(/معرّف مشارك مكرر/).waitFor();
 assert.equal(await result.isVisible(),false);
 await p.locator('#psy-participant').selectOption('');await submit.click();await result.waitFor();
 assert.match(await p.locator('#psy-interpretation').textContent(),/يفترض التحليل أن كل صف لشخص مستقل/);
 assert.match(await p.locator('#psy-summary tr').filter({hasText:'الاستجابات المكتملة المستخدمة'}).innerText(),/٤/);
 assert.deepEqual(errors,[]);
 console.log('PASS psychology: messy two-sheet XLSX + CSV, preparation, scoring, EFA, invalid-factor switch, CFA/omega, CSV/PDF, encrypted archive reopen and repeated-participant validation.');
}finally{await b.close();server.close();}
