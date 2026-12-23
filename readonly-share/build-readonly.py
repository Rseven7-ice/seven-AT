"""Build the read-only distribution copy from the current dashboard.
Only visible/view interactions remain. Write/sync/upload/save paths are
disabled both in the UI and at the browser API layer.
"""
from pathlib import Path
import shutil, sys

root = Path(r'D:/deepseek AI工作台/加拿大看板')
src = root / '加拿大看板_20261216' / 'ATPROSS运营看板.html'
out_dir = root / 'readonly-share'
out_dir.mkdir(parents=True, exist_ok=True)
html = src.read_text('utf8')

# Identify current data snapshot date from embedded dashboard metadata.
import re, json
m = re.search(r'"generated_at":"([^"]+)"', html)
snapshot = m.group(1) if m else '本地快照'

# ---------------------------------------------------------------------------
# 1. Prelude: must run before every dashboard script
#    - no persistent localStorage/sessionStorage (memory only)
#    - no non-GET fetch / sendBeacon / XHR writes
#    - no server-side /ca-storage endpoint access
# ---------------------------------------------------------------------------
prelude = r'''<script id="atpross-readonly-guard">
(function(){
  window.__ATPROSS_READONLY__=true;
  // Memory-only Web Storage: edits never survive reload and never touch the
  // user's real local profile or the original dashboard.
  function MemoryStore(){
    var s=Object.create(null);
    return {
      get length(){return Object.keys(s).length},
      key:function(i){var k=Object.keys(s);return k[i]===undefined?null:k[i]},
      getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(s,k)?s[k]:null},
      setItem:function(k,v){s[String(k)]=String(v)},
      removeItem:function(k){delete s[String(k)]},
      clear:function(){s=Object.create(null)}
    };
  }
  (function(){
    var mem=MemoryStore();
    try{Object.defineProperty(window,'localStorage',{configurable:true,get:function(){return mem}})}catch(e){}
    var smem=MemoryStore();
    try{Object.defineProperty(window,'sessionStorage',{configurable:true,get:function(){return smem}})}catch(e){}
  })();
  var nativeFetch=window.fetch?window.fetch.bind(window):null;
  window.fetch=function(input,init){
    var url=typeof input==='string'?input:(input&&input.url)||'';
    var method=String((init&&init.method)||(input&&input.method)||'GET').toUpperCase();
    if(/\/ca-storage(?:\?|$)/.test(url)||!/^(GET|HEAD|OPTIONS)$/.test(method)){
      window.__RO_BLOCKED__=(window.__RO_BLOCKED__||[]).concat([method+' '+url]);
      return Promise.reject(new Error('只读分享版：已禁用同步/写入接口'));
    }
    return nativeFetch?nativeFetch(input,init):Promise.reject(new Error('readonly'));
  };
  try{
    var XO=XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open=function(method){
      if(!/^(GET|HEAD|OPTIONS)$/i.test(String(method||'GET'))){
        throw new Error('只读分享版：已禁用写入请求');
      }
      return XO.apply(this,arguments);
    };
  }catch(e){}
  try{navigator.sendBeacon=function(){return false}}catch(e){}
})();
</script>'''

# insert prelude as first child of <head> so it runs before page code and gate
m_head=re.search(r'<head(?:\s[^>]*)?>', html)
if not m_head:
    raise SystemExit('missing head')
html = html[:m_head.end()] + '\n' + prelude + html[m_head.end():]

