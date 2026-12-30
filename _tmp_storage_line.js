const fs = require('fs');
const s = fs.readFileSync('index.html', 'utf8');
function lineJson(marker) {
  const p = s.indexOf(marker);
  const line = s.slice(p, s.indexOf('\n', p));
  const a = line.indexOf('{'), b = line.lastIndexOf('}');
  return JSON.parse(line.slice(a, b + 1));
}
const age = lineJson('const STOCK_AGE =');
const fallback = lineJson('const FBA_AGE_FALLBACK=');
console.log('age', age.rows.length, 'fallback', fallback.rows.length);
console.log(fallback.rows.map(r=>r.sku+'\t'+r.style).join('\n'));
