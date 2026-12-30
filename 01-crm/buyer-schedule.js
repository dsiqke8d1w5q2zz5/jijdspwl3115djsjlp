(function(root){
'use strict';
function day(value){const d=new Date(value);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
const kindCache=new WeakMap();
function listingKinds(c,rows){
 const separate=JSON.stringify(c?.buyerMatching?.separateListings||[]),prior=kindCache.get(rows);
 if(prior?.separate===separate)return prior.result;
 const result=new Map(),first=p=>Date.parse(p.firstMatchedAt||p.firstSeenAt||p.seenAt)||0;
 for(const p of rows)result.set(p.id,'New');
 const links=root.BuyerGrouping?.lineage?.(rows,c?.buyerMatching?.separateListings||[],first)||new Map();
 for(const [id,link] of links)result.set(id,link.kind);
 result.links=links;kindCache.set(rows,{result,separate});
 return result;
}
function sync(c,rows,save,now=new Date()){
 if(!c||c._deleted||c.archived||c.buyerMatching?.auto!==true)return false;
 const date=day(now),state=root.BuyerGrouping?.reviewState?.(c)||c.buyerMatching,ack=Date.parse(state.acknowledgedAt)||0,ds=c.bDemands?.length?c.bDemands:[c];
 const id='buyer-match:'+c.id+':'+date,old=c.searchReportEvents,items=structuredClone(old||[]),existing=items.find(s=>s.id===id);
 const demandEvents={...existing?.matchDemandEvents};
 const priorities={},events={},matched=new Map();let kindsById;
 for(const p of rows){
  if(state.hidden?.includes(p.id)||state.tracking?.[p.id]?.status==='rejected')continue;
  for(const [kind,stamp] of [['New',p.firstMatchedAt],['Down',p.priceDroppedAt],['重新上架',p.relistedAt]]){
   if((Date.parse(stamp)>ack||existing?.matchEvents?.[p.id+'|'+kind+'|'+stamp])&&day(stamp)===date){const statuses=ds.map(d=>root.BuyerMatchEngine.evaluate(d,p).status),ok=statuses.map(status=>status!=='excluded');if(!ok.some(Boolean))continue;
   const eventId=p.id+'|'+kind+'|'+stamp;
   events[eventId]=kind==='New'?(kindsById??=listingKinds(c,rows)).get(p.id):kind;
   const down=kind==='Down';
   priorities[eventId]=events[eventId]==='New'&&statuses.includes('matched')?1:
    down&&p.price>0&&p.price<=p.priceBeforeDrop*0.95?2:down?4:5;
   const keys=[];
   ds.forEach((d,i)=>{
    if(!(ok[i])||!root.schedulePropertyRef)return;
    const ref=root.schedulePropertyRef(c,{...d,areaDisplay:d.areaDisplay||[...(d.areaCities||[]),...(d.areaDists||[])].join('、')},'經營買方');
    if(!ref)return;
    const key=ref.propertyKey||ref.fingerprint;
    if(key){matched.set(key,ref);keys.push(key);}
   });
   if(keys.length)demandEvents[eventId]=keys;}

  }
 }
 if(!Object.keys(events).length)return false;

 if(existing&&Object.keys(events).every(k=>existing.matchEvents?.[k]===events[k]&&JSON.stringify(existing.matchDemandEvents?.[k])===JSON.stringify(demandEvents[k])))return false;
 const all={...existing?.matchEvents,...events},kinds=new Set(Object.values(all));
 const memo='有 '+['New','部分新上市','疑似重刊','重新上架','Down'].filter(kind=>kinds.has(kind)).map(k=>({New:'首次收錄',部分新上市:'新增刊登',Down:'降價'})[k]||k).join('、')+' 物件';
 // A genuinely new event reopens today's reminder; replaying a completed/deleted event never does.
 const refs=[...new Map([...(existing?.matchDemandRefs||[]),...matched.values()].map(r=>[r.propertyKey||r.fingerprint,r])).values()];const entry={...existing,...(refs.length===1?{propertyRef:refs[0],schedType:'經營買方'}:{}),id,date:existing?.date||date,time:existing?.time||'',memo,matchDemandRefs:[...new Map([...(existing?.matchDemandRefs||[]),...matched.values()].map(r=>[r.propertyKey||r.fingerprint,r])).values()],matchEvents:all,matchDemandEvents:demandEvents,matchPriority:{...existing?.matchPriority,...priorities},_deleted:existing&&Object.keys(events).every(k=>existing.matchEvents?.[k])?existing._deleted:false,updatedAt:now.toISOString()};
 if(refs.length>1){delete entry.propertyRef;if(existing)delete existing.propertyRef;}
 if(existing)Object.assign(existing,entry);else items.push(entry);
 c.searchReportEvents=items;
 if(!save()){c.searchReportEvents=old;return false;}
 return true;
}
function badges(s){const id=s.scheduleId||s.id;if(!String(id||'').startsWith('buyer-match:')||s.propertyRef)return '';const c=typeof DB!=='undefined'?DB.find(c=>(c.schedules||[]).some(x=>x.id===id)):null;if(!c)return '';const original=c.schedules.find(x=>x.id===id);if(original.matchDemandRefs?.length)return original.matchDemandRefs.map(r=>root.schedulePropertyBadge(r,'經營買方')).join('');return (c.bDemands||[]).map(d=>root.schedulePropertyBadge(root.schedulePropertyRef(c,d,'經營買方'),'經營買方')).join('');}
function repair(){if(typeof DB==='undefined')return;let changed=false;for(const c of DB){if(c.bDemands?.length!==1)continue;for(const s of c.schedules||[]){if(String(s.id||'').startsWith('buyer-match:')&&!s.propertyRef){s.propertyRef=root.schedulePropertyRef(c,c.bDemands[0],'經營買方');s.schedType='經營買方';s.updatedAt=new Date().toISOString();changed=true;}}}if(changed){persist();if(typeof render==='function')render();}}setTimeout(repair,0);
root.BuyerSchedule={sync,badges,listingKinds};
})(globalThis);
