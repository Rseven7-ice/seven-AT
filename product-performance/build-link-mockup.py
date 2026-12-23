from pathlib import Path
import sys, json, subprocess, math
sys.stdout.reconfigure(encoding='utf-8')
ROOT=Path(r'D:/deepseek AI工作台/加拿大看板')
HTML=ROOT/'加拿大看板_20261216'/'ATPROSS运营看板.html'
s=HTML.read_text('utf8')

# --- extract real data ---
i=s.index('const PRODUCT_PERF = ')+len('const PRODUCT_PERF = '); pp,_=json.JSONDecoder().raw_decode(s[i:])
pbstr=s[s.index('var PB_SOURCE = ')+len('var PB_SOURCE = '):]; pb,_=json.JSONDecoder().raw_decode(pbstr)
def cat(sk):
    for p in pb:
        if p.get('sku')==sk['sku']: return p.get('series') or '未分类'
    for p in pb:
        if p.get('asin') and p['asin'] in (sk.get('asins') or []): return p.get('series') or '未分类'
    return '未分类'
for sk in pp['skus']: sk['_cat']=cat(sk)
def daily_metric(sk, key):
    return [d.get(key) or 0 for d in sk['daily'] if '2026-12-14'<=d['date']<='2026-12-20']
def total_metric(sk, key):
    return sum(daily_metric(sk,key))

cats=['ATPB-01-12','ATPB-24&25','ATPB-MAX','未分类']
cat='ATPB-01-12'
skus=[sk for sk in pp['skus'] if sk['_cat']==cat]
# use natural clicks sorted, top 8 for display, all data still in legend concept
skus_sorted=sorted(skus,key=lambda sk:-total_metric(sk,'natureClicks'))
top=skus_sorted[:8]
days=[d['date'] for d in top[0]['daily'] if '2026-12-14'<=d['date']<='2026-12-20']
palette=['#0077c8','#e07b26','#1b9e77','#7b5cc8','#d64c68','#2d8f96','#b58a2b','#5b7fa8','#9673a8','#3d7a5c']

def svg_chart(metric, label):
    vals=[[d.get(metric) or 0 for d in sk['daily'] if '2026-12-14'<=d['date']<='2026-12-20'] for sk in top]
    maxv=max([1]+[v for row in vals for v in row])
    maxv=math.ceil(maxv*1.15/5)*5
    W=1100; H=360; pl=54; pr=28; pt=28; pb=42; iw=W-pl-pr; ih=H-pt-pb
    def x(i): return pl+iw*i/(len(days)-1)
    def y(v): return pt+ih-(v/maxv)*ih
    grid=[]
    for k in range(5):
        v=maxv*k/4; yy=y(v)
        grid.append(f'<line x1="{pl}" y1="{yy:.1f}" x2="{W-pr}" y2="{yy:.1f}" stroke="#e4edf5"/><text x="{pl-12}" y="{yy+4:.1f}" text-anchor="end" fill="#7b93a8" font-size="12">{int(v)}</text>')
    labels=''.join(f'<text x="{x(i):.1f}" y="{H-16}" text-anchor="middle" fill="#7b93a8" font-size="12">{d[5:]}</text>' for i,d in enumerate(days))
    lines=[]
    for si,(sk,row) in enumerate(zip(top,vals)):
        pts=' '.join(f'{x(i):.1f},{y(v):.1f}' for i,v in enumerate(row))
        lines.append(f'<polyline points="{pts}" fill="none" stroke="{palette[si%len(palette)]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" opacity=".9"/>')
        for i,v in enumerate(row):
            lines.append(f'<circle cx="{x(i):.1f}" cy="{y(v):.1f}" r="3" fill="#fff" stroke="{palette[si%len(palette)]}" stroke-width="1.8"/>')
    # tooltip example at day 4 for top SKU
    return f'''<svg viewBox="0 0 {W} {H}" role="img" aria-label="{label} SKU趨勢對比">{''.join(grid)}{labels}{''.join(lines)}</svg>'''

