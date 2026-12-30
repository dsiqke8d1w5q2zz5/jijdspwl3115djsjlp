importScripts('areas.js','match-engine.js','storage.js','read591.js');
const CRM='https://dsiqke8d1w5q2zz5.github.io/jijdspwl3115djsjlp/01-crm/';
const FIELDS=['areaCity','areaOther','areaCities','areaDists','areaDisplay','roomTypes','budgetMin','budgetMax','budget','want','noWant','matchCriteria'];
let working=false,starting=false,continuing=false;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
// Local aggregate timings only: no listing URLs, names, addresses or input values.
const searchMetrics={since:new Date().toISOString(),stages:{},tabsCreated:0,tabsReused:0,detailsReused:0,detailsRequested:0,detailsDeferred:0,listAPIPages:0,listAPIFallback:0,sharedPageHits:0};let metricFlushAt=0,metricFlight;
let metricBase;
async function flushSearchMetrics(force=false){
 if(metricFlight){await metricFlight;if(!force)return;}
 if(!force&&Date.now()-metricFlushAt<30000)return;metricFlushAt=Date.now();
 metricFlight=Promise.resolve().then(async()=>{
  if(!metricBase)metricBase=(await BuyerStorage.get('searchPerformance')).searchPerformance||{};
  const count=n=>Number.isFinite(n)&&n>=0?n:0,stages={};
  for(const data of [metricBase.stages,searchMetrics.stages])for(const [key,v]of Object.entries(data||{})){
   if(!/^(navigation|read|details|page|save|report|encode|request|requestWait):(591|sinyi|yungching|local)$/.test(key))continue;
   const m=stages[key]||(stages[key]={count:0,totalMs:0,maxMs:0,failed:0});
   for(const k of ['count','totalMs','failed'])m[k]+=count(v[k]);m.maxMs=Math.max(m.maxMs,count(v.maxMs));
  }
  const snapshot={since:Number.isFinite(Date.parse(metricBase.since))?metricBase.since:searchMetrics.since,updatedAt:new Date().toISOString(),stages,tabsCreated:count(metricBase.tabsCreated)+searchMetrics.tabsCreated,tabsReused:count(metricBase.tabsReused)+searchMetrics.tabsReused};
  for(const key of ['detailsReused','detailsRequested','detailsDeferred','listAPIPages','listAPIFallback','sharedPageHits'])snapshot[key]=count(metricBase[key])+count(searchMetrics[key]);snapshot.detailMisses={};
  for(const [key,n] of Object.entries(detailMisses))snapshot.detailMisses[key]=count(metricBase.detailMisses?.[key])+n;
  await BuyerStorage.set({searchPerformance:snapshot});
 }).catch(()=>{}).finally(()=>metricFlight=null);return metricFlight;
}
function noteSearchMetric(stage,source,start,ok=true){const key=stage+':'+(['591','sinyi','yungching'].includes(source)?source:'local'),elapsed=Math.max(0,Date.now()-start),m=searchMetrics.stages[key]||(searchMetrics.stages[key]={count:0,totalMs:0,maxMs:0,failed:0});m.count++;m.totalMs+=elapsed;m.maxMs=Math.max(m.maxMs,elapsed);if(!ok)m.failed++;void flushSearchMetrics();}
async function timedSearch(stage,source,work){const at=Date.now();let ok=false;try{const value=await work();ok=true;return value;}finally{noteSearchMetric(stage,source,at,ok);}}
function timedSearchSync(stage,work){const at=Date.now();let ok=false;try{const value=work();ok=true;return value;}finally{noteSearchMetric(stage,'local',at,ok);}}
let searchTabs=null,lastCRMActivity=-Infinity;
const sourceSpeeds={};
function sourceLimit(source,job){if(source==='591'||!job?.twoPhase)return 1;if(Date.now()-lastCRMActivity<8000)return 1;return Math.max(1,Math.min(5,sourceSpeeds[source]?.limit||2));}
function searchConcurrency(){return Date.now()-lastCRMActivity<8000?1:11;}
function tuneSource(source,error,timing){if(source==='591')return;const state=sourceSpeeds[source]||(sourceSpeeds[source]={limit:2,successes:0});const elapsed=Number(timing?.pageMs)||0;if(error){state.limit=Math.max(1,Math.floor(state.limit/2));state.successes=0;state.coolUntil=Date.now()+30000;}else if(elapsed&&state.baseline&&state.limit>2&&elapsed>state.baseline*1.5+1000){state.limit=Math.max(2,state.limit-1);state.successes=0;state.coolUntil=Date.now()+60000;}else{if(elapsed&&state.limit<=2)state.baseline=state.baseline?state.baseline*.8+elapsed*.2:elapsed;if(++state.successes>=state.limit*2&&Date.now()>=(state.coolUntil||0)){state.limit=Math.min(5,state.limit+1);state.successes=0;}}}

// Keep the more specific scope queued until the larger scope proves coverage.
function waitingForCoverage(task,job){
 if(!task.first||task.autoRetry)return false;
 return job?.todo?.some(t=>t!==task&&t.covers?.includes(task.key)&&(!task.covers?.includes(t.key)||t.key<task.key));
}
function retryCheckpoint(task){
 const base={...task,retryPass:0,autoRetry:false,retryAfter:0};
 if(!task.restartScope)return base;
 return {...base,url:task.visited?.[0]||task.url,first:true,visited:[],lastIds:[],proof:null,
  restartScope:false,recheck:true,recheckPass:0};
}
function auditPage(task,data,proof){
 const page=Number(data.page),index=task.visited.length+1;
 if(page>0&&page!==index)return '頁碼不連續，預期第 '+index+' 頁，收到第 '+page+' 頁';
 if(!data.complete||data.next)return '';
 if(proof.total>index)return '原站共 '+proof.total+' 頁，只讀到第 '+index+' 頁';
 if(proof.changed)return '搜尋期間原站刊登總數變動，需重新核對';
 if(proof.reported!=null&&proof.reported!==proof.ids.length)return '原站 '+proof.reported+' 筆，實讀 '+proof.ids.length+' 筆不同刊登';
 return '';
}
function queuePageRetry(job,task,error){
 if((task.retryPass||Number(!!task.autoRetry))>=2||!job.twoPhase||/驗證|拒絕|禁止|限流|稍後再試|請求過多|冷卻|不屬於原站|captcha|denied|blocked|rate.limit|403|429|cancel|取消|暫停/i.test([error.code,error.status,error.message].join(' ')))return false;
 if(task.restartScope){
  if(task.recheckPass)return false;
  const row=performanceRow(job,task.source);
  if(row){row.retries=(row.retries||0)+1;row.auditRetries=(row.auditRetries||0)+1;}
  job.todo.push({...retryCheckpoint(task),autoRetry:true,recheckPass:1,retryAfter:Date.now()+8000});
  return true;
 }
 if(!/信義清單未能確認|未讀取到刊登資料|未讀到刊登|逾時|超時|網路|載入|連線|讀取失敗|無法讀取|翻頁回傳重複|找不到可確認|timeout|timed out|network|failed to fetch|ERR_CONNECTION|50[0234]/i.test(error.message))return false;
 if(requestRound===job.id)requestMemo.delete(pageRequestKey({...task,deferDetails:true}));
 const retryPass=(task.retryPass||Number(!!task.autoRetry))+1;
 job.todo.push({...task,autoRetry:true,retryPass,retryAfter:Date.now()+(retryPass===1?2000:8000)});
 const row=performanceRow(job,task.source);
 if(row)row.retries=(row.retries||0)+1;
 return true;
}
function selectableTask(task,active,job){
 if(task.autoRetry&&(task.retryAfter>Date.now()||active.some(a=>a.source===task.source)))return false;
 if(active.some(a=>a.source===task.source&&a.autoRetry))return false;
 return !waitingForCoverage(task,job)&& !active.some(a=>a.key===task.key||a.covers?.includes(task.key))&&active.filter(a=>a.source===task.source).length<sourceLimit(task.source,job);}
const detailLocks=new Map();
function sourceDetailWork(source,work){const run=(detailLocks.get(source)||Promise.resolve()).catch(()=>{}).then(work);detailLocks.set(source,run);return run.finally(()=>{if(detailLocks.get(source)===run)detailLocks.delete(source);});}
function ownedTabKey(id){return 'searchOwnedTab_'+id;}
async function rememberSearchTab(tab,source){await BuyerStorage.set({[ownedTabKey(tab.id)]:{id:tab.id,source}});}
let tabCreationQueue=Promise.resolve();
// A dedicated, inactive window. Its first tab remains selected so that
// ordinary work tabs are never the selected tab of the user's main window.
const searchHost='search-host.html';
async function isAnchor(tab){
 if(!tab)return false;
 const contexts=await chrome.runtime.getContexts({contextTypes:['TAB'],tabIds:[tab.id],documentUrls:[chrome.runtime.getURL(searchHost)]});
 return contexts.some(c=>c.windowId===tab.windowId&&c.frameId===0);
}
async function hostTab(){
 const owner=(await BuyerStorage.get('searchHost')).searchHost;
 if(!owner)return;
 const tab=await chrome.tabs.get(owner.id).catch(()=>null);
 if(tab?.windowId===owner.windowId&&await isAnchor(tab))return tab;
 await BuyerStorage.remove('searchHost');
}
async function createIsolatedTab(url){
 if(!chrome.windows?.create)return chrome.tabs.create({url,active:false});
 let anchor=await hostTab();
 const creating=!anchor;
 if(!anchor){
  const w=await chrome.windows.create({url:chrome.runtime.getURL(searchHost),type:'normal',state:'minimized',focused:false});
  anchor=w.tabs?.[0]||(await chrome.tabs.query({windowId:w.id}))[0];
  if(!anchor?.id)throw Error('無法建立獨立搜尋視窗');

  for(let i=0;i<50&&!await isAnchor(anchor);i++)await delay(60);
  if(!await isAnchor(anchor))throw Error('背景視窗尚未就緒');
  await BuyerStorage.set({searchHost:{id:anchor.id,windowId:w.id}});
 }
 const wid=anchor.windowId,wasMinimized=creating||(await chrome.windows.get(wid)).state==='minimized';
 const tab=await chrome.tabs.create({windowId:wid,url,active:false});
 // Windows may restore a minimized Chrome window after adding an inactive tab.
 if(wasMinimized){
  await delay(160);
  const current=await chrome.tabs.get(anchor.id).catch(()=>null);
  if(current?.active&&current.windowId===wid&&await isAnchor(current))
   await chrome.windows.update(wid,{state:'minimized'}).catch(()=>{});
 }
 return tab;
}
function retireHost(){
 if(!chrome.windows?.create)return Promise.resolve();
 const run=tabCreationQueue.catch(()=>{}).then(async()=>{
  const anchor=await hostTab();if(!anchor)return;
  const tabs=await chrome.tabs.query({windowId:anchor.windowId});
  const owned=await BuyerStorage.get(tabs.map(t=>ownedTabKey(t.id)));
  if(!tabs.some(t=>owned[ownedTabKey(t.id)])&&await isAnchor(anchor)){
   await chrome.tabs.remove(anchor.id).catch(()=>{});
   await BuyerStorage.remove('searchHost');
  }
 });
 tabCreationQueue=run;return run.catch(()=>{});
}
function tabCapacityError(){const error=Error('助手背景分頁已達上限或正在使用，已停止新增分頁；已取得結果保留，請切回 CRM 後重試未完成。');error.code='SEARCH_TAB_LIMIT';return error;}
function createSearchTab(url,source,control={}){const run=tabCreationQueue.catch(()=>{}).then(async()=>{const all=await BuyerStorage.get(null);if(control.expired||control.jobId&&all?.cancelledJob===control.jobId)throw Error('搜尋已停止，未新增分頁');let total=0,count=0;for(const [key,value]of Object.entries(all||{})){if(!key.startsWith('searchOwnedTab_')||!Number.isInteger(value?.id))continue;let tab;try{tab=await chrome.tabs.get(value.id);}catch(error){if(!/No tab|closed|gone|not found|Invalid tab/i.test(String(error.message)))throw tabCapacityError();}if(!tab){await BuyerStorage.remove(key);continue;}total++;if(value.source===source)count++;}if(total>=11||count>=(source==='591'?1:5))throw tabCapacityError();const tab=await createIsolatedTab(url);control.tabId=tab.id;try{await rememberSearchTab(tab,source);}catch(error){await chrome.tabs.remove(tab.id).catch(()=>{});throw error;}return tab;});tabCreationQueue=run;return run;}
async function clearOwnedSearchTabs(){const all=await BuyerStorage.get(null);for(const [key,value]of Object.entries(all||{}))if(key.startsWith('searchOwnedTab_')&&Number.isInteger(value?.id)&&await removeBackgroundTab(value.id))await BuyerStorage.remove(key);}
async function removeBackgroundTab(id){let tab;if(chrome.tabs.get){try{tab=await chrome.tabs.get(id);}catch(error){if(/No tab|closed|gone|not found|Invalid tab/i.test(String(error.message)))return true;return false;}}else tab={id,active:false};if(!tab)return true;
 if(chrome.windows?.create){
  const owner=(await BuyerStorage.get('searchHost')).searchHost;
  // A moved or manually selected tab belongs to the user now.
  if(tab.active||tab.windowId!==owner?.windowId||(!tab.url&&!tab.pendingUrl)){
   await BuyerStorage.remove(ownedTabKey(id));return false;
  }
 }
 if(tab.active)return false;if((tab.url||tab.pendingUrl)&&!['buy.yungching.com.tw','www.sinyi.com.tw','sale.591.com.tw','business.591.com.tw'].includes(new URL(tab.url||tab.pendingUrl).hostname)){await BuyerStorage.remove(ownedTabKey(id));return false;}try{await chrome.tabs.remove(id);return true;}catch{return false;}}
async function forgetSearchTab(entry){await BuyerStorage.remove(ownedTabKey(entry.id));const key='ownedTab_'+entry.source,saved=await BuyerStorage.get(key);if(saved[key]===entry.id)await BuyerStorage.remove(key);}

async function acquireSearchTab(url,source,control){
 if(!searchTabs){const tab=await createSearchTab(url,source,control);searchMetrics.tabsCreated++;await rememberSearchTab(tab,source);return tab;}
 let entry=searchTabs.find(e=>!e.busy&&e.source===source)||searchTabs.find(e=>!e.busy);
 if(entry){entry.busy=true;const current=await chrome.tabs.get(entry.id).catch(()=>null);if(current&&(current.active||(chrome.windows?.create&&current.windowId!==(await BuyerStorage.get('searchHost')).searchHost?.windowId))){searchTabs.splice(searchTabs.indexOf(entry),1);await forgetSearchTab(entry);return acquireSearchTab(url,source,control);}if(!current){searchTabs.splice(searchTabs.indexOf(entry),1);await forgetSearchTab(entry);entry=null;}else if(!current.url||!['buy.yungching.com.tw','www.sinyi.com.tw','sale.591.com.tw','business.591.com.tw'].includes(new URL(current.url).hostname)){entry.busy=false;throw tabCapacityError();}else if(control.reuseDocument&&current.url===url&&entry.source===source){entry.busy=true;control.poolEntry=entry;control.sameDocument=true;searchMetrics.tabsReused++;return {id:entry.id};}}
 if(entry){entry.busy=true;const prior=await chrome.scripting.executeScript({target:{tabId:entry.id},func:()=>true,args:[]}).catch(()=>[]);control.previousDocumentId=prior[0]?.documentId;await chrome.tabs.update(entry.id,{url,active:false});entry.source=source;searchMetrics.tabsReused++;}
 else{const tab=await createSearchTab(url,source,control);entry={id:tab.id,source,busy:true};searchTabs.push(entry);searchMetrics.tabsCreated++;}
 control.poolEntry=entry;control.navigationCount=(control.navigationCount||0)+1;await rememberSearchTab(entry,source);return {id:entry.id};
}
async function releaseSearchTab(tab,task,control,completed){if(!tab?.id)return;const entry=control.poolEntry;if(entry&&completed&&!control.expired&&searchTabs?.includes(entry)){entry.busy=false;return;}if(tab?.id&&await removeBackgroundTab(tab.id))await BuyerStorage.remove(ownedTabKey(tab.id));if(entry&&searchTabs?.includes(entry))searchTabs.splice(searchTabs.indexOf(entry),1);const key='ownedTab_'+task.source,owned=await BuyerStorage.get(key);if(owned[key]===tab?.id)await BuyerStorage.remove(key);}
async function trimIdleTabs(job,source){
 if(!searchTabs)return;
 let kept=false;
 for(const e of [...searchTabs]){
  if(e.busy)continue;
  const tab=await chrome.tabs.get(e.id).catch(()=>null);
  if(tab&&!tab.active&&(source?e.source===source&&!kept:job.todo?.some(t=>t.source===e.source))){kept=true;continue;}
  searchTabs.splice(searchTabs.indexOf(e),1);
  if(tab?.active||await removeBackgroundTab(e.id))await forgetSearchTab(e);
 }
}
async function closeSearchTabs(){const pool=searchTabs;searchTabs=null;for(const entry of pool||[])if(await removeBackgroundTab(entry.id))await forgetSearchTab(entry);}

