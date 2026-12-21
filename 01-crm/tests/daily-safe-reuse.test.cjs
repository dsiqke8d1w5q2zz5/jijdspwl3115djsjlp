const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('01-crm/tools/buyer-browser/background.js','utf8');
const c=vm.createContext({URL,Date,requestRound:'other',performanceRow:()=>null,sourceLimit:()=>4});
for(const [a,b] of [['function waitingForCoverage','function queuePageRetry'],['function queuePageRetry','function selectableTask'],['function selectableTask','function planSharedScopes'],['function planSharedScopes','function filterTaskRows'],['function detailInputKey','function deferredDetail']]){
 let part=src.slice(src.indexOf(a),src.indexOf(b));
 if(a.includes('selectableTask'))part=part.slice(0,part.indexOf(';}')+2);
 vm.runInContext(part,c);
}
const task={key:'A',source:'sinyi',first:true,url:'https://www.sinyi.com.tw/buy/list/1',keyword:'路',bounds:{price:['',3000],area:['',''],floor:['','']},demands:[{a:1}]};
const narrow={...task,key:'B',bounds:{...task.bounds,price:[1500,2000]},demands:[{a:2}]};
c.planSharedScopes([task,narrow]);assert.equal(task.demands.length,2);
const job={id:'job',twoPhase:true,todo:[narrow]};
assert(c.queuePageRetry(job,task,Error('網路連線逾時')));
const retry=job.todo.pop();assert(!c.selectableTask(retry,[],job));job.todo.push(retry);
assert(!c.selectableTask(narrow,[],job));job.todo.pop();
assert(c.queuePageRetry(job,retry,Error('網路逾時')));assert(!c.queuePageRetry(job,job.todo.pop(),Error('網路逾時')));
for(const err of ['403 逾時','429 網路','驗證逾時','取消讀取失敗','限流逾時'])assert(!c.queuePageRetry(job,task,Error(err)));
assert(c.selectableTask(narrow,[],job));
assert(!c.provenScopeComplete(c.advanceScopeProof(task,{rows:[{id:1}],resultCount:2}),{complete:true}));
assert(c.provenScopeComplete(c.advanceScopeProof(task,{rows:[{id:1}],resultCount:1}),{complete:true}));
for(const source of ['591','sinyi']){
 const p={source,id:source+':1',url:'same',price:1234,address:'新北市板橋區文化路一段',area:21.7,title:'新標題',description:'新廣告',listActive:true},old={...p,price:1250,title:'之前',description:'舊廣告'};
 const v={...old,detailVersion:2,detailInputKey:c.detailInputKey(old),detailCachedAt:Date.now()-86400000,detailStatus:'ok',availability:'available',availabilityUntil:Date.now()+50000,usage:'住宅',buildingType:'華廈',detailRoundId:'yesterday',details591:{price:1250}};
 const t={scheduled:true,roundId:'today'};
 assert(c.recentVerifiedDetail(v,p,t));const m=c.mergeDetail(p,v,t);assert.equal(m.price,1234);assert.equal(m.title,p.title);assert.equal(m.description,p.description);assert.equal(m.details591,undefined);assert.equal(m.usage,'住宅');
 for(const changed of [{area:23},{address:'另一條街'},{floor:2},{listingUsage:'辦公'},{id:'new'}])assert(!c.recentVerifiedDetail(v,{...p,...changed},t));
 assert.equal(c.recentVerifiedDetail({...v,detailCachedAt:Date.now()-2*86400000},p,t),source==='sinyi');
 assert(!c.recentVerifiedDetail({...v,detailCachedAt:Date.now()-7*86400000},p,t));
}
console.log('PASS stable fields, fresh price, structural changes, expiration, retry caps, proof and exclusions');
