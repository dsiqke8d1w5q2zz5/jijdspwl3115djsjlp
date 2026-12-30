/* Local privacy controls. The screen lock is not server authentication. */
window.CRMPrivacy=(()=>{
'use strict';
const lockKey='crm.screenLock.v1', signalKey='crm.lockNow', readLock=()=>JSON.parse(localStorage.getItem(lockKey)||'null');
let locked=false, timer, last=Date.now(), lockBox;
const css=document.createElement('style');
css.textContent=`
dialog.crm-privacy{margin:auto;box-sizing:border-box;width:min(480px,94vw);max-width:94vw;max-height:88vh;overflow:auto;border:1px solid #b6c9dd;border-radius:14px;padding:20px;color:#183751;background:white;font:inherit;line-height:1.55;overflow-wrap:anywhere}
dialog.crm-privacy::backdrop{background:#10283e99}
.crm-privacy h2{font-size:19px;margin:0 0 12px}
.crm-privacy label{display:block;padding:5px 0}
.crm-privacy input:not([type=checkbox]),.crm-privacy select{display:block;box-sizing:border-box;width:100%;min-width:0;font-size:16px;padding:9px;border:1px solid #aac0d8;border-radius:7px}
.crm-privacy input[type=checkbox]{width:18px;height:18px;vertical-align:middle}
.crm-privacy button{padding:9px 13px;border:1px solid #b1c8df;border-radius:8px;background:white;color:#173b5c;font:inherit;cursor:pointer}
.crm-privacy footer{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:12px}
.crm-privacy button.primary{background:#153958;color:white}
.crm-privacy button:disabled{opacity:.55}
.crm-privacy p{font-size:14px;margin:8px 0}
.crm-privacy [role=alert]{color:#a03021}
.crm-privacy table{width:100%;border-collapse:collapse;font-size:14px}
.crm-privacy th,.crm-privacy td{padding:6px;text-align:right;border-bottom:1px solid #dde6ef}
.crm-privacy th:first-child{text-align:left}
html.crm-shield body>*:not(#crmUnlock){visibility:hidden!important;pointer-events:none!important}
html.crm-shield body>*:not(#crmUnlock) *{visibility:hidden!important}
html.crm-shield body{background:#10283e!important}
#crmUnlock::backdrop{background:#10283e}
`;
document.head.append(css);
function panel(title,markup){
 const d=document.createElement('dialog');
 d.className='crm-privacy';d.setAttribute('aria-label',title);
 d.innerHTML='<h2></h2>'+markup+'<p role="alert"></p>';
 d.firstChild.textContent=title;
 d.querySelector('[data-cancel]')?.addEventListener('click',()=>d.close());
 d.addEventListener('close',()=>d.remove(),{once:true});
 document.body.append(d);return d;
}
function warn(d,msg){d.querySelector('[role=alert]').textContent=msg;}
function folder(value){
 try{
 const u=new URL(value),h=u.hostname;
 if(u.protocol!=='https:'||u.port||u.username||u.password)return null;
 return ['drive.google.com','docs.google.com','onedrive.live.com','1drv.ms','onedrive.com','sharepoint.com'].includes(h)||h.endsWith('.onedrive.com')||h.endsWith('.sharepoint.com')?u.href:null;
 }catch{return null;}
}
async function digest(pin,salt){
 const enc=new TextEncoder(),key=await crypto.subtle.importKey('raw',enc.encode(pin),'PBKDF2',false,['deriveBits']);
 return Array.from(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:600000},key,256))).join('.');
}
let prefs;
try{prefs=readLock()}catch{}
let activitySent=0,channel;
try{channel=new BroadcastChannel('crm.screen.v1');}catch{}
function reset(activity=false){
 last=Date.now();clearTimeout(timer);
 if(prefs?.delay&&!locked)timer=setTimeout(checkIdle,prefs.delay*60000+10);
 if(activity&&channel&&last-activitySent>1000){activitySent=last;channel.postMessage({kind:'activity'});}
}
if(channel)channel.onmessage=({data})=>{
 if(!prefs||!data)return;
 if(data.kind==='activity'&&!locked)reset();
 if(data.kind==='unlock'&&locked&&data.salt===prefs.salt&&data.round===localStorage.getItem(signalKey))unlock();
};
function lock(){
 if(locked)return;
 if(!prefs)return settings();
 locked=true;clearTimeout(timer);
 document.documentElement.classList.add('crm-shield');
 const d=lockBox=panel('房仲管家已鎖定','<form><label>解鎖密碼<input type="password" autocomplete="current-password" required></label><footer><button class="primary">解鎖</button></footer></form>');
 d.id='crmUnlock';d.oncancel=e=>e.preventDefault();
 d.querySelector('form').onsubmit=async e=>{
  e.preventDefault();const btn=d.querySelector('button'),input=d.querySelector('input'),saved=prefs;
  if(btn.disabled)return;
  btn.disabled=true;
  try{
   const code=await digest(input.value,saved.salt);
   input.value='';
   if(saved!==prefs||code!==saved.hash){warn(d,'密碼不符，請重試');input.focus();return;}
   const round=localStorage.getItem(signalKey);
   unlock();
   if(channel)channel.postMessage({kind:'unlock',salt:saved.salt,round});
   else{localStorage.setItem('crm.unlockNow',JSON.stringify({salt:saved.salt,round,time:Date.now()}));localStorage.removeItem('crm.unlockNow');}
  }catch{warn(d,'無法驗證，請使用原瀏覽器重新開啟');}
  finally{btn.disabled=false;}
 };
 d.showModal();
}
function unlock(){
 locked=false;document.documentElement.classList.remove('crm-shield');
 lockBox?.close();lockBox=null;reset();
}
function lockAll(){lock();if(prefs)try{localStorage.setItem(signalKey,String(Date.now()));}catch{}}
function settings(){
 const d=panel('畫面鎖定','<p>設定後，重新開啟需解鎖。鎖定僅遮蔽畫面，不會加密資料或停止排程。請妥善保管密碼，無法透過雲端找回。</p><form>'+(prefs?'<label>目前密碼<input type="password" name="old" autocomplete="current-password" required></label>':'')+'<label>新密碼（至少 8 字元）<input type="password" name="pin" autocomplete="new-password"></label><label>再次輸入新密碼<input type="password" name="again" autocomplete="new-password"></label><label>閒置後鎖定<select name="delay"><option value="5">5 分鐘</option><option value="15">15 分鐘</option><option value="30">30 分鐘</option><option value="60">60 分鐘</option><option value="0">僅手動鎖定</option></select></label><footer><button type="button" data-cancel>取消</button>'+(prefs?'<button value="off">停用鎖定</button>':'')+'<button class="primary">儲存設定</button></footer></form>');
 const f=d.querySelector('form');f.delay.value=String(prefs?.delay??15);
 if(prefs)f.pin.placeholder='留白沿用目前密碼';
 f.onsubmit=async e=>{
  e.preventDefault();const saved=prefs;
  try{
   if(saved&&await digest(f.old.value,saved.salt)!==saved.hash)return warn(d,'目前密碼不符');
   const off=e.submitter?.value==='off',pin=f.pin.value;
   if(!off&&((!saved||pin)&&pin.trim().length<8||pin!==f.again.value))return warn(d,'請確認兩次密碼一致且至少 8 字元');
   const salt=crypto.randomUUID();
   const next=off?null:{...(pin?{salt,hash:await digest(pin,salt)}:saved),delay:Number(f.delay.value)};
   if(locked||JSON.stringify(readLock())!==JSON.stringify(saved))return warn(d,'鎖定設定已變更，請重新開啟');
   if(off)localStorage.removeItem(lockKey);else localStorage.setItem(lockKey,JSON.stringify(next));
   prefs=next;reset();d.close();showToast(off?'已停用畫面鎖定':'已儲存畫面鎖定設定');
  }catch{warn(d,'無法儲存，請確認瀏覽器支援及儲存權限');}
 };d.showModal();
}
addEventListener('storage',e=>{
 if(e.key===lockKey){prefs=readLock();if(prefs)lock();else unlock();}
 if(e.key===signalKey&&prefs)lock();
 if(!channel&&locked&&prefs&&e.key==='crm.unlockNow'&&e.newValue){
    try{const v=JSON.parse(e.newValue);if(v.salt===prefs.salt&&v.round===localStorage.getItem(signalKey)&&Math.abs(Date.now()-v.time)<5000)unlock();}catch{}
 }
});
function checkIdle(){if(!locked&&prefs?.delay&&Date.now()-last>=prefs.delay*60000)lockAll();}
for(const event of ['keydown','pointerdown','wheel','input'])addEventListener(event,e=>{
 if(!locked&&prefs&&e.isTrusted){checkIdle();if(!locked)reset(true);}
 if(locked&&event==='keydown'&&!lockBox?.contains(e.target)){e.stopImmediatePropagation();e.preventDefault();}
},true);
document.addEventListener('visibilitychange',checkIdle);
addEventListener('pageshow',checkIdle);
if(prefs){
 document.documentElement.classList.add('crm-shield');
 document.addEventListener('DOMContentLoaded',()=>queueMicrotask(lock));
}
function snapshot(){
 return JSON.parse(JSON.stringify([...DB,{__perfRecords:true,records:_perfRecords},{__templates:true,items:_templates},{__signingTemplates:true,items:_signingTemplates},{__otherTemplates:true,items:_otherTemplates},{__checkIn:true,data:getCheckInData()}]));
}
function exportMenu(){
 const d=panel('匯出資料','<label>匯出方式<select><option value="normal">一般客戶名單 CSV</option><option value="custom">自訂 CSV</option><option value="backup">完整資料備份 JSON</option></select></label><div data-choices></div><p data-tip></p><strong role="status"></strong><footer><button data-cancel>取消</button><button class="primary">確認匯出</button></footer>');
 const select=d.querySelector('select'),box=d.querySelector('[data-choices]'),go=d.querySelector('.primary');
 const options={email:'Email',personal:'生日與地址',details:'需求、物件與租賃資料（含租金、開價及地址）',history:'聯絡紀錄、狀態及備註',deals:'成交聯絡人與成交明細（含地址及金額）',archive:'包含封存客戶',perf:'附加個人業績與中人費用'};
 for(const [key,label] of Object.entries(options)){
    const l=document.createElement('label'),x=document.createElement('input');x.type='checkbox';x.name=key;l.append(x,' '+label);box.append(l);
 }
 function refresh(){
    const backup=select.value==='backup',custom=select.value==='custom';
    box.hidden=!custom;
    const opt=Object.fromEntries([...box.querySelectorAll('input')].map(el=>[el.name,custom&&el.checked]));
    const count=DB.filter(c=>!c._system&&(backup||!c._deleted&&(opt.archive||!c.archived))).length;
    d.querySelector('[data-tip]').textContent=backup?'包含客戶、封存、回收桶、行程、待辦、業績、範本與打卡。檔案未加密，請妥善保管。未含連線碼及鎖定密碼。':'基本欄位為姓名、電話與客戶類型。依全部客戶計算，不套用目前畫面篩選。';
    d.querySelector('strong').textContent='客戶 '+count+' 筆，業績 '+(backup||opt.perf?_perfRecords.length:0)+' 筆';
    go.disabled=!backup&&!count&&!(opt.perf&&_perfRecords.length);
    return opt;
 }
 d.onchange=refresh;refresh();
 go.onclick=()=>{
    if(locked)return;
    const opt=refresh();if(go.disabled)return;
    if(select.value==='backup'){
        const link=document.createElement('a');
        link.download='CRM-backup-'+localDateISO()+'.json';
        link.href=URL.createObjectURL(new Blob([JSON.stringify({format:'CRM-backup-1',time:Date.now(),rows:snapshot()})],{type:'application/json'}));
        link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    }else downloadCustomerCsv(opt);
    d.close();
 };d.showModal();
}
function recoveryStore(data){
 return new Promise((resolve,reject)=>{
    const r=indexedDB.open('crm-recovery-v1',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('copies');
    r.onerror=r.onblocked=()=>reject(Error('無法開啟本機備份'));
    r.onsuccess=()=>{
        const db=r.result;
        try{
            const tx=db.transaction('copies',data?'readwrite':'readonly'),store=tx.objectStore('copies');
            const request=data?store.put(data,'last'):store.get('last');
            tx.oncomplete=()=>resolve(request.result);
            tx.onabort=()=>reject(Error('無法儲存備份'));
        }catch(e){reject(e);}finally{db.close();}
    };
 });
}
function restoreMenu(){
 const d=panel('資料還原','<p>先比較資料再確認。還原前會在此瀏覽器保留最近一次還原前的副本。</p><button data-cloud>讀取雲端資料</button><p><button data-last disabled>尚無還原前副本</button></p><label>選取本機完整備份 JSON<input type="file" accept=".json"></label><footer><button data-cancel>取消</button></footer>');
 const local=d.querySelector('[data-last]');
 recoveryStore().then(v=>{if(!v)return;local.disabled=false;local.textContent='復原至 '+new Date(v.time).toLocaleString('zh-TW');local.onclick=()=>{d.close();doCloudRestore(v.rows);};}).catch(()=>warn(d,'無法使用本機備份，請確認儲存權限。'));
 d.querySelector('[data-cloud]').onclick=()=>{d.close();doCloudRestore();};
 d.querySelector('input').onchange=async e=>{
    try{
        const f=e.target.files[0];if(!f)return;
        const v=JSON.parse(await f.text());
        if(v.format!=='CRM-backup-1'||!Array.isArray(v.rows))throw Error();
        if(!d.open||locked)return;
        d.close();doCloudRestore(v.rows);
    }catch{warn(d,'無法識別備份，請選擇由完整資料備份匯出的 JSON。');}
 };d.showModal();
}
const meta={__perfRecords:'records',__templates:'items',__signingTemplates:'items',__otherTemplates:'items',__checkIn:'data'};
function unpack(data){
 if(data?.payload && typeof data.payload==='string')data=JSON.parse(data.payload);
 if(Array.isArray(data?.db))data=[...data.db,...(Array.isArray(data.perfRecords)?[{__perfRecords:true,records:data.perfRecords}]:[])];
 if(!Array.isArray(data))throw Error();
 const clients=[],seen=new Set();
 for(const row of data){
    const keys=Object.keys(meta).filter(k=>row[k]);
    if(!keys.length){clients.push(row);continue;}
    const k=keys[0],v=row[meta[k]];
    if(row.id||keys.length!==1||seen.has(k)||!v||typeof v!=='object'||(k==='__checkIn'?Array.isArray(v):!Array.isArray(v)||v.some(x=>!x||typeof x!=='object')))throw Error();
    seen.add(k);
 }
 if(!validCustomers(clients)||!clients.some(c=>!c._system&&!c._deleted))throw Error();
 return {clients,data};
}
function counts({clients,data}){
 const live=clients.filter(c=>!c._deleted),num=k=>live.reduce((n,c)=>n+(c[k]||[]).filter(t=>!t._deleted).length,0);
 const stamp=clients.reduce((m,c)=>Math.max(m,Date.parse(c.updatedAt)||0),0);
 return [live.filter(c=>!c._system).length,live.filter(c=>c.archived).length,num('todos'),num('schedules'),data.find(x=>x.__perfRecords)?.records.length??'未提供',stamp];
}
function preview(raw,apply,localFile){
 const incoming=unpack(raw),backup=snapshot(),base=JSON.stringify(backup);
 const first=counts({clients:DB,data:backup}),second=counts(incoming);
 const d=panel('確認還原範圍','<table><thead><tr><th>項目</th><th>目前本機</th><th></th></tr></thead><tbody></tbody></table><p data-risk></p><p>還原將取代本機客戶，套用備份中的業績和範本，並合併打卡。之後依既有規則與雲端同步。</p><label><input type="checkbox"> 我已核對差異，同意還原</label><footer><button data-cancel>取消</button><button class="primary" disabled>備份並還原</button></footer>');
 d.addEventListener('close',()=>{const status=document.getElementById('cloudStatus');if(status?.textContent==='請核對還原資料')status.textContent='已取消還原';});
 d.querySelector('thead th:last-child').textContent=localFile?'備份':'雲端';
 ['客戶（含封存）','封存','待辦','行程','業績','最近異動'].forEach((label,i)=>{
    const tr=d.querySelector('tbody').insertRow();
    for(const value of [label,first[i],second[i]]){
        const cell=tr.insertCell();cell.textContent=i===5&&typeof value==='number'?(value?new Date(value).toLocaleString('zh-TW'):'未提供'):value;
    }
 });
 const risks=[];
 if(_crmHasPending()||_crmHasMetadataPending())risks.push('本機有待上傳修改');
 if(second[5]&&first[5]>second[5])risks.push('還原來源較舊');
 if(second.some((n,i)=>i<5&&n<first[i]))risks.push('部分筆數將減少');
 const current=new Map(DB.filter(c=>!c._system&&!c._deleted).map(c=>[c.id,c]));
 const next=new Map(incoming.clients.filter(c=>!c._system&&!c._deleted).map(c=>[c.id,c]));
 const lost=[...current.keys()].filter(id=>!next.has(id)).length;
 const added=[...next.keys()].filter(id=>!current.has(id)).length;
 const modified=[...next.keys()].filter(id=>current.has(id)&&_crmCanonical(next.get(id))!==_crmCanonical(current.get(id))).length;
 d.querySelector('[data-risk]').textContent=['新增 '+added+' 筆、變動 '+modified+' 筆、未保留 '+lost+' 筆',...risks].join('。');
 d.querySelector('[data-risk]').style.color='#a03021';
 const go=d.querySelector('.primary'),check=d.querySelector('input');
 check.onchange=()=>go.disabled=!check.checked;
 const storedKeys=['perfRecords','crmTemplates','crmSigningTemplates','crmOtherTemplates','checkIn'];
 const versions=storedKeys.map(k=>localStorage.getItem(k));
 const unchanged=()=>storedKeys.every((k,i)=>localStorage.getItem(k)===versions[i])&&!locked&&diskCurrent()&&!_syncInFlight&&!customerReads&&base===JSON.stringify(snapshot());
 go.onclick=async()=>{
    if(!check.checked||!unchanged())return warn(d,'資料已變更或同步中，請稍後重新核對。');
    go.disabled=true;check.disabled=true;
    try{
        await recoveryStore({time:Date.now(),rows:backup});
        if(!d.open)return;
        if(!unchanged())return warn(d,'資料已變更，已停止還原，請重新核對。');
        apply(incoming.data);d.close();
    }catch{warn(d,'備份或還原失敗，請確認儲存空間及權限，並核對目前資料。');}
 };
 d.showModal();
}
return {folder,lockAll,lockEnabled:()=>!!prefs,settings,exportMenu,restoreMenu,preview,isLocked:()=>locked};
})();