// One immutable input per import. Keep the existing per-buyer IndexedDB transaction.
importScripts('buyer-match-engine.js?v=20261220accuracy','buyer-results.js?v=20261220accuracy');
let feed,ids;
self.onmessage=async ({data})=>{
 try{
  if(data.feed){feed=data.feed;ids=new Set(feed.listings.map(p=>p.id));return;}
  const result=await BuyerResults.commit(data.buyer,feed,data.at,ids);
  self.postMessage({result});
 }catch(error){self.postMessage({error:error.message});}
};
