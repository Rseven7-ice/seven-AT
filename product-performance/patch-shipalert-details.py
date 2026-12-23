from pathlib import Path
import json, sys
sys.stdout.reconfigure(encoding='utf-8')
ROOT=Path(r'D:/deepseek AI工作台/加拿大看板')
HTML=ROOT/'加拿大看板_20261216'/'ATPROSS运营看板.html'
JANUS=ROOT/'加拿大看板_20261216'/'janus.data.json'
s=HTML.read_text('utf8')

# 1) Add board styles to STYLE string (after .sa-kpi-sub rules block)
marker=".sa-kpi-sub{font-size:11px;line-height:1.45;color:var(--sa-mut)}"
assert marker in s
board_css=r'''
.sa-kpi[data-detail]{cursor:pointer;transition:transform .16s cubic-bezier(.23,1,.32,1),box-shadow .16s cubic-bezier(.23,1,.32,1);text-align:left}
.sa-kpi[data-detail]:hover{transform:translateY(-2px);box-shadow:0 8px 22px rgba(16,60,95,.12)}
.sa-kpi[data-detail]:focus-visible{outline:2px solid #2d8fd1;outline-offset:2px}
.sa-kb-mask{position:fixed;inset:0;z-index:90;background:rgba(7,27,45,.42);backdrop-filter:blur(3px);opacity:0;visibility:hidden;transition:opacity .18s ease,visibility 0s linear .18s}
.sa-kb-mask.open{opacity:1;visibility:visible;transition:opacity .22s ease,visibility 0s}
.sa-kb{position:fixed;z-index:91;left:50%;top:50%;width:min(1120px,94vw);max-height:88vh;transform:translate(-50%,-48%);opacity:0;visibility:hidden;background:#fff;border:1px solid #dce7f0;border-radius:16px;box-shadow:0 30px 80px rgba(8,32,54,.28);display:flex;flex-direction:column;transition:transform .22s cubic-bezier(.22,1,.36,1),opacity .18s ease,visibility 0s linear .18s}
.sa-kb.open{transform:translate(-50%,-50%);opacity:1;visibility:visible;transition:transform .26s cubic-bezier(.22,1,.36,1),opacity .22s ease,visibility 0s}
.sa-kb-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding:17px 20px 13px;border-bottom:1px solid #e8eff6;background:#fbfdff;border-radius:16px 16px 0 0}
.sa-kb-title{margin:0;font-size:17px;font-weight:750;color:#12395a}
.sa-kb-sub{margin-top:3px;font-size:11.5px;color:#728a9e;line-height:1.5}
.sa-kb-close{border:1px solid #d7e3ee;background:#fff;color:#45657f;border-radius:8px;width:30px;height:30px;font-size:18px;line-height:1;cursor:pointer}
.sa-kb-close:hover{background:#eef7fd;color:#0c5f9b}
.sa-kb-body{overflow:auto;padding:15px 20px 20px;display:flex;flex-direction:column;gap:13px}
.sa-kb-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}
.sa-kb-card{background:#f4f9fd;border:1px solid #e0edf6;border-radius:10px;padding:9px 11px}
.sa-kb-card span{display:block;font-size:11px;color:#728a9e}
.sa-kb-card b{display:block;font-size:19px;color:#174969;margin-top:2px}
.sa-kb-chart{display:flex;align-items:flex-end;gap:10px;height:168px;padding:8px 8px 0;border:1px solid #e4edf5;border-radius:11px;background:#fbfdff}
.sa-kb-col{flex:1;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;text-align:center}
.sa-kb-col .v{font-size:11px;font-weight:650;color:#23445f;margin-bottom:3px;white-space:nowrap}
.sa-kb-track{height:105px;display:flex;align-items:flex-end;justify-content:center}
.sa-kb-bar{width:min(44px,72%);border-radius:6px 6px 3px 3px;background:linear-gradient(180deg,#53a8dc,#1278ba)}
.sa-kb-col .l{font-size:10.5px;color:#5f7b92;margin-top:5px;white-space:nowrap}
.sa-kb-tablewrap{border:1px solid #e3ecf4;border-radius:11px;overflow:auto}
.sa-kb-tbl{width:100%;border-collapse:collapse;font-size:12px;white-space:nowrap}
.sa-kb-tbl th{position:sticky;top:0;background:#f1f7fc;color:#44627a;font-weight:650;font-size:11px;padding:7px 8px;border-bottom:1px solid #dfe9f1;text-align:right;z-index:1}
.sa-kb-tbl td{padding:6px 8px;border-bottom:1px solid #eef3f7;text-align:right;color:#24405a}
.sa-kb-tbl :is(th,td):first-child{text-align:left}
.sa-kb-tbl tbody tr:hover td{background:#f8fcff}
.sa-kb-tbl .sa-badge{font-size:10.5px}
.sa-kb-click{font-size:10px;color:#9aafc0;margin-left:4px}
@media(max-width:760px){.sa-kb-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.sa-kb{width:96vw}.sa-kb-body{padding:12px}}
'''
s=s.replace(marker,marker+board_css,1)

