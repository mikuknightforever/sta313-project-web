# 泰迪熊的地图：Blender 成片播放入口

顶部“疫情与保障”和窗户场景中的入口会打开全屏 Q1 阅读层，包含已选定的三张图。Q1 在单个同源 iframe 内独立滚动，关闭或按 Escape 返回原镜头与入口焦点；再次打开保留 Q1 阅读进度。该接入层位于 `q1-reader.js`，不修改影片或播放器。直接页面、构建和检查见 [Q1](../q1/README.md)。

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

最后可显示帧位于 14.96 秒。页面不会循环，向上滚动可沿原片倒回；“开始探索”定位到 1 秒，“回到开场”返回首帧。标题在前 0.72 秒内淡出。滚动距离为 5.4 个屏幕高度，章节比例统一按时间 / 14.96 计算。

成片里的地图已摊开，因此当前章节为“靠近地图”，没有额外制作展开动作。旧占位地图叠图已关闭，直接显示成片的透视地图。开场、地图、两次退回、全家福、窗户等静帧均从成片提取，供减少动态效果和视频加载失败时使用。

## 手机与桌面

目前只使用这份横版成片。手机和桌面均用 contain 保持完整画面，不裁掉地图、相框或窗户；比例不同处保留页面背景。旋转屏幕会保留滚动进度。若以后提供对应竖版，可在配置的 `media.portrait` 中添加。

## 打开预览

**Mac / Safari：** 解压完整预览包后，双击根目录的 `Preview-Safari.command`。启动器需要 Python 3.9+，会选择空闲端口并打开 Safari。保持终端开启，按 Control+C 停止。若不能直接执行，在终端输入 `bash ` 后拖入该文件并回车。

在仓库根目录也可运行：

```bash
python3 static_server.py 8765
```

然后打开 <http://localhost:8765/teddy-door/>。此服务支持视频定位需要的 HTTP Range；普通 `python -m http.server` 不能替代它。页面无需 Node 或 Blender。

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
- `index.html` / `style.css`：页面内容与布局。
- `media/toronto-*`：成片播放版、静帧及源数据记录。

启动上面的 Range 服务后运行（需要 Python Playwright 和 Chromium）：

```bash
python3 teddy-door/tests/test_playback.py
```

验证真实成片元数据、各章节的正反向定位、连续快速滚动、按钮、手机完整画面及旋转、减少动态效果、失败重试、可配置裁片和替换时长。浏览器自动化使用 Chromium；Safari 启动入口供 Mac 本机预览。
