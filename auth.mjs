const day=86400000, maxSession=30*day;
const id=/^[a-f0-9]{64}$/;
const enc=new TextEncoder();
const hex=v=>Array.from(new Uint8Array(v),x=>x.toString(16).padStart(2,'0')).join('');
export const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const sha=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
async function hmac(key,value){
 const k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return crypto.subtle.sign('HMAC',k,enc.encode(value));
}
const mac=async (key,value)=>hex(await hmac(key,value));
function eq(a,b){
 if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;
 let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;
}
async function verifier(password,salt,key){
 const v=await hmac(key,'metrics-pass-v1\0'+password);
 const p=await crypto.subtle.importKey('raw',v,'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(salt),iterations:100000,hash:'SHA-256'},p,256));
}
function newCode(){
 let x;do{x=crypto.getRandomValues(new Uint32Array(1))[0]}while(x>=4294000000);
 return String(x%1000000).padStart(6,'0');
}
const mail=x=>typeof x==='string'&&x.length<=160?x.trim().toLowerCase():'';
export function validPassword(s){
 return typeof s==='string'&&s.length>=12&&s.length<=128&&s.trim()===s&&!/[\u0000-\u001f\u007f]/.test(s)&&new Set(s).size>=5;
}
const validLoginPassword=s=>typeof s==='string'&&s.length>=1&&s.length<=128;
const json=(o={},status=200)=>Response.json(o,{status,headers:{'Cache-Control':'no-store'}});
const config=e=>id.test(e.AUTH_KEY||'')&&typeof e.OWNER_EMAIL==='string'&&e.OTP_EMAIL&&e.OTP_FROM;
const clean=async(storage,prefix,now)=>{
 const l=await storage.list({prefix,limit:128});
 const dead=[...l].filter(([,v])=>v.until<=now).map(([k])=>k);
 if(dead.length)await storage.delete(dead);
};
export async function handleAuth(storage,op,x,e){
 if(!config(e))return json({error:'unavailable'},503);
 const now=Date.now(), owner=mail(e.OWNER_EMAIL);
 if(!owner)return json({error:'unavailable'},503);
 if(op==='ready')return json({ready:Boolean(await storage.get('credential'))});
 if(op==='check'||op==='out'){
  if(!id.test(x.token||''))return json({},401);
  const k='session:'+await sha(x.token);
  if(op==='out'){await storage.delete(k);return json({ok:true});}
  const [sess,creds]=await Promise.all([storage.get(k),storage.get('credential')]);
  return sess?.until>now&&creds&&sess.g===creds.g?json({ok:true}):json({},401);
 }
 if(op==='send'){
  if(!id.test(x.flow||''))return json({error:'reload'},400);
  if(mail(x.email)!==owner)return json({ok:true});
  const code=newCode(), key='otp:'+await sha(x.flow), val=await mac(e.AUTH_KEY,'reset\0'+x.flow+'\0'+code);
  const allowed=await storage.transaction(async tx=>{
   const q=(await tx.get('send-quota')||[]).filter(t=>t>now-3600000);
   if(q.length>=5||q.some(t=>t>now-75000))return false;
   await tx.put('send-quota',[...q,now]);
   await tx.put(key,{val,until:now+10*60000,attempts:0,pending:true});return true;
  });
  if(!allowed)return json({error:'rateSend'},429);
  try{
   await e.OTP_EMAIL.send({from:{name:'مرصد الذات',email:e.OTP_FROM},to:owner,subject:'رمز تعيين كلمة مرور مرصد الذات',text:'رمز التحقق: '+code+'. صالح لمدة 10 دقائق ومن نفس الصفحة التي طلبته منها. إذا لم تطلبه، تجاهل الرسالة ولا تشارك الرمز مع أحد.'});
  }catch{
   await storage.transaction(async tx=>{if((await tx.get(key))?.val===val)await tx.delete(key);});
   return json({error:'unavailable'},503);
  }
  await storage.transaction(async tx=>{const current=await tx.get(key);if(current?.val===val){current.pending=false;await tx.put(key,current);}});
  await clean(storage,'otp:',now);
  return json({ok:true});
 }
 if(op==='reset'){
  if(!id.test(x.flow||''))return json({error:'reload'},400);
  if(!validPassword(x.password))return json({error:'password'},400);
  if(typeof x.code!=='string'||!/^\d{6}$/.test(x.code))return json({error:'code'},400);
  const key='otp:'+await sha(x.flow),val=await mac(e.AUTH_KEY,'reset\0'+x.flow+'\0'+x.code);
  const salt=random(), g=random(),token=random(),sk='session:'+await sha(token);
  const outcome=await storage.transaction(async tx=>{
   const h=await tx.get(key);
   if(!h||h.pending||h.until<=now||h.attempts>=5)return false;
   if(!eq(h.val,val)){
    h.attempts++;
    if(h.attempts>=5)await tx.delete(key);else await tx.put(key,h);
    return false;
   }
   const verify=await verifier(x.password,salt,e.AUTH_KEY);
   const all=await tx.list({prefix:'otp:',limit:128});
   if(all.size)await tx.delete([...all.keys()]);
   await tx.delete('login-quota');
   await tx.put('credential',{salt,verify,g});
   await tx.put(sk,{g,until:now+maxSession});
   return true;
  });
  await clean(storage,'session:',now);
  return outcome?json({token}):json({error:'code'},401);
 }
 if(op==='login'){
  if(mail(x.email)!==owner||!validLoginPassword(x.password))return json({error:'invalid'},401);
  const allowed=await storage.transaction(async tx=>{
   let v=await tx.get('login-quota');
   if(!v||v.until<=now)v={count:0,until:now+15*60000};
   if(v.count>=8)return false;
   v.count++;
   await tx.put('login-quota',v);
   return true;
  });
  if(!allowed)return json({error:'rateLogin'},429);
  const a=await storage.get('credential');
  const v=await verifier(x.password,a?.salt||'00000000000000000000',e.AUTH_KEY);
  if(!a||!eq(v,a.verify))return json({error:'invalid'},401);
  const token=random(),k='session:'+await sha(token);
  const signed=await storage.transaction(async tx=>{
   if((await tx.get('credential'))?.g!==a.g)return false;
   await tx.delete('login-quota');await tx.put(k,{g:a.g,until:now+maxSession});return true;
  });
  await clean(storage,'session:',now);
  return signed?json({token}):json({error:'invalid'},401);
 }
 return json({},404);
}
export const lifetime=maxSession/1000;
