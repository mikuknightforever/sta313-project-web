# Q1：电影感数据专题探索稿 / Cinematic data-story study

**Archived design study.** The selected English chapter is now in [`../q1/`](../q1/README.md), integrated with the film at the focused family portrait. This folder preserves the earlier candidate for reference.

这是 **Q1 的新视觉候选**，不是最终选型。沿用“经济压力 → 在册案件响应 → 特定家庭收入充分性”的研究内容，尝试大画面、强对比和随滚动展开的图形。原有 Q1 候选、圆环尝试与 Blender 视频播放入口保持独立。

This is a new visual candidate, not a final design selection. It presents the existing Q1 evidence as three scenes: economic pressure, recorded caseload response, and household income adequacy.

## 打开 / Open

直接下载 **`standalone.html`**，用 Safari 或其他现代浏览器打开。所有数据、样式和脚本均已内嵌，无需服务器、网络或安装依赖。GitHub 文件页显示源码，请使用 **Download raw file**。

For development, run the repository's existing server and visit `/q1-cinematic/`:

```bash
python3 static_server.py 8766
```

## 三个场景 / The scenes

- **Pressure rises. The lines diverge.** 深色全宽时间图；OW、ODSP 使用各自 2019 Q4 = 100 的指数，失业率放在共用时间轴的独立面板。滑块、鼠标和触摸点选查看季度读数。
- **Same crisis. Different paths.** 可播放的季度轨迹；横轴为失业率同比变化（百分点），纵轴为案件同比变化（%）。OW / ODSP 切换保留相同坐标范围；关键时点按钮、暂停、滑块和键盘均可操作。
- **Receiving support. Still below the line.** 浅色场景以两根收入柱和上方留白呈现与 100% MBM 的距离。年份切换展示独立的 2020 / 2024 年度情景，不把它们连成趋势。

Scroll reveals the charts without changing the actual plotted values. Reduced-motion preference immediately exposes the complete drawings. Path playback starts only after an explicit click, pauses on direct selection or when the page is hidden, and stops at the last quarter. Source links, interpretation notes and full data tables remain available.

The page uses HTML, CSS and SVG with no external runtime libraries, fonts, images or realtime 3D. The subject and data form the main visual material.

## 数据 / Data

来自 docs 仓库固定提交 `89e0d69557336f9c86b898c37470ea705662faef` 的现有危机响应原型。36 个全省季度观测、32 个可联合比较的同比季度、4 个 Toronto 年度家庭情景。见 [DATA.md](DATA.md) 的字段、公式、来源与解释边界。

Cases are not people or total need. Unemployment is context, not a count of eligible applicants. Income ratios describe modeled single-adult Toronto households, not population coverage or overall program performance. Annual total welfare income includes other transfers and credits. The two annual snapshots are not presented as a harmonized time series.

## 重建与检查 / Rebuild and checks

```bash
python3 q1-cinematic/tools/build-data.py --check --check-js
python3 q1-cinematic/tools/build-preview.py
python3 q1-cinematic/tests/test_cinematic.py
```

The data check uses Python's standard library and Node to compare all derived fields with the original calculations. Browser checks require Python Playwright, Chromium and the server above. Their scope includes actual values, program/year switches, playback, keyboard controls, mobile layouts, reduced motion and the self-contained HTML. The managed browser blocks `file://` navigation, so the single file is checked over HTTP for zero additional resource requests and working controls after the network is cut. Direct local-file opening and Safari still need their own device checks; Chromium results are not presented as Safari results.
