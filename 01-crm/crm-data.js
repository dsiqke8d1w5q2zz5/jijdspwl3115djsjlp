
/** @typedef {{id:string, types?:string[], schedules?:object[], todos?:object[]}} Customer */
/** @typedef {{date:string, feeTax?:string|number, intermediaries?:object[]}} PerformanceRow */
const CRMData=(()=>{
'use strict';
const format='CRM-backup-1';
const fields=Object.freeze({perfRecords:'__perfRecords',crmTemplates:'__templates',crmSigningTemplates:'__signingTemplates',crmOtherTemplates:'__otherTemplates'});
const meta=Object.freeze({__perfRecords:'records',__templates:'items',__signingTemplates:'items',__otherTemplates:'items',__checkIn:'data'});
const markers=Object.keys(meta);
const storage=Object.freeze({...fields,checkIn:'__checkIn'});
const marker=row=>markers.find(k=>row[k]);
const customer=row=>!marker(row);
function clientLists() { return ['history','contactLog','bDemands','sProperties','rProperties','deals','dAddrs']; }
/** @param {Customer[]} rows */
function validCustomers(rows){
    return Array.isArray(rows)&&new Set(rows.map(c=>c?.id)).size===rows.length&&rows.every(c=>c&&typeof c==='object'&&!Array.isArray(c)&&
        typeof c.id==='string'&&c.id.trim()&&(!c.types||Array.isArray(c.types))&&
        [...clientLists(),'schedules','todos','doneSchedules','doneTodos','contacts'].every(k=>c[k]==null||Array.isArray(c[k])&&c[k].every(r=>r&&typeof r==='object'&&!Array.isArray(r))));
}
function pack(rows,values){
 const data=rows.filter(customer);
 for(const [key,tag] of Object.entries(storage)){
   if(values[key]!==undefined)data.push({[tag]:true,[meta[tag]]:values[key]});
 }
 return data;
}
function split(data){
 if(!Array.isArray(data))throw Error('資料必須是清單');
 const clients=[],extras={};
 for(const row of data){
    if(!row||typeof row!=='object'||Array.isArray(row))throw Error('資料列格式異常');
    const keys=markers.filter(k=>row[k]);
    if(!keys.length){clients.push(row);continue;}
    const k=keys[0],v=row[meta[k]];
    if(row.id||keys.length!==1||extras[k]||!v||typeof v!=='object'||(k==='__checkIn'?Array.isArray(v):!Array.isArray(v)||v.some(x=>!x||typeof x!=='object'||Array.isArray(x))))throw Error('附加資料格式異常');
    extras[k]=row;
 }
 if(!validCustomers(clients))throw Error('客戶資料格式異常');
 return {clients,data,extras};
}
function unpack(data){
 if(typeof data?.payload==='string')data=JSON.parse(data.payload);
 if(data?.format!==undefined){
    if(data.format!==format)throw Error('不支援的備份版本');
    data=data.rows;
 }
 if(Array.isArray(data?.db))data=[...data.db,...(Array.isArray(data.perfRecords)?[{__perfRecords:true,records:data.perfRecords}]:[])];
 const parsed=split(data);
 if(!parsed.clients.some(c=>!c._system&&!c._deleted))throw Error('無可還原客戶');
 return parsed;
}
return Object.freeze({format,fields,storage,customer,marker,clientLists,validCustomers,pack,split,unpack});
})();
