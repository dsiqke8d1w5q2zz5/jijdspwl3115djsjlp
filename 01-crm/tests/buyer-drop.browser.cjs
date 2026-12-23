const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{chromium}=require(process.env.PLAYWRIGHT_MODULE);
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});try{
for(const width of [1440,1024]){
 const p=await browser.newPage({viewport:{width,height:1000}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('https://**/*',r=>r.abort());await p.route('http://localhost:43123/**',r=>{const name=new URL(r.request().url()).pathname;if(name.endsWith('buyer-listings.json'))return r.fulfill({json:{schema:1,sources:[],listings:[]}});const f=path.resolve('01-crm','.'+name);return r.fulfill({contentType:f.endsWith('.html')?'text/html':f.endsWith('.js')?'text/javascript':'text/css',body:name.endsWith('daily-search-notice.js')?fs.readFileSync(f,'utf8').replace('function changes(', 'window.testChanges=changes;window.testOpen=openChange;function changes('):fs.readFileSync(f)});});
 await p.goto('http://localhost:43123/index.html');await p.evaluate(()=>{DB=[{id:'confirmation',name:'買方長姓名測試',types:['經營買方'],bDemands:[{budgetMax:100000000,areaCities:['新北市'],matchCriteria:{searchPurpose:'住宅'}}],buyerMatching:{auto:true}}];persist();BuyerMatching.open('confirmation');});
 await p.waitForFunction(()=>document.querySelector('#bmStatus').textContent.includes('最後取得'));
p.setDefaultTimeout(4000);
await p.evaluate(()=>{
 const c=DB[0],now=new Date().toISOString(),old=new Date(Date.now()-86400000*3).toISOString();
 const base={source:'591',availability:'available',city:'新北市',district:'板橋區',area:26,age:26,floor:2,rooms:2,usage:'住家用',type:'公寓',address:'新北市板橋區文化路一段128巷10號',title:'板橋生活圈採光兩房',firstMatchedAt:now,seenAt:now};
 const rows=[{price:1500},{price:2198,priceBeforeDrop:2400,priceDroppedAt:now},{price:1988,priceBeforeDrop:2099,priceDroppedAt:old},{price:9999999,priceBeforeDrop:12345678,priceDroppedAt:old,title:base.title.repeat(5),address:base.address.repeat(4)}].map((x,i)=>({...base,...x,id:'591:'+i,url:'https://sale.591.com.tw/home/house/detail/2/'+i+'.html'}));
 c.buyerMatching.snapshots=Object.fromEntries(rows.map(x=>[x.id,x]));c.buyerMatching.acknowledgedAt=now;
 c.buyerMatching.tracking={'591:1':{reason:'備註'.repeat(120)}};
 c.searchReportEvents=[{id:'buyer-match:confirmation:today',date:'today',matchEvents:{['591:1|Down|'+now]:'Down'}}];persist();
 document.querySelector('#bmSource').dispatchEvent(new Event('change'));
});
const cards=p.locator('#bmResults .bm-card');assert.equal(await cards.first().getAttribute('data-id'),'591:1');
await p.locator('#bmView').selectOption('drops');assert.equal(await cards.count(),3);
assert.match(await cards.first().innerText(),/今日降價/);assert.match(await cards.nth(1).innerText(),/歷史降價/);
assert.equal(await cards.first().locator('del').innerText(),'2,400 萬');
assert.match(await cards.first().innerText(),/202 萬（8.4%）/);
await p.locator('#bmResults').screenshot({path:process.env.TEMP+'/drop-'+width+'.png'});
assert(await cards.evaluateAll(cs=>cs.every(c=>c.scrollWidth<=c.clientWidth+1)));
await p.locator('#bmClose').click();
await p.reload();
await p.evaluate(()=>{const v=document.createElement('div');document.body.append(v);v.innerHTML=window.testChanges('today');v.onclick=e=>window.testOpen(v,e.target.closest('[data-change-client]'),'Down')});
const down=p.locator('[data-change-event="Down"]').first();assert.match(await down.innerText(),/2,400 → 2,198 萬 · ↓202 萬（8.4%）/);await down.click();await p.waitForFunction(()=>document.querySelector('#bmView')?.value==='reportDrops');
assert.equal(await cards.count(),1);assert.equal(await cards.first().getAttribute('data-id'),'591:1');assert.deepEqual(errors,[]);
await p.close();console.log('PASS',width)}}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});