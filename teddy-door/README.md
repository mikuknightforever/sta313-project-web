# 泰迪熊的地图：动画播放入口

这个页面现在用预制 MP4 展示画面。滚动控制视频时间，网页单独管理标题、按钮、章节和末尾地图。正式入口不加载 WebGL，也不在浏览器中计算三维场景。

当前素材是 **8 秒的临时几何动画**，只用于验证播放和交互，不是最终 Blender 成片。横版 960×540、竖版 540×960；24 fps、H.264/yuv420p，无音轨，支持前后滚动定位。所有占位素材合计约 0.8 MB。

## 打开页面

**Mac / Safari：** 解压整个预览包后，双击根目录的 `Preview-Safari.command`。它只启动本地预览服务，并在 Safari 中打开；自动选择空闲端口，不会占用或关闭原有 Demo。需要 Python 3.9+，无需安装其他依赖。保持终端窗口开启，按 Control+C 停止。

如果系统不能直接执行 `.command`，可在终端输入 `bash `（末尾有空格），把该文件拖入终端，再按回车。

在仓库根目录运行：

```bash
python3 static_server.py 8765
```

然后打开 <http://localhost:8765/teddy-door/>。也可以使用原有本地启动器的 8765 静态服务。页面不需要安装 Node、React 或运行 Blender。这里的 `static_server.py` 支持视频定位所需的 HTTP Range；不要换回不支持 Range 的 `python -m http.server`。

## 正式动画完成后怎样替换

1. 将正式视频、封面和关键静帧放进 `media/`，建议使用新文件名以免旧缓存影响预览。
2. 编辑 **`playback-config.js`** 中 `media.landscape` 和 `media.portrait` 的 `src`、`poster`、`width`、`height`、`stills`。没有竖版时将 `portrait` 设置为 `null`；网页会完整显示横版，不裁掉画面。
3. 将 `clip.frameRate` 改成实际帧率。`startSeconds` / `endSeconds` 可以去掉片头片尾；`endSeconds: null` 自动使用视频时长减一帧，不需要把 8 秒写进播放器。
4. 根据正式动画调整 `timeline.enter`（进入按钮）、`timeline.unfold`（展开章节）、`timeline.map`（地图章节）和 `timeline.introFade`。它们都是有效片段的 **0–1 比例**：比例 = `(时间点 - startSeconds) / (有效结束时间 - startSeconds)`。
5. 更新 `staticSteps` 的触发位置与对应静帧。`at` 是滚动到哪里切换，`progress` 是该静帧代表的动画位置，`still` 对应素材里的键。这些画面供减少动态效果和视频失败时使用。
6. 更新 `endImage` 的图片和布局，使其与视频最后的地图一致。如果正式动画没有独立地图图片，直接设为 `null`，页面保留视频末尾画面。当前末图也是临时素材，不会自动换成正式地图。
7. 将 `placeholder` 改为 `false`，隐藏“占位动画预览”标签。

这些替换集中在配置和素材目录，不需要修改 `story.js`、`player.js` 或重新构建网站。标题、按钮和导航保留为 HTML，不用烘焙到视频里。

### 素材与托管建议

- 默认使用无音轨 MP4，H.264、yuv420p、faststart。滚动式浏览没有固定播放速度，因此本实现不播放音轨，也不自动播放视频。
- 保持较短关键帧间隔有助于快速前后定位；具体画质和体积在拿到正式素材后实测。占位片的流畅表现不代表正式大文件一定相同。
- 横版和竖版应有对应的叙事时间点。网页按归一化进度换源；两个版本若节奏不同，应先在剪辑中对齐。
- 画面使用 contain 完整显示；屏幕比例不同时会保留暖色留边，不会用 cover 裁掉主体。视频元数据加载后更新真实宽高。
- 托管需正确返回 `video/mp4` 并支持 HTTP Range（字节分段请求），否则部分浏览器无法定位。远程素材应使用 HTTPS，并确保该部署有读取权限。
- 如需静态模式，最好提供四张匹配的静帧。遗漏某项时使用该版封面；末图加载失败时保留视频画面。

## 实现分工

| 文件 | 职责 |
| --- | --- |
| `playback-config.js` | 素材、播放区间、章节与静帧配置 |
| `player.js` | 视频元数据、串行 seek、最后目标优先、加载/解码失败与重试生命周期 |
| `story.js` | 滚动、按钮、横竖版切换、章节、静态模式和末图 |
| `index.html` / `style.css` | 语义化页面和响应式布局 |
| `media/` | 可替换的预制视频、封面、关键静帧和地图 |
| `tools/make-placeholder.py` | 可选的离线占位素材生成器；不随网页执行 |
| `scene.js` / `renderer.js` / `assets/map-art.js` | 保留的旧场景源码与美术资产；正式入口不加载 |

`requestVideoFrameCallback` 辅助确定已经呈现的帧；暂停视频的 seek 队列由 `seeked` 完成，不依赖不断播放。15 秒内无法完成加载或定位时切到静态模式，并提供手动重试。横竖版、重试和动态偏好切换会取消旧加载的回调。

## 验证

需要 Python Playwright 和可用 Chromium。启动上面的静态服务后运行：

```bash
python3 teddy-door/tests/test_playback.py
```

该脚本检查实际视频定位、正反向滚动、按钮、移动布局、静态模式以及失败/重试。正式 Blender 素材接入后仍需在目标设备上验证画质、下载时间与拖动表现，尤其是 iOS Safari。

只在需要重新生成临时素材时运行以下命令（依赖 Pillow 和带 libx264 的 ffmpeg）：

```bash
python3 teddy-door/tools/make-placeholder.py
```

此命令只覆盖 `media/placeholder-*`，不会生成或替代正式 Blender 动画。
