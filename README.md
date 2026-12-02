# Hark 额度与壁纸

Chrome MV3 扩展：在 hark.com 上以只读方式查看当前登录账号的额度与项目，并提供页面内额度悬浮窗、页面壁纸和界面微调。

## 功能

- **额度**：每日额度与额度池的余量、进度、重置倒计时；设置页和工具栏弹窗都能看。
- **项目**：当前登录账号的项目列表。
- **页面悬浮窗**：常驻 hark.com 页面的额度卡片，可拖拽、可折叠，`Alt+Q` 打开工具栏弹窗。
- **侧栏折叠**：侧栏右侧边缘注入折叠按钮，收起后窗口左上角留下展开按钮；折叠状态会记住。
- **壁纸**：必应每日、自定义网址、本地上传、纯色、Wallhaven 收藏轮播，可调暗与模糊。
- **界面配色**：侧栏、侧栏对话、用户气泡、AI 气泡、卡片、卡片摘要、发送区，各自可设底色、透明度、文字颜色。
- **布局**：聊天区宽度、打开卡片宽度/高度、输入框宽度、气泡与摘要的宽度占比。
- **内容**：代码块不换行并显示横向滚动条；摘要卡片从顶到底铺满；发送区占位文字改为「请输入消息」；可固定 Hark 背景的天空时间。

## 权限

| 权限 | 用途 |
|---|---|
| `storage` | 额度/项目缓存、壁纸与界面设置、悬浮窗位置 |
| `cookies` | 仅用于判断当前登录账号是否变化（SHA-256 指纹） |
| `tabs` | 向 Hark 页广播额度更新、悬浮窗打开弹窗 |
| `alarms` | 必应每日壁纸（额度不再有定时刷新） |
| `unlimitedStorage` | 本地上传壁纸（data URL） |

host 权限只保留 `hark.com` / `*.hark.com`、`cn.bing.com`、`wallhaven.cc`。

## 文件结构

```
├── manifest.json        MV3 清单
├── background.js        额度/项目读取、悬浮窗协议、壁纸定时刷新
├── quota-observer.js    hark.com MAIN world 只读观察器（不改写任何请求）
├── quota-format.js      悬浮窗纯格式化函数（可单测）
├── quota-widget.js      页面额度悬浮窗（原生实现，无框架）
├── hark-content.css     Hark 页面内容样式（代码块不换行）
├── hark-content.js      内容/布局/配色的注入与运行时发现
├── wallpaper.js         壁纸绘制
├── wallpaper.css        壁纸样式
├── options.html         设置页：额度/项目 + 壁纸 + 界面配色 + 布局 + 页面
├── options.css
├── options.js
├── popup.html           工具栏弹窗：当前账号额度
├── popup.css
├── popup.js
└── icons/               图标
```

## 加载

1. 打开 `chrome://extensions`，开启「开发者模式」。
2. 点击「加载已解压的扩展程序」，选择本目录。
3. 在 hark.com 登录后，点扩展图标或打开「扩展程序选项」即可看到额度与壁纸设置。

## 悬浮窗

