const fs=require('fs');
const crypto=require('crypto');
const vm=require('vm');
const html=fs.readFileSync('index.html','utf8');
const backup=fs.readFileSync('index.html.before-storage-update-20261230');
function lineJson(marker){
  const p=html.indexOf(marker); if(p<0) throw new Error('missing '+marker);
  const line=html.slice(p,html.indexOf('\n',p));
  const starts=['{','['].map(ch=>line.indexOf(ch)).filter(i=>i>=0);
  const a=Math.min(...starts), b=Math.max(line.lastIndexOf('}'),line.lastIndexOf(']'));
  return JSON.parse(line.slice(a,b+1));
}
const fallback=lineJson('const FBA_AGE_FALLBACK=');
const age=lineJson('const STOCK_AGE =');
const util=lineJson('window.STORAGE_UTIL_DATA=');
const utilLine=html.slice(html.indexOf('window.STORAGE_UTIL_DATA='),html.indexOf('\n',html.indexOf('window.STORAGE_UTIL_DATA=')));
const fallbackLine=html.slice(html.indexOf('const FBA_AGE_FALLBACK='),html.indexOf('\n',html.indexOf('const FBA_AGE_FALLBACK=')));
if(/\bNaN\b/.test(fallbackLine+utilLine)||/\bundefined\b/.test(fallbackLine+utilLine)) throw new Error('NaN/undefined token found in updated data');
if(fallback.rows.length!==20) throw new Error('fallback rows '+fallback.rows.length);
if(fallback.rows.some(r=>r.total<=0||r.q.reduce((a,b)=>a+b,0)<=0)) throw new Error('invalid fallback row');
if(util.trend.length!==14) throw new Error('trend '+util.trend.length);
if(util.dailyHistory.length!==91) throw new Error('dailyHistory '+util.dailyHistory.length);
if(util.dailyHistory.at(-1).stockUnits!==432) throw new Error('last stockUnits');
if(new Set(util.dailyHistory.map(x=>x.date)).size!==91) throw new Error('duplicate dates');
const expected={'AT-320':[12.56573597180808,36.95256166982922,678], 'AT-350':[17.162227602905567,63.62288135593221,234], 'AT-366':[9.87065637065637,32.58783783783784,197]};
for(const row of util.current){const e=expected[row.style];if(Math.abs(row.weeks-e[0])>1e-10||Math.abs(row.stockDays-e[1])>1e-10)throw new Error('current mismatch '+row.style);}
for(const row of util.reverse){const e=expected[row.style];if(!row.status.includes(String(e[2])))throw new Error('reverse mismatch '+row.style);}
const scripts=[];let last=0;
while(true){const open=html.toLowerCase().indexOf('<script',last);if(open<0)break;const tagEnd=html.indexOf('>',open);const close=html.toLowerCase().indexOf('</script>',tagEnd);if(close<0)throw new Error('unclosed script');const tag=html.slice(open,tagEnd+1);const body=html.slice(tagEnd+1,close);if(!/\bsrc\s*=/.test(tag)&&!/type\s*=\s*["']application\/json/.test(tag))scripts.push(body);last=close+9;}
for(let i=0;i<scripts.length;i++) new vm.Script(scripts[i],{filename:`inline-${i}.js`});
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
console.log(JSON.stringify({
  htmlBytes:Buffer.byteLength(html), backupBytes:backup.length,
  nowHash:hash(html), backupHash:hash(backup),
  fallbackRows:fallback.rows.length, ageRows:age.rows.length,
  fallbackFetchedAt:fallback.fetchedAt, fallbackSource:fallback.source,
  meta:util.meta,
  current:util.current.map(r=>({style:r.style,weeks:r.weeks,stockDays:r.stockDays,stock:r.stock,rate:r.rate})),
  reverse:util.reverse.map(r=>({style:r.style,status:r.status})),
  trendLength:util.trend.length, trendFirst:util.trend[0], trendLast:util.trend.at(-1),
  dailyHistoryLength:util.dailyHistory.length, dailyFirst:util.dailyHistory[0], dailyLast:util.dailyHistory.at(-1),
  inlineScriptsCompiled:scripts.length,
  hintPresent:html.includes('仓储利用率评估日：<b>2026-12-28</b>；数据源抓取/导出日：<b>2026-12-30</b>'),
},null,2));
