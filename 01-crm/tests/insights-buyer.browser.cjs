const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{chromium}=require(process.env.PLAYWRIGHT_MODULE);
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});try{
for(const width of [1440,1024]){
 const p=await browser.newPage({viewport:{width,height:1000}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('https://**/*',r=>r.abort());await p.route('http://localhost:43123/**',r=>{const name=new URL(r.request().url()).pathname;if(name.endsWith('buyer-listings.json'))return r.fulfill({json:{schema:1,sources:[],listings:[]}});const f=path.resolve('01-crm','.'+name);return r.fulfill({contentType:f.endsWith('.html')?'text/html':f.endsWith('.js')?'text/javascript':'text/css',body:fs.readFileSync(f)});});
 await p.goto('http://localhost:43123/index.html');await p.evaluate(()=>{DB=[{id:'confirmation',name:'買方長姓名測試',types:['經營買方'],bDemands:[{budgetMax:100000000,areaCities:['新北市'],matchCriteria:{searchPurpose:'住宅'}}],buyerMatching:{auto:true}}];persist();BuyerMatching.open('confirmation');});
 await p.waitForFunction(()=>document.querySelector('#bmStatus').textContent.includes('最後取得'));
 await p.evaluate(()=>{const base={source:'591',availability:'available',city:'新北市',district:'板橋區',price:99999999,area:9999,age:20,floor:10,rooms:4,type:'電梯大樓',address:'新北市板橋區文化路一段很長的社區門牌地址'.repeat(5),title:'具有很長名稱的物件與車位說明'.repeat(6)};BuyerResults.ingest(DB[0],{schema:1,includeExcluded:true,generatedAt:new Date().toISOString(),sources:[{id:'591',status:'ok'}],listings:[{...base,id:'591:1',usage:'住家用'},{...base,id:'591:2',url:'https://sale.591.com.tw/home/house/detail/2/2.html',price:3000,detailStatus:'failed',detailError:'詳細頁讀取逾時，已達本輪嘗試上限。'.repeat(4)},{...base,id:'591:3',usage:'工業用'}]});document.querySelector('#bmSource').dispatchEvent(new Event('change'));});
p.setDefaultTimeout(3500);
const pending=p.locator('#bmTabs [data-view=pending]'),card=p.locator('.bm-card[data-id="591:2"]');
await pending.click();
await card.locator('[data-action=reject-match]').click();await card.waitFor({state:'detached'});
await p.locator('#bmClose').click();
await p.reload();await p.evaluate(()=>BuyerMatching.open('confirmation'));await pending.click();assert.equal(await card.count(),0);
await p.evaluate(()=>{DB[0].bDemands[0].budgetMax=3500;persist();document.querySelector('#bmSource').dispatchEvent(new Event('change'))});
await pending.click();await card.waitFor();
await card.locator('[data-action=confirm]').click();await card.waitFor({state:'detached'});
await p.locator('#bmClose').click();await p.reload();await p.evaluate(()=>BuyerMatching.open('confirmation'));await card.waitFor();
await p.evaluate(()=>{const row=BuyerResults.rows(DB[0]).find(p=>p.id==='591:2');window.ingestPrice=price=>{const now=new Date().toISOString();BuyerResults.ingest(DB[0],{schema:1,includeExcluded:true,incremental:true,generatedAt:now,sources:[],listings:[{...row,price,seenAt:now}]});document.querySelector('#bmSource').dispatchEvent(new Event('change'));};ingestPrice(4000);});
await p.evaluate(()=>ingestPrice(3200));await pending.click();
await card.waitFor();assert.match(await card.innerText(),/降至預算內/);assert.doesNotMatch(await card.innerText(),/首次/);
await card.screenshot({path:process.env.TEMP+'/insight-buyer-'+width+'.png'});assert.deepEqual(errors,[]);
await p.close()}}finally{await browser.close()}})();