import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
test('worker serves only the configured owner on the deployed hostname',async()=>{
 const env={OWNER_EMAIL:'owner@example.invalid',ACCESS_AUDIENCE:'test-aud',ACCESS_ISSUER:'https://fixture.cloudflareaccess.com'};
 const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 const jwk={...await crypto.subtle.exportKey('jwk',keys.publicKey),kid:'fixture'};
 const old=globalThis.fetch;
 globalThis.fetch=async url=>{assert.equal(url,env.ACCESS_ISSUER+'/cdn-cgi/access/certs');return Response.json({keys:[jwk]});};
 const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 const sign=async data=>{
  const t=enc({alg:'RS256',kid:'fixture'})+'.'+enc({email:env.OWNER_EMAIL,iss:env.ACCESS_ISSUER,exp:Math.floor(Date.now()/1000)+600,aud:[env.ACCESS_AUDIENCE],...data});
  return t+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(t))).toString('base64url');
 };
 try{
  const url='https://metrics.athat.app';
  assert.equal((await worker.fetch(new Request(url),env)).status,403);
  for(const changes of [{email:'other@example.invalid'},{aud:['other']},{exp:1}]){
   const token=await sign(changes);
   assert.equal((await worker.fetch(new Request(url,{headers:{'Cf-Access-Jwt-Assertion':token}}),env)).status,403);
  }
  const token=await sign({});
  const headers={'Cf-Access-Jwt-Assertion':token};
  const ok=await worker.fetch(new Request(url,{headers}),env);
  assert.equal(ok.status,200);
  assert.match(ok.headers.get('Content-Security-Policy'),/connect-src 'none'/);
  assert.match(await ok.text(),/من الدرجات/);
  assert.equal((await worker.fetch(new Request(url+'/app.js',{headers}),env)).status,200);
  assert.equal((await worker.fetch(new Request(url,{method:'POST',headers}),env)).status,405);
  assert.equal((await worker.fetch(new Request('https://other.example.invalid',{headers}),env)).status,404);
 }finally{globalThis.fetch=old;}
});
