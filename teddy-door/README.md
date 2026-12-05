# 泰迪熊的地图：Blender 成片播放入口

统一入口位于仓库根路径 `/`，进入本目录的影片页面。向下滚动时依次在地图（3.0 秒）进入 Q2、全家福（7.8 秒）进入 Q1、窗户最后一帧（14.96 秒）进入 Q3。每次都等待对应影片画面实际显示；快速跨过多个位置时先停在该方向遇到的第一个章节。顶部 Q2 / Q1 / Q3 导航可直接定位相应镜头并进入章节。

三章共用 `chapter-reader.js` 阅读层，各自使用缓存的同源 iframe，避免图表样式及滚动控制相互干扰。阅读期间影片暂停；在章节末尾继续下滑会返回影片并向下一幕推进，在章节开头继续上滑会返回前一段影片。反向经过镜头时，从对应章节末尾进入。筛选和选择保留；顶部导航是可选快捷方式，重新打开时恢复原阅读位置。“Back to room” 或 Escape 仍可退出。Q3 内部的问句、时长图、地区地图和后续图也通过滚动衔接；Q3 结束后可继续滚入结束区域，上滑再次进入最后一张图。

章节配置位于 `playback-config.js` 的 `readers`；同源桥接位于 `../shared/chapter-bridge.js`。Q3 保留原有开场、时长图及地图，从地图离场开始接入 Kunjing 的地区点线排名与失业率背景比较；来源与衔接边界见 [Q3 continuation](../q3-final/CONTINUATION.md)。影片素材、播放器和数据口径保持原样。减少动态效果及视频加载失败时使用对应静帧；减少动态效果也关闭入场淡入及纸片转场。

页面已接入用户提供的 `Toronto-Home-Map-Portrait-15s-1080p25.mp4`：1920×1080 横版、15 秒、25 fps、H.264/yuv420p、无音轨。文件名的 Portrait 指墙上的全家福。滚动控制视频时间；网页单独显示标题、按钮和当前章节。

网页使用 `media/toronto-home-story.mp4`，由原片生成短关键帧间隔（0.4 秒）的播放版，保留原片 375 帧、画幅和镜头顺序，并启用 faststart。原片只有两个关键帧，短 GOP 可减少前后定位所需解码的帧数。生成参数、原文件 SHA-256、元数据和静帧时刻记录在 [toronto-source.json](media/toronto-source.json)。

## 镜头与滚动

| 成片时间 | 网页章节 |
| --- | --- |
| 0–1.00 s | 客厅 |
| 1.00–2.16 s | 靠近地图 |
| 2.16–3.84 s | 桌面地图 |
| 3.84–5.84 s | 从地图退回客厅 |
| 5.84–7.04 s | 靠近全家福 |
| 7.04–8.80 s | 全家福 |
| 8.80–10.96 s | 从全家福退回客厅 |
| 10.96–12.72 s | 靠近窗户 |
| 12.72–14.96 s | 窗户，停在窗前 |

最后可显示帧位于 14.96 秒。页面不会循环，向上滚动可沿原片倒回；开场直接滚动推进，“Restart”返回首帧。标题在前 0.72 秒内淡出。滚动距离为 5.4 个屏幕高度，章节比例统一按时间 / 14.96 计算。全家福的 7.8 秒入场提示属于网页阅读层，不改变原片镜头时间。

成片里的地图已摊开，因此当前章节为“靠近地图”，没有额外制作展开动作。旧占位地图叠图已关闭，直接显示成片的透视地图。开场、地图、两次退回、全家福、窗户等静帧均从成片提取，供减少动态效果和视频加载失败时使用。

## 手机与桌面

目前只使用这份横版成片。手机和桌面均用 contain 保持完整画面，不裁掉地图、相框或窗户；比例不同处保留页面背景。旋转屏幕会保留滚动进度。若以后提供对应竖版，可在配置的 `media.portrait` 中添加。

## 打开预览

从仓库根目录运行（Python 3.9+）：

```bash
python3 static_server.py 8768
```

