/* ATPROSS GitHub 自动同步
 * 将当前主看板的交付文件同步到 github-package，有变化时 commit + push。
 * 使用环境变量 ATPROSS_GIT 可覆盖 git.exe 路径。
 */
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const RO_DIR = fileURLToPath(new URL('.', import.meta.url));
const WORKSPACE = path.dirname(RO_DIR);
const MAIN_DIR = path.join(WORKSPACE, '加拿大看板_20261216');
const PKG_DIR = path.join(WORKSPACE, 'github-package');
const LOG = path.join(RO_DIR, 'github-sync.log');
const STATUS = path.join(RO_DIR, 'github-sync.json');
const GIT = process.env.ATPROSS_GIT || 'C:\\Users\\Administrator\\AppData\\Local\\GitHubDesktop\\app-4.0.1\\resources\\app\\git\\cmd\\git.exe';

const FILES = [
  ['加拿大看板_20261216/ATPROSS运营看板.html', 'index.html'],
  ['加拿大看板_20261216/janus.data.json', 'janus.data.json'],
  ['加拿大看板_20261216/dashboard_data.json', 'dashboard_data.json'],
  ['加拿大看板_20261216/daily_sales.json', 'daily_sales.json'],
  ['加拿大看板_20261216/profit_prices.json', 'profit_prices.json'],
  ['加拿大看板_20261216/ship_alerts.json', 'ship_alerts.json'],
  ['加拿大看板_20261216/v2-enhancements.js', 'v2-enhancements.js'],
  ['加拿大看板_20261216/cartwatch.js', 'cartwatch.js'],
  ['加拿大看板_20261216/cart_watch_data.js', 'cart_watch_data.js'],
  ['加拿大看板_20261216/cart_watch_snapshots.json', 'cart_watch_snapshots.json'],
  ['加拿大看板_20261216/cart_watch_alerts.json', 'cart_watch_alerts.json'],
  ['加拿大看板_20261216/cart_watch_watchlist.json', 'cart_watch_watchlist.json'],
  ['加拿大看板_20261216/cart-watch-worker.mjs', 'cart-watch-worker.mjs'],
  ['readonly-share/index.html', 'readonly-share/index.html'],
  ['readonly-share/ATPROSS运营看板-只读分享版.html', 'readonly-share/ATPROSS运营看板-只读分享版.html'],
  ['readonly-share/build-readonly.py', 'readonly-share/build-readonly.py'],
  ['readonly-share/update-readonly.mjs', 'readonly-share/update-readonly.mjs'],
  ['readonly-share/lan-server.mjs', 'readonly-share/lan-server.mjs'],
  ['readonly-share/sync-github.mjs', 'readonly-share/sync-github.mjs'],
  ['product-performance/update-product-performance.mjs', 'product-performance/update-product-performance.mjs'],
];

function log(...a) {
  const line = '[' + new Date().toISOString() + '] ' + a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ');
  try { fs.appendFileSync(LOG, line + '\n', 'utf8'); } catch {}
  console.log(line);
}
function run(args, opts = {}) {
  const r = spawnSync(GIT, args, {cwd: opts.cwd || PKG_DIR, encoding: 'utf8', timeout: opts.timeout || 120000});
  if (r.stdout) log('git ' + args.join(' '), '=>', String(r.stdout).trim().slice(0, 600));
  if (r.stderr) log('git ' + args.join(' ') + ' stderr', String(r.stderr).trim().slice(0, 600));
  if (r.error) throw r.error;
  return r;
}
function copyFiles() {
  if (!fs.existsSync(PKG_DIR)) {
    fs.mkdirSync(PKG_DIR, {recursive: true});
  }
  let changed = 0;
  for (const [srcRel, dstRel] of FILES) {
    const src = path.join(WORKSPACE, srcRel);
    if (!fs.existsSync(src)) { log('跳过缺失文件', srcRel); continue; }
    const dst = path.join(PKG_DIR, dstRel);
    fs.mkdirSync(path.dirname(dst), {recursive: true});
    const same = fs.existsSync(dst) && fs.statSync(src).size === fs.statSync(dst).size && fs.readFileSync(src).equals(fs.readFileSync(dst));
    if (!same) {
      fs.copyFileSync(src, dst);
      changed++;
      log('已同步', dstRel, fs.statSync(dst).size);
    }
  }
  return changed;
}
function main() {
  const result = {ok: false, changed: 0, at: new Date().toISOString(), repo: 'https://github.com/Rseven7-ice/seven-AT.git'};
  try {
    if (!fs.existsSync(GIT)) throw new Error('未找到 git.exe：稍后请在 GitHub Desktop 配置 Git 路径');
    result.changed = copyFiles();
    if (!fs.existsSync(path.join(PKG_DIR, '.git'))) throw new Error('github-package 尚未初始化 Git 仓库');
    const st = run(['status', '--porcelain']);
    const dirty = String(st.stdout || '').trim().length > 0;
    if (!dirty) {
      // 工作区干净不代表远程已收到：上次 push 可能失败，本地仍有领先 origin/main 的提交。
      let ahead = 0;
      try { const cnt = run(['rev-list', '--count', 'origin/main..main']); ahead = parseInt(String(cnt.stdout || '0').trim(), 10) || 0; } catch {}
      if (ahead > 0) {
        log('本地有 ' + ahead + ' 个提交尚未推送到远端，重试 push');
        const push = run(['push', 'origin', 'main']);
        if (push.status !== 0) throw new Error('git push 失败，退出码 ' + push.status);
        result.ok = true;
        result.note = '已补推 ' + ahead + ' 个待推送提交';
        log('GitHub 同步完成：已补推待推送提交');
      } else {
        result.ok = true;
        result.note = '无文件变化，无需提交';
        log('GitHub 同步完成：无变化');
      }
    } else {
      const d = new Date();
      const stamp = d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
      const add = run(['add', '-A']);
      if (add.status !== 0) throw new Error('git add 失败，退出码 ' + add.status);
      const commit = run(['commit', '-m', 'Auto sync dashboard ' + stamp]);
      if (commit.status !== 0) throw new Error('git commit 失败，退出码 ' + commit.status);
      const push = run(['push', 'origin', 'main']);
      if (push.status !== 0) throw new Error('git push 失败，退出码 ' + push.status);
      result.ok = true;
      result.note = '已提交并推送';
      log('GitHub 同步完成：已提交并推送');
    }
  } catch (e) {
    result.error = e.message;
    log('GitHub 同步失败', e.message);
  }
  try { fs.writeFileSync(STATUS, JSON.stringify(result, null, 2), 'utf8'); } catch {}
  process.exitCode = result.ok ? 0 : 1;
}
main();