function cleanDemands(ds){if(!Array.isArray(ds)||!ds.length)throw Error('請先填寫買方需求');return ds.map(raw=>{const d=BuyerMatchEngine.normalizeDemand(raw);return Object.fromEntries(FIELDS.filter(k=>d[k]!==undefined).map(k=>[k,d[k]]));});}
// Only verified native filters are sent; preferences remain local ranking criteria.
function tasksFor(ds){const tasks=new Map(),valid=v=>/^\d+(?:\.\d+)?$/.test(String(v??''))?String(v):'';
 for(const d of ds){const m=d.matchCriteria||{},required=label=>!m.optional?.includes(label),words=required('社區／路段')?[...new Set(String(m.keywords||'').split(/[,，、\n]/).map(x=>x.trim()).filter(Boolean))]:[];
 const lo=valid(d.budgetMin),hi=valid(d.budgetMax),amin=required('建坪')&&m.areaBasis!=='main'?valid(m.areaMin):'',amax=required('建坪')&&m.areaBasis!=='main'?valid(m.areaMax):'',fmin=required('樓層')?valid(m.floorMin):'',fmax=required('樓層')?valid(m.floorMax):'',age=required('屋齡')?valid(m.ageMax):'';
 const areas=CRM_AREAS.filter(a=>(!d.areaCities?.length||d.areaCities.includes(a.city))&&(!d.areaDists?.length||d.areaDists.includes(a.district)));
 for(const a of areas)for(const word of words.length?words:['']){const yc=[encodeURIComponent(a.city+'-'+a.district)+'_c'],sy=[a.sinyi,a.zip+'-zip'],u=new URL('https://sale.591.com.tw/?shType=list&regionid='+a.region);
 if(lo||hi){yc.push(lo+'-'+hi+'_price');sy.push((lo||'min')+'-'+(hi||'up')+'-price');if(lo&&hi)u.searchParams.set('price',lo+'_'+hi);}
 if(amin||amax){yc.push(amin+'-'+amax+'_pin');sy.push((amin||'min')+'-'+(amax||'up')+'-area');}
 if(fmin||fmax){yc.push(fmin+'-'+fmax+'_fr');sy.push((fmin||'min')+'-'+(fmax||'up')+'-floor');if(fmin&&fmax)u.searchParams.set('floor',fmin+'_'+fmax);}
 if(m.exclude?.includes('presale'))sy.push('resale');
 if(age){yc.push('-'+age+'_age');sy.push('0-'+age+'-year');}
 // Usage labels (shop/office/mixed use) may describe an apartment too. Check locally after retrieval.
 if(word){yc.push(encodeURIComponent(word)+'_kw');sy.push(encodeURIComponent(word)+'-keyword');u.searchParams.set('keywords',word);}
 const urls={yungching:'https://buy.yungching.com.tw/list/'+yc.join('/'),sinyi:'https://www.sinyi.com.tw/buy/list/'+sy.join('/')+'/default-desc/1','591':u.href};
 const purpose=m.searchPurpose||'',commercialKinds=({住宅:[],店面:[5],辦公:[6],廠房:[7],倉庫:[7],住商混合:[5,6,7,12]})[purpose]||[5,6,7,12];if(['店面','辦公','廠房','倉庫'].includes(purpose))delete urls['591'];const entries=Object.entries(urls);for(const kind of commercialKinds){const commercial=new URL('https://business.591.com.tw/list');commercial.searchParams.set('type','2');commercial.searchParams.set('region',a.region);commercial.searchParams.set('kind',kind);if(lo||hi)commercial.searchParams.set('sale_price',lo+'$_'+hi+'$');if(word)commercial.searchParams.set('keywords',word);entries.push(['591',commercial.href]);}for(const [source,url]of entries){const key=source+':'+a.city+':'+a.district+':'+url;tasks.set(key,{key,source,url,city:a.city,district:a.district,keyword:word,bounds:{price:source==='591'&&new URL(url).hostname!=='business.591.com.tw'&&!(lo&&hi)?['','']:[lo,hi],area:source==='591'?['','']:[amin,amax],floor:source==='591'&&(new URL(url).hostname==='business.591.com.tw'||!(fmin&&fmax))?['','']:[fmin,fmax],age:source==='591'?'':age,presale:source==='sinyi'&&!!m.exclude?.includes('presale')},demands:[...(tasks.get(key)?.demands||[]),d],first:true,visited:[],lastIds:[]});}}
 }return [...tasks.values()];}
// Preserve both original scopes. A union can discharge them only with a complete count proof.
function combinePriceScopes(tasks){
 const buckets=new Map();
 for(const t of tasks){
  const [low,high]=t.bounds?.price||[];
  if(!t.first||!(+low>0&&+high>+low))continue;
  const url=new URL(t.url);
  let token;
  if(t.source==='sinyi')token='/'+low+'-'+high+'-price/';
  else if(t.source==='yungching')token='/'+low+'-'+high+'_price';
  else if(url.hostname==='sale.591.com.tw'&&url.searchParams.get('price')===low+'_'+high)token='price='+low+'_'+high;
  if(!token||!t.url.includes(token))continue;
  const group=JSON.stringify([t.source,t.city,t.district,t.keyword,t.url.replace(token,'{budget}')]);
  if(!buckets.has(group))buckets.set(group,[]);
  buckets.get(group).push({t,token,low:+low,high:+high});
 }
 for(const bucket of buckets.values()){
  let leader;
  for(const entry of bucket.sort((a,b)=>a.low-b.low||b.high-a.high)){
   if(!leader||entry.low>=leader.high){leader=entry;continue;}
   if(entry.high<=leader.high)continue;
   const t=leader.t;
   if(!t.originalPriceScope)t.originalPriceScope={url:t.url,bounds:t.bounds,demands:t.demands};
   const token=leader.token.replace(String(t.bounds.price[0])+(t.source==='591'?'_':'-')+t.bounds.price[1],t.bounds.price[0]+(t.source==='591'?'_':'-')+entry.t.bounds.price[1]);
   t.url=t.url.replace(leader.token,token);
   t.bounds={...t.bounds,price:[t.bounds.price[0],entry.t.bounds.price[1]]};
   leader.token=token;leader.high=entry.high;
  }
 }
 return tasks;
}
function originalScope(t){
 const {originalPriceScope,...rest}=t;
 return {...rest,...originalPriceScope,covers:[],visited:[],lastIds:[],first:true,autoRetry:false,retryPass:0,retryAfter:0,proof:undefined};
}
function prioritizeDetails(pending,demands){
 if(!pending.length)return [];
 const distinct=[...new Map((demands||[]).map(d=>[JSON.stringify(d),d])).values()];
 const scores=new Map(),selected=[];
 for(const p of pending){
  let missing=Infinity;
  for(const d of distinct){
   const r=BuyerMatchEngine.evaluate(d,p);
   if(r.status!=='excluded')missing=Math.min(missing,(r.pending||[]).length);
   if(!missing)break;
  }
  if(missing===Infinity){delete p.detailStatus;delete p.detailError;continue;}
  const down=Number(p.price)>0&&Number(p.previousPrice)>Number(p.price);
  scores.set(p.id,[down?0:p.discovery==='new'?1:2,missing]);
  selected.push(p);
 }
 return selected.sort((a,b)=>scores.get(a.id)[0]-scores.get(b.id)[0]||scores.get(a.id)[1]-scores.get(b.id)[1]);
}
function offlineNow(){return globalThis.navigator?.onLine===false;}
async function holdOffline(job){
 if(!offlineNow())return false;
 if(!job.offlineSince){job.offlineSince=Date.now();job.active=[];await saveSearch({job});}
 await resumeAlarm();return true;
}
async function compareDailyRun(job,values){
 if(!job.scheduled||job.status!=='completed'||!job.performance||job.detailRetryFinishedAt||job.initialStartedAt)return;
 const p=job.performance,day=job.dailyDay;
 const wallMs=Date.parse(job.finishedAt)-Date.parse(job.startedAt);
 if(!day||!Number.isFinite(wallMs)||wallMs<0)return;
 const detailChecks=Object.values(p.sources||{}).reduce((n,x)=>n+(x.detailChecks||0),0);
 const {dailyBenchmarks=[]}=await BuyerStorage.get('dailyBenchmarks');
 const previous=new Date(Date.parse(day+'T00:00:00Z')-86400000).toISOString().slice(0,10);
 const prior=dailyBenchmarks.find(x=>x.day===previous);
 if(prior)p.comparison={day:previous,same:prior.workload===p.workload&&prior.scopeCount===p.scopeCount,wallDelta:wallMs-prior.wallMs,detailDelta:detailChecks-prior.detailChecks};
 values.dailyBenchmarks=[{day,wallMs,detailChecks,workload:p.workload,scopeCount:p.scopeCount},...dailyBenchmarks.filter(x=>x.day!==day)].slice(0,8);
}
function planSharedScopes(list){for(const task of list){const covered=list.filter(other=>other.key!==task.key&&scopeContains(task,other));task.covers=covered.map(t=>t.key);task.demands=[...new Map([task,...covered].flatMap(t=>t.demands).map(d=>[JSON.stringify(d),d])).values()];}return list.sort((a,b)=>b.covers.length-a.covers.length);}
// Containment only proposes sharing. Narrow searches are skipped only after count-proven full retrieval.
function scopeContains(a,b){if(!a.bounds||!b.bounds||a.source!==b.source||a.city!==b.city||a.district!==b.district||a.keyword!==b.keyword)return false;const x=new URL(a.url),y=new URL(b.url);if(x.hostname!==y.hostname||x.searchParams.get('kind')!==y.searchParams.get('kind'))return false;for(const key of ['price','area','floor']){const [al,ah]=a.bounds[key],[bl,bh]=b.bounds[key];if((al===''?-Infinity:Number(al))>(bl===''?-Infinity:Number(bl))||(ah===''?Infinity:Number(ah))<(bh===''?Infinity:Number(bh)))return false;}return (!a.bounds.age||!!b.bounds.age&&Number(a.bounds.age)>=Number(b.bounds.age))&&(!a.bounds.presale||b.bounds.presale);}
function advanceScopeProof(task,data){const prior=task.proof,expected=Number.isInteger(data.resultCount)&&data.resultCount>=0?data.resultCount:null;return {reported:expected??prior?.reported??null,changed:!!prior?.changed||(expected!==null&&prior?.reported!=null&&expected!==prior.reported),total:Math.max(prior?.total||0,Number(data.total)||0),expected,stable:expected!==null&&(!prior||prior.stable&&prior.expected===expected),ids:[...new Set([...(prior?.ids||[]),...data.rows.map(p=>p.id)])]};}
function provenScopeComplete(proof,data){return data.complete&&!data.next&&proof?.stable&&proof.expected===proof.ids.length;}
function recentScope(task,jobs,now){return jobs.filter(j=>['completed','partial'].includes(j?.status)&&!j.error&&j.feed&&j.scopeStates?.[task.key]==='completed'&&j.sources?.[task.source]?.status==='ok'&&!j.feed.listings.some(p=>p.source===task.source&&p.detailStatus==='failed')).sort((a,b)=>Date.parse(b.finishedAt)-Date.parse(a.finishedAt)).find(j=>{const age=now-Date.parse(j.scopeFreshAt?.[task.key]||j.finishedAt);return Number.isFinite(age)&&age>=0&&age<2*3600000;});}
function filterTaskRows(rows,task){const norm=v=>String(v||'').normalize('NFKC').trim().replaceAll('臺','台');return rows.filter(p=>!BuyerMatchEngine.isParkingOnly(p)&&(!p.city||norm(p.city)===norm(task.city))&&(!p.district||norm(p.district)===norm(task.district)));}
async function waitReadable(tabId,requireComplete=false,previousDocumentId){
 for(let i=0;i<140;i++){
  const tab=await chrome.tabs.get(tabId);if(tab.status==='complete'&&!previousDocumentId)return;
  try{
   // A slow image/advertisement must not block an already parsed search document.
   // Match the current tab URL so a previous page/about:blank cannot pass readiness.
   const result=await chrome.scripting.executeScript({target:{tabId},func:expected=>document.readyState!=='loading'&&!!document.body&&/^https?:$/.test(location.protocol)&&(!expected||location.href===expected),args:[tab.url||'']});
   if(result[0]?.result===true&&(!previousDocumentId||result[0].documentId!==previousDocumentId))return;
  }catch{}
  await delay(250);
 }
 throw Error('網頁主要內容載入逾時，未視為完成');
}

let list591Round='',list591Fallback=new Set(),list591Queue=Promise.resolve(),list591NextAt=0;
function list591Scope(task,section){const url=new URL(CRM591List.request(task,section)?.url||task.url);url.searchParams.delete('firstRow');url.searchParams.delete('page');url.searchParams.sort();return JSON.stringify([task.city,task.district,url.href]);}
async function try591List(task,control,section){if(!task.deferDetails||typeof CRM591List==='undefined')return null;if(list591Round!==task.roundId){list591Round=task.roundId;list591Fallback=new Set();}const scope=list591Scope(task,section),request=CRM591List.request(task,section);if(!request||list591Fallback.has(scope))return null;const work=list591Queue.catch(()=>{}).then(async()=>{await delay(Math.max(0,list591NextAt-Date.now()));if(control.expired||(await BuyerStorage.get('cancelledJob')).cancelledJob===task.roundId)throw Error('搜尋已停止');const at=Date.now();control.listAPIAttempts=(control.listAPIAttempts||0)+1;list591NextAt=at+700;const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);try{const response=await fetch(request.url,{credentials:'include',cache:'no-store',headers:{device:'pc'},signal:controller.signal});if(response.status===429){const seconds=Number(response.headers.get('Retry-After'));await saveSearch({detail591Rate:{nextAt:Date.now()+60000,until:Date.now()+Math.max(60000,Number.isFinite(seconds)?seconds*1000:0)}});throw Error('591 暫時限流，請等待冷卻後重試');}if(!response.ok)throw Error('591清單 HTTP '+response.status);const text=await response.text();if(text.length>8*1024*1024)throw Error('591清單回應過大');const data=CRM591List.parse(JSON.parse(text),task,request);if(control.expired)throw Error('搜尋已停止');searchMetrics.listAPIPages++;return {...data,searchTiming:{pageMs:Date.now()-at,navigationMs:0,detailsMs:0}};}finally{clearTimeout(timer);noteSearchMetric('read','591',at);}});list591Queue=work;try{return await work;}catch(error){if(control.expired||/搜尋已停止|限流|冷卻/.test(error.message))throw error;list591Fallback.add(scope);control.listAPIFallback=(control.listAPIFallback||0)+1;searchMetrics.listAPIFallback++;return null;}}
async function pageRows(task,control={}){control.jobId=task.roundId;let tab,completed=false;const pageAt=Date.now();try{if(task.source==='591')await check591Cooldown();const regionURL=new URL(task.url),cacheKey=regionURL.hostname+'|'+(regionURL.searchParams.get('regionid')||regionURL.searchParams.get('region'))+'|'+task.district,cache=(await BuyerStorage.get('sectionCache')).sectionCache||{};const cached=task.source==='591'&&task.first&&cache[cacheKey];if(cached)regionURL.searchParams.set('section',cached);let fastAttempted=false;if(task.source==='591'&&regionURL.hostname==='sale.591.com.tw'&&regionURL.searchParams.get('section')){fastAttempted=true;const fast=await try591List({...task,url:regionURL.href},control,regionURL.searchParams.get('section'));if(fast){completed=true;return fast;}}const navigationAt=Date.now();tab=await acquireSearchTab(regionURL.href,task.source,control);control.tabId=tab.id;if(!control.poolEntry)control.navigationCount=(control.navigationCount||0)+1;if(control.expired)throw Error("搜尋逾時");await rememberSearchTab(tab,task.source);await waitReadable(tab.id,task.source==='591',control.previousDocumentId);control.navigationMs=Date.now()-navigationAt;noteSearchMetric('navigation',task.source,navigationAt);if(task.source==='591'&&task.first){let chosen=false;for(let i=0;i<12;i++){const r=await chrome.scripting.executeScript({target:{tabId:tab.id},func:district=>{const button=[...document.querySelectorAll('button.section,label.t5-checkbox')].find(e=>(e.querySelector('.t5-checkbox__text')?.textContent||e.textContent).trim()===district);if(!button)return false;const groups=[...document.querySelectorAll('button.section')];const candidates=groups.length?groups:[...document.querySelectorAll('label.t5-checkbox')];const extra=candidates.find(e=>e!==button&&e.querySelector('input')?.checked);if(extra){extra.click();return false;}const checkbox=button.querySelector('input');if(!checkbox?.checked){button.click();return false;}return new URL(location.href).searchParams.has('section');},args:[task.district]});if(r[0]?.result){chosen=true;break;}await delay(1500);}if(!chosen)throw Error('591 行政區篩選未確認，沒有改抓整個縣市');const selected=await chrome.tabs.get(tab.id);if(!new URL(selected.url).searchParams.has('section'))throw Error('591 區域網址未確認');const section=new URL(selected.url).searchParams.get('section');await saveSearch({sectionCache:{...cache,[cacheKey]:section}});if(!cached||cached!==section){
 // The validated list transport does not require a second navigation.
 if(task.deferDetails&&!fastAttempted&&new URL(selected.url).hostname==='sale.591.com.tw'){
  fastAttempted=true;
  const direct=await try591List({...task,url:selected.url},control,section);
  if(direct){completed=true;return direct;}
 }
 await chrome.tabs.update(tab.id,{url:selected.url});control.navigationCount=(control.navigationCount||0)+1;await waitReadable(tab.id,task.source==='591');}}
 if(task.source==='591'&&!fastAttempted&&new URL((await chrome.tabs.get(tab.id)).url).hostname==='sale.591.com.tw'){const selected=await chrome.tabs.get(tab.id);const fast=await try591List({...task,url:selected.url},control,new URL(selected.url).searchParams.get('section'));if(fast){completed=true;return fast;}}
 await chrome.scripting.executeScript({target:{tabId:tab.id},files:task.source==='591'?['acorn.js','read591.js','read.js','pagination.js']:['read.js','pagination.js']});let lastRead;for(let i=0;i<12;i++){const readAt=Date.now();const result=await chrome.scripting.executeScript({target:{tabId:tab.id},func:(source,city)=>globalThis.crmReadPage(source,city),args:[task.source,task.city]});const data=result[0]?.result;noteSearchMetric('read',task.source,readAt);lastRead=data;if(data?.blocked)throw Error('原站拒絕讀取或要求驗證');if(task.source==='sinyi'&&i>=4&&data?.unconfirmed)throw Error('信義清單未能確認刊登或零筆結果，未視為完成');if(data&&(data.rows?.length||data.complete)&&(data.page||data.complete)){if(task.rawOnly){completed=true;return {...data,searchTiming:{pageMs:Date.now()-pageAt,navigationMs:control.navigationMs||0,detailsMs:0}};}const detailAt=Date.now();control.detailUntil=task.deferDetails?detailAt:detailAt+45000;const value=await timedSearch('details',task.source,()=>sourceDetailWork(task.source,()=>task.source==='591'?enrich591(tab.id,data,task,control):['sinyi','yungching'].includes(task.source)?enrichSinyi(tab.id,data,task,control):data));value.searchTiming={pageMs:Date.now()-pageAt,navigationMs:control.navigationMs||0,detailsMs:Date.now()-detailAt};completed=true;return value;}await delay(1500);}throw Error(lastRead?.page&&!lastRead?.rows?.length?'頁面有分頁，但未讀取到刊登資料；未視為完成':lastRead?.rows?.length?'已讀到刊登，但無法確認下一頁或末頁；未視為完成':'未讀到刊登，也未確認原站零筆結果；未視為完成');}finally{noteSearchMetric('page',task.source,pageAt,completed);await releaseSearchTab(tab,task,control,completed);}}
