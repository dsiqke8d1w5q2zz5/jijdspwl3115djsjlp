(function(){
'use strict';
let cachedReport,settledRevision,activeRefresh;
const positionsByDay=new Map();
function savePosition(view){
 const section=view.querySelector('.daily-notice-changes');
 if(!section)return;
 positionsByDay.set(view.dataset.day,{tab:Number(section.dataset.selected),tops:[...section.querySelectorAll('[role=tabpanel]')].map(p=>p.scrollTop)});
 if(positionsByDay.size>5)positionsByDay.delete(positionsByDay.keys().next().value);
}
const key='crmDailySearchNotices',seen=new Set();let busy=false,dialog;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function request(type,payload={}){return new Promise((resolve,reject)=>{const id=crypto.randomUUID(),timer=setTimeout(()=>{removeEventListener('message',listen);reject(Error('搜尋助手未回應'));},8000);function listen(e){if(e.source!==window||e.origin!==location.origin||e.data?.channel!=='CRM_BUYER_RESPONSE'||e.data.id!==id)return;clearTimeout(timer);removeEventListener('message',listen);e.data.result?.error?reject(Error(e.data.result.error)):resolve(e.data.result);}addEventListener('message',listen);postMessage({channel:'CRM_BUYER_REQUEST',id,type,payload},location.origin);});}
function known(id){try{return seen.has(id)||JSON.parse(localStorage.getItem(key)||'[]').includes(id);}catch{return seen.has(id);}}
function remember(id){seen.add(id);try{const old=JSON.parse(localStorage.getItem(key)||'[]');localStorage.setItem(key,JSON.stringify([...new Set([...old,id])].slice(-60)));}catch{}}
function timing(r){const a=new Date(r.startedAt),b=new Date(r.finishedAt);if(!Number.isFinite(+a)||!Number.isFinite(+b)||b<a)return '時間紀錄不足，無法計算總耗時';const n=Math.floor((b-a)/1000),fmt=d=>d.toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});return '開始 '+fmt(a)+' · 結束 '+fmt(b)+'｜總耗時 '+Math.floor(n/60)+' 分 '+n%60+' 秒';}
function memberName(m){if(String(m.id).startsWith('inventory:')){const e=window.InventoryMarket?.entries().find(e=>'inventory:'+e.config.id===String(m.id));return e?((e.c.sName||e.c.name||'')+' · '+e.label):'物件 '+m.id;}return (typeof DB!=='undefined'?DB.find(c=>String(c.id)===String(m.id))?.name:null)||'買方 '+m.id;}
const changePriority=kind=>({New:0,部分新上市:0,疑似重刊:2,Down:1,重新上架:2,已下架:3,其中一筆已下架:3})[kind]??4;
const reviewKey='crmDailySearchReviewed';
function reviewCovers(saved,events){try{const prior=Object.fromEntries(JSON.parse(saved));return Object.entries(events).every(([id,kind])=>prior[id]===kind);}catch{return false;}}
function reviewed(){try{return JSON.parse(localStorage.getItem(reviewKey)||'{}');}catch{return {};}}
function refreshChanges(view){
 const section=view.querySelector('.daily-notice-changes');if(!section)return;
 const template=document.createElement('template');template.innerHTML=changes(view.dataset.day,Number(section.dataset.selected),view.dataset.localPending==='true');const next=template.content.firstElementChild;
 if(section.isEqualNode(next))return;
 const positions=[...section.querySelectorAll('[role=tabpanel]')].map(p=>p.scrollTop),focused=section.contains(document.activeElement)?document.activeElement:null;
 const focusId=focused?.id,reviewId=focused?.dataset.reviewKey;
 for(const panel of next.querySelectorAll('[role=tabpanel]')){
  const current=section.querySelector('#'+panel.id);
  if(!current)continue;
  const old=new Map([...current.querySelectorAll('.daily-change-item')].map(li=>[li.querySelector('.daily-review').dataset.reviewKey,li]));
  const list=current.querySelector('ul'),fresh=panel.querySelector('ul');
  if(!list||!fresh){if(!current.isEqualNode(panel))current.replaceChildren(...panel.childNodes);continue;}
  const total=current.querySelector('.daily-change-totals,.daily-single-total'),updated=panel.querySelector('.daily-change-totals,.daily-single-total');
  if(!total?.isEqualNode(updated)){total?.remove();if(updated)current.prepend(updated);}
  let i=0;
  for(const li of [...fresh.children]){
   const k=li.querySelector('.daily-review').dataset.reviewKey,prev=old.get(k);
   const use=prev?.isEqualNode(li)?prev:li;
   if(prev&&prev!==use)prev.remove();
   if(list.children[i]!==use)list.insertBefore(use,list.children[i]||null);
   old.delete(k);i++;
  }
  old.forEach(el=>el.remove());
 }
 for(const tab of next.querySelectorAll('[role=tab]')){
  const live=section.querySelector('#'+tab.id);
  if(live.innerHTML!==tab.innerHTML)live.innerHTML=tab.innerHTML;
 }
 section.querySelectorAll('[role=tabpanel]').forEach((p,i)=>p.scrollTop=positions[i]||0);
 if(focusId)view.querySelector('#'+CSS.escape(focusId))?.focus({preventScroll:true});else if(reviewId)view.querySelector('[data-review-key="'+CSS.escape(reviewId)+'"]')?.focus({preventScroll:true});
}
function markReviewed(view,button){const saved=reviewed(),id=button.dataset.reviewKey;if(button.getAttribute('aria-pressed')==='true')delete saved[id];else saved[id]=button.dataset.reviewSignature;try{localStorage.setItem(reviewKey,JSON.stringify(saved));}catch{view.querySelector('[data-message]').textContent='已看狀態未能保存，請重試。';return;}refreshChanges(view);view.querySelector('[data-review-key="'+CSS.escape(id)+'"]')?.focus({preventScroll:true});}
function captureReviewed(c,watchId,view){
 const items=new Map();for(const row of [...(c.schedules||[]).filter(x=>typeof isAutomaticSearchReminder==='function'&&isAutomaticSearchReminder(x)),...(c.searchReportEvents||[])]){if(row._deleted)continue;const inventory=String(row.id).startsWith('inventory-watch:');if(watchId?!String(row.id).startsWith('inventory-watch:'+watchId+':'):inventory)continue;const field=inventory?'marketEvents':'matchEvents';const id=JSON.stringify([String(c.id),row.id]);items.set(id,{...items.get(id),...Object.fromEntries(Object.entries(row[field]||{}).filter(([id,kind])=>!c.searchReportSuppressions?.[id]&&(!watchId||(view==='transactions')===['成交','成交更正'].includes(kind))))});}return [...items];
}
function commitReviewed(snapshot){const saved=reviewed();for(const [id,events] of snapshot){let prior={};try{prior=Object.fromEntries(JSON.parse(saved[id]));}catch{}saved[id]=JSON.stringify(Object.entries({...prior,...events}).sort(([a],[b])=>a.localeCompare(b)));}localStorage.setItem(reviewKey,JSON.stringify(saved));if(dialog?.open)refreshChanges(dialog);}
function returnToReport(detail){if(dialog?.open&&(detail?._reportEntries||detail?._fromDailyReport)){detail.close();refreshChanges(dialog);dialog.querySelector('[data-change-tab][aria-selected="true"]')?.focus({preventScroll:true});}}
function dropCaption(c,events){
 if(typeof BuyerResults==='undefined')return '';
 const key=Object.keys(events).find(id=>events[id]==='Down');
 const p=BuyerResults.rows(c).find(x=>x.id+'|Down|'+x.priceDroppedAt===key);
 const old=Number(p?.priceBeforeDrop),now=Number(p?.price);
 if(!(old>now&&now>0&&Number.isFinite(old)))return '';
 const fmt=n=>n.toLocaleString('zh-TW',{maximumFractionDigits:2});
 return ' · '+fmt(old)+' → '+fmt(now)+' 萬 · ↓'+fmt(old-now)+' 萬（'+((old-now)*100/old).toFixed(1)+'%）';
}
function changes(day,selected,pending=false){
 const savedReviews=reviewed();
 const groups=[['買方配案',[]],['物件追蹤',[]]];
 for(const c of (typeof DB!=='undefined'?DB:[])){if(c._deleted||c.archived)continue;const items=new Map();
 for(const row of [...(c.schedules||[]).filter(x=>typeof isAutomaticSearchReminder==='function'&&isAutomaticSearchReminder(x)),...(c.searchReportEvents||[])]){if(row.date!==day||row._deleted)continue;const old=items.get(row.id);items.set(row.id,{...old,...row,marketEvents:{...old?.marketEvents,...row.marketEvents},matchEvents:{...old?.matchEvents,...row.matchEvents}});}
 for(const row of items.values()){const inventory=String(row.id).startsWith('inventory-watch:');
 if(!inventory&&(c.buyerMatching?.auto!==true||!hasType(c,'經營買方')))continue;
 const decisionState=inventory?null:globalThis.BuyerGrouping?.reviewState?.(c)||c.buyerMatching;const allEvents=Object.fromEntries(Object.entries((inventory?row.marketEvents:row.matchEvents)||{}).filter(([id])=>{
  if(c.searchReportSuppressions?.[id])return false;
  if(inventory)return true;
  const listing=id.split('|')[0],state=decisionState;
  return !state?.hidden?.includes(listing)&&state?.tracking?.[listing]?.status!=='rejected';
 }));
 const reviewId=JSON.stringify([String(c.id),row.id]),signature=JSON.stringify(Object.entries(allEvents).sort(([a],[b])=>a.localeCompare(b))),isReviewed=reviewCovers(savedReviews[reviewId],allEvents);
 let seen={};
 try{seen=Object.fromEntries(JSON.parse(savedReviews[reviewId]));}catch{}
 const events=isReviewed?allEvents:Object.fromEntries(Object.entries(allEvents).filter(([id,kind])=>seen[id]!==kind));
 const counts={};for(const kind of Object.values(events))counts[kind]=(counts[kind]||0)+1;
 const labels={New:'首次收錄',部分新上市:'新增刊登',疑似重刊:'疑似重刊',Down:'降價',已下架:isReviewed?'已下架':'新下架',其中一筆已下架:isReviewed?'部分刊登下架':'部分新下架',成交:'新公布成交',成交更正:'成交更正',重新上架:'重新上架'};
 const ordered=Object.entries(counts).sort(([a],[b])=>changePriority(a)-changePriority(b));const badges=ordered.map(([kind,n])=>{const tone=kind==='New'||kind==='部分新上市'||kind==='疑似重刊'||kind==='重新上架'?'new':kind==='Down'?'price':/下架/.test(kind)?'off':'trade';return '<span data-change-event="'+esc(kind)+'" class="daily-change-badge daily-change-'+tone+'">'+esc(labels[kind]||kind)+' <b>'+n+'</b> 筆'+(kind==='Down'&&n===1&&!inventory?dropCaption(c,events):'')+'</span>';}).join('');if(badges)groups[inventory?1:0][1].push({isReviewed,counts,priority:Object.entries(events).reduce((rank,[id,kind])=>Math.min(rank,
 inventory?(['Down','New','部分新上市'].includes(kind)?3:6+changePriority(kind)):
 kind==='Down'&&c.buyerMatching?.saved?.includes(id.split('|')[0])?0:
 (row.matchPriority?.[id]??(4+changePriority(kind)))),Infinity),html:'<li class="daily-change-item'+(isReviewed?' daily-change-reviewed':'')+'"><button type="button" class="daily-change-row" data-drop-events="'+esc(JSON.stringify(Object.keys(events).filter(k=>events[k]==='Down')))+'" data-change-client="'+esc(c.id)+'" data-change-record="'+esc(row.id)+'" data-change-kind="'+(inventory?'inventory':'buyers')+'"><b class="daily-change-name">'+esc(c.sName||c.name||'')+'</b><span class="daily-change-property">'+esc(row.propertyRef?.label||'')+'</span><span class="daily-change-badges">'+badges+'</span><span class="daily-change-arrow" aria-hidden="true">›</span></button><button type="button" class="daily-add-schedule" data-schedule-client="'+esc(c.id)+'" data-schedule-record="'+esc(row.id)+'" '+((c.schedules||[]).some(x=>!x._deleted&&x.sourceReportKey===row.id)?'disabled':'')+'>'+((c.schedules||[]).some(x=>!x._deleted&&x.sourceReportKey===row.id)?'已加入':'加入行程')+'</button><button type="button" class="daily-review" data-review-key="'+esc(reviewId)+'" data-review-signature="'+esc(signature)+'" aria-pressed="'+isReviewed+'" title="'+(isReviewed?'撤回已看標記':'標記已看')+'">'+(isReviewed?'撤回':'✓ 已看')+'</button></li>'});}}
 groups.forEach(([,rows])=>rows.sort((a,b)=>Number(a.isReviewed)-Number(b.isReviewed)||Number(!!b.counts.Down)-Number(!!a.counts.Down)||Number(!!b.counts.部分新上市)-Number(!!a.counts.部分新上市)||a.priority-b.priority));
 const unread=groups.findIndex(([,rows])=>rows.some(row=>!row.isReviewed));
 const recap=rows=>{
  if(!rows.length)return '';
  const counts={};
  for(const row of rows)for(const [key,n] of Object.entries(row.counts||{}))counts[key]=(counts[key]||0)+n;
  const totals=[['新增刊登',counts['部分新上市']],['降價',counts.Down],['下架',(counts['已下架']||0)+(counts['其中一筆已下架']||0)],['成交',counts.成交],['更正',counts.成交更正],['重新上架',counts.重新上架],['疑似重刊',counts.疑似重刊],['首次收錄',counts.New]];
  const text=totals.filter(([,n])=>n).map(([name,n])=>'<span class="'+(name==='降價'?'drop':'')+'">'+name+' <b>'+n+'</b></span>').join(' ');
  return text?'<div class="'+(rows.length===1?'daily-single-total':'daily-change-totals')+'">'+text+'<button type="button" data-read-page '+(rows.every(r=>r.isReviewed)?'disabled':'')+'>本頁全部已讀</button></div>':'';
 };
 const active=selected??(unread>=0?unread:groups[0][1].length?0:groups[1][1].length?1:0);
 return '<section class="daily-notice-changes" data-selected="'+active+'"><div class="daily-change-tabs" role="tablist" aria-label="切換變動類別">'+groups.map(([name,rows],i)=>'<button type="button" role="tab" id="dailyChangeTab'+i+'" data-change-tab="'+i+'" aria-selected="'+(i===active)+'" aria-controls="dailyChangePanel'+i+'" tabindex="'+(i===active?0:-1)+'">'+name+' <span>('+rows.filter(r=>!r.isReviewed).length+'／'+rows.length+' 未看)</span></button>').join('')+'</div>'+groups.map(([name,rows],i)=>'<div role="tabpanel" id="dailyChangePanel'+i+'" aria-labelledby="dailyChangeTab'+i+'" '+(i===active?'':'hidden')+'>'+recap(rows)+(rows.length?'<ul class="daily-change-list">'+rows.map(row=>row.html).join('')+'</ul>':'<p class="daily-change-empty">'+(pending?'正在整理搜尋結果；完成後會顯示變動紀錄。':'尚無已保存的變動')+'</p>')+'</div>').join('')+'</section>';
}
function selectChangeTab(view,index){const section=view.querySelector('.daily-notice-changes');if(!section)return;section.dataset.selected=index;section.querySelectorAll('[data-change-tab]').forEach((tab,i)=>{tab.setAttribute('aria-selected',String(i===index));tab.tabIndex=i===index?0:-1;});section.querySelectorAll('[role="tabpanel"]').forEach((panel,i)=>panel.hidden=i!==index);}