chart=svg_chart('natureClicks','自然点击')
# build HTML mockup, no external scripts
legend=''.join(f'<span class="lg"><i style="background:{palette[i%len(palette)]}"></i>{sk["sku"]}</span>' for i,sk in enumerate(top))
skuboxes=''.join(f'<button class="sku{" on" if i<8 else ""}"><i style="background:{palette[i%len(palette)]}"></i><span>{sk["sku"]}</span></button>' for i,sk in enumerate(skus_sorted[:20]))
html=f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>链接内SKU趋势方案</title><style>
*{{box-sizing:border-box}}body{{margin:0;background:#f2f6fa;color:#1b344b;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;font-size:13px}}
.page{{max-width:1260px;margin:22px auto;padding:0 18px}}
.card{{background:#fff;border:1px solid #dfe8f1;border-radius:14px;box-shadow:0 8px 26px rgba(22,62,96,.07);overflow:hidden}}
.top{{display:flex;align-items:center;justify-content:space-between;padding:18px 22px 12px;border-bottom:1px solid #e8eff6;background:#fbfdff}}
h1{{font-size:20px;margin:0 0 3px;color:#143d5e}}h2{{font-size:15px;margin:0;color:#1c4a6e}}small{{color:#7890a4;font-size:11px}}
.tabs{{display:flex;gap:8px;align-items:center;padding:13px 22px 8px}}
.tab{{border:1px solid #d7e4ef;border-radius:8px;padding:6px 12px;font-weight:650;font-size:12px;color:#3e6481;background:#fff}} .tab.on{{background:#0e6fa8;color:#fff;border-color:#0e6fa8}}
.metrics{{display:flex;gap:7px;padding:0 22px 12px;flex-wrap:wrap}} .met{{border:1px solid #d7e3ee;border-radius:99px;padding:5px 10px;font-size:11.5px;color:#4e6d86;background:#fff}} .met.on{{border-color:#0e6fa8;background:#eef7fd;color:#145b89;font-weight:650}}
.summary{{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:0 22px 12px}} .sum{{background:#f4f9fd;border:1px solid #e1edf6;border-radius:10px;padding:9px 11px}} .sum span{{display:block;color:#738da2;font-size:11px}} .sum b{{display:block;font-size:18px;color:#174969;margin-top:2px}}
.legend{{display:flex;flex-wrap:wrap;gap:7px 14px;margin:0 22px 2px;font-size:11px;color:#5b7890}} .lg{{white-space:nowrap}} .lg i{{display:inline-block;width:18px;height:3px;border-radius:2px;margin-right:5px;vertical-align:middle}}
.chartwrap{{padding:2px 22px 4px}} .chartwrap svg{{display:block;width:100%;height:auto}}
.bottom{{display:grid;grid-template-columns:1fr 1.1fr;gap:14px;padding:0 22px 20px}} .panel{{border:1px solid #e1ebf3;border-radius:11px;padding:11px 12px;background:#fbfdff}} .panel h3{{margin:0 0 4px;font-size:12.5px;color:#224d70}} .panel p{{margin:0 0 9px;font-size:10.5px;color:#7d93a6;line-height:1.5}}
.skus{{display:flex;flex-wrap:wrap;gap:6px}} .sku{{border:1px solid #d6e3ee;border-radius:7px;background:#fff;padding:5px 8px;font:inherit;font-size:10.5px;color:#47657d;display:inline-flex;align-items:center;gap:5px}} .sku.on{{background:#edf7fd;border-color:#75b7dc;color:#144f75}} .sku i{{width:8px;height:8px;border-radius:50%;display:inline-block}}
.note{{padding:0 22px 18px;color:#8096a8;font-size:11px;line-height:1.6}}
</style></head><body><div class="page"><div class="card">
<div class="top"><div><h1>链接内 SKU 趋势对比</h1><div><small>先选链接，再看链接里每一个 SKU 的近7天趋势；点击 SKU 可查看右侧详情</small></div></div><div><small>产品表现 · 方案预览</small></div></div>
<div class="tabs"><span style="font-size:11px;color:#7890a4">链接</span>{''.join(f'<button class="tab{" on" if c==cat else ""}">{c}</button>' for c in cats)}</div>
<div class="metrics"><span style="font-size:11px;color:#7890a4;padding:5px 2px">指标</span>{''.join(f'<button class="met{" on" if k=="nat" else ""}">{n}</button>' for k,n in [('nat','自然点击'),('ad','广告点击'),('nc','自然转化'),('ac','广告转化')])}</div>
<div class="summary"><div class="sum"><span>当前链接</span><b>{cat}</b></div><div class="sum"><span>SKU 数</span><b>{len(skus)}</b></div><div class="sum"><span>近7天自然点击</span><b>{sum(total_metric(sk,'natureClicks') for sk in skus)}</b></div><div class="sum"><span>近7天广告点击</span><b>{sum(total_metric(sk,'adClicks') for sk in skus)}</b></div></div>
<div class="legend">{legend}</div><div class="chartwrap">{chart}</div>
<div class="bottom"><div class="panel"><h3>显示 SKU</h3><p>默认展示当前链接内近7天有数据的 SKU；点击可切换显示。每个 SKU 一条线。</p><div class="skus">{skuboxes}</div></div><div class="panel"><h3>这张图的读法</h3><p>纵轴：自然点击/天　横轴：近7天（12-14 ~ 12-20）</p><p><b>第一眼先看头部 SKU 的线是否持续高于其他 SKU；再看异常拐点。</b> 例如 AT-PB26-03P 和 AT-PB26-02B 自然点击总量均为 105，但 03P 后半段更平稳，02B 在 12-15 达到峰值后回落。</p></div></div>
<div class="note">方案说明：原截图是“单 SKU 的多指标折线”；此方案为“单链接内多 SKU 的单指标折线”。两个视角互补，不替换现有页面。实际落地时支持：链接分类切换、指标切换（自然点击/广告点击/自然转化/广告转化）、SKU 多选，悬停显示日期与具体数值。</div>
</div></div></body></html>'''
out=ROOT/'product-performance'/'link-sku-trends-mockup.html'
out.write_text(html,'utf8')
print(out)
# screenshot via local html, not main page
shot=ROOT/'product-performance'/'link-sku-trends-mockup.png'
r=subprocess.run([r'C:\Program Files\Google\Chrome\Application\chrome.exe','--headless=new','--no-sandbox','--disable-gpu','--no-first-run','--disable-crashpad','--hide-scrollbars','--window-size=1440,1100','--screenshot='+str(shot),'--virtual-time-budget=2000',out.as_uri()],capture_output=True,timeout=30)
print('shot',r.returncode,shot.exists())