(function(){
'use strict';
const statusDayFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei'}),statusLabelFormatter=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit'});
function statusTime(value){const n=Date.parse(value);if(!Number.isFinite(n))return '<small class="status-time">日期未記錄</small>';return '<small class="status-time">'+statusLabelFormatter.format(n)+'</small>';}
function hasDrop(p){return Number(p.price)>0&&Number(p.priceBeforeDrop)>Number(p.price);}
function dropTime(p){return hasDrop(p)?Date.parse(p.priceDroppedAt)||0:0;}
function dropOrder(g){let at=-1;for(const {p} of g)if(hasDrop(p))at=Math.max(at,dropTime(p));return at;}
function systemStatus(p){const first=Date.parse(p.firstMatchedAt||p.firstSeenAt||p.seenAt)||0,drop=Date.parse(p.priceDroppedAt)||0,relist=Date.parse(p.relistedAt)||0,at=Math.max(first,drop,relist),day=t=>statusDayFormatter.format(t);return {at,kind:relist&&relist===at?'重新上架':drop>=first&&drop>0?'降價':'上市',today:at>0&&day(at)===day(Date.now())};}


window.addEventListener('crm:daily-search-started',()=>{if(dialog?.open)connectHelper();});
const names={yungching:'永慶',sinyi:'信義','591':'591',rakuya:'樂屋',leju:'樂居'},esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));let dialog,feed,customerId,demandIndex=0;const matches=new Map();
function safeURL(s,image=false){try{const u=new URL(s);if(u.protocol!=='https:')return '';const domains=image?['yungching.com.tw','591.com.tw','sinyi.com.tw','rakuya.com.tw','leju.com.tw']:['buy.yungching.com.tw','sale.591.com.tw','business.591.com.tw','www.sinyi.com.tw','www.rakuya.com.tw','community.rakuya.com.tw','www.leju.com.tw'];return domains.some(d=>u.hostname===d||(image&&u.hostname.endsWith('.'+d)))?u.href:'';}catch{return '';}}
function buyers(){return DB.filter(c=>!c._deleted&&!c.archived&&!c._system&&hasType(c,'經營買方'));}function selectableBuyers(){return buyers().filter(c=>c.buyerMatching?.auto===true);}function current(){return DB.find(c=>c.id===customerId);}function demands(c){return (c?.bDemands?.length?c.bDemands:[c||{}]).map(BuyerMatchEngine.normalizeDemand);}const $=id=>dialog.querySelector('#'+id);
let helper=false,helperVersion='',searchBusy=false,resultLimit=40,syncedAt='',helperJob=null,watchTimer,searchEpoch=0,launchBusy=false;
let noteResizeObservers=[];
let paintEpoch=0;
function paintPending(output,limit,build,observe,finish){
 const token=++paintEpoch;
 let start=0;
 function batch(){
  if(token!==paintEpoch||!output.isConnected||!dialog?.open)return;
  const end=Math.min(limit,start+10),part=build(start,end);
  if(!start){output.replaceChildren();output.scrollTop=0;}
  observe(part);
  output.append(...part.childNodes);
  start=end;
  if(start<limit){
   if(start===10)requestAnimationFrame(()=>{if(token===paintEpoch)requestAnimationFrame(batch);});
   else requestAnimationFrame(batch);
  }
  else finish();
 }
 batch();
}
function clearNoteObservers(){paintEpoch++;for(const observer of noteResizeObservers)observer.disconnect();noteResizeObservers=[];}
const fmt=t=>t?new Date(t).toLocaleString('zh-TW'):'尚無紀錄';
window.addEventListener('crm:buyer-storage-error',e=>showToast(e.detail,'error'));
function showHelperVersion(hello){helperVersion=hello?.extensionVersion||'';const el=dialog?.querySelector('#bmVersion');if(!el)return;el.textContent=!hello?'助手未連接':hello.extensionVersion?'助手 v'+hello.extensionVersion:'助手已連接・未提供版本';if(hello&&(hello.version<3||!helperVersion||helperVersion.localeCompare('1.2.57',undefined,{numeric:true})<0))el.textContent+='・建議更新至 1.2.57 改善搜尋效能';}
function helperRequest(type,payload,timeout=2000){if(['last','progress'].includes(type))timeout=Math.max(timeout,120000);if(type==='progress'&&payload===undefined)payload={jobId:helperJob?.id,resultVersion:helperJob?.resultVersion,pages:helperJob?.pages};return new Promise((resolve,reject)=>{const id=crypto.randomUUID(),timer=setTimeout(()=>{window.removeEventListener('message',listen);if(type==='hello')showHelperVersion(null);reject(Error('未連接搜尋助手'));},timeout);function listen(e){if(e.source!==window||e.origin!==location.origin||e.data?.channel!=='CRM_BUYER_RESPONSE'||e.data.id!==id)return;clearTimeout(timer);window.removeEventListener('message',listen);if(type==='hello')showHelperVersion(e.data.result?.error?null:e.data.result);e.data.result?.error?reject(Error(e.data.result.error)):resolve(e.data.result);}window.addEventListener('message',listen);window.postMessage({channel:'CRM_BUYER_REQUEST',id,type,payload},location.origin==='null'?'*':location.origin);});}
// Sync saved criteria only. Reading storage prevents an older tab from overwriting newer settings.
let syncTimer, syncFlight, syncedSelection='', syncWarning='';
function savedSelection(){
 const records=JSON.parse(CRMCustomerStorage.get()||'[]');
 return records.filter(c=>!c._deleted&&!c.archived&&!c._system&&c.buyerMatching?.auto===true&&hasType(c,'經營買方')).map(c=>({id:c.id,demands:demands(c).map(d=>Object.fromEntries(['areaCities','areaDists','areaDisplay','roomTypes','budgetMin','budgetMax','budget','want','noWant','matchCriteria'].filter(k=>d[k]!==undefined).map(k=>[k,d[k]])))}));
}
function queueHelperSync(){clearTimeout(syncTimer);syncTimer=setTimeout(()=>syncHelper().catch(e=>window.CRMErrors?.record('搜尋設定同步',e)),300);}
async function syncHelper(){
 if(syncFlight)return syncFlight;
 syncFlight=(async()=>{
  try{
   const hello=await helperRequest('hello');if(hello.version<3)throw Error('請更新搜尋助手至 1.2.0');helper=true;
   for(let attempt=0;attempt<4;attempt++){
    const selection=savedSelection(),signature=JSON.stringify(selection);if(signature===syncedSelection)return;
    const result=await helperRequest('sync',selection,10000);if(result.saved!==selection.length)throw Error('助手未確認完整設定');
    syncedSelection=signature;syncWarning='';syncedAt=result.syncedAt||new Date().toISOString();if(dialog?.open)render();
    if(JSON.stringify(savedSelection())===signature)return;
   }
   queueHelperSync();
  }catch(e){
   helper=false;const message='自動搜尋設定尚未同步：'+e.message+'。網頁資料已保留，重新連接後會重試。';
   if(dialog?.open)$('bmHelper').textContent=message;
   if((savedSelection().length||(syncedSelection&&syncedSelection!=='[]'))&&syncWarning!==message){syncWarning=message;showToast(message,'warn');}
   throw e;
  }
 })();try{return await syncFlight;}finally{syncFlight=null;}
}
window.addEventListener('crm:buyers-saved',queueHelperSync);
window.addEventListener('storage',e=>{if(e.key==='reCRM')queueHelperSync();});
window.addEventListener('focus',queueHelperSync);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)queueHelperSync();});
setInterval(queueHelperSync,60000);
queueHelperSync();
async function connectHelper(){try{const hello=await helperRequest('hello');if(hello.version<3)throw Error('請更新搜尋助手至 1.2.0');helper=true;await syncHelper();$('bmHelper').textContent='搜尋助手已連接 · '+(!helperVersion||helperVersion.localeCompare('1.2.11',undefined,{numeric:true})<0?'請執行原本的 EXE 更新至 1.2.11，才會包含591商用站':'可即時搜尋永慶、信義、591，Chrome 開啟時每日補抓');const {last,lastError,syncedAt:lastSync,manualFeeds={}}=await helperRequest('last');for(const [id,result]of Object.entries(manualFeeds)){const buyer=DB.find(c=>String(c.id)===id&&!c._deleted);if(buyer)runBuyer(buyer,result);}if(lastSync)syncedAt=lastSync;const {job}=await helperRequest('progress',{});helperJob=job;if(job?.buyerId&&job.feed?.sources?.some(s=>s.status==='ok'||s.status==='partial')){const buyer=DB.find(c=>String(c.id)===job.buyerId);if(buyer)runBuyer(buyer,job.feed);}if(job?.status==='running'){$('bmHelper').textContent+=' · 搜尋狀態請查看個人報告';$('bmCancel').hidden=false;watchProgress(dialog);}render();if(last&&feed){buyers().filter(c=>c.buyerMatching?.auto).forEach(c=>runBuyer(c,last));const items=new Map(feed.listings.map(p=>[p.id,p]));last.listings.forEach(p=>{const old=items.get(p.id);if(!old||Date.parse(p.seenAt||last.generatedAt)>=Date.parse(old.seenAt||feed.generatedAt))items.set(p.id,p);});const sourceMap=new Map(feed.sources.map(s=>[s.id,s]));last.sources?.forEach(s=>sourceMap.set(s.id,s));feed={...feed,generatedAt:last.generatedAt,sources:[...sourceMap.values()],listings:[...items.values()]};await runAutomatic();render();}}catch{helper=false;$('bmHelper').innerHTML='即時搜尋需安裝搜尋助手。<a href="./tools/buyer-browser/setup.html" target="_blank" rel="noopener">安裝與權限說明</a>；既有雲端資料仍可配對。已安裝舊版請更新至 1.2.0。';}}
function progressNeedsRender(previous,next){return !!next?.feed||['id','status','pages','doneScopes'].some(k=>previous?.[k]!==next?.[k]);}
function watchProgress(owner){clearTimeout(watchTimer);watchTimer=setTimeout(async()=>{if(dialog!==owner||!owner.open||searchBusy)return;try{const {job}=await helperRequest('progress');if(dialog!==owner||!owner.open||searchBusy)return;const repaint=progressNeedsRender(helperJob,job);helperJob=job;if(job?.feed){if(job.buyerId){const c=DB.find(c=>String(c.id)===job.buyerId);if(c)runBuyer(c,job.feed);}else buyers().filter(c=>c.buyerMatching?.auto&&(!job.buyerIds?.length||job.buyerIds.includes(String(c.id)))).forEach(c=>runBuyer(c,job.feed));}if(job?.status==='running'){$('bmHelper').textContent='搜尋助手已連接 · 搜尋狀態請查看個人報告';showSearchProgress(job);watchProgress(owner);}else{$('bmCancel').hidden=true;if(job?.failures?.length)showSearchProgress(job);else if(individualJob(job))showSearchProgress(job);else clearJobProgress();}if(repaint)render();else window.DailySearchReport?.update(dialog);}catch(e){textStatus('暫時無法讀取進度：'+e.message+'；稍後重試，不代表搜尋已停止。');watchProgress(owner);}},2500);}
let progressSignature='',observedProgressAt=0;
function individualJob(job=helperJob){return !!current()&&String(job?.buyerId||'')===String(current().id)&&!job?.buyerIds?.length;}
function clearJobProgress(){const box=$('bmStatus');if(box){box.textContent='';box.hidden=true;box.classList.remove('bm-stalled');delete box.dataset.jobProgress;}}
function showSearchProgress(job){
 if(!individualJob(job)){clearJobProgress();return;}

 const signature=JSON.stringify([job.id,job.pages,job.doneScopes]);if(signature!==progressSignature){progressSignature=signature;observedProgressAt=Date.now();}
 const stamp=Date.parse(job.lastProgressAt||job.startedAt)||observedProgressAt,seconds=Math.max(0,Math.floor((Date.now()-stamp)/1000));
 const active=(job.active||[]).map(t=>(names[t.source]||t.source)+'・'+(t.keyword||t.district||'搜尋頁')).join('、');
 const failures=(job.failures||[]).map(t=>(names[t.source]||t.source)+'・'+(t.keyword||t.district||'搜尋頁')+'：'+t.reason).join('；');
 const running=job.status==='running';
 textStatus((running?(seconds>=120?'搜尋可能停滯':'搜尋中')+'：已讀 '+job.pages+' 頁；已處理 '+job.doneScopes+'/'+job.totalScopes+' 組。'+(active?'目前：'+active+'。':'')+'最後進度：'+seconds+' 秒前。'+(seconds>=120?'可停止後重新搜尋，已取得結果保留。':''):'搜尋已結束；已取得結果保留。')+(failures?' 未完成：'+failures:''));
 $('bmStatus').dataset.jobProgress=String(job.buyerId);$('bmStatus').classList.toggle('bm-stalled',running&&seconds>=120);
}
setInterval(()=>{if(dialog?.open&&helperJob?.status==='running')showSearchProgress(helperJob);},1000);
function acceptJobFeed(job){if(!job?.feed)return;if(job.buyerId){const c=DB.find(c=>String(c.id)===job.buyerId);if(c)runBuyer(c,job.feed);}else buyers().filter(c=>(job.buyerIds||[]).includes(String(c.id))).forEach(c=>runBuyer(c,job.feed));}
// Only an explicit manual search repairs retained rows absent from this search feed.
async function repairHistoricalDetails(c,job,owner,epoch){
 const present=new Set((job.feed?.listings||[]).map(p=>p.id)),ds=demands(c),started=Date.parse(job.startedAt)||0;
 const candidates=BuyerResults.rows(c).filter(p=>(!present.has(p.id)||(p.source==='591'&&p.availability!=='available'))&&['yungching','sinyi','591'].includes(p.source)&&!hiddenFor(c,p.id)&&tracking(c,p.id).status!=='rejected'&&(Date.parse(p.detailAttemptedAt||p.detailCheckedAt)||0)<started&&ds.some(d=>{const r=BuyerMatchEngine.evaluate(d,p);return r.status!=='excluded'&&(p.notInLatest||(r.status==='pending'&&r.pending.some(t=>/連結有效性|用途|主建物坪數|建坪|屋齡|車位|房間數|房屋類型|電梯|樓層|是否已完工/.test(t))));}));
 let done=0,failed=0;
 for(const source of ['yungching','sinyi','591']){const rows=candidates.filter(p=>p.source===source);
 for(let i=0;i<rows.length;i+=3){if(dialog!==owner||!owner.open||epoch!==searchEpoch)return '';const batch=rows.slice(i,i+3);textStatus('正在補讀未出現在本次搜尋的舊物件 '+done+'／'+candidates.length+' 筆；每筆本次只核對一次。');
 let checks;try{const result=await helperRequest('buyerVerify',{rows:batch.map(p=>({id:p.id,source:p.source,url:p.url}))},90000);checks=result.checks||[];}catch(e){checks=batch.map(p=>({id:p.id,detailStatus:'failed',detailAttemptedAt:new Date().toISOString(),detailError:'舊資料補讀失敗：'+e.message}));}
 const returned=new Set(checks.map(p=>p.id));checks.push(...batch.filter(p=>!returned.has(p.id)).map(p=>({id:p.id,detailStatus:'failed',detailAttemptedAt:new Date().toISOString(),detailError:'舊資料補讀未回傳結果'})));
 await BuyerResults.applyChecks(c,checks);if(BuyerResults.error())throw Error(BuyerResults.error());failed+=checks.filter(p=>p.detailStatus==='failed').length;done+=batch.length;
 if(dialog!==owner||!owner.open||epoch!==searchEpoch)return '';restoreBuyer(c);render();
 }}return done?' 舊物件核對 '+done+' 筆'+(failed?'，其中 '+failed+' 筆未完成，已保留原因':'，已依補齊資料重新配對')+'。':'';
}
async function searchNow(mode){
 if(launchBusy)return;if(!helper){textStatus('請先連接搜尋助手。');return;}
 if(!helperVersion||helperVersion.localeCompare('1.2.2',undefined,{numeric:true})<0){textStatus('請用原本的 EXE 更新助手至 1.2.2，再啟用三站搜尋與加速。');return;}
 if(mode==='retry'&&(!helperVersion||helperVersion.localeCompare('1.2.11',undefined,{numeric:true})<0)){textStatus('重試未完成搜尋需要助手 1.2.11，請先更新。');return;}const c=current(),owner=dialog,epoch=++searchEpoch;if(!c)return;dialog.querySelectorAll('.bm-info-tools').forEach(el=>el.open=false);launchBusy=true;searchBusy=true;clearTimeout(watchTimer);restoreBuyer(c);render();textStatus(mode==='retry'?'正在確認可重試的搜尋範圍…':'已先依目前需求重比已收錄資料；正在搜尋原站更新物件…');
 try{
  const {job:prior}=await helperRequest('progress',{});if(epoch!==searchEpoch||dialog!==owner||!owner.open)return;helperJob=prior;
  if(mode==='retry'&&prior?.status==='running')throw Error('請先停止搜尋再重試');if(mode==='retry'&&prior?.status==='partial'&&prior.totalScopes>0&&prior.doneScopes>=prior.totalScopes&&Array.isArray(prior.failures)&&!prior.failures.length)throw Error('搜尋範圍已全部完成，沒有可重試的範圍；詳細資料補讀失敗請按「立即搜尋物件」，依目前需求重新補讀');if(prior?.status==='running'){textStatus('正在停止舊搜尋，接著依目前需求重新搜尋…');const stopped=await helperRequest('cancel',undefined,10000);acceptJobFeed(stopped.job);}
  if(epoch!==searchEpoch||dialog!==owner||!owner.open)return;
  const result=await helperRequest(mode==='retry'?'retry':'search',{buyerId:String(c.id),demands:demands(c).map(d=>Object.fromEntries(['areaCities','areaDists','areaDisplay','roomTypes','budgetMin','budgetMax','budget','want','noWant','matchCriteria'].filter(k=>d[k]!==undefined).map(k=>[k,d[k]])))},10000);
  launchBusy=false;
  while(dialog===owner&&owner.open&&epoch===searchEpoch){
   const {job}=await helperRequest('progress');if(epoch!==searchEpoch||dialog!==owner)return;
   if(!job||job.id!==result.jobId)throw Error('搜尋已切換，請重新確認進度');const repaint=progressNeedsRender(helperJob,job);helperJob=job;acceptJobFeed(job);if(repaint)render();else window.DailySearchReport?.update(dialog);
   if(job.status!=='running'){const repairNote=mode!=='retry'&&['completed','partial'].includes(job.status)?await repairHistoricalDetails(c,job,owner,epoch):'';if(dialog!==owner||!owner.open||epoch!==searchEpoch)return;textStatus((job.error||(job.status==='cancelled'?'搜尋已停止，部分結果已保留。':'本次搜尋結束：取得 '+(job.feed?.listings.length||0)+' 筆候選。完成與未完成範圍請查看各站狀態。'))+repairNote);if(job.failures?.length)showSearchProgress(job);break;}
   $('bmHelper').textContent='搜尋助手已連接 · 正在搜尋三站，符合物件會陸續顯示';
   showSearchProgress(job);
   await new Promise(r=>setTimeout(r,2000));
  }
 }catch(e){if(dialog===owner&&epoch===searchEpoch){const message=(mode==='retry'?'未能重試：':'即時搜尋未完成：')+e.message+'。已取得的結果保留。';textStatus(message);showToast(message,'warn',8000);const tools=$('bmStatus').closest('.bm-info-tools');if(tools)tools.open=true;$('bmStatus').scrollIntoView({block:'nearest'});}}
 finally{if(epoch===searchEpoch){searchBusy=false;launchBusy=false;if(dialog===owner&&owner.open){render();if(helperJob?.status==='running')watchProgress(owner);}}}
}
async function stopSearch(){const owner=dialog;++searchEpoch;searchBusy=false;launchBusy=true;clearTimeout(watchTimer);render();try{const stopped=await helperRequest('cancel',undefined,10000);if(dialog!==owner)return;helperJob=stopped.job||null;acceptJobFeed(stopped.job);textStatus('搜尋已停止；已取得的部分結果保留，可依目前需求重新搜尋。');}catch(e){textStatus('停止搜尋未確認：'+e.message);}finally{launchBusy=false;if(dialog===owner){render();if(helperJob?.status==='running')watchProgress(owner);}}}
function matchKey(c,i){return String(c.id)+':'+i;}
function signature(d){return JSON.stringify(d);}
window.addEventListener('crm:buyer-results-updated',e=>{const c=DB.find(c=>String(c.id)===String(e.detail));if(!c)return;if(dialog?.open&&c===current())restoreBuyer(c);if(BuyerSchedule.sync(c,BuyerResults.rows(c),persist))window.render?.();if(dialog?.open&&String(customerId)===String(c.id))render();});
function runBuyer(c,input=feed,batch){if(!c||!input)return;if(!BuyerResults.ingest(c,input,batch))return;if(dialog?.open&&c===current())restoreBuyer(c);if(BuyerSchedule.sync(c,BuyerResults.rows(c),persist))window.render?.();}

