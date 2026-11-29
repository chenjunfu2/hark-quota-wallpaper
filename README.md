# Hark 额度与壁纸（精简版）

从 `hark-switch 1.10.2` 的构建产物中重写出的只读版本。只做三件事：

1. 查看**当前登录账号**的额度（每日 / 额度池）。
2. 查看**当前登录账号**的项目列表。
3. 在 hark.com 页面内显示额度悬浮窗，并提供页面壁纸。

**不包含**：账号池、账号切换、清理登录、密码保存、自动续期、验证码自动化、多账号额度查询、登录信息导入/导出。

原版目录未改动，本目录可独立加载，也可随时删除。

## 与原版的对照

| 能力 | 原版 1.10.2 | 本版 |
|---|---|---|
| 当前账号额度 | ✅ | ✅ |
| 页面额度悬浮窗 | ✅（491 KB React 产物） | ✅（约 15 KB 原生脚本，同消息协议） |
| 项目列表 | ✅（按账号池逐账号） | ✅（仅当前账号） |
| 壁纸（必应/URL/上传/纯色/收藏轮播） | ✅（无纯色） | ✅ |
| 修改 Hark 内容样式（代码换行/宽度） | ❌ | ✅（可选） |
| 账号池 / 导入 / 导出 | ✅ | ❌ 移除 |
| 账号切换 / 清理登录 / 回滚 | ✅ | ❌ 移除 |
| 保存密码 / 密码续期 | ✅ | ❌ 移除 |
| Cloudflare 验证码自动点击 | ✅（`chrome.debugger`） | ❌ 移除 |
| 改写创建项目时区 | ✅（默认开启） | ❌ 移除 |
| 强制 SkyRoot 背景时间 | ✅ | ❌ 移除 |
| 旧请求等待（`webRequest`） | ✅ | ❌ 移除 |
| 悬浮窗样式切换（edgeRings/classic） | ✅ | ❌ 移除 |

## 体积

| 项目 | 原版 | 本版 |
|---|---|---|
| 扩展总大小 | 约 1.57 MB | **约 119 KB** |
| 页面悬浮窗 | 491 KB（React + ReactDOM + Tailwind + radix） | 约 15 KB（原生 JS/CSS） |
| UI 第三方依赖 | 有（附 111 KB 许可证文件） | 无 |

## 权限对照

| 权限 | 原版 | 本版 | 用途 |
|---|---|---|---|
| `storage` | ✅ | ✅ | 额度/项目缓存、壁纸设置、悬浮窗位置 |
| `cookies` | ✅ | ✅ | 仅用于判断当前账号是否变化（SHA-256 指纹） |
| `tabs` | ✅ | ✅ | 向 Hark 页广播额度更新、悬浮窗打开弹窗 |
| `alarms` | ✅ | ✅ | 必应每日壁纸、额度自动刷新 |
| `unlimitedStorage` | ✅ | ✅ | 本地上传壁纸（data URL） |
| `debugger` | ✅ | **移除** | 原用于自动点击验证码 |
| `webRequest` | ✅ | **移除** | 原用于切换时等待旧请求 |
| `browsingData` | ✅ | **移除** | 原用于清理 Hark Service Worker |
| `declarativeNetRequestWithHostAccess` | ✅ | **移除** | 原用于多账号伪造 Cookie 查询 |
| `clipboardWrite` | ✅ | **移除** | 原用于导出登录信息 |

host 权限只保留 `hark.com` / `*.hark.com`、`cn.bing.com`、`wallhaven.cc`。

## 文件结构

```
slim/
├── manifest.json        最小权限清单
├── background.js        额度/项目读取、悬浮窗协议、壁纸定时刷新
├── quota-observer.js    hark.com MAIN world 只读观察器（不改写任何请求）
├── quota-format.js      悬浮窗纯格式化函数（可单测）
├── quota-widget.js      页面额度悬浮窗（原生实现）
├── hark-content.css     Hark 页面内容样式（代码块不换行）
├── hark-content.js      代码块不换行的内联兜底
├── wallpaper.js         壁纸绘制（原版基础上新增纯色模式）
├── wallpaper.css        原版壁纸样式（原样保留）
├── options.html         设置页：当前账号额度/项目 + 壁纸
├── options.css
├── options.js
├── popup.html           弹窗：当前账号额度
├── popup.css
├── popup.js
└── icons/               原版图标
```

