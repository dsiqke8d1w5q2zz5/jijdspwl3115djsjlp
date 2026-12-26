(function(root){
'use strict';
const cache=new Map(),versions=new Map(),rowCache=new Map(),loaded=new Set();let database,writeQueue=Promise.resolve(),failure='';
const empty=()=>({items:{},runs:[]}),stamp=v=>Date.parse(v)||0;
const normalize=p=>{const row=root.BuyerMatchEngine.normalizeListing?root.BuyerMatchEngine.normalizeListing(p):{...p};if(row.notInLatest&&!row.absenceEvidence)row.notInLatest=false;return row;};
function db(){return database||(database=new Promise((resolve,reject)=>{const r=indexedDB.open('crm-buyer-results',1);r.onupgradeneeded=()=>r.result.createObjectStore('buyers');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);}));}
function merge(a=empty(),b=empty()){
 const items={...a.items};for(const raw of Object.values(b.items||{})){const p=normalize(raw),old=items[p.id];if(!old||stamp(p.seenAt)>=stamp(old.seenAt))items[p.id]=root.BuyerMatchEngine.mergeListingFields(old,p);}
 const runs=[...(b.runs||[]),...(a.runs||[])].filter((r,i,all)=>r&&typeof r.at==='string'&&Array.isArray(r.sources)&&all.findIndex(x=>x?.key===r.key)===i).sort((x,y)=>stamp(y.at)-stamp(x.at)).slice(0,30);
 return {items,runs};
}
async function ready(ids,refresh=false){ids=ids.filter(id=>refresh||!loaded.has(String(id)));if(!ids.length)return;const d=await db();await Promise.all(ids.map(id=>new Promise((resolve,reject)=>{id=String(id);const r=d.transaction('buyers').objectStore('buyers').get(id);r.onsuccess=()=>{cache.set(id,merge(cache.get(id),r.result));rowCache.delete(id);loaded.add(id);resolve();};r.onerror=()=>reject(r.error);})));}
function notify(id){root.dispatchEvent?.(new CustomEvent('crm:buyer-results-updated',{detail:id}));}
const insideWorker=typeof WorkerGlobalScope!=='undefined'&&root instanceof WorkerGlobalScope;
const channel=!insideWorker&&typeof BroadcastChannel==='function'?new BroadcastChannel('crm-buyer-results'):null;
if(channel)channel.onmessage=async e=>{const id=String(e.data);if(cache.has(id)){try{await writeQueue;await ready([id],true);notify(id);}catch{}}};
// Read and apply each operation in the same read/write transaction. IndexedDB serializes tabs.
function save(id,apply,announce=true){id=String(id);const version=(versions.get(id)||0)+1;versions.set(id,version);writeQueue=writeQueue.catch(()=>{}).then(async()=>{const d=await db();let value;await new Promise((resolve,reject)=>{const tx=d.transaction('buyers','readwrite'),store=tx.objectStore('buyers'),request=store.get(id);request.onsuccess=()=>{try{value=apply(merge(empty(),request.result));store.put(value,id);}catch(e){reject(e);tx.abort();}};tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('儲存取消'));});cache.set(id,versions.get(id)===version?value:merge(value,cache.get(id)));rowCache.delete(id);failure='';if(announce)notify(id);setTimeout(()=>channel?.postMessage(id),0);}).catch(e=>{failure='配對結果未能保存：'+e.message;root.dispatchEvent?.(new CustomEvent('crm:buyer-storage-error',{detail:failure}));});return writeQueue;}
function state(id){id=String(id);if(!cache.has(id))cache.set(id,empty());return cache.get(id);}
function applyFeed(s,c,feed,observedAt,ids){const at=feed.generatedAt||observedAt,ds=c.bDemands?.length?c.bDemands:[c];
 const scope=root.BuyerMatchEngine.searchScope(ds),scoped=feed.searchScopes?.[String(c.id)]===scope;
 const incomingIds=ids||new Set(feed.listings.map(p=>p.id)),covered=new Set((feed.sources||[]).filter(x=>x.status==='ok').map(x=>x.id));for(const old of Object.values(s.items)){if(scoped&&!feed.incremental&&old.searchScope===scope&&covered.has(old.source)&&!incomingIds.has(old.id)&&stamp(at)>Math.max(stamp(old.seenAt),stamp(old.detailCheckedAt))){old.notInLatest=true;old.absenceEvidence={scope,at};}}
 for(const raw of feed.listings){let p=normalize(raw);if(!p.id)continue;const old=s.items[p.id];p=root.BuyerMatchEngine.mergeListingFields(old,p,at);const interesting=ds.some(d=>root.BuyerMatchEngine.evaluate(d,p).status!=='excluded');if(!old&&!interesting&&!feed.includeExcluded)continue;
  const seenAt=p.seenAt||at,eventAt=new Date(Math.max(stamp(observedAt),stamp(seenAt))).toISOString();if(old&&stamp(seenAt)<Math.max(stamp(old.seenAt||old.firstMatchedAt),stamp(old.absenceEvidence?.at)))continue;
  const previousPrice=old?.price>0?old.price:old?.lastKnownPrice??(!old&&Number(p.previousPrice)>0?Number(p.previousPrice):undefined);
  if(!old&&previousPrice>0)p.priorPriceOnly=true;
  const priceChanged=previousPrice>0&&p.price>0&&p.price!==previousPrice,dropped=priceChanged&&p.price<previousPrice;
  Object.assign(p,root.BuyerMatchEngine.quoteHistory(old,p,seenAt));
  const detailKeys=['usage','usageEvidence','buildingType','type','elevator','rooms','availability','availabilityReason','detailCheckedAt'];if(old?.detailCheckedAt&&stamp(old.detailCheckedAt)>stamp(p.detailCheckedAt||p.seenAt||at)){for(const key of detailKeys)if(key in old)p[key]=old[key];}if(old?.availability==='unavailable'&&p.availability==='available'&&stamp(p.detailCheckedAt)>stamp(old.detailCheckedAt||old.seenAt))p.relistedAt=p.detailCheckedAt;
  s.items[p.id]={...old,...p,notInLatest:false,absenceEvidence:null,searchScope:scoped?scope:old?.searchScope,firstMatchedAt:old?.firstMatchedAt||(interesting?eventAt:undefined),seenAt,priceDroppedAt:dropped?eventAt:priceChanged?undefined:old?.priceDroppedAt,priceBeforeDrop:dropped?previousPrice:priceChanged?undefined:old?.priceBeforeDrop};
 }
 const key=at+'|'+(feed.sources||[]).map(x=>x.id+':'+x.status).join(',');
 if(!feed.incremental&&!s.runs.some(x=>x.key===key))s.runs.unshift({key,at,total:feed.listings.length,sources:feed.sources||[]});
 s.runs.sort((a,b)=>stamp(b.at)-stamp(a.at));s.runs=s.runs.slice(0,30);return s;
}
// Exact replay detection, bounded to 64 MB. Do not infer equality from dates alone:
// a source may correct a field without changing its batch timestamp.
const appliedInputs=new Map();let appliedBytes=0;
function forgetInput(key){const old=appliedInputs.get(key);if(old){appliedBytes-=key.length*2;appliedInputs.delete(key);}}
function rememberInput(serialized,key){ if(serialized.length*2<=64*1024*1024){if(!appliedInputs.has(serialized)){appliedInputs.set(serialized,new Set());appliedBytes+=serialized.length*2;}appliedInputs.get(serialized).add(key);while(appliedBytes>64*1024*1024||appliedInputs.size>32)forgetInput(appliedInputs.keys().next().value);}}
// Only share an immutable snapshot inside a single import, not across edits.
function ingest(c,feed,batch){
 // Inventory transaction history is not part of a buyer feed. Never clone/serialize it per buyer.
 const original=feed;feed=buyerFeed(feed);
 const id=String(c.id),scope=root.BuyerMatchEngine.searchScope(c.bDemands?.length?c.bDemands:[c]),key=JSON.stringify([id,scope]),prepared=batch?.get(original),serialized=prepared?.serialized??JSON.stringify(feed);
 if(!failure&&appliedInputs.get(serialized)?.has(key))return null;
 const snapshot=prepared||{input:structuredClone(feed),serialized,ids:new Set(feed.listings.map(p=>p.id))};
 if(batch&&!prepared)batch.set(original,snapshot);
 const input=snapshot.input,buyer={id:c.id,bDemands:structuredClone(c.bDemands?.length?c.bDemands:[c])},at=new Date().toISOString(),apply=s=>applyFeed(s,buyer,input,at,snapshot.ids);rowCache.delete(id);const s=apply(state(id));
 rememberInput(serialized,key);
 save(id,apply).then(()=>{if(failure)appliedInputs.get(serialized)?.delete(key);});return s;
}
function rows(c){const id=String(c.id),s=state(id),snapshots=c.buyerMatching?.snapshots,prior=rowCache.get(id);if(prior?.items===s.items&&prior.snapshots===snapshots)return prior.rows;const rows=Object.values({...snapshots,...s.items}).map(normalize);rowCache.set(id,{items:s.items,snapshots,rows});return rows;}
function backup(c){return {schema:1,buyerId:c.id,exportedAt:new Date().toISOString(),results:state(c.id),tracking:c.buyerMatching||{}};}
function restore(c,backup){if(backup?.schema!==1||String(backup.buyerId)!==String(c.id)||!backup.results?.items||!Array.isArray(backup.results.runs))throw Error('備份格式或買方不符');const incoming=Object.values(backup.results.items);if(incoming.some(p=>!p||typeof p.id!=='string'||!/^(yungching|sinyi|591|rakuya|leju):.{1,200}$/.test(p.id)))throw Error('物件編號不正確');for(const keys of appliedInputs.values())for(const key of keys)if(JSON.parse(key)[0]===String(c.id))keys.delete(key);const data=structuredClone(backup.results),apply=s=>merge(s,data);rowCache.delete(String(c.id));cache.set(String(c.id),apply(state(c.id)));return save(c.id,apply,false);}
function applyChecks(c,checks){const apply=s=>{for(const check of checks){const old=s.items[check.id];if(old&&stamp(check.detailAttemptedAt||check.detailCheckedAt)>stamp(old.detailAttemptedAt||old.detailCheckedAt)){if(check.detailStatus==='failed'){if(check.availability==='unknown'&&old.availability!=='unavailable')old.availability='unknown';old.detailAttemptedAt=check.detailAttemptedAt;old.detailStatus='failed';old.detailError=check.detailError;old.detailFailures=(old.detailFailures||0)+1;old.detailRetryAt=new Date(stamp(check.detailAttemptedAt)+(old.detailFailures===1?60000:old.detailFailures===2?180000:900000)).toISOString();continue;}if(old.availability==='unavailable'&&check.availability==='available'&&stamp(check.detailCheckedAt)>stamp(old.detailCheckedAt||old.seenAt))old.relistedAt=check.detailCheckedAt;
 old.detailFailures=0;old.detailRetryAt=null;old.detailStatus='ok';old.detailError='';Object.assign(old,root.BuyerMatchEngine.mergeListingFields(old,check,check.detailCheckedAt));if(check.availability==='available'){old.notInLatest=false;old.stale=false;}}}return s;};rowCache.delete(String(c.id));apply(state(c.id));return save(c.id,apply);}
