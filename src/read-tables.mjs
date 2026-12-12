import readWorkbook from 'read-excel-file/browser';
import {parseDelimited} from './core.mjs';
function zipCheck(buffer){
 const v=new DataView(buffer);let e=-1;
 for(let i=v.byteLength-22;i>=Math.max(0,v.byteLength-65557);i--)if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===v.byteLength){e=i;break;}
 if(e<0)throw Error('ما قدرنا نقرأ ملف Excel. تأكد أنه XLSX غير محمي بكلمة مرور.');
 const total=v.getUint16(e+10,true);let off=v.getUint32(e+16,true),size=0;
 if(total>1000||v.getUint16(e+4,true)!==0||v.getUint16(e+6,true)!==0)throw Error('بنية ملف Excel غير مدعومة.');
 for(let j=0;j<total;j++){
  if(off+46>e||v.getUint32(off,true)!==0x02014b50)throw Error('محتوى ملف Excel غير مكتمل.');
  size+=v.getUint32(off+24,true);
  if(size>70*1024*1024)throw Error('محتوى ملف Excel كبير جدًا بعد فك الضغط.');
  off+=46+v.getUint16(off+28,true)+v.getUint16(off+30,true)+v.getUint16(off+32,true);
 }
}
export async function readTables(file){
  if(file.size>12*1024*1024)throw Error('الحد الأقصى لحجم الملف ١٢ ميغابايت.');
  const extension=file.name.split('.').at(-1).toLowerCase();
  let sheets;
  if(extension==='xlsx'){const data=await file.arrayBuffer();zipCheck(data);sheets=await readWorkbook(data,{worker:false});}
  else if(extension==='csv'||extension==='tsv'){
   const data=await file.arrayBuffer(),head=new Uint8Array(data,0,Math.min(4,data.byteLength));
   const kind=head[0]===255&&head[1]===254?'utf-16le':head[0]===254&&head[1]===255?'utf-16be':'utf-8';
   let str;try{str=new TextDecoder(kind,{fatal:true}).decode(data);}catch{throw Error('تعذرت قراءة ترميز الملف. احفظ CSV بترميز UTF-8 أو Unicode من Excel.');}
   sheets=[{sheet:'كشف البيانات',data:parseDelimited(str)}];
  }else throw Error('صيغة الملف غير مدعومة. اختر XLSX أو CSV أو TSV.');
 return sheets;
}

export async function readTablesWithDeadline(file,ms=15000){
 let timer;
 try{return await Promise.race([readTables(file),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('تأخرت قراءة الملف. جرّب حفظه في التنزيلات أو استخدم CSV.')),ms);})]);}
 finally{clearTimeout(timer);}
}
