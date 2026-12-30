// Two-photo comparison for listings. Source images stay in memory only.
window.Image591 = (() => {
 'use strict';
 const key='crm.image591.v1';
 const defaults={title:'',left:'原圖',right:'AI清空雜物',show:true,size:88,space:0,titleColor:'#d93528',color:'#103b76'};
 function mount(host,decode,busy){
  const launch=document.createElement('button');
  launch.id='ic591';launch.type='button';launch.className='ic-layout-entry';
  launch.textContent='591 專區';launch.setAttribute('aria-haspopup','dialog');host.append(launch);
  const d=document.createElement('dialog');
  d.id='compare591';d.setAttribute('aria-labelledby','cmpHeading');
  d.innerHTML=`
  <header><h2 id="cmpHeading">591 專區</h2><span>雙圖對照</span><button type="button" data-action="close" aria-label="關閉 591 專區">關閉</button></header>
  <div class="cmp-body">
   <div class="cmp-settings">
    <div class="cmp-line"><h3>對照照片</h3><button type="button" data-action="swap">左右互換</button></div>
    <button type="button" data-action="pair">＋ 一次選兩張照片</button>
    <input hidden type="file" accept="image/*" multiple data-file="pair">
    <p>請先選原圖，再選已處理的照片。這裡只做拼版，不會自動清除雜物。</p>
    <div class="cmp-pair">${['左','右'].map((side,i)=>`
     <div><button type="button" data-action="slot${i}">選擇${side}圖</button><input hidden type="file" accept="image/*" data-file="slot${i}">
     <small data-name="${i}">尚未選擇</small>
     <label>${side}圖說明<textarea rows="1" maxlength="24" name="${i?'right':'left'}"></textarea></label></div>`).join('')}</div>
    <h3>標題與樣式</h3>
    <label class="cmp-line"><input type="checkbox" name="show">顯示上方標題</label>
    <textarea rows="1" aria-label="上方標題" name="title" placeholder="選填，例如「客廳整理前後」" maxlength="40"></textarea>
    <div class="cmp-pair">
     <label class="cmp-line">標題色<input name="titleColor" type="color"></label>
     <label class="cmp-line">說明色<input name="color" type="color"></label>
    </div>
    <label>文字大小 <output></output><input type="range" name="size" min="48" max="120" step="2"></label>
    <label>上下留白 <output></output><input type="range" name="space" min="0" max="100"></label>
    <p>拉高留白會縮小照片。長文字會自動換行，保留完整照片。</p>
    <div class="cmp-line"><button type="button" data-action="reset">還原樣式</button><button type="button" data-action="clear">清空照片</button></div>
   </div>
   <div class="cmp-stage"><canvas width="1920" height="1440" aria-label="對照圖預覽"></canvas></div>
  </div>
  <footer><span role="status" aria-live="polite"></span><button type="button" data-action="download">下載 JPG</button></footer>`;
  document.body.append(d);
  const q=s=>d.querySelector(s),btn=k=>q('[data-action="'+k+'"]'),field=k=>q('[name="'+k+'"]');
  const canvas=q('canvas'),ctx=canvas.getContext('2d'),status=q('[role=status]');
  let slots=[null,null],swapped=false,pending=false,frame=0,remember=true;
  const prefs={...defaults};
  function apply(raw){
   for(const [k,fallback] of Object.entries(defaults)){
    const input=field(k),v=raw?.[k];
    const valid=typeof v===typeof fallback&&(input.type!=='color'||/^#[0-9a-f]{6}$/i.test(v));
    const value=valid?v:fallback;
    if(input.type==='checkbox')input.checked=value;
    else input.value=input.tagName==='TEXTAREA'?value.slice(0,input.maxLength):value;
    prefs[k]=input.type==='checkbox'?input.checked:input.type==='range'?input.valueAsNumber:input.value;
   }
  }
  try{apply(JSON.parse(localStorage.getItem(key)));}catch{apply(defaults);}
  function controls(){
   const complete=slots.every(Boolean);
   for(const name of ['pair','slot0','slot1','reset'])btn(name).disabled=pending;
   for(const name of ['swap','download'])btn(name).disabled=pending||!complete;
   btn('clear').disabled=pending||!slots.some(Boolean);
   for(const k of ['title','titleColor'])field(k).disabled=!prefs.show;
   for(const k of ['size','space'])field(k).previousElementSibling.textContent=prefs[k]+(k==='size'?' px':'%');
   slots.forEach((slot,i)=>q('[data-name="'+i+'"]').textContent=slot?.name||'尚未選擇');
   if(!pending)status.textContent=(complete?'1920 × 1440 · 4:3':'請選擇左右兩張照片')+(remember?'':' · 設定無法保存');
  }
  function update(save=true){
   if(save)try{localStorage.setItem(key,JSON.stringify(swapped?{...prefs,left:prefs.right,right:prefs.left}:prefs));remember=true;}catch{remember=false;}
   controls();cancelAnimationFrame(frame);frame=requestAnimationFrame(paint);
  }
  function font(px){ctx.font='bold '+px+'px "Microsoft JhengHei","PingFang TC",sans-serif';}
  function lines(text,width,px){
   font(px);const rows=[];let line='';
   for(const ch of text.trim()){

    if(line&&ctx.measureText(line+ch).width>width){rows.push(line);line='';}
    line+=ch;
   }
   if(line)rows.push(line);
   return rows;
  }
  function fitInputs(){
   if(!d.open)return;
   for(const el of d.querySelectorAll('textarea')){
    el.style.height='auto';el.style.height=(el.scrollHeight+2)+'px';
   }
  }
  if(window.ResizeObserver)new ResizeObserver(fitInputs).observe(d);else window.addEventListener('resize',fitInputs);
  function paint(){
   fitInputs();
   ctx.fillStyle='#fff';ctx.fillRect(0,0,1920,1440);
   ctx.textAlign='center';ctx.textBaseline='middle';
   const {title,left,right,show,size,space,color,titleColor}=prefs;
   const top=lines(show?title.replace(/\s*\n\s*/g,' '):'',1840,size);
   const labels=[left,right].map(t=>lines(t.replace(/\s*\n\s*/g,' '),890,size));
   const lineH=size*1.23;
   const topMin=top.length?top.length*lineH+44:0;
   const bottomMin=Math.max(...labels.map(l=>l.length))*lineH+(labels.some(l=>l.length)?44:0);
   const gap=3,w=(1920-gap)/2;
   const ratios=slots.map(s=>s?s.img.height/s.img.width:.75);
   const maxHeight=1440-topMin-bottomMin;
   const height=Math.min(maxHeight,w*Math.max(...ratios))*(1-space/200);
   const spare=maxHeight-height;
   const y=topMin+spare*(top.length ? .5 : .4);
   slots.forEach((slot,i)=>{
    const x=i*(w+gap);
    if(slot){
     const img=slot.img,scale=Math.min(w/img.width,height/img.height);
     const dw=img.width*scale,dh=img.height*scale;
     ctx.drawImage(img,x+(w-dw)/2,y+(height-dh)/2,dw,dh);
    }else{
     ctx.fillStyle='#eef3f8';ctx.fillRect(x,y,w,height);
     ctx.fillStyle='#516781';font(52);ctx.fillText(i?'選擇右圖':'選擇左圖',x+w/2,y+height/2);
    }
   });
   font(size);
   function draw(rows,x,center,ink){
    ctx.fillStyle=ink;rows.forEach((line,i)=>ctx.fillText(line,x,center+(i-(rows.length-1)/2)*lineH));
   }
   draw(top,960,y/2,titleColor);
   labels.forEach((rows,i)=>draw(rows,i*(w+gap)+w/2,(1440+y+height)/2,color));
   canvas.setAttribute('aria-label','對照圖預覽 '+[show?title:'',left,right].join(' '));
  }
  for(const k of Object.keys(defaults)){
   const el=field(k);el.oninput=()=>{
    prefs[k]=el.type==='checkbox'?el.checked:el.type==='range'?el.valueAsNumber:el.value;
    update();
   };
  }
  for(const name of ['pair','slot0','slot1']){
   const input=q('[data-file="'+name+'"]');
   btn(name).onclick=()=>input.click();
   input.onchange=async()=>{
    const files=Array.from(input.files);input.value='';
    if(pending||!files.length)return;
    if(files.length!==(name==='pair'?2:1)){status.textContent='請一次選兩張，或分別選擇左圖和右圖。';return;}
    pending=true;controls();status.textContent='正在讀取照片…';
    try{
     const next=[];
     for(const file of files)next.push({img:await decode(file,2400),name:file.name});
     if(name==='pair'){if(swapped)swap();slots=next;}else slots[Number(name.slice(-1))]=next[0];
     pending=false;update(false);
    }catch(error){pending=false;controls();status.textContent=error.message;}
   };
  }
  function swap(){swapped=!swapped;slots.reverse();apply({...prefs,left:prefs.right,right:prefs.left});}
  btn('swap').onclick=()=>{swap();update();};
  btn('reset').onclick=()=>{apply(swapped?{...defaults,left:defaults.right,right:defaults.left}:defaults);update();};
  btn('clear').onclick=()=>{if(swapped)swap();slots=[null,null];update(false);};
  btn('close').onclick=()=>d.close();
  btn('download').onclick=async()=>{
   if(pending||!slots.every(Boolean))return;
   pending=true;controls();status.textContent='產生圖片中…';
   try{
    paint();const jpg=await ImageStorage.blob(canvas,'image/jpeg',.95);
    ImageStorage.download(jpg,'591_對照圖.jpg');
    pending=false;controls();status.textContent='已產生 1920 × 1440 對照圖';
   }catch(error){pending=false;controls();status.textContent=error.message;}
  };
  d.onkeydown=e=>e.stopPropagation();
  launch.onclick=()=>{if(busy())return;d.showModal();update(false);};
  host.querySelector('#icClear')?.addEventListener('click',()=>{if(swapped)swap();slots=[null,null];paint();});
 }
 return {mount};
})();