function confirmationKey(d,p){return JSON.stringify([BuyerGrouping.demandScope({bDemands:[d]}),p.id]);}
function legacyConfirmationKey(d,p){return JSON.stringify([signature(d),p.id]);}
function confirmationEvidence(p){return JSON.stringify(['source','url','city','district','address','price','rooms','bathrooms','type','usage','registeredUsage','elevator','parking','parkingType','area','mainArea','age','floor','totalFloor','availability','notInLatest','stale'].map(k=>[k,p[k]??null]));}
function verifiedLink(p){return p&&p.availability!=='unavailable'&&(p.source!=='591'||p.availability==='available');}
function verdictFor(c,d,p){const r=BuyerMatchEngine.evaluate(d,p),record=c?.buyerMatching?.confirmations?.[confirmationKey(d,p)]??c?.buyerMatching?.confirmations?.[legacyConfirmationKey(d,p)];if(p.availability!=='unavailable'&&(verifiedLink(p)||record?.linkVerified===true)&&r.status==='pending'&&BuyerMatchEngine.confirmationValid(record,p,r.pending)){return {...r,status:'matched',pending:[],manual:record};}return r;}
function askMatchConfirmation(p,r,count=1,checkLink=false,reviewRows=[p]){return new Promise(resolve=>{const box=document.createElement('dialog');box.id='bmConfirmDialog';box.className='bm-confirm-dialog';box.setAttribute('aria-labelledby','bmConfirmTitle');box.innerHTML='<h2 id="bmConfirmTitle">人工確認符合需求</h2><p class="bm-confirm-property">'+esc(p.title)+'</p><p>待核對項目：<strong>'+esc(r.pending.join('、'))+'</strong></p><p>確認這組物件（'+count+' 筆刊登）符合目前買方需求後，會移到「符合需求」，並標示人工確認。</p><form method="dialog"><button value="cancel" autofocus>取消</button><button value="confirm" class="bm-confirm-accept">確認符合</button></form>';if(checkLink){const form=box.querySelector('form'),area=document.createElement('div');area.className='bm-link-review';const links=document.createElement('details');links.innerHTML='<summary>本組刊登（'+reviewRows.length+' 筆，點開核對）</summary>';for(const row of reviewRows){const url=safeURL(row.url);if(!url)continue;const link=document.createElement('a');link.textContent=(names[row.source]||row.source)+'・'+row.title;link.href=url;link.target='_blank';link.rel='noopener';link.style.display='block';links.append(link);}area.append(links);const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.id='bmLinkReviewed';label.append(check,document.createTextNode('我已核對這組刊登為同一案件且仍在售，並確認上述待確認條件符合目前買方需求。'));area.append(label);const note=document.createElement('p');note.textContent='確認後同步套用到本組刊登；若有不同案件，請先取消並使用「拆開這組」。';area.append(note);form.before(area);const accept=form.querySelector('[value=confirm]');accept.disabled=true;check.onchange=()=>accept.disabled=!check.checked;form.addEventListener('submit',event=>{if(!check.checked)event.preventDefault();});}box.addEventListener('close',()=>{const accepted=box.returnValue==='confirm';box.remove();resolve(accepted);},{once:true});document.body.append(box);box.showModal();});}
async function confirmListing(id,undo=false){const c=current(),d=demands(c)[demandIndex];if(!c||!d)return;const getGroup=()=>BuyerGrouping.group(BuyerResults.rows(c).map(p=>({p})),c.buyerMatching?.separateListings||[]).find(g=>g.some(({p})=>p.id===id))?.map(({p})=>p)||[],group=getGroup(),p=group.find(p=>p.id===id);if(!p)return;const checkLink=group.some(p=>!verifiedLink(p)),eligible=group.filter(p=>(verifiedLink(p)||(p.availability!=='unavailable'&&!!safeURL(p.url)))&&!hiddenFor(c,p.id)&&tracking(c,p.id).status!=='rejected'&&BuyerMatchEngine.evaluate(d,p).status!=='excluded'),pending=eligible.filter(p=>BuyerMatchEngine.evaluate(d,p).status==='pending'),snapshot=()=>JSON.stringify(getGroup().map(p=>[p.id,confirmationEvidence(p)]).sort()),evidence=snapshot(),owner=dialog;if(!undo){if(!pending.length||!await askMatchConfirmation(p,{pending:[...new Set(pending.flatMap(p=>BuyerMatchEngine.evaluate(d,p).pending))]},eligible.length,checkLink,eligible))return;if(dialog!==owner||!owner.open||current()!==c||signature(demands(c)[demandIndex])!==signature(d)||snapshot()!==evidence){showToast('資料已更新，請重新確認','warn');return;}}const previous=structuredClone(c.buyerMatching||{}),next=structuredClone(previous);next.confirmations={...next.confirmations};next.snapshots={...next.snapshots};for(const row of undo?group:pending){const key=confirmationKey(d,row);if(undo){delete next.confirmations[key];delete next.confirmations[legacyConfirmationKey(d,row)];}else next.confirmations[key]={at:new Date().toISOString(),linkVerified:!verifiedLink(row),pending:[...BuyerMatchEngine.evaluate(d,row).pending],evidence:confirmationEvidence(row)};next.snapshots[row.id]=row;}c.buyerMatching=next;if(!persist()){c.buyerMatching=previous;showToast('確認未能保存，請重試','error');return;}render();showToast(undo?'已撤回整組人工確認':'已將整組待確認刊登移至符合需求','success');}
function restoreBuyer(c,rows){if(!c)return;if(!Array.isArray(rows))rows=BuyerResults.rows(c);const state=BuyerResults.state(c.id),last=state.runs[0];if(!last&&!rows.length)return;const confirmations=JSON.stringify(c.buyerMatching?.confirmations||{});demands(c).forEach((d,i)=>{const key=matchKey(c,i),sig=signature(d),prior=matches.get(key);if(prior?.sourceRows===rows&&prior.signature===sig&&prior.confirmations===confirmations&&prior.at===last?.at)return;matches.set(key,{sourceRows:rows,confirmations,signature:sig,at:last?.at,total:last?.total||0,sources:last?.sources||[],rows:rows.map(p=>({p,r:verdictFor(c,d,p)}))});});}
function hiddenFor(c,id){
 if(!c.buyerMatching?.hidden?.includes(id))return false;
 const t=c.buyerMatching.tracking?.[id];
 return t?.status!=='rejected'||!t.rejectedFor||t.rejectedFor===BuyerGrouping.demandScope(c);
}
function tracking(c,id){
 const t=c.buyerMatching?.tracking?.[id];
 if(t?.status==='rejected'&&t.rejectedFor&&t.rejectedFor!==BuyerGrouping.demandScope(c))return {...t,status:'unread'};
 return t||{status:'unread',reason:''};
}
function readKey(c){
 const demand=c.bDemands?.[demandIndex]||c;
 return 'd:'+(demand.propertyKey||demandIndex);
}
function readTime(c,p){
 const state=c?.buyerMatching;
 return Math.max(Date.parse(state?.acknowledgedAt)||0,state?.readByDemand?.[readKey(c)]?.['p:'+p.id]||0);
}
function eventTime(p){
 return Math.max(Date.parse(p.firstMatchedAt)||0,Date.parse(p.priceDroppedAt)||0,Date.parse(p.relistedAt)||0);
}
function changed(c,p){return eventTime(p)>readTime(c,p);}
function openReadChoices(){
 const c=current();if(!c)return;
 const anchor=readKey(c),cached=matches.get(matchKey(c,demandIndex));
 const valid=cached&&cached.signature===signature(demands(c)[demandIndex]);
 const filtered=valid?filterReadRows(c,cached,$('bmSource').value,$('bmView').value):[];
 const demand=valid?filterReadRows(c,cached,'','all'):[];
 const popup=document.createElement('dialog');
 popup.setAttribute('aria-label','標記已讀範圍');
 popup.style.cssText='width:min(350px,94vw);padding:18px;border:1px solid #bacadd;border-radius:14px;color:#183754';
 popup.innerHTML='<form method="dialog" style="display:grid;gap:10px"><strong>標記已讀範圍</strong><button value="filtered">目前篩選結果（'+filtered.length+' 筆刊登）</button><button value="demand">目前需求全部（'+demand.length+' 筆刊登）</button><button value="buyer">此買方全部（含早上報告）</button><button value="cancel">取消</button></form>';
 popup.querySelector('[value=filtered]').disabled=!filtered.length;
 popup.querySelector('[value=demand]').disabled=!demand.length;
 for(const b of popup.querySelectorAll('button'))b.style.cssText='min-height:42px;font:inherit;border:1px solid #bbcee2;border-radius:8px;background:white;cursor:pointer';
 popup.onclose=()=>{
  popup.remove();
  const mode=popup.returnValue;
  if(!['filtered','demand','buyer'].includes(mode))return;
  if(current()!==c||anchor!==readKey(c)||!dialog?.open)return showToast('資料已更新，請重新選取','warn');
  const old=c.buyerMatching||{},next={...old};
  const field=mode==='buyer'?'acknowledgedAt':'readByDemand';
  if(mode==='buyer'){
   next.acknowledgedAt=new Date(BuyerResults.rows(c).reduce((at,p)=>Math.max(at,eventTime(p)),Math.max(Date.now(),Date.parse(old.acknowledgedAt)||0))).toISOString();
  }else{
   const values={...old.readByDemand?.[anchor]};
   for(const {p} of mode==='filtered'?filtered:demand){
    const id='p:'+p.id;
    values[id]=Math.max(values[id]||0,eventTime(p));
   }
   next.readByDemand={...old.readByDemand,[anchor]:values};
  }
  c.buyerMatching=next;
  if(!persist()){c.buyerMatching=old;return showToast('未能保存','error');}
  let revert;
  if(mode==='buyer')try{revert=window.DailySearchNotice?.reviewAllWithUndo(c);}catch{showToast('早上報告未能同步已讀狀態','warn');}
  render();
  dialog.querySelector('.bm-undo-read')?.remove();
  const notice=document.createElement('div');
  notice.className='bm-undo-read';
  notice.style.cssText='position:absolute;bottom:18px;left:50%;transform:translateX(-50%);padding:8px 15px;background:#173955;color:white;border-radius:9px;z-index:30;white-space:nowrap';
  notice.setAttribute('role','status');
  notice.innerHTML='已標記已讀 <button type="button" style="color:#173955;background:white;padding:6px 12px;border:none;border-radius:6px;cursor:pointer">復原</button>';
  dialog.append(notice);
  const applied=JSON.stringify(next[field]);
  notice.querySelector('button').onclick=()=>{
   const fresh=DB.find(x=>x.id===c.id&&!x._deleted);
   if(!fresh||JSON.stringify(fresh.buyerMatching?.[field])!==applied)return showToast('已讀狀態已更新，無法直接復原','warn');
   const prior=fresh.buyerMatching;
   fresh.buyerMatching={...prior};
   if(old[field]===undefined)delete fresh.buyerMatching[field];else fresh.buyerMatching[field]=old[field];
   if(!persist()){fresh.buyerMatching=prior;return showToast('復原未儲存','error');}
   try{revert?.();}catch{showToast('報告已讀狀態未復原','warn');}
   notice.remove();render();
  };
  setTimeout(()=>notice.remove(),10000);
 };
 document.body.append(popup);popup.showModal();
}
function filterReadRows(c,cached,source,view){
 const state=BuyerGrouping.reviewState(c),saved=new Set(state.saved||[]),hidden=new Set(state.hidden||[]);
 return cached.rows.filter(({p})=>!source||p.source===source).filter(({p,r})=>{
 if(view==='excluded')return r.status==='excluded';if(view==='saved')return saved.has(p.id);if(view==='hidden')return hidden.has(p.id)||tracking(c,p.id).status==='rejected';
 const track=tracking(c,p.id).status;if(view.startsWith('track:'))return track===view.slice(6);
 if(!['yungching','sinyi','591'].includes(p.source)||hidden.has(p.id)||track==='rejected'||r.status==='excluded')return false;
 if(view==='changes')return changed(c,p);if(view==='new')return Date.parse(p.firstMatchedAt)>readTime(current(),p);if(view==='drops')return hasDrop(p);
 if(view==='reportDrops')return hasDrop(p)&&dialog._reportDrops?.has(p.id+'|Down|'+p.priceDroppedAt);
 return view==='all'||r.status===view;
 });
}
function trackCard(p,c){const t=tracking(c,p.id);return '<div class="bm-track"><label>備註／不符合原因<textarea rows="1" data-track="reason" placeholder="例如：樓層太高">'+esc(t.reason)+'</textarea></label></div>';}
function updateTracking(id,key,value){const c=current();if(!c)return;const previous=structuredClone(c.buyerMatching||{}),rows=BuyerResults.rows(c),grouped=key==='status'&&(value==='rejected'||tracking(c,id).status==='rejected'),group=grouped?BuyerGrouping.group(rows.map(p=>({p})),previous.separateListings||[]).find(g=>g.some(({p})=>p.id===id)):null,ids=group?group.map(({p})=>p.id):[id],next=structuredClone(previous),at=new Date().toISOString();next.tracking={...next.tracking};next.snapshots={...next.snapshots};for(const memberId of ids){next.tracking[memberId]={...tracking(c,memberId),[key]:value,...(key==="status"?{rejectedFor:value==="rejected"?BuyerGrouping.demandScope(c):null}:{}),updatedAt:at};const row=rows.find(p=>p.id===memberId);if(row)next.snapshots[memberId]=row;}c.buyerMatching=next;if(!persist()){c.buyerMatching=previous;showToast('追蹤資料未能保存','error');return;}if(key==='status')render();}
async function runAutomatic(){const list=buyers().filter(c=>c.buyerMatching?.auto===true);await runAutomaticBatch(list,feed);return list.length;}
async function setAutomatic(id,enabled){const c=DB.find(c=>c.id===id);if(!c)return false;const old=structuredClone(c.buyerMatching||{});c.buyerMatching={...old,auto:enabled===true};if(!persist()){c.buyerMatching=old;showToast('未能儲存，請重試','error');return false;}window.render?.();if(c.buyerMatching.auto&&feed)runBuyer(c);if(dialog?.open)render();try{await syncHelper();}catch{helper=false;showToast(enabled?'已儲存，但尚未同步至助手；連接後會自動重試。':'取消勾選已儲存，但助手尚未確認停用；請開啟已安裝助手的 Chrome 連接同步。','warn');}return true;}
function mountDetail(container,id){const c=DB.find(c=>c.id===id);if(!c)return;const actions=document.createElement('div');actions.className='det-buyer-match-actions';actions.innerHTML='<label><input type="checkbox" aria-label="自動配對" '+(c.buyerMatching?.auto===true?'checked':'')+'>自動配對</label><button type="button">買方配對</button>';const check=actions.querySelector('input');check.onchange=async()=>{check.disabled=true;try{if(!await setAutomatic(id,check.checked))check.checked=c.buyerMatching?.auto===true;}finally{check.disabled=false;}};actions.querySelector('button').onclick=()=>open(id);container.append(actions);}
function textStatus(t){$('bmStatus').classList.remove('bm-stalled');$('bmStatus').textContent=t;$('bmStatus').hidden=t.startsWith('最後取得：')||t==='正在取得最新公開物件…';}
function sourceLinks(d){const q=encodeURIComponent([d.areaDisplay,d.roomTypes,d.budgetMax?d.budgetMax+'萬以下':''].filter(Boolean).join(' '));return '<a target="_blank" rel="noopener" href="https://buy.yungching.com.tw/region/'+encodeURIComponent((d.areaCities?.[0]||'新北市')+(d.areaDists?.[0]?'-'+d.areaDists[0]:''))+'_c">永慶原站</a><a target="_blank" rel="noopener" href="https://www.sinyi.com.tw/buy/list">信義原站</a><a target="_blank" rel="noopener" href="https://sale.591.com.tw/?shType=list&regionid='+(d.areaCities?.[0]==='台北市'?'1':'3')+'">591 原站</a>';}
function renderBuyerNavigation(){const list=selectableBuyers(),index=list.findIndex(c=>String(c.id)===String(customerId));$('bmBuyerName').textContent=current()?.bName||current()?.name||'尚無買方';$('bmBuyerPosition').textContent=(index+1)+' / '+list.length;for(const [id,step]of [['bmBuyerPrev',-1],['bmBuyerNext',1]]){const target=list[index+step],button=$(id);button.disabled=!target;button.onclick=()=>{if(!target)return;customerId=target.id;renderDemands();};}}
function renderDemands(){
 if(dialog._reportDrops){delete dialog._reportDrops;$('bmView').querySelector('[value="reportDrops"]')?.remove();if(!$('bmView').value)$('bmView').value='matched';}
 resultLimit=40;$('bmSort').value='date:desc';const c=current();$('bmDemand').innerHTML=demands(c).map((d,i)=>'<option value="'+i+'">需求 '+(i+1)+' · '+esc(d.areaDisplay||'未指定區域')+'</option>').join('');demandIndex=0;render();}