# ---------------------------------------------------------------------------
# 2. Read-only CSS + UI hardening script at the end
#    - hide access gate and write buttons
#    - set editing inputs read-only
#    - intercept edit/sync/upload clicks at capture phase
#    - add a visible read-only banner
#    - harden Shadow DOM (仓储费测算) as it renders
# ---------------------------------------------------------------------------
ro_css = r'''
<style id="atpross-readonly-style">
#pwGate{display:none!important}
.ro-banner{
  display:flex;align-items:center;gap:10px;flex-wrap:wrap;
  margin:0 0 14px;padding:10px 14px;border-radius:11px;
  background:#edf5fb;border:1px solid #cfe1ee;color:#285575;font-size:12px;line-height:1.6;
}
.ro-banner b{color:#124a73;font-size:12.5px}
.ro-banner .ro-pill{background:#0e6fa8;color:#fff;border-radius:999px;padding:2px 9px;font-size:10.5px;font-weight:650;white-space:nowrap}
.ro-banner .ro-note{color:#6b8498;margin-left:auto;font-size:10.5px}
.ro-readonly-pill{background:#eef8f3!important;border-color:#cde8da!important;color:#16734d!important}
input.ro-locked,textarea.ro-locked,select.ro-locked{
  background:#f6f9fc!important;color:#5b7285!important;cursor:default!important;pointer-events:none!important;
}
.ro-hidden{display:none!important}
.ro-disabled{opacity:.55!important;pointer-events:none!important}
/* 只读分享版：仅保留利润测算、仓储费测算、仓储利用率 */
#nav .nav-item:not([data-mod="profitcalc"]):not([data-mod="storagefee"]):not([data-mod="utilization"]){display:none!important}
.module:not(#mod-profitcalc):not(#mod-storagefee):not(#mod-utilization){display:none!important}
#side-daily,#side-more{display:none!important}
.ca-group.ro-scope-hide{display:none!important}
</style>
'''

banner_html = '<div id="ro-banner" class="ro-banner"><span class="ro-pill">只读分享版</span><b>ATPROSS 运营看板 · 仅查看</b><span>导航、筛选、图表、拆解、导出可用；编辑、同步、上传与写入入口已禁用。</span><span class="ro-note">数据快照：' + snapshot + '</span></div>'

