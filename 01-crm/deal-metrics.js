(function(){
'use strict';
const style=document.createElement('style');style.textContent='.deal-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px}.deal-metrics label{display:flex;flex-direction:column;gap:3px;min-width:0;font-size:13px;color:var(--text)}.deal-metrics input{width:100%;min-width:0;box-sizing:border-box}.deal-metrics .input-grp{min-width:0}.deal-metrics small{grid-column:1/-1;line-height:1.5}.deal-metrics button{align-self:start;font-size:12px}.deal-box>.deal-fields{grid-template-columns:minmax(0,1fr)!important}.deal-box .deal-f-price{display:none}.deal-box .deal-community,.deal-box .deal-addr{width:100%;min-width:0;box-sizing:border-box}';document.head.append(style);
const number=v=>Number(String(v).replace(/[,，]/g,''));
window.mountDealMetrics=function(block,d){
 const root=document.createElement('div');root.className='deal-metrics';
 root.innerHTML='<label>坪數（含車位）<span class="input-grp"><input class="deal-area" inputmode="decimal"><span class="input-sfx">坪</span></span></label><label>車位<input class="deal-parking" placeholder="例如：坡道平面 B2-7／無"></label><label>成交總價<span class="input-grp"><input class="deal-total" inputmode="decimal"><span class="input-sfx">萬</span></span></label><label>單價<span class="input-grp"><input class="deal-unit-price" inputmode="decimal"><span class="input-sfx">萬/坪</span></span></label><small>自動單價＝總價 ÷ 坪數（含車位）；也可手動輸入單價。</small><button type="button">恢復自動計算單價</button>';
 block.append(root);
 for(const selector of ['.deal-community','.deal-addr','.deal-parking']){
  const input=block.querySelector(selector),text=document.createElement('textarea');text.className=input.className;text.placeholder=input.placeholder;text.value=input.value;text.rows=1;text.style.cssText='width:100%;min-width:0;box-sizing:border-box;resize:vertical;overflow:hidden;line-height:1.5';input.replaceWith(text);
  const resize=()=>{text.style.height='auto';text.style.height=Math.max(34,text.scrollHeight+2)+'px';};text.addEventListener('input',resize);new ResizeObserver(resize).observe(text);
 }
 const get=k=>root.querySelector('.deal-'+k),price=block.querySelector('.deal-price');
 get('area').value=d.area||'';get('parking').value=d.parking||'';get('total').value=price.value;get('unit-price').value=d.unitPrice||'';
 block._unitPriceMode=d.unitPriceMode||(d.unitPrice?'manual':'auto');
 const calculate=()=>{if(block._unitPriceMode!=='auto')return;const a=number(get('area').value),p=number(get('total').value);get('unit-price').value=a>0&&p>=0&&get('total').value.trim()!==''?String(Math.round(p/a*100)/100):'';};
 get('area').addEventListener('input',calculate);get('total').addEventListener('input',()=>{price.value=get('total').value;calculate();});get('unit-price').addEventListener('input',()=>block._unitPriceMode='manual');root.querySelector('button').onclick=()=>{block._unitPriceMode='auto';calculate();};calculate();
 if(d.priceFromInventory){const note=document.createElement('small');note.textContent='總價由庫存開價帶入，請確認實際成交價。';root.append(note);}
};
window.readDealMetrics=row=>({area:row.querySelector('.deal-area')?.value.trim()||'',parking:row.querySelector('.deal-parking')?.value.trim()||'',unitPrice:row.querySelector('.deal-unit-price')?.value.trim()||'',unitPriceMode:row._unitPriceMode||'auto'});
})();
