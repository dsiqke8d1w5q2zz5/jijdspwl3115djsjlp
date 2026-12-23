const assert=require('assert/strict'),fs=require('fs'),path=require('path'),{chromium}=require(process.env.PLAYWRIGHT_MODULE);
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});try{const p=await b.newPage({viewport:{width:1440,height:1000}}),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('https://**/*',r=>r.request().url().includes('buyer-feed.json')?r.fulfill({json:{schema:1,generatedAt:new Date().toISOString(),sources:[],listings:[]}}):r.abort());await p.route('http://localhost:43123/**',r=>{const f=path.resolve('01-crm','.'+new URL(r.request().url()).pathname);if(f.endsWith('inventory-transactions.json'))return r.fulfill({json:{schema:1,generatedAt:new Date().toISOString(),sources:[{id:'moi',status:'ok'}],listings:[]}});if(!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.js')?'text/javascript':'text/css'});});await p.addInitScript(()=>{window.invCalls=[];window.invJob=null;addEventListener('message',e=>{if(e.data?.channel!=='CRM_BUYER_REQUEST'||['dailyStatus','dailyRetry'].includes(e.data.type))return;const {id,type,payload}=e.data;invCalls.push({type,payload});if(type==='cancel'&&invJob)invJob.status='cancelled';let result=type==='hello'?{version:3,extensionVersion:'1.2.14'}:type==='inventorySync'||type==='sync'?{saved:payload.length}:type==='progress'?{job:invJob}:type==='last'?{inventoryFeeds:{}}:type==='buyerVerify'?{checks:payload.rows.map(p=>({id:p.id,...(['yungching:7417941','591:20734577'].includes(p.id)?{usage:'住家用',usageEvidence:'法定用途',availability:'available'}:{})}))}:type==='inventorySearch'?{jobId:'test'}:{};postMessage({channel:'CRM_BUYER_RESPONSE',id,result},location.origin);});});await p.goto('http://localhost:43123/index.html');







await p.evaluate(()=>{const d=new Date();d.setDate(d.getDate()+5);const end=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');window.testEnd=end;DB=[{id:'owner',name:'測試長姓名客戶',types:['庫存屋主','房東'],contractEnd:end,community:'舊資料不應重複',sProperties:[{inventoryKey:'one',community:'土地',addr:'新北市板橋區非常長的測試地址一段123巷456弄789號123樓',contractEnd:end},{inventoryKey:'two',community:'土地',addr:'第二個地址',contractEnd:end},{inventoryKey:'archived',spArchived:'1',contractEnd:end}],rProperties:[{}, {propertyKey:'r1',rCommunity:'租案',rAddr:'租案第一地址',rEndDate:end},{propertyKey:'r2',rCommunity:'租案',rAddr:'租案第二地址',rEndDate:end}]}];renderDashboard();});
assert.equal(await p.locator('#dashExpiringSeller .dash-item').count(),2);assert.equal(await p.locator('#dashExpiringRental .dash-item').count(),2);
assert((await p.locator('#dashExpiringSeller').innerText()).includes('第二個地址'));
await p.evaluate(()=>{window.confirmAction=(_,fn)=>fn();window.persist=()=>{};});
await p.locator('#dashExpiringSeller .dash-done-btn').first().click();
assert.equal(await p.locator('#dashExpiringSeller .dash-item').count(),1);
await p.evaluate(()=>{DB.find(c=>c.id==='owner').sProperties.reverse();renderDashboard();});
assert.equal(await p.locator('#dashExpiringSeller .dash-item').count(),1);assert((await p.locator('#dashExpiringSeller').innerText()).includes('第二個地址'));
await p.evaluate(()=>{DB.find(c=>c.id==='owner').sProperties.find(p=>p.inventoryKey==='one').contractEnd=testEnd;_getPSRecord().dismissed={};renderDashboard();});
await p.evaluate(()=>{DB.push({id:'compact-example',name:'黃建國(代蔣易安)',types:['房東'],rProperties:[{propertyKey:'compact',rCommunity:'超級F1',rAddr:'新北市板橋區新府路126號24樓',rEndDate:testEnd}]});renderDashboard();});
assert((await p.locator('#dashExpiringRental').innerText()).includes('超級F1'));
assert(!(await p.locator('#dashExpiringRental').innerText()).includes('126號'));
for(const width of [1440,780,390]){await p.setViewportSize({width,height:1000});assert(await p.locator('#dashExpiringSeller').evaluate(e=>e.scrollWidth<=e.clientWidth+8));await p.screenshot({path:path.join('tmp','expiration-'+width+'.png')});}
await p.evaluate(()=>{
 const a='台北市內湖區民權東路六段136巷26號',end=testEnd;
 DB=[{id:'legacy',name:'測試甲',types:['庫存屋主','房東'],sAddr:a,contractEnd:end,rCommunity:a,rEndDate:end},
 {id:'modern',name:'測試乙',types:['庫存屋主'],sProperties:[{community:a,addr:a,contractEnd:end},{community:'富喬山',addr:a,contractEnd:end}]},
 {id:'multi',name:'測試丙',types:['房東'],rProperties:[26,28].map(n=>({rAddr:a.replace('26號',n+'號'),rEndDate:end}))},
 {id:'long',name:'長姓名'.repeat(7),types:['庫存屋主'],sProperties:[{addr:'新北市板橋區文化路一段888巷999號',contractEnd:end,notes:'長備註'.repeat(200)}]}];
 const owners=DB.slice(),before=JSON.stringify(owners);renderDashboard();if(JSON.stringify(owners)!==before)throw Error('owner data changed');
});
const labels=async id=>p.locator('#dashExpiring'+id+' .dash-item-name>span:last-child').allTextContents();
assert.deepEqual(await labels('Seller'),['內湖區民權東路六段','內湖區民權東路六段','富喬山','板橋區文化路一段']);
assert.deepEqual(await labels('Rental'),['內湖區民權東路六段','內湖區民權東路六段136巷26號','內湖區民權東路六段136巷28號']);
for(const width of [1600,1024,390]){
 await p.setViewportSize({width,height:980});
 for(const k of ['Seller','Rental']){
 const list=p.locator('#dashExpiring'+k);
 assert(await list.evaluate(e=>[e,...e.querySelectorAll('.dash-item,.dash-item-name,.dash-item-name>span')].every(el=>el.scrollWidth<=el.clientWidth+2)));
 await list.screenshot({path:process.env.TEMP+'/expire-'+k+width+'.png',timeout:3000});
 }}
console.log('PASS: separate properties, no legacy duplicate, archived excluded, independent completion after reorder, rental missing date, 3 widths');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1)});


