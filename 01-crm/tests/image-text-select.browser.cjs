const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const sample=(name,w=800,h=450)=>({name:name+'.svg',mimeType:'image/svg+xml',buffer:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="green"/><rect width="10%" height="100%" fill="red"/><rect x="90%" width="10%" height="100%" fill="blue"/></svg>`)});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
 try{for(const width of [1440,390]){
 const p=await browser.newPage({viewport:{width,height:920},hasTouch:width===390}),errors=[];
 p.setDefaultTimeout(6500);p.on('pageerror',e=>errors.push(e.message));
 await p.route(/^https?:/,r=>r.abort());await p.goto(pathToFileURL(path.join(__dirname,'../index.html')).href);
 const el=id=>p.locator('#'+id),choose=(id,v)=>el(id).selectOption(v);
 await p.evaluate(()=>openImgTool());
 const ready=()=>p.waitForFunction(()=>!document.getElementById('icDownload').disabled);
 await el('icBackground').setInputFiles(sample('first'));await ready();
 await el('icTab_crop').click();await choose('icFrameMode','lr');
 await el('icSecondFile').setInputFiles(sample('長名稱測試'.repeat(12)));await ready();
 const canvas=el('icCanvas');
 const center=()=>canvas.evaluate(c=>[...c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data]);
 assert(await el('icThin').isChecked());assert.deepEqual(await center(),[255,255,255,255]);
 await el('icThin').uncheck();assert.notDeepEqual(await center(),[255,255,255,255]);await el('icThin').check();
 await choose('icRatio','1.3333333333');await choose('icFit','blur');
 await el('icTab_caption').click();await el('itUseCap').check();await el('itCapText').fill('去除雜物　原圖');
 await choose('itCapPos','bottom');await el('icTextAdd').click();
 const hit=async y=>{
   await canvas.scrollIntoViewIfNeeded();const r=await canvas.boundingBox();
   await p[width===390?'touchscreen':'mouse'][width===390?'tap':'click'](r.x+r.width/2,r.y+r.height*y);
   await el('icDeleteText').waitFor({state:'visible'});
 };
 await hit(.25);await el('icDeleteText').click();
 assert.equal(await p.locator('#icTextList textarea').count(),0);
 assert.equal(await el('itCapText').inputValue(),'去除雜物　原圖');
 await el('icUndo').click();assert.equal(await p.locator('#icTextList textarea').count(),1);
 await hit(.25);await p.keyboard.press('Delete');
 assert.equal(await p.locator('#icTextList textarea').count(),0);
 await hit(.98);await el('icDeleteText').click();
 assert.equal(await el('itCapText').inputValue(),'');assert.equal(await el('itUseCap').isChecked(),false);
 await el('icUndo').click();assert.equal(await el('itCapText').inputValue(),'去除雜物　原圖');
 const event=p.waitForEvent('download');await el('icDownload').click();
 const file=await (await event).path();
 const info=await p.evaluate(async data=>{
 const i=new Image();i.src='data:image/jpeg;base64,'+data;await i.decode();
 const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const ctx=c.getContext('2d');ctx.drawImage(i,0,0);
 return [i.width,i.height,...ctx.getImageData(i.width/2,i.height/2,1,1).data];
 },fs.readFileSync(file,'base64'));
 console.log(width,info,errors);assert.equal(info[0]/info[1],4/3);assert.ok(info[3]>190);
 assert.deepEqual(errors,[]);await p.close();
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
