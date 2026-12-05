# 通用雾面玻璃按钮实例

独立的 HTML / CSS / JavaScript 示例，不依赖 Q1、Q2、Q3 的页面或数据，不修改任何章节。无需构建工具、框架、字体服务或第三方库。

## 预览

在 web 仓库根目录运行：

```sh
python3 static_server.py 8768 --bind 127.0.0.1
```

打开 `http://127.0.0.1:8768/examples/frosted-glass-buttons/`。
也可以直接用浏览器打开此目录的 `index.html`。

## 在任意页面使用

只需复制 `frosted-glass.css`；`demo.css` 和 `demo.js` 只供示例页面展示使用。

```html
<link rel="stylesheet" href="frosted-glass.css">

<button type="button" class="fg-button fg-button--primary">继续</button>
<button type="button" class="fg-button">取消</button>
<button type="button" class="fg-button" disabled>暂不可用</button>

<select class="fg-select" aria-label="显示范围">
  <option>全部时间</option>
</select>
```

样式只作用于 `.fg-button`、`.fg-select` 和 `.fg-segmented`。字体和字号继承页面；不会覆盖其他按钮或图表。

## 分段选择与开关

```html
<div class="fg-segmented" role="group" aria-label="显示视图">
  <button type="button" class="fg-button" aria-pressed="true">概览</button>
  <button type="button" class="fg-button" aria-pressed="false">数据</button>
</div>

<button type="button" class="fg-button" aria-pressed="false">固定选择</button>
```

用页面自己的 JavaScript 更新 `aria-pressed` 和内容。分段选项通常只保留一个 `true`；开关按钮在 `true` / `false` 之间切换。此示例的 `demo.js` 包含两种写法。

加载时可设置 `aria-busy="true"` 并暂时禁用按钮；完成后恢复状态。此属性会显示一个与文字同色的小型加载指示。

## 自定义配色

可在 `:root` 或任意外层容器设置变量，同一页面可以有不同主题：

```css
.my-theme {
  --fg-accent: #6A507D;
  --fg-ink: #332B3B;
  --fg-tint: #EAE3F0;
  --fg-shadow-rgb: 106 80 125;
  --fg-radius: 24px;
  --fg-opacity: .86;
}
```

示例提供冰蓝、雾紫、雾粉三种浅色配色。浏览器不支持背景模糊时使用实色回退；支持键盘焦点、减少动态效果和减少透明度设置。

## 文件

- `frosted-glass.css`：可复用的组件样式。
- `index.html`：独立演示和最小用法。
- `demo.css`：仅演示页面的排版。
- `demo.js`：仅演示页面的状态切换，不发送请求。

该效果使用网页 CSS 表现雾面层次，设计思路参考 Apple 的控件材质；不包含 Apple 的原生组件或素材。
