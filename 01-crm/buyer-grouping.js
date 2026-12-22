(function(root){
'use strict';
const norm=v=>String(v||'').normalize('NFKC').replaceAll('臺','台').replace(/[\s,，]/g,'').replace(/[‐‑–—−]/g,'-');
const num=v=>v==null||String(v).trim()===''?null:Number.isFinite(Number(String(v).replaceAll(',','')))?Number(String(v).replaceAll(',','')):null;
function section(v){if(!v)return '';if(/^\d+$/.test(v))return String(Number(v));const digits='零一二三四五六七八九';if(v.includes('十')){const [a,b]=v.split('十');return String((a?digits.indexOf(a):1)*10+(b?digits.indexOf(b):0));}return digits.includes(v)?String(digits.indexOf(v)):v;}
const floorEngine=root.BuyerMatchEngine||(typeof require==='function'?require('./buyer-match-engine.js'):null);
function facts(p){
 const address=norm(p.address),city=norm(p.city)||address.match(/^(.*?[市縣])/)?.[1],district=norm(p.district)||address.match(/^[^市縣]+[市縣]([^市縣]+?[區鄉鎮市])/)?.[1];
 const local=address.replace(city||'','').replace(district||'',''),road=local.match(/^(.+?(?:路|街|大道))/)?.[1]||'',tail=road?local.slice(road.length):local;
 // A redacted address cannot establish a conflict, but two explicit units can.
 const door=tail.match(/號(?:之\d+)?(B?\d+|[一二三四五六七八九十]+)(?:樓|F)(?:之([A-Z0-9]+))?/i);
 const floor=floorEngine.floorRange(p)||(door&&floorEngine.floorRange({floorText:section(door[1].toUpperCase())}));
 const unit=door?.[2]||norm(p.floorText).match(/^(?:B?\d+)(?:樓|F)之([A-Z0-9]+)(?:\/|$)/i)?.[1]||'';
 const total=num(p.totalFloors)||num(norm(p.floorText).match(/\/(\d+)(?:樓|F)?$/i)?.[1]);
 return {main:num(p.mainArea),photo:photoKey(p.image),unit:unit.toUpperCase(),total:total>0?total:null,city,district,road,section:section(tail.match(/^([一二三四五六七八九十\d]+)段/)?.[1]),lane:tail.match(/(\d+)巷/)?.[1]||'',alley:tail.match(/(\d+)弄/)?.[1]||'',number:(tail.match(/(\d+(?:(?:之|-)\d+)*)號(?:之(\d+))?/)?.slice(1).filter(Boolean).join('-')||'').replaceAll('之','-'),community:norm(p.community),area:num(p.area),floor:floor?JSON.stringify(floor):null,age:num(p.age),price:num(p.price),rooms:num(p.rooms)};
}
function same(a,b){return sameFacts(facts(a),facts(b));}
function sameFacts(x,y){if(!x.city||!x.district||x.city!==y.city||x.district!==y.district)return false;
 if(x.road&&y.road&&x.road!==y.road)return false;
 if(!((x.road&&x.road===y.road)||(x.community&&x.community===y.community)))return false;
 if(['section','lane','alley','number','unit','total'].some(k=>x[k]&&y[k]&&x[k]!==y[k]))return false;
 if(x.floor!==null&&y.floor!==null&&x.floor!==y.floor)return false;
 if(x.main>0&&y.main>0&&Math.abs(x.main-y.main)>0.5)return false;
 if(!(['area','price'].every(k=>x[k]!==null&&y[k]!==null)&&x.area>0&&y.area>0&&x.price>0&&x.price===y.price&&Math.abs(x.area-y.area)<=0.30000001))return false;
 if(x.age!==null&&y.age!==null)return Math.abs(x.age-y.age)<=1;
 // Missing age needs a known, matching floor and no known room conflict.
 return x.floor!==null&&y.floor!==null&&x.floor===y.floor&&!(x.rooms!==null&&y.rooms!==null&&x.rooms!==y.rooms);
}
function warnings(rows){const list=rows.map(r=>facts(r.p)),notes=[];const ages=list.filter(x=>x.age!==null).map(x=>x.age);if(ages.length<list.length)notes.push(ages.length?'部分刊登缺屋齡':'屋齡待確認');if(ages.length>1&&Math.max(...ages)-Math.min(...ages)>=1)notes.push('屋齡不一致');if(list.some(x=>x.floor===null))notes.push('樓層待確認');if(new Set(list.filter(x=>x.rooms!==null).map(x=>x.rooms)).size>1)notes.push('房數不一致');if(['road','section','lane','alley','number'].some(k=>new Set(list.map(x=>x[k]).filter(Boolean)).size>1))notes.push('地址待確認');return notes;}
// Choose the largest mutually compatible candidate before assigning remaining rows.
// Stable evidence ordering makes membership independent of search/display order.
function group(rows,separate=[]){
 const prepared=new Map(rows.map(r=>[r,facts(r.p)]));
 const isolated=new Set(separate),groups=[],buckets=new Map(),positions=new Map(rows.map((r,i)=>[r,i]));
 for(const row of rows){if(isolated.has(row.p.id)){groups.push([row]);continue;}const f=prepared.get(row),key=JSON.stringify([f.city,f.district,f.price]);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(row);}
 for(const bucket of buckets.values()){
  const keys=bucket.map(r=>JSON.stringify([r.p.id||'',prepared.get(r)])),links=bucket.map(()=>new Set());
  for(let i=0;i<bucket.length;i++)for(let j=i+1;j<bucket.length;j++)if(sameFacts(prepared.get(bucket[i]),prepared.get(bucket[j]))){links[i].add(j);links[j].add(i);}
  let remaining=bucket.map((_,i)=>i);
  while(remaining.length){
   const active=new Set(remaining),degree=i=>[...links[i]].filter(j=>active.has(j)).length;
   const order=[...remaining].sort((a,b)=>degree(b)-degree(a)||(keys[a]<keys[b]?-1:keys[a]>keys[b]?1:0));
   let best=[];
   for(const seed of order){if(degree(seed)+1<best.length)continue;const candidate=[seed];for(const i of order)if(i!==seed&&candidate.every(j=>links[i].has(j)))candidate.push(i);if(candidate.length>best.length)best=candidate;}
   const selected=new Set(best);groups.push(best.map(i=>bucket[i]).sort((a,b)=>positions.get(a)-positions.get(b)));remaining=remaining.filter(i=>!selected.has(i));
  }
 }
 return groups.sort((a,b)=>positions.get(a[0])-positions.get(b[0]));
}
function photoKey(value){
 if(!value)return "";
 try{
  const u=new URL(value);
  if(!/^https:$/.test(u.protocol)||/placeholder|default|no[-_]?image|logo|watermark/i.test(u.pathname))return '';
  const path=u.pathname.split('!')[0];
  if(path.length<12)return '';
  return /^img\d*\.591\.com\.tw$/.test(u.hostname)?'591:'+path:u.origin+path+u.search;
 }catch{return '';}
}
function strongEvidence(a,b){
 if(!a.floor||a.floor!==b.floor||!a.area||!b.area||Math.abs(a.area-b.area)>0.05)return false;
 if(!sameFacts({...a,price:1},{...b,price:1}))return false;
 if(a.rooms!=null&&b.rooms!=null&&a.rooms!==b.rooms)return false;
 if(a.main&&b.main&&Math.abs(a.main-b.main)>0.1)return false;
 const exactDoor=a.road&&a.road===b.road&&a.number&&a.number===b.number&&a.unit&&a.unit===b.unit&&a.section===b.section&&a.lane===b.lane&&a.alley===b.alley;
 return !!(exactDoor||(a.photo&&a.photo===b.photo&&a.community&&a.community===b.community&&a.rooms!=null&&a.rooms===b.rooms));
}
// Link history without combining two agents' asking prices or changing their IDs.
function lineage(rows,separate=[],first=p=>Date.parse(p.firstMatchedAt||p.firstSeenAt||p.seenAt)||0){
 const links=new Map(),blocked=new Set(separate),buckets=new Map();
 const ordered=rows.filter(p=>p.kind!=='transaction'&&!blocked.has(p.id)).map(p=>({p,f:facts(p),at:first(p)})).filter(x=>x.at).sort((a,b)=>a.at-b.at||String(a.p.id).localeCompare(String(b.p.id)));
 for(const row of ordered){
  const {p,f,at}=row;
  if(!f.city||!f.district||!f.area)continue;
  const key=JSON.stringify([f.city,f.district,Math.floor(f.area)]);
  const pool=buckets.get(key)||[];
  const candidates=[];
  for(const k of new Set([Math.floor(f.area-.301),Math.floor(f.area),Math.floor(f.area+.301)])){
   for(const other of buckets.get(JSON.stringify([f.city,f.district,k]))||[]){
    if(other.at>=at||other.p.id===p.id)continue;
    const strong=strongEvidence(f,other.f);
    if(!strong&&!sameFacts(f,other.f))continue;
    const off=['off','unavailable'].includes(other.p.availability);
    const ended=Date.parse(other.p.offConfirmedAt||other.p.linkCheckedAt||other.p.detailCheckedAt)||0;
    if(off&&(!strong||!ended||ended>at))continue;
    candidates.push({p:other.p,at:other.at,strong,off:off&&ended>0&&ended<=at});
   }
  }
  if(candidates.length){
   const active=candidates.filter(x=>!x.off),choice=(active.length?active:candidates).sort((x,y)=>Number(y.strong)-Number(x.strong)||y.at-x.at)[0];
   links.set(p.id,{kind:active.length?'部分新上市':'疑似重刊',prior:choice.strong&&candidates.filter(x=>x.strong).length===1?choice.p:null});
  }
  pool.push(row);buckets.set(key,pool);
 }
 return links;
}
function priceSummary(p){
 const events=(p.priceEvents||[]).filter(e=>e.from>0&&e.to>0&&e.from!==e.to);
 const initial=Number(p.initialAsk||events[0]?.from||p.priceBeforeDrop||p.lastKnownPrice||p.price);
 const current=Number(p.price);
 if(!(initial>0&&current>0))return '';
 const money=n=>Number(n).toLocaleString('zh-TW',{maximumFractionDigits:2});
 const net=initial-current;
 return '首次記錄 '+money(initial)+' 萬'+(events.length&&Number(events.at(-1).to)===current?' · 上次 '+money(events.at(-1).from)+' 萬':'')+' · 現價 '+money(current)+' 萬'+(net?' · 累計'+(net>0?'降':'漲')+money(Math.abs(net))+' 萬（'+(Math.abs(net)*100/initial).toFixed(1)+'%）':'');
}
function priceDetails(p){
 const drop=(p.priceEvents||[]).filter(e=>+e.from>+e.to&&+e.to>0).at(-1);
 const when=Date.parse(drop?.at);
 const latest=Number.isFinite(when)?' · 最近降價 '+new Date(when).toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei'}):'';
 const lines=(p.priceEvents||[]).filter(e=>e.from>0&&e.to>0&&e.from!==e.to).slice().reverse().map(e=>{
  const t=Date.parse(e.at);
  const date=Number.isFinite(t)?new Date(t).toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei'}):'日期待確認';
  return '<li>'+date+'　'+Number(e.from).toLocaleString('zh-TW')+' → '+Number(e.to).toLocaleString('zh-TW')+' 萬</li>';
 });
 return lines.length?'<details class="crm-price-history"><summary>'+((priceSummary(p)||'歷次開價（目前價格待確認）')+latest).split(' · ').map(part=>'<span style="display:inline-block">'+part+'</span>').join(' · ')+'</summary><ol>'+lines.join('')+'</ol></details>':'';
}
function sortValue(p,field){const area=num(p.area),price=num(p.price);if(field==='unit')return area>0&&price>0?price/area:null;const value=num(p[field]);return value!==null&&(field==='age'?value>=0:value>0)?value:null;}
function sortGroups(groups,order,ack){const [field,direction]=String(order).split(':'),numeric=['area','price','unit','age'].includes(field)&&['asc','desc'].includes(direction);return groups.map((g,i)=>({g,i,v:numeric?sortValue(g[0].p,field):null,fresh:ack!==undefined&&g.some(({p})=>Date.parse(p.firstMatchedAt)>ack||(Date.parse(p.priceDroppedAt)>ack&&p.priceBeforeDrop>p.price))})).sort((a,b)=>Number(b.fresh)-Number(a.fresh)||(numeric?(a.v===null?(b.v===null?a.i-b.i:1):b.v===null?-1:(a.v-b.v)*(direction==='asc'?1:-1)||a.i-b.i):a.i-b.i)).map(x=>x.g);}

function comparisonIndex(rows,separate=[]){
 const blocked=new Set(separate),buckets=new Map(),index=new Map();
 const sites={'591':'sale.591.com.tw',sinyi:'www.sinyi.com.tw',yungching:'buy.yungching.com.tw'};
 for(const p of rows){
  if(!p.id||blocked.has(p.id)||p.kind==='transaction'||p.missingScans||!(Number(p.price)>0&&Number.isFinite(+p.price)))continue;
  if(p.availability&&!['available','active'].includes(p.availability)||p.source==='591'&&!p.availability)continue;
  let url;try{url=new URL(p.url)}catch{continue}
  if(url.origin!=='https://'+sites[p.source]||!Object.hasOwn(sites,p.source)||url.username||url.password||url.pathname==='/')continue;
  const f=facts(p);
  if(!f.floor||!f.area||!(f.unit&&f.number))continue;
  const key=JSON.stringify([f.city,f.district,f.road,f.section,f.lane,f.alley,f.number,f.floor,f.unit]);
  if(!buckets.has(key))buckets.set(key,[]);
  buckets.get(key).push({f,p,url:url.href});
 }
 for(const bucket of buckets.values()){
  if(new Set(bucket.map(x=>x.p.source)).size<2)continue;
  const compatible=(a,b)=>a.f.road&&strongEvidence(a.f,b.f)&&
   ['parking','parkingType','parkingArea','parkingPrice'].every(k=>a.p[k]==null||b.p[k]==null||a.p[k]===b.p[k]);
  const sets=[];
  for(const x of bucket){
   let group=sets.find(g=>g.every(y=>compatible(x,y)));
   if(!group)sets.push(group=[]);
   group.push(x);
  }
  for(const group of sets){
   if(new Set(group.map(x=>x.p.source)).size<2)continue;
   group.sort((a,b)=>a.p.price-b.p.price);
   for(const {p} of group)index.set(p.id,group);
  }
 }
 return index;
}
function comparisonHtml(group){
 if(!group?.length)return '';
 const money=n=>Number(n).toLocaleString('zh-TW',{maximumFractionDigits:2}),low=+group[0].p.price;
 return '<details class="crm-compare"><summary>跨站最低 '+money(low)+' 萬 · 價差 '+money(group.at(-1).p.price-low)+' 萬</summary>'+
 group.map(({p,url})=>'<div><a target="_blank" rel="noopener noreferrer" href="'+url.replaceAll('&','&amp;').replaceAll('"','&quot;')+'">'+({'591':'591',sinyi:'信義',yungching:'永慶'})[p.source]+' '+money(p.price)+' 萬 ↗</a>'+priceDetails(p)+'</div>').join('')+'</details>';
}

function demandScope(c){
 const ds=c.bDemands?.length?c.bDemands:[c];
 return JSON.stringify(ds.map(d=>[floorEngine.searchScope([d]),d.areaOther||'']).sort());
}
function reviewState(c){
 const state=c?.buyerMatching||{},tracking=state.tracking||{};
 let scope,copy;
 for(const [id,t] of Object.entries(tracking)){
  if(t?.status!=='rejected'||!t.rejectedFor||t.rejectedFor===(scope??=demandScope(c)))continue;
  copy??={...tracking};
  copy[id]={...t,status:'unread'};
 }
 return copy?{...state,tracking:copy,hidden:(state.hidden||[]).filter(id=>copy[id]===tracking[id])}:state;
}
function dropLabel(d,p){
 const money=n=>n.toLocaleString('zh-TW',{maximumFractionDigits:2});
 const prev=+p.priceBeforeDrop,now=+p.price;
 if(!(prev>now&&now>0))return '';
 const number=v=>Number(String(v??'').replace(/[,萬\s]/g,''));
 const limits=!d.budgetMin&&!d.budgetMax?String(d.budget||'').split(/[-~～]/):[];
 const min=number(d.budgetMin||limits[0]),max=number(d.budgetMax||limits[1]);
 const inside=n=>n>0&&n>=min&&n<=max;
 const history=p.priceEvents||[];
 const earlier=[p.initialAsk,...history.map(e=>e.from)];
 const crossed=max>0&&prev>max&&inside(now);
 const first=crossed&&!p.priorPriceOnly&&!earlier.some(inside)&&history.length<30&&(!p.initialAsk||+p.initialAsk===+(history[0]?.from??prev));
 return '降價 '+money(prev-now)+' 萬（'+((prev-now)*100/prev).toFixed(1)+'%）'+(crossed?(first?' · 首次記錄降至預算內':' · 降至預算內'):'');
}
function competition(groups,e,events,engine,now=Date.now()){
 const names=engine.aliases(e.config);
 if(!names.length)return '';
 const prices=[],units=[],recent=new Set(events.filter(x=>['New','部分新上市'].includes(x.kind)&&Date.parse(x.at)>now-86400000&&Date.parse(x.at)<=now).map(x=>x.listingId));
 let fresh=0;
 const candidates=groups.flatMap(g=>g.map(r=>r.p)).filter(p=>p.availability==='active'&&!p.missingScans&&p.kind!=='transaction'&&p.price>0&&Number.isFinite(+p.price)&&p.community&&names.includes(engine.communityName(p.community))&&!engine.excluded(e.config,p)&&engine.assess(e.config,p).match&&!engine.assess(e.config,p).missing.length);
 const comparisons=comparisonIndex(candidates),seen=new Set();
 for(const g of group(candidates.map(p=>({p})))){
  const rows=g.flatMap(({p})=>comparisons.get(p.id)?.map(x=>x.p)||[p]);
  if(rows.some(p=>seen.has(p.id)))continue;
  rows.forEach(p=>seen.add(p.id));
  const p=rows.reduce((a,b)=>+a.price<=+b.price?a:b);
  prices.push(+p.price);
  if(p.area>0)units.push(p.price/p.area);
  if(rows.some(x=>recent.has(x.id)))fresh++;
 }
 if(!prices.length)return '同社區暫無可比較的在售物件';
 const own=Number(String(e.p?.price??'').replace(/[,，\s]/g,'').replace(/萬(?:元)?$/,''));
 const money=n=>n.toLocaleString('zh-TW',{maximumFractionDigits:2});
 return ['同社區 '+prices.length+' 組','近 24 小時新增刊登 '+fresh+' 組','最低 '+money(Math.min(...prices))+' 萬',
 units.length?'平均 '+money(units.reduce((a,b)=>a+b,0)/units.length)+' 萬／坪（'+units.length+' 組）':'單價資料不足',
 own>0?'本案 '+money(own)+' 萬 · 低至高第 '+(1+prices.filter(n=>n<own).length)+'／'+(prices.length+1):'本案開價待填'].join('　');
}
const api={demandScope,reviewState,dropLabel,competition,comparisonIndex,comparisonHtml,lineage,priceSummary,priceDetails,same,group,warnings,sortValue,sortGroups};if(typeof module!=='undefined')module.exports=api;root.BuyerGrouping=api;
})(typeof window==='undefined'?globalThis:window);
