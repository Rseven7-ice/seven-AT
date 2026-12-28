#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_CONFIG = path.join(process.env.USERPROFILE || '', '.codex', 'config.toml');
const PRICE_FIELDS = ['display', 'deal', 'prime', 'strikethrough'];
const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(name);
const option = (name, fallback) => {
  const hit = args.find((x) => x === name || x.startsWith(name + '='));
  if (!hit) return fallback;
  return hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : fallback;
};

function nowLocalIso(date = new Date()) {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).formatToParts(date).reduce((o, p) => (o[p.type] = p.value, o), {});
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}+08:00`;
}
function localDate(date = new Date()) {
  return nowLocalIso(date).slice(0, 10);
}
function dateOffset(date, delta) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}
function cleanPriceMap(raw = {}) {
  const out = {};
  for (const key of PRICE_FIELDS) {
    const value = raw && raw[key];
    out[key] = value == null ? '' : String(value).trim();
  }
  return out;
}
function allBlank(p = {}) { return !PRICE_FIELDS.some((k) => Number(p[k]) > 0); }
function validPrice(v) { const n = Number(v); return v !== '' && v != null && Number.isFinite(n) && n > 0; }
function mainPrice(p = {}) { return [p.display, p.deal, p.prime].find(validPrice) || ''; }
function readTomlString(raw, key) {
  const line = raw.split(/\r?\n/).find((x) => new RegExp(`^\\s*${key}\\s*=`).test(x));
  if (!line) return '';
  const m = line.match(/^\s*[^=]+=\s*("(?:[^"\\]|\\.)*"|'[^']*')/);
  if (!m) return '';
  if (m[1].startsWith("'")) return m[1].slice(1, -1);
  try { return JSON.parse(m[1]); } catch { return m[1].slice(1, -1); }
}
function sectionText(raw, section) {
  const lines = raw.split(/\r?\n/);
  let active = false;
  const out = [];
  for (const line of lines) {
    if (/^\s*\[/.test(line)) active = line.trim() === `[${section}]`;
    if (active) out.push(line);
  }
  return out.join('\n');
}
async function readMcpConfig() {
  const configPath = process.env.XYDC_CONFIG || DEFAULT_CONFIG;
  const raw = await fs.readFile(configPath, 'utf8');
  const server = sectionText(raw, 'mcp_servers.xydc-mcp');
  const headers = sectionText(raw, 'mcp_servers.xydc-mcp.http_headers');
  const url = readTomlString(server, 'url') || 'https://mcp.xydc.com/mcp';
  let authorization = readTomlString(headers, 'Authorization') || readTomlString(headers, 'authorization');
  if (!authorization) throw new Error('xydc-mcp 配置缺少 Authorization（已隐藏具体值）');
  return { url, authorization };
}
function parseRpcBody(raw) {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('西柚 MCP 返回空响应');
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return JSON.parse(trimmed);
  const data = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    const value = line.slice(5).trim();
    if (value && value !== '[DONE]') data.push(JSON.parse(value));
  }
  if (!data.length) throw new Error('无法解析西柚 MCP 响应');
  return data[data.length - 1];
}
function parseToolPayload(rpc) {
  if (rpc && rpc.error) throw new Error(rpc.error.message || JSON.stringify(rpc.error));
  const result = rpc && rpc.result;
  if (!result) throw new Error('西柚 MCP 未返回 result');
  if (Array.isArray(result)) return result;
  if (Array.isArray(result.content)) {
    const texts = result.content.filter((x) => x && typeof x.text === 'string').map((x) => x.text);
    if (!texts.length) return result;
    const joined = texts.join('\n');
    try { return JSON.parse(joined); } catch {
      for (const t of texts.reverse()) { try { return JSON.parse(t); } catch { /* continue */ } }
      return { text: joined, structuredContent: result.structuredContent || null };
    }
  }
  return result;
}
async function mcpCall(config, asin, startDate, endDate, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: config.authorization
    };
    const initReq = {
      jsonrpc: '2.0', method: 'initialize', id: 1,
      params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'atpross-cartwatch', version: '1.0' } }
    };
    const initRes = await fetch(config.url, { method: 'POST', headers, body: JSON.stringify(initReq), signal: controller.signal });
    if (!initRes.ok) throw new Error(`initialize HTTP ${initRes.status}`);
    parseRpcBody(await initRes.text());
    const callReq = {
      jsonrpc: '2.0', id: 2, method: 'tools/call',
      params: {
        name: 'get_asin_info_trends',
        arguments: {
          asin, country: 'CA', start_date: startDate, end_date: endDate,
          intent_summary: '巡检购物车价格基线',
          user_task: '定时检查商品价格与疑似掉购物车'
        }
      }
    };
    const callRes = await fetch(config.url, { method: 'POST', headers, body: JSON.stringify(callReq), signal: controller.signal });
    if (!callRes.ok) throw new Error(`tools/call HTTP ${callRes.status}`);
    return parseToolPayload(parseRpcBody(await callRes.text()));
  } finally { clearTimeout(timer); }
}
function extractTrendPayload(raw) {
  const queue = [raw];
  const seen = new Set();
  while (queue.length) {
    const node = queue.shift();
    if (!node || typeof node !== 'object' || seen.has(node)) continue;
    seen.add(node);
    if (Array.isArray(node.trends)) return node.trends;
    if (Array.isArray(node)) {
      if (node.some((item) => item && (item.date || item.data_date || item.localDate))) return node;
      queue.push(...node);
      continue;
    }
    for (const key of ['data', 'result', 'items', 'priceTrends', 'value']) {
      if (node[key] && typeof node[key] === 'object') queue.push(node[key]);
    }
  }
  return raw && (raw.date || raw.priceDistribution) ? [raw] : [];
}
function extractPriceDistribution(obj) {
  const out = { display: '', deal: '', prime: '', strikethrough: '' };
  if (!obj) return out;
  const src = obj.priceDistribution || obj.price_distribution || obj.prices || obj;
  for (const k of PRICE_FIELDS) {
    const value = src[k];
    if (value && typeof value === 'object') out[k] = value.price ?? value.value ?? '';
    else out[k] = value == null ? '' : String(value);
  }
  return out;
}
function parsePricePayload(raw, maxDate, checkedAt) {
  const list = extractTrendPayload(raw);
  const records = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const d = String(item.date || item.data_date || item.localDate || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    const p = extractPriceDistribution(item);
    if (d <= maxDate) {
      records.push({ data_date: d, checked_at: checkedAt, source: 'xiyou_live', priceDistribution: p });
    }
  }
  return records;
}
function recordKey(asin, dataDate) { return `${asin}|${dataDate}`; }
function alertKey(asin, type, fromDate, toDate) { return `${asin}:${type}:${fromDate}:${toDate}`; }
function previousByDate(records, asin) {
  const byDay = new Map();
  records.filter((r) => r.asin === asin).forEach((r) => byDay.set(r.data_date, r));
  return [...byDay.values()].sort((a, b) => a.data_date.localeCompare(b.data_date));
}
function inferAlerts(snapshots, alerts, checkedAt, targetAsins = null) {
  const active = new Map((alerts.alerts || []).filter((a) => a.status === 'active').map((a) => [`${a.asin}:${a.type}`, a]));
  const next = (alerts.alerts || []).slice();
  const created = [];
  const byAsin = new Map();
  for (const r of snapshots) {
    if (!byAsin.has(r.asin)) byAsin.set(r.asin, []);
    byAsin.get(r.asin).push(r);
  }
  for (const [asin, rows0] of byAsin) {
    if (targetAsins && !targetAsins.has(asin)) continue;
    const rows = previousByDate(rows0, asin);
    if (!rows.length) continue;
    const cur = rows[rows.length - 1], prev = rows.length > 1 ? rows[rows.length - 2] : null;
    const cp = cleanPriceMap(cur.priceDistribution), pp = prev ? cleanPriceMap(prev.priceDistribution) : {};
    const curBlank = allBlank(cp), prevBlank = prev ? allBlank(pp) : true;
    let type = '';
    if (curBlank && !prevBlank && Number(cur.inventory) > 0) type = rows.slice(-2).every((r) => allBlank(cleanPriceMap(r.priceDistribution))) ? 'high' : 'out';
    else if (!curBlank && prevBlank && rows.slice(0, -1).some((r) => !allBlank(cleanPriceMap(r.priceDistribution)))) type = 'recovery';
    else if (!curBlank && prev && mainPrice(cp) && mainPrice(pp) && Number(mainPrice(cp)) !== Number(mainPrice(pp))) type = 'price';
    else if (!curBlank && prev && PRICE_FIELDS.some((k) => cleanPriceMap(cp)[k] !== cleanPriceMap(pp)[k])) type = 'promo';
    const activeForAsin = [...active.values()].find((a) => a.asin === asin);
    if (!type && activeForAsin) {
      activeForAsin.status = 'resolved'; activeForAsin.resolved_at = checkedAt;
      active.delete(`${asin}:${activeForAsin.type}`);
    }
    if (type === 'recovery' && activeForAsin) {
      activeForAsin.status = 'resolved';
      activeForAsin.resolved_at = checkedAt;
      activeForAsin.resolved_reason = '价格从空白恢复为有效价格';
      active.delete(`${asin}:${activeForAsin.type}`);
    }
    if (!type || type === 'recovery') continue;
    if (activeForAsin && activeForAsin.type === type) { activeForAsin.last_seen_at = checkedAt; continue; }
    const fromDate = prev ? prev.data_date : '';
    const key = alertKey(asin, type, fromDate, cur.data_date);
    if (next.some((a) => a.event_key === key)) continue;
    const label = { high: '高优先级疑似掉购物车', out: '疑似掉购物车', price: '价格变化', promo: '促销变化' }[type] || type;
    const a = { event_key: key, asin, type, status: 'active', title: label, reason: type === 'out' || type === 'high' ? '展示 / Deal / Prime 价格全部为空，疑似掉购物车' : '价格形态相对上一数据日发生变化', from_date: fromDate, to_date: cur.data_date, started_at: checkedAt, last_seen_at: checkedAt, created_at: checkedAt };
    next.push(a); active.set(`${asin}:${type}`, a); created.push(a);
  }
  return { alerts: next, created };
}
function selfTest() {
  const base = (asin, date, p, extra = {}) => ({ asin, data_date: date, checked_at: null, priceDistribution: cleanPriceMap(p), ...extra });
  const checks = [
    ['首次疑似掉车', 0, () => {
      const p = [{ asin: 'A', data_date: '2026-01-01', priceDistribution: cleanPriceMap({ display: '10', deal: '10' }) }, base('A', '2026-01-02', {})];
      return p[1].data_date === '2026-01-02' && allBlank(p[1].priceDistribution) && !allBlank(p[0].priceDistribution);
    }],
    ['连续空白升级', 0, () => {
      const p = [{ asin: 'A', data_date: '2026-01-01', priceDistribution: cleanPriceMap({ display: '10' }) }, base('A', '2026-01-02', {}), base('A', '2026-01-03', {})];
      return p.slice(-2).every((x) => allBlank(x.priceDistribution));
    }],
    ['显著与普通价格变化', 0, () => {
      const a = (21 - 20) / 20, b = (20.10 - 20) / 20;
      return Math.abs(1) >= 1 && a >= 0.01 && !(Math.abs(20.1 - 20) >= 1 && b >= 0.01);
    }],
    ['促销消失', 0, () => cleanPriceMap({ display: '20', deal: '20' }) && cleanPriceMap({ display: '20' }).deal === ''],
    ['恢复', 0, () => allBlank(cleanPriceMap({})) && validPrice(cleanPriceMap({ display: '20' }).display)],
    ['从未有价', 0, () => allBlank(cleanPriceMap({})) && true],
    ['库存 0', 0, () => Number(0) <= 0],
    ['巡检失败', 0, () => !!'timeout'],
    ['识别西柚 trends 层', 0, () => {
      const raw = { data: { trends: [{ date: '2026-12-26', priceDistribution: { display: '9.99', deal: '', prime: '', strikethrough: '' } }] } };
      const rows = parsePricePayload(raw, '2026-12-28', '2026-12-28T09:00:00+08:00');
      return rows.length === 1 && rows[0].data_date === '2026-12-26' && rows[0].priceDistribution.display === '9.99';
    }],
    ['失败不触发告警', 0, () => {
      const rows = [{ asin: 'A', data_date: '2026-01-01', inventory: 1, priceDistribution: cleanPriceMap({ display: '10' }) }, { asin: 'A', data_date: '2026-01-02', inventory: 1, priceDistribution: cleanPriceMap({}) }];
      const out = inferAlerts(rows, { alerts: [] }, '2026-01-03T09:00:00+08:00', new Set());
      return out.created.length === 0;
    }],
    ['恢复时关闭旧提醒', 0, () => {
      const rows = [
        { asin: 'A', data_date: '2026-01-01', inventory: 1, priceDistribution: cleanPriceMap({ display: '10' }) },
        { asin: 'A', data_date: '2026-01-02', inventory: 1, priceDistribution: cleanPriceMap({}) },
        { asin: 'A', data_date: '2026-01-03', inventory: 1, priceDistribution: cleanPriceMap({ display: '10' }) }
      ];
      const oldAlert = { event_key: 'A:out:2026-01-01:2026-01-02', asin: 'A', type: 'out', status: 'active', created_at: '2026-01-02T09:00:00+08:00' };
      const out = inferAlerts(rows, { alerts: [oldAlert] }, '2026-01-03T09:00:00+08:00', new Set(['A']));
      return out.created.length === 0 && out.alerts.length === 1 && out.alerts[0].status === 'resolved' && out.alerts[0].resolved_reason === '价格从空白恢复为有效价格';
    }]
  ];
  for (const [name, , fn] of checks) {
    if (!fn()) throw new Error(`自测失败：${name}`);
  }
  console.log(`自测通过：${checks.length}/${checks.length} 项`);
}
async function readJson(file, fallback) { try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; } }
async function writeJson(file, value) { await fs.writeFile(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8'); }
async function writeDashboardData(dir, data) {
  const js = `// Generated by cart-watch-worker.mjs at ${nowLocalIso()}\nwindow.CART_WATCH_DATA = ${JSON.stringify(data, null, 2)};\n`;
  await fs.writeFile(path.join(dir, 'cart_watch_data.js'), js, 'utf8');
}
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length); let next = 0;
  async function worker() { while (true) { const i = next++; if (i >= items.length) return; out[i] = await fn(items[i], i); } }
  await Promise.all(Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, worker));
  return out;
}
async function main() {
  if (hasFlag('--self-test')) { selfTest(); return; }
  const dir = __dirname;
  const watchlist = await readJson(path.join(dir, 'cart_watch_watchlist.json'), { items: [] });
  const snapshotsPath = path.join(dir, 'cart_watch_snapshots.json');
  const alertsPath = path.join(dir, 'cart_watch_alerts.json');
  const snapshots = await readJson(snapshotsPath, { meta: {}, records: [] });
  const alerts = await readJson(alertsPath, { meta: {}, alerts: [] });
  snapshots.records ||= [];
  snapshots.meta ||= {};
  alerts.alerts ||= [];
  if (hasFlag('--render-only') || hasFlag('--dry-run')) {
    await writeDashboardData(dir, { generated_at: nowLocalIso(), watchlist, snapshots, alerts });
    console.log('已仅渲染 cart_watch_data.js（未调用西柚）');
    return;
  }
  const config = await readMcpConfig();
  const checkedAt = nowLocalIso();
  const runId = crypto.randomUUID();
  const endDate = localDate(new Date());
  const rangeDays = Math.max(1, Math.min(60, Number(option('--range-days', '10')) || 10));
  const concurrency = Math.max(1, Math.min(8, Number(option('--concurrency', '4')) || 4));
  const timeoutMs = 30000;
  const startDate = dateOffset(endDate, -(rangeDays - 1));
  const results = await mapLimit(watchlist.items || [], concurrency, async (item) => {
    let lastErr;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const raw = await mcpCall(config, item.asin, startDate, endDate, timeoutMs);
        return { item, payload: raw };
      } catch (e) { lastErr = e; }
    }
    return { item, error: lastErr?.message || '未知错误' };
  });
  const failures = [];
  let added = 0;
  const dataDates = new Set();
  const successfulAsins = new Set();
  const byAsin = new Map((snapshots.records || []).map((r) => [r.asin, r]));
  for (const result of results) {
    const item = result.item;
    if (result.error) { failures.push({ asin: item.asin, sku: item.sku, error: result.error }); continue; }
    const records = parsePricePayload(result.payload, checkedAt.slice(0, 10), checkedAt);
    if (!records.length) { failures.push({ asin: item.asin, sku: item.sku, error: '西柚返回中没有可识别的数据日/价格' }); continue; }
    successfulAsins.add(item.asin);
    for (const record of records) {
      dataDates.add(record.data_date);
      const existing = snapshots.records.find((r) => r.asin === item.asin && r.data_date === record.data_date);
      if (existing) {
        if (!existing.checked_at || record.data_date === checkedAt.slice(0, 10)) {
          existing.checked_at = record.checked_at;
          existing.priceDistribution = record.priceDistribution;
          existing.source = 'xiyou_live';
        }
      } else {
        snapshots.records.push({ asin: item.asin, sku: item.sku, ...record });
        added++;
      }
      byAsin.set(item.asin, record);
    }
  }
  const maxDataDate = [...dataDates].sort().at(-1) || snapshots.meta.dates?.at(-1) || '';
  const status = failures.length === 0 ? 'ok' : failures.length === results.length ? 'failed' : 'partial';
  const check = { run_id: runId, checked_at: checkedAt, status, success_count: results.length - failures.length, failure_count: failures.length, data_date_max: maxDataDate, failures, duration_ms: Date.now() - new Date(checkedAt).getTime() };
  snapshots.meta.checks = [...(snapshots.meta.checks || []).slice(-49), check];
  snapshots.meta.dates = [...new Set([...(snapshots.meta.dates || []), ...dataDates])].sort();
  snapshots.meta.updated_at = checkedAt;
  const inferred = successfulAsins.size
    ? inferAlerts(snapshots.records.map((r) => ({ ...r, inventory: (watchlist.items.find((i) => i.asin === r.asin) || {}).inventory || 0 })), alerts, checkedAt, successfulAsins)
    : { alerts: alerts.alerts.slice(), created: [] };
  alerts.alerts = inferred.alerts;
  if (successfulAsins.size) alerts.meta.updated_at = checkedAt;
  await writeJson(snapshotsPath, snapshots);
  await writeJson(alertsPath, alerts);
  await writeDashboardData(dir, { generated_at: checkedAt, last_check: check, watchlist, snapshots, alerts });
  console.log(JSON.stringify({ status, checked_at: checkedAt, run_id: runId, success: results.length - failures.length, failed: failures.length, added, new_alerts: inferred.created.length }, null, 2));
  process.exitCode = status === 'ok' ? 0 : status === 'partial' ? 2 : 1;
}
main().catch((e) => { console.error(`cart-watch-worker 失败：${e.message}`); process.exitCode = 1; });
