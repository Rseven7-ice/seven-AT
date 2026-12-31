#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PRICE_FIELDS = ['display', 'deal', 'prime', 'strikethrough'];
const SOURCE = 'amazon_ca_live';
const POSTAL_CODE = 'J0K1S0';
const CDP_PORT = Number(process.env.CARTWATCH_CDP_PORT || 9444);
const CHROME = process.env.CARTWATCH_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PROFILE_DIR = process.env.CARTWATCH_PROFILE || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'SevenAT', 'cartwatch-chrome-profile');
const argv = process.argv.slice(2);
const hasFlag = (name) => argv.includes(name);
const option = (name, fallback) => {
  const i = argv.findIndex((x) => x === name || x.startsWith(name + '='));
  if (i < 0) return fallback;
  if (argv[i].includes('=')) return argv[i].slice(argv[i].indexOf('=') + 1);
  return argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function nowLocalIso(date = new Date()) {
  const p = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).formatToParts(date).reduce((o, x) => ((o[x.type] = x.value), o), {});
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}+08:00`;
}
function cleanPriceMap(raw = {}) {
  const out = {};
  for (const key of PRICE_FIELDS) {
    const rv = raw && raw[key];
    const value = rv && typeof rv === 'object' ? (rv.price ?? rv.value ?? '') : rv;
    const n = Number(String(value ?? '').replace(/[^0-9.]/g, ''));
    out[key] = Number.isFinite(n) && n > 0 ? n.toFixed(2) : '';
  }
  return out;
}
function validPrice(v) { const n = Number(v); return v !== '' && v != null && Number.isFinite(n) && n > 0; }
function allBlank(p = {}) { return !PRICE_FIELDS.some((k) => validPrice(p[k])); }
function mainPrice(p = {}) { return [p.display, p.deal, p.prime].find(validPrice) || ''; }
function normalizePostal(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function recordKey(asin, checkedAt) { return `${asin}|${checkedAt}`; }
function alertKey(asin, type, fromAt, toAt) { return `${asin}:${type}:${fromAt}:${toAt}`; }

function httpJson(url, method = 'GET', timeout = 5000) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => { try { resolve(JSON.parse(body)); } catch { reject(new Error(`CDP HTTP ${res.statusCode}: ${body.slice(0, 200)}`)); } });
    });
    req.setTimeout(timeout, () => req.destroy(new Error('CDP 请求超时')));
    req.on('error', reject);
    req.end();
  });
}
async function cdpReady() {
  try { const v = await httpJson(`http://127.0.0.1:${CDP_PORT}/json/version`, 'GET', 1200); return !!v.webSocketDebuggerUrl; }
  catch { return false; }
}
async function ensureChrome() {
  if (await cdpReady()) return;
  await fs.mkdir(PROFILE_DIR, { recursive: true });
  const child = execFile(CHROME, [
    `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${PROFILE_DIR}`,
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-sync', '--metrics-recording-only',
    '--lang=en-CA', '--window-size=1440,1200', 'about:blank'
  ], { detached: true, windowsHide: true }, () => {});
  child.unref();
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    if (await cdpReady()) return;
  }
  throw new Error(`Chrome CDP 未在端口 ${CDP_PORT} 就绪`);
}
async function openTab(url) {
  const target = await httpJson(`http://127.0.0.1:${CDP_PORT}/json/new?${encodeURIComponent(url)}`, 'PUT');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error('CDP WebSocket 连接失败')), { once: true });
  });
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    let msg; try { msg = JSON.parse(event.data); } catch { return; }
    if (!msg.id || !pending.has(msg.id)) return;
    const [resolve, reject] = pending.get(msg.id); pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message || JSON.stringify(msg.error))) : resolve(msg.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const next = ++id; pending.set(next, [resolve, reject]);
    try { ws.send(JSON.stringify({ id: next, method, params })); } catch (e) { pending.delete(next); reject(e); }
  });
  const evaluate = async (expression) => {
    const out = await send('Runtime.evaluate', { expression, returnByValue: true, userGesture: true });
    if (out.exceptionDetails) throw new Error(out.exceptionDetails.text || '页面脚本执行失败');
    return out.result?.value;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  const close = async () => {
    try { ws.close(); } catch { /* ignore */ }
    try { await httpJson(`http://127.0.0.1:${CDP_PORT}/json/close/${target.id}`, 'GET', 2000); } catch { /* ignore */ }
  };
  return { target, evaluate, close };
}

