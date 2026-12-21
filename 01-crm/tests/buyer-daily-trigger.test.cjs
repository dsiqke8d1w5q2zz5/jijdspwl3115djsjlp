const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const src=fs.readFileSync('01-crm/tools/buyer-browser/background.js','utf8');
const day='2026-12-21',at=h=>Date.parse(day+'T'+h+':00+08:00');
let now=at('03:14'),calls=0,resumes=0,fail=false;
const db={selection:[{demands:[1]}],inventorySelection:[{demands:[2]}],job:{dailyDay:day,scheduled:false,status:'cancelled'}};
class Clock extends Date{static now(){return now}}
const c=vm.createContext({Date:Clock,starting:false,BuyerStorage:{get:async()=>structuredClone(db),set:async x=>Object.assign(db,x),remove:async k=>delete db[k]},saveSearch:async x=>Object.assign(db,x),resumeAlarm:async()=>resumes++,chrome:{runtime:{getManifest:()=>({})},alarms:{get:async()=>null,create:async()=>{}}},startSearch:async(ds,kind,selection,id,date,opts)=>{
 assert.equal(ds.join(','),'1,2');assert.equal(kind,'auto');assert.equal(date,day);assert.equal(opts.scheduled,true);
 if(fail)throw Error('test');
 calls++;db.job={dailyDay:date,scheduled:true,status:'running'};
}});
vm.runInContext(src.slice(src.indexOf('function dailyAlreadyStarted'),src.indexOf('chrome.runtime.onInstalled.addListener(async()=>{await schedule()')),c);
(async()=>{
 await c.schedule();assert.equal(db.dailyPendingDay,undefined);
 db.dailyPendingDay='2026-12-20';assert.equal(await c.startPendingDaily(),false);assert.equal(db.dailyPendingDay,undefined);
 now=at('07:00');assert(await c.queueDueDaily());
 await Promise.all([c.startPendingDaily(),c.startPendingDaily()]);assert.equal(calls,1);
 assert.equal(db.dailyStartedDay,day);assert.equal(db.dailyPendingDay,undefined);
 db.job.status='cancelled';assert.equal(await c.queueDueDaily(),false);
 delete db.dailyStartedDay;assert.equal(await c.queueDueDaily(),false);
 db.job={dailyDay:day,scheduled:false,status:'running'};
 await c.queueDueDaily();assert.equal(await c.startPendingDaily(),false);
 db.job.status='paused';assert.equal(await c.startPendingDaily(),false);assert.equal(db.dailyPendingDay,day);
 db.job.status='cancelled';assert(await c.startPendingDaily());assert.equal(calls,2);
 delete db.dailyStartedDay;db.job={dailyDay:day,status:'completed'};
 now=at('09:42');await c.schedule();assert.equal(db.dailyPendingDay,day);assert(resumes>0);
 fail=true;assert.equal(await c.startPendingDaily(),false);assert.equal(db.dailyStartedDay,undefined);assert.equal(db.dailyPendingDay,day);
 fail=false;assert(await c.startPendingDaily());assert.equal(calls,3);
 db.job={dailyDay:day,scheduled:false};assert.equal(await c.queueDueDaily(),false);
 console.log('PASS daily scheduling');
})().catch(e=>{console.error(e);process.exitCode=1});
