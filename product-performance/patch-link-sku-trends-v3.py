from pathlib import Path
import json, sys
sys.stdout.reconfigure(encoding='utf-8')
ROOT=Path(r'D:/deepseek AI工作台/加拿大看板')
HTML=ROOT/'加拿大看板_20261216'/'ATPROSS运营看板.html'
JANUS=ROOT/'加拿大看板_20261216'/'janus.data.json'
s=HTML.read_text('utf8')

# ---------------- CSS ----------------
css_new = r'''/* ===== 产品表现 · 链接内 SKU 趋势对比 ===== */
.pp-link-section{margin-top:16px;background:#fff;border:1px solid #dfe8f1;border-radius:13px;overflow:hidden}
.pp-link-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px 18px 11px;border-bottom:1px solid #e8eff6;background:#fbfdff}
.pp-link-head h3{margin:0;font-size:15px;color:#1c4a6e;font-weight:750}
.pp-link-sub{display:block;font-size:11px;color:#8097aa;margin-top:2px}
.pp-link-tabs{display:flex;gap:7px;align-items:center;flex-wrap:wrap;padding:12px 18px 4px}
.pp-link-tabs .lab{font-size:11px;color:#7890a4;margin-right:2px}
.pp-link-tab{border:1px solid #d7e4ef;border-radius:8px;padding:6px 12px;font:inherit;font-weight:650;font-size:12px;color:#3e6481;background:#fff;cursor:pointer}
.pp-link-tab.on{background:#0e6fa8;color:#fff;border-color:#0e6fa8}
.pp-link-metrics{display:flex;gap:7px;align-items:center;flex-wrap:wrap;padding:6px 18px 10px}
.pp-link-met{border:1px solid #d7e3ee;border-radius:99px;padding:5px 10px;font:inherit;font-size:11.5px;color:#4e6d86;background:#fff;cursor:pointer}
.pp-link-met.on{border-color:#0e6fa8;background:#eef7fd;color:#145b89;font-weight:650}
.pp-link-summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:0 18px 12px}
.pp-link-sum{background:#f4f9fd;border:1px solid #e1edf6;border-radius:10px;padding:8px 11px}
.pp-link-sum span{display:block;color:#738da2;font-size:11px}
.pp-link-sum b{display:block;font-size:17px;color:#174969;margin-top:2px}
.pp-link-legend{display:flex;flex-wrap:wrap;gap:6px 14px;margin:0 18px 2px;font-size:11px;color:#5b7890}
.pp-link-lg{white-space:nowrap;cursor:pointer}
.pp-link-lg i{display:inline-block;width:18px;height:3px;border-radius:2px;margin-right:5px;vertical-align:middle}
.pp-link-chart{position:relative;padding:2px 18px 4px}
.pp-link-chart svg{display:block;width:100%;height:auto;overflow:visible}
.pp-link-tip{display:none;position:absolute;z-index:5;pointer-events:none;background:#143552;color:#fff;padding:7px 9px;border-radius:8px;font-size:11px;line-height:1.55;box-shadow:0 6px 18px rgba(20,45,74,.18);max-width:250px}
.pp-link-tip.show{display:block}
.pp-link-tip b{display:block;margin-bottom:3px;font-size:11.5px}
.pp-link-tip .row{display:flex;justify-content:space-between;gap:14px;white-space:nowrap}
.pp-link-tip .row i{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:4px}
.pp-link-bottom{display:grid;grid-template-columns:1fr 1.1fr;gap:14px;padding:0 18px 6px}
.pp-link-panel{border:1px solid #e1ebf3;border-radius:11px;padding:11px 12px;background:#fbfdff}
.pp-link-panel h3{margin:0 0 4px;font-size:12.5px;color:#224d70}
.pp-link-panel p{margin:0 0 9px;font-size:10.5px;color:#7d93a6;line-height:1.5}
.pp-link-skus{display:flex;flex-wrap:wrap;gap:6px}
.pp-link-sku{border:1px solid #d6e3ee;border-radius:7px;background:#fff;padding:5px 8px;font:inherit;font-size:10.5px;color:#47657d;display:inline-flex;align-items:center;gap:5px;cursor:pointer}
.pp-link-sku.on{background:#edf7fd;border-color:#75b7dc;color:#144f75}
.pp-link-sku.off{opacity:.5}
.pp-link-sku i{width:8px;height:8px;border-radius:50%;display:inline-block}
.pp-link-actions{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}
.pp-link-act{border:1px solid #d6e3ee;border-radius:7px;background:#fff;padding:4px 8px;font:inherit;font-size:10.5px;color:#47657d;cursor:pointer}
.pp-link-act:hover{background:#f2f9fe}
.pp-link-note{padding:0 18px 16px;color:#8096a8;font-size:11px;line-height:1.6}
@media(max-width:900px){.pp-link-summary{grid-template-columns:repeat(2,minmax(0,1fr))}.pp-link-bottom{grid-template-columns:1fr}}
@media(max-width:640px){.pp-link-tabs{padding:10px 12px 4px}.pp-link-summary{margin:0 12px 10px}.pp-link-chart{padding:2px 10px 4px}.pp-link-bottom{padding:0 12px 6px}.pp-link-legend{margin:0 12px 2px}}
'''
s = s.replace(s[s.index('/* ===== 产品表现 · 链接内 SKU 趋势对比 ===== */'):s.index('</style>', s.index('/* ===== 产品表现 · 链接内 SKU 趋势对比 ===== */'))], css_new)