const PAGE_STATE_JS = `(() => {
  const txt = (el) => (el?.innerText || el?.textContent || '').replace(/\\s+/g, ' ').trim();
  const visible = (el) => !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none');
  const bodyNorm = (document.body?.innerText || '').replace(/\\s+/g, ' ');
  const postalMatch = bodyNorm.match(/Deliver to[\\s\\S]{0,80}?([A-Z][0-9][A-Z]\\s*[0-9][A-Z][0-9])/i);
  const priceNode = document.querySelector('#corePriceDisplay_desktop_feature_div') || document.querySelector('#corePrice_feature_div') || document.querySelector('#price_inside_buybox');
  const priceText = txt(priceNode);
  const priceMatch = priceText.match(/(?:CA\\$|\\$)\\s*([0-9][0-9,]*\\.[0-9]{2})/);
  const buybox = document.querySelector('#tabular-buybox') || document.querySelector('#buybox');
  const buyboxText = txt(buybox);
  const seller = txt(document.querySelector('#sellerProfileTriggerId')) || ((buyboxText.match(/Sold by\\s+(.+?)(?:\\s+(?:Ships from|Add to cart|Buy Now|$))/i) || [,''])[1] || '').trim();
  const add = document.querySelector('#add-to-cart-button'); const buy = document.querySelector('#buy-now-button');
  const addOk = !!add && visible(add) && !add.disabled; const buyOk = !!buy && visible(buy) && !buy.disabled;
  const availability = txt(document.querySelector('#availability'));
  const outOfStock = !!document.querySelector('#outOfStock') || /currently unavailable|out of stock|unavailable/i.test(buyboxText + ' ' + availability);
  const dealMarker = /limited time deal|deal price|prime exclusive deal/i.test(priceText) || !!priceNode?.querySelector('.dealBadge');
  const primeNode = document.querySelector('#primePrice_feature_div .a-price .a-offscreen, #primePrice_feature_div .a-price-whole');
  const primeMatch = txt(primeNode).match(/(?:CA\\$|\\$)?\\s*([0-9][0-9,]*\\.[0-9]{2})/);
  const strikeNode = priceNode?.querySelector('.a-text-strike .a-offscreen, .a-text-strike');
  const strikeMatch = txt(strikeNode).match(/(?:CA\\$|\\$)\\s*([0-9][0-9,]*\\.[0-9]{2})/);
  return {
    postal: postalMatch ? postalMatch[1] : '', price: priceMatch ? priceMatch[1].replace(/,/g, '') : '',
    deal: dealMarker && priceMatch ? priceMatch[1].replace(/,/g, '') : '', prime: primeMatch ? primeMatch[1].replace(/,/g, '') : '',
    strikethrough: strikeMatch ? strikeMatch[1].replace(/,/g, '') : '', seller: seller,
    inStock: /in stock/i.test(buyboxText + ' ' + availability + ' ' + txt(add)),
    buyboxAvailable: !!(priceMatch && (addOk || buyOk)), outOfStock,
    captcha: /captcha|robot check|enter the characters|verify you are human|type the characters/i.test(bodyNorm),
    hasLocationModal: !!document.querySelector('#GLUXZipUpdateInput_0'),
    ready: !!(priceNode && buybox) || outOfStock
  };
})()`;

