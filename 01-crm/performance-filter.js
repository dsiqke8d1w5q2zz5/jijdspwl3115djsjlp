(function(){
'use strict';
let selected='all';
const labels={all:'全部',buy:'買賣',rent:'租賃',middle:'中人'};
const style=document.createElement('style');style.textContent='#perfFixed .perf-summary-cards>[data-perf-kind]{cursor:pointer;position:relative;transition:box-shadow .12s}#perfFixed .perf-summary-cards>[data-perf-kind][aria-pressed=true]{box-shadow:inset 0 0 0 2px var(--deep)}#perfFixed .perf-summary-cards>[data-perf-kind]:focus-visible{outline:2px solid #168CA7;outline-offset:2px}.perf-kind-status{display:flex;align-items:center;gap:8px;margin:6px 0 8px;font-size:13px;color:var(--text)}.perf-kind-status button{font:inherit;border:1px solid var(--border);border-radius:6px;padding:4px 9px;background:white;color:var(--deep);cursor:pointer}.perf-kind-status button[aria-pressed=true]{background:var(--deep);color:white}.perf-kind-status span{min-width:0}';document.head.append(style);
function change(kind){selected=kind;mount();applyRows();}
style.textContent+='#perfModal[data-perf-kind=buy] .perf-contribution,#perfModal[data-perf-kind=rent] .perf-contribution,#perfModal[data-perf-kind=buy] .perf-record-intermediary,#perfModal[data-perf-kind=rent] .perf-record-intermediary,#perfModal[data-perf-kind=buy] .perf-income-summary,#perfModal[data-perf-kind=rent] .perf-income-summary,#perfModal[data-perf-kind=middle] .perf-income-summary{display:none!important}';
style.textContent+='#perfBody{contain:layout style paint;overflow-anchor:none;scrollbar-gutter:stable}#perfBody .perf-record{content-visibility:auto;contain-intrinsic-size:auto 72px}#perfBody .perf-record[hidden]{display:none!important}';
function applyRows(){
 const body=document.getElementById('perfBody');if(!body)return;const rows=body.querySelectorAll('.perf-record');let visible=0;
 for(const row of rows){const show=selected==='all'||(selected==='middle'?row.dataset.perfMiddle==='1':row.dataset.perfCase===selected);if(row.hidden===show)row.hidden=!show;if(show)visible++;}
 let empty=body.querySelector('.perf-filter-empty');if(!empty){empty=document.createElement('div');empty.className='perf-filter-empty';empty.textContent='此分類尚無符合的紀錄';empty.style.cssText='text-align:center;color:var(--muted);padding:20px;font-size:14px';body.append(empty);}empty.hidden=visible>0||rows.length===0;
}
function mount(){
 document.getElementById('perfModal').dataset.perfKind=selected;
 const cards=document.querySelectorAll('#perfFixed .perf-summary-cards>div');
 ['buy','rent','middle'].forEach((kind,i)=>{const card=cards[i];if(!card)return;card.dataset.perfKind=kind;card.setAttribute('role','button');card.tabIndex=0;card.setAttribute('aria-label','篩選'+labels[kind]+'紀錄');card.setAttribute('aria-pressed',String(selected===kind));card.onclick=()=>change(selected===kind?'all':kind);card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();card.click();}};});
 let status=document.querySelector('#perfFixed .perf-kind-status');if(!status){status=document.createElement('div');status.className='perf-kind-status';status.innerHTML='<button type="button">全部紀錄</button><span role="status"></span>';document.getElementById('perfSearchWrap')?.before(status);status.querySelector('button').onclick=()=>change('all');}
 status.querySelector('button').setAttribute('aria-pressed',String(selected==='all'));status.querySelector('span').textContent=selected==='all'?'':'目前顯示：'+labels[selected];
}
window.PerfCaseFilter={applyRows,reset(){selected='all';},mount,matches(r){if(selected==='all')return true;if(selected==='middle')return perfIntermediaries(r).some(item=>item.fee!=='');const buy=r.caseType==='買賣案'||(!r.caseType&&['賣方','買方','庫存'].includes(r.category));return selected==='buy'?buy:!buy;}};
})();
