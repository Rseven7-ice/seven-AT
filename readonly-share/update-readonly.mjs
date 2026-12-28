/* ATPROSS 只读分享版自动更新器
 * 1) 从当前主看板重新构建只读分享版 HTML
 * 2) 校验只读防护存在
 * 3) 重启只读局域网服务（仅监听内网、只读 GET）
 * 4) 校验服务可访问且只读
 * 5) 写入 last-update.json 与 update.log
 */
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync, spawn} from 'node:child_process';
import http from 'node:http';
import {fileURLToPath} from 'node:url';

const RO_DIR = fileURLToPath(new URL('.', import.meta.url));
const WORKSPACE = path.dirname(RO_DIR);
const MAIN_DIR = path.join(WORKSPACE, '加拿大看板_20261216');
const MAIN_HTML = path.join(MAIN_DIR, 'ATPROSS运营看板.html');
const RO_INDEX = path.join(RO_DIR, 'index.html');
const RO_HTML = path.join(RO_DIR, 'ATPROSS运营看板-只读分享版.html');
const BUILD_PY = path.join(RO_DIR, 'build-readonly.py');
const SERVER = path.join(RO_DIR, 'lan-server.mjs');
const DAILY_SCRIPT = path.join(WORKSPACE, 'daily-note', 'update-daily.mjs');
const PP_SCRIPT = path.join(WORKSPACE, 'product-performance', 'update-product-performance.mjs');
const FEISHU_SCRIPT = path.join(WORKSPACE, 'weekly-sync', 'sync-feishu.mjs');
const COMP_SCRIPT = path.join(WORKSPACE, 'competitor-sync', 'sync-competitor.mjs');
const STOCK_FETCH = path.join(WORKSPACE, 'stock-sync', 'fetch-stock.mjs');
const STOCK_APPLY = path.join(WORKSPACE, 'stock-sync', 'apply-stock.py');
const PROFIT_SCRIPT = path.join(WORKSPACE, '加拿大看板_20261216', 'profit-price-refresh.mjs');
const FINANCE_SCRIPT = path.join(WORKSPACE, 'finance-sync', 'sync-finance.mjs');
const RISK_SERVER = path.join(WORKSPACE, 'risk-store', 'server.mjs');
const LARK_KEEPALIVE = path.join(WORKSPACE, 'lark-auth', 'keepalive.mjs');
const ADS_SCRIPT = path.join(WORKSPACE, 'stock-sync', 'update-ads.mjs');
const LOCK_FILE = path.join(RO_DIR, 'update.lock');
const ZIP_SCRIPT = path.join(RO_DIR, 'build-zip.py');
const DSH_ENV = process.env.ATPROSS_DSH_ENV || 'C:\\Users\\Administrator\\.dsh\\.env';
const NODE = process.env.ATPROSS_NODE || 'C:\\Users\\Administrator\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\node\\bin\\node.exe';
const PY = process.env.ATPROSS_PY || 'C:\\Users\\Administrator\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe';
const POWERSHELL = process.env.ATPROSS_POWERSHELL || 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const HOST = process.env.ATPROSS_RO_HOST || '172.16.30.30';
const PORT = Number(process.env.ATPROSS_RO_PORT || 43870);
const LOG = path.join(RO_DIR, 'update.log');
const STATUS = path.join(RO_DIR, 'last-update.json');