async function waitForPage(tab, timeoutMs = 45000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try { const state = await tab.evaluate(PAGE_STATE_JS); if (state && (state.ready || state.captcha)) return state; }
    catch { /* navigation in progress */ }
    await sleep(600);
  }
  return await tab.evaluate(PAGE_STATE_JS);
}
async function setPostal(tab) {
  const opened = await tab.evaluate(`(() => { const el = document.querySelector('#nav-global-location-popover-link'); if (!el) return false; el.click(); return true; })()`);
  if (!opened) throw new Error('找不到 Amazon 配送地址入口');
  for (let i = 0; i < 25; i++) { if (await tab.evaluate(`!!document.querySelector('#GLUXZipUpdateInput_0')`)) break; await sleep(300); }
  const entered = await tab.evaluate(`(() => {
    const a = document.querySelector('#GLUXZipUpdateInput_0'); const b = document.querySelector('#GLUXZipUpdateInput_1');
    if (!a || !b) return false;
    for (const [el, value] of [[a, ${JSON.stringify(POSTAL_CODE.slice(0, 3))}], [b, ${JSON.stringify(POSTAL_CODE.slice(3))}]]) {
      el.focus(); el.value = value;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
      el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: value.slice(-1) }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return true;
  })()`);
  if (!entered) throw new Error('找不到 Amazon 邮编输入框');
  await sleep(350);
  const clicked = await tab.evaluate(`(() => { const b = document.querySelector('[data-action="GLUXPostalUpdateAction"]') || document.querySelector('#GLUXZipUpdate'); if (!b) return false; b.click(); return true; })()`);
  if (!clicked) throw new Error('找不到 Amazon 应用邮编按钮');
  for (let i = 0; i < 40; i++) {
    await sleep(350);
    const state = await tab.evaluate(PAGE_STATE_JS);
    if (normalizePostal(state.postal) === POSTAL_CODE && !state.hasLocationModal) return true;
  }
  return false;
}

async function collectAsin(item, checkedAt) {
  const asin = item.asin;
  const base = { asin, sku: item.sku || '', checked_at: checkedAt, source: SOURCE, postal_code: POSTAL_CODE };
  const pending = (error, extra = {}) => ({ ...base, priceDistribution: cleanPriceMap({}), buybox_seller: '', buybox_available: false, in_stock: false, captcha: false, error, status: 'pending', ...extra });
  let tab;
  try {
    tab = await openTab(`https://www.amazon.ca/dp/${encodeURIComponent(asin)}?th=1&psc=1`);
    let state = await waitForPage(tab);
    if (state.captcha) return pending('Amazon 返回验证码，待人工确认', { captcha: true });
    if (normalizePostal(state.postal) !== POSTAL_CODE) {
      const ok = await setPostal(tab);
      if (!ok) return pending(`邮编未能确认为 ${POSTAL_CODE}`);
      state = await waitForPage(tab);
    }
    if (state.captcha) return pending('Amazon 返回验证码，待人工确认', { captcha: true });
    if (normalizePostal(state.postal) !== POSTAL_CODE) return pending(`页面邮编不是 ${POSTAL_CODE}`);
    if (!state.ready) return pending('Amazon 页面未出现主价或 Buy Box 节点');
    if (!state.seller && !state.outOfStock) return pending('页面未解析到 Buy Box 卖家');
    return {
      ...base,
      priceDistribution: cleanPriceMap({ display: state.price, deal: state.deal, prime: state.prime, strikethrough: state.strikethrough }),
      buybox_seller: String(state.seller || '').trim(), buybox_available: !!state.buyboxAvailable,
      in_stock: !!state.inStock, captcha: false, error: '', status: 'ok'
    };
  } catch (e) {
    return pending(e.message || '抓取失败');
  } finally {
    if (tab) await tab.close();
  }
}

