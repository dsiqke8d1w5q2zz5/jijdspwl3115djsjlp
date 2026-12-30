// Customer windows, shortcuts and live feedback.
(() => {
'use strict';
const $=id=>document.getElementById(id), form=$('fModal'), detail=$('dModal'), cal=$('calPopup');
const visible=el=>!!el?.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';
const controls='button,input,select,textarea,a[href],[tabindex],summary,[contenteditable=true]';
function tabs(root){return [...root.querySelectorAll(controls)].filter(e=>e.tabIndex>=0&&!e.matches(':disabled')&&!e.closest('[inert]')&&visible(e));}
const style=document.createElement('style');
style.textContent=`
.crm-live{position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.crm-field-error{display:block;color:#a52218;font-size:14px;line-height:1.45;overflow-wrap:anywhere;grid-column:1/-1}
:is(#fModal,#dModal) [aria-invalid=true]{outline:2px solid #ae3020;outline-offset:1px}
#calGrid button.cal-day{background:transparent;color:inherit;border:0;padding:0;min-width:0;font-family:inherit}
#calGrid button.cal-day.today{border:2px solid var(--wood)}
#calGrid button.cal-day.selected{background:var(--deep);color:white}
#calGrid button.cal-day:hover:not(.selected){background:#e7e5e4}
:is(#calPopup,#grid,#dashboard,#buyerMatchDialog) :focus-visible,#_loadMoreBtn:focus-visible{outline:2px solid #126ca5!important;outline-offset:-2px}
#buyerMatchDialog .bm-card.bm-review-current{outline:2px solid #168177;outline-offset:-2px}
@media(max-width:768px),(pointer:coarse){
 #dashboard :is(#dashSchedule,#dashTodo) .dash-clickedit[data-compact-actions]{grid-template-columns:minmax(0,1fr) 76px}
 #grid .btn-history,#dashboard .dash-item .btn-ic,#dashboard .dash-head button,#dashboard button[title^="新增"]{min-height:36px!important;min-width:36px!important}
 #fModal .btn-fill{position:relative;min-width:36px}
 #fModal .btn-fill::after{content:"";position:absolute;inset:-7px -2px}
 #grid .card-quick-actions button,#fModal .cal-btn,#dModal .cal-btn{min-width:40px;min-height:40px}
}
`;
document.head.append(style);
function live(role){
 const el=document.createElement('div');el.className='crm-live';el.setAttribute('role',role);el.setAttribute('aria-atomic','true');document.body.append(el);return el;
}
const polite=live('status'),warning=live('alert');
function announce(message,urgent=false){
 const region=urgent?warning:polite;
 if(!message)return;
 if(region.textContent===message){if(!urgent)return;region.textContent='';}
 region.textContent=message;
}
let resultKey='',seq=0;
function results(count){
 const query=$('searchInput').value.trim(),key=[curFilter,query,count].join('|');
 if(key===resultKey)return;
 resultKey=key;
 if(query||curFilter!=='all')announce((query?'搜尋結果':'目前分類')+'共 '+count+' 筆');
}
function clearError(e){
 if(!e?.dataset.crmError)return;
 const id=e.dataset.crmError;$(id)?.remove();
 const refs=(e.getAttribute('aria-describedby')||'').split(' ').filter(x=>x&&x!==id);
 if(refs.length)e.setAttribute('aria-describedby',refs.join(' '));else e.removeAttribute('aria-describedby');
 delete e.dataset.crmError;e.removeAttribute('aria-invalid');
}
function invalid(e,message){
 showToast(message,'warn',6500);
 if(!e)return;
 clearError(e);
 const label=document.createElement('span');label.className='crm-field-error';label.id='crm-field-'+ ++seq;label.textContent=message;
 e.dataset.crmError=label.id;e.setAttribute('aria-invalid','true');
 e.setAttribute('aria-describedby',((e.getAttribute('aria-describedby')||'')+' '+label.id).trim());
 const group=e.closest('.fg')||e.closest('.roc-date-wrap')||e;
 if(group.matches('.fg'))group.append(label);else group.after(label);
 for(let parent=e.parentElement;parent;parent=parent.parentElement)if(parent.matches('details'))parent.open=true;
 e.focus({preventScroll:true});e.scrollIntoView({block:'center',inline:'nearest'});
}
for(const event of ['input','change'])document.addEventListener(event,e=>clearError(e.target),true);
const dirty=new WeakSet();
function canLeaveDetail(){
 const mounts=[...detail.querySelectorAll('.det-activity-mount')];
 if(!mounts.some(m=>dirty.has(m)||[...m.querySelectorAll('[id$="-memo"]')].some(e=>e.value.trim())))return true;
 if(!confirm('聯繫紀錄或行程尚未儲存。確定要放棄並離開嗎？'))return false;
 detail.dispatchEvent(new Event('crm:discard-activity'));
 return true;
}
for(const evt of ['input','change'])detail.addEventListener(evt,e=>{
 const mount=e.target.closest('.det-activity-mount');if(mount)dirty.add(mount);
},true);

let opener=null,dayFocus='';
function calendarOpener(el){opener=el;dayFocus='';}
function calendarClosed(){
 if(visible(opener)&&cal.contains(document.activeElement))opener.focus({preventScroll:true});
 opener=null;dayFocus='';
}
function calendarRendered(){
 const days=[...cal.querySelectorAll('[data-iso]')];
 const active=days.find(d=>d.dataset.iso===dayFocus)||days.find(d=>d.classList.contains('selected'))||days.find(d=>d.classList.contains('today'))||days[0];
 if(active)active.tabIndex=0;
}
cal.setAttribute('role','dialog');cal.setAttribute('aria-label','選擇日期');
$('calPrevBtn').setAttribute('aria-label','上個月');$('calNextBtn').setAttribute('aria-label','下個月');
$('calTitle').tabIndex=0;$('calTitle').setAttribute('role','button');
cal.addEventListener('keydown',e=>{
 const day=e.target.closest('[data-iso]');
 const step={ArrowRight:1,ArrowLeft:-1,ArrowUp:-7,ArrowDown:7}[e.key];
 if(!day||!step)return;
 e.preventDefault();e.stopPropagation();
 const d=new Date(day.dataset.iso+'T12:00:00');d.setDate(d.getDate()+step);
 calYear=d.getFullYear();calMonth=d.getMonth();dayFocus=localDateISO(d);renderCal();
 cal.querySelector('[data-iso][tabindex="0"]')?.focus();
});
$('calYearPicker').addEventListener('click',()=>{if(!yearPickerOpen)cal.querySelector('[data-iso][tabindex="0"]')?.focus()});

const windows=[form,detail,cal],restore=new Map();
const top=()=>[...document.querySelectorAll('.overlay,.fill-overlay,#calPopup')].filter(visible).sort((a,b)=>(parseInt(getComputedStyle(a).zIndex)||0)-(parseInt(getComputedStyle(b).zIndex)||0)).pop();
function activeWindow(){
 if(document.querySelector('dialog[open]'))return;
 const root=top();return windows.includes(root)?root:null;
}
let source=null;
document.addEventListener('click',e=>{
 const trigger=e.target.closest('button,a,[tabindex],.card,.dash-item');
 source=trigger?.matches('.card')?trigger.querySelector('.card-name'):trigger;
 setTimeout(()=>source=null,0);
},true);
function manage(root){
 const open=visible(root);
 if(open===restore.has(root))return;
 if(open){
  const el=source||document.activeElement;
  restore.set(root,{el,id:el?.id,action:el?.closest('[onclick]')?.getAttribute('onclick')});
  if(activeWindow()!==root)return;
  if(root===cal)cal.querySelector('[data-iso][tabindex="0"]')?.focus({preventScroll:true});
  else if(!root.contains(document.activeElement))root.focus({preventScroll:true});
 }else{
  const {el,id,action}=restore.get(root);restore.delete(root);
  if(root===cal||document.querySelector('dialog[open]'))return;
  const other=top();
  let target=visible(el)?el:id?$(id):null;
  if(!visible(target)&&action){
   target=[...document.querySelectorAll('[onclick]')].find(e=>e.getAttribute('onclick')===action&&visible(e));
   if(target?.matches('.card'))target=target.querySelector('.card-name');
  }
  if(other&&!other.contains(target))target=other;
  if(!visible(target)||target===document.body)target=document.querySelector('.sidebar .filter-btn.active')||$('searchInput');
  (visible(target)?target:$('searchInput')).focus({preventScroll:true});
 }
}
for(const root of windows){
 if(root!==cal){
  root.tabIndex=-1;root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-label',root===form?'客戶資料表單':'客戶詳情');
 }
 new MutationObserver(()=>manage(root)).observe(root,{attributes:true,attributeFilter:['style','class']});
}
let composing=false;
document.addEventListener('compositionstart',()=>composing=true,true);
document.addEventListener('compositionend',()=>composing=false,true);
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||e.isComposing||composing||e.keyCode===229||e.ctrlKey||e.altKey||e.metaKey||document.querySelector('dialog[open]'))return;
 const t=e.target;
 if(e.key==='Tab'){
  const root=activeWindow();if(!root)return;
  const items=tabs(root),i=items.indexOf(t);
  if(i<0||(e.shiftKey?i===0:i===items.length-1)){
   e.preventDefault();(items.at(e.shiftKey?-1:0)||root).focus();
  }
  return;
 }
 if(e.repeat&&e.key==='Enter'&&t.closest('#fModal,#dModal,#calPopup')&&!t.matches('textarea,[contenteditable]')){e.preventDefault();return;}
 if(e.repeat||e.shiftKey)return;
 if(['Enter',' '].includes(e.key)&&t.matches('[data-crm-trigger],#_loadMoreBtn,#calTitle')){
  e.preventDefault();t.click();return;
 }
 if(!['Enter','ArrowLeft','ArrowRight'].includes(e.key))return;
 const root=activeWindow();if(!root||root===cal||!root.contains(t))return;
 if(e.key==='Enter'){
  if(root===form&&t.matches('input:is([type=text],[type=tel],[type=email],[type=number],:not([type]))')&&!t.closest('[role=combobox],.fill-menu')&&!t.hasAttribute('list')){
   e.preventDefault();saveClient();
  }
  return;
 }
 if(t.closest('input,select,textarea,[contenteditable],[role=tablist],[role=combobox],[role=slider],[role=menu],[role=listbox]'))return;
 const dir=e.key==='ArrowLeft'?-1:1;
 if(root===detail&&currentDetId){e.preventDefault();navDet(dir);}
 if(root===form&&editId){e.preventDefault();navEdit(dir);}
});
function keyboard(el){
 if(el.tabIndex>=0||el.matches('button,a'))return;
 el.tabIndex=0;el.dataset.crmTrigger='';el.setAttribute('role','button');
}
function decorateCards(root){
 root.querySelectorAll('.card[onclick] .card-name,.dash-item-name[onclick],.dash-sched-item[onclick],.dash-todo-item[onclick],.expire-item[onclick]').forEach(el=>{
  if(el.matches('.dash-todo-item')){keyboard(el.querySelector('.dash-todo-memo')||el);}else if(el.matches('.dash-sched-item')){
   const line=el.querySelector('.dash-item-memo,.dash-item-text,.dash-sched-memo');
   if(line&&!line.querySelector('button,a,[onclick]'))keyboard(line);
   else if(!el.hasAttribute('data-crm-trigger')){
    el.tabIndex=0;el.dataset.crmTrigger='';el.setAttribute('aria-label','編輯行程 '+el.innerText.trim().slice(0,80));
   }
  }else keyboard(el);
 });
}
function watch(root,run,options={childList:true,subtree:true}){
 if(!root)return;
 run(root);new MutationObserver(()=>run(root)).observe(root,options);
}
for(const id of ['grid','dashboard','expireList'])watch($(id),decorateCards);
function filterStates(root){
 root.querySelectorAll('.filter-btn,.bf-chip,.mobile-nav button').forEach(btn=>{
  if(btn.matches('.filter-btn,.mobile-nav button')){
   if(btn.classList.contains('active'))btn.setAttribute('aria-current','page');else btn.removeAttribute('aria-current');
  }else btn.setAttribute('aria-pressed',String(btn.classList.contains('on')));
 });
}
for(const root of [document.querySelector('.sidebar'),document.querySelector('.mobile-nav'),$('buyerFilter'),$('sellerFilter')])
 watch(root,filterStates,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});

