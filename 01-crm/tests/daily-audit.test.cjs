const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),crypto=require('crypto');
const source=fs.readFileSync('01-crm/tools/buyer-browser/background.js','utf8');
function harness(){const store={},tabs=new Map([[900,{id:900,url:'https://www.sinyi.com.tw/buy/',active:true}]]),closed=[];let id=0;const c=vm.createContext({console,URL,crypto,structuredClone,setTimeout:(f,ms)=>setTimeout(f,ms===1500?0:ms),clearTimeout,importScripts(){},BuyerMatchEngine:{mergeListingFields:(a,b)=>({...a,...b}),isParkingOnly:()=>false,searchScope:()=>({})},BuyerStorage:{get:async k=>k===null?structuredClone(store):Object.fromEntries((Array.isArray(k)?k:[k]).map(k=>[k,structuredClone(store[k])])),set:async v=>Object.assign(store,structuredClone(v)),remove:async k=>{for(const x of Array.isArray(k)?k:[k])delete store[x];}},chrome:{tabs:{create:async o=>{const tab={id:++id,...o};tabs.set(id,tab);return tab;},get:async id=>{await new Promise(r=>setTimeout(r,1));if(!tabs.has(id))throw Error('gone');return {...tabs.get(id)};},update:async(id,o)=>Object.assign(tabs.get(id),o),remove:async id=>{closed.push(id);tabs.delete(id);}},scripting:{executeScript:async()=>[]},runtime:{onMessage:{addListener(){}},onInstalled:{addListener(){}},onStartup:{addListener(){}}},alarms:{create:async()=>{},clear:async()=>{},onAlarm:{addListener(){}}}}});vm.runInContext(source,c);c.flushSearchMetrics=async()=>{};c.resumeAlarm=async()=>{};c.delay=async()=>{};return {c,store,tabs,closed};}
(async()=>{
const make=(lo,hi,source='sinyi')=>({key:source+lo,city:'新北市',district:'板橋區',source,keyword:'文化路',url:source==='591'?'https://sale.591.com.tw/?regionid=3&price='+lo+'_'+hi:source==='sinyi'?'https://www.sinyi.com.tw/buy/list/220-zip/'+lo+'-'+hi+'-price/default-desc/1':'https://buy.yungching.com.tw/list/area/'+lo+'-'+hi+'_price',bounds:{price:[String(lo),String(hi)],area:['',''],floor:['','']},first:true,visited:[],lastIds:[],demands:[{lo,hi}]});
const {c}=harness();
for(const src of ['591','sinyi','yungching']){
 const a=make(1100,1600,src),b=make(1500,1900,src),d=make(2000,3000,src),other={...make(1350,2500,src),district:'中和區'};
 const url=a.url;
 c.planSharedScopes(c.combinePriceScopes([a,b,d,other]));
 assert(a.url.includes(src==='591'?'1100_1900':'1100-1900'));assert.deepEqual([...a.covers],[b.key]);assert.equal(c.originalScope(a).url,url);
}
function init(h){
 const todo=h.c.planSharedScopes(h.c.combinePriceScopes([make(1100,1600),make(1500,1900)]));
 h.store.job={id:'x',status:'running',kind:'auto',twoPhase:true,listPhaseFinishedAt:new Date().toISOString(),startedAt:new Date().toISOString(),todo,sources:{},listings:{},seen:{},selection:[],demands:[],pages:0,scanned:0,scopeStates:{}};
}

for(const recover of [true,false]){
 const h=harness();init(h);const j=h.store.job;
 j.todo=[make(1000,2000)];j.todo[0].visited=[];j.todo[0].lastIds=[];j.totalScopes=1;j.doneScopes=0;
 h.c.initRunPerformance(j);
 let reads=0;
 h.c.readWithDeadline=async t=>({rows:[],page:1,total:1,resultCount:++reads===2&&recover?0:2,complete:true});
 await h.c.runChunk();
 const job=h.store.job,stat=job.performance.sources.sinyi;
 assert.equal(reads,2,job.error);assert.equal(stat.auditRetries,1);
 assert.equal(stat.auditRecovered||0,+recover);
 assert.equal(stat.auditFailed||0,+!recover);
 assert.equal(job.sources.sinyi.completedScopes,+recover);
}
const task={visited:['a'],url:'b',proof:{ids:['a'],reported:2,total:2}};
assert.match(c.auditPage(task,{page:3},{total:3}),/不連續/);
assert.match(c.auditPage(task,{page:2,complete:true},{total:3}),/原站共/);
assert.equal(c.retryCheckpoint(task).url,'b');
assert.equal(c.retryCheckpoint({...task,restartScope:true}).url,'a');
assert.equal(c.retryCheckpoint(task).proof.ids.length,1);
console.log('PASS scope repair, persistent gap, page jumps, checkpoints');
})().catch(e=>{console.error(e);process.exitCode=1});
