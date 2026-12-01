# STA313 网页代码 / Website Source

## 动画播放入口

`teddy-door/` 已接入用户提供的 15 秒 Blender 成片（1080p、25 fps），滚动沿“客厅 → 桌面地图 → 退回 → 全家福 → 退回 → 窗户停止”推进。网页使用短关键帧间隔的播放版，手机完整显示横版画面。启动静态服务后访问 `/teddy-door/`；Mac 可双击 `Preview-Safari.command`。素材替换只需修改 `teddy-door/playback-config.js` 和媒体文件，详见 [播放页面与素材替换说明](teddy-door/README.md)。下方四条技术路线 Demo 保持独立。

## Q1 数据章节

动画页及 Q1 的展示文案均为英文。向下滚动至全家福聚焦画面（约 7.8 秒）后，页面自动淡入全屏 Q1 阅读层；顶部的 “Skip to Q1” 也会先定位到该画面，再进入 Q1。三图依次采用修改后的指数差异面积图、带同比径向刻度的连续圆形树、电影感收入与 MBM 缺口图。阅读层独立滚动，关闭后返回全家福，可继续后面的镜头，且不会立即重复进入；回退至靠近全家福之前才会重新启用自动入场。再次打开保留阅读位置与选择。也可直接访问 `/q1/`，或下载 `q1/standalone.html` 离线查看三图。构建与测试见 [Q1 接入说明](q1/README.md)。

此前的 [`q1-cinematic/`](q1-cinematic/README.md) 作为设计探索归档保留；当前选定并接入动画的版本位于 [`q1/`](q1/README.md)。

本仓库是 STA313 小组项目的网页代码仓库，当前保留四种建站路线的 Demo，另将四套新配色一起呈现为八个展示项，供比较、选型与后续开发。尚未选定最终框架，也未发布最终项目网站。

This repository holds the STA313 project's website source. The current version contains four working routes plus four palette alternatives, presented as eight gallery entries; the final framework and project website have not yet been finalized.

