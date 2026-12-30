const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const {schema,period}=vm.runInNewContext(source('crm-data.js')+'\n'+source('crm-period.js')+'\n({schema:CRMData,period:crmPeriod})');
const db=[{id:'c',name:'測試',schedules:[{id:'a'},{id:'b'}],custom:123}];
const values={perfRecords:[{fee:'1000'}],crmTemplates:[],crmSigningTemplates:[{}],crmOtherTemplates:[],checkIn:{}};
const rows=schema.pack(db,values);
assert.equal(rows.length,6);
for(const data of [rows,{format:schema.format,rows},{payload:JSON.stringify(rows)}]){
 const result=schema.unpack(data);
 assert.equal(JSON.stringify(result.clients),JSON.stringify(db));
 assert.equal(Object.keys(result.extras).length,5);
}
assert.equal(schema.unpack({db,perfRecords:values.perfRecords}).extras.__perfRecords.records[0].fee,'1000');
assert.equal(schema.pack(db,{}).length,1);
for(const bad of [[],[null],db.concat(db),[...rows,rows[1]],db.concat({__checkIn:true,data:[]}),db.concat({__templates:true,items:[null]}),{format:'unknown',rows}])assert.throws(()=>schema.unpack(bad));
const dates=['2023-12-31','2024-01-01','2024-02-29','2024-03-31','2024-04-01','2024-12-31','2025-01-01'];
const run=(range,params={})=>period(dates.map(date=>({date})),range,new Date(2024,1,15),params).map(r=>r.date);
assert.deepEqual(run('month'),dates.slice(2,3));
assert.deepEqual(run('quarter'),dates.slice(1,4));
assert.deepEqual(run('year'),dates.slice(1,6));
assert.deepEqual(run('history',{mode:'range',start:dates[2],end:dates[2]}),[dates[2]]);
assert.deepEqual(run('history',{mode:'yearMonth',year:2024,month:'all'}),run('year'));
console.log('PASS data versions, malformed backups, periods and leap day');
