const {chromium}=require('playwright'),path=require('path'),fs=require('fs'),os=require('os'),{pathToFileURL}=require('url'),assert=require('assert/strict');
const fixture=(name,color)=>({name:name+'.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="'+color+'"/></svg>')});
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{for(const width of [1440,390]){
const p=await browser.newPage({viewport:{width,height:900}});p.setDefaultTimeout(5000);const errors=[];
p.on('pageerror',e=>errors.push(e.message));
await p.route(/^https?:/,r=>r.abort());await p.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
const open=async()=>{await p.evaluate(()=>openImgTool());await p.locator('#ic591').click()};
await open();
for(const w of (width===1440?[1920,1024,820,1440]:[640,390])){
 await p.setViewportSize({width:w,height:w===1920?1080:900});
 const box=selector=>p.locator(selector).boundingBox();
 assert.deepEqual(await box('#compare591'),await box('.ic-dialog'));
 if(w>650)assert.equal((await box('.cmp-settings')).width,(await box('.ic-controls')).width);
}
const q=s=>p.locator('#compare591 '+s),btn=k=>q('[data-action='+k+']'),field=k=>q('[name='+k+']');
assert(await btn('download').isDisabled());
const real=process.env.CMP_REAL;
const files=real?['img0','img19'].map(n=>'C:/Windows/Web/4K/Wallpaper/Windows/'+n+'_1920x1200.jpg'):[fixture('左圖','red'),fixture('右圖','blue')];
await q('[data-file=pair]').setInputFiles(files);
await p.waitForFunction(()=>!document.querySelector('#compare591 [data-action=download]').disabled);
await field('title').fill('客廳整理前後');
await p.waitForTimeout(180);
if(real)await p.screenshot({path:path.join(os.tmpdir(),'zone'+width+'.png')});
const pixel=()=>q('canvas').evaluate(c=>[450,1480].map(x=>Array.from(c.getContext('2d').getImageData(x,720,1,1).data).slice(0,3)));
if(!real)assert.deepEqual(await pixel(),[[255,0,0],[0,0,255]]);
await btn('swap').click();await p.waitForTimeout(100);
assert.equal(await field('left').inputValue(),'原圖');
assert.equal(await field('right').inputValue(),'AI清空雜物');
assert.equal(await field('title').inputValue(),'客廳整理前後');
if(!real)assert.deepEqual(await pixel(),[[0,0,255],[255,0,0]]);
const pending=p.waitForEvent('download');await btn('download').click();
const file=await (await pending).path(),data=fs.readFileSync(file).toString('base64');
const size=await p.evaluate(async data=>{const i=new Image();i.src='data:image/jpeg;base64,'+data;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;
const ctx=c.getContext('2d');ctx.drawImage(i,0,0);
return [i.width,i.height,ctx.getImageData(450,720,1,1).data[2],ctx.getImageData(1480,720,1,1).data[0]]},data);
assert.deepEqual(size.slice(0,2),[1920,1440]);
if(!real)assert(size[2]>240&&size[3]>240);
await field('left').fill('原況');await field('right').fill('整理後');
await btn('swap').click();await btn('swap').click();
assert.equal(await field('left').inputValue(),'原況');
assert.equal(await field('right').inputValue(),'整理後');
await field('title').fill('新北市板橋區長地址123456789號'.repeat(2));
for(const k of ['left','right'])await field(k).fill('測試長文字及數字1234567890'.repeat(2).slice(0,24));
await field('size').fill('120');await field('space').fill('100');
await q('[data-file=slot0]').setInputFiles(fixture('超長檔名'.repeat(24),'green'));
await p.waitForTimeout(200);
assert(await q('textarea').evaluateAll(els=>els.every(el=>el.scrollHeight<=el.clientHeight+1&&el.scrollWidth<=el.clientWidth+1)));
assert(await q('.cmp-settings').evaluate(s=>s.scrollWidth<=s.clientWidth+1));
assert(await p.locator('#compare591').evaluate(s=>s.scrollWidth<=s.clientWidth+1));
await field('show').uncheck();await btn('close').click();
await p.reload();await open();assert.equal(await field('size').inputValue(),'120');assert.equal(await field('show').isChecked(),false);
assert(await btn('download').isDisabled());await btn('reset').click();assert.equal(await field('left').inputValue(),'原圖');
assert.deepEqual(errors,[]);console.log('PASS',width,'compare, labels, swap, export, long fields, reload, reset');await p.close();
}}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});