function openChange(view,row,eventKind){
 const c=(typeof DB!=='undefined'?DB:[]).find(c=>String(c.id)===row.dataset.changeClient&&!c._deleted&&!c.archived);
 if(!c){view.querySelector('[data-message]').textContent='此案件已封存或移除。';return;}
 if(row.dataset.changeKind==='inventory'){
 const watchId=row.dataset.changeRecord.slice('inventory-watch:'.length,-11),entry=InventoryMarket.entries().find(e=>String(e.c.id)===String(c.id)&&e.config.id===watchId);
 if(!entry){view.querySelector('[data-message]').textContent='此物件的追蹤設定已變更，請從客戶資料查看。';return;}
 const kinds=[...row.querySelectorAll('[data-change-event]')].map(b=>b.dataset.changeEvent);const off=eventKind?['已下架','其中一筆已下架'].includes(eventKind):kinds.length>0&&kinds.every(k=>['已下架','其中一筆已下架'].includes(k));const reportEntries=[...view.querySelectorAll('[data-change-kind="inventory"]')].map(el=>{const watch=el.dataset.changeRecord.slice('inventory-watch:'.length,-11),found=InventoryMarket.entries().find(e=>String(e.c.id)===el.dataset.changeClient&&e.config.id===watch),kinds=[...el.querySelectorAll('[data-change-event]')].map(b=>b.dataset.changeEvent);return found?{key:found.key,inventoryView:kinds.length&&kinds.every(k=>['已下架','其中一筆已下架'].includes(k))?'expired':'active'}:null;}).filter(Boolean);InventoryMarket.open(entry.key,false,{inventoryView:off?'expired':'active',reportEntries,reportDrops:eventKind==='Down'?JSON.parse(row.dataset.dropEvents):null});
 }else{if(c.buyerMatching?.auto!==true){view.querySelector('[data-message]').textContent='此買方目前未開啟配案，請從客戶資料查看。';return;}BuyerMatching.open(c.id);const detail=document.querySelector('.bm-dialog[open]');if(detail)detail._fromDailyReport=true;
 if(detail&&eventKind==='Down'){
  const keys=new Set(JSON.parse(row.dataset.dropEvents||'[]'));
  const listings=BuyerResults.rows(c).filter(p=>keys.has(p.id+'|Down|'+p.priceDroppedAt));
  const demand=detail.querySelector('#bmDemand'),select=detail.querySelector('#bmView');
  const index=(c.bDemands||[]).findIndex(d=>listings.some(p=>BuyerMatchEngine.evaluate(d,p).status!=='excluded'));
  if(index>=0&&demand&&demand.value!==String(index)){demand.value=String(index);demand.dispatchEvent(new Event('change'));}
  detail._reportDrops=keys;
  if(!select.querySelector('[value="reportDrops"]'))select.add(new Option('本次報告降價','reportDrops'));
  detail.querySelector('#bmSource').value='';select.value='reportDrops';select.dispatchEvent(new Event('change'));
  detail.querySelector('#bmResults').scrollTop=0;
 }
 }
}
function addSchedule(view,button){
 const c=DB.find(c=>String(c.id)===button.dataset.scheduleClient&&!c._deleted&&!c.archived),key=button.dataset.scheduleRecord;
 if(!c){view.querySelector('[data-message]').textContent='客戶已變更，請重新開啟報告';return;}
 if((c.schedules||[]).some(x=>!x._deleted&&x.sourceReportKey===key)){button.disabled=true;button.textContent='已加入';return;}
 const lookup=customer=>[...(customer.searchReportEvents||[]),...(customer.schedules||[])].find(x=>x.id===key&&!x._deleted);
 const record=lookup(c),inventory=key.startsWith('inventory-watch:');
 if(!record){view.querySelector('[data-message]').textContent='報告已更新，請重新開啟';return;}
 const refs=record.matchDemandRefs?.length?record.matchDemandRefs:record.propertyRef?[record.propertyRef]:[];
 const refKey=r=>r.propertyKey||r.fingerprint;
 const signature=owner=>{
  const row=lookup(owner);
  return _crmCanonical([row?.matchEvents,row?.marketEvents,row?.matchDemandEvents,row?.matchDemandRefs,row?.propertyRef?.propertyKey,owner.bDemands?.map(d=>d.propertyKey),owner.sProperties?.map(d=>d.propertyKey)]);
 };
 const original=signature(c);
 const popup=document.createElement('dialog');popup.className='daily-schedule-dialog';popup.setAttribute('aria-labelledby','dailyScheduleTitle');
 const date=new Date(),today=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
 const memo=[...button.parentElement.querySelectorAll('.daily-change-badge')].map(x=>x.textContent).join('、');
 popup.innerHTML='<form><h2 id="dailyScheduleTitle">加入行程</h2><p>'+esc((inventory?c.sName:c.bName)||c.name)+(refs.length===1?' · '+esc(refs[0].label):'')+'</p><div class="daily-schedule-fields"><label>日期<input name="date" type="date" required value="'+today+'"></label><label>時間<select name="time">'+buildTimeOptions('')+'</select></label></div><label>行程內容<textarea name="memo" rows="3" required>'+esc(memo)+'</textarea></label><p role="status" data-error></p><footer><button type="button" data-cancel>取消</button><button type="submit">儲存行程</button></footer></form>';
 document.body.append(popup);popup.onclose=()=>{popup.remove();button.focus({preventScroll:true});};popup.querySelector('[data-cancel]').onclick=()=>popup.close();
 ScheduleReminders.mount(popup.querySelector('form'),null,()=>popup.querySelector('[name=date]').value,()=>popup.querySelector('[name=time]').value,popup.querySelector('footer'));
 const form=popup.querySelector('form'),note=form.elements.memo,error=form.querySelector('[data-error]');
 let generated=memo;
 const checked=()=>refs.length<2?refs:refs.filter((r,i)=>form.querySelector('[data-ref="'+i+'"]').checked);
 function describe(){
  const chosen=checked(),keys=new Set(chosen.map(refKey)),counts={};
  const events=Object.entries(record.matchEvents||{}).filter(([id])=>!c.searchReportSuppressions?.[id]);
  const mapped=events.length&&events.every(([id])=>record.matchDemandEvents?.[id]?.length);
  if(mapped)for(const [id,kind] of events){
   if(record.matchDemandEvents[id].some(k=>keys.has(k)))counts[kind]=(counts[kind]||0)+1;
  }
  const summary=mapped?Object.entries(counts).map(([kind,n])=>({New:'首次收錄',Down:'降價'}[kind]||kind)+' '+n+' 筆').join('、'):'整份報告：'+memo;
  const next=chosen.length?'回報 '+chosen.map(r=>r.label).join('、')+' · '+summary:'';
  if(note.value===generated)note.value=next;
  generated=next;error.textContent=chosen.length?'':'請至少選一組需求';
 }
 if(refs.length>1){
  const group=document.createElement('fieldset');
  group.style.cssText='min-width:0;border:1px solid #bed1e0;border-radius:8px;max-height:25vh;overflow:auto';
  group.innerHTML='<legend>關聯需求（可複選）</legend>';
  refs.forEach((ref,i)=>{
   const label=document.createElement('label'),input=document.createElement('input');
   input.type='checkbox';input.dataset.ref=i;input.checked=true;input.style.cssText='width:18px;height:18px;flex:none';
   label.style.cssText='display:flex;flex-direction:row;align-items:center;gap:8px;overflow-wrap:anywhere;padding:7px 0';
   label.append(input,(i+1)+' · '+ref.label);group.append(label);
  });
  form.querySelector('.daily-schedule-fields').before(group);group.onchange=describe;describe();
 }
 form.onsubmit=e=>{
  e.preventDefault();
  const save=form.querySelector('[type=submit]');
  if(save.disabled||!popup.open)return;
  const latest=DB.find(x=>x.id===c.id&&!x._deleted&&!x.archived);
  if(!latest||!lookup(latest)||signature(latest)!==original){
   error.textContent='客戶或報告已更新，未儲存。請保留備註，重新開啟核對。';return;
  }
  const chosen=checked();
  if(refs.length&&!chosen.length){error.textContent='請至少選一組需求';return;}
  if(!note.value.trim()){error.textContent='請輸入行程內容';return;}
  const added=()=>{button.disabled=true;button.textContent='已加入';popup.close();};
  if(latest.schedules?.some(x=>!x._deleted&&x.sourceReportKey===key)){added();return;}
  save.disabled=true;save.textContent='儲存中…';
  const old=latest.schedules;
  try{
   const time=new Date().toISOString();
   const entry={remind:ScheduleReminders.read(form),reminderSetAt:time,id:crypto.randomUUID(),sourceReportKey:key,date:form.elements.date.value,time:form.elements.time.value,memo:note.value.trim(),schedType:inventory?'庫存屋主':'經營買方',updatedAt:time};
   if(chosen.length===1)entry.propertyRef=chosen[0];
   if(chosen.length>1)entry.matchDemandRefs=chosen;
   latest.schedules=[...(old||[]),entry];
   if(!persist())throw Error();
  }catch{
   latest.schedules=old;error.textContent='儲存失敗，請重試。';save.disabled=false;save.textContent='儲存行程';return;
  }
  added();window.render?.();
 };
 popup.showModal();
}
function openMember(view,id){
 if(String(id).startsWith('inventory:')){
  const entry=window.InventoryMarket?.entries().find(e=>'inventory:'+e.config.id===id);
  if(!entry){view.querySelector('[data-message]').textContent='此物件已移除或追蹤設定已變更。';return;}
  const reportEntries=[...view.querySelectorAll('[data-open-member]')].map(b=>InventoryMarket.entries().find(e=>'inventory:'+e.config.id===b.dataset.openMember)).filter(Boolean).map(e=>({key:e.key,inventoryView:'active'}));
  InventoryMarket.open(entry.key,false,{reportEntries});
 }else{
  const c=(typeof DB!=='undefined'?DB:[]).find(c=>String(c.id)===id&&!c._deleted&&!c.archived);
  if(!c||c.buyerMatching?.auto!==true){view.querySelector('[data-message]').textContent='此買方已封存或未開啟配案，請從客戶資料查看。';return;}
  BuyerMatching.open(c.id);const detail=document.querySelector('.bm-dialog[open]');if(detail)detail._fromDailyReport=true;
 }
}
let launchingFullScan=false;
function fullScanButton(blocked,hidden=false){
 return '<button type="button" data-full-scan '+(hidden?'hidden ':'')+(blocked||launchingFullScan?'disabled':'')+' title="一起重新搜尋買方配案與物件追蹤，保留每天早上 7 點的排程">立即完整重搜</button>';
}
function bindFullScan(view){
 const btn=view.querySelector('[data-full-scan]');
 btn.onclick=async()=>{
  if(launchingFullScan||btn.disabled||btn.hidden)return;
  launchingFullScan=true;
  const others=[...view.querySelectorAll('footer button:not([data-close]):enabled')];
  others.forEach(b=>b.disabled=true);
  btn.textContent='啟動中…';
  try{
   await window.BuyerMatching?.prepareBulk?.();await window.InventoryMarket?.prepareBulk?.();await request('dailyRun',{fullScan:true});
   if(view.open&&dialog===view){view.close();await open();}
  }catch(err){
   const message=view.querySelector('[data-scan-error],[data-error]');
   if(message)message.textContent=err.message;
   others.forEach(b=>b.disabled=false);
   btn.textContent='立即完整重搜';
  }finally{launchingFullScan=false;}
 };
}
function shell(){const view=document.createElement('dialog');view.className='daily-notice';view.setAttribute('aria-labelledby','dailyNoticeTitle');dialog=view;document.body.append(view);view.addEventListener('scroll',()=>{if(view.open&&view.dataset.day)savePosition(view);},true);view.addEventListener('click',e=>{if(e.target.closest('[data-close]'))view.close();const member=e.target.closest('[data-open-member]');if(member)openMember(view,member.dataset.openMember);const tab=e.target.closest('[data-change-tab]');if(tab){selectChangeTab(view,Number(tab.dataset.changeTab));if(view.dataset.day)savePosition(view);}const row=e.target.closest('[data-change-client]');if(row)savePosition(view);if(row)openChange(view,row,e.target.closest('[data-change-event]')?.dataset.changeEvent);const schedule=e.target.closest('[data-schedule-record]');if(schedule)addSchedule(view,schedule);if(e.target.closest('[data-read-page]')){
 const saved=reviewed();
 for(const b of e.target.closest('[role=tabpanel]').querySelectorAll('.daily-review'))saved[b.dataset.reviewKey]=b.dataset.reviewSignature;
 try{localStorage.setItem(reviewKey,JSON.stringify(saved));refreshChanges(view);}catch{view.querySelector('[data-message]').textContent='已讀狀態未能保存';}
}const review=e.target.closest('[data-review-key]');if(review)markReviewed(view,review);});view.addEventListener('keydown',e=>{const tab=e.target.closest('[data-change-tab]');if(!tab||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const index=e.key==='Home'?0:e.key==='End'?1:1-Number(tab.dataset.changeTab);selectChangeTab(view,index);view.querySelector('[data-change-tab="'+index+'"]').focus();});view.addEventListener('close',()=>{view.remove();if(dialog===view)dialog=null;},{once:true});return view;}
const reportSources={yungching:'永慶',sinyi:'信義','591':'591'};
function groupedScopeIssues(scopes=[]){
 const buckets=new Map();
 for(const item of scopes){
  const reason=item.reason||(item.status==='unknown'?'完成狀態尚未核實':'尚未完成');
  const key=JSON.stringify([item.source,reason]);
  if(!buckets.has(key))buckets.set(key,{source:item.source,reason,areas:[]});
  buckets.get(key).areas.push([item.district,item.keyword,item.channel].filter(Boolean).join(' · ')||'未指定區域');
 }
 return [...buckets.values()].map(({source,reason,areas})=>'<details class="daily-reason"><summary>'+esc(reportSources[source]||source)+' · '+areas.length+' 個範圍 · '+esc(reason)+'</summary><ul>'+areas.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></details>').join('');
}
function compactReport(view,r){
 view.classList.add('daily-notice-report');
 const body=view.querySelector('.daily-notice-body'),status=body.querySelector('.daily-notice-status'),time=status.nextElementSibling,groups=body.querySelector('.daily-notice-groups'),changes=body.querySelector('.daily-notice-changes');
 const summary=document.createElement('div');summary.className='daily-report-summary';const line=document.createElement('div');line.className='daily-report-summary-line';body.prepend(summary);line.append(status,time);summary.append(line,groups);
 const unfinished=[r.buyers,r.inventory].reduce((n,g)=>n+Math.max(0,(g?.total||0)-(g?.completed||0)),0);
 if(r.status==='partial'&&unfinished){const n=document.createElement('b');n.textContent='未完成 '+unfinished;n.style.color='#955400';groups.append(n);}
 const strip=document.createElement('section');strip.className='daily-source-summary';
 for(const src of r.sources||[]){
  if(!src.total)continue;
  const stat=r.performance?.sources?.[src.id],ms=stat?.wallMs;
  const item=document.createElement('span');
  const failed=src.failed||src.unknown||src.deliveryStatus==='partial'||r.detailIssues?.some(x=>x.source===src.id);
  const duration=Number.isFinite(ms)&&ms>=0?' · '+(ms>=60000?Math.floor(ms/60000)+' 分 '+Math.floor(ms%60000/1000)+' 秒':Math.ceil(ms/1000)+' 秒'):'';
  item.textContent=(reportSources[src.id]||src.id)+' '+src.completed+'/'+src.total+(failed?' 待確認':'')+duration;
  item.title='已完成範圍／全部範圍，時間為該來源從開始到交付的耗時，各站可同時執行';
  if(failed)item.className='daily-source-warning';strip.append(item);
 }
 if(strip.children.length)summary.append(strip);
 const audit=document.createElement('details');audit.className='daily-audit';
 const head=document.createElement('summary');head.textContent='各站核對與耗時';
 audit.append(head);
 const seconds=n=>(n/1000).toLocaleString('zh-TW',{maximumFractionDigits:1})+' 秒';
 for(const src of r.sources||[]){
  const stat=r.performance?.sources?.[src.id];
  if(!stat||!src.total||!Number.isFinite(stat.pages))continue;
  const row=document.createElement('div');
  const cell=text=>{const span=document.createElement('span');for(const part of text.split(' · ')){const label=document.createElement('span');label.style.display='inline-block';label.textContent=part;if(span.childNodes.length)span.append(' · ');span.append(label);}row.append(span);};
  cell(reportSources[src.id]||src.id);
  cell('讀取 '+stat.pages+' 頁次'+(Number.isFinite(src.count)?' · 收錄 '+src.count+' 筆':''));
  cell([['verifiedTotals','筆數核符'],['endOnly','僅確認末頁'],['auditFailed','核對失敗'],['covered','共用結果']].filter(([k])=>stat[k]>0).map(([k,name])=>name+' '+stat[k]).join(' · ')||'無核對紀錄');
  cell('清單 '+seconds(stat.listMs||0)+' · 補讀 '+seconds(stat.detailMs||0)+'（'+(stat.detailChecks||0)+' 筆）');
  cell(stat.retries?'重試 '+stat.retries+' 次 · 恢復 '+((stat.recovered||0)+(stat.auditRecovered||0))+' 次':'未重試');
  audit.append(row);
 }
 if(audit.children.length>1||strip.children.length&&r.status==='completed'){
  const note=document.createElement('p');
  note.textContent='核對以搜尋範圍計。原站未提供總筆數時，僅能確認末頁。清單和補讀為累計工時，可同時執行。'+(r.performance?.retryIdleMs?'本輪等待重試 '+seconds(r.performance.retryIdleMs)+'。':'');
  audit.append(note);if(r.status==='completed'&&!strip.querySelector('.daily-source-warning'))head.after(strip);summary.append(audit);
 }
 const cmp=r.performance?.comparison;
 if(cmp&&r.status==='completed'&&Number.isFinite(cmp.wallDelta)&&Number.isFinite(cmp.detailDelta)){
  const line=document.createElement('div');line.className='daily-benchmark';
  const seconds=Math.round(Math.abs(cmp.wallDelta)/1000);
  const elapsed=seconds>=60?Math.floor(seconds/60)+' 分 '+seconds%60+' 秒':seconds+' 秒';
  const diff=seconds?(cmp.wallDelta<0?'快 ':'慢 ')+elapsed:'耗時相同';
  const checks=cmp.detailDelta?(cmp.detailDelta<0?'少補讀 ':'多補讀 ')+Math.abs(cmp.detailDelta)+' 筆':'補讀筆數相同';
  line.textContent=cmp.same?'較前一天（'+cmp.day+'）'+diff+'，'+checks:'與前一天的搜尋條件不同，略過比較';
  summary.append(line);
 }
 const issueNodes=[];for(let node=summary.nextSibling;node&&node!==changes;node=node.nextSibling)issueNodes.push(node);
 if(issueNodes.length){const fold=document.createElement('details');fold.className='daily-report-issues';fold.innerHTML='<summary>查看未完成對象與原因</summary><div class="daily-report-issue-content"></div>';fold.lastElementChild.append(...issueNodes);const links=fold.querySelector('.ds-detail-issues');if(links)fold.lastElementChild.prepend(links);fold.lastElementChild.prepend(...fold.querySelectorAll('.daily-reason'));const label=fold.querySelector('summary');
 const counts=[r.scopes?.length?r.scopes.length+' 個範圍':'',r.detailIssues?.length?r.detailIssues.length+' 筆補讀':''].filter(Boolean);
 label.textContent=counts.length?'查看未完成原因 · '+counts.join('、'):'查看來源與搜尋說明';
 summary.after(fold);}
}
function show(data,id,manual=false,target=null){if((dialog&&dialog!==target)||(!manual&&known(id)))return;const r=data.report,running=r.status==='running';dialog=target||shell();const view=dialog;view._stopReconcile?.();if(view.dataset.day&&!view.querySelector('[data-loading]'))savePosition(view);const pos=positionsByDay.get(data.day),selectedTab=view.querySelector('[data-loading]')?pos?.tab:(view.querySelector('.daily-notice-changes')?.dataset.selected??pos?.tab);view.dataset.day=data.day;
const groups=[['買方配案',r.buyers,'位'],['物件追蹤',r.inventory,'件']],members=(r.members||[]).filter(m=>!m.completed);
dialog.innerHTML='<header><h2 id="dailyNoticeTitle">早上自動搜尋結果</h2><button data-close aria-label="關閉">×</button></header><div class="daily-notice-body"><strong class="daily-notice-status">'+(running?(r.scanMode==='incremental'?'日常更新中，可先查看結果':'完整核對中，可先查看結果'):r.status==='completed'?(r.scanMode==='incremental'?'日常更新完成（非完整核對）':'全部完成'):'部分未完成')+'</strong><p>'+esc(running?'開始 '+new Date(r.startedAt).toLocaleString('zh-TW')+'；尚未結束。':timing(r))+'</p><div class="daily-notice-groups">'+groups.map(([name,g,unit])=>'<div><b>'+name+'</b><span>'+(g?.total?g.completed+' / '+g.total+' '+unit+(r.scanMode==='incremental'?'已更新':'完成'):'本次無執行對象')+'</span></div>').join('')+'</div>'+(members.length?'<h3>需查看的對象</h3><ul>'+members.map(m=>'<li><button type="button" class="daily-member-link" data-open-member="'+esc(m.id)+'"><span>'+esc(memberName(m))+'</span><span class="daily-member-action">查看進度 ›</span></button></li>').join('')+'</ul>':'')+groupedScopeIssues(r.scopes)+(r.error?'<p>'+esc(r.error)+'</p>':'')+(window.DailySearchReport?.detailIssuesMarkup(r)||'')+(r.dailyPolicy?'<p class="ds-note">'+esc(r.dailyPolicy)+'</p>':'')+(!r.sources?.some(s=>s.total)&&Object.keys(r.sourceDelivery||{}).length?'<p class="ds-note">'+Object.entries(r.sourceDelivery).map(([id,v])=>esc(({yungching:'永慶',sinyi:'信義','591':'591'})[id]||id)+'：'+(v.status==='ok'?'可查看':'已有結果，部分待確認')).join('；')+'</p>':'')+changes(data.day,selectedTab===undefined?undefined:Number(selectedTab))+(window.DailySearchReport?.performanceMarkup?.(r.performance)||'')+(r.detailRetryFinishedAt?'<p class="ds-note">已於 '+esc(new Date(r.detailRetryFinishedAt).toLocaleString('zh-TW'))+' 重試 '+r.detailRetryTotal+' 筆失敗物件；原搜尋時間保留。</p>':'')+'<p data-message role="status"></p></div><p data-scan-error role="alert" style="margin:0 16px;overflow-wrap:anywhere"></p><footer><button data-stop-live '+(!running?'hidden':'')+'>停止搜尋</button><button data-update-live '+(!running?'hidden':'')+'>更新結果</button>'+fullScanButton(data.busy||data.queued||r.status==='paused',running)+'<button data-retry-details '+(!r.canRetryDetails?'hidden':'')+' '+(data.busy?'disabled':'')+'>重試失敗物件（'+(r.detailIssues?.length||0)+'）</button><button data-retry '+(!r.canRetry||data.settingsChanged?'hidden':'')+' '+(data.busy?'disabled':'')+'>重試未完成</button><button data-close>關閉</button></footer>';

compactReport(view,r);
dialog.querySelector('[data-retry-details]').onclick=async e=>{const b=e.currentTarget;b.disabled=true;try{await request('dailyDetailsRetry',{jobId:r.jobId});view.close();view.remove();if(dialog===view)dialog=null;await open();}catch(error){view.querySelector('[data-message]').textContent=/不支援/.test(error.message)?'請先執行助手更新工具，更新至 v1.2.60 後重新整理。':error.message;b.disabled=false;}};
dialog.querySelector('[data-retry]').onclick=async e=>{const b=e.currentTarget;b.disabled=true;try{await request('dailyRetry');dialog.querySelector('[data-message]').textContent='已開始重試，點上方「需查看的對象」即可開啟個人視窗查看進度。';b.hidden=true;}catch(error){dialog.querySelector('[data-message]').textContent=error.message;b.disabled=false;}};
view.querySelector('[data-stop-live]').onclick=async e=>{e.currentTarget.disabled=true;try{await request('cancel',{jobId:r.jobId});const next=await request('dailyStatus');show(next,id,true,view);}catch(error){view.querySelector('[data-message]').textContent=error.message;e.currentTarget.disabled=false;}};view.querySelector('[data-update-live]').onclick=async e=>{e.currentTarget.disabled=true;try{const next=await request('dailyStatus');show(next,id,true,view);}catch(error){view.querySelector('[data-message]').textContent=error.message;e.currentTarget.disabled=false;}};bindFullScan(view);if(!view.open)view.showModal();if(!running){remember(id);if(data.revision&&data.current&&!data.busy&&!data.queued)cachedReport=data;}
 if(pos)view.querySelectorAll('[role=tabpanel]').forEach((p,i)=>p.scrollTop=pos.tops[i]||0);
const localMessage=view.querySelector('[data-message]');
 const rev=!running&&data.revision;
 if(rev&&settledRevision?.id===rev&&Date.now()-settledRevision.at<60000){localMessage.textContent='本機紀錄比對完成';return;}localMessage.textContent='正在整理本機結果…';
let finished=0,failed=0,closed=false;const started=Date.now();
const paint=(changed=false)=>{if(closed||dialog!==view||!view.open)return;view.dataset.localPending=String(finished<2);if(changed)refreshChanges(view);if(finished===2)localMessage.textContent=failed?'部分本機結果尚未整理完成，已顯示目前保存的紀錄。':'本機紀錄比對完成';else if(Date.now()-started>=10000)localMessage.textContent='本機仍在整理，目前顯示已保存的紀錄。';};
const pulse=setInterval(paint,2000);const cleanup=()=>{closed=true;clearInterval(pulse);view.removeEventListener('close',cleanup);};view._stopReconcile=cleanup;view.addEventListener('close',cleanup,{once:true});paint();
if(!activeRefresh||!rev||activeRefresh.rev!==rev){
  const run={rev,callbacks:[],done:0,failed:0};
  activeRefresh=run;
  run.promise=refreshResults(ok=>{run.done++;if(!ok)run.failed++;for(const f of run.callbacks)f();}).finally(()=>{
   if(activeRefresh===run){if(rev&&!run.failed)settledRevision={id:rev,at:Date.now()};activeRefresh=null;}
   run.callbacks.length=0;
  });
 }
 const run=activeRefresh;
 const changed=()=>{finished=run.done;failed=run.failed;paint(true);};
 run.callbacks.push(changed);if(run.done)changed();run.promise.finally(()=>clearInterval(pulse));
}
async function refreshResults(updated){await Promise.allSettled([()=>window.BuyerMatching?.refreshBulkResults(),()=>window.InventoryMarket?.tick(false,{report:true})].map(async run=>{try{await run();updated?.(true);}catch{updated?.(false);}}));}

async function check(){if(busy||document.hidden||dialog||document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;busy=true;try{const probe=await request('dailyStatus',{progressOnly:true});if(Object.hasOwn(probe,'progress')){const p=probe.progress,now=new Date(),today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');if(!p||p.status==='running'||p.day!==today||known(p.day+'|'+p.startedAt))return;}const data=Object.hasOwn(probe,'progress')?await request('dailyStatus'):probe;const r=data.report;if(!data.current||data.queued||!r?.finishedAt||!['completed','partial'].includes(r.status)||!(r.buyers?.total||r.inventory?.total))return;const id=data.day+'|'+r.startedAt;if(known(id))return;const present=()=>{if(!document.hidden&&!document.querySelector('dialog[open]'))show(data,id);};if(navigator.locks)await navigator.locks.request('crm-daily-notice',present);else present();}catch(e){window.CRMErrors?.record('早上報告',e);}finally{busy=false;}}
setTimeout(check,3000);setInterval(check,15000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});async function open(){
 if(dialog?.open)return;
 const view=shell();view.innerHTML='<header><h2 id="dailyNoticeTitle">早上自動搜尋結果</h2><button data-close aria-label="關閉">×</button></header><div class="daily-notice-body"><p role="status" data-loading>正在讀取早上報告…</p><p data-progress style="overflow-wrap:anywhere"></p><p data-delivery></p><p data-policy></p><p data-error role="status"></p></div><footer>'+fullScanButton(true,true)+'<button data-view-current hidden>查看目前結果</button><button data-stop hidden>停止搜尋</button><button data-retry-running hidden>重試未完成</button><button data-close>關閉</button></footer>';view.showModal();
 bindFullScan(view);const start=view.querySelector('[data-full-scan]');let timer,flight=false,progress,ended=false;
 const schedule=()=>{clearTimeout(timer);if(!ended&&view.open&&dialog===view)timer=setTimeout(update,10000);};
 view.addEventListener('close',()=>{ended=true;clearTimeout(timer);},{once:true});
 async function update(){if(flight||ended||!view.open||dialog!==view)return;if(document.hidden){schedule();return;}flight=true;
 try{
 const memo=cachedReport;
 if(memo&&memo.day===new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'})){
  if(!view.dataset.day){
   view.dataset.day=memo.day;
   view.querySelector('[data-loading]').textContent='已保存的變動 · 核對最新進度中…';
   view.querySelector('.daily-notice-body').insertAdjacentHTML('beforeend',changes(memo.day,positionsByDay.get(memo.day)?.tab));
   view.querySelector('.daily-notice-changes').inert=true;
  }
  const latest=await request('dailyStatus',{revision:memo.revision});
  if(!view.open||dialog!==view)return;
  const ready=latest.unchanged?memo:latest;
  if(ready.report&&ready.report.status!=='running'){ended=true;show(ready,ready.day+'|'+ready.report.startedAt,true,view);return;}
  cachedReport=null;view.querySelector('.daily-notice-changes')?.remove();
 }
 const data=await request('dailyStatus',{progressOnly:true});if(!view.open||dialog!==view)return;
 start.hidden=true;progress=data.progress;
 if(!progress||progress.status!=='running'){const full=await request('dailyStatus');if(!view.open||dialog!==view)return;if(full.report&&full.report.status!=='running'){ended=true;show(full,full.day+'|'+full.report.startedAt,true,view);return;}if(!full.report){start.hidden=false;start.disabled=!!(full.busy||full.queued||launchingFullScan);view.querySelector('[data-loading]').textContent='尚無早上自動搜尋報告。';return;}progress={...full.report};}
 const last=Date.parse(progress.lastProgressAt||progress.startedAt),stalled=Number.isFinite(last)&&Date.now()-last>=300000;
 view.querySelector('[data-loading]').textContent=progress.offlineSince?'網路中斷，已保留進度，連線後會自動接續。':progress.detailRetry?'正在重試失敗物件，每 10 秒更新；已完成範圍保留。':stalled?'可能停滯：已超過 5 分鐘沒有新進度。':'早上自動搜尋執行中，每 10 秒更新狀態。';
 const names={yungching:'永慶',sinyi:'信義','591':'591'},active=(progress.active||[]).map(x=>(names[x.source]||x.source)+(x.district?'・'+x.district:''));
 view.querySelector('[data-progress]').textContent=progress.detailRetry?'補讀重試已處理 '+progress.detailRetry.done+' / '+progress.detailRetry.total+' 筆，不重新抓取搜尋頁。':'已讀 '+(progress.pages??'—')+' 頁｜目前來源：'+(active.join('、')||'等待下一步')+'｜最後進度：'+(Number.isFinite(last)?new Date(last).toLocaleString('zh-TW'):'尚無紀錄');
 view.querySelector('[data-policy]').textContent=progress.dailyPolicy||'';view.querySelector('[data-delivery]').textContent=Object.entries(progress.sourceDelivery||{}).map(([id,v])=>(names[id]||id)+'：'+(v.status==='ok'?'可查看':'已有結果，部分待確認')).join('；');view.querySelector('[data-view-current]').hidden=!(progress.pages>0||Object.keys(progress.sourceDelivery||{}).length);view.querySelector('[data-error]').textContent='';view.querySelector('[data-stop]').hidden=!progress.id;view.querySelector('[data-stop]').textContent=progress.detailRetry?'停止補讀':'停止搜尋';view.querySelector('[data-retry-running]').hidden=!!progress.offlineSince||!stalled||!progress.id;
 }catch(e){if(view.open&&dialog===view)view.querySelector('[data-error]').textContent='暫時無法更新：'+e.message+'；10 秒後重試。';}finally{flight=false;schedule();}}
 async function act(retry){if(flight||!progress?.id)return;flight=true;clearTimeout(timer);const buttons=[...view.querySelectorAll('[data-stop],[data-retry-running]')];buttons.forEach(b=>b.disabled=true);try{await request('cancel',{jobId:progress.id});if(retry)await request(progress.detailRetry?'dailyDetailsRetry':'dailyRetry',progress.detailRetry?{jobId:progress.id}:{});}catch(e){if(view.open)view.querySelector('[data-error]').textContent=e.message;}finally{flight=false;buttons.forEach(b=>b.disabled=false);schedule();}if(view.open)await update();}
 view.querySelector('[data-view-current]').onclick=async e=>{e.currentTarget.disabled=true;try{const full=await request('dailyStatus');ended=true;clearTimeout(timer);show(full,full.day+'|'+full.report.startedAt,true,view);}catch(error){e.currentTarget.disabled=false;view.querySelector('[data-error]').textContent=error.message;}};view.querySelector('[data-stop]').onclick=()=>act(false);view.querySelector('[data-retry-running]').onclick=()=>act(true);await update();
}

const anchor=document.querySelector('[data-bulk="inventory"]');if(anchor){const button=document.createElement('button');button.type='button';button.className=anchor.className;button.id='dailyReportButton';button.textContent='早上報告';button.title='查看最近一次早上自動搜尋結果，不會重新搜尋';button.onclick=open;anchor.after(button);}
function openDiagnostics(){
if(dialog?.open)return;
const view=shell();view.innerHTML='<header><h2 id="dailyNoticeTitle">問題診斷</h2><button data-close aria-label="關閉">×</button></header><div class="daily-notice-body"><p>下架提醒有異常時，可匯出比對紀錄供查問題。</p><p>檔案包含案件與刊登紀錄，僅下載到本機。</p><p data-message role="status"></p></div><footer><button data-close>關閉</button></footer>';
window.CRMErrors?.panel(view);
const diagnostic=document.createElement('button');diagnostic.type='button';diagnostic.textContent='匯出比對紀錄';diagnostic.onclick=async()=>{diagnostic.disabled=true;try{const rows=[];for(const entry of window.InventoryMarket?.entries()||[]){if(!entry.config.id)continue;const state=await InventoryMarket.loadState(entry.config.id);rows.push({watchId:entry.config.id,label:entry.label,records:state?.records,events:state?.events,audit:state?.legacyOffAudit,ack:state?.ack,ackListings:state?.ackListings,reports:(entry.c.searchReportEvents||[]).filter(r=>r.id?.startsWith('inventory-watch:'+entry.config.id+':')),suppressed:entry.c.searchReportSuppressions});}const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,generatedAt:new Date().toISOString(),rows},null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='下架比對紀錄.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{view.querySelector('[data-message]').textContent='匯出未完成，請重試。';}finally{diagnostic.disabled=false;}};view.querySelector('footer').prepend(diagnostic);
view.showModal();
}
function reviewAllWithUndo(c){
 const before=reviewed(),items=captureReviewed(c);
 commitReviewed(items);
 const after=reviewed();
 return ()=>{
  const now=reviewed();
  for(const [id] of items){
   if(now[id]!==after[id])continue;
   if(before[id]===undefined)delete now[id];else now[id]=before[id];
  }
  localStorage.setItem(reviewKey,JSON.stringify(now));
  if(dialog?.open)refreshChanges(dialog);
 };
}
window.DailySearchNotice={reviewAllWithUndo,check,open,openDiagnostics,captureReviewed,commitReviewed,returnToReport};
})();