function successfulRows(records, asin) {
  return (records || []).filter((r) => r.asin === asin && r.source === SOURCE && r.status === 'ok' && normalizePostal(r.postal_code) === POSTAL_CODE && !r.captcha && !r.error)
    .sort((a, b) => String(a.checked_at).localeCompare(String(b.checked_at)));
}
function inferAlerts(snapshots, alerts, checkedAt, targetAsins = []) {
  const next = (alerts.alerts || []).slice();
  const activeMap = new Map(next.filter((a) => a.status === 'active' && a.source === SOURCE).map((a) => [`${a.asin}:${a.type}`, a]));
  const created = [];
  for (const asin of new Set(targetAsins)) {
    const rows = successfulRows(snapshots, asin);
    if (rows.length < 2) continue;
    const prev = rows[rows.length - 2], cur = rows[rows.length - 1];
    const pp = cleanPriceMap(prev.priceDistribution), cp = cleanPriceMap(cur.priceDistribution);
    let type = ''; let reason = '';
    if (String(cur.buybox_seller || '').toUpperCase() !== 'ATPROSS') { type = 'out'; reason = `Buy Box 卖家为 ${cur.buybox_seller || '未知'}，不是 ATPROSS`; }
    else if (!cur.buybox_available) { type = 'out'; reason = 'Buy Box 不可购买'; }
    else if (!cur.in_stock) { type = 'out'; reason = '页面无货或不可购买'; }
    else if (allBlank(cp)) { type = 'out'; reason = '有效主价消失，疑似掉购物车'; }
    else if (mainPrice(cp) && mainPrice(pp) && Number(mainPrice(cp)) !== Number(mainPrice(pp))) { type = 'price'; reason = '主展示价相对上一次成功样本变化'; }
    else if (PRICE_FIELDS.some((k) => cp[k] !== pp[k])) { type = 'promo'; reason = '促销 / Prime / 划线价形态变化'; }
    const active = activeMap.get(`${asin}:out`) || activeMap.get(`${asin}:price`) || activeMap.get(`${asin}:promo`);
    if (!type && active) { active.status = 'resolved'; active.resolved_at = checkedAt; active.resolved_reason = 'Amazon.ca 前台恢复正常'; activeMap.delete(`${asin}:${active.type}`); continue; }
    if (!type) continue;
    if (active && active.type === type) { active.last_seen_at = checkedAt; continue; }
    if (active) { active.status = 'resolved'; active.resolved_at = checkedAt; active.resolved_reason = '风险类型变化，已由新事件替代'; activeMap.delete(`${asin}:${active.type}`); }
    const key = alertKey(asin, type, prev.checked_at, cur.checked_at);
    if (next.some((a) => a.event_key === key)) continue;
    const title = { out: '疑似掉购物车', price: '价格变化', promo: '促销变化' }[type] || type;
    const a = { event_key: key, asin, type, status: 'active', title, reason, from_date: prev.checked_at, to_date: cur.checked_at, from_checked_at: prev.checked_at, to_checked_at: cur.checked_at, started_at: checkedAt, last_seen_at: checkedAt, created_at: checkedAt, source: SOURCE, postal_code: POSTAL_CODE };
    next.push(a); activeMap.set(`${asin}:${type}`, a); created.push(a);
  }
  return { alerts: next, created };
}

