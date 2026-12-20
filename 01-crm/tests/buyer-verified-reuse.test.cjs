const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const root='01-crm/tools/buyer-browser/',src=fs.readFileSync(root+'background.js','utf8');
const store={},c=vm.createContext({URL,Date,BuyerStorage:{get:async()=>store},searchMetrics:{detailsDeferred:0,detailsReused:0}});
vm.runInContext(fs.readFileSync(root+'match-engine.js','utf8'),c);
for(const name of ['flushDetailCache','rememberVerified','filterTaskRows','enrich591','enrichSinyi']){
 const start=src.search(new RegExp('(?:async )?function '+name+'[(]'));
 const end=src.slice(start+1).search(/\n(?:async )?function /);
 vm.runInContext(src.slice(start,start+1+end),c);
}
vm.runInContext(src.slice(src.indexOf('function detailInputKey'),src.indexOf('async function enrichSinyi')),c);
c.saveSearch=async values=>Object.assign(store,structuredClone(values));
vm.runInContext(fs.readFileSync(root+'read591.js','utf8'),c);
const list=c.CRM591List.parse({status:1,data:{total:1,page:'',house_list:[{houseid:123,title:'sample',address:'test',kind:1,price:1100,area:25,build_purpose:'住家用',shape_name:'公寓'}]}},{},{url:'https://sale.591.com.tw/',offset:0});
assert.equal(list.rows[0].listingUsage,'住家用');
assert.equal(list.rows[0].type,'公寓');
(async()=>{
for(const source of ['591','sinyi']){
 const is591=source==='591',p={source,id:source+':123',price:1100,type:'公寓',listActive:true,url:is591?'https://sale.591.com.tw/home/house/detail/2/123.html':'https://www.sinyi.com.tw/buy/house/123'};
 const now=Date.now(),v={detailVersion:2,availability:'available',availabilityUntil:now+60000,detailStatus:'ok',detailRoundId:'old',detailCachedAt:now-86400000,detailInputKey:c.detailInputKey(p),usage:'住宅',buildingType:'公寓'};
 const task={source,scheduled:true,deferDetails:true,demands:[{matchCriteria:{searchPurpose:'住宅'}}]};
 let i=0;
 async function run(changes={},fields={},opts={}){
 store[is591?'detailCache':'searchDetails_sinyi']={[p.id]:{...v,...changes}};
 const result=await c[is591?'enrich591':'enrichSinyi'](null,{rows:[{...p,...fields}]},{...task,roundId:source+(++i),...opts});
 return result.rows[0]?.detailStatus;
 }
 const enrich=c[is591?'enrich591':'enrichSinyi'];
 const page=async roundId=>(await enrich(null,{rows:[{...p}]},{...task,roundId})).rows[0];
 const pending=await page(source+'first');
 assert.equal(pending.detailStatus,'pending');
 const chunk={};
 await c.rememberVerified([{...pending,rooms:2}],[{...v,id:p.id,detailInputKey:undefined}],{id:source+'first'},chunk);
 await c.flushDetailCache(chunk);
 const saved=store[is591?'detailCache':'searchDetails_sinyi'][p.id];
 saved.detailCachedAt-=86400000;
 assert.equal((await page(source+'second')).detailStatus,'ok');
 assert.equal(await run(),'ok');
 assert.equal(await run({},{listingUsage:'changed'}),'pending');
 for(const change of [{detailCachedAt:now-36*3600000},{detailStatus:'failed'},{availability:'unavailable'},{usage:''},{buildingType:''}])assert.equal(await run(change),'pending');
 assert.equal(await run({},{price:1101}),'pending');
 assert.equal(await run({},{},{scheduled:false}),'pending');
 if(is591){for(const availabilityUntil of [undefined,now-1])assert.equal(await run({availabilityUntil}),'pending')}
 else {assert.equal(await run({},{listActive:false}),'pending');assert.equal(await run({},{},{demands:[{matchCriteria:{types:['公寓']}}]}),undefined)}
}
})().catch(e=>{console.error(e);process.exitCode=1});