const names={fn:'姓名',fp:'電話','f-idNo':'身分證字號','f-birthday':'生日','det-cl-date':'聯繫日期','det-cl-memo':'聯繫內容','det-qs-date':'行程日期','det-qs-time':'行程時間','det-qs-type':'行程類型','det-qs-memo':'行程內容',fnotes:'備註'};
function labelFields(root){
 root.querySelectorAll('input:not([type=hidden]),select,textarea').forEach(e=>{
  if(e.hasAttribute('aria-labelledby')||e.closest('label'))return;
  const group=e.closest('.fg'),label=group?.querySelector(':scope>label');
  if(label&&group.querySelector('input:not([type=hidden]),select,textarea')===e&&!label.htmlFor){
   if(e.id)label.htmlFor=e.id;
  }
  if(e.hasAttribute('aria-label'))return;
  const scheduleName=e.matches('.sched-type')?'行程類型':e.matches('.sched-time')?'行程時間':e.matches('.sched-recur,#det-qs-recur')?'重複週期':e.matches('.sched-memo')?'行程內容':'';
  const title=names[e.id]||scheduleName||label?.firstChild?.textContent.trim()||e.placeholder||e.title;
  if(title)e.setAttribute('aria-label',title.replace(/\s*\*$/,''));
 });
 root.querySelectorAll('.cal-btn').forEach(btn=>{
  const field=btn.closest('.roc-date-wrap')?.querySelector('input');
  btn.setAttribute('aria-label','選擇'+(field?.getAttribute('aria-label')||'日期'));
 });
 root.querySelectorAll('.btn-x,.schedule-property-choice').forEach(btn=>{
  if(!btn.hasAttribute('aria-label')&&!btn.textContent.trim().replace(/[×✕]/g,''))btn.setAttribute('aria-label',btn.matches('.btn-x')?'關閉':'選擇關聯物件');
 });
}
for(const root of [form,detail]){
 watch(root,labelFields);
 root.addEventListener('click',e=>{
  const label=e.target.closest('.fg>label');
  if(!label||label.control||e.target.closest(controls))return;
  label.parentElement.querySelector('input:not([type=hidden]),select,textarea')?.focus();
 });
}
$('fn')?.setAttribute('aria-required','true');
$('searchInput').setAttribute('aria-label','搜尋姓名、電話、社區、需求、聯繫紀錄');
let syncState='';
watch($('cloudStatus'),el=>{
 const msg=el.textContent.trim(),state=/失敗|錯誤|中斷|離線|無法/.test(msg)?'bad':/已同步/.test(msg)?'ok':'';
 if(state&&state!==syncState){if(state==='bad')announce(msg,true);else if(syncState==='bad')announce('同步已恢復');syncState=state;}
},{childList:true,characterData:true,subtree:true});
window.CRMAccess={invalid,announce,results,calendarOpener,calendarClosed,calendarRendered,canLeaveDetail};
})();
