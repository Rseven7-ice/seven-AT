const fs = require('fs');

const sourcePath = 'C:\\Users\\Administrator\\AppData\\Roaming\\ziniaobrowserdatas\\ziniao browser\\ATPROSS大号\\库存分账-12.30.csv';
const html = fs.readFileSync('index.html', 'utf8');
const old = JSON.parse(fs.readFileSync('_tmp_storage_old.json', 'utf8'));

function parseLine(line) {
  const out = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      out.push(cell);
      cell = '';
    } else {
      cell += ch;
    }
  }
  out.push(cell);
  return out;
}

const pbStart = html.indexOf('var PB_SOURCE = ');
const pbLine = html.slice(pbStart, html.indexOf('\n', pbStart));
const pbSource = JSON.parse(pbLine.slice(pbLine.indexOf('['), pbLine.lastIndexOf(']') + 1));
const modelBySku = Object.fromEntries(pbSource.map(row => [row.sku, row.model]));

function styleForMsku(msku) {
  const sku = msku
    .replace(/-CA\d*$/, '')
    .replace(/-CA-FBA$/, '')
    .replace(/^ATPB26-/, 'AT-PB26-');
  const model = modelBySku[sku];
  if (!model) throw new Error(`Missing model for ${msku} -> ${sku}`);
  if (model.includes("10'6''")) return 'AT-320';
  if (model.startsWith("11'6''")) return 'AT-350';
  if (model.startsWith("12'")) return 'AT-366';
  throw new Error(`Unknown model for ${msku}: ${model}`);
}

function isoDate(raw) {
  const [month, day, year] = raw.split('/');
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

const lines = fs.readFileSync(sourcePath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
const headers = parseLine(lines[0]);
const rows = lines.slice(1)
  .map(line => Object.fromEntries(parseLine(line).map((value, i) => [headers[i], value])))
  .filter(row => row.Location === 'CA');

const byDate = {};
const sumByStyle = { 'AT-320': { units: 0, shipped: 0 }, 'AT-350': { units: 0, shipped: 0 }, 'AT-366': { units: 0, shipped: 0 } };
for (const row of rows) {
  const date = isoDate(row.Date);
  const style = styleForMsku(row.MSKU);
  const day = (byDate[date] ??= { units: {}, shipped: {} });
  day.units[style] = (day.units[style] || 0) + Number(row['Ending Warehouse Balance'] || 0);
  day.shipped[style] = (day.shipped[style] || 0) + Math.abs(Number(row['Customer Shipments'] || 0));
  sumByStyle[style].units += Number(row['Ending Warehouse Balance'] || 0);
  sumByStyle[style].shipped += Math.abs(Number(row['Customer Shipments'] || 0));
}

const dates = Object.keys(byDate).sort();
const volumes = old.volumes;
const styles = ['AT-320', 'AT-350', 'AT-366'];

function utilization(style, start, end) {
  const selected = dates.filter(date => date >= start && date <= end);
  const stockVolume = selected.reduce((sum, date) => sum + byDate[date].units[style] * volumes[style], 0);
  const shipVolume = selected.reduce((sum, date) => sum + byDate[date].shipped[style] * volumes[style], 0);
  return { selected, stockVolume, shipVolume, weeks: 7 * stockVolume / shipVolume };
}

function utilizationCheck(style, start, end) {
  const selected = dates.filter(date => date >= start && date <= end);
  const firstStock = byDate[selected[0]].units[style];
  const sumStock = selected.reduce((sum, date) => sum + byDate[date].units[style], 0);
  const sumShip = selected.reduce((sum, date) => sum + byDate[date].shipped[style], 0);
  const avgVolume = (sumStock / selected.length) * volumes[style];
  const shipVolume = sumShip * volumes[style];
  return { firstStock, sumStock, sumShip, avgVolume, shipVolume, weeks: avgVolume / (shipVolume / 13) };
}

console.log('Source', { rows: rows.length, dates: dates.length, first: dates[0], last: dates.at(-1) });
console.log('Old current check', styles.map(style => ({
  style,
  old: old.current.find(row => row.style === style).weeks,
  recomputed: utilizationCheck(style, '2026-09-22', '2026-12-21').weeks,
})));
console.log('First trend check', styles.map(style => {
  const key = style.replace('-', '');
  return {
    style,
    old: old.trend[0][key],
    sinceStart: utilization(style, dates[0], old.trend[0].date).weeks,
  };
}));

console.log('First trend candidates', styles.map(style => {
  const key = style.replace('-', '');
  const point = byDate['2026-09-28'].units[style];
  const pre = dates.filter(date => date >= '2026-09-01' && date <= '2026-09-28');
  const shipDays = pre.reduce((sum, date) => sum + byDate[date].shipped[style], 0);
  const ship13Weeks = utilizationCheck(style, '2026-09-22', '2026-12-21').sumShip / 13;
  return { style, old: old.trend[0][key], point, preDays: pre.length, shipDays, ship13Weeks, pointOverPreWeekly: point / (shipDays / (pre.length / 7)), pointOverCurrentWeekly: point / ship13Weeks };
}));