然后打开 <http://localhost:8768/>。必须服务整个仓库，才能加载同级的 Q1、Q2、Q3 及共享桥接脚本。此服务支持视频定位需要的 HTTP Range；普通 `python -m http.server` 不能替代它。页面无需 Node 或 Blender。

现有 `Preview-Safari.command` 只服务影片子目录，不能用于本次统一版本；便携启动器与预览包另行更新。

## 素材更新

当前媒体、帧率、章节时间点和静态回退统一配置在 `playback-config.js`。实际视频时长由元数据读取，`clip.endSeconds: null` 使用时长减一帧；没有写死在播放器中。未来换片时应重新核对镜头时间、封面、静帧和帧率。

重新生成这份成片的网页资产（需要 ffmpeg/ffprobe）：

```bash
python3 teddy-door/tools/prepare-toronto-video.py /path/to/Toronto-Home-Map-Portrait-15s-1080p25.mp4
```

默认输出到 `teddy-door/media/`。原始上传文件保留不动；仓库中保存网页播放版与静帧。旧 `placeholder-*` 资产和生成工具保留作历史参考，当前入口不请求这些文件。

## 实现与验证

- `playback-config.js`：视频、章节、静帧、滚动长度。
- `player.js`：暂停视频的串行 seek、最后目标优先、超时和重试。
- `story.js`：滚动定位、按钮、响应式布局、静态模式。
- `chapter-reader.js`：镜头到位后进入 Q2 / Q1 / Q3、章节缓存、阅读层焦点及退出恢复。
- `../shared/chapter-bridge.js`：章节就绪、激活/暂停、正反边界消息及嵌套滚动交接。
- `index.html` / `style.css`：页面内容与布局。
- `media/toronto-*`：成片播放版、静帧及源数据记录。

启动上面的 Range 服务后运行（需要 Python Playwright 和 Chromium）：

```bash
python3 teddy-door/tests/test_playback.py
python3 teddy-door/tests/test_scroll_journey.py
python3 teddy-door/tests/test_stationary_wheel_journey.py
python3 teddy-door/tests/test_focus_gate.py
python3 teddy-door/tests/test_scaled_focus.py
python3 teddy-door/tests/test_pending_focus_cancel.py
python3 q2-final/tests/test_year_wheel.py
python3 teddy-door/tests/test_q1_wheel_routing.py
python3 teddy-door/tests/test_reverse_scroll.py
python3 teddy-door/tests/test_q2_reentry.py
python3 teddy-door/tests/test_reader_surface.py
python3 teddy-door/tests/test_reader_focus.py
python3 teddy-door/tests/test_q2_tooltip_surface.py
python3 q3-final/tests/test_opening_scroll.py
python3 q3-final/tests/test_q3_reverse_scroll.py
```

验证真实成片元数据、各章节的正反向定位、连续快速滚动、按钮、手机完整画面及旋转、减少动态效果、失败重试、可配置裁片和替换时长。此套测试隔离统一阅读层以验证任意定位；真实章节入场、退出继续和重复进入由 `python3 q1/tests/test_integration.py` 等整合检查覆盖。浏览器自动化使用 Chromium，尚不代表原生 Safari 验收。

滚动接续检查使用真实 wheel、触控和键盘输入，覆盖三章正向阅读、反向重入、Q2 第七幕的探索控件及内部滚动优先级、来源校验，以及结束区域调整窗口时保持位置。Windows/Safari 原生输入仍需在对应平台验证。

`test_stationary_wheel_journey.py` 在固定指针位置用真实滚轮读完 Q2 的年份、三章及反向返回，不用按钮或程序跳转代替阅读。`test_focus_gate.py` 专门检查入口前后几像素的小幅滚动：播放器只能忽略时间戳的微秒级舍入，不能把入口前后几毫秒视为同一位置，否则章节会一直等待尚未显示的聚焦画面。Q2 的纸片入场位置限制在地图与第二图的交接边界之前；`test_year_wheel.py` 在不同窗口尺寸下检查入场后先遍历地图年份，再进入第二图。

