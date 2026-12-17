import assert from 'node:assert/strict';
import {metricsDropbox} from '../dropbox.mjs';
const s=new Map(), box={get:k=>s.get(k),put:(k,v)=>s.set(k,v),delete:k=>s.delete(k),transaction:f=>f(box)};
const env={AUTH_KEY:'0'.repeat(64),METRICS_DROPBOX_ENABLED:'true',METRICS_DROPBOX_APP_KEY:'fixture123'};
const good='a'.repeat(64), bad='b'.repeat(64);let remote, calls=0;
const fake=async(u,o)=>{
 calls++;
 if(u.endsWith('/token')){
  const params=new URLSearchParams(o.body);
  if(params.get('grant_type')==='authorization_code')assert.equal(params.get('redirect_uri'),'https://metrics.athat.app/auth/dropbox/callback');
  assert.match(params.get('code_verifier')??params.get('refresh_token'),/^(?:[A-Za-z0-9_-]{43}|refresh-token-fixture)$/);
  return Response.json({refresh_token:'refresh-token-fixture',scope:'files.content.read files.content.write',access_token:'access-token-fixture'});
 }
 assert.equal(o.headers.Authorization,'Bearer access-token-fixture');
 if(u.endsWith('/upload')){
  const x=JSON.parse(o.headers['Dropbox-API-Arg']);assert.equal(x.path,'/مرصد-الذات-ملخصات.v1.json');
  if(x.mode==='add'&&remote)return Response.json({}, {status:409});
  remote=o.body;return Response.json({rev:'test123'});
 }
 if(u.endsWith('/download')){
  if(!remote)return Response.json({error:{'.tag':'path',path:{'.tag':'not_found'}}},{status:409});
  return new Response(remote,{headers:{'Dropbox-API-Result':JSON.stringify({rev:'test123'})}});
 }
 if(u.endsWith('/revoke'))return new Response(null,{status:204});
 throw Error(u);
};
const req=(op,{session=good,body,link,rev,settings=env}={})=>metricsDropbox(box,new Request('https://metrics-auth.internal/dropbox/'+op,{method:'POST',headers:{'X-Metrics-Session':session,...(link?{'X-Metrics-Link':link}:{}),...(rev!==undefined?{'X-Metrics-Revision':rev}:{})},...(body?{body:JSON.stringify(body)}:{})}),settings,fake);
assert.equal((await req('status',{session:''})).status,401);
assert.equal((await req('status',{settings:{...env,METRICS_DROPBOX_ENABLED:'false'}})).status,503);
const auth=await (await req('connect')).json(), state=new URL(auth.url).searchParams.get('state');
assert.equal(new URL(auth.url).searchParams.get('code_challenge_method'),'S256');
assert.equal(new URL(auth.url).searchParams.get('scope'),'files.content.read files.content.write');
assert.equal((await req('callback',{session:bad,body:{state,code:'fixture'}})).status,400);assert.equal(calls,0);
const linked=await (await req('callback',{body:{state,code:'fixture'}})).json(), link=linked.link;
assert(linked.linked&&link);assert.equal((await req('callback',{body:{state,code:'fixture'}})).status,409);
assert.notDeepEqual(s.get('metrics:dropbox:v1:link').sealed.data,'refresh-token-fixture');
assert.equal((await req('download',{link:'wrong'})).status,409);
assert.equal((await (await req('download',{link})).json()).backup,null);
assert.equal((await req('upload',{link,rev:'',body:{students:['test']}})).status,400);
const body={format:'athat-metrics-dropbox-v1',salt:'a'.repeat(22),iv:'b'.repeat(16),data:'c'.repeat(22)};
assert.equal((await req('upload',{link,rev:'',body})).status,200);
assert.equal((await req('upload',{link,rev:'',body})).status,409);
assert.deepEqual((await (await req('download',{link})).json()).backup,body);
assert.equal((await req('disconnect',{link})).status,200);
assert.equal((await (await req('status')).json()).linked,false);
assert.ok(remote,'disconnect must not remove cloud file');
console.log('PASS: optional default, owner session binding, PKCE, fixed folder file, envelope validation, revision conflict, download and revoke');