# ---------------- JS ----------------
new_js = r'''  var LINK_METRICS = [
    {key:'natClicks', name:'自然点击', unit:'次', conv:false},
    {key:'adClicks', name:'广告点击', unit:'次', conv:false},
    {key:'natConv', name:'自然转化', unit:'%', conv:true},
    {key:'adConv', name:'广告转化', unit:'%', conv:true}
  ];
  var LINK_PALETTE=['#0077c8','#e07b26','#1b9e77','#7b5cc8','#d64c68','#2d8f96','#b58a2b','#5b7fa8','#9673a8','#3d7a5c','#c05a2e','#3a6ea5','#a86b2d','#4f8f6f','#8d4f7a','#2f7f99','#b55b5b','#6e7d3a','#7a6bb0','#4d8f9a'];
  var linkState={cat:null, metric:'natClicks', selected:{}, hidden:{}};
  function linkMetricValue(sk,d,key){
    var v=trendVals(sk,d);
    return v[key];
  }
  function linkFmt(v,metric){if(v==null||!isFinite(v))return '—';return metric&&metric.conv?nf(v,2)+'%':nf(v,0)}
  function linkDaysFor(sk){return trendDays(sk)}
  function renderLinkTrends(){
    var section=document.getElementById('pp-link-section');if(!section)return;
    var all=rows();if(!all.length)return;
    var cats={};all.forEach(function(sk){cats[sk._cat]=1});var catsArr=Object.keys(cats).sort();
    var linkCat=linkState.cat||(state.cat&&state.cat!=='__ALL__'?state.cat:'')||state.linkCat||catsArr[0]||'';
    if(catsArr.indexOf(linkCat)<0)linkCat=catsArr[0]||'';
    linkState.cat=linkCat;state.linkCat=linkCat;
    var list=all.filter(function(sk){return sk._cat===linkCat});
    // stable order by selected metric total desc
    var metricSel=LINK_METRICS.filter(function(m){return m.key===linkState.metric})[0]||LINK_METRICS[0];
    function totalFor(sk){return linkDaysFor(sk).reduce(function(t,d){var v=linkMetricValue(sk,d,linkState.metric);return t+(Number(v)||0)},0)}
    var sorted=list.slice().sort(function(a,b){return totalFor(b)-totalFor(a)||String(a.sku).localeCompare(String(b.sku))});
    var colorOf={};sorted.forEach(function(sk,i){colorOf[sk.sku]=LINK_PALETTE[i%LINK_PALETTE.length]});
    if(!linkState.selected[linkCat])linkState.selected[linkCat]=list.map(function(sk){return sk.sku});
    var selected=(linkState.selected[linkCat]||[]).filter(function(sku){return list.some(function(sk){return sk.sku===sku})});
    if(!selected.length)selected=[sorted[0].sku];linkState.selected[linkCat]=selected;
    var sub=sorted.filter(function(sk){return selected.indexOf(sk.sku)>=0});
    var days=sub.length?linkDaysFor(sub[0]):[];
    if(!days.length){section.innerHTML='<div class="pp-empty">暂无日趋势数据</div>';return}
    var totalNat=list.reduce(function(t,sk){return t+linkDaysFor(sk).reduce(function(a,d){return a+(Number(d.natureClicks)||0)},0)},0);
    var totalAd=list.reduce(function(t,sk){return t+linkDaysFor(sk).reduce(function(a,d){return a+(Number(d.adClicks)||0)},0)},0);
    var summary='<div class="pp-link-sum"><span>当前链接</span><b>'+esc(linkCat)+'</b></div><div class="pp-link-sum"><span>SKU 数</span><b>'+list.length+'</b></div><div class="pp-link-sum"><span>近7天自然点击</span><b>'+nf(totalNat,0)+'</b></div><div class="pp-link-sum"><span>近7天广告点击</span><b>'+nf(totalAd,0)+'</b></div>';
    var tabs='<div class="pp-link-tabs"><span class="lab">链接</span>'+catsArr.map(function(c){return '<button type="button" class="pp-link-tab'+(c===linkCat?' on':'')+'" data-link-cat="'+esc(c)+'">'+esc(c)+'</button>'}).join('')+'</div>';
    var mets='<div class="pp-link-metrics"><span class="lab" style="font-size:11px;color:#7890a4;margin-right:2px">指标</span>'+LINK_METRICS.map(function(m){return '<button type="button" class="pp-link-met'+(m.key===linkState.metric?' on':'')+'" data-link-metric="'+m.key+'">'+m.name+'</button>'}).join('')+'</div>';
    var skuButtons=sorted.map(function(sk){var on=selected.indexOf(sk.sku)>=0;return '<button type="button" class="pp-link-sku '+(on?'on':'off')+'" data-link-sku="'+esc(sk.sku)+'" title="点击显示/隐藏 '+esc(sk.sku)+'"><i style="background:'+colorOf[sk.sku]+'"></i>'+esc(sk.sku)+'</button>'}).join('');
    var legend=sub.map(function(sk){return '<span class="pp-link-lg" data-link-sku="'+esc(sk.sku)+'"><i style="background:'+colorOf[sk.sku]+'"></i>'+esc(sk.sku)+'</span>'}).join('');
    // chart geometry
    var W=1100,H=360,pl=48,pr=22,pt=22,pb=34,iw=W-pl-pr,ih=H-pt-pb;
    var vals=[];sub.forEach(function(sk){days.forEach(function(d){var v=linkMetricValue(sk,d,linkState.metric);if(v!=null&&isFinite(v))vals.push(Number(v))})});
    var maxV=Math.max(1,Math.max.apply(null,vals.length?vals:[1])*1.15);if(metricSel.conv)maxV=Math.max(100,maxV);
    maxV=Math.ceil(maxV/5)*5;
    var x=function(i){return pl+iw*(days.length>1?i/(days.length-1):.5)};
    var y=function(v){return pt+ih-(Number(v)/maxV)*ih};
    var grid='';for(var gi=0;gi<=4;gi++){var gv=maxV*gi/4;grid+='<line x1="'+pl+'" y1="'+y(gv).toFixed(1)+'" x2="'+(W-pr)+'" y2="'+y(gv).toFixed(1)+'" stroke="#e4edf5"/><text x="'+(pl-10)+'" y="'+(y(gv)+4).toFixed(1)+'" text-anchor="end" fill="#7b93a8" font-size="12">'+(metricSel.conv?nf(gv,0)+'%':nf(gv,0))+'</text>'}
    var xlabels=days.map(function(d,i){return '<text x="'+x(i).toFixed(1)+'" y="'+(H-12)+'" text-anchor="middle" fill="#7b93a8" font-size="12">'+d.date.slice(5)+'</text>'}).join('');
    var series='';sub.forEach(function(sk){var color=colorOf[sk.sku];var pts=[];days.forEach(function(d,i){var v=linkMetricValue(sk,d,linkState.metric);if(v==null||!isFinite(v))return;pts.push([x(i),y(v),v,i])});if(!pts.length)return;var path=pts.map(function(p,i){return (i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)}).join(' ');series+='<path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" opacity=".86"/>';pts.forEach(function(p){series+='<circle cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="3" fill="#fff" stroke="'+color+'" stroke-width="1.8"><title>'+esc(sk.sku)+' '+esc(days[p[3]].date)+' '+metricSel.name+' '+linkFmt(p[2],metricSel)+'</title></circle>'})});
    var guide='<line id="pp-link-guide" x1="0" x2="0" y1="'+pt+'" y2="'+(pt+ih)+'" stroke="#9fb6c9" stroke-dasharray="3 3" opacity="0"/>';
    var svg='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(linkCat)+' '+metricSel.name+' SKU趋势对比">'+grid+guide+series+xlabels+'</svg>';
    var info='<div class="pp-link-bottom"><div class="pp-link-panel"><h3>显示 SKU</h3><p>默认展示当前链接内全部 SKU；点击按钮显示或隐藏。每个 SKU 一条线。</p><div class="pp-link-skus">'+skuButtons+'</div><div class="pp-link-actions"><button type="button" class="pp-link-act" data-link-act="all">全选</button><button type="button" class="pp-link-act" data-link-act="nonzero">只看有数据</button><button type="button" class="pp-link-act" data-link-act="none">至少保留 1 个</button></div></div><div class="pp-link-panel"><h3>这张图的读法</h3><p>纵轴：'+metricSel.name+'（'+(metricSel.conv?'%':'次/天')+'）　横轴：近7天（'+days[0].date.slice(5)+' ~ '+days[days.length-1].date.slice(5)+'）</p><p><b>第一眼先看头部 SKU 的线是否持续高于其他 SKU，再看异常拐点。</b>鼠标移到图上任意一天，可查看该日各 SKU 的数值明细；点击下方 SKU 可隐藏或显示对应折线。</p></div></div>';
    section.innerHTML='<div class="pp-link-head"><div><h3>链接内 SKU 趋势对比</h3><span class="pp-link-sub">先选链接，再看链接里每一个 SKU 的近7天趋势；点击 SKU 可查看右侧详情</span></div><div><span class="pp-link-sub">产品表现 · 链接对比</span></div></div>'+tabs+mets+'<div class="pp-link-summary">'+summary+'</div><div class="pp-link-legend">'+legend+'</div><div class="pp-link-chart">'+svg+'<div class="pp-link-tip" id="pp-link-tip"></div></div>'+info+'<div class="pp-link-note">近7天周期：'+(PP&&PP.meta&&PP.meta.trend?PP.meta.trend.start+' ~ '+PP.meta.trend.end:'—')+'（不含更新当日）· 当前链接 '+esc(linkCat)+' · 显示 '+sub.length+' / '+list.length+' 个 SKU · 每一张图只展示一个指标，颜色对应 SKU。</div>';
    // bind events
    Array.prototype.forEach.call(section.querySelectorAll('[data-link-cat]'),function(b){b.onclick=function(){linkState.cat=this.getAttribute('data-link-cat');state.linkCat=linkState.cat;renderLinkTrends();}});
    Array.prototype.forEach.call(section.querySelectorAll('[data-link-metric]'),function(b){b.onclick=function(){linkState.metric=this.getAttribute('data-link-metric');renderLinkTrends();}});
    Array.prototype.forEach.call(section.querySelectorAll('[data-link-sku]'),function(b){b.onclick=function(){var sku=this.getAttribute('data-link-sku');var cur=linkState.selected[linkCat].slice();var i=cur.indexOf(sku);if(i>=0){if(cur.length<=1)return;cur.splice(i,1)}else cur.push(sku);linkState.selected[linkCat]=cur;renderLinkTrends();}});
    Array.prototype.forEach.call(section.querySelectorAll('[data-link-act]'),function(b){b.onclick=function(){var act=this.getAttribute('data-link-act');if(act==='all')linkState.selected[linkCat]=list.map(function(sk){return sk.sku});else if(act==='nonzero'){var nz=list.filter(function(sk){return totalFor(sk)>0}).map(function(sk){return sk.sku});linkState.selected[linkCat]=nz.length?nz:[sorted[0].sku]}renderLinkTrends();}});
    var chart=section.querySelector('.pp-link-chart'),tip=section.querySelector('#pp-link-tip'),gsvg=chart?chart.querySelector('svg'):null,guideEl=chart?chart.querySelector('#pp-link-guide'):null;
    if(chart&&gsvg){
      var hideTip=function(){if(tip)tip.classList.remove('show');if(guideEl)guideEl.setAttribute('opacity','0')};
      var showAt=function(clientX){var rect=gsvg.getBoundingClientRect();var vx=(clientX-rect.left)/rect.width*W;var idx=Math.round((vx-pl)/iw*(days.length-1));idx=Math.max(0,Math.min(days.length-1,idx));var gx=x(idx);if(guideEl){guideEl.setAttribute('x1',gx);guideEl.setAttribute('x2',gx);guideEl.setAttribute('opacity','.7')}var rows=[];sub.forEach(function(sk){var v=linkMetricValue(sk,days[idx],linkState.metric);rows.push({sku:sk.sku,color:colorOf[sk.sku],v:v})});rows.sort(function(a,b){return (Number(b.v)||0)-(Number(a.v)||0)});var showRows=rows.slice(0,12);var more=rows.length>12?'<div class="row"><span>…还有 '+(rows.length-12)+' 个 SKU</span><span></span></div>':'';if(tip){tip.innerHTML='<b>'+esc(days[idx].date)+' · '+metricSel.name+'</b>'+showRows.map(function(r){return '<div class="row"><span><i style="background:'+r.color+'"></i>'+esc(r.sku)+'</span><span>'+linkFmt(r.v,metricSel)+'</span></div>'}).join('')+more;var px=(gx/W)*rect.width;tip.style.left=Math.min(rect.width-160,Math.max(0,px+12))+'px';tip.style.top='10px';tip.classList.add('show')}};
      gsvg.addEventListener('mousemove',function(e){showAt(e.clientX)});gsvg.addEventListener('mouseleave',hideTip);gsvg.addEventListener('click',function(e){showAt(e.clientX)});
    }
  }
  function linkDays(sk){if(!sk)return [];return trendDays(sk)}
  function renderLinkWrap(){try{renderLinkTrends()}catch(e){}}
'''
a=s.index('  var LINK_METRICS = [');b=s.index('  function renderTrendChart(sk){',a)
s=s[:a]+new_js+s[b:]
HTML.write_text(s,'utf8')
print('v3 main replaced',len(s))

# ---------------- Janus sync ----------------
j=json.loads(JANUS.read_text('utf8'))
css_replaced=False;js_replaced=False
for n in j.values():
    c=n.get('content')
    if not isinstance(c,str): continue
    mark='/* ===== 产品表现 · 链接内 SKU 趋势对比 ===== */'
    if mark in c:
        a=c.index(mark); b=c.index('</style>',a) if '</style>' in c[a:] else len(c)
        c=c[:a]+css_new+c[b:]; n['content']=c; css_replaced=True; break
for n in j.values():
    c=n.get('content')
    if not isinstance(c,str): continue
    if '  var LINK_METRICS = [' in c and '  function renderTrendChart(sk){' in c:
        a=c.index('  var LINK_METRICS = ['); b=c.index('  function renderTrendChart(sk){',a)
        c=c[:a]+new_js+c[b:]; n['content']=c; js_replaced=True; break
JANUS.write_text(json.dumps(j,ensure_ascii=False,separators=(',',':')),'utf8')
print('janus css',css_replaced,'js',js_replaced)
