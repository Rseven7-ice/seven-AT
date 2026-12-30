const fs=require('fs');
const old=JSON.parse(fs.readFileSync('_tmp_storage_old.json','utf8'));
const src='C:\\Users\\Administrator\\AppData\\Roaming\\ziniaobrowserdatas\\ziniao browser\\ATPROSS大号\\库存分账-12.30.csv';
const s=fs.readFileSync('index.html','utf8');
const p=s.indexOf('window.STORAGE_UTIL_DATA={');const line=s.slice(p,s.indexOf('\n',p));const data=JSON.parse(line.slice(line.indexOf('{'),line.lastIndexOf('}')+1));
const lp=s.indexOf('var PB_SOURCE = '), ll=s.slice(lp,s.indexOf('\n',lp));const pb=JSON.parse(ll.slice(ll.indexOf('['),ll.lastIndexOf(']')+1));
const modelOf={};for(const r of pb)modelOf[r.sku]=r.model;
function parseLine(l){const o=[];let c='',q=false;for(let i=0;i<l.length;i++){const x=l[i];if(q){if(x==='"'){if(l[i+1]==='"'){c+='"';i++}else q=false}else c+=x}else if(x==='"')q=true;else if(x===','){o.push(c);c=''}else c+=x}o.push(c);return o}
const ls=fs.readFileSync(src,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).filter(Boolean);const h=parseLine(ls[0]);const rows=ls.slice(1).map(l=>Object.fromEntries(parseLine(l).map((v,i)=>[h[i],v]))).filter(r=>r.Location==='CA');
function iso(d){const [m,dd,y]=d.split('/');return `${y}-${m.padStart(2,'0')}-${dd.padStart(2,'0')}`}
function normMSKU(m){return m.replace(/-CA\d*$/,'').replace(/-CA-FBA$/,'');}
function styleFor(m){let sku=normMSKU(m).replace(/^ATPB26-/,'AT-PB26-');const mm=modelOf[sku];if(!mm)throw new Error('no model '+m);if(mm.includes("10'6''"))return 'AT-320';if(mm.startsWith("11'6''"))return 'AT-350';if(mm.startsWith("12'"))return 'AT-366';throw new Error('bad model '+mm);}
const vol=data.volumes;
const byDate={};for(const r of rows){const d=iso(r.Date);const st=styleFor(r.MSKU);const x=(byDate[d]??={});x.units=x.units||{};x.units[st]=(x.units[st]||0)+Number(r['Ending Warehouse Balance']||0);x.ship=x.ship||{};x.ship[st]=(x.ship[st]||0)+Math.abs(Number(r['Customer Shipments']||0));}
const dates=Object.keys(byDate).sort();console.log('dates',dates[0],dates.at(-1),dates.length);
const last=dates.at(-1);const windowDates=dates.filter(d=>d>='2026-09-30'&&d<='2026-12-28');console.log('window',windowDates.length,windowDates[0],windowDates.at(-1));
// old has 91 days 09-22..12-21 but new window should 09-29..12-28 length 91? check
console.log('alt window',dates.filter(d=>d>='2026-09-29'&&d<='2026-12-28').length, dates.filter(d=>d>='2026-09-29'&&d<='2026-12-28')[0]);
