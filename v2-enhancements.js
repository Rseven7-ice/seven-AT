/* seven-AT v2 enhancements — isolated, non-destructive compatibility layer. */
(function () {
  "use strict";

  var V2 = window.SevenATV2 = window.SevenATV2 || { version: "2.0.0" };
  var STORAGE_KEY = "seven_at_v2_context";
  var ctx = null;
  var drawerTrigger = null;
  var hiddenShipRows = false;
  var shipObserver = null;
  var syncTimer = null;
  var legacyAtpSignal = null;

  function el(id) { return document.getElementById(id); }
  function q(sel, root) { return (root || document).querySelector(sel); }
  function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function n(v, d) {
    var x = Number(v);
    return Number.isFinite(x) ? x.toLocaleString("en-CA", { maximumFractionDigits: d == null ? 0 : d }) : "—";
  }
  function money(v, cur) {
    if (v == null || v === "" || !Number.isFinite(Number(v))) return "—";
    return (cur || "C$") + Number(v).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function stdSku(v) { return String(v == null ? "" : v).trim().replace(/-US$/i, ""); }
  function activeModule() { var e = q(".module.active"); return e ? e.id.replace(/^mod-/, "") : ""; }
  function riskLabel(v) {
    try { return RISK && RISK[v] && RISK[v].label ? RISK[v].label : v; } catch (e) { return v; }
  }
  function periodLabel(p) { return p ? String(p).replace(/~/, " 至 ") : "全部日期"; }
  function sigOf(markup) {
    var s = String(markup || ""), h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  }

  function parseCtx(raw) {
    if (!raw) return null;
    try {
      var o = JSON.parse(raw);
      if (!o || typeof o !== "object") return null;
      if (typeof o.risk !== "string" && typeof o.period !== "string" && typeof o.from !== "string") return null;
      var rk = String(o.risk || "ALL");
      if (rk !== "ALL") rk = rk.toLowerCase();
      return { from: o.from || "overview", risk: rk, period: o.period || "" };
    } catch (e) { return null; }
  }
  function readInitialCtx() {
  try {
      var sp = new URLSearchParams(location.search);
      var fromUrl = parseCtx(sp.get("ctx"));
      if (fromUrl) return fromUrl;
      return parseCtx(sessionStorage.getItem(STORAGE_KEY));
    } catch (e) { return null; }
  }
  var bootCtx = readInitialCtx();
  function persistCtx(o) {
    ctx = o && o.risk && o.risk !== "ALL" ? o : null;
    try {
      if (ctx) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(ctx));
      else sessionStorage.removeItem(STORAGE_KEY);
    } catch (e) {}
  }
  function writeUrl(module, keepCtx) {
    if (!module) return;
    var url = location.pathname || "/";
    if (keepCtx && ctx) url += "?ctx=" + encodeURIComponent(JSON.stringify(ctx));
    url += "#" + module;
    try { history.replaceState(null, "", url); } catch (e) {}
  }
  function captureInvCtx(risk, period) {
    if (!risk || risk === "ALL") return persistCtx(null);
    persistCtx({ from: "overview", risk: risk, period: period || (DAILY.meta && DAILY.meta.sales_period) || "" });
  }

  function injectStyle() {
    if (el("v2-enhancement-style")) return;
    var s = document.createElement("style");
    s.id = "v2-enhancement-style";
    s.textContent = [
      ".v2-conclusion{margin:0 0 16px;padding:16px 18px;border-radius:14px;background:linear-gradient(135deg,#102b49,#17466f);color:#fff;box-shadow:0 8px 24px rgba(16,43,73,.18)}",
      ".v2-conclusion .v2c-top{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap}",
      ".v2-conclusion .v2c-k{font-size:10px;letter-spacing:1.2px;color:#a9d4ea;font-weight:700;margin-bottom:5px}",
      ".v2-conclusion h2{margin:0;font-size:17px;line-height:1.4;font-weight:700;color:#fff}",
      ".v2-conclusion .v2c-sub{font-size:11.5px;color:#c4deee;line-height:1.65;margin-top:7px;max-width:940px}",
      ".v2-conclusion .v2c-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;margin-top:13px}",
      ".v2-conclusion .v2c-cell{padding:9px 10px;border-radius:10px;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.11);min-width:0}",
      ".v2-conclusion .v2c-cell span{display:block;font-size:10px;color:#bdd9ea;white-space:nowrap}",
      ".v2-conclusion .v2c-cell b{display:block;margin-top:3px;font-size:15px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".v2c-chip{display:inline-flex;align-items:center;gap:6px;border:1px solid #c9dce9;background:#f4f9fd;color:#1b587f;border-radius:999px;padding:5px 10px;font-size:12px;font-weight:650}",
      ".v2-context{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin:0 0 14px;padding:10px 12px;border:1px solid #cfe0ed;border-left:4px solid #0e6fa8;border-radius:10px;background:#f5faff;color:#24445c;font-size:12.5px}",
      ".v2-context .v2ct-main{font-weight:650;flex:1;min-width:230px}",
      ".v2-btn{border:1px solid #bfd4e2;background:#fff;color:#1c5c84;border-radius:8px;padding:5px 9px;font-size:12px;cursor:pointer}",
      ".v2-btn:hover{background:#edf7fd}.v2-btn.primary{border-color:#0e6fa8;background:#0e6fa8;color:#fff}",
      ".v2-health{margin:0 0 14px;padding:12px 14px;border:1px solid #dce7ef;border-left:4px solid #7b93a7;border-radius:10px;background:#fbfdff;color:#3d5568;font-size:12px;line-height:1.65}",
      ".v2-health b{color:#1f425d}.v2-health .v2h-title{font-weight:700;margin-bottom:4px;color:#234963}",
      ".v2-note{display:block;margin-top:4px;color:#7a5a13}.v2-sku-button{cursor:pointer;text-decoration:underline;text-decoration-style:dotted;text-underline-offset:3px}",
      ".v2-sku-hint{font-size:11px;color:#668097;margin-left:5px;white-space:nowrap}",
      ".v2-drawer-mask{position:fixed;inset:0;z-index:20050;background:rgba(11,28,44,.42);opacity:0;pointer-events:none;transition:opacity .16s ease}.v2-drawer-mask.open{opacity:1;pointer-events:auto}",
      ".v2-drawer{position:fixed;z-index:20051;top:0;right:0;width:min(590px,96vw);height:100vh;background:#fff;box-shadow:-18px 0 50px rgba(13,39,62,.24);transform:translateX(102%);transition:transform .2s ease;display:flex;flex-direction:column}.v2-drawer.open{transform:none}",
      ".v2-drawer-head{padding:17px 19px 14px;border-bottom:1px solid #e2ebf2;background:linear-gradient(135deg,#f4f9fd,#fff)}.v2-drawer-head h3{margin:0 0 5px;color:#153b58;font-size:18px}.v2-drawer-head p{margin:0;color:#637d93;font-size:12px}",
      ".v2-drawer-close{position:absolute;top:12px;right:14px;border:0;background:#eaf3f9;color:#264d6a;border-radius:50%;width:32px;height:32px;font-size:21px;line-height:30px;cursor:pointer}",
      ".v2-drawer-body{overflow:auto;padding:16px 19px 24px;flex:1}.v2-drawer-section{margin:0 0 16px}.v2-drawer-section h4{margin:0 0 8px;color:#174565;font-size:13px}.v2-drawer-actions{display:flex;gap:7px;flex-wrap:wrap}",
      ".v2-drawer-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.v2-drawer-item{padding:9px 10px;border:1px solid #e0eaf2;border-radius:9px;background:#fbfdff}.v2-drawer-item span{display:block;font-size:10.5px;color:#71879a}.v2-drawer-item b{display:block;margin-top:3px;color:#1a415e;font-size:13px}",
      "@media(max-width:900px){.v2-conclusion .v2c-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:560px){.v2-conclusion .v2c-grid,.v2-drawer-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}"
    ].join("\n");
    document.head.appendChild(s);
  }

  V2.esc = esc;
  V2.n = n;
  V2.money = money;
  V2.stdSku = stdSku;
  V2.parseCtx = parseCtx;
  V2.ctx = function () { return ctx ? { from: ctx.from, risk: ctx.risk, period: ctx.period } : null; };
  V2.periodLabel = periodLabel;

  function fmtTime(s) { return s ? String(s).replace("T", " ").replace(/\.\d+Z$/, " UTC") : "—"; }
  function latestDaily() { return DAILY && DAILY.daily_totals && DAILY.daily_totals.length ? DAILY.daily_totals[DAILY.daily_totals.length - 1] : null; }
  function riskActionStats() {
    var alerts = Array.isArray(window._riskAlerts) ? window._riskAlerts : [];
    var rec = {};
    try { rec = JSON.parse(localStorage.getItem("atpross_risk_actions_v1") || "{}") || {}; } catch (e) {}
    var active = alerts.filter(function (a) { return a && a.sev !== "P3"; });
    var done = active.filter(function (a) { var r = rec[a.id]; return r && (r.status === "已解决" || r.status === "已忽略"); });
    return { total: active.length, handled: done.length };
  }

  function conclusionHtml() {
    var s = DATA.summary || {};
    var last = latestDaily();
    var lowRows = DATA.rows.filter(function (r) { return r.risk === "low"; });
    var urgent = lowRows.filter(function (r) { return Number(r.days_available) < 7; });
    var stats = riskActionStats();
    var health = lowRows.length
      ? "库存端仍有 " + lowRows.length + " 款低于 30 天可售，其中 " + urgent.length + " 款不足 7 天，应优先核对补货与调拨。"
      : "销售与库存状态平稳，继续关注异常 SKU 与周度趋势。";
    return '<div class="v2-conclusion" role="region" aria-label="经营总览结论">'
      + '<div class="v2c-top"><div><div class="v2c-k">V2 · 经营结论与联动入口</div>'
      + '<h2>' + esc(health) + '</h2>'
      + '<div class="v2c-sub">最新日与近 7 日分开展示，金额均为 CAD；库存为当前快照。点击下方指标可直接带入风险筛选，不是把最新日数值误称为本周销售额。</div></div>'
      + '<button class="v2-btn" data-v2-jump="risk">查看危险预警 →</button></div>'
      + '<div class="v2c-grid">'
      + '<div class="v2c-cell"><span>最新日销售额 · ' + esc(last ? last.date : "—") + '</span><b>' + money(last ? last.amount : null) + '</b></div>'
      + '<div class="v2c-cell"><span>近 7 日销售额 · ' + esc(DAILY.meta && DAILY.meta.sales_period ? periodLabel(DAILY.meta.sales_period) : "—") + '</span><b>' + money(DAILY.summary ? DAILY.summary.total_amount : null) + '</b></div>'
      + '<div class="v2c-cell"><span>FBA 可售</span><b>' + n(s.fba_sellable_total) + ' 件</b></div>'
      + '<div class="v2c-cell"><span>FBA 总库存</span><b>' + n(s.fba_total_total) + ' 件</b></div>'
      + '<div class="v2c-cell"><span>低库存 SKU</span><b>' + n(lowRows.length) + ' 款</b></div>'
      + '<div class="v2c-cell"><span>7 天内断货风险</span><b>' + n(urgent.length) + ' 款</b></div>'
      + '</div><div class="v2c-sub">预警处理：' + n(stats.handled) + ' / ' + n(stats.total) + ' 项已解决或忽略；其余预警请进入“危险预警”处理。</div></div>';
  }
  function applyConclusion() {
    var box = el("mod-overview");
    if (!box) return;
    var legacy = q(".atp-signal", box);
    if (!legacy && typeof legacyAtpSignal === "function") {
      try { legacyAtpSignal(); } catch (e) {}
      legacy = q(".atp-signal", box);
    }
    if (!legacy) {
      legacy = document.createElement("div");
      legacy.className = "atp-signal";
      box.appendChild(legacy);
    }
    legacy.style.display = "none";
    legacy.setAttribute("aria-hidden", "true");
    var html = conclusionHtml(), sig = sigOf(html), existing = q(".v2-conclusion", box);
    if (!existing || existing.getAttribute("data-v2-sig") !== sig) {
      var tpl = document.createElement("div");
      tpl.innerHTML = html;
      var node = tpl.firstElementChild;
      if (existing) existing.replaceWith(node); else box.insertBefore(node, box.firstChild);
      node.setAttribute("data-v2-sig", sig);
      existing = node;
    }
    if (box.firstElementChild !== existing) box.insertBefore(existing, box.firstChild);
    var jump = q("[data-v2-jump='risk']", box);
    if (jump) jump.onclick = function () { goMod("risk"); };
  }
  V2._setLegacySignal = function (fn) { legacyAtpSignal = typeof fn === "function" ? fn : null; };

  function healthHtml(module) {
    if (module === "sales") {
      return '<div class="v2-health"><div class="v2h-title">V2 销售口径提示</div>销售数据生成：<b>' + esc(fmtTime(DAILY.meta.generated_at)) + '</b> · 币种：CAD · 覆盖：' + esc(periodLabel(DAILY.meta.sales_period)) + '。趋势与最新日分开解读，零销量行中的参考售价不参与销售额和变价计算。</div>';
    }
    if (module === "inventory") {
      return '<div class="v2-health"><div class="v2h-title">V2 库存口径提示</div>库存快照生成：<b>' + esc(fmtTime(DATA.meta.generated_at)) + '</b> · 销售窗口：' + esc(periodLabel(DATA.meta.sales_period)) + '。FBA 总库存仅包含可售、调仓中、待调仓与标发在途，不含一般预留与入库中；库存风险与销售统计使用不同快照。</div>';
    }
    if (module === "profitdetail") {
      return '<div class="v2-health"><div class="v2h-title">V2 利润口径提示</div>来源：<b>' + esc(PROFIT_DETAIL.meta.source || "源表") + '</b> · 同步：' + esc(PROFIT_DETAIL.meta.syncedAtCN || "—") + ' · <b>库存源字段未接入</b>。金额为源表数值，源表未标注币种，本页不做币种换算，也不擅自添加 C$；缺失库存显示为“未接入”，不显示为 0。</div>';
    }
    if (module === "shipalert") {
      return '<div class="v2-health"><div class="v2h-title">V2 发货快照提示</div>页面当前使用<b>本地内嵌旧快照</b>：基准日 <b>2026-12-22</b>，生成于 2026-12-23，距当前日期 2026-12-28 已 <b>6 天</b>。顶层没有同目录的 ship-alerts.json 时不会自动获得新快照；请将本页视为补货复盘参考，并重新导出源表后再决策。</div>';
    }
    if (module === "utilization") {
      return '<div class="v2-health"><div class="v2h-title">V2 数据日期提示</div>仓储利用率评估日：<b>2026-12-28</b>；数据源抓取/导出日：<b>2026-12-30</b>。评估窗口和抓取时间存在时差，做补货或费用判断前请刷新源表。</div>';
    }
    return "";
  }
  function applyHealth() {
    var m = activeModule();
    var html = healthHtml(m);
    var host = el("mod-" + m);
    if (!host) return;
    var existing = q(".v2-health", host);
    if (html) {
      var sig = sigOf(html);
      if (!existing || existing.getAttribute("data-v2-sig") !== sig) {
        var tpl = document.createElement("div");
        tpl.innerHTML = html;
        var node = tpl.firstElementChild;
        if (existing) existing.replaceWith(node);
        else {
          var head = q(".sec-head", host);
          if (head) head.insertAdjacentElement("afterend", node); else host.insertBefore(node, host.firstChild);
        }
        node.setAttribute("data-v2-sig", sig);
      }
    } else if (existing) {
      existing.remove();
    }
    if (m === "profitdetail" && typeof pdSkuTable === "function") patchProfitMissing();
    if (m === "shipalert") applyShipLimit();
  }

  function riskOptionsHtml() {
    var keys = ["ALL"];
    try { Object.keys(RISK).forEach(function (k) { keys.push(k); }); } catch (e) {}
    return keys.map(function (k) {
      return '<option value="' + esc(k) + '"' + (k === (ctx && ctx.risk || "ALL") ? " selected" : "") + '>' + esc(k === "ALL" ? "全部状态" : riskLabel(k)) + '</option>';
    }).join("");
  }
  function applyContextUi() {
    var box = el("mod-inventory"), existing = box ? q(".v2-context", box) : null;
    if (!box) return;
    if (!ctx || ctx.risk === "ALL") {
      if (existing) existing.remove();
      return;
    }
    var note = "已从经营总览带入：" + riskLabel(ctx.risk) + " · " + (ctx.period ? periodLabel(ctx.period) : "当前销售窗口");
    var html = '<div class="v2-context" role="status"><span class="v2c-chip">上下文联动</span><div class="v2ct-main">' + esc(note) + '</div>'
      + '<button class="v2-btn" data-v2-ctx="overview">返回总览</button>'
      + '<button class="v2-btn" data-v2-ctx="clear">清除筛选</button>'
      + '<button class="v2-btn primary" data-v2-ctx="copy">复制当前视图</button></div>';
    var sig = sigOf(html);
    if (!existing || existing.getAttribute("data-v2-sig") !== sig) {
      var tpl = document.createElement("div");
      tpl.innerHTML = html;
      var node = tpl.firstElementChild;
      if (existing) existing.replaceWith(node);
      else {
        var sectionHead = q(".sec-head", box);
        if (sectionHead) sectionHead.insertAdjacentElement("afterend", node);
        else box.insertAdjacentElement("afterbegin", node);
      }
      node.setAttribute("data-v2-sig", sig);
    }
  }

  function profitColumnPos(name) {
    var cols = PROFIT_DETAIL.sku_detail_columns || [];
    var i = cols.indexOf(name);
    if (i >= 0) return i;
    // The rendered summary table uses the same display order as PD_COLS.
    var globalCols = window.PD_COLS || [];
    return globalCols.indexOf(name);
  }
  function patchProfitMissing() {
    var box = el("pd-sku");
    if (!box) return;
    var invPos = profitColumnPos("库存");
    if (invPos < 0) return;
    qa("table.pd-table", box).forEach(function (table) {
      var headers = qa("thead th", table).map(function (th) {
        return String(th.textContent || "").replace(/[^\u4e00-\u9fa5A-Za-z0-9/-]/g, "").trim();
      });
      var pos = headers.indexOf("库存");
      if (pos < 0) pos = invPos;
      qa("tbody tr", table).forEach(function (tr) {
        var cell = tr.children[pos];
        if (!cell || tr.children.length < 4) return;
        var text = String(cell.textContent || "").trim();
        if (text === "0" || text === "—" || text === "") {
          cell.textContent = "未接入";
          cell.title = "源表无库存字段，未接入库存快照；不按 0 处理";
          cell.style.color = "#7a5a13";
        }
      });
    });
  }
  function shipLimitButton() {
    var wrap = el("sa-table");
    if (!wrap) return null;
    var btn = q("#sa-v2-limit", wrap.parentElement || document);
    if (!btn) {
      btn = document.createElement("button");
      btn.id = "sa-v2-limit";
      btn.className = "sa-btn";
      btn.type = "button";
      btn.style.margin = "8px 0 0";
    }
    if (btn.parentElement !== wrap.parentElement || btn.previousElementSibling !== wrap) {
      wrap.parentElement.insertBefore(btn, wrap.nextSibling);
    }
    return btn;
  }

  function applyShipLimit() {
    var wrap = el("sa-table");
    if (!wrap) return;
    var rows = qa("tbody tr[data-sku]", wrap);
    var extra = Math.max(0, rows.length - 10);
    rows.forEach(function (r, i) { r.hidden = !hiddenShipRows && i >= 10; });
    var buttons = qa("#sa-v2-limit");
    if (buttons.length > 1) buttons.slice(1).forEach(function (x) { x.remove(); });
    var btn = wrap.nextElementSibling && wrap.nextElementSibling.id === "sa-v2-limit"
      ? wrap.nextElementSibling
      : buttons[0] || null;
    if (!btn) btn = shipLimitButton();
    if (!btn) return;
    if (btn.parentElement !== wrap.parentElement || btn.previousElementSibling !== wrap) {
      wrap.parentElement.insertBefore(btn, wrap.nextSibling);
    }
    if (!extra) { btn.hidden = true; return; }
    btn.hidden = false;
    var text = hiddenShipRows ? "收起列表（只显示前 10 款）" : "显示全部 " + rows.length + " 款";
    if (btn.textContent !== text) btn.textContent = text;
    btn.onclick = function () { hiddenShipRows = !hiddenShipRows; applyShipLimit(); };
  }

  function wrapRender(name, after) {
    var old = window[name];
    if (typeof old !== "function" || old.__v2wrapped) return;
    var wrapped = function () {
      var out = old.apply(this, arguments);
      if (typeof after === "function") after();
      return out;
    };
    wrapped.__v2wrapped = true;
    window[name] = wrapped;
  }

  function dataRowsForSku(sku) {
    return (DATA.rows || []).filter(function (r) { return stdSku(r.sku) === stdSku(sku); });
  }
  function dailyRowsForSku(sku) {
    return (DAILY.skus || []).filter(function (s) { return stdSku(s.sku) === stdSku(sku); });
  }
  function profitRowForSku(sku) {
    var rows = PROFIT_DETAIL.sku_detail || [];
    var cols = PROFIT_DETAIL.sku_detail_columns || [];
    for (var i = 0; i < rows.length; i++) if (stdSku(rows[i][0]) === stdSku(sku)) {
      var o = {};
      cols.forEach(function (c, j) { o[c] = rows[i][j]; });
      return o;
    }
    return null;
  }
  function ageRowsForSku(sku) {
    var rows = (window.STOCK_AGE && window.STOCK_AGE.rows) || (typeof STOCK_AGE !== "undefined" && STOCK_AGE.rows) || [];
    return rows.filter(function (r) { return stdSku(r.sku) === stdSku(sku) || stdSku(r.msku).replace(/-CA$/i, "") === stdSku(sku); });
  }
  function shipRowForSku(sku) {
    var d = window.SHIP_ALERT_DATA || {};
    return (d.skus || []).filter(function (r) { return stdSku(r.sku) === stdSku(sku); })[0] || null;
  }
  function sourceForSku(sku) {
    var arr = (typeof PB_SOURCE !== "undefined" && PB_SOURCE) || [];
    return arr.filter(function (r) { return stdSku(r.sku) === stdSku(sku) || stdSku(r.msku).replace(/-CA$/i, "") === stdSku(sku); })[0] || null;
  }
  function riskRecords() {
    try { return JSON.parse(localStorage.getItem("atpross_risk_actions_v1") || "{}") || {}; } catch (e) { return {}; }
  }
  function drawerItem(label, value) {
    return '<div class="v2-drawer-item"><span>' + esc(label) + '</span><b>' + esc(value == null || value === "" ? "—" : value) + '</b></div>';
  }
  function openSkuDrawer(sku, trigger) {
    sku = stdSku(sku);
    if (!sku) return;
    drawerTrigger = trigger || document.activeElement;
    var inv = dataRowsForSku(sku), day = dailyRowsForSku(sku), profit = profitRowForSku(sku), ages = ageRowsForSku(sku), ship = shipRowForSku(sku), src = sourceForSku(sku), rec = riskRecords();
    var dayVol = 0, dayAmt = null;
    day.forEach(function (s) { (s.series || []).forEach(function (p) { dayVol += Number(p.volume || 0); if (p.amount != null && !Number.isNaN(Number(p.amount))) dayAmt = (dayAmt == null ? 0 : dayAmt) + Number(p.amount); }); });
    var invHtml = inv.map(function (r) {
      return drawerItem("FBA 可售 / 总库存", n(r.fba_sellable) + " / " + n(r.fba_total) + " 件") + drawerItem("近 7 日日销 / 可售天数", n(r.d7, 2) + " 件 · " + n(r.days_available, 1) + " 天");
    }).join("") || drawerItem("库存快照", "未找到该 SKU（可能为空壳或无库存）");
    var profitHtml = profit ? drawerItem("净利润（源表值）", profit["净利润"]) + drawerItem("利润率", profit["利润率"]) + drawerItem("库存字段", "源表未接入") : drawerItem("利润细分", "该 SKU 不在财务源表快照中");
    var ageHtml = ages.length ? ages.map(function (r) { return drawerItem("库龄合计 / 加权库龄", n(r.total) + " 件 · " + n(r.wavg, 1) + " 天"); }).join("") : drawerItem("库龄分析", "未找到该 SKU");
    var shipHtml = ship ? drawerItem("发货预警", "缺口 " + n(ship.gap) + " · FBA " + n(ship.fbaTotal) + " · 风险 " + (ship.risk || "—")) + drawerItem("首次断货 / 年末库存", (ship.firstOut || "—") + " 月 / " + n(ship.ending) + " 件") : drawerItem("发货预警", "未找到该 SKU");
    var alertHtml = (window._riskAlerts || []).filter(function (a) { return stdSku(a.obj) === sku || (a.title && stdSku(a.title).indexOf(sku) >= 0); }).map(function (a) {
      var r = rec[a.id] || {};
      return drawerItem("预警 · " + (a.type || ""), (r.status || a.status || "待处理") + (r.owner ? " · " + r.owner : ""));
    }).join("") || drawerItem("危险预警", "当前无匹配预警");
    var srcHtml = src ? drawerItem("产品表", [src.series, src.asin, src.sku].filter(Boolean).join(" · ")) : drawerItem("产品表", "未找到该 SKU");
    var html = '<div class="v2-drawer-head"><h3>SKU 全景 · ' + esc(sku) + '</h3><p>库存、近 7 日销售、利润源表、库龄、发货预警与处理状态统一查看</p><button class="v2-drawer-close" aria-label="关闭" data-v2-close="1">×</button></div>'
      + '<div class="v2-drawer-body"><section class="v2-drawer-section"><h4>快捷全局入口</h4><div class="v2-drawer-actions">'
      + '<button class="v2-btn" data-v2-jump="inventory">库存动销</button><button class="v2-btn" data-v2-jump="sales">销售统计</button><button class="v2-btn" data-v2-jump="profitdetail">利润细分</button><button class="v2-btn" data-v2-jump="shipalert">发货预警</button><button class="v2-btn" data-v2-jump="risk">危险预警</button></div></section>'
      + '<section class="v2-drawer-section"><h4>库存动销 · 当前真实快照</h4><div class="v2-drawer-grid">' + invHtml + '</div></section>'
      + '<section class="v2-drawer-section"><h4>近 7 日销售 · CAD</h4><div class="v2-drawer-grid">' + drawerItem("近 7 日销量", n(dayVol) + " 件") + drawerItem("近 7 日销售额", dayAmt == null ? "—" : money(dayAmt)) + '</div></section>'
      + '<section class="v2-drawer-section"><h4>利润细分 · 源表数值</h4><div class="v2-drawer-grid">' + profitHtml + '</div></section>'
      + '<section class="v2-drawer-section"><h4>库龄分析</h4><div class="v2-drawer-grid">' + ageHtml + '</div></section>'
      + '<section class="v2-drawer-section"><h4>发货预警 · 内嵌旧快照</h4><div class="v2-drawer-grid">' + shipHtml + '</div></section>'
      + '<section class="v2-drawer-section"><h4>危险预警与处理状态</h4><div class="v2-drawer-grid">' + alertHtml + '</div></section>'
      + '<section class="v2-drawer-section"><h4>来源与关联</h4><div class="v2-drawer-grid">' + srcHtml + '</div></section></div>';
    var mask = el("v2-sku-mask");
    if (!mask) {
      mask = document.createElement("div"); mask.id = "v2-sku-mask"; mask.className = "v2-drawer-mask"; mask.setAttribute("aria-hidden", "true");
      document.body.appendChild(mask);
      var d = document.createElement("aside"); d.id = "v2-sku-drawer"; d.className = "v2-drawer"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-label", "SKU 全景");
      document.body.appendChild(d);
    }
    var drawer = el("v2-sku-drawer");
    drawer.innerHTML = html;
    mask.classList.add("open"); drawer.classList.add("open"); mask.setAttribute("aria-hidden", "false"); drawer.setAttribute("aria-hidden", "false");
    mask.onclick = closeSkuDrawer;
    qa("[data-v2-close]", drawer).forEach(function (b) { b.onclick = closeSkuDrawer; });
    qa("[data-v2-jump]", drawer).forEach(function (b) { b.onclick = function () { var target = b.getAttribute("data-v2-jump"); closeSkuDrawer(); goMod(target); }; });
    requestAnimationFrame(function () { try { var c = q("[data-v2-close]", drawer); if (c) c.focus(); } catch (e) {} });
  }
  function closeSkuDrawer() {
    var mask = el("v2-sku-mask"), drawer = el("v2-sku-drawer");
    if (mask) { mask.classList.remove("open"); mask.setAttribute("aria-hidden", "true"); }
    if (drawer) { drawer.classList.remove("open"); drawer.setAttribute("aria-hidden", "true"); }
    if (drawerTrigger && drawerTrigger.focus) try { drawerTrigger.focus(); } catch (e) {}
    drawerTrigger = null;
  }
  V2.openSkuDrawer = openSkuDrawer;
  V2.closeSkuDrawer = closeSkuDrawer;
  function bindSkuLinks() {
    qa("#inv-tbody td.sku,#sale-tbl td.sku,#risk-tbl td.sku").forEach(function (cell) {
      var text = stdSku(cell.textContent);
      if (!text) return;
      if (!cell.dataset.v2Sku) { cell.dataset.v2Sku = text; cell.classList.add("v2-sku-button"); cell.tabIndex = 0; cell.title = "打开 SKU 全景"; }
    });
    qa("#mod-profitdetail .pd-sku-link[data-pdsku]").forEach(function (node) {
      var text = stdSku(node.getAttribute("data-pdsku") || node.textContent);
      if (!text) return;
      node.classList.add("v2-sku-button");
      node.tabIndex = 0;
      node.title = "打开 SKU 全景";
      node.setAttribute("data-v2-sku-real", text);
    });
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && el("v2-sku-drawer") && el("v2-sku-drawer").classList.contains("open")) { closeSkuDrawer(); return; }
    if ((e.key === "Enter" || e.key === " ") && e.target && e.target.matches && e.target.matches("td.v2-sku-button")) { e.preventDefault(); openSkuDrawer(e.target.getAttribute("data-v2-sku"), e.target); }
  });

  function patchStorageNote() {
    var host = el("mod-storagefee");
    if (!host || !host.shadowRoot) return;
    var root = host.shadowRoot;
    var existing = q(".v2-shadow-note", root);
    if (existing) {
      var existingText = "V2 口径提示：本页为情景测算，不是当前费用快照；不含仓储利用率附加费，实际账单以亚马逊费用预览为准。";
      if (existing.textContent !== existingText) existing.textContent = existingText;
      return;
    }
    var note = document.createElement("div");
    note.className = "v2-shadow-note";
    note.style.cssText = "margin:10px 0;padding:9px 12px;border:1px solid #d6e2ed;border-left:4px solid #c58a1a;border-radius:9px;background:#fff9ed;color:#71531c;font-size:12px;line-height:1.55";
    note.textContent = "V2 口径提示：本页为情景测算，不是当前费用快照；不含仓储利用率附加费，实际账单以亚马逊费用预览为准。";
    root.insertBefore(note, root.firstChild);
  }
  function watchStorageShadow() {
    var host = el("mod-storagefee");
    if (!host) return;
    var tick = function () { if (host.shadowRoot) patchStorageNote(); };
    if (host.shadowRoot) tick();
    var mo = new MutationObserver(tick);
    mo.observe(host, { attributes: true, attributeFilter: ["data-built"] });
    setInterval(tick, 1200);
  }

  function enhanceTableLinks() {
    bindSkuLinks();
    applyHealth();
    if (activeModule() === "inventory") applyContextUi();
    if (activeModule() === "shipalert") applyShipLimit();
    if (activeModule() === "overview") applyConclusion();
  }

  function init() {
    injectStyle();
    ctx = bootCtx || readInitialCtx();
    bootCtx = null;
    if (ctx) persistCtx(ctx);
    try {
      if (ctx && ctx.risk && MODNAMES[activeModule()]) {
        var applyBootCtx = function () {
          try {
            if (ctx && location.hash === "#inventory") {
              invRisk = ctx.risk;
              invRender();
              applyContextUi();
              writeUrl("inventory", true);
            }
          } catch (e) {}
        };
        // 主脚本初始化时会重绘并恢复默认筛选；待其稳定后再应用上下文。
        setTimeout(function () { if (ctx && ctx.risk !== "ALL") invRisk = ctx.risk; }, 0);
        setTimeout(function () { applyBootCtx(); }, 600);
        setTimeout(function () { applyBootCtx(); }, 1800);
      }
    } catch (e) {}

    var oldV3Go = window.v3Go;
    if (typeof oldV3Go === "function" && !oldV3Go.__v2wrapped) {
      window.v3Go = function (m) {
        if (String(m).indexOf("risk:") === 0) {
          var risk = String(m).slice(5);
          captureInvCtx(risk, DAILY.meta && DAILY.meta.sales_period);
        } else if (String(m) === "inventory" || String(m) === "overview") {
          if (ctx) persistCtx(null);
        }
        var out = oldV3Go.apply(this, arguments);
        if (String(m).indexOf("risk:") === 0) { invRisk = String(m).slice(5); try { invRender(); } catch (e) {} applyContextUi(); writeUrl("inventory", true); }
        else writeUrl(activeModule(), false);
        return out;
      };
      window.v3Go.__v2wrapped = true;
    }

    var oldGoMod = window.goMod;
    if (typeof oldGoMod === "function" && !oldGoMod.__v2wrapped) {
      window.goMod = function (m) {
        var out = oldGoMod.apply(this, arguments);
        writeUrl(m, m === "inventory" && !!ctx);
        setTimeout(enhanceTableLinks, 0);
        return out;
      };
      window.goMod.__v2wrapped = true;
    }

    wrapRender("invRender", function () { bindSkuLinks(); applyContextUi(); });
    wrapRender("invHead", function () { bindSkuLinks(); });
    wrapRender("invTable", function () { bindSkuLinks(); });
    wrapRender("renderSales", function () { bindSkuLinks(); });
    wrapRender("renderSaleTable", function () { bindSkuLinks(); });
    wrapRender("pdRender", function () { patchProfitMissing(); bindSkuLinks(); });
    wrapRender("pdSkuTable", function () { patchProfitMissing(); bindSkuLinks(); });
    wrapRender("renderRisk", function () { bindSkuLinks(); });

    document.addEventListener("click", function (e) {
      var skuCell = e.target.closest && e.target.closest("#inv-tbody td.sku,#sale-tbl td.sku,#risk-tbl td.sku");
      var profitLink = e.target.closest && e.target.closest("#mod-profitdetail .pd-sku-link[data-pdsku]");
      if (profitLink) {
        e.preventDefault(); e.stopImmediatePropagation();
        openSkuDrawer(profitLink.getAttribute("data-v2-sku-real") || profitLink.getAttribute("data-pdsku"), profitLink);
        return;
      }
      if (skuCell) {
        var sku = skuCell.getAttribute("data-v2-sku") || stdSku(skuCell.textContent);
        openSkuDrawer(sku, skuCell);
      }
    }, true);

    document.addEventListener("click", function (e) {
      var chip = e.target.closest && e.target.closest("#inv-riskChips .chip");
      if (!chip) return;
      var risk = chip.getAttribute("data-v") || "ALL";
      if (risk === "ALL") persistCtx(null);
      else captureInvCtx(risk, DAILY.meta && DAILY.meta.sales_period);
      setTimeout(function () { applyContextUi(); writeUrl("inventory", risk !== "ALL"); }, 0);
    }, true);

    document.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-v2-ctx]");
      if (!b) return;
      var action = b.getAttribute("data-v2-ctx");
      if (action === "overview") { goMod("overview"); return; }
      if (action === "clear") {
        persistCtx(null);
        writeUrl("inventory", false);
        try { invRisk = "ALL"; invRender(); } catch (err) {}
        applyContextUi();
        return;
      }
      if (action === "copy") {
        var url = location.href;
        var done = function () {
          b.textContent = "已复制";
          setTimeout(function () { b.textContent = "复制当前视图"; }, 1200);
        };
        var fallback = function () { try { window.prompt("复制当前视图链接", url); } catch (err) {} };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, fallback);
        else fallback();
      }
    }, true);

    if (el("mod-shipalert")) {
      // ShipAlertRender 完成后再调用 applyShipLimit；无需监听整个 sa-host 子树。
    }
    watchStorageShadow();
    var observer = new MutationObserver(function () {
      if (syncTimer) clearTimeout(syncTimer);
      syncTimer = setTimeout(function () {
        bindSkuLinks();
        if (activeModule() === "shipalert") applyShipLimit();
        if (activeModule() === "overview") applyConclusion();
        if (activeModule() === "inventory") applyContextUi();
        if (activeModule() === "profitdetail") patchProfitMissing();
      }, 80);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    var oldShipRender = window.ShipAlertRender;
    if (typeof oldShipRender === "function" && !oldShipRender.__v2wrapped) {
      window.ShipAlertRender = function () { var out = oldShipRender.apply(this, arguments); setTimeout(applyShipLimit, 0); return out; };
      window.ShipAlertRender.__v2wrapped = true;
    }

    var oldAtp = window.__atpSignal;
    V2._setLegacySignal(oldAtp);
    window.__atpSignal = function () { if (typeof oldAtp === "function" && oldAtp !== applyConclusion) oldAtp.apply(this, arguments); applyConclusion(); };
    applyConclusion(); enhanceTableLinks();
  }

  V2.init = init;
  V2.refresh = enhanceTableLinks;
  V2.patchProfitMissing = patchProfitMissing;
  V2.applyShipLimit = applyShipLimit;
  V2.applyContextUi = applyContextUi;
  window.__V2_READY__ = true;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  // Diagnostics used by the local QA script.
  V2._diagnostics = function () { return { version: V2.version, module: activeModule(), ctx: V2.ctx(), profitMissing: activeModule() === "profitdetail" }; };

})();
