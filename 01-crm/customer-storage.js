/* Lossless, atomic local customer storage. Cloud payloads and exports stay ordinary JSON. */
(function(root){
 'use strict';
 const prefix='CRM-LZ1:',partsPrefix='CRM-LZ2:',workerURL=root.document?.currentScript?.src?new URL('./customer-storage-worker.js',root.document.currentScript.src):null;
 const parts=new Map();let partBytes=0,cachedStored,cachedJSON,worker;
 function remember(raw,packed){if(parts.has(raw))return;parts.set(raw,packed);partBytes+=raw.length*2+packed.length*2;while(partBytes>32*1024*1024&&parts.size>1){const first=parts.keys().next().value;partBytes-=first.length*2+parts.get(first).length*2;parts.delete(first);}}
 function pack(raw){if(parts.has(raw))return parts.get(raw);const compressed=raw.length>1000&&root.LZString?root.LZString.compressToUTF16(raw):'';const packed=compressed&&compressed.length<raw.length?'z'+compressed:'j'+raw;remember(raw,packed);return packed;}
 function decode(value){
  if(value==null)return value;
  if(value===cachedStored)return cachedJSON;
  let json=value;
  if(value.startsWith(partsPrefix)){
   const list=JSON.parse(value.slice(partsPrefix.length));if(!Array.isArray(list))throw Error('客戶資料格式錯誤');
   const unpack=p=>{if(typeof p!=='string'||!['z','j'].includes(p[0]))throw Error('客戶資料區塊錯誤');const raw=p[0]==='z'?root.LZString.decompressFromUTF16(p.slice(1)):p.slice(1);if(!raw)throw Error('客戶資料解壓縮失敗');remember(raw,p);return raw;};
   json='['+list.map(record=>{if(typeof record==='string')return unpack(record);if(!record||typeof record!=='object'||Array.isArray(record))throw Error('客戶資料區塊格式錯誤');return '{'+Object.entries(record).map(([key,p])=>JSON.stringify(key)+':'+unpack(p)).join(',')+'}';}).join(',')+']';JSON.parse(json);
  }else if(value.startsWith(prefix)){
   json=root.LZString.decompressFromUTF16(value.slice(prefix.length));if(!json)throw Error('客戶資料解壓縮失敗，請保留本機資料並匯出備份');JSON.parse(json);
  }
  cachedStored=value;cachedJSON=json;return json;
 }
 // Prepare unchanged customer blocks off the UI thread. No background write changes saved data.
 function warm(value){
  if(worker||!value||value.length<=200000||!root.Worker||!root.LZString||!workerURL||!['http:','https:'].includes(workerURL.protocol))return;
  try{worker=new Worker(workerURL);worker.onmessage=e=>{for(const [raw,packed] of e.data.parts||[])remember(raw,packed);worker.terminate();worker=null;};worker.onerror=()=>{worker.terminate();worker=null;};worker.postMessage(value);}catch{worker?.terminate();worker=null;}
 }
 function get(){try{const value=decode(localStorage.getItem('reCRM'));if(!parts.size)warm(value);return value;}catch(e){root.CRMCustomerStorage.readError=true;throw e;}}
 function set(value){
  if(root.CRMCustomerStorage.readError)throw Error('本機資料讀取失敗，已停止覆寫');
  let packed=value;
  if(value.length>200000&&root.LZString){
   const records=JSON.parse(value);
   // Keep unusual non-array/pretty-printed legacy input byte-for-byte compatible.
   if(Array.isArray(records)&&JSON.stringify(records)===value)packed=partsPrefix+JSON.stringify(records.map(record=>record&&typeof record==='object'&&!Array.isArray(record)?Object.fromEntries(Object.entries(record).map(([key,value])=>[key,pack(JSON.stringify(value))])):pack(JSON.stringify(record))));
   else packed=prefix+root.LZString.compressToUTF16(value);
  }
  // Only replace the committed copy after all blocks are ready; quota failure keeps the old copy.
  try{let stored=packed.length<value.length?packed:value;
   try{localStorage.setItem('reCRM',stored);}catch(e){
    // Tight quotas may still need the denser legacy encoding. Both attempts are atomic.
    if(e.name!=='QuotaExceededError'||value.length<=200000||!root.LZString)throw e;
    stored=prefix+root.LZString.compressToUTF16(value);localStorage.setItem('reCRM',stored);
   }
   cachedStored=stored;cachedJSON=value;root.CRMCustomerStorage.failed=false;return stored;
  }catch(e){root.CRMCustomerStorage.failed=true;throw e;}
 }
 root.CRMCustomerStorage={get,set,decode};
})(window);