- 位置：默认右下角，可拖拽；位置存于 `chrome.storage.local` 的 `hark-quota-widget-position`。
- 内容：标题栏固定显示「额度」（账号邮箱放在悬停提示里）、每日/额度池余量与进度条、重置倒计时、读取时间、刷新按钮。
- 交互：点 `−`/`+` 折叠展开；`Alt+Q` 打开扩展弹窗。
- 折叠：标题栏右侧 `−` 折叠成一行，卡片宽度收缩到内容宽（绿点 +「额度」+ 按钮），展开后恢复 260 px。折叠状态与「欠一次读取」标记一起存 `chrome.storage.local` 的 `hark-quota-widget-state`（`{ collapsed, dirty }`），刷新页面后保持折叠。标题栏的拖拽捕获不会吞掉按钮点击。
- 位置夹取与尺寸的关系：卡片以**左上角**定位，夹取却要读当前尺寸，所以恢复顺序是「先恢复折叠状态 → `render()` → 再夹取位置」。反过来的话（先夹取）展开尺寸会把贴右边缘的折叠卡片往左挤约 190 px，看起来「位置和我实际放的不一样」。展开/折叠后立刻再夹一次，贴边展开会自动回弹到窗口内，不用先拖一下。
- 数据来源：先请求后台 `page-quota`，之后由 `quota-observer.js` 的页面观察事件增量更新；与设置页、弹窗共用同一份缓存。
- 刷新时机（扩展自己只在这三种情况下请求 `api/billing/summary`）：
  - **首次打开页面**：读一次，但只在缓存超过 60 秒（或还没有数据）时才真的请求——狂按 F5 不会每次都打接口。
  - **AI 回复结束**：`quota-observer.js` 在会话流里看到助手消息 `isStreaming` 变 false 的那一刻上报，后台读一次；同一条消息用 `replyKey` 去重，不会重复读。
  - **手动**：悬浮窗「刷新」、扩展弹窗、设置页。
  - **Hark 自己的请求**：页面自己拉 `api/billing/summary` 时，观察器会把结果镜像进缓存（不额外发请求）。
  - 其余情况一律不读：切标签页/窗口回到 Hark 只显示缓存（连「读取中…」都不再闪）。以前有两处多余流量已经删掉——只要 Hark 报告某个会话在跑就挂一个 15 分钟的 `chrome.alarms` 轮询；以及每次发送/工具调用/user-events 都打一次 `api/conversations/status` 去维护那个定时器。
  - **折叠时一律不请求**：窗口收起后，「首次打开的读取」和「回复结束的读取」都不发；按正常逻辑本该读的那次改成记一个 `dirty` 标记（和折叠状态一起持久化），展开窗口时立刻补读一次并把标记清掉（读失败则保留，下次展开再补）。后台为此提供一个 `defer` 模式：把「现在是否需要读取」当成返回值回答，但不真的读。标签页在后台恢复（`active: false`）时首次决策会推迟到真正切到它的时候。

## 侧栏

Hark 的侧栏是 `position: absolute` 的固定面板（`width: calc((100vw - 768px)/2)`），本身没有折叠控件。本扩展补上：

- 折叠按钮注入到 `<body>`（`#hark-sidebar-toggle`），所以 React 重渲染侧栏不会把它删掉；位置每次 `scan()` 重算：展开状态贴在侧栏面板右边缘、与左上角「主页」按钮同一垂直中线（不是紧挨主页图标），悬停提示「收起侧边栏」。
- 点击后侧栏面板与「主页」一起隐藏（`html[data-hark-sidebar-collapsed]`），窗口左上角留下同一个按钮用于展开，提示「展开侧边栏」；折叠时按钮带一层同色淡底，避免落在壁纸上不可见。
- 状态存 `chrome.storage.local` 的 `hark-switch.sidebar`（`{ collapsed }`），刷新/新标签页保持一致。
- 布局联动：展开时聊天列在「侧栏右侧的剩余空间」里居中（左右留白相等）；折叠时改为在**整个视口**里居中。
- `z-index: 900`：在 Hark 的侧栏/输入框/遮罩（0/20/50）之上、对话框（1000）之下，所以打开摘要卡片时会把它盖住。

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

「上传」不会把图片传到服务器：本地 `FileReader` → data URL 存进 `chrome.storage.local`（依赖 `unlimitedStorage`），只在当前浏览器生效；换机器需要重新选图。

Hark 自己现在也画天空：整窗一层 WebGL canvas（`#sky-root > #gl`），并把同一片天空再裁成两条 92px 的 `canvas[data-sky-band="top" / "bottom"]`，盖在消息列表上下那两条渐隐带上，让内容往天空里淡出。只要本扩展铺了壁纸，这两层就是错的底色（顶部会多出一条蓝色渐变压在对话上方），所以 `wallpaper.css` 用 `html[data-hark-switch-wallpaper]` 把它们连同 WebGL 失败时的静态占位 `#skyph` 一起隐藏；壁纸模式设为「关闭」时不铺壁纸、也不加这个属性，Hark 的天空原样保留。

## 内容显示

`hark-content.css` / `hark-content.js` 两层覆盖：

