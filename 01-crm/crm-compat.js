/* Install only missing browser capabilities before the CRM modules load. */
(function () {
'use strict';
if (window.crypto && !crypto.randomUUID && crypto.getRandomValues) {
    crypto.randomUUID = function () {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        bytes[6] = (bytes[6] & 15) | 64;
        bytes[8] = (bytes[8] & 63) | 128;
        return Array.from(bytes, (n, i) => ([4,6,8,10].includes(i) ? '-' : '') + n.toString(16).padStart(2,'0')).join('');
    };
}
if (window.AbortController && window.AbortSignal && !AbortSignal.timeout) {
    AbortSignal.timeout = function (ms) {
        const controller = new AbortController();
        setTimeout(() => controller.abort(new DOMException('連線逾時','TimeoutError')), ms);
        return controller.signal;
    };
}

const sample = document.createElement('dialog');
if (!sample.showModal) {
    const stack = [];
    const top = () => stack[stack.length-1];
    const style = document.createElement('style');
    style.textContent = 'dialog:not([open]){display:none!important}dialog.crm-compat-dialog[open]{display:block;position:fixed;inset:0;margin:auto;width:fit-content;height:fit-content;max-width:94vw;max-height:92vh;overflow:auto;background:white;color:inherit}';
    document.head.append(style);
    const controls = d => Array.from(d.querySelectorAll('button,input,select,textarea,a[href],[tabindex]'))
        .filter(x => x.tabIndex >= 0 && !x.disabled && x.getClientRects().length);
    function focusFirst(d) {
        (controls(d).find(x=>x.autofocus) || controls(d)[0] || d).focus();
    }
    function finish(entry) {
        const {d,shade,opener,z} = entry;
        const active = entry === top();
        stack.splice(stack.indexOf(entry),1);
        shade.remove();
        d.removeAttribute('open');
        d.classList.remove('crm-compat-dialog');
        d.style.zIndex = z;
        if (active) {
            if (opener?.isConnected && (!top() || top().d.contains(opener))) opener.focus();
            else if (top()) focusFirst(top().d);
        }
    }
    function openDialog() {
        const d = this;
        if (d.hasAttribute('open')) return;
        const shade = document.createElement('div');
        const z = 2000000 + 2 * stack.length;
        shade.style.cssText = 'position:fixed;inset:0;background:rgba(10,25,45,.45);touch-action:none;z-index:'+z;
        document.body.append(shade);
        stack.push({d,shade,opener:document.activeElement,z:d.style.zIndex});
        d.classList.add('crm-compat-dialog');
        d.style.zIndex = z+1;
        d.setAttribute('open','');
        d.setAttribute('role','dialog');
        d.setAttribute('aria-modal','true');
        if (!d.hasAttribute('tabindex')) d.tabIndex = -1;
        d.close = function(value) {
            const entry = stack.find(x=>x.d===this);
            if (!entry) return;
            if (value !== undefined) this.returnValue = String(value);
            finish(entry);
            this.dispatchEvent(new Event('close'));
        };
        focusFirst(d);
    }
    const proto = Object.getPrototypeOf(sample);
    if (!('open' in sample)) Object.defineProperty(proto,'open',{
        configurable:true,get(){return this.hasAttribute('open')},
        set(value){this.toggleAttribute('open',Boolean(value))}
    });
    Object.defineProperty(proto,'showModal',{configurable:true,writable:true,value:openDialog});
    new MutationObserver(()=>{
        for (const entry of stack.slice().reverse()) if (!entry.d.isConnected || !entry.d.open) finish(entry);
    }).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
    document.addEventListener('focusin',e=>{
        if (top() && !top().d.contains(e.target)) focusFirst(top().d);
    },true);
    document.addEventListener('keydown',e=>{
        const d = top()?.d;
        if (!d || e.isComposing) return;
        if (e.key === 'Escape') {
            e.preventDefault();e.stopImmediatePropagation();
            if (d.dispatchEvent(new Event('cancel',{cancelable:true}))) d.close();
        } else if (e.key === 'Tab') {
            const list=controls(d), i=list.indexOf(document.activeElement);
            if (i<0 || (e.shiftKey ? i===0 : i===list.length-1)) {
                e.preventDefault();
                (list[e.shiftKey?list.length-1:0] || d).focus();
            }
        }
    },true);
    document.addEventListener('submit',e=>{
        const d=top()?.d;
        if (d && d.contains(e.target) && !e.defaultPrevented && e.target.getAttribute('method')==='dialog') {
            e.preventDefault();d.close(e.submitter?.value);
        }
    });
}
window.crmCopyText = async function(value,field) {
    const text=String(value??'');
    if (!text) { showToast('沒有可複製的內容','warn');return false; }
    try { await navigator.clipboard.writeText(text);return true; } catch {}
    const opener=document.activeElement;
    const el=field || document.createElement('textarea');
    if (!field) {
        el.value=text;el.readOnly=true;
        el.style.cssText='position:fixed;left:0;top:0;opacity:0;pointer-events:none';
        (opener?.closest('dialog[open]') || document.body).append(el);
    }
    function select() { el.focus();el.select();el.setSelectionRange(0,text.length); }
    let copied=false;
    try { select();copied=document.execCommand('copy')===true; } catch {}
    if (!field) el.remove();
    if (copied) {opener?.focus();return true;}
    if (field && field.isConnected) {
        select();showToast('文字已選取，請長按或按 Ctrl+C 手動複製','warn');
    } else {
        const d=document.createElement('dialog');
        d.style.cssText='width:min(420px,90vw);padding:16px;border:none;border-radius:12px';
        d.innerHTML='<label>請長按或按 Ctrl+C 手動複製<textarea readonly style="display:block;width:100%;margin:12px 0;font-size:16px" rows="6"></textarea></label><button type="button">關閉</button>';
        d.setAttribute('aria-label','手動複製');
        d.querySelector('button').onclick=()=>d.close();
        d.onclose=()=>d.remove();
        document.body.append(d);
        d.querySelector('textarea').replaceWith(el);el.style.cssText='display:block;width:100%;margin:12px 0;font-size:16px';el.rows=6;
        d.showModal();select();
    }
    return false;
};
})();