// local-codex-e2e-test 1798453948
(function (global) {
  'use strict';

  var FIELDS = ['display', 'deal', 'prime', 'strikethrough'];
  var LABELS = {
    high: '高优先级',
    out: '疑似掉购物车',
    price: '价格变化',
    promo: '促销变化',
    recovery: '已恢复',
    normal: '正常',
    pending: '待确认'
  };
  var SYMBOLS = { high: '▲', out: '▲', price: '◆', promo: '◆', recovery: '✓', normal: '●', pending: '?' };
  var FILTERS = [
    ['all', '全部'], ['high', '高优先级'], ['out', '疑似掉购物车'], ['price', '价格变化'],
    ['promo', '促销变化'], ['recovery', '已恢复'], ['normal', '正常'], ['pending', '待确认']
  ];

  function text(v) { return v == null ? '' : String(v); }
  function esc(v) {
    return text(v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function money(v) {
    var n = Number(v);
    return v !== '' && v != null && isFinite(n) ? 'C$' + n.toFixed(2) : '—';
  }
  function num(v) { var n = Number(v); return v !== '' && v != null && isFinite(n) ? n : null; }
  function valid(v) { var n = num(v); return n != null && n > 0; }
  function priceMap(v) {
    var o = {};
    FIELDS.forEach(function (k) { o[k] = v && valid(v[k]) ? Number(v[k]).toFixed(2) : ''; });
    return o;
  }
  function allBlank(p) { return !FIELDS.some(function (k) { return !!p[k]; }); }
  function mainPrice(p) { return p.display || p.deal || p.prime || ''; }
  function diffText(from, to) {
    var a = num(from), b = num(to);
    if (a == null || b == null) return from || to ? money(from || to) : '—';
    return money(from || '') + ' → ' + money(to || '');
  }
  function diffChanged(from, to) {
    if (!from && !to) return false;
    if (!from || !to) return true;
    return Number(from).toFixed(2) !== Number(to).toFixed(2);
  }
  function parseDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? new Date(s + 'T00:00:00Z') : null; }
  function daysBetween(a, b) {
    var da = parseDate(a), db = parseDate(b);
    return da && db ? Math.round((db - da) / 86400000) : null;
  }
  function sortedRecords(records) {
    return (records || []).slice().sort(function (a, b) {
      var d = text(a.data_date).localeCompare(text(b.data_date));
      return d || text(a.checked_at).localeCompare(text(b.checked_at));
    });
  }
  function latestRecord(records, asin) {
    var list = sortedRecords((records || []).filter(function (r) {
      return r.asin === asin && r.priceDistribution && FIELDS.some(function (k) {
        return valid(r.priceDistribution[k]);
      });
    }));
    return list.length ? list[list.length - 1] : null;
  }
  function distinctDates(records) { return Array.from(new Set((records || []).map(function (r) { return r.data_date; }).filter(Boolean))).sort(); }
  function snapshotsFor(records, asin) {
    var byDay = {};
    sortedRecords((records || []).filter(function (r) { return r.asin === asin; })).forEach(function (r) {
      byDay[r.data_date] = r;
    });
    return Object.keys(byDay).sort().map(function (d) { return byDay[d]; });
  }
  function detect(records, asin, inventory, lastError) {
    var rows = snapshotsFor(records, asin);
    var numbered = rows.map(function (r, i) { return { date: r.data_date, p: priceMap(r.priceDistribution), i: i }; });
    var hasHistory = numbered.length > 0;
    if (!hasHistory) return {
      status: lastError ? 'pending' : 'pending', reason: lastError ? '巡检失败：' + lastError : '暂无历史价格',
      previous: null, current: null, changes: [], blankStreak: 0, recovery: false, failed: !!lastError
    };
    var current = numbered[numbered.length - 1];
    var previous = numbered.length > 1 ? numbered[numbered.length - 2] : null;
    var prior = previous ? previous.p : priceMap({});
    var cur = current.p;
    var prevMain = mainPrice(prior), curMain = mainPrice(cur);
    var priorHad = !allBlank(prior), curHas = !allBlank(cur);
    var blankStreak = 0;
    for (var j = numbered.length - 1; j >= 0 && allBlank(numbered[j].p); j--) blankStreak++;
    var changes = FIELDS.filter(function (k) { return diffChanged(prior[k], cur[k]); }).map(function (k) {
      var a = num(prior[k]), b = num(cur[k]);
      return { field: k, from: prior[k], to: cur[k], amount: a != null && b != null ? b - a : null,
        ratio: a != null && b != null && a ? (b - a) / a : null };
    });
    var mainAmount = num(prevMain) != null && num(curMain) != null ? Number(curMain) - Number(prevMain) : null;
    var mainRatio = num(prevMain) && num(curMain) != null ? (Number(curMain) - Number(prevMain)) / Number(prevMain) : null;
    var priceSignificant = mainAmount != null && Math.abs(mainAmount) >= 1 && Math.abs(mainRatio || 0) >= 0.01;
    if (lastError) return { status: 'pending', reason: '巡检失败，保留上次结果：' + lastError, previous: previous, current: current, changes: changes, blankStreak: blankStreak, recovery: false, failed: true };
    if (!curHas && priorHad && inventory > 0) {
      if (blankStreak >= 2 && numbered.slice(-2).every(function (x) { return allBlank(x.p); })) {
        var since = numbered.length >= blankStreak ? numbered[numbered.length - blankStreak].date : current.date;
        return { status: 'high', reason: '连续 ' + blankStreak + ' 个数据日无价格，疑似掉购物车', previous: previous, current: current, changes: changes, blankStreak: blankStreak, recovery: false };
      }
      return { status: 'out', reason: '展示 / Deal / Prime 价格全部消失，疑似掉购物车', previous: previous, current: current, changes: changes, blankStreak: blankStreak, recovery: false };
    }
    if (curHas && !priorHad && numbered.slice(0, -1).some(function (x) { return !allBlank(x.p); })) {
      return { status: 'recovery', reason: '空白后重新返回有效价格', previous: previous, current: current, changes: changes, blankStreak: 0, recovery: true };
    }
    if (curHas && prevMain && curMain && Number(prevMain).toFixed(2) !== Number(curMain).toFixed(2)) {
      return { status: 'price', reason: '主展示价变化' + (priceSignificant ? '（显著）' : '（幅度较小）'), previous: previous, current: current, changes: changes, blankStreak: 0, recovery: false, significant: priceSignificant };
    }
    if (curHas && priorHad && changes.length) {
      return { status: 'promo', reason: '促销 / Prime / 划线价变化', previous: previous, current: current, changes: changes, blankStreak: 0, recovery: false };
    }
    if (inventory <= 0) return { status: 'pending', reason: '库存为 0，仍在监控中', previous: previous, current: current, changes: changes, blankStreak: blankStreak, recovery: false };
    return { status: 'normal', reason: '展示价与促销形态稳定', previous: previous, current: current, changes: changes, blankStreak: 0, recovery: false };
  }
  function activeAlertFor(alerts, asin) {
    var list = (alerts || []).filter(function (a) {
      return a && a.status === 'active' && a.asin === asin && (a.type === 'high' || a.type === 'out' || a.type === 'price' || a.type === 'promo');
    });
    return list.length ? list[list.length - 1] : null;
  }
  function applyAlert(result, alert, asin) {
    if (!alert || result.failed) return result;
    var reasons = {
      high: '连续多个数据日无价格，疑似掉购物车',
      out: '展示 / Deal / Prime 价格全部消失，疑似掉购物车',
      price: '主展示价变化',
      promo: '促销 / Prime / 划线价变化'
    };
    return Object.assign({}, result, {
      status: alert.type,
      reason: reasons[alert.type] || alert.reason || alert.title || result.reason,
      alert_event_key: alert.event_key || '',
      alert_started_at: alert.started_at || alert.created_at || '',
      alert_from_date: alert.from_date || '',
      alert_to_date: alert.to_date || ''
    });
  }
  function buildView(data) {
    var watch = data && data.watchlist ? data.watchlist : { items: [] };
    var snap = data && data.snapshots ? data.snapshots : { records: [], meta: {} };
    var alerts = data && data.alerts ? data.alerts.alerts || [] : [];
    var checks = snap.meta && snap.meta.checks ? snap.meta.checks : [];
    var failed = {};
    var lastCheck = checks.length ? checks[checks.length - 1] : null;
    if (lastCheck && Array.isArray(lastCheck.failures)) lastCheck.failures.forEach(function (f) { failed[f.asin] = f.error || '巡检失败'; });
    var rows = (watch.items || []).map(function (item) {
      var d = detect(snap.records || [], item.asin, Number(item.inventory) || 0, failed[item.asin] || '');
      d = applyAlert(d, activeAlertFor(alerts, item.asin), item.asin);
      return { item: item, result: d, latest: d.current ? d.current : null };
    });
    var counts = { total: rows.length, high: 0, out: 0, price: 0, promo: 0, recovery: 0, normal: 0, pending: 0 };
    rows.forEach(function (r) { counts[r.result.status] = (counts[r.result.status] || 0) + 1; });
    return { rows: rows, counts: counts, checks: checks, alerts: alerts, dataDates: distinctDates(snap.records || []), latestCheck: lastCheck, failed: failed, meta: watch.meta || {} };
  }
  function badge(status) { return '<span class="cw-badge cw-' + esc(status) + '"><i aria-hidden="true">' + esc(SYMBOLS[status] || '•') + '</i>' + esc(LABELS[status] || status) + '</span>'; }
  function shapeHtml(p) {
    if (!p) return '<span class="cw-muted">—</span>';
    var parts = FIELDS.map(function (k) { return '<span class="cw-shape cw-shape-' + k + '"><b>' + esc(({display:'展示',deal:'Deal',prime:'Prime',strikethrough:'划线'})[k]) + '</b> ' + esc(money(p[k])) + '</span>'; });
    return '<div class="cw-shapes">' + parts.join('') + '</div>';
  }
  function changesHtml(r) {
    if (!r.result.changes || !r.result.changes.length) return '<span class="cw-muted">无字段变化</span>';
    return '<div class="cw-changes">' + r.result.changes.map(function (c) {
      var name = ({display:'展示价',deal:'Deal',prime:'Prime',strikethrough:'划线价'})[c.field];
      var mark = '';
      if (c.amount != null) mark = ' <em>' + (c.amount > 0 ? '+' : '') + esc(c.amount.toFixed(2)) + (c.ratio != null ? ' / ' + (c.ratio > 0 ? '+' : '') + (c.ratio * 100).toFixed(1) + '%' : '') + '</em>';
      return '<span>' + esc(name) + '：' + esc(diffText(c.from, c.to)) + mark + '</span>';
    }).join('') + '</div>';
  }
  function isoTime(s) {
    if (!s) return '未记录检查时刻';
    var d = new Date(s); if (isNaN(d.getTime())) return s;
    return d.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
  }
  function injectCss() {
    if (document.getElementById('cartwatch-css')) return;
    var css = document.createElement('style'); css.id = 'cartwatch-css';
    css.textContent = `
    #mod-cartwatch{color:#17314d;min-width:0}
    #mod-cartwatch *{box-sizing:border-box}
    #mod-cartwatch .cw-wrap{display:flex;flex-direction:column;gap:14px;min-width:0}
    #mod-cartwatch .cw-panel{border:1px solid #dce7f2;border-radius:13px;background:#fff;padding:14px;min-width:0}
    #mod-cartwatch .cw-head,#mod-cartwatch .cw-panel-head{display:flex;align-items:center;justify-content:space-between;gap:9px;flex-wrap:wrap}
    #mod-cartwatch .cw-head h3,#mod-cartwatch .cw-panel-head h3{margin:0;font-size:15px;font-weight:600}
    #mod-cartwatch .cw-sub{font-size:12px;color:#657b93;line-height:1.5}
    #mod-cartwatch .cw-kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:9px}
    #mod-cartwatch .cw-kpi{border:1px solid #e0ebf3;border-radius:10px;padding:11px 12px;background:#f9fcff;min-width:0}
    #mod-cartwatch .cw-kpi span{display:block;font-size:12px;color:#627990}
    #mod-cartwatch .cw-kpi b{display:block;font-size:24px;line-height:1.1;margin-top:3px;color:#183b5a}
    #mod-cartwatch .cw-kpi.cw-hot{border-color:#f3c5b9;background:#fff5f1}
    #mod-cartwatch .cw-kpi.cw-hot b{color:#b33e25}
    #mod-cartwatch .cw-kpi.cw-warn{border-color:#ecd8ae;background:#fffaf0}
    #mod-cartwatch .cw-kpi.cw-warn b{color:#915614}
    #mod-cartwatch .cw-kpi.cw-muted-kpi{border-color:#dce5ed;background:#f5f8fb}
    #mod-cartwatch .cw-kpi.cw-muted-kpi b{color:#516b82}
    #mod-cartwatch .cw-tools{display:flex;gap:7px;flex-wrap:wrap;margin:10px 0}
    #mod-cartwatch .cw-tools button{border:1px solid #d1e0ec;background:#f9fcff;border-radius:7px;padding:6px 10px;color:#294d6c;font:inherit;font-size:12px;cursor:pointer;min-height:32px}
    #mod-cartwatch .cw-tools button[aria-pressed="true"]{background:#0d4d7a;border-color:#0d4d7a;color:#fff}
    #mod-cartwatch .cw-table-wrap{overflow:auto;border:1px solid #e0eaf3;border-radius:9px;max-width:100%;max-height:620px}
    #mod-cartwatch table{border-collapse:collapse;width:100%;min-width:1150px;font-size:12px}
    #mod-cartwatch th{position:sticky;top:0;z-index:1;background:#f0f6fb;text-align:left;padding:9px 10px;color:#3c5872;font-size:11.5px;white-space:nowrap}
    #mod-cartwatch td{border-top:1px solid #e8eff5;padding:9px 10px;vertical-align:top;line-height:1.45}
    #mod-cartwatch td small{display:block;color:#6a8197;font-size:11px;margin-top:3px}
    #mod-cartwatch .cw-obj b{display:block}
    #mod-cartwatch .cw-obj code{font-size:10.5px;color:#6b8196;background:#f2f7fb;padding:1px 4px;border-radius:4px}
    #mod-cartwatch .cw-shapes{display:flex;flex-direction:column;gap:3px}
    #mod-cartwatch .cw-shape{white-space:nowrap;color:#35516b}
    #mod-cartwatch .cw-shape b{font-weight:500;color:#70879a;margin-right:4px}
    #mod-cartwatch .cw-shape-deal{color:#a2451e}
    #mod-cartwatch .cw-shape-strikethrough{color:#6e8395}
    #mod-cartwatch .cw-changes{display:flex;flex-direction:column;gap:3px;color:#435e76}
    #mod-cartwatch .cw-changes em{font-style:normal;color:#a33f26}
    #mod-cartwatch .cw-badge{display:inline-flex;align-items:center;gap:5px;border-radius:6px;padding:3px 7px;font-size:11.5px;white-space:nowrap;background:#edf3f8;color:#49667f}
    #mod-cartwatch .cw-badge i{font-style:normal;font-size:10px}
    #mod-cartwatch .cw-badge.cw-high,#mod-cartwatch .cw-badge.cw-out{background:#ffe4db;color:#a4311b}
    #mod-cartwatch .cw-badge.cw-price,#mod-cartwatch .cw-badge.cw-promo{background:#fff0d5;color:#8a5514}
    #mod-cartwatch .cw-badge.cw-recovery,#mod-cartwatch .cw-badge.cw-normal{background:#def4e9;color:#146a54}
    #mod-cartwatch .cw-muted{color:#72879a;font-size:11.5px}
    #mod-cartwatch .cw-checks{display:flex;flex-direction:column;gap:7px}
    #mod-cartwatch .cw-check{display:grid;grid-template-columns:minmax(145px,1fr) minmax(110px,1fr) minmax(90px,.7fr);gap:9px;border-top:1px solid #edf2f6;padding-top:7px;font-size:12px}
    #mod-cartwatch .cw-check:first-child{border-top:0;padding-top:0}
    #mod-cartwatch .cw-check b{font-weight:550}
    #mod-cartwatch .cw-alerts{display:flex;flex-direction:column;gap:8px}
    #mod-cartwatch .cw-alert{border-left:3px solid #d0a04a;background:#fffaf0;border-radius:0 8px 8px 0;padding:8px 10px;font-size:12px;line-height:1.5}
    #mod-cartwatch .cw-alert strong{display:block;color:#734a11}
    #mod-cartwatch .cw-note{border:1px dashed #bfd3e3;border-radius:9px;padding:10px 12px;background:#f7fbfe;font-size:12px;color:#526b82;line-height:1.6}
    #mod-cartwatch .cw-empty{padding:24px;text-align:center;color:#6b8197;font-size:12px}
    @media(max-width:900px){#mod-cartwatch .cw-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}}
    @media(max-width:620px){#mod-cartwatch .cw-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}#mod-cartwatch .cw-check{grid-template-columns:1fr}#mod-cartwatch .cw-panel,#mod-cartwatch .cw-wrap{padding:10px}}
    @media(prefers-reduced-motion:reduce){#mod-cartwatch *{scroll-behavior:auto!important}}
    `;
    document.head.appendChild(css);
  }
  function render() {
    if (typeof document === 'undefined') return;
    var root = document.getElementById('mod-cartwatch'); if (!root) return;
    injectCss();
    var data = global.CART_WATCH_DATA;
    if (!data) { root.innerHTML = '<div class="cw-empty">购物车监控数据尚未生成。请先运行定时巡检。</div>'; return; }
    var view = buildView(data);
    var last = view.latestCheck;
    var lastState = last ? (last.status === 'ok' ? '成功' : (last.status === 'partial' ? '部分成功' : '失败')) : '尚未执行';
    var currentDate = view.dataDates.length ? view.dataDates[view.dataDates.length - 1] : '—';
    var html = '<div class="cw-wrap">';
    html += '<section class="cw-panel"><div class="cw-head"><div><h3>购物车巡检概览</h3><div class="cw-sub">每天 09:00 / 12:00 / 15:00 / 18:00（Asia/Shanghai）检查加拿大站价格形态</div></div><span class="cw-badge cw-' + (last && last.status === 'ok' ? 'normal' : 'pending') + '">' + (last && last.status === 'ok' ? '● 巡检正常' : '? 待确认') + '</span></div><div class="cw-kpis" style="margin-top:12px">';
    html += '<div class="cw-kpi"><span>监控 ASIN</span><b>' + view.counts.total + '</b></div>';
    html += '<div class="cw-kpi cw-hot"><span>高优先级疑似掉购物车</span><b>' + view.counts.high + '</b></div>';
    html += '<div class="cw-kpi cw-hot"><span>疑似掉购物车</span><b>' + view.counts.out + '</b></div>';
    html += '<div class="cw-kpi cw-warn"><span>价格 / 促销变化</span><b>' + (view.counts.price + view.counts.promo) + '</b></div>';
    html += '<div class="cw-kpi cw-muted-kpi"><span>待确认</span><b>' + view.counts.pending + '</b></div>';
    html += '<div class="cw-kpi"><span>正常 / 已恢复</span><b>' + (view.counts.normal + view.counts.recovery) + '</b></div>';
    html += '</div><div class="cw-note" style="margin-top:11px"><b>本次检查：</b>' + esc(isoTime(last && last.checked_at)) + '　<b>西柚数据日：</b>' + esc(currentDate) + '　<b>状态：</b>' + esc(lastState) + (last && last.failures && last.failures.length ? '（' + last.failures.length + ' 个 ASIN 失败，已标为待确认）' : '') + '<br>状态只能提示疑似风险；西柚价格趋势无法确认 Buy Box / Seller ID，最终请以 Seller Central 或 SP-API 核验。</div></section>';
    html += '<section class="cw-panel"><div class="cw-panel-head"><div><h3>价格形态与变化</h3><div class="cw-sub">空白表示西柚未返回，不表示价格为 0；横向滚动查看全部字段</div></div><span class="cw-muted">数据日 ' + view.dataDates.length + ' 个</span></div><div class="cw-tools" role="group" aria-label="按状态筛选">';
    FILTERS.forEach(function (f) { html += '<button type="button" data-cw-filter="' + f[0] + '" aria-pressed="' + (f[0] === 'all' ? 'true' : 'false') + '">' + f[1] + (f[0] === 'all' ? ' ' + view.counts.total : ' ' + (view.counts[f[0]] || 0)) + '</button>'; });
    html += '</div><div class="cw-table-wrap"><table><thead><tr><th>SKU / ASIN</th><th>库存</th><th>状态</th><th>当前价格形态</th><th>相对上一数据日</th><th>判断依据</th></tr></thead><tbody>';
    view.rows.forEach(function (row) {
      var r = row.result, p = r.current ? r.current.p : null;
      html += '<tr data-cw-row="' + esc(r.status) + '"><td class="cw-obj"><b>' + esc(row.item.sku || '—') + '</b><code>' + esc(row.item.asin || '') + '</code><small>' + esc(row.item.note || '') + '</small></td><td>' + esc(row.item.inventory != null ? row.item.inventory : '—') + '<small>' + esc(row.item.inventory_at || '') + '</small></td><td>' + badge(r.status) + '<small>' + esc(r.reason || '') + '</small></td><td>' + shapeHtml(p) + '</td><td>' + changesHtml(row) + '</td><td>' + esc(r.previous ? r.previous.date : '无上一数据日') + '<small>' + esc(r.current ? r.current.date : '—') + '</small></td></tr>';
    });
    if (!view.rows.length) html += '<tr data-cw-empty><td colspan="6"><div class="cw-empty">暂无监控 ASIN</div></td></tr>';
    html += '</tbody></table></div></section>';
    html += '<section class="cw-panel"><div class="cw-panel-head"><div><h3>检查时间线</h3><div class="cw-sub">实际巡检记录（历史基线不伪造 checked_at）</div></div></div><div class="cw-checks" style="margin-top:10px">';
    if (!view.checks.length) html += '<div class="cw-empty">还没有真实巡检记录；定时任务运行后会显示。</div>';
    view.checks.slice().reverse().forEach(function (c) {
      html += '<div class="cw-check"><div><b>' + esc(isoTime(c.checked_at)) + '</b><small>' + esc(c.run_id || '') + '</small></div><div>' + esc(c.run_id || '') + '<small>' + (c.failures && c.failures.length ? c.failures.length + ' 个失败 ASIN' : '全部成功') + '</small></div><div><b>' + esc(c.status === 'ok' ? '成功' : c.status === 'partial' ? '部分成功' : '失败') + '</b><small>数据日 ' + esc(c.data_date_max || '—') + '</small></div></div>';
    });
    html += '</div></section>';
    html += '<section class="cw-panel"><div class="cw-panel-head"><div><h3>疑似掉购物车提醒记录</h3><div class="cw-sub">提醒按事件去重；同一 ASIN 恢复后再次异常会形成新事件</div></div></div>';
    if (view.alerts.length) { html += '<div class="cw-alerts" style="margin-top:10px">'; view.alerts.slice().reverse().slice(0, 20).forEach(function (a) { html += '<div class="cw-alert"><strong>' + esc(a.title || a.type || '提醒') + ' · ' + esc(a.asin || '') + '</strong>' + esc(a.reason || a.message || '') + '<span class="cw-muted"> ' + esc(isoTime(a.started_at || a.created_at)) + '</span></div>'; }); html += '</div>'; }
    else html += '<div class="cw-empty">当前没有已触发提醒；没有风险时不会伪造提醒。</div>';
    html += '</section></div>';
    root.innerHTML = html;
    root.querySelectorAll('[data-cw-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-cw-filter');
        root.querySelectorAll('[data-cw-filter]').forEach(function (b) { b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
        var visibleRows = 0;
        root.querySelectorAll('[data-cw-row]').forEach(function (tr) {
          var visible = key === 'all' || tr.getAttribute('data-cw-row') === key;
          tr.hidden = !visible;
          if (visible) visibleRows += 1;
        });
        var tbody = root.querySelector('.cw-table-wrap tbody');
        var emptyRow = tbody && tbody.querySelector('[data-cw-empty]');
        if (!view.rows.length && emptyRow) emptyRow.hidden = false;
        else if (emptyRow) emptyRow.parentNode.removeChild(emptyRow);
        else if (!visibleRows && tbody) {
          emptyRow = document.createElement('tr');
          emptyRow.setAttribute('data-cw-empty', '');
          emptyRow.innerHTML = '<td colspan="6"><div class="cw-empty"></div></td>';
          emptyRow.firstChild.firstChild.textContent = '\u5f53\u524d\u7b5b\u9009\u4e0b\u6682\u65e0\u8bb0\u5f55';
          tbody.appendChild(emptyRow);
        }
      });
    });
  }
  global.CartWatch = { detect: detect, buildView: buildView, priceMap: priceMap, latestRecord: latestRecord, sortedRecords: sortedRecords };
  global.CartWatchRender = render;
  if (typeof module !== 'undefined' && module.exports) module.exports = global.CartWatch;
})(typeof window !== 'undefined' ? window : globalThis);

