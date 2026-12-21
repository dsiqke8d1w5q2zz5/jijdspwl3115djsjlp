const assert=require('assert/strict'),fs=require('fs'),path=require('path'),{chromium}=require(process.env.PLAYWRIGHT_MODULE);
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});try{const p=await b.newPage({viewport:{width:1440,height:1000}}),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('https://**/*',r=>r.request().url().includes('buyer-feed.json')?r.fulfill({json:{schema:1,generatedAt:new Date().toISOString(),sources:[],listings:[]}}):r.abort());await p.route('http://localhost:43123/**',r=>{const f=path.resolve('01-crm','.'+new URL(r.request().url()).pathname);if(f.endsWith('inventory-transactions.json'))return r.fulfill({json:{schema:1,generatedAt:new Date().toISOString(),sources:[{id:'moi',status:'ok'}],listings:[]}});if(!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({body:fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.js')?'text/javascript':'text/css'});});await p.addInitScript(()=>{window.invCalls=[];window.invJob=null;addEventListener('message',e=>{if(e.data?.channel!=='CRM_BUYER_REQUEST'||['dailyStatus','dailyRetry'].includes(e.data.type))return;const {id,type,payload}=e.data;invCalls.push({type,payload});if(type==='cancel'&&invJob)invJob.status='cancelled';let result=type==='hello'?{version:3,extensionVersion:'1.2.14'}:type==='inventorySync'||type==='sync'?{saved:payload.length}:type==='progress'?{job:invJob}:type==='last'?{inventoryFeeds:{}}:type==='buyerVerify'?{checks:payload.rows.map(p=>({id:p.id,...(['yungching:7417941','591:20734577'].includes(p.id)?{usage:'住家用',usageEvidence:'法定用途',availability:'available'}:{})}))}:type==='inventorySearch'?{jobId:'test'}:{};postMessage({channel:'CRM_BUYER_RESPONSE',id,result},location.origin);});});await p.goto('http://localhost:43123/index.html');






const script=fs.readFileSync('01-crm/daily-search-notice.js','utf8').replace('function changes(', 'window.testChanges=changes;function changes(');
await p.evaluate(code=>{(0,eval)(code);
const a={id:'591:1',source:'591',url:'https://sale.591.com.tw/home/house/detail/2/1.html',availability:'available',price:1800,address:'新北市板橋區文化路一段128號8樓之2',floorText:'8樓',area:32,rooms:3,priceEvents:[{at:'2026-10-01',from:2100,to:2000},{at:'2026-10-03',from:2000,to:1800}]};
const b={...a,id:'sinyi:2',source:'sinyi',url:'https://www.sinyi.com.tw/buy/house/2',price:2000,priceEvents:[]};

window.hasType=()=>true;
DB=['big','fav','new','rejected'].map((id,i)=>({id,name:id,buyerMatching:{auto:true,saved:i===1?['a']:[],tracking:i===3?{a:{status:'rejected'}}:{}},searchReportEvents:[{id:'buyer-match:'+id,date:'today',matchEvents:{'a|1':i===2?'New':'Down','old|1':'New'},matchPriority:{'a|1':i===2?1:2}}]}));
DB[3].buyerMatching.hidden=['old'];
localStorage.setItem('crmDailySearchReviewed',JSON.stringify(Object.fromEntries(DB.map(c=>[JSON.stringify([c.id,'buyer-match:'+c.id]),JSON.stringify([['old|1','New']])]))));
const fixture=document.createElement('div');document.body.prepend(fixture);fixture.innerHTML=testChanges('today')+'<article class="bm-card">'+BuyerGrouping.comparisonHtml(BuyerGrouping.comparisonIndex([a,b]).get(a.id))+'</article>';
},script);
assert.deepEqual(await p.locator('.daily-change-row').evaluateAll(rows=>rows.map(r=>r.dataset.changeClient)),['fav','new','big']);
assert.equal(await p.locator('.daily-change-badge').count(),3);
assert.equal(await p.locator('.crm-compare a').count(),2);await p.locator('.crm-compare>summary').click();await p.locator('.crm-price-history summary').click();
for(const width of [1440,768,390]){await p.setViewportSize({width,height:850});assert(await p.locator('.crm-compare').evaluate(e=>e.clientWidth>=300&&e.scrollWidth<=e.clientWidth+1));}
await p.locator('.crm-compare').screenshot({path:process.env.TEMP+'/crm-quotes-check.png',timeout:3000});
console.log('PASS mixed unread, rejected, priority, links and history widths');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
