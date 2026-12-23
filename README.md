# ATPROSS 加拿大运营看板

仓库：https://github.com/Rseven7-ice/seven-AT

按「完整看板源码」打包的静态看板。

## 文件说明

- `index.html`：主看板（可直接用浏览器打开）。
- `janus.data.json`：主看板的编辑副本 / 页面结构数据。
- `dashboard_data.json`、`daily_sales.json`、`profit_prices.json`、`ship_alerts.json`：页面运行所需的数据快照。
- `readonly-share/`：只读分享版页面、构建脚本、局域网服务脚本。
  - `index.html`
  - `ATPROSS运营看板-只读分享版.html`
  - `build-readonly.py`
  - `update-readonly.mjs`
  - `lan-server.mjs`
- `product-performance/`：产品表现与历史补丁脚本。

## 本地预览

直接打开 `index.html`。若要预览只读分享版的局域网服务，在 `readonly-share/` 目录执行：

```powershell
node lan-server.mjs
```

默认监听 `172.16.30.30:43870`（以 `lan-server.mjs` 配置为准）。

## GitHub Pages（可选）

在仓库 `Settings → Pages` 中把 Source 设为 `Deploy from a branch`，分支选 `main`，目录选 `/ (root)`。部署后主看板地址通常为：

https://rseven7-ice.github.io/seven-AT/

## 说明

看板为单文件 HTML + 数据 JSON，无后端依赖。数据快照日期以页面显示为准。
