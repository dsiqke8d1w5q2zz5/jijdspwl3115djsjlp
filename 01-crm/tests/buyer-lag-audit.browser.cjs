const fs=require('fs'),path=require('path'),{execFileSync}=require('child_process'),{chromium}=require(process.env.PLAYWRIGHT_MODULE);
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});try{
 const page=await browser.newPage({viewport:{width:1600,height:1000}});
 const backupPath=process.env.CRM_AUDIT_BACKUP;if(!backupPath)throw Error('Set CRM_AUDIT_BACKUP to a local CRM backup. This offline audit never uploads it.');
 const backup=JSON.parse(fs.readFileSync(backupPath,'utf8')),lz=require('../vendor/lz-string-1.5.0.min.js');
 await page.addInitScript(packed=>localStorage.setItem('reCRM',packed),'CRM-LZ1:'+lz.compressToUTF16(JSON.stringify(backup)));
 const oldFiles=new Set(['buyer-match.js','buyer-results.js','customer-storage.js','editing-idle.js']);

 await page.route('https://**/*',r=>r.request().url().includes('buyer-feed.json')?r.fulfill({json:{schema:1,generatedAt:'2026-12-03T00:00:00Z',sources:[],listings:[]}}):r.abort());
 await page.route('http://localhost:43123/**',r=>{const f=path.resolve('01-crm','.'+new URL(r.request().url()).pathname);return fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({body:process.env.AUDIT_BEFORE&&oldFiles.has(path.basename(f))?execFileSync('git',['show','HEAD:01-crm/'+path.basename(f)]):fs.readFileSync(f),contentType:f.endsWith('.html')?'text/html':f.endsWith('.js')?'text/javascript':'text/css'}):r.fulfill({status:404,body:''});});
 await page.addInitScript(()=>{window.auditCalls={};window.auditLong=[];new PerformanceObserver(list=>auditLong.push(...list.getEntries().map(e=>({start:e.startTime,duration:e.duration})))).observe({type:'longtask',buffered:true});addEventListener('message',e=>{if(e.data?.channel!=='CRM_BUYER_REQUEST')return;const {id,type}=e.data;const result=type==='hello'?{version:3,extensionVersion:'1.2.62'}:type==='last'?{buyerFeeds:{},manualFeeds:{},inventoryFeeds:{}}:type==='dailyStatus'?{missing:true,expected:{buyers:7,inventory:16}}:type==='progress'?{job:null}:{};postMessage({channel:'CRM_BUYER_RESPONSE',id,result},location.origin);});});
 await page.goto('http://localhost:43123/index.html');
 await page.evaluate(async data=>{await BuyerResults.ready(data.filter(c=>c.buyerMatching?.auto).map(c=>c.id));
 const wrap=(obj,k,label)=>{const fn=obj[k];if(typeof fn!=='function')return;obj[k]=function(...args){const t=performance.now();try{return fn.apply(this,args)}finally{const d=performance.now()-t,s=auditCalls[label]||(auditCalls[label]={n:0,ms:0,max:0});s.n++;s.ms+=d;s.max=Math.max(s.max,d);}};};
 for(const [o,k,l] of [[BuyerResults,'rows','rows'],[BuyerResults,'ingest','ingest'],[BuyerGrouping,'group','group'],[BuyerMatchEngine,'evaluate','evaluate'],[DailySearchReport,'update','report'],[window,'persist','persist'],[window,'render','dashboard'],[JSON,'stringify','stringify']])wrap(o,k,l);
 },backup);
 const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});await cdp.send('Profiler.enable');await cdp.send('Profiler.start');
 const opening=await page.evaluate(async()=>{const t=performance.now();BuyerMatching.open(DB.find(c=>c.buyerMatching?.auto).id);const sync=performance.now()-t;await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);return {sync,paint:performance.now()-t};});await page.waitForTimeout(1000);
 await page.evaluate(()=>{auditCalls={};auditLong=[];});
 const measurements=[];
 for(let i=0;i<21;i++){measurements.push(await page.evaluate(async i=>{const t=performance.now();if(i%3===0)document.getElementById('bmBuyerNext').click();else if(i%3===1)document.querySelector('#bmTabs [data-view="pending"]').click();else document.querySelector('#bmTabs [data-view="matched"]').click();const sync=performance.now()-t;await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);return {action:i%3===0?'next':i%3===1?'pending':'matched',sync,paint:performance.now()-t,cards:document.querySelectorAll('.bm-result-row,.bm-card').length};},i));if(i%3===0&&await page.locator('#bmBuyerNext').isDisabled())await page.locator('#bmBuyerPrev').click();}
 await page.waitForTimeout(8000);await page.evaluate(()=>BuyerResults.flush());
 const profile=(await cdp.send('Profiler.stop')).profile;fs.writeFileSync('tmp/buyer-lag-'+(process.env.AUDIT_LABEL||'current')+'.cpuprofile',JSON.stringify(profile));
 const result=await page.evaluate(()=>({calls:auditCalls,long:auditLong,rows:DB.filter(c=>c.buyerMatching?.auto).map(c=>BuyerResults.rows(c).length),events:DB.filter(c=>c.buyerMatching?.auto).map(c=>(c.searchReportEvents||[]).reduce((n,e)=>n+Object.keys(e.matchEvents||{}).length,0))}));
 const output={opening,measurements,...result};fs.writeFileSync('tmp/buyer-lag-'+(process.env.AUDIT_LABEL||'current')+'.json',JSON.stringify(output,null,2));console.log(JSON.stringify(output,null,2));
 await page.screenshot({path:'tmp/buyer-lag-audit.png'});
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
