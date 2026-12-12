const paths={irt:'irt',assessment:'assessment',psychology:'psychology',economics:'economics','stat-lab':'stat-lab',home:'home',import:'import',analysis:'analysis',report:'report','item-studio':'item-studio',archive:'archive',grades:'import'};
const grade=new Set(['import','analysis','report']);
export const workspaceRoute=()=>{const h=location.hash.slice(1);return Object.hasOwn(paths,h)?paths[h]:'home';};
export function showWorkspace(target){
 if(!Object.hasOwn(paths,target))return;
 if(workspaceRoute()===paths[target]){document.querySelector('[data-screen="'+paths[target]+'"]')?.scrollIntoView({block:'start'});return;}
 location.hash=target==='home'?'home':target;
}
export function installWorkspaceNavigation(){
 const root=document.documentElement;
 root.classList.add('workspace-routing');
 const links=[...document.querySelectorAll('[data-destination]')],screens=[...document.querySelectorAll('[data-screen]')];
 const render=()=>{
  const path=workspaceRoute(),section=grade.has(path)?'grades':path;
  root.dataset.route=path;root.dataset.section=section;
  for(const screen of screens){
   const name=screen.dataset.screen,visible=name===path||(name==='grade-steps'&&section==='grades');
   screen.dataset.active=String(visible);
   if(visible)screen.removeAttribute('aria-hidden');else screen.setAttribute('aria-hidden','true');
  }
  for(const a of links){
   const key=a.dataset.destination,active=a.closest('.workflow-steps')?key===path:key===section;
   if(active)a.setAttribute('aria-current',a.closest('.workflow-steps')?'step':'page');else a.removeAttribute('aria-current');
  }
  const names={irt:'القياس المتقدم',assessment:'الاختبارات والقياس',psychology:'علم النفس والاستبانات',economics:'الاقتصاد والمؤشرات','stat-lab':'المختبر الإحصائي',home:'الرئيسية',import:'استيراد الدرجات',analysis:'نتائج الدرجات',report:'تقرير الدرجات','item-studio':'جودة الاختبار',archive:'الأرشيف'};
  document.title='مرصد الذات | '+names[path];
  window.scrollTo(0,0);
 };
 document.querySelector('.skip-workspace')?.addEventListener('click',e=>{
  e.preventDefault();document.querySelector('main')?.focus({preventScroll:true});
 });
 window.addEventListener('hashchange',render);
 render();
}