- 代码块不换行、横向滚动，并显式绘制 8px 横向滚动条（Hark 全局隐藏了滚动条，否则超长代码看起来像被裁切）。
- 消息区滚动条：Hark 给 `[data-testid="message-list"]` 写了 `scrollbar-width: none` + `::-webkit-scrollbar { display: none }`，本扩展用 `scrollbar-width: thin` + `scrollbar-color`（同款 slate 灰）把它恢复成细滚动条。
- 打开卡片的滚动条：卡片是 `position: fixed` 的整高面板、按「打开卡片宽度」居中，Hark 又隐藏了滚动条，长答案既看不到阅读位置、也只能用滚轮。原生滚动条离不开自己的盒子（挂在卡片边上会落在屏幕中间），所以卡片内部的滚动条关掉（`[data-hark-cardscroll]`），另建一条 `#hark-card-scroll` 钉在窗口最右侧：12px 宽热区、5px slate 灰滑块，跟随卡片里真正的滚动容器，可拖动、点轨道即跳；没开卡片或内容不够滚时整条淡出并 `pointer-events: none`。滚动容器按「reader 内部溢出最多、且 `overflow-y` 为 auto/scroll」发现（类名是 hash），缓存到卡片关闭为止。
- 滚动条跳动：Hark 把历史消息虚拟化，行滚出视口后被换成高度只是估算值的 `data-row-spacer`，总高度一直在变，滑块必然跟着跳。试过的两种补偿（在容器/内容上加空白、再同步 `scrollTop`）都会和 Hark 自己的滚动管理打架、把消息顶走，已全部撤掉——现在滑块如实跟随 Hark 的真实高度。要继续排查时可在控制台执行 `localStorage.setItem('hark-scroll-debug','1')`，之后每次滚动停下会打印 `scrollTop / scrollHeight / clientHeight / 上下 padding / spacer 高度 / 行数 / 输入框高度`。
- 发送区不再吃点击：布局把 `jpeo2sh`（发送区容器，原本 `width: min(768px, 100%)` + `pointer-events: auto`）拉成了整列宽，于是它盖住消息区底部（包括滚动条那一段），点不动。现在把「输入框药丸 → 列容器」之间的每一层都设成 `pointer-events: none`，只给药丸本身（含其中按钮）`auto`。
- `hark-content.js` 在页面样式之后注入 `<style>`，用同特异性 `!important` 压过站点样式：
  - **打开卡片宽度**：真正限制它的是外层容器 `[data-testid="summary-reader"]`（Hark 固定 ~720px），只改内层 `._1v8i1ba8` 会“改大无效、改小一圈白边”。现在把 reader 的 `width` / `max-width` 设成「打开卡片宽度」（上限 92vw），内层 `._1v8i1ba8` 用 `width: 100%`。
  - **打开卡片高度**：reader 本身是 `position: fixed` + `top: 140px` + `bottom: 24px`，那 140px 是给顶部一条只显示「摘要」两个字的固定工具栏留的空白。现在把 `top`/`bottom` 都设成 0 让它从顶到底铺满，并把 `[data-testid="overlay-top-bar"]` 里的标题文字用 `visibility: hidden` 藏掉（不能用 `display: none`，否则会掉出网格、把「更多」按钮挤到中间）；关闭 ✕ 和「更多」在窗口左右边缘、位于居中卡片之外，仍然可点。
  - **圆角面**：不覆盖。每块的圆角底色由 `[data-continuous-fill]` + `clip-path: path(...)` 绘制，Hark 会按当前尺寸重算，而且那条路径是超椭圆（squircle），换成等半径的正圆角会明显偏圆、四角漏缝。
  - **界面配色**：**侧栏、侧栏对话、用户气泡、AI 气泡、卡片、卡片摘要、发送区**七组，各自可设底色、透明度、文字颜色。侧栏对话作用于左侧项目列表项 `[data-project-id]`；「卡片」是打开后的详情卡片（`._1v8i1ba8`），「卡片摘要」是摘要卡片 `[data-testid="summary-card"]`，底色改它的 `data-continuous-fill` 圆角层。气泡底色同样直接改 `[data-continuous-fill]`；AI 规则用 `:not(._1rkfhlb7 *)` 排除用户行。文字颜色默认跟随 Hark，只有设置后才会内联覆盖，代码块保留高亮。侧栏字号 13px、条目高 30px，条目按钮用 flex + `align-items: center` 垂直居中。
  - **布局**：聊天区宽度**不用样式表选择器**（Hark 的布局类名是 hash 且随版本变），改为运行时发现——只从输入框上方那一层向上走，直到「同时包含侧栏的那个祖先」，这条链就是聊天列布局栈：每层 `width` 内联成目标值，最外层按「侧栏右边界之外的可用宽度」算出左边距并配 `margin-right: auto` 居中——Hark 的侧栏是 `position: absolute` 的左侧装饰层、不占文档流，直接用 `auto` 会把列居中在整个视口上，左右留白就不等了；父级是横向 flex 时才补 `flex: 0 0 <宽度>`（纵向 flex 下 flex-basis 会变成高度），再往上的祖先只放开 `max-width` 并设 `width: 100%`。导航/改窗口大小后由 MutationObserver 与 resize 重跑，目标值超过窗口宽度时自动夹到窗口宽。
  - **输入框宽度**：发送区在列的内边距里面（列 1020 → 可用 988），所以先把从输入框到 `[data-testid="chat-column"]` 之间的每一层都锚成 `width: 100%`，再把「同时包住圆角底色和内容」的那一层（`[data-composer-pill]` 的父级）收窄。直接写列宽会让药丸盒子比 Hark 画的底色更宽，`+` / 麦克风就被挤到药丸外面。`0` 表示跟随容器宽度。
  - **气泡/摘要宽度**：设置里的百分比是**上限**，不是固定宽度。Hark 没有给气泡和摘要卡提供 `data-testid`，所以按结构发现——所有圆角面都由 `[data-continuous-fill]` 绘制，它的父元素就是那块气泡/卡片。只保留 `[data-testid="message-list"]` 里的块（发送区、侧栏、对话框都不在里面），排除 `summary-reader` 和嵌套在其他块里的；再把每块到消息列表之间的每一层都设成 `width: 100%` + `max-width: none`（不设层数上限）。然后分两种：① 消息文本面（`[data-testid="message-text"]`，或位于 `message-bubble` 内的块）标 `data-hark-msg`，`width: auto` + `max-width: 上限` —— 靠 Hark 自己的 `align-self`（用户靠右、AI 靠左）收缩到文字宽度，短消息就是一个窄气泡，长消息撑到上限为止；② 代码卡、摘要卡、附件等标 `data-hark-msgfull`，保持「上限」这么宽的固定宽度，否则它们会被自己的内容压成一条窄柱。
  - **角色判定**：气泡在哪一侧由 Hark 的 `align-self`（`flex-end` = 用户）决定，运行时写成 `data-hark-role`，配色规则按它生效。刚发出的那条消息会被 Hark 塞进一个「飞行」包装层（`data-flight-holder`，正常情况下动画结束后应换成普通气泡），此时文本块的类会把 `align-self` 重置成 `auto`，判定会失败——所以文本块答不出来时继续往上读包装层（那一层仍是 flex 子项、带着方向），即使 Hark 没把包装层换掉，角色也不会错。
  - **飞行包装层**：那个包装层正常是 `width: fit-content`（靠 `align-self` 贴边、宽度由内容定）。如果 Hark 没把它换掉，宽高约定会把它撑成整行，气泡就变成「满行宽 + 靠左」，看起来正是一条被当成 AI 的气泡。所以把它标成 `data-hark-flight`（而不是 `fill`），由样式表按「气泡比例」定宽、里面文本 `width: 100%`，并去掉动画留在 `[data-continuous-fill]` 上的 `clip-path`、改用普通气泡的圆角绘制（只在包装层停留超过 1.2s、确认没被换掉之后才去掉，正常发送动画的形状不受影响）。
  - **顶部 聊天/项目 切换**：那颗药丸在一个「整窗宽 + `justify-content: center`」的条里，所以它一直待在窗口中线，而聊天列是在侧栏右侧那片空间里居中的——从截图看就偏左了一大截。Hark 其实给那条写了 `left: var(--chat-left-inset)`，但值是内联写在 React 接管的节点上（而且是 `0px`），所以运行时把那条标成 `data-hark-topinset`，用 `<html>` 上的 `--hark-top-inset` 驱动它的 `left`：`2 × 列中线 − 条右边界`；侧栏收起后列回到窗口中线，这个值自然算成 0，不需要额外分支。
  - **发送区占位文字**：Hark 的「给 Hark 发消息」改成「请输入消息」。改写的是文本节点自身的 `nodeValue`（不是替换节点），React 仍持有同一个文本节点，卸载时不会抛 `NotFoundError`。
  - **页面**：可勾选「固定天空时间」（默认开启），通过 hook `window.hark` 的 `setLive / setHour / setTimeFlow` 把背景固定在指定时刻。
