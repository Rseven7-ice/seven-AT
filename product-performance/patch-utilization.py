from pathlib import Path
import sys, json
sys.stdout.reconfigure(encoding='utf-8')
ROOT = Path(r'D:/deepseek AI工作台/加拿大看板')
HTML = ROOT/'加拿大看板_20261216'/'ATPROSS运营看板.html'
JANUS = ROOT/'加拿大看板_20261216'/'janus.data.json'
s = HTML.read_text('utf8')

# 1) CSS additions inside the utilization render style (append after existing .ut-input rule)
css_old = '.ut .ut-input{width:60px;border:1px solid #cbdcea;border-radius:5px;padding:2px 5px;text-align:right;font:inherit;font-size:12px;color:#244662;background:#fff}'
css_new = css_old + r''' 
 .ut .ut-overall{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin:9px 0}
 .ut .ut-overall>div{background:#f2f8fd;border-radius:9px;padding:8px 10px;font-size:11.5px;color:#4d6d87;line-height:1.4}
 .ut .ut-overall b{display:block;font-size:17px;color:#16466c;margin:2px 0}
 .ut .ut-warn-form{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin:9px 0}
 .ut .ut-warn-form label{font-size:12px;color:#365570;font-weight:600}
 .ut .ut-warn-result{padding:9px 12px;border-radius:9px;font-size:12.5px;line-height:1.55;border:1px solid #f0dfb8;background:#fff7e8;color:#89520b}
 .ut .ut-warn-result.safe{background:#e9f7f1;border-color:#cae9dc;color:#0c7557}
 .ut .ut-warn-result .big{font-size:16px;font-weight:750}
 .ut .ut-mini-table td:last-child,.ut .ut-mini-table th:last-child{white-space:nowrap}
 @media(max-width:900px){.ut .ut-overall{grid-template-columns:repeat(2,minmax(0,1fr))}}'''
assert css_old in s
s = s.replace(css_old, css_new, 1)

# 2) Insert new panels before the existing 口径与数据质量 panel
marker = ' <section class="ut-panel"><div class="ut-head"><div><h3>口径与数据质量'
assert marker in s
new_panels = r''' <section class="ut-panel"><div class="ut-head"><div><h3>22周安全线 · 每款最低日动销</h3><div class="ut-sub">按当前13周日均在库体积反推22周安全线，并结合款号体积换算为每日至少售出件数</div></div></div><div class="ut-table-wrap"><table class="ut-mini-table"><thead><tr><th>款号</th><th>当前利用率</th><th>当前在库件</th><th>单件体积 m³</th><th>当前日均动销</th><th>22周安全线周均动销</th><th>22周安全线日销</th><th>按当前库存22周售罄日销</th></tr></thead><tbody>${cur.map(x=>{const currentDay=x.weeklyShip/x.volume/7,minWeekVol=x.avgVolume/22,minWeekUnits=minWeekVol/x.volume,minDay=minWeekUnits/7,stockDay=x.stock/(22*7);return `<tr><td><b>${x.style}</b></td><td>${fmt(x.weeks,1)} 周</td><td>${fmt(x.stock,0)}</td><td>${fmt(x.volume,4)}</td><td>${fmt(currentDay,1)} 件/天</td><td>${fmt(minWeekUnits,1)} 件/周</td><td><b>${fmt(minDay,1)} 件/天</b></td><td>${fmt(stockDay,1)} 件/天</td></tr>`}).join('')}</tbody></table></div><div class="ut-note" style="margin-top:7px">当前利用率按13周滚动口径；“22周安全线周均动销” = 当前13周日均在库体积 ÷ 22 ÷ 单件体积；22周安全线日销 = 周均动销 ÷ 7。当前库存22周售罄日销 = 当前在库 ÷ (22 × 7)，作为库存清货参考。</div></section>
 <section class="ut-panel"><div class="ut-head"><div><h3>整体库存动销预警</h3><div class="ut-sub">输入当前每日动销件数，按库存分类账最近91天库存/出库历史滚动推演22周附加费触发日期</div></div></div><div class="ut-overall" id="ut-overall-kpis"></div><div class="ut-warn-form"><label for="ut-daily-units">当前每日动销（件/天）</label><input id="ut-daily-units" class="ut-input" type="number" min="0" step="0.1" value="${fmt(avgDailyUnits(),1)}" aria-label="当前每日动销件数"><span class="ut-tag">默认按最近91天实际日均动销填充</span></div><div id="ut-overall-result" class="ut-warn-result">正在计算…</div><div id="ut-overall-detail" class="ut-note" style="margin-top:7px"></div></section>
'''
s = s.replace(marker, new_panels + marker, 1)