# 2) Add detail board overlay markup into build() before closing sa-root? Add outside sa-root appended to body when build.
old=""" if(!$('sa-drawer')){
  const wrap=document.createElement('div');wrap.id='sa-overlay';"""
new=""" if(!$('sa-kb')){
  const kb=document.createElement('div');kb.id='sa-kb-wrap';
  kb.innerHTML='<div class="sa-kb-mask" id="sa-kb-mask" aria-hidden="true"></div><section class="sa-kb" id="sa-kb" role="dialog" aria-modal="true" aria-labelledby="sa-kb-title" aria-hidden="true"><div class="sa-kb-head"><div><h3 class="sa-kb-title" id="sa-kb-title"></h3><div class="sa-kb-sub" id="sa-kb-sub"></div></div><button type="button" class="sa-kb-close" id="sa-kb-close" aria-label="关闭明细看板">&times;</button></div><div class="sa-kb-body" id="sa-kb-body"></div></section>';
  document.body.appendChild(kb);
 }
 if(!$('sa-drawer')){
  const wrap=document.createElement('div');wrap.id='sa-overlay';"""
assert old in s
s=s.replace(old,new,1)

# 3) Modify kpiCard to include detail key and role
old="""function kpiCard(cls,lab,val,unit,sub,i){
 return '<div class="sa-kpi '+cls+'" style="--i:'+i+'"><div class="sa-kpi-lab">'+lab+'</div><div class="sa-kpi-val">'+val+(unit?'<small>'+unit+'</small>':'')+'</div><div class="sa-kpi-sub">'+sub+'</div></div>';
}"""
new="""function kpiCard(cls,lab,val,unit,sub,i,detail){
 return '<div class="sa-kpi '+cls+'" style="--i:'+i+'" data-detail="'+detail+'" role="button" tabindex="0" aria-label="查看'+lab+'明细" title="点击查看'+lab+'明细"><div class="sa-kpi-lab">'+lab+'<span class="sa-kb-click">点击看明细 ›</span></div><div class="sa-kpi-val">'+val+(unit?'<small>'+unit+'</small>':'')+'</div><div class="sa-kpi-sub">'+sub+'</div></div>';
}"""
assert old in s
s=s.replace(old,new,1)

# 4) Add detail keys to paintKpis calls
old="""  kpiCard('dark','2027 缺口',nf(t.gap),'件',esc(gapCount+' / '+totalSku+' 款存在缺口'),0),
  kpiCard('','2 月首发',nf(ships[0]),'件',esc('占缺口 '+pct(t.gap?(ships[0]||0)/t.gap:0,0)+' · 4 月到仓'),1),
  kpiCard('danger','FBA 为 0',nf(t.fba0),'款',esc('需 2 月发 '+nf(t.fba0Ships2)+' 件 · 缺口 '+nf(t.fba0Gap)),2),
  kpiCard('warn','首次断货 · '+mainMonth+' 月',nf(firstOut[mainMonth]||0),'款',esc(otherOut||('共 '+firstShipCount+' 款首发')),3),
  kpiCard('','年末库存',nf(t.ending),'件',esc('安全 '+nf(t.safetyEnd)+' · 缓冲 '+nf((t.ending||0)-(t.safetyEnd||0))),4)
"""
new="""  kpiCard('dark','2027 缺口',nf(t.gap),'件',esc(gapCount+' / '+totalSku+' 款存在缺口'),0,'gap'),
  kpiCard('','2 月首发',nf(ships[0]),'件',esc('占缺口 '+pct(t.gap?(ships[0]||0)/t.gap:0,0)+' · 4 月到仓'),1,'ship2'),
  kpiCard('danger','FBA 为 0',nf(t.fba0),'款',esc('需 2 月发 '+nf(t.fba0Ships2)+' 件 · 缺口 '+nf(t.fba0Gap)),2,'fba0'),
  kpiCard('warn','首次断货 · '+mainMonth+' 月',nf(firstOut[mainMonth]||0),'款',esc(otherOut||('共 '+firstShipCount+' 款首发')),3,'firstout'),
  kpiCard('','年末库存',nf(t.ending),'件',esc('安全 '+nf(t.safetyEnd)+' · 缓冲 '+nf((t.ending||0)-(t.safetyEnd||0))),4,'ending')
"""
assert old in s
s=s.replace(old,new,1)

