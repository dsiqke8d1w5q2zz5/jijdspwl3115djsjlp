const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
 try{
 const p=await browser.newPage();
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route(/^https?:/,r=>r.abort());
 await p.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
 const result=await p.evaluate(async()=>{
    const customer={id:'mock1',name:'測試長姓名'.repeat(6),types:['經營買方'],schedules:[{id:'a',memo:'帶看',propertyId:'one'},{id:'b',memo:'帶看',propertyId:'two'}]};
    DB=[customer,{id:'mock2',name:'封存測試',archived:true}];
    _perfRecords=[{client:'敏感業績',date:'2026-01-01',feeTax:'99999999'}];
    const blobs=[];
    const create=URL.createObjectURL;
    URL.createObjectURL=b=>{blobs.push(b);return create.call(URL,b)};
    HTMLAnchorElement.prototype.click=function(){};
    const open=()=>{exportCSV();return document.querySelector('dialog.crm-privacy[open]')};
    const d=open();
    if(blobs.length)throw Error('download before confirmation');
    d.querySelector('.primary').click();
    const csv=await blobs.pop().text();
    const b=open(),mode=b.querySelector('select');
    mode.value='backup';mode.dispatchEvent(new Event('change',{bubbles:true}));
    b.querySelector('.primary').click();
    const backup=JSON.parse(await blobs.pop().text());
    const restored=CRMData.unpack(backup);
    const before=JSON.stringify(DB);
    CRMPrivacy.preview(backup.rows,()=>{throw Error('cancel applied')},true);
    const dialog=document.querySelector('dialog.crm-privacy[open]');
    const protectedAction=dialog.querySelector('.primary').disabled;
    dialog.querySelector('[data-cancel]').click();
    const unchanged=before===JSON.stringify(DB);
    showDet('mock1','經營買方');
    const detail=document.getElementById('dModal').style.display;
    return {csv,protectedAction,unchanged,detail,rows:restored.clients.length,schedules:restored.clients[0].schedules.length,fee:restored.extras.__perfRecords.records[0].feeTax};
 });
 assert.match(result.csv,/測試長姓名/);
 assert.doesNotMatch(result.csv,/封存測試|敏感業績|99999999/);
 assert.ok(result.protectedAction&&result.unchanged);
 assert.equal(result.detail,'flex');
 assert.equal(result.rows,2);assert.equal(result.schedules,2);assert.equal(result.fee,'99999999');
 assert.deepEqual(errors,[]);
 console.log('PASS detail, private CSV, backup data and cancellation');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
