import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {createRequire} from 'node:module';
import {syncStorage} from '../sync-store.mjs';
import {importRecovery,keyProbe,pack} from '../src/sync-crypto.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const fields=new Map();
const storage={
 async get(k){return Array.isArray(k)?new Map(k.map(x=>[x,structuredClone(fields.get(x))])):structuredClone(fields.get(k));},
 async put(k,v){if(typeof k==='string')fields.set(k,structuredClone(v));else for(const [x,y] of Object.entries(k))fields.set(x,structuredClone(y));},
 async delete(k){for(const x of Array.isArray(k)?k:[k])fields.delete(x);},
 async list({prefix,limit}){return new Map([...fields].filter(([k])=>k.startsWith(prefix)).slice(0,limit));}
};
let queue=Promise.resolve(); storage.transaction=fn=>{const result=queue.then(()=>fn(storage));queue=result.catch(()=>{});return result;};
const csp="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'";
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',webp:'image/webp',woff2:'font/woff2'};
const bridge=await readFile(new URL('../android/bridge.js',import.meta.url),'utf8');
const server=createServer(async(q,res)=>{
 try{
  const url=new URL(q.url,'http://127.0.0.1');
  if(url.pathname.startsWith('/api/sync/')||url.pathname.startsWith('/api/account-sync/')){
   const r=new Request('https://metrics-auth.internal'+url.pathname.slice(4),{method:q.method,headers:q.headers,...(q.method==='PUT'?{body:Readable.toWeb(q),duplex:'half'}:{})});
   const a=await syncStorage(storage,r,'cc'.repeat(32));res.writeHead(a.status,Object.fromEntries(a.headers));res.end(Buffer.from(await a.arrayBuffer()));return;
  }
  const asset=url.pathname==='/'?'index.html':url.pathname.substring(1);
  const b=await readFile(new URL('../dist/'+asset,import.meta.url));
  res.writeHead(200,{'Content-Type':types[asset.split('.').at(-1)]||'application/octet-stream','Content-Security-Policy':csp,'Cache-Control':'no-store'});res.end(b);
 }catch(e){res.writeHead(e.code==='ENOENT'?404:500);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const first=await (await browser.newContext()).newPage(), second=await (await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true})).newPage(), errs=[];
 const go=async (page,route)=>{await page.goto(base+'/#'+route);await page.waitForFunction(x=>document.documentElement.dataset.route===x,route);};
 for(const p of [first,second]){p.on('pageerror',e=>errs.push(e.message));await go(p,p===first?'import':'archive');}
 await first.locator('#archive-title').fill('اختبار مزامنة الدرجات');
 await first.locator('#file0').setInputFiles({name:'sample.csv',mimeType:'text/csv',buffer:Buffer.from('رقم الطالب,النسبة المئوية,الصف,الفصل\nFAKE-STUDENT-A,90,أول متوسط,1\nFAKE-STUDENT-B,72,أول متوسط,1')});
 await first.locator('#mode0').waitFor();
 await first.locator('#run').click();
 await go(first,'archive');await first.locator('.archive-card').first().waitFor();
 await first.waitForFunction(()=>document.querySelector('#sync-status').textContent.includes('آخر مزامنة:'));
 await first.waitForTimeout(1500);
 assert.equal(fields.size,3);
 for(const value of fields.values())if(value instanceof Uint8Array)assert.doesNotMatch(Buffer.from(value).toString('utf8'),/FAKE-STUDENT-A|اختبار مزامنة/);
 await second.reload();
 await second.getByRole('heading',{name:'اختبار مزامنة الدرجات'}).waitFor();
 await second.getByRole('button',{name:'فتح وتعديل'}).click();
 await second.getByText("مفتوح من الأرشيف. تحفظ التعديلات هنا.",{exact:true}).waitFor();
 assert.equal(await second.locator('#archive-title').inputValue(),'اختبار مزامنة الدرجات');
 await second.locator('#archive-title').fill('تعديل من الجهاز الثاني');
 await go(second,'archive');await second.waitForFunction(()=>document.querySelector('#sync-status').textContent.includes('آخر مزامنة:'));
 await second.waitForTimeout(1500);
 await first.reload();
 await first.getByRole('heading',{name:'تعديل من الجهاز الثاني'}).waitFor();
 await second.reload();
 await second.getByRole('heading',{name:'تعديل من الجهاز الثاني'}).waitFor();
 second.once('dialog',d=>d.accept());
 await second.getByRole('button',{name:'حذف',exact:true}).click();
 await second.getByText('ما فيه تحليلات محفوظة.',{exact:false}).waitFor();
 await second.waitForTimeout(1500);
 await first.reload();
 await first.locator('#sync-status').waitFor();
 await first.getByText('ما فيه تحليلات محفوظة.',{exact:false}).waitFor();
 assert.equal([...fields.values()].filter(x=>x.deleted).length,1);

 // Run item analysis on the phone-size context and reopen it from the synced archive.
 await go(second,'item-studio');await second.getByRole('button',{name:'جرّب مثالًا',exact:true}).click();
 await second.locator('#item-table table').waitFor();
 assert.equal(await second.locator('#item-table tbody tr').count(),5);
 assert.equal(await second.locator('.archive-card').count(),0);
 await second.locator('#item-title').fill('جودة اختبار تجريبي');
 const upload=(filename,content)=>({name:filename,mimeType:'text/csv',buffer:Buffer.from(content)});
 await second.locator('#item-answers').setInputFiles(upload('answers.csv','اسم الطالب,معرف الطالب,Q1,Q2,Q3\nPRIVATE-STUDENT,S-1,A,B,C\nSN-2,S-2,A,B,C\nSN-3,S-3,B,B,B\nSN-4,S-4,B,A,B\nSN-5,S-5,A,B,'));
 await second.locator('#item-key').setInputFiles(upload('key.csv','السؤال,الإجابة الصحيحة,البدائل,المهارة\nQ1,A,A|B|C,قراءة\nQ2,B,A|B|C,حساب\nQ3,C,A|B|C,قراءة'));
 await second.locator('#item-run').click();
 await second.getByText('حُفظ تحليل الاختبار في الأرشيف.',{exact:true}).waitFor();
 assert.equal(await second.locator('#item-table tbody tr').count(),3);
 assert.match(await second.locator('#item-quality').textContent(),/الفارغة: ١/);
 assert.equal(await second.locator('#item-detail tbody tr').count(),3);
 await second.locator('#item-note').fill('مراجعة صياغة الفقرة الثانية');
 await second.locator('#item-save').click();
 await second.waitForFunction(()=>document.querySelector('#sync-status').textContent.includes('آخر مزامنة:'));
 await second.waitForTimeout(1300);
 await go(first,'archive');await first.reload();
 await first.locator('.archive-card').filter({hasText:'جودة اختبار تجريبي'}).getByRole('button',{name:'فتح وتعديل'}).click();
 await first.getByText('مفتوح من الأرشيف. تقدر تعدّل الاسم',{exact:false}).waitFor();
 assert.equal(await first.locator('#item-note').inputValue(),'مراجعة صياغة الفقرة الثانية');
 assert.doesNotMatch(await first.locator('#item-results').textContent(),/PRIVATE-STUDENT|S-1/);
 await first.evaluate(()=>{window.print=()=>{};});
 await first.locator('#item-print').click();
 const pdf=await first.pdf({path:process.env.ITEM_PDF||undefined,format:'A4',preferCSSPageSize:true,printBackground:true});
 assert.ok(pdf.length>10000);
 await first.screenshot({path:'/tmp/metrics-item-desktop.png',animations:'disabled'});


 // Upgrade a pre-existing v2 linked device: legacy ciphertext is copied; no recovery-code prompt.
 const legacy=await (await browser.newContext()).newPage();
 const oldCode='a'.repeat(64),oldKey=await importRecovery(oldCode),oldId=crypto.randomUUID();
 const oldEntry={id:oldId,title:'أرشيف قبل تحديث المزامنة',created:Date.now(),updated:Date.now(),sampleCount:1,paired:false};
 const oldObject={entry:oldEntry,snapshot:{version:1,source:[],analysis:{type:'real',first:{rows:[{score:75}],ignored:{}}}}};
 const oldPut=(path,body,headers={})=>syncStorage(storage,new Request('https://metrics-auth.internal/sync/'+path,{method:'PUT',headers,body}));
 assert.equal((await oldPut('key',await keyProbe(oldKey))).status,201);
 assert.equal((await oldPut('record/'+oldId,await pack(oldKey,oldId,oldObject),{'X-Metrics-Revision':'0'})).status,200);
 await legacy.route(base+'/seed-test',route=>route.fulfill({status:200,body:'storage fixture',contentType:'text/html'}));
 await legacy.goto(base+'/seed-test');
 await legacy.evaluate(async ()=>{
  const key=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(170),{name:'AES-GCM'},false,['encrypt','decrypt']);
  await new Promise((resolve,reject)=>{
   const q=indexedDB.open('athat-metrics-archive',2);
   q.onupgradeneeded=()=>{const d=q.result;d.createObjectStore('entries',{keyPath:'id'});d.createObjectStore('reports',{keyPath:'id'});d.createObjectStore('device');d.createObjectStore('sync',{keyPath:'id'});};
   q.onerror=()=>reject(q.error);q.onsuccess=()=>{const db=q.result,t=db.transaction('device','readwrite');t.objectStore('device').put(key,'sync-v2');t.oncomplete=()=>{db.close();resolve();};};
  });
 });
 await go(legacy,'archive');
 await legacy.getByRole('heading',{name:oldEntry.title,exact:true}).waitFor();
 await legacy.waitForFunction(()=>document.querySelector('#sync-status').textContent.includes('آخر مزامنة:'));
 assert.ok(fields.has('ms2:h:'+oldId));assert.ok(fields.has('ms3:h:'+oldId));
 await go(first,'archive');await first.reload();await first.getByRole('heading',{name:oldEntry.title,exact:true}).waitFor();

 // New domain summaries use the same encrypted wire format, but not the grades archive.
 await go(first,'stat-lab');
 await first.getByRole('button',{name:'ولّد البيانات'}).click();
 await first.locator('#lab-run').click();
 await first.locator('#stat-lab input[data-lab-archive-title]').fill('ملخص مختبر مشفّر');
 await first.locator('#stat-lab [data-lab-archive-save]').click();
 await first.getByText('ملخص مختبر مشفّر',{exact:true}).waitFor();
 await first.waitForTimeout(1400);
 await go(second,'stat-lab');await second.reload();
 await second.locator('#stat-lab [data-lab-archive-list]').getByText('ملخص مختبر مشفّر',{exact:true}).waitFor();
 await second.locator('#stat-lab [data-lab-archive-list]').getByRole('button',{name:'فتح التقرير'}).click();
 await second.locator('#lab-result').waitFor();
 assert.match(await second.locator('#lab-interpretation').textContent(),/محاكاة/);
 await go(second,'archive');
 assert.equal(await second.locator('#archive-list').getByText('ملخص مختبر مشفّر',{exact:true}).count(),0);
 assert.deepEqual(errs,[]);
 const mobile=await (await browser.newContext()).newPage();
 await mobile.route('https://metrics.athat.app/**',async route=>{
  const u=new URL(route.request().url());
  await route.fulfill({response:await route.fetch({url:base+u.pathname})});
 });
 await mobile.goto('https://metrics.athat.app/#import');
 assert.equal(await mobile.evaluate(bridge),true);
 await mobile.evaluate(()=>{
  const {port1,port2}=new MessageChannel();window.nativeMessages=[];
  port1.onmessage=e=>window.nativeMessages.push(e.data);
  window.postMessage('athat-native-v1',location.origin,[port2]);
 });
 await mobile.locator('#demo').click();
 await mobile.getByRole('link',{name:/انتقل إلى التقرير/}).click();
 await mobile.locator('#csv').click();
 await mobile.locator('#pdf').click();
 await mobile.waitForFunction(()=>window.nativeMessages.some(x=>x.startsWith('csv:'))&&window.nativeMessages.includes('print'));
 assert.match(await mobile.evaluate(()=>new TextDecoder().decode(Uint8Array.from(atob(window.nativeMessages.find(s=>s.startsWith('csv:')).slice(4)),x=>x.charCodeAt(0)))),/ATHAT Metrics/);
 await mobile.locator('a[href="#home"]').first().click();
 await mobile.locator('.workspace-card[href="#stat-lab"]').click();
 await mobile.getByRole('button',{name:'ولّد البيانات'}).click();
 await mobile.locator('#lab-run').click();
 await mobile.evaluate(()=>{window.nativeMessages.length=0;});
 await mobile.locator('#lab-report').click();await mobile.locator('#lab-print').click();
 await mobile.waitForFunction(()=>window.nativeMessages.some(x=>x.startsWith('csv:'))&&window.nativeMessages.includes('print'));
 assert.match(await mobile.evaluate(()=>new TextDecoder().decode(Uint8Array.from(atob(window.nativeMessages.find(s=>s.startsWith('csv:')).slice(4)),x=>x.charCodeAt(0)))),/محاكاة/);
 console.log('Two separate browser contexts: automatic authenticated sync, encrypted storage, archive edit and deletion, and item PDF; Android bridge CSV and print');
}finally{await browser.close();server.close();}
