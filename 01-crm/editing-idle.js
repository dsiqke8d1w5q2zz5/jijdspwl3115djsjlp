(function(){
'use strict';
// Search continues in the extension; postpone local reconciliation while editing.
const editors=new Set([document.getElementById('fModal')].filter(Boolean));
function busy(){for(const root of editors){if(!root.isConnected){editors.delete(root);continue;}if(root.getClientRects().length)return true;}return false;}
let lastInteraction=0;
for(const type of ['pointerdown','keydown','input','wheel','touchstart'])document.addEventListener(type,()=>{lastInteraction=Date.now();},{capture:true,passive:true});
// A real task boundary lets pending input and paint run between background batches.
async function wait(){do{await new Promise(resolve=>setTimeout(resolve,50));}while(busy()||Date.now()-lastInteraction<900);await new Promise(resolve=>{if(window.requestIdleCallback)requestIdleCallback(resolve,{timeout:250});else setTimeout(resolve,0);});if(busy()||Date.now()-lastInteraction<900)return wait();}
window.CRMEditingIdle={track:root=>editors.add(root),wait};
})();
