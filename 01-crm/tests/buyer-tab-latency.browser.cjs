const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{chromium}=require(process.env.PLAYWRIGHT_MODULE);
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});try{
for(const width of [1440]){
 const p=await browser.newPage({viewport:{width,height:1000}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('https://**/*',r=>r.abort());await p.route('http://localhost:43123/**',r=>{const name=new URL(r.request().url()).pathname;if(name.endsWith('buyer-listings.json'))return r.fulfill({json:{schema:1,sources:[],listings:[]}});const f=path.resolve('01-crm','.'+name);return r.fulfill({contentType:f.endsWith('.html')?'text/html':f.endsWith('.js')?'text/javascript':'text/css',body:fs.readFileSync(f)});});
 await p.goto('http://localhost:43123/index.html');await p.evaluate(()=>{DB=[{id:'confirmation',name:'買方長姓名測試',types:['經營買方'],bDemands:[{budgetMax:100000000,areaCities:['新北市'],matchCriteria:{searchPurpose:'住宅'}}],buyerMatching:{auto:true}}];persist();BuyerMatching.open('confirmation');});
 await p.waitForFunction(()=>document.querySelector('#bmStatus').textContent.includes('最後取得'));

await p.evaluate(()=>{
 const listings=Array.from({length:68},(_,i)=>({id:'591:'+i,source:'591',availability:'available',city:'新北市',district:'板橋區',price:1500+i%60,area:22,age:16,floor:7,rooms:2,type:'電梯大樓',address:'新北市板橋區文化路一段'+(i%60+1)+'號',title:'採光兩房附車位'+i,usage:i<7?'住家用':'',url:'https://sale.591.com.tw/home/house/detail/2/'+i+'.html'}));
 for(let i=60;i<68;i++)Object.assign(listings[i],{price:listings[i-8].price,address:listings[i-8].address});
 BuyerResults.ingest(DB[0],{schema:1,includeExcluded:true,generatedAt:new Date().toISOString(),sources:[{id:'591',status:'ok'}],listings});
 document.querySelector('#bmSource').dispatchEvent(new Event('change'));
});
assert.match(await p.locator('#bmTabs').innerText(),/7 筆[\s\S]*53 筆/);
await p.waitForTimeout(650);for(let i=0;i<4;i++){
 const ms=await p.evaluate(async()=>{const start=performance.now();document.querySelector('#bmTabs [data-view=pending]').click();const sync=performance.now()-start;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return [Math.round(sync),Math.round(performance.now()-start)]});
 console.log('click, two frames ms',ms);
 await p.waitForFunction(()=>document.querySelectorAll('#bmResults > .bm-card,#bmResults > .bm-property-group').length===40,null,{timeout:3500});
 await p.evaluate(()=>document.querySelector('#bmTabs [data-view=matched]').click());await p.waitForTimeout(150);
}
await p.evaluate(()=>{const tab=v=>document.querySelector('#bmTabs [data-view='+v+']').click();tab('pending');tab('matched');tab('pending');tab('matched');});
await p.waitForTimeout(220);
assert.equal(await p.locator('#bmResults>.bm-card').count(),7);
await p.locator('#bmTabs [data-view=pending]').click();
await p.locator('.bm-more').click({timeout:3500});
assert.equal(await p.locator('#bmResults > .bm-card,#bmResults > .bm-property-group').count(),53);
assert.deepEqual(errors,[]);await p.close()}}finally{await browser.close()}})();