ro_script = r'''<script id="atpross-readonly-ui">
(function(){
  if(!window.__ATPROSS_READONLY__)return;
  var doc=document;
  var blockedIds=(window.__RO_BLOCK_IDS__||[]);
  // Controls that write, persist, sync, upload, delete or open edit modals.
  var WRITE_IDS=[
    'btnRefresh','inv-sync','inv-copy','pb-sync','pb-import','pb-reset','pb-rename',
    'pb-syncGo','pb-seriesSave','pb-cardSave','pb-cardDelete','pb-seriesNew',
    'op-save','op-clear','pc-reset','pc-sync','sf-open-save',
    'w2-upload','w2-file','w2-reset','w2-plan-reset','spf-file','spf-preview-btn',
    'pdu-data','pdu-dim','mo-upload','mo-reset','mo-go','pdu-go',
    'comp-up-file','comp-analyze-btn','comp-up-reset','low-file','low-paste',
    'low-paste-btn','low-run','low-tpl','low-export'
  ];
  var WRITE_CLASSES=['pf-price-input','w2-plan-input','ut-input'];
  var WRITE_SELECTORS='#pb-cardSave,#pb-cardDelete,#pb-seriesSave,#pb-syncGo,#pb-sync,#pb-import,#pb-reset,#pb-rename,'+
    '#op-save,#op-clear,#pc-reset,#pc-sync,#w2-upload,#w2-reset,#w2-file,#spf-file,#spf-preview-btn,'+
    '#pdu-data,#pdu-dim,#mo-upload,#mo-reset,#mo-go,#pdu-go,#comp-up-file,#comp-analyze-btn,#comp-up-reset,'+
    '#low-file,#low-paste,#low-paste-btn,#low-run,#low-tpl,#low-export,#btnRefresh,#inv-sync,#inv-copy,'+
    '.pf-price-input,.w2-plan-input,.ut-input,.pf-to-pc-btn,.pc-btn,.pb-btn.primary,#pc-sync,#pc-reset';
  function all(sel,root){
    var out=[];
    try{out=Array.prototype.slice.call((root||doc).querySelectorAll(sel))}catch(e){}
    return out;
  }
  function isWriteBtn(el){
    if(!el||el.nodeType!==1)return false;
    var id=el.id||'';
    if(WRITE_IDS.indexOf(id)>=0)return true;
    if(el.matches&&el.matches(WRITE_SELECTORS))return true;
    var t=String(el.innerText||el.textContent||'').replace(/\s+/g,'').trim();
    if(!t)return false;
    // Only action words; avoid hiding ordinary navigation / filters.
    return /^(保存记录|保存参数|同步到全部|同步飞书|同步到全部|立即记录|恢复示例|恢复默认快照|恢复默认价格|恢复默认|解析并同步|解析预览|上传并汇总|上传并汇总|使用粘贴内容|重置本例|保存|删除|重命名系列|编辑系列|处理中|已解决|已忽略|刷新参数|刷新数据|刷新|确定|确认|应用)$/.test(t);
  }
  function hide(el){if(el){el.classList.add('ro-hidden');el.setAttribute('aria-hidden','true')}}
  function lock(el){if(!el)return;try{el.readOnly=true;el.setAttribute('aria-readonly','true');el.classList.add('ro-locked')}catch(e){}}
  function harden(root){
    if(!root)return;
    // access gate is hidden, but also make its input readonly
    lock(doc.getElementById('pwInput'));
    // remove write buttons
    all('button,[role="button"],a',root).forEach(function(el){if(isWriteBtn(el))hide(el)});
    // exact id list and classes
    WRITE_IDS.forEach(function(id){hide(doc.getElementById(id))});
    all('.pf-price-input,.w2-plan-input,.ut-input,.pf-to-pc-btn,.pc-btn,.pb-btn.primary',root).forEach(hide);
    // edit modal fields and product detail fields
    all('#pb-cardModal input,#pb-cardModal textarea,#pb-cardModal select,#pb-seriesModal input,#pb-seriesModal textarea,#pb-seriesModal select',root).forEach(lock);
    all('#pb-cardModal button,#pb-cardModal .pb-btn,#pb-seriesModal button,#pb-seriesModal .pb-btn',root).forEach(function(b){
      if(isWriteBtn(b)||/保存|删除/.test((b.innerText||'')))hide(b);
    });
    // product card modal title / buttons: keep viewing only
    var title=doc.getElementById('pb-cardTitle');if(title&&!/只读/.test(title.textContent))title.textContent='产品详情（只读）';
    all('#pf-tbl .pf-detail-btn').forEach(function(b){/* 拆解 is view only */});
    // profit/params: make values visible but non-editable
    all('#mod-profitcalc input,#mod-profitcalc select,#mod-profitcalc textarea',root).forEach(lock);
    all('#mod-profitcalc .pc-btn',root).forEach(hide);
    all('#mod-profit .pf-price-input',root).forEach(lock);
    all('#mod-utilization .ut-input',root).forEach(lock);
    // weekly plan/price inputs: view only
    all('#mod-weekly .w2-plan-input,#mod-weekly input,#mod-weekly textarea,#mod-weekly select',root).forEach(lock);
    // risk action dialog: keep viewing, disable local status edits
    all('#mod-risk input,#mod-risk textarea,#mod-risk select',root).forEach(lock);
    all('#mod-risk [data-rk-set],#mod-risk [data-rk-save]',root).forEach(hide);
    all('#mod-risk [data-rk-open]',root).forEach(function(b){if(b.textContent.trim()==='处理')b.textContent='查看'});
    // oplog form: view/export history, no new record
    all('#mod-oplog input,#mod-oplog textarea,#mod-oplog select',root).forEach(lock);
    // storage fee module uses Shadow DOM; harden recursively
    all('*',root).forEach(function(host){if(host.shadowRoot)hardenShadow(host.shadowRoot)});
  }
  function hardenShadow(sh){
    all('input,textarea,select',sh).forEach(function(el){
      // filters in the storage calc remain visible but non-editable
      lock(el);
    });
    all('button',sh).forEach(function(b){
      var t=String(b.innerText||'').trim();
      if(/立即记录|刷新参数|恢复示例|保存|同步|写入|重试|记录/.test(t)&&!/飞书原表|测算历史|款号对比/.test(t))hide(b);
    });
    all('[contenteditable="true"]',sh).forEach(function(el){el.contentEditable='false'});
  }
  // Banner injection
  function addBanner(){
    var content=doc.querySelector('.content');if(!content||doc.getElementById('ro-banner'))return;
    var wrap=doc.createElement('div');wrap.id='ro-banner';wrap.className='ro-banner';
    wrap.innerHTML='<span class="ro-pill">只读分享版</span><b>ATPROSS 运营看板 · 仅查看</b><span>导航、筛选、图表、拆解、导出可用；编辑、同步、上传与写入入口已禁用。</span><span class="ro-note">数据快照：__SNAPSHOT__</span>';
    content.insertBefore(wrap,content.firstChild);
    var top=doc.querySelector('.topbar');if(top){
      var pill=doc.createElement('span');pill.className='pill ro-readonly-pill';pill.textContent='● 只读快照';top.insertBefore(pill,doc.getElementById('btnRefresh')||null);
    }
    doc.title='ATPROSS 运营看板 · 只读分享版';
  }
  // Capture-phase block for writing controls that are generated later.
  function blockEvent(e){
    var path=e.composedPath?e.composedPath():[];
    for(var i=0;i<path.length;i++){
      var el=path[i];if(!el||el.nodeType!==1)continue;
      if(isWriteBtn(el)){
        if(el.matches&&el.matches('.war-pick,.nav-item,.ca-section,.chip,.v3card,.war-action-card,.war-snapshot-row,.war-sev-row,.pd-tab,.v3warn,[data-view],.chip'))continue;
        e.preventDefault();e.stopImmediatePropagation();return false;
      }
    }
    // block editing inside write-class inputs
    var t=e.target;
    if(t&&t.matches&&t.matches('.pf-price-input,.w2-plan-input,.ut-input')){e.preventDefault();e.stopImmediatePropagation();return false;}
  }
  doc.addEventListener('click',blockEvent,true);
  doc.addEventListener('keydown',function(e){if((e.ctrlKey||e.metaKey)&&/^[sS]$/.test(e.key)){e.preventDefault();e.stopImmediatePropagation()}},true);
  // Apply now and on dynamic re-renders (debounced).
  var timer=null;
  function apply(){if(timer)return;timer=setTimeout(function(){timer=null;addBanner();harden(doc);all('*',doc).forEach(function(h){if(h.shadowRoot)hardenShadow(h.shadowRoot)})},80)}
  addBanner();harden(doc);all('*',doc).forEach(function(h){if(h.shadowRoot)hardenShadow(h.shadowRoot)});
  new MutationObserver(apply).observe(doc.body,{childList:true,subtree:true});
  setInterval(apply,1500);
  // expose for verification
  window.__roApply=apply;window.__roHarden=harden;
  // Also hide access gate regardless of password state.
  var gate=doc.getElementById('pwGate');if(gate){gate.classList.add('hidden');gate.style.display='none'}
})();
</script>'''