// Stable list evidence: changed price/layout/address forces a fresh detail read.
function detailInputKey(p){return JSON.stringify([p.id,p.url,p.price,p.title,p.address,p.rooms,p.area,p.age,p.floor,p.bathrooms,p.type,p.buildingType,p.usage,p.sourceCategory,p.community,p.parking,p.totalFloors,p.floorText,p.description,p.listingUsage,p.mainArea,p.parkingType]);}
const detailMisses={absent:0,changed:0,expired:0,incomplete:0,policy:0};
function countDetailMiss(v,p){
 if(!v)detailMisses.absent++;
 else if(v.detailInputKey!==detailInputKey(p))detailMisses.changed++;
 else if(v.detailStatus!=='ok'||v.availability!=='available')detailMisses.incomplete++;
 else if(v.availabilityUntil!=null&&v.availabilityUntil<=Date.now())detailMisses.expired++;
 else detailMisses.policy++;
}
// Only reuse details for a listing independently found in the new list.
// Match only a freshly listed, structurally identical property. Never copy old ad content.
function eligible591(p,demands){
 // Fast reject only explicit required numeric bounds. Unknowns still go through the full matcher.
 return (demands||[]).some(d=>{
  const m=d.matchCriteria||{};
  for(const [key,lo,hi,label] of [['price',d.budgetMin,d.budgetMax,'總價'],['area',m.areaMin,m.areaMax,'建坪']]){
   if(m.optional?.includes(label)||key==='area'&&m.areaBasis==='main')continue;
   const value=Number(p[key]);
   if(value>0&&Number.isFinite(value)&&((Number(lo)>0&&value<Number(lo))||(Number(hi)>0&&value>Number(hi))))return false;
  }
  return BuyerMatchEngine.evaluate(d,p).status!=='excluded';
 });
}
function stableFieldsOnly(v,p){
 if(typeof p.address!=='string'||!p.address.trim()||!(p.area>0)||!(p.price>0)||!v.detailInputKey)return false;
 try{
  const old=JSON.parse(v.detailInputKey);
  if(!Array.isArray(old))return false;
  const {2:price,3:title,18:description}=old; // Only ignore ad copy and price, never location, use or floor.
  return detailInputKey({...p,price,title,description})===v.detailInputKey;
 }catch{return false;}
}
function recentVerifiedDetail(v,p,task){
 if(!task.scheduled&&!task.reuseDetails)return false;
 if(v.detailStatus!=='ok'||v.availability!=='available'||(v.detailInputKey!==detailInputKey(p)&&!stableFieldsOnly(v,p))||!v.usage||!v.buildingType)return false;
 const now=Date.now(),age=now-v.detailCachedAt;
 // Longer reuse requires a fresh canonical sale record and an unexpired detail verification.
 const confirmed591=p.source==='591'&&p.sourceIdentityEvidence==='591原站清單category1 houseid'&&
  /^591:\d+$/.test(p.id)&&p.url==='https://sale.591.com.tw/home/house/detail/2/'+p.id.slice(4)+'.html'&&
  p.floor!=null&&p.rooms!=null&&p.availability!=='unavailable'&&stableFieldsOnly(v,p);
 if(!Number.isFinite(v.detailCachedAt)||age<0||age>=(p.source==='sinyi'&&p.listActive===true&&stableFieldsOnly(v,p)?7*86400000:confirmed591?72*3600000:36*3600000))return false;
 if(p.source==='591')return v.detailVersion===2&&Number.isFinite(v.availabilityUntil)&&v.availabilityUntil>now;
 return p.source==='sinyi'&&p.listActive===true;
}
function reusableDetail(v,p,task,sameRound){if(!v)return false;if(p.source==='591'&&v.availabilityUntil!=null&&!(v.availabilityUntil>Date.now()))return false;if(sameRound&&v.detailStatus!=='pending'&&v.detailRoundId===task.roundId&&v.detailInputKey===detailInputKey(p))return true;if(p.source==='591'||p.source==='sinyi')return recentVerifiedDetail(v,p,task);return task.reuseDetails===true&&v.detailStatus==='ok'&&v.availability==='available'&&v.detailInputKey===detailInputKey(p)&&Number.isFinite(v.detailCachedAt)&&Date.now()>=v.detailCachedAt&&Date.now()-v.detailCachedAt<48*3600000;}
function detailPayload(v){if(!v)return {};const {detailInputKey,detailCachedAt,detailRoundId,at,detailVersion,...fields}=v;return fields;}
function mergeDetail(p,v,task){
 if(v&&v.detailRoundId!==task.roundId&&['591','sinyi'].includes(p.source)&&
   (v.detailInputKey!==detailInputKey(p)||Date.now()-v.detailCachedAt>=36*3600000)){
  const stable={};
  for(const k of ['usage','usageEvidence','buildingType','elevator','mainArea','mainAreaEvidence','landArea','bathrooms','halls','parkingType','detailCheckedAt'])if(v[k]!=null)stable[k]=v[k];
  const merged={...stable,...p,usage:v.usage,usageEvidence:v.usageEvidence,buildingType:v.buildingType,availability:'available',detailStatus:'ok',detailCheckedAt:v.detailCheckedAt};
  if(p.source==='591')merged.availabilityUntil=v.availabilityUntil;
  return merged;
 }
 const fields=detailPayload(v);if(v?.detailRoundId!==task.roundId)for(const key of ['price','title','address','rooms','area','age','floor','bathrooms','type','buildingType','parking','totalFloors','floorText','community','description'])if(p[key]!=null&&p[key]!=='')delete fields[key];return {...p,...fields};}
