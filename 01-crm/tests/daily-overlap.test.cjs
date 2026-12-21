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
for(const proven of [true,false]){
 const h=harness();init(h);let n=0;
 h.c.readWithDeadline=async t=>({rows:[],complete:true,resultCount:++n===1&&!proven?null:0});
 await h.c.runChunk();assert.equal(h.store.job.status,'completed',h.store.job.error);assert.equal(n,proven?1:3);assert.equal(h.store.job.doneScopes,2);
}
const h=harness();init(h);h.c.navigator={onLine:true};
h.c.readWithDeadline=async task=>{h.c.navigator.onLine=false;return {rows:[{id:'1',source:'sinyi'}],complete:false,next:task.url.slice(0,-1)+'2',resultCount:2}};
await h.c.runContinuous();assert(h.store.job.offlineSince);assert.equal(h.store.job.pages,1);assert.equal(h.store.job.status,'running');
const restarted=harness();Object.assign(restarted.store,structuredClone(h.store));
let pages=[];restarted.c.readWithDeadline=async t=>{pages.push(t.url);return {rows:[{id:'2',source:'sinyi'}],complete:true,resultCount:2}};
await restarted.c.runContinuous();assert.equal(pages.length,1);assert(pages[0].endsWith('/2'));assert.equal(restarted.store.job.status,'completed');assert.equal(restarted.store.job.pages,2);
c.BuyerMatchEngine.evaluate=(_,p)=>({status:p.exclude?'excluded':'pending',pending:Array(p.missing||0)});
const ranked=c.prioritizeDetails([{id:'same'},{id:'new',discovery:'new',missing:2},{id:'match',discovery:'new',missing:1},{id:'down',price:99,previousPrice:100},{id:'excluded',exclude:true}],[{}]);
assert.equal(ranked.map(x=>x.id).join(','),'down,match,new,same');
const job={status:'completed',scheduled:true,dailyDay:'2026-12-21',startedAt:'2026-12-21T07:00:00+08:00',finishedAt:'2026-12-21T08:00:00+08:00',performance:{sources:{sinyi:{detailChecks:32}},workload:'same',scopeCount:10}};
const a={};await c.compareDailyRun(job,a);await c.BuyerStorage.set(a);job.dailyDay='2026-12-22';job.finishedAt='2026-12-21T07:55:00+08:00';job.performance.sources.sinyi.detailChecks=25;
await c.compareDailyRun(job,{});assert.equal(job.performance.comparison.wallDelta,-300000);assert.equal(job.performance.comparison.detailDelta,-7);assert(job.performance.comparison.same);
job.performance.workload='changed';await c.compareDailyRun(job,{});assert(!job.performance.comparison.same);
console.log('PASS overlap, count fallback, offline checkpoint + new worker, ordering and comparison');
})().catch(e=>{console.error(e);process.exitCode=1});