// Rendering re-evaluates saved listings only. External reads belong to explicit/scheduled search jobs.
let resultViewContext,resultViewCache=new Map();
function render(){clearNoteObservers();window.DailySearchReport?.update(dialog);const list=selectableBuyers();$('bmBuyer').innerHTML=list.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.bName||c.name)+'</option>').join('');if(!list.some(c=>c.id===customerId)&&customerId!==undefined){customerId=list[0]?.id;demandIndex=0;renderDemands();return;}$('bmBuyer').value=customerId||'';renderBuyerNavigation();const c=current(),d=demands(c)[demandIndex]||{},allRows=c?BuyerResults.rows(c):[];if($('bmStatus').dataset.jobProgress&&!individualJob())clearJobProgress();if(c)restoreBuyer(c,allRows);const favoriteIds=new Set(c?.buyerMatching?.saved||[]);$('bmFavorites').textContent='收藏（'+(c?allRows.filter(p=>favoriteIds.has(p.id)).length:0)+'）';$('bmFavorites').disabled=!c;$('bmFavorites').setAttribute('aria-pressed',String($('bmView').value==='saved'));$('bmSummary').textContent=BuyerMatchEngine.summary(d);$('bmLinks').innerHTML=sourceLinks(d);$('bmEdit').disabled=!c;$('bmRun').disabled=launchBusy||!c||$('bmRefresh').disabled;$('bmRun').textContent=individualJob()&&helperJob?.status==='running'?'依目前需求重新搜尋':'立即搜尋物件';$('bmCancel').hidden=!individualJob()||helperJob?.status!=='running';$('bmRetry').hidden=!individualJob()||helperJob?.status==='running'||!['partial','cancelled'].includes(helperJob?.status);$('bmRetry').disabled=launchBusy||searchBusy;$('bmAutoState').textContent=c?.buyerMatching?.auto===true?'自動配對：開啟':'自動配對：關閉';$('bmAutoCount').textContent='已選 '+buyers().filter(b=>b.buyerMatching?.auto===true).length+' 位自動配對';if(!feed&&!matches.get(matchKey(c||{id:''},demandIndex))){$('bmResults').innerHTML='';return;}
 const active=['yungching','sinyi','591'],relevant=helperJob&&(helperJob.buyerId===String(c?.id)||helperJob.buyerIds?.includes(String(c?.id))),currentSources=relevant?(helperJob.sources||helperJob.feed?.sources||[]):(matches.get(matchKey(c||{id:''},demandIndex))?.sources||[]);
 const rowsForSources=ss=>ss.filter(x=>active.includes(x.id)).map(x=>'<p><strong>'+esc(names[x.id])+'</strong>：'+esc(x.status==='running'?'搜尋中':x.status==='ok'?'已完成':x.status==='partial'?'部分取得／仍有未完成範圍':'未完成')+(x.pages!=null?' · 已讀 '+x.pages+' 頁':'')+(x.failedPages?' · '+x.failedPages+' 處未完成':'')+' · '+esc(x.coverage||'')+(x.reason?' · '+esc(x.reason):'')+'</p>').join('');
 $('bmSources').innerHTML='<strong>'+(relevant?'本次助手搜尋':'此買方最近保存的搜尋')+'</strong>'+rowsForSources(currentSources)+(relevant&&helperJob.status==='running'?active.filter(id=>!currentSources.some(x=>x.id===id)).map(id=>'<p>'+names[id]+'：等待搜尋</p>').join(''):'')+'<details><summary>雲端補充資料（與本次助手搜尋分開）</summary><p>信義、591 每日 8:07 雲端更新；永慶由已設定的 Windows 電腦於 8:17 補抓，需開機、登入並連網。這是有限範圍的補充清單，不代表本次助手進度。</p>'+rowsForSources(feed?.sources||[])+'</details>';
 $('bmTimeline').textContent='設定同步：'+fmt(syncedAt)+' ｜ 最近結果：'+fmt(c&&BuyerResults.state(c.id).runs[0]?.at)+(helperJob?.status==='running'?' ｜ 搜尋中：'+helperJob.pages+'頁':'')+(BuyerResults.error()?' ｜ '+BuyerResults.error():'');
 renderResults(c,d,allRows);dialog.refreshReview?.();
}
function switchMatchTab(view){
 if(!['matched','pending'].includes(view)||$('bmView').value===view)return;
 const c=current();
 $('bmView').value=view;resultLimit=40;
 const cached=c&&matches.get(matchKey(c,demandIndex));
 if(!cached||cached.sourceRows!==BuyerResults.rows(c)){render();return;}
 const d=demands(c)[demandIndex]||{};
 if(cached.signature!==signature(d)||cached.confirmations!==JSON.stringify(c.buyerMatching?.confirmations||{})){render();return;}
 clearNoteObservers();
 $('bmFavorites').setAttribute('aria-pressed','false');
 renderResults(c,d,cached.sourceRows);dialog.refreshReview?.();
}
const preparedViews=new Map();
function renderResults(c,d,allRows,preload='',appendContext=null){
 if(!preload){$('bmCount').setAttribute('role','status');$('bmCount').setAttribute('aria-atomic','true');}
 const output=preload?document.createElement('div'):dialog.querySelector('#bmResults'),counter=preload?document.createElement('span'):dialog.querySelector('#bmCount');
 const cached=c&&matches.get(matchKey(c,demandIndex));if(!cached||cached.signature!==signature(d)){counter.textContent='尚未配對這筆需求';output.innerHTML='<p class="bm-empty">'+(cached?'需求或公開物件已更新，請開啟自動配對，或按「立即搜尋物件」重新搜尋。':'開啟自動配對即可比對現有物件；按「立即搜尋物件」會透過助手重新搜尋原站。')+'</p>';return;}
 const source=$('bmSource').value,view=preload||$('bmView').value,state=BuyerGrouping.reviewState(c),saved=new Set(state.saved||[]),hidden=new Set(state.hidden||[]);const tabKey=JSON.stringify([source,state.hidden,state.separateListings,state.tracking]);
 if(cached.tabKey!==tabKey){
 const eligible=cached.rows.filter(({p,r})=>(!source||p.source===source)&&['yungching','sinyi','591'].includes(p.source)&&!hidden.has(p.id)&&tracking(c,p.id).status!=='rejected'&&r.status!=='excluded');cached.tabCounts={};for(const value of ['matched','pending'])cached.tabCounts[value]=BuyerGrouping.group(eligible.filter(({r})=>r.status===value),state.separateListings||[]).length;
 cached.tabKey=tabKey;}
 for(const [value,label] of [['matched','符合需求'],['pending','待確認']]){const count=cached.tabCounts[value];if(preload)continue;const button=$('bmTabs').querySelector('[data-view='+value+']');const caption=label+'（'+count+' 筆）';if(button.textContent!==caption)button.textContent=caption;button.setAttribute('aria-pressed',String(view===value));}const context=[cached,JSON.stringify([state.saved,state.hidden,state.tracking,state.separateListings,state.acknowledgedAt,c.buyerMatching?.readByDemand?.[readKey(c)],state.confirmations,helperJob?.status]),new Date().toDateString()];
 if(!resultViewContext||context.some((v,i)=>v!==resultViewContext[i])){resultViewContext=context;resultViewCache.clear();preparedViews.clear();}
 const viewKey=JSON.stringify([view,source,$('bmSort').value,resultLimit,view==='reportDrops'?[...dialog._reportDrops||[]]:null]);
 if(!appendContext&&resultViewCache.has(viewKey)){if(preload)return;counter.textContent=resultViewCache.get(viewKey).count;const nodes=resultViewCache.get(viewKey).nodes;
 if(view==='pending'&&nodes.length>10&&resultLimit===40){
  paintPending(output,nodes.length,(start,end)=>{
   const part=document.createDocumentFragment();part.append(...nodes.slice(start,end));return part;
  },observeResultCards,()=>{});
 }else{output.replaceChildren(...nodes);observeResultCards();}
 return;}
 const preparedKey=JSON.stringify([view,source,$('bmSort').value,view==='reportDrops'?[...dialog._reportDrops||[]]:null]);
 if(!preparedViews.has(preparedKey)){
 let rows=filterReadRows(c,cached,source,view);rows.sort((a,b)=>Number(changed(c,b.p))-Number(changed(c,a.p))||(b.r.score||0)-(a.r.score||0)||Number(b.r.status==='matched')-Number(a.r.status==='matched')||b.r.yes.length-a.r.yes.length||Date.parse(b.p.firstMatchedAt)-Date.parse(a.p.firstMatchedAt));

 const groups=BuyerGrouping.sortGroups(BuyerGrouping.group(rows,state.separateListings||[]),$('bmSort').value);

 if($('bmSort').value==='date:desc'){const at=g=>Math.max(0,...g.map(r=>systemStatus(r.p).at)),day=g=>Math.floor((at(g)+8*60*60*1000)/(24*60*60*1000)),price=g=>BuyerGrouping.sortValue(g[0].p,'price')??Infinity;const ranks=new Map(groups.map(g=>[g,dropOrder(g)]));
 groups.sort((a,b)=>ranks.get(b)-ranks.get(a)||day(b)-day(a)||price(a)-price(b)||at(b)-at(a));}
  preparedViews.set(preparedKey,{rows,groups});
  if(preparedViews.size>8)preparedViews.delete(preparedViews.keys().next().value);
 }
 const {rows,groups}=preparedViews.get(preparedKey);
 if(preload&&groups.length>10)return;
 counter.textContent=(individualJob()&&helperJob.status==='running'?'搜尋進行中 · ':'配對時間 '+fmt(cached.at)+' · ')+groups.length+' 組'+(view==='matched'?'符合需求':view==='pending'?'待確認':view==='drops'||view==='reportDrops'?'降價':'候選')+'／'+rows.length+' 筆刊登（顯示 '+Math.min(groups.length,resultLimit)+' 組）'+(individualJob()&&helperJob.status==='running'?'；結果會陸續加入。':'');if(view==='excluded')counter.textContent=rows.length+' 筆已取得但被排除；僅涵蓋已讀取資料，不含原站未傳回的物件。';const listingCard=({p,r})=>{const url=verifiedLink(p)?safeURL(p.url):'',img=safeURL(p.image,true),change=p.price>0&&p.priceBeforeDrop&&p.price<p.priceBeforeDrop?' · 降價 '+(p.priceBeforeDrop-p.price).toLocaleString()+'萬':'';const good=[...r.yes,...(r.preferred||[]).map(t=>'偏好符合：'+t)],attention=[...(p.detailStatus==='failed'?['詳細欄位補讀失敗：'+(p.detailError||'未取得資料')]:[]),...(p.notInLatest?['本次未搜尋到（不代表下架）']:[]),...r.no.map(t=>'不符合：'+t),...(r.preferenceMiss||[]).map(t=>'偏好未符：'+t),...(r.preferenceUnknown||[]).map(t=>'偏好待確認：'+t),...r.pending.map(t=>'待確認：'+t)];return '<article class="bm-card" data-id="'+esc(p.id)+'"><div class="bm-card-top"><div class="bm-card-info"><h3>'+esc(p.title)+'</h3><p class="bm-address">'+esc(p.address)+'</p><div class="bm-price">'+esc(p.price>0?p.price.toLocaleString()+' 萬':'待確認')+'</div><p>'+esc([p.rooms!=null?p.rooms+'房':'房數待確認',p.area!=null?'建坪 '+p.area+'坪':'坪數待確認',p.age!=null?Number(p.age.toFixed(2))+'年':'屋齡待確認'].join(' · '))+'</p></div>'+(img?'<img src="'+esc(img)+'" alt="'+esc(p.title)+'" loading="lazy" referrerpolicy="no-referrer">':'')+'</div><div class="bm-card-meta"><span>'+esc(names[p.source])+(Date.parse(p.firstMatchedAt)>readTime(current(),p)?' · 新增配對':'')+esc(change)+'</span><details class="bm-history"><summary>收錄時間</summary><div>本買方首次配對 '+esc(fmt(p.firstMatchedAt))+'<br>最後收錄 '+esc(fmt(p.seenAt))+'</div></details></div><div class="bm-conditions">'+attention.map(t=>'<span class="bm-tag pending">'+esc(t)+'</span>').join('')+(good.length?'<details class="bm-matched"><summary>已符合 '+good.length+' 項</summary><div>'+good.map(t=>'<span class="bm-tag">'+esc(t)+'</span>').join('')+'</div></details>':'')+'</div>' +trackCard(p,c)+'<footer>'+(url?'<a href="'+esc(url)+'" target="_blank" rel="noopener">查看原物件</a>':'')+'<button data-action="save" aria-pressed="'+saved.has(p.id)+'">'+(saved.has(p.id)?'已收藏':'收藏')+'</button><button data-action="hide">'+(hidden.has(p.id)?'恢復顯示':'略過')+'</button></footer></article>';};const renderGroup=group=>group.length===1?listingCard(group[0]):'<section class="bm-property-group"><div class="bm-group-heading"><strong>疑似同物件 · '+group.length+' 筆刊登</strong><span>'+Object.entries(group.reduce((counts,{p})=>{counts[p.source]=(counts[p.source]||0)+1;return counts;},{})).map(([source,count])=>esc(names[source]||source)+'（'+count+'）').join('・')+'</span><span>同路段／社區、總價相同且樓層無衝突；坪數差 ≤ 0.3 坪、屋齡差 ≤ 1 年</span></div>'+listingCard(group[0])+'<details class="bm-variants"><summary>查看其他 '+(group.length-1)+' 筆刊登（各自保留追蹤與收藏）</summary>'+group.slice(1).map(listingCard).join('')+'</details></section>';
 if(appendContext===resultViewContext&&resultLimit>40&&output.lastElementChild?.matches('.bm-more')&&output.childElementCount===resultLimit-39){
  const part=document.createElement('div');
  part.innerHTML=groups.slice(resultLimit-40,resultLimit).map(renderGroup).join('');
  compactResultCards(allRows,part,view==='pending');
  observeResultCards(part);
  const more=output.lastElementChild;
  more.before(...part.childNodes);
  // The original button belongs to the cached first page.
  more.remove();
  if(groups.length>resultLimit)output.insertAdjacentHTML('beforeend','<button class="bm-more" data-action="more">顯示更多（還有 '+(groups.length-resultLimit)+' 組）</button>');
  return;
 }
 if(!preload&&view==='pending'&&groups.length>10&&resultLimit===40){
  const limit=Math.min(groups.length,resultLimit);
  paintPending(output,limit,(start,end)=>{
   const part=document.createElement('div');
   part.innerHTML=groups.slice(start,end).map(renderGroup).join('');
   compactResultCards(allRows,part,true);
   if(end===limit&&groups.length>limit)part.insertAdjacentHTML('beforeend','<button class="bm-more" data-action="more">顯示更多（還有 '+(groups.length-limit)+' 組）</button>');
   return part;
  },observeResultCards,()=>{resultViewCache.set(viewKey,{nodes:[...output.childNodes],count:counter.textContent});
 if(resultViewCache.size>8)resultViewCache.delete(resultViewCache.keys().next().value);});
  return;
 }
 output.innerHTML=groups.slice(0,resultLimit).map(renderGroup).join('')||'<p class="bm-empty">'+(view==='matched'?'目前沒有已確認符合需求的物件。可切換「待確認」查看資料不足的候選。':view==='reportDrops'?'這筆提醒已更新或不符合本需求，請切換需求或選「只看降價」。':view==='pending'?'目前沒有待確認的候選。':'目前篩選沒有物件。')+'不代表市場上沒有物件。</p>';if(groups.length>resultLimit)output.insertAdjacentHTML('beforeend','<button class="bm-more" data-action="more">顯示更多（還有 '+(groups.length-resultLimit)+' 組）</button>');
 compactResultCards(allRows,output,view==='pending');
 if(output.children.length>10)for(const card of Array.from(output.children).slice(8)){
  if(card.matches('.bm-card,.bm-property-group')){card.style.contentVisibility='auto';card.style.containIntrinsicBlockSize='auto 90px';}
 }
 resultViewCache.set(viewKey,{nodes:[...output.childNodes],count:counter.textContent});if(resultViewCache.size>8)resultViewCache.delete(resultViewCache.keys().next().value);
 if(preload)return;
 observeResultCards();
 if(!window.requestIdleCallback||resultLimit!==40||!['matched','pending'].includes(view))return;
 const other=view==='matched'?'pending':'matched',owner=dialog,ctx=resultViewContext,sort=$('bmSort').value;
 if(resultViewCache.has(JSON.stringify([other,source,sort,40,null])))return;
 requestIdleCallback(deadline=>{
  if(owner!==dialog||!owner.open||document.hidden||ctx!==resultViewContext||current()!==c||resultLimit!==40||$('bmView').value!==view||$('bmSource').value!==source||$('bmSort').value!==sort||BuyerResults.rows(c)!==allRows||matches.get(matchKey(c,demandIndex))!==cached)return;
  renderResults(c,d,allRows,other);
 },{timeout:900});
}
function observeResultCards(target=$('bmResults')){
 const notes=target.querySelectorAll('textarea');
 if(notes.length){
  const widths=new WeakMap();
  const observer=new ResizeObserver(entries=>{
   for(const {target:t,contentRect} of entries){
    if(!contentRect.width||widths.get(t)===contentRect.width)continue;
    widths.set(t,contentRect.width);t.oninput?.();
   }
  });
  for(const t of notes){
   t.oninput=()=>{if(!t.isConnected||!t.clientWidth)return;t.style.height='auto';t.style.height=Math.max(37,t.scrollHeight+2)+'px';};
   observer.observe(t);
  }
  noteResizeObservers.push(observer);
 }
 target.querySelectorAll('img').forEach(img=>img.onerror=()=>{const note=document.createElement('span');note.className='bm-image-missing bm-thumb';note.textContent='照片暫無法載入';img.replaceWith(note);});

}