## 加载

1. 打开 `chrome://extensions`，开启“开发者模式”。
2. 点击“加载已解压的扩展程序”，选择本 `slim/` 目录。
3. 在 hark.com 登录后，点扩展图标或打开“扩展程序选项”即可看到额度与壁纸设置。
4. 如果同时安装了原版，请先停用/卸载原版，避免两个悬浮窗重复注入。

## 悬浮窗

- 位置：默认右下角，可拖拽；位置存于 `chrome.storage.local` 的 `hark-quota-widget-position`。
- 内容：标题栏固定显示“额度”（账号邮箱放在悬停提示里）、每日/额度池余量与进度条、重置倒计时、读取时间、刷新按钮。
- 交互：点 `−`/`+` 折叠展开；`Alt+Q` 打开扩展弹窗。
- 折叠：标题栏右侧 `−` 折叠成一行，卡片宽度收缩到内容宽（绿点 + “额度” + 按钮），展开后恢复 260 px。早期版本里标题栏的拖拽捕获会吞掉按钮的点击，现在按钮上不再启动拖拽。
- 数据来源：先请求后台 `page-quota`，之后由 `quota-observer.js` 的页面观察事件增量更新；与设置页、弹窗共用同一份缓存。
- 视觉与原版不同（原版是 React/Tailwind 组件），功能范围以本文件所列为准。

## 背景与壁纸

设置页提供六种模式：

| 模式 | 说明 |
|---|---|
| 关闭 | 不绘制，保留 Hark 自己的背景 |
| 必应每日 | 后台每小时检查并缓存当日必应图 |
| 自定义网址 | 填任意 http(s) 图片直链 |
| 本地上传 | 选本地图片，读成 data URL 存 `hark-switch.wallpaper-upload`（≤ 15 MB） |
| 纯色 | 选一个颜色直接铺在页面背后；调暗滑块会叠加一层黑色遮罩 |
| 收藏轮播 | 从 Wallhaven 搜索并收藏，按 每次加载 / 每小时 / 每天 轮换 |

关于“上传”：原版和本版都不会把图片传到服务器。上传是本地 `FileReader` → data URL 存进 `chrome.storage.local`（依赖 `unlimitedStorage`），只在当前浏览器生效；想换机器需要重新选图。

## 内容显示

原版没有修改 Hark 的文本渲染；截图里的窄卡片和代码块强制换行都来自 Hark 站点自身。本版用两层覆盖：

