const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const sample=(name,w=800,h=450)=>({name:name+'.svg',mimeType:'image/svg+xml',buffer:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="green"/><rect width="10%" height="100%" fill="red"/><rect x="90%" width="10%" height="100%" fill="blue"/></svg>`)});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
 try{for(const width of [1440,390]){
 const p=await browser.newPage({viewport:{width,height:920}}),errors=[];
 p.setDefaultTimeout(6500);p.on('pageerror',e=>errors.push(e.message));
 await p.route(/^https?:/,r=>r.abort());await p.goto(pathToFileURL(path.join(__dirname,'../index.html')).href);
 const el=id=>p.locator('#'+id),choose=(id,v)=>el(id).selectOption(v);
 await p.evaluate(()=>openImgTool());
 const ready=()=>p.waitForFunction(()=>!document.getElementById('icDownload').disabled);
 await el('icBackground').setInputFiles(sample('first'));await ready();
 await el('icTab_crop').click();await choose('icFrameMode','lr');
 await el('icSecondFile').setInputFiles(sample('長名稱測試'.repeat(12)));await ready();
 assert.equal(await el('icRatio').inputValue(),'auto');
 const inspect=async()=>{
   const event=p.waitForEvent('download');await el('icDownload').click();
   const file=await (await event).path();
   return p.evaluate(async data=>{
    const img=new Image();img.src='data:image/jpeg;base64,'+data;await img.decode();
    const c=document.createElement('canvas'),ctx=c.getContext('2d');c.width=img.width;c.height=img.height;ctx.drawImage(img,0,0);
    const pixel=(x,y)=>Array.from(ctx.getImageData(c.width*x,c.height*y,1,1).data).slice(0,3);
    return {size:[c.width,c.height],edges:[.02,.48,.52,.98].map(x=>pixel(x,.5)),top:pixel(.25,.05)};
   },fs.readFileSync(file,'base64'));
 };
 const a=await inspect();assert.deepEqual(a.size,[1600,450]);
 a.edges.forEach((rgb,i)=>assert(rgb[i%2?2:0]>220));
 await el('icFrameGap').fill('20');
 const spaced=await inspect();assert.deepEqual(spaced.size,[1633,450]);
 await el('icFrameGap').fill('0');
 await choose('icRatio','1');const b=await inspect();assert(b.top.every(n=>n>240));
 await choose('icFit','blur');const blur=await inspect();assert(blur.top[0]<90);
 await choose('icRatio','custom');await el('icWidth').fill('1280');await el('icHeight').fill('480');
 assert.deepEqual((await inspect()).size,[1280,480]);
 await el('icWidth').fill('99999');assert.ok(await el('icSizeError').innerText());
 await el('icWidth').fill('1280');
 assert(await el('icCropSection').evaluate(s=>s.scrollWidth<=s.clientWidth+1));
 await el('icTab_layouts').click();await el('icLayoutName').fill('拼版');await el('icLayoutSave').click();
 await el('icTab_crop').click();await choose('icRatio','2');await choose('icFit','cover');
 await el('icTab_layouts').click();await el('icLayoutApply').click();await el('icTab_crop').click();
 assert.equal(await el('icFit').inputValue(),'blur');assert.equal(await el('icWidth').inputValue(),'1280');
 await choose('icRatio','auto');await el('icSecondFile').setInputFiles(sample('other',600,450));await ready();
 assert.deepEqual((await inspect()).size,[1400,450]);
 await choose('icFrameMode','tb');assert.deepEqual((await inspect()).size,[800,1050]);
 assert.deepEqual(errors,[]);console.log('PASS',width,'auto, edges, white, blur, custom, saved layout, mixed ratios, stacked');
 await p.close();
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
