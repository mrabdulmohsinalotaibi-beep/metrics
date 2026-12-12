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
  // The browser's ZIP decoder otherwise tries a blob Worker for large XML entries, which our CSP blocks.
  if(extension==='xlsx'){const data=await file.arrayBuffer();zipCheck(data);sheets=await readWorkbook(data,{worker:false});}
  else if(extension==='csv'||extension==='tsv'){
   const str=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
   sheets=[{sheet:'كشف البيانات',data:parseDelimited(str)}];
  }else throw Error('صيغة الملف غير مدعومة. اختر XLSX أو CSV أو TSV.');
 return sheets;
}