# Insert CSS before </head> (after page styles, our CSS is last)
if '</head>' not in html:
    raise SystemExit('missing head close')
html = html.replace('</head>', ro_css + '\n</head>', 1)

# Replace banner snapshot placeholder
ro_script = ro_script.replace('__SNAPSHOT__', snapshot)

# Only keep the three business modules requested for the share build.
ro_scope = r'''<script id="atpross-readonly-scope">
(function(){
  if(!window.__ATPROSS_READONLY__)return;
  var allowed=['profitcalc','storagefee','utilization'];
  function applyScope(){
    var nav=document.getElementById('nav');
    if(nav){
      nav.querySelectorAll('.nav-item').forEach(function(it){
        if(allowed.indexOf(it.getAttribute('data-mod'))<0){it.classList.add('ro-hidden');it.style.display='none';}
      });
      nav.querySelectorAll('.ca-group').forEach(function(g){
        var keep=allowed.some(function(m){return g.querySelector('[data-mod="'+m+'"]');});
        g.classList.toggle('ro-scope-hide',!keep);
      });
    }
    document.querySelectorAll('.module').forEach(function(mod){
      var id=mod.id.replace('mod-','');
      if(allowed.indexOf(id)<0){mod.classList.remove('active');mod.style.display='none';}
    });
  }
  function goFirst(){
    applyScope();
    var m=location.hash.slice(1);
    if(allowed.indexOf(m)<0 || !document.getElementById('mod-'+m)){
      if(window.goMod)window.goMod('profitcalc');
    }
    applyScope();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){setTimeout(goFirst,80)});else setTimeout(goFirst,80);
  window.addEventListener('hashchange',function(){setTimeout(goFirst,0)});
  setInterval(applyScope,1000);
})();
</script>'''

# Insert ro script immediately before </body>
if '</body>' not in html:
    raise SystemExit('missing body close')
html = html.replace('</body>', ro_script + '\n' + ro_scope + '\n</body>', 1)

# Keep the source file untouched; write a separate readable file.
out = out_dir / 'ATPROSS运营看板-只读分享版.html'
assert 'atpross-readonly-guard' in html and '__ATPROSS_READONLY__' in html
out.write_text(html, 'utf8')
(out_dir / 'index.html').write_text(html, 'utf8')
print('built', out, len(html))