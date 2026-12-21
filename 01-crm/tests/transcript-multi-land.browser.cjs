const {chromium}=require('playwright'),{PDFDocument,decodePDFRawStream}=require('pdf-lib'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),{pathToFileURL}=require('url');
(async()=>{
const input=fs.readFileSync(path.join(__dirname,'fixtures/transcript/land.pdf'));
const doc=await PDFDocument.load(input),pg=doc.getPages()[0];
const text=Buffer.from(decodePDFRawStream(pg.node.Contents()).decode()).toString('latin1').replace('0001-0000','0002-0000').replace('1000\\035','2000\\035').replace('2055)','2058)');
pg.node.set(require('pdf-lib').PDFName.of('Contents'),doc.context.register(doc.context.flateStream(Buffer.from(text,'latin1'))));
const name='土地謄本很長的檔名'.repeat(10)+'.pdf',a={name,mimeType:'application/pdf',buffer:input},b={...a,buffer:Buffer.from(await doc.save())};
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
try{
const page=await browser.newPage();page.setDefaultTimeout(6000);
await page.route('https://**/*',r=>r.abort());
await page.goto(pathToFileURL(path.resolve('01-crm/index.html')).href);
const files=page.locator('.transcript-dialog input[type=file]'),wait=()=>page.waitForFunction(()=>!document.querySelector('.transcript-dialog input[type=file]').disabled);
async function add(x){await files.setInputFiles(x);await wait()}
const summary=page.locator('.transcript-summary-count');
for(const width of [1440,390]){
await page.setViewportSize({width,height:850});
await page.evaluate(()=>TranscriptImport.openStandalone());
if(width===390){await add(a);await add(b)}else await add([a,b]);
assert.match(await summary.innerText(),/共 2 個地號/);
const preview=await page.locator('.transcript-summary-row').allInnerTexts();console.log(width,preview.at(-1));assert.match(preview.at(-1),/0\.64/);
assert(await page.locator('.transcript-file-list span').evaluateAll(els=>els.length===2&&els.every(e=>e.clientWidth>=e.scrollWidth-1&&e.clientHeight>=e.scrollHeight-1)));
assert(await page.locator('.transcript-dialog,.transcript-scroll,.transcript-file-list,.transcript-card').evaluateAll(els=>els.every(e=>e.scrollWidth<=e.clientWidth+1)));
await add({name:'建物.pdf',mimeType:'application/pdf',buffer:fs.readFileSync(path.join(__dirname,'fixtures/transcript/building.pdf'))});
await page.locator('.transcript-file-list button').nth(1).click();await wait();await add(b);
const cards=page.locator('.transcript-card');
assert.deepEqual(await cards.evaluateAll(els=>els.slice(0,3).map(e=>[e.querySelector('summary').innerText.includes('土地'),e.open])),[[true,true],[true,true],[false,false]]);
assert.equal(await page.locator('.transcript-card[open] input[aria-label="分子"]').count(),2);
await cards.nth(0).locator('summary').scrollIntoViewIfNeeded();
await page.screenshot({path:path.join(require('os').tmpdir(),'land-'+width+'.png')});
await page.locator('.transcript-file-list button').first().click();await wait();assert.match(await summary.innerText(),/共 1 個地號/);
await add(a);await add(a);assert.match(await summary.innerText(),/共 2 個地號/);
await page.locator('.transcript-confirm input').check();await page.locator('.transcript-primary').click();
await page.waitForSelector('.transcript-dialog',{state:'detached'});
const land=await page.evaluate(()=>areaEditorData(document.querySelector('#sPropertyList>.person-block')).land);
console.log(land.map(r=>[r.area,r.numerator,r.denominator]));assert.equal(land.length,2);assert.deepEqual(land.map(r=>+r.numerator).sort(),[5,8]);
await page.reload();
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
