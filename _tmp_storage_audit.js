const fs=require('fs');
const old=JSON.parse(fs.readFileSync('_tmp_storage_old.json','utf8'));
const src='C:\\Users\\Administrator\\AppData\\Roaming\\ziniaobrowserdatas\\ziniao browser\\ATPROSS大号\\库存分账-12.30.csv';
function parseLine(l){const o=[];let c='',q=false;for(let i=0;i<l.length;i++){const x=l[i];if(q){if(x==='"'){if(l[i+1]==='"'){c+='"';i++}else q=false}else c+=x}else if(x==='"')q=true;else if(x===','){o.push(c);c=''}else c+=x}o.push(c);return o}
const ls=fs.readFileSync(src,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).filter(Boolean);const h=parseLine(ls[0]);const rows=ls.slice(1).map(l=>Object.fromEntries(parseLine(l).map((v,i)=>[h[i],v]))).filter(r=>r.Location==='CA');
function iso(d){const [m,dd,y]=d.split('/');return `${y}-${m.padStart(2,'0')}-${dd.padStart(2,'0')}`}
function norm(m){return m.replace(/-CA\d*$/,'').replace(/-CA-FBA$/,'').replace(/^AT-PB/,'AT-PB')}
const s=fs.readFileSync('index.html','utf8');const p=s.indexOf('var PB_SOURCE = '), ll=s.slice(p,s.indexOf('\n',p));const pb=JSON.parse(ll.slice(ll.indexOf('['),ll.lastIndexOf(']')+1));
const modelOf={};for(const r of pb)modelOf[r.sku]=r.model;
function style(m){let sku=norm(m).replace(/^AT-PB26-/,'AT-PB26-').replace(/^ATPB26-/,'AT-PB26-');const mm=modelOf[sku];if(!mm)return null;if(mm.includes("10'6''"))return 'AT-320';if(mm.startsWith("11'6''"))return 'AT-350';if(mm.startsWith("12'"))return 'AT-366';return null;}
const unknown=new Set();const by={};for(const r of rows){const st=style(r.MSKU);if(!st)unknown.add(r.MSKU);(by[iso(r.Date)]??={})[st]=(by[iso(r.Date)]?.[st]||0)+Number(r['Ending Warehouse Balance']||0);}
console.log('unknown',unknown.size,[...unknown]);
const vol={'AT-320':0.0836,'AT-350':0.1024,'AT-366':0.1019};
let bad=[];for(const d of old.dailyHistory){const x=by[d.date]||{};const v=(x['AT-320']||0)*vol['AT-320']+(x['AT-350']||0)*vol['AT-350']+(x['AT-366']||0)*vol['AT-366'];if(Math.abs(v-d.stockVolume)>0.0001)bad.push([d.date,Number(v.toFixed(4)),d.stockVolume, x]);}
console.log('bad',bad.length);console.log(bad.slice(0,3));console.log('20260922',by['2026-09-22']);
