const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {spawnSync,execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
process.chdir(root);
const read=f=>fs.readFileSync(f,'utf8');
const publishing=process.argv.includes('--publish');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const head=publishing?git('rev-parse','HEAD'):null;
const sw=read('sw.js');
const urls=vm.runInNewContext(sw.split("self.addEventListener")[0]+'URLS_TO_CACHE');
const assets=new Map();
for(const url of urls){
 const file=url.split('?')[0].slice(2);
 if(!file)continue;
 assert.ok(!file.includes('..')&&fs.statSync(file).isFile(),file);
 assert.ok(!assets.has(file),'duplicate '+file);
 assets.set(file,url.slice(2));
 if(file.endsWith('.js'))new vm.Script(read(file),{filename:file});
}
const version=sw.match(/CACHE_NAME = 'crm-v([^']+)'/)[1];
for(const f of ['index.html','buyer-cost.html']){
 const html=read(f);
 assert.doesNotMatch(html,/@latest|local-search-bridge/);
 for(const m of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)=["'](?:\.\/)?([^"':]+?\.(?:js|css)(?:\?[^"']*)?)["']/gi)){
   const ref=m[1],file=ref.split('?')[0];
   assert.equal(assets.get(file),ref,'cache mismatch '+ref);
 }
 for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)){
    if(m[1].trim())new vm.Script(m[1],{filename:f});
 }
}
if(publishing||process.argv.includes('--publish-check')){
 const base=git('ls-remote','origin','refs/heads/main').split(/\s/)[0];
 assert.ok(base&&git('merge-base',base,'HEAD')===base,'Remote changed, refresh first');
 assert.equal(git('status','--porcelain','--untracked-files=no','--','.'),'','Commit and review changes before release');
 const outside=git('diff','--name-only',base,'HEAD').split('\n').filter(f=>!f.startsWith('01-crm/'));
 assert.equal(outside.length,0,'Unexpected paths outside CRM');
 const changes=git('diff','--name-only',base,'HEAD','--relative','--','.').split('\n').filter(Boolean);
 assert.ok(changes.length);
 for(const file of changes){
    assert.ok(assets.has(file)||/^tests\/[\w.-]+\.cjs$/.test(file)||['tools/line-reminders/worker.mjs','tests/reminders.worker.mjs','sw.js','package.json','pnpm-lock.yaml','.gitignore'].includes(file),'Review unexpected file '+file);
    if(/\.(js|css)$/.test(file)&&file!=='sw.js')assert.equal(assets.get(file),file+'?v='+version,'Bump asset '+file);
 }
 if(changes.some(f=>assets.has(f)))assert.ok(!git('show',base+':01-crm/sw.js').includes("CACHE_NAME = 'crm-v"+version+"'"),'Bump cache version');
 console.log('Compared with',base,changes);
}
console.log('PASS',version,assets.size,'local cache assets and script syntax');
if(!publishing&&process.argv.includes('--assets'))process.exit(0);
for(const name of ['reminders.worker.mjs','crm-contract.test','buyer-parking-types.test','buyer-schedule.test','schedule-sync.test','customer-storage-blocks.browser','crm-release.browser','image-591.browser','image-fit.browser','image-text-select.browser','edit-layout.browser','performance-intermediary.browser','performance-multiple-intermediaries.browser']){
 const run=spawnSync(process.execPath,[path.join(__dirname,name.endsWith('.mjs')?name:name+'.cjs')],{cwd:path.dirname(root),stdio:'inherit',timeout:90000,env:{...process.env,PLAYWRIGHT_MODULE:'playwright'}});
 if(run.error)throw run.error;
 if(run.status!==0)process.exit(1);
}

if(publishing){
 assert.equal(git('rev-parse','HEAD'),head,'HEAD changed during tests');
 assert.equal(git('status','--porcelain','--untracked-files=no','--','.'),'','Changed during tests');
 git('push','origin',head+':refs/heads/main');
 console.log('Published',head);
}
