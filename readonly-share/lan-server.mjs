/* ATPROSS 只读局域网分享服务
 * - 仅监听 172.16.30.30（本机以太网内网 IP）
 * - 只处理 GET / HEAD；不提供任何写入/同步接口
 * - 只读提供只读分享版 HTML 与只读数据快照
 * - 不暴露飞书授权、不暴露 /ca-storage，不写磁盘
 * 启动: node readonly-share/lan-server.mjs
 */
import http from 'node:http';
import {readFile, stat} from 'node:fs/promises';
import {join, extname, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';

// 发货预警实时读取：仅在本机宿主可用时启用；分享包在他人电脑上缺失依赖时
// 该接口返回 503，页面自动回退到内嵌快照，不影响其它模块。
const SHIP_ALERT_MODULE = 'file:///D:/deepseek%20AI%E5%B7%A5%E4%BD%9C%E5%8F%B0/%E9%A3%9E%E4%B9%A6%E7%9C%8B%E6%9D%BF/ca-storage/ship-alerts.mjs';
let shipReader = null;
async function readShipAlertsLive() {
  if (!shipReader) shipReader = (await import(SHIP_ALERT_MODULE)).readShipAlerts;
  return shipReader();
}

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const DASH = fileURLToPath(new URL('../加拿大看板_20261216/', import.meta.url));
const HOST = process.env.ATPROSS_RO_HOST || '172.16.30.30';
const PORT = Number(process.env.ATPROSS_RO_PORT || 43870);
const TYPES = {'.html':'text/html; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};

function send(res, status, body, type='text/plain; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    'Pragma': 'no-cache',
    'Expires': '0',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Security-Policy': "default-src 'self' data: https:; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'self'"
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  try {
    const method = (req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      return send(res, 405, JSON.stringify({error:'read-only server: only GET/HEAD are allowed'}), TYPES['.json']);
    }
    const url = new URL(req.url, `http://${HOST}:${PORT}`);
    const path = decodeURIComponent(url.pathname);
    if (path === '/' || path === '/index.html') {
      const html = await readFile(join(ROOT, 'index.html'));
      return send(res, 200, method === 'HEAD' ? '' : html, TYPES['.html']);
    }
    if (path === '/api/status') {
      return send(res, 200, JSON.stringify({readOnly:true, snapshot:true, writes:false, time:new Date().toISOString()}), TYPES['.json']);
    }
    // only read-only data snapshots; never expose anything under /ca-storage or auth files
    if (path === '/ship-alerts.json') {
      try {
        return send(res, 200, method === 'HEAD' ? '' : JSON.stringify(await readShipAlertsLive()),
          TYPES['.json']);
      } catch {
        return send(res, 503, JSON.stringify({error:'ship alerts unavailable'}),
          TYPES['.json']);
      }
    }
    if (path === '/dashboard_data.json' || path === '/daily_sales.json' || path === '/profit_prices.json') {
      const file = join(DASH, path.slice(1));
      const body = await readFile(file);
      return send(res, 200, method === 'HEAD' ? '' : body, TYPES['.json']);
    }
    // small static assets that may be referenced by the page (if any)
    if (path.startsWith('/readonly-share/')) {
      const rel = normalize(path.slice('/readonly-share/'.length));
      if (rel.includes('..')) return send(res, 400, 'bad path');
      const file = join(ROOT, rel);
      const st = await stat(file);
      if (!st.isFile()) return send(res, 404, 'not found');
      const body = await readFile(file);
      return send(res, 200, method === 'HEAD' ? '' : body, TYPES[extname(file)] || 'application/octet-stream');
    }
    return send(res, 404, 'not found');
  } catch (e) {
    return send(res, 500, 'server error');
  }
});
server.listen(PORT, HOST, () => {
  console.log(`ATPROSS 只读分享服务已启动: http://${HOST}:${PORT}/`);
  console.log(`只读分享版HTML: http://${HOST}:${PORT}/ (GET only; no write endpoints)`);
});
server.on('error', (e) => { console.error('server error', e.code || e.message); process.exitCode = 1; });