function nowLocal(){const d=new Date();return d.toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});}
function log(...a){
  const line='['+new Date().toISOString()+'] '+a.map(x=>typeof x==='string'?x:JSON.stringify(x)).join(' ');
  fs.appendFileSync(LOG,line+'\n','utf8');
  console.log(line);
}
function readSnapshot(){
  try{
    const html=fs.readFileSync(MAIN_HTML,'utf8');
    const m=html.match(/"generated_at":"([^"]+)"/);
    return {snapshot:m?m[1]:'', mtime:fs.statSync(MAIN_HTML).mtime.toISOString()};
  }catch(e){return {snapshot:'',mtime:''};}
}
function todayBeijing(){
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}
async function waitForFreshMain(maxMinutes){
  const today=todayBeijing();
  const maxMs=Math.max(0,Number(maxMinutes||0))*60000;
  const started=Date.now();
  let info=readSnapshot();
  while(true){
    const date=info.snapshot?String(info.snapshot).slice(0,10):'';
    if(date===today) return info;
    if(Date.now()-started>=maxMs){
      throw new Error('主看板今日数据尚未生成：期望 '+today+'，当前快照 '+(info.snapshot||'未知')+'；为避免发布旧数据，未重建只读版');
    }
    log('等待主看板今日数据：期望',today,'当前',info.snapshot||'无','，已等待',Math.round((Date.now()-started)/1000)+'秒');
    await sleep(60000);
    info=readSnapshot();
  }
}
function runProductPerformance(){
  if(!fs.existsSync(PP_SCRIPT)){log('未找到产品表现脚本，跳过');return null;}
  log('开始产品表现抓取');
  const r=spawnSync(NODE,[PP_SCRIPT],{cwd:path.dirname(PP_SCRIPT),encoding:'utf8',timeout:420000});
  if(r.stdout) log('产品表现输出:',String(r.stdout).trim().split('\n').slice(-10).join(' | '));
  if(r.stderr) log('产品表现错误:',String(r.stderr).trim().slice(0,800));
  if(r.error) throw r.error;
  if(r.status!==0) throw new Error('update-product-performance.mjs 退出码 '+r.status);
  const jf=path.join(path.dirname(PP_SCRIPT),'product_performance.json');
  if(!fs.existsSync(jf)) throw new Error('产品表现未生成 product_performance.json');
  const ds=JSON.parse(fs.readFileSync(jf,'utf8'));
  if(!ds.skus||!ds.skus.length) throw new Error('产品表现数据为空');
  log('产品表现完成:',ds.meta.current.label,'SKU',ds.meta.sku_count);
  return ds;
}
function ensureRiskStore(){
  // 真正的健康检查：GET /api/risk/ping 返回 200 才算在线；失败才拉起服务（避免误判导致重复启动 EADDRINUSE）
  try{
    const chk=http.get({host:'127.0.0.1',port:43864,path:'/api/risk/ping',timeout:2500},res=>{res.resume();res.on('end',()=>{if(res.statusCode!==200){startRiskStore();}});});
    chk.on('error',()=>startRiskStore());
    chk.on('timeout',()=>{chk.destroy(new Error('timeout'));});
  }catch(e){log('风险记录服务检查异常',e.message)}
}
function startRiskStore(){
  try{
    // 再次确认端口未被占用（可能另一个实例刚好启动），避免 EADDRINUSE 噪音
    const chk=http.get({host:'127.0.0.1',port:43864,path:'/api/risk/ping',timeout:800},res=>{res.resume();});
    chk.on('error',()=>{try{const p=spawn(NODE,[RISK_SERVER],{cwd:path.join(WORKSPACE,'risk-store'),detached:true,stdio:'ignore',windowsHide:true});p.unref();log('危险预警共享记录服务已拉起, PID',p.pid);}catch(e){log('风险记录服务启动失败',e.message)}});
    chk.on('timeout',()=>{chk.destroy();});
  }catch(e){log('风险记录服务启动异常',e.message)}
}
function runFinanceSync(){
  if(!fs.existsSync(FINANCE_SCRIPT)){log('未找到利润细分同步脚本，跳过');return null;}
  log('开始利润细分自动同步（飞书财务数据源）');
  const r=spawnSync(NODE,[FINANCE_SCRIPT],{cwd:WORKSPACE,encoding:'utf8',timeout:180000});
  if(r.stdout) log('利润细分输出:',String(r.stdout).trim().split('\n').slice(-3).join(' | '));
  if(r.stderr) log('利润细分错误:',String(r.stderr).trim().slice(0,600));
  if(r.error||r.status!==0){log('利润细分同步失败，保留旧快照，不阻断发布');return null;}
  try{const st=JSON.parse(fs.readFileSync(path.join(WORKSPACE,'finance-sync','last-sync.json'),'utf8'));return {ok:true,skus:st.skus,spus:st.spus,anomalies:st.anomalies};}catch{return {ok:true};}
}
function runProfitSync(){
  if(!fs.existsSync(PROFIT_SCRIPT)){log('未找到利润自动刷新脚本，跳过');return null;}
  for(let attempt=1;attempt<=2;attempt++){
    log('开始利润情况自动刷新（领星90天成交价 + 最新库存/近7日销量）'+(attempt>1?' · 第2次尝试':''));
    const r=spawnSync(NODE,['--env-file='+DSH_ENV, PROFIT_SCRIPT, '--apply'],{cwd:WORKSPACE,encoding:'utf8',timeout:600000});
    if(r.stdout) log('利润刷新输出:',String(r.stdout).trim().split('\n').slice(-3).join(' | '));
    if(r.stderr) log('利润刷新错误:',String(r.stderr).trim().slice(0,1200));
    if(!r.error&&r.status===0) return {ok:true,attempt};
    log('利润自动刷新失败（第'+attempt+'次），保留原数据', r.error?r.error.message:('exit='+r.status), '| stdout tail:',String(r.stdout||'').trim().split('\n').slice(-2).join(' | ').slice(0,300));
    if(attempt===1){log('30 秒后重试利润刷新…');spawnSync(PY,['-c','import time; time.sleep(30)'],{timeout:40000});}
  }
  log('利润自动刷新两次均失败，保留原数据，不阻断发布');return null;
}
function runBuildZip(){
  try{
    const r=spawnSync(PY,[ZIP_SCRIPT],{cwd:WORKSPACE,encoding:'utf8',timeout:120000});
    if(r.stdout) log('ZIP 重建:',String(r.stdout).trim().slice(-120));
    if(r.stderr) log('ZIP 重建错误:',String(r.stderr).trim().slice(0,300));
    return r.status===0;
  }catch(e){log('ZIP 重建异常:',e.message);return false;}
}
function runAdsSync(){
  if(!fs.existsSync(ADS_SCRIPT)){log('未找到广告自动刷新脚本，跳过');return null;}
  log('开始广告数据自动刷新（领星广告活动报告，近14天）');
  const r=spawnSync(NODE,[ADS_SCRIPT,'--apply','--no-zip'],{cwd:WORKSPACE,encoding:'utf8',timeout:600000});
  if(r.stdout) log('广告刷新输出:',String(r.stdout).trim().split('\n').slice(-3).join(' | '));
  if(r.stderr) log('广告刷新错误:',String(r.stderr).trim().slice(0,800));
  if(r.error||r.status!==0){log('广告自动刷新失败，保留原数据，不阻断发布');return null;}
  try{const st=JSON.parse(fs.readFileSync(path.join(WORKSPACE,'stock-sync','last-ads-sync.json'),'utf8'));return {ok:true,date_max:st.date_max,dailyRows:st.dailyRows};}catch{return {ok:true};}
}
function runStockSync(){
  if(!fs.existsSync(STOCK_FETCH)||!fs.existsSync(STOCK_APPLY)){log('未找到库存自动同步脚本，跳过');return null;}
  log('开始库存动销自动刷新（领星 ERP 只读）');
  let r=spawnSync(NODE,[STOCK_FETCH],{cwd:WORKSPACE,encoding:'utf8',timeout:600000});
  if(r.stdout) log('领星拉取输出:',String(r.stdout).trim().split('\n').slice(-5).join(' | '));
  if(r.stderr) log('领星拉取错误:',String(r.stderr).trim().slice(0,600));
  if(r.error||r.status!==0){log('领星拉取失败，保留原数据，不阻断发布');return null;}
  r=spawnSync(PY,[STOCK_APPLY,'publish'],{cwd:WORKSPACE,encoding:'utf8',timeout:300000});
  if(r.stdout) log('库存合并输出:',String(r.stdout).trim().split('\n').slice(-4).join(' | '));
  if(r.stderr) log('库存合并错误:',String(r.stderr).trim().slice(0,800));
  if(r.error||r.status!==0){log('库存合并失败，保留原数据，不阻断发布');return null;}
  return {ok:true};
}
function runCompetitorSync(){
  if(!fs.existsSync(COMP_SCRIPT)){log('未找到竞品自动导入脚本，跳过');return null;}
  log('开始竞品动作自动导入（卖家精灵 BSR 导出文件）');
  const r=spawnSync(NODE,[COMP_SCRIPT],{cwd:WORKSPACE,encoding:'utf8',timeout:180000});
  if(r.stdout) log('竞品导入输出:',String(r.stdout).trim().split('\n').slice(-5).join(' | '));
  if(r.stderr) log('竞品导入错误:',String(r.stderr).trim().slice(0,600));
  if(r.error){log('竞品导入异常（不阻断发布）:',r.error.message);return null;}
  if(r.status!==0){log('竞品导入失败，退出码',r.status,'（保留上次快照，不阻断发布）');return null;}
  try{const st=JSON.parse(fs.readFileSync(path.join(WORKSPACE,'competitor-sync','last-sync.json'),'utf8'));return st;}catch{return null;}
}
function runLarkKeepalive(){
  if(!fs.existsSync(LARK_KEEPALIVE)){log('未找到飞书授权保活脚本，跳过');return null;}
  const r=spawnSync(NODE,[LARK_KEEPALIVE],{cwd:WORKSPACE,encoding:'utf8',timeout:60000});
  if(r.stdout) log('飞书授权保活:',String(r.stdout).trim().split('\n').slice(-2).join(' | '));
  if(r.stderr) log('飞书授权保活错误:',String(r.stderr).trim().slice(0,400));
  if(r.error||r.status!==0){log('飞书授权保活失败（不阻断发布）');return null;}
  try{const st=JSON.parse(fs.readFileSync(path.join(WORKSPACE,'lark-auth','last-keepalive.json'),'utf8'));return {ok:st.ok,refreshed:st.refreshed,refreshDaysLeft:st.refreshDaysLeft,warning:st.warning||''};}catch{return {ok:true};}
}
function runFeishuSync(){
  if(!fs.existsSync(FEISHU_SCRIPT)){log('未找到飞书同步脚本，跳过');return null;}
  log('开始飞书自动同步（产品表 + 周会分析）');
  const r=spawnSync(NODE,[FEISHU_SCRIPT],{cwd:WORKSPACE,encoding:'utf8',timeout:180000});
  if(r.stdout) log('飞书同步输出:',String(r.stdout).trim().split('\n').slice(-6).join(' | '));
  if(r.stderr) log('飞书同步错误:',String(r.stderr).trim().slice(0,800));
  if(r.error) { log('飞书同步异常（不阻断发布）:',r.error.message); return null; }
  if(r.status!==0){ log('飞书同步失败，退出码',r.status,'（保留上次飞书数据，不阻断发布）'); return null; }
  try{const st=JSON.parse(fs.readFileSync(path.join(WORKSPACE,'weekly-sync','last-sync.json'),'utf8'));log('飞书同步完成:',st.cnTime);return st;}catch{return null;}
}
function runDaily(){
  if(!fs.existsSync(DAILY_SCRIPT)){log('未找到每日抓取脚本，跳过');return;}
  log('开始每日一句/跨境速递抓取');
  const r=spawnSync(NODE,[DAILY_SCRIPT],{cwd:path.dirname(DAILY_SCRIPT),encoding:'utf8',timeout:180000});
  if(r.stdout) log('每日抓取输出:',String(r.stdout).trim().split('\n').slice(-8).join(' | '));
  if(r.stderr) log('每日抓取错误:',String(r.stderr).trim().slice(0,500));
  if(r.error) throw r.error;
  if(r.status!==0) throw new Error('update-daily.mjs 退出码 '+r.status);
  const dataFile=path.join(path.dirname(DAILY_SCRIPT),'daily-brief.json');
  if(!fs.existsSync(dataFile)) throw new Error('每日抓取未生成 daily-brief.json');
  const brief=JSON.parse(fs.readFileSync(dataFile,'utf8'));
  if(!brief.quote||!brief.news) throw new Error('每日抓取数据不完整');
  log('每日抓取完成:',brief.date,brief.quote.text,' | ',brief.news.title);
}
function runBuild(){
  log('开始重建只读分享版');
  const r=spawnSync(PY,[BUILD_PY],{cwd:RO_DIR,encoding:'utf8',timeout:120000});
  if(r.stdout) log('构建输出:',String(r.stdout).trim());
  if(r.stderr) log('构建错误:',String(r.stderr).trim());
  if(r.error) throw r.error;
  if(r.status!==0) throw new Error('build-readonly.py 退出码 '+r.status);
  const html=fs.readFileSync(RO_INDEX,'utf8');
  const checks={
    guard:html.includes('atpross-readonly-guard'),
    readonlyFlag:html.includes('__ATPROSS_READONLY__'),
    banner:html.includes('只读分享版'),
    style:html.includes('atpross-readonly-style'),
    ui:html.includes('atpross-readonly-ui')
  };
  for(const [k,v] of Object.entries(checks)) if(!v) throw new Error('只读版校验失败：缺少 '+k);
  log('只读版校验通过',checks);
  return html.length;
}
function stopServer(){
  const ps="Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*lan-server.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }";
  try{
    const r=spawnSync(POWERSHELL,['-NoProfile','-ExecutionPolicy','Bypass','-Command',ps],{encoding:'utf8',timeout:30000});
    if(r.stderr) log('停止旧服务提示:',String(r.stderr).trim().slice(0,300));
  }catch(e){log('停止旧服务失败:',e.message)}
}
function startServer(){
  const env={...process.env,ATPROSS_RO_HOST:HOST,ATPROSS_RO_PORT:String(PORT)};
  const p=spawn(NODE,[SERVER],{cwd:WORKSPACE,detached:true,stdio:'ignore',env});
  p.unref();
  return p.pid;
}
function sleep(ms){return new Promise(r=>setTimeout(r,ms));}
function httpGet(pathname,timeout=2200){
  return new Promise((resolve,reject)=>{
    const req=http.get({host:HOST,port:PORT,path:pathname,timeout},res=>{
      let body='';res.setEncoding('utf8');res.on('data',c=>body+=c);
      res.on('end',()=>resolve({status:res.statusCode,body}));
    });
    req.on('timeout',()=>req.destroy(new Error('timeout')));
    req.on('error',reject);
  });
}
function httpStatus(method,pathname,timeout=2200){
  return new Promise((resolve,reject)=>{
    const req=http.request({host:HOST,port:PORT,path:pathname,method,timeout,headers:{'Content-Type':'application/json'}},res=>{
      res.resume();res.on('end',()=>resolve(res.statusCode));
    });
    req.on('timeout',()=>req.destroy(new Error('timeout')));
    req.on('error',reject);
    if(method!=='GET'&&method!=='HEAD') req.write('{}');
    req.end();
  });
}
async function verifyService(){
  let lastErr='';
  for(let i=0;i<16;i++){
    try{
      const st=await httpGet('/api/status');
      if(st.status!==200) throw new Error('status HTTP '+st.status);
      const j=JSON.parse(st.body);
      if(j.readOnly!==true||j.writes!==false) throw new Error('status 不是只读服务');
      const root=await httpGet('/');
      if(root.status!==200) throw new Error('首页 HTTP '+root.status);
      if(!root.body.includes('只读分享版')||!root.body.includes('atpross-readonly-guard')) throw new Error('首页缺少只读防护');
      const post=await httpStatus('POST','/');
      const storage=await httpStatus('POST','/ca-storage');
      if(post!==405||storage!==405) throw new Error('写入接口未拒绝 POST（'+post+'/'+storage+'）');
      return {ok:true,status:200,post,storage,api:j};
    }catch(e){lastErr=e.message;await sleep(500);}
  }
  throw new Error('服务校验失败：'+lastErr);
}
function acquireLock(){
  try{
    if(fs.existsSync(LOCK_FILE)){
      const st=fs.statSync(LOCK_FILE);const age=(Date.now()-st.mtimeMs)/1000;
      let pid=null;try{pid=Number(fs.readFileSync(LOCK_FILE,'utf8').trim());}catch{}
      let alive=false;if(pid){try{process.kill(pid,0);alive=true;}catch(e){alive=(e.code==='EPERM');}}
      // 任务最长执行时间 ≤20 分钟；锁超过 45 分钟一定视为陈旧（即使 PID 被复用）
      if(alive&&age<2700){log('已有更新流程在运行（PID '+pid+'，'+Math.round(age)+'s），本次退出避免并发写入');return false;}
      log('发现过期锁文件（PID '+pid+' 不存活或超时），清理后继续');
    }
    fs.writeFileSync(LOCK_FILE,String(process.pid),'utf8');return true;
  }catch(e){log('获取锁异常，继续执行:',e.message);return true;}
}
function releaseLock(){try{if(fs.existsSync(LOCK_FILE)&&fs.readFileSync(LOCK_FILE,'utf8').trim()===String(process.pid))fs.unlinkSync(LOCK_FILE);}catch{}}

