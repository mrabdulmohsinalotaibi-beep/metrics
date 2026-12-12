import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright-core');
import {irtDemo} from '../src/irt-core.mjs';
import {fileURLToPath} from 'node:url';
const host=process.env.IRT_DIST||fileURLToPath(new URL('../dist',import.meta.url));
const chrome=process.env.CHROME_PATH,width=Number(process.env.IRT_TEST_WIDTH||390);
const server=createServer(async (req,res)=>{const url=new URL(req.url,'http://localhost'),f=url.pathname==='/'?'/index.html':url.pathname;try{const bytes=await readFile(host+f);res.writeHead(200,{'Content-Type':{html:'text/html',css:'text/css',js:'text/javascript',webp:'image/webp',woff2:'font/woff2'}[f.split('.').at(-1)]||'application/octet-stream','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'none'"}).end(bytes)}catch{res.writeHead(404).end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:chrome,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({viewport:{width,height:820}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
 await page.goto('http://127.0.0.1:'+server.address().port+'/#irt');
 const root=page.locator('#irt'),results=root.locator('[data-irt-results]'),state=root.locator('[data-irt-status]');
 const check=async(s)=>{await results.getByRole('heading',{name:s}).waitFor();};
 if(process.env.IRT_XLSX_FIXTURE){
  await root.locator('[data-irt-file]').setInputFiles(process.env.IRT_XLSX_FIXTURE);
  const prep=root.locator('.data-prep');
  await prep.waitFor();
  if(process.env.IRT_MESSY_XLSX_FIXTURE){
   assert.equal(await root.locator('[data-irt-sheet]').inputValue(),'1');
   assert.ok(Number(await prep.getByLabel('رقم صف العناوين في الملف').inputValue())>1);
   await prep.getByLabel('استبعد صفوف الإجماليات المعروفة').check();
   await prep.getByLabel('استبعد العناوين المكررة وسط الجدول').check();
   await prep.getByRole('button',{name:'اعتمد البيانات'}).click();
  }
  await root.locator('[data-irt-source]').getByText(/٦٥٠ صف/).waitFor();
 }else await root.locator('[data-irt-demo]').click();
 await root.locator('[data-irt-run]').click();await check('معايرة الفقرات: نموذج راش');
 await results.getByText(/تقارب التقدير/).waitFor();
 await root.locator('[data-irt-curve]').selectOption('2');
 await results.getByRole('img',{name:/منحنى فقرة 3/}).waitFor();
 await root.getByRole('button',{name:'اعرض تقديرات القدرة دون أسماء (EAP)'}).click();
 await results.getByText('الانحراف المعياري البعدي',{exact:true}).waitFor();
 assert.equal(await results.locator('table').last().locator('tbody tr').count(),50);
 if(process.env.IRT_MESSY_XLSX_FIXTURE){
  const ability=results.locator('table').last();
  await ability.getByRole('columnheader',{name:'رقم الصف في الملف'}).waitFor();
  const header=Number(await root.locator('.data-prep').getByLabel('رقم صف العناوين في الملف').inputValue());
  const ordinal=new Intl.NumberFormat('ar-SA',{numberingSystem:'arab'}).format(header+1);
  assert.equal(await ability.locator('tbody tr').first().getByRole('cell').first().innerText(),ordinal);
 }
 await page.emulateMedia({media:'print'});
 assert.equal(await results.getByText('الانحراف المعياري البعدي',{exact:true}).isVisible(),false);
 await page.emulateMedia({media:'screen'});
 await root.locator('[data-lab-archive-save]').click();
 await state.getByText(/حُفظ ملخص التقرير/).waitFor();
 await root.locator('[data-lab-archive-list]').getByRole('button',{name:'فتح التقرير'}).click();
 await state.getByText(/تم فتح التقرير/).waitFor();
 assert.equal(await root.getByRole('button',{name:'اعرض تقديرات القدرة دون أسماء (EAP)'}).count(),0);
 const d=irtDemo();
 const headers=['record id',...d.headers],numeric=d.rows.map(([g,...r],i)=>[i%2,Number(g==='مقارنة'),...r]);
 const csv=['تقرير تمرين وهمي','',headers.join(';'),...numeric.map(r=>r.join(';')),headers.join(';'),['المجموع',...Array(headers.length-1).fill(0)].join(';')].join('\n');
 await root.locator('[data-irt-file]').setInputFiles({name:'fair-items.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
 const prep=root.locator('.data-prep');await prep.waitFor();
 await prep.getByLabel('استبعد صفوف الإجماليات المعروفة').check();
 await prep.getByLabel('استبعد العناوين المكررة وسط الجدول').check();
 assert.equal(await prep.getByLabel('استبعد الصفوف المطابقة تمامًا').isChecked(),false);
 await prep.getByRole('button',{name:'اعتمد البيانات'}).click();
 await root.locator('[data-irt-source]').getByText(/٦٥٠ صف/).waitFor();
 assert.equal(await root.getByRole('checkbox',{name:'record id',exact:true}).isChecked(),false);
 assert.equal(await root.locator('[data-irt-cols] input[value="1"]').isDisabled(),true);
 await root.locator('[data-irt-model]').selectOption('2pl');await root.locator('[data-irt-run]').click();
 await check('معايرة الفقرات: النموذج ثنائي المعلمة');
 await results.getByText(/تقارب التقدير/).waitFor();assert.equal(await results.locator('table tbody tr').count(),8);
 assert.doesNotMatch(await results.locator('table').innerText(),/record id|المجموعة/u);
 await root.locator('[data-irt-model]').selectOption('dif');await root.locator('[data-irt-run]').click();
 await check('الأداء التفاضلي للفقرات: مانتل–هانزل');
 assert.equal(await results.locator('table tbody tr').count(),8);
 const row=await results.locator('table tbody tr').nth(4).innerText();assert.match(row,/٣٫٤٣٢/);
 await page.evaluate(()=>{window.didPrint=false;window.print=()=>{window.didPrint=true}});
 await root.locator('[data-irt-print]').click();assert.equal(await page.evaluate(()=>window.didPrint),true);
 assert.equal((await page.pdf({format:'A4',printBackground:true})).subarray(0,5).toString(),'%PDF-');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
 assert.deepEqual(errors,[]); console.log('IRT actual site UI pass: Rasch + curve, EAP preview, archival excludes EAP, CSV 2PL and DIF, explicit print at '+width+'.');
}finally{await browser.close();await new Promise(r=>server.close(r));}