- `hark-content.css` / `hark-content.js`：代码块不换行、横向滚动，并显式绘制 8px 横向滚动条（Hark 全局隐藏了滚动条，否则超长代码看起来像被裁切）。
- `hark-content.js` 在页面样式之后注入 `<style>`，同特异性 `!important` 才能压过站点样式：
  - 打开卡片宽度：真正限制它的是外层容器 `[data-testid="summary-reader"]`（Hark 固定 ~720px），只改内层 `._1v8i1ba8` 会“改大无效、改小一圈白边”。现在把 reader 的 `width` / `max-width` 设成“打开卡片宽度”（上限 92vw），内层 `._1v8i1ba8` 用 `width: 100%`。
  - 圆角面：每块（气泡、摘要卡、打开的卡片）的圆角底色都由 `[data-continuous-fill]` + `clip-path: path("M 36.688 0 …")` 绘制，那条路径是按**生成那一刻的尺寸**写死的。Hark 挂载时重写整个 `style` 属性，会把内联覆盖冲掉，于是它那条按挂载瞬间尺寸生成的路径重新生效——表现为圆角大得像火腿肠、卡片四角漏白缝。所以改成**样式表规则 + CSS 变量**：注入样式里写 `clip-path: inset(0 round var(--hark-shape-radius, 36.688px)) !important`（内联不带 `!important` 永远输给样式表 `!important`，Hark 怎么重写都盖不掉），半径由 `applyFillShapes()` 从原路径的 `M` 坐标里读出后写到 `--hark-shape-radius`，同时清掉旧版本留下的内联 `inset(...)`。另外首屏后再补跑几次 `scan()`（250/700/1500/3000ms 和 `load` 后 200ms），因为 Hark 是 `document_idle` 之后才挂载 React 的。
  - 界面配色：**侧栏、侧栏对话、用户气泡、AI 气泡、卡片、卡片摘要**六组，各自可设底色、透明度、文字颜色。侧栏对话作用于左侧项目列表项 `[data-project-id]`；“卡片”是打开后的详情卡片（`._1v8i1ba8`），“卡片摘要”是摘要卡片 `[data-testid="summary-card"]`（`data-artifact-card` / `aria-label="打开摘要"`），底色改它的 `data-continuous-fill` 圆角层。气泡底色同样直接改 `[data-continuous-fill]`；AI 规则用 `:not(._1rkfhlb7 *)` 排除用户行。文字颜色默认跟随 Hark，只有设置后才会内联覆盖，代码块保留高亮。侧栏字号 13px、条目高 30px（参考 DeepSeek），条目按钮用 flex + `align-items: center` 垂直居中（单行和多行都对齐）。
  - 布局：设置页可手动调**聊天区宽度**、**打开卡片宽度**、**输入框宽度**、**气泡/摘要宽度**（默认 960 / 960 / 0 / 100%，输入框 0 表示跟随聊天区宽度，百分比相对聊天区宽度），输入即保存（200ms 防抖），无需刷新页面。聊天列宽度**不用样式表选择器**：Hark 的布局类名是 hash（`_160s5a30` 这类）且会随版本变，此前按 `[data-testid="chat-column"]` 写的规则一条都没匹配上。现在改为运行时发现——只从输入框上方那一层向上走，直到“同时包含侧栏的那个祖先”为止（只探测输入框，不去探测消息：消息所在的行本身要被后面的步骤撑开，一旦它进了“布局栈”集合就会被跳过，这正是消息块一直不跟着变宽的原因），这条链就是聊天列布局栈，把每层 `width` 内联成目标值（`!important`），最外层 `margin-inline: auto` 居中（父级是横向 flex 时才补 `flex: 0 0 <宽度>`，纵向 flex 下 flex-basis 会变成高度，所以跳过），再往上的祖先只放开 `max-width` 并设 `width: 100%`。输入框自己不在栈里：栈从 `[data-composer-glass]` 的**父级**开始算，真正设宽的是“同时含按钮、且不含消息气泡的那个祖先行”，玻璃框改成 `width: 100%` 跟随——只改玻璃框会让占位文字和 +/麦克风按钮留在原地。导航/改窗口大小后由 MutationObserver 与 resize 重跑。目标值超过窗口宽度时自动夹到窗口宽。
  - 气泡/摘要宽度：**Hark 没有给气泡和摘要卡提供 `data-testid`**（实测页面上只有 `chat-column` / `message-list` / `chat-input` / `send-button` / `projects-column` 这几个），所以改为按结构发现：所有圆角面都由 `[data-continuous-fill]` 绘制，**它的父元素就是那块气泡/卡片本身**。`messageBlocks()` 取这些父元素，排除侧栏内的、包含输入框的（发送区）、`data-testid="summary-reader"`（打开卡片另有设置）以及嵌套在其他块里的（卡片在气泡内就跟随气泡）。然后分三步：① 把每块到 `[data-testid="message-list"]` 之间的**每一层**都设成 `width: 100%` + `max-width: none`（不设层数上限——之前限制 6 层，结果漏掉的那一层把整条链卡在 764px，块再按列宽 1020 写就把右边顶出去被裁）；② **先测量**每块直接父级的真实宽度（它已经是 100%，量出来就是真正的可用宽度，列 1020 时实测 764 或 988 都见过）；③ 给块写 `父级实测宽度 × 百分比` 的显式像素宽度，父级是横向 flex 时同时写 `flex: 0 0 <px>`（`flex-grow` 项会忽略 `width`）。因为宽度完全来自实测的父级，块**永远不会超出容器**；100% 即铺满可用宽度，调小按比例留白；**只改宽度**，字号、行高不动，高度仍由内容换行决定。
  - 发送区：底色、透明度、文字色、描边色可单独设置。背景涂在 `[data-composer-glass] [data-continuous-fill]`，1px 描边涂在 `[data-continuous-stroke]`，外框保持 Hark 的圆角路径。
  - 页面：可勾选“固定天空时间”（默认开启），通过 hook `window.hark` 的 `setLive / setHour / setTimeFlow` 把背景固定在指定时刻，禁止昼夜自动变化。
