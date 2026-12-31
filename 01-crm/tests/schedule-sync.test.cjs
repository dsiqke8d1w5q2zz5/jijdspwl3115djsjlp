const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.env.CRM_TEST_HTML || require('node:path').join(__dirname,'../index.html'),'utf8');const section=(start,end)=>{
 const a=html.indexOf(start),b=html.indexOf(end,a+1);
 assert(a>=0&&b>a,start);
 return html.slice(a,b);
};
const src=[
 fs.readFileSync(require('node:path').join(__dirname,'../crm-data.js'),'utf8'),
 section('function validCustomers(', '\ntry {'),
 section('var RENAME_MAP =', '\nmigrateDB(); bindTenantKeys(DB);'),
 section('function clientFields(', '\nstartAutoCheck();')
].join('\n');
function setup(db=[],storage=new Map()){const scripts=[],timers=[],status={textContent:'',innerHTML:''};const body={appendChild(s){s.parentNode=body;scripts.push(s)},removeChild(s){s.parentNode=null}};
 let seq=0;const c={DB:db,uid:()=>String(++seq),crmReadBlocked:false,crmDisk:storage.get('reCRM')||null,CRMErrors:{record:console.error},rebuildDbMap(){},showMsg(){},Event,dispatchEvent(){},console,JSON,Date,URLSearchParams,Blob,navigator:{onLine:true},CLOUD_URL:'https://example.test/cloud',localStorage:{setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)||null,removeItem:k=>storage.delete(k)},document:{querySelector:()=>null,hidden:false,body,createElement:()=>({remove(){this.parentNode=null}}),getElementById:()=>status,addEventListener(){}},setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length},clearTimeout(){},setInterval(){},clearInterval(){},showToast(){},render(){},migrateDB(){},mergeCheckIn(){},getCheckInData:()=>({}),_perfRecords:[],_perfLoaded:true,_templates:[],_signingTemplates:[],_otherTemplates:[],_otplLoaded:true,_syncTimer:null};c.alert=()=>{};c.window=c;c.addEventListener=()=>{};c.fetch=async()=>{};vm.createContext(c);vm.runInContext(fs.readFileSync('01-crm/vendor/lz-string-1.5.0.min.js','utf8'),c);vm.runInContext(fs.readFileSync('01-crm/customer-storage.js','utf8'),c);vm.runInContext(src,c);
 return {c,storage,scripts,timers,status,reply(data){const script=scripts.at(-1),name=new URL(script.src).searchParams.get('callback');c[name](data)}};
}

function installSave(e){e.c._lastSyncJSON=JSON.stringify(e.c.DB);}
const row=()=>({id:'client',name:'測試客戶',updatedAt:'2026-09-01',schedules:[]});
const item=id=>({id,date:'2026-09-28',time:'10:00',memo:id,updatedAt:'2026-09-27T01:00:00Z'});
test('client save durably queues upload before delayed timer and survives restart',()=>{const e=setup([row()]);installSave(e);e.c.DB[0].schedules.push(item('phone'));e.c.persist();assert(e.c._crmHasPending());assert(e.timers.some(t=>t.ms===3000));const reopened=setup(JSON.parse(e.storage.get('reCRM')),e.storage);let uploads=0;reopened.c.autoSync=()=>uploads++;reopened.c.startAutoCheck();reopened.timers.find(t=>t.ms===2000).fn();assert.equal(uploads,1);});
test('immediate save while another upload runs retains pending flag',()=>{const e=setup([row()]);installSave(e);e.c._syncInFlight=true;e.c.DB[0].schedules.push(item('phone'));e.c.persistAndSyncNow();assert(e.c._crmHasPending());assert.equal(e.scripts.length,0);});
test('old stranded phone schedule is recovered and merged with desktop schedule',()=>{const local=row();local.schedules=[item('phone')];const e=setup([local]);const remote=row();remote.schedules=[item('desktop')];e.c.autoFetchCloud(true);e.reply([remote]);assert.deepEqual(Array.from(e.c.DB[0].schedules,x=>x.id).sort(),['desktop','phone']);assert(e.c._crmHasPending());assert(e.timers.some(t=>t.ms===500));assert.match(e.status.textContent,/待上傳/);});
test('download-only schedule does not trigger unnecessary upload',()=>{const e=setup([row()]);const remote=row();remote.schedules=[item('desktop')];e.c.autoFetchCloud(true);e.reply([remote]);assert.equal(e.c._crmHasPending(),false);});
test('two isolated devices retain both client schedules through upload and download',()=>{const phone=setup([row()]),desktop=setup([row()]);installSave(phone);phone.c.DB[0].schedules.push(item('phone'));phone.c.persistAndSyncNow();const cloud=row();cloud.schedules=[item('desktop')];phone.reply([cloud]);const uploaded=structuredClone(phone.c._expectedCloudData);assert.equal(uploaded.find(x=>x.id==='client').schedules.length,2);phone.c.verifySyncResult(phone.status);phone.reply(uploaded);assert(!phone.c._crmHasPending());desktop.c.autoFetchCloud(true);desktop.reply(uploaded);assert.deepEqual(Array.from(desktop.c.DB[0].schedules,x=>x.id).sort(),['desktop','phone']);assert(!desktop.c._crmHasPending());});
test('failed local save does not queue nonexistent data',()=>{const e=setup([row()]);installSave(e);e.c._safeSetItem=()=>false;assert.equal(e.c.persistAndSyncNow(),false);assert(!e.c._crmHasPending());});