async function main(){
  const started=nowLocal();
  if(!acquireLock()){process.exitCode=0;return;}
  let result={ok:false,startedAt:started,url:`http://${HOST}:${PORT}/`};
  try{
    const before=readSnapshot();
    log('主看板当前快照:',before.snapshot,'mtime',before.mtime);
    runDaily();
    result.dailyBrief=JSON.parse(fs.readFileSync(path.join(path.dirname(DAILY_SCRIPT),'daily-brief.json'),'utf8'));
    const ppDs=runProductPerformance();if(ppDs)result.productPerformance={period:ppDs.meta.current.label,skus:ppDs.meta.sku_count};
    const larkKeep=runLarkKeepalive();if(larkKeep)result.larkKeepalive=larkKeep;
    const fsync=runFeishuSync();if(fsync)result.feishuSync={ok:fsync.ok,cnTime:fsync.cnTime};
    const stockSync=runStockSync();if(stockSync)result.stockSync=stockSync;
    const adsSync=runAdsSync();if(adsSync)result.adsSync=adsSync;
    const profitSync=runProfitSync();if(profitSync)result.profitSync=profitSync;
    const financeSync=runFinanceSync();if(financeSync)result.financeSync=financeSync;
    ensureRiskStore();
    const csync=runCompetitorSync();if(csync)result.competitorSync={ok:csync.ok,date:csync.date||null,skipped:!!csync.skipped,file:csync.file||null};
    result.zipBuilt=runBuildZip();
    const fresh=await waitForFreshMain(process.env.ATPROSS_RO_WAIT_MIN || 15);
    result.mainSnapshot=fresh.snapshot;
    log('主看板今日快照就绪:',fresh.snapshot,'mtime',fresh.mtime);
    const size=runBuild();
    const after=readSnapshot();
    result.snapshot=after.snapshot;
    result.readonlyBytes=size;
    log('只读分享版已重建，字符数',size);
    stopServer();
    await sleep(450);
    const pid=startServer();
    result.serverPid=pid;
    log('只读服务启动中，PID',pid);
    const svc=await verifyService();
    result.service=svc;
    try{
      const ghScript=path.join(RO_DIR,'sync-github.mjs');
      if(fs.existsSync(ghScript)){
        log('开始同步 GitHub');
        const gr=spawnSync(NODE,[ghScript],{cwd:WORKSPACE,encoding:'utf8',timeout:180000});
        if(gr.stdout) log('GitHub 同步输出:',String(gr.stdout).trim().split('\n').slice(-6).join(' | '));
        if(gr.stderr) log('GitHub 同步错误:',String(gr.stderr).trim().slice(0,600));
        result.github={ok:gr.status===0,exit:gr.status};
        if(gr.status!==0) log('GitHub 同步未成功，保留本地看板更新');
      }
    }catch(e){result.github={ok:false,error:e.message};log('GitHub 同步异常:',e.message);}
    result.ok=true;
    result.finishedAt=nowLocal();
    log('自动更新完成', {ok:true,snapshot:after.snapshot,pid,service:svc.status,github:result.github});
    fs.writeFileSync(STATUS,JSON.stringify(result,null,2),'utf8');
    releaseLock();
    process.exitCode=0;
  }catch(e){
    result.error=e.message;
    result.finishedAt=nowLocal();
    log('自动更新失败',e.message);
    try{fs.writeFileSync(STATUS,JSON.stringify(result,null,2),'utf8')}catch{}
    releaseLock();
    process.exitCode=1;
  }
}
for(const sig of ['SIGINT','SIGTERM','SIGHUP','SIGBREAK']){try{process.on(sig,()=>{try{log('收到信号 '+sig+'，释放锁并退出');}catch{}releaseLock();process.exit(1);});}catch{}}
process.on('uncaughtException',e=>{try{log('未捕获异常，释放锁并退出：'+String(e&&e.stack||e).slice(0,600));}catch{}releaseLock();process.exit(1);});
process.on('unhandledRejection',e=>{try{log('未处理 Promise 拒绝，释放锁并退出：'+String(e&&e.stack||e).slice(0,600));}catch{}releaseLock();process.exit(1);});
process.on('exit',releaseLock);
main();
