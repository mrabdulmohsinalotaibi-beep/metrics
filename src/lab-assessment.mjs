import {el, downloadRows} from './domain-lab-ui.mjs';
export function generateAssessment(count=200,seed=1488,questions=20){
 if(!Number.isInteger(count)||count<10||count>5000||!Number.isInteger(questions)||questions<5||questions>60||!Number.isInteger(seed)||seed<0||seed>4294967295)throw Error('العينة من ١٠ إلى ٥٠٠٠، والأسئلة من ٥ إلى ٦٠، والبذرة عدد صحيح غير سالب.');
 let s=seed>>>0;const rand=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return (s+.5)/4294967296;};
 const option=['A','B','C','D'],key=Array.from({length:questions},()=>Math.floor(rand()*4)),labels=key.map((_,i)=>'Q'+(i+1));
 const skills=['الفهم','التطبيق','الاستدلال'],answers=[],grades=[];
 for(let i=0;i<count;i++){
  const id='SIM-'+String(i+1).padStart(5,'0'),ability=(rand()+rand()-1)*2,section=['أ','ب','ج'][i%3],grade=['أول متوسط','ثاني متوسط','ثالث متوسط'][Math.floor(i/3)%3];
  let score=0;const a=key.map((ans,j)=>{let pick;if(rand()<.25+.75/(1+Math.exp(-(ability-(j/(questions-1)-.5)*2.5)))){score++;pick=ans;}else pick=(ans+1+Math.floor(rand()*3))%4;return option[pick];});
  grades.push([id,grade,section,score,questions]);answers.push([id,...a]);
 }
 return {grades:[['معرف الطالب','الصف','الشعبة','الدرجة','الدرجة العظمى'],...grades],
  answers:[['معرف الطالب',...labels],...answers],
  key:[['السؤال','الإجابة الصحيحة','البدائل','المهارة'],...key.map((x,j)=>[labels[j],option[x],'A|B|C|D',skills[j%skills.length]])]};
}
export function installAssessmentLanding(root){
 if(!root)return;
 const form=root.querySelector('form'),status=root.querySelector('[role=status]'),downloads=root.querySelector('.assessment-downloads');
 form.addEventListener('submit',e=>{e.preventDefault();try{
  const field=n=>form.elements.namedItem(n).valueAsNumber;const v=generateAssessment(field('count'),field('seed'),field('questions'));
  downloads.replaceChildren(...[['درجات الطلاب','grades'],['إجابات الطلاب','answers'],['مفتاح التصحيح','key']].map(([caption,key])=>{const b=el('button','نزّل '+caption+' CSV');b.className='button light';b.type='button';b.addEventListener('click',()=>downloadRows('athat-simulated-'+key+'.csv',v[key]));return b;}));
  status.textContent='تم التوليد. استخدم ملف الدرجات في «تحليل الدرجات»، أو ملف الإجابات مع المفتاح في «جودة الاختبار». البيانات افتراضية.';
 }catch(err){status.textContent=err.message;}});
}
