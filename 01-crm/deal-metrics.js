(function(){
'use strict';
const style=document.createElement('style');style.textContent='.deal-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px}.deal-metrics label{display:flex;flex-direction:column;gap:3px;min-width:0;font-size:13px;color:var(--text)}.deal-metrics input{width:100%;min-width:0;box-sizing:border-box}.deal-metrics .input-grp{min-width:0}.deal-metrics small{grid-column:1/-1;line-height:1.5}.deal-metrics button{align-self:start;font-size:12px}.deal-box>.deal-fields{grid-template-columns:minmax(0,1fr)!important}.deal-box .deal-f-price{display:none}.deal-box .deal-community,.deal-box .deal-addr{width:100%;min-width:0;box-sizing:border-box}';document.head.append(style);

const polished=document.createElement('style');polished.textContent=`
#fModal .deal-box{--deal-height:36px}
#fModal .deal-box label{font-size:13px;font-weight:600;color:var(--text);line-height:1.4;min-width:0}
#fModal .deal-box .deal-fields{gap:8px!important}
#fModal .deal-box .deal-field-label{display:flex;flex-direction:column;gap:4px}
#fModal .deal-box textarea{font-family:inherit;font-size:14px;line-height:1.5;padding:7px 10px;border:1px solid var(--border);border-radius:7px;background:#fff;color:var(--text);resize:none!important;min-height:var(--deal-height)}
#fModal .deal-box .deal-metrics{gap:10px;align-items:start}
#fModal .deal-box .deal-metrics label{gap:4px}
#fModal .deal-box .deal-metrics .input-grp{display:flex;align-items:stretch;height:var(--deal-height)}
#fModal .deal-box .deal-metrics input{height:var(--deal-height);flex:1;width:0;padding:6px 10px;font-size:14px}
#fModal .deal-box .deal-metrics .input-sfx{height:var(--deal-height);display:flex;align-items:center;padding:0 9px;font-size:13px}
#fModal .deal-box .deal-date-row{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(100px,0.8fr);gap:10px!important;width:100%!important;max-width:370px;align-items:end;margin-bottom:8px!important}
#fModal .deal-box .deal-date-row .roc-date-wrap{width:100%;min-width:0;display:flex}
#fModal .deal-box .deal-date-row input,#fModal .deal-box .deal-date-row select,#fModal .deal-box .deal-date-row .cal-btn{height:var(--deal-height);min-height:var(--deal-height)}
#fModal .deal-box .deal-metrics small{font-size:12px;font-weight:400;color:var(--muted);margin:0;line-height:1.5}
#fModal .deal-box .deal-metrics .deal-auto-button{grid-column:1/-1;justify-self:start;border:1px solid #BED1E1;border-radius:6px;background:#F0F6FB;color:var(--deep);font-family:inherit;font-size:12px;padding:5px 9px;cursor:pointer}
#fModal .deal-box :is(input,textarea,select):focus{outline:2px solid #168CA7;outline-offset:1px}
@media(max-width:600px){#fModal .deal-box{--deal-height:40px}#fModal .deal-box .deal-metrics{grid-template-columns:minmax(0,1fr)}#fModal .deal-box .deal-date-row{max-width:none} }

#fModal .deal-box{container-type:inline-size;--deal-height:32px}
#fModal .deal-box .deal-date-row{grid-template-columns:190px 110px;max-width:308px;gap:8px!important;margin-bottom:6px!important}
#fModal .deal-box .deal-field-label{gap:2px}
#fModal .deal-box .deal-fields{gap:6px!important}
#fModal .deal-box textarea{padding:5px 9px;min-height:32px}
#fModal .deal-box .deal-metrics{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 10px;margin-top:6px}
#fModal .deal-box .deal-metrics label{gap:2px}
#fModal .deal-box .deal-parking-label{grid-column:auto}
#fModal .deal-box .deal-metrics .deal-summary{grid-column:1/-1;display:flex;flex-direction:row!important;flex-wrap:wrap;justify-content:flex-start;gap:6px;align-items:baseline;font-size:13px;font-weight:400;color:var(--text);margin:0}
#fModal .deal-box .deal-summary strong{font-weight:600;color:var(--deep)}
#fModal .deal-box .deal-summary input{display:none}
#fModal .deal-box .deal-metrics .deal-auto-button{padding:3px 8px}
@container(min-width:540px){#fModal .deal-box .deal-metrics{grid-template-columns:repeat(3,minmax(0,1fr))}#fModal .deal-box .deal-fields>.deal-field-label{flex-direction:row;align-items:start;gap:8px}#fModal .deal-box .deal-fields>.deal-field-label>span{width:64px;flex-shrink:0;padding-top:6px}#fModal .deal-box .deal-fields textarea{flex:1;width:0!important}}
@media(max-width:600px){#fModal .deal-box{--deal-height:36px}#fModal .deal-box .deal-date-row{grid-template-columns:minmax(0,190px) minmax(90px,110px)} }

#fModal .deal-box .deal-fields{grid-template-columns:minmax(0,1fr) minmax(0,1.8fr)!important;column-gap:10px!important}
#fModal .deal-box .deal-fields>.deal-field-label{flex-direction:column;align-items:stretch;gap:2px}
#fModal .deal-box .deal-fields>.deal-field-label>span{width:auto;padding:0}
#fModal .deal-box .deal-fields textarea{width:100%!important;flex:none}
#fModal .deal-box .deal-metrics{display:flex;flex-direction:column;gap:8px}
#fModal .deal-box :is(.deal-area-row,.deal-price-row){display:grid;gap:8px 10px;width:100%;min-width:0;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}
#fModal .deal-box .deal-metrics small{width:100%}
#fModal .deal-box .deal-metrics .deal-auto-button{align-self:flex-start}
@container(min-width:410px){#fModal .deal-box .deal-area-row:not(.deal-long-number){grid-template-columns:repeat(3,minmax(0,1fr))}}
@container(max-width:409px){#fModal .deal-box .deal-area-row label:last-child{grid-column:1/-1}}
@container(max-width:330px){#fModal .deal-box .deal-fields{grid-template-columns:minmax(0,1fr)!important}#fModal .deal-box :is(.deal-area-row,.deal-price-row){grid-template-columns:minmax(0,1fr)}}
`;document.head.append(polished);

const number=v=>Number(priceText(v).replaceAll(',',''));
const areaText=v=>String(v??'').trim()!==''&&Number.isFinite(number(v))?number(v).toFixed(2):String(v??'');
window.dealTotals=function(d){
 const raw=v=>String(v??'').trim(),num=v=>raw(v)===''?NaN:number(v);
 const area=num(d.buildingArea),price=num(d.price),parking=num(d.parkingArea);
 const noCar=!raw(d.parkingNo)&&!(num(d.area)>area)&&(!raw(d.parkingArea)||parking===0)&&(!raw(d.parkingPrice)||num(d.parkingPrice)===0)&&/^(無|無車位|沒有車位|0)?$/.test(raw(d.parking));
 const cost=noCar?0:num(d.parkingPrice);
 const total=area>0&&Number.isFinite(area)&&(noCar||Number.isFinite(parking)&&parking>=0)?(area+(noCar?0:parking)).toFixed(2):'';
 const unit=area>0&&Number.isFinite(area)&&Number.isFinite(price)&&cost>=0&&price>=cost?String(Math.round((price-cost)/area*100)/100):'';
 return {total,unit,missing:!noCar&&!raw(d.parkingPrice)};
};
window.mountDealMetrics=function(block,d){
 const root=document.createElement('div');root.className='deal-metrics';
 root.innerHTML='<label>總坪數（含車位）<span class="input-grp"><input class="deal-area" inputmode="decimal"><span class="input-sfx">坪</span></span></label><label>車位型態<input class="deal-parking" placeholder="例如：坡道平面／無"></label><label>成交總價<span class="input-grp"><input class="deal-total" inputmode="decimal"><span class="input-sfx">萬</span></span></label><label>建物單價<span class="input-grp"><input class="deal-unit-price" inputmode="decimal"><span class="input-sfx">萬/坪</span></span></label><small>建物單價＝（總價－車位價格）÷ 建物坪數；車位價格未確認時可手動輸入單價。</small><button type="button">恢復自動計算單價</button>';
 root.insertAdjacentHTML('afterbegin','<label>建物坪數<span class="input-grp"><input class="deal-building-area" inputmode="decimal"><span class="input-sfx">坪</span></span></label><label>車位坪數<span class="input-grp"><input class="deal-parking-area" inputmode="decimal"><span class="input-sfx">坪</span></span></label>');
 root.querySelector('.deal-unit-price').closest('label').before(Object.assign(document.createElement('label'),{innerHTML:'車位價格<span class="input-grp"><input class="deal-parking-price" inputmode="decimal" placeholder="選填"><span class="input-sfx">萬</span></span>'}));
 block.append(root);
 root.querySelector('button').classList.add('deal-auto-button');
 const summary=root.querySelector('.deal-area').closest('label');summary.className='deal-summary';summary.innerHTML='<span>總坪數</span><strong class="deal-area-display">—</strong><span>坪（含車位）</span><input class="deal-area" type="hidden">';
 const parkingLabel=root.querySelector('.deal-parking').closest('label');parkingLabel.className='deal-parking-label';
 const areaRow=document.createElement('div');areaRow.className='deal-area-row';for(const k of ['building-area','parking-area','parking-price'])areaRow.append(root.querySelector('.deal-'+k).closest('label'));
 const parkingRow=document.createElement('div');parkingRow.className='deal-price-row deal-parking-row';
 parkingRow.append(parkingLabel);parkingRow.insertAdjacentHTML('beforeend','<label>車位編號<input class="deal-parking-no" placeholder="例如：B2-07、B2-08"></label>');
 const priceRow=document.createElement('div');priceRow.className='deal-price-row';for(const k of ['total','unit-price'])priceRow.append(root.querySelector('.deal-'+k).closest('label'));
 root.append(areaRow,parkingRow,priceRow,summary,root.querySelector('small'),root.querySelector('button'));

 const date=block.querySelector('.deal-f-date'),role=block.querySelector('.deal-role'),dateRow=date.parentElement;dateRow.classList.add('deal-date-row');
 for(const [control,title] of [[date,'成交日期'],[role,'買／賣方']]){const label=document.createElement('label');label.className='deal-field-label';label.append(document.createTextNode(title));control.before(label);label.append(control);}

 for(const selector of ['.deal-community','.deal-addr','.deal-parking','.deal-parking-no']){
  const input=block.querySelector(selector),text=document.createElement('textarea');text.className=input.className;text.placeholder=input.placeholder;text.value=input.value;text.rows=1;text.style.cssText='width:100%;min-width:0;box-sizing:border-box;resize:vertical;overflow:hidden;line-height:1.5';input.replaceWith(text);
  if(!selector.startsWith('.deal-parking')){const label=document.createElement('label');label.className='deal-field-label';label.append(Object.assign(document.createElement('span'),{textContent:selector==='.deal-community'?'社區大樓':'成交地址'}));text.before(label);label.append(text);}

  const resize=()=>{text.style.height='auto';text.style.height=Math.max(32,text.scrollHeight+2)+'px';};text.addEventListener('input',resize);new ResizeObserver(resize).observe(text);
 }
 const get=k=>root.querySelector('.deal-'+k),price=block.querySelector('.deal-price');
 get('building-area').value=areaText(d.buildingArea||'');get('parking-area').value=areaText(d.parkingArea??'');get('parking-price').value=d.parkingPrice??'';get('area').readOnly=true;get('area').value=areaText(d.area||'');get('parking').value=d.parking||'';get('parking-no').value=d.parkingNo??'';get('total').value=price.value;get('unit-price').value=d.unitPrice||'';
 block._unitPriceMode=d.unitPriceMode||(d.unitPrice?'manual':'auto');
 const calculate=()=>{
  areaRow.classList.toggle('deal-long-number',['building-area','parking-area','parking-price'].some(k=>get(k).value.length>7));
  const legacy=d.area&&areaText(get('building-area').value)===areaText(d.buildingArea)&&areaText(get('parking-area').value)===areaText(d.parkingArea);
  const result=dealTotals({area:legacy?d.area:'',buildingArea:get('building-area').value,parkingArea:get('parking-area').value,parkingPrice:get('parking-price').value,parking:get('parking').value,parkingNo:get('parking-no').value,price:get('total').value});
  get('area').value=result.total||(legacy?areaText(d.area):'');
  root.querySelector('.deal-area-display').textContent=get('area').value||'—';
  if(block._unitPriceMode==='auto')get('unit-price').value=result.unit;
  root.querySelector('small').textContent=block._unitPriceMode==='manual'?'目前使用手動單價。':result.missing?'有車位時請填車位價格，或手動輸入建物單價。':'建物單價＝（成交總價－車位價格）÷ 建物坪數。車位欄全空視為無車位。';
  root.querySelector('button').hidden=block._unitPriceMode==='auto';
 };
 get('parking').addEventListener('input',calculate);get('parking-no').addEventListener('input',calculate);
 for(const k of ['building-area','parking-area'])get(k).addEventListener('blur',()=>{get(k).value=areaText(get(k).value);calculate();});
 get('building-area').addEventListener('input',calculate);get('parking-area').addEventListener('input',calculate);get('parking-price').addEventListener('input',calculate);
 get('area').addEventListener('input',calculate);get('total').addEventListener('input',()=>{price.value=get('total').value;calculate();});get('unit-price').addEventListener('input',()=>{block._unitPriceMode='manual';calculate();});root.querySelector('button').onclick=()=>{block._unitPriceMode='auto';calculate();};calculate();
 if(d.priceFromInventory){const note=document.createElement('small');note.textContent='總價由庫存開價帶入，請確認實際成交價。';root.append(note);}
};
window.readDealMetrics=row=>({buildingArea:areaText(row.querySelector('.deal-building-area')?.value.trim()||''),parkingArea:areaText(row.querySelector('.deal-parking-area')?.value.trim()||''),parkingPrice:row.querySelector('.deal-parking-price')?.value.trim()||'',area:areaText(row.querySelector('.deal-area')?.value.trim()||''),parkingNo:row.querySelector('.deal-parking-no')?.value.trim()||'',parking:row.querySelector('.deal-parking')?.value.trim()||'',unitPrice:row.querySelector('.deal-unit-price')?.value.trim()||'',unitPriceMode:row._unitPriceMode||'auto'});
})();
