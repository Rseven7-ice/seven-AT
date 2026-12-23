/* ATPROSS 产品表现（SKU/ASIN 双周对比）抓取与嵌入
 *
 * 数据源：领星ERP query_product_performance_asin_lists（只读）
 *   - SKU 维度：销量、销售额、订单、广告曝光/点击/花费/订单/销售额
 *   - ASIN 维度：Sessions、自然点击、自然订单、页面浏览（补SKU维度不返回的流量字段）
 *
 * 默认抓取最近两个完整自然周（周一至周日，截至昨天）；--offline 使用本目录
 * 已保存的 sku/asin current/previous.json 重新计算，不访问网络。
 * 输出：
 *   product-performance/product_performance.json
 *   主看板 HTML 中 /* PP_DATA_START * / ... /* PP_DATA_END * / 数据块
 *   janus.data.json 对应脚本节点
 *   加拿大看板_20261216.zip（扁平压缩包）
 *
 * 用法：
 *   node --env-file=C:\\Users\\Administrator\\.dsh\\.env product-performance/update-product-performance.mjs
 *   node product-performance/update-product-performance.mjs --offline
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE = path.dirname(HERE);
const ROOT = path.join(WORKSPACE, '加拿大看板_20261216');
const HTML = path.join(ROOT, 'ATPROSS运营看板.html');
const JANUS = path.join(ROOT, 'janus.data.json');
const ZIP = path.join(WORKSPACE, '加拿大看板_20261216.zip');
const ENV_FILE = 'C:\\Users\\Administrator\\.dsh\\.env';
const BRIDGE = path.join(WORKSPACE, 'lingxing-mcp', 'bridge.mjs');
const OFFLINE = process.argv.includes('--offline');
const LOG = path.join(HERE, 'update-product-performance.log');

function log(...a){const line='['+new Date().toISOString()+'] '+a.join(' ');fs.appendFileSync(LOG,line+'\n','utf8');console.log(line);}
function addDays(s,n){const d=new Date(s+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function beijingDate(d=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);}
function today(){return beijingDate();}
function period(){
  const t=today();const yesterday=addDays(t,-1);
  const dow=new Date(yesterday+'T00:00:00Z').getUTCDay(); // 0=Sun
  const curEnd=addDays(yesterday,-dow); // most recent Sunday on/before yesterday
  const curStart=addDays(curEnd,-6);
  const prevEnd=addDays(curStart,-1);
  const prevStart=addDays(prevEnd,-6);
  const fmt=s=>s.slice(5).replace('-','.');
  // 趋势图使用最近完整自然周（7天），不包含更新当日（当日流量数据可能尚未完整）
  return {today:t,current:{start:curStart,end:curEnd,label:fmt(curStart)+'-'+curEnd.slice(5).replace('-','.')},previous:{start:prevStart,end:prevEnd,label:fmt(prevStart)+'-'+prevEnd.slice(5).replace('-','.')},trend:{start:curStart,end:curEnd,label:fmt(curStart)+'-'+curEnd.slice(5).replace('-','.'),note:'不含更新当日'}};
}
function ensureEnv(){
  if(process.env.LINGXING_MCP_KEY)return;
  if(fs.existsSync(ENV_FILE)){
    const t=fs.readFileSync(ENV_FILE,'utf8');
    const m=t.match(/^\s*LINGXING_MCP_KEY\s*=\s*(.*)$/m);
    if(m){process.env.LINGXING_MCP_KEY=m[1].trim().replace(/^['"]|['"]$/g,'');return;}
  }
  throw new Error('LINGXING_MCP_KEY 未配置（可用 --offline 从缓存重建）');
}
async function mcp(){
  ensureEnv();
  let response,id=0;
  const src=fs.readFileSync(BRIDGE,'utf8').split('for await(const line')[0].split('\n').slice(1).join('\n').replace("process.stdout.write(JSON.stringify(v)+'\\n')",'receive(v)');
  const handle=Function('receive',src+';return handle')(v=>response=v);
  async function call(method,params){response=null;await handle({jsonrpc:'2.0',...(!method.startsWith('notifications')?{id:++id}:{}),method,params});if(response?.error)throw Error(response.error.message);return response?.result}
  await call('initialize',{capabilities:{},clientInfo:{name:'ATPROSS-product-performance',version:'1'}});
  await call('notifications/initialized',{});
  async function tool(name,args){const r=JSON.parse((await call('tools/call',{name,arguments:args})).content[0].text);if(!r.success)throw Error(r.msg||'tool failed');return r.data}
  return {action:(toolId,params)=>tool('action',{toolId,params})};
}
const FIELDS=null;
async function fetchRange(action,period,dim,label){
  const common={sids:'4320',currency_code:'CNY',length:500,offset:0,date_view_type:'day',date_view_order_type:2,sort_field:'volume',sort_type:'desc',turn_on_summary:1,summary_field:dim,summary_field_level1:dim,start_date:period.start,end_date:period.end};
  let all=[],offset=0,total=0;
  for(;;){
    const r=await action('query_product_performance_asin_lists',{...common,offset});
    const d=r?.data;
    if(!d||!Array.isArray(d.list))throw Error('产品表现响应异常 '+label+' offset='+offset);
    total=d.total||0;all.push(...d.list);
    if(all.length>=total||!d.list.length)break;
    offset+=500;
    if(offset>50000)throw Error('分页异常 '+label);
  }
  if(total && all.length!==total)throw Error(label+' 抓取不完整 '+all.length+'/'+total);
  fs.writeFileSync(path.join(HERE,label+'.json'),JSON.stringify({meta:{start:period.start,end:period.end,dim,total,fetched:all.length,requested_at:new Date().toISOString()},list:all}));
  log('抓取',label,dim,period.start,period.end,'=>',all.length,'/',total);
  return all;
}
async function fetchAll(){
  log('开始联网抓取产品表现数据');
  const {action}=await mcp();
  const p=period();
  fs.writeFileSync(path.join(HERE,'periods.json'),JSON.stringify(p,null,2));
  const skuC=await fetchRange(action,p.current,'sku','sku_current');
  const skuP=await fetchRange(action,p.previous,'sku','sku_previous');
  const asinC=await fetchRange(action,p.current,'asin','asin_current');
  const asinP=await fetchRange(action,p.previous,'asin','asin_previous');
  return {periods:p,skuC,skuP,asinC,asinP};
}
function cacheAll(){
  const read=f=>JSON.parse(fs.readFileSync(path.join(HERE,f),'utf8'));
  const periods=period();fs.writeFileSync(path.join(HERE,'periods.json'),JSON.stringify(periods,null,2));
  return {periods,skuC:read('sku_current.json').list,skuP:read('sku_previous.json').list,asinC:read('asin_current.json').list,asinP:read('asin_previous.json').list};
}
const NUM=f=>{const n=Number(f);return Number.isFinite(n)?n:0;};
const F={'volume':['volume'],'amount':['amount'],'orderItems':['order_items'],'adImpressions':['impressions'],'adClicks':['clicks'],'adSpend':['spend'],'adOrders':['ad_order_quantity'],'adSales':['ad_sales_amount']};
const AF={'sessions':['sessions_total'],'natureClicks':['nature_click'],'natureOrders':['nature_order_items'],'pageViews':['page_views']};
function sumBy(rows,spec){const out={};for(const [k,src] of Object.entries(spec)){out[k]=rows.reduce((t,x)=>t+src.reduce((s,f)=>s+NUM(x[f]),0),0)}return out;}
function round(v,n=2){return Math.round(v*10**n)/10**n;}
function buildOne(skuRows,skuAsins,asinAgg,dates){
  const per={};for(const k of [...Object.keys(F),...Object.keys(AF)])per[k]=0;
  // SKU read metrics
  const sku=sumBy(skuRows,F);Object.assign(per,sku);
  // ASIN traffic allocated across SKUs sharing the same ASIN
  const traffic=sumBy(skuAsins.flatMap(a=>asinAgg[a]||[]),AF);
  Object.assign(per,traffic);
  per.volume=Math.round(per.volume);per.orderItems=Math.round(per.orderItems);per.adImpressions=Math.round(per.adImpressions);per.adClicks=Math.round(per.adClicks);per.adOrders=Math.round(per.adOrders);per.sessions=Math.round(per.sessions);per.natureClicks=Math.round(per.natureClicks);per.natureOrders=Math.round(per.natureOrders);per.pageViews=Math.round(per.pageViews);
  per.amount=round(per.amount);per.adSpend=round(per.adSpend);per.adSales=round(per.adSales);
  return per;
}
function allocateBySku(rows,kind){
  // rows are ASIN dimension; map to SKUs that list the same ASIN, split evenly
  return rows;
}
function buildDataset(cache){
  const {periods,skuC,skuP,asinC,asinP}=cache;
  // SKU -> set of listed ASINs (from SKU rows, union across both periods)
  const skuAsin=new Map();
  for(const r of [...skuC,...skuP]){
    const sku=r.sku;if(!sku)continue;
    if(!skuAsin.has(sku))skuAsin.set(sku,new Set());
    for(const a of (r.asins||[])){const asin=a&&a.asin;if(asin&&asin!=='-')skuAsin.get(sku).add(asin);}
  }
  // ASIN -> SKUs sharing it
  const asinSku=new Map();
  for(const [sku,set] of skuAsin){for(const a of set){if(!asinSku.has(a))asinSku.set(a,new Set());asinSku.get(a).add(sku)}}
  // group SKU rows per SKU per period
  const groupSku=(rows)=>{const m=new Map();for(const r of rows){if(!r.sku)continue;if(!m.has(r.sku))m.set(r.sku,[]);m.get(r.sku).push(r)}return m};
  const groupAsin=(rows)=>{const m=new Map();for(const r of rows){if(!r.asin||r.asin==='-')continue;if(!m.has(r.asin))m.set(r.asin,[]);m.get(r.asin).push(r)}return m};
  const skuCur=groupSku(skuC),skuPrev=groupSku(skuP),asinCur=groupAsin(asinC),asinPrev=groupAsin(asinP);
  function allocatedAsinRows(agg,asin,periodSet){
    // For a SKU's traffic, sum its ASINs' rows, split by number of SKUs sharing each ASIN
    // so totals don't double count; return fractional rows used by sumBy.
    return (agg.get(asin)||[]).map(r=>({...r,__share:1/Math.max(1,(asinSku.get(asin)||new Set([asin])).size)}));
  }
  function trafficFor(asins,agg){
    const out={sessions:0,natureClicks:0,natureOrders:0,pageViews:0};
    for(const asin of asins){
      const share=1/Math.max(1,(asinSku.get(asin)||new Set([asin])).size);
      for(const r of (agg.get(asin)||[])){
        out.sessions+=NUM(r.sessions_total)*share;
        out.natureClicks+=NUM(r.nature_click)*share;
        out.natureOrders+=NUM(r.nature_order_items)*share;
        out.pageViews+=NUM(r.page_views)*share;
      }
    }
    for(const k of Object.keys(out))out[k]=Math.round(out[k]);
    return out;
  }
  const skus=[];
  for(const sku of new Set([...skuCur.keys(),...skuPrev.keys()])){
    const cr=skuCur.get(sku)||[],pr=skuPrev.get(sku)||[];
    if(!cr.length&&!pr.length)continue;
    const asins=Array.from(skuAsin.get(sku)||[]);
    const c={...sumBy(cr,F),...trafficFor(asins,asinCur)};
    const p={...sumBy(pr,F),...trafficFor(asins,asinPrev)};
    for(const m of [c,p]){for(const k of ['volume','orderItems','adImpressions','adClicks','adOrders','sessions','natureClicks','natureOrders','pageViews'])m[k]=Math.round(m[k]||0);for(const k of ['amount','adSpend','adSales'])m[k]=round(m[k]||0);}
    const row0=cr[0]||pr[0]||{};
    const pl=(row0.price_list||[]).find(x=>x.local_sku===sku)||(row0.price_list||[])[0]||{};
    // daily trend: use current+previous complete weeks; chart shows last 7 days (current week) ending before update day
    const skuDays=new Map();
    for(const r of [...cr,...pr]){const d=r.rdate;if(!d)continue;if(!skuDays.has(d))skuDays.set(d,[]);skuDays.get(d).push(r)}
    const asinDays=new Map();
    for(const r of [...(asinC||[]),...(asinP||[])]){if(!asins.includes(r.asin))continue;const d=r.rdate;if(!d)continue;if(!asinDays.has(d))asinDays.set(d,[]);asinDays.get(d).push(r)}
    const daily=[];
    for(const d of [...new Set([...skuDays.keys(),...asinDays.keys()])].sort()){
      const daySku=sumBy(skuDays.get(d)||[],F);let sess=0,nc=0,no=0,pv=0;
      for(const r of (asinDays.get(d)||[])){const share=1/Math.max(1,(asinSku.get(r.asin)||new Set([r.asin])).size);sess+=NUM(r.sessions_total)*share;nc+=NUM(r.nature_click)*share;no+=NUM(r.nature_order_items)*share;pv+=NUM(r.page_views)*share;}
      daily.push({date:d,volume:Math.round(daySku.volume),amount:round(daySku.amount),sessions:Math.round(sess),natureClicks:Math.round(nc),adImpressions:Math.round(daySku.adImpressions),adClicks:Math.round(daySku.adClicks),adSpend:round(daySku.adSpend),adOrders:Math.round(daySku.adOrders),adSales:round(daySku.adSales),natureOrders:Math.round(no),pageViews:Math.round(pv)});
    }
    skus.push({sku,asins,name:row0.item_name||'',image:pl.small_image_url||row0.small_image_url||'',cur:c,prev:p,daily});
  }
  skus.sort((a,b)=>(b.cur.volume-b.prev.volume)-(a.cur.volume-a.prev.volume)||b.cur.amount-a.cur.amount);
  const dataset={meta:{generated_at:new Date().toISOString(),source:'领星ERP 产品表现（ASIN/SKU 维度）',currency:'CNY',current:periods.current,previous:periods.previous,trend:periods.trend,sku_count:skus.length,note:'多SKU共用同一ASIN时，流量指标按共用SKU数均分；广告与销售指标取SKU维度。趋势图使用最近7天（不含更新当日）。'},skus};
  return dataset;
}
function replaceBlock(text,startMarker,endMarker,value){
  const a=text.indexOf(startMarker),b=text.indexOf(endMarker,a);
  if(a<0||b<0)throw Error('找不到 PRODUCT_PERF 数据标记');
  const before=text.slice(0,a+startMarker.length);
  const after=text.slice(b);
  return before+'\nconst PRODUCT_PERF = '+JSON.stringify(value).replace(/</g,'\\u003c')+';\n'+after;
}
function embed(dataset){
  let html=fs.readFileSync(HTML,'utf8');
  html=replaceBlock(html,'/* PP_DATA_START */','/* PP_DATA_END */',dataset);
  fs.writeFileSync(HTML+'.pp.tmp',html,'utf8');fs.renameSync(HTML+'.pp.tmp',HTML);
  // janus script node
  const j=JSON.parse(fs.readFileSync(JANUS,'utf8'));
  let node=null;for(const v of Object.values(j)){if(v&&typeof v.content==='string'&&v.content.includes('/* PP_DATA_START */')){node=v;break}}
  if(!node)throw Error('janus.data.json 未找到 PP_DATA_START 节点');
  node.content=replaceBlock(node.content,'/* PP_DATA_START */','/* PP_DATA_END */',dataset);
  fs.writeFileSync(JANUS,JSON.stringify(j,{separators:[',',':']}),'utf8');
  // zip flat
  const files=fs.readdirSync(ROOT).filter(f=>fs.statSync(path.join(ROOT,f)).isFile());
  const zipPath=ZIP;
  // use python zip builder via child_process to avoid adding deps
  execFileSync(process.env.ATPROSS_PY||'C:\\Users\\Administrator\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe',['-c','import zipfile,sys; from pathlib import Path; root=Path(sys.argv[1]); z=Path(sys.argv[2]);\nwith zipfile.ZipFile(z,"w",8) as out:\n    [out.write(f,f.name) for f in root.iterdir() if f.is_file()]',ROOT,ZIP],{stdio:'ignore'});
  log('嵌入完成：HTML / janus / zip');
}
async function main(){
  let dataset;
  if(OFFLINE){
    log('离线重建产品表现数据');
    dataset=buildDataset(cacheAll());
  }else{
    const fresh=await fetchAll();
    dataset=buildDataset({periods:fresh.periods,skuC:fresh.skuC,skuP:fresh.skuP,asinC:fresh.asinC,asinP:fresh.asinP,skuT:fresh.skuT,asinT:fresh.asinT});
  }
  fs.writeFileSync(path.join(HERE,'product_performance.json'),JSON.stringify(dataset,null,2),'utf8');
  embed(dataset);
  const t=dataset.skus.find(s=>s.sku==='AT-PB26-03P');
  log('完成：SKU',dataset.meta.sku_count,'周',dataset.meta.current.label,'vs',dataset.meta.previous.label,t?JSON.stringify({volume:[t.prev.volume,t.cur.volume],amount:[t.prev.amount,t.cur.amount],sessions:[t.prev.sessions,t.cur.sessions],acos:round(t.cur.adSpend/(t.cur.adSales||1)*100)}):'');
}
main().catch(e=>{log('失败:',e.stack||e.message);process.exitCode=1});
