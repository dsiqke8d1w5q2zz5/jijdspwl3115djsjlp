const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{chromium}=require('playwright');
(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
try{
const ctx=await b.newContext({serviceWorkers:'block'}),errors=[];
const base=process.env.CRM_TEST_URL||'http://localhost:43123/';
await ctx.route('**/*',r=>{
 const url=r.request().url();
 if(!url.startsWith(base)||r.request().method()!=='GET')return r.abort();
 if(process.env.CRM_TEST_URL)return r.continue();
 const f=path.join('01-crm',new URL(url).pathname);
 return fs.existsSync(f)?r.fulfill({path:f}):r.abort();
});
let page;
const prefs=['lastContact','expireDate','name','newest','dealCount','devCount'];
async function visit(width){
 page=await ctx.newPage();page.setDefaultTimeout(5000);page.on('pageerror',e=>errors.push(e.message));
 await page.setViewportSize({width,height:900});await page.goto(base+'index.html?test=listprefs');
}
async function seed(){
 await page.evaluate(()=>{DB=ARCHIVABLE.flatMap((type,i)=>[false,true].map(archived=>({id:'test'+i+archived,name:(archived?'測試封存':'測試一般')+'長名稱'.repeat(12),type,types:[type],archived,note:'長備註'.repeat(30),addr:'新北市板橋區文化路一段'.repeat(5),budgetMax:'99999999'})));render()});
}
async function check(i,sort,show){
 await page.locator('.filter-btn').nth(i+1).click();
 assert.equal(await page.inputValue('#sortSel'),sort);
 assert.equal(await page.innerText('#archiveToggle'),show?'隱藏封存':'顯示封存');
 assert.equal(await page.evaluate(()=>showArchived),show);
 assert.equal(await page.evaluate(()=>document.body.innerText.includes('測試封存')),show);
}
await visit(1440);await seed();
for(let i=0;i<6;i++){
 await check(i,'nextSchedule',false);
 await page.selectOption('#sortSel',prefs[i]);if(i%2===1)await page.click('#archiveToggle');
}
for(let i=0;i<6;i++)await check(i,prefs[i],i%2===1);
await page.reload();await seed();await check(1,'expireDate',true);
await page.close();await visit(1120);await seed();
for(let i=0;i<6;i++)await check(i,prefs[i],i%2===1);
await page.click('#archiveToggle');await page.reload();await seed();await check(5,'devCount',false);
assert.deepEqual(errors,[]);console.log('PASS six independent views, archive visibility, reload, reopen, hide again');
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