# 3) Insert overall forecast helper functions before prepare
marker2 = 'function prepare(host){'
assert marker2 in s
helpers = r'''function overallHistory(){const h=(liveData.dailyHistory||DATA.dailyHistory||[]).slice();return h.sort((a,b)=>String(a.date).localeCompare(String(b.date)))}
function avgDailyUnits(){const h=overallHistory();if(!h.length)return 0;const last=h[h.length-1],uv=last.stockUnits?last.stockVolume/last.stockUnits:0;if(!uv)return 0;return h.reduce((s,x)=>s+(Number(x.shipVolume)||0),0)/h.length/uv}
function forecastOverall(rate){const hist=overallHistory();if(!hist.length)return {error:'缺少最近91天日库存历史，无法预测'};const last=hist[hist.length-1],uv=last.stockUnits?last.stockVolume/last.stockUnits:0;if(!uv)return {error:'缺少单件体积，无法预测'};let stock=Number(last.stockUnits)||0;const sv=hist.map(x=>Number(x.stockVolume)||0),pv=hist.map(x=>Number(x.shipVolume)||0);const ev=String((liveData.meta||DATA.meta||{}).evaluationDate||last.date||'');const start=ev?new Date(ev+'T00:00:00Z'):new Date();let trigger=null,weeks365=null;for(let k=1;k<=365;k++){const sold=Math.min(Math.max(0,rate),stock);stock-=sold;sv.shift();sv.push(stock*uv);pv.shift();pv.push(sold*uv);const avg=sv.reduce((a,b)=>a+b,0)/sv.length,weekly=pv.reduce((a,b)=>a+b,0)/13,weeks=weekly>0?avg/weekly:(stock>0?Infinity:0);if(k===365)weeks365=weeks;if(weeks>=22&&!trigger){const d=new Date(start.getTime()+k*86400000);trigger={days:k,date:d.toISOString().slice(0,10),weeks};break}}return {trigger,weeks365,start:start.toISOString().slice(0,10),unitVol:uv,stock}}
function updateOverall(host,rate){const cur=liveData.current||DATA.current,rates=liveData.rates||DATA.rates,meta=liveData.meta||DATA.meta;const totalUnits=cur.reduce((s,x)=>s+(+x.stock||0),0),totalVol=cur.reduce((s,x)=>s+(+x.avgVolume||0),0),totalWeekly=cur.reduce((s,x)=>s+(+x.weeklyShip||0),0),overallWeeks=totalWeekly?totalVol/totalWeekly:null;const kpi=host.querySelector('#ut-overall-kpis'),out=host.querySelector('#ut-overall-result'),det=host.querySelector('#ut-overall-detail');if(!kpi||!out)return;const res=forecastOverall(rate);kpi.innerHTML=[['当前总在库',fmt(totalUnits,0)+' 件'],['当前总在库体积',fmt(totalVol,1)+' m³'],['当前13周利用率',fmt(overallWeeks,1)+' 周'],['预测触发日',res.trigger?res.trigger.date:'365天内不触发']].map(([a,b])=>'<div>'+a+'<b>'+b+'</b></div>').join('');if(res.error){out.className='ut-warn-result';out.textContent=res.error;det.textContent='';return}if(res.trigger){out.className='ut-warn-result';out.innerHTML='按每日动销 <span class="big">'+fmt(rate,1)+' 件</span>，预计 <span class="big">'+res.trigger.date+'</span>（'+res.trigger.days+' 天后）首次达到 22 周安全线，开始进入利用率附加费风险区。';det.textContent='按当前总在库 '+fmt(totalUnits,0)+' 件、加权单件体积 '+fmt(res.unitVol,4)+' m³，滚动窗口从评估日 '+meta.evaluationDate+' 开始推演，历史库存/出库来自最近91天库存分类账。'}else{out.className='ut-warn-result safe';out.innerHTML='按每日动销 <span class="big">'+fmt(rate,1)+' 件</span>，未来 365 天 13 周滚动利用率不会达到 22 周，暂不会触发利用率附加费。';det.textContent='按当前总在库 '+fmt(totalUnits,0)+' 件、加权单件体积 '+fmt(res.unitVol,4)+' m³ 推演；提高每日动销或减少库存可继续保持安全。'}}
'''
s = s.replace(marker2, helpers + marker2, 1)

# 4) Bind input in prepare
marker3 = " host.querySelectorAll('[data-ut-scenario]').forEach(tr=>{const input=tr.querySelector('input'),x=cur.find(c=>c.style===tr.dataset.utScenario);if(!x)return;input.oninput=()=>{const plan=Math.max(0,Number(input.value)||0),cap=22*plan/x.volume;tr.querySelector('[data-cap]').textContent=fmt(cap,0);tr.querySelector('[data-vol]').textContent=fmt(cap*x.volume,1);tr.querySelector('[data-fee]').textContent='C$'+fmt((x.rate||tierFor(Math.max(x.weeks,22)).rate)*x.avgVolume)}});\n}"
assert marker3 in s
new3 = marker3[:-2] + " const dailyInput=host.querySelector('#ut-daily-units');if(dailyInput){const run=()=>updateOverall(host,Math.max(0,Number(dailyInput.value)||0));dailyInput.oninput=run;run();}\n}"
s = s.replace(marker3, new3, 1)

HTML.write_text(s, 'utf8')
print('main patched', len(s))

# 5) Sync exact strings into janus script content (all 4 replacements)
j = json.loads(JANUS.read_text('utf8'))
changed = 0
for n in j.values():
    c = n.get('content')
    if not isinstance(c, str): continue
    if css_old in c: c = c.replace(css_old, css_new, 1); changed += 1
    if marker in c: c = c.replace(marker, new_panels + marker, 1); changed += 1
    if marker2 in c: c = c.replace(marker2, helpers + marker2, 1); changed += 1
    if marker3 in c: c = c.replace(marker3, new3, 1); changed += 1
    n['content'] = c
JANUS.write_text(json.dumps(j, ensure_ascii=False, separators=(',', ':')), 'utf8')
print('janus replacement count', changed)