- 项目文档与协作 / Project documentation: [sta313-project-docs](https://github.com/mikuknightforever/sta313-project-docs).
- 教师课程数据 / Instructor's course datasets: [docs 仓库 datasets 目录](https://github.com/mikuknightforever/sta313-project-docs/tree/main/datasets).

四份真实实现，使用相同的 90 所虚构学校数据与 Plotly 图表。数据是固定随机种子生成的演示素材，不是课程原始数据或真实研究结果。

All four demos use the same 90 synthetic schools and Plotly charts. The synthetic example data are separate from the real course datasets linked above.

2026-11-12：用户已排除 Quarto。当前候选为原生 HTML/CSS/JavaScript、React、Shiny for Python 与 Streamlit；此前版本保留在 Git 历史提交 `777ce98`。

Quarto was removed from consideration on 2026-11-12. Its previous implementation remains available in Git history at `777ce98`.

## 获取代码 / Get the Code

```bash
git clone https://github.com/mikuknightforever/sta313-project-web.git
cd sta313-project-web
bash Start-Demos.command
```

也可通过 GitHub 的 Code → Download ZIP 下载并解压。私有仓库需要有相应访问权限。

Alternatively, use GitHub's Code → Download ZIP and extract the folder. Access to a private repository requires the appropriate GitHub permissions.

## 设计更新 / Visual design update

2026-11-12：依据设计知识库重新设计四套 Demo，分别采用暖纸色杂志专题、浅色探索工作台、玉石绿研究实验室、冷蓝色数据简报。各路线保留相同的合成数据与统计口径，重新组织字体、配色、导航、筛选与图文关系。布局和视觉风格可以迁移到其他框架，并不代表框架的视觉上限。

On 2026-11-12, the four demos were redesigned as an editorial feature, a light exploration workspace, a research lab, and a data brief. They retain the same synthetic data and statistical definitions. See [DESIGN.md](DESIGN.md) for design decisions, references, and validation scope.

## 先看视觉效果

2026-11-14：接下来重点细化 **暖纸色杂志专题、冰蓝雾灰、雾紫杏白**。首页与本地入口默认展示“重点三套”，可切换“全部八套”。[打开重点三套对比](deliverables/重点三套配色对比.html) · [查看高清总图](deliverables/重点三套配色总览.png)。这次确定的是优先配色范围，尚未确定最终配色或框架。

八套完整归档见 [八套设计高清对比](deliverables/八套设计高清对比.html)，或直接看 [八套高清总览 PNG](deliverables/八套设计高清总览.png)。01–04 是原来的四套页面，05–08 是新增配色，全部完整展示。点击任意截图可以放大、切换上一套 / 下一套、查看原图尺寸并下载 PNG；支持桌面 / 手机切换。

桌面截图重新以 2× 像素密度渲染，宽 **2880 px**；手机截图宽 **780 px**。总览 PNG 宽 **3840 px**。02 与 05 同为暖白鼠尾草，分别保留在页面组与配色组；当前仍是四条技术路线。

仅替换原来四套设计中深紫色的 React 工作台；原生专题、Shiny 实验室、Streamlit 简报保持原设计。另保留 [四套浅色配色对比](deliverables/浅色配色对比.html)：暖白鼠尾草（默认）、冰蓝雾灰、雾紫杏白、奶油黄绿，使用同一 React 页面比较。对比页可离线打开；进入 React 后点击“页面配色”即可切换，保留当前筛选与视图。所选方案记录在页面 URL 中，刷新后保留。

Only the original dark purple React workspace changes; the other three designs remain intact. Four light alternatives share the same React layout. The picker preserves filters and views; the URL retains the chosen palette on reload.

打开 `deliverables/四种建站路线对比.html`。无需安装依赖，可以选择路线、桌面 / 手机截图、两种并排比较或四种总览。比较页里的页面截图不执行数据筛选。

下面两份文件可直接用浏览器打开，支持真实数据交互，无需 Python：

- `deliverables/01-native.html` — 原生 HTML/CSS/JavaScript 专题页。
- `deliverables/02-react.html` — 真实 React 组件与联动状态。

Shiny 与 Streamlit 的截图来自真实应用。要操作它们，请按下文运行；本次未部署网站。

## macOS 本地启动（推荐）

1. 克隆仓库，或解压整个 ZIP，保持文件夹结构。不要只拖出启动文件。
2. Mac 需要 Python 3.11+，推荐 Python 3.12；没有 Python 时可从 https://www.python.org/downloads/ 安装。
3. 双击 `Start-Demos.command`。如果系统不能直接打开它，在终端输入 `bash `（末尾一个空格），把该文件拖入终端，按回车。
4. 首次启动会联网，在本目录 `.demo-venv` 中安装依赖；不改动系统 Python。之后复用该环境。
5. 等待浏览器自动打开 `http://127.0.0.1:8765/local.html`。总览展示八套；点击“打开交互页”进入相应 Demo。

保持终端窗口开启，在终端按 Control+C 关闭全部服务。退出浏览器不会关闭服务。本地启动不需要 Node.js 或 R。

启动前会检查 8765、8767、8768 三个端口；占用时会报错，不会关闭其他程序。详细日志在 `.local-logs`。

启动器会解析 Python 快捷链接的真实路径，在 macOS 上用符号链接创建虚拟环境，并验证标准库是否可导入。如果旧 `.demo-venv` 已损坏，会先改名为 `.demo-venv.backup-时间戳` 保留，再重建。无需手动删除环境，也无需改动系统 Python。

## 手动运行全部 Demo

需要 Python 3.11+。在本目录执行：

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.runtime.txt
python serve.py --open-browser
```

Windows 激活虚拟环境用 `.venv\Scripts\activate`。运行后打开：

- 本地入口：`http://127.0.0.1:8765/local.html`
- 浅色配色：`http://127.0.0.1:8765/palettes.html`
- 八套高清总览：`http://127.0.0.1:8765/`
- 原生前端：`http://127.0.0.1:8765/native/`
- React：`http://127.0.0.1:8765/react/`
- Shiny：`http://127.0.0.1:8767/`
- Streamlit：`http://127.0.0.1:8768/`

在八套总览中点击“打开交互页”即可进入对应应用。Ctrl+C 停止所有 Demo 服务。

React 已附构建产物，查看时不需要重新构建。修改 React 源码后运行 `npm ci`、`npm run build`。

## 文件对应

| 路线 | 主要源码 | 本例页面组织 |
| --- | --- | --- |
| 原生前端 | `native/index.html`、`native/style.css` | 叙事开场、图表、解释 |
| React | `react/app.jsx`、`react/style.css` | 多视图工作台 |
| Shiny for Python | `shiny/app.py`、`assets/shiny.css` | 响应式筛选与分析输出 |
| Streamlit | `streamlit/app.py`、`assets/streamlit.css` | Python 数据应用 |

共享数据在 `assets/data.json`，浏览器图表函数在 `assets/charts.js`，Python 分析函数在 `analysis.py`。Shiny 采用 Python 版，未使用 R。

本例的卡片、侧栏、留白和字号是设计选择，不是各框架的固定外观；不能仅凭这四张页面认定某个框架必然更美观。

## 验证与重新生成

`verification.json` 记录 demo 的浏览器验证；`verify.py` 检查区域筛选、重置、主要视图，并生成桌面与手机截图。需要 Playwright 和 Chromium，脚本中的浏览器可执行路径按本机修改。

`test_launcher.py` 覆盖便携 Python 快捷链接、标准库路径丢失、损坏环境备份与重建。可运行 `python3 -m unittest test_launcher -v`。这些回归检查在 Linux 云端环境完成，macOS 本机运行结果仍需实际确认。

`verify_palettes.py` 检查四套配色的桌面 / 手机布局、切换状态、键盘操作与指定颜色对比度，并更新配色截图；随后运行 `package_palettes.py` 更新配色对比页，再运行 `verify_delivery.py` 验证离线页面并生成两张总览图。结果见 `palette-verification.json`。

`build_demos.py` 是初始示例生成器，再次运行会覆盖示例源码。完成构建与截图后，`package_demos.py` 更新离线比较页与两个独立 HTML 文件。

`package_gallery.py` 生成 `index.html`、`local.html` 与八套离线对比页；`verify_gallery.py` 检查八项顺序、原图分辨率、放大与键盘操作、下载文件一致性、手机布局，并输出高清总览 PNG。记录见 `gallery-verification.json`。
