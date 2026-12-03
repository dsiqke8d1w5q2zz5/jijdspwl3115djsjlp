/* Precompute lossless per-customer compression without blocking the page. */
importScripts('./vendor/lz-string-1.5.0.min.js');
self.onmessage=function(event){
 try{const records=JSON.parse(event.data);if(!Array.isArray(records)){self.postMessage({parts:[]});return;}
 const parts=records.flatMap(record=>record&&typeof record==='object'&&!Array.isArray(record)?Object.values(record):[record]).map(value=>{const raw=JSON.stringify(value),compressed=raw.length>1000?LZString.compressToUTF16(raw):'';return [raw,compressed&&compressed.length<raw.length?'z'+compressed:'j'+raw];});self.postMessage({parts});
 }catch{self.postMessage({parts:[]});}
};