# 5) Insert board logic functions before paintAll
marker2="function paintAll(){"
assert marker2 in s
board_js=r'''function kbBars(items,labelFn,valFn,unit){
 if(!items.length)return '<div class="sa-empty">暂无数据</div>';
 const max=Math.max(1,...items.map(x=>valFn(x)||0));
 return '<div class="sa-kb-chart" role="img" aria-label="明细分布">'+items.map(x=>{const v=valFn(x)||0;const h=v?Math.max(4,Math.round(v/max*100)):2;return '<div class="sa-kb-col" title="'+esc(labelFn(x))+' '+nf(v)+(unit||'')+'"><div class="v">'+nf(v)+(unit||'')+'</div><div class="sa-kb-track"><div class="sa-kb-bar" style="height:'+h+'%"></div></div><div class="l">'+esc(labelFn(x))+'</div></div>';}).join('')+'</div>';
}
function kbTable(headers,rows,render){
 if(!rows.length)return '<div class="sa-empty">暂无匹配明细</div>';
 return '<div class="sa-kb-tablewrap"><table class="sa-kb-tbl"><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+render(r).map(c=>'<td>'+(c==null?'':c)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function kbSkuTable(rows,extra){
 const headers=['SKU','类型','FBA 合计','2027 缺口','2 月发货','首次断货','首发→末批','年末库存','风险','备注'];
 return kbTable(headers,rows,function(s){
  return [esc(s.sku),esc(s.type||'—'),nf(s.fbaTotal),nf(s.gap),nf((s.ships||[])[0]),s.firstOut?esc(s.firstOut)+' 月':'—',(s.firstShip||'—')+' → '+(s.lastShip||'—'),nf(s.ending),riskBadge(s.risk),esc(s.note||'—')];
 });
}
function paintKb(){
 if(!state.kb)return;
 const key=state.kb,skus=(data.skus||[]).slice(),t=data.totals||{},monthly=data.monthly||[];
 let title='',sub='',cards=[],bars='',table='';
 if(key==='gap'){
  const rows=skus.filter(s=>(s.gap||0)>0).sort((a,b)=>(b.gap||0)-(a.gap||0));
  title='2027 缺口明细';sub='共 '+rows.length+' 款 SKU 存在缺口，按缺口件数从大到小排列；合计缺口 '+nf(t.gap)+' 件';
  cards=[['缺口 SKU',rows.length+' 款'],['缺口合计',nf(t.gap)+' 件'],['最大单款缺口',nf(Math.max(...rows.map(s=>s.gap||0)))+' 件'],['平均缺口',nf(rows.length?Math.round(t.gap/rows.length):0)+' 件/款']];
  const groups=[['高',rows.filter(s=>s.risk==='高').reduce((a,s)=>a+(s.gap||0),0)],['中',rows.filter(s=>s.risk==='中').reduce((a,s)=>a+(s.gap||0),0)],['低',rows.filter(s=>s.risk==='低').reduce((a,s)=>a+(s.gap||0),0)]];
  bars=kbBars(groups,x=>'风险 '+x[0],x=>x[1],' 件');
  table=kbSkuTable(rows);
 }else if(key==='ship2'){
  const rows=skus.filter(s=>Number((s.ships||[])[0]||0)>0).sort((a,b)=>((b.ships||[])[0]||0)-((a.ships||[])[0]||0));
  title='2 月首发明细';sub='2 月发货、4 月到仓的 SKU；共 '+rows.length+' 款，合计 '+nf(rows.reduce((a,s)=>a+((s.ships||[])[0]||0),0))+' 件';
  cards=[['2 月发货 SKU',rows.length+' 款'],['2 月发货合计',nf(rows.reduce((a,s)=>a+((s.ships||[])[0]||0),0))+' 件'],['其中 FBA 为 0',nf(rows.filter(s=>!s.fbaTotal).length)+' 款'],['最大单款首发',nf(Math.max(...rows.map(s=>(s.ships||[])[0]||0)))+' 件']];
  const g=[['2 月首发',rows.reduce((a,s)=>a+((s.ships||[])[0]||0),0)]];
  const byOut={};rows.forEach(s=>{byOut[s.firstOut||'?']=(byOut[s.firstOut||'?']||0)+((s.ships||[])[0]||0)});
  bars=kbBars(Object.keys(byOut).sort().map(k=>[k+' 月首断',byOut[k]]),x=>x[0],x=>x[1],' 件');
  table=kbSkuTable(rows);
 }else if(key==='fba0'){
  const rows=skus.filter(s=>!s.fbaTotal).sort((a,b)=>(b.gap||0)-(a.gap||0));
  title='FBA 为 0 明细';sub='当前 FBA 合计为 0 的 SKU；共 '+rows.length+' 款，合计缺口 '+nf(rows.reduce((a,s)=>a+(s.gap||0),0))+' 件';
  cards=[['FBA 为 0',rows.length+' 款'],['2 月需发',nf(t.fba0Ships2)+' 件'],['缺口合计',nf(t.fba0Gap)+' 件'],['高风险的',nf(rows.filter(s=>s.risk==='高').length)+' 款']];
  bars=kbBars([['高',rows.filter(s=>s.risk==='高').length],['中',rows.filter(s=>s.risk==='中').length],['低',rows.filter(s=>s.risk==='低').length]],x=>'风险 '+x[0],x=>x[1],' 款');
  table=kbSkuTable(rows);
 }else if(key==='firstout'){
  const order=['4','5','6'];const rows=skus.filter(s=>s.firstOut).sort((a,b)=>(Number(a.firstOut)||99)-(Number(b.firstOut)||99)||(riskRank(b.risk)-riskRank(a.risk)));
  title='首次断货明细';sub='按首次断货月份分组；4 月 '+nf(skus.filter(s=>String(s.firstOut)==='4').length)+' 款 · 5 月 '+nf(skus.filter(s=>String(s.firstOut)==='5').length)+' 款 · 6 月 '+nf(skus.filter(s=>String(s.firstOut)==='6').length)+' 款';
  const fg=order.map(m=>[m+' 月',skus.filter(s=>String(s.firstOut)===m).length]);
  cards=[['4 月首断',fg[0][1]+' 款'],['5 月首断',fg[1][1]+' 款'],['6 月首断',fg[2][1]+' 款'],['合计',rows.length+' 款']];
  bars=kbBars(fg,x=>x[0],x=>x[1],' 款');
  table=kbSkuTable(rows);
 }else if(key==='ending'){
  title='年末库存与安全线明细';sub='2027 年末库存 '+nf(t.ending)+' 件，安全库存 '+nf(t.safetyEnd)+' 件，缓冲 '+nf((t.ending||0)-(t.safetyEnd||0))+' 件';
  cards=[['年末库存',nf(t.ending)+' 件'],['安全库存',nf(t.safetyEnd)+' 件'],['缓冲',nf((t.ending||0)-(t.safetyEnd||0))+' 件'],['SKU 数',skus.length+' 款']];
  bars=kbBars(monthly.map(m=>[monthLabel(m.month),m.ending||0]),x=>x[0],x=>x[1],' 件');
  const headers=['月份','当月到仓','计划销量','月末库存','安全库存','安全线差额'];
  table=kbTable(headers,monthly,function(m){const b=m.buffer||0;return [monthLabel(m.month),nf(m.arrival),nf(m.demand),nf(m.ending),nf(m.safety),'<span class="sa-buf '+(b<=0?'zero':b<300?'low':'ok')+'">'+(b>0?'+':'')+nf(b)+'</span>'];});
  table+='<div class="sa-sub" style="margin-top:6px">年末库存明细（按年末库存从低到高）</div>'+kbSkuTable(skus.slice().sort((a,b)=>(a.ending||0)-(b.ending||0)).slice(0,30));
 }
 const titleEl=$('sa-kb-title'),subEl=$('sa-kb-sub'),body=$('sa-kb-body');
 if(titleEl)titleEl.textContent=title;if(subEl)subEl.textContent=sub;
 if(body)body.innerHTML='<div class="sa-kb-cards">'+cards.map(c=>'<div class="sa-kb-card"><span>'+esc(c[0])+'</span><b>'+esc(String(c[1]))+'</b></div>').join('')+'</div>'+(bars||'')+table;
}
function openKb(key,trigger){
 if(!key)return;state.kb=key;state.kbTrigger=trigger||document.activeElement;paintKb();
 const mask=$('sa-kb-mask'),box=$('sa-kb');if(!mask||!box)return;
 mask.classList.add('open');box.classList.add('open');mask.setAttribute('aria-hidden','false');box.setAttribute('aria-hidden','false');lockScroll();
 document.addEventListener('keydown',onKbKey,true);requestAnimationFrame(function(){const c=$('sa-kb-close');if(c)try{c.focus();}catch(e){}});
}
function closeKb(){
 if(!state.kb)return;state.kb=null;
 const mask=$('sa-kb-mask'),box=$('sa-kb');if(mask)mask.classList.remove('open');if(box){box.classList.remove('open');box.setAttribute('aria-hidden','true');}if(mask)mask.setAttribute('aria-hidden','true');unlockScroll();document.removeEventListener('keydown',onKbKey,true);
 if(state.kbTrigger&&state.kbTrigger.focus)try{state.kbTrigger.focus();}catch(e){}state.kbTrigger=null;
}
function onKbKey(e){if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeKb();}}
'''
s=s.replace(marker2,board_js+marker2,1)

