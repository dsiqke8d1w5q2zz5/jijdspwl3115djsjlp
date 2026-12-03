(function(){
'use strict';
// Search continues in the extension; postpone local reconciliation while editing.
const editors=new Set([document.getElementById('fModal')].filter(Boolean));
function busy(){for(const root of editors){if(!root.isConnected){editors.delete(root);continue;}if(root.getClientRects().length)return true;}return false;}
let lastInteraction=0;
for(const type of ['pointerdown','keydown','input','wheel','touchstart'])document.addEventListener(type,()=>{lastInteraction=Date.now();},{capture:true,passive:true});
async function wait(){while(busy()||Date.now()-lastInteraction<750)await new Promise(resolve=>setTimeout(resolve,250));}
window.CRMEditingIdle={track:root=>editors.add(root),wait};
})();
