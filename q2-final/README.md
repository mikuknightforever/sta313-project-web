# Q2 最终可视化 / Q2 Final Visualization

**[页面入口 / Entry point](index.html)** · [完整探索页 / Full explorer](explorer/index.html)

先展示 15 个 CMA 的等轴测方块树图，再进入七幕滚动故事。已包含方块聚合入场、季度高度动画、双层拉伸覆盖，以及上翻返回地图时的故事层残留修复。<br>
An isometric block treemap of 15 CMAs leads into a seven-scene scroll story. This delivery includes the map assembly, animated quarter changes, a stretch-and-cover transition, and the fix that hides the story when returning to the map.

## 运行 / Run

在 web 仓库根目录执行以下命令，再访问 [Q2 页面](http://localhost:8001/q2-final/)。<br>
Run this command from the web repository root, then open the [Q2 page](http://localhost:8001/q2-final/).

```bash
python -m http.server 8001
```

请从仓库根目录服务页面，以便同时提供 `shared/chapter-bridge.js`。页面通过 HTTP 读取 CSV；D3 7.9.0 已包含在目录中。<br>
Serve the repository root so `shared/chapter-bridge.js` is available alongside the chapter. HTTP is required for CSV loading; D3 7.9.0 is bundled locally.

## 图表与交互 / Charts and Interaction

- 方块底面积表示 2003 Q1–2026 Q1 的平均单人无子女案件数（OW + ODSP），高度表示 ODSP 占比减 OW 占比的差距，顶面颜色表示差距相对一年前的变化。<br>Footprint shows average single-person cases without children across OW and ODSP. Height shows the ODSP share minus the OW share, in percentage points. Top colour shows the year-over-year change in that gap.
- 滑杆、关键季度和 Play 控制地图时间；悬停、点击或键盘选择 CMA 可查看右侧数据，支持俯视和旋转。<br>The slider, quarter buttons and Play control time. Hover, click or use the keyboard to inspect a CMA. Top view and rotation are available.
- 桌面端滚动进入故事时，两层随加速覆盖产生约 12% 的纵向形变，落定后恢复；七幕依次展示全省占比、趋势、CMA 点云、中位数、差距收敛、疫情期间的反转及探索入口。<br>The desktop cover transition stretches the outgoing and incoming panels by up to about 12%. Seven scenes cover Ontario shares, trends, CMA clouds, medians, convergence, pandemic reversals and the explorer.
- 手机和减少动态效果模式采用普通页面衔接。<br>Mobile and reduced-motion layouts use the normal page flow.

## 组装入口 / Integration

The integrated site's tabletop map opens this chapter at 3.0 seconds. The
shared reader preserves its current story/explorer page and selections when
closed and reopened; Play pauses while the chapter is inactive. Escape returns
to the film, including from the explorer. Direct visits to `/q2-final/` still
work independently. See the root README for the Range-capable film server.

Keep `assets/`, `data/`, and `explorer/` together, with `shared/` beside
`q2-final/`, when moving the integrated site.

| 内容 / Content | 路径 / Path |
| --- | --- |
| 最终页面与数据加载 / Final page and data loading | `index.html` |
| 视觉样式、图表逻辑、动画 / Styles, charts and animation | `assets/` |
| 4 份 OW、ODSP 的 CMA 与全省数据 / Four CMA and Ontario CSVs | `data/` |
| 任意时期与 CMA 的完整探索 / Full period and CMA explorer | `explorer/index.html` |
| README 主图 / Preview images | `previews/` |

## 来源 / Provenance

从 docs 仓库 `2998c8b` 的 `design/q2/final/` 及其依赖移植，调整了资源路径，并将完整探索页提取为独立入口。数据来自课程提供的 Ontario Works 和 ODSP 案件特征快照，涵盖 2003 Q1–2026 Q1，计算口径沿用 docs 版本。<br>
Ported from docs commit `2998c8b`, including the final page and its dependencies. Asset paths are adapted for this folder and the full explorer has its own entry point. The course data snapshot covers 2003 Q1–2026 Q1, with the same calculations as the docs version.

[原始 Q2 设计与数据 / Original Q2 design and data](https://github.com/mikuknightforever/sta313-project-docs/tree/2998c8b/design/q2) · [滚动效果参考 / Scroll reference](https://tympanus.net/Development/FullscreenScroll/) · [D3 许可 / D3 license](assets/vendor/D3-LICENSE)

## 预览 / Preview

![Q2 CMA 方块树图 / Q2 CMA block treemap](previews/treemap.png)

![Q2 点云故事 / Q2 dot-cloud story](previews/scroll-story.png)
