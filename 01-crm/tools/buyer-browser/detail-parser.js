'use strict';
// Only the extension worker may submit already validated listing URLs.
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
 if(sender.id!==chrome.runtime.id||sender.tab||sender.url!==chrome.runtime.getURL('background.js')||msg.type!=='parse591')return;
 const rows=msg.rows;
 if(!Array.isArray(rows)||!rows.length||rows.length>3||rows.some(p=>!/^591:\d+$/.test(p.id)||p.url!=='https://sale.591.com.tw/home/house/detail/2/'+p.id.slice(4)+'.html'))return;
 globalThis.crm591WorkerTransport=true;
 crmVerifyListings(rows.map(p=>({id:p.id,url:p.url,source:'591'}))).then(checks=>reply({checks}),()=>reply({error:'補讀失敗'}));
 return true;
});