- **默认值**：聊天区 1020px、打开卡片 960px、输入框 600px、气泡/摘要 100%、浅色配色（侧栏 `#f9fafb`、用户气泡 `#edf3fe`、AI 气泡 `#ebedef`、卡片 `#ebedef`、摘要 `#d7d9db`、发送区 `#000000` @ 0.05、文字统一 `#0f1115`）、壁纸纯色 `#ffffff`、固定天空 12:00。清空扩展存储即可回到这套。
- 识别规则：`<pre>`、`whitespace-pre*` / `break-all` 类名、或计算样式已是保留换行的多行元素；对它们及其内部 `code/span` 写 `white-space: pre` + `overflow-x: auto`。输入框和侧栏不受影响。

这是对 Hark 页面样式的覆盖，站点改版后选择器可能失效；失效时删掉 `hark-content.css` / `hark-content.js`（或把 manifest 里那条 content script 去掉）即可恢复原样。

## 验证

- `node --check` 通过全部 8 个 JS 文件。
- 静态一致性脚本通过：manifest 引用齐全；权限与代码使用一致；页面/悬浮窗发送的消息类型均被后台允许；后台广播的消息类型都有监听；壁纸存储键在设置页、后台、内容脚本之间一致。
- `quota-format.js` 单测通过（余量折算、进度比例、低额/耗尽样式、不限额、未知、倒计时、时间格式）。
- 后台 mock `chrome` + mock `fetch` 冒烟通过（10 项）：加载、悬浮窗强制刷新、非活动标签不发请求、设置页/弹窗额度读取、项目缓存与刷新、非法来源拒绝、越权消息拒绝、`Alt+Q`、必应每日壁纸缓存。
- 悬浮窗冒烟通过（含内容修复）：挂载与结构、首查、observer 投影转发、`reply` 活动上报、陈旧事件丢弃、可见性广播、`Alt+Q` 与裸 `Q` 的区分、折叠按钮不被拖拽吞掉、代码块写入内联 `!important`。
- 壁纸 mock 冒烟通过：纯色模式铺 `backgroundColor` 且不加载图片；切回「关闭」时移除壁纸层。
- 内容修复冒烟通过：代码块写入内联 `!important`；宽度改为运行时发现式，mock DOM 下 37 项断言通过（消息行/列表/包装栈/主区/输入行全部撑到目标宽度、发送框按药丸容器收窄、侧栏与侧栏所在行不动、最外层居中、纵向 flex 父级不写 flex-basis、输入框宽度不被气泡比例冲掉、只把 `message-list` 里的块当气泡、块宽按父级实测宽度换算、横向 flex 子项同时写 flex basis）。
- 内容脚本在改动宽度时会向控制台打几行诊断（只在宽度设置变化时触发）：实际容器链（每层实测宽度）、气泡块链（块数 + 实测/设置值 + display），以及页面 `data-testid` 清单——Hark 改版换掉选择器时，最后一行直接给出新名字。
- 真实 Chrome headless 加载未能在本机沙箱完成（Chrome 启动被拒绝访问、调试端口不可达），需在本机浏览器里做一次最终验收。
- 角色判定与飞行包装层用 mock DOM 做了三组断言（`debug/roles.mjs`：飞行中的用户消息、普通用户气泡、普通 AI 气泡），全部通过（含顶部 聊天/项目 切换的落点：列在 546..1578、窗口 1920 时算出 204px）——飞行中的那条判定为 `user`、包装层标成 `flight` 而不是 `fill`，普通气泡仍是 `fill` + `msg`、列表里的摘要卡是 `msgfull`（不跟随收缩）。
- 额度刷新策略用 mock chrome + mock fetch 断言 13 项（`debug/quota-smoke.mjs`）：首次打开读一次、1 分钟内重载走缓存、切回标签页不读、`status` 活动被拒、回复读一次且同回复去重、下一条回复再读、缓存超过 60 秒后重开再读、从不创建额度轮询 alarm、非活动标签不读。
- 折叠/欠读标记用 stub DOM + stub 后台断言 17 项（`debug/widget-smoke.mjs`）：折叠时首次只问不读、不存多余标记、回复不发送、展开补读一次并清标记、展开时首屏读、展开时回复读、后台标签页的首次决策推迟到切到它时；另外四项盯位置夹取——贴右边缘折叠时重载后仍是 `1850px`（用折叠宽 70 夹取，不是展开宽）、在该处展开立即回弹到 `1660px` 并写回存储、存得比折叠允许的更靠右时按折叠宽夹回。把恢复顺序改回「先夹取」时其中三项会失败（已实测）。
- 卡片滚动条用 mock DOM 断言 6 项（`debug/card-scroll.mjs`）：卡片内真正的滚动容器被标记、窗口右侧的 `#hark-card-scroll` 出现并置 `data-on`、滑块按 900/3000 的比例算成 884px 轨道上的 265px 并从 8px 起、滚动一半时滑到 318px、内容不够滚时整条不显示。

## 注意

- 只读，不写入任何 Hark 数据；但额度/项目请求仍以当前浏览器登录身份发出。
- 壁纸数据只存在本机 `chrome.storage.local`；Wallhaven 缩略图由扩展页直接加载。
