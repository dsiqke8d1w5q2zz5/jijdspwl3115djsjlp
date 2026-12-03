/* Filter only official transaction rows by the mandatory geographic condition.
   Listings/candidates, source coverage and historical stored records are unchanged. */
(function(root){
'use strict';
const E=root.InventoryMarketEngine||(typeof require==='function'?require('./inventory-market-engine.js'):null);
function transactionScope(config,feed){
 const target=E.location(config.address);
 return {...feed,listings:feed.listings.filter(p=>{
  if(p.kind!=='transaction')return true;
  if(!target)return false;
  const place=E.location(p.address)||E.location((p.city||'')+(p.district||''));
  return !!place&&target.city===place.city&&!!place.district&&target.district===place.district;
 })};
}
const api={transactionScope};if(typeof module!=='undefined')module.exports=api;root.InventoryFeedScope=api;
})(typeof window==='undefined'?globalThis:window);
