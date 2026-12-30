const fs = require('fs');
const crypto = require('crypto');
const sourcePath = 'C:\\Users\\Administrator\\AppData\\Roaming\\ziniaobrowserdatas\\ziniao browser\\ATPROSS大号\\库存分账-12.30.csv';
const htmlPath = 'index.html';
const patchPath = '_tmp_update_storage_20261230.patch';
const baseHtml = fs.readFileSync('index.html.before-storage-update-20261230', 'utf8');
const html = fs.readFileSync(htmlPath, 'utf8');

function parseLine(line) {
  const out = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { out.push(cell); cell = ''; }
    else cell += ch;
  }
  out.push(cell);
  return out;
}
function lineJson(marker) {
  const start = baseHtml.indexOf(marker);
  if (start < 0) throw new Error('Missing marker: ' + marker);
  const line = baseHtml.slice(start, baseHtml.indexOf('\n', start));
  const a = Math.min(...['{','['].map(ch => line.indexOf(ch)).filter(i => i >= 0)), b = Math.max(line.lastIndexOf('}'), line.lastIndexOf(']'));
  return JSON.parse(line.slice(a, b + 1));
}
function isoDate(raw) {
  const [month, day, year] = raw.split('/');
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}
function normalizeSku(raw) {
  return raw.replace(/-CA\d*$/, '').replace(/-CA-FBA$/, '').replace(/^ATPB26-/, 'AT-PB26-');
}

const pbSource = lineJson('var PB_SOURCE = ');
const stockAge = lineJson('const STOCK_AGE =');
const oldUtil = lineJson('window.STORAGE_UTIL_DATA=');
const modelBySku = Object.fromEntries(pbSource.map(row => [row.sku, row.model]));
function styleFor(rawMsku) {
  const sku = normalizeSku(rawMsku);
  const model = modelBySku[sku];
  if (!model) throw new Error(`Missing model for ${rawMsku} -> ${sku}`);
  if (model.includes("10'6''")) return 'AT-320';
  if (model.startsWith("11'6''")) return 'AT-350';
  if (model.startsWith("12'")) return 'AT-366';
  throw new Error(`Unknown model for ${rawMsku}: ${model}`);
}