function selfTest() {
  const base = (asin, checkedAt, p, extra = {}) => ({ asin, checked_at: checkedAt, source: SOURCE, postal_code: POSTAL_CODE, status: 'ok', priceDistribution: cleanPriceMap(p), buybox_seller: 'ATPROSS', buybox_available: true, in_stock: true, captcha: false, error: '', ...extra });
  const run = (rows) => inferAlerts(rows, { alerts: [] }, '2026-12-31T18:00:00+08:00', ['A']);
  const tests = [
    ['第一条 Amazon 成功记录不告警', () => run([base('A', '2026-12-31T09:00:00+08:00', { display: '10' })]).created.length === 0],
    ['卖家变他人触发告警', () => { const o = run([base('A', '2026-12-31T09:00:00+08:00', { display: '10' }), base('A', '2026-12-31T12:00:00+08:00', { display: '10' }, { buybox_seller: 'Other' })]); return o.created.length === 1 && o.created[0].type === 'out'; }],
    ['有效主价消失触发告警', () => run([base('A', '2026-12-31T09:00:00+08:00', { display: '10' }), base('A', '2026-12-31T12:00:00+08:00', {})]).created[0]?.type === 'out'],
    ['无货或不可购买触发告警', () => run([base('A', '2026-12-31T09:00:00+08:00', { display: '10' }), base('A', '2026-12-31T12:00:00+08:00', { display: '10' }, { in_stock: false })]).created[0]?.type === 'out'],
    ['主价变化触发 price', () => run([base('A', '2026-12-31T09:00:00+08:00', { display: '10' }), base('A', '2026-12-31T12:00:00+08:00', { display: '11' })]).created[0]?.type === 'price'],
    ['促销形态变化触发 promo', () => run([base('A', '2026-12-31T09:00:00+08:00', { display: '10', deal: '10' }), base('A', '2026-12-31T12:00:00+08:00', { display: '10' })]).created[0]?.type === 'promo'],
    ['恢复正常后关闭旧 Amazon 告警', () => { const old = { event_key: 'A:out:x:y', asin: 'A', type: 'out', status: 'active', source: SOURCE, created_at: '2026-12-31T12:00:00+08:00' }; const rows = [base('A', '2026-12-31T09:00:00+08:00', { display: '10' }), base('A', '2026-12-31T12:00:00+08:00', { display: '10' }, { buybox_seller: 'Other' }), base('A', '2026-12-31T15:00:00+08:00', { display: '10' })]; return inferAlerts(rows, { alerts: [old] }, '2026-12-31T15:00:00+08:00', ['A']).alerts[0].status === 'resolved'; }],
    ['CAPTCHA 只待确认不告警', () => successfulRows([base('A', '2026-12-31T09:00:00+08:00', { display: '10' }), base('A', '2026-12-31T12:00:00+08:00', {}, { status: 'pending', captcha: true, error: '验证码' })], 'A').length === 1],
    ['邮编错误只待确认不告警', () => successfulRows([base('A', '2026-12-31T09:00:00+08:00', { display: '10' }), base('A', '2026-12-31T12:00:00+08:00', { display: '10' }, { postal_code: 'M5V3L9' })], 'A').length === 1],
    ['失败记录不成为上一成功样本', () => successfulRows([base('A', '2026-12-31T09:00:00+08:00', { display: '10' }), base('A', '2026-12-31T12:00:00+08:00', {}, { status: 'pending', error: 'timeout' }), base('A', '2026-12-31T15:00:00+08:00', { display: '10' })], 'A').at(-1).checked_at === '2026-12-31T15:00:00+08:00'],
    ['忽略旧西柚记录', () => successfulRows([{ asin: 'A', checked_at: '2026-12-31T09:00:00+08:00', source: 'xiyou_live', status: 'ok', priceDistribution: cleanPriceMap({ display: '10' }) }], 'A').length === 0],
    ['同一天多个检查时间不覆盖', () => { const rows = [base('A', '2026-12-31T09:00:00+08:00', { display: '10' }), base('A', '2026-12-31T12:00:00+08:00', { display: '10' })]; return new Set(rows.map((r) => recordKey(r.asin, r.checked_at))).size === 2; }]
  ];
  for (const [name, fn] of tests) if (!fn()) throw new Error(`自测失败：${name}`);
  console.log(`自测通过：${tests.length}/${tests.length} 项`);
}
async function readJson(file, fallback) { try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; } }
async function writeJson(file, value) { await fs.writeFile(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8'); }
async function writeDashboardData(dir, data) {
  await fs.writeFile(path.join(dir, 'cart_watch_data.js'), `// Generated by cart-watch-worker.mjs at ${nowLocalIso()}\nwindow.CART_WATCH_DATA = ${JSON.stringify(data, null, 2)};\n`, 'utf8');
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
  snapshots.records ||= []; snapshots.meta ||= {}; alerts.alerts ||= [];
  if (hasFlag('--render-only') || hasFlag('--dry-run')) {
    snapshots.meta.source = SOURCE;
    snapshots.meta.postal_code = POSTAL_CODE;
    snapshots.meta.note = '西柚历史记录与旧提醒仅作追溯保留，不参与 Amazon.ca 前台连续比较或当前状态判断。当前数据源为 Amazon.ca 前台，固定配送邮编 J0K1S0。';
    await writeDashboardData(dir, { generated_at: nowLocalIso(), watchlist, snapshots, alerts });
    console.log('已仅渲染 cart_watch_data.js（未抓取 Amazon）');
    return;
  }
  await ensureChrome();
  const checkedAt = nowLocalIso();
  const runId = crypto.randomUUID();
  const concurrency = Math.max(1, Math.min(4, Number(option('--concurrency', '1')) || 1));
  const onlyAsin = String(option('--asin', '') || '').trim();
  const items = (watchlist.items || []).filter((item) => !onlyAsin || item.asin === onlyAsin);
  if (!items.length) throw new Error(`监控清单中没有 ASIN${onlyAsin ? `：${onlyAsin}` : ''}`);
  const results = await mapLimit(items, concurrency, async (item) => await collectAsin(item, checkedAt));
  const failures = results.filter((r) => r.status !== 'ok').map((r) => ({ asin: r.asin, sku: r.sku, error: r.error || '待确认' }));
  for (const record of results) {
    const key = recordKey(record.asin, record.checked_at);
    if (!snapshots.records.some((r) => recordKey(r.asin, r.checked_at) === key)) snapshots.records.push({ ...record, run_id: runId });
  }
  const targetAsins = [...new Set(results.map((r) => r.asin))];
  const inferred = inferAlerts(snapshots.records, alerts, checkedAt, targetAsins);
  alerts.alerts = inferred.alerts;
  if (targetAsins.length) alerts.meta.updated_at = checkedAt;
  const check = { run_id: runId, checked_at: checkedAt, source: SOURCE, postal_code: POSTAL_CODE, status: failures.length === 0 ? 'ok' : failures.length === results.length ? 'failed' : 'partial', success_count: results.length - failures.length, failure_count: failures.length, failures, duration_ms: Math.max(0, Date.now() - new Date(checkedAt).getTime()) };
  snapshots.meta.source = SOURCE; snapshots.meta.postal_code = POSTAL_CODE;
  snapshots.meta.note = '西柚历史记录与旧提醒仅作追溯保留，不参与 Amazon.ca 前台连续比较或当前状态判断。当前数据源为 Amazon.ca 前台，固定配送邮编 J0K1S0。';
  snapshots.meta.checks = [...(snapshots.meta.checks || []).slice(-49), check]; snapshots.meta.updated_at = checkedAt;
  if (!snapshots.meta.created_at) snapshots.meta.created_at = checkedAt;
  await writeJson(snapshotsPath, snapshots);
  await writeJson(alertsPath, alerts);
  await writeDashboardData(dir, { generated_at: checkedAt, last_check: check, watchlist, snapshots, alerts });
  console.log(JSON.stringify({ status: check.status, checked_at: checkedAt, run_id: runId, success: check.success_count, failed: check.failure_count, added: results.length, new_alerts: inferred.created.length }, null, 2));
  // CDP 的 WebSocket 句柄可能让 Node 事件循环保持活跃；输出完成并写入文件后显式退出。
  const exitCode = check.status === 'ok' ? 0 : check.status === 'partial' ? 2 : 1;
  setTimeout(() => process.exit(exitCode), 100);
}
main().catch((e) => { console.error(`cart-watch-worker 失败：${e.message}`); process.exit(1); });