等待章节入场时，影片直接定位到配置中的聚焦时刻，文档的滚动位置只负责页面停靠。这样在 125%／150% 等缩放下，即使物理像素取整让 `scrollY` 落在入口前一点，也能显示 Q3 的最后一帧。等待时反向滚轮、触控或键盘可取消入场并退回原来一侧；迟到的影片帧不能重新打开已取消的章节。缩放与取消检查分别由 `test_scaled_focus.py` 和 `test_pending_focus_cancel.py` 覆盖；完整滚动测试可通过 `STATIONARY_DEVICE_SCALE=1.25` 检查缩放后的像素取整。这些是 Chromium 的物理缩放测试，仍不等同于 Windows 实机浏览器缩放验收。

嵌入模式的 Q1 明确消费可取消的纵向 wheel，优先滚动指针下的局部区域，再滚动章节文档；保留小数像素、横向滚动和表单控件的行为。外层仅在实际命中当前问题 iframe 时补发误留在外层的滚轮输入，先由实际指针位置的图表处理，再补上未被消费的文档滚动；Q3 的内嵌地区页面也沿原路接收。Q2/Q3 继续使用各自的图表交互。Q3 正向入口自动播放约 1.2 秒的窗户放大与淡出，然后接上太阳与月亮、研究问句，再进入图表；没有等待再次滚动的静止窗户停点；减少动态模式直接显示问句。独立打开 Q3 页面仍保留原窗户入口。

向上到达章节顶部后，小幅滚动也会直接返回影片，不再要求在 220ms 内累计 48px；Q2 顶部的图表年份快捷滚轮不能抢占返回操作，但局部滚动区域及表单仍优先。Q3 的日月动画和问题标题处上滑直接回到影片；从图表顶部返回时，先到问题标题，再退出。反向专项检查覆盖短促轻扫、连续小幅滚动和外层事件转交，避免仅用大幅滚轮掩盖触控板问题。

阅读器使用普通 fixed 文档层，通过 `dialog.show()` 保留 `.open` 与关闭生命周期，但不进入原生 modal top layer。页面背景的 `inert` 状态会保存和恢复，父页面处理 Escape，同源 iframe 的首尾 Tab 在阅读层内循环；中间控件保持原有键盘行为。缓存页面保留真实视口尺寸，非当前 iframe 移到阅读区域外并裁剪，不与当前页面重叠；只有顶栏淡入，整段 iframe 内容不做透明度动画。重新进入时先恢复当前页面的位置，下一动画帧完成布局后再发送滚动入口。

Q2 在激活和重新进入时清除旧转场，按当前滚动位置立即更新显示；只在短转场中变形，阅读时 `#story` 与纸面背景的 `translate/scale` 真正恢复为 `none`。视觉检查区分主体和 body 直属 fixed tooltip：先检查图表和卡片，再真实悬停两个季度，图表像素统计剔除 tooltip 区域，并对比首次反向进入与退出后再次进入。截图检查需 Pillow。Safari 的原生输入与绘制仍需实机验收。

阅读容器必须使用 `overflow:clip`，不能只用 `overflow:hidden`：后者仍可被焦点恢复或 `scrollIntoView()` 横向滚动，把当前问题整个卷出显示区，留下顶栏和深色背景。非当前 iframe 停在左侧，避免为不支持 `clip` 的旧浏览器增加正向可滚动宽度。`test_reader_surface.py` 检查隐藏页面的定位请求和容器滚动请求均不能移走当前页面，并验证真实图表像素持续显示。

`reader-diagnostics.js` 默认立即退出、不记录状态。仅本机预览带 `?reader-debug=1` 时，向同源的 `/__reader_diagnostics` 发送显示与滚动状态、公开数据选项、浏览器版本和脚本错误；配套预览服务器把最近记录保存在包目录 `Preview-Diagnostics.json`，不会上传到外部。不读取其他标签页、历史、Cookie 或个人表单输入。普通静态服务器没有这个专用接口，不应开启此参数。

Q2 的第七幕直接在原滚动图上探索 CMA 和时段，不再嵌入独立 explorer。Q3 地区分析按最新季度、疫情后、疫情中、疫情前、全部年份推进；每个时段依次读地图、排名和失业背景。读完全部年份的最后一图才返回影片；反向进入也从这里开始。时段按钮保留当前图，地区选择在各图之间延续。