function deferredDetail(p,task){searchMetrics.detailsDeferred++;return {detailRoundId:task.roundId,detailCachedAt:Date.now(),detailInputKey:detailInputKey(p),availability:'unknown',detailStatus:task.deferDetails?'pending':'failed',detailError:task.deferDetails?'':'本頁補讀已達時間上限，已保留刊登；可重試未完成物件'};}
function trimDetails(cache){return Object.fromEntries(Object.entries(cache).sort((a,b)=>(b[1].detailCachedAt||b[1].at||0)-(a[1].detailCachedAt||a[1].at||0)).slice(0,5000));}
// One automatic attempt per listing; explicit retry remains available.
let deferredCacheRound='',deferredCacheReads=new Map();
function readPageDetailCache(keys,task){if(!task.deferDetails)return BuyerStorage.get(keys);if(deferredCacheRound!==task.roundId){deferredCacheRound=task.roundId;deferredCacheReads=new Map();}const key=keys.join('|');if(!deferredCacheReads.has(key))deferredCacheReads.set(key,BuyerStorage.get(keys).catch(e=>{deferredCacheReads.delete(key);throw e;}));return deferredCacheReads.get(key);}
function deferredPageRows(data,rows,wanted,cache,task){const relevant=new Set(rows.map(p=>p.id)),pending=new Set(wanted.map(p=>p.id));data.rows=data.rows.map(p=>!relevant.has(p.id)?p:pending.has(p.id)?{...p,...detailPayload(deferredDetail(p,task)),pendingListKey:detailInputKey(p)}:mergeDetail(p,cache[p.id],task));return data;}
function needsSinyiDetail(p,task){
 if(p.source!=='sinyi'||!p.listActive||!p.type||(!task.scheduled&&!task.reuseDetails))return true;
 return (task.demands||[]).some(d=>{
  const status=BuyerMatchEngine.evaluate(d,p).status;
  return status!=='excluded'&&(status!=='matched'||!!d.matchCriteria?.searchPurpose);
 });
}
async function enrichSinyi(tabId,data,task,control={}){
 const roundKey='detailRound_'+task.source,cacheKey='searchDetails_'+task.source,saved=await readPageDetailCache([roundKey,cacheKey],task),cache=saved[cacheKey]||{},sameRound=saved[roundKey]===task.roundId;
 const rows=filterTaskRows(data.rows||[],task).filter(p=>needsSinyiDetail(p,task)&&((/^sinyi:[A-Za-z0-9]+$/.test(p.id||'')&&p.url==='https://www.sinyi.com.tw/buy/house/'+p.id.slice(6))||(/^yungching:\d+$/.test(p.id||'')&&p.url==='https://buy.yungching.com.tw/house/'+p.id.slice(10)))&&(task.demands||[]).some(d=>BuyerMatchEngine.evaluate(d,p).status!=='excluded'));
 const wanted=[...new Map(rows.map(p=>[p.id,p])).values()].filter(p=>{if(reusableDetail(cache[p.id],p,task,sameRound)){searchMetrics.detailsReused++;return false;}countDetailMiss(cache[p.id],p);return true;});
 if(task.deferDetails)return deferredPageRows(data,rows,wanted,cache,task);
 for(let offset=0;offset<wanted.length;offset+=3){
 if(control.expired)throw Error('搜尋已中止');
 if(Date.now()>=(control.detailUntil||Infinity)){for(const p of wanted.slice(offset))cache[p.id]=deferredDetail(p,task);await saveSearch({[roundKey]:task.roundId,[cacheKey]:trimDetails(cache)});break;}
 const batch=wanted.slice(offset,offset+3);searchMetrics.detailsRequested+=batch.length;
 // Reserve before network work. An interrupted worker must not create an unlimited retry loop.
 for(const p of batch)cache[p.id]={availability:'unknown',detailStatus:'failed',detailAttemptedAt:new Date().toISOString(),detailError:'補讀中斷，請在下一次手動搜尋重試',detailAttempts:1,detailRoundId:task.roundId,detailCachedAt:Date.now(),detailInputKey:detailInputKey(p)};
 if(batch.length){
 await saveSearch({[roundKey]:task.roundId,[cacheKey]:trimDetails(cache)});
 try{const result=await chrome.scripting.executeScript({target:{tabId},func:async rows=>{
 const out={};let i=0;await Promise.all([0,1].map(async()=>{while(i<rows.length){const row=rows[i++];
 for(let attempt=1;attempt<=1;attempt++){const at=new Date().toISOString();try{
 const r=await fetch(row.url,{signal:AbortSignal.timeout(6000)});let value;
 if([404,410].includes(r.status))value={availability:'unavailable',availabilityReason:'原物件頁已失效（HTTP '+r.status+'）'};
 else {if(!r.ok)throw Error('HTTP '+r.status);const doc=new DOMParser().parseFromString(await r.text(),'text/html');value=row.id.startsWith('yungching:')?globalThis.crmReadYCDetail(doc):globalThis.crmReadSinyiDetail(doc,row.id.slice(6));if(value.availability!=='unavailable'&&!value.usage&&!value.buildingType&&!value.mainArea)throw Error('詳細頁未取得可核對欄位');}
 out[row.id]={...value,detailStatus:'ok',detailAttemptedAt:at,detailCheckedAt:at,detailError:'',detailAttempts:attempt};break;
 }catch(e){out[row.id]={detailStatus:'failed',detailAttemptedAt:at,detailAttempts:attempt,detailError:e.name==='TimeoutError'||e.name==='AbortError'?'詳細頁讀取逾時':String(e.message||'詳細頁讀取失敗').slice(0,160)};}
 }
 }}));return out;},args:[batch.map(p=>({id:p.id,url:p.url}))]});for(const p of batch){const value=result[0]?.result?.[p.id];if(value)cache[p.id]={availability:'unknown',...value,detailRoundId:task.roundId,detailInputKey:detailInputKey(p),detailCachedAt:Date.now()};}
 }catch(e){for(const p of batch)cache[p.id].detailError='補讀程序未完成：'+String(e.message||e).slice(0,120);}
 await saveSearch({[roundKey]:task.roundId,[cacheKey]:trimDetails(cache)});
 if(control.expired)throw Error('搜尋已中止');
 await control.progress?.();
 }
 }
 data.rows=data.rows.map(p=>(rows.some(q=>q.id===p.id)?mergeDetail(p,cache[p.id],task):p));return data;
}
// Only the currently verified IDs in an assistant-owned tab may use this transport.
const parserPath='detail-parser.html';
let parserGate=Promise.resolve(),parserUsers=0,parserTimer;
function parserOperation(fn){
 const next=parserGate.catch(()=>{}).then(fn);
 parserGate=next;return next;
}
async function parserOpen(){
 const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[chrome.runtime.getURL(parserPath)]});
 return contexts.length>0;
}
async function openParser(){
 if(!chrome.offscreen?.createDocument||!chrome.runtime.getContexts)return false;
 return parserOperation(async()=>{
  if(!await parserOpen())await chrome.offscreen.createDocument({url:parserPath,reasons:['DOM_PARSER'],justification:'在背景檢查原刊登狀態，不在使用者視窗開啟房仲網站'});
  clearTimeout(parserTimer);parserUsers++;return true;
 }).catch(()=>false);
}
function releaseParser(){
 parserUsers=Math.max(0,parserUsers-1);
 if(parserUsers)return;
 clearTimeout(parserTimer);
 parserTimer=setTimeout(()=>parserOperation(async()=>{
  if(!parserUsers&&await parserOpen())await chrome.offscreen.closeDocument();
 }).catch(()=>{}),12000);
}
let verify591Queue=Promise.resolve();
const detail591Sessions=new Map();
async function detail591Request(message,sender){
 const parser=!sender.tab&&sender.url===chrome.runtime.getURL?.('detail-parser.html')&&!!sender.url;
 const sessionId=parser?'parser591':sender.tab?.id;
 const session=detail591Sessions.get(sessionId);
 if(!session||sender.id!==chrome.runtime.id||(!parser&&(sender.frameId!==0||!/^https:\/\/(sale|business)\.591\.com\.tw\//.test(sender.url||''))))throw Error('未授權的詳細資料請求');
 if(!session.urls.has(message.url))throw Error('詳細資料網址不在本次核對範圍');
 if(session.busy)throw Error('詳細資料請求尚未完成');
 session.busy=true;
 try{
  const rate=session.rate;if(rate.until>Date.now())return {error:'591 暫時限流，請等候冷卻後再重試',name:'RateLimitError',retryAt:rate.until};
  const waitAt=Date.now();await delay(Math.max(0,(rate.nextAt||0)-Date.now()));noteSearchMetric('requestWait','591',waitAt);
  if(detail591Sessions.get(sessionId)!==session||session.control?.expired||
     session.control?.jobId&&(await BuyerStorage.get('cancelledJob')).cancelledJob===session.control.jobId)throw Error('核對已停止');
  if(session.stats){
   const k=message.url.startsWith('https://bff-house.591.com.tw/')?'detailApiCalls':'detailHtmlCalls';
   const stats=session.stats;
   stats[k]=(stats[k]||0)+1;
   stats.detailWaitMs=(stats.detailWaitMs||0)+Date.now()-waitAt;
  }
  rate.nextAt=Date.now()+1500;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000);
  const at=Date.now();let ok=false;
  try{
   const response=await fetch(message.url,{cache:'no-store',credentials:'include',signal:controller.signal});
   if(response.status===429){const h=response.headers.get('Retry-After')||'',ms=/^\d+$/.test(h.trim())?Number(h)*1000:Date.parse(h)-Date.now();rate.until=Date.now()+Math.max(60000,Number.isFinite(ms)?ms:0);rate.nextAt=rate.until;return {error:'591 暫時限流，請等候冷卻後再重試',name:'RateLimitError',retryAt:rate.until};}
   const text=await response.text();if(text.length>8*1024*1024)throw Error('詳細資料回應過大');
   ok=response.ok;return {status:response.status,ok:response.ok,url:response.url,text};
  }catch(e){return {error:controller.signal.aborted?'原物件頁讀取逾時':String(e.message||e),name:controller.signal.aborted?'TimeoutError':'Error'};}
  finally{clearTimeout(timer);noteSearchMetric('request','591',at,ok);await saveSearch({detail591Rate:rate});}
 }finally{session.busy=false;}
}
function verify591Rows(tabId,rows,control={}){
 const run=verify591Queue.catch(()=>{}).then(async()=>{
  if(control.expired)throw Error("補讀已停止");
  const {detail591Rate={nextAt:0,until:0}}=await BuyerStorage.get('detail591Rate');
  const urls=new Set();for(const p of rows){if(!/^591:\d+$/.test(p.id)||p.url!=='https://sale.591.com.tw/home/house/detail/2/'+p.id.slice(4)+'.html')throw Error('詳細資料網址不符');urls.add(p.url);urls.add('https://bff-house.591.com.tw/v1/web/sale/detail?id='+p.id.slice(4));}
  detail591Sessions.set(tabId,{urls,rate:detail591Rate,busy:false,stats:control.stats,control});
  try{
   const request=tabId==='parser591'
    ?chrome.runtime.sendMessage({type:'parse591',rows:rows.map(({id,url})=>({id,url}))}).then(result=>[{result}])
    :chrome.scripting.executeScript({target:{tabId},func:async(rows,rate)=>{globalThis.crm591Rate=rate;globalThis.crm591WorkerTransport=true;try{const checks=await globalThis.crmVerifyListings(rows.map(p=>({...p,source:'591'})));return {checks,rate:globalThis.crm591Rate};}finally{globalThis.crm591WorkerTransport=false;}},args:[rows,detail591Rate]});
   let timer;
   const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('591 補讀逾時'),{code:'DETAIL_TIMEOUT'})),85000);});
   const result=await Promise.race([request,timeout]).finally(()=>clearTimeout(timer));
   const value=result[0]?.result;if(!value?.checks)throw Error('原物件核對未回傳結果');return value.checks;
  }finally{const session=detail591Sessions.get(tabId);detail591Sessions.delete(tabId);await saveSearch({detail591Rate:session?.rate||detail591Rate});await flushSearchMetrics();}
 });verify591Queue=run;return run;
}
async function check591Cooldown(){const {detail591Rate}=await BuyerStorage.get('detail591Rate');if(detail591Rate?.until>Date.now())throw Error('591 暫時限流，請於 '+new Date(detail591Rate.until).toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei'})+' 後重試未完成範圍');}
async function enrich591(tabId,data,task,control={}){
 const savedDetails=await readPageDetailCache(['detailCache','detailCacheRound'],task),detailCache=savedDetails.detailCache||{},sameRound=!!task.roundId&&savedDetails.detailCacheRound===task.roundId,now=Date.now();const candidates=filterTaskRows(data.rows||[],task).filter(p=>/https:\/\/sale\.591\.com\.tw\/home\/house\/detail\/2\/\d+\.html$/.test(p.url||'')&&eligible591(p,task.demands));
 const wanted=[...new Map(candidates.map(p=>[p.id,p])).values()].filter(p=>{if(reusableDetail(detailCache[p.id],p,task,sameRound)){searchMetrics.detailsReused++;return false;}countDetailMiss(detailCache[p.id],p);return true;});
 // Save small batches so completed checks survive an interrupted page.
 if(task.deferDetails)return deferredPageRows(data,candidates,wanted,detailCache,task);
 for(let offset=0;offset<wanted.length;offset+=3){
  if(control.expired)throw Error('搜尋已中止');
  if(task.roundId&&control.progress){const {job}=await BuyerStorage.get('job');if(job?.id!==task.roundId||job.status!=='running')throw Error('搜尋已取消或已更換');}
  if(Date.now()>=(control.detailUntil||Infinity)){for(const p of wanted.slice(offset))detailCache[p.id]={...deferredDetail(p,task),detailVersion:2,at:now};await saveSearch({detailCache:trimDetails(detailCache),detailCacheRound:task.roundId||null});break;}
  const batch=wanted.slice(offset,offset+3);searchMetrics.detailsRequested+=batch.length;
  for(const p of batch)detailCache[p.id]={at:now,detailVersion:2,availability:'unknown',detailStatus:'failed',detailError:'補讀中斷，請重新搜尋',detailRoundId:task.roundId,detailCachedAt:Date.now(),detailInputKey:detailInputKey(p)};
  await saveSearch({detailCache,detailCacheRound:task.roundId||null});
  try{const checks=await verify591Rows(tabId,batch.map(p=>({id:p.id,url:p.url})));for(const value of checks)detailCache[value.id]={...value,detailRoundId:task.roundId,detailVersion:2,at:now,detailInputKey:detailInputKey(batch.find(p=>p.id===value.id)),detailCachedAt:Date.now()};}
  catch(e){for(const p of batch)detailCache[p.id]={...detailCache[p.id],detailAttemptedAt:new Date().toISOString(),detailError:'補讀程序未完成：'+String(e.message||e).slice(0,120)};}
  if(control.expired)throw Error('搜尋已中止');
  await saveSearch({detailCache:trimDetails(detailCache),detailCacheRound:task.roundId||null});
  await control.progress?.();
 }
 data.rows=data.rows.map(p=>{const v=detailCache[p.id];return candidates.some(q=>q.id===p.id)&&v&&v.detailVersion===2?mergeDetail(p,v,task):p;});return data;
}
// Reuse only identical successful requests within the same search job. Failures remain retryable.
let requestRound='',requestMemo=new Map();
function pageRequestKey(task){const url=new URL(task.url);url.hash='';for(const key of [...url.searchParams.keys()])if(/^utm_|^fbclid$|^gclid$/.test(key))url.searchParams.delete(key);if(task.source==='591'&&url.hostname==='sale.591.com.tw'){if(url.searchParams.getAll('page').length>1)return JSON.stringify([task.source,task.city,task.district,url.href,!!task.first,task.deferDetails?'raw':task.demands||[]]);if(url.searchParams.has('page')&&!url.searchParams.has('firstRow'))url.searchParams.set('firstRow',(Number(url.searchParams.get('page'))-1)*30);url.searchParams.delete('page');if(!url.searchParams.has('firstRow'))url.searchParams.set('firstRow','0');if(!url.searchParams.has('shType'))url.searchParams.set('shType','list');if(!url.searchParams.has('type'))url.searchParams.set('type','2');url.pathname='/';}url.searchParams.sort();return JSON.stringify([task.source,task.city,task.district,url.href,!!task.first,task.deferDetails?'raw':task.demands||[]]);}
async function readWithDeadline(task){if(!task.roundId)return readPageDeadline(task);if((task.autoRetry||task.recheck)&&requestRound===task.roundId)requestMemo.delete(pageRequestKey(task));if(requestRound!==task.roundId){requestRound=task.roundId;requestMemo=new Map();}const memo=requestMemo,key=pageRequestKey(task),shared=memo.has(key);if(!shared){const work=readPageDeadline({...task,rawOnly:task.deferDetails===true}).catch(error=>{memo.delete(key);throw error;});memo.set(key,work);if(memo.size>1000)memo.delete(memo.keys().next().value);}else searchMetrics.sharedPageHits++;let raw;try{raw=await memo.get(key);}catch(error){if(!shared)throw error;const copy=Error(error.message);copy.code=error.code;copy.requestStats={apiRequests:0,browserLoads:0,sharedPages:1,fallbacks:0,elapsedMs:0};throw copy;}const data=structuredClone(raw);if(shared)data.requestStats={apiRequests:0,browserLoads:0,sharedPages:1,fallbacks:0,elapsedMs:0};if(task.deferDetails){const control={detailUntil:Date.now()};return sourceDetailWork(task.source,()=>task.source==='591'?enrich591(undefined,data,task,control):enrichSinyi(undefined,data,task,control));}return data;}

async function readPageDeadline(task){
 const control={},started=Date.now();let timer,finished=false,rejectDeadline;const stats=()=>({apiRequests:control.listAPIAttempts||0,browserLoads:control.navigationCount||0,sharedPages:0,fallbacks:control.listAPIFallback||0,elapsedMs:Date.now()-started});
 const arm=()=>{clearTimeout(timer);timer=setTimeout(()=>{control.expired=true;if(control.tabId)void removeBackgroundTab(control.tabId);rejectDeadline(Error('連續 2 分鐘沒有處理進度，已停止此搜尋組合'));},120000);};
 control.progress=async()=>{
  if(finished||control.expired)return;
  arm();
  // Never overwrite the scheduler's full job while another source is completing.
  const saved=await BuyerStorage.get(['jobProgress','dailyProgress']),values={},at=new Date().toISOString();
  for(const key of ['jobProgress','dailyProgress'])if(saved[key]?.id===task.roundId&&saved[key].status==='running')values[key]={...saved[key],lastProgressAt:at};
  if(Object.keys(values).length)await BuyerStorage.set(values);
 };
 const deadline=new Promise((_,reject)=>{rejectDeadline=reject;arm();});
 try{const data=await Promise.race([pageRows(task,control),deadline]);data.requestStats=stats();return data;}catch(error){error.requestStats=stats();throw error;}finally{finished=true;clearTimeout(timer);}
}
// Coalesce concurrent manual checks across buyers without caching failures or extending validity.
const live591Checks=new Map();
async function sharedBuyerVerify(payload,control={}){
 const rows=payload?.rows;
 if(!Array.isArray(rows)||!rows.length||rows.length>3||!rows.every(p=>p?.source==='591'&&/^591:\d+$/.test(p.id)&&p.url==='https://sale.591.com.tw/home/house/detail/2/'+p.id.slice(4)+'.html'))return buyerVerify(payload,control);
 const unique=[...new Map(rows.map(p=>[p.id,p])).values()];
 const missing=unique.filter(p=>!live591Checks.has(p.id));
 if(missing.length){
  const batch=buyerVerify({rows:missing},control).finally(()=>{for(const p of missing)live591Checks.delete(p.id);});
  for(const p of missing)live591Checks.set(p.id,batch);
 }
 const batches=await Promise.all([...new Set(unique.map(p=>live591Checks.get(p.id)))]);
 const checked=new Map(batches.flatMap(x=>x.checks).map(p=>[p.id,p]));
 return {checks:unique.map(p=>checked.get(p.id)).filter(Boolean)};
}
async function buyerVerify(payload,control={}){const rows=payload?.rows;if(!Array.isArray(rows)||rows.length>3)throw Error('每次最多核對3筆');const checks=[];for(const source of ['591','yungching','sinyi']){if(control.expired)throw Error('補讀已停止');const group=rows.filter(p=>p.source===source&&((source==='591'&&/^591:\d+$/.test(p.id)&&p.url==='https://sale.591.com.tw/home/house/detail/2/'+p.id.slice(4)+'.html')||(source==='yungching'&&/^yungching:\d+$/.test(p.id)&&p.url==='https://buy.yungching.com.tw/house/'+p.id.slice(10))||(source==='sinyi'&&/^sinyi:[A-Za-z0-9]+$/.test(p.id)&&p.url==='https://www.sinyi.com.tw/buy/house/'+p.id.slice(6))));if(!group.length)continue;if(source==='591'){
 await check591Cooldown();
 if(await openParser()){
  try{checks.push(...await verify591Rows('parser591',group,control));continue;}
  finally{releaseParser();}
 }
}
let tab,completed=false;try{const url=source==='591'?'https://sale.591.com.tw/':source==='sinyi'?'https://www.sinyi.com.tw/buy/':'https://buy.yungching.com.tw/';tab=control.pooled?await acquireSearchTab(url,source,control):await createSearchTab(url,source,control);if(control.pooled||control.jobId)await rememberSearchTab(tab,source);control.tabId=tab.id;if(control.expired)throw Error('補讀已停止');await waitReadable(tab.id,false,control.previousDocumentId);if(control.expired)throw Error('補讀已停止');const ready=control.sameDocument&&await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>typeof globalThis.crmVerifyListings==='function'&&typeof globalThis.crmRead591API==='function'}).catch(()=>null);
 if(ready?.[0]?.result!==true)await chrome.scripting.executeScript({target:{tabId:tab.id},files:['read591.js','read.js']});
 if(source==='591')checks.push(...await verify591Rows(tab.id,group,control));else {const result=await chrome.scripting.executeScript({target:{tabId:tab.id},func:async rows=>{let i=0;const out=[];await Promise.all([0,1].map(async()=>{while(i<rows.length)out.push(...await globalThis.crmVerifyListings([rows[i++]]));}));return out;},args:[group]});checks.push(...(result[0]?.result||[]));}completed=true;}finally{if(control.pooled)await releaseSearchTab(tab,{source},control,completed);else if(tab?.id&&await removeBackgroundTab(tab.id))await BuyerStorage.remove(ownedTabKey(tab.id));if(!control.pooled)await retireHost();}}return {checks};}