// Use only in the dedicated import worker. Never issue concurrent writes for a buyer.
async function commit(buyer,feed,at,ids){
 const id=String(buyer.id);
 await save(id,current=>applyFeed(current,buyer,feed,at,ids),false);
 if(failure)throw Error(failure);
 const result=cache.get(id);cache.delete(id);
 return result;
}
function buyerFeed(feed){return Object.fromEntries(['generatedAt','searchScopes','incremental','sources','listings','includeExcluded'].filter(k=>k in feed).map(k=>[k,feed[k]]));}
// Keep a bounded content fingerprint instead of retaining the entire JSON for each round.
async function feedKey(feed){
 const json=JSON.stringify(feed);
 if(!root.crypto?.subtle)return json;
 try{
  const bytes=await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode(json));
  return 'sha256:'+Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
 }catch{return json;}
}
function importSession(feed){
 if(typeof Worker==='undefined'||!Array.isArray(feed?.listings)||feed.listings.length<100)return null;
 feed=buyerFeed(feed);
 let worker;
 try{
  worker=new Worker('buyer-import-worker.js?v=20261226net1');
  worker.postMessage({feed});
 }catch{worker?.terminate();return null;}
 const fingerprint=feedKey(feed);
 let broken=false;
 const workerFailed=e=>{
  e.preventDefault?.();
  if(!broken)root.CRMErrors?.record('買方背景匯入',e.message||'背景匯入中斷，改用頁面處理',e.filename,e.lineno,e.colno);
  broken=true;
 };
 worker.onerror=workerFailed;
 return {
  close:()=>worker.terminate(),
  async apply(c){
   const id=String(c.id),ds=c.bDemands?.length?c.bDemands:[c];
   const key=JSON.stringify([id,root.BuyerMatchEngine.searchScope(ds)]),serialized=await fingerprint;
   if(!failure&&appliedInputs.get(serialized)?.has(key))return false;
   if(broken)return null;
   const buyer={id:c.id,bDemands:structuredClone(ds)},at=new Date().toISOString();
   const version=(versions.get(id)||0)+1;versions.set(id,version);
   const write=writeQueue.then(()=>new Promise((resolve,reject)=>{
    if(broken){reject(Error('背景匯入中斷'));return;}
    const timer=setTimeout(()=>reject(Error('背景匯入逾時')),60000);
    worker.onerror=worker.onmessageerror=e=>{workerFailed(e);clearTimeout(timer);reject(Error('背景匯入未完成'));};
    worker.onmessage=({data})=>{clearTimeout(timer);if(data.error)reject(Error(data.error));else resolve(data.result);};
    worker.postMessage({buyer,at});
   })).then(value=>{
    cache.set(id,versions.get(id)===version?value:merge(value,cache.get(id)));
    rowCache.delete(id);failure='';
    if(versions.get(id)===version)rememberInput(serialized,key);
    notify(id);channel?.postMessage(id);return true;
   }).catch(()=>{broken=true;worker.terminate();return null;});
   writeQueue=write.then(()=>{});return write;
  }
 };
}
root.BuyerResults={...(insideWorker?{commit}:{}),importSession,applyChecks,ready,restore,ingest,rows,state,backup,flush:()=>writeQueue,error:()=>failure};
})(globalThis);
