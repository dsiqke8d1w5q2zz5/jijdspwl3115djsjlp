(function(){
'use strict';
const E=ReminderEngine,configKey='crmReminderConnection';
let flight=false,lastSync='',cloudMessage='LINE 尚未連線',timer;
let connectionEpoch=0;
function config(){try{return JSON.parse(localStorage.getItem(configKey)||'{}');}catch{return {};}}
function preferenceRecord(){return database().find(c=>c.id==='_personalSchedules')||{};}
function preferences(){return E.preferences(preferenceRecord().reminderPreferences);}
function settings(){
 const old=document.querySelector('.reminder-settings');if(old?.open){old.focus();return;}old?.remove();
 const d=document.createElement('dialog');d.className='reminder-settings';
 d.innerHTML='<h2>行程提醒設定</h2><p>每筆行程勾選「LINE 提醒」，就會透過 LINE 在以下時間提醒。</p><div class="reminder-time-fields"><label>有填行程時間<select name="minutes"><option value="0">準時提醒</option><option value="10">提前 10 分鐘</option><option value="30">提前 30 分鐘</option><option value="60">提前 1 小時</option><option value="1440">提前 1 天</option></select></label><label>未填行程時間<input name="allDay" type="time" required></label></div><p>時間以台灣時間計算。修改後更新尚未發送的提醒；已過的新提醒時間不補發。</p><button type="button" data-save-time>儲存提醒時間</button><p role="status" data-time-status></p><hr><label>提醒服務網址<input name="endpoint" type="url" placeholder="https://…workers.dev" autocomplete="off"></label><label>提醒服務連線碼<input name="key" type="password" autocomplete="off"></label><p>連線碼僅存在這個瀏覽器。此處不填 LINE 權杖；LINE 密鑰由雲端後台保管。</p><p role="status" data-status></p><footer><button type="button" data-close>關閉</button><button type="button" data-save>儲存並連線</button></footer>';
 const pref=preferences();d.querySelector('[name=minutes]').value=String(pref.minutes);d.querySelector('[name=allDay]').value=pref.allDay;
 d.querySelector('[data-save-time]').onclick=async e=>{const status=d.querySelector('[data-time-status]'),minutes=Number(d.querySelector('[name=minutes]').value),allDay=d.querySelector('[name=allDay]').value;if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(allDay)){status.textContent='請選擇未填時間行程的提醒時間。';return;}const rec=_getPSRecord(),old=rec.reminderPreferences,oldTime=rec.reminderPreferencesUpdatedAt;const next=E.preferences({minutes,allDay});if(JSON.stringify(E.preferences(old))!==JSON.stringify(next)){rec.reminderPreferences=next;rec.reminderPreferencesUpdatedAt=new Date().toISOString();if(!persistAndSyncNow()){rec.reminderPreferences=old;rec.reminderPreferencesUpdatedAt=oldTime;status.textContent='儲存失敗，請重試。';return;}}e.currentTarget.disabled=true;try{lastSync='';await sync();status.textContent='提醒時間已儲存 · '+cloudMessage;document.querySelectorAll('.schedule-reminder').forEach(row=>row.parentElement.dispatchEvent(new Event('change')));}finally{d.querySelector('[data-save-time]').disabled=false;}};
 const c=config();d.querySelector('[name=endpoint]').value=c.endpoint||'https://crm-reminders.water-bobo.workers.dev';const keyField=d.querySelector('[name=key]');
 d.querySelector('[data-status]').textContent=c.key?cloudMessage:'LINE 尚未連線';
 keyField.placeholder=c.key?'已儲存，留白沿用':'請輸入連線碼';
 const disconnect=document.createElement('button');disconnect.type='button';disconnect.textContent='解除本機連線';disconnect.hidden=!c.key;
 d.querySelector('footer').before(disconnect);
 disconnect.onclick=()=>{
   if(!confirm('清除此瀏覽器的連線碼並停止後續同步？雲端已排定的提醒仍會保留。'))return;
   try{localStorage.removeItem(configKey);connectionEpoch++;lastSync='';cloudMessage='LINE 尚未連線';
   keyField.value='';keyField.placeholder='請輸入連線碼';disconnect.hidden=true;
   d.querySelector('[data-status]').textContent='已解除本機連線';
   document.querySelectorAll('.schedule-reminder').forEach(row=>row.parentElement.dispatchEvent(new Event('change')));
   }catch{d.querySelector('[data-status]').textContent='無法清除，請確認瀏覽器權限';}
 };
 const importLabel=document.createElement('label');importLabel.textContent='載入連線設定（選擇設定檔）';const importInput=document.createElement('input');importInput.type='file';importInput.accept='.json,application/json';importLabel.append(importInput);d.querySelector('[name=endpoint]').parentElement.before(importLabel);
 importInput.onchange=async()=>{try{const file=importInput.files[0];if(!file)return;if(file.size>10000)throw Error('設定檔不正確');const value=JSON.parse(await file.text());if(value.endpoint!=='https://crm-reminders.water-bobo.workers.dev'||typeof value.key!=='string'||value.key.length<32)throw Error('設定檔不正確');d.querySelector('[name=endpoint]').value=value.endpoint;d.querySelector('[name=key]').value=value.key;d.querySelector('[data-save]').click();}catch{d.querySelector('[data-status]').textContent='無法讀取設定檔，請選擇房仲管家的提醒連線設定。';}};
 d.querySelector('[data-close]').onclick=()=>d.close();d.onclose=()=>d.remove();
 d.querySelector('[data-save]').onclick=async e=>{const button=e.currentTarget,status=d.querySelector('[data-status]');button.disabled=true;try{const endpoint=d.querySelector('[name=endpoint]').value.trim().replace(/\/$/,''),epoch=connectionEpoch,saved=config(),key=keyField.value.trim()||(saved.endpoint===endpoint?saved.key:'')||'',u=new URL(endpoint);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/'||key.length<32)throw Error('請填入 HTTPS 服務網址及至少 32 字元的連線碼。');const r=await fetch(endpoint+'/health',{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('連線失敗，請確認網址與連線碼');const result=await r.json();if(!result.ready)throw Error('後台尚未完成 LINE 設定');if(epoch!==connectionEpoch||!d.open)return;localStorage.setItem(configKey,JSON.stringify({endpoint,key}));connectionEpoch++;keyField.value='';keyField.placeholder='已儲存，留白沿用';disconnect.hidden=false;lastSync='';await sync();status.textContent=cloudMessage;}catch(error){status.textContent=error instanceof TypeError?'無法連線，請確認服務網址與網路':error.message;}finally{button.disabled=false;}};
 document.body.append(d);d.showModal();
}
function mount(root,s,getDate,getTime,before){
 window.CRMEditingIdle?.track(root);
 root.querySelectorAll('textarea').forEach(input=>{const resize=()=>{input.style.height='auto';input.style.height=input.scrollHeight+'px';};input.addEventListener('input',resize);requestAnimationFrame(resize);});
 const row=document.createElement('div');row.className='schedule-reminder';row.innerHTML='<label><input type="checkbox" data-remind>LINE 提醒</label><small data-remind-time></small>';
 const check=row.querySelector('input');check.checked=s?.remind===true;
 function update(event){if(event&&event.target!==root&&!event.target.matches('[data-remind],input[type=date],input[type=time],.roc-date-wrap input,select'))return;const t=E.timing({date:getDate(),time:getTime()},preferences()),hint=row.querySelector('small');hint.textContent=!check.checked?'勾選後透過 LINE 通知':!t?'請先選擇日期':new Date(t.due).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})+' 提醒'+(t.due<=Date.now()?'（時間已過，不補發）':'')+' · '+cloudMessage;}
 root.addEventListener('change',update);root.addEventListener('input',update);
 if(before)before.before(row);else root.append(row);root._readReminder=()=>check.checked;update();return row;
}
function read(root){return root._readReminder?.()===true;}
const add=window.addScheduleRow;window.addScheduleRow=function(s){const r=add.apply(this,arguments),row=document.querySelector('#scheduleList>.c-row:last-child');mount(row,s,()=>rocToISO(row.querySelector('.roc-date-wrap input').value),()=>row.querySelector('.sched-time').value);return r;};
// Only use persisted data: unsaved editor changes must never generate notifications.
function database(){try{return JSON.parse(CRMCustomerStorage.get()||'[]');}catch{return [];}}
async function sync(){
 if(flight)return;const epoch=connectionEpoch,cfg=config();if(!cfg.endpoint||!cfg.key){cloudMessage='LINE 尚未連線';return;}
 const pref=preferenceRecord(),changedAt=pref.reminderPreferencesUpdatedAt;const clients=database().filter(c=>c.id).map(c=>({id:String(c.id),revision:new Date(Math.max(Date.parse(c.updatedAt)||0,Date.parse(changedAt)||0)).toISOString(),items:E.items(c,pref.reminderPreferences,changedAt)}));const body=JSON.stringify(clients);if(body===lastSync)return;
 flight=true;cloudMessage='LINE 提醒同步中';try{for(let i=0;i<clients.length;i+=10){if(epoch!==connectionEpoch)return;const r=await fetch(cfg.endpoint+'/sync',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+cfg.key},body:JSON.stringify({clients:clients.slice(i,i+10)}),signal:AbortSignal.timeout(20000)});if(r.status===401||r.status===403)throw Error('auth');if(!r.ok)throw Error('同步失敗');}if(epoch!==connectionEpoch)return;lastSync=body;cloudMessage='LINE 提醒已同步';}catch(e){window.CRMErrors?.record('行程提醒同步',e);if(epoch===connectionEpoch)cloudMessage=e.message==='auth'?'LINE 連線碼已失效，請重新連線':'LINE 同步失敗，網頁開啟時會重試';}finally{flight=false;if(epoch!==connectionEpoch)changed();document.querySelectorAll('.schedule-reminder').forEach(row=>row.parentElement.dispatchEvent(new Event('change')));}
}
function changed(){clearTimeout(timer);timer=setTimeout(()=>{sync();},300);}
window.addEventListener('crm:buyers-saved',changed);window.addEventListener('storage',e=>{if(e.key===configKey){connectionEpoch++;lastSync='';}changed();});window.addEventListener('online',changed);
setInterval(()=>{sync().catch(e=>window.CRMErrors?.record('行程提醒',e));},30000);setTimeout(changed,1500);
window.ScheduleReminders={mount,read,settings,sync};
})();