# 6) state add kb keys: find `const state={filter:'all',q:'',sort:null,dir:1,open:null};`
old_state="const state={filter:'all',q:'',sort:null,dir:1,open:null};"
assert old_state in s
s=s.replace(old_state,"const state={filter:'all',q:'',sort:null,dir:1,open:null,kb:null,kbTrigger:null};",1)

# 7) bind kpi clicks + kb close/mask in bind()
old_bind=""" const mask=$('sa-mask'),close=$('sa-drawer-close');
 if(mask)mask.addEventListener('click',closeDrawer);
 if(close)close.addEventListener('click',closeDrawer);
}"""
new_bind=""" const mask=$('sa-mask'),close=$('sa-drawer-close');
 if(mask)mask.addEventListener('click',closeDrawer);
 if(close)close.addEventListener('click',closeDrawer);
 const kpis=$('sa-kpis');
 if(kpis){
  kpis.addEventListener('click',e=>{const card=e.target.closest('.sa-kpi[data-detail]');if(card)openKb(card.dataset.detail,card);});
  kpis.addEventListener('keydown',e=>{if(e.key!=='Enter'&&e.key!==' ')return;const card=e.target.closest('.sa-kpi[data-detail]');if(!card)return;e.preventDefault();openKb(card.dataset.detail,card);});
 }
 const kmask=$('sa-kb-mask'),kclose=$('sa-kb-close');
 if(kmask)kmask.addEventListener('click',closeKb);
 if(kclose)kclose.addEventListener('click',closeKb);
}"""
assert old_bind in s
s=s.replace(old_bind,new_bind,1)