async function serialChecks(rows,work){const values=[];for(const row of rows)values.push(await work(row));return values;}
async function inventoryVerify(payload){
 const rows=payload?.rows;if(!Array.isArray(rows)||rows.length>3)throw Error('每次最多核對3筆');
 return {checks:await serialChecks(rows,async p=>{
  const u=new URL(p.url);const valid=u.protocol==='https:'&&!u.username&&!u.password&&({yungching:u.hostname==='buy.yungching.com.tw'&&/^\/house\//.test(u.pathname),sinyi:u.hostname==='www.sinyi.com.tw'&&/^\/buy\/house\//.test(u.pathname),'591':((u.hostname==='sale.591.com.tw'&&/^\/home\/house\/detail\//.test(u.pathname))||(u.hostname==='business.591.com.tw'&&/^\/sale\/\d+$/.test(u.pathname)))}[p.source]);
  if(!valid)return {id:p.id,status:'unknown'};
  let tab;try{tab=await createSearchTab(u.href,p.source);await waitReadable(tab.id,true);const result=await chrome.scripting.executeScript({target:{tabId:tab.id},func:expected=>{
   if(location.href.split('?')[0]!==expected.split('?')[0])return 'unknown';
   const text=document.body?.innerText||'';if(/驗證碼|存取遭拒|Access Denied|captcha/i.test(text))return 'unknown';
   return /您查詢的物件不存在，可能已關閉或者被刪除|您所查詢的物件已下架|此物件已下架|此房屋已下架|此房源已下架|物件已停止銷售/.test(text)?'off':'unknown';
  },args:[u.href]});return {id:p.id,status:result[0]?.result||'unknown'};}catch{return {id:p.id,status:'unknown'};}finally{if(tab?.id&&await removeBackgroundTab(tab.id))await BuyerStorage.remove(ownedTabKey(tab.id));await retireHost();}
 })};
}

function scopeFinished(state){return state==='completed'||state==='updated';}
function dailyPlan(job){
 // Each scheduled run reads all available pages and refreshes matching details.
 job.scanMode='full';
 job.dailyPolicy='';
 if(job.kind==='auto')job.forceFresh=true;
}
async function retainFullCoverage(job,values){const entries=Object.entries(job.scopeStates||{}).filter(([,state])=>state==='completed');if(!entries.length)return;const saved=(await BuyerStorage.get('fullScanCoverage')).fullScanCoverage||{};for(const [key]of entries){const at=job.scopeFreshAt?.[key];if(at&&(!saved[key]||Date.parse(at)>Date.parse(saved[key])))saved[key]=at;}values.fullScanCoverage=Object.fromEntries(Object.entries(saved).sort((a,b)=>Date.parse(b[1])-Date.parse(a[1])).slice(0,4000));}
function runKey(job){let h=2166136261;for(const c of JSON.stringify((job.demands||[]).map(d=>JSON.stringify(d)).sort()))h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0).toString(16);}
function initRunPerformance(job){job.performance={version:chrome.runtime.getManifest?.()?.version||'test',workload:runKey(job),startedAt:job.startedAt,scopeCount:job.totalScopes,sources:{},channels:{}};}
function performanceRow(job,source){if(!job.performance)return null;return job.performance.sources[source]||(job.performance.sources[source]={combined:job.performance.combined?.[source]||0,startedAt:new Date().toISOString(),pages:0,apiRequests:0,browserLoads:0,sharedPages:0,fallbacks:0,listMs:0,failedPages:0,detailChecks:0,detailMs:0,failedDetails:0,deferredDetails:0});}
function pagePerformance(job,task,data,error){const row=performanceRow(job,task.source);if(!row)return;const stats=data?.requestStats||error?.requestStats||{},channel=task.source==='591'?(new URL(task.url).hostname==='business.591.com.tw'?'591-business':'591-sale'):task.source;const elapsed=Number(stats.elapsedMs)||0;
 if(elapsed>(row.slowestMs||0)){row.slowestMs=elapsed;row.slowestDistrict=task.district;row.slowestPage=(task.visited?.length||0)+1;}
 const detail=job.performance.channels[channel]||(job.performance.channels[channel]={pages:0,apiRequests:0,browserLoads:0,sharedPages:0,fallbacks:0,listMs:0,failedPages:0});for(const target of [row,detail]){target.pages+=error?0:1;target.failedPages+=error?1:0;for(const key of ['apiRequests','browserLoads','sharedPages','fallbacks'])target[key]+=(Number(stats[key])||0);target.listMs+=Math.max(0,Number(stats.elapsedMs)||0);}}
function sourceCanPublish(job,id){return !!job.sources[id]&&!job.sourceDelivery?.[id]&&!job.todo.some(t=>t.source===id)&&!(job.active||[]).some(t=>t.source===id);}
function sourceSnapshot(job){return {schema:1,searchScopes:Object.fromEntries((job.selection?.length?job.selection:job.buyerId?[{id:job.buyerId,demands:job.demands}]:[]).map(m=>[String(m.id),BuyerMatchEngine.searchScope(m.demands)])),inventoryIds:(job.selection||[]).filter(m=>String(m.id).startsWith('inventory:')).map(m=>m.id),scanId:job.scanId||job.id,includeExcluded:true,incremental:true,generatedAt:job.startedAt,sources:Object.values(job.sources).map(s=>({...s,status:job.sourceDelivery?.[s.id]?s.status:s.pages?'partial':'error'})),listings:Object.values(job.listings)};}
function publishSource(job,id){const source=job.sources[id],at=new Date().toISOString();source.detailFailures=Object.values(job.listings).filter(p=>p.source===id&&p.detailStatus==='failed'&&!BuyerMatchEngine.isParkingOnly(p)).length;source.status=source.failedPages||source.detailFailures||source.updatedScopes?'partial':'ok';if(source.updatedScopes)source.coverage='日常更新：'+source.updatedScopes+' 個範圍各最多3頁；未完整核對，不作缺少刊登判定。';source.fullCoverage=!source.failedPages&&!source.detailFailures&&!source.updatedScopes;source.checkedAt=at;job.sourceDelivery||={};job.sourceDelivery[id]={at,status:source.status};const perf=performanceRow(job,id);if(perf){perf.deliveredAt=at;perf.wallMs=Math.max(0,Date.parse(at)-Date.parse(perf.startedAt));}job.feed=sourceSnapshot(job);job.resultVersion=(job.resultVersion||0)+1;}
async function beginSourceDetails(job){if(!job.sourcePipelines)return false;for(const id of ['yungching','sinyi','591']){if(!sourceCanPublish(job,id))continue;const pending=Object.values(job.listings).filter(p=>p.source===id&&p.detailStatus==='pending'&&!BuyerMatchEngine.isParkingOnly(p)),selected=prioritizeDetails(pending,job.demands);if(selected.length){job.phase='details';job.detailRetry={initial:true,sourceOnly:id,pending:selected.map(p=>p.id),total:selected.length,done:0,startedAt:new Date().toISOString()};job.feed=sourceSnapshot(job);await saveSearch({job});return true;}publishSource(job,id);}return false;}
function detailProgress(job){
 const d=job.detailRetry;
 return d?{done:d.done,total:d.total,startedAt:d.startedAt,initial:!!d.initial,scoped:!!d.sourceOnly,
 source:d.sourceOnly||job.listings?.[d.pending?.[0]]?.source||job.active?.[0]?.source,
 deferred:d.deferred||0,recovering:!!d.recovering}:null;
}
function dailyProgressOf(job){return job?{id:job.id,offlineSince:job.offlineSince||null,resultVersion:job.resultVersion||0,sourceDelivery:job.sourceDelivery||{},scanMode:job.scanMode||'full',dailyPolicy:job.dailyPolicy||'',detailRetry:detailProgress(job),status:job.status,startedAt:job.initialStartedAt||job.startedAt,lastProgressAt:job.lastProgressAt,pages:job.pages||0,doneScopes:job.doneScopes||0,totalScopes:job.totalScopes||0,finishedAt:job.finishedAt||null,active:(job.active||[]).map(x=>({source:x.source,district:x.district})),day:job.dailyDay||localDate(job.startedAt)}:null;}
async function saveSearchImpl(values){if(values.job?.status==='completed')await compareDailyRun(values.job,values);
 if(values.job?.kind?.startsWith('batch-'))batchReports.delete(values.job.kind.slice(6));
if(['job','selection','inventorySelection','dailyPendingDay','dailyStartedDay','pauseRequest'].some(k=>Object.hasOwn(values,k)))values.statusRevision=crypto.randomUUID();if(values.job){values.jobProgress=summary(values.job,{jobId:values.job.id,pages:values.job.pages,status:values.job.status,resultVersion:values.job.resultVersion,skipUnchanged:true});delete values.jobProgress.feed;values.jobProgress.failures=(values.jobProgress.failures||[]).map(({source,district,keyword,reason})=>({source,district,keyword,reason}));}if(values.job?.kind==='auto')values.dailyProgress=dailyProgressOf(values.job);if(['last','manualFeeds','inventoryFeeds'].some(k=>Object.hasOwn(values,k)))values.resultRevision=crypto.randomUUID();if(values.job?.kind==='auto')values.dailyJob=values.job;if(values.job?.kind==='batch-buyers')values.batchBuyerJob=values.job;if(values.job?.kind==='batch-inventory')values.batchInventoryJob=values.job;if(values.job&&!['running','paused'].includes(values.job.status)){const job=values.job;await retainFullCoverage(job,values);const members=job.selection?.length?job.selection:job.buyerId?[{id:job.buyerId,demands:job.demands}]:[];if(members.length){const saved=await BuyerStorage.get('memberReports'),reports=saved.memberReports||{};for(const member of members){if(job.detailRetryFinishedAt&&Date.parse(reports[member.id]?.at)>Date.parse(job.startedAt))continue;reports[member.id]={id:job.id,at:job.startedAt,kind:job.kind,demands:member.demands,report:buildDailyReport({...job,selection:members},String(member.id))};}values.memberReports=reports;}}if(values.job?.performance&&!['running','paused'].includes(values.job.status)){const j=values.job,p=j.performance;const saved=await BuyerStorage.get('searchRunHistory');const record={id:j.id,kind:j.kind,status:j.status,scanMode:j.scanMode||'full',...p,finishedAt:j.finishedAt,wallMs:Math.max(0,Date.parse(j.finishedAt||new Date().toISOString())-Date.parse(p.startedAt))};values.searchRunHistory=[record,...(saved.searchRunHistory||[]).filter(x=>x.id!==j.id)].slice(0,10);}await BuyerStorage.set(values);
 if(values.job?.kind?.startsWith('batch-'))batchReports.delete(values.job.kind.slice(6));
}
async function resumeAlarm(){await chrome.alarms.create('buyer-continue',{delayInMinutes:0.5});}
async function saveSearch(values){return timedSearch('save','local',()=>saveSearchImpl(values));}
async function startSearch(ds,kind='manual',selection=[],buyerId='',dailyDay='',options={}){if(starting)throw Error('正在建立搜尋');starting=true;try{const prior=(await BuyerStorage.get('job')).job;if(['running','paused'].includes(prior?.status))throw Error('已有逐頁搜尋進行中，請等待完成或先取消');const demands=cleanDemands(ds);if(demands.some(d=>!d.areaCities?.length&&!d.areaDists?.length))throw Error('請先指定搜尋縣市或行政區，避免意外搜尋全台');let todo=tasksFor(demands);if(!todo.length)throw Error('請選擇有效的縣市與行政區');const now=new Date().toISOString(),job={id:crypto.randomUUID(),kind,selection,buyerId,dailyDay,demands,status:'running',startedAt:now,lastProgressAt:now,active:[],failures:[],scopeStates:Object.fromEntries(todo.map(t=>[t.key,'pending'])),todo,totalScopes:todo.length,doneScopes:0,pages:0,scanned:0,listings:{},sources:{},seen:{}};job.twoPhase=true;job.sourcePipelines=true;job.sourceDelivery={};initRunPerformance(job);
 if(kind==='auto'){
  const sets=[new Set(),new Set()];
  for(const m of selection)for(const d of m.demands?.length?cleanDemands(m.demands):[])sets[Number(String(m.id).startsWith('inventory:'))].add(JSON.stringify(d));
  if(sets.every(x=>x.size))for(const t of todo){
   const matched=t.demands.map(d=>JSON.stringify(d));
   if(sets.every(set=>matched.some(key=>set.has(key)))){const counts=job.performance.combined||={};counts[t.source]=(counts[t.source]||0)+1;}
  }
 }job.todo=todo=planSharedScopes(kind==='auto'?combinePriceScopes(todo):todo);job.totalScopes=todo.length;job.resultVersion=0;job.phase='search';job.scopeFreshAt={};job.scheduled=kind==='auto'&&options.scheduled===true;job.forceFresh=options.forceFresh===true;dailyPlan(job);if(kind.startsWith('batch-')&&!job.forceFresh){const saved=await BuyerStorage.get(['dailyJob','batchBuyerJob','batchInventoryJob']),jobs=[prior,...Object.values(saved)].filter(Boolean);for(const task of [...job.todo]){const old=recentScope(task,jobs,Date.now());if(!old)continue;const freshAt=old.scopeFreshAt?.[task.key]||old.finishedAt;job.scopeFreshAt[task.key]=freshAt;job.todo=job.todo.filter(t=>t.key!==task.key);job.scopeStates[task.key]='completed';job.doneScopes++;job.reusedScopeCount=(job.reusedScopeCount||0)+1;job.reusedOldestAt=!job.reusedOldestAt||Date.parse(freshAt)<Date.parse(job.reusedOldestAt)?freshAt:job.reusedOldestAt;for(const row of filterTaskRows(old.feed.listings.filter(p=>p.source===task.source),task))job.listings[row.id]=row;const source=job.sources[task.source]||(job.sources[task.source]={id:task.source,status:'ok',pages:0,count:0,completedScopes:0,failedPages:0});source.completedScopes++;source.reusedScopes=(source.reusedScopes||0)+1;source.checkedAt=freshAt;source.count=Object.values(job.listings).filter(p=>p.source===task.source).length;}}if(prior?.kind==='auto')await saveSearch({dailyJob:prior});await BuyerStorage.remove('cancelledJob');await saveSearch({job});await resumeAlarm();return {jobId:job.id};}finally{starting=false;}}
function summary(job,cursor={}){return job?{detailRetry:detailProgress(job),id:job.id,sourceDelivery:job.sourceDelivery||{},scanMode:job.scanMode||'full',performance:job.performance,resultVersion:job.resultVersion||job.pages||0,kind:job.kind,buyerId:job.buyerId,status:job.status,startedAt:job.startedAt,lastProgressAt:job.lastProgressAt,active:job.active||[],failures:job.failures||[],pages:job.pages,scanned:job.scanned,count:job.count??Object.keys(job.listings).length,doneScopes:job.doneScopes,totalScopes:job.totalScopes,error:job.error,sources:Object.values(job.sources),buyerIds:(job.selection||[]).map(s=>String(s.id)),feed:['running','paused'].includes(job.status)?((job.pages>0||job.reusedScopeCount>0)&&(cursor.jobId!==job.id||cursor.pages!==job.pages||job.resultVersion!==undefined&&cursor.resultVersion!==job.resultVersion)?{...sourceSnapshot(job),schema:1,includeExcluded:true,incremental:true,generatedAt:job.startedAt,sources:Object.values(job.sources).map(s=>({...s,status:job.sourceDelivery?.[s.id]?s.status:s.pages?'partial':'error',coverage:job.sourceDelivery?.[s.id]?s.coverage:'搜尋進行中，尚未完整'})),listings:Object.values(job.listings)}:undefined):cursor.skipUnchanged&&cursor.jobId===job.id&&cursor.pages===job.pages&&cursor.status===job.status&&(job.resultVersion===undefined||cursor.resultVersion===job.resultVersion)?undefined:job.feed}:null;}
// A progress poll should not deserialize thousands of listings.
async function searchControl(){
 const state=await BuyerStorage.get(['jobGuard','pauseRequest','cancelledJob']);
 const job=state.jobGuard||(await BuyerStorage.get('job')).job;
 return {job:job&&state.cancelledJob===job.id?{id:job.id,status:'cancelled'}:job,pauseRequest:state.pauseRequest};
}
async function runChunk(){if(working)return;working=true;try{let {job,history={},ownedTab}=await BuyerStorage.get(['job','history','ownedTab']);if(ownedTab){const orphan=await chrome.tabs.get(ownedTab).catch(()=>null);if(orphan?.url&&['buy.yungching.com.tw','www.sinyi.com.tw','sale.591.com.tw','business.591.com.tw','www.rakuya.com.tw','www.leju.com.tw'].includes(new URL(orphan.url).hostname))await chrome.tabs.remove(ownedTab).catch(()=>{});await BuyerStorage.remove('ownedTab');}if(!job||job.status!=='running')return;if(await pauseBoundary(job))return;if(await holdOffline(job))return;if(job.offlineSince){delete job.offlineSince;await saveSearch({job});}if(job.detailRetry){await resumeAlarm();if(!searchTabs)await clearOwnedSearchTabs();await runDailyDetailRetry(job);return;}job.todo=job.todo.filter(t=>['yungching','sinyi','591'].includes(t.source));for(const source of ['rakuya','leju'])delete job.sources[source];job.doneScopes=Object.values(job.sources).reduce((n,s)=>n+(s.completedScopes||0)+(s.failedPages||0),0);job.totalScopes=job.doneScopes+job.todo.length;if((await BuyerStorage.get('cancelledJob')).cancelledJob===job.id){job.finishedAt=new Date().toISOString();job.status='cancelled';await saveSearch({job});return;}await resumeAlarm();if(!searchTabs){await clearOwnedSearchTabs();const owned=await BuyerStorage.get(['ownedTab_yungching','ownedTab_sinyi','ownedTab_591']);for(const id of Object.values(owned)){if(Number.isInteger(id))await removeBackgroundTab(id);}await BuyerStorage.remove(['ownedTab_yungching','ownedTab_sinyi','ownedTab_591']);searchTabs=[];}const until=Date.now()+60000;
 while(job.todo.length&&Date.now()<until&&!job.pauseRequested&&!job.sourceDrain){if(await holdOffline(job))return;const batch=[];for(const t of job.todo){if(batch.length<searchConcurrency()&&selectableTask(t,batch,job))batch.push(t);}if(!batch.length){const wait=Math.min(...job.todo.map(t=>t.retryAfter||Infinity))-Date.now();if(wait>0&&Number.isFinite(wait)){const since=Date.now();await delay(Math.min(1000,wait));
 if(job.performance)job.performance.retryIdleMs=(job.performance.retryIdleMs||0)+Math.max(0,Date.now()-since);
 const check=await searchControl();if(check.job?.id!==job.id||check.job.status!=='running')return;if(check.pauseRequest?.id===job.id){job.pauseRequested=true;break;}continue;}break;}job.active=batch.map(t=>(performanceRow(job,t.source),{key:t.key,source:t.source,district:t.district,keyword:t.keyword,autoRetry:t.autoRetry,covers:t.covers,startedAt:new Date().toISOString()}));await saveSearch({job});const pending=new Map(batch.map(task=>[task.key,readWithDeadline({...task,roundId:job.id,deferDetails:job.twoPhase===true,scheduled:job.scheduled,reuseDetails:!job.forceFresh&&(job.kind==='auto'||job.kind.startsWith('batch-'))}).then(data=>({task,data}),error=>({task,error}))]));while(pending.size){const {task,data,error}=await Promise.race(pending.values());pending.delete(task.key);let taskError=error;job.active=job.active.filter(t=>t.key!==task.key);job.lastProgressAt=new Date().toISOString();const controls=await searchControl(),guard=controls.job;job.pauseRequested=controls.pauseRequest?.id===job.id;if(guard?.id!==job.id||guard.status!=='running'){await Promise.allSettled(pending.values());return;}if(error?.code==='SEARCH_TAB_LIMIT'){await Promise.allSettled(pending.values());throw error;}job.todo=job.todo.filter(t=>t.key!==task.key);const s=job.sources[task.source]||{id:task.source,status:'running',pages:0,count:0,completedScopes:0,failedPages:0,coverage:'依必要條件與各路段搜尋，尚未完成'};try{if(error)throw error;if(!data.next&&!data.complete)throw Error('找不到可確認的下一頁或末頁');if(data.searchTiming){s.timing=s.timing||{};for(const key of ['pageMs','navigationMs','detailsMs'])s.timing[key]=(s.timing[key]||0)+Math.max(0,Number(data.searchTiming[key])||0);}const ids=data.rows.map(r=>r.id).sort();if(task.visited.includes(task.url)||(ids.length&&ids.join('|')===task.lastIds.join('|')))throw Error('翻頁回傳重複內容，停止此區避免假完成');const proof=advanceScopeProof(task,data),issue=auditPage(task,data,proof);
 if(issue){task.restartScope=true;throw Error(issue);}
 s.pages++;job.pages++;job.resultVersion=(job.resultVersion||0)+1;job.scanned+=data.rows.length;const now=new Date().toISOString();for(const row of filterTaskRows(data.rows,task)){const old=history[row.id];job.seen[row.id]={firstSeenAt:old?.firstSeenAt||job.startedAt,price:row.price,seenAt:now};{job.listings[row.id]={...BuyerMatchEngine.mergeListingFields(job.listings[row.id],row,now),firstSeenAt:old?.firstSeenAt||job.startedAt,seenAt:now,discovery:old?'seen':'new',previousPrice:old?.price!==row.price?old?.price:undefined};}}
 if(data.next){const next=new URL(data.next);if(next.origin!==new URL(task.url).origin||!/^https:/.test(next.protocol))throw Error('下一頁網址不屬於原站');job.todo.push({...task,autoRetry:false,retryPass:0,retryAfter:0,proof,url:next.href,first:false,visited:[...task.visited,task.url],lastIds:ids});}else if(data.complete&&task.originalPriceScope&&!provenScopeComplete(proof,data)){job.todo.push(originalScope(task));}else if(data.complete){
 const audit=performanceRow(job,task.source);
 if(audit){
  const key=proof.reported==null?'endOnly':'verifiedTotals';
  audit[key]=(audit[key]||0)+1;
  if(task.recheck)audit.auditRecovered=(audit.auditRecovered||0)+1;
 }
 job.doneScopes++;s.completedScopes++;if(job.scopeStates)job.scopeStates[task.key]='completed';(job.scopeFreshAt||(job.scopeFreshAt={}))[task.key]=now;if(provenScopeComplete(proof,data)){const shared=job.todo.filter(t=>task.covers?.includes(t.key)&&t.first&&!job.active.some(a=>a.key===t.key));for(const other of shared){job.scopeStates[other.key]='completed';job.scopeFreshAt[other.key]=now;job.doneScopes++;s.completedScopes++;job.sharedScopes=(job.sharedScopes||0)+1;const perf=performanceRow(job,task.source);if(perf)perf.covered=(perf.covered||0)+1;}const keys=new Set(shared.map(t=>t.key));job.todo=job.todo.filter(t=>!keys.has(t.key));}}else throw Error('找不到可確認的下一頁或末頁');
 if(task.autoRetry&&!task.recheck){const row=performanceRow(job,task.source);if(row)row.recovered=(row.recovered||0)+1;}
 }catch(e){taskError=e;if(offlineNow()){job.todo.push(task);}else if(task.originalPriceScope&&!/驗證|拒絕|限流|冷卻|禁止|取消|暫停|403|429|captcha|blocked|denied/i.test([e.status,e.code,e.message].join(' '))){job.todo.push(originalScope(task));}else if(!queuePageRetry(job,task,e)){if(task.restartScope){const row=performanceRow(job,task.source);if(row)row.auditFailed=(row.auditFailed||0)+1;}
 if(job.scopeStates)job.scopeStates[task.key]='failed';s.failedPages++;s.reason=e.message;(job.failures||(job.failures=[])).push({source:task.source,district:task.district,keyword:task.keyword,reason:e.message,task:{...task}});job.doneScopes++;}}tuneSource(task.source,taskError,data?.searchTiming);pagePerformance(job,task,data,taskError);s.count=Object.values(job.listings).filter(p=>p.source===task.source).length;const pendingSource=job.todo.some(t=>t.source===task.source);s.status=pendingSource?'running':s.failedPages?(s.pages?'partial':'error'):'ok';s.coverage=pendingSource?'依必要條件與各路段搜尋，尚未完成':s.failedPages?'部分搜尋條件未完成':'已讀至此來源各搜尋條件的原站末頁';job.sources[task.source]=s;if(job.sourcePipelines&&sourceCanPublish(job,task.source))job.sourceDrain=true;const latest=(await searchControl()).job;if(latest?.id!==job.id||latest.status!=='running'){await Promise.allSettled(pending.values());return;}while(!offlineNow()&&!job.pauseRequested&&!job.sourceDrain&&Date.now()<until&&pending.size<searchConcurrency()){const idle=t=>selectableTask(t,job.active,job);const nextTask=job.todo.find(t=>idle(t)&&t.source!==task.source)||job.todo.find(idle);if(!nextTask)break;if(nextTask){performanceRow(job,nextTask.source);job.active.push({key:nextTask.key,source:nextTask.source,district:nextTask.district,keyword:nextTask.keyword,autoRetry:nextTask.autoRetry,covers:nextTask.covers,startedAt:new Date().toISOString()});pending.set(nextTask.key,delay(nextTask.source==='591'&&job.twoPhase&&new URL(nextTask.url).hostname==='sale.591.com.tw'?0:1500).then(()=>readWithDeadline({...nextTask,roundId:job.id,deferDetails:job.twoPhase===true,scheduled:job.scheduled,reuseDetails:!job.forceFresh&&(job.kind==='auto'||job.kind.startsWith('batch-'))})).then(data=>({task:nextTask,data}),error=>({task:nextTask,error})));}}await saveSearch({job});}}
 if(await pauseBoundary(job))return;await trimIdleTabs(job);job.sourceDrain=false;if(job.sourcePipelines&&!job.todo.length&&!job.listPhaseFinishedAt)job.listPhaseFinishedAt=new Date().toISOString();if(await beginSourceDetails(job)){await resumeAlarm();return;}if(job.todo.length){await saveSearch({job});await resumeAlarm();return;}if(job.twoPhase&&!job.listPhaseFinishedAt){job.listPhaseFinishedAt=new Date().toISOString();const pending=Object.values(job.listings).filter(p=>p.detailStatus==='pending'&&!BuyerMatchEngine.isParkingOnly(p));const selected=prioritizeDetails(pending,job.demands);if(selected.length){job.phase='details';job.detailRetry={initial:true,pending:selected.map(p=>p.id),total:selected.length,done:0,startedAt:new Date().toISOString()};job.feed={schema:1,incremental:job.scanMode==='incremental',searchScopes:Object.fromEntries((job.selection?.length?job.selection:job.buyerId?[{id:job.buyerId,demands:job.demands}]:[]).map(member=>[String(member.id),BuyerMatchEngine.searchScope(member.demands)])),inventoryIds:(job.selection||[]).filter(m=>String(m.id).startsWith('inventory:')).map(m=>m.id),scanId:job.id,includeExcluded:true,incremental:true,generatedAt:job.startedAt,sources:Object.values(job.sources).map(s=>({...s,status:'partial'})),listings:Object.values(job.listings)};job.resultVersion=(job.resultVersion||0)+1;await saveSearch({job});await resumeAlarm();return;}}const now=new Date().toISOString();for(const s of Object.values(job.sources)){s.status=s.failedPages?(s.pages?'partial':'error'):s.updatedScopes?'partial':'ok';s.checkedAt=s.pages?now:s.checkedAt||now;s.detailFailures=Object.values(job.listings).filter(p=>p.source===s.id&&p.detailStatus==='failed'&&!BuyerMatchEngine.isParkingOnly(p)).length;if(s.detailFailures)s.status='partial';s.coverage=s.failedPages?'部分搜尋條件未完成':s.updatedScopes?'日常更新：'+s.updatedScopes+' 個範圍各最多3頁；未完整核對，不作缺少刊登判定。':`已讀至各搜尋條件的原站末頁（${s.pages} 頁）`;}
 for(const s of Object.values(job.sources))if(s.detailFailures)s.coverage+='；詳細欄位補讀失敗 '+s.detailFailures+' 筆';
 job.phase='done';job.finishedAt=now;job.status=Object.values(job.sources).some(s=>s.failedPages||s.detailFailures)?'partial':'completed';job.feed={schema:1,incremental:job.scanMode==='incremental',searchScopes:Object.fromEntries((job.selection?.length?job.selection:job.buyerId?[{id:job.buyerId,demands:job.demands}]:[]).map(member=>[String(member.id),BuyerMatchEngine.searchScope(member.demands)])),scanId:job.scanId||job.id,includeExcluded:true,generatedAt:now,coverage:job.scanMode==='incremental'?job.dailyPolicy:'已逐頁讀取；完成範圍依各來源狀態，受原站可見結果上限限制',sources:Object.values(job.sources),listings:Object.values(job.listings)};for(const [id,v]of Object.entries(job.seen))history[id]=v;job.seen={};job.todo=[];job.count=Object.keys(job.listings).length;job.listings={};const patch={job,history};if(job.feed.sources.some(s=>s.status==='ok'||s.status==='partial')){if(job.kind==='batch-buyers'||job.kind==='batch-inventory'){const field=job.kind==='batch-buyers'?'manualFeeds':'inventoryFeeds',saved=await BuyerStorage.get(field),feeds=saved[field]||{};for(const member of job.selection||[])feeds[String(member.id)]=job.feed;patch[field]=feeds;}else if(job.kind==='inventory'){const {inventoryFeeds={}}=await BuyerStorage.get('inventoryFeeds');inventoryFeeds[job.buyerId]=job.feed;patch.inventoryFeeds=inventoryFeeds;}else if(job.kind==='auto'){job.feed.inventoryIds=(job.selection||[]).filter(x=>String(x.id).startsWith('inventory:')).map(x=>x.id);patch.last=job.feed;patch.lastError=job.status==='partial'?'部分來源未完成，請查看來源狀態':null;}else {patch.lastManual=job.feed;const {manualFeeds={}}=await BuyerStorage.get('manualFeeds');if(job.buyerId)manualFeeds[job.buyerId]=job.feed;patch.manualFeeds=manualFeeds;}}else if(job.kind==='auto')patch.lastError='各來源均未取得資料，保留上次結果';await saveSearch(patch);await chrome.alarms.clear('buyer-continue');if((await BuyerStorage.get('reloadPending')).reloadPending){await BuyerStorage.remove('reloadPending');const {reloadTab}=await BuyerStorage.get('reloadTab');if(reloadTab)await saveSearch({reloadTab:{...reloadTab,at:Date.now()}});chrome.runtime.reload();}
 }catch(e){const {job}=await BuyerStorage.get('job');if(job){job.finishedAt=new Date().toISOString();job.status='partial';job.error='搜尋中斷：'+e.message;await saveSearch({job,...(job.kind==='auto'?{lastError:job.error}:{})});}}finally{try{const current=(await BuyerStorage.get('job')).job;if(current?.status!=='running'){await closeSearchTabs();await clearOwnedSearchTabs();await retireHost();}await flushSearchMetrics(true);}finally{working=false;}}}
// Resume only failed detail IDs from the selected daily report, without enumerating search pages.
async function startDailyDetailRetry(payload={}){
 if(starting)throw Error('正在建立搜尋');starting=true;
 try{
  const saved=await BuyerStorage.get(['job','dailyJob','batchBuyerJob','batchInventoryJob']);if(['running','paused'].includes(saved.job?.status))throw Error('已有搜尋進行中，請等待完成');
  const old=[saved.job,saved.dailyJob,saved.batchBuyerJob,saved.batchInventoryJob].find(j=>j?.id===payload.jobId);
  if(!old||old.id!==payload.jobId||['running','paused'].includes(old.status))throw Error('報告已更新，請重新開啟後重試');
  const selection=old.selection?.length?old.selection:old.buyerId?[{id:old.buyerId,demands:old.demands}]:[];
  const memberId=payload.memberId?String(payload.memberId):'';if(memberId&&!selection.some(m=>String(m.id)===memberId))throw Error('此報告不包含目前對象，請更新狀態');
  const issues=buildDailyReport({...old,selection},memberId).detailIssues||[],ids=new Set(issues.map(p=>p.id));
  const listings={...(old.listings||{}),...Object.fromEntries((old.feed?.listings||[]).map(p=>[p.id,p]))};
  const pending=Object.values(listings).filter(p=>ids.has(p.id)&&['591','sinyi','yungching'].includes(p.source)).map(p=>p.id);
  if(!pending.length)throw Error('目前沒有補讀失敗物件');
  const now=new Date().toISOString(),job={...old,selection,feed:old.feed||{schema:1,scanId:old.scanId||old.id,includeExcluded:true,generatedAt:old.finishedAt||old.startedAt,sources:Object.values(old.sources||{}),listings:Object.values(listings)},status:'running',listings,active:[],lastProgressAt:now,detailRetry:{pending,total:pending.length,done:0,startedAt:now}};
  if(storageInterrupted(job))delete job.error;await BuyerStorage.remove('cancelledJob');await saveSearch({job});await resumeAlarm();return {jobId:job.id,total:pending.length};
 }finally{starting=false;}
}
async function boundedVerify(rows,pooled=false,jobId,stats){const control={stats,pooled,reuseDocument:pooled,jobId};let timer;try{return await Promise.race([sharedBuyerVerify({rows},control),new Promise((_,reject)=>{timer=setTimeout(()=>{control.expired=true;if(control.tabId)void removeBackgroundTab(control.tabId);reject(Object.assign(Error('單次補讀等待逾時，已保留待確認'),{code:'DETAIL_TIMEOUT'}));},90000);})]);}finally{clearTimeout(timer);}}
// Authoritative results are checkpointed every batch. Only batch the optional lookup cache.
async function flushDetailCache(chunk){
 if(!chunk.dirty)return;
 chunk.cache=trimDetails(chunk.cache);
 await saveSearch({[chunk.key]:chunk.cache,[chunk.round]:chunk.jobId});
 chunk.dirty=0;
}
async function rememberVerified(rows,checks,job,chunk){if(!checks.length)return;const source=rows[0].source,key=source==='591'?'detailCache':'searchDetails_'+source,round=source==='591'?'detailCacheRound':'detailRound_'+source,reuse=chunk.key===key;
 if(!reuse)await flushDetailCache(chunk);
 const cache=reuse?chunk.cache:(await BuyerStorage.get(key))[key]||{};for(const p of rows){const check=checks.find(v=>v.id===p.id);if(check)cache[p.id]={...check,detailRoundId:job.id,detailCachedAt:Date.now(),detailInputKey:p.pendingListKey||detailInputKey(p),...(source==='591'?{detailVersion:2,at:Date.now()}:{})};}chunk.key=key;chunk.cache=cache;chunk.round=round;chunk.jobId=job.id;
 chunk.dirty=(chunk.dirty||0)+rows.length;
 if(chunk.dirty>=18)await flushDetailCache(chunk);
}
async function runDailyDetailRetry(job){
 // Preserve full checkpoints, updating only changed slots between batches.
 const chunk={},listings=Object.values(job.listings);
 const slots=new Map(Object.keys(job.listings).map((key,i)=>[key,i]));
 const updateSlot=id=>{listings[slots.get(String(id))]=job.listings[id];};
 if(job.detailRetry.initial&&!searchTabs)searchTabs=[];const until=Date.now()+60000;
 try{while(job.detailRetry.pending.length){if(await holdOffline(job))return;
  const {job:latest,pauseRequest}=await searchControl();if(latest?.id!==job.id||latest.status!=='running')return;if(pauseRequest?.id===job.id&&await pauseBoundary(job))return;
  const first=job.listings[job.detailRetry.pending[0]],ids=[];for(const id of job.detailRetry.pending){if(job.listings[id]?.source===first?.source)ids.push(id);if(ids.length===3)break;}const rows=ids.map(id=>job.listings[id]);
  if(chunk.active!==first.source||searchTabs?.length>1)await trimIdleTabs(job,first.source==='591'&&chrome.offscreen?'parser591':first.source);if(first.source==='591'&&!searchTabs?.length&&chunk.active!==first.source)await retireHost();job.active=[{source:first.source,detailRetry:true}];
  // Previous batch already committed the pending IDs. Only the source changes here.
  if(chunk.active!==first.source){
   chunk.active=first.source;
   job.lastProgressAt=new Date().toISOString();await saveSearch({job});
  }
  const detailAt=Date.now();let checks;try{checks=(await boundedVerify(rows,!!job.detailRetry.initial,job.id,performanceRow(job,first.source))).checks||[];}catch(error){
   if(error.code==='DETAIL_TIMEOUT'&&!job.detailRetry.recovering){
    const saved=await BuyerStorage.get(['jobProgress','cancelledJob']);
    if(saved.cancelledJob===job.id||saved.jobProgress?.id!==job.id||saved.jobProgress.status!=='running')return;
    job.detailRetry.recovering=true;await saveSearch({job});await resumeAlarm();continue;
   }
   checks=rows.map(p=>({id:p.id,availability:'unknown',detailStatus:'failed',detailAttemptedAt:new Date().toISOString(),detailError:String(error.message||error),...(/限流|冷卻/.test(String(error.message||error))?{detailRateLimited:true}:{})}));}
  if(offlineNow()&&checks.some(c=>c.detailStatus!=='ok')&&await holdOffline(job))return;delete job.detailRetry.recovering;if(job.detailRetry.initial){const source=job.sources[first.source];if(source){source.timing=source.timing||{};source.timing.detailsMs=(source.timing.detailsMs||0)+Date.now()-detailAt;}noteSearchMetric('details',first.source,detailAt,checks.some(c=>c.detailStatus==='ok'));}const current=(await searchControl()).job;if(current?.id!==job.id||current.status!=='running')return;const perf=performanceRow(job,first.source);if(perf){perf.detailChecks+=rows.length;perf.detailMs+=Date.now()-detailAt;perf.failedDetails+=rows.filter(r=>!checks.some(c=>c.id===r.id&&c.detailStatus==='ok')).length;}
  for(const row of rows){const fresh={...row};delete fresh.pendingListKey;for(const key of ['detailError','detailCheckedAt','detailRateLimited','detailRetryAt','availabilityReason'])delete fresh[key];const check=checks.find(p=>p.id===row.id)||{availability:'unknown',detailStatus:'failed',detailError:'核對未回傳結果',detailAttemptedAt:new Date().toISOString()};job.listings[row.id]={...fresh,...check,detailAttempts:(row.detailAttempts||0)+1,seenAt:new Date().toISOString()};}
  if(job.detailRetry.initial)await rememberVerified(rows,checks,job,chunk);job.resultVersion=(job.resultVersion||0)+1;const processed=new Set(ids);job.detailRetry.pending=job.detailRetry.pending.filter(id=>!processed.has(id));job.detailRetry.done+=ids.length;if(job.detailRetry){const streak=job.detailRetry.failuresBySource||(job.detailRetry.failuresBySource={}),ok=checks.some(c=>c.detailStatus==='ok'&&['available','unavailable'].includes(c.availability));streak[first.source]=ok?0:(streak[first.source]||0)+1;const limited=checks.some(c=>c.detailRateLimited);if(limited||streak[first.source]>=3){const deferred=job.detailRetry.pending.filter(id=>job.listings[id]?.source===first.source);for(const id of deferred)job.listings[id]={...job.listings[id],availability:'unknown',detailStatus:'failed',detailError:limited?'原站限流，已停止後續補讀；冷卻後可重試':'此來源連續 3 批未能核實，已停止後續補讀；可稍後重試',...(limited?{detailRateLimited:true}:{})};deferred.forEach(updateSlot);const skipped=new Set(deferred);job.detailRetry.pending=job.detailRetry.pending.filter(id=>!skipped.has(id));job.detailRetry.done+=deferred.length;job.detailRetry.deferred=(job.detailRetry.deferred||0)+deferred.length;const metric=performanceRow(job,first.source);if(metric)metric.deferredDetails+=deferred.length;}}job.lastProgressAt=new Date().toISOString();job.active=[];
  ids.forEach(updateSlot);
  job.feed={...job.feed,incremental:true,listings};await saveSearch({job});await flushSearchMetrics();if(await pauseBoundary(job))return;
  if(Date.now()>=until&&job.detailRetry.pending.length){await resumeAlarm();return;}
 }
 }finally{await flushDetailCache(chunk);}
 await trimIdleTabs(job);const retry=job.detailRetry;if(retry.sourceOnly){delete job.detailRetry;publishSource(job,retry.sourceOnly);await beginSourceDetails(job);job.finalizePending=!job.todo.length&&!job.detailRetry;job.phase=job.detailRetry?'details':'search';await saveSearch({job});await resumeAlarm();return;}if(retry.initial){job.finishedAt=new Date().toISOString();job.detailsFinishedAt=job.finishedAt;job.phase='done';job.feed={...job.feed,incremental:false,generatedAt:job.finishedAt};}job.detailRetryStartedAt=retry.startedAt;job.detailRetryFinishedAt=new Date().toISOString();job.detailRetryTotal=retry.total;delete job.detailRetry;
 const scopes=buildDailyReport({...job,status:'partial'}).scopes;
 for(const source of Object.values(job.sources)){if(retry.initial&&!source.checkedAt)source.checkedAt=job.listPhaseFinishedAt||job.finishedAt;source.detailFailures=Object.values(job.listings).filter(p=>p.source===source.id&&p.detailStatus==='failed'&&!BuyerMatchEngine.isParkingOnly(p)).length;source.status=source.failedPages||scopes.some(t=>t.source===source.id)?(source.status==='error'?'error':'partial'):source.detailFailures||source.updatedScopes?'partial':'ok';source.coverage=String(source.coverage||'').replace(/；詳細欄位補讀失敗 \d+ 筆/g,'')+(source.detailFailures?'；詳細欄位補讀失敗 '+source.detailFailures+' 筆':'');}
 job.status=!job.error&&!scopes.length&&!Object.values(job.listings).some(p=>p.detailStatus==='failed'&&!BuyerMatchEngine.isParkingOnly(p))?'completed':'partial';
 job.feed={...job.feed,sources:Object.values(job.sources),listings:Object.values(job.listings)};job.count=job.feed.listings.length;job.listings={};
 const patch={job};
 if(job.kind==='auto'){patch.last=job.feed;patch.lastError=job.status==='partial'?'部分資料仍未核實，請查看報告':null;}
 else if(job.kind==='manual'||job.kind==='inventory'||job.kind==='batch-buyers'||job.kind==='batch-inventory'){
  const field=job.kind==='inventory'||job.kind==='batch-inventory'?'inventoryFeeds':'manualFeeds',saved=await BuyerStorage.get(field),feeds=saved[field]||{};
  for(const member of job.selection||[])feeds[String(member.id)]=job.feed;patch[field]=feeds;if(job.kind==='manual')patch.lastManual=job.feed;
 }
 await saveSearch(patch);await chrome.alarms.clear('buyer-continue');
}
function storageInterrupted(job){return /kQuotaBytes|QUOTA_BYTES|quota exceeded/i.test(String(job?.error||''));}
async function retryFailed(payload,daily=false,batch=null){
 if(starting)throw Error('正在建立搜尋');starting=true;
 try{const saved=await BuyerStorage.get(['job','dailyJob','batchBuyerJob','batchInventoryJob','selection','inventorySelection']);if(['running','paused'].includes(saved.job?.status))throw Error('已有搜尋進行中，請等待完成');const old=batch?saved[batch==='buyers'?'batchBuyerJob':'batchInventoryJob']:daily?(saved.dailyJob||(saved.job?.kind==='auto'?saved.job:null)):saved.job;if(!old||['running','paused'].includes(old.status))throw Error('請先等待搜尋結束或停止搜尋');const selected=old.selection?.find(c=>String(c.id)===String(payload?.buyerId));if(!daily&&!batch&&((String(payload?.buyerId||'')!==String(old.buyerId||'')&&!selected)||JSON.stringify(cleanDemands(payload.demands))!==JSON.stringify(cleanDemands(selected?.demands||old.demands))))throw Error('買方或需求已變更，請重新搜尋');
 if(batch&&JSON.stringify(old.selection)!==JSON.stringify(saved[batch==='buyers'?'selection':'inventorySelection']||[]))throw Error('設定已變更，請重新執行一鍵搜尋');
 if(daily&&JSON.stringify(old.selection)!==JSON.stringify([...(saved.selection||[]),...(saved.inventorySelection||[])]))throw Error('自動搜尋設定已變更，請執行今日自動搜尋');
 const pending=[...(old.failures||[]).map(f=>f.task).filter(Boolean),...(old.todo||[])],todo=[...new Map(pending.map(t=>[t.key,retryCheckpoint(t)])).values()];if(!todo.length){if(!storageInterrupted(old))throw Error('沒有可重試的未完成搜尋；舊版助手請重新搜尋一次');const job={...old,status:'running',active:[],listings:{...Object.fromEntries((old.feed?.listings||[]).map(p=>[p.id,p])),...(old.listings||{})},lastProgressAt:new Date().toISOString()};delete job.error;if(!job.detailRetry){job.twoPhase=true;job.phase='search';delete job.listPhaseFinishedAt;}await BuyerStorage.remove('cancelledJob');await saveSearch({job});await resumeAlarm();return {jobId:job.id,recovered:true};}
 const sources=structuredClone(old.sources||{});for(const source of new Set(todo.map(t=>t.source))){const row=sources[source];if(row){row.failedPages=0;row.reason='';row.status='running';}}
 const now=new Date().toISOString(),job={...old,twoPhase:true,phase:'search',listPhaseFinishedAt:undefined,detailsFinishedAt:undefined,resultVersion:(old.resultVersion||old.pages||0)+1,scanId:old.scanId||old.id,id:crypto.randomUUID(),initialStartedAt:old.initialStartedAt||old.startedAt,startedAt:now,finishedAt:null,lastProgressAt:now,status:'running',error:undefined,active:[],failures:[],todo,sources,seen:{},listings:{...(old.listings||{}),...Object.fromEntries((old.feed?.listings||[]).map(p=>[p.id,p]))}};if(job.scopeStates)for(const t of todo)job.scopeStates[t.key]='pending';job.sourceDelivery={...(old.sourceDelivery||{})};for(const task of todo)delete job.sourceDelivery[task.source];job.sourceDrain=false;initRunPerformance(job);job.doneScopes=Object.values(sources).reduce((n,s)=>n+(s.completedScopes||0),0);job.totalScopes=job.doneScopes+todo.length;delete job.feed;delete job.count;await BuyerStorage.remove('cancelledJob');await saveSearch({job});await resumeAlarm();return {jobId:job.id};
 }finally{starting=false;}
}
function localDay(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
// A manual full search shares the report date, but never consumes the daily alarm.
function dailyAlreadyStarted(saved,day){
 return saved.dailyStartedDay===day||(saved.job?.scheduled===true&&saved.job.dailyDay===day);
}
async function queueDueDaily(){
 const now=new Date(Date.now()+8*3600000);
 if(now.getUTCHours()<7)return false;
 const day=now.toISOString().slice(0,10);
 const saved=await BuyerStorage.get(['dailyStartedDay','dailyPendingDay','job','selection','inventorySelection']);
 if(dailyAlreadyStarted(saved,day)||!(saved.selection?.length||saved.inventorySelection?.length))return false;
 if(saved.dailyPendingDay!==day)await saveSearch({dailyPendingDay:day});
 return true;
}
let dailyStarting=false;
async function startPendingDaily(){
 if(dailyStarting)return false;
 dailyStarting=true;
 try{return await launchPendingDaily();}finally{dailyStarting=false;}
}
async function launchPendingDaily(){const saved=await BuyerStorage.get(['dailyPendingDay','dailyStartedDay','job','selection','inventorySelection']);const day=saved.dailyPendingDay;if(!day)return false;const taipei=new Date(Date.now()+8*3600000);if(day!==taipei.toISOString().slice(0,10)||taipei.getUTCHours()<7||dailyAlreadyStarted(saved,day)){await BuyerStorage.remove('dailyPendingDay');return false;}if(['running','paused'].includes(saved.job?.status)||starting)return false;const selection=[...(saved.selection||[]),...(saved.inventorySelection||[])];if(!selection.length){await BuyerStorage.remove('dailyPendingDay');return false;}try{await startSearch(selection.flatMap(s=>s.demands),'auto',selection,'',day,{scheduled:true});await saveSearch({dailyStartedDay:day});await BuyerStorage.remove('dailyPendingDay');return true;}catch(e){await saveSearch({lastError:'定時配對等待補跑：'+e.message});await resumeAlarm();return false;}}
async function runContinuous(){if(continuing)return;continuing=true;try{do{await runChunk();if(offlineNow()){await resumeAlarm();break;}const {job}=await BuyerStorage.get('job');if(!job||job.status!=='running'||(!job.todo?.length&&!job.detailRetry&&!job.finalizePending)){if(await startPendingDaily())continue;break;}}while(true);}finally{continuing=false;}}
async function ensureDailyAlarm(){
 const alarm=await chrome.alarms.get('buyer-daily');
 const day=86400000,offset=8*3600000,hour=7*3600000;
 if(alarm?.periodInMinutes===1440&&(alarm.scheduledTime+offset)%day===hour)return;
 const now=Date.now();
 let when=Math.floor((now+offset)/day)*day-offset+hour;
 if(when<=now)when+=day;
 await chrome.alarms.create('buyer-daily',{when,periodInMinutes:1440});
}
async function schedule(){await ensureDailyAlarm();
 await BuyerStorage.set({searchRuntime:{version:chrome.runtime.getManifest().version,mode:'isolated-v1',parser:!!chrome.offscreen?.createDocument,loadedAt:Date.now()}});const saved=await BuyerStorage.get(['job','dailyPendingDay']);const due=await queueDueDaily();if(['running','paused'].includes(saved.job?.status)||saved.dailyPendingDay||due)await resumeAlarm();}
chrome.runtime.onInstalled.addListener(async()=>{await schedule();const {reloadTab}=await BuyerStorage.get('reloadTab');if(reloadTab){await BuyerStorage.remove('reloadTab');const tab=await chrome.tabs.get(reloadTab.id).catch(()=>null);if(tab?.url?.startsWith(CRM)&&Date.now()-reloadTab.at<300000)await chrome.tabs.reload(tab.id).catch(()=>{});}});chrome.runtime.onStartup.addListener(schedule);
chrome.alarms.onAlarm.addListener(async a=>{if(a.name==='buyer-continue'){if(continuing){await resumeAlarm();return;}return runContinuous();}if(a.name!=='buyer-daily')return;if(!await queueDueDaily())return;await resumeAlarm();await startPendingDaily();await runContinuous();});
// Runtime responses are capped by Chrome; transfer large JSON in bounded pieces.
const responseTransfers=new Map();
const RESPONSE_CHUNK=256*1024,RESPONSE_TTL=120000;
function transferOwner(sender){return String(sender.tab?.id)+':'+String(sender.frameId||0)+':'+String(sender.documentId||sender.url);}
function pruneTransfers(){for(const [id,t] of responseTransfers)if(t.expires<Date.now())responseTransfers.delete(id);}
// IndexedDB retains identity within one record; Chrome messaging uses JSON.
// Share only identical objects. Different snapshots can have the same scan ID.
function packFeeds(value){
 if(!value||value.unchanged)return value;
 const pool=[],refs=new Map(),maps={};
 let duplicates=0;
 for(const key of ['manualFeeds','inventoryFeeds']){
  if(!value[key])continue;
  maps[key]=Object.entries(value[key]).map(([id,feed])=>{
   if(!refs.has(feed)){refs.set(feed,pool.length);pool.push(feed);}
   else duplicates++;
   return [id,refs.get(feed)];
  });
 }
 if(!duplicates)return value;
 const packed={...value,__crmFeedPool:{pool,maps}};
 for(const k of Object.keys(maps))delete packed[k];
 return packed;
}
function prepareResponse(value,sender){
 const json=timedSearchSync('encode',()=>JSON.stringify(value));if(!json||json.length<=RESPONSE_CHUNK)return value;
 pruneTransfers();let used=0;for(const t of responseTransfers.values())used+=t.json.length;
 if(used+json.length>256*1024*1024)throw Error('結果傳送忙碌中，請稍後重新讀取；原資料已保留');
 const token=crypto.randomUUID();responseTransfers.set(token,{json,owner:transferOwner(sender),expires:Date.now()+RESPONSE_TTL});
 return {__crmTransfer:1,token,length:json.length,count:Math.ceil(json.length/RESPONSE_CHUNK)};
}
function readTransfer(msg,sender){
 pruneTransfers();const t=responseTransfers.get(msg.token);
 if(!t||t.owner!==transferOwner(sender))throw Error('結果傳送已中斷或逾時，請重新讀取結果；原資料已保留');
 if(msg.type==='transferRelease'){responseTransfers.delete(msg.token);return {released:true};}
 if(!Number.isInteger(msg.index)||msg.index<0||msg.index>=Math.ceil(t.json.length/RESPONSE_CHUNK))throw Error('結果分段索引不正確');
 t.expires=Date.now()+RESPONSE_TTL;return {index:msg.index,text:t.json.slice(msg.index*RESPONSE_CHUNK,(msg.index+1)*RESPONSE_CHUNK)};
}
function safeReply(reply,value){try{reply(value);}catch(error){console.warn('CRM response delivery failed:',String(error.message||error));}}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{if(msg.type==='detail591Fetch'){detail591Request(msg,sender).then(value=>safeReply(reply,value),error=>safeReply(reply,{error:error.message}));return true;}if(!sender.url?.startsWith(CRM))return;const go=async()=>{if(msg.type==='activity'){lastCRMActivity=Date.now();return {ok:true};}if(['transferRead','transferRelease'].includes(msg.type))return readTransfer(msg,sender);if(msg.type==='batchSearch')return startBatch(msg.payload?.scope,msg.payload?.forceFresh===true);if(msg.type==='batchPause')return pauseBatch(msg.payload?.scope);if(msg.type==='batchResume')return resumeBatch(msg.payload?.scope);if(msg.type==='batchStatus')return batchStatus(msg.payload?.scope,msg.payload?.revision);if(msg.type==='batchRetry'){if(!['buyers','inventory'].includes(msg.payload?.scope))throw Error('搜尋類別不正確');return retryFailed({},false,msg.payload.scope);}if(msg.type==='dailyStatus')return dailyStatus(msg.payload);if(msg.type==='dailyDetailsRetry')return startDailyDetailRetry(msg.payload);if(msg.type==='dailyRetry')return retryFailed({},true);if(msg.type==='dailyRun'){const saved=await BuyerStorage.get(['selection','inventorySelection']);const selected=[...(saved.selection||[]),...(saved.inventorySelection||[])];return startSearch(selected.flatMap(s=>s.demands),'auto',selected,'',localDay(),{fullScan:msg.payload?.fullScan===true});}if(msg.type==='hello')return {version:3,extensionVersion:chrome.runtime.getManifest().version};if(msg.type==='reload'){if(sender.tab?.id)await saveSearch({reloadTab:{id:sender.tab.id,at:Date.now()}});const {job}=await BuyerStorage.get('job');if(job?.status==='running'){await saveSearch({reloadPending:true});return {deferred:true};}setTimeout(()=>chrome.runtime.reload(),500);return {reloading:true};}if(msg.type==='sync'){if(!Array.isArray(msg.payload)||msg.payload.length>100||msg.payload.some(x=>!Array.isArray(x.demands)||x.demands.length>10))throw Error('最多 100 位買方，每位 10 組需求；原設定保持不變');const selection=msg.payload.map(x=>({id:String(x.id),demands:cleanDemands(x.demands)}));const syncedAt=new Date().toISOString();await saveSearch({selection,syncedAt});return {saved:selection.length,syncedAt};}if(msg.type==='inventorySync'){if(!Array.isArray(msg.payload)||msg.payload.length>50)throw Error('最多追蹤50筆庫存');const inventorySelection=msg.payload.map(x=>{if(!String(x.id).startsWith('inventory:'))throw Error('庫存識別不符');return {id:String(x.id),demands:cleanDemands(x.demands)};});await saveSearch({inventorySelection});return {saved:inventorySelection.length};}if(msg.type==='buyerVerify')return sharedBuyerVerify(msg.payload);if(msg.type==='inventoryVerify')return inventoryVerify(msg.payload);if(msg.type==='inventorySearch')return startSearch(msg.payload?.demands,'inventory',[],String(msg.payload?.id||''));if(msg.type==='last')return lastResults(msg.payload);if(msg.type==='progress'){if(msg.payload?.skipUnchanged){const {jobProgress}=await BuyerStorage.get('jobProgress');if(jobProgress&&msg.payload.jobId===jobProgress.id&&msg.payload.pages===jobProgress.pages&&msg.payload.status===jobProgress.status&&msg.payload.resultVersion===jobProgress.resultVersion)return {job:jobProgress};}return {job:summary((await BuyerStorage.get('job')).job,msg.payload)};}if(msg.type==='cancel'){const {job}=await BuyerStorage.get('job');if(msg.payload?.jobId&&job?.id!==msg.payload.jobId)throw Error('搜尋任務已變更，請更新狀態後再試');if(['running','paused'].includes(job?.status)){await BuyerStorage.remove('pauseRequest');await saveSearch({cancelledJob:job.id});job.status='cancelled';if(job.detailRetry?.initial||!job.finishedAt)job.finishedAt=new Date().toISOString();for(const p of Object.values(job.listings||{}))if(p.detailStatus==='pending'){p.detailStatus='failed';p.availability='unknown';p.detailError='搜尋已停止，尚未核實；可重試補讀';}if(job.detailRetry){job.detailRetryStoppedAt=new Date().toISOString();delete job.detailRetry;job.active=[];job.feed={...job.feed,incremental:true,listings:Object.values(job.listings)};}else{job.finishedAt=new Date().toISOString();job.feed={schema:1,includeExcluded:true,generatedAt:new Date().toISOString(),sources:Object.values(job.sources).map(s=>({...s,status:s.pages?'partial':'error',coverage:'使用者停止，未完整搜尋'})),listings:Object.values(job.listings)};}await saveSearch({job});await chrome.alarms.clear('buyer-continue');await tabCreationQueue.catch(()=>{});await clearOwnedSearchTabs();await retireHost();const owned=await BuyerStorage.get(['ownedTab','ownedTab_yungching','ownedTab_sinyi','ownedTab_591']);for(const id of Object.values(owned))if(Number.isInteger(id))await removeBackgroundTab(id);if((await BuyerStorage.get('dailyPendingDay')).dailyPendingDay)await resumeAlarm();}return {cancelled:true,job:summary(job)};}if(msg.type==='retry')return retryFailed(msg.payload);if(msg.type==='search')return startSearch(msg.payload?.demands,'manual',[],String(msg.payload?.buyerId||''));throw Error('不支援的操作');};go().then(result=>{try{safeReply(reply,['transferRead','transferRelease'].includes(msg.type)?result:prepareResponse(msg.type==="last"&&msg.sharedFeeds===1?packFeeds(result):result,sender));}catch(e){safeReply(reply,{error:e.message});}if(['search','retry','inventorySearch','dailyRetry','dailyRun','batchSearch','batchRetry','dailyDetailsRetry','batchPause','batchResume'].includes(msg.type))runContinuous().catch(e=>console.error('CRM search failed:',e.message));},e=>safeReply(reply,{error:e.message}));return true;});

// Inventory idle polling must not transfer every buyer's saved search results.
async function lastResults(payload={}){
 if(!['inventory','buyers'].includes(payload?.scope))return BuyerStorage.get(['last','lastError','syncedAt','manualFeeds','inventoryFeeds']);
 let {resultRevision}=await BuyerStorage.get('resultRevision');
 if(!resultRevision){resultRevision=crypto.randomUUID();await BuyerStorage.set({resultRevision});}
 if(resultRevision&&payload.revision===resultRevision)return {revision:resultRevision,unchanged:true};
 if(payload.scope==='buyers'){const data=await BuyerStorage.get(['last','manualFeeds']);return {revision:resultRevision,last:data.last,manualFeeds:data.manualFeeds||{}};}
 const data=await BuyerStorage.get(['last','inventoryFeeds']);
 return {revision:resultRevision,inventoryFeeds:data.inventoryFeeds||{},...(data.last?.inventoryIds?.length?{last:data.last}:{})};
}
async function dailyStatus(payload={}){
 if(payload?.progressOnly){let {dailyProgress}=await BuyerStorage.get('dailyProgress');if(!dailyProgress){const saved=await BuyerStorage.get(['dailyJob','job']);dailyProgress=dailyProgressOf(saved.dailyJob||(saved.job?.kind==='auto'?saved.job:null));}return {progress:dailyProgress};}

 const {statusRevision}=await BuyerStorage.get('statusRevision'),revision=statusRevision?[statusRevision,localDay(),String(payload.memberId||'')].join('|'):undefined;
 if(revision&&payload.revision===revision)return {revision,unchanged:true,scoped:!!payload.memberId,memberId:String(payload.memberId||'')};
 const saved=await BuyerStorage.get(['dailyJob',...(payload.memberId?['job','memberReports','batchBuyerJob','batchInventoryJob']:['jobGuard']),'dailyPendingDay','dailyStartedDay','lastAt','selection','inventorySelection']);
 if(!payload.memberId)saved.job=saved.dailyJob&&saved.jobGuard?saved.jobGuard:(await BuyerStorage.get('job')).job;
 const job=saved.dailyJob||(saved.job?.kind==='auto'?saved.job:null),today=localDay();
 const selected=[...(saved.selection||[]),...(saved.inventorySelection||[])];
 const day=job?.dailyDay||(job?.startedAt?localDate(job.startedAt):'');
 const memberId=payload?.memberId?String(payload.memberId):'',member=memberId?job?.selection?.find(s=>String(s.id)===memberId):null;
 const report=job&&(!memberId||member)?buildDailyReport(job,memberId):null;
 const current=day===today&&(!memberId||!!member);
 const currentSelection=memberId?selected.filter(s=>String(s.id)===memberId):selected,priorSelection=memberId?(member?[member]:[]):job?.selection;
 const candidates=memberId?[saved.memberReports?.[memberId],...[saved.dailyJob,saved.batchBuyerJob,saved.batchInventoryJob,saved.job].filter(Boolean).map(j=>{const m=j.selection?.find(x=>String(x.id)===memberId)||(String(j.buyerId||'')===memberId?{id:memberId,demands:j.demands}:null);return m?{id:j.id,at:j.startedAt,kind:j.kind,demands:m.demands,report:buildDailyReport({...j,selection:j.selection?.length?j.selection:[m]},memberId)}:null;})].filter(Boolean):[];
 candidates.sort((a,b)=>Date.parse(b.at||b.report.startedAt)-Date.parse(a.at||a.report.startedAt)||Date.parse(b.report.lastProgressAt||b.report.startedAt)-Date.parse(a.report.lastProgressAt||a.report.startedAt)||Number(b.report.reportVersion||0)-Number(a.report.reportVersion||0)||Number(Array.isArray(b.report.detailIssues))-Number(Array.isArray(a.report.detailIssues)));
 const latest=candidates[0];if(latest)latest.settingsChanged=currentSelection.length>0&&JSON.stringify(latest.demands)!==JSON.stringify(currentSelection[0].demands);
 return {revision,latest,scoped:!!memberId,memberId,notIncluded:!!memberId&&day===today&&!member,today,day,current,report,missing:!current&&(saved.dailyStartedDay===today||saved.lastAt&&localDate(saved.lastAt)===today),queued:saved.dailyPendingDay===today,busy:['running','paused'].includes(saved.job?.status),expected:{buyers:selected.filter(s=>!String(s.id).startsWith('inventory:')).length,inventory:selected.filter(s=>String(s.id).startsWith('inventory:')).length},settingsChanged:current&&JSON.stringify(priorSelection)!==JSON.stringify(currentSelection)};
}
function localDate(value){const d=new Date(value);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
function buildDailyReport(job,memberId=''){
 const all=tasksFor(job.demands),waiting=new Set((job.todo||[]).map(t=>t.key)),failed=new Map((job.failures||[]).filter(f=>f.task).map(f=>[f.task.key,f]));
 const state=t=>job.scopeStates?.[t.key]||(failed.has(t.key)?'failed':waiting.has(t.key)?'pending':job.sources?.[t.source]?.status==='ok'&&job.sources[t.source].completedScopes===all.filter(a=>a.source===t.source).length?'completed':'unknown');
 const relevant=memberId?new Set(tasksFor(job.selection.find(s=>String(s.id)===memberId).demands).map(t=>t.key)):null;
 const scopes=all.filter(t=>!relevant||relevant.has(t.key)).map(t=>({key:t.key,source:t.source,district:t.district,keyword:t.keyword,category:t.source==='591'?new URL(t.url).hostname==='business.591.com.tw'?({5:'店面',6:'辦公',7:'廠房',12:'住辦'})[new URL(t.url).searchParams.get('kind')]||'商用':'中古屋':'',status:state(t),reason:failed.get(t.key)?.reason||''}));
 const allDetailRows=Object.values({...Object.fromEntries((job.feed?.listings||[]).map(p=>[p.id,p])),...(job.listings||{})}).filter(p=>['failed','pending'].includes(p.detailStatus));
 const detailRows=allDetailRows.filter(p=>!BuyerMatchEngine.isParkingOnly(p));
 const detailFor=ds=>detailRows.filter(p=>ds.some(d=>BuyerMatchEngine.evaluate(d,p).status!=='excluded'));
 const relevantDetails=memberId?detailFor(job.selection.find(s=>String(s.id)===memberId).demands):detailRows;
 const members=(job.selection||[]).filter(s=>!memberId||String(s.id)===memberId).map(s=>{const ts=tasksFor(s.demands);return {id:s.id,completed:ts.length>0&&ts.every(t=>scopeFinished(state(t)))&&!detailRows.some(p=>s.demands.some(d=>BuyerMatchEngine.evaluate(d,p).status!=='excluded'))};});
 const group=inventory=>{const list=members.filter(m=>String(m.id).startsWith('inventory:')===inventory);return {total:list.length,completed:list.filter(m=>m.completed).length};};
 const sources=['yungching','sinyi','591'].map(id=>{const list=scopes.filter(t=>t.source===id);return {id,delivered:!!job.sourceDelivery?.[id],deliveryStatus:job.sourceDelivery?.[id]?.status,updated:list.filter(t=>t.status==='updated').length,total:list.length,completed:list.filter(t=>scopeFinished(t.status)).length,failed:list.filter(t=>t.status==='failed').length,unknown:list.filter(t=>t.status==='unknown').length,pending:list.filter(t=>t.status==='pending').length,count:memberId?undefined:job.sources?.[id]?.count||0};});
 const complete=!relevantDetails.length&&scopes.length>0&&scopes.every(t=>scopeFinished(t.status))&&(memberId||!job.error&&(job.status==='completed'||job.status==='partial'&&allDetailRows.length>0&&allDetailRows.every(p=>BuyerMatchEngine.isParkingOnly(p))));
 return {reportVersion:2,scanMode:job.scanMode||'full',dailyPolicy:job.dailyPolicy||'',sourceDelivery:job.sourceDelivery||{},performance:job.performance,phase:job.detailRetry?'details':job.phase||'search',pausedMs:job.pausedMs||0,resultVersion:job.resultVersion||job.pages||0,availableCount:job.feed?.listings?.length||Object.keys(job.listings||{}).length,detailPending:relevantDetails.filter(p=>p.detailStatus==='pending').length,listPhaseFinishedAt:job.listPhaseFinishedAt||null,reusedScopeCount:job.reusedScopeCount||0,reusedOldestAt:job.reusedOldestAt||null,sharedScopes:job.sharedScopes||0,jobId:job.id,detailRetry:job.detailRetry?{done:job.detailRetry.done,total:job.detailRetry.total,startedAt:job.detailRetry.startedAt}:null,detailRetryFinishedAt:job.detailRetryFinishedAt,detailRetryTotal:job.detailRetryTotal,canRetryDetails:!['running','paused'].includes(job.status)&&relevantDetails.some(p=>p.detailStatus==='failed'),status:complete?'completed':job.status==='paused'?'paused':job.status==='running'?'running':'partial',startedAt:job.initialStartedAt||job.startedAt,finishedAt:['running','paused'].includes(job.status)?null:job.finishedAt||job.feed?.generatedAt,lastProgressAt:job.lastProgressAt,buyers:group(false),inventory:group(true),members,sources,scopes:scopes.filter(t=>!scopeFinished(t.status)),detailIssues:relevantDetails.filter(p=>p.detailStatus==='failed').map(p=>({id:p.id,title:p.title||p.id,source:p.source,url:p.url||'',reason:p.detailError||'原站資料不足，尚未確認連結有效',attemptedAt:p.detailAttemptedAt||null,attempts:p.detailAttempts??null})),canRetry:storageInterrupted(job)||scopes.some(t=>t.status==='failed'||t.status==='pending'),error:complete?'':[job.error,relevantDetails.some(p=>p.detailStatus==='failed')?'詳細欄位補讀失敗 '+relevantDetails.filter(p=>p.detailStatus==='failed').length+' 筆，請查看下方「待核對物件」'+(relevantDetails.some(p=>p.detailRateLimited)?'。原站限流期間已停止補讀，請等待冷卻後再重試；不要連續執行整批搜尋。':'。可在本報告按「重試失敗物件」只補讀這些刊登。'):''].filter(Boolean).join('；'),legacy:!job.scopeStates};
}

async function pauseBoundary(job){const {pauseRequest}=await BuyerStorage.get('pauseRequest');if(pauseRequest?.id!==job.id)return false;job.status='paused';job.pausedAt=new Date().toISOString();job.active=[];await saveSearch({job});await chrome.alarms.clear('buyer-continue');return true;}
async function pauseBatch(scope){const {job}=await BuyerStorage.get('job');if(!['buyers','inventory'].includes(scope)||job?.kind!=='batch-'+scope||!['running','paused'].includes(job.status))throw Error('目前沒有這一類可暫停的搜尋');if(job.status==='running')await saveSearch({pauseRequest:{id:job.id,at:new Date().toISOString()}});return {jobId:job.id,pausing:job.status==='running'};}
async function resumeBatch(scope){const {job}=await BuyerStorage.get('job');if(!['buyers','inventory'].includes(scope)||job?.kind!=='batch-'+scope||job.status!=='paused')throw Error('目前沒有這一類可繼續的搜尋');await BuyerStorage.remove('pauseRequest');job.pausedMs=(job.pausedMs||0)+Math.max(0,Date.now()-Date.parse(job.pausedAt||new Date().toISOString()));job.status='running';delete job.pauseRequested;job.resumedAt=new Date().toISOString();await saveSearch({job});await resumeAlarm();return {jobId:job.id};}
async function startBatch(scope,forceFresh=false){if(!['buyers','inventory'].includes(scope))throw Error('搜尋類別不正確');const field=scope==='buyers'?'selection':'inventorySelection',saved=await BuyerStorage.get(field),selected=saved[field]||[];if(!selected.length)throw Error(scope==='buyers'?'尚無開啟自動配對的買方':'尚無開啟案件追蹤的庫存');return startSearch(selected.flatMap(s=>s.demands),'batch-'+scope,selected,'','',{forceFresh});}
// A progress refresh is cheap; publishing a feed makes the CRM re-match every member.
const batchPublications=new Map();
function publishBatchVersion(scope,report,now=Date.now()){
 const old=batchPublications.get(scope);
 const boundary=JSON.stringify([report.jobId,report.status,report.phase,!!report.availableCount,
   Object.keys(report.sourceDelivery||{}).sort()]);
 if(!old||old.boundary!==boundary||report.status!=='running'||now-old.at>=60000){
  batchPublications.set(scope,{boundary,at:now,version:report.resultVersion});
 }else report.resultVersion=old.version;
 return report;
}
const batchReports=new Map();
async function batchStatus(scope,cursor){
 if(!['buyers','inventory'].includes(scope))throw Error('搜尋類別不正確');
 const {statusRevision,pauseRequest,jobProgress}=await BuyerStorage.get(['statusRevision','pauseRequest','jobProgress']);
 const revision=statusRevision?[statusRevision,scope].join('|'):undefined;
 if(revision&&cursor===revision)return {scope,revision,unchanged:true};
 const key=scope==='buyers'?'batchBuyerJob':'batchInventoryJob';
 const current=jobProgress||(await BuyerStorage.get('job')).job;
 const busy=['running','paused'].includes(current?.status);
 let cached=batchReports.get(scope);
 if(!cached||current?.kind==='batch-'+scope||!jobProgress){
  const job=(await BuyerStorage.get(key))[key];
  cached={id:job?.id,report:job?buildDailyReport(job):null};
  batchReports.set(scope,cached);
 }
 const report=cached.report?publishBatchVersion(scope,{...cached.report}):null;
 return {pausePending:pauseRequest?.id===cached.id&&report?.status==='running',revision,id:cached.id,
  scope,busy,runningScope:busy?current.kind:null,report};
}

const unmeasuredDailyReport=buildDailyReport;
buildDailyReport=function(job,memberId=''){return timedSearchSync('report',()=>unmeasuredDailyReport(job,memberId));};
