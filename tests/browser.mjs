import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',webp:'image/webp',woff2:'font/woff2'};
const server=createServer(async(req,res)=>{const u=new URL(req.url,'http://localhost'),f=u.pathname==='/'?'index.html':u.pathname.slice(1);try{
 const b=await readFile(new URL('../dist/'+f,import.meta.url));
 res.writeHead(200,{'Content-Type':types[f.split('.').at(-1)],'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'none'"});res.end(b);
}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port,b=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const page=await b.newPage({viewport:{width:1440,height:1060},acceptDownloads:true});
 const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(base))external.push(r.url());});
 await page.goto(base);await page.getByText('بيانات تجريبية',{exact:true}).waitFor();
 await page.evaluate(()=>document.fonts.ready);
 await page.screenshot({path:'/tmp/metrics-desktop.png',fullPage:true});
 await page.locator('#file0').setInputFiles(new URL('./synthetic.xlsx',import.meta.url).pathname);
 await page.locator('#mode0').waitFor();
 assert.equal(await page.locator('#mode0').inputValue(),'column');
 await page.locator('#file1').setInputFiles({name:'after.csv',mimeType:'text/csv',buffer:Buffer.from('عنوان التقرير\n\nرقم الطالب,النسبة المئوية,الصف,الفصل,المهارة\n0007,٩٠,أول متوسط,١,قراءة الرسوم\n0008,٧٠,أول متوسط,١,قراءة الرسوم\n0009,,أول متوسط,٢,قراءة الرسوم\nالمجموع,80,,,')});
 await page.locator('#mode1').waitFor();
 assert.equal(await page.locator('#mode1').inputValue(),'percent');
 await page.getByRole('button',{name:/حلّل النتائج/}).click();
 await page.getByText('تحليل محلي',{exact:true}).waitFor();
 assert.match(await page.locator('#cohort').textContent(),/اعتمد قابلية المقارنة/);
 await page.locator('#comparable').check();
 assert.match(await page.locator('#cohort').textContent(),/٢ نتيجة مطابقة/);
 assert.match(await page.locator('#cards .metric').last().innerText(),/\+١٢٫٥/);
 assert.match(await page.locator('#quality-content').textContent(),/درجات غير متوفرة/);
 const dl=page.waitForEvent('download');
 await page.getByRole('button',{name:'تصدير CSV'}).click();
 const download=await dl;const csv=await readFile(await download.path(),'utf8');
 assert.match(csv,/قراءة الرسوم/);assert.doesNotMatch(csv,/000[78]|PERSONAL-NAME/);
 // The browser's beforeprint handler must include the note even with Ctrl+P.
 await page.locator('#plan').fill('مراجعة طريقة قراءة المحاور ثم إعادة القياس.');
 const print=await page.pdf({path:process.env.PRINT_SAMPLE||undefined,format:'A4',preferCSSPageSize:true,printBackground:true});assert.ok(print.length>12000);
 assert.match(await page.locator('#print-title').textContent(),/تقرير نتائج القياس/);
 assert.match(await page.locator('#printed-plan').textContent(),/إعادة القياس/);
 assert.match(await page.locator('#print-quality').textContent(),/غير متوفرة/);
 assert.match(await page.locator('#print-type').textContent(),/قبلي وبعدي/);
 assert.equal(await page.locator('.report-emblem img').evaluate(img=>img.complete&&img.naturalWidth>0),true);
 if(process.env.PRINT_LONG){
  const load='رقم الطالب,النسبة المئوية,الصف,المهارة\n'+Array.from({length:93},(_,i)=>'DEMO-'+i+','+(50+i%50)+',أول متوسط,مهارة تجريبية '+(i+1)).join('\n');
  await page.locator('#clear').click({trial:true});
  page.once('dialog',d=>d.accept());await page.locator('#clear').click();
  await page.locator('#file0').setInputFiles({name:'print-long.csv',mimeType:'text/csv',buffer:Buffer.from(load)});
  await page.locator('#mode0').waitFor();await page.locator('#run').click();
  await page.getByText('تحليل محلي',{exact:true}).waitFor();
  await page.pdf({path:process.env.PRINT_LONG,format:'A4',preferCSSPageSize:true,printBackground:true});
 }
 const mobile=await b.newPage({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:1,hasTouch:true});
 await mobile.goto(base);await mobile.evaluate(()=>document.fonts.ready);
 assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth),390);
 await mobile.screenshot({path:'/tmp/metrics-mobile.png',fullPage:true});
 assert.deepEqual(errors,[]);
 assert.deepEqual(external,[]);
 console.log('PASS desktop/mobile, XLSX and CSV, Arabic scale and stable ID matching, CSV/PDF and no external data requests.');
}finally{await b.close();server.close();}
