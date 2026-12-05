# Q2 最终可视化 / Q2 Final Visualization

**[页面入口 / Entry point](index.html)** · [完整探索页 / Full explorer](explorer/index.html)

先展示 15 个 CMA 的等轴测方块树图，再进入宽屏滚动故事；第七幕沿用同一张故事图表，直接在图上探索。Q2 固定使用浅色模式。<br>
An isometric block treemap of 15 CMAs leads into a wide scroll story. Scene seven keeps the same story chart and turns it into the explorer. Q2 always uses light mode.

## 运行 / Run

在 web 仓库根目录执行以下命令，再访问 [Q2 页面](http://localhost:8001/q2-final/)。<br>
Run this command from the web repository root, then open the [Q2 page](http://localhost:8001/q2-final/).

```bash
python -m http.server 8001
```

请从仓库根目录服务页面，以便同时提供 `shared/chapter-bridge.js`。页面通过 HTTP 读取 CSV；D3 7.9.0 已包含在目录中。<br>
Serve the repository root so `shared/chapter-bridge.js` is available alongside the chapter. HTTP is required for CSV loading; D3 7.9.0 is bundled locally.

## 图表与交互 / Charts and Interaction

- 方块底面积表示 2003 Q1–2026 Q1 的平均单人无子女案件数（OW + ODSP），方块上的数字表示 ODSP 占比减 OW 占比的差距（百分点），所有方块高度相同，顶面颜色表示差距相对一年前的变化。固定为等轴测视角，不再有高度图例、方向箭头和俯视/旋转按钮。<br>Footprint shows average single-person cases without children across OW and ODSP. The number on each block is the ODSP share minus the OW share, in percentage points; every block has the same height. Top colour shows the year-over-year change in that gap. The view is a fixed isometric one, with no height key, north arrow or top-view and turn buttons.
- 方块图在屏幕上时，在页面任意位置向下滚动增加一年，向上滚动减少一年（第一次向前滚动时页面只滚到能看到整张地图为止，标题保持在屏幕内）；到达最后一年后继续滚动进入下一部分，在第一年继续向上滚动回到标题。也可用年份按钮或聚焦图表后的方向键、Home、End。标题放大；年份、精简图例（五级变化色、“数字 = 差距”“面积 = 平均单人案件数”）放在地图左侧窄栏（不再有重播组装动画的按钮，进入地图时动画仍自动播放一次），图标题和说明文字只保留给读屏器。标题、左栏和整张地图按屏幕高度排在同一屏内；从影片进入时也停在标题可见的位置。点击方块才在地图右上角空白处显示该 CMA 的数据卡，再点一次、点 × 、点空白处或按 Esc 关闭；未选中时地图占满宽度。<br>While the block map is on screen, scrolling down anywhere on the page advances one year and scrolling up goes back; the first forward step scrolls only as far as the whole map needs, so the title stays on screen. After the last year, scrolling continues to the next part; before the first year, it goes back up to the title. Year buttons and arrow keys, Home and End are also available. The title is larger. The year, a short key (the five change colours, "Number = gap", "Area = average single-person cases") sit in a narrow column left of the map (the button that replayed the assembly animation is gone; the animation still plays once when the map comes into view); the figure caption and note are kept for screen readers only. The title, left column and whole map are sized to fit one screen, and the entrance from the film lands with the title in view. Clicking a block opens that CMA's card in the map's empty top-right corner; click it again, use the × button, click empty ground or press Escape to close it. With nothing selected, the map takes the full width.
- 桌面端滚动进入故事时，两层随加速覆盖产生约 12% 的纵向形变，落定后恢复。第 5 幕以青绿色、紫色分别显示全时期缩小最多和最少的 CMA；第 6 幕使用相同颜色区分疫情期间缩小最多和扩大最多的 CMA。其他城市以范围带概括，可勾选显示细线。<br>The desktop cover stretches both panels by up to about 12%. Scene five highlights the largest and smallest full-period narrowing in teal and purple. Scene six highlights the largest pandemic narrowing and widening. A pale range band summarizes the other CMAs, with an option to show their lines.
- 第 7 幕与前六幕使用同一张固定在右侧的图表（点云）：悬停或点按点可预览某个 CMA，并把它的两个占比用"拉链"连起来，点击即选中。左栏固定显示四个时期按钮（All years / Before / During / After）、地区下拉框和精简的 CMA 数据卡：差距、缩小幅度与排名、两个占比，以及跨多个阶段时的分阶段变化；小案件量时加一行提醒。不再显示原探索页的图 3、表 1 和结论卡片。<br>Scene seven uses the same pinned story chart as scenes one to six. Hover or tap a dot to preview a CMA and zip its two shares together; click to select it. The left column stays pinned with four period buttons, an area menu and a short CMA card: the gap, how much it narrowed and its rank, both shares, and the change by period when the period spans more than one. Figure 3, Table 1 and the takeaway cards are no longer shown in the chapter.
- 手机和减少动态效果模式采用普通页面衔接。<br>Mobile and reduced-motion layouts use the normal page flow.
- 字体：大标题用 Fraunces Regular 400，小标题和控制按钮用 DM Serif Display（只有 400 一种字重，不做假粗体），正文和图表标签用 Lora。字体文件随页面打包在 assets/fonts/，离线也能显示，无法加载时退回 Georgia。完整探索页保持原字体。<br>Typefaces: Fraunces Regular 400 for the page title, DM Serif Display for subheadings and controls (it has only weight 400, so no faux bold), and Lora for body text and chart labels. The font files are bundled in assets/fonts/, so they work offline, and fall back to Georgia. The standalone explorer keeps its original fonts.
- 配色：采用 palettes.html 的“冰蓝雾灰”。页面底色为白色，地图直接放在页面上，不再有单独的面板，按钮 #D7EFFF，选中状态和标题 #194F79，文字 #142F44；差距、阶段和地图墙面的中性色由暖灰改为冷灰蓝，明暗顺序不变。方块顶面的变化色改为缩小用浅色到青绿、±0.5 内用灰、扩大用蓝到深蓝，同样由浅到深排列。OW 蓝、ODSP 橙和滚动故事的青绿/紫色高亮不变。滚动故事的图注不再显示“Figure 1”。完整探索页保持原配色。<br>Palette: "冰蓝雾灰" from palettes.html. The page is white and the map sits directly on it with no panel of its own; #D7EFFF buttons, #194F79 for selected states and headings, and #142F44 text. The neutral ramps (gap, phases, map walls) move from warm grey to cool slate in the same lightness order. Block tops now show narrowing in pale to teal, within ±0.5 in grey and widening in blue to navy, still ordered light to dark. OW blue, ODSP orange and the story's teal/purple highlights are unchanged. The story caption no longer says "Figure 1". The standalone explorer keeps its original colours.

## 组装入口 / Integration

The integrated site's tabletop map opens this chapter at 3.0 seconds. The
shared reader preserves its map year, reading position, period and selected area when
closed and reopened. Scene seven is part of the chapter page itself (no embedded
frame), so the chapter has one scroll surface. Escape returns to the film.
Direct visits to `/q2-final/` still work independently. The standalone
`explorer/` page is kept for reference but is no longer embedded. See the root
README for the Range-capable film server.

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