# 8) paintAll ensure board refreshed if open
old_paint="paintBanner();paintKpis();paintChart();paintMonthly();paintFilters();paintTable();paintCost();paintSync();paintDrawer();"
new_paint=old_paint+"if(state.kb)paintKb();"
assert old_paint in s
s=s.replace(old_paint,new_paint,1)

HTML.write_text(s,'utf8')
print('main shipalert detail patched',len(s))

# 9) Janus sync script: apply same replacements to script node containing shipalert
j=json.loads(JANUS.read_text('utf8'))
cnt=0
for n in j.values():
    c=n.get('content')
    if not isinstance(c,str) or 'window.SHIP_ALERT_DATA' not in c and 'const state={filter:\'all\'' not in c:continue
    if 'function kbBars' in c:continue
    if marker in c and old in c and old_paint in c:
        c=c.replace(marker,marker+board_css,1).replace(old,new,1).replace(old,new_bind,1)
        # Wait old/new assignments above may target wrong variable; do explicit sequential replacements same as main
        c=c.replace("function kpiCard(cls,lab,val,unit,sub,i){\n return '<div class=\"sa-kpi '+cls+'\" style=\"--i:'+i+'\"><div class=\"sa-kpi-lab\">'+lab+'</div><div class=\"sa-kpi-val\">'+val+(unit?'<small>'+unit+'</small>':'')+'</div><div class=\"sa-kpi-sub\">'+sub+'</div></div>';\n}",
                    "function kpiCard(cls,lab,val,unit,sub,i,detail){\n return '<div class=\"sa-kpi '+cls+'\" style=\"--i:'+i+'\" data-detail=\"'+detail+'\" role=\"button\" tabindex=\"0\" aria-label=\"查看'+lab+'明细\" title=\"点击查看'+lab+'明细\"><div class=\"sa-kpi-lab\">'+lab+'<span class=\"sa-kb-click\">点击看明细 ›</span></div><div class=\"sa-kpi-val\">'+val+(unit?'<small>'+unit+'</small>':'')+'</div><div class=\"sa-kpi-sub\">'+sub+'</div></div>';\n}")
        c=c.replace("kpiCard('dark','2027 缺口',nf(t.gap),'件',esc(gapCount+' / '+totalSku+' 款存在缺口'),0),","kpiCard('dark','2027 缺口',nf(t.gap),'件',esc(gapCount+' / '+totalSku+' 款存在缺口'),0,'gap'),").replace("kpiCard('','2 月首发',nf(ships[0]),'件',esc('占缺口 '+pct(t.gap?(ships[0]||0)/t.gap:0,0)+' · 4 月到仓'),1),","kpiCard('','2 月首发',nf(ships[0]),'件',esc('占缺口 '+pct(t.gap?(ships[0]||0)/t.gap:0,0)+' · 4 月到仓'),1,'ship2'),").replace("kpiCard('danger','FBA 为 0',nf(t.fba0),'款',esc('需 2 月发 '+nf(t.fba0Ships2)+' 件 · 缺口 '+nf(t.fba0Gap)),2),","kpiCard('danger','FBA 为 0',nf(t.fba0),'款',esc('需 2 月发 '+nf(t.fba0Ships2)+' 件 · 缺口 '+nf(t.fba0Gap)),2,'fba0'),").replace("kpiCard('warn','首次断货 · '+mainMonth+' 月',nf(firstOut[mainMonth]||0),'款',esc(otherOut||('共 '+firstShipCount+' 款首发')),3),","kpiCard('warn','首次断货 · '+mainMonth+' 月',nf(firstOut[mainMonth]||0),'款',esc(otherOut||('共 '+firstShipCount+' 款首发')),3,'firstout'),").replace("kpiCard('','年末库存',nf(t.ending),'件',esc('安全 '+nf(t.safetyEnd)+' · 缓冲 '+nf((t.ending||0)-(t.safetyEnd||0))),4)","kpiCard('','年末库存',nf(t.ending),'件',esc('安全 '+nf(t.safetyEnd)+' · 缓冲 '+nf((t.ending||0)-(t.safetyEnd||0))),4,'ending')")
        c=c.replace("const state={filter:'all',q:'',sort:null,dir:1,open:null};","const state={filter:'all',q:'',sort:null,dir:1,open:null,kb:null,kbTrigger:null};",1)
        c=c.replace(old_paint,new_paint,1)
        c=c.replace(marker2,board_js+marker2,1)
        # bind patch
        c=c.replace(""" const mask=$('sa-mask'),close=$('sa-drawer-close');
 if(mask)mask.addEventListener('click',closeDrawer);
 if(close)close.addEventListener('click',closeDrawer);
}""",new_bind,1)
        n['content']=c;cnt+=1;break
JANUS.write_text(json.dumps(j,ensure_ascii=False,separators=(',',':')),'utf8')
print('janus updated',cnt)