test('failed save preserves earlier pending changes',()=>{
 const e=setup([row()]);installSave(e);e.c._crmMarkPending();
 e.c._safeSetItem=()=>false;
 assert.equal(e.c.persistAndSyncNow(),false);
 assert(e.c._crmHasPending());
});
test('metadata and customer rows survive concurrent schedule updates',()=>{
 const local=row();local.schedules=[{...item('one'),memo:'帶看',linkedPropertyKey:'one'}];
 const e=setup([local]),remote=row();remote.schedules=[{...item('two'),memo:'帶看',linkedPropertyKey:'two'}];
 e.c.autoFetchCloud(true);
 e.reply([remote,{__perfRecords:true,records:[{client:'mock'}]},{__templates:true,items:[]}]);
 assert.equal(e.c.DB.length,1);
 assert.equal(e.c.DB[0].schedules.length,2);
 assert.equal(e.c._perfRecords[0].client,'mock');
});

test('mobile save begins a merge immediately rather than waiting for a suspended timer',()=>{
 const e=setup([row()]);installSave(e);e.c.matchMedia=()=>({matches:true});
 e.c.DB[0].schedules.push(item('phone'));assert(e.c.persist());
 assert(e.c._crmHasPending());assert.equal(e.scripts.length,1);
 assert.match(e.status.innerHTML,/同步中/);assert.equal(e.c._syncInFlight,true);
});
test('mobile resumes pending upload offline and after background, with no concurrent cloud read',()=>{
 const e=setup([row()]);installSave(e);e.c._crmMarkPending();
 e.c.document.hidden=true;e.c.navigator.onLine=false;e.c.resumeCloud();assert.equal(e.scripts.length,0);
 e.c.navigator.onLine=true;e.c.resumeCloud();assert.equal(e.scripts.length,1);
 e.c.document.hidden=false;e.c.resumeCloud();assert.equal(e.scripts.length,1);
});
test('manual sync reads only when clean and merges before upload when pending',()=>{
 const clean=setup([row()]);let reads=0,pushes=0;clean.c.autoFetchCloud=()=>reads++;clean.c.autoSync=()=>pushes++;
 clean.c.manualCloudSync();assert.equal(reads,1);assert.equal(pushes,0);
 clean.c._crmMarkPending();clean.c.manualCloudSync();assert.equal(reads,1);assert.equal(pushes,1);
});
test('mobile menu shows sync status and safe grouped actions, excludes Windows installer',()=>{
 const menu=html.slice(html.indexOf('<div class="mobile-setting-menu"'),html.indexOf('</header>',html.indexOf('<div class="mobile-setting-menu"')));
 assert.match(menu,/id="mobileCloudState"/);assert.match(menu,/manualCloudSync\(\)/);
 for(const action of ['ScheduleReminders.settings','CRMPrivacy.lockAll','CRMPrivacy.settings','openTrash','exportCSV','csvImportInput2','cloudRestore','runDataCheck','cleanupDuplicateSchedules','DailySearchNotice.openDiagnostics','clearCache'])assert(menu.includes(action),action);
 assert.doesNotMatch(menu,/BuyerHelperUpdate/);
 assert.match(html,/if\(!menu.contains\(e.target\)\)closeMobileSetting/);
});
test('manual reload blocks pending data before clearing caches',()=>{
 const e=setup([row()]);e.c._crmMarkPending();let notice=false;e.c.showToast=()=>notice=true;
 vm.runInContext(section('function doClearCache()', '\n// ── 卡片更多選單'),e.c);
 e.c.doClearCache();assert.equal(notice,true);assert(e.c._crmHasPending());
});