let publicFeedReadAt=0,publicRead;
function publicListings(){
 if(publicRead)return publicRead;
 publicRead=(async()=>{
  const urls=['./data/buyer-listings.json','https://raw.githubusercontent.com/dsiqke8d1w5q2zz5/jijdspwl3115djsjlp/main/01-crm/data/buyer-listings.json'];
  for(const [i,url] of urls.entries()){
   try{
    if(typeof fetch!=='function')throw Error('瀏覽器不支援讀取公開物件，請更新瀏覽器');
    const controller=window.AbortController?new AbortController():null;
    let timer,next;
    try{
      next=await Promise.race([
        fetch(url,{cache:'no-cache',signal:controller?.signal}).then(response=>{
          if(!response.ok)throw Error('公開資料暫時無法取得');
          return response.json();
        }),
        new Promise((_,reject)=>{timer=setTimeout(()=>{
          reject(Error('公開物件讀取逾時，請稍後再試'));controller?.abort();
        },i?20000:10000);})
      ]);
    }catch(error){
      if(error instanceof TypeError)throw Error('公開物件連線失敗，請檢查網路');
      throw error;
    }finally{clearTimeout(timer);}
    if(next.schema!==1||!Array.isArray(next.listings)||!Array.isArray(next.sources))throw Error('資料格式不正確');
    return next;
   }catch(error){if(i||navigator.onLine===false)throw error;}
  }
 })().finally(()=>{publicRead=null;});
 return publicRead;
}
async function load(manual=false){textStatus('正在取得最新公開物件…');$('bmRefresh').disabled=true;$('bmRun').disabled=true;try{feed=await publicListings();publicFeedReadAt=Date.now();const automatic=await runAutomatic();lastCloudPoll=Date.now();if(manual===true)runBuyer(current());const stale=Date.now()-Date.parse(feed.generatedAt)>36*3600000;textStatus((stale?'資料已超過 36 小時未更新。':'')+'最後取得：'+new Date(feed.generatedAt).toLocaleString('zh-TW')+'。已完成 '+automatic+' 位自動配對'+(manual===true?'，並完成目前買方的手動配對':'')+'。');render();}catch(e){textStatus('更新失敗：'+e.message+(feed?'，目前保留上次資料。':''));if(matches.size)render();if(!feed&&!matches.size)$('bmResults').innerHTML='<p class="bm-empty">目前無法讀取公開物件，仍可使用原站連結。</p>';}finally{$('bmRefresh').disabled=false;$('bmRun').disabled=!current();}}
function rejectMatch(id,restore=false){const c=current();if(!c)return;const previous=structuredClone(c.buyerMatching||{}),rows=BuyerResults.rows(c),group=BuyerGrouping.group(rows.map(p=>({p})),previous.separateListings||[]).find(g=>g.some(({p})=>p.id===id));if(!group)return;const next=structuredClone(previous),hidden=new Set(next.hidden||[]);next.snapshots={...next.snapshots};next.tracking={...next.tracking};for(const {p} of group){restore?hidden.delete(p.id):hidden.add(p.id);next.tracking[p.id]={...tracking(c,p.id),status:restore?'unread':'rejected',rejectedFor:restore?null:BuyerGrouping.demandScope(c),updatedAt:new Date().toISOString()};next.snapshots[p.id]=p;}next.hidden=[...hidden];c.buyerMatching=next;if(!persist()){c.buyerMatching=previous;showToast('未能保存，請重試','error');return;}render();showToast(restore?'已恢復，依目前需求重新判斷':'已標記不符合，可在「更多篩選 → 已標記不符合」恢復','success');}
function storeAction(id,kind){if(kind==='reject-match'||kind==='restore-match'){rejectMatch(id,kind==='restore-match');return;}if(kind==='confirm'||kind==='unconfirm'){confirmListing(id,kind==='unconfirm');return;}const c=current();if(!c)return;const previous=structuredClone(c.buyerMatching||{}),next=structuredClone(previous),key=kind==='save'?'saved':'hidden',set=new Set(next[key]||[]);set.has(id)?set.delete(id):set.add(id);next[key]=[...set];const row=BuyerResults.rows(c).find(p=>p.id===id);if(row){next.snapshots={...next.snapshots,[id]:row};}c.buyerMatching=next;if(!persist()){c.buyerMatching=previous;showToast('未能儲存，請重試','error');return;}render();}
function separate(ids,enabled){const c=current(),old=structuredClone(c.buyerMatching||{}),set=new Set(old.separateListings||[]);ids.forEach(id=>enabled?set.add(id):set.delete(id));c.buyerMatching={...old,separateListings:[...set]};if(!persist()){c.buyerMatching=old;showToast('未能保存拆分設定','error');return;}render();}
let listingKindCache;
function reviewInfo(card,p,r,d){
 const strip=document.createElement('div');strip.className='bm-review';
 const m=d.matchCriteria||{},fmt=(lo,hi,unit)=>lo||hi?(lo||'不限')+'～'+(hi||'不限')+unit:'';
 const facts=[
 ['預算',fmt(d.budgetMin,d.budgetMax,'萬')||d.budget,p.price&&p.price+' 萬'],
 ['樓層',fmt(m.floorMin,m.floorMax,'樓'),p.floorText||p.floor&&p.floor+' 樓'],
 [m.areaBasis==='main'?'主建物':'建坪',fmt(m.areaMin,m.areaMax,'坪'),(m.areaBasis==='main'?p.mainArea:p.area)?(m.areaBasis==='main'?p.mainArea:p.area)+' 坪':''],
 ['屋齡',m.ageMax&&m.ageMax+' 年內',p.age!=null?p.age+' 年':''],
 ['行政區',d.areaDists?.join('、'),p.district],
 ['用途',m.searchPurpose,p.registeredUsage||p.usage],
 ['社區／路段',m.keywords,[p.community,p.address].filter(Boolean).join(' · ')],
 ['連結有效性','仍在售',p.availability==='available'?'已核對':'請開啟原刊登核對']];
 const link=safeURL(p.url);
 strip.innerHTML='<details><summary>需求對照</summary><table><thead><tr><th>項目</th><th>買方需求</th><th>物件資料</th></tr></thead><tbody>'+facts.filter(x=>x[1]).map(([k,v,w])=>'<tr><th>'+esc(k)+'</th><td>'+esc(String(v))+'</td><td>'+esc(String(w||'未提供'))+'</td></tr>').join('')+'</tbody></table></details>';
 const tools=document.createElement('div');tools.className='bm-review-tools';
 if(link&&!card.querySelector('.bm-title-link')){const h=card.querySelector('h3'),a=document.createElement('a');a.href=link;a.className='bm-title-link';a.target='_blank';a.rel='noopener noreferrer';a.title='開啟原刊登核對在售狀態';a.textContent=h.textContent;h.replaceChildren(a);}
 const yes=card.querySelector('[data-action="confirm"]'),no=card.querySelector('[data-action="reject-match"]');
 if(yes){yes.textContent='符合';yes.title='確認待核對條件符合，且物件仍在售';tools.append(yes);}
 if(no)tools.append(no);
 const later=document.createElement('button');later.type='button';later.textContent='稍後';later.title='移到清單最後，仍保留在待確認';later.dataset.defer='1';tools.append(later);
 const button=card.querySelector('.bm-detail-button');
 button.textContent='詳細';button.title='需求對照與備註';button.setAttribute('aria-label',button.title);
 button.before(tools);
 const table=strip.querySelector('table');strip.replaceChildren(table);card.querySelector('.bm-row-panel').prepend(strip);
}
function setupReview(owner){
 const list=$('bmResults'),bar=document.createElement('div');bar.className='bm-review-bar';bar.hidden=true;list.before(bar);
 let last=null,selected='',armed=null;
 const cards=()=>Array.from(list.children).map(el=>el.matches('.bm-card')?el:el.querySelector('.bm-card')).filter(el=>el?.querySelector('.bm-review'));
 const key=()=>JSON.stringify([customerId,demandIndex,signature(demands(current())[demandIndex]||{})]);
 const reset=()=>{armed=null;list.querySelectorAll('.bm-review-group').forEach(el=>el.remove());};
 function select(card,scroll=true){
  list.querySelectorAll('.bm-review-current').forEach(el=>el.classList.remove('bm-review-current'));
  selected=card?.dataset.id||'';if(!card)return;
  card.classList.add('bm-review-current');if(scroll)card.scrollIntoView({block:'nearest'});
 }
 function update(){
  const pending=$('bmView').value==='pending';
  if(last&&(!current()||last.key!==key()))last=null;
  bar.hidden=!last;
  bar.replaceChildren();
  if(last){
   const undo=document.createElement('button');undo.type='button';undo.textContent='撤銷';undo.onclick=restore;
   const label=document.createElement('span');label.setAttribute('role','status');label.textContent=last.message;bar.append(label,undo);
  }
  if(pending){
   $('bmTabs').querySelector('[data-view=pending]').title='← 不符合　→ 確認符合　↓ 下一筆　空白鍵 查看原物件';
   const rows=cards();select(rows.find(c=>c.dataset.id===selected),false);
  }
 }
 owner.refreshReview=()=>{reset();update();};
 function restore(){
  if(!last||last.key!==key())return;
  const c=current(),before=c.buyerMatching,next={...before},l=last;
  for(const [prop,id,old,value] of l.edits){
   if(JSON.stringify(before[prop]?.[id])!==JSON.stringify(value)){showToast('這筆資料已改變，保留最新狀態','warn');return;}
   next[prop]={...next[prop]};if(old===undefined)delete next[prop][id];else next[prop][id]=old;
  }
  if(l.reject)next.hidden=[...new Set([...(before.hidden||[]).filter(id=>!l.ids.includes(id)),...l.hidden])];
  c.buyerMatching=next;if(!persist()){c.buyerMatching=before;showToast('撤銷未能保存','error');return;}
  last=null;selected=l.id;$('bmView').value='pending';render();select(cards().find(c=>c.dataset.id===selected)||cards()[0]);list.focus({preventScroll:true});
 }
 function decide(card,reject,apply=false){
  const c=current(),d=demands(c)[demandIndex],id=card.dataset.id,prior=c.buyerMatching;
  const rows=BuyerResults.rows(c);
  const group=BuyerGrouping.group(rows.map(p=>({p})),prior.separateListings||[]).find(g=>g.some(x=>x.p.id===id))||[];
  const targets=group.map(x=>x.p).filter(p=>!hiddenFor(c,p.id)&&tracking(c,p.id).status!=='rejected'&&(reject||((verifiedLink(p)||safeURL(p.url))&&p.availability!=='unavailable'&&verdictFor(c,d,p).status==='pending')));
  if(!targets.some(p=>p.id===id)){render();return;}
  const token=JSON.stringify([key(),reject,targets.map(p=>[p.id,confirmationEvidence(p)])]);
  if(apply&&armed!==token){reset();showToast('刊登已變更，請重新核對','warn');render();return;}
  if(!apply&&targets.length>1){
   reset();armed=token;const groupBox=document.createElement('div');groupBox.className='bm-review-group';
   groupBox.textContent='請核對以下 '+targets.length+' 筆刊登是否為同一戶'+(reject?'。':'，並確認仍在售。');
   for(const p of targets){const a=document.createElement(safeURL(p.url)?'a':'span');if(a.tagName==='A'){a.href=safeURL(p.url);a.target='_blank';a.rel='noopener noreferrer';}a.textContent=(names[p.source]||p.source)+' · '+p.title+' · '+(p.price>0?p.price.toLocaleString()+' 萬':'價格待確認')+(reject?'':' · '+verdictFor(c,d,p).pending.join('、'));groupBox.append(a);}
   for(const [label,fn] of [[reject?'整組不符合':'整組確認符合',()=>decide(card,reject,true)],['取消',reset]]){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;groupBox.append(b);}
   card.querySelector('.bm-row-details').before(groupBox);groupBox.scrollIntoView({block:'nearest'});return;
  }
  reset();const next={...prior,snapshots:{...prior.snapshots}},edits=[],ids=targets.map(p=>p.id),hidden=(prior.hidden||[]).filter(x=>ids.includes(x));
  const prop=reject?'tracking':'confirmations';next[prop]={...prior[prop]};
  for(const p of targets){
   const k=reject?p.id:confirmationKey(d,p),at=new Date().toISOString();
   const value=reject?{...tracking(c,p.id),status:'rejected',rejectedFor:BuyerGrouping.demandScope(c),updatedAt:at}:{at,linkVerified:!verifiedLink(p),pending:[...BuyerMatchEngine.evaluate(d,p).pending],evidence:confirmationEvidence(p)};
   edits.push([prop,k,prior[prop]?.[k],value]);next[prop][k]=value;next.snapshots[p.id]=p;
  }
  if(reject)next.hidden=[...new Set([...(prior.hidden||[]),...ids])];
  const arr=cards(),idx=arr.indexOf(card);
  c.buyerMatching=next;if(!persist()){c.buyerMatching=prior;showToast('操作未能保存，請重試','error');return;}
  last={key:key(),id,ids,edits,reject,hidden,message:(reject?'已標記不符合':'已移至符合需求')+' · '+targets.length+' 筆'};
  selected=arr[idx+1]?.dataset.id||'';render();const after=cards();select(after.find(x=>x.dataset.id===selected)||after[Math.min(idx,after.length-1)]);list.focus({preventScroll:true});
 }
 list.tabIndex=0;
 list.setAttribute('aria-label','物件清單，向下鍵選取物件，左右鍵標記不符合或符合');
 list.addEventListener('focusin',e=>{
  const card=e.target.closest('.bm-card');
  if(card&&cards().includes(card)&&$('bmView').value==='pending')select(card,false);
 });
 list.addEventListener('click',e=>{
  if($('bmView').value!=='pending')return;
  const card=e.target.closest('.bm-card');if(!card)return;
  const button=e.target.closest('button'),action=button?.dataset.action;
  if(!e.target.closest('.bm-review-group'))reset();
  if(cards().includes(card))select(card,false);
  if(button?.dataset.defer){const arr=cards(),i=arr.indexOf(card);
 if(i>=0&&arr.length>1){const el=card.closest('.bm-property-group')||card;list.insertBefore(el,list.querySelector(':scope > .bm-more'));select(arr[(i+1)%arr.length]);}
 else showToast('已保留在待確認清單');list.focus({preventScroll:true});return;}
  if(action==='confirm'||action==='reject-match'){e.stopImmediatePropagation();decide(card,action==='reject-match');}
 },true);
 owner.addEventListener('keydown',e=>{
  if(e.isComposing||e.altKey||e.shiftKey||e.metaKey||e.target.closest('input,textarea,select,[contenteditable=true]')||!owner.open)return;
  if(e.ctrlKey){if(last&&e.key.toLowerCase()==='z'){e.preventDefault();e.stopPropagation();if(!e.repeat)restore();}return;}
  if($('bmView').value!=='pending'||!['ArrowRight','ArrowLeft','ArrowDown',' '].includes(e.key)||e.key===' '&&e.target.closest('button:not([data-view]),a,summary'))return;
  if(!list.contains(e.target))return;
  const rows=cards(),focused=e.target.closest('.bm-card');
  const card=focused?rows.find(c=>c===focused):e.target===list?rows.find(c=>c.dataset.id===selected):null;
  if(!card){if(e.key==='ArrowDown'&&rows.length){e.preventDefault();select(rows[0]);list.focus({preventScroll:true});}return;}
  e.preventDefault();e.stopPropagation();if(e.repeat||armed)return;
  if(e.key==='ArrowDown'){select(rows[(rows.indexOf(card)+1)%rows.length]);list.focus({preventScroll:true});}
  else if(e.key===' ')card.querySelector('.bm-title-link')?.click();
  else card.querySelector('[data-action="'+(e.key==='ArrowLeft'?'reject-match':'confirm')+'"]')?.click();
 });
}
function compactResultCards(rows=BuyerResults.rows(current()),target=$('bmResults'),reviewMode=false){
 const results=target,listings=listingKindCache?.rows===rows&&listingKindCache.listings||new Map(rows.map(p=>[p.id,p])),ack=Date.parse(current()?.buyerMatching?.acknowledgedAt)||0;
 const separate=JSON.stringify(current()?.buyerMatching?.separateListings||[]);if(listingKindCache?.rows!==rows||listingKindCache.separate!==separate)listingKindCache={rows,separate,listings,kinds:BuyerSchedule.listingKinds(current(),rows)};const listingKinds=listingKindCache.kinds;
 const stQuotes=BuyerGrouping.reviewState(current());
 const blockedQuotes=new Set([...(stQuotes.hidden||[]),...(stQuotes.separateListings||[]),...Object.keys(stQuotes.tracking||{}).filter(id=>stQuotes.tracking[id]?.status==='rejected')]);
 const quoteKey=JSON.stringify([...blockedQuotes]);
 if(listingKindCache.quoteKey!==quoteKey){
  listingKindCache.quotes=BuyerGrouping.comparisonIndex(rows,blockedQuotes);
  listingKindCache.quoteKey=quoteKey;
 }
 const quotes=listingKindCache.quotes;
 function mark(card,items){let marker=card.querySelector(':scope > .bm-change-marker');if(!marker){marker=document.createElement('div');marker.className='bm-change-marker';card.prepend(marker);}const reduced=items.filter(hasDrop).sort((a,b)=>dropTime(b)-dropTime(a))[0];
 if(reduced){
  const at=dropTime(reduced),today=at&&statusDayFormatter.format(at)===statusDayFormatter.format(Date.now());
  const label=document.createElement('span');label.className='bm-change-drop'+(today?' is-today':'');
  label.textContent=today?'今日降價':'歷史降價';marker.replaceChildren(label);
  if(at){const date=document.createElement('time');date.dateTime=new Date(at).toISOString();date.textContent=statusDayFormatter.format(at).slice(5).replace('-','/');date.title='系統記錄降價日 '+statusDayFormatter.format(at);marker.append(date);}
  const price=card.querySelector('.bm-row-main .bm-price');
  if(price){
   const old=document.createElement('del');old.textContent=Number(reduced.priceBeforeDrop).toLocaleString('zh-TW')+' 萬';old.title='上次開價';price.classList.add('bm-reduced');price.replaceChildren(old,document.createTextNode(Number(reduced.price).toLocaleString('zh-TW')+' 萬'));
  }
  const sub=card.querySelector('.bm-row-sub');
  if(sub){const badge=sub.querySelector('.bm-price-drop')||document.createElement('span');badge.className='bm-price-drop';badge.textContent=BuyerGrouping.dropLabel(demands(current())[demandIndex]||{},reduced);if(badge.textContent.includes('預算內'))badge.classList.add('bm-budget-entry');sub.prepend(badge);}
  return;
 }
 const status=items.map(p=>({...systemStatus(p),listingKind:listingKinds.get(p.id)})).sort((a,b)=>b.at-a.at)[0];marker.innerHTML='<span class="'+(status.today?(status.kind==='降價'?'bm-change-drop':'bm-change-new'):'bm-system-date')+'" title="系統紀錄日期，非原站實際發生日期">'+(status.today?(status.kind==='上市'?({'部分新上市':'新增刊登','疑似重刊':'疑似重刊'}[status.listingKind]||'首次收錄'):status.kind==='重新上架'?'重新上架':'新'+status.kind):statusTime(status.at?new Date(status.at).toISOString():null))+'</span>';}

 results.querySelectorAll('.bm-card').forEach(card=>{
  const top=card.querySelector('.bm-card-top'),info=card.querySelector('.bm-card-info'),title=info.querySelector('h3'),address=info.querySelector('.bm-address'),facts=info.querySelector('p:not(.bm-address)'),price=info.querySelector('.bm-price'),meta=card.querySelector('.bm-card-meta'),track=card.querySelector('.bm-track'),save=card.querySelector('[data-action="save"]');
  save.classList.add('bm-save-heart');const saveLabel=save.getAttribute('aria-pressed')==='true'?'取消收藏':'加入收藏';save.setAttribute('aria-label',saveLabel);save.title=saveLabel;save.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/></svg>';
  const titleListing=listings.get(card.dataset.id),titleURL=verifiedLink(titleListing)?safeURL(titleListing.url):'';if(titleURL){const link=document.createElement('a');link.className='bm-title-link';link.href=titleURL;link.target='_blank';link.rel='noopener';link.title='在新分頁開啟原物件';link.textContent=title.textContent;title.replaceChildren(link);}const floor=listings.get(card.dataset.id)?.floor;facts.textContent=BuyerMatchEngine.floorLabel(listings.get(card.dataset.id)||{})+' · '+facts.textContent;const unit=BuyerGrouping.sortValue(listings.get(card.dataset.id)||{},'unit');if(unit!==null)facts.textContent+=' · 約 '+unit.toLocaleString('zh-TW',{maximumFractionDigits:1})+'萬/坪';
  let photo=top.querySelector('img');if(!photo){photo=document.createElement('span');photo.className='bm-image-missing';photo.textContent='暫無照片';}photo.classList.add('bm-thumb');
  const head=document.createElement('div');head.className='bm-row-main';head.append(title,price,save);
  const sub=document.createElement('div');sub.className='bm-row-sub';const sourceLabel=meta.querySelector('span');sourceLabel.classList.add('bm-row-sources');sourceLabel.replaceChildren(sourceLink(listings.get(card.dataset.id)||{}));const sourceListing=listings.get(card.dataset.id)||{};if(sourceListing.price>0&&sourceListing.priceBeforeDrop>sourceListing.price){const drop=document.createElement('span');drop.className='bm-price-drop';drop.textContent=BuyerGrouping.dropLabel(demands(current())[demandIndex]||{},sourceListing);
  if(drop.textContent.includes('預算內'))drop.classList.add('bm-budget-entry');sub.append(drop);}sub.append(address,facts);head.insertBefore(sourceLabel,price);const verdict=verdictFor(current(),demands(current())[demandIndex]||{},listings.get(card.dataset.id)||{});const rejected=stQuotes.hidden?.includes(card.dataset.id)||tracking(current(),card.dataset.id).status==='rejected';if(!rejected&&(verifiedLink(sourceListing)||(sourceListing.availability!=='unavailable'&&!!safeURL(sourceListing.url)))&&(verdict.status==='pending'||verdict.manual)){const confirm=document.createElement('button');confirm.type='button';confirm.className=verdict.manual?'bm-confirm-match bm-confirm-revoke':'bm-confirm-match';confirm.textContent=verdict.manual?'已符合':verifiedLink(sourceListing)?'符合':'人工核對';confirm.title=verdict.manual?'點擊撤回人工確認':'人工確認符合需求';confirm.dataset.action=verdict.manual?'unconfirm':'confirm';head.append(confirm);}
 const reject=document.createElement('button');reject.type='button';reject.className='bm-confirm-match bm-confirm-revoke';reject.textContent=rejected?'恢復顯示':'不符合';reject.title=rejected?'恢復同組刊登並依目前需求重新判斷':'將同組刊登標記為不符合';reject.dataset.action=rejected?'restore-match':'reject-match';head.append(reject);const detailState=listings.get(card.dataset.id);if(detailState?.detailStatus==='failed'){const note=document.createElement('span');note.className='bm-tag pending';note.textContent='資料讀取未完成，可重新搜尋';sub.append(note);}const missing=verdict.pending;if(missing.length){const warning=document.createElement('span');warning.className='bm-tag pending';warning.textContent='待確認：'+missing.join('、');sub.append(warning);}if(verdict.no.length){const reason=document.createElement('span');reason.className='bm-tag pending';reason.textContent='排除原因：'+verdict.no.join('、');sub.append(reason);}if(current().buyerMatching?.separateListings?.includes(card.dataset.id)){const reset=document.createElement('button');reset.textContent='恢復自動合併';reset.className='bm-reset-group';reset.onclick=()=>separate([card.dataset.id],false);sub.append(reset);}
  const detail=document.createElement('details');detail.className='bm-row-details';const toggle=document.createElement('summary');toggle.textContent='詳細／備註';toggle.hidden=true;const detailButton=document.createElement('button');detailButton.type='button';detailButton.className='bm-detail-button';detailButton.textContent='詳細';detailButton.title='詳細資料與備註';const opened=dialog.openedListings??=new Set(),key=JSON.stringify([customerId,demandIndex,card.dataset.id]);detail.open=opened.has(key);detailButton.setAttribute('aria-expanded',String(detail.open));detailButton.onclick=()=>{detail.open=!detail.open;if(detail.open)opened.add(key);else opened.delete(key);detailButton.setAttribute('aria-expanded',String(detail.open));};head.append(detailButton);const panel=document.createElement('div');panel.className='bm-row-panel';detail.append(toggle,panel);
  const history=meta.querySelector('.bm-history');
  panel.append(card.querySelector('.bm-conditions'),history);
  const priceLog=BuyerGrouping.priceDetails(sourceListing);
  if(priceLog)panel.insertAdjacentHTML('beforeend',priceLog);
  const prior=listingKinds.links?.get(sourceListing.id)?.prior;
  if(prior){
   const note=document.createElement('div'),c=current(),t=tracking(c,prior.id);
   note.className='crm-related-listing';
   note.textContent=['相關舊刊登',names[prior.source]||prior.source,prior.id,
    c.buyerMatching?.saved?.includes(prior.id)?'已收藏':'',
    t.status==='rejected'||c.buyerMatching?.hidden?.includes(prior.id)?'曾排除':'',t.reason,
    BuyerGrouping.priceSummary(prior)].filter(Boolean).join(' · ');
   panel.append(note);const priorLog=BuyerGrouping.priceDetails(prior);if(priorLog)note.insertAdjacentHTML('beforeend',priorLog);
  }
  panel.append(track,card.querySelector('footer'));const revoke=head.querySelector('[data-action=unconfirm]');if(revoke){revoke.textContent='撤回整組人工確認';panel.append(revoke);}panel.querySelector('[data-action=hide]')?.remove();
  top.remove();meta.remove();card.replaceChildren(photo,head,sub,detail);
  const comparison=BuyerGrouping.comparisonHtml(quotes.get(sourceListing.id));
  if(comparison)card.insertAdjacentHTML('beforeend',comparison);
  if(reviewMode)reviewInfo(card,sourceListing,verdict,demands(current())[demandIndex]);mark(card,[listings.get(card.dataset.id)||{}]);
 });
 results.querySelectorAll('.bm-property-group').forEach(group=>{
  const heading=group.querySelector('.bm-group-heading'),card=group.querySelector('.bm-card'),sub=card.querySelector('.bm-row-sub'),variants=group.querySelector('.bm-variants');
  const cards=[...group.querySelectorAll('.bm-card')],items=cards.map(el=>listings.get(el.dataset.id)||{}),sources=document.createElement('span');sources.className='bm-row-sources';
  const sales=items.filter(p=>p.source==='591');
  for(const source of ['yungching','sinyi','591']){const rows=items.filter(p=>p.source===source);if(source==='591'&&rows.length>1){const button=document.createElement('button');button.type='button';button.className='source-chip source-591 bm-group-badge';button.textContent='591（'+rows.length+' 筆） ▾';button.setAttribute('aria-expanded','false');button.onclick=()=>{variants.hidden=!variants.hidden;button.setAttribute('aria-expanded',String(!variants.hidden));button.textContent='591（'+rows.length+' 筆）'+(variants.hidden?' ▾':' ▴');};sources.append(button);}else rows.forEach((p,i)=>sources.append(sourceLink(p,rows.length>1?' '+(i+1):'')));}
  card.querySelector('.bm-row-main > .bm-row-sources').replaceWith(sources);const split=document.createElement('button');split.className='bm-split-button';split.textContent='拆開這組';split.onclick=()=>separate(items.map(p=>p.id),true);sub.append(split);mark(card,items);const notes=BuyerGrouping.warnings(items.map(p=>({p})));if(notes.length){const warning=document.createElement('span');warning.className='bm-tag pending';warning.textContent=notes.join('／');sub.append(warning);}
  // Non-591 variants keep their independent follow-up controls inside the lead card's tracking panel.
  const tracking=document.createElement('div');tracking.className='bm-source-tracking';for(const other of cards.slice(1)){if(listings.get(other.dataset.id)?.source!=='591'||sales.length<2)tracking.append(other);}
  if(tracking.children.length)card.querySelector('.bm-row-panel').append(tracking);
  group.append(variants);variants.hidden=true;variants.open=true;variants.querySelector('summary').textContent='591 原始刊登（上方已顯示的第一筆不重複列出）';heading.remove();

 });
}
function sourceLink(p,suffix=''){const url=verifiedLink(p)?safeURL(p.url):'',a=document.createElement(url?'a':'span');a.className='source-chip source-'+p.source;a.textContent=(names[p.source]||p.source)+suffix+(url?'':'');if(url){a.href=url;a.target='_blank';a.rel='noopener';a.title=p.title||'開啟原物件';}return a;}
function editAndReturn(){
 const saved={id:customerId,index:demandIndex,key:demands(current())[demandIndex]?.propertyKey,view:$('bmView').value,source:$('bmSource').value,sort:$('bmSort').value};
 // The regular customer form is inert while the native report dialog is modal.
 const report=document.querySelector('dialog.daily-notice[open]');
 dialog.close();
 report?.close();
 openEdit(saved.id);requestAnimationFrame(()=>{const row=document.querySelectorAll("#bDemandList .person-block")[saved.index];if(row)document.querySelector('#fModal [role="tab"][aria-controls="'+row.id+'"]')?.click();});
 const back=document.createElement('button');back.id='bmReturnFromEdit';back.type='button';back.className='btn btn-cancel';back.textContent='返回買方配對';back.style.marginRight='auto';back.onclick=()=>closeForm();document.querySelector('#fModal .modal-foot').prepend(back);
 window.addEventListener('crm:formclosed',()=>{back.remove();if(report)window.DailySearchNotice?.open();if(!buyers().some(c=>c.id===saved.id))return;open(saved.id);if(report)dialog._fromDailyReport=true;const ds=demands(current()),found=saved.key?ds.findIndex(d=>d.propertyKey===saved.key):-1;demandIndex=found>=0?found:Math.min(saved.index,Math.max(0,ds.length-1));$('bmDemand').value=String(demandIndex);$('bmView').value=saved.view;$('bmSource').value=saved.source;$('bmSort').value=saved.sort;render();},{once:true});
}
function arrangeBuyerHeader(){
 const info=dialog.querySelector('.bm-info-tools'),box=dialog.querySelector('.daily-search-report');
 const line=document.createElement('div');line.className='bm-search-line';
 $('bmSummary').before(line);line.append($('bmSummary'));if(box)line.append(box);
 info.querySelector('summary').textContent='更多工具';
 const trigger=document.createElement('button');trigger.type='button';trigger.textContent='更多工具';trigger.className='bm-tools-toggle';trigger.setAttribute('aria-expanded','false');
 trigger.onclick=()=>info.open=!info.open;info.addEventListener('toggle',()=>{trigger.setAttribute('aria-expanded',String(info.open));trigger.textContent=info.open?'收合工具':'更多工具';});
 info.querySelector('summary').hidden=true;
 const filters=dialog.querySelector('.bm-result-filters');filters.insertBefore(trigger,$('bmAcknowledge'));filters.after(info);
 dialog.querySelector('.bm-heading').append($('bmBuyerName'));
 dialog.querySelector('.bm-heading h2').textContent='買方配案';
 $('bmBuyerName').setAttribute('aria-live','polite');
 $('bmBuyerPrev').textContent='‹';$('bmBuyerNext').textContent='›';
 for(const [id,name] of [['bmBuyerPrev','上一位買方'],['bmBuyerNext','下一位買方']]){$(id).title=name;$(id).setAttribute('aria-label',name);}
 $('bmDemand').parentElement.firstChild.textContent='';$('bmDemand').setAttribute('aria-label','選擇需求');
}
function compactControls(){
 const body=dialog.querySelector('.bm-body'),toolbar=body.querySelector('.bm-filters');toolbar.classList.add('bm-toolbar');const favorites=document.createElement('button');favorites.id='bmFavorites';favorites.type='button';favorites.textContent='收藏（0）';favorites.title='查看這位買方的全部收藏刊登';favorites.onclick=()=>{$('bmView').value='saved';$('bmSource').value='';resultLimit=40;render();$('bmResults').scrollTop=0;};toolbar.append(favorites);
 const auto=dialog.querySelector('.bm-auto'),autoState=$('bmAutoState');autoState.classList.add('bm-auto-pill');toolbar.insertBefore(autoState,favorites);
 const info=document.createElement('details');info.className='bm-info-tools';info.innerHTML='<summary>搜尋資訊／更多工具</summary><div class="bm-info-content"></div>';const content=info.lastElementChild;
 const overview=document.createElement('div');overview.className='bm-info-overview';overview.append($('bmAutoCount'),$('bmTimeline'),$('bmRefresh'));content.append(overview);
 const acknowledge=$('bmAcknowledge'),backups=$('bmExport').closest('.bm-filters'),sourceDetails=dialog.querySelector('.bm-details');sourceDetails.querySelector('summary').textContent='搜尋規則與來源';sourceDetails.insertBefore(auto.querySelector('p'),sourceDetails.querySelector('p'));sourceDetails.insertBefore($('bmLinks'),sourceDetails.querySelector('p'));auto.remove();
 const backupDetails=document.createElement('details');backupDetails.className='bm-backup-details';backupDetails.innerHTML='<summary>備份與保存說明</summary>';backupDetails.append(backups,body.querySelector('.bd-hint'));const sections=document.createElement('div');sections.className='bm-info-sections';[sourceDetails,backupDetails].forEach((detail,index)=>{const summary=detail.querySelector('summary'),button=document.createElement('button'),panel=document.createElement('div');button.type='button';button.className='bm-info-toggle';button.textContent='▸ '+summary.textContent;button.setAttribute('aria-expanded','false');panel.id='bmInfoPanel'+index;panel.className='bm-info-panel';panel.hidden=true;button.setAttribute('aria-controls',panel.id);button.onclick=()=>{panel.hidden=!panel.hidden;button.setAttribute('aria-expanded',String(!panel.hidden));button.textContent=(panel.hidden?'▸ ':'▾ ')+summary.textContent;};while(summary.nextSibling)panel.append(summary.nextSibling);sections.append(button);content.append(panel);detail.remove();});content.insertBefore(sections,content.querySelector('.bm-info-panel'));
 const filters=$('bmView').closest('.bm-filters');filters.classList.add('bm-result-filters');const tabs=document.createElement('div');tabs.id='bmTabs';tabs.className='bm-view-tabs';tabs.innerHTML='<button type="button" data-view="matched" aria-pressed="true">符合需求</button><button type="button" data-view="pending" aria-pressed="false">待確認</button>';tabs.onclick=e=>{const b=e.target.closest('[data-view]');if(b)switchMatchTab(b.dataset.view);};filters.prepend(tabs);const viewLabel=$('bmView').closest('label');viewLabel.firstChild.textContent='';$('bmView').setAttribute('aria-label','更多篩選');for(const value of ['matched','pending']){const option=$('bmView').querySelector('[value='+value+']');option.textContent='更多篩選';option.hidden=true;}const sorting=document.createElement('label');sorting.innerHTML='排序<select id="bmSort" title="預設依系統紀錄日期由新到舊，同日依總價低到高。單價＝總價÷建坪，未扣車位；缺資料置後"><option value="date:desc">日期：新到舊</option><option value="recommended">推薦排序</option><option value="price:asc">總價：低到高</option><option value="price:desc">總價：高到低</option><option value="area:desc">建坪：大到小</option><option value="area:asc">建坪：小到大</option><option value="unit:asc">單價：低到高</option><option value="unit:desc">單價：高到低</option><option value="age:asc">屋齡：新到舊</option><option value="age:desc">屋齡：舊到新</option></select>';filters.append(sorting,acknowledge);filters.before(info);$('bmSort').value='date:desc';$('bmSort').onchange=()=>{resultLimit=40;render();};
 const results=$('bmResults'),align=()=>body.style.setProperty('--bm-scrollbar',(results.offsetWidth-results.clientWidth)+'px');const resize=new ResizeObserver(align);resize.observe(results);const changes=new MutationObserver(align);changes.observe(results,{childList:true,subtree:true,attributes:true,attributeFilter:['open','style']});dialog.addEventListener('close',()=>{resize.disconnect();changes.disconnect();},{once:true});
 const helper=$('bmHelper'),update=()=>{helper.hidden=helper.textContent==='正在確認搜尋助手…'||helper.textContent.startsWith('搜尋助手已連接')&&!/未完成|請執行|需更新|失敗/.test(helper.textContent);};const helperObserver=new MutationObserver(update);helperObserver.observe(helper,{childList:true,characterData:true,subtree:true});dialog.addEventListener('close',()=>helperObserver.disconnect(),{once:true});update();
}
const mobileMatch=window.matchMedia('(max-width:768px)');mobileMatch.addEventListener('change',e=>{if(e.matches&&dialog?.open)dialog.close();});
let automaticPolling=false,lastCloudPoll=0,automaticRevision,automaticSelection,automaticJob,automaticFlight;
async function runAutomaticBatch(list,input,batch=new WeakMap()){
 if(!list.length)return;
 const session=BuyerResults.importSession?.(input);
 try{
  for(const c of list){
   await window.CRMEditingIdle?.wait();
   const changed=await session?.apply(c);
   if(changed==null)runBuyer(c,input,batch);
   else if(changed){
    await window.CRMEditingIdle?.wait();
    if(dialog?.open&&c===current())restoreBuyer(c);
    if(BuyerSchedule.sync(c,BuyerResults.rows(c),persist))window.render?.();
   }
   await new Promise(resolve=>setTimeout(resolve,0));
  }
 }finally{session?.close();}
}
function pollAutomaticResults(options={}){
 if(automaticFlight)return automaticFlight;
 automaticFlight=pollAutomaticResultsImpl(options).finally(()=>automaticFlight=null);return automaticFlight;
}
async function pollAutomaticResultsImpl(options){
 if(automaticPolling||document.hidden||(!options.report&&(mobileMatch.matches||dialog?.open)))return;
 const selected=buyers().filter(c=>c.buyerMatching?.auto===true);if(!selected.length)return;
 automaticPolling=true;
 try{
 await window.CRMEditingIdle?.wait();
 const signature=JSON.stringify(selected.map(c=>[c.id,demands(c)]));if(signature!==automaticSelection){automaticRevision=undefined;automaticJob=undefined;automaticSelection=signature;}
  await BuyerResults.ready(selected.map(c=>c.id));
  if(!options.report&&Date.now()-lastCloudPoll>15*60000){
   try{
    const data=await publicListings();
    await runAutomaticBatch(selected,data);
    feed=data;publicFeedReadAt=lastCloudPoll=Date.now();
   }catch{}
  }
  try{
   const data=await helperRequest('last',{scope:'buyers',revision:automaticRevision},5000),{last,manualFeeds={}}=data;
   if(last)await runAutomaticBatch(selected,last);
   const manualBatch=new WeakMap();
   const groups=new Map();
   for(const c of selected){
    const data=manualFeeds[String(c.id)];if(!data)continue;
    if(!groups.has(data))groups.set(data,[]);
    groups.get(data).push(c);
   }
   for(const [input,group] of groups)await runAutomaticBatch(group,input,manualBatch);
   const {job}=await helperRequest('progress',{jobId:automaticJob?.id,resultVersion:automaticJob?.resultVersion,pages:automaticJob?.pages,status:automaticJob?.status,skipUnchanged:true},5000);
   if(job?.feed)await runAutomaticBatch(selected.filter(c=>job.buyerId?String(c.id)===job.buyerId:!job.buyerIds||job.buyerIds.includes(String(c.id))),job.feed);
   automaticRevision=data.revision;automaticJob=job;
  }catch(e){window.CRMErrors?.record('買方配案進度',e);}
 }catch(e){window.CRMErrors?.record('買方配案',e);console.warn('自動配對行程暫未更新',e);}
 finally{automaticPolling=false;}
}
setTimeout(pollAutomaticResults,1500);
setInterval(pollAutomaticResults,60000);
window.addEventListener('focus',pollAutomaticResults);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollAutomaticResults();});
function open(id,immediate=false){if(mobileMatch.matches)return;if(dialog?.open){if(id&&selectableBuyers().some(c=>c.id===id)){customerId=id;$('bmBuyer').value=id;renderDemands();}dialog.focus();if(immediate)connectHelper().then(searchNow);return;}if(dialog){clearNoteObservers();++searchEpoch;searchBusy=false;launchBusy=false;dialog.remove();}const list=selectableBuyers();customerId=list.some(c=>c.id===id)?id:list[0]?.id;dialog=document.createElement('dialog');dialog.className='bm-dialog';dialog.id='buyerMatchDialog';dialog.innerHTML='<header><div class="bm-heading"><h2>買方需求配對</h2><span id="bmVersion" role="status">助手版本確認中…</span></div><nav class="bm-buyer-nav" aria-label="切換買方"><button type="button" id="bmBuyerPrev">上一位</button><span id="bmBuyerPosition" aria-live="polite"></span><button type="button" id="bmBuyerNext">下一位</button></nav><button id="bmClose" aria-label="關閉配對">✕</button></header><div class="bm-body"><div class="bm-filters"><strong id="bmBuyerName"></strong><label hidden>買方<select id="bmBuyer">'+list.map(c=>'<option value="'+esc(c.id)+'" '+(c.id===customerId?'selected':'')+'>'+esc(c.bName||c.name)+'</option>').join('')+'</select></label><label>需求<select id="bmDemand"></select></label><button id="bmEdit">編輯需求</button><button id="bmRefresh">讀取最新物件</button><button id="bmRun" class="bm-primary">立即搜尋物件</button><button id="bmCancel" hidden>停止搜尋</button><button id="bmRetry" hidden>重試未完成</button></div><div class="bm-auto"><strong id="bmAutoState"></strong><span id="bmAutoCount"></span><p>在客戶詳細頁勾選自動配對。讀取新資料時比對已選買方；立即搜尋可另外執行。助手每日 07:00 搜尋需 Chrome 開啟。</p></div><p id="bmHelper" class="bm-status">正在確認搜尋助手…</p><div id="bmSummary" class="bm-summary"></div><div id="bmLinks" class="bm-sources"></div><p id="bmTimeline" class="bm-status"></p><p id="bmStatus" class="bm-status" role="status"></p><details class="bm-details"><summary>來源與搜尋範圍</summary><p>助手先把原站支援的必要條件帶入搜尋；必要路段分開查詢後合併，偏好不限制搜尋範圍。各網站依回應速度調整負載，已完成來源先提供結果；日常更新與完整核對範圍請查看報告。原站未支援的條件在取得資料後比對。單價為總價除以建坪，未扣除車位價格與坪數；排序採各組首筆刊登，缺少資料的排最後。只有確認原站末頁才標示完成；讀取失敗會列為未完成。相同刊登編號去重；相同路段或社區、總價完全相同，建坪差 0.3 坪內且屋齡差 1 年內的刊登集中為「疑似同物件」。缺巷號或樓層可集中並標示待確認；已知路段、巷弄、門牌或樓層衝突則分開。房數不同保留提示，坪數、總價或屋齡缺資料則分開，原始刊登與各自追蹤均保留；新增日期是本系統首次看見的日期。搜尋仍受原站可見結果上限限制。</p><div id="bmSources"></div></details><div class="bm-filters"><label>查看<select id="bmView"><option value="matched">符合需求</option><option value="pending">待確認</option><option value="all">全部候選</option><option value="changes">新增與降價</option><option value="drops">只看降價</option><option value="saved">已收藏</option><option value="hidden">已標記不符合</option><option value="excluded">已取得但被排除</option></select></label><label>來源<select id="bmSource"><option value="">全部已取得來源</option><option value="yungching">永慶</option><option value="sinyi">信義</option><option value="591">591</option></select></label></div><div class="bm-filters"><button id="bmAcknowledge" title="選擇標記已讀的範圍">✓ 標記已讀 ▾</button><button id="bmExport">匯出配對備份</button><button id="bmImport">匯入配對備份</button><input id="bmImportFile" type="file" accept="application/json,.json" hidden></div><p class="bd-hint">全部搜尋結果存於此瀏覽器；收藏、追蹤備註與物件摘要隨客戶資料保存。清除瀏覽器資料前請匯出備份。未出現在新批次不代表已下架。</p><p id="bmCount" class="bm-count"></p><div id="bmResults" class="bm-grid"></div></div>';compactControls();setupReview(dialog);document.body.append(dialog);dialog.showModal();window.DailySearchReport?.mount(dialog,()=>({memberId:current()?.id?String(current().id):'',label:current()?.bName||current()?.name||'目前買方'}));arrangeBuyerHeader();$('bmClose').onclick=()=>dialog.close();const openedDialog=dialog;dialog.onclose=()=>{if(dialog===openedDialog){clearNoteObservers();resultViewCache.clear();resultViewContext=null;++searchEpoch;searchBusy=false;launchBusy=false;clearTimeout(watchTimer);}openedDialog.remove();};$('bmBuyer').onchange=()=>{customerId=$('bmBuyer').value;renderDemands();};$('bmDemand').onchange=()=>{demandIndex=Number($('bmDemand').value);$('bmSort').value='date:desc';resultLimit=40;render();};$('bmView').onchange=$('bmSource').onchange=()=>{resultLimit=40;render();};$('bmResults').onchange=e=>{const el=e.target.closest('[data-track]');if(el)updateTracking(el.closest('[data-id]').dataset.id,el.dataset.track,el.value);};$('bmAcknowledge').onclick=openReadChoices;$('bmImport').onclick=()=>$('bmImportFile').click();$('bmImportFile').onchange=async e=>{const file=e.target.files[0],c=current();if(!file||!c)return;try{if(file.size>50*1024*1024)throw Error('備份超過50MB');const data=JSON.parse(await file.text());await BuyerResults.restore(c,data);if(BuyerResults.error())throw Error(BuyerResults.error());const old=structuredClone(c.buyerMatching||{}),incoming=data.tracking||{};c.buyerMatching={...old,acknowledgedAt:[old.acknowledgedAt,incoming.acknowledgedAt].filter(t=>Number.isFinite(Date.parse(t))).sort((a,b)=>Date.parse(b)-Date.parse(a))[0],saved:[...new Set([...(old.saved||[]),...(incoming.saved||[])])],hidden:[...new Set([...(old.hidden||[]),...(incoming.hidden||[])])],separateListings:[...new Set([...(old.separateListings||[]),...(incoming.separateListings||[])])],confirmations:{...incoming.confirmations,...old.confirmations},tracking:{...incoming.tracking,...old.tracking},snapshots:{...incoming.snapshots,...old.snapshots}};if(!persist()){c.buyerMatching=old;throw Error('收藏與追蹤未能保存');}restoreBuyer(c);render();textStatus('配對備份已匯入；保留目前的自動配對勾選。');}catch(error){textStatus('匯入未完成：'+error.message);}finally{e.target.value='';}};$('bmExport').onclick=()=>{const c=current();if(!c)return;const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(BuyerResults.backup(c),null,2)],{type:'application/json'}));a.href=url;a.download='buyer-matches-'+c.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};$('bmRefresh').onclick=()=>load();$('bmRun').onclick=()=>searchNow();$('bmCancel').onclick=stopSearch;$('bmRetry').onclick=()=>searchNow('retry');$('bmEdit').onclick=editAndReturn;$('bmResults').onclick=e=>{const b=e.target.closest('button[data-action]');if(b?.dataset.action==='more'){const c=current(),d=demands(c)[demandIndex],cached=c&&matches.get(matchKey(c,demandIndex));
resultLimit+=40;
if(cached&&cached.sourceRows===BuyerResults.rows(c)&&cached.signature===signature(d||{})&&cached.confirmations===JSON.stringify(c.buyerMatching?.confirmations||{}))renderResults(c,d||{},cached.sourceRows,'',resultViewContext);
else render();}else if(b)storeAction(b.closest('[data-id]').dataset.id,b.dataset.action);};renderDemands();if(!list.length){textStatus('請先在買方資料勾選「自動配對」，這裡只列出已開啟的買方。');$('bmResults').innerHTML='<button id="bmAddBuyer">新增買方</button>';$('bmAddBuyer').onclick=()=>{dialog.close();openAdd();};$('bmRefresh').disabled=true;$('bmRun').disabled=true;}else BuyerResults.ready(list.map(c=>c.id)).catch(e=>showToast('歷史結果暫時無法載入：'+e.message,'error')).then(()=>{restoreBuyer(current());if(dialog?.open)render();if(Date.now()-publicFeedReadAt>=300000)return load();}).then(connectHelper).then(()=>{if(immediate&&dialog?.open)searchNow();});}
async function refreshBulkResults(){await pollAutomaticResults({report:true});if(dialog?.open)render();}
function openResults(members=[]){const list=selectableBuyers(),problem=list.find(c=>members.some(m=>String(m.id)===String(c.id)&&!m.completed));open((problem||list[0])?.id);}
window.BuyerMatching={openResults,open,setAutomatic,mountDetail,prepareBulk:async()=>{if(syncFlight)await syncFlight;syncedSelection='';await syncHelper();},refreshBulkResults};if(new URL(location.href).searchParams.has('helper-update'))setTimeout(()=>showToast('助手檔案已更新。首次安裝或舊版請依更新工具完成載入；已連接新版會自動重新載入。'),1500);
})();