- 识别规则：`<pre>`、`whitespace-pre*` / `break-all` 类名、或计算样式已是保留换行的多行元素；对它们及其内部 `code/span` 写 `white-space: pre` + `overflow-x: auto`。输入框和侧栏不受影响。

这是对 Hark 页面样式的覆盖，站点改版后选择器可能失效；失效时删掉 `hark-content.css` / `hark-content.js`（或把 manifest 里那条 content script 去掉）即可恢复原样。

## 验证

- `node --check` 通过全部 8 个 JS 文件。
- 静态一致性脚本通过：manifest 引用齐全；权限与代码使用一致；页面/悬浮窗发送的消息类型均被后台允许；后台广播的两个类型都有监听；壁纸存储键在设置页、后台、内容脚本之间一致；已移除能力（`debugger`、`webRequest`、`browsingData`、DNR、账号池、续期、切回上一账号快捷键、React 产物）在全部源码中不出现。
- `quota-format.js` 单测通过（余量折算、进度比例、低额/耗尽样式、不限额、未知、倒计时、时间格式）。
- 后台 mock `chrome` + mock `fetch` 冒烟通过（10 项）：加载、悬浮窗强制刷新、非活动标签不发请求、设置页/弹窗额度读取、项目缓存与刷新、非法来源拒绝、越权消息拒绝、`Alt+Q`、必应每日壁纸缓存。
- 悬浮窗冒烟通过（含内容修复）：挂载与结构、首查、observer 投影转发、`reply` 活动上报、陈旧事件丢弃、可见性广播、`Alt+Q` 与裸 `Q` 的区分、折叠按钮不被拖拽吞掉、代码块写入内联 `!important`。
- 壁纸 mock 冒烟通过：纯色模式铺 `backgroundColor` 且不加载图片；切回“关闭”时移除壁纸层。
- 内容修复冒烟通过：代码块写入内联 `!important`；宽度改为运行时发现式，mock DOM 下 33 项断言通过（消息行/列表/包装栈/主区/输入行全部撑到目标宽度、发送框改为跟随输入行、侧栏与侧栏所在行不动、最外层居中、纵向 flex 父级不写 flex-basis、输入框独立宽度且不超过聊天区、按 `[data-continuous-fill]` 找到气泡块并排除嵌套卡片与发送区、行先撑满/量宽/必要时钉住再按百分比取像素宽、横向 flex 子项同时写 flex basis）；项目页标记 `data-hark-project`；侧栏/卡片底色与文字色变量写入 `<html>`。
- 内容脚本在改动宽度时会向控制台打两行诊断：一行是“实际容器链”（每层实测宽度），一行是“页面 testid”清单——Hark 改版换掉 `data-testid` 时，看这行就知道新名字是什么。
- 真实 Chrome headless 加载未能在本机沙箱完成（Chrome 启动被拒绝访问、调试端口不可达），需在本机浏览器里做一次最终验收。

## 注意

- 本版只读，不写入任何 Hark 数据；但额度/项目请求仍以当前浏览器登录身份发出。
- 壁纸数据只存在本机 `chrome.storage.local`；Wallhaven 缩略图由扩展页直接加载。
- 如需还原全部功能，请使用原目录（未改动）。