const lines = fs.readFileSync(sourcePath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
const headers = parseLine(lines[0]);
const rows = lines.slice(1).map(line => Object.fromEntries(parseLine(line).map((v, i) => [headers[i], v]))).filter(row => row.Location === 'CA');
const byDate = {};
for (const row of rows) {
  const date = isoDate(row.Date);
  const style = styleFor(row.MSKU);
  const day = (byDate[date] ??= { units: {}, ship: {} });
  day.units[style] = (day.units[style] || 0) + Number(row['Ending Warehouse Balance'] || 0);
  day.ship[style] = (day.ship[style] || 0) + Math.abs(Number(row['Customer Shipments'] || 0));
}
const allDates = Object.keys(byDate).sort();
const windowStart = '2026-09-29', windowEnd = '2026-12-28';
const dates = allDates.filter(date => date >= windowStart && date <= windowEnd);
if (dates.length !== 91 || dates[0] !== windowStart || dates.at(-1) !== windowEnd) throw new Error(`Unexpected window: ${dates.length} ${dates[0]} ${dates.at(-1)}`);
const latest = dates.at(-1);
const sellableStock = rows.filter(row => isoDate(row.Date) === latest && row.Disposition === 'SELLABLE')
  .reduce((sum, row) => sum + Number(row['Ending Warehouse Balance'] || 0), 0);

const ageBySku = new Map(stockAge.rows.map(row => [row.sku, row]));
const latestBySku = new Map();
for (const row of rows.filter(row => isoDate(row.Date) === latest)) {
  const sku = normalizeSku(row.MSKU);
  latestBySku.set(sku, (latestBySku.get(sku) || 0) + Number(row['Ending Warehouse Balance'] || 0));
}
const fallbackRows = [];
const skipped = [];
for (const [sku, total] of latestBySku) {
  const age = ageBySku.get(sku);
  if (!age) { skipped.push({ sku, reason: 'not in STOCK_AGE', total }); continue; }
  const q = ['a30','a60','a90','a180','a270','a330','a365','a365p'].map(key => Number(age[key] || 0));
  if (total <= 0 || q.reduce((a, b) => a + b, 0) === 0) { skipped.push({ sku, reason: 'zero stock or age buckets', total, q }); continue; }
  let style;
  try { style = styleFor(sku); } catch (e) {
    const agedMsku = stockAge.rows.find(row => row.sku === sku)?.msku;
    if (!agedMsku) throw e;
    style = styleFor(agedMsku);
  }
  fallbackRows.push({ sku, style, total, q });
}
fallbackRows.sort((a, b) => b.total - a.total || a.sku.localeCompare(b.sku));

const fallback = {
  fetchedAt: '2026-12-28T23:59:59+08:00',
  source: '库存分账 2026-12-30（CA 可售在库，数据截至 2026-12-28）；库龄结构来自领星 FBA 库龄 2026-12-28 15:21:13',
  rows: fallbackRows,
};

const styles = ['AT-320', 'AT-350', 'AT-366'];
const volumes = oldUtil.volumes;
const calc = {};
for (const style of styles) {
  const sumStock = dates.reduce((sum, date) => sum + (byDate[date].units[style] || 0), 0);
  const sumShip = dates.reduce((sum, date) => sum + (byDate[date].ship[style] || 0), 0);
  const stock = byDate[windowEnd].units[style] || 0;
  const avgVolume = sumStock / dates.length * volumes[style];
  const shipVolume = sumShip * volumes[style];
  const weeklyShip = shipVolume / 13;
  const weeks = avgVolume / weeklyShip;
  const stockDays = stock / (weeklyShip / volumes[style]) * 7;
  const weekShipUnits = weeklyShip / volumes[style];
  const cap22 = 22 * weekShipUnits;
  const margin22 = cap22 - stock;
  calc[style] = { sumStock, sumShip, stock, avgVolume, shipVolume, weeklyShip, weeks, stockDays, weekShipUnits, cap22, margin22 };
}
const keyOf = style => style.replace('-', '');
const recentPoints = ['2026-11-30','2026-12-07','2026-12-14','2026-12-21','2026-12-28'];
const historical = oldUtil.trend.filter(point => point.date < '2026-11-30');
const trend = historical.concat(recentPoints.map(date => {
  const point = { date };
  for (const style of styles) {
    const end = dates.indexOf(date) + 1;
    if (end <= 0 || end > dates.length) throw new Error('Trend date outside window: ' + date);
    const selectedDates = dates.slice(0, end);
    const sumStock = selectedDates.reduce((sum, d) => sum + (byDate[d].units[style] || 0), 0);
    const sumShip = selectedDates.reduce((sum, d) => sum + (byDate[d].ship[style] || 0), 0);
    point[keyOf(style)] = (sumStock / selectedDates.length) / (sumShip / 13);
  }
  return point;
}));

const rates = oldUtil.rates;
function rateFor(weeks) {
  let rate = 0;
  for (const band of rates) if (weeks >= band.min) rate = band.rate;
  return rate;
}
const current = styles.map(style => {
  const c = calc[style];
  const rate = rateFor(c.weeks);
  return {
    style, weeks: c.weeks, stock: c.stock, rate, avgVolume: c.avgVolume, days: dates.length,
    shipVolume: c.shipVolume, warn: rate > 0 ? '🔴 需关注' : '🟢 安全', stockDays: c.stockDays,
    weeklyShip: c.weeklyShip, tier: rates.filter(b => c.weeks >= b.min).at(-1).tier,
    surcharge: rate, quality: '数据完整', volume: volumes[style],
  };
});
const reverse = styles.map(style => {
  const c = calc[style];
  return {
    style, cap22: c.cap22, cap26: 26 * c.weekShipUnits, cap30: 30 * c.weekShipUnits,
    cap34: 34 * c.weekShipUnits, cap38: 38 * c.weekShipUnits, volume: volumes[style],
    margin22: c.margin22, weekShip: c.weekShipUnits, stock: c.stock,
    status: `${c.margin22 >= 0 ? '🟢 余量' : '🔴 超出'} ${Math.round(Math.abs(c.margin22))} 件`,
  };
});
const dailyHistory = dates.map(date => {
  const units = byDate[date].units;
  const ship = byDate[date].ship;
  return {
    date,
    stockVolume: styles.reduce((sum, style) => sum + (units[style] || 0) * volumes[style], 0),
    shipVolume: styles.reduce((sum, style) => sum + (ship[style] || 0) * volumes[style], 0),
    stockUnits: styles.reduce((sum, style) => sum + (units[style] || 0), 0),
  };
});
const meta = {
  ...oldUtil.meta,
  evaluationDate: windowEnd,
  windowStart, windowEnd,
  windowDays: 91,
  source: '库存分账 · 亚马逊库存分账 CA 站（库存分账-12.30.csv）',
  fetchedAt: '2026-12-30T00:00:00+08:00',
  sheetUpdated: '2026-12-30',
};
const util = {
  meta, current, trend, rates, volumes, reverse,
  rules: {
    ...oldUtil.rules,
    window: '2026-09-29 ~ 2026-12-28，共 91 天，每日连续数据',
  },
  dailyHistory,
};

function fullLine(marker) {
  const start = baseHtml.indexOf(marker);
  return html.slice(start, html.indexOf('\n', start));
}
const changes = [
  { old: fullLine('const FBA_AGE_FALLBACK='), new: 'const FBA_AGE_FALLBACK=' + JSON.stringify(fallback) + ';' },
  { old: fullLine('window.STORAGE_UTIL_DATA='), new: 'window.STORAGE_UTIL_DATA=' + JSON.stringify(util) + ';' },
  { old: '      return \'<div class="v2-health"><div class="v2h-title">V2 数据日期提示</div>仓储利用率评估日：<b>2026-12-21</b>；飞书抓取日：<b>2026-12-23</b>。评估窗口和抓取时间存在时差，做补货或费用判断前请刷新源表。</div>\';', new: '      return \'<div class="v2-health"><div class="v2h-title">V2 数据日期提示</div>仓储利用率评估日：<b>2026-12-28</b>；数据源抓取/导出日：<b>2026-12-30</b>。评估窗口和抓取时间存在时差，做补货或费用判断前请刷新源表。</div>\';' },
];
const patchChanges = changes.map((c, i) => i === 2 && html.includes(c.new) ? { old: c.old, new: c.new, alreadyApplied: true } : c);

let patch = '*** Begin Patch\n*** Update File: ' + htmlPath + '\n';
for (const change of patchChanges) {
  if (change.alreadyApplied) { console.log('Skipping already-applied static hint.'); continue; }
  const occurrences = html.split(change.old).length - 1;
  const count = html.includes(change.new) ? 1 : 0;
  if (occurrences + count !== 1) throw new Error(`Expected target once, got old=${occurrences}, new=${count}: ${change.old.slice(0, 60)}`);
  if (count === 1) { console.log('Skipping already-updated data block.'); continue; }
  patch += '@@\n-' + change.old + '\n+' + change.new + '\n';
}
patch += '*** End Patch\n';
fs.writeFileSync(patchPath, patch, 'utf8');
console.log(JSON.stringify({
  patchPath,
  csvRowsCA: rows.length,
  dateRange: [allDates[0], allDates.at(-1)],
  windowDays: dates.length,
  latestSellableStock: sellableStock,
  fallbackRows: fallback.rows.length,
  skipped,
  trendLength: trend.length,
  dailyHistoryLength: dailyHistory.length,
  calc,
  current,
  reverse,
  lastDailyHistory: dailyHistory.at(-1),
}, null, 2));
