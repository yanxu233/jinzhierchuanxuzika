# AGENTS.md — 序字卡

> 进仓先读这一页。这是一份「怎么改」的说明书，不是产品介绍。

> ## ⚠ 现行口径速查（2026-11-30，以代码为准）
>
> 本文所有 `⚠ 2026-…` 长段是**按时间追加的历史**：记的是「当时为什么这么改」，**不代表现在的样子**。
> 两者冲突，以 `js/`、`css/`、`tools/` 里的现码与量具为准——**先量再改，别照旧段回滚**。
>
> · **产品版本** 以 `js/version.js` 为准（写作时 `0.3.294`）；壳缓存 `sw.js` 的 `VER` 与 `index.html` 的 `?v=` 同号。
> · **设置页 `#/settings`（v161 收窄）**：只有「悬浮小窗」＋「这台设备」两组；**「功能」与「这一位」都在侧边栏抽屉里**。
>   v152/v153 记的「三组二十四行／功能六行／这一位五行」**已作废**，别照着重建。
> · **「回复设置」没有「模式」页签**（2026-12-01 撤场，用户「没什么用」）：进页直接是行为清单；`modePages`／`paintModes`／`#pcTabs`／`#mcTags`／`#mcBody` 已删，六件设置各有原入口（催我上架/来信提醒/拆周边节奏＝行为页行里、表情包怎么发＝表情包面板、提问隔多久答＝出题卷、通话里的动静＝通话设置），别照 2026-11-19 的旧段重建。量具 `tools/_smoke_mode_tab_gone.cjs`。
> · **抽屉**：**大半屏**（v132 起 `width:88%;max-width:384px`），不是全屏；底色走 `--solid`（v116，glass 档 `--paper` 会透字）。
> · **商场/礼物的商品图**：`XZ.shopArtHTML`（`js/shop-art.js`）**优先画 `g.emoji`**（`<span class="gi-emoji …">`）；SVG 插画只作无 emoji 老条目的兜底。⚠ 别让出厂 `XZ.GIFTS` 再走 SVG——站内没有 `.shop-art`/`.gi-art` 的尺寸规则，看着就是「emoji 全没了」。周边店 `#/box` 是另一支 `goodsArtHTML`（字印＋`SHOP_ART`），别混改。
> · **CSS 追加制**：`css/muse-views.css` 末尾按 `vN` 段接着写，**新段编号只增不复用**（最新写到 v245 一带；并行会话有重号，按段题找）。
> · **开屏内测门**：通过记录落 **localStorage**（`xz-gate-ok`）——**这台设备只输一次**（2026-12-01 改；此前只落 sessionStorage，每开一次都要重输）。清站点数据或 `XZ.gate.reset()` 才会重拦；量具靠 `navigator.webdriver` 旁路。
> · **自检**：`npm run check`（静态一致性：壳清单／版本号／JS 语法）；量具在 `tools/_smoke_*.cjs`，多数自起 HTTP 服务再跑。
>
> **章节索引**：0 是什么 · 1 跑起来 · 2 目录 · 4 随机节奏 · 4a 一起听(退场) · 4b 抽字符 · 4c 抽盲盒 · 6 红线 · 7 还没做 ·
> 8 验收 · 9 质感层 · 10 静物图 · 11 字卡库 · 12 冬 · 13 无障碍 · 14 媒体 · 15 装饰噪音 · 16 通话 · 17 底栏六面板 ·
> 18 问答 · 19 开屏／MiniMax · 20 气泡命名 · 21 聊天美化 v2 · 周边收口

> ⚠ **2026-12-01（用户：「圈起来的地方 ui 有问题」，圈的是 `#/takeout` 抬头下那排分类）——外卖分类条：九个一个不少，吸顶不再漏卡片**：
> ① **先量**（`_scratch/xz_wm_cats_probe_20261201.cjs`）：`XZ.TAKEOUT_CATS` 有 9 个（全部／正餐／面食／汤粥／小吃／轻食／甜点／夜宵／饮品），
>   而那条是 `overflow-x:auto` 的横滚条——容器 362px、内容 430px，静止时最后一个「夜宵」被切成「夜|」、「饮品」整枚在屏外，
>   横滚条又没有任何「还能往右拖」的暗示，等于这两类永远点不到。**不是配色问题，是切字**。
> ② **改成一排九格**：`.wm-cats` 从 flex 横滚改成 `display:grid;grid-template-columns:repeat(9,minmax(0,1fr))`，`overflow:visible`；
>   钮补 `min-width:0;padding:0 4px;white-space:nowrap;text-overflow:ellipsis`（三个字以上的新分类只会省略，不会撑破）。
>   430 档实测 9 格 × 37px、390 档 × 33px，**一行放下、一个不少**；`@media (max-width:379px)` 折成五列两行（5＋4）——
>   360/320 实测不裁字。⚠ 别改回横滚＋右缘渐隐：这是一排要「一眼看全」的分类，藏一半等于少两类。
>   面板档（聊天里那块）同一副零件，一起改（430 档 345px 也是九格一行）。
> ③ **吸顶条上方漏卡片（第二处）**：页面档 `.sticky{top:0}` 是停在 `.rp-body` 的**内容盒**下沿——`padding-top:12px` 就让分类条离滚动口差 12px，
>   滚上来的店卡在这条缝里露出一截（实测 `body.top=196 / cats.top=208`），看着像切片。
>   现在 `#takeoutPanel.wm-page .rp-body:has(.wm-cats,.wm-searchbar){padding-top:0}`（`:has` 只认列表页，**结算页仍是 12px**），
>   上内边距交给第一行自己（`.wm-fs-intro{margin-top:12px}`）。吸顶后实测 gap=0，滚动口最上几像素命中的是分类条本身。
> ④ **量具** `tools/_smoke_takeout_cats.cjs`（23 项）：九枚齐全／无裁字／430·390 一行·360·320 两行／点「夜宵」「饮品」真筛出店／
>   吸顶 gap=0 且上方命中分类条／搜索条同样贴齐／结算页仍 12px／面板档九枚一行／零异常。
> 回归 0 FAIL：`_smoke_takeout_page`(29)／`_smoke_takeout`(150)／`_smoke_takeout_custom`(23)／`_smoke_takeout_tabs`(20)／`npm run check`。
> ⚠ `_smoke_takeout_auto` 31/1：`摘要带概率与间隔` 期望 `35% · 120~360`，现码摘要只写 `35% · 一天最多 1 顿`——与本段无关的既有红（口径改成不写间隔了，量具没跟）。
> ⑤ CSS 在 muse-views.css **v245** 段（并行会话另有相邻号段，按段题找）。夜档截图 `_shots/_v245_night*.png`（灰阶、无新色相）。
> 发版并进并行会话的 **0.3.295／`?v=`＝120129**（本条 changelog 记在 0.3.293：「外卖：九个分类一个不少」），`npm run build` 已重出 `dist/`；
> `android-app/www/` 由并行会话同步 APK 时一起带走（www 只多两枚 capacitor 脚本 ＋ `js/vendor`）。

> ⚠ **2026-12-01（用户：「帮我把展柜和周边功能删掉，但是帮我单独把这个部分的文件留存」）——周边生态与展柜整块退场，原样归档**：
> ① **撤了什么**：`#/box`（逛周边店／抽赏／线上购买／定制 四渠道、账本、到货与补货提醒）、
>   盲盒抽取与整盒战果、周边/杂物/谷子聊天卡、`#/cabinet` 展柜与柜型铺子；连带
>   `boxTick／boxUrgeTick／cabTick／shopTick／storeRestockTick／buyTick` 六支后台钟、
>   `XZ.PERMS` 里的 `box／cabinet／shop` 三项、联系人页那条玩链里的「展柜／周边」两枚、
>   回复设置里的周边行（`#stBoxGap` 与 `taBoxNotice`）、聊天渲染的 `kind: box|shop|junk|boxsum` 分支。
>   **没有撤**：商场／礼物（`#/shop`、`js/gift-panel.js`、`js/shop-art.js`）、抽字符、红包、外卖。
> ② **归档在 `_retired/box-cabinet-20261201/`**：`js/box.js`、`view-box.js`、`cabinet.js`、
>   `view-cabinet.js`、`cutout.js` 五份源文件 ＋ 8 支专属量具/探针 ＋ 撤场当天的整份
>   `muse-views.css` 快照 ＋ `README.md`（原加载顺序／路由／钟／权限／数据桶／CSS 段号／接回步骤）。
>   **别删这个目录**：用户明确说以后可能要用。
> ③ **数据没清**：`data.boxPool／boxes／boxArchive／cabinet` 仍在 `core.js` 的默认值与 load 白名单里，
>   老存档照常读入、照常随导出走；`core.js` 里两条周边历史文案迁移也保留（`_smoke_bank_migrate` 仍在守）。
>   聊天里旧的周边消息没有渲染分支了，会按 `m.text` 退化成普通气泡。
> ④ **CSS 故意没删**：`.shop-*` 与商场共用、逐条拆容易漏 `@media`，所以规则原样留在
>   `css/muse-views.css`（死规则，不影响其它页）；段号索引在归档 README 第五节。
> ⑤ 量具：专属的 8 支移进归档；改过的有 `_smoke_backs`（去掉展柜/周边用例＋轮询点掉公告卡）、
>   `_smoke_night_dnd`（去掉 boxTick/boxUrgeTick 段；首行改判占卜）、`_smoke_page_polish`（去展柜）、
>   `_smoke_apk_back`（C8 改走 `glyph`）、`_smoke_caret_all`（去掉周边商店搜索）、
>   `_smoke_mode_tab_gone`（去 boxGap）、`_smoke_apk_float_bg`（钟名单）、`_smoke_topbar_menu`（去三条路由）、
>   `_smoke_web_perf`（内核 3→2、去掉 view-box/cutout）、`_smoke_perm_center`（下限 22→20）。
> ⑥ 回归 0 FAIL：`backs`(10)、`perm_center`(50)、`night_dnd`(55)、`web_perf`(11)、`topbar_menu`(12)、
>   `page_polish`(38)、`watch_forward`(89)、`msg_menu`(47)、`profile_status`(32)、`apk_back`(25)、
>   `apk_float_bg`(30)、`caret_all`(53)、`bank_migrate`(21)、`lib_*`／`glyph*`／`gift*`／`takeout*`／
>   `shop_custom`／`offline_shell` 全绿；`npm run check` 全绿。
> ⑦ 发版 **0.3.295／`?v=`＝120129**（写这段时并行会话已把版本抬到 0.3.294/120128，本支接在它后面）。
>   ⚠ 仍有 1 条**既有红**（与本段无关，HEAD 上同样红）：`_smoke_takeout_auto` 的「摘要带概率与间隔」
>   还期望 `120~360`，而现行摘要只写「35% · 一天最多 1 顿」。

> ⚠ **2026-12-01（用户：「开屏不需要显示圈起来的按钮」）——开屏寄语撤掉朗读喇叭，只留自动念**：
> ① **按钮不摆了**：`js/boot.js` 的 `mountSay(note)` 不再 `appendChild`，只造一只**游离按钮**当状态位
>   （`busy`/`playing` 那几个类名照旧写在它身上，`XZ.MiniMax.play(u, btn, …)` 照旧收它）；`mount()` 改成
>   `var sayBtn = mountSay(note);`，拿返回值走自动播——**别改回 querySelector('.boot-say')**，页面上已经没有那枚节点了。
> ② **自动念一个字没动**：MiniMax 开着＋填了 Key＋有人绑 voice_id 就 `sayPlay(sayBtn, true)`；
>   念完/被拦/念不出各自收场，被拦仍补 2.5s 退场钟，慢网 `sayBusy` 仍顺延兜底钟。网页冷启动被浏览器拦下时
>   **静默收场**（以前留给人点的那枚喇叭没有了，也没有第二道手势入口）。
> ③ **CSS 撤场**：`css/muse.css` 里 `.boot-note .boot-say`／`@keyframes bs-say-busy`／减动画档那行全删，
>   原位留一段撤场注释。想再摆回来：`mountSay` 里 append 回去＋`mount()` 取法改回 querySelector＋把 CSS 恢复。
> ④ 量具 `tools/_smoke_boot_say.cjs` 仍 **25 项**：A4/A7/A8 改判「不 append／样式已撤」；C3 改成「合成已发起且页面无 `.boot-say`」；
>   C7 改成「被拦时仍无按钮、开屏先留着」；C9 改成「念不出也不摆按钮」。回归 `_smoke_boot_home`(8)／`_smoke_splash_sound`(15)／`npm run check` 全绿。
> ⑤ 发版 **0.3.294／`?v=`＝120128**（`js/version.js`／`js/changelog.js`／`index.html`／`sw.js`／`tools/shell-manifest.json`），
>   `npm run build` 后 `dist/` 已重出，并把 `dist/` 覆到 `android-app/www/`（只覆盖同名文件，www 里并行线的多余文件与 `js/vendor` 原样留着）。

> ⚠ **2026-12-01（用户：「商场里无法直接长按多选商品进行购物」）——长按商品直接进批量多选**：
> ① **长按 480ms＝进批量并挑上这一件**（`js/gift-panel.js` 的 `gfHoldStart`／`gfBatchStartWith`）：聊天底栏的商场面板与整页 `#/shop` 共用这套控制器，两边一起生效。
>   批量模式本来就有（步进器／批量托盘／买入），这轮只补一条入口，没另立一套状态。
> ② **已挑的再长按＝从这一批拿掉**（比连点 − 快）；没挑的则加一份。点其他商品照旧一份份加，短按仍进详情。
> ③ **两处必须守住**：指针移动 >12px 视为翻列表，取消计时器（反向对照量过）；长按触发后浏览器补的那一发 `click` 用 `gfClickEat` 吞掉，
>   否则会弹详情／多算一份。⚠ `gfHoldStart` 开头把 `gfClickEat` 清零：有些机器长按后不补 click，留着的标记会吞掉紧接着的真点。
> ④ **重画不甩掉位置**：`paintGift` 换掉整个面板会把 `.rp-body` 的 `scrollTop` 打回 0；`gfBatchStartWith` 记下再放回。
> ⑤ 桌面右键（`contextmenu`）同一条路；与计时器 320ms 去重，只进一次。CSS 只在 **v243** 段补了 `-webkit-touch-callout:none` / `user-select:none` 与 `:active` 反馈，没引新色相。
> 量具 `tools/_smoke_gift_batch.cjs` 扩到 **31 项**（真 CDP 触摸/鼠标输入：按住 640ms 进批量且 1 份／松手不弹详情不多算／批量里长按拿掉／
>   退出批量照旧／按住后滑 60px 不接管（反向）／短按仍进详情／长按后列表停在原处）。回归：`_smoke_gift_search`(20)／`_smoke_gift_detail`(28)／
>   `_smoke_gift_cats`(60)／`npm run check` 全绿。⚠ `_smoke_gift_claim` 有 1 条既有红（礼物卡长按菜单里多出「多选」，v223 起的口径，与本段无关）。
> 发版本条写的是 **0.3.290／`?v=`＝120124**，同日被并行会话抬到 **0.3.294／120128**；`dist/` 与 `android-app/www/` 已按最新重出同步（www 只多两枚 capacitor 脚本 ＋ `js/vendor`）。

> ⚠ **2026-12-01（用户：「版本更新里没有按时间有自动折叠的按钮」）——更新记录按天折起来 ＋ 一天只先铺三版**：
> ① **默认只开最新一天**：其余天只留「日期 + N 版 + 折角」（`.ver-day.is-closed`），整行抬头 `.ver-day-hd` 换成一枚按钮
>   （`data-ver-toggle`，`aria-expanded` 跟着翻；点日期、点「N 版」、点空白都开合）。
> ② **一天先只铺最近三版**：余下条目挂 `.ver-x`，收在「展开这天的 N 版」后面（点它挂 `.is-full` 铺满；再点回「收起，只看最近 3 版」）。
>   12-01 那天 33 版、11-30 那天 60 版——只收天级还是十几屏，所以加了这一级。
> ③ **总开关**：「更新记录」右边一枚 `[data-ver-all]`（展开全部 ↔ 收起全部），文案由 `sync()` 按「每天是否摊开 + 每天是否铺满」算。
> ④ ⚠ **条目节点一个不删**，只靠 `.is-closed` / `.is-full` 在 CSS 里收显隐——`_smoke_version_days` 的「条目总数＝CHANGELOG 条数」
>   照旧是全集，页内查找也数得到；别改成条件渲染（会把量具与查找一起骗过去）。
> CSS 在 muse-views.css **v244** 段（段题「版本更新：按天折起来」；v243 是并行线的商场长按多选）。
> 量具 `tools/_smoke_version_days.cjs` 扩到 **22 项**（新增：默认只开最新一天／天内只 3 版且 `.ver-x` 是 display:none／
> 收起天正文不占位／抬头 aria-expanded／总开关初始「展开全部」／展开全部→每天每版都摊开且文案翻「收起全部」／
> 收起全部→每天折起且正文 0 条可见／单点抬头只开这天且天内仍三版／「展开这天的 N 版」铺满并改口径）。
> 出图 `_shots/ver_days_top.png`／`ver_days_mid.png`／`ver_days_expanded.png`／`ver_days_fold.png`；
> ⚠ 量具开头轮询点掉 2026-12-01 起「不点不关」的 `.hello-ok` 公告卡，否则图全糊在公告上（同 `_smoke_group` 做法）。
> 发版 **0.3.291／`?v=`＝120125**（`js/version.js`／`js/changelog.js`／`index.html`／`sw.js`／`tools/shell-manifest.json`），
> `npm run build` 后 `dist/` 已重出（含 `data-ver-all`／`ver-day-cv`／0.3.291／120125）；`android-app/www/` 本轮没动
> （工作树里它还留着源仓已删的 box/cabinet 等文件，由并行线统一同步）。
> `npm run check` 全绿（shell 清单 4 CSS / 38 JS、资源版本 120125、产品版本 0.3.291、JS 语法 39 份）。

> ⚠ **2026-12-01（用户：「圈起来的地方删掉 根本就没有这方面的设计」）——消息提醒的来源排撤掉「提问」**：
> ① 两个「弹窗哪些来源」组（系统通知／前台横幅）都只剩 **聊天 · 信箱** 两枚；文案从「三类默认全勾」改成「两类默认都勾」。
> ② 三处同步：`js/app.js` 的 `NOTIF_SRC`（删 `ask` 条目、点击落盘时的播种表也只留两键）、`js/notify.js` 的 `SRCS`（改为 `['chat','letter']`）、
>   `js/core.js` 出厂默认 `deskPopSrc`/`bgNotifySrc` 去掉 `ask`。
>   ⚠ `js/ask.js` 的作答提示（`src:'ask'`）**照旧发**：`SRCS` 里没有它就等于永远放行，只是不再有那枚勾——别顺手把作答通知也删掉。
> ③ 量具 `tools/_smoke_notify_switches.cjs` 新增两条静态断言（来源排里不许再出现 `'ask'`／文案不许再写「三类」）；
>   `_smoke_notify_health.cjs`(18) 全绿，`npm run check` 全绿。截图 `_shots/panels/notify.png` 已核对两处都只剩两枚。
> ④ 发版 **0.3.288／`?v=`＝120122**（`js/version.js`／`js/changelog.js`／`index.html`／`sw.js`／`tools/shell-manifest.json`），
>   `npm run build` 后 `dist/` 与 `android-app/www/` 已同步（www 仍只多两枚 capacitor 脚本＋`js/vendor`）。

> ⚠ **2026-12-01（用户：「帮我把字符移动到侧边栏圈起来的地方。并且可以和QQ一样选择已有的字符为圈起来的地方的装饰。我可以更换。也可以触发联系人随机更换。」）——名字旁的字符挂饰**：
> ① **摆在哪**：抽屉联系人行、名字右边一枚 `.c-gl`（`js/app.js` 的 `contactDecoHTML`，住在 `.c-nmrow` 里）。
>   挂过就画那枚 emoji（稀有/闪光多一道 `--frost` 细环）；没挂过留一枚极淡的「字」占位（`.is-empty`），
>   点开就是挑字面板。群行不挂（字符账本来就是单聊各一本）。
> ② **账在 `glyphs[cid]` 这只桶里**（`js/glyph.js`）：`deco`＝英文词 id、`decoAuto`＝布尔。
>   这只桶已在 load 白名单，**glyphRoot 自己洗这两格**（脏 id 走别名或清空，非布尔的 auto 归 false）——
>   别新增存档桶，也别照旧注释以为要改 core 白名单。
> ③ **四个口**：`XZ.glyphDecoOf` / `glyphDecoSet`（传空＝摘掉）/ `glyphDecoAuto(Sset)` / `glyphCollected`（我或 TA 抽到的都算，按十册顺序）。
>   `glyphDecoRandom` 只从收过的里挑，且不会连挑同一枚（只有一枚时就是它自己）。
> ④ **面板 `XZ.openGlyphDeco(cid)`**（`js/glyph.js`，走 `XZ.sheet`）：只列这一位**收过的**字符；
>   一枚都没有时给一句「还没抽到过字符」。四枚动作：点格换上、「让 TA 换一枚」（随机）、
>   「不挂字符」、「TA 抽到新字符就换过来」开关；页脚常驻「去字池抽一枚 ›」（跳 `#/glyph`）。
>   ⚠ 挂饰住在 `.c-main`（button）里，点击一律 `preventDefault + stopPropagation`——
>   不然会顺手把联系人切走；键盘 Enter／空格另接一条 keydown。
> ⑤ **自动换**：`decoAuto` 开着时，`XZ.glyphTaDraw` 落笔就把 `deco` 换成刚抽到那枚（静悄悄，不落聊天、不通知）。
>   关着时只按手动挑的挂（量具里两条正反都量了）。
> ⑥ **抽屉跟着重画**：`openDrawer` 里挂一枚自摘的 `xz:data` 监听，挑字后底下那行当场换，不用重开抽屉。
> ⑦ CSS 在 muse-views.css **v242** 段（`.c-nmrow` / `.c-gl` / `.gd-*`）；全灰阶，沿用 `--tint` / `--card-2` / `--edge-hair` / `--frost`。
> ⑧ **联系人主页那条「抽字符」撤场（同日用户先圈图：「图上不需要显示圈起来的【抽字符】的功能」）**：
>   `js/view-profile.js` 的 `.pf-play` 整块（含 `.pf-play-b[data-k="glyph"]`）与点击接线删除，
>   CSS 的 `.pf-play*` 规则一并删掉。字池入口收进挂饰面板页脚的「去字池抽一枚」——
>   这一页不再有跳 `#/glyph` 的入口，`_smoke_glyph` 的入口断言已按新口径改写（反向守住三处都没有）。
> 量具 `tools/_smoke_glyph_deco.cjs`（32 项：脏值清洗／册序／随机不连挑／自动换正反／挂饰在名字旁／点它不切人／
>   面板四动作／抽屉即时重画／键盘 Enter／空册出口／零异常）。回归 0 FAIL：`_smoke_glyph`(46，含「联系人主页不再摆抽字符」)／
>   `_smoke_backs`(10)／`_smoke_drawer_tidy`(30)／`npm run check`。
> 发版写这段时 **0.3.289／`?v=`＝120123**；并行会话随后连续抬到 **0.3.294／120128**（本段代码已包含在内），
> `dist/` 与 `android-app/www/` 已按最新重出同步（www 仍只多两枚 capacitor 脚本＋`js/vendor`）。

> ⚠ **2026-12-01（用户：「apk可以触发联系人主动发送消息，也有声音，但是无法弹在屏幕上方出现」）——后台通知默认开 ＋ 横幅自检**：
> ① **先分清两件事**：`XZ.push` 里 `XZ.sound.onPush(from)` 的消息音是**网页自己播的**（APK 保活让 WebView 还在跑），
>   「有声音」不等于系统通知发出去了。真因是「设置 → 消息提醒 → 开启系统通知」出厂 `bgNotify:false`：
>   `notify.send` 在 `document.hidden` 下第一道闸就是 `if (!bgOn()) return 'off'`，通知栏里一条都没有。
> ② **APK 首启补开**：`settings.bgNotifySet`（core.js defaults，用户有没有自己动过那枚开关）。
>   `XZ.apkNotifyBootstrap()`（app.js，boot 3.2s 起；gate/公告卡还挂着就让开、每 2.5s 重试，最多约两分半）
>   → `XZ.notify.ask()` → 放行就 `bgNotify=true` 并 toast；拒绝也记 `bgNotifySet=true`，不再问。
>   设置页里点那枚开关（开或关）第一行就写 `S.bgNotifySet = true`。**别把这段做成无条件覆盖**：用户自己关过就尊重他。
> ③ **自检 + 直达**（`#/settings` → 消息提醒，仅 APK 露）：「横幅自检」读 `XZ.native.notifyInfo()`
>   （`XzNotifier.info()`：`enabled`＝`areNotificationsEnabled`，`min`＝我们**响铃档** `xzk_*_a_*` 渠道里最低的 importance；
>   ⚠ 只统计 `_a_`，`_s_`/`_v_` 按设计就低，算进去永远误报），`min < 4` 就说「类别普通/静音，只在通知栏、不弹横幅」；
>   旁边「通知设置」走 `XZ.native.openNotifySettings()` → `ACTION_APP_NOTIFICATION_SETTINGS`（悬浮通知/横幅就在那一页）。
> ④ **模拟器实测**（Android 15，0.3.287 包）：全新安装 → 过门 → 公告卡关掉 → 3 秒内 `bgNotify` 自动 true；
>   切到系统设置页时后台说一句，横幅照常从顶上弹出（`_shots/_emu_notify2.png`）；「通知设置」落到
>   `com.android.settings/.Settings$AppNotificationSettingsActivity`。渠道 `xzk_*_a_*` importance=4。
> ⑤ 量具 `tools/_smoke_notify_health.cjs`（18 项：静态桥/存档标记/首启补开/反向「选过就不动」/自检四态/直达）。
>   ⚠ `_smoke_notify_switches` 的 [7] 段有一处**既有红**（HEAD 上同样红）：core.js:1747 的 `pointerdown` 监听被量具
>   用 `__fire('pointerdown')` 无事件触发 → `e.target` TypeError；与本段无关，别当回归。
> ⑥ 版本：写这段时 **0.3.287／`?v=`＝120121**（并行会话抬号，本段记录在 0.3.285 条），`dist/` 与 `android-app/www/` 已重出同步，
>   桌面包 **`序字卡_v0.3.287-native-release.apk`**（versionCode 218265580）。

> ⚠ **2026-12-01（用户：「转发聊天记录的显示的ui还能怎么优化，现在查看转发的记录还是不像微信那样原生的转发ui，无法看联系人头像和消息」）——转发记录整页换成聊天骨架**：
> ① **每条带头像、分左右**：`openForwardDetail` 的每条不再只是「一行名字＋气泡」（`.fwd-detail-who`＋`.fwd-detail-body`），
>   改套聊天页那副 `.msg / .mav / .mwrap / .mt` 骨架：TA 左、我右；头像用**来源会话**的脸
>   （群聊按 `m.sender` 走 `memberFaceHTML`；我这边 `meHTML(cid)`；来源联系人删了落默认人形——
>   ⚠ 别直接 `XZ.faceHTML(cid)`，联系人没了它会回落到当前打开的那一位，等于安错脸）。
> ② **署名与时刻**：群聊发言人（`m.sender`，只在群里落）在气泡上方署 `.msg-sender`；每条下面留 `XZ.hms`；
>   同一天插 `.chat-day` 日期胶囊。详情页的 `.msg-in` 入场动画显式关掉（旧消息不重播）。
> ③ **顶部摘要**：`.fwd-drec`（来源头像叠放＋「聊天记录」＋段数/条数），像微信合并转发的打开页；
>   **只来自一段对话时不再摆分组抬头**（名字已在摘要里），跨会话才照旧按来源分组。
> ④ **卡片宽度坑（本轮实测）**：`.mwrap` 必须钉成 `width:calc(100% - 47px)`，**不能只写 `max-width`**——
>   红包/礼物/外卖/周边卡都是 `width:min(82%,292px)` 这类百分比宽度，父盒跟着内容收缩时卡会被压成 223px、
>   卡尾日期被裁掉（旧截图就是「联系人 发出 1」）。卡类行另挂 `data-card="1"` 让 body 占满整列。
> CSS 在 muse-views.css **v241** 段（段题「转发记录：头像＋气泡」；并行会话同号另有视频舞台段，按段题找）。
> 量具 `tools/_smoke_watch_forward.cjs` **89/0**（详情 6 条／2 组／组头头像／原生红包与图片／图片灯箱／语音／只读按钮全部照旧），
> `npm run check` 全绿。发版本支写的是 **0.3.284／`?v=`＝120118**，同日被并行会话抬到 **0.3.285／`?v=`＝120119**；
> `dist/` 与 `android-app/www/` 已按最新重出同步（www 只多两枚 capacitor 脚本 ＋ `js/vendor`）。

> ⚠ **2026-12-01（用户：「图上功能有什么作用不明显，比如静音我是关闭自动播放联系人语音的功能。现在用户一眼望去都不知道这些按钮有什么用。」＋「而且无法在这个页面切换。是通话时增加联系人主动发消息的频率，还是切换为挂机模式，就是正常聊天不会增加联系人主动发消息的频率。」）——通话页按钮说人话 ＋ 增频／正常聊就地切**：
> ① **撤掉两枚空转按钮**：「静音」是麦克风、「免提」是扬声器，这个站内模拟通话没有真实音频路由，点了只亮一下——正是「看不懂」的来源；连同 2026-11-21 的「更多」收纳层一起撤（`.call-ext`／`.call-morebtn`／`.cvs-more` 已不在 DOM，量具改判「不存在」）。
> ② **台面四枚真按钮**（`planFor()`，`data-act` 键名一个没改）：`taudio`＝TA 语音（自动念 TA 说的话；开＝「TA 语音 · 自动念 TA 的话」，关＝「已静音 · 不念 TA 的话」）、`vsw`＝视频/语音、`min`＝小框、`end`＝挂断；每枚下面一行 9px `.cb-sub` 把用途写在脸上。全屏页与视频半屏舞台同一套（`stageBtn` 多第 5 参 sub，`stageSyncBtn` 连小字一起同步）。
> ③ **增频／正常聊就地切**：动作排正上方一枚 `.call-mode` 胶囊（`data-act="mode"`，不是 `.call-btn`，click 在 `acts` 委派里单独接）。亮着＝通话增频（`chatMode:'boost'`），按一下＝正常聊天（`decor`），再按切回；文案／aria／led 跟着翻，`paintMode()` 同时刷全屏页与舞台两处。写的是**这一位联系人**的账（没单独设置就 `XZ.callOwnSet(cid,true)`，与按人钉频率档同口径），下次打给 TA 沿用；群通话（`member` 或 `kind:'group'`）不摆——增频对群本就空转。
> ④ **切档立刻生效**：`rearmBoost(soon)` 清掉旧 `boostT` 按新档重排；切到增频先给一拍 5~12 秒的短间隔，别让人等一个 20~60 秒的周期；切到正常聊按普通间隔空转，下一拍 `boostTick` 见 decor 不说话。
> ⑤ 设置面板口径同步：「增频 · TA 多说话／正常聊 · 不加频」，`callSpeak` 的说明改指动作排「TA 语音」；`boostText` 的 decor 文案改「正常聊天 · 不加电话增频」。
> ⑥ **半屏舞台不摆说明字**（用户：「半屏的情况下不需要显示文字说明，这样会挤压我的屏幕」）：`.cb-sub` 与胶囊的 `.cm-t2` 在 `#cxVstage` 里 `display:none`，胶囊只留状态词（通话增频／正常聊天），按钮只留「语音／TA 语音／小框／挂断」——DOM 节点照留、量具照旧可读；全屏页那四行小字不动。实测半屏动作排省下约 100 CSS px，消息流跟着上提。CSS 在 **v241** 段。
> 量具新增 `tools/_smoke_call_mode.cjs`（27 项：四枚＋小字／假按钮不在／TA 语音开关文案／胶囊两态／只写这一位且全局不动／刷新持久／decor 8 秒 0 句与记录 0 行／点回增频 12 秒内开口／舞台同步／**半屏小字与胶囊说明行收起、全屏照旧**／群通话不摆／零异常）。回归：`_smoke_call` 219（L1b/L3/L7 已按新排改写）、`_smoke_call_boost_style` 29、`_smoke_call_float` 25、`_smoke_call_float_style` 22、`npm run check` 全绿。
> ⚠ `_smoke_call_float_style` 原本 20/2 红（D2/D5）：开屏公告卡 v237 起不点不关，`tap()` 坐标全打在 `.hello-ok` 上。已在量具开头轮询点掉公告卡（和 `_smoke_group` 同做法），不是本功能的问题。
> CSS 在 muse-views.css **v239**（动作排与胶囊）＋ **v241**（半屏收说明字；v240 是并行线的字卡库工具条，别混）。发版随并行线的 **0.3.283／`?v=`＝120117** 之后（本条自己写的是 0.3.281，同日被并行线连续抬号到 0.3.285）；`dist/` 已重出（`npm run build`），`android-app/www/` 由并行线同步。

> ⚠ **2026-12-01（用户：「还有什么可以优化的」→ 点「工程健康＋通知与通话分账＋小窗两块欠账」）——既有红清完 ＋ TA 主动说的话补提示 ＋ 通话按人落账 ＋ 小窗补两处**：
> ① **先有退路**：工作树整份提交成基线 `ca53c8c`（0.3.278，281 文件）。此前 302 个跟踪文件里 150 改／127 新全是游离状态，一次误覆盖就没了。`dist/`、`android-app/www/`、`_scratch/`、`_shots/` 仍按 `.gitignore` 不进仓。
> ② **四条「既有红」逐条量真因，都不是产品错**：
>   · `_smoke_apk_safearea` **N12**：判据原来是「`setPadding` 与 `postWebPaint` 相距 ≤260 字」——注释一长就假红。改成取整段 inset 回调按**调用先后**判（`padding@444 paint@734`），127/0。
>   · `_smoke_call_resume_expr` **A10/A11**：小卡三档（v197）出厂 `deco`＝收起态，**第一下点只浮出按钮**，而这支量具还是 classic 时代的写法。setup 里 `XZ.callFloatSetStyle('follow')` 钉到 classic 测「点一下展开」，另补 A11b–A11e 守 deco 的真契约（第一下浮出／再点又收起／点「展开」才回全屏），33/0。
>   · `_smoke_reply_odds` **5 秒上限**：产品口径是「上限 5 秒」，两次 `Date.now()` 差 1ms 就 5001 假红。给 50ms 带宽，判的仍是「没超上限」。
>   · `_smoke_group` **回话带 sender**：群聊走 base 的 1~40 秒等待，而它只等 20 秒。把这一本的 `behaviorOf` 钉成 0.5~1.2 秒（与 c0 同口径）。
> ③ **公告卡成了新一类红（这条最值）**：0.3.266 起公告卡「不点不关」，它盖住页面中段，真点会打在 `.hello-note` 上**静默丢掉**。
>   `_smoke_group` 的「拍一拍记录带 pokeWho」「拍一拍那句署的是成员名」「删群干净」三条、`_smoke_group_proactive` 的「点被挡（P.hello-note）」都是它。
>   ⚠ **卡是开屏退场之后才创建的**：固定时点去点会扑空（扑空后卡才出现，后面整段真点全打在卡上）——两支量具都改成**轮询等它出现再点**＋等 450ms 退场动画。
>   ⚠ **不要在 boot 里给 webdriver 开后门**：`_smoke_gate` 钉着「量具照旧拿到公告卡」这条契约（试过、被它抓出来，已撤回）。挡住的真点由各量具自己点掉。
>   修完 `_smoke_group` 42/0、`_smoke_group_proactive` 35/0。
> ④ **顺手修掉两个真缺陷（都是基线对照抓出来的既有红）**：
>   · **群里「改专属」绑不回群自己**：0.3.278 把「改专属」改成先挑人，而挑人那张表只列**单聊**（`singlesOf()`），于是群会话里点它只能挑到某位成员。`openBindPicker` 在「正开着的是群」时末尾补一行「这个群」（`js/view-cards.js`）。`_smoke_group_proactive` 的 `[9d]` 同步改成按新口径点群那一行。
>   · **「主动开口」摘要看不见群概率**：`dvSets` 的 `sum()` 只有 `pct · 隔 X~Y 分`，补 ` · 群 N%`（`js/app.js`），`[8d]` 转绿。
> ⑤ **TA 主动说的话补提示（`XZ.notifyTa`，`js/core.js` 紧跟 `XZ.push`）**：日程自动更新、礼物回礼、通话增频 `taSayLine`、接通问候四处接上。
>   判据全在 `notify.send` 里（正看着这一位 watching 吞掉、后台走系统通知、开关/静音/按人设置照旧）；`med.label` 有就用标签出词。
>   ⚠ **用户当场看着结果的两处故意不接**（拆盒出杂物、占卜翻牌面）：页面上已经画出来了，再弹一条只是噪音。量具 `_smoke_notify_ta.cjs`（15 项）含这条反向对照。
> ⑥ **通话设置按这一位落账（`patchTarget()`，`js/app.js`）**：选了这一位但还没开「单独设置」时，改一个数就**顺手开一本**（以全局当前值播种），不再写全局——这正是「打电话给 A 时 B 像也被增频」的真因。量具 `_smoke_call` 新增「没单独设直接改＝顺手开一本，全局不动」。
> ⑦ **小窗两处欠账**：
>   · **表情条接收藏架**：网页载荷多 `stickFav:[{key,thumb}]`（`apkFloatFavStickers` 只取 `cat==='表情包'` 的收藏，新→旧最多 8 枚，内联 `data:` 跳过），缩略图由 `apkFloatPrimeMedia` 按「钥匙拼假消息」走同一条流水线备好；原生 `parseFavStickers`＋`addStickerCell` 把它们排在这段对话那几枚**后面**（同钥匙只画一次）。
>   · **换一位带头像**：`apkFloatRecents` 多 `avatar`（`apkAvatarThumb`：48px canvas 缩略图＋内存缓存，**原图不进每次同步**；第一拍先给空串，做好后补推一拍）；原生 24dp 圆头像。
> ⑧ **清死代码**：`XzNotifier.cancelOne`、`XzWidgetProvider.payloadFor` 两枚一直没人调的删掉（回完撤单走 `cancelGroup`，小组件正文只有 `push()` 一个读口）。
> ⑨ **Java 编译闸（本机口径）**：`JAVA_HOME=D:/android-toolchain/jdk-21.0.12.1+1`（17 会报「无效的源发行版：21」），
>   `-g D:/android-toolchain/gradle-home --project-cache-dir D:/android-toolchain/build-home -Pandroid.overridePathCheck=true`（仓库路径带中文，不加这枚开关 gradle 直接拒建）。
> 量具：新增 `_smoke_notify_ta.cjs`(15)；扩 `_smoke_float_polish`(41：A18/A19 静态＋D2b/D2c 载荷)、`_smoke_call`(219)、`_smoke_group`(42)、`_smoke_group_proactive`(35)、`_smoke_apk_safearea`(127)、`_smoke_call_resume_expr`(33)。
> 发版 **0.3.283／`?v=`＝120117**（随后被并行会话抬到 0.3.286→0.3.287／120121，本条只是当时的落点）（`js/version.js`／`js/changelog.js`／`index.html`／`sw.js`／`tools/shell-manifest.json`），`npm run check` 全绿，`dist/` 与 `android-app/www/` 已重出同步。
> **已知还在红 / 已定性（都在基线 `ca53c8c` 上同样红，与本轮无关）**：
> · `_smoke_call_mini_drag`（8 条：拖到顶／话筒 `.is-covered` 那一段，卡在原地 top=624 没动）——v236 之后某次改动带出的真回归，下一轮先量 `bindMini` 的 pointerdown 有没有进；
> · `_smoke_apk_per_contact`（3 条：`.seg[data-cid]` 那排四档丸子在面板里找不到，B1/B2/B3 连带）——**基线绿、当前树红**；把本轮动过的 JS 全退回基线仍红，⇒ 来自并行会话 0.3.279+ 的改动（面板 `XZ.sheet` 没开出来，无报错、无 `.ov`、无 `_sheetHost`）。量具已加诊断（openErr/host/ov/head）；
> · `_smoke_nav_layout`／`_smoke_nav_fold`——底栏「提问」那枚与页脚折叠文案，正被并行会话改，别去追。
> **随「周边与展柜退场」（并行会话 0.3.295）一起收的**：`js/box.js`、`cabinet.js`、`cutout.js` 进 `_retired/`，`_smoke_cabinet_drag`／`_smoke_box*` 量具已删——所以「cabinet_drag 7 条红」现在不是红，是这支量具没有了；`_smoke_apk_safearea` 的 `#/box`、`#/cabinet` 四条路由一并去掉（109/0），别照着旧清单把这几页加回去。

> ⚠ **2026-12-01（用户：「字卡库圈起来的UI很突兀，与其他功能UI不符，而且无法批量导入字卡，一行一个字卡」）——组内工具钮归队 ＋ 添一句旁边补「批量」**：
> ① **「突兀」量到了根**：`.lib-lgacts button`（v210 段）只写了 `appearance:none`＋背景＋`box-shadow` 发丝环，**漏了 `border:0`**——
>   浏览器默认的 **2px outset 黑边**照旧画在发丝环外面（探针实测 `borderTopWidth:2px / outset / rgb(0,0,0)`）。
>   同一屏只有这三枚带黑框，读着像系统控件。修法不是再调颜色，而是**把皮换成站内 chip 范式**
>   （`.cd-chips` / `.lib-catpick` / `.pk-chips` 同族）：胶囊＋1px `--edge-hair`＋`--card-2` 底，选中＝`--tint` 底＋墨字＋600；
>   `box-shadow` 显式改 none（否则 border 与旧 inset 环叠成两道）。CSS 在 muse-views.css **v240** 段。
>   ⚠ 三态互斥、`data-lg-act` 委托、30px 热区、`请选择` 后的「全选／删除／移出／并掉 N 张」全部照旧；变体 A/B/C（胶囊／整条分段／纯文字）都 4x 渲过，取 A（与别的页的 chips 最近）。
> ② **「无法批量导入」不是没有，是藏太深**：批量粘贴原来只在「设置 → 批量粘贴 → 贴一段」里。现在添加行常驻一枚 **`#lgBulk`「批量」**
>   （`pbtn ghost`，走 `openBulk(g)`）；面板抬头改**「批量写进去」**，textarea 下多一行 `#bkCount` 实时报「能加 N 句／N 句这一组里已经有了」，
>   空着时是一句用法说明。写侧仍是 `XZ.addCards`（一行一句、组内去重），一个字没改。
> ③ **贴一整段就自动摊开**：`#lgAdd` 的 `paste` 里读 `clipboardData`，**两行以上**就 `preventDefault()` 并 `openBulk(g, 原文)`——
>   否则浏览器会把换行压成空格，用户以为「一行一个字卡」不生效。只贴一句仍留在框里（反向也量了）。
> ④ **添加行不再是一张表单**：`.lib-add` 里输入框与按钮统一 40px，输入走 `border-radius:999px` 的胶囊（聊天页 `composer-row` 同族），
>   「批量」是素字钮（`--text-3`，悬停才转墨）。⚠ `.lib-add` 的 sticky／底色／上缘发丝线一个没动（`_smoke_lib_tidy` 第 3 节照旧）。
> ⑤ **空组里它不再浮在半页中间**：sticky 只在内容超出一屏时才贴底，空组／一两张时添加行停在文档流原位、下面空一大截；
>   `paint()` 现在按 `st.gid` 给 `#libBody` 开合 **`.lib-body--group`**（列向 flex ＋ 子项 `flex:0 0 auto`），
>   添加行 `margin-top:auto` 钉到视口底。⚠ 只加在组详情（列表页仍是普通文档流）；flex 会把 `.lib-crumb` 拉到整宽、按钮默认居中，
>   已补 `align-self:flex-start;text-align:left` 收回左边（量具第 8 节守这三条）。
> 量具新增 `tools/_smoke_lib_bulk.cjs`（22 项：发丝边不是 outset／胶囊 999／无第二道环／30px 热区／「批量」在／面板抬头与计数／
>   三行落地成 3 张／重复当场报「能加 1 句；1 句已经有」／贴两行被拦下并摊开且原文在／单行粘贴不弹（反向）／多选委托没改坏／
>   空组里添加行落视口底（flex）＋ crumb 仍靠左／零异常）。
> 回归 0 FAIL：`_smoke_lib_tidy`(15)／`_smoke_lib_search`(15)／`_smoke_lib_cats_fit`(12)／`_smoke_lib_opt6`(34)／`npm run check` 全绿。
> 发版 **0.3.282／`?v=`＝120116**（`js/version.js`／`js/changelog.js`／`index.html`／`sw.js`／`tools/shell-manifest.json`）；并行会话随后抬到 **0.3.283／120117**（通话通知与专属绑群那批），`dist/` 与 `android-app/www/` 已按最新重出同步（www 只多两枚 capacitor 脚本），产物已核对含 `lgBulk`／`lib-lgacts`。

> ⚠ **2026-12-01（用户：「还能怎么优化使使用更方便」）——字卡库：一句接一句，复制／搬家在手边**：
> ① **连写不丢焦点**：`addOne()` 里 `XZ.addCards` 会 `touch()` → `paint()` → `bodyEl.innerHTML` 重画，`#lgAdd` 是**新节点**；
>   原来焦点落在 BODY（探针实测 `focus:"BODY", sameNode:false`），每写一句都要重新点输入框。现在加完 `focus({preventScroll:true})` 到新框并清空，能一句接一句；
>   重复句**不清空**：原句留下并 `select()`，就地改两个字再回车（别再改成「先清空再 toast」）。
> ② **点一句的面板多两枚手边动作**：`openCard` 增「复制这一句」（`copyPlain`：异步剪贴板→`execCommand` 兜底，成功 toast「已复制」并收面板）
>   与「移到别组」（复用多选那条 `openMove([old], done)`，目标组去重成功才 `delCard`）；改一句的 textarea 支持 Ctrl/⌘+Enter 存下（Enter 仍换行）。
> ③ **批量两条快捷**：`#bkText` 上 Ctrl/⌘+Enter 直接 `go()`；图片/表情包组改走 `XZ.media.pickImages`（媒体层本来就有这把多选），
>   逐张读进来后 `Promise.all` 换 ref 一次 `addCards`；按钮写「＋ 选图片（可多选）」，多张成功 toast「加了 N 张」、全重复 toast「这几张都在这组里了」。
>   ⚠ 单图路径与 `inline` 兜底照旧（`x.inline ? XZ.io.putMedia(...) : 'idb:'+key`），别只认 key。
> 量具 `tools/_smoke_lib_bulk.cjs` 扩到 **34 项**（新增：回车后焦点回新框／连加两句／重复句留框并全选／卡片面板四钮／复制进剪贴板并收面板／
>   Ctrl+Enter 存下／单句移出源组少一张目标组多一张／批量 Ctrl+Enter／图片多选三张落库）。回归 0 FAIL：`_smoke_lib_tidy`(15)／`_smoke_lib_search`(15)／
>   `_smoke_lib_cats_fit`(12)／`_smoke_lib_opt6`(34)／`npm run check`。
> 发版 **0.3.287／`?v=`＝120121**（并行会话同期已抬到 0.3.286／120120），`dist/` 与 `android-app/www/` 已重出同步（www 只多两枚 capacitor 脚本）。

> ⚠ **2026-12-01（用户先后两句：「这个窝本来就是多余的。里面显示的内容明明是其他功能里的。所以根本就没有必要显示」／「底下的观察册的 ui 很莫名其妙，我只想看观察记录的全部记录」）——虚拟精神体页收成「只剩观察记录」**：
> ① **撤掉两段**：`#spNest`（窝：信／礼／话／日小格）＋`#spDex`（观察册：语境／形态计数丸）。`js/view-spirit.js` 删 `paintNest`／`paintDex`／窝的点击脚注；`js/spirit.js` 删 `nestOf`／`seenOf`／`seenMark` 及其导出（旧档 `data.spirit[cid].seen` 不再挂回，已无读取方）。
> ② **只留观察记录**（`#spRead`）：三行固定＋两条偶遇、显现手记、历史记录（右上时钟）、日定场与有因随机都没动；`data.letters`/`gifts`/`calls` 账本也不动（只是这页不再读它们）。
> ③ **CSS**：`.sp-nest*`／`.sp-ni*`／`.sp-dex*`／`.sp-dx*` 规则全删（v169/v170/v174 段头注释改成撤场口径）；纸卡里只剩 `#spRead`，页底留白由 `.sp-papers` 自己的 padding 撑着。
> ④ 量具 `_smoke_spirit`(119)／`_smoke_spirit_back`(6) 与 `_scratch/xz_spirit_probe.cjs`（[3][4] 反向对照：`nestOf`/`seenOf` 已无、DOM 无窝无册、历史照落）全绿；`npm run check` 全绿。
> ⑤ 本支只改源文件；**并行会话 0.3.283／`?v=`＝120117 的构建已包含两处撤场**（`dist/`、`android-app/www/` 里 `sp-nest`/`spDex`/`seenOf` 均为 0），不单独抬号。

> ⚠ **2026-12-01（用户：「为什么每次打开开屏都说要输入密码？这个我只设计了，只需要输入一次密码啊」）——内测门改成「这台设备只输一次」**：
> ① 原口径是**只落 `sessionStorage`**（同一次会话刷新不重输），浏览器整个关掉／APK 进程被杀再进就重拦——用户每次开都看到门，正是这个设计自己造成的。
> ② 现在 `gatePassed()` 先读 **`localStorage['xz-gate-ok']`**（长期），再回落老档 sessionStorage 并**顺手升级成长期**；`gateMark()` 两处都写。`XZ.gate.reset()` 两处一起清。别把 localStorage 那一读删掉、退回只认 sessionStorage。
> ③ 量具 `tools/_smoke_gate.cjs` 扩到 **33 项**：B 段多「通过记录落在 localStorage」；C1 改成**清掉 sessionStorage 再刷新仍放行**（证明不是同会话记忆）；C2 先清 localStorage 再验 webdriver 旁路（否则那条断言会被长期记录蒙过去）。
> 发版 **0.3.276／`?v=`＝120107**，`dist/` 与 `android-app/www/` 已重出同步（www 只多两枚 capacitor 脚本）；`npm run check` 与 `_smoke_gate`(33) 全绿。

> ⚠ **2026-12-01（用户：「新增当添加了minimax语音，开屏每天随机的一句话，可以播放语音；如果有多个联系人就是多个联系人的音色随机挑选」）——开屏寄语点播**：
> ① **摆不摆看三件事**：MiniMax 开着＋填了 Key＋**至少一位联系人绑了 voice_id**（`XZ.MiniMax.splashAvail()`），差一件就不摆喇叭——没配语音的开屏一个字都不变。喇叭是 `.boot-note` 里一枚 `.boot-say`（css/muse.css 开屏段，与 `.boot-guide` 同族白灰、busy 呼吸），挂在 `saySpans()` 之后（`mountSay(note)`）。
> ② **音色从池里现掷**：`voicePoolOf` 把 `voiceByCid` 里绑了的联系人各出一枚（去重、滤空），`splashSpeak` 每次点各掷一枚——「几个人绑就几个人的声音随机挑」，不落盘。合成/情绪/缓存与聊天点播同一条线（stamp 含音色：同句同音色不重复花额度；换个人的声音就重合成一次）。
> ③ **冷启动 XZ.data 还没挂**：开屏跑在 `XZ.load()` 之前，`rawCfg()` 自己读 localStorage 原档（`xuzika-v1`，与 boot.js 的 STORE_KEY 同源）拿一份临时配置走 `synthesize()`——**别写 XZ.data**，正式 load 会自己挂整档，中途塞半份会骗过别的读取方。
> ④ **点播期间开屏不自己退场**：`sayPlay` 清掉 4.5s 兜底钟与 minMs 到点钟，`hide()` 开头 `sayHold && !force` 让路（首页挂好那下的 `XZ.splash.hide()` 也不会掐掉播放）；念完（onEnded）或念不出（catch）那一拍自己 `hide(true)` 收。`dismiss()` 顺手 `XZ.MiniMax.stop()`——开屏没了，声音不飘进聊天页。
> ⑤ **`play()` 被浏览器拦下要走 onError**（minimax.js 第 4/5 参）：自动播被拦≠「念完了」，不能退场——boot.js 的 onError 把喇叭恢复可点＋补一拍 2.5s 退场钟；没传 onError 的（聊天点播/通话）照旧 toast＋onEnded。onStarted＝真响起来了，boot 用它掐兜底钟（不然 7s 钟会把念到一半的语音掐断）。toast 判了 `XZ.toast` 在不在（开屏冷启动 toast 可能还没挂）。⚠ 别给无头 Chrome 加 `--autoplay-policy=no-user-action-required`：本机这版官方构建直接 FATAL 崩（check.cc NOTREACHED）。
> ⑥ **自动播（同日用户「我是要自动播放语音」）**：`mount()` 里 `sayAvail()` 就发起 `sayPlay(sayBtn, true)`——先合成（不需要手势）再试播；**APK 里 MainActivity 明说 `setMediaPlaybackRequiresUserGesture(false)`**（不设这个，WebView 默认要手势、冷启动永远响不了），网页冷启动没手势多半被拦→喇叭兜底＋2.5s 退场钟。兜底钟自动播那发从 4.5s 顺延到 7s（给合成留时间）。⚠ **量具任何 `splash.again()` 之前必须先 stub 掉 splashSpeak/play**（自动播是真发请求）；被拦/点播分支的时序读数要隔一拍（合成是微任务，同步读必假红）。声音出场时调 `XZ.sound.splashStop()` 收天气背景音，别两道声叠着。
> ⑦ **慢网兜底钟不许硬关（同日用户再报「还是没有自动播」后的收口）**：兜底钟（7s 起）到点见 `sayBusy`（合成还在飞）要 `setTimeout(sayOut, 3000)` 顺延——之前 `hide(true)` 硬关，合成超 7 秒时音频回来发现 `fading` 直接丢，真机上就是「没有自动播」。⚠ **浏览器冷启动自动播必然被拦**：手势最早发生在密码门/公告卡那一下，开屏早就退场了——这不是 bug，喇叭兜底就是为这准备的；真自动响只有 APK 一条路。**排查落点 `sayTrace()`**：`xz-say-log`（localStorage，最近 10 条）记 unavail／no-btn／auto-kick／synth-ok／play-start／play-blocked／synth-err／auto-out，「查看存储」面板里看得到，真机不响先对这一眼。`muted()` 在 XZ.data 未挂时恒 false，guardAudio 不会静音掉自动播。
> 量具 `tools/_smoke_boot_say.cjs`（25 项：三口与 raw 路径／音色池去重滤空／关着·没人绑不摆／`voice_id` 落在池里（fetch 拦截不真联网）／**自动发起→playing→onEnded 退场**／念着时 hide 让路／**被拦→喇叭恢复→2.5s 退场**／出错照旧退场／sayTrace 落点＋sayOut 顺延／零异常）。回归：`_smoke_minimax`(27)／`_smoke_boot_pic`(31)／`_smoke_boot_weather`(27)／`_smoke_splash_sound`(15)／`_smoke_boot_home`(8)／`npm run check` 全绿。
> 发版 **0.3.271／`?v=`＝120103**（点播版）→ 同日 **0.3.275／`?v=`＝120106**（自动播版）→ **0.3.279／`?v=`＝120113**（慢网不掐＋sayTrace 落点）；dist/ 与 android-app/www/ 已重出同步（www 只多两枚 capacitor 脚本）。

> ⚠ **2026-12-01（用户：「我一次发送多条消息时，看起来我发消息会打断联系人发送消息」→ 追问确认为「联系人停住/少发了几条」「本来漏出了一点消息的字…变成了3个点的动画」）——TA 一批话说到一半，续发而不是从头再来**：
> ① **真因是「在途档」只记了『还没开嗓』那一拍**：`reply()` 排期时把 `{at,dice,silent,triggerAt}` 写进 `cxReplyAtByCid`，可**第一笔气泡落笔时就把这笔档删了**——这一批 2~5 条、每笔隔 300~950ms，中间只要页面重载（手机浏览器回收标签页／WebView 被系统收走／渲染进程崩溃重启），剩下的几笔就凭空消失。量具实测：4 条的一批在第 1 条之后重载，**只剩 1 条，其余永久丢失**；用户看到的就是「TA 说到一半停住」，再发一句才又冒出三点（新一轮的正在输入）。连带 APK 的 `apkNextEvent`/`keep.sync` 也把这半批当「没有在途事件」——切后台时保活与闹钟都不为它留着。
> ② **修法（`js/view-chuanxun.js` 的 reply 气泡链）**：每说完一笔就把「**还剩几条**」写回在途档（`plan: [剩下的话…]`、`at: 下一笔的时刻`、`primary: 群里的主答`）；说完了才摘。boot／回到聊天页的 `XZ.cxReplay` 见到 `plan` 就走**续发**（`reply({rearm:true,resume:true,plan,primary})`）：跳过「回不回／拍一拍／重新排期」的闸（骰子在第一笔前就用掉了），只把剩下几句按原顺序说完——**不重掷、不从头回一遍**。⚠ 别把 `resume` 又走回 `planReply()`：那就是用户报的「说到一半又重新开始」。
> ③ **一笔出错不带走整批**：气泡链的每一笔（媒体掷签／通知／重画／收纳）包了 try/catch，并把 `setTimeout(next)` 放到 finally 语义的位置；以前链上任何一处抛错都会让这批剩下几条静默丢光，30 秒后兜底闸才把 `pending` 放下。另外 `next()` 开头加 `if (settled) return`——问答作答结清/兜底闸已收口时，旧批不许再和新一轮的气泡交错（屏幕上就是「说到一半又冒出三点」）。
> ④ **落盘白名单**：`core.js` 的 `normCxReply` 接 `plan`（≤8 条、每条 ≤4000 字）与 `primary`——**漏接＝刷新即丢**（`asAt`/`cxReplyAt` 同一课）。快档/快速档（两秒内落地）照 AGENTS §4 老口径**不作这份盘**，只有正常档（含 `rearm`）写 `plan`。
> ⑤ **不改的**：`pending` 的单闸串行、`queuedNormalReplies` 的「在途再发排队一轮」、已读不回/保活/闹钟口径都没动；`_smoke_reply_odds` 的 f2/刷新恢复照旧。
> 量具新增 `tools/_smoke_reply_resume.cjs`（15 项，自起 8791）：在途档带 plan／重载后 4 条按原序续发不重复／说完摘干净／说完了再重载不补一轮／无 plan 老档照旧补钟（反向）／通知抛错整批仍落完／群聊续发不换主答／零异常。
> 回归：`_smoke_reply_resume`(15)／`_smoke_reply_odds`(55)／`_smoke_typing_order`(15)／`_smoke_continue_say`(33)／`npm run check` 全绿。
> ⚠ 两条**既有**不稳（与本段无关，改动前跑同一量具同样会红）：`_smoke_reply_odds` 的「已读不回 5 秒上限」卡在 5000/5001ms 的 1ms 边界；`_smoke_group` 的「回话带 sender」只等 20 秒，而群聊走 base 的 1~40 秒等待。
> 发版 **0.3.265／`?v=`＝112878**（`js/version.js`／`js/changelog.js`／`index.html`／`sw.js`／`tools/shell-manifest.json`），`dist/` 与 `android-app/www/` 已重出同步（构建时 `dist` 目录 EPERM 改就地覆盖，产物已逐文件核对与源码 minify 一致）。

> ⚠ **2026-12-01（用户：「悬浮框没有关闭震动的模式」）——小窗那一下轻震，单独给一枚开关**：
> ① **先认清这「一下」是什么**：小窗浮着、系统通知又不弹的时候，TA 说一句会震 18ms（原生 `cueVibrate`，判据在网页侧
>   `floatCueWanted`，载荷字段 `cue`）。此前想收住它只有一条路——把整站调静音，那连系统通知与铃声一起掐。
> ② **键与口**：`xuzika-chatfloat-vibe`（缺键＝开，老档一字不变）＋ `XZ.apkFloatVibe()` / `XZ.apkFloatSetVibe(on)`；
>   跟透明度／出现时机同口径**记本机**，不进 `data`、不随导出走。面板「悬浮小窗 → 聊天小窗」在「开着」下面多一行
>   `#cfVibe`「新消息轻震」，副标写明「只有 APK 会震；静音模式下自动让路」。
> ③ **判据只在一处**：`floatCueWanted` 开头两把闸——`settings.muted === true` 与这一键，都排在「会不会弹系统通知」那几段之前。
>   ⚠ **别在原生加第二套开关**：`XzChatFloat` 只认载荷 `cue`，网页说 0 就不震。
> ④ **顺带补一处口径不一致**：静音模式此前只收 `XZ.haptic`（发送那一下），小窗 cue 照旧震——同一句「别出动静」两个答案；现在并进同一把闸。
> ⑤ 量具 `tools/_smoke_float_vibe.cjs`（17 项：键与读写口／两把闸的**位置与先后**／面板勾选与落盘／出厂 cue=1、关掉 0、再开回 1、
>   静音压过开关／原生不加开关／零异常）；出图 `_shots/_float_vibe.png`（两枚开关盒 44×25 同列对齐，l=374 r=418）。
> ⑥ **构建脚本在本机要能跑**（这轮真踩）：`dist/` 常被别的进程占着句柄 ⇒ `fs.rmSync(dist)` 抛「设备或资源忙／trash 失败」整批中断；
>   `fs.cpSync` 覆盖已有素材又会抛一个空错误的 Windows 异常（症状＝「某一个 svg 拷不动」）。现在 `tools/build-dist.cjs` 开头那次删除
>   **容错**（清不掉就就地覆盖，第二道引用闸门照旧校验完整性），素材改走 `copyTree()` 逐文件 `copyFileSync`。
> 回归 0 FAIL：`_smoke_float_polish`(37)／`_smoke_float_perm_note`(19)／`_smoke_notify_switches`(92)／`npm run check`。**无 CSS 改动。**
> 发版随并行会话的 **0.3.265／`?v=`＝112878**（本条自己写的是 0.3.264，同日被并行线抬号、两条记录都在）；`dist/` 与 `android-app/www/` 已重出同步（`diff -r` 只差 www 的 `js/vendor`）。

> ⚠ **2026-12-01（用户：「通话小框太小了无法盖住顶部栏的通话矢量图，而且无法自由拖动位置，无法移动到顶」）——通话浮标小卡：放大一档 / 可贴顶 / 压住话筒就把话筒收起**：
> 先量后改（`_scratch/xz_call_mini_probe_20261201.cjs`）：折叠态那枚只有 **79×40**，顶栏话筒 `.cx-fab[data-act="call"]` 是 39×39、顶边 20（APK 里再让 24~30 安全区）；
> 小卡上沿又被 `cxSafeTop()+8` 夹住，拖到那儿就停——所以「盖不住」是**高度差＋上沿被夹**两件事，不是层级（实测 `elementFromPoint` 一直落在小卡上）。
> ① **尺寸**：头像 25→28、名字 12→13（上限仍 58，v130 嫌过「太长」）、计时 10→11、挂断/展开 25→28 → 整枚 **91×46**（CSS **v236**）。
> ② **可贴顶**：`placeMini` / `setFold` / 拖动帧三处的上沿从 `cxSafeTop()+8` 改成 **0**；左右/下沿仍留 8。
>    ⚠ `_smoke_apk_safearea` 的 E2e 已按新口径改成「top:0 原样落位＋不越出屏幕」，别再照旧断言「避让 SAFE+8」。
> ③ **压住话筒就把话筒收起来**：`markCovered()`（会话闭包，挂 `XZ.callMiniMark`）在落位/翻面/松手时算一次矩形相交，
>    给那枚钮挂 `.is-covered`（CSS `visibility:hidden`）；`clearCovered()` 在「展开回全屏」与 `stopTimers`（挂断/收口）里摘掉；
>    聊天页重挂顶栏后由 `paintHero` 末尾补认一次（小卡挂 `#app`，顶栏是新节点）。
>    ⚠ 只在落位/松手时算，**不要在拖动帧里读布局**（那一段刻意只算坐标）；M5「收成小窗后点话筒＝叫回来」照旧（默认位置不压它）。
> 量具新增 `tools/_smoke_call_mini_drag.cjs`（19 项：尺寸／贴顶／盖住时 `is-covered` 与命中测试／拖开恢复／展开后清类名／零异常）。
> 回归 0 FAIL：`_smoke_call`(221)／`_smoke_call_float`(25)／`_smoke_call_float_style`(22)／`_smoke_cx_top`(69)／`npm run check`；
> `_smoke_apk_safearea` 126 过 1 红——**N12 是既有红**（HEAD 上同样不匹配：那段注释把 setPadding→postWebPaint 拉开 >260 字）。
> 发版 **0.3.262／`?v=`＝112875**；并行会话随后抬到 **0.3.263／112876**（聊天小窗授权提示那批），`dist/` 与 `android-app/www/` 已重出同步，
> 出包 **`序字卡_v0.3.263-native-release.apk`**（桌面，versionCode 218220379，产物 `assets/public/css` 与 `js` 已核对含本段）。
> **没做**：气泡档（bubble）收起时只有 34 的头像＋计时，压住话筒同样靠 `.is-covered` 收钮，没再单独放大。

> ⚠ **2026-12-01（用户：「apk没有聊天悬浮框了，悬浮框无法出现在手机其他页面上，不显示了」）——小窗浮不出来时要当场说一声**：
> ① **先量，不猜**：把标着 0.3.258 的 release 包装进 Android 15 模拟器（`D:ndroid-toolchain`），`appops set com.xuzika.app SYSTEM_ALERT_WINDOW allow` + `XZ.apkFloatSet(true)` 之后
>   切到桌面，`dumpsys window` 里出现 `Window{… com.xuzika.app} appop=SYSTEM_ALERT_WINDOW`，截图里聊天窗就在桌面上；冷启动再来一遍也一样，保活前台服务 `isForeground=true`。
>   ⇒ **代码这条路是通的**，用户那边断在环境：系统「显示在其他应用上层」被收回（应用更新 / ROM 清理后常见），
>   而 `XzChatFloat.apply()` 第一行 `if (!canDraw(ctx)) return false;` 是**静默**的——网页以为交出去了，人只看到「小窗没了」。
> ② **网页侧不再一声不响**（`js/app.js`）：`XZ.apkFloatHealth()`（apk/桥/开关/权限四格）＋ `XZ.apkFloatPermNote(force)`——
>   开关开着、桥在、但没权限时弹一句「聊天小窗没浮出来／系统把『显示在其他应用上层』关掉了」，两颗钮「先不用 / 去开启」（后者 = `XZ.apkFloatOpenPerm`）。
>   触发四处：`XZ.apkFloatSet(true)`（force）、`visibilitychange` 回前台、boot 后 2.6s、以及 `XZ.apkFloatPermWatch()`（10 秒一眼、最多 3 分钟）。
>   **一次会话只劝一次**；`XZ.gate` 还挂着时一律让开（密码门没放行不往上压框），门开之后靠 watch 补上那一拍。
>   ⚠ 判据只认 `canDrawOverlays()`（真权限），不认本机偏好——偏好记 localStorage，重装/清数据会跟着没。
> ③ **设置目录里直接看得见**：`drawerRowInfo('chatfloat'|'callfloat')` 在 APK 里没授权时返回「没授权」，两行都吃到（`.dv-info`）。
> ④ **诊断页说实话**：`settingsSummary` 原来读 `s.chatFloat`——那个键**根本不存在**（开关是 localStorage 的 `xuzika-chatfloat`），报障时永远写「关」；改成读 `XZ.apkFloatOn()`。
>   APK 原生那一节多一行「聊天小窗 / 通话小窗 / 浮窗权限 / 安全模式」；跑在 APK 里却连 `XZAndroid` 都没有时，另起一段明说「原生桥没挂上」。
> ⑤ **原生两处会悄悄丢东西，这轮修掉**：
>   · `XzLog.markOk()` 只清 prefs 不清 `XzApp.badBoots`（进程内快照）——启动明明成功了，整个进程里 `startKeepNow()` 仍按「坏启动 ≥2」拒拉保活，人一切后台进程被回收，小窗跟着没。
>     现在 markOk 顺手把静态那份清零；`startKeepNow()` 跳过时把 `keepScheduled` 放开，下一次 onResume 能再试。
>   · `XzChatFloat.apply()` 没权限 / 载荷空时落一条足迹（`noteSkip`，同因只记一次；恢复后 `clearSkip` 记一条「已恢复」），
>     下次 `下载/序字卡-启动-*.txt` 里能直接看出是权限没了，而不是「版本坏了」。
>   `diagNative()` 多 `safeMode` / `safeModeNoBridge`（onCreate 决定那一刻的档位，markOk 清零后也问得出来）。
> ⑥ 量具新增 `tools/_smoke_float_perm_note.cjs`（19 项：四口静态／health 四格／开关关着不问／扳开就問／只问一次／放行后不问／
>   「去开启」真跳系统设置／目录两行「没授权」与授权后收起／零异常）。⚠ 首启可能先压着「夜间免打扰」那张 confirm，量具按标题只数自己那张。
> 回归 0 FAIL：`_smoke_apk_keepon_float`(77)／`_smoke_apk_float_bg`(30)／`_smoke_diag`(29)／`_smoke_call_float`(25)／`npm run check`。
> 无 CSS 改动、不占 v 号。发版 **0.3.263／`?v=`＝112876**（`js/version.js`／`js/changelog.js`／`index.html`／`sw.js`／`tools/shell-manifest.json`），
> `dist/` 与 `android-app/www/` 已重出同步；APK 已重打：桌面 `序字卡_v0.3.263-native-release.apk`（4415KB，CN=XuZiKa）。
> ⑦ **模拟器实测（这一版）**：装 0.3.263 → `appops deny` → 冷启动 → 输密码 425876 过门 → 10 秒内弹出那句提示 → 点「去开启」落到系统设置（`com.android.settings/.spa.SpaActivity`）
>   → `appops allow` 回 App 再切桌面，小窗照旧浮出。⚠ 这条机器的 WebView 调试口是开着的（`webview_devtools_remote_<pid>`），必要时 `adb forward` 上去直接读 `XZ.apkFloatHealth()`。
> **没做**：小窗开关被清掉（重装/清数据）时它不会主动劝人打开——那一条仍要自己进「设置 → 悬浮小窗」；要不要改成首次安装问一次，等用户点头。

> ⚠ **2026-12-01（用户：「3秒公告原内容删掉…开屏需要输入 425876 的密码才能进入」）——公告改写成内测规矩 ＋ 开屏加一道内测门**：
> ① **公告卡文案整段换掉**（`js/boot.js` 的 `showHello()`）：原来那三段（「序字卡 · 开发测试中」／「我是星言、mochi、言字卡的作者…」同源说明／@言序 落款）全撤，
>   现在是 lead「12.01 开始内测」＋「禁止任何二传链接、APK、内测密码。」＋「功能还没做完，测试是真的测试。」＋落款「序字卡 · v0.3.260」。
>   抬头「公告」＋右上 × ＋ 3 秒自关两条路照旧；样式**一个字没动**（muse-views.css v77 段，别顺手重排）。
> ② **开屏内测门**：`dismiss()` 把开屏层拆干净（700ms）后不再直接 `showHello()`，改走 `enter()`——没过门就开 `.gate`，过了才出公告卡。
>   门 `z-index:150`（开屏 120 / 公告卡 110 之上），密码 **425876**；输入框走「纸面书写线」范式（无框只底边，聚焦才点亮冰蓝），
>   **满六位对上即放行**（不必再点「进入」），错码只写一行「密码不对」＋卡片抖一下（`prefers-reduced-motion` 下不抖）。
>   CSS 在 muse-views.css **v235** 段；放行记录只落 `sessionStorage['xz-gate-ok']`——同一次会话里刷新不再拦，浏览器整个关掉重开照旧要输。
> ③ ⚠ **量具旁路＝`navigator.webdriver`**：无头/CDP 一律视为已通过。几十支量具都从冷启动开局，不给旁路就全卡在门上。
>   判据**只认 webdriver**，别再加 UA／时间窗／URL 参数旁路；真机浏览器与 APK WebView 都不带这个标记，用户照旧要输。
>   调试钩子 `XZ.gate.open()`（当作已通过，门在就拆掉并把公告卡放出来）／`on()`／`passed()`／`reset()`。
>   量具 `tools/_smoke_gate.cjs`（22 项：门的出现／错码不清空不了／对码放行／四句文案／3 秒自关／同会话放行／webdriver 旁路），
>   ⚠ 它自己先用 `Page.addScriptToEvaluateOnNewDocument` 把 webdriver 藏成 false，才测得到门那两段；C2 段再摘回去验旁路。
> ④ ⚠ 这是**纯前端门**：码就写在 `js/boot.js` 顶上，拦的是「随手点开链接的人」，不是逆向。真要拦得走服务端验票。
> 发版 **0.3.260／`?v=`＝112873**，`dist/` 与 `android-app/www/` 已重出同步；`npm run check` 全绿。

> ⚠ **2026-12-01（用户：往 3 秒公告里加作者/红线/灵感/借鉴一段长文）——公告卡增补六段＋改「确认进入」收尾**：
> ① **正文加长**（`js/boot.js` 的 `showHello()`）：原「12.01 开始内测」三句保留，后面接六段 `.hello-sec`（`.hello-st` 墨字小标＋灰字 note）——
>   作者（@言序 1842523578）／红线（未满 18 禁入·禁止二传与商用·18 周岁确认话术）／未成年人使用的责任／灵感（@milk 2777299956）／
>   借鉴（@默玉 8012400317·@FelixFelicis 9416318007「帮我决定」）／网络已有想法（换头像）。落款 `.hello-sig` 照旧沉底。
> ② **3 秒自关撤掉**：内容这么长读不完；改卡底 `.hello-ft` 一枚「确认进入」（`.hello-ok`，走 `.pbtn wide` 淡冰蓝底墨字），
>   点它或右上 × 才收——与红线那句「点击『确认进入』即视为你确认已年满 18 周岁」对上。`.hello-bd` 自己滚
>   （`max-height:min(56vh,440px)`），**bd/ft 都放行了 `pointer-events:auto`**——原来「点卡别处落到聊天」只在 hello-hd 一带还成立。
> ③ CSS 在 muse-views.css **v237** 段；v77 段头注释已同步（别照旧注释找 3 秒自关）。
> ④ 量具 `tools/_smoke_gate.cjs`（**31 项**）：B 段新判据＝六段文案齐全＋「不点不关」（等 4.2s 卡还在）＋点「确认进入」才收；
>   C2 段捞卡窗口轮询照旧够用（卡不再自关）。
> 发版 **0.3.266／`?v=`＝112879**（assetVersion 在 `tools/shell-manifest.json`，sw.js `VER` 同步 `xz-v112879`），
> `dist/` 与 `android-app/www/` 已重出同步；`npm run check` 全绿。

> ⚠ **2026-12-01（用户：「左右滑动切换页面设计的不好，容易误触」）——横滑翻页改从屏幕边缘起手**：
> ① **判据只在 `begin()` 一处**：`js/swipe-nav.js` 里起手点必须落在 `.stage > .view` 容器**左右 28px 带内**（`EDGE = 28`，按 view 的 `getBoundingClientRect()` 算，桌面居中壳也认）；中间区域横滑**不再接管**——不跟手、不翻页、不吞点击。
>    这是标准边缘手势带，也跟系统返回手势同宽；用户原话「容易误触」的直接来源就是全屏任意位置都能滑。
> ② **方向语义与三道闸一个没改**：左右滑仍按 `dx` 正负分 back/forward，聊天页仍左滑开抽屉、右滑开联系人主页；方向锁 18px／1.5 倍、接管 26px、松手 52px 或 56px＋0.65px/ms 全部照旧。⚠ 别再为「更不容易误触」把这几道闸加码，先把边缘带这一条守住。
> ③ **弹层让路补一条**：`blockedTarget` 增加 `.confirm`——夜里免打扰／确认框盖着时边缘手势也不接管（此前确认框不在名单里，滑过去会翻到底下的页面）。
> ④ 量具：`tools/_smoke_cx_swipe.cjs` 11 项（新增「页面中间左/右大幅横滑不翻」三条反向对照）；`tools/_smoke_swipe_nav.cjs` 40 项（所有「真翻页」手势改从左右边缘起手；新增中间左滑不前进、中间右滑不返回两条反向对照；23:00–01:00 会弹的夜里免打扰确认框在量具开头与抽屉段先点「先不用」——`.confirm` 会盖住边缘触摸，那是本机时钟的环境因素，不是代码问题）。
> 发版 **0.3.261／`?v=`＝112874**，`dist/` 与 `android-app/www/` 已重出同步（www 保留 `js/vendor`），`npm run check` 全绿。
> ⚠ 没有设置开关：用户选的是「边缘起手」而不是「加开关」；要关掉得改 `begin()` 里那一处判据。以后若加开关，别在 move/end 里另判一遍。

> ⚠ **2026-11-30（用户：「还能怎么优化」）——原生小窗补上「谁在看你」＋「图片」一步到位**：
> ① **监视期点名补到 APK**：网页浮窗 0.3.249 就有 `.wf-eye` 与「X 正在看你」那一行，**原生浮窗一直没做**（那段自己写着「APK 原生浮窗这轮没动」）——
>   用户最初要的正是「悬浮小框显示联系人在监视和偷看」，所以这是半个功能没落地。
>   现在 `apkFloatSync` 载荷多 `watchText`（`XZ.watchByName()` ＋ `XZ.watchSeenText()` 拼「X 正在看你 · 刚翻了…」），
>   **只在 `lock === 'full'` 时给**（隐私档里名字本身也算内容）；原生在聊天窗头行下面加一行 `watchLine`
>   （10.5sp、`--text` 淡档、单行省略），`paint()` 里按 `watchText` 空不空显隐。字幕／小卡／小球三态不铺这一行（窗太小）。
> ② **「图片」少点一下**：`QuickReplyActivity` 新增 `openImage(...)`（`EXTRA_IMAGE`）＋ `pickImage()` 抽成方法，
>   开卡 220ms 后直接把相册摊开；`XzChatFloat` 的「图片」chip 改走它。⚠ 相册与麦克风一样只能由 **Activity** 起，
>   所以仍旧走那张卡，不是在浮层里弹。
> 量具 `tools/_smoke_float_polish.cjs` 扩到 **37 项**：A16 守 `watchText` 载荷与 `watchLine`／隐私档不署名；A17 守 `openImage`／`EXTRA_IMAGE`／`pickImage`；
> E 段三条（监视期载荷带「甲 正在看你」／完全隐藏时为空／没在监视时为空）。
> 回归 0 FAIL：`_smoke_apk_quick_reply`(45)／`npm run check`。无 CSS 改动、不占 v 号。
> 发版 **0.3.257／`?v=`＝112871**，`dist/` 与 `android-app/www/` 已重出同步。
> 还没做（下一轮候选）：表情条接字卡库里的表情收藏；换一位带头像（要按需取，别塞进每次同步的载荷）。

> ⚠ **2026-11-30（用户：「你根本没修」）——先在模拟器上真跑，再上自愈梯子（0.3.257 自愈版）**：
> ① **不再靠猜**：本机装了 Android 15 模拟器（`system-images;android-35;google_apis;x86_64`，
>   WebView 124.0.6367.219）＋ AEHD 硬件加速驱动（`extras;google;Android_Emulator_Hypervisor_Driver`），
>   把官方 **0.3.256** 真装真启动：`files/boot/trace.txt` 全绿（Application→onCreate→onResume）、
>   `logcat -b crash` 空、界面正常（雪景/免打扰弹窗都在）。又把 **0.3.230** 装上、再直升 0.3.256，
>   **旧存档升级也不崩**。⇒ **APK 本身没有问题**：K80 的闪退只与环境（系统 WebView/GPU/ROM 策略）
>   或那台机器上的数据有关，站内代码在干净 Android 15 上是通的。
>   ⚠ 模拟器路径：`D:\android-toolchain\sdk\emulator\emulator.exe -avd xz35 -no-window -no-audio -gpu swiftshader_indirect`；
>   adb 读私有目录要先 `adb root`，且 **/data/data 在这代镜像里不是 /data/user/0 的符号链接**——
>   写 prefs 必须写 `/data/user/0/com.xuzika.app/shared_prefs/`，写完 `chown $(stat -c %u:%g 目录)` + `restorecon`（本次实踩）。
> ② **自愈梯子（MainActivity.onCreate，本轮新代码）**：`bad≥2` → `webView.setLayerType(View.LAYER_TYPE_SOFTWARE, null)`
>   ＋ 不启前台服务；`bad≥3` → **再跳过原生桥**（`addJavascriptInterface`/`XzBridge.attach`/`XzBackNav`/待发补投）。
>   `bad` 由 `XzLog.startBoot` 维护：**后台进程只保留计数、不再清零**（上一版后台唤醒会把 bad 清掉，
>   梯子永远等不到第二次异常——这是自愈失效的真因）；启动成功一次（onResume→`markOk`）即归零、恢复完整功能。
>   模拟器上把 `xzk_boot` 写成 `ok=false,bad=3` 实测：trace 依次出现
>   「安全模式：WebView 改软件渲染」「安全模式：跳过原生桥」「连续异常启动 4 次，本次跳过保活服务」，
>   页面照常可用（软件层下雪花会退化成方块，属预期）。截图 `_shots/_emu_normal.png` / `_shots/_emu_safe.png`。
> ③ **实验包（桌面，另存名字，不覆盖官方包）**：`序字卡_v0.3.257-自愈版.apk`（本轮正式交付）、
>   `序字卡_v0.3.257-启动日志版.apk`、`序字卡_v0.3.256-实验A-不带保活.apk`、`序字卡_v0.3.256-软件渲染实验.apk`。
> ④ **公开启动轨迹（0.3.257 启动日志版，用户复报「根本进不去」后追加）**：`XzLog.pubBegin/pubAppend`
>   把每一行**同时**写进 `下载/序字卡-启动-YYYYMMDD-HHMMSS.txt`（Q+ 走 MediaStore 免权限；
>   Q 以下退回 `getExternalFilesDir`），每次启动一份、不删旧的，行内带毫秒。
>   目的：App 一闪就关也能留证，用户不用连电脑、不用进设置，开一次就能把文件发出来。
>   模拟器实测：启动后 `/sdcard/Download/序字卡-启动-20261130-234145.txt` 逐行齐全到「启动成功」。
>   ⚠ 判据：文件**没有出现**＝进程在 Application 之前就没了（系统 WebView/ROM 层）；
>   停在 `MainActivity.onCreate 进入` 与 `super 完成` 之间＝WebView 初始化；停在更靠后＝对应模块。
> ⑤ **前台服务延后（2026-12-01，用户「根本进不去」＋裸壳能进之后的定位）**：`BridgeActivity.load()` 会
>   **在 `super.onCreate` 内部回调一次 `onNewIntent`**，MainActivity 的 onNewIntent 里原来直接
>   `startIfWanted` ——于是保活前台服务其实是在 `super.onCreate` 还没结束时就起来了（模拟器 logcat
>   实测 `Background started FGS` 时间早于 `super 完成` 那一行）。这一刻 Activity 还没上屏，
>   是最容易被 ROM 带走的时刻。现在两层都延后：`XzKeepAliveService.start()` 自带
>   `BOOT_AT/BOOT_DELAY=2500ms` 的进程启动闸（任何入口——Activity/插件/闹钟——都绕不过），
>   `scheduleKeepAlive()` 也用 Handler 延后 2.5s（webView 还没就绪时不能当场起）。
>   模拟器实测：FGS 从「super 之前」挪到 onResume 之后约 7 秒，启动轨迹顺序恢复正常。
>   桌面只保留一个完整包 `序字卡_v0.3.258-native-release.apk`（实验/裸壳/无桥等临时包已删）。
> ⚠ 自愈是兜底不是根治；根治仍需 K80 的 `下载/序字卡-上次启动-*.txt` 或 logcat。
>   判据：轨迹停在 `super 完成` 之前＝系统 WebView 初始化/主题层；出现「渲染进程退出」＝GPU/渲染层。

> ⚠ **2026-11-30（用户点「2 3」）——小窗里发语音 / 发表情 / 换一位**：
> ① **语音**：`XzChatFloat` 的「+」里多一枚「语音」，点它**开那张小输入卡并直接开始录**——
>   `QuickReplyActivity.open(ctx, cid, name, last, night, true)`（新增第 6 参 `voiceFirst` → `EXTRA_VOICE`）：
>   卡里不弹键盘，`voiceBtn.postDelayed(toggleRecord, 180)` 自动起录；说完「停 · 发」照旧的
>   `readAudioDataUrl → enqueueAttachment(OP_VOICE)` 那条链，一个字没改。
>   ⚠ **别改回「浮层里自己录」**：Android 11+ 的麦克风只给**前台 Activity**（"使用时"授权），
>   浮窗出现时 App 一定在后台，录出来是静音/被系统拦；而且权限框只能由 Activity 弹。
>   这条卡本来就在（图片也走它），现在只是多一个「一开卡就开始录」的入口。
> ② **表情**：不再把人踢回 App。`apkFloatBubbles` 给气泡补 `sticker`（只在 `m.media && (imgKind==='sticker'||kind==='sticker')`），
>   原生按最近 8 枚去重排一条 `HorizontalScrollView`（缩略图复用 `b.thumb`，`apkFloatPrimeMedia` 的抓取条件已放宽到 `kind==='sticker'`）。
>   点一枚 → `XzBridge.sendOp(OP_STICKER, 钥匙)` → core 的 `XZ.quickSticker` 落 `kind:'image'＋imgKind:'sticker'＋media`。
>   ⚠ **载荷是 media 钥匙不是字节**：表情包本来就在本机，重传 dataURL 既慢又掉画质；钥匙几十字节，所以 `OP_STICKER`
>   跟文字一样进 `queued()`（网页没起来/断网也能补发）。
> ③ **换一位**：长按头像／名字（拖拽仍靠短按按住，两个手势不抢）→ `togglePicker(true)` 铺满整窗的「换一位」目录，
>   行＝名字＋未读，当前那位有淡底；点一行 → `XzBridge.eval("XZ.apkFloatPick(cid)")` → 网页 `apkFloatPick` 钉住并立刻同步。
>   载荷多 `recents`（`XZ.apkFloatRecents(6)`：只 id／名字／未读，**不带头像 dataURL**；没聊过的不进这一列，按最后一条消息时刻排）。
>   ⚠ **钉住只影响 `apkFloatRefresh`**（切出去/回来还看这一位）；新消息的 `apkFloatSync({cid})` 会把它切回说话那位——
>   这是有意的：小窗的第一职责是「让你看见刚来的一句」。
> 量具 `tools/_smoke_float_polish.cjs` 扩到 **32 项**：静态守 `OP_STICKER` 四条（常量／`queued`／映射／`notify.quickSticker`）＋
> 原生三套（表情条／语音含授权回落／换一位含长按）；mock 桥下 D 段：表情气泡带钥匙、`recents` 按时刻排且含刚说话那位、
> `apkFloatPick` 立刻切且 refresh 仍停（reverse 由 `activeChat` 造），`quickSticker` 落库形状，桥口在。
> 回归 0 FAIL：`_smoke_apk_keepon_float`(77)／`_smoke_apk_quick_reply`(45)／`_smoke_apk_float_bg`(30)／`npm run check`。
> 无 CSS 改动、不占 v 号。发版 **0.3.256／`?v=`＝112870**（同一批里「语音」先从浮层自录改成开小卡直录），`dist/` 与 `android-app/www/` 已重出同步。
> 还没做：表情条只取「这段对话里出现过的」，没接字卡库里的表情收藏；换一位只列最近 6 位、不带头像。

> ⚠ **2026-11-30 聊天页横滑（用户：「聊天页面需要可以往左翻页打开侧边栏，往右翻页打开在顶部栏点击联系人头像打开的页面【联系人主页】」）**：
> ① 入口在 `js/swipe-nav.js`：`begin()` 定 `g.chat = (XZ.view === 'chuanxun' || body.dataset.view === 'chuanxun')`；**多选态 `XZ.fwdSelOn()` 为真时不接管**（勾选手势优先）。`move()` 里 chat 不按历史栈判 `blocked`，两边都可拖。
> ② `end()` 分支：`dx<0`（往左）→ `XZ.cxHidePanels()`（与顶栏三横线按钮同一口径）＋`XZ.openDrawer()`；`dx>0`（往右）→ `direction('forward', d)`＋`XZ.openProfile()`（**与 `#cxAva` 点头像同一口**，群聊会开群编辑器）。非聊天页仍走原来的 back/forward。
> ③ 复用原有手势闸：18px 方向锁（横要压过竖 1.5 倍）、26px 才接管、52px/0.65px·ms 松手判定、click 抑制；`touch-action`/竖向滚动不动。
> ④ 量具新增 `tools/_smoke_cx_swipe.cjs`（8 项：合成 TouchEvent；左滑开抽屉、右滑落 `#/profile`、竖滑与 <52px 小幅横移反向、隐藏顶栏后左滑仍开）；回归 `_smoke_msg_menu`(47)／`_smoke_call`(221)／`_smoke_watch_forward`(89)／`npm run check` 全绿，0 FAIL。
> ⑤ 无 CSS 改动、不占 v 号；发版 **0.3.253／`?v=`＝112867**，dist 与 android-app/www 已重出。
> ⚠ 只有聊天页这样映射；别的页右滑仍是历史返回，左滑仍是历史前进。若觉得左右方向与「翻页」直觉相反，只改 `end()` 里 `g.dx<0` 的那一支即可。

> ⚠ **2026-11-30（用户：「监视的状态…可以悬浮小框显示联系人在监视和偷看；现在的监视是多联系人才能触发，但我只有一个联系人就不适用」）——监视者有名有姓 ＋ 单联系人不再空转**：
> ① **根因在取料池**：`watchLeakQuote` / `watchLeakForward` 只从**别的单聊**取（跳过当前这位与群），只有一位联系人时池子恒空；监视期照开、左上角照挂，但一句都不会发生。监视本身又是匿名的（`data.watch` 只有 until/lastLeakAt）。
> ② **监视者有名有姓**：`data.watch.by`（load 白名单已接），`watchTick` 掷中时由 `watchPickBy()` 选一位——只有一位就是这位；多位时六成挑最近说过话的、其余随机。`XZ.watchBy/watchByName` 是唯一读口；`XZ.watchStatusText()` 改成「X 在看 · 还剩 N 分钟」。结束／关开关／删到没人都清 `by` 与 `seen`。
> ③ **单联系人的偷看对象＝你自己的过去**：`peekOwnChat(cid)`（view-chuanxun）只翻**半小时以前**的同会话消息与 `m.recall`（你撤回的那句；`revokeMsg` 早就留了可画底），返回载荷多 `tago`（多久以前）/`recall`。`watchLeakQuote` 在跨会话 `picks` 为空时回落到它（`forceCid` 给量具钉来源时不回落）。⚠ 判据是**时间**不是条数：对话一密会把几分钟前的话挤到十几条以外，光按「往前 N 条」会翻错（本次实踩，量具抓出 `recent:1`）。
> ④ **「刚看了什么」落账**：`XZ.watchMarkSeen({kind:'recall'|'old'|'xchat',…})`＋`XZ.watchSeen/SeenText`；说明层多一行「它刚看了」。
> ⑤ **界面**：`#cxWatch` 的 `<span>` 加了 `.cwx-tx`，`paintHero` 写「X 在看」＋ aria「X 正在看」；长名字 CSS 省略。网页小窗（`.wf`）头像旁多一枚 `.wf-eye`（SVG 眼睛，`hidden` 由 `wfPaint` 控），聊天流顶部一行 `.wf-watch`「X 正在看你 · 刚翻了…」；收成球时 `wf--watch` 只把描边实一档（明度差，不加色相）。**APK 原生浮窗（Java）这轮没动**，`webFloatSync` 在 APK 里本来就 `return`。
> ⑥ CSS 在 muse-views.css **v231** 段（`.wf-eye`／`.wf--ball.wf--watch`／`.wf-sys.wf-watch`／`.cwx-tx`）。⚠ 并行会话的 v232 段也在文件尾，按段题找。
> 量具 `tools/_smoke_watch_forward.cjs` 扩到 **89 项**（[8] 单联系人：`contacts()` 打桩成一位／`by` 落在这位／40 次取料里撤回与三天前各中、刚说的填充句 0 次／来源行「你撤回的那句」／小标点名／说明层「它刚看了」／浮窗眼睛与「正在看你」）。
> 回归 `_smoke_msg_menu`(47)／`npm run check` 全绿，0 FAIL。发版 **0.3.249／`?v=`＝112864**、探头那一拍发 **0.3.252／`?v=`＝112866**（并行会话期间又抬过 0.3.250/251，产物已含本段），`dist/` 与 `android-app/www/` 已重出同步。**没做**：APK 原生浮窗头像旁那枚眼睛（探头已走系统行，见 ⑦）、输入框草稿/搜索记录/跨功能（日程经期占卜）的偷看源。
> ⑦ **小框「探头」（同日，陪伴感）**：留意期里、人在别的应用、小窗开着时，`XZ.apkPeekTick()`（app.js，挂在 30 秒总钟**后台那一支**）按 `APK_PEEK_PCT=35` 掷签：中了就在小窗里接一条 **system 短话**（`{id:'__peek'}`，`apkFloatSync` 注入），4.5 秒后 `XZ.apkPeekClear()` 收回；不落聊天／不加未读／不响不震。两次掷签隔 2~5 分，一段留意期最多 3 次（`data.watch.peekN/peekNextAt`，load 白名单已接，开／结束／关开关都清零）；句子跟钟点变。**APK 原生部分一行没改**——`apkFloatSync` 的 `bubbles/last` 本就能带它，Java 那边 system 行是居中 11sp 浅灰，正好像一句悄悄话。量具 `tools/_smoke_apk_float_bg.cjs` 扩到 **30 项**（C1 静态守后台那一支；C2 真探；C3 载荷末尾 system 且就是 last；C4 不落聊天／不加未读／不弹通知；C5 自收回；C6 一段最多 3 次；C7 反向三道闸；C8 没桥不探）。

> ⚠ **2026-11-30（用户：「还能怎么优化悬浮框？」→ 点「1 4」）——小窗四处使用体验**：
> 量过一遍再动手：三种形态（聊天窗／字幕横条／联系人小卡）、透明度／出现时机／自由尺寸／位置复位／通话小窗三档样貌
> 都已经在 `XzChatFloat.java`＋`XZ.openFloatPanel` 里齐了，缺的是**用时最会硌手的两处**：
> ① **聊天窗只能点「发送」**：`EditText` 是 `singleLine` 但没有 editor action，输入法上那颗「发送/完成」键按下去毫无反应。
>   现在 `input.setImeOptions(IME_ACTION_SEND | IME_FLAG_NO_EXTRACT_UI)` ＋ `setOnEditorActionListener`（认 SEND／DONE／
>   `KEYCODE_ENTER` 的 ACTION_DOWN 兜底），发完焦点仍在框里（`send()` 原来就 `requestFocus`），可以连着打下一句。
> ② **字幕横条看不出谁在说**：群成员的句子、我自己刚回的那句，字幕条只有正文。网页侧
>   `XZ.apkFloatBubbles` 给每条气泡补 `sender`（`m.sender`），`XZ.apkFloatSync` 按**最后一条气泡**算 `speaker`：
>   `from==='me'` → 「我」；`from==='ta'` 且是群、有 `sender` → `XZ.memberName(cid,sender)`；**1:1 里 TA 说的留空**（字幕条仍只露一句）。
>   原生 `speaker` 字段在 `paint()` 的字幕分支拼 `SpannableStringBuilder`：前缀小一号（`RelativeSizeSpan(.86)`）＋淡一档
>   （`ForegroundColorSpan(0xB3F7F7F7)`），正文不动。隐私档（`lock !== 'full'`）`bubbles` 为空 → `speaker` 也是空，不署名。
>   ⚠ `XZ.memberName` 先认**联系人本体**的名字、群成员栏的 `nick` 才优先——量具里要把这位改名才能量出「署名来自成员」。
> ③ **新消息轻震（用户点的「1」）**：浮窗是静默的，后台通知关着时就完全没提示。`core.js` 的 `XZ.push` 给
>   **TA 的消息**带 `cue:true`（自己说的不带），`app.js` 的 `floatCueWanted(cid)` 再判一次：**这一条本来会弹系统通知就不震**
>   （一条消息两声太吵）、**静音档（`notifyMode==='silent'`，按人优先）也不震**；判据与 `notify.js` 的 `bgOn/srcOn/permCache`
>   同一套，不另立开关。原生 `apply()` 在 `collapsed` 分支**之前**调 `cueVibrate()`（整窗与小球都要提示），
>   18ms `VibrationEffect`、`lastCueAt` 1.5s 节流——一轮说两三句只震一次。⚠ `VIBRATE` 权限清单里本来就有。
> ④ **引用条上的「复制」（用户点的「4」）**：长按气泡**仍然是引用**（手势不动），`quoteBox` 多一枚 `quoteCopy`「复制」——
>   点一下 `ClipData.newPlainText` 抄走这句、toast「已复制」、**收起引用条**（想引用的人接着打字就行）。
>   ⚠ 复制完清 `pendingQuote` 是有意的：留着引用条，下一条消息会莫名带上引用。
> 量具 `tools/_smoke_float_polish.cjs` **22 项**：静态守 editor action／speaker 前缀／复制钮与剪贴板／cue 节流与判据／payload；
> mock 桥下 speaker 五种（1:1 我→「我」、1:1 TA→空、群成员→成员名、群里我→「我」、隐私档→空）＋
> cue 四种（通知关→1、我发→0、通知开→0、静音→0）＋零异常。
> 回归 0 FAIL：`_smoke_apk_keepon_float`(76，A24 改成认 `XzBitmap.decodeDataUrl`——并行会话把头像解码换了实现)／
> `_smoke_apk_float_bg`(21)／`_smoke_notify_switches`(92)／`npm run check`。
> 没做、留给用户点头的：浮窗里发语音/表情（现在「表情」会跳回 App）、浮窗换联系人。
> 无 CSS 改动、不占 v 号。发版 **0.3.250／`?v=`＝112864**（`js/version.js`／`js/changelog.js`／`index.html`／`sw.js`／`tools/shell-manifest.json`），
> `dist/` 与 `android-app/www/` 已重出同步。（同一批里回车即发＋字幕署名先发过 0.3.246／112861。）

> ⚠ **2026-11-30（用户：「现在版本apk一直闪退 红米k80」）——壳里先装黑匣子 ＋ 启动路径加固**：
> ① **先有日志再谈修**：新增 `XzApp`（清单 `android:name=".XzApp"`）＋包内 `XzLog`。
>   `XzLog.mark()` 在 Application / MainActivity onCreate·onResume·onNewIntent·onDestroy、
>   Service onCreate·startForeground、inset 回调、各原生桥动作处记最多 80 条带毫秒的面包屑（进程内环形，不落盘）；
>   默认异常处理器把「版本／机型／Android／线程／完整堆栈／面包屑」同步写成
>   **`下载/序字卡-崩溃-YYYYMMDD-HHMMSS.txt`**（Q+ 走 MediaStore.Downloads，免权限），
>   应用私有 `files/crash/` 另存一份。下次再闪退，取那个 txt 就行，不必连电脑抓 logcat。
> ② **前台服务失败不再变成进程级崩溃（这轮最可能命中的一条）**：`XzKeepAliveService.startForegroundCompat`
>   失败时除 `running=false` 还要 **`stopSelf()`**——`startForegroundService` 已欠系统一次 `startForeground`，
>   5 秒内不补会抛 `ForegroundServiceDidNotStartInTimeException`，它 catch 不到，表现正是
>   「打开几秒后自己闪退」且每次启动重演。**别把 stopSelf 删掉**。
> ③ **取系统资源兜底**：`status_bar_height` 的 `getIdentifier` 返 0 时不再 `getDimensionPixelSize(0)`
>   （会抛 `NotFoundException`），改为 `24dp × density`；`updateSafeTop`／inset 回调／`applySystemBars`／
>   `postWebPaint`／`getSafeTop` 全部兜住。
> ④ **网页调上来的原生动作统一走 `ui(tag, runnable)`**：通知／浮窗／小组件／快捷方式／小窗回话失败只记 mark，
>   不再把 UI 线程异常抛给进程；`onCreate` 里的 `addJavascriptInterface`／`XzBridge.attach`／`XzBackNav.register`／
>   四个启动 Intent 分叉也逐个兜住。
> ⑤ **渲染进程崩溃不再杀掉整个 App（0.3.245，用户复报「打开就闪退」后追加）**：Capacitor 的
>   `BridgeWebViewClient.onRenderProcessGone` 在没有监听器时返回 false，系统会把**整个 App 进程**杀掉——
>   这不是 Java 异常，默认异常处理器抓不到，所以之前连崩溃文件都没有。现在 `MainActivity.installRendererGuard()`
>   用 `Bridge.addWebViewListener` 认领这次崩溃（return true），把启动轨迹导进「下载」，然后 `finish()` + 500ms 后
>   重开一次；20 秒内再崩就只收日志不重开（防重启循环）。⚠ 别把 return true 去掉，去掉就退回「整个进程被杀」。
> ⑥ **启动轨迹（0.3.245）**：`XzLog.trace()` 逐行追加到 `files/boot/trace.txt`；`XzApp.onCreate` 判上一次是否走到
>   `onResume`（`xzk_boot.ok`），没走完＝异常启动，下次启动把上一份轨迹导成
>   **`下载/序字卡-上次启动-时间.txt`**，并累计 `badBoots`；`badBoots >= 2` 时 onCreate/onResume **先不拉保活服务**
>   （启动路径上唯一「起系统服务」的动作），先让 App 起来把日志拿到。日志里还多记了 `WebView.getCurrentWebViewPackage()`。
> ⑦ **同轮修掉的真实缺陷**：通知发号器落盘（`xzk_notif.next_id`，重启不再顶掉别人未看的通知）；`SCHEDULE_EXACT_ALARM`
>   已声明（未放行仍走不精确提醒）；`allowBackup=false`（聊天/字卡/图片不再进系统云备份，搬机器走站内导出/导入）。
> ⚠ 这轮**仍没有 K80 上的现场证据**；但「打开就闪退且无 Java 崩溃文件」现在会留下
> `下载/序字卡-上次启动-*.txt`（最后一行就是死前最后一步）或 `下载/序字卡-崩溃-*.txt`。
> 出包 **0.3.245-native-release**（`?v=`＝112860，release 签名 CN=XuZiKa，versionCode 高于 0.3.244，可直接覆盖安装）。
> **下一步判据**：若 `上次启动` 轨迹停在 `super 完成` 之前 → 是系统 WebView 初始化/主题层的问题（与站内代码无关，
> 要先查系统 WebView 版本/更新）；停在 `渲染进程退出` → 是网页把渲染进程干掉了，按轨迹最后一屏内容查。

> ⚠ **2026-11-30 0.3.255（用户：「序字卡没有言字卡一样的【信息诊断】和【屏幕诊断】」）——诊断页 + 错误沉淀**：
> ① **错误沉淀挂得早**：新文件 `js/diag.js` 排在 `js/version.js` 之后（index.html／`tools/shell-manifest.json`／`sw.js SHELL` 三处同序），
>   加载即接 `window error`（含资源加载失败，capture=true）与 `unhandledrejection`，最近 40 条写 `localStorage['xz-diag-errs']`。
>   所以「一打开就报错」那一发也抓得到，不用等用户会开控制台。
> ② **两页报告**：`XZ.Diag.open('info'|'screen')` → `XZ.sheet(..., {full:true})`。
>   信息诊断＝应用/设备/系统偏好/运行环境/存档条数/设置摘要/**APK 原生**/最近错误；屏幕诊断＝视口与 100dvh/安全区与 `--kb`/
>   横向溢出点名/字号地板（<11px，跳过 mono 小戳）/浮层 z-index/当前页面 + 0.5s 实测帧率（仅点开时量）。
>   两页都能「复制」「导出 .txt」（走 `XZ.download`，APK 直接落「下载」）；信息诊断另有「清空错误（N）」。
> ③ **APK 原生节**：`MainActivity.XzAndroidBridge.diagNative()` 返回 JSON——版本名/号、`WebView.getCurrentWebViewPackage()`、
>   通知权限/悬浮窗、保活 running、`XzApp.badBoots`、崩溃文件数、`boot/trace.txt` 末尾 10 行（`tailOf` 只从尾部读，不整份读）。
>   **只读、不含路径与聊天内容**；老壳没有这一节，网页会自动降级成一句提示。
> ④ **入口**：`DV_SETS` 的「这台设备」组多了 `diag`／`screendiag` 两行（`DI.diag` 心电折线 / `DI.screenDiag` 显示器十字尺），
>   `wireSettingsDir` 里点开各自的面板；CSS 在 muse-views.css **v233** 段（`.diag-wrap/.diag-acts/.diag-btn/.diag-out`，灰阶、无新色相）。
> ⑤ **报告边界**：只写版本、条数、几何与错误堆栈，不写聊天/字卡正文；存档一节只报联系人/会话/消息/字卡/信件**条数**。
> 量具新增 `tools/_smoke_diag.cjs`（29 项：两行在/整页壳/五节齐全/导出文件名与内容/错误入环→报告可见→清空/
> 屏幕四节与两条判据/异步 throw 被 sink 抓到/零异常），截图 `_shots/_diag_info.png`／`_diag_screen.png`。
> 回归：`_smoke_diag`(29)／`npm run check` 全绿；发版 **0.3.255／`?v=`＝112869**（0.3.254/112868 是并行会话的小窗语音/表情/换一位）。
> **没做**：一份压缩包同时收「信息诊断+屏幕诊断+崩溃文件」；截图随包导出（DOM 截图要额外依赖，先不引）。

> ⚠ **2026-11-30 0.3.251（用户：「继续检查还有没有问题」二轮）——闹钟丢事件 / 小框发图 / 启动误判 / 附件死循环**：
> ① **系统闹钟到点丢「是什么事、哪位」（真 bug）**：`XzQuickActionReceiver.arm()` 拼好了带 `EXTRA_KIND`／`EXTRA_CID`
>   的 Intent，却把 `wakePi(ctx)`（内部另建一枚**没有 extras** 的 Intent）交给 AlarmManager——闹钟醒来
>   `fireWake` 读到的 kind 是 null、cid 是空串：主动开口被当成「回话」、来电/来信也全走 reply 且不知道是哪一位。
>   现在 arm 用带 extras 的 Intent 建 PendingIntent（`wakeFlags()`），SecurityException 兜底那支同样重建；
>   `wakePi()` 只留给 cancel（身份只看 component+action+requestCode，extras 不影响取消）。
> ② **后台唤醒被误判成「异常启动」**：`XzLog.startBoot` 原来只看 `xzk_boot.ok`——闹钟广播／通知按钮／BOOT_COMPLETED
>   起的进程也会走 Application，但永远到不了 onResume → 下次开 App 被记一次 bad，攒到 2 次还会跳过保活服务。
>   现在读上一份轨迹：**里面没有 `MainActivity.onCreate` 就当后台进程**，不导出、不计数。
> ③ **小框回话卡发不了图**：`QuickReplyActivity` 带 `android:noHistory="true"`，点「图片」去相册时这张卡当场
>   finish，`startActivityForResult` 再没有接收者。已去掉 noHistory（不占最近任务靠 excludeFromRecents）＋
>   补 `onNewIntent`：卡片还开着又换了另一位时 `recreate()` 重读 Intent，**别把 B 的话发进 A 的会话**。
> ④ **附件队列死循环**：`flushAttachments` 遇到 `text == null`（>8MB／被清掉）原来每 1.5s 重试到天荒地老；
>   现在丢掉这条（`removeAttachment`）并 toast 一次；`enqueueAttachment` 对 >8MB 的 dataURL 直接返回 false。
> ⑤ **小窗顶部让位单位**：网页 `safeTop` 是 CSS px≈dp，`XzChatFloat.build` 直接当物理 px 用，高密度机上
>   `minY` 小一倍多、能拖进状态栏/挖孔。改 `dp(safeTop)`。
> 回归：`npm run check` 全绿；产物 manifest 已无 `noHistory`，有 `.XzApp`／`allowBackup=false`／`SCHEDULE_EXACT_ALARM`。
> 发版 **0.3.251／`?v=`＝112865**（0.3.250/112864 是并行会话的监视者点名与小窗四条，本支接在它后面）。
> 仍刻意没动：`allowMixedContent`＋明文、对外接收分享、`XzBridge` 15s toast、`cancelOne`／`payloadFor` 死代码；
> `cancelGroup` 在回完一条时清掉这一位全部通知（现行口径，像「回复即已读」）。

> ⚠ **2026-11-30 0.3.247（用户：「继续检查还有没有问题」）——通知回话丢字 / 小组件推送崩进程 / 头像 OOM**：
> ① **通知栏「回一句」发不出去（真 bug）**：`XzNotifier.replyAction` 的 PendingIntent 用了 `FLAG_IMMUTABLE`，
>   而 RemoteInput 的结果是系统以 fill-in 塞进这个 Intent 的——IMMUTABLE 会丢掉 fill-in，
>   `XzQuickActionReceiver.readReply` 永远读到空串，用户敲完字只看到「还没写要回的话」。
>   现在这一枚单独走 `replyPiFlags()`：31+ 用 `FLAG_MUTABLE`，31 以下不加 IMMUTABLE。
>   ⚠ 只给接 RemoteInput 的那一枚放 mutable；`actionPi`／`simpleAction`／`callAction` 保持 immutable。
> ② **小组件推送可能带走进程**：`XzWidgetProvider.push` 的 `build`／`updateAppWidget` 原来没有兜底；
>   小组件在推送途中被删掉时 `updateAppWidget` 抛 `IllegalArgumentException`，而 push 还会从
>   `onUpdate`／`onEnabled`（系统回调）进来 → 整个 App 崩。现在按 id 逐个 `try/catch(Throwable)`＋记 mark。
> ③ **头像/缩略图 OOM**：`shortcutIcon`、`XzWidgetProvider.setAvatar`、`XzChatFloat.applyAvatar/decodeThumb`
>   原来直接 `decodeByteArray`——用户相册原图（4000×3000≈48MB Bitmap）会 OOM（Error，catch Exception 兜不住）。
>   新增 `XzBitmap.decodeDataUrl(data, maxDim)`：先 `inJustDecodeBounds` 探尺寸、按最长边下采样再解，并吞 OOM。
>   用量：通知 1024（`XzNotifier.decode` 本来就有）、快捷方式/小窗 256、小组件 144。
> ④ **「晚点回」闹钟二次抛**：`XzNotifier.snooze` 的 SecurityException 兜底分支自己也可能抛（Receiver 里抛＝进程崩），已再包一层。
> 回归：`npm run check` 全绿；`_smoke_native_notify_media`(22)／`_smoke_apk_wake`(16)／`_smoke_apk_shortcuts_share`(21) 全过。
> 发版 **0.3.247／`?v=`＝112862**（注：0.3.246/112861 被并行会话用作「小窗回车发送」，本支接在它后面）。
> 刻意没动的：`allowMixedContent`＋明文（网易云外链要用）、对外接收分享（功能本身）、`XzBridge` 15 秒超时 toast（小烦）；
> `XzNotifier.cancelOne`／`XzWidgetProvider.payloadFor` 是死代码，留着未删。

> ⚠ **2026-11-30（用户：「apk 有悬浮小框，但是无法触发联系人主动发送消息」）——APK 里后台也跑「TA 主动开口」（不看小窗）**：
> ① **真因是那道隐藏让位闸**：30 秒总钟（`js/app.js` boot 里那枚 `setInterval(..., 30000)`）的 `document.hidden`
>   分支**不跑 `asTick`**（2026-11-19 起的口径：主动开口按可见性让位）。可聊天小窗恰恰是「人不在 app 里」时用的——
>   切出去之后 TA 永远不先开口，小窗只会在切出去那一下定格，等我先说话才有新气泡，用户看到的就是「有浮窗但 TA 从不主动发消息」。
>   **修法**：后台分支在 `return;` 之前加 `if (XZ.apk && XZ.apk.on && XZ.apk.on()) tick('asTick');`。
>   ⚠ 口径两拍：这一轮先按「只在小窗开着时」做（`XZ.apkFloatOn()` 把门），用户看完当场点头**放开**——
>   现在是 **APK 里一律跑，不看小窗开关**（他要的就是「切出去 TA 也能自己发消息，走系统通知」）。
>   **浏览器不动**：`apk.on()` 为假，后台标签照旧不跑 asTick（那边定时器本来就被节流，且这条要的是系统通知）。
>   代价：APK 里「后台保活」会常驻（设置 → 消息提醒 →「开启后台保活」可关；关掉后进程被回收时只剩可点提醒）。
>   夜里让位／通话增频让路／过期不补发这些闸都还在 `XZ.asTick` 自己里面，这一拍只负责给它机会。
> ② **第二层是闹钟**：`XZ.apkNextEvent()` 从前只排「回话／来电／回信」，`asAt` 从没排过——
>   `XZ.apkWakeFire` 里那条 `kind === 'chat'` 分叉是**死支**（一直没人排到它），而 `keep.sync()` 也只认这支事件表：
>   asAt 不进来，一进后台，前台 Service 与系统闹钟都收掉，进程一冻就再没人叫醒。
>   现在 `apkNextEvent` 在 APK 里把**最早的一条 `data.asAt`** 也 `put(..., 'chat', cid, …)`：
>   群不排（`asTick` 同口径）、这一位 `asChat.on === false` 不排；`apkWakeFire('chat')` 到点直接跑 `asTick`
>   （过点仍在 3 分钟宽限内就真说，过期只重排），进程被杀则由 `XzQuickActionReceiver` 回落成一条可点提醒。
>   ⚠ `put()` 只收前后 10 分钟内的钟——主动开口的排期间隔默认 1~10 分，正好落在窗内；把间隔调到几小时的，
>   闹钟那条路不管它（timer 那条路照走），这是既有口径，别当 bug 改。
> ③ **顺手补回一条被并行会话弄丢的守卫**：`XZ.webFloatSync` 开头本应有
>   `if (XZ.apk && XZ.apk.on && XZ.apk.on()) { wfHide(); return false; }`（2026-11-28 v189 的口径：
>   APK 里只留系统浮层，站内浮窗是给浏览器/PWA 的替身）。现码里这条没了，于是 APK 离开聊天页会
>   **同时**浮出网页浮窗＋系统浮窗——`_smoke_apk_keepon_float` 的 B6h 一直红在这条。已补回。
> 量具新增 `tools/_smoke_apk_float_bg.cjs`（21 项：静态守后台分支与 `apkNextEvent` 的 asAt 支都只由 `apk.on()` 把门；
> mock 桥＋截下那枚 30 秒 setInterval——asAt 变 `kind:'chat'` 并交给系统闹钟／关掉小窗照样排（用户点头那格）／
> 没有 APK 桥就不认 asAt（反向）／后台那一拍真落话且小窗开着时载荷同步带上新气泡与未读／
> 同一拍关掉小窗照样落话但不推浮窗（系统通知照发）／没有桥那一拍一句不落（反向）／
> `apkWakeFire('chat')` 那条闹钟路也真落话）。回归 0 FAIL：`_smoke_apk_keepon_float`(76)／`_smoke_apk_wake`(16)／
> `_smoke_reply_odds`(55)／`npm run check`。无 CSS 改动、不占 v 号。
> 发版 **0.3.244／`?v=`＝112859**（`js/version.js`／`js/changelog.js`／`index.html`／`sw.js`／`tools/shell-manifest.json`），
> `dist/` 与 `android-app/www/` 已重出同步。（第一拍按「只在小窗开着」发的 0.3.243／112858 已被本拍盖过。）

> ⚠ **2026-11-30 v223（用户：「设计有概率触发【被监视状态】不同会话的消息可以被引用、可以串；用户可多选跨会话转发；被监视的联系人也可以」）——被监视状态 / 跨会话引用 / 多选转发**：
> ① **监视期是全局的**（不按人）：`settings.watch = { on, pct, minMin, maxMin, durMin, durMax, quotePct, leakPct }`（出厂 `开·25%·30~120 分·5~15 分·40%·25%`）；`data.watch.until / lastLeakAt`＋`data.watchNextAt` 存绝对时刻（load 白名单已接）。`XZ.watchTick` 照 `asTick` 骨架（首拍只排期、过点 3 分钟只重排），挂在 boot 与 30 秒 tick 的 visible/hidden 两支。`XZ.watchCfg/Set/On/LeftMin/StatusText` 是唯一读写口；**不进 `XZ.PERMS`**（全局状态，三枚预设不重置它）。
> ② **淡提示**：监视期聊天页左上角（抽屉钮下方）一枚 `#cxWatch`（眼睛 12＋「被监视」11），`paintHero` 按 `XZ.watchOn()` 显隐；点开 `XZ.openWatchInfo()` 说明层（状态＋剩余分钟＋去设置调）。CSS 走 `--chrome-*`，灰阶不加色相。
> ③ **跨会话引用**：监视期回话链先试 `watchLeakQuote(cid)`（只从别的单聊取我说过的话，`quotePct`），没中才走原来的同会话 `quoteProb`；`m.quote` 多 `xcid/xname`，`quoteWho/quoteHTML/paintQuoteBar` 认它，气泡顶部多一行 `.qx-src`「来自与「X」的对话」。用户侧：监视期长按菜单多 `data-mm="xquote"`「从别处引用」→ `XZ.openWatchQuotePicker()`（按会话展开最近可引的话）→ `XZ.cxSetQuotePayload(payload)` 挂到引用条。
> ④ **TA 跨会话转发**：`roundDone` 前 `watchLeakForward(cid)`（非群、`leakPct`、3 分钟冷却）把别处 1~2 条并成 `kind:'fwd'` 卡片落当前会话，`fwd.leak=true`，卡头写「转来 · 来自与「X」的对话」。
> ⑤ **多选跨会话转发（常驻，不归监视期管）**：模块层 `fwdSel`（切联系人**不丢**，离开聊天页 cleanup 才清）；长按菜单 `data-mm="sel"`「多选」→ `.cx.sel-mode`（composer 收起）＋`#cxSelBar`（已选 N 条 · M 段对话 / 转发 / 取消）；点任意 `.msg[data-mid]` 勾选，`paintList` 末尾 `selSyncMarks()` 套回。转发时把所选项快照成**一张** `kind:'fwd'` 卡（`from:'me'`，多来源行首标 `源 · 说话人`），`XZ.openForwardPicker()` 选目标；上限 30 条。
> ⑥ **卡片与钩子**：`fwdHTML` 渲染（`--solid` 纸面＋发丝边；转来用虚线边）；`msgKey` 纳入 `m.fwd`；`copyTextOf/quotePayloadOf/chatMsgLine/revokeMsg` 都认 `fwd`。**菜单数组变了**（默认 `复制/引用/多选/撤回`，TA `复制/引用/多选`，图 `引用/多选`），`_smoke_msg_menu` 已同步。⚠ 群聊不参与 TA 自动串话（成员署名会串味）；用户多选/转发群照常。⚠ `--paper` 在 glass 档半透，转发卡必须用 `--solid`。
> CSS 在 muse-views.css **v225** 段；本段发版 **0.3.231／`?v=`＝112850**（`js/version.js`／`js/changelog.js`／`index.html`／`sw.js`／`tools/shell-manifest.json`）；并行会话随后抬到 **0.3.232／112851**，`dist/` 与 `android-app/www/` 已按最新重出同步（产物已含本段）。
> 量具新增 `tools/_smoke_watch_forward.cjs`（44 项：监视钟开/结束／设置行只写全局／露标与说明层／跨会话引用与 `m.quote.xcid`／自动引用 helper／**回话链真的挂上跨会话引用**／漏话卡与冷却／多选跨两段并成转发卡／零异常）；回归 `_smoke_msg_menu`(47)／`_smoke_perm_center`(50)／`_smoke_call`(221)／`_smoke_reply_odds`(55)／`_smoke_page_polish`(39)／`_smoke_lang`(37)／`_smoke_ta_gender`(19)／`npm run check` 全绿，0 FAIL。截图 `_shots/_watch_{chip,info,sel,forward}.png`。

> ⚠ **2026-11-30 v226（用户接着上一轮：「转发消息我要转发原生的，你预览的只有文字消息，没有图片，没有其他互动的卡片」）——转发件改为原样消息**：
> ① **转发项存整份可画载荷**：`fwdSnapshotOf` 把原消息按 `FWD_MSG_KEYS` 白名单深拷进 `it.m`（kind/text/media/inline/imgs/rp/gift/giftbox/takeout/box/glyph/divine/ask/mentions/quote…），旧 `text/img/inline` 三格只作老档兜底；inline dataURL >200KB 丢掉（有 media 钥匙就从本机取字节）。
> ② **画法借原生渲染器**：聊天页 mount 里装 `fwdRenderHook`（cleanup 摘掉）；`fwdRender` 对每条 `it.m` 调 `fwdNativeBody`——普通气泡/题卡/图片/语音走 `bodyOf`，红包/礼物/外卖/周边等互动卡走 `listItems` 的原生分支并剥掉 `.msg` 外壳。**不再输出「[图片]」「[红包]」文字占位**；说话人写在卡片上方，多来源行首标 `源 · 说话人`。
> ③ **快照只读**：转发卡里图片/卡片按原样显示，但卡内 `button`／`[role=button]` 一律 `pointer-events:none`（`[data-fwd-native]` 内的点击在 `#chatList` 代理最前面 return），领取/拆盒/存图不会落到源消息；`.fwd-list` 去掉 230px 内滚，卡跟着页面滚。
> ④ CSS 在 muse-views.css **v226** 段；量具 `tools/_smoke_watch_forward.cjs` 扩到 **51 项**（新增：原生载荷含 rp/image、转发卡真画出 `.rp-card` 与 `.msg-bubble.pic img`、卡内按钮不可误触、点转发红包不弹领取确认）；回归 `_smoke_msg_menu`(47)／`_smoke_call`(221)／`npm run check` 全绿，0 FAIL。截图 `_shots/_watch_forward.png`（昼）／`_watch_forward_night.png`（夜）。发版 **0.3.236／`?v=`＝112853**，dist 与 android-app/www 已按最新重出。

> ⚠ **2026-11-30 v227（用户再澄清：「打开要可以查看完整，真的像微信转发聊天记录一样；没打开前当然是正常的，就之前那种模式」）——转发卡收起 + 点开整页**：
> ① **列表里是收起的转发卡**（v225 那种提要形态回归）：`fwdRender` 只给 3 条摘要（说话人＋`it.text` 占位/小缩略图）＋「…… 还有 N 条」＋页脚「N 条聊天记录 · 点开看完整 ›」，挂 `data-fwd-open`；不再把整串原样卡摊在消息列表里。
> ② **点开＝整页转发记录**：`#chatList` 的 click 代理认 `.fwd-card[data-fwd-open]`，从 `data-mid` 取回消息调 `XZ.openForwardDetail(m.fwd)`（mount 里装、cleanup 摘）；`XZ.sheet('转发记录', …, {full:true})` 按 `fwdNativeBody` 把**每一条**原样画出（图/语音/红包/礼物/外卖/周边卡），说话人行在左/右按 `it.m.from` 对齐，`hydrateMedia(bd)` 补图字节，不限条数。
> ③ **快照只读**：详情页 `.fwd-detail-body[data-fwd-native]` 内 `button`／`[role=button]` 仍 `pointer-events:none`，点红包不会弹领取确认。
> ④ CSS 在 muse-views.css **v227** 段；量具 `tools/_smoke_watch_forward.cjs` 扩到 **53 项**（新增：列表卡是收起提要、点开整页 5 条齐全、整页真画 `.rp-card` 与 `.msg-bubble.pic img`、详情页按钮不可误触/点红包不弹确认）；回归 `_smoke_msg_menu`(47)／`_smoke_call`(221)／`npm run check` 全绿，0 FAIL。截图 `_shots/_watch_forward.png`（收起卡）／`_watch_fwd_detail.png`（点开整页）。本段发版 **0.3.238／`?v=`＝112854**；并行会话随后抬到 **0.3.239／112855**，dist 与 android-app/www 已按最新重出（产物已含本段）。

> ⚠ **2026-11-30 v229（用户：「帮我修复，转发是我和联系人说的话都可以选，像微信一样」+ 上轮列的缺陷）——来源名字 / 不挑说话人 / 隐藏顶栏仍见标**：
> ① **来源名字归位**：`listItems` 多第四参 `srcCid`，内部用 `nm()/meNm()/word()/grp()` 四个包装替换 `XZ.contactName()/meName()/taWord()/isGroup()`；`fwdNativeOf` 把 `__srcCid` 存进快照，`fwdNativeBody` 画卡时传回来源 cid。于是转发详情里红包落款写「乙 发出」而不是目标会话的名字。⚠ 包装函数的 else 分支必须直接调原生 API，别写 `return nm()` 之类——Python 批量替换会把它们自己换掉，造成无限递归（本次实踩，页面整页挂不起来）。
> ② **不挑说话人**：`watchLeakQuote(cid, forceCid?)` 去掉 `from !== 'me'` 限制，我说的和 TA 说的都能被跨会话引用，`q.from` 照原样落；`watchLeakForward(cid, force, forceSrc?)` 分 `mine/theirs` 两池，两边都有话时 n 至少 2、一边一句；手动多选本来就可选双方（量具现在钉 `froms` 同时含 me/ta）。选择器提示同步改成「你说过的和对方说过的都能挑」。
> ③ **隐藏顶栏不再吃掉监视标**：`#cxWatch` 从 `.cx-hero` 子节点改成兄弟（hero 有 `display:none` 开关），CSS v229 `z-index:6` 压过 hero 的 5；`paintHero` 显隐逻辑没动。
> ④ CSS 在 muse-views.css **v229** 段；量具 `tools/_smoke_watch_forward.cjs` 扩到 **59 项**（新增：隐藏顶栏时标仍在、对方说的话可被自动引用、转来卡两边都有话、六条勾选含双方、详情红包落款「乙 发出」）；回归 `_smoke_msg_menu`(47)／`_smoke_call`(221)／`npm run check` 全绿，0 FAIL。发版 **0.3.240／`?v=`＝112856**，dist 与 android-app/www 已按最新重出。

> ⚠ **2026-11-30 v232（用户点优化项「1 2 3 4 6」）——多选保活 / 详情分组 / 详情可看可听 / inline 转存 / 监视可发现**：
> ① **多选跨页面保活**：`fwdSel` 不再在聊天页 cleanup 时清空；`fwdSelSave()` 把 `{on,items}` 写进 **sessionStorage**（键 `xuzika-fwdsel`，只活这个标签页），模块加载时 `fwdSelLoad()` 读回并按真实消息 `fwdSelPrune()`（删过/清过的摘掉）。切联系人/去设置页/整页刷新都接着勾；只有「取消/转发完成」才清。抽屉联系人行加 `.c-sel`「已选 N」（`XZ.fwdSelCountOf(cid)`，app.js `paintContacts`）。
> ② **详情按来源分组**：`openForwardDetail` 按 `it.m.__srcCid`（老档回落 `it.src` 名字）分组，每组一根 `.fwd-dgroup-hd`（头像 26＋名字＋N 条），行内不再重复「源 · 说话人」；来源联系人没了只显示快照名、不借当前会话的头像。
> ③ **详情可看可听**：点 `.fwd-detail-body` 里的图片 → `#xzFwdLight`（复用 `.wf-light` 灯箱，src 已 hydrate 就用，否则按 `data-media` 取）；点 `[data-voice]` → 复用 `playVoice`。领/拆/存图等会改状态的按钮仍 `pointer-events:none`（v226/v227 口径不动）；关闭详情时停掉详情里正在播的语音。
> ④ **inline 图转存**：`forwardSelectionTo` 变 Promise，先 `fwdUpgradeInline()` 把没有 media 钥匙的 inline 图 `XZ.media.putData` 存进 IndexedDB 换钥匙（失败保留 inline），再落转发卡；不再把 base64 复制进每条转发。⚠ 调用方 `XZ.openForwardPicker` 已改 `.then(ok=>fwdSelReset())`，别再按同步布尔用。
> ⑤ **监视可发现**：回复设置行体加「现在试一次」（按 `durMin` 立刻开一段，`watchChromePaint` 同步刷新状态）；`XZ.watchChromePaint()` 在 `watchSet/watchTick` 写 `body.xz-watch-on`，CSS v231 给子页顶栏 `.tb-title::after` 与抽屉齿轮 `.dw-tool.has-watch::before` 各一粒 5px 灰点（聊天页有 `#cxWatch`，不重复）。
> ⑥ CSS 在 muse-views.css **v232** 段（并行会话另有 v231「监视者点名」段，别混）；量具 `tools/_smoke_watch_forward.cjs` 扩到 **89 项**（去设置页/刷新后勾选仍在、抽屉「已选 3|已选 3」、详情 2 组＋组头头像、详情图片开灯箱、详情语音走播放链、inline 图转 media 钥匙且字节读得到、试一次与齿轮监视点；并行会话又加了监视者点名几条）；回归 `_smoke_msg_menu`(47)／`_smoke_call`(221)／`_smoke_perm_center`(50)／`npm run check` 全绿，0 FAIL。截图 `_shots/_watch_sel_drawer.png`／`_watch_fwd_detail.png`。本段发版 **0.3.248／`?v=`＝112863**；并行会话随后抬到 **0.3.250／112864**，dist 与 android-app/www 已按最新重出（产物已含本段）。
> ⚠ `fwdUpgradeInline` 转存的是**新钥匙**，同一张图反复转会在 IDB 里各存一份（主档不再膨胀，IDB 会多）；要彻底去重得给源消息也换钥匙，这轮没做。

> ⚠ **2026-11-30 v211（用户点「1 2 3 4 5」：继续优化）——首屏收纳 / 字阶 / 周边分类 / CSS 去重 / 文档速查**：
> ① **回复设置（`#/ta`）**：`.pc-lead` 压成一行；`.pc-sum` 强制单行（`> span` nowrap、`small` 省略号）；`.pc-quick` 四枚跳组平时收成一枚「跳到…」（`#pcQuick.is-collapsed`，与外观页 `#apQuick` 同款），`[data-jump]`/`[data-fold]` 全留、量具直点照旧；实测首屏正文位 312→267px。
> ② **通话设置**：`.cs-try-top` 9→11px、`.pv-cap` 10→11px、`.pv-off` 颜色 `--text-4`→`--text-3`；「试一通」预览块**不折叠**——折叠会把刚做的演示藏起来。
> ③ **周边**：排序 `<select>` 回到第一行（搜索旁），结果计数/重置同排；第二行只放「状态丸＋分类丸」，分类丸实测 clientWidth 51→170px，「全部分类」不再切半字；结果计数定宽 96px，聚焦打字时搜索框不再被计数长短推着抖；`data-shop-*` 全留。
> ④ **CSS 去重**：新脚本 `_scratch/xz_css_prune.cjs` 只删「同 @上下文＋同选择器＋同属性」里被后段完全盖住的声明（含同块内重复），共 29.1KB；用 `_scratch/xz_css_snapshot.cjs` 对 9 页 4155 个元素做计算样式前后快照，除雪花 `transform`（动画随机）外**零差异、矩形零差异**。备份 `_backup_css_prune_20261130/`。⚠ 不跨选择器、不碰简写/长写、不动条件不同的 `@media`。
> ⑤ **AGENTS 顶部加「现行口径速查」**：dated ⚠ 段是历史、冲突以代码为准；并纠正「设置页三组二十四行」已 v161 作废。整文件拆子文档未做（并行编辑中，整体搬移风险高）。
> CSS 在 muse-views.css **v211** 段。本支发 0.3.220／`?v=`＝112839；并行会话随后抬到 **0.3.223／112842**，dist 与 android-app/www 已按最新重出（构建产物已含本段）。

> ⚠ **2026-11-30 v221（用户：「【问答】功能改名为【提问】，并且这个功能缺少保留历史记录」）——改名 + 提问记录**：
> ① **改名**：底栏那枚 `NAV_BTNS` 的 `n` 改「提问」；出题卷抬头「提问 · 联系人」、聊天列表预览「提问 · …」、搜索分类丸、统计类型、消息提醒来源、`[提问]` 文本占位、模式中心「提问隔多久答」一并改。业务键仍是 `ask`／`kind:'ask'`，不动存档；`changelog` 旧条目里的「问答」是历史，不回改。
> ② **历史记录**：出题卷抬头新增 `[data-act="ask-hist"]`「历史」→ `XZ.Ask.history()` 整页「提问记录」。记录不另立桶：现扫 `XZ.chat(cid).msgs` 里 `kind:'ask'` 的题卡（跟那本聊天一起存档/导出）；能搜题目/选项/答案、按题型（全部/单选/多选/排序/文字题）筛、摊开看原卡（复用 `render(m)`，包一层 `.msg`），每行两枚动作「再问一次 / 去聊天里看」。
>   「再问一次」把题型/题目/答案写回 `draft` 后走底栏那枚 `[data-act="ask"]` 的 click（开面板/亮 nav/贴底都在 toggleAsk 里）；配图只存钥匙，不回带，有图时 toast 说明。
>   ⚠ 这页**不删记录**：题卡本体在聊天里，要删应在聊天里删，免得两处各有一套生死。
> ③ CSS 在 muse-views.css **v221** 段（列表直接吃 `.dvhist-*` 形制，只补 `.askh` 三笔：题卡满宽、动作钮、行尾不留删除位）。发版 0.3.228／`?v=`＝112847。
> 量具 `_scratch/xz_ask_hist_probe.cjs`（19 项：改名/播种/历史页三条/题型筛/搜索/摊卡/再问一次/无异常）；回归 `_smoke_ask_extras`(32)／`_smoke_ask_clear`(40)／`_smoke_ask_seq`(31)／`npm run check` 全绿。

> ⚠ **2026-11-30 v223（用户两个问题：不同联系人来消息没弹前台横幅 / 打电话给 A 时 B 像也被增频）——横幅层级修复 + 口径核实**：
> ① **真 bug 是层级**：`.fg-stack` z-index:80 低于通话层 `.call-ov` 的 96，通话页开着时 `.fg` 节点在 DOM、opacity 1，却被整片盖住（`elementFromPoint` 命中 `.call-stage`，截图里看不见）。修法：**只在 `body:has(.call-ov)` 时**把 `.fg-stack` 抬到 **98**、`top` 落到 40px（让开 `.call-head` 那行「语音通话」小字）；**不要全局抬到 98**——那会盖过周边剪图 `.cut-ov`(92) 与看图灯箱 `.wf-light`(90)，这两个是模态。抽屉/整页 sheet/确认框仍由 notify.js `layerBusy` 让路，不受影响。CSS 在 muse-views.css **v223**（并行会话已到 v222，本段接 v223，别按 v212 找）。
> ② **B 没被增频**（实测）：A 的通话增频只 push 进 A 的聊天；把 B 的 `asAt` 推到未来，通话 6 秒 B 0 条，B 的钟也没被改。`asTick` 的通话让路只认 `cst.cid === who`（core.js:4576），**只让正在通话这一位**让路；B 照走自己的「主动开口」是设计如此，不是被增频。
> ③ **真正「没区分开」的是通话设置**：按人一本只有 `XZ.callOwnSet(cid,true)`（面板「单独设置这一位」）之后才写这一位；没打开时 `patchTarget()` 返回 undefined → `XZ.callSet` 写**全局** `settings.call`，于是 A 名下改的「通话里的动静 / 间隔 / 概率」B 会跟着变。面板已有「跟随全局」hint，但没自动分账。
> ④ **有些 TA 消息本来就不发横幅**（只落聊天）：通话增频 `taSayLine`（view-chuanxun:7079）、接通问候 `greet`（7133）、日程自动更新（core:6143）、礼物回礼（core:6332）、占卜 TA 抽、拆盒杂物。这轮没动。
> 量具：`_smoke_deskpop.cjs` 加 ⑩ 四条（通话层开着 → `.fg-stack` z 高于 `.call-ov`、横幅 `elementFromPoint` 真在最上层、挂断收场），28 ok／0 FAIL；回归 `_smoke_call`(221)／`npm run check` 全绿。发版 **0.3.229／`?v=`＝112848**。截图 `_shots/_q_fg_call_connected.png`；探针 `_scratch/xz_fg_vis_20261130.cjs`／`_scratch/xz_call_leak_20261130.cjs`。
> **还没做（等点头）**：给上面 ④ 那批静默消息补通知；通话设置选中联系人就自动建一本（不写全局）。

> ⚠ **2026-11-30（用户报「商场里的 emoji 莫名其妙全部消失了」）——商品表情恢复**：`js/shop-art.js` 的 `XZ.shopArtHTML` 此前把出厂 `XZ.GIFTS` 一律画成 SVG 插画（文件里 `artSVG`／`palettes`／`defaultArt` 那一大套），但全仓 CSS 从来没有 `.shop-art`／`.gi-art`／`.gd-art` 的尺寸规则，SVG 既没字号又没框——用户看到的就是「emoji 全没了」，不是开关关了。物证：`_smoke_gift_detail`「大 emoji 在」红（27/1）、`_smoke_gift_cats` 因 `.gi-emoji` 不在 DOM 而崩（`getComputedStyle(null)`）。修法：`shopArtHTML` 先看 `g.emoji`，有就走 `shopArtEmojiHTML` 输出 `<span class="gi-emoji {cls}">`；**只有连 emoji 都没有的老条目**才回 `artSVG` 兜底。`shopArtSVG`／那套插画函数留着不动，别删。⚠ `.gi-emoji` 这个类必须留在 DOM：字号（商品格 21／独立页 44／详情 72px）和 `gift-panel.js:536 hydrateShopImgs`「有图时清空宿主 innerHTML 再塞 img」都认它；自建商品上传图仍是图，读不出图照旧回落 emoji。周边店 `#/box` 走另一支 `goodsArtHTML`（字印＋`SHOP_ART`），没动。无 CSS 改动、不占 v 号。回归 0 FAIL：`_smoke_gift_detail`(28)／`_smoke_gift_cats`(60)／`_smoke_gift_claim`(64)／`_smoke_wallet_gifts`(26)／`_smoke_shop`(61)／`_smoke_call`(221)／`npm run check`。发版 0.3.224／112843（`js/version.js`／`changelog.js`／`index.html`／`sw.js`／`tools/shell-manifest.json`），`dist/` 与 `android-app/www/` 已重出同步，`shop-art.js` 产物含 `gi-emoji`。

> ⚠ **2026-11-30（用户：「通话就增频太死板，频率要做多种档，联系人自行选择」）——通话里的动静·频率档**：
> ① **三档频率＋自定义**：`XZ.CALL_BOOST_STYLES`（core.js 通话设置段尾）＝`chatty` 话痨（8~25 秒掷 85%）／`steady` 不紧不慢（20~60 掷 70，＝旧出厂数值）／`quiet` 安静（90~240 掷 35）。`settings.call.boostStyle`：`auto`（出厂）＝各联系人用自己挑的档；钉 `chatty/steady/quiet`＝钉某一档（全局钉＝大家都这档，按人钉＝只这一位）；`custom`＝按 `boostMin~boostMax~boostProb` 数值（＝2026-11-28 旧行为，量具反向对照基线）。`callNorm` 白名单：怪话归 `auto`。
> ② **TA 自己挑**＝`data.callBoostBy[cid]` 懒签：首次读到加权随机落档（steady 45／quiet 30／chatty 25）并落盘，之后不重挑。**load 白名单已接**（漏登记＝刷新即丢），删联系人随 `dropContact` 名单收走。
> ③ **唯一解析口 `XZ.callBoostOf(cid)`**（返回 style/name/hint/min/max/prob）：`boostTick`／设置面板／试一通／模式中心只认它，别各处拿 `boostMin` 自己拼。view-chuanxun 的 `boostSpan()` 统一三处挂钟（boostTick 重排、connected 首拍、resumed 接回）；群通话与装饰档仍照旧空转不落签。`chatMode`（boost/decor）与 `asTick` 让路口径**没动**——档位只换「隔多久、掷多少」。
> ④ **面板**（通话设置 → 通话里的动静）：`#ckBoostStyle` 五枚 seg（TA 自己挑／话痨／不紧不慢／安静／自定义）；seg 选中态看 `callCfg().boostStyle`（钉了什么），说明文字看 `callBoostOf`（落定后是谁的档）——两个别混。钉 custom 才显「说话间隔／掷中几率」两行。给某一位换档时没开单独设置就 `callOwnSet(cid,true)` 顺手开一本。app.js 顶层 `boostText(c)` 是预览/试一通/模式中心共用文案（模块级，模式中心不在通话设置闭包里）。
> 量具 `tools/_smoke_call_boost_style.cjs`（28 项：懒签落盘不重挑／两位互不串／按档报数／钉全局与回 auto／按人钉档／**真通话反向对照**——custom＋1s/100% 七秒 ≥2 句＝旧行为没改坏、quiet 档十秒 0 句＋记录 0 行＝档位真接管钟／面板五枚 seg／顺手开单独设置／刷新持久／零异常）。回归 `_smoke_call`(221，N2 段已显式钉 `boostStyle:'custom'`)／`_smoke_call_float`(25)／`_smoke_call_float_style`(22)／`npm run check` 全绿。⚠ `_smoke_call_resume_expr`(26/2) 的 A10「点小卡展开」/A11 是**既有红**：退掉本支改动跑同一量具照红，与频率档无关（restore 真点路径，另有来源待查）。
> 发版 **0.3.235／`?v=`＝112852**（`js/version.js`／`js/changelog.js`／`index.html`／`sw.js`／`tools/shell-manifest.json`），`dist/` 与 `android-app/www/` 已重出同步。

## 0. 这是什么

「序字卡」是言字卡的同源新站（作者：@言序）。底层只有两件事：

1. **字卡库**：用户存的句子，**公用 + 专属**两本书，TA 从里头挑话回你。
   分类照 mochi 那七类（主字卡／颜文字／emoji／表情包／图片／拍一拍／语音），**七类全收**。
2. **随机回复机制**：什么时候回、回几条、从哪一组抽——三者正交。

**主页就是聊天页**（`#/home`）。别的功能从左上角那枚「切功能页」的抽屉里进：

> **抽屉底栏（2026-11-20 用户两张截图口径）**：最底下那一条不再是版本号，改成「左边这一位 ＋ 右边一排图标钮」——
> 左边头像＋名字＋›（`data-act="contacts"`，点开还是换一位那一面），右边四枚矢量图钮：**夜间 / 全屏 / 消息提醒 / 这台设备**
> （`TOOLS` ＋ `dwTool()`，按钮类名 `.dw-tool`，`data-k` 与列表入口同一套）。原来顶上那排开关胶囊（`.dw-quick`）与
> 「这台设备」里的消息提醒那一行都撤了；顶上那块头像＋名字（`.drawer-hd`）也搬到了底栏——**名字在抽屉里只写一处**。
> 开关态靠钮自己「亮起来」（`[aria-pressed="true"]`＝淡底＋一粒小点）；`.fs-state`／`small` 留着但只给读屏与量具看
> ⚠ 尺寸口径（2026-11-20 晚二改，用户报「比例占比太小、不和谐，要像豆包这样」）：头像 42、名字 15px、图标底 36（图 21）、
> 底栏内距 10/12 —— 再放大就会把「联系人」挤成「联…」（抽屉只有 300 宽，量过：名字那格 47px 刚好）
> （全屏那支量具照 `[data-k="fullscreen"] .fs-state` 与 `aria-pressed` 取数）。CSS 在 muse-views.css 末尾 **v49** 段。
> ⚠ **2026-11-20 晚三改（用户：「侧边栏页面的 UI 和颜色还是不够高级」）——v51 段**：抽屉换**不透明实白纸**
> （`--solid`，夜里/冬天自动是深灰纸）＋右侧一道 `--edge-hair`，跟灰底页面拉开；图标**撤掉那枚看不见的底块**
> （原来是白 52% 铺在 #f7f7f7 上，合成后差 1 级，等于没有），19–20px／描边 1.45 落进 24px 栏成一列真竖线；
> **行名换站里的衬线**（`--f-serif` 14.5/600，跟聊天页昵称、稿纸落款同族），副标留无衬线 11px——衬线+无衬线
> 这一笔是「像一本字卡册目录」与「像一张设置表」的分界；分组标题 11.5/600/字距 .05em；**组间只留白、不画线**
> （`.dw-grp + .dw-grp` 要显式 `border-top:0`，基段那道线不会自己走）；底栏同纸色＋发丝线，两枚东西之间一根竖线。
> ⚠ **2026-11-20 晚五改（用户：「侧边栏页面的字体比较伤眼睛，现在用什么字体莫名其妙的」＋「还是说是因为文字大小粗细有问题」）——v56 段**：
> **行名撤回无衬线**（`--f-sans` 15/500）＋底栏名字同族 500（字号不动，v49 量过名字那格 47px 刚好）＋分组标题 600→500、字距 .05em→.03em。
> 真因不是字号也不是「设计不好」：这台机器的字体目录里**宋体只有一枚 Heavy**（`C:/Windows/Fonts/Source Han Serif SC Heavy (TrueType).ttf`），
> `--f-serif` 栈首项 Songti SC 本机没有 → 落到它，而 `font-weight` 写 300/400/500/600/700 **平台字体恒为这一枚 Heavy**
> （`_scratch/xz_drawer_fw.cjs` 五档实测），600 以上还要再叠合成粗体；14.5px 的 Heavy 中文笔画粘连、字腔堵死＝伤眼。
> 500 现在落到本机**真的 `Noto Sans SC Medium`**（实字面）。⚠ 判据只认**平台实际字体**（CDP `CSS.getPlatformFontsForNode`／`tools/_font_check.cjs`），
> `document.fonts.check()` 对没装的家族名也返回 true，别拿它当判据。**这一课对全站 `--f-serif + 600`（页标题、昵称、牌名、联系人名）同样成立**，
> 改中文加粗／加衬线前先量落到谁身上。
> ⚠ **2026-11-20 晚六改（用户：「但是感觉现在侧边栏不和谐，好丑啊，还是 UI 设计颜色有问题」）——v57 段**：
> **抽屉从「一整张白纸」改成「灰底 ＋ 两张白卡」**——`.drawer` 回 `--drawer-bg`（灰，与页面同族、由 `--scrim` 压暗分开），
> 两组各包一张 `--paper` 白卡（圆角 16／`--shadow-1`／一圈 `--edge-hair`），分组标题当卡片抬头，
> 行在卡里 9/10、圆角 12、名字 15/500、副标 11.5/400；底栏回 `--drawer-bg`。
> 真因（`_scratch/xz_drawer_geo.cjs` 量的）：白纸 #fff 铺满 300 宽，名字 #242424 对比度 **14.4:1**、
> 副标 11px #606060、图标 #4f4f4f——三档灰黑直接贴白纸，**只有深浅、没有「面」**；而全站别的页面都是
> 「底 → 卡片（--paper/--card ＋ 影 ＋ 发丝边）→ 字」三层，只有抽屉是两层，跟站里不是一个材质系统。
> ⚠ v51 那道「不透明实白纸」**退场**；`--solid` 是「压住字的不透纸」，不是「页底」，别再拿它铺抽屉。
> 夜里自动走 `--drawer-bg #222` ＋ `--paper #2d2d2d`（卡片比底亮一档），一个色值都没写死。
> 结构与 `data-k` 一个没动，量具照旧按选择器找。
> ⚠ **2026-11-20 晚七／八改（用户：「这些矢量图下面没有颜色」「没有设计底图颜色」「整个网站颜色区分不明显」，
> 同一条消息里又划线：「我本来就只想要白和灰两种颜色……要好看，颜色别多，又高级」）——v59 段（v58 已退场）**：
> **图标那一格＝白底（`--paper`）＋ 一圈 `--edge-line` 发丝环**，32×32 圆角 10，图 `--text-2` 19px/1.55。
> ⚠ v58 曾经铺 `--tint`(#e5e5e5) 灰底块，用户当场否掉，原话：「图上的这种矢量图下面的颜色，和矢量图本身是同一个颜色，
> 明明更丑了啊。还不如原先的版本」——**底块跟图标同族灰＝一块脏灰**，这是这一批最贵的一课：
> 给灰阶图案加「底」只能加**明度差**，不能加「又一档灰」。白底＋细环把对比拉到最大，环只占一根线的重量，
> 且跟站里那枚蜡印（`.wax`，`--seal-ink` 细描边圆印）是同一套语言：只描线、里面放东西。
> 四种处理都 4x 渲过（`_scratch/xz_icon_variants.cjs` → `_scratch/i_A_bare/B_faint/C_ring/D_round.png`），那几张就是判据。
> 行内发丝线（v58 那条从 61px 起画的）**也退了**：用户嫌「线」多，别再挂回去。
> 悬停走 3.5% 墨／夜里 5% 白（不能用 `--tint`，会跟图标底同一档）。
> ⚠ 颜色**一个都没加**：仍是白（`--paper`）／灰（`--drawer-bg`、`--tint`、`--text` 系）三档深浅撑层次，
> `themes.css` 那条「全站只有冰蓝一支色相」的规矩没动；彩色三版（每条一色／统一冰蓝／纯灰）渲过但**没采用**。
> `.drawer-item` 是全局类，「这台设备」那张目录（`.dv-row`）一起吃到，两处不会各长各的。
> ⚠ **2026-11-20 晚九／十改（用户：「那侧边栏外面的白框不需要啊，删掉，太丑」＋「参考豆包就行」，并给了豆包侧栏截图）——v60／v61 段：上面 v57（卡片）／v58（灰底块）／v59（白底细环）全部退场**：
> 抽屉＝**白底一列**（`--solid` 不透，别用 `--paper`——glass 档下 `--paper` 是 96% 半透，会把聊天字透上来）；
> `.dw-grp` 透明、无影、无圆角，组间只留白；图标回**裸线** 23px/1.55/`--text`，不给任何底；
> 行**只保留一行字**（17/500），副标 `.dl small` 视觉上收起（字还在 DOM，`display` 改回就回来）；
> 宽度 84%／max 340（豆包那个比例），行高 ~62。
> 三轮都输在一件事上：**想用「给图标加底」解决「不高级」**。豆包那种感觉来自留白与比例（宽度、行高、字号），不是底块；
> 以后这一页再要「高级」，先量**比例**（宽度占比、行高、字/图标比），别先加色块。
> ⚠ **2026-11-20 晚十二改（用户连问三遍：「没有设计 UI」「别的颜色只有灰色和线」「颜色区分不明显」「你不是说帮我设计吗」）——v63 段＋设计稿**：
> 先出了一张设计稿：`_scratch/design/spec.html`（渲图 `_scratch/design/spec.png`，`shot_spec.cjs` 可重出）——
> 色板（纸/底/底 2、墨 ×3、主色）、字阶四档（22/17/12/11）、图标两态、行三态、整页日夜。
> **规矩：灰负责结构，冰蓝只负责「状态」**——分组标题前一枚 12×2 的 `--ice` 小标（全页唯一装饰色）；
> 开关类亮起来用 `--ice-soft` 底 ＋ `--ice` 圆点（原来走 `--accent-soft` 灰，开了跟没开差一档）；按下 4.5% 墨。
> ⚠ 冰蓝**只出现在状态位**，不给卡片/按钮/图标铺底（那是 2026-11-18 用户否掉的「一片蓝」）；全站色相仍只冰蓝一支。
> ~~待做：设计稿里「当前所在那一行（淡蓝底＋蓝环）」还没接 JS~~ → **2026-12-01 已做**：`drawerCurrentKey()`（app.js:1064）
> 按 `XZ.view` 给抽屉行与顶栏页签挂 `aria-current="page"`，样式在 muse-views.css 9883 一带（`--ice-soft` 底）。
> 这一条挂了很久的「待做」是过时记录，别再重做一遍。
> ⚠ **2026-11-20 晚十三改（用户：「但是没有任何颜色和线条区分 UI 界限，精致不高级」）——v64 段**：
> 上一版把线也撚了，结果一片白、章节分不出来。两版对照渲过（`_scratch/xz_drawer_lines.cjs` → `_scratch/l_A_rows.png`／`l_B_zones.png`）：
> 行间内缩线（A）界限最清楚但像**表格**；取 **B：只在章节之间画线**——
> 顶栏下、每个分组标题下各一根 `--edge-hair`，行与行不画；底栏换 `--paper-2` 一档（昼白夜深）当「另一层」。
> 口诀：**线要少、要短、只出现在结构转折处**，每一根线都回答「这里换了一层」，不把内容切成一格一格。
> 线宽一律 1px（`--edge-hair` 8% 墨），别肥别深，否则变表格。
> ⚠ 列表**不做渐隐**（试过 mask / 底栏渐变，在「正好切在行缝上」的屏会把完整一行也淡成禁用态）。
> ⚠ **2026-11-20 晚四改（用户圈底栏那枚齿轮：「圈起来的地方，打开的按钮应该更合适放这台设备」）**：
> 齿轮 `data-k` 由 `perm` 改 **`device`**（`.dw-tool[data-k="device"]` → `XZ.openDevicePanel()`，六行一张目录：
> 音效设置／安装到桌面／查看存储／版本更新／导出数据／导入数据）；**「回复设置」搬回侧边栏「这一位」当一行**
> （`.drawer-item[data-k="perm"]`，排在「联系人」下面——TA 怎么回话是人的事，不是这台机器的事）；
> **音效设置也搬进这一页**（同一句用户口径「音效设置也放这里面来」）。于是抽屉里**不再有「这台设备」分组**（整组六行进齿轮里），
> 抽屉只剩两格：其他功能 / 这一位（精简时只剩一格）。设备页那张目录用 `.dv-row`（就是 `.drawer-item` 加一枚行尾 `›`，
> 量具照旧按 `[data-k]` 找），它自己**不铺整页**——它是一张目录不是功能页，六行点了各自开原来那个整页面板。
> ⚠ **2026-11-20 夜（用户：「把侧边栏的屏幕适配也放到底部的设置里」）**：抽屉里那一格「设置」（原本只有「屏幕适配」一行）
> 整格并入底栏齿轮的「这台设备」目录（`.dv-row[data-k="screen"]`，排在 MiniMax 语音与安装到桌面之间），抽屉回到两格；
> 抽屉里 `data-k="screen"` 的列表行与 `openDrawer` 里那条 click 分叉**一并删掉**——同一个入口不在两处各留一条路。
> `XZ.openScreenFit`（面板本体、`#sfTop/#sfPan/#sfHide`、localStorage 键）一字未动，只是入口换了地方。
> 量具：`_smoke_cx_top.cjs` 第 [12] 节走新路（齿轮 → 那一行 → 整页）＋两条反向对照（抽屉已无「设置」格、已无 screen 行），
> `_probe_device_panel.cjs` 行数改十一行（2026-11-21 加「语言」）、D 节改成从这一页进屏幕适配；
> 2026-11-22 撤「安装到桌面」那行后改钉**十行**。
> ⚠ **2026-11-22（用户报安卓 APK 顶栏多处被遮挡）**：APK 壳全屏沉浸 + Android WebView 的 `env(safe-area-inset-top)` 恒为 0，
> 顶栏从物理顶边 20px 起跑被挖孔压住。真值只能原生给：`xzk-apk` 的 `MainActivity.java` 挂 `XZAndroid` JS 桥
> （`getSafeTop`＝状态栏物理高度与 cutout 取大、状态栏开关与染色），网页写进**唯一出口** `--xzk-safe-top`
> （themes.css 定义、muse.css/muse-views.css 22 处顶栏全吃它），主页圆钮/头像、内页页眉/返回键、抽屉一起下移；
> 面板加 `#sfStatusBar`「显示系统状态栏」开关（只在 APK 出现，开着时变量归零免双重让位，默认仍全屏）。
> 浏览器/PWA 没有这个对象，行为照旧走 env()。**别再往 CSS 里单独写 `env(safe-area-inset-top)`**。量具 `tools/_smoke_apk_safearea.cjs`(26)。
> ⚠ **2026-11-26（用户报「apk 屏幕莫名其妙下移了很多」）**：桥边界的**单位错了**——`getDimensionPixelSize`／`DisplayCutout.getSafeInsetTop()` 给的是**物理像素**，网页 `--xzk-safe-top` 写的是 CSS px≈dp，原样交出去在高密度机（红米 K80，2.75x）上把 24dp 状态栏写成 66 CSS px，顶栏整套凭空下移一倍多。修法只在 `getSafeTop()` 出口过一次 `pxToDp(px / displayMetrics.density)`，**别去改 `setPadding`**（View padding 仍收物理像素）。量具加 N10/N11 守这一层；B11 随 v112 全屏抽屉改量 `.dw-topbar`（列表只留 2px，不再吃安全区）。判据 37 项全绿。
> ⚠ 换入口时记得三处同改：`TOOLS` 的 `k`、`.dw-tool` 那条 click 分叉、`_smoke_perm_center.cjs` 第 C 节。
> ⚠ **2026-11-20 晚十五改（用户圈底栏左侧「这一位」：「把侧边栏底部圈起来的按钮，移动到侧边栏顶部」）**：
> `.who`（头像＋名字＋›）从 `.dw-foot` 搬进 `.dw-topbar` 左侧，与抽字符／搜索同一行；底栏只留四枚 `.dw-tool` 并居中，
> v50 给「这一位 ＋ 四枚钮」画的竖分隔线连内距一起摘掉。名字仍只写一处，点击仍走 `showPane('contacts')`，
> `data-act="contacts"` 与顶栏下那根 v64 章节线都不变。CSS 在 muse-views.css **v67**；
> 一次性量具 `_scratch/_check_drawer_move.cjs`（7 项）＋截图 `_shots/_drawer_top_person.png`。
> ⚠ **2026-11-20 晚十六改（用户：「把静音模式的按钮移动到侧边栏底部」＋「页面 UI 还是突兀」）**：
> 静音从「其他功能」首行搬进底栏 `TOOLS`，顺序＝夜间／全屏／静音／消息提醒／这台设备（五枚）；
> 人已在顶栏，底栏不再有「名字被截」的紧约束。`data-k`／`aria-pressed`／`small`／`.fs-state`／`data-tap-silent` 全留着，
> `mutePaint()` 改成换 `svg.outerHTML`（工具钮里没有 `.di` 包壳，别再 innerHTML 掉读屏节点）；
> `tools/_smoke_mute.cjs` 选择器同步改 `.dw-foot .dw-tool[data-k="mute"]`（28 项全过）。
> **「突兀」的根因是三套图标语言**：列表是 32 方＋发丝环，顶／底却是 36 圆＋裸线。
> CSS v68 把顶栏两枚与底栏五枚统一到列表那一套（32×32 圆角 10、`--solid` 白底＋`--edge-line` 发丝环、
> 22px/1.55 深墨线）；**不铺灰底、不加色相**，开着仍只染冰蓝一小块。截图 `_shots/_drawer_mute_{bottom,muted,night}.png`。
> ⚠ **2026-11-21（用户圈底栏夜间钮：「圈起来的地方是蓝色的，很突兀」→「月牙图标是蓝的，改成符合颜色的白灰这些」）**：
> 底栏开关「开着」不再碰任何色相：底块提一档 `--tint`（昼 #e5e5e5／夜 #373737）＋ 图标 `--text` ＋ 一道 `--edge-strong`
> 发丝环，靠明度差与那半枚实心月牙认状态；冰蓝（底或图标）都不许再加回 `.dw-tool`。
> `aria-pressed`／`small`／`.fs-state` 接口不动。截图 `_scratch/_drawer_night_after.png`。
> ⚠ **2026-11-21 二改（用户：「帮我把夜间免打扰模式的按钮也放在侧边栏的底部，并且要重新设计矢量图，现在这个太丑」）**：
> 夜间免打扰从「其他功能」首行搬进底栏 `TOOLS`，顺序＝夜间／全屏／静音/**免打扰**／消息提醒／这台设备（**六枚**，
> 6×32＋5×5＝217，离 340 上限还远，窄屏 84% 也放得下——「别加第五枚」那条口径随名字搬去顶栏一起作废）。
> **点一下＝就地开关**（`XZ.toggleNightDnd`＝`nightSetNow` 翻一面，静音同款，不收抽屉，开着走 v68 中性亮起）；
> 它比静音多一层「每晚怎么开」三档（问一问／自动开／不用了）——那一层收在 `XZ.openNightPanel()` 整页面板里，
> **长按这枚钮 500ms 才进**（桌面右键同款；长按消息菜单 500ms、长按头像开精神体的同一族手势语）。
> 长按出过面板后跟手那一下 click 要吞掉（`lpFired` 标），触屏长按冒出的 contextmenu 也由它挡住不双开。
> **列表里不再有第二行**（同一个入口不在两处各留一条路——「其他功能」首行回归字卡库），列表分叉里那条
> `k === 'dnd'` 也一并删了。**图标重画**：旧版「月牙＋整幅斜杠」在 22px 下两笔打架糊成一团（用户原话「太丑」），
> 新版＝**月牙＋一枚四角菱星**（星收在月牙空心里，与占卜牌面星、聊天美化四芒同一族星语；跟夜间模式那枚
> 闭圆半月剪影分得开）。五版候选 4x 渲过（`_scratch/xz_dnd_icons.cjs` → `dnd_icons_day/night.png`），那几张是判据。
> `dndPaint()` 现在管 aria-pressed＋`.fs-state`＋small＋aria-label/title（`… · 长按设每晚`）。
> ⚠ **2026-11-20 深夜 v72（用户：「为什么侧边栏里的背景颜色那么白，不是聊天页面的灰」→「那肯定要改回去变成一样的灰啊，
> 不然所有页面颜色都不统一」）**：**抽屉底与底栏底一律回到 `var(--bg)`**，与页面同一个色值、同一个来源
> （冬季 #eef0ef／常规 #f1f2f2／夜 #262626），换季换档自动跟着走；抽屉与底栏之间只剩那根 `--edge-hair` 收边线。
> 病根是**同一条底色被写了三遍**：v51(:5896)、v60(:6713)、v64 的 `.dw-foot{--paper-2}`，最后一遍写的是 `--solid`（#ffffff）——
> 那是给「浮在字上面的小零件」用的一档，抽屉却拿它铺了 84% 屏宽，跟页面的灰差六七个百分点。三处已**就地合并成一处**，
> 现在全文件 grep `--solid` 不会再命中抽屉（别再叠一层覆盖段，那正是这次"到底哪一处生效"的来源）。
> 图标格跟着 `--solid` → `--card-2`（半透白：昼 54%／夜 白 5%，落在灰上≈#f6f7f7）：抽屉没有白了，还拿死白铺九个小方块，
> 它们就是整页最亮的东西。⚠ **不要用 `--drawer-bg` 代替 `--bg`**：它白档 #f7f7f7／#f9f9f9，跟页面永远差 3~7%，还是两种灰。
> 量具 `tools/_probe_drawer_bg.cjs`（昼／夜两档取色 ＋ 三张对照图 `_shots/probe/bg_{N,A,E}.png`、`bg_night.png`）。
> ⚠ **2026-11-26 v112（用户：「侧边栏取消半屏，修改为全屏」）**：抽屉宽度从 84%／max 340（v61「照豆包量」那条宽度口径**已作废**）改成 **`width:100%;max-width:none;border-right:0`**——铺满整个 app 容器（手机壳），右侧不再露出聊天页那条缝。基段 `position:absolute;left:0;top:0;bottom:0` 高度本就是整屏，只需放开宽度上限；右缘那根发丝线在全屏下贴屏幕边，一并收掉。**只动几何**：GROUPS / data-k / 遮罩 / 量具选择器一个没改，底色仍走 `--bg`（v72/v92）。CSS 在 muse-views.css 末尾 **v112** 段。验证：IAB 实测抽屉宽＝app 内容宽、`maxWidth:none`，截图确认右侧无露缝。
> ⚠ **2026-11-26 v113（用户：「改成全屏后布局需要重新设计，要美观好看」＋「还要可以侧滑返回聊天页面」）**：
> **布局**＝全屏尺度下重排同一套「软纸格目录」语言：顶栏头像 46／名字 18 无衬线 500（避开衬线 Heavy 债）、四枚图标 38；分组标题 12/500 字距 .16em，组间只留白不画线；行图标格 42 软纸格（`--card-2`＋`--shadow-1`）、行名 17.5/500、**副标恢复显示** 12.5/400（窄屏 v72 曾收起，全屏宽了靠它撑层次）；底栏七枚工具 40 沿全宽 `space-between`。仍是白灰两色、无新色相、无卡片白框，冰蓝只在 `aria-current` 那一行（v102，状态位）。CSS 在 muse-views.css 末尾 **v113** 段。⚠ 曾问用户选单列/宫格/分栏，未答，按最稳的单列铺满做。
> **侧滑返回**：全屏后遮罩被抽屉压住点不着，`openDrawer` 里 `attachDrawerSwipe(ovl, dwEl)` 补横滑推走手势——抽屉从左缘滑入、关也向左退（drout），故手势＝**把面板往左推**。CSS 给 `.drawer{touch-action:pan-y}`：纵向仍交列表滚、横向归手势（没有它浏览器先吞横向、preventDefault 拦不住）。判据「横向为主」才接管；按住期间只改 `.drawer` transform／遮罩 opacity，**绝不拆 DOM**（WebView 铁律）；松手左推过阈（max(80, 屏宽 28%) 或速度 >0.5px/ms）→ `drawerOut()`，否则回弹；Pointer Events 触屏/鼠标同一套，`pointercancel` 一律回弹。函数定义在 app.js 的 `drawerOut` 之后。量具手测：小幅 -30px 松手仍开、大幅 -280px 松手关闭、真实鼠标拖拽亦关。
> ⚠ **2026-11-26 v119（用户：「侧边栏 apk 侧滑无法回到聊天页面」）——手指侧滑真因是 `pointercancel`，不是阈值也不是原生返回**：
> 探针 `tools/_probe_drawer_swipe.cjs`（移动端触摸＋CDP，自起 8805）实抓事件序列：`pointerdown(touch)` → `touchstart` → **两个 `pointermove`** → **`pointercancel`** → 之后一路 `touchmove` 不断。v113 那版只听 Pointer Events，cancel 一到 `settle(false)` 回弹，手指再怎么推都关不掉；同一探针里 `__xzBack()` 撤抽屉是通的（安卓返回键/边缘系统手势那条路没病，别去动 XzBackNav）。
> 修法：**手指改走 Touch Events**（`touchstart/touchmove/touchend/touchcancel` 挂在 `dwEl`，`touchmove` 必须 `{passive:false}` 才 `preventDefault` 得到），**Pointer Events 只留给鼠标/笔**（`pointerType==='touch'` 直接跳过），两条路共用同一个状态机，不重复接管。`touch-action:pan-y` 仍是纵向让列表滚的前提，别改成 `none`。
> 回归 11 项全过：中部起手左推关、最左边缘起手左推关、小幅回弹不留内联 transform、竖滑不误关、鼠标 Pointer 路径照旧、`__xzBack` 撤层照旧。发版 0.3.85／SW `xz-v112260`，dist 与 `android-app/www` 已同步（APK 读的是 www，不是源码）。
> ⚠ **2026-11-26 v114（用户给了 QQ 侧栏截图：「侧边栏布局我想模仿图上的 qq」）**：
> 取 QQ 的**骨架比例**，不取它的颜色（粉头像／金徽章／绿电量胶囊一概不取，白灰两色＋冰蓝只标状态不动）。三处：
> ① **个人焦点头**＝`.dw-topbar` 改竖排：头像 76（`<span class="ava">` 原节点放大）＋名字 22/600＋「此刻」中性胶囊 `.dw-cap`（`--tint`＋发丝环，不用冰蓝）＋状态语 `.dw-status`（走 `XZ.statusOf`，空则「点名片・换一句此刻」）。四枚顶栏图标 `.dw-top-acts` 从头像行挪下来另起一排右对齐、缩到 34——⚠ 不然 `.who`(flex:1) 被四枚图标挤到名字只剩「联…」，这是量过最刺眼处。
> ② **数据条** `.dw-metrics`＝「N 天相伴｜M 句话」＋右端「看统计 ›」，点整条进「记录与统计」（复用 records 那口，`XZ.closeDrawer()`＋`XZ.openChatStats()`）。天数/句数走 `stAgg(XZ.chat(hcid).msgs)`，现成读口不新增存档桶。用 `data-act="metrics"` 而非 `data-k`，避开统计量具对 `.drawer-item[data-k=stats]` 的反向断言。
> ③ **行尾箭头**＝`.drawer-list .drawer-item::after` 画 `›`，**只限主抽屉列表**——设备册 `.dv-row` 自带 `.dv-go`，别重画成双箭头。副标仍留在下方（序字卡每个入口都有说明，全挪右侧会丢信息，这点跟 QQ 单行不同）。
> CSS 在 muse-views.css 末尾 **v114** 段；取数与 click 接在 app.js `openDrawer`。回归 `_smoke_chat_stats_calls`(53)／`_probe_drawer_bg`／`_smoke_ta_gender`(19) 全绿，侧滑与数据条点击实测仍通。
> ⚠ **2026-11-26 v116（用户看了 v115 高清真机图仍说「还是很丑啊」）——这条是这几轮的正解，别再回头微调比例**：
> 病根不是元素少/比例差，是**每个图标都带一块底**：列表灰圆角块、顶栏白小方、底栏白圆角块，三套底打架＋行名粗体＝整页都在喊、没一处安静。QQ 那张图好看就好看在**纸白、图标裸线、字轻**。质变（仍白灰两色、无新色相、DOM/JS/量具钩子一个没动）：
> ① **底色 `--solid`**（不透）＝整页白纸、夜里自动深灰，抽屉/底栏/数据条三处统一。⚠ 不能用 `--paper`：glass 档下它是 96% 半透，会透出底下聊天页的字（实测看见「要不要跟我讲讲今天…」透上来，AGENTS v60 记过这坑）。⚠ 用户历史 v72 要「抽屉跟聊天页同灰」是**半屏时代**的口径，现在全屏抽屉＝整页，不再并排露缝，白纸不冲突；若用户仍要灰，三处 `--solid` 换回 `--bg`。
> ② **图标一律去底去影、裸线 `--text-2`**（列表／顶栏／底栏），只有开关「开着」那枚铺 `--tint` 底——**底块即状态**（跟「冰蓝只标状态」同一道理）。
> ③ 行名 500→**400**、副标 11.5/--text-4，头像放大回 72 给淡底圈撑焦点，数据条与底栏同纸色。
> CSS 在 muse-views.css 末尾 **v116** 段。截图确认无透字、9 行全见、开着态底块正常；回归 `_smoke_chat_stats_calls`(53)／`_smoke_ta_gender`(19) 全绿。
> ⚠ **2026-11-26 v118（用户：「还能怎么优化」，未选方向，按最佳判断走）**：补 QQ 那张图比我们丰富的那一列——**行尾真实小信息**（QQ「2个好友正在使用／订购月月得超会」）。`dwItem` 加可选 `.dw-rowinfo`，内容走 `drawerRowInfo(k)`（app.js）：字卡库＝`XZ.cardCount()` 张／信箱＝`XZ.unread('letter')` 有新信（一起听那行的「正在播」随功能退场一并撤掉）；没数据的行不显示。CSS 在 muse-views.css 末尾 **v118** 段：绝对定位到箭头左侧（right:38）、`--text-4` 浅灰 11px，不动 `.dl(flex:1)` 与任何量具钩子。⚠ 曾想给「记录与统计」加「有新通话」——`XZ.lastAt('call')` 无分支恒返 0、`unread('call')` 永 false，是死代码，已去掉；别再加。⚠ 副作用：空数据新号（0 卡、无未读、没播歌）这一列全空、看不出效果——有数据的账号才有 QQ 那种信息感，不是 bug。回归 `_smoke_chat_stats_calls`(53)／`_smoke_ta_gender`(19) 全绿。
> ⚠ **2026-11-26 v115（用户：「现在侧边栏设计不美观，还能怎么优化」）**：实渲诊断＝v114 的四枚图标另起一排右对齐导致头像行左边空一大片（像没排完）、列表 9 行同模子（42 白纸格＋两行字＋一样 ›、行高 74、一屏只 5 行）像设置表。病在**节奏散＋重复**，不在元素少——所以只调 CSS、不堆元素、不动 DOM/JS/量具钩子。改：
> ① 四枚图标**回头像行右侧**缩到 28（头像行不再空一片），头像 76→68，去掉头像行那个多余的 ›（整行本就可点）；② 头部 130→约 101、数据条压紧、分组标题 12/.16em→11/.1em；③ 行图标格 42→38、**去白纸格阴影改更淡的 `--tint` 底**（向 QQ 的轻图标靠）、行高 74→64、副标 12.5→11.5、行尾 › 收细到 18px/.75。仍白灰两色、无新色相，冰蓝只在 aria-current 那行。CSS 在 muse-views.css 末尾 **v115** 段。⚠ 截图时冬季雪景覆盖层动画会盖住抽屉：先 `document.getAnimations().forEach(a=>a.finish())` 再截，否则捕到雪景帧误判。回归 `_smoke_chat_stats_calls`(53)／`_smoke_ta_gender`(19) 全绿，列表可滚、9 行箭头齐全。

> ⚠ **2026-11-27 v132（用户：「侧边栏设计成大半屏而不是全屏，是不是更有设计感？现在整个网站 ui 很割裂」）——v112 全屏口径被用户主动翻案，作废**：
> 病根不是宽度数字，是**全屏把「底 → 纸」这层关系抹掉了**：抽屉 `--solid` 白纸铺满 100%，底下灰页一丝不见，读成「另一个 App 的白页」；而站内别的整页都是灰底 `--bg` ＋白卡 `--paper`/`.pcard`，全站唯一的整屏白就是抽屉＝割裂来源。大半屏把那条缝还回来：聊天页经 `--scrim` 压暗露在右侧，白抽屉读成一张**立起来的大卡**，跟 `.pcard` 同一副材质语言；右缘发丝边（`--edge-line`）＋基段的 `--shadow-side` 把两层钉住。
> CSS 在 muse-views.css 末尾 **v132** 段：`.drawer{width:88%;max-width:384px;right:auto;border-right:1px solid var(--edge-line);box-shadow:var(--shadow-side)}`。⚠ 加 `max-width` 是必须的：`xz-fs` 全屏模式下 `.app` 铺满视口，88% 会把抽屉拉成巨纸。⚠ v61 的 84%/max340 也作废（那是窄屏时代量豆包的数）。⚠ **只动几何与材质边界**：GROUPS / `data-k` / 遮罩 / 量具选择器 / v119 侧滑手势一个没改；底色仍走 `--solid`（v116：glass 档 `--paper` 半透会透字），别顺手换回 `--bg`。大半屏后点遮罩关闭（`ovl` 的 click 分叉）也自然恢复可用——全屏时被抽屉压住点不着。
> 实测（430×920）：抽屉 378px、右侧露 52px 灰页；昼 `rgb(255,255,255)`／夜 `rgb(46,46,46)`，发丝边两档都在。截图 `_shots/_drawer_half_{day,night}.png`，量具 `_scratch/xz_drawer_half_check.cjs`；回归 `_probe_drawer_swipe`(11/11)、`_probe_drawer_bg` 全过。

>
> ⚠ **2026-11-27 v134／v135（用户拍板「1 2」＝先收线 token、再收丸子选中态）——治理「微观割裂」，不再逐页微调比例**：
> **v134 线 token 收编**：同一根发丝曾有四个名字——`--edge-hair`(.08 墨)、`--line-2`(同值别名，219 处)、`--paper-line`(`--edge-line` 别名，65 处)、`--line`(别名到 `--edge-lit`，昼间是**白 72% 的玻璃高光**)。最后那个被三处当分隔线使（展柜内壁 `muse-views.css:5038/5070`、行为页小节题 `:5327`），浅底上等于没线——这就是反复说「界面没有界限」的直接来源。本轮站内引用全迁到语义名：`var(--line-2)`→`var(--edge-hair)`、`var(--paper-line)`→`var(--edge-line)`、三处 `var(--line)`→`var(--edge-hair)`。**纯等价替换，零视觉变化**（那三处例外）；themes.css 旧名别名只留给外链/老快照，站内新代码一律 `--edge-*`。⚠ `--line` 至今仍是玻璃高光专用，别再当通用线。冬季档在 winter.css 覆盖 `--edge-*` 的值，自动跟随。
> **v135 丸子／页签选中态收编**：44 个类名族各写各的 `.on/.sel`，视觉上却只有两簇，底／环／字重各差一档；`.bx-tags` 一个类名三套写法、`.sp-tab` 两套、`.wm-seg` 两套，后写覆盖前写，结果「同类控件不同页长得不一样」。钉成两条规则（muse-views.css 末尾 v135）：
> ① **A 簇＝中性填色**：`--tint` 底＋墨字＋1px `--edge-strong` 环（设置类 chips／页签／选色格）；
> ② **B 簇＝纸白浮起**：`--paper` 底＋墨字＋微影＋1px `--edge-line` 环（分段控件／内容页页签）。
> ⚠ 用 `--paper` 而非 `--card`：glass 档下 `--card` 半透会透出底下的字（v60/v116 踩过）。⚠ 只统一底／环／字／字重四项；内距、圆角、字号、各页 `::after` 小装饰一律不动——那是排版不是「选中态语言」。⚠ 下划线族（`.stk-cats`／`.sheet-tabs`／`.dv-tabs`／`.rp-amt`／`.askc-opt`）语义是「这一类」的页签，不并进来。⚠ 冰蓝仍只标状态位（aria-current／闪光卡／头名小牌），两簇全中性、一色不加。⚠ `.dv-deckbar .seg button.on` 特异性 (0,3,1) 高于 `.seg button.on`，必须单列进 B 簇才收得住（占卜页探针实抓）。不动 DOM／data-k／量具钩子。
> 实测：A 簇 `rgb(229,229,229)`＋`rgba(32,32,32,.22)` 环；B 簇纸白＋`rgba(38,38,38,.14)` 环，日夜两档靠明度差认得出、无色相。行为页小节线从白 72% 变成 `rgba(38,38,38,.1)`。截图 `_shots/_chip_{sound_day,sound_night,box_day}.png`、`_shots/_line_{ta_sub,cabinet}.png`；量具 `_scratch/xz_chip_unify_check.cjs`、`_scratch/xz_line_visual_check.cjs`。回归 13 支全绿：`_probe_drawer_bg`／`_probe_drawer_swipe`(11)／`_smoke_chat_stats_calls`(53)／`_smoke_ta_gender`(19)／`_smoke_apk_safearea`(103)／`_smoke_fullscreen`(28 PASS/1 SKIP，无头 Chrome 未授予原生全屏)／`_smoke_shop`(61)／`_smoke_dl_lib`(56)／`_smoke_status_groups`(59)／`_smoke_night_dnd`(53)／`_smoke_mute`(23)／`_smoke_lang`(37)／`_smoke_deco`(32)，0 FAIL。
> ~~还没做：8 个整页进 pcard（当时是第 3 项）~~ → **2026-11-27 v137 用户批 3＋4 时只做了「删重复文案＋去重复标题」，这一项仍未做，见下方新候选**。

> ⚠ **2026-11-27 v137（用户拍板「3 4」＝删重复文案＋去重复标题）——做减法，不堆元素**：
> **3 删重复文案**：状态／日程两册字卡库的卡尾 hint 删掉（页头与行副标已说过「系统预设公用、只读、逐句关」），日程库卡尾只留唯一增量「要添自己的话把来源切到我的添加」；两册卡头的「系统预设 · 只读」标签删掉（分组题已写「系 统 预 设」）。装扮页「聊天美化」指路 4 处→1 处：色板 hint 改「随整站主题」、当前值与 toast 改「整站背景」，只留背景那条讲「空着用哪张」。聊化页脚删「气泡只改聊天页；外观和季节是整站的」（主题页页头已说）。经期「推算才准」4→1：页脚那句完整说明留着，补结束日提醒改「点这里补上」、删除确认改「删了就找不回来了」、基准面板改「开头兜个底，之后按实际记的算」。⚠ 量具不按这些文案断言（只 `#libBook` 的计数文本被 `_smoke_seed_empty` 读），可放心删；别再把解释句在页头／卡头／行尾／卡尾各写一遍。
> **4 去重复标题**：顶栏是唯一大标题，`h1.lib-book`／`h1.lt-title` 视觉降成一行小字（13/500/--text-2 无衬线）与 `.lib-sub` 同排，字卡库的计数 `<small>` inline 跟上。**节点与类名一个没删**：字体巡检 `_font_check` 按 `.lib-book` 找、`#libBook` 的「0 张 · 0 组」被量具读、`.lt-title` 注释写明量具按它找。CSS 在 muse-views.css 末尾 **v137** 段，只动样式不动 DOM／data-k／文本。实测：周边/占卜页头 26px→13px、高度约 60→26px；字卡库标题与切换胶囊同一行，列表提早露出。⚠ `.lib-head[hidden]` 特异性更高，隐藏页头仍藏得住。截图 `_shots/_head_{box,cards,letter,divine}.png`，量具 `_scratch/xz_head_dedupe_check.cjs`。回归 12 支全绿：`_smoke_seed_empty`(32)／`_font_check`／`_smoke_lang`(37)／`_probe_drawer_swipe`(11)／`_smoke_chat_stats_calls`(53)／`_smoke_ta_gender`(19)／`_smoke_apk_safearea`(103)／`_smoke_shop`(61)／`_smoke_dl_lib`(56)／`_smoke_status_groups`(59)／`_smoke_period`(50)／`_smoke_deco`(32)，0 FAIL（首轮侧滑红一条＝并发 Chrome 撞端口，单独复跑 11/11 过）。
> ~~还没做（下一轮候选）：① 8 个整页进 `.pcard` 骨架删全宽线（版本 117 条／日程 37 条／聊化 21 条）~~ → **2026-11-28 v139 已做 8 页**（范围＝用户拍板的「点名 3 页＋5 页设置类」，见文末 v139 段）。剩下 ② 顶部控件行收纳（主题 13 行最夸张）③ 装扮页 4 层纸面砍到 2 层——**这两项 2026-11-28 v142 已做**（主题页三张卡：整站外观／整站配色／主色；装扮页去掉 cell／chip 那层白纸格、选中改 `--tint` 底）。v151 又按「跟别的 pcard 页同一层」把 `#dkWrap > .dk-hero` 那层纸面加回来一档，现行是「页底 → hero 纸卡 → 条目纸卡」两张纸、第四层已无；量具 `_smoke_drawer_tidy` 钉着 hero 的 `rgba(255,255,255,0.96)`，别再当「未做」重做一遍。实测：主题页 `3` 张卡／`13` 行三卡分配，装扮页 hero 白卡＋条目白卡、`.dk-cell` 无底（`_scratch/xz_theme_deco_layers.cjs`）。

> ⚠ **2026-11-27 v138（用户：「占卜功能还能怎么优化，ui完全是乱的」）——占卜页收编，不动逻辑只收纸面**：
> 实渲诊断（`_shots/_dv_now_*.png`，脚本 `_scratch/xz_divine_now_shot.cjs`）：① 顶栏「占卜」＋页头「占卜」＋两排胶囊＋抽几张＋问句＋字数＋折成两行的示例胶囊＝7 行控件堆在牌桌上方，读成设置表；② 结果页三张小纸卡＋一张大纸＋每张牌里再套两张带边框、`opacity:.6` 的正逆位小卡＝卡套卡套卡，浅灰字压浅灰底；③ 问句底边是整页通栏一道线，看着像分隔线。
> **改法**：`js/view-xinxun.js` 把三排控件＋问句包进一张 `.dv-setup`（pcard 骨架：白纸＋发丝边＋`--shadow-1`＋`.pcard-hd` 盖章式抬头），三行同构＝定宽标签（牌副／谁来抽／抽几张）＋同高胶囊；问句输入框收成卡内一张浅纸格，字数与清空钮贴在格内右上／右下。`.lib-head` 的 h1 节点与类名一个没删（量具/字体巡检按它找），只在占卜页视觉退到读屏，副标留一行。**结果页只留一层纸**：单张 `.dv-face.is-text` 是一张卡，正逆两栏改成纸上的两段字（发丝线只隔两栏）；多张 `.dv-read` 是一张卡，每张牌一行、行间一根 `--edge-hair`，行内不再铺卡；正逆小标走同一枚胶囊，抽到那面 `--tint` 填底＋`--edge-line` 环，没抽到只留发丝环。`--dv-card-w`／抽牌状态机／data 桶一字未动。
> ⚠ **同日二改（用户圈住那四枚示例胶囊：「不需要有任何预设问题」）**：`SAMPLES` 表、`.dv-samples`/`.dv-sample` DOM 与点击分叉、两处 CSS 整段退场；卡头那句跟三行标签重复的「选牌副 · 谁来抽 · 抽几张」也一并撤掉。问什么只由用户自己写，页面不留替他拟好的话。量具那两条正向断言改成反向对照（见下）。
> ⚠ **钩子一个没改**：`#dvDecks`／`#dvWho`／`#dvCounts`／`#dvAsk`／`#dvAskN`／`#dvAskClr`／`.dv-side.is-on`／`.dv-read li`／`.dv-fname`／`.dv-q`／`.dv-back` 尺寸令牌全留着；`tools/_smoke_divine.cjs` 全绿。
> ⚠ 颜色仍白灰两色、零新增色相；冰蓝只在 seg 选中那一圈（状态位），不铺卡片不染字。牌名换无衬线 500 避开宋体 Heavy 那笔债（v56）。**没碰全局雪层** `js/winter.js .flakes`——那是冬季整站效果，不是占卜页的病。
> 截图 `_shots/_dv_now_{idle,pick,multi,single,dex,hist}.png`；回归 `_smoke_divine`(82，删两条胶囊正向断言、改一条反向对照)／`_check_xinxun_redirect`(6)／`_smoke_lang`(37)／`_probe_drawer_bg`／`check-project` 全绿，0 FAIL。
> ⚠ 量具跑法：`_smoke_divine.cjs` 自己**不启 HTTP 服务**（开头注释写了「先 python -m http.server 8766」）。单独 node 直接跑会在 `localStorage.clear()` 抛 SecurityError（页面还停在 about:blank），别误判成代码坏了——先起服务再跑。
>
> ⚠ **2026-11-28 v143（用户从诊断清单点「2 3 4」）——占卜收尾三处，1（满屏雪花）没点、不动**：
> ① **三处文案并一处**：副标「抽一张牌，问一句此刻最想问的」＋牌背「点一下抽 N 张」＋牌下「塔罗 · 七十八张 · 分正逆 · 抽 1 张牌…」说的是同一件事。副标与牌背那句撤掉，只留带牌副信息的牌下那行。`.lib-head` 节点与 `.lib-book` 留着（量具/字体巡检按它们找），在占卜页收成 0 高；牌背洗牌态的「洗牌…」留着。
> ② **牌意图鉴改目录**：78 张一模一样的小白卡＝设置表感，撤掉每行的卡／影／圆角，改成纸上目录行；分组题加首字大标（`.dvdx-gh::first-letter` 拿真文本节点的第一个字，**不是 CSS 假内容**——繁体观察器盖得到 `::first-letter` 所在的真节点，但盖不到 `content:`，别换成伪元素）＋一根收边发丝，行与行不画线；展开的那张才落一张 `--paper`。一屏从 8 行看到 13 行。
> ③ **历史记录分层**：日期／牌副／问题／正文同灰同号挤一行，改成「小戳（mono 9.5／--text-4）＋牌副丸（card-2＋发丝环）→ 主问句（仿宋 13／--text）→ 压浅摘要（仿宋 11／--text-3、两行截断）」三层；展开的每张牌之间那根 `border-top` 也撤了。
> ⚠ 钩子一个没动：`.dvdx-item`／`[data-card]`／`.dvdx-kw`／`.dvdx-detail .dv-side`／`.dvhist-item`／`.dvhist-row[data-exp]`／`.dvhist-del[data-del]`／`.dvhist-q`／`.dvhist-tx` 全留；`_smoke_divine` 78／40／1 与历史展开删除清空照数照过。
> ⚠ 颜色仍白灰两色、零新增色相；冰蓝只在 seg 选中那一圈。**没碰全局雪层**——用户这轮没点 1，上一轮的询问没得到授权，别自作主张加进占卜页。
> 注：并行会话把 CSS 版本占到 v142，本段接 **v143**（v140 聊天天气／v141 外卖纸袋／v142 经期），别再顺着 v138 往后数。截图同 `_shots/_dv_now_{idle,dex,hist}.png`（脚本重跑覆盖）；回归 `_smoke_divine`(82)／`_check_xinxun_redirect`(6)／`check-project` 全绿，0 FAIL。
>
> ⚠ **2026-11-28 v146（用户拍板「抽牌时设置卡折叠」做）——主角让位，不堆元素**：
> 实渲（`_shots/_dv_now_pick.png`）：点抽之后 `.dv-setup` 仍整张占着首屏上半截，12 张暗牌挤在下面，矮屏第三行要滚一屏。那叠控件在翻牌这一刻已经没用了。
> **改法**：`js/view-xinxun.js` 把卡头换成可点的 `.dv-setup-toggle`（真文本节点：节题／摘要／箭头，繁体观察器盖得到），四块控件包进 `.dv-setup-body`。洗牌／挑牌两步 `.dv-setup` 挂 `dv-setup--fold`，body 收起，只剩一行摘要「塔罗 · 我来抽 · 3 张 · 问：…」（问句 >12 字截断），箭头翻向表示可点开；`startDraw` 每手先把 `setupOpen` 归 false。点摘要就地摊开（`setupOpen=true`）仍停在牌阵，改任一控件 `abortPick` 回 idle 后自然保持摊开；出结果恢复整卡。CSS 末尾 **v146**，灰阶两色、零色相新增、钩子与抽牌逻辑一字未动。
> ⚠ 量具红过两条是**探针自己写错**、不是代码：① 洗牌态等 300ms 就去点摘要（ME_WASH=700ms，那时还没 `.dv-pile`）；② 三张那手只点了一枚 slot，永远不 `finishHand`（结果节点是 `.dv-read` 不是 `.dv-face`）。修正后 `_scratch/xz_divine_fold_probe.cjs` **7/7**：idle 展开／洗牌折叠且摘要正确／点摘要摊开仍停牌阵／换牌副作废回 idle 保持摊开／再抽重折／出结果恢复。`_smoke_divine` 82 pass、`check-project` 全绿。
> ⚠ 版本别顺着 v143 数：并行会话又占了 v144（礼物海报）／v145（搜索面板），本段接 **v146**。

> ⚠ **2026-11-28 外观 ← 装扮权限合并（用户圈两行截图问「两个功能可以合并吗」）——只并入口，不动面板**：
> 判据不是「名字像」而是「管的是不是同一样东西」：两页都是**头像／昵称／气泡／背景**这四样，
> 差别只在**谁定**——外观定这个样子本身（气泡色、壁纸、圆角、横幅、主色），
> 装扮权限定「这几样 TA 能不能自己动、能动到哪几样」（池子＋逐项授权＋概率/间隔）。
> 一个入口两层页签正是「设定」与「权限」这一对：`XZ.openAppearance()` 的页签条
> 由三枚变**四枚：聊天 / 横幅 / 主题 / 装扮**（`{k:'deco'}` 直接 `XZ.openDecoPanel()`），
> 抽屉「这一位」组从两行收成一行，`sub` 改「聊天 · 横幅 · 主题 · 装扮权限」（页签名 2026-11-28 v151 由「装扮」补成「装扮权限」）。
> ⚠ **抽屉里 `data-k="deco"` 那行删了**；`k === 'deco'` 的 click 分叉**留着**（跟 beauty/fgbeauty/sitetheme 那三枚老分叉同一口径：
> 别处/老快照按 data-k 叫照旧开得出）。
> ⚠ **群聊守卫挪位置**：原来在抽屉 GROUPS 渲染里过滤「群不摆 deco 行」，行没了过滤也一起撤；
> 改成 `openAppearance` 里 `if (!XZ.isGroup()) tabs.push(...deco)`——群里外观页只有三枚页签。
> ⚠ **面板本体一个字没改**：`XZ.openDecoPanel` / `#dkOn/#dkPct/#dkAvaPool/#dkBubTa/dk-tabs` 全留着，
> 老量具按函数名直调照旧过。`_smoke_deco` 的 C5b 改成走新入口（抽屉只剩「外观」＋反向对照 deco 行已收）。
> ⚠ **别把「这一位」这一格并进「其他功能」**：精简入口（`permOn('lean')`）只收「其他功能」，
> `_smoke_perm_center` 断言精简后 `dw-grp` 只剩一格——并了，精简模式就是一只空抽屉。
> 回归：`_smoke_drawer_tidy`(15)／`_smoke_deco`(32)／`_smoke_deco_batch`(14)／`_probe_device_panel`(33)／`_smoke_group`(42)，0 FAIL。
> 截图 `_shots/_appearance_merged_{drawer,chat,deco}.png`（脚本 `_scratch/xz_appearance_merge_shot.cjs`）；无 CSS 改动，不占 v 号。

> ⚠ **2026-11-28 v151（用户问「外观功能需要改什么名字／里面 ui 排版布局怎么优化」，回「帮我改」）——一个位置一件事**：
> **名字**：大标题仍叫「外观」（四件事里三件是整站观感，换名只会露"两个功能塞一起"的痕迹）；
> 改的是**第四枚页签 → 「装扮权限」**（原来只写「装扮」，被读成"又一个外观子页"，看不出是权限页）＋抽屉 `sub` 跟着写全。
> **排版**，四条，全部量过（`_scratch/xz_appearance_metrics.cjs`，430×920，只读文本数据、不截图判字体）：
> ① **「随」双控件收成一个**：滑杆/取色行右边原来是「随主题」（读数）＋「随」（白胶囊）——一格里两个「随」。
>   现在读数只报状态、`.lk-rr` 只做动作（↺ 回到随主题）。⚠ `.lk-rv`/`.lk-rr`/`data-rr`/`data-cr` 全留着
>   （`_smoke_beauty_ext` 靠「读 .lk-rv 文本、点 .lk-rr 回默认」下钩）。
> ② **五档以上不再是一颗巨型药丸**：七档时间位置原来 999px 圆角把折成两行的七枚整个围住。
>   `segRow` 按 `list.length > 4` 挂 `.lk-seg--chips`＝一格一枚 chip、可换行（选中走 v135 的 A 簇：`--tint`＋`--edge-strong` 环）。
> ③ **删重复文案**：色板那句「色板到不了的颜色自己取」在气泡页出现 4 次（分节题里已有），四行全删、字色那两句留在不自明的两行；
>   `hintOf('')` 直接不渲染那枚 `<small>`。范围行那枚「正在改全部联系人」跟左边亮着的『改全部』是同一句话，只在「只改这一位」时显示那一位名字。
> ④ **装扮页归队**（合进外观之后的第四个页签，跟另外三页并排）：
>   · ⚠ **v142 的「hero 去底去影、融进页底」在这里收回纸卡**——那是装扮**独占一页**时代的口径（整页只有一层纸才融）；
>     现在它跟聊天/横幅/主题三张 `.pcard` 并排，一半有纸一半没纸＝两个 App 拼的。仍是「页面底 → 纸卡」两层，没加层。
>   · ⚠ **「现在用着：」被挤成竖排的真因不是宽度**：`XZ.face()` 那枚 `<svg viewBox="0 0 40 40">` **没有宽高**，
>     容器一放宽它就等比放大（实测把这一行撑到 165px 高、9 行）。30px 那条只写给 `img`（.dk-curava），
>     svg 这一支从来没约束过——现在 `> svg` 与 `> img` 一起钉成 22px。
>   · 子页签从「12px 仿宋 600 胶囊」换成另外三页那套**文字＋下划墨线**（一页两套页签是这轮最刺眼处）；
>     节题 `.dm-sec` 从 13/600 衬线压到 `.lk-sec` 同一号（10px 无衬线、字距 .14em、上面一根发丝）。
> ⚠ **字体那条别照图判**：headless 里中文落到回退字体，看着像宋体；实测 `.row .k` 的 font-family 一直是 `--f-sans`，
> **这轮没有改任何字体**——判据只认 `getComputedStyle`／`CSS.getPlatformFontsForNode`（v56 那条）。
> 回归 0 FAIL：`_smoke_drawer_tidy`(19，新增 4 条排版断言：下划页签/hero 纸面/不折行/chip 换行)／`_smoke_beauty_ext`(50)／`_smoke_beauty_tabs`(25)／
> `_smoke_deco`(32)／`_smoke_deco_batch`(14)／`_smoke_deco_me`(30)／`_smoke_wx_bubble`(43)／`_smoke_group`(42)／`_smoke_custom_look`(19)／`_smoke_lang`(37)／`check` 全绿。
> 截图 `_shots/audit/{chat_bub,deco_ta,deco_bub}_1.png`（脚本 `_scratch/xz_appearance_audit_shot.cjs`，逐页首屏＋滚底）。
> **没做**：六枚子页并成四枚（方案/自己调/这一位 收进「更多」）——这是重排，等用户单独点头。~~（2026-11-28 v152 已按更强的办法做掉：子页签整排退场，见下一段）~~

> ⚠ **2026-11-28 v152（用户：「页面 ui 还是分类杂且不好看」）——把「分类」摊平：三层页签压成两层，六枚子页并进页签条**：
> 上一轮只修了材质与控件，没动**层数**，所以还是「杂」。这轮动结构：
> **① 页签条直接按对象点名（6 枚，不再有第三层）**：聊天（气泡·字号·时间戳·头像）／**页面**（顶栏·输入栏·材质·**壁纸**）／
> 主题（整站明暗·配色·主色）／**方案**（存/套用/导入导出＋进阶「自己调」）／横幅／装扮权限。
> 实渲 430 宽下这六枚文字页签约 265px，放得下；原来那排「气泡/页/背景/方案/自己调/这一位」整套退场。
> **② `openBeautySettings(sub)` 收名**：传 `'bub'|'page'|'bg'|'sch'|'user'|'one'` 就只摊那一块——不再自带子页签、
> 不再摊预览（**预览只在「聊天」那一页**：其余几块改的不是气泡，摆着白占 174px）、范围行只在 气泡/页面 出现。
> `MULTI={page:['page','bg']}`＝「页面」一块顶两块（顶栏/输入栏 + 壁纸同页）；`paneHidden(p)` 是唯一判据。
> 不传 sub 仍走老路（六枚 tag ＋ `#lkTabs`），`_smoke_beauty_tabs`/`_smoke_beauty_ext`/`_smoke_custom_look`/`_smoke_snow_theme`
> 按 `#lkTabs button[data-t=…]` 下钩的部分**照旧过**——这条别删，删了四支量具全红。
> **③ 页块里那条「主题与主色 · 去调整」撤了**：主题现在是同级页签，同一页再摆一条指路＝两条入口。
> **④ 自己调**从「跟气泡平起平坐的一枚子页签」降级成**方案页尾巴的一行**（`[data-a="selfcss"]` → `openBeautySettings('user')`）；
> 「这一位」那块只剩一行编辑，留在老路里不占页签条。
> **⑤ v152 第二笔：气泡那六行并成「一侧一块」**。原来「我的气泡／我的·自定义底色／我的·自定义字色」×2＝六行，
> 读起来像六件事、其实两件。现在一块＝`名字＋一句` → 色板一行 → 一行两枚小色点（底·字，只有色点与 ↺）。
> 实测聊天页 **2329 → 1910px**（2.8 屏 → 2.3 屏）；`.lk-bub/.lk-bub-hd/.lk-pair/.lk-pickc` 是 v152 段新零件，
> **`.lk-sw[data-lk]`／`.lk-pick[data-ck]`／`input[type=color]`／`.lk-rr` 一个没动**（写入接线与 setColor 都按它们找）；
> `.ac-hex` 留着但收进读屏（`.lk-sr`），因为接线要写它的 textContent。
> 量具同日改口径：`_smoke_drawer_tidy` 六页签＋「没有第二排子页签」；`_smoke_beauty_tabs` 把「主题与主色」那条约会
> 改成反向对照（页块里已无那枚 `[data-a="sitetheme"]`，主题仍要能独立开）；`_smoke_group` 群 5 枚／单聊 6 枚。
> 回归 0 FAIL：`_smoke_drawer_tidy`(22)／`_smoke_beauty_tabs`(26)／`_smoke_beauty_ext`(50)／`_smoke_custom_look`(19)／
> `_smoke_snow_theme`(36)／`_smoke_deco`(32)／`_smoke_group`(42)／`_smoke_lang`(37)／`_smoke_ta_gender`(19)／`check` 全绿。
> 截图 `_shots/audit/{chat,page,site,scheme,banner,deco_ta,deco_bub}_1.png`。

> ⚠ **2026-11-28 抽屉头部两样退场（用户圈图：「把圈起来的地方的按钮删掉，太丑」）——只删不添**：
> 圈的两处＝名字旁那枚**「此刻」胶囊 `.dw-cap`**（v114）＋**数据条 `.dw-metrics`**「N 天相伴｜M 句话｜看统计 ›」（v114，点整条进记录与统计）。删法：
> ① app.js `openDrawer` 里两段 HTML 与 `[data-act="metrics"]` 那条 click 分叉一并摘（`var hagg = stAgg(...)` 只喂数据条，跟着删）；
> ② CSS 只删不覆盖：`.dw-cap`／`.dw-metrics`/`.dw-metric*` 的 v114 定义、v115 压紧三条、v116 的 `--solid` 选择器列表里摘掉 `.dw-metrics`（`.drawer,.dw-foot` 留着）——死规则就地清，**别留空壳也别挂回来**（状态语 `.dw-status` 没圈，还在名字下面）；
> ③ 记录与统计入口不缺：抽屉行走 `data-k="records"`（2026-11-24 已把 stats/calllog 并行，`data-k="stats"` 只剩老分叉）——**别把「入口没了」当理由挂回数据条**。
> 量具零引用（`tools/` grep 无 `.dw-cap`/`.dw-metrics`/`metrics` 命中）。验证：一次性 `_scratch/xz_drawer_capsule_gone.cjs` 7 项全过（两样不在 DOM、名字/状态语/records 行都在、顶栏 105px 无塌陷、无 JS 异常），截图 `_shots/_drawer_capsule_gone_{day,night}.png`；回归 `_probe_drawer_bg`／`_probe_drawer_swipe`(11)／`_smoke_drawer_tidy`(15)／`_smoke_chat_stats_calls`(53)／`_smoke_perm_center`(41) 全绿，0 FAIL。
> 发版 0.3.129／`?v=`＝112746，dist 与 android-app/www 已同步（`build-dist.cjs`＋`sync-web.mjs`）。（并行会话随后接抬 0.3.130／112747 并重出 dist，本支删除已在产物里，changelog 两条共存。）

> ⚠ **2026-11-28 v152（用户：「侧边栏把【回复设置】移动到【外观】下面」＋「侧边栏打开底部的【设置】矢量图，里面的画面需要设计成侧边栏展示全部功能」）——两处，一条是搬行，一条是换目录**：
> ① **抽屉「这一位」两行**：`appearance`（外观）→ **`perm`（回复设置）**，行体与外观同款（`DI.reply` 那枚三滑杆）。
> 群聊里这一行照旧收起（`XZ.isGroup()` 时过滤，跟设置页的 `ta`/`callset` 同一个判据——群没有单独的 TA）。
> ⚠ 2026-11-20 那条「回复设置不在抽屉里、只在齿轮册第一行」**只对齿轮册成立**：齿轮册里那一行仍叫
> `data-k="ta"`（老量具照它找），抽屉里这一行叫 `perm`，两处各叫各的 key，别合并、别再删其中一处。
> ② **齿轮页从「这台设备」改成「设置」＝侧边栏式的全部功能目录**（`XZ.openDevicePanel` 重写，名字与钮的
> `aria-label` 一起改成「设置」）：三组——**功能**（字卡库／信箱／占卜／经期记录／日程与状态字卡库／记录与统计，data-k 与抽屉「其他功能」一字不差）／
> **这一位**（外观／回复设置(`ta`)／展柜／周边／抽字符）／**这台设备**（音效／通话／MiniMax／屏幕适配／开屏图片／语言／存储／版本／导出／导入，十行 data-k 原样）。
> 外层由半屏 sheet 改 **`{full:true}` 整页壳**；`DV_TABS` 三段页签（回话与声音／显示与语言／存档与版本）与 `dvGrpOf` 整段退场——
> 二十一行的目录一页摊开，不再按用途切页（`.dv-row` 仍留 `data-grp`，量具与 `[hidden]` 反向对照没了）。
> **视觉**：三组＝三张 `.pcard`（卡头 `.pcard-hd` 写组名＋右端 mono「N 项」），卡内行直接吃 `.drawer-item`
> （裸线图标 32＋行名 16/400＋副标 11.5＋行尾 ›），跟侧边栏同一副行语言；行与行不画线、不上色相。CSS 在 muse-views.css 末尾 **v152** 段。
> ⚠ 两条踩过的坑：`.dv-row` **必须显式给宽度**（`width:calc(100% + 16px)`＋两侧 `-8px` 出血）——
> `<button>` 的 `width:auto` 是 shrink-to-fit，写成 auto 会让行尾 › 跟着名字跑（v152 首版实测，探针已加「› 距行右缘 ≤24px」守它）；
> 开屏退场 700ms 后才落「公告」`.hello`（3 秒自收），截图前要等它走完再清，否则牌照中间糊一张公告。
> 截图 `_shots/_dv_drawer.png`（抽屉两行）／`_shots/_dv_panel.png`（设置页）／`_shots/_set_152_{day,night}.png`（脚本 `_scratch/xz_settings_shot.cjs`，自己起 8799）。
> 量具 `_probe_device_panel.cjs` 重写 A/B/B2/D 与标题断言（38 项，含三组行序、两处回复设置各点得开、行几何、› 贴右缘、旧页签反向对照）；
> 跟着改的：`_smoke_drawer_tidy`（这一位两行）／`_smoke_perm_center`（抽屉 perm 行改正向，改用按组名找 `.dw-grp`，精简态下只有一格）。
> 回归全绿：`_probe_device_panel`(38)／`_smoke_drawer_tidy`(19)／`_smoke_perm_center`(41)／`_smoke_group`(42)／`_smoke_lang`(37)／
> `_smoke_call`(202)／`_smoke_cx_top`(69)／`_smoke_deco`(32)／`_smoke_boot_pic`(31)／`check-project`，0 FAIL。
> `_smoke_mobile_touch_install` 有 2 条红（`.cx-fab/.cb/.send/.cx-nav button` 的 `::after` 宽度读到 `auto`）——
> 与本次改动无关（聊天底栏那段 CSS 未动，`nav.w>0` 对 `width:auto` 恒假），留给底栏那条线去认。

> ⚠ **2026-11-28 v153（用户拍板「1 2 3 4 5」）——设置升路由、目录补三行、行尾信息、页标题字体债**（第 5 项核实已在 v142 落地，见文末）：
> ① **设置从弹层升成真路由**：v152 那张 `{full:true}` sheet 只有一层——点进「外观/音效/屏幕适配」再按返回会直接落回聊天页，设置页自己丢了。现在 `#/settings` 是路由（`VIEWS.settings='ViewSettings'`，视图就写在 `js/app.js` 里，**不新开 view 文件**——否则要同改 index.html／shell-manifest／sw.js 三张清单），点进子面板关掉、点进字卡库再返回，都落回设置页；返回键走 `XZ.back`（`data-go="home"`），侧滑/安卓返回键同一套。齿轮改成 `XZ.drawerGo('settings')`；`XZ.openDevicePanel()` 只留壳（`XZ.go('settings')`，已在设置页就不重复 go）。
> ② **目录补三行**：消息提醒 `notify`／夜间免打扰 `dnd`／天气 `weather`——以前只有底栏那排图标钮进得去，免打扰还要**长按 500ms**（不知道长按的人永远进不去）。三行 data-k 与底栏钮同一套，`weatherPaint`/`dndPaint` 会顺手把副标与图标写成真值；`dndPaint` 的「长按设每晚」只写进 `.dw-tool`，别写到目录行上。
> ③ **行尾真实小信息**：`dvRow` 复用 `drawerRowInfo(k)`，字卡库「N 张」、信箱「有新信」，`.dv-info` 贴右（mono 10／--text-4），没数据不占位。
> ④ **页标题字体债**：`.topbar .tb-title` 与 `.sheet .sheet-hd b` 从 `--f-serif`+600 收到 `--f-sans` 500——本机宋体只有一枚 Heavy，衬线+600＝合成粗体压在最厚字面上（v56 记过）。CDP `CSS.getPlatformFontsForNode` 实测：路由页标题／弹层标题都落到 **Noto Sans SC Medium**（`_scratch/xz_title_font.cjs`），不再是 Heavy+合成。字号/字距没动，仍白灰两色。
> CSS 在 muse-views.css 末尾 **v153** 段。量具 `_probe_device_panel` 重写成路由版（54 项：落在 `#/settings`、没有 `.sheet`、三组 6/5/13、24 行、行尾「7 张」、`›` 贴右缘、页标题无衬线 500、**子面板返回落回设置**、**字卡库往返落回设置（含真点顶栏返回键）**、三行新入口各点得开且关掉仍回设置）。
> 跟着改的量具（都是「调用完要回聊天页」那一类）：`_smoke_lang`（看完设备册先 `XZ.go('home')` 验气泡）、`_smoke_boot_pic`（行选择器 `.sheet-bd [data-k]` → `.dv-row[data-k=bootpic]`＋等路由挂载）、`_smoke_group`（查完齿轮目录回聊天页再长按头像）、`_smoke_perm_center`（等路由挂载；面板关掉先回聊天页再量底栏扩展钮）。
> 回归全绿：`_probe_device_panel`(54)／`_smoke_lang`(37)／`_smoke_boot_pic`(31)／`_smoke_group`(42)／`_smoke_perm_center`(41)／`_smoke_cx_top`(69)／`_smoke_call`(202)／`_smoke_ta_gender`(19)／`_smoke_deco`(32)／`_smoke_drawer_tidy`(22)／`_probe_drawer_bg`／`check-project`，0 FAIL。
> `_smoke_mobile_touch_install` 仍是那 2 条与本次无关的红（见上条）。
> 截图 `_shots/_set_153_{day,night}.png`（`_scratch/xz_settings_shot.cjs`，走路由进页）。

> ⚠ **2026-11-28 v154（用户拍板「1 2 3 4 5 6 7」——上一轮逐页体检出的七件）**：
> ① **记录与统计 / 外观 升路由**（`#/records`、`#/records/calls`、`#/appearance`，视图 `XZ.ViewRecords/ViewRecordsCalls/ViewAppearance` 写在 app.js）：
> 关键是一支**路由托管**——`XZ._sheetHost` 指着路由页里的 `.sheet-bd` 时，`XZ.sheet()` 不压弹层、把 body 画进页面。
> **面板函数一行没改**（`openChatStats/openCallLog/openBeautySettings/openSiteTheme/openFgBeauty/openDecoPanel` 照旧是弹层口，量具直调照旧过），
> 只是画布换了地方；于是返回键/侧滑回到上一页、刷新还在这一页。`.sheet-full` 外壳留着当祖先（全站 CSS 一半按 `.sheet-full .xxx` 写），高度/背景/动画交回页面。
> 抽屉与设置目录里 `appearance`／`records` 两行改走 `XZ.drawerGo/go`，老 click 分叉留着。
> ② **记录与统计只留一层页签**：外层「聊天统计 / 通话明细」那排撤了，通话明细变成统计「通话」格尾巴上那枚
> `#stToCalls`「看每一通 ›」钻到 `#/records/calls`（`XZ.openRecords` 的 tabbedSheet 只留给老调用方）。
> 三层选择器（外层页签＋内层页签＋范围）压回两层，且页签只剩一套胶囊形制。
> ③ **信箱**：顶栏标题「写信」→「**信箱**」（抽屉入口就叫信箱，页里又装着收件箱）；`清空` 从良性操作那排推开（`.lt-mgmt .danger{margin-left:auto}`）。
> ⚠ **体检时以为「信纸里那枚『寄』是第二个发送钮」——看错了**：它是 `<span class="wax">寄</span>`，是蜡印，不是按钮；**没有第二个发送口**，别再删它。
> ④ **空态**：空的字卡库不再铺一整张纸（`.lib-list:not(.stamped)` 去底去影去装订线，只留一块矮纸）；统计空态换成 `.pane-empty`（两行轻纸：`b`＋`small`）。
> ⑤ **主按钮 `.cta`**：抽字符「抽一枚字符」／展柜「先去抽一件·摆一件」／信箱「封寄」原来都是 `--tint` 浅灰底灰字（跟禁用一个观感），
> 改**墨底纸字**（`--text` 底 / `--bg` 字，夜里自动反过来）；`.cab-add[data-mode="none"]` 退回浅灰。判据：底三通道 <80、字 >180。
> ⑥ **回复设置**：`.pc-preset.on` 的环从 `--text`（近黑，v60 用户否过）收到 `--edge-strong`；行尾 `›` 压到 12px/.65（有参数的行才渲染，这条本来就在）。
> ⑦ **联系人主页五枚页签带字**：2026-11-20 照参考图只留图标（`.pf-tab span{display:none}`），触屏没 tooltip，日程/字卡全靠猜；
> 现在图标在上、字在下（11px），五枚仍装一条胶囊。
> CSS 在 muse-views.css 末尾 **v154** 段。量具新增 `tools/_smoke_page_polish.cjs`（32 项：三条路由都**不是弹层**、
> 只有一层页签、`#stToCalls` 钻取与返回、六枚外观页签各出内容、设置两行走路由、信箱标题/唯一发送口/清空靠右、
> `.cta` 墨底、预设环不是近黑、五枚页签带字、空字卡库不铺纸）。
> 跟着改的量具：`_smoke_drawer_tidy`（[2] 放宽到 `.tb-title`＋等路由挂载；[3]/[4] 先回聊天页再验老弹层口）／
> `_smoke_chat_stats_calls`（[6] 改成路由版：单层页签、`#stToCalls` 钻取、返回落回；空账断言改 `.pane-empty`）／
> `_probe_device_panel`（设备组改成「该有的都在、次序对、≥24 行」，不再钉精确串——并行会话已往组里加了 chatfloat/keepon 两行）。
> 回归全绿：`_smoke_page_polish`(32)／`_smoke_drawer_tidy`(22)／`_smoke_chat_stats_calls`(54)／`_probe_device_panel`(54)／
> `_smoke_deco`(32)／`_smoke_perm_center`(41)／`_smoke_group`(42)／`_smoke_lang`(37)／`_smoke_boot_pic`(31)／`_smoke_cx_top`(69)／
> `_smoke_mail_tools`(58)／`_smoke_beauty_tabs`(26)／`_smoke_beauty_ext`(50)／`_smoke_snow_theme`(36)／`_smoke_seed_empty`(32)／
> `_smoke_dl_lib`(56)／`check-project`，0 FAIL。`_smoke_mobile_touch_install` 仍是那 2 条与本次无关的红。
> 截图 `_shots/audit2/{_records_route,_records_calls_tab,_records_detail,_appearance_route_chat,_appearance_route_site,_appearance_route_deco,_profile,_letter,_glyph,_cards}.png`；
> 逐页体检脚本 `_scratch/xz_page_audit.cjs`（几屏 / pcard / row / 横向溢出 / 最小字号）。

> ⚠ **2026-11-28 v155–v157（用户拍板「1 → 3 → 2 → 4」）——触摸热区、字阶底线、周边控件、回复设置路由**：
> **v155** `_smoke_mobile_touch_install` 那两条老红收掉：`.cx-nav button::after` 原来只有 `left:0;right:0`、没有 width，
> computed width 读到 `auto` → `parseFloat` 是 NaN → `nav.w>0` 恒假（**热区本身一直是好的**）。补 `width:100%` 即得实数，12/12。
> **v156 字阶底线**：逐页量 `<11px` 可见文字（抽字符 129、周边 69、经期 16、字卡库/信箱各 7…），钉一条规矩——
> **正文与标签 ≥11px，只有 mono 小戳（`.pcard-hd span` / `.lib-stamp` / `.gp-stamp`）留 9.5px**。
> 抽字符 `.gp-grid` 从 `minmax(74px)` 四列改 `minmax(104px)` 三列、卡高 60→68、词 8.5→11px；
> 周边 `.bx-good-meta/.bx-good-plus/.bx-shop-note/.bx-hd-btn/.hint` 等抬到 11（⚠ 旧段 `.pcard .xxx` 特异性更高，
> 补段用 `html .pcard .xxx` 压回去，**不用 !important**）；展柜 `.cab-plate` 8→11；经期 `.pd-wd/.pd-today` 等 10.5→11。
> 体检复测：glyph 129→0、box 69→2（剩两枚 mono 戳）、cabinet 2→0、period 16→0。
> **v156 周边控件两行**：`.shop-tools` 从三行（搜＋排／丸子／结果）压成两行——
> 第一行「搜什么 · 找到几件 · 重置」，第二行「排序 select · 状态丸 · 分类丸（横滚）」。
> **排序与结果换了位置**，`data-shop-search/sort/cat/state/count/reset` 一个没动；`_smoke_box` 72/72。
> **v157 回复设置升路由** `#/ta`（最后一张整页面板）：跟 records/appearance 一样走 `XZ._sheetHost` 托管
> `openTaPanel` 的 body，面板函数不改；抽屉 `perm` 行与设置目录 `ta` 行都走路由，老 `XZ.openTaPanel()` 弹层口留着给量具直调。
> 量具：`_smoke_page_polish` 扩到 35 项（加 `#/ta` 与返回、设置三行走路由）；`_smoke_perm_center` C 与 `_probe_device_panel` D 改路由口径，
> 后者行数断言仍用「≥26」不钉精确值（并行会话加行不误红）。
> 回归全绿：`_smoke_page_polish`(35)／`_probe_device_panel`(56)／`_smoke_perm_center`(41)／`_smoke_drawer_tidy`(22)／
> `_smoke_chat_stats_calls`(54)／`_smoke_box`(72)／`_smoke_divine`(82)／`_smoke_period`(50)／`_smoke_deco`(32)／`_smoke_group`(42)／
> `_smoke_lang`(37)／`_smoke_boot_pic`(31)／`_smoke_cx_top`(69)／`_smoke_call`(202)／`_smoke_mail_tools`(58)／
> `_smoke_beauty_tabs`(26)／`_smoke_beauty_ext`(50)／`_smoke_snow_theme`(36)／`_smoke_seed_empty`(32)／`_smoke_dl_lib`(56)／
> `_smoke_status_groups`(59)／`_smoke_mobile_touch_install`(**12/0**)／`check-project`，0 FAIL。
> 量字清单脚本 `_scratch/xz_tiny_scan.cjs`（按 class+字号归并，判据＝<11px 只剩 mono 戳）；
> 图 `_shots/audit2/{_box,_glyph,_cabinet,_records_route,_appearance_route_chat}.png`。

> ⚠ **2026-11-27 APK 通知媒体（用户：「apk 的手机后台弹窗不显示联系人头像，也不显示消息图片缩略图」）**：
> 病根是**后台通知走了跟前台横幅完全不同的通道**：`notify.js` 的 `bg()` 在 APK 里只把 `title/body/cid/src` 交给 `XZ.native.notify`（`js/notify.js:387` 那支），调用点明明给了 `avatarHTML` 与 `med`（`js/core.js:3642`、`js/core.js:2564`、`js/view-chuanxun.js:222`），原支一个都没带走；`native.js` 的 `notify()` 又只拼 `LN.schedule({id,title,body,schedule,extra})`，没有任何图标／图片字段。前台横幅之所以两者都有，是因为它是 DOM：`fill()` 用 `XZ.faceHTML(cid)`、`fillThumb()` 用 `XZ.media.url(key)`。
> ⚠ **别想靠 LocalNotifications 插件补这两样**：本机 `@capacitor/local-notifications` **7.0.7** 的 `largeIcon`/`smallIcon` 只收 `res/drawable` 里的资源名（`LocalNotification.java:347` 走 `BitmapFactory.decodeResource`），不收 URL/dataURL，按联系人换头像做不到；`attachments` 虽然被解析（`LocalNotification.java:263`），安卓的 `LocalNotificationManager` 从没把它喂给 `NotificationCompat.Builder`（只有 bigText/inbox 两种 `setStyle`），大图画不出来。系统通知由系统进程绘制，Webview 里的 `blob:` 地址同样读不到（浏览器那条路靠 `XZ.idbGet` 换 dataURL 才带图，`js/notify.js:420-423` 记过）。
> 修法：**新文件 `android-app/android/app/src/main/java/com/xuzika/app/XzNotifier.java`**，用 `NotificationCompat.Builder` 自己搭通知——`setLargeIcon(头像)`、`BigPictureStyle.bigPicture(图)`（注意 `bigLargeIcon((Bitmap)null)` 的强转：Bitmap/Icon 两个重载会歧义）、`ContentIntent` 带 `cid`；图片字节由网页以 dataURL 过 `XZAndroid.notify(json)` 桥交来，直接解成 Bitmap，**不落文件、不需要 FileProvider**。`native.js` 优先走这枚桥，老包没有时回落 `LN.schedule` 纯文字。JS 侧 `bg()` 的头像从 `o.avatarHTML` 里的 `data:image` 或 `XZ.contact(cid).avatar` 取，缩略图走 `thumbKeyOf(o)`＋`XZ.idbGet`；**单聊纯文字通知仍同步发**（`_smoke_lang` 的原生通知那两条是同步断言）。`MainActivity` 的 `onNewIntent`/`onCreate` 读 `XzNotifier.EXTRA_CID`，等 `XZ.data && XZ.go && XZ.notify` 齐了再 `XZ.notify.openChat(cid)`（冷启动只等 `XZ.notify` 会把点击吃掉）。
> **人人有头像（同日续做）**：没传头像的单聊不再回落应用图标——`XZ.face()` 那枚人形预栅格成 PNG 常量 `FACE_PNG` 写死在 `notify.js`（生成脚本 `_scratch/gen_notify_face.cjs`，产物 `_scratch/notify_face.png`；⚠ 不能运行时拿 SVG 转 Image，那要等 onload，纯文字通知就变异步、量具当场红）。群聊没传群头像时 `groupFaceOf(cid)` 用 Canvas 把成员头像／默认人形拼成 128×128 PNG，只有这一支异步（真浏览器探针 `tools/_smoke_notify_group_avatar.cjs` 6 项，验过能解码成 128×128）。**网页/PWA 后台通知的 `icon` 也从固定 `icon.svg` 换成同一枚联系人 dataURL**，`badge` 仍是单色小图（Android 状态栏只认单色）。
> 发版 0.3.115，`?v=`/`VER`＝112729（工作区有并行会话已发到 0.3.114／112728，这一支接着往上抬，没覆盖别人的改动）。量具新增 `tools/_smoke_native_notify_media.cjs`（16 项：带头像／图的载荷、桥优先、老包回落、默认人形、网页 icon）＋`tools/_smoke_notify_group_avatar.cjs`（6 项：群拼格真浏览器解码）；回归 `_smoke_lang`(37)／`_smoke_notify_switches`(91)／`_smoke_deskpop`(24)／`_smoke_notify_click`(13) 全绿。APK 出包 `C:\Users\Administrator\Desktop\序字卡_v0.3.115-native-debug.apk`。
> ⚠ **2026-11-28 APK 巡检补修：通知点击串人**。原 `XzNotifier.openChat()` 给所有通知共用 `PendingIntent` requestCode `100`＋`FLAG_UPDATE_CURRENT`——PendingIntent 的身份只看 requestCode/component/data，后发那条会把前一条的 `extra.cid` 覆盖掉：通知栏同时挂着 A、B 两条时，点 A 进 B。改成 **每条通知的 `nextId` 既做 `notify()` 的 id、也做 `openChat(ctx,cid,nid)` 的 requestCode**，各自独立。0.3.116-native 已重建（并行会话同日已抬版，未覆盖）。
> ⚠ **2026-11-28 用户点 1 2 4（不做应用内更新检测）：通知分叠＋声音档＋正式签名**。
> ① **分组**：`XzNotifier.show()` 给每条带 `setGroup("xzk_"+cid)`，另发一条 `setGroupSummary(true)` 摘要（id 用 `summaryId(cid)` 的固定负数，跟正数消息 id 不撞），摘要也带 cid → 同一位的几条并成一叠、点那叠进那位；没 cid 的通知（测试）不分栈。⚠ 摘要要后发，别漏，否则安卓不折叠。
> ② **声音/震动三档**：`settings.notifyMode` 默认 `all`（`vibrate`／`silent`），随 settings 整格存档，走 `notify.js` 的 payload `mode` → `native.js` → `XzNotifier.channelFor()` 挑三条渠道之一。渠道**建成后不可改 importance**，用户仍能在系统设置里盖掉；页面文案写明了这点。浏览器 `Notification` 没这能力，`openNotifySettings` 里那一行只在 `nativeNotify` 为真时露出（量具 `_smoke_notify_group_avatar.cjs` 真浏览器点过）。
> ③ **正式签名**：keystore 与口令放仓库外 `D:\android-toolchain\xuzika-release.jks`／`xuzika-signing.env`（口令别进仓库）；`app/build.gradle` 读构建树 `local.properties` 里的 `xzk.*`，没这份文件照旧出 debug。`build-apk.mjs --release` 跑 `assembleRelease`；⚠ 写 `local.properties` 时**必须保留镜像带过来的 `sdk.dir`**，整份覆盖会让 release 报「SDK location not found」。`apksigner` 验过 v1/v2 均通过、CN=XuZiKa。⚠ 从 debug 换到 release 是**不同签名**，手机要先卸载旧 debug 包才装得上。
> 发版 0.3.125，`?v=`/`VER`＝112741。量具 `_smoke_native_notify_media` 22／`_smoke_notify_group_avatar` 9 全过；回归 `_smoke_lang`(37)／`_smoke_notify_switches`(91)／`_smoke_deskpop`(24)／`_smoke_notify_click`(13) 全绿。交付 `C:\Users\Administrator\Desktop\序字卡_v0.3.125-native-release.apk`（4169KB，sha256 `ce6cc0d87c35`）。

> ⚠ **2026-11-28 用户三条报障（按钮音太小 / 点按钮冒黑色墨环 / APK 导出数据没反应）**：
> ① **触点音整体抬一档**（`js/sound.js` 的 `TAP_BOOST = 1.8`，只走 `playTap`／`wxTap`／自定义音频的 `.volume` 三处）：
> 这一族本来全是 30~70ms 短滑音，峰值 0.3~0.4 再乘默认 vol 70% 只剩 0.2 出头，手机外放像没响。
> 抬完「弹一下」峰值 ≈0.50（旧 ≈0.28），`vol` 滑杆 0~100 语义不动；每枚音符在 `playTap` 里再收一道 `Math.min(.85, …)`，
> 木叩那记三音同起不糊。**消息音 / 铃声（`playSeq`・`ringStart`）一个数没动**——量具里有反向对照（ding 仍 0.40）。
> ⚠ 别再给 `TAP_SEQ` 逐条改数：预设表是「音色形状」，响度归 `TAP_BOOST` 一处管。
> ② **点按钮不再冒黑色焦点环**：真因有两层，两层都收。**第一层**是 `muse.css:113` 那条全站
> `:where(...):focus-visible{outline:2px solid var(--text-2)}`——安卓 WebView 把「手指点一下按钮」也判成键盘焦点；
> **第二层**是 Android WebView 自己给焦点元素画的默认高亮（黑/深色圆角环，CSS 不一定压得住）。
> 网页侧＝**只在真用键盘时留环**：`app.js` 按 Tab 时给 `<html>` 挂 `.xz-kbd`，`pointerdown`／`touchstart` 一来自动摘；
> `muse-views.css` 末尾 **v157** 用 `html:not(.xz-kbd) :where(button,a,input,textarea,select,[tabindex]):focus(:-visible){outline:none!important}` 收口
> （`!important` 是为压过 `.call-mini` / `.mm-speak` / `.member-pick` / `.drawer button` 这些更具体的老规则）。
> 原生侧＝`MainActivity` 反射调 `WebSettings.setDefaultFocusHighlightEnabled(false)`：⚠ **这方法不在公开 SDK 里**
> （android.jar 的 `WebSettings` 没这个符号，直接写编译报「找不到符号」），只能 `getMethod` + `invoke`；被 hidden-API 策略挡掉时
> 抛异常静默跳过，兜底就是上面那条 CSS。键盘 a11y 没退（Tab 后照样有环），触摸／鼠标点按一律无环。
> ⚠ 只收 `outline`，不动 border / box-shadow / 底色——输入框的聚焦态还是原来那套。
> ③ **APK 导出落盘**：病根是网页那条 `<a download>` + `blob:` 在 WebView 里**彻底静默**（没有 `DownloadListener`，`blob:` 也不归 DownloadManager 管）。
> 新增原生桥 `XZAndroid.saveFile(name, mime, base64)`（`MainActivity.java`）：Q+ 走 `MediaStore.Downloads` 写系统「下载」不要权限；
> Q 以下落公共 Downloads 目录，`WRITE_EXTERNAL_STORAGE`（manifest 里带 `maxSdkVersion="28"`）没授权就先申请、回来再写（`pendingSaveBytes`）；
> 写完原生 toast 报文件名。网页侧唯一出口改成 `XZ.download(name, text, mime)`（文本）＋ **新增 `XZ.downloadBlob(name, blob)`**（二进制）：
> 桥在就先交桥（`TextEncoder` → base64，32KB 切片防 apply 爆栈），没有桥才落回 `<a download>`。
> 顺手把绕过出口的四处改回：整份存档（`app.js` `#exGo`）、聊天美化「导出当前」、整盒战果 PNG、周边抽选券 PNG、周边账单 CSV（`view-box.js`）。
> ⚠ 以后再写「落盘文件」只准走这两支，别在页面里各拼一个 `<a>`——那正是 APK 点了没反应的老路。
> 量具：一次性 `_scratch/xz_fix_20261128.cjs`（15 项：峰值抬升＋消息音反向对照、Tab 有环／指针无环、假桥收 base64 中文字节／二进制／无桥回落）；
> 回归 `_smoke_tap_weather`(30)／`_smoke_mute`(23)／`_smoke_page_polish`(35)／`_smoke_shop`(61)／`check-project` 全绿。
> 发版随并行会话一起到 0.3.145／`?v=`＝112762（我的 changelog 条目在 0.3.144），dist 与 android-app/www 已重出；
> 交付 `C:\Users\Administrator\Desktop\序字卡_v0.3.145-native-release.apk`（4215KB，sha256 `7900ee8bf8b6`）。

> ⚠ **2026-11-28 通话里的动静＝增频/装饰两档（用户：「通话时应该会增加联系人主动发消息的频率」＋「要可以切换增加联系人主动发消息的频率模式，和挂机挂着电话的装饰模式」；三口径拍板：增频档平时那路主动开口**让路**、装饰档平时开口**照旧**、出厂**增频**）**：
> **真值**在 `settings.call` 四键（`CALL_SET_DEF`，core.js）：`chatMode:'boost'|'decor'`（出厂 boost）＋`boostMin/boostMax`（秒，出厂 20~60）＋`boostProb`（出厂 70）。`callNorm` 只认 `'decor'`（别的值回 boost）、min>max 拉平；老档缺键＝出厂，零迁移。读写照旧只走 `XZ.callCfg/callSet`（支持按人单独设置）。开关两处：**通话设置面板**「TA 来电」与「小框偶尔说一句」之间新卡「通话里的动静」（`.seg#ckChatMode` 两枚＋hint，装饰档收起区间两行、切档就地重画）＋**模式中心第六页** `{id:'callChat'}`（写全局那本，按人细调仍在通话设置）。
> **增频说话钟 `boostTick`**（view-chuanxun，通话会话闭包内）：`connected()` 与**刷新接回分支**两处都挂（接回不重念问候但增频照常有动静）；每 `boostMin~boostMax` 秒**现读** `XZ.callCfg(cid)`——中途切档下一拍生效（切装饰哑掉、切回接上，不用挂断重打），装饰档期间这枚钟空转只为切档双向生效；中了 `boostProb` 走 `taSayLine()`（字幕＋聊天页＋rec.lines 留底＋MiniMax 念，与问候/小框掷签共用一条说话链）；**全画面都跑**（全屏/舞台/小卡——挂着电话 TA 也活着）；**群通话不参与**（`contact.kind==='group'` 跳过——taSayLine 落群没有成员署名，别放大）；**夜里让位**（`XZ.nightOn`，挂着过夜不会吵）。**`miniTalkTick`（小框掷签）在增频档让位防双开**，装饰档照旧。⚠ 2026-11-21「两档全屏都不自发发消息」的旧口径被这一轮**主动翻案**——那套行为现在是装饰档（`chatMode='decor'`），view-chuanxun 里 say 段与 connected() 的两处旧注释已改写，别照旧注释回改。
> **平时那路主动开口让路**：`XZ.asTick`（core.js）在夜间闸之后加一道——这一位正跟我在 `connected` 通话里且 `XZ.callCfg(who).chatMode==='boost'` → 不落话、`reason:'call'`、`asGap()` 重排不攒账（挂断后下一拍重新起算）；经 `XZ.callState && XZ.callState()` 跨模块问询（core 不知道通话内部，与 nightOn 同款守卫）。装饰档不经过这道（照旧隔几分钟落聊天页）。
> **量具**：`_smoke_call.cjs` 新增 **N 段**（出厂默认与夹界白名单／增频 1 秒档聊天＋记录＋字幕三落／通话中 `XZ.asTick()` 返回 `reason:'call'` 且聊天页不双落／挂断后恢复开口／通话中切档双向生效／面板 seg 两枚切档收区间行／模式中心六枚 tag 第六页可切）；**老「全屏零自发」语义段（C4/H2/F1/I1/J1/K1/L1/H1/M1）一律显式钉 `chatMode:'decor'`** 才照测——⚠ G1 的 `callReset` 会把档位归回出厂 boost，别漏钉。⚠ 排障一课：N5「装饰档零自发」首轮三连红，真身**不是漏话**——是**回话链的撤回补发**（`rcProb` 25%＋`rcRefix` 35 秒，K4 那批回话的追补随机撞进窗口，实抓一句多卡拼句为证）；本套件不测补发，**播种处整场钉 `settings.rcProb=0`**（要测它去 `_smoke_reply_odds`）。量具里另留了一枚 push 追踪器（N 段每句 ta 记调用栈前 3 帧），红的时候不用猜谁说的。
> 回归全绿：`_smoke_call`(221) 连跑两轮／`_smoke_reply_odds`(52)／`_smoke_night_dnd`(59)／`_smoke_group_proactive`(34)／`_probe_device_panel`(56)／`_smoke_lang`(37)，0 FAIL。
> 发版 0.3.151／`?v=`＝112768（并行会话已抬到 0.3.150／112767，本支接着往上抬），dist 与 android-app/www 已重出同步。

| 抽屉入口 | 去哪 |
|---|---|
| 回复设置（**2026-11-20 用户口径改名，原名「TA 的行为」**；原「联系人行为权限中心」＋「回复设置」2026-11-19 二并一） | **侧边栏「这一位」里那一行**（`.drawer-item[data-k="perm"]` → `XZ.openTaPanel`，整页；2026-11-20 晚用户口径「把回复设置放回侧边栏」——底栏那枚齿轮改开「这台设备」之后，它回到列表；**2026-11-28 用户口径「把【回复设置】移动到【外观】下面」——现在固定是「这一位」组的第二行，外观之后**；底栏齿轮那册「设置」的「这一位」组里也有一行，那一行仍叫 `data-k="ta"`（老量具照它找），两处并行、各叫各的 key；面板标题与各处指路一并写「回复设置」；旧名 `XZ.openPermCenter` / `XZ.openReplySettings` 留壳都指向它）。⚠ 别再放回抽屉顶上：顶上那枚 `.dw-top` 大卡与它的「20/22」计数 2026-11-20 晚已撤（用户报过「侧边栏顶部的回复设置没有删掉」）。**顶上两枚页签「行为｜模式」（2026-11-19 晚，用户口径「全部可以切换模式的都要放进来，作为独立tag和页面」）**：每个行为一行：名称＋状态摘要＋行尾开关；点行展开参数（手风琴，同时只开一个），「行为」分四组（2026-11-20 用户口径「应该按聊天、信箱分类」：**聊天**＝回话的样子＋主动开口＋自动红包；**信箱**＝来信提醒／写信／当面摊开信／回每日留言——写信行参数照言字卡四小节摆（信件内容／TA 主动写信／TA 回你的信／信里夹的图，`.ta-sub` 小节题，CSS 末尾 v39）；**TA 主动做的事**＝装扮（行里带概率与间隔）/日程/字符/周边；**界面与其他**）。**「来信提醒」自成一行**（`taMailNotice` 四选 seg＋`noticePreviewHTML` 预览，与「模式」页签、写信页齿轮同一份 settings；周边行体里也摆了「催我上架」四选 `taBoxNotice`——2026-11-20 用户口径「还没有显示一个消息提醒模式的集合切换功能」；模式页签改了切回行为页要跟现值对齐，paint() 里的 paintSegs 管这个）。红包行（`stRpPct/stRpDaily`，daily 0＝不限）与装扮行（`taDecoPct/taDecoMin/taDecoMax`）的参数直接摆在行体里，与红包面板「设置」背面、装扮权限面板同一份账；日程/字符两行只摆数据摘要（隔 2~6 小时·40% 播聊天／今天还能抽 N 枚），判定与常量不挪。perm_center 量具的行数断言现钉 25 行。三枚预设「只要聊天／聊天 + 信／恢复出厂」只切开关、不动概率参数。数据层照旧：`XZ.PERMS` / `permOn` / `permSet` 是唯一清单，判定点没挪；控件 id 沿用旧回复设置（量具照钩），聊天「引用概率」是 `stQuote`（quoteProb）、信箱「回信引用来信」是 `stMailQuote`（quoteLetterPct）——旧版两个框共用 `stQuote` 是 bug，别合回去。关掉任何一项都不影响你发消息和 TA 正常回话。**「模式」页签＝模式中心（2026-11-19 晚）：凡「可以换个形式／节奏」的设置全部收进来，注册表在 app.js 的 `modePages()`（现在五件：催我上架 `settings.urgeMode`／来信提醒 `settings.letterMode`／TA 拆周边的节奏 `settings.boxGap`／表情包怎么发 `localStorage.xuzika-stk-send`（`XZ.stkSendMode/Set`，本机偏好不进 data）／问答隔多久答 `XZ.askPref/askPrefMode`（ask.js 的本机 `xz.ask.pref`，这里只开 mode 一档，区间数值仍在出题卷调））——每件一枚 tag、各自一页：问题句标题（右上 ‹ › 与「2 / 5」照问卷翻页）＋纵向选项卡（粗题＋白话说明，选中＝中性底＋1px `--ice` 霜边）＋预览。判定点与页面齿轮都不挪（`#bxUrgeMode` / `#ltNoticeMode` / 抽周边行「来的节奏」/ 表情包面板 chip 三档全留着），多处读写同一份设置，不各存一份；写信／抽周边两行的行体里各留一句指路，行摘要仍带「提醒页内/聊天」。**预览**＝`XZ.noticePreviewHTML(key, mode)`（两枚提醒四选）＋ app.js 里 `gapPreviewHTML`（门铃句照 `taBell` 口径）／`stkPreviewHTML`（插入档画附件条 mock、直发档画我侧气泡 mock、自动档一句话）／`askPreviewHTML`（只报现值不编画面）——CSS 在 muse-views.css 末尾 v32（`.pv-*`）与 v33（`.pc-tabs/.mc-*`）两段。选哪档当场摊一小张「实际长这样」；mock 按钮 `pointer-events:none` 点不动（它是照片不是开关）；改预览文案必须同步改真渲染那句（box.js `taBell`/`boxUrgeTick`、core.js `mailDeliver`、view-box/view-letter 的 paintUrge），**别让预览撒谎**。催上架切到「关」顺带把待亮的页内提示作废（`urgeAt=0`，各入口同一口径）。**「回话的样子」第二行是「点名字让 TA 接着说」（2026-11-19，`settings.csTriggerName` / `csNormal`，不带 perm id——所以三枚预设要单独补它，见 `openTaPanel` 里那段注释）：唯一入口＝点聊天页顶部那枚昵称（`#cxName` → `XZ.cxContinue`），开关关掉＝名字回归纯显示。⚠ `.cx-hero` 是 `pointer-events:none`，`.cx-name.cs-on` 必须显式写 `pointer-events:auto`，否则手型与 title 都挂着、真手指按下去却穿到下面的消息上（`el.click()` 绕得过 pointer-events，量具必须用 `elementFromPoint` ＋ `Input.dispatchMouseEvent`，见 `tools/_smoke_continue_say.cjs` 第 0 节）** |
| 联系人 | 换一位（**换人、改资料、设称呼都在抽屉里；头图上那一枚头像点开是「联系人主页」看这一位**）。称呼＝他／她／不设置（TA），新建与编辑同一副面板（`XZ.openContactEditor`） |
| 创建群聊（2026-11-21） | **入口＝联系人面板那枚「＋新的」**：现在先摊一枚选择行（`XZ.openChatAdd`，两枚大钮「添加联系人 / 创建群聊」——言字卡会话列表同一道口；程序直调 `XZ.openContactEditor(null)` 的旧路不受影响，三支量具都是程序直调）。群编辑器 `XZ.openGroupEditor(cid)`（新建/编辑同一副 sheet，半屏便笺形制）：群名称 ＋ 成员选择器（列出**单聊联系人**一行一枚 `.member-pick`，点行勾选；**至少勾一位**、无重名守卫——成员按 cid 存，不按名字）＋ 删群行。详见「群聊」一节 |
| 日程字卡库 | 联系人主页「日程」那三句（在哪里／在做什么／想对你说）的取卡池（2026-11-18 用户报「其他功能里缺少日程字卡库」补的入口，`XZ.openDlLib`；**跟两本书硬隔开，TA 回话抽不到**；自添三类字卡只走这一枚——联系人主页日程面板里那枚「给日常字卡添几句」同日按用户圈图删掉，**别加回去**。⚠ 界面文案一律写「日程」不写「日常」，用户原话「写错了，是日程不是日常」。抽屉次序 2026-11-20 调整为排在状态字卡库之前。**2026-11-20 晚起抽屉不再单列**：与状态字卡库并成一行「日程与状态字卡库」（`data-k="cardlib"` → `XZ.openCardLib`），页内顶部「用途」tag 在日程／状态间就地切换；两册存档与抽取各归各的（`data.dlLib` / `data.misc.status`，零迁移）。**2026-11-20 用户再报缺 tag 分类，面板照 mochi 寻踪字卡库重排成三层**：分类（在哪里／在做什么／想对你说）→ 来源（系统预设／我的添加）→ 归属（公用／专属）。系统预设＝`XZ.DL_DEF`，只读、固定公用，顶部一枚总闸、每句一枚开关（`data.dlPreset`，跟状态库的 `statusPreset` 同形；关掉的不参与抽取，原句留着）；自添卡按「书 × 三类 × 分组」收在 `data.dlLib`（load 白名单，组可新建/改名/删，空组下直接添会自动建「常用」），老档 `data.dlCustom` 在 load 里整批搬进专属「常用」组后摘桶。`XZ.dlGen` 三类各抽一条＝系统预设（受总闸/逐句开关管）＋公用＋专属合并去重；公用对每位联系人都抽得到。**2026-11-20 晚三改（两册字卡库同一种机制，一起优化）**：自添卡 chips 点文字就地改一句（`XZ.dlSetAt`，不另挂小按钮，手机端点开即改）；分类页签带可用张数（`XZ.dlPoolOf`＝预设受开关管＋公用＋专属）；系统预设「本类全关/全开」（`XZ.dlPresetKindSet`）；分类/来源/归属/分组记本机 `localStorage['xuzika-dllib-view']`（不进 data、不随整包导出）；某一类三路都空时面板顶上明说「现在抽不出日程」，`XZ.dlRefresh` 空池不换、钟往后排，「换一条」只给话不生成空日程（`XZ.dlMissing`）。量具 `tools/_smoke_dl_lib.cjs`（44 项，含两条反向对照与迁移）。CSS 在 muse-views.css 末尾 v47／v57） |
| 状态字卡库 | 联系人主页上「此刻」状态的取卡池（**跟两本书硬隔开，TA 回话抽不到**；抽屉里 2026-11-20 晚起与日程字卡库并成一行「日程与状态字卡库」，从页内「用途」tag 切进来）。**2026-11-20 用户报缺 tag 分类，面板照 mochi 重排**：来源（系统预设／我的添加）→ 归属（公用／专属）两排 seg。系统预设＝`SEED_MISC`，只读、固定公用，每句一枚开关、页内另有一枚「使用系统预设字卡」总闸；我的添加按公用/专属两本书收（`data.misc.status` 的组带 `scope`），组内仍用分组 chips，可建组/改名/删组/增删改卡；抽取走 `XZ.miscPool`（预设没关掉的＋这一位抽得到的我的组，按原文去重）。**2026-11-20 晚三改（与日程库同批）**：来源/归属页签带可用张数（预设按总闸与逐句开关算）；当前预设组「本组全关/全开」（`XZ.miscPresetGroupSet`）；来源/归属/分组记本机 `localStorage['xuzika-stglib-view']`（不进 data）；池子空时面板顶上明说「现在抽不出状态」，`XZ.rollStatus` 空池保留旧状态、不清空，「换一个」只给话。量具 `tools/_smoke_status_groups.cjs`（50 项，含只读反向对照与老档拆档）。CSS 在 muse-views.css 末尾 v48／v57 |
| ~~回复设置（旧三页签面板）~~ | 2026-11-19 已并入「TA 的行为」（2026-11-20 起那一枚改名叫「回复设置」）：旧的三页签面板（聊天／信箱／每日留言）退役，全部内容搬进上面那行的手风琴行里，条目没少（已读不回／多字卡拼句／拍一拍／TA 发什么＋图文并发／引用／撤回补发／表情收纳／主动开口／写信＋夹图＋摊信＋回信／回每日留言／长按删除）。**别再把三页签重建回来**；信箱侧对照言字卡《信箱设置》一行不缺，别再加。⚠ **2026-11-28 按用户口径删掉「话没说出口」**（原 `strayOn/strayProb` 与「回不回那一轮」里那一行）：删后只有已读不回这一种「看见了先不回」，别再往表里加回。 |
| 设置（原「这台设备」，2026-11-28 改名） | **底栏最右那枚齿轮钮**（`.dw-tool[data-k="device"]` → `XZ.drawerGo('settings')`，**真路由 `#/settings`**，视图 `XZ.ViewSettings` 定义在 app.js 里；`XZ.openDevicePanel()` 留壳＝`XZ.go('settings')`）。侧边栏式的全部功能目录，三组二十四行：功能六行／这一位五行（外观、回复设置`ta`、展柜、周边、抽字符）／这台设备十三行（音效设置／通话设置／MiniMax 语音／**消息提醒**／**夜间免打扰**／**天气**／**屏幕适配**／开屏图片／**语言**／查看存储／版本更新／导出数据／导入数据）。行尾带真实小信息（字卡库「N 张」／信箱「有新信」）。行类名 `.dv-row`＝`.drawer-item` 加一枚行尾 `›`，点了各开原来那个整页面板／整页路由；行与侧边栏同一副行语言，三组各是一张 `.pcard`。2026-11-20 晚按用户圈图从「回复设置」改过来，抽屉里原来的「这台设备」分组同日撤掉（不重复摆两处）；音效设置也搬进这一页。**屏幕适配 2026-11-20 夜也并进来**（用户口径「把侧边栏的屏幕适配也放到底部的设置里」）：抽屉里原来那一格「设置」同日撤掉，抽屉回两格（其他功能 / 这一位），`XZ.openScreenFit` 本体一字未动。**语言 2026-11-21 进这一册**（见下方「语言（繁體显示层）」条）：`data-k="lang"` → `XZ.openLangPanel()`（js/lang.js），真值 `settings.lang`。**安装到桌面那一行 2026-11-22 按用户口径撤了**（见下一条）。⚠ 2026-11-28 之前这张目录是**半屏 sheet**，那是旧口径；v152 做成整页 sheet，**v153 又升成路由**（半屏/弹层都装不下且会丢返回）。现在它是路由页，行点开的是整页面板（关掉落回设置）或别的路由（返回也落回设置）。量具 `tools/_probe_device_panel.cjs` |
| 消息提醒 | 设备级：后台保活 / 前台弹窗 / 后台通知三枚开关（2026-11-18 从回复设置搬来）。**2026-11-20 起它不在「这台设备」组里**，改成抽屉底栏那枚铃铛图标钮（`.dw-tool[data-k="notify"]`，点了关抽屉、开 `XZ.openNotifySettings` 整页） |
| ~~安装到桌面~~ | **2026-11-22 按用户口径撤掉**（原话「把侧边栏的设置里的添加到主屏幕的按钮删掉」）：`XZ.openDevicePanel()` 里那一行 `.dv-row[data-k="install"]` 删了，站点照旧能装——浏览器菜单 →「添加到主屏幕」本来就是正路。**保留的只有一手**：`beforeinstallprompt` 的 `preventDefault()`（app.js），拦住 Chrome/Edge 自发的安装横幅——「不自动弹、不打断聊天」的口径跟入口在不在没关系，别把这层拦掉、也别让它自动弹回来。随入口一起退场的：`XZ.canInstall / isStandalone / installApp`、`installPaint / installTap`、`DI.install` 图标。量具 `tools/_smoke_mobile_touch_install.cjs` 的 B 节改成反向对照（册子里没有这一行＋拦截还在），A 节触摸热区不动 |
| 聊天美化 | 气泡底色/字色、圆角、背景照片（可一次传好几张、相册里点一张就换）与压暗（带活预览）；另附整站外观、雪、这一位，外加**顶栏上下位置＋隐藏顶栏**（2026-11-20，本机校准——「去调一调」去聊天页现场调，隐藏后顶部留 ⌄ 浮标请回来，详见 §3「顶栏本机校准」那条）＋**顶栏底栏材质三档**（毛玻璃／黑色半透／实底，`settings.chrome` / `XZ.chromeMat`，详见 §3「顶栏底栏的材质与比例」）。**第五页签「自己调」（2026-11-20，用户口径「我要用户可以自由调整」）**：上传 .css／手写 CSS／传字体 woff2·woff·ttf·otf／五组格子微调（内距·字号·行高·阴影·描边）；引擎在 `js/custom-look.js`（`XZ.CustomLook`），作用域只染 `html.xz-uc .cx`＋预览 `.lk-pv`（整站档才不包 .cx），`@import` 剥掉、格子值白名单、字体字节进 IDB `customfont:user`；详见「自己调（用户自定义样式）」段。量具 `tools/_smoke_custom_look.cjs`（18 项） |
| 装扮权限 | **2026-11-28 起是抽屉「外观」的第四枚页签**（用户圈「外观 / 装扮权限」两行问「可以合并吗」）：两页管的是同四样东西（头像／昵称／气泡／背景），差别只在「谁定」——外观定这个样子本身、装扮定「TA 能不能自己动、能动到哪几样」。⭐ **抽屉里不再有独立的 `data-k="deco"` 行**（`k:'deco'` 老分叉留着给别处叫，照旧开得出原页）；群聊那道守卫从「抽屉不摆 deco 行」挪到 `openAppearance` 里按 `XZ.isGroup()` 收页签。⚠ **这一行留在「这一位」组里是承重的**：「精简入口」（`permOn('lean')`）只收「其他功能」，`_smoke_perm_center` 断言精简后 `dw-grp` 只剩一格——别把它并进「其他功能」，并了精简模式就是空抽屉。面板本体（`XZ.openDecoPanel` / `XZ.sheet(…,{full:true})` 整页壳、总闸 出厂 **关**·40%·120~360 分、四项装饰池、逐项「允许 TA 自己换」、「现在让 TA 换一样」）一字未动：头像/昵称换上后**镜像进 `contacts[i].avatar/name`**（老渲染零迁移；聊天页旧气泡跟随走红线 #10 的 avaKey/名字签名）；**手改这两样＝脱离池子**（`setContact` 里 at 清空，值真变了才断）。**签名池 2026-11-20 按用户口径删除**（用户圈图「我没叫设计这个功能啊，删掉」），`DECO_ITEMS` 里别再出现 `sign`。气泡只从 `XZ.LOOK` 色板挑**索引**（顺序锁死，别引入新色相）；背景挂在 `.cx` 那一层（`.deco-cx`），只染聊天这一页。池子里真图走 idb: 钥匙；钟 `XZ.decoTick`（asTick 同骨架），换上落一行 `from:'system'`；判定只在 core 的 `XZ.decoChange`（没授权/池子＜2 的项跳过）。**批量添加（2026-11-20）**：图片池（头像/我的头像/背景）file 输入 `multiple`、逐张压缩串行落库；文本池（昵称/我的昵称）是 textarea 一行一个，空行/重名/超长跳过；详见「装扮权限的批量添加」段。量具 `tools/_smoke_deco.cjs`（C5b 走新入口：抽屉只剩「外观」+ 反向对照 deco 行已收）、`tools/_smoke_deco_batch.cjs`、`tools/_smoke_drawer_tidy.cjs`（15 项） |
| 全屏模式 | 就地开关（不跳页）：`html.xz-fs` 让壳铺满窗口，Fullscreen API 顺手藏浏览器栏；状态存 `localStorage.xz-fullscreen`。入口＝抽屉底栏那枚方框图标钮（`.dw-tool[data-k="fullscreen"]`，2026-11-20 从顶上胶囊搬来） |
| 夜间模式 | 就地开关：切 `data-theme=night`，状态存 `settings.theme`。**别再让人钻进「聊天美化 → 外观」才找得到**（2026-11-18 用户提的）。入口＝抽屉底栏最左那枚月牙图标钮（`.dw-tool[data-k="night"]`，2026-11-20 从顶上胶囊搬来）＋ `XZ.toggleNight()`；开没开看钮有没有「亮起来」（`.fs-state` 那两个字现在只给读屏看） |
| 夜间免打扰 | 夜里 23:00–07:00（固定窗）只拦 **TA 主动**的事（主动开口／主动来信／日程推送／抽字符／拆盲盒／催上架／换装落行／来电），你发消息他照回、你寄的信回信照到；被让过去的不在早上补。判据只认 core.js 的 `XZ.nightOn()`（= `data.night.on` **且**在窗口里），档位三档存 `data.night.mode`（ask/auto/off，load 白名单）。**入口 2026-11-21 搬进抽屉底栏图标排** `.dw-foot .dw-tool[data-k="dnd"]`（六枚之一，排在静音后面）：**点一下＝就地开关**（`XZ.toggleNightDnd`＝`nightSetNow` 翻一面，不收抽屉；白天开着＝压住今晚生效，关掉记夜键今晚不再弹问），**长按 500ms／桌面右键＝`XZ.openNightPanel()` 整页面板**（「现在开启」开关＋三档 seg＋状态行；ask 档每晚 23:00 弹一问 `nightAskModal`，问到凌晨 1 点）。旧「其他功能首行」那行已撤，**别加回去**；图标＝**一枚开口月牙**（2026-11-21 三次改口：月牙＋斜杠 → 月牙＋四角菱星 → 连星也不要了。用户先嫌「模糊不清晰、跟旁边的矢量图不一样」，改实心星后又说「比之前还丑，线条很突兀」，所以星整个撤掉；整枚走 `<g transform="translate(12 12.1) scale(.88) translate(-12 -12.1)">` 缩到跟旁边几枚同大（外径 14.5px），笔画跟着细一点。⚠ 别再往里加星／加点／加斜杠，判据图 `_shots/_dnd_pick.png`）。与静音不是一回事：静音管「响不响」，这档管「来不来扰」，两道同时在场各拦各的。
⚠ **2026-11-28 v0.3.128（用户报「昨晚 11 点开的免打扰，过了早上 7 点联系人还是无法主动发送消息」）——手动开的档**永不过期**是真 bug，判据本身没病**：探针实测（`_scratch/probe_dnd_morning.cjs`／`probe_dnd_interval.cjs`）`nightOn()` 白天照旧 false、真实 30 秒钟照开口；病在 `nightTick` 出窗只解 `by==='auto'` 的，手动开的 `on` 挂到天荒地老——按钮整天亮着「开着」、面板开关一直勾着（＝用户看到的「还在拦」），而且**之后每晚都静默拦**，面板写的「手动开一晚」名不副实。修法：`data.night` 加 **`exp`**（＝开的那一晚的 `nightNightKey()` 夜键），`nightSetNow(true)` 记、出窗／隔天第一拍 `nightTick` 收（`on/by/exp` 一起清），`nightOn` 多一层防守（`by==='manual' && exp 对不上今晚夜键 → false`，兜 boot 里 asTick 跑在 nightTick 前面那条缝）；**老档没有 exp＝照过期算，第一拍就收**（别给老档补 exp，不然用户这条报障修不掉）。auto 档不记 exp、出窗自动解，行为没动。状态句手动开分两截：窗里「开着 · 早上 7 点自动解除」／白天「今晚生效 · 早上 7 点结束」。想每晚都拦走「到点自动开」。量具 `tools/_smoke_night_dnd.cjs` 加 **D2 节**（生命周期四条＋auto 反向对照），C2／B／G 断言跟着 exp 改，59 项全绿；发版 0.3.128／`?v=`＝112745，dist 与 android-app/www 已同步 |
| 静音模式 | 就地总闸（2026-11-20，当晚二改）：**入口已搬到抽屉底栏图标排** `.dw-foot .dw-tool[data-k="mute"]`（夜间／全屏／静音／免打扰／提醒／设备六枚之一），`XZ.toggleMute()`，不跳页不收抽屉。旧「其他功能首行」已撤；原先怕第五枚挤掉名字，是因为那时名字还在底栏——名字现已搬到顶栏，宽裕。真值只有 `data.settings.muted`（随 settings 整格存档）；API 在 `XZ.sound.muted/setMuted/toggleMuted/guardAudio`，切换广播 `xz:mute`；`play/ringStart` 早退、各档自己的 `on` 不改，`XZ.haptic` 一起收声。聊天/字卡语音的裸 `new Audio` 必须过 `guardAudio`（静音只让声、不 pause，用户音量档留住）。keepalive 那枚近无声音频不归它管。CSS muse-views.css v66＋v68，量具 `tools/_smoke_mute.cjs`（28 项）／截图 `_shots/_mute_{off,on}.png` 与 `_shots/_drawer_mute_{bottom,muted,night}.png` |
| 字卡库 | `#/cards` |
| 信箱 | `#/letter` |
| 占卜 | `#/divine`（v138 起：顶栏下 `.dv-setup` 一张卡＝牌副／谁来抽／抽几张三行胶囊＋问句书写格，**无任何预设问题**；抽牌走洗牌→12 张暗牌自挑，结果只给纯文字牌意、正逆两栏标抽到那面。牌意图鉴／历史记录是顶栏两枚整页面板） |
| ~~一起听~~ | **2026-11-26 退场**：功能整体删除，内核与页面挪进 `_retired/js/`；路由、抽屉入口、权限行、统计页签、聊天邀请卡、贴底面板与CSS 全部撤掉。老存档 `data.player` / `settings.player` 与 `plfile:` / `pllyr:` 字节仍兼容保留，历史邀请消息降级成系统行；将来要接回见 §4a |
| 经期记录 | `#/period`（2026-11-20）：**「我的」身体账，全局一本、不按联系人分**；侧边栏「其他功能」一行（`data-k="period"` → `XZ.go('period')`），只记和推算经期日期，不做症状/情绪/体重（用户「不用那么复杂、文案别照抄 mochi」）。内核 `js/period.js`（`XZ.Period`：add/update/remove/setSettings、avgCycle＝**最近 4 段**相邻开始日间隔加权平均（越近权重越大，早期数据不拖预测）、avgPeriod、nextStart＝末次+周期、predict(n) 带 lo/hi、**rangeOf 按历史周期平均绝对偏差算 ±1~4 天**（规律窄、波动宽；不足两段回落 ±2，别用 clampInt——会把 0 当越界吃成默认值）、`stale()`＝进行中却超平均天数 3 天＝忘了填结束、dayState、status——period 态也带 endSp/next）；整页 `js/view-period.js`（`XZ.ViewPeriod`）：顶部状态大卡（经期里也报预计结束日＋下次区间，三格第三格＝下次预计）＋**过期提示条 `.pd-nudge`**（stale 时点开补结束日；stale 记录不给「就在今天结束」，免拉出几十天假经期）＋月历（周一起头，经期灰实底/预测灰描边/今天描边环，落在实底上再补一圈内环）＋记录列表（正常进行中一键「就在今天结束」）；未来空白日只读防误记。记一次/基准面板走 `XZ.sheet` + 常驻底栏。`data.period={cycles:[{id,start,end,note}],cycleLen:28,periodLen:5}` **在 load 白名单里**（漏登记＝刷新即丢）。⚠ 配色：**纯灰阶，不上冰蓝也不上粉红**（用户否过蓝色）。⚠ 冷启动 `#/period` 会回聊天页（boot 抹 hash），量具/截图要站内切 hash。量具 `tools/_smoke_period.cjs`（49 项）／截图 `tools/_shot_period.cjs`；CSS 在 muse-views.css 末尾 **v63** |
| 聊天统计 | **整页 sheet**（2026-11-20，言字卡 stats 同源）：侧边栏「其他功能」一行（`data-k="stats"` → `XZ.openChatStats()`）。范围 chips（全部＋每位联系人，记本机 `localStorage['xuzika-stats-view']`，不进 data）＋顶上三格（消息条数／聊天天数／连续天数）＋六枚页签：**概览**（陪伴句＋我/TA/系统/平均每天/最早/最近互动＋九行类型条：文字/表情包图片/语音/问答/红包/礼物周边/占卜日程/引用/撤回）、**时段**（24 钟头柱＋近 7 天柱，峰值那列加深一档）、**字卡**（TA 的/我的 两个榜，撤过的卡按 `XZ.liveTextOf` 活正文数）、**通话**（总通话/已接通/累计时长＋明细句「接通 X、忙线 Y、未接 Z、已取消 W、异常结束 D」）、**时光线**（月度趋势折线＋第一次对话/通话/来信/寄信＋「相伴第 N 天 · 已跨过 N 句」）。账全部读档现算（消息只认 `m.t`，`stAgg/stClassify/stStreak` 在 app.js），没有新存档桶；灰负责结构、冰蓝只标状态（muse-views.css v70 段） |
| 通话记录 | **整页 sheet**（2026-11-20，言字卡 calllog 同源）：侧边栏「其他功能」一行（`data-k="calllog"` → `XZ.openCallLog()`）。chips 全部/语音/视频带数量（记本机 `localStorage['xuzika-calllog-view']`）；一通一张卡：头＝头像＋名字＋语音/视频通话＋时间＋结局＋时长（点开收拢，最新一通默认摊开），体＝这一通 TA 说过的话；先列 30 通，「继续看更早的」＋30。结局名字只收 `XZ.CALL_OUT`（answer/busy/miss/cancel/drop；2026-11-21 并行线又补了 reject 来电拒绝）；没接通那几档字加深一档（`.bad`，灰阶不上红）。**账在 `data.calls`（core.js，load 白名单）**：开拨那一刻 `XZ.callOpen` 落一条（`{id,cid,mode,outcome,startAt,connAt,endAt,durationMs,lines}`），结束 `XZ.callEnd` 回填结局与时长、TA 的话随说随记进 `lines`（上限 200 条/通、全桶 400 条）；页面死了的没收尾账在 boot 里 `XZ.callSettleAll` 收成 drop/cancel。⚠ 通话本体在聊天页顶栏那枚话筒（view-chuanxun.js 的 startCall，2026-11-21 并行线又在它上面接了来电/拒绝/恢复）。量具 `tools/_smoke_chat_stats_calls.cjs`（49 项） |
| 抽字符 | `#/glyph`（QQ 幸运字符口径：图案＋英文词＋寓意、我和 TA 一起集邮，见 §4b）。**入口＝抽屉顶栏放大镜左边那枚字牌钮**（`.dw-topbar > .dw-glyph`，2026-11-20 晚按用户口径从联系人主页搬来）：点它**跳独立整页 `#/glyph`**，跟「搜索聊天记录」同一套范围——在谁的聊天页打开就是谁那本册子（账按 `cid` 存，`XZ.glyphRoot(cid)`；页标题写「抽字符 · 名字」）。**联系人主页顶栏不再有抽字符钮**（那一排 2026-11-20 夜整块撤掉：抽周边也搬去抽屉顶栏了），别加回去。整页本体走 `XZ.glyphPane` |
| 周边（原抽盲盒） | `#/box`（2026-11-21 按用户口径重排成**四渠道**：「按 逛周边店 抽赏 线上购买 定制 4种情况分开；设计就是一个普通吃谷人会做的；联系人是用户喜欢的角色，同样，用户是联系人喜欢的角色」——七枚页签＝四条入手的路（店＝确定性／抽赏＝一番赏赌／线上＝付钱在先等快递／定制＝给要求付制作费等工期）＋三本账（我抽 TA／TA 抽我／杂物）；我收 TA 的谷子、TA 收我的谷子双向成立，小票账 `XZ.buyBook` 一本（by＋src 记谁哪条路），TA 的三条购买路走 `shopTick`＋`buyTick`（全部 `permOn('shop')`，夜里不动），详见 §4c）。**入口＝抽屉顶栏那枚「周边」钮**（`.dw-topbar [data-act="box"]`）——点了收抽屉、**跳独立整页 `#/box`**，不嵌面板、不挂 document 监听。⚠ 联系人主页顶栏那枚「抽周边」已删除（整排连壳摘掉，`#pfBarActs` 不留空壳），别加回去：两条入口指向同一页＝多设计一个 |
| 展柜 | `#/cabinet`（那口摆周边的柜子，数据在 `js/cabinet.js`：柜型铺子／摆件／缩放）。⚠ **2026-11-28（用户圈图「展柜不该显示字卡，只能放周边」）——「纸条」整段退场**：原来 TA 每拍从字卡库 `XZ.pick('main')` 抽一句压在层板前沿（`.cab-slip`，截图里「一起吗／下楼／好乖，别忍着那点小声音。」），看着就是一排字卡。现已撤掉：页头「纸条」钮、层板小卡、整页纸条册子（`openNote`/`openNotes`）、`cabTick` 的压纸条分叉、`cabNote*` API、三种柜型的 `.cab-slip` 微调与 `.cab-note-*` 全清；老档残留的 `data.cabinet.notes` 不读不写不清、只为不动存档结构留着。**别为了「兼容」把纸条渲染挂回来**——展柜只认 `items`（周边）。量具 `tools/_probe_cabinet_no_cards.cjs`（9 项：老档带字卡句子也不渲染、页头无纸条钮、cabTick 不再写纸条、周边照常摆），回归 `_probe_cabinet_img`／`_smoke_box`／`_probe_drawer_bg`／`_smoke_drawer_tidy` 全绿。**入口＝抽屉顶栏第一枚**（`.dw-topbar [data-act="cabinet"]`，2026-11-20 夜按用户圈图把周边页右上角那枚「柜子」提到抽屉级）：点了收抽屉跳整页，页名写「展柜」；周边页顶栏不再有柜子钮（第二处入口不留）。柜子里有没看过的东西时这枚钮亮一枚 5px 冰蓝点（`.is-new`，原先挂在页内那枚柜子钮上）。**TA 自己买的周边也摆这儿**（见 §4c） |
| 虚拟精神体 | `#/spirit?cid=c0`（2026-11-20）：把这一位想象成一只**虚拟猫精神体**（TA 意识的延伸，不是独立宠物）。**抽屉不摆入口**：聊天页**长按顶栏头像**进（2026-11-20 晚改；短按照旧进联系人主页），跳独立整页——联系人主页顶栏那排玩卡钮同日已整块撤掉。⚠ **跟联系人主页「此刻」状态卡无关、重新设计**：神态（开心/委屈/紧张…）/显现（半透↔凝实＋信号格）/七类语境（显现·联动·领地·互动·情绪·离合·双向）的小动作与传话**全部现场随机**，走 `XZ.Spirit`（`XZ.pick` 同口径：均匀＋recent 不连重），刷新就重掷，不落盘。设定（名字/毛色/瞳色/花纹）按联系人存 `data.spirit`（**load 白名单已登记**），毛色瞳色是用户给形象定的色、属用户内容（同头像，不走全站去色相）；SVG `XZ.Spirit.catSVG` 按心情改眼型/耳位/尾形/实体化，颜色取用户设定。七枚语境钮各抽一条走 `XZ.Spirit.line`，「再显现一次」重掷整场。⚠ **文案口径（2026-11-21 用户连划两条：「真的是精神体，精神体是动物塑，不要拟人」＋「我本来就是自己从这个虚拟精神体里观察联系人的状态，而不需要你多嘴，显得很刻意」）**：精神体是**观察载体**，不是替用户发言的角色。判据写死在 `js/spirit.js` MANIFEST 上方那段注释里——① 只写猫会做的动作（闻/舔/蹭/踩/蹲/趴/钻/哈气/甩尾/竖毛/抖耳/收爪/扑空/呼噜）与精神体会有的状态（透过去/半透/凝实/散开掉毛/温度/重量/气味/光点）；② 不写猫的意图心理台词（「像在」「假装」「故意」「摆出一副」「替 TA」「没好意思说出口」）；③ 不替用户下结论（旧句「那是 TA 没说出口的想念」「TA 害羞时它抬爪捂脸」「读它的神态比看 TA 的脸还准」全删）；④ 人的反应只写生理与动作，不抒情。连带改名：九档神态从人类情绪词（开心/想念/害羞/委屈/想你了）换成**身体说法**（呼噜/半阖/张望/偏头/炸毛/塌耳/哈气/揣手/立尾），三行小标题「读 心」→「靠 近」，页脚那句「它是 TA 意识的延伸……我逗你的猫，是因为那是你」**整段撤掉**（`.sp-foot` 规则一并退场，CSS 原位留了说明）。**双向猫塑（2026-11-20 晚补）**：页面同框画**两只猫**——TA 的猫（左，大 `.82`）＋我的猫（右下，`.58`，比值 **0.71**；2026-11-20 用户报「体型差距过大」，从 0.55 抬上来，`XZ.Spirit.pairSVG`）。我的猫设定（名字/毛色/瞳色/花纹）按联系人存 `data.spirit[cid].me`（`cfgMe/setCfgMe/nameMe`；`setCfg` 会保住 me 不冲掉），读心区第三行「双向」=`XZ.Spirit.mutual()` 两猫互动（文案带 `{a}/{b}` 占位、抽完替换成两位猫名），我的猫自处小动作 `meScene().act` 随机；设定面板顶部两枚页签切「TA 的猫 / 我的猫」两张同骨架表单。画法：`XZ.Spirit.catG` 单猫部件共用（圆萌大头＋尖耳＋圆瞳高光眼＋卷尾＋光点，实底色无渐变，情绪越满越凝实），不是圆胖卡通贴纸（2026-11-20 用户圈过「这猫怎么可能长这样」）。⚠ **耳朵必须长在头上（2026-11-20 用户报「精神体猫猫的耳朵飞了」）**：老耳形的两个底角正好落在头的圆周上、旋转轴也挂在耳根，压后／耷拉一旋转就把整只耳甩到圆外，只剩一个点挨着头（放大看是一道白缝）。现在**底角（104,104）（184,86）深深扎进头圆、旋转轴挪到头心（145,98）**，压后再往头心缩一点（.9）＝耳朵压下去；头是后画的，永远盖住耳根。**2026-11-24 十二改（用户截图：「虚拟精神体 半塌耳朵设计太丑」）**：塌耳／揣手不再走「绕头心转 22°＋缩 0.82」——那只长耳一转，长边几乎贴着头的切线，头把耳根连同半只耳朵吃掉，只剩耳尖挑出一根细刺（放大看是两片刀）。这两档改走模块级 `FOLD_EAR`（js/spirit.js 顶部）：**折耳形，两笔**——耳根留一小截立着（`d`，底角照旧扎在头圆里）＋耳尖折下来挂在外侧（`flap`，本来就该露在头轮廓外）；**不画粉内耳**（折过去看到的是耳背，粉要画在耳根上就成一块浮在头顶的粉斑）。立耳／偏头／压后（0°/8°/18°）仍走原转动。不变量（量具 §1b 守着，2026-11-24 同步改）：九档心情下**每组耳壳第一笔**的底两角变换后仍在头椭圆里——折尖那笔不算（它不是耳根）。**页头文案写全名「虚拟精神体」**（用户口径「这个页面应该写虚拟精神体而不是写精神体」），设定面板抬头「虚 拟 精 神 体 · 设 定」。**顶栏「‹」回的是聊天页**（2026-11-21 用户报「点了没回到聊天页」）：旧写法 `#/profile?cid=` 是联系人页猫钮时代的口径，那枚钮 2026-11-20 夜撤掉后这一页**只剩聊天页长按头像一个入口**，退到联系人页＝退错一层；现在 `data-go="home"`、aria-label「返回聊天」，点击走 `XZ.back('home')`（回上一页＝聊天页，还是原来那段对话；contactId 没动，不用带 cid 重开）。量具 `tools/_smoke_spirit.cjs`（44 项）、`tools/_smoke_spirit_back.cjs`（6 项，旧写法当场红三条） |
| 抽字卡 | ~~`#/xinxun`~~ **2026-11-19 整页退场**：抽字卡只住在**聊天页的 #cdPanel 就地抽屉**（底栏第二行头一枚「抽字卡」，点开抽屉、点一张当场发进聊天；本体＝`view-profile` 的 `paneCards`）。抽屉**不摆进功能页抽屉**，页面上也没有第二个入口。整页代码在 `_retired/js/view-xinxun-page.js` |
| 导出数据 | 整份存档导出 ＋ **按联系人只导那一位的聊天**（TXT 给人读 / JSON 留原样字段，`XZ.chatExportText`/`chatExportJSON`） |
| 导入数据 | 整份存档导入 |
| 查看存储 | 三节：各处占了多少（存档/字卡/聊天/信件/图片/语音）→ 能腾出来的（孤儿媒体，可一键清）→ 浏览器配额（见 §5b） |

> **搜索聊天记录（2026-11-20，用户圈抽屉右上角那处）**：入口＝菜单面右上角一枚放大镜
> （`.dw-topbar > .dw-search` → `XZ.openChatSearch`），整页 sheet。**范围在点放大镜那一刻定**：
> `XZ.contactId()`——在谁的聊天页打开就只搜哪一本（首行写「在与「名字」的聊天里搜 · 共 N 条」）。
> 搜的是看得见的正文（说的话、图的附言、红包/礼物留言、问答选项、占卜牌名、系统回执）；
> 结果按倒序、命中字用 `<mark class="cs-hit">` 标出；系统回执行挂 `data-smid`
> （`.msg[data-mid]` 留给长按菜单，别混），定位靠 `XZ.cxFocusMsg(mid)`。
> 搜索可能落在 120 条渲染窗口之外：`view-chuanxun` 的 `listFrom` 先往前扩到它跟前（留 30 条）、
> 摘掉 follow 再居中滚，并挂 `.msg-hit` 亮 2.6s；跨页时走 `XZ.pendingCxFocus` 由 mount 接。
> 结果里的原文与名字带 `data-ta-skip`（换称呼一个字不许动）。CSS 在 muse-views.css 末尾 **v53** 段。
>
> **按日期翻聊天（2026-11-20 用户补：「缺少按日期日历跳转聊天记录」）**：搜索面板右端那枚月历钮
> （`#csCal`）把结果区换成**聊天记录自己的月历**（`paintCal`，周一打头的 7 列格）——
> 与联系人页那枚「翻日期」不是同一件事（那边翻主页的面板，别合流）。
> 有消息的日子是可点的纸格、没记录的置灰；`‹ ›` 只在有记录的月份之间翻；点一天＝那天第一条的
> `XZ.cxFocusMsg`。一打字自动回搜索结果（两副视图不叠着）。CSS 在末尾 **v54** 段。
>
> **搜索面板的五件（2026-11-20 用户点 1–5）**：①点结果跳到聊天后浮一条命中小条
> （`.cx-findbar`／`#cxFindBar`：关键词＋「第 N / M 条」＋‹ ›＋×）；`XZ.cxFocusMsg(mid, nav)`
> 的 `nav={ids,i,q}` 就是命中清单，月历/普通定位不传 nav＝收条；连跳会先摘掉上一条的 `.msg-hit`。
> ②筛选两行 chip（谁：全部/我/TA/系统；类：只列这一本真有的种类），`paint()` 先筛后搜。
> ③结果按 `csDayKey` 分天、`.cs-dh` 点一下折叠（`collapsed[day]`）。
> ④最近搜过的词存本机 `localStorage['xuzika-cs-recent']`（按 cid 各一本、最多 8 个，
> 关面板那一刻记），空态给胶囊、点了填回搜索框。⑤长按结果 500ms（桌面右键同款）→
> `.cs-menu`（复制／引用，z90 压在整页弹层之上）；引用走 `XZ.cxQuote(mid)`（`setQuote` 同一口），
> 复制只给有正文的（`csCopyable`）。CSS 末尾 **v55** 段。
>
> **搜索的三种加深（2026-11-20 用户点 1–3）**：①有关键词时月历只点亮有命中的日子
> （每格角上一枚小计数「n」），点一天跳那天第一条命中；「看全部日子 / 只看命中」在
> 日历 tip 里切，`calAll` 一打字就复位。②搜索词按空格拆、默认**全中**（`csTermsOf/csMatches`），
> 命中字逐个标（`csMark` 用词表建 alternation 正则）。③结果先列 120 条，下面一枚
> `.cs-more`「继续看更早的命中 · 还有 N 条」，点了再补 120；换词/换筛子把 limit 复位。
> CSS 末尾 **v56** 段。
>
> **图片结果的缩略图（2026-11-20 用户点第 4 件）**：`kind:'image'` 的结果行左边挂一枚
> 46px 缩略图（`.cs-thumb`；表情图 `object-fit:contain`、相册图 `cover`），
> 钥匙口径与聊天页同一条（`m.media` 裸 key → `XZ.media.url`；`m.inline` 直接当 src），
> 取不到只留线稿占位；多图角上叠「N」。行式 `.cs-row.has-thumb`（横排），
> 长按／复制／引用照旧挂在这一行上。CSS 末尾 **v57** 段。
>
> **命中条「回搜索」＋最近词可删（2026-11-20 用户点第 5 件）**：命中条最左一枚放大镜
> （`data-find="search"`）→ `XZ.openChatSearch(XZ.contactId(), findNav.q)`（带词重开面板、
> 条自己收走）；最近词胶囊右端一枚 ×（`data-delword` → `csRecentDel`，只删
> `localStorage['xuzika-cs-recent']` 里这一条，不碰聊天）。CSS 末尾 **v58** 段。
>
> **抽字符钮（2026-11-20 晚，用户口径）**：放大镜**左边**并排一枚字牌钮
> （`.dw-topbar > .dw-glyph`，与 `.dw-search` 共用 `.dw-ic` 壳），点了收抽屉跳 `#/glyph`。
> 范围跟放大镜同一套：整页读 `XZ.contactId()`，账按 `cid` 存（`XZ.glyphRoot(cid)`），
> 在谁的聊天页打开就是谁那本；标题写「抽字符 · 名字」，抽屉里换人时随 `xz:data` 一起换。
> **联系人主页顶栏那排玩卡钮已整块撤掉**（2026-11-20 晚先删抽字符、虚拟精神体改走聊天页
> 长按头像；当夜最后那枚抽周边也搬去抽屉顶栏改叫「周边」，`#pfBarActs` 连壳一起摘掉，
> 联系人页顶栏只剩左 × / 右日历）。
>
> **顶栏三枚图标重画（2026-11-21，用户口径「侧边栏顶部的按钮的矢量图，除了搜索聊天记录的
> 矢量图，其他三个都需要重新设计」）**：展柜／周边／抽字符三枚全部换新，搜索那枚不动。
> 三版候选 4x 渲过比过（`_scratch/xz_topbar_icons.cjs` → `topbar_before/candidates.png`，
> 落位后 `xz_topbar_final.cjs` → `topbar_after_day/night.png`），那几张是判据：
> · **展柜 `DI.cab`（app.js）＝一口带搁板的柜子**：圆角柜身＋一道搁板，上一格一枚四角菱星、
>   下一格一枚圆件。旧版「三根全宽横线＋浮着的小方小圆」22px 下读作「列表/筛选」，完全不像柜子。
>   （上一轮「整口立柜」被否是「跟旁边字牌钮竖长方框分不开」——现在柜里摆了东西、牌面是
>   字母，内容与宽高比都不同，实渲并排分得开。）
> · **周边 `XZ.icon.box`（core.js）＝方盒＋盒面一个大问号**：盲盒＝拆开前不知道是什么，
>   问号就是语义。旧版等距盖 22px 下像顶帽子、角上那粒隐藏款小星缩成脏点。与问答那枚
>   问号不撞：那枚是**圆底**、这枚是**方盒**。
> · **抽字符 `XZ.icon.glyph`（core.js）＝竖字牌＋牌面一个大写 A**：抽字符本来就是
>   「图案＋英文词＋寓意」，一枚字母牌最贴切；旧版「点／宀／子」的假字笔画 22px 下
>   粘连成一团墨。与占卜那枚「牌＋四角星」同一副牌形但牌面不同（星 vs 字母）。
> ⚠ 三枚都是 24 格 / 1.5 细线 / 圆头圆角的站内同一套画法；改前先 4x 渲并排图
>   （仿 `_scratch/xz_topbar_icons.cjs`），别在 24 格坐标系里凭手感写 path
>   ——本轮三枚旧版的毛病全是这么来的。

**抽屉里打开的功能面板一律整页**（2026-11-18 用户报「没全屏、都莫名其妙显示半屏、风格跟整站不统一」）：
回复设置（已并入「TA 的行为」）/ 消息提醒 / 音效设置 / 状态字卡库 / 查看存储 / 导出 / 导入
全部 `XZ.sheet(..., { full: true })` 走 `.sheet-full` 整页壳（不透明 `--bg`、页眉与各页同一副骨架），
跟聊天美化、读信页同一套——**别再改回「从底部弹上来按内容撑高」的半截抽屉**。
保留半截形态的只有**上下文编辑器**（改资料 `XZ.openContactEditor`、问答出题卷、字卡库/联系人主页里的行内编辑）：
它们是「盖在手头的那张便笺」，不是功能页。量具 `_scratch/fullpage_check.cjs`（逐面板量 .sheet-full 与铺满视口）。

### 群聊（2026-11-21，言字卡 chats.js 同款伪联系人模型）

用户口径：「现在只能单独添加联系人，没有设计可以拉群的模式……在切换联系人那里可以拉群聊」。
参考言字卡 `js/chats.js`（群＝contacts 里 `kind:'group'` 的一条伪联系人）与 mochi（`group-chat-msgs` 同源）。

- **数据模型（core.js）**：群＝`data.contacts` 里一条 `kind:'group'` 的记录，同一本 `data.chats[id]` 账、同一个
  `activeChat` 位——**不需要新顶层桶、不动 load 白名单**（contacts/chats 都在册）。`normContact` 落形
  `kind`（只认 `'group'`，缺省 `'single'`）与 `members:[{id,name}]`（漏了＝刷新即丢）；**成员按 cid 存**
  （本站联系人 id 稳定，不用言字卡的按名字键，免掉重名守卫），`name` 是快照——那位被删了，群里的
  历史署名仍念得出（言字卡「群里仍会署这名」同口径）。读写只走 `XZ.isGroup / membersOf / liveMembers /
  memberName / memberFaceHTML / pickSpeaker`（core.js contacts 块后面），页面不许自己翻 `c.kind / c.members`。
- **建群入口**：抽屉联系人面板「＋新的」→ 选择行 `XZ.openChatAdd()` → 「创建群聊」→ `XZ.openGroupEditor(null)`
  （群名称 ＋ 成员勾选 `.member-pick`，至少一位；编辑态预勾）。编辑入口：抽屉群行那枚「改」、聊天页点群头像
  （`openProfile` 有群守卫改道）、`openContactEditor` 收到群 cid 也改道群编辑器。拉人/踢人**当场落系统行**
  「你把「XX」拉进了群聊 / 「XX」离开了群聊」（编辑器按前后差集现拼）。删群走 `XZ.delContact`（聊天一起没，
  成员单聊不受影响）；成员被删时**不从群里摘**（快照条目留在编辑器「已不在联系人里」一节，可显式摘）。
- **署名**：`XZ.push(from, text, extra, cid)` 里 `from==='ta'` 且目标账是群且 `extra.sender` 没给＝
  **就地抽一位成员写进 `m.sender`**——这一处兜住所有现存的 TA 侧推手（rpAutoTry/giftRespond/tsAttach/
  mediaReply/问答/占卜…），不用每处改。回话链要「一轮同一位」的由调用方显式传 `extra.sender`，自动署名让路。
  渲染（view-chuanxun listItems）：群聊里 `m.sender` 的气泡换发言人自己的头像（`XZ.memberFaceHTML`，
  人没了＝默认人形）＋ 气泡上方一行 `.msg-sender` 署名（`XZ.memberName`：活名优先、快照兜底）；单聊一字不变。
  `msgKey` 带 `m.sender`；paintList 的 ctx 签名拼成员名字＋头像 key（改名/换头像/删人旧气泡跟着换）。
- **回话引擎**：`reply()` 群聊一轮＝共享骰子照旧掷（已读不回命中＝一行系统小字＋保底 streak 原样；
  言字卡「宁可不说」的口径没搬——本站保底账要认这一行）；回的话**均匀抽一位主答**，整轮气泡都署他、
  主字卡池按他那一本收窄（`planReply(cap, cid)` → `pick(arg, cid)` → `pool(arg, cid)` → `groupUsableFor(g, cid)`
  的 cid 链，缺省＝`contactId()` 向后兼容——言字卡 BUGS #577 同口径）；主答说完掷 **`GROUP_EXTRA_PCT`（25）**，
  中了另抽一位补一句（隔 300~650ms，不另发通知）。群里**不掷**「拍一拍代替回话」那枚（说不出主语）。
  拍一拍成员：点群消息里某成员头像 → 拍一拍面板照开（`pokeSender` 记下发言人）→ 动作落 `m.pokeWho`，
  行名/引用/导出都按那位拼（`pokeSay` 加了第四参 whoName），回话由**被拍的那位**来（`reply({sender})`，
  言字卡 BUGS #184 同口径）。横幅 body 前缀「成员名：」。引用块署成员名（`m.quote.sender`，setQuote 记下）。
- **群头像**：`XZ.faceHTML(cid)` 群支＝成员头像 2×2 拼格（`.group-ava.g1~g4`，≤4 格，没头像/人删了的格落
  默认人形；一位成员＝单格铺满）——抽屉行/hero/正在输入/统计 chips 全自动吃到。
- **闸门清单（v1，全部「不摆死键」）**：`asTick` 循环 `kind==='group'` 直接 continue＝**群不占主动开口的钟**——
  但成员到点会掷落点进群（2026-11-28 #216 已接，见下一条）；`mailTick/decoTick/takeoutAutoTick` 仍整支跳过群
  （信件/换装/外卖是「一位人」的事，言字卡 mailbox 同口径群里没有「他」给谁落笔）；抽屉「这一位」组**装扮权限**行群聊收起；
  齿轮「这台设备」目录里**回复设置/通话设置**两行群聊收起（音效/屏幕/存储等设备行照常）；**精神体长按**群头像不接手势；
  `openProfile` 群改道群编辑器；信箱页联系人 chips
  过滤群（`singles()`，`scopeNow` 脏值同回落）；字卡库「改专属」群聊里**真绑到群**（2026-11-28 起，见下一条；绑给「这个群」的
  专属组永远没人抽得到）；`chatMsgLine` 群聊 ta 行署发言人。**照常工作**：导出（按联系人含群）、统计 chips、
  聊天搜索、表情包/抽字卡/图片/语音/红包/礼物/问答（TA 侧自动署名）、通知、免打扰/静音。
- CSS 在 muse-views.css 末尾 **v79**（`.group-ava` 拼格 g1~g4／`.msg-sender`／`.member-pick` 勾选＝冰蓝霜环＋圆点／
  `.add-choices`）；2026-11-26 又加 **v108**（群头像／按成员设置）、**v109**（@ 点名）、**v110**（群通话选人）。
  量具 `tools/_smoke_group.cjs`。
- **2026-11-26 四项补齐**：① 群头像上传——编辑器 `#grAva/#grFile/#grPick`，存进群联系人原有的
  `avatar` 键（不用新桶），`XZ.faceHTML` 群支先看 `safeSrc(c.avatar)`，没有才回 2×2 拼格（量具那条反向对照照旧）；
  ② 按成员设置——`normMembers` 认 `nick/voice/bh`（`bh` 只是册内记号，不参与判定），编辑器每行的「设」按钮开小 sheet，
  `XZ.memberName` 认群内称呼、`XZ.memberVoice` 给朗读用，导出/刷新都活；
  ③ @ 点名——`send()` 按活成员＋群内称呼认 `@名字`，`extra.mentions` 存稳定 id，
  `bodyOf` 先转义再靠 `markedText()` 包 `.msg-mention`，首位点名的那位走 `reply({sender})` 先答；
  ④ 群通话——菜单仍是语音/视频两枚（量具按枚数下钩），选中后另摊选人 sheet；
  `XZ.callOpen(cid,mode,member)` 第三参把「这一通跟谁说」记进 `rec.member`（cid 仍是群 id，账照旧归群），
  会话的名字/脸/音色/参数按 member 取，小卡与通话记录也署他；主动来电仍排除群。
- **2026-11-28 补齐两件**：① 成员主动消息路由进群（言字卡 #216 口径，见下一条）；② 专属字卡组可绑群
  （`groupUsableFor` 的 chat 语境，见再下一条）。仍没做的：多联系人向的**信箱**——
  言字卡 mailbox 明确不做群信（`_mbSingles`：「群聊不写信」），信箱保持按人各一本，别硬造。
- **成员主动消息落群（2026-11-28，言字卡 #216 同口径）**：**群没有自己的钟**——`data.asAt` 不给群摊格，
  `asTick` 循环仍 `continue`；群里每一句主动消息都由某位成员自己的钟落进来。到点先掷说不说（`pct`），
  中了再掷**落点**：`XZ.asCfg` 新 `grpPct`（出厂 18，clamp 0~100）均分给他所在的每个群
  （`XZ.asGroupSeats(cid)`＝他如今还在 `liveMembers` 里的群；群越多每群分得越少），没掷中落回自己单聊。
  **落点定了不再回落**（言字卡「本来要说给你、结果说给了群」那条老病，反过来也一样）。投递与署名：
  `XZ.asSpeak(cid, plan, to)`／`XZ.asSpeakMedia(cid, med, to)` 第三参＝落点会话；落群**显式 `extra.sender`＝开口成员**
  （push 的自动署名让路，不让群里随机抽一位冒名），横幅 title=群名、body 前缀「成员名：」（回话链群聊同款）。
  取池按开口这位算（#497）：`planReply(1, who, to)`——第三参 chat 见下一条。回复设置「主动开口」行体加
  **「落进群聊的概率」**（`#stAsGrp`，`AS_RANGE` 钉 `grpPct` 0~100），行摘要带「群 N%」。
  顺手钉死三处取池语境：`XZ.cardReplyLater` 延迟期用户可能切走，`planReply(1, cid, cid)`；
  `view-chuanxun` 的 `planReply`/`extraSpeaker`/`medOnly` 显式传 `cid`；`replyPoolEmpty` 带 `cid`
  （绑群的专属也算数，不该报「字卡库空着」）。量具 `tools/_smoke_group_proactive.cjs`。
- **专属字卡组可绑群（2026-11-28）**：数据模型**零迁移**——`scope:'own'` ＋ `contactId`＝群 id 而已，
  群本来就是 `contacts` 里一条。读侧 `XZ.groupUsableFor(g, cid, chat)` 加第三参＝**这句话落在哪本会话**：
  `g.contactId` 是群 → `g.contactId === chat && srcOf(chat).own`（群里谁开口都抽得到，言字卡 utils.js
  chatCardOwners 的群那一半）；绑给成员的照旧 `g.contactId === who`（#577 收窄不放开）。
  `pool/pick/planReply/pickCatAt/bubbleMedia/mediaReply` 全链透传 chat，缺省 `contactId()`
  （回话链是活会话，等价；只有主动落群这条必须显式传）。写侧沿用 `XZ.contactId()`——群聊里它就是群 id。
  UI：`view-cards` 的 `openGroupSet` 把「群聊不绑专属」那句实话换成真行（「只给这个群用／
  专属：只给「群名」这个群——群里谁开口都抽得到」）；`paintGroup` 的归属标签改念 `contactName(g.contactId)`
  （列表混着各位的专属，标签跟着活会话走会念错人）；`libGroups` 群会话自动包含绑群的组（按会话 id 比，旧代码本就如此）。
  删群转公用沿用 `delContact` 通用规则（绑给他的专属转公用——群也是 contacts 一条，零新代码）。
  **两册字卡库（状态/日程）群会话守卫**：归属就地钉回公用（gid 键的 own 书/组永远没人抽得到＝死账）、
  专属 chip 不摆＋一句 hint 显（「群聊没有专属书：此刻状态/日程按人各一本」）——`miscNewGroup/dlNewGroup`
  的 gid 死账从此建不出来。读侧没动（miscPool/dlPoolOf 仍按人；群没有主页「此刻」与日程）。

### 语言（繁體显示层，2026-11-21）

用户口径：「系统里还缺少更换页面语言的设计。有的人可能习惯繁体字，还有英文之类的」——
拍板的是两条：**只做繁體**（英文留槽位）、**整页都转**（输入框除外）。

- **定性：繁体＝字形转换，不是翻译**。英文要抽全站几千条字符串键（js 里 8000+ 行带中文），
  且 TA 的回话来自用户自己存的中文卡片——界面上英文内容仍是中文，半吊子。`settings.lang`
  取值留 `'en'` 槽位，面板里先不摆死按钮。
- **入口**：这台设备 → `语言`（`.dv-row[data-k="lang"]`）→ `XZ.openLangPanel()`
  （js/lang.js，整页壳，两枚 seg chip）；真值 `settings.lang`（`'s'` 缺键＝简体 / `'t'`），
  settings 整格存档**不用进 load 白名单**，随整包导出导入走。
- **整页都转**：`MutationObserver` 盯 `document.body`（childList + characterData +
  placeholder/title/aria-label），新落进来的文本节点与属性过 `XZ.lang.conv`；
  跳过 `input,textarea,select,script,style,iframe,svg,math,[contenteditable],[data-no-conv]` 的**文字**。
  ⚠ 属性那一路**不能**照文字那一路跳：placeholder 恰恰长在 input 自己身上，
  按 SKIP 跳会把搜索框提示漏掉（2026-11-21 量具实抓）；属性只认 `[data-no-conv]`。
  输入框的 value 我们从不写，不需要防。
- **存档一字不动**：转换只在显示层，导出/导入/搜索的数据永远是简体原文
  （转换过的字一旦写回存档就永久焊死）。量具两处对反向：DOM 是繁體、`XZ.chat()` 与
  localStorage 仍是简体。
- **切档＝存档 + `XZ.flush()` + `location.reload()`**：繁→简不可逆（繁體「乾」回不到
  干/乾/幹），就地重转只会留半转换的字。⚠ `XZ.save()` 是 120ms 尾随防抖，
  紧跟着 reload 会在落盘前把文档换掉——**必须先 `XZ.flush()`** 再刷新。
  ⚠ init 必须挂在 **app.js boot 里 `XZ.load()` 之后**（`XZ.lang.boot`）：lang.js 比 app.js 先加载，
  脚本一执行就 init 时 `XZ.data` 还不存在，`settings.lang` 读不到——量具实抓：切了繁體、
  刷新后 `on()` 仍是 false。别把 init 接回脚本末尾的自动执行。
- **表**在 `js/lang-table.js`（生成文件，**别手改**；出处 `_scratch/gen_lang_table.cjs`
  ＋ `_scratch/opencc/` 两份 OpenCC 原始词表，Apache-2.0）。三层口径：
  1. **词组消歧**（~10k 条）：只收**码点等长**的条目——单字 s2t 一对一、词组等长 ⇒
     转换前后**字数不变**，搜索高亮 `<mark>` 的下标、划选范围才对得齐。不等长的整条丢。
  2. **单字表**（~3.9k）：OpenCC STCharacters 首个候选；
  3. **保护词/归一**：谷子/吃谷 等站里词原样不转；`麪→麵、裏→裡、爲→為、衆→眾、
     僞→偽、峯→峰、牀→床、竈→灶、祕→秘、喫→吃` 十枚古字形统一换成通用形；`手账→手帳`。
  ⚠ **身份映射不能一律丢**（2026-11-21 首轮踩过）：STPhrases 里「原样不转」的条目
  （皇后→皇后、公里→公里、占卜→占卜）正是「这里不许按单字表转」的消歧信号；
  只丢「单字表本来就不动它」的那 9k 条，保留「单字表会翻错」的那几百条。
  改转换结果＝改生成脚本的 KEEP/过滤口径后重出，别在 js/lang-table.js 上手改。
- **搜索归一化**：繁體模式下 `csTermsOf` 把查询词过反查表（繁→简，`XZ.lang.norm`），
  再匹配简体原文——繁体用户打「回覆」要能搜到存档里的「回复」。`csMark` 在简体原文上标，
  等长保证下标对得齐。
- **复制跟显示走**：划选复制到手的是繁體，长按菜单「复制」也必须过 `XZ.lang.conv`
  （app.js 搜索面板那支、view-chuanxun 消息菜单那支、周边「复制一句」那支）；
  **引用（setQuote）走原文**——那条要落进存档，一个字形都不许换。
- **通知**：后台系统通知不是 DOM，notify.js 拼串时显式过 `XZ.lang.conv`；
  前台横幅是 DOM，观察器自己盖到。
- **字体（量过的）**：无衬线栈 80 枚繁體样本字**全落 Noto Sans SC、零回退**；
  衬线栈落 SimSun（站里既有的字体债，不是这次引入的，字形齐全不出豆腐块）。
  `document.documentElement.lang` 跟着切 `zh-Hant` / `zh-CN`（浏览器挑字形靠它）。
- 量具 `tools/_smoke_lang.cjs`（31 项：出厂简体／设备册入口／整页面板／切繁后抽屉+设备册+
  placeholder 全转／正文转繁而 data 原样／动态插入也被观察器接住／繁体词搜得到简体原文／
  复制口径／切回简体反向对照／老档缺键不炸／无异常）；
  截图 `_shots/_lang_{dev,panel,home_t,drawer_t,panel_t}.png`（`_scratch/xz_lang_shot.cjs`）；
  字体 `_scratch/xz_lang_font.cjs`。设备册行数断言（`_probe_device_panel.cjs`）同步行数
  （2026-11-22 撤「安装到桌面」后是**十行**）。

### 面板骨架（muse-views.css v80，2026-11-21 设备册一族卡化）

用户口径：「所有功能打开页面 UI 感觉还是没有设计感。显得很多东西很杂乱，很多东西都堆在一起」。
判据＝巡检截图 `_shots/panels/`（脚本 `_scratch/xz_panels_shot.cjs`，每张截图前先摘掉 boot
延迟挂的公告卡，别让它盖在面板上）。病根三条：**面板只有「底→字」两层、行间全宽发丝线＝表格感**
（v57 在抽屉诊断过的病，那轮只治了抽屉，面板没治）；**线没纪律**（虚线实线混用、每行一根）；
**hint 与行副标同灰同号**扫不出层级。口径对齐抽屉 v57→v72 与 v64 的结论：

- **节＝一张卡**：`.pcard`（`--card` ＋ `--edge-hair` 发丝边 ＋ 圆角 16 ＋ `--shadow-1`），
  行住进卡里；**卡内行与行不画线**（`.pcard .row{border-bottom:0}`——⚠ 只在卡里关，
  全局 `.row` 的 border 别动，别的页面还靠它）；**节与节之间纯留白 18px，不画线**。
- **卡头＝盖章式节题** `.pcard-hd`（无衬线 11.5/600/字距 .05em——绕开衬线 Heavy 的字体债），
  右侧摘要沿用 `.sec-hd span` 的等宽小字口径；旧的 `.sec-hd` 页内裸题在这族面板里**别再加回来**。
- **控件四种规格**：toggle 44×25 ／ 数字格 40 高 ／ chip 32 ／ seg 32；行高跟着齐。
  滑杆 `input[type=range]{accent-color:var(--text-3)}`——浏览器默认蓝不合全站灰阶（音效音量、
  屏幕适配两条滑杆都是）。
- **卡尾注** `.pcard .hint`（10px／--text-4）：页头 hint ≤1 句、卡尾注 ≤1 句——整页 hint 数
  不超过三段，长解释挪进卡头右侧等宽摘要或行尾 small。
- **这族页面**（全按此骨架改过）：音效设置／通话设置（六卡＋谁的账＋维护）／屏幕适配（两卡）／
  语言／消息提醒（三卡）／查看存储（三卡，条数挪进卡头右侧）／导出数据（三卡）／导入数据（两卡）／
  夜间免打扰（两卡）／MiniMax（`.pcard.mx` 并卡，原 `.mx-grp/.mx-hd` 退役——输入行宽规则
  搬进 `.pcard.mx`，mx-act/mx-note 留用）。
- **统计页减法**（v70 的 .st-sec 语言不动）：空态短路——`A.total===0` 时三张 0 大卡与十条 0% bar
  都不渲染，只给一句「还没有聊天记录，去聊聊天吧」；概览那张塞了四样的卡拆成两张（说得多少／
  说是哪种消息）。别把空态加回去填满页面。
- 相关量具全绿：`_smoke_lang 31`／`_smoke_chat_stats_calls 49`／`_smoke_minimax 27`／
  `_smoke_notify_switches 91`／`_smoke_notify_click 13`／`_smoke_perm_center 40`／
  `_smoke_deskpop 24`／`_smoke_call 123`（第一轮曾有两条红＝并行会话改 call 文件的竞态，
  复跑全绿——量具红先复跑再怀疑自己）。
- **第二批**：回复设置（openTaPanel，26 行手风琴照四组并卡）**2026-11-26 v107 已做**——四组各一张
  `.pcard`、卡内不画线，`js/app.js:3950`＋`muse-views.css:9975`；旧「待做」作废，别再并一次。
  路由页页头对齐（字卡库/周边/占卜/信箱）**2026-11-27 v133 已做**（见文末）。~~周边七页签收胶囊~~ **周边页 2026-11-21 已入第二批**
  （用户口径「周边功能里面设计太丑」）：七枚页签收进一枚胶囊（卡底＋发丝边＋选中 tint 丸，横滚照旧）、
  四渠道 pane 全部 pcard 卡化（谷子店／店里买到的／网上那家店／在途的包裹／网上买到的／定制表单／
  在途的单子／定制得到的，有货才出卡）、货架货卡升级白纸商品卡（满幅图＋影＋价签下沉）、
  本期限定改横排精选位（bx-limrow，限定标走 999 圆签）。CSS 末尾 **v81**；
  量具 `_smoke_shop` 51 项全绿（限定格断言随 bx-limrow 改）。

### 问答卡＝卡匣（聊天里那张题卡，2026-11-21 第六版，CSS 末尾 **v89**）

用户口径：「现在聊天里发送问答的卡片 UI 和 mochi 太像了，不行，要设计序字卡自己的 UI」。

**第五版为什么不行**：那是一张圆角白卡 ＋ 宋体「出题」＋ A/B/C/D ＋ 墨勾 ＋ ※ 脚注——
**通用问卷卡**的形制，换到任何 App 里都成立，反而把这个站最独有的东西丢了
（顺带踩了宋体 Heavy 那笔债：「出题」四个字 14px/600 在本机糊成一团）。

**这一版只抓一件事：答案不是「打了个勾」，是「TA 当场抽出来的一张卡」。**
文字题本来就是 TA 从字卡库抽句子，选择题也是 TA 从你写的几张里抽一张——卡面就照字卡库那叠纸做：

| 位置 | 形制 | 钩子 |
|---|---|---|
| 题面 | `--paper-2` 压一档（抽出来的卡才是纯白 `--paper`）＋ 左侧 3px 装订线 | `.msg-bubble.askc::before` |
| 卷头 | 一枚「问」细描边小印（跟 `.wax` 同一套：只描线、里面放字）＋ 题型等宽小字 ＋ 右端状态 | `.askc-tag` / `.askc-type` / `.askc-st` |
| 选项 | 一行一条，**没有字母、没有勾、没有行线**，只有等宽卡号 1..8 | `.askc-opts .askc-opt .askc-no` |
| 答案 | 纯白小卡：错开 20px、微斜 −0.7°、盖一枚「答」小印 | `.askc-draw` / `.askc-seal` |
| 等 TA | 一张**空卡位**（发丝边的空框 ＋ 三点） | `.askc-slot` / `.askc-dots` |

- ⚠ **不补零**（写 1..8 不写 01）：排序题量具按「1/2/3」认名次（`_smoke_ask_seq`）。
- ⚠ `.askc-tick` 节点留着（量具数它：「排序行不出勾」＝0、「单选卡的勾还在」＝1），
  但 `display:none`——答案在下面那张卡上，选项行再加记号就是两份话。别给它画回墨勾。
- ⚠ **题型必须是真文本节点**（`.askc-type`），不能走 CSS `::before`：繁体档的观察器只盖 DOM，
  盖不到 CSS content，会留下「單選 · 」这种半转换的字（2026-11-21 实测）。
- ⚠ 装订线颜色**不能照抄字卡库的 `--tint`**：那边铺在纯白纸上；这里题面纸自己就是 #fbfbfb，
  `--tint` 只差 7%，6x 渲出来等于没有（`_shots/askcard/probe_edge.png`）。走
  `color-mix(in srgb, var(--text) 14%, transparent)`，昼夜两档都压得住、不带色相。
- ⚠ 抽出来那张卡的 `margin-top` 分两种：**上面压着一列选项**才 −6px（吃的是行距），
  紧接在题目下面的（文字题、排序题）必须 +9px，否则压掉题面的字。
- **排序题的答案就是那一叠卡换的顺序**：答完不在题面下再摊一遍，那几条直接摆进抽出来的卡里
  （摆两遍＝同一份字写两遍，卡高出一百多像素）；落款只报总数「TA 排的序 · 4 张都摆好了」。
- 全灰阶：冰蓝在这张卡上一次都不出现（这张卡没有「状态色」这回事）。
- 稿与图：三版候选在 `_scratch/askcard_variants.html`（甲 抽一张卡／乙 墨圈／丙 卡匣，
  `xz_ask_card_variants.cjs` 出图；乙丙未被采用）；落位／夜间／繁体三张对照是
  `_shots/askcard/ctx_{day,night,lang_t}.png`（`xz_ask_card_context.cjs`）。
  量具：`_smoke_ask_seq` 31、`_smoke_ask_extras` 32、`_smoke_ask_clear` 40、`_smoke_ask_batchimg` 12。

### WebView 触摸/后台三修（2026-11-22，红米 K80 安装 APK 实测，同一批修三件）

用户三报：①「长按联系人头像后打开页面无反应，但是功能都卡住了什么都无法点击」；
②「点击发送按钮后会自动关闭手机键盘」；③「app 挂在后台，电话悬浮小框会卡住不计时」。
用户点名机型＝红米 K80（安卓 WebView 壳），且明说**其他设备型号也有**——所以修法一律走
平台无关的通用模式，不写任何 UA/机型分叉。发版号 `?v=`/`VER`＝**111325**。

- **①「长按中拆 DOM」是这一批的病根，同一类病有两处**（2026-11-22 钉死成一条铁律：
  **手指还按着的时候，不许动触摸目标所在的 DOM**——hash 换页、closeDrawer 都算动）：
  - **聊天页长按头像进精神体**（view-chuanxun `.cx-hero` 的 `TOP_PRESS_MS` 那段）：
    旧写法在 500ms 钟到时就 `location.hash='#/spirit?...'`，路由当场
    `stage.innerHTML=''`——触摸流还挂在聊天页那一帧的节点上，WebView 的
    click 管线断在死节点上：精神体页开着，整页点什么都没反应。
    现在钟到只记旗（`armAvaNav()`），**松手（window 捕获层 pointerup）再跳**，
    跳页排 `setTimeout(0)` 让跟手那一下 click 先被 capture 层吞掉；
    `pointercancel`（系统手势抢走）＝不进、不吞下一次点击。桌面鼠标同款（松手进页）。
    （⚠ 2026-11-24 起 0ms 改成 120ms，且这一跳硬切——见下面「二修」。）
  - **抽屉底栏免打扰钮长按**（app.js `.dw-tool[data-k="dnd"]`）：旧写法 500ms 钟到
    当场 `closeDrawer()`——这枚钮自己就在被拆的抽屉里，同一种病。现在同款
    「满了记旗、松手（window 捕获层）再 `closeDrawer()+openNightPanel()`」；
    另把 contextmenu 分了鼠/触两路：触屏长按冒的原生菜单一律 `preventDefault`
    但**不再当场开面板**（等松手那条路），桌面右键（`pointerType==='mouse'` 记下的
    `lpMouse`）照旧就地开。`_smoke_night_dnd` 的长按节改成「按住 650ms 反向对照
    （不进面板）→ 派 pointerup → 断言进面板」。
  - **顶栏 `.cx-hero` 补了 contextmenu 拦截**（barEl 同款、非输入区一律挡）：
    红米 K80 这类 WebView 长按会顺势进文本选择态——之后整页点什么都不响应，
    这是「卡住」的另一半。`openTopAdj`（FAB 长按）没动：它只**追加**覆盖层，
    不拆触摸目标，不在病根清单里。
  - 判据：`_smoke_spirit` 87 项全绿（CDP 真鼠标按下→松开→`#/spirit?cid=c0`）、
    `_smoke_night_dnd` 53 项全绿（含两条新的松手对照）。
  - ⚠ **2026-11-24 二修（用户复报「长按桌面顶部联系人头像后卡顿死机」）**：
    上一版「等松手再跳」＋`contextmenu` 挡一层**不够**——Android WebView 的长按
    **选择态**（选区手柄＋放大镜）在 contextmenu 之前就起来了，等它起来再挡已经晚了，
    整页会卡在选区模式。三处一起改（view-chuanxun 的 `#cxAva`／`armAvaNav`＋app.js 的 route）：
    · **`#cxAva` 的 `touchstart` 非被动 `preventDefault`**：系统判定长按之前唯一能
      掐掉手势的位置。代价两样都补了——合成 click 没了（短按改在顶栏 `pointerup` 里
      自己开 `XZ.openProfile()`；鼠标/键盘照旧走 avaEl 的 click，`avaTapAt` 700ms 闸
      防个别 WebView 补发 click 开两次）、从这一枚起手不能滚屏（60px 的圆，可接受）。
      ⚠ 别把 `passive:false` 改掉，也别只留 contextmenu。
    · **松手后再等 120ms 才换页**（`setTimeout(...,120)`，不是 0）：Android 的触摸管线
      收尾比桌面晚，0ms 仍会赶在收尾帧前拆 DOM。
    · **这一跳跳过 View Transitions**：`XZ.skipVtOnce` 一次性旗子，route 读完即摘，
      硬切；长按收尾与整页快照挤在同一帧会卡 WebView 主线程。其它切页照旧走 VT。
    · CSS `.cx-ava{-webkit-user-drag:none;touch-action:none}`＋`.cx-ava img/svg` 的
      `-webkit-user-drag:none`（头像多是 `<img>`，压住 WebView 的拖图/取图手势）。
    · 原生兜底（android-app `MainActivity`）：`setOnLongClickListener` 只对
      `IMAGE_TYPE`／`SRC_IMAGE_ANCHOR_TYPE` 返回 true（吞掉取图菜单/拖图），
      输入框与正文返回 false（长按选字/光标一个字不动）。个别 WebView 在 JS 之前
      就判成图片长按时，这一层也拦得住；网页侧那道仍是主修法，原生只补图片这一类。
    · 量具 `_scratch/xz_avatar_touch_fix.cjs`（10 项，CDP 真触摸：短按进主页且这一跳
      仍走 VT／长按 700ms 进精神体且 `vt=0`／进页后返回键可点／无残留层与异常）。
- **② 发送键不收键盘**（view-chuanxun `#cxSend`）：病根＝触屏点钮时浏览器先把
  焦点从输入框挪到按钮，输入框一 blur 键盘就收。修法＝拦「抢焦点」这道默认动作，
  输入框全程不 blur（微信手感，键盘、光标、草稿都留着）：
  触屏 `touchstart/touchend` preventDefault（连带吞合成 click）→ **松手就发**，
  手指蹭出去 12px＝想滚屏、不发；鼠标 `mousedown` preventDefault（click 照发）；
  `click` 兜底留给没被上面盖住的设备，**350ms 去重**防个别 WebView 在已取消的
  触摸上补发合成 click 造成双发。`:active` 在 preventDefault 后不再生效，
  按压反馈 JS 手画（`.pressing`，CSS 末尾 **v97**，形变照抄 `.send:active` 别改数值）。
  ⚠ 量具没有连点发送的用法（两次发送间隔都 ≥250ms 或中间隔 until），350ms 去重不会吃合法双发。
- **③ 通话小框计时**（view-chuanxun 通话段）：病根＝小框 `.cm-time` 只在
  `minimize()` 那一刻写死一笔，之后没人再碰——挂过后台再回来（或干脆一直收着
  小框），上面永远是最初那一格。两笔：`paintTime()` 现在把小框那行一起带上
  （`miniTimeText()` 读的就是刚刷过的 `timerEl`，视频/语音前缀随档自动换）；
  `armTimeSync()` 挂 `visibilitychange`(document)＋`pageshow`(window)——
  回前台当场 `paintTime(Date.now()-t0)` 补一格（后台 setInterval 被节流到一分钟一拍、
  冻住的机型干脆不拍），`stopTimers()` 一并摘。时长账本来就是真值现算
  （`rec.connAt` / 挂断 `Date.now()-t0`），后台那阵不丢秒。
- 探针 `_scratch/xz_touchsend_minitime_probe.cjs`（11 项：触屏路径发送恰一条／
  去重不双发／焦点全程在输入框／小框计时在走／visibilitychange+pageshow 接线）。
- ⚠ 同场发现：`_smoke_mute` 有两条红＝底栏枚数断言还钉 6 枚、实际多了并行会话
  加的 `weather` 钮（7 枚）——不是本批的病，留给加 weather 钮的会话改口径。

### 键盘不盖底栏 ＋ 问答两行只算一行（2026-11-24，红米 K80 APK 第二报）

- **键盘遮挡**：聊天底栏不是 fixed，是 `.app → .stage → .view.cx` flex 链末尾的
  `flex:0 0 auto` 项；`.app` 的 `100dvh` 不认软键盘。APK 边到边（targetSdk 35）下
  `adjustResize` 常常只缩 `visualViewport`、不缩布局视口，底栏照旧锚在物理屏底被盖；
  11-22「点发送不收键盘」让键盘常驻，遮挡从偶发变常驻。
  **修法＝网页侧唯一出口 `--xzk-kb`**（themes.css 定义 0px）：新模块 `js/viewport.js`
  在**有输入焦点时**取 `innerHeight - visualViewport.height - visualViewport.offsetTop`
  （上限屏高 3/4），resize/scroll/focusin/focusout/orientationchange 都重量，写进根元素的
  变量与 `data-kb`；`muse.css` 三处 `.app` 高度（普通／宽屏／`xz-fs`）扣掉它，整条 flex
  链连底栏一起抬到键盘上沿。adjustResize 真生效时两高同缩、差为 0，不会重复扣；
  没有 visualViewport 的浏览器整段空转。⚠ **别再给底栏或各页另写 `env(safe-area-inset-bottom)`
  补偿**——那会和壳高度叠成两次让位。`XZ.viewport.keyboard()` 是量具钩。
  发版号 112234，sw SHELL／`tools/shell-manifest.json` scripts 都登记了 viewport.js。
- **问答「填了 2 个却说只有一个」**：不是 `OMIN=2` 规则错，是发送只认内存里的 `rows`。
  安卓输入法偶尔只把字落进 input、没派 `input` 事件（组合输入被打断），屏幕上两行有字、
  `parseOpts` 只数到一行。修法＝发送／加行／删行前 `syncFromDom()` 以稿纸 DOM 回读，
  并补 `compositionend`；行内回车同时认 `key === 'Enter'` 与 `keyCode === 13`
  （安卓有的输入法报 `key:'Unidentified'`），`isComposing`/`keyCode 229` 时是选候选字、
  不换行。03 栏常驻写明「至少 2 个」，报数改「已写 N 个 · 至少 2 个 / 最多 8 个」。
  判定 `OMIN=2` 与消息形状一字未动。
- 量具 `tools/_smoke_kb_and_ask.cjs`（18 项，自起 8803：两行回读发出、安卓回车换行、
  组合回车不拆稿纸、模拟 vv 缩 320 后变量/壳高/底栏上沿、xz:vp 广播与重画、出题面板不顶出屏、
  收起复原、无异常）；
  既有 `_smoke_ask_{clear,extras,seq,batchimg}`、`_smoke_apk_safearea`、`_smoke_fullscreen`、
  `xz_touchsend_minitime_probe` 全绿。

### 问答出题卷：打字时不许动聚焦那一格（2026-11-27）

用户报「问答的输入栏里输入文字无法插入文字，输入总是被强制显示在最末」——在已写的半句话
中间点一下再打字，字全跑到末尾去。

**病根不是「补光标」不够，是打字那一刻把聚焦 input 的盒子改了**（`_scratch/xz_ask_geo.cjs` 量的）：
稿纸每行行尾那枚删除 ×（`.ask-row-x`）与题目行那枚清空 ×（`#askQX`）平时 `hidden`，
**打第一下字它们露面**，flex 行里的 input 当场缩窄——稿纸行 **303→279**、题目行 **340→308**。
真机 WebView 的输入法把「聚焦元素尺寸突变」当成一次打断，而且是在事件回调**之后**才把光标
丢到 value 末尾，所以 2026-11-26 那版在 `input` 里同步 `setSelectionRange` 补不回来（那版只
治了「同步被挪」这一半，真机仍复现）。

三处一起改（`css/muse-views.css` **v136** ＋ `js/ask.js` 的 `keepCaret`/`setHidden`）：
- **两枚 × 的藏从 `display` 换成 `visibility`**：`.ask-x[hidden]{display:grid!important;visibility:hidden;
  pointer-events:none}`——位置留着、点不着、不进读屏，属性仍是 `hidden=true`（量具按 `.hidden` 认态）。
  ⚠ `!important` 是必须的：`muse.css:61` 那条全局 `[hidden]{display:none!important}` 就是「hidden 一定藏」。
  ⚠ **以后别给这排按钮加 `display:none` 一类的显隐**——那正是这次病的来源。
- **`keepCaret` 加「盒子变了」判据**：包住 paint 前后各量一次 `getBoundingClientRect()`，
  选区被挪 **或** 盒子被改，就在下一帧与 120ms 后各再补一次选区（只在值是同一串、焦点还在、
  手没挪走时补）。版面不再变是主修，补拍是保险。
- **`paintRows`/`paintX` 幂等**：`textContent`／`hidden` 值没变就不写（打字时一敲一个字少一次 DOM 变更）；
  03 标题右边那行报数 `.ask-blk-h em` 钉成一行（`nowrap`＋省略号），窄屏不再折行把整卷往下顶。

量具 `tools/_smoke_ask_caret.cjs`（10 项，自起 8805）：装一台「聚焦格盒子一变就在下一帧甩光标」
的模拟 WebView，量 A 打字全程宽高不变（303/279 那组数）、B 中间插字落在光标处（aXbc / heZllo /
组词 a西bcd）、C **反向对照**（把 v136 那条 CSS 顶回 `display:none`，宽度必须当场变窄）。
先量后改的探针留在 `_scratch/xz_ask_geo.cjs`（前后盒子数值）与 `_scratch/xz_ask_caret_webview2.cjs`。
发版 0.3.111／资源号 112721，`dist/` 与 `android-app/www` 已重出（APK 读 www，不是源码）。

### 安卓返回键与键盘重画（2026-11-26，APK 第三报）
- **返回键／侧滑把应用关掉**：Capacitor 7 核心不接管返回，`onBackPressed` 默认 finish；
  网页侧虽有层栈与 `XZ.back`，壳里没人去拨。原生补 `XzBackNav.java`（`XZBack` 桥）：
  网页报 `setCanBack`，有层调 `window.__xzBack()` 撤一层；到聊天桌面第一下只提醒，
  两秒内第二下 `moveTaskToBack`，**全程不 finish**。网页侧 `js/backnav.js` 按
  「层栈顶 → 出题面板 → 路由回上一页」判可撤层，MutationObserver 汇总，`XZ.topLayer`
  是 app.js 暴露的同一口；`window.__xzBackHome` 走 XZ.toast。⚠ 别让原生直接
  `webView.goBack()`——网页返回走 `XZ.back` 带上一页，裸历史会退错一层。
- **键盘收起后灰屏／面板只画半截**：Android WebView 改完 `--xzk-kb` 偶尔不重合成。
  `viewport.js` 在补偿真变化时把 body 透明度挪两帧再撤回（`kickRepaint`），并每次
  量完（含读数未变的 resize）派 `xz:vp`；出题面板靠 CSS
  `max-height:min(var(--cx-panel-h,48vh),calc(100dvh - var(--xzk-kb,0px) - 150px))`
  夹在可视区内。⚠ 仍是**只有 `--xzk-kb` 一个出口**，别再往底栏另加 safe-area 补偿。
- 发版号 112249（sw SHELL／shell-manifest 同步登记 `backnav.js`）。量具
  `tools/_smoke_apk_back.cjs`（23 项，自起 8804：原生桥/不 finish、无桥反对照、
  弹层/出题面板/内页逐层撤、根上提示）与 `_smoke_kb_and_ask`（18 项）全绿；
  `_smoke_backs`（17）/`_smoke_fullscreen`（28）/`_smoke_apk_safearea`（33）回归通过。

### 整页能滑进空白（2026-11-28，红米 K80 APK 第四报）
- 用户报「apk 屏幕莫名其妙能滑动到空白地方」，截图＝聊天内容挤在上半、顶栏推出屏外、
  输入栏下面一大片灰。**这是 11-24 那笔键盘补偿（`--xzk-kb`）留下的另一半**：补偿把 `.app`
  收短到键盘上沿（底栏遮挡修对了），但 `html/body{height:100%}` 仍按**布局视口**取高——
  APK 边到边下键盘只缩 `visualViewport`、不缩布局视口，于是根滚动层多出「键盘高」这一段
  可滑范围；手指在顶栏／输入栏这些壳内不滚的地方一滑，整页（顶栏、消息、底栏一起）被推上去，
  `.app` 底下的空白画布（body 背景）露出来。`#chatScroll` 自带 `overscroll-behavior:contain`
  不会把列表的手势链进根，入口就是壳内不滚的区域＋WebView 聚焦输入框时自作主张的程序性平移。
- **修法＝键盘开着（`data-kb` 挂着）时把根滚动层锁死**，本站所有滚动都在壳内
  （`.vbody`／各列表），根滚动层从没有正当滚动：
  ① `js/viewport.js` 两道闸：**touchmove**（`{passive:false}`，只在 kb>0 时挂上、kb=0 撤走）
     从目标往上找「真能滚」的祖先——overflow auto/scroll **且内容真超高**才算，hidden 的盒子
     与空列表不算，`input/textarea` 靠 `scrollWidth/Height` 判（computed overflow 不报内部滚）；
     一枚都没有＝这一把要推根滚动层 → `preventDefault`，浏览器根本不起滚；**document 的
     scroll**（根滚动层才发这一路，内层滚动不冒泡，capture 挂着也只是读根 scrollTop）把根
     scrollTop 归零——兜程序性平移；键盘刚弹起、data-kb 还没挂上那一下由 `measure()` 里的
     `pullRootBack()`（双 rAF）补拉回。
  ② `muse.css` 壳段补 `html[data-kb]{overflow:hidden}`——非触摸路径（滚轮）与兜底；键盘一收
     自动还原，桌面浏览器量不到键盘、从不命中。
  ⚠ 唯一出口仍是 `--xzk-kb`，壳的 native 侧一个字没动。若真机仍有残余平移，下一档杠杆是
  原生侧手动缩 WebView 容器（等价老 adjustResize），本轮不动。
  ⚠ `panBlocked()` 是新量具钩（根手势被拦计数）。
- 量具 `tools/_smoke_kb_blank_guard.cjs`（15 项，自起 8807：A 开局守卫必须**关着**、根真能滚
  ＝反向对照；B 只缩 vv 320 后变量/overflow hidden/壳高，**真 CDP 触摸**拖顶栏被拦且根
  scrollTop 停 0、真可滚盒子里不拦且内部照滚、程序性 scrollTop=220 被拉回 0；C 收起全还原、
  根又能滚＝反向对照；D 无异常）。回归：`_smoke_kb_and_ask`(21)／`_probe_drawer_swipe`(11)／
  `_smoke_fullscreen`(28 PASS/1 SKIP)／`_smoke_apk_safearea`(103，首轮 E2 三条红＝通话接通
  时序在并发下抖动，复跑全绿)。
- 发版 0.3.143／`?v=`＝112760（`tools/shell-manifest.json` 的 `assetVersion` 跟着抬，check-project 按它对数），
  dist 与 android-app/www 已同步；APK 出包 `C:\Users\Administrator\Desktop\序字卡_v0.3.143-native-release.apk`
  （4212KB，sha256 `8ea8923322be`）。

### 联系人行为权限中心的数据口径（2026-11-19）

- 清单只认 `XZ.PERMS`（core.js），页面按 `group` 分组画，别在 app.js 另抄一份开关表。
  出厂 `def:false` 的只有 `deco`（装扮要亲手授权）与 `lean`（精简入口），其余全开。
- **有原布尔键的权限不存副本**：`asChat.on / mail.on / mail.pushOn / dailyMsg.on /
  deco.on / multiCard.on / rnOn / tsOn` 由 `XZ.permSet` 直接写回原键，
  回复设置那枚开关跟着变。其余落在 `settings.perm`（整格随 settings 白名单，老档缺键＝开）。
- 读写只走 `XZ.permOn / permSet / permSetMany`；预设批量写必须走 `permSetMany`
  （一次落盘、一次 `xz:data`）。汇总文字走 `XZ.permSummary`，别在页面里数开关。
- 行为闸已接：`rpAutoTry`（自动红包）、`dlTick`（日程）、`glyphTick`（字符）、
  player 的 TA 邀请/切歌/收藏/摘词/搭话、`bubbleMedia`（整条换媒体＋颜文字）、
  `tsAttach`、`stkFavCollect`、reply 链的拍一拍/引用/撤回。关掉时**掷签都不掷**，
  概率参数原样留着；重新打开按老钟继续。
- `lean` 落在 `html[data-perm-lean]`：抽屉「其他功能」在 `openDrawer` 里按人过滤，
  聊天底栏 cards/gift/rp/ask 由 CSS 收起；表情包、发送、语音、设置、联系人不动。
  量具 `tools/_smoke_perm_center.cjs`（31 项，带关／开反向对照与刷新持久）。
- 样式在 `css/muse-views.css` 末尾 **v23** 段，新增规则往后编号，别改旧段。

聊天页那句签名（原压在昵称下面挡消息）、抽屉底下那句「今日一句」、联系人的「此刻」状态，
三样都收进**点头像进去的联系人主页**里（2026-11-18）：头图只留头像＋昵称，抽屉底部整块撤掉。

**联系人主页（`#/profile?cid=c0`）＝一整页看这一位**（2026-11-18 改成独立页，不再是弹层）：
排法照参考图——大头像（角上一枚改的笔）→ 名字 → 此刻（带「换一个」）→ **五枚页签** → 页签下面的内容面板。
**面板头不写标题**（2026-11-18 晚用户点的：「tag里已经写了日程 下面有写日程两个字」，五块都有这毛病）：
入口那枚 tag 已经说了名字，面板一律直入内容，只有信件那枚「去写信」胶囊留在面板头——别把标题加回去。
五枚页签（日程／动态／信件／存款／礼物，就地换 `#pfPane`）；**顶栏只剩左 × 与右日历两枚**
（2026-11-20 晚一度在中间摆玩卡圆钮，当夜整排撤掉：抽字符搬去抽屉顶栏、虚拟精神体改走
聊天页长按头像、抽周边也搬去抽屉顶栏改叫「周边」）。2026-11-20 用户口径：名字在大头像下面已经写了一遍，
顶栏中间那枚 `.tb-title` 是重复，摘掉（那排玩卡圆钮当夜也整块撤掉，见上）。
入口**只是入口、不嵌面板**（2026-11-19 晚用户口径：
「为什么点抽字符打开的不是独立页面」）——周边跳 `#/box`，
嵌入会把正在看的日程/动态面板顶走；
装扮权限 2026-11-19 起住在**抽屉**里（同日两改：先做成第七枚入口，当天按用户口径搬去抽屉
「这一位」组——顶部栏最左那枚按钮打开的那页，见 §0 抽屉表）；
五枚页签全部**就地换面板不换页**，`view-profile.js` 里各一块 painters。

### 装扮权限的批量添加（2026-11-20，2026-11-28 撤上限）
- 池子都能一次添一批：**头像／我的头像／背景**的 file 输入都 `multiple`，压缩后逐张串行落库；**昵称／我的昵称**是 textarea，一行一个，空行／重名／超长（16 字）跳过，最后报一笔总账（添了 N，跳过 M）。textarea 里 Enter 是换行，Ctrl/⌘+Enter 才提交。
- ⚠ **2026-11-28 用户口径「不要上限 12 张」**：旧 `XZ.DECO_MAX=12` 连常量带三处裁剪（`core.js` 的 `decoPoolAdd`／`decoBubAdd`、`app.js` 文本池的 `room` 截断）一并撤掉，图片／文本／气泡方案池都不再按固定张数丢旧条目；真图仍只留 IDB 钥匙，写不进的那张自己跳过，只有用户手动删时才销字节。⚠ 全站聊天壁纸相册那个「最多 12 张」是 `XZ.PIC_GAL_MAX`（另一功能），别一起撤。
- ⚠ 真因备忘：旧头像批量是「并行读图、等齐所有回调才落库」，而 `XZ.readImage` 没有 onErr——一批里夹一张解不开的图（HEIC／坏文件），那张回调永远不来，**整批一张都不进池**。现在 `readImage(file, cb, onErr)` 补了可选 onErr，批量改为一张一张独立成败；改动牵连任何"等齐 N 个回调"的上传写法，别再写回去。
- ⚠ **2026-11-28 撤上限后十处补丁**（用户「都要修」，量具 27 项全守）：① 池子分批渲染——`app.js` `paneDeco` 只建前 60 格 + `.dk-more`「显示更多」，否则大池一次入 DOM、每张立刻发一次 `XZ.media.url`（缓存上限 200）会卡死；② `decoBubAdd` 的 `b.at` 存下标，`unshift` 后必须 `at+1`，否则选中的方案被悄悄换掉；③ 批量上传加进度文案／再点取消，整批结束才 toast；④ `decoPoolAdd` 加 `silent` 参数，整批由调用方一次 `XZ.flush()`，别每张都全量 `JSON.stringify(XZ.data)`；⑤ 方案自动命名避开现存名字；⑥ `decoStore` 失败退回内联 dataURL（注释本来就这么写，实现以前返回 `''` 静默丢图）；⑦ 批量结束读 `XZ.flush()` 返回值，存不下就明说、不报成功；⑧ 整份导出把 `deco:` 钥匙的字节读出来内联进 `__decoMedia`，导入写回 IDB 后摘掉该字段（聊天图/语音仍只带钥匙，别撑爆包）；⑨ `decoChange` 掷中「钥匙在字节没了」的死条目就清掉再试（最多三轮），`bg` 分支也过 `decoRefData`，气泡方案不再永远优先（与色板五五开）；⑩ 图片按内容指纹去重（`decoSig`／`b.sig`，删条目时同步清索引），同一张不再占第二份字节。
- 样式在 `css/muse-views.css` **v42** 段（`.dk-batchrow`）；量具 `tools/_smoke_deco_batch.cjs`（**27 项**：B3 去重／B2 14 张／D4 昵称 15 行／G1-4 方案池与 at／H1-3 大池只建一页／I1-2 导出带图／J1 死钥匙，自带 server + `XZ_SHOT=1` 留截图）。测试数据必须每张图内容不同——旧版 GOOD1/GOOD2 是同一张 PNG，内容去重后集体误红。

| 入口 | 面板 | 记在哪 |
|---|---|---|
| 日程 | **TA 的日常**（寻踪，照 mochi checkin）：三组字卡（在哪里／在做什么／想对你说）各抽一条拼一条日常＋刷新；日常是**联系人自己的，不是我写的**。页头不写副标题（用户圈掉：「不要多余的字」）；**2026-11-20 晚改成「一天一条清单」**（用户直派「我只需要每天只显示每天的数据」）：节标题「今天／昨天／日期」＋右端一枚刷新小圆钮，下面一条一条（图标格＋粗题＋灰注＋那句＋时刻，新的在上），周／月不再摊开——详见「联系人主页照着用户参考图重排」那节；**切换日期收在页面右上角那枚日历按钮**（日／周／月三档 ‹ › 翻＋有记录的日子跳＋回到今天；2026-11-18 晚用户要求补全三档。⚠ 2026-11-20 晚面板只摊一天，回程那枚小签恒写「回到今天」），不占页面里的地方；自添三类字卡只走抽屉「日程字卡库」（`XZ.openDlLib`，与出厂合并抽取、按原文去重，mochi #855 同口径）——面板里那枚「给日常字卡添几句」按钮 2026-11-18 按用户圈图删掉，**别加回去** | `data.dailylife`（per-cid；读写只走 `XZ.dlOf / dlRefresh / dlLogOf`）＋ `data.dlLib`（两本书 × 三类 × 分组；`XZ.dlAdd / dlDel` 旧签名保留，页面按组走 `XZ.dlGroups / dlAddTo / dlDelAt / dlNewGroup…`）＋ `data.dlPreset`（系统预设总闸与逐句开关）。自动更新挂 app.js 的 30 秒一拍（`XZ.dlTick`，nextAt 2~6h 随机，40% 概率推聊天一句 `kind:'dl'`） || 动态 | **当日记录，就两枚卡，没有时间线**（2026-11-19 用户一天三改定稿：圈掉状态重复卡之后，最后把按天摊开的往来线也撤了——用户原话「这只是当日记录，怎么莫名其妙显示这个」）：① **TA 的 状态**卡（动态字卡库「换一个」换上的那句，状态只归这一张卡）；② **今日留言**卡（照参考卡一张纸：题＋小注＋那句＋日期/记号；卡上不摆输入框，点卡开 `XZ.openDailyMsg(cid)` 留言面板回话）。往日的留言往来归留言面板的「往日」那节；状态／日程的账都不上这页（各归状态卡／日程面板）。| `data.daily` + `data.dailyLog`（往日**只读**，翻历史走留言面板的「往日」；别用 `XZ.dailyEntry`——它会给没账的日子当场建空账）＋ `data.misc.statusLog`（读走 `XZ.statusLogOf`——状态卡「换上的」小注在用；写只在 `XZ.rollStatus` 落；**不上这页**） |
| 信件 | **今天的信直接摊一张纸卡**（2026-11-18 用户圈图直派：别再一行小字＋整宽大按钮）：TA 今天写来的（主动或回信）最新一封照读信页那张纸摊开，未读带点、点开走 `XZ.openLetterSheet`（带 onRead/onReply——读完就能回，`XZ.pendingCompose` 指路）；TA 没写时给「今天还没写信」的空纸卡；历史照旧摞在「往来信」里，「去写信」收成面板头一枚小胶囊 | `data.letters` |
| 存款 | 两本余额（我的 / TA 的）+ 这本聊天里的红包流水（先跑 `XZ.rpSweep` 把过期的结清） | `settings.rpWallet`（单位分）+ `chats[cid].msgs` 里 `kind:'rp'` |
| 礼物 | 礼物柜（礼物屋的册子，照 mochi giftbox 的形制；**不叫心意柜**，用户 2026-11-18 定名）：收到/送出两册 + 心意留言 + 这件上的对话；「送一件」标了金额就从我的余额扣。送礼出**可领取的卡**（2026-11-19）：TA 必领 3~8s（`XZ.giftRespond`），领后 60% 在卡上回一句＋60% 回一件（出一张待我领的卡）；我点 TA 的卡领取（`XZ.giftClaim`），领后 50% 1.2~2s 补一句。**聊天里那张卡 2026-11-21 重设成「便笺」**（贴纸＋稿纸留言＋楷体落款＋蜡印「赠/收」，见 §17「聊天里的礼物卡」）——⚠ 旧版照 mochi 的票根骨架已整张退场 | `data.gifts`（per-cid；读写只走 `XZ.giftsOf / giftAdd / giftDel / giftReply`）＋消息里 `m.gift = {lid, name, emoji, fen, wish, ts, status, reps}` |

左上角 × 回聊天；**顶栏中间不摆钮**（2026-11-20 晚那排玩卡圆钮整块撤掉——昵称在大头像
下面已经写了，原先顶栏那枚名字 `.tb-title` 摘掉；抽字符／周边都去抽屉顶栏、虚拟精神体改长按聊天头像）；右上角**不是**切功能页（2026-11-18 三次口径改掉）——是那枚**日历按钮**：翻日子（**日／周／月三档** ‹ › ＋有记录的日子跳＋回到今天／本周／本月，2026-11-18 晚用户要求补全三档；周从周一起算、月按自然月、还没来的那一段不给翻），选完当前面板就地重画。**2026-11-20 夜补「纪念日」**：翻日历面板顶部多一节（名字＋起始日；第几天／还有几天按打开那天现算，起始日算第 1 天；点卡片就地改／删（**编辑表单长在被点的那一张的位置上，原卡片暂时收起**，不往列表顶上跳），＋设一个仍在顶部展开；**卡片右侧六点把手按住可拖拽排序**（松手才落账 `XZ.annivReorder`，顺序＝数组顺序、新添排末尾，不再按日期自动重排；把手 `touch-action:none`，卡片本体仍是点开改）；按人存 `data.anniv`，读写只走 `XZ.annivOf / annivAdd / annivUpdate / annivDel / annivReorder / annivDays`，CSS 末尾 v73）。⚠ 2026-11-20 晚用户报「点功能钮日历时有时无」后改口径：这枚按钮**整页恒在位**，showPane 里不再按 active 摘放（原先信件/存款/礼物三块会被藏掉，看着像抽风）。**五块都听它**：日程／状态／信件／存款流水／礼物记录，默认只看今天；周／月档把这一段摊开、按天分组；余额与礼物总数是资产，不随时间变。日历里还跟着当日留言；「有记录的日子」按当前面板那本账标（日程→日常账、状态→状态记录、信件→往来信、存款→红包流水、礼物→礼物册），留言那本账的入口仍在留言面板「往日」。
**改资料只有一条路：点头像／点角上那支笔**（`XZ.openContactEditor`，弹层盖在页上，关掉就回这一页）——
页面中间那行名字标题＋「改这一位」按钮按用户要求删掉了，别再加回去。
版式在 `css/muse-views.css` 的 `.pfpage` 一段；页面代码 `js/view-profile.js`。

### 联系人主页照着用户参考图重排（2026-11-20 晚，CSS 末尾 **v52** 段）

用户给了两张口径：「关于日程显示的效果，我想要的是图片上这样的。所以才让你在右上角设计切换
时间的功能。**我只需要每天只显示每天的数据**」＋「点击联系人头像，打开页面呈现的形式，
我也要这种形式」。所以这一页收成参考图那副骨架：

- **名片**：头像 112 居中（角上一枚墨色笔 30）、名字 21、状态一行——状态前面补回一枚**灰线图标**
  （2026-11-19 删掉的是那粒蓝点，别搞混），「换一个」收成一枚 22 的小圆钮（它仍是换状态的唯一入口）。
- **页签**：五枚收进**一枚胶囊**，钮与钮之间一根发丝线（选中那枚左右两根隐掉），
  选中＝淡底丸。**图标只有图标**——字留在 DOM 里给读屏与字数量具（`.pf-tab span{display:none}`），
  钮上的 `aria-label` / `title` 指得到名字。别把字放回视觉层（参考图上就是纯图标）。
- **日程＝一天一条清单**：`#dlDay` 是「今天／昨天／26.11.18」节标题，右端一枚刷新小圆钮
  （**只在看今天时露面**——它只往今天的账上添一条）；下面 `#dlHist` 一条一条：左边一格圆角图标
  （按句子哈希稳定选一枚线图标，`DL_ICONS`）＋ 粗题（`action`，在做什么）＋ 灰注（`place`，在哪里）
  ＋「想对你说」那句 ＋ 时刻，**新的在上**。原来那张「三栏卡 ＋ 刷 新」撤了
  （参考图上没有它，且它跟今天第一条是同一份内容）。
- **周／月档把整段摊开（2026-11-20 晚再定）**：面板按天分组列这一周／这一月的记录，
  日历里「有记录的日子」仍只点亮**锚点那一天**；「回到今天」小签跟着档位写回到今天／本周／本月。
- **五块都吃同一段时间**：信件／存款流水／礼物记录也按 view 过滤（默认今天），
  面板头右侧一枚 `.pf-meta` 写当前时间短签；余额与礼物总数不随时间变。
- **往来信那摞**也照同一个模子（图标格＋粗题＋灰注＋日期）。里面的类换成了
  `lt-ico / lt-row / lt-tt / lt-sub / lt-tm`——老 `.lt-who` 这名字被信箱页那排「谁寄的」chips
  占着，两个结构撞在同一个类上，量出来谁都不是自己要的样子。
- 量具跟着改口径：`_smoke_daily_msg`（周档只点亮锚点、「回到本周」、关面板后摊开整周）、
  `_smoke_dl_lib`（面板改查 `#dlDay` ＋ `.dl-item`）、`_smoke_profile_status`（`.dl-card` 换成
  `#dlDay`/`#dlHist`）。⚠ 这两个量具原来拿 `#/profile` 当冷启动深链——2026-11-20 起
  冷启动一律落回聊天页（`app.js` boot 的 replaceState），深链只会停在聊天，现已改成
  「先落聊天，再 `XZ.openProfile()`」。


> `#/chuanxun` 仍然指向聊天页（老入口，别断）。
> `#/profile` 是联系人主页（点头像进的那一页）。
> `#/xinxun?deck=tarot|lenormand` 是老链接（以前占卜并在这张牌桌里），
> 路由会把它们重定向到 `#/divine`。
> ⚠ 2026-11-19：**抽字卡整页也退场了**——`#/xinxun` 一律重定向到 `#/home`。
> 抽字卡只住在**聊天页里那枚 #cdPanel 就地抽屉**（本体＝view-profile 的 `paneCards`），
> 「抽字卡就是在聊天里显示和使用的功能」。整页代码挪去了 `_retired/js/view-xinxun-page.js`
> （不加载；要接回：挪回 `js/`、照原顺序插进 `index.html`、把 `app.js` 的 VIEWS 补上 `xinxun`）。
> 牌册（`data.xinxun.sessions`）与 `markSeen('xinxun')` 被占卜页接着用，**别删**。
> ⚠ 2026-11-21（用户圈 #cdPanel 四枚抽屉 chip：「圈起来的地方的按钮应该都是从字卡库的
> 【公用字卡】和【专属字卡】里抽取」）：**四屉的池子并成一口**——主字卡池 `XZ.pool('main')`＝
> 公用＋专属两本书里这一位取得到的组（停用/总闸/private 册不进，跟 TA 回话同一口径）。
> 原来 wish/unsaid/secret 三屉各挂一本主题册（d-wished/d-unsaid/d-secret），而那三本
> 2026-11-20 出厂即空库退役，抽屉才一直空着——主题册不再当池子，`gid` 字段退役；
> 老档里这三组还在库里，照普通主字卡组自然进池（d-secret 是 private 册，照旧不进通用池）。
> 屉名只留「这一手是什么」的意思，屉与屉的差别只剩各一本 10 分钟冷却与各自那一手。
> 空态文案统一指路两本书：「字卡库里还没有能抽的主字卡。往字卡库「公用」或「专属」
> 两本书里添几句主字卡，才有得为你挑。」量具 `_smoke_cd_draw.cjs` 已按并口改判。
> ⚠ 出厂空库的连带（2026-11-21 补）：凡是走「TA 回话链」的量具，开跑先**自建主字卡组**
> （`XZ.newGroup({category:'主字卡',scope:'public'})`＋`addCards`，ts_attach 同款）——pool 空＝
> planReply 返回空数组＝**一条都不落**，continue_say／deskpop／quote_thumb 三支已补，别再退回去。
> 同批修的三处量具陈旧：mail_tools／box_cut_shape 的深链导航改为「先落聊天再站内切 hash」
> （boot 抹 hash 后深链必落空）；mobile_touch_install 的热区断言按其注释意图放宽为 **≥44**
> （fab 已被通话互切抬到 46，钉死 44 是假红）。withtxt_gap 的三条宽图断言还是「表情包 110 档」
> 改制前的旧口径（与 _smoke_stk_mine 的现行判据冲突），谁改谁认领。

各页记各的账：

| 页 | 主材质 | 记在哪 | 关键行为 |
|---|---|---|---|
| 聊天 `#/home` | 头像压头图 ＋ 气泡 ＋ 底栏（输入行；第二行 2026-11-28 起出厂收起，点「+」请出六枚） | `data.chats.c0.msgs` | 说一句，等 TA 挑话回你；第一行「+」发图／右端语音，第二行六枚功能钮（抽字卡／礼物／外卖／发红包／表情包／问答，2026-11-18 用户定的顺序，2026-11-22 加外卖并把「礼物屋」改名「礼物」；抽字卡 2026-11-19 晚放回，**点了在聊天里就地开 #cdPanel 抽屉**——本体 paneCards 两处共用）。红包（2026-11-18 首版照 mochi；**2026-11-21 面板重排成礼帖**，见 §17）占了原拍一拍那格；礼物（2026-11-18 参考心意集市）排在抽字卡后面，外卖（2026-11-22，见 §17）紧挨礼物；拍一拍入口＝点聊天消息里 TA 的头像（`view-chuanxun.js` 列表点击分发第一支，2026-11-18 用户口径；字卡抽屉里那枚同日被删，入口只剩头像这一条）。长按一条消息（500ms，桌面右键同款）浮出小菜单：复制／引用／撤回／删除（撤回只认自己发的；删除要 settings.msgDelete 打开才出现；待领红包卡保留自己的长按＝退回，不出菜单） |
| 写信 `#/letter` | 一张稿纸 + 一摞信 | `data.letters` | 上面写、下面看信箱；寄出后 TA 按概率回一封，**他自己也会按钟寄来**（`kind:'proactive'`，见 §4） |
| 抽字卡 ~~`#/xinxun`~~ | **2026-11-19 整页退场**（只在聊天页的 #cdPanel 抽屉里）。四屉的池子 2026-11-21 起统一为字卡库「公用＋专属」两本书的主字卡池（`XZ.pool('main')`，四屉同一口）——三本主题册（`d-unsaid` / `d-wished` / `d-secret`）退役不再当池子，「没说出口的话」可记进聊天这条口径**还在**——它们归字卡抽屉，不是归那一页 | `data.xinxun.sessions`（牌册，占卜页共用）/ `data.cdDraw` | — |
| 占卜 `#/divine` | 两排胶囊（牌副 / 谁来抽 / 抽几张）+ 摊开的 12 张暗牌（4×3）+ 一张纯文字牌面 | `data.xinxun.sessions` / `divine` / `divDeck` / `divCount` / `divQ` | 塔罗 / 雷诺曼（`XZ.drawDivineN`），只给牌面意思。**2026-11-20 三改（用户：「抽出来的牌面太大一个了」＋「没有抽牌的动画，可以用户自己选择抽牌」）**：① 牌面与牌背同宽（一枚令牌 `--dv-card-w`＝`clamp(112px,30vw,136px)`，393 宽的屏上 118），说明从牌里搬出来落在牌下面——老口径是 art 160×267 外面再套一块说明纸，翻开一张量到 406 高；牌面图同步压到 **240 宽**（≈2 倍屏密度，4.17MB → 3.02MB，单张解码位图 682KB → 384KB；旧图在 `_backup_divine_assets_20261121/`），小牌配贴密度的图＝不再被放大糊开；② 点一下先**洗牌**（`.dv-back.busy` 摇 620ms／TA 1100ms），洗开摊**12 张暗牌**（`.dv-pile`，4×3），手指点哪张翻哪张（真 3D `rotateY` 翻面，`.dv-pk` 一层正一层反）；③ 抽几张＝要翻几张（1~3），翻够才落结果页；「让 TA 抽」是他自己一张一张翻，翻完这一手当场作为**他的**一条 `kind:'divine'` 落进聊天。翻牌的牌在点下去那一刻才定（`pending` 按翻开先后发出去），换牌副／换人／改张数会把手里那半手作废（`abortPick`），别让它记成别人的账。顶栏右上那枚按钮**写「历史记录」**（2026-11-21 用户口径「这个页面右上角的牌册应该修改为历史记录」；面板抬头与空态「还没有抽过牌」一起改，存档键仍是 `data.xinxun.sessions` 没动）。⚠ **2026-11-26 v127（用户：「序字卡只需要显示牌面意思」「去掉图片，纯文字」「ui 到历史记录到输入文字整个功能都不完善」）——这一条压掉本格所有图片口径**：① 牌面册（`dvimg:` 用户导入图）与页面里全部 `<img>` 退场，顶栏第二枚从「牌面」改「牌意」＝118 张纯文字图鉴（整页 sheet，牌副 seg＋搜牌名／关键词＋点开看正逆两栏）；② 牌库 `js/divine.js` 每张补 `kw`／`core`，塔罗另补 `rvKw`／`rv`，`mean` 留作老消息别名；抽塔罗当场定 `u`（逆位），牌面/图鉴/历史都走 `XZ.divineMeaning(c, rev)`，两面都列、抽到那面 `is-on`。③ 问句从 60 字单行 input 换成 **120 字 textarea ＋四枚示例胶囊**（点一下只填不抽），草稿仍走 `s.divQ`，计数 `.dv-ask-n`。④ 历史从只读底部弹层升成 **整页 sheet**（`XZ.sheet(...,{full:true})`）：牌副 seg、点行就地展开这一手全部牌意、删单条／清空，全走 `data.xinxun.sessions`；新记录多存 `cards:[{deck,i,name,u}]` 紧凑快照（老记录只有 `text`，照原样显示），牌意现算不焊死。⑤ 聊天气泡与搜索正文同步改读牌意，不再取图。量具 `tools/_smoke_divine.cjs` 重写为 **83 项**（含图片链路反向对照），CSS 在 muse-views.css 末尾 **v127** 段；牌背几何/翻牌仍吃 v55 的 `--dv-card-w`，别再改 |
| 字卡库 `#/cards` | 两本账的增删改 | `data.groups` | 抽屉页（不是货架）：公用／专属两本书。**2026-12-01 v0.3.278 专属归属（照言字卡绑定层移植）**：① `openBindPicker` 绑人弹层（未绑定行＋单聊联系人＋✓ 当前＋批量勾「其余未绑定的专属组一起给 TA」）；新建专属组带「给谁」行（默认当前会话、可「换一位」，**挑完带 `{name,category,scope,owner}` 重开面板**——XZ.sheet 单层，弹层会把宿主 sheet 关掉，打了一半的组名别丢）；组设置加「绑给谁」行（换人后 `openGroupSet(fresh)` 重开面板念对新归属）；「改专属」不再悄悄绑 `XZ.contactId()`，先挑人后落账。② `ownerNameOf(id)` 认通讯录真人，找不到＝''（别用 `XZ.contactName`，它找不到会回落第一位联系人念错人）；列表行与组详情都标归属，没绑明写「未绑定（谁也抽不到）」（`groupUsableFor`：own 且 contactId 空＝死账）。③ core.newGroup 的 contactId 语义改成「显式 ''＝有意未绑定，undefined＝回落当前会话」——别拿 falsy 一刀切。④ ⋯ 菜单「新建分组」改「管理分组」（`openGrpManage`：一张册子列全本组，行内改名 input blur/Enter 提交、停用/恢复、删组走 confirm、底部新建）。⑤ `openMove` 组多（>6）带 `#mvFind` 组名搜索。CSS muse-views.css 末尾 **v238** 段（只有 `.row .sw` 定宽与 `.lib-mg-acts` 两小条）。量具 `tools/_probe_cards_tap.cjs`（**真实命中点击版** 59 项：Input.dispatchMouseEvent 真打＋命中自检——合成 `el.click()` 绕过命中测试，量不出「盖住点了没反应」；⚠ 开屏 `hide()` 有 minMs=3200ms＋700ms 退场钟，之后 `enter()` 还会放公告卡，探针要轮询 `.boot--out` 再循环关 `.hello`）。回归 `_smoke_cards_search`(20)／`_smoke_status_groups`(59)／`_smoke_dl_lib`(56) 全绿 |
| 联系人主页 `#/profile` | 大头像 ＋ 名字 ＋ 五枚页签 ＋ 就地换的内容面板 | `contacts[i]` / `data.misc.status` / `data.dailyLog` / `data.dailylife` / `data.gifts` / `settings.rpWallet` | 只看这一位：名字、此刻状态（可「换一个」）、日程／动态／信件／存款／礼物五块就地面板（顶栏只剩左 × 与右日历）；抽字符／周边两枚入口钮在**抽屉顶栏**，各跳独立整页 `#/glyph` / `#/box`；改资料＝点头像（角上那支笔），弹层盖在上面，关掉回这一页 |

**退场的功能**（代码在 `_retired/`，可随时接回）：时讯、音讯、柜台首页、**抽字卡整页**（2026-11-19）。
时讯/音讯下线后「随机来一封」的钟也没了，回复节奏只剩聊天页这一条。
后台保活已从 `_retired/js/keepalive.js` 接回为 `js/keepalive.js`（见 §5）——它服务的是聊天页这条回复链在后台不被冻结，不是「随机来一封」的钟。

**当前质感（v7）＝ muse**（照两张参考图重排，见 §9）：中性浅底、冰蓝一支强调、
玻璃与纸两种材质、圆角为主。

**应用图标（2026-11-24 三改，用户口径「那就设计成一个字：序」）**：
云猫 `_backup_icon_cat_20261124/`、深蓝底白字 `_backup_icon_blue_20261124/`、
三字竖排 `_backup_icon_xuzika3_20261124/` 三版都留了备份——**都别再拿回来**。
现在完全照言字卡那枚单字「言」的版式：**浅冷灰纸底（`#F8F9F6`→`#EEF0EB`→`#DCE2DB`
竖渐变＋顶部雾光＋底部一档影，圆角 22%）＋ 92% 不透明的墨色「序」一字居中**
（Microsoft YaHei Bold，字号 60%、上移 5%；墨色 `#45474C`→`#2C2E32` 竖渐变）。
字形占位量过：宽 57%／高 58%，与言字卡参照逐像素对齐（参照 `C:/Users/Administrator/Desktop/字卡网站/言字卡/icon.svg`）。
没有饱和色、没有插画、没有边框。
生成脚本 `_scratch/icon_final.py`（`python -I _scratch/icon_final.py` 出预览，
加 `install` 覆盖 PWA 4 张与 Android mipmap 5 档 ×4 张）——**改字重/配色改脚本重出，
别在 PNG 上手改**。PWA 四种形态：any＝圆角方（透明角）、maskable＝全幅方（字收到 57% 进 80% 安全圆）、
legacy round＝圆、Android adaptive＝纸底整张＋前景只画墨字（字收到 45%，整枚落在 66% 安全圆里，异形裁剪不切笔画）。
换图同时确认 `sw.js` 的 `VER` 与 `index.html` 的 `?v=` 同号，不然离线壳还端着旧图标。

## 1. 跑起来

```bash
cd 序字卡
python -m http.server 8766
# 打开 http://127.0.0.1:8766/index.html
```

> 8765 端口在本机被另一个项目占着，本项目固定用 8766（`_shots/probe.cjs` 里也写死这个口）。

不用构建、没有依赖。`index.html` 直接引 `css/*.css` 与 `js/*.js`，改完刷新即生效。
`file://` 双击也能跑（`localStorage` 被浏览器禁掉时只影响存档，不拦页面）。

> 工程检查：改完脚本、样式、壳清单或版本后先跑 `npm run check`。资源顺序与资源版本以
> `tools/shell-manifest.json` 为唯一清单，检查工具会同时核对 `index.html`、`sw.js`、文件存在性与 JS 语法。

### 离线与壳缓存（`sw.js`）

SW 是**网络优先 + 离线回落**（别改回缓存优先，开发期会吃到旧 JS）。三条硬规矩：

1. ⚠ **`SHELL` 清单必须跟 `index.html` 里引的脚本一一对应**。
   漏一个，那个功能**离线时就是空的**——2026-11-18 漏了 `js/boot.js`，症状是
   「开屏动画莫名其妙什么也没有」：脚本取不到 → 开屏没跑 → 窗景与今天那句寄语
   都不会有，屏上只剩一片白墙（站名住在聊天页公告卡里——公告卡也是 boot.js 挂的，
   脚本取不到时它一样不会有）。改 `index.html` 的脚本清单，
   **必须同步 `sw.js` 的 `SHELL` 并升 `VER`**（旧缓存要清掉才生效）。
2. **脚本取不到不许拿 `index.html` 顶**：那会让浏览器拿 HTML 去解析脚本，
   报一堆看不懂的错，而且那个脚本等于没加载。
   只有 `navigate`（开页面）才回落首页，脚本／样式取不到一律回 **504**。
3. 改 `sw.js` 本身也要升 `VER`：壳缓存按版本分桶，不升版本老壳继续生效。
4. ⚠ **2026-11-19：资源要带 `?v=` 版本号**（`index.html` 里 css/js 都带，现为 `?v=162`；
   `sw.js` 的 `VER` 现为 `xz-v162`）。
   这个仓**没有 git**，改完 css/js 之后浏览器常常还端着自己那份旧的
   （Service Worker 的壳缓存 ＋ HTTP 的启发式缓存），
   表现就是「刷新了但什么都没变」——用户原话：「没看到变化」/「还是没有给我应用上」。
   带上版本号＝每次改完资源把号 +1，浏览器必定回源取新的。
   号跟 `sw.js` 的 `VER` 一起走（壳缓存按版本分桶；离线回落靠
   `c.put(req, copy)` 把带参数的 URL 也存进去，能对上）。
   ⚠ **每次改 css/js 都要同时升 `index.html` 的 `?v=` 与 `sw.js` 的 `VER`**：
   2026-11-19 晚这次分账＋搜索就踩过——源码早写好了，但 `?v=` 还停在 49、`VER` 停在 58，
   用户刷新一直吃旧文件，才报「没应用上」。这是**发版必做项**，不是可选项。
   ⚠ 号以**文件实际值为准**（`grep -o "?v=[0-9]*" index.html | sort -u` / `grep "const VER" sw.js`）——
   本文写的号可能落后于文件：多会话并行改仓时版本号会被别的会话往前推（2026-11-19 出现过
   文档写 64、文件实际还在 61，也有我升完 62 又被并行会话升到 64 的情况），别照抄文档号，
   改完以 grep 出来的实际值为准、且保证 `?v=` 与 `VER` 两个号相等即可。

验法：`_scratch/shot_offline.cjs`（先在线让 SW 缓存好，再 CDP 断网重载，
数壳缓存里的脚本数、断网后开屏的寄语字数（应 ＞0）与雪花数（应为 0——雪是窗外的，别混进来）。

### 开屏「下雨的窗」＋聊天页公告卡（2026-11-21 十二改定稿）

> ⚠ **2026-11-27（用户：「开屏除了随机壁纸，还需要随机出现天气动画」）——随机天气**：
> **壁纸之外再随机抽一档天气**，十档＝侧栏天气面板那十档（雨／雨夹雪／雪／小雪／薄雾／雪光／
> 雷雨／大风／雨后／晴天，排除「停」）。三条口径（已问用户拍板）：① 空窗也播——没传照片
> 也有天气，引导文字仍可读可点；② **独立随机、不落盘**——每次现掷、刷新/重放换一掷，
> `settings.weather`／`data-season`／背景音一个都不碰，跟主页面那套天气无关；③ 全画在开屏自己的
> **玻璃 canvas**（`js/boot.js`），雪系档复用原来的 `seedFlakes/updateFlakes/paintFlakes`，其余档
> 只用低透明冰蓝／灰的细线、纱带、中性柔光，不加色相、不做闪电白闪。⚠ 别去搬 `winter.js` 的 `.atmo`
> 层——它在 `z-index:120` 的开屏背后，搬过去根本看不见。钩子 `XZ.splash.wx()` 读当前档、
> `parts()` 读零件数、`flakes()` 读雪数；`XZ.splash.again(type)` 可强制重放指定档（确定性量具用，不传＝随机）。量具
> `tools/_smoke_boot_weather.cjs`；`_smoke_boot_pic.cjs` 的「空窗不下雪」断言改成
> 「`flakes()>0` 当且仅当 `wx()` 是雪系档」。发版 112713／0.3.109。
> `_scratch/shot_offline.cjs` 数的是 DOM 里的 `.boot .flake`（恒为 0，飘雪在 canvas 上），不受影响。
> ⚠ **2026-11-28（用户：「开屏触发天气动画，需要有天气的音效」）**：`mount()` 里 `pickWx()` 之后
> 调 `XZ.sound.splash(wxType)`（`js/sound.js`），按**开屏自己抽到的档**现合成一小段环境音
> （同一枚 AudioContext、同一份 `WX_PRESET` 音色：雪族带通沙沙／风雨按 rainHz／风雾低通），
> 播完自断连，不建循环节点、不碰页面天气的 ambient 底噪与 `settings.weather`。
> ⚠ 真因边界：① 冷启动没手势时**别建 AudioContext**（`if (!actx) return false`）——手势解锁后
> 全局 unlock 建好单例，重放「看一眼开屏」才响；`resume()` 是异步的，suspended 时等它跑起来再播，
> 别把刚点那一声吞掉。② 吃 `wxNoise` 的开关／该档音量与静音总闸，关掉/静音/音量 0 都不响。
> 探针 `XZ.sound.splashProbe()`；量具 `tools/_smoke_splash_sound.cjs`（15 项）全绿，
> `_smoke_wx_noise`(52)／`_smoke_mute`(23)／`_smoke_boot_weather`(27) 全过。
> ⚠ **2026-12-01（用户：「开屏触发天气没有背景声音」）——开屏天气改铺自己的背景音**：
> 11-28 那条「响一小段就断」的一次性短音升级成**小循环**：sound.js 里 `splashNodes`
> 一组节点＝两段互不成整数比的粉红噪声循环（1.7s／2.613s，接缝 50ms 交叉淡化，
> 抄 ambient 的两段互掩做法、短一档）→ 一副滤波（雪族带通 1700／风雨按 rainHz／
> 风雾低通 windHz）→ master 增益渐入。闸门不变：wxNoise 开关、该档音量、静音总闸、
> 场景音在播不叠、冷启动没手势不建上下文。**换档＝旧的渐隐、新的顶上**（wxSplash
> 开头先 splashKill）；**开屏退场（boot.js 的 dismiss）调 `XZ.sound.splashStop()`
> 渐隐约半秒断连**——不碰 amb、不写 settings.weather。探针加 `loop` 字段。
> 量具 `_smoke_splash_sound.cjs`(15) 已改口径（④ 换成 splashStop 断连断言）；
> `_smoke_mute.cjs` 顺带把「其他功能首行」断言从 cards 对齐到 divine（2026-12-01
> 抽屉现状，与本支无关的陈旧断言）。发版 120101／0.3.268。
>
> ⚠ **2026-11-24 十五改（用户：「开屏动画的图片取消，设置为用户自己上传图片」）**：
> 内置那两张霜枝底（assets/winter/chat-snow*.webp）整段退场，开屏窗外只认
> `settings.bootPic`（'idb:bootbg-…'，字节在本机 IndexedDB）。入口＝
> **「这台设备 → 开屏图片」**（`XZ.openBootPic`，app.js）：选一张／换一张／
> 不要了／看一眼开屏（调 `XZ.splash.again()` 重放）。
> 没传＝窗外不摆任何图，只画一片天光（昼：冷蓝上→浅灰下，底下一抹暖；
> 夜：墨蓝上→深蓝下），玻璃上的凝雾与雪照旧；传过但字节找不着（换机、清过存储）
> ＝同一条兜底，boot.js 不许空窗卡住。
> 照片档**不压色相**：只叠一层很淡的中性压暗（昼 .12／夜 .34）＋轻暗角；
> 霜枝景那套冷蓝 multiply 暮色（十四改）是给内置图的，别搬回来。
> 量具 `tools/_smoke_boot_pic.cjs`（23 项：空态／面板行／上传落库／重放用上／清除删字节）。
> ⚠ **2026-11-28（用户：「开屏上传的正方形图显示的比例不对」）**：真因**不在 cover 算法**，
> 而在 `paintBackdrop()` 末尾把 backdrop 拷到显示画布时写成 `drawImage(backdrop, 0, 0)`——
> `octx` 自带 dpr 变换、backdrop 的像素尺寸又是 `W*dpr`，不写目标宽高就被再放大一档
> （实测 dpr=1.5 时整张放大 1.5 倍再裁，方图只剩中间一块）。修法：拷贝补目标尺寸
> `drawImage(backdrop, 0, 0, W, H)`。显示口径仍是 **cover 铺满窗框、不拉伸**（用户拍板，
> 曾短暂改成 contain 留边，被否）；相册缩略图同口径 cover。⚠ 以后动开屏画布，
> 凡是「带 dpr 变换的 ctx 拷一张 backing 尺寸已乘过 dpr 的 canvas」都要写明目标尺寸。
> 判据：四色方格图上传后窗内四色都在、方格不变形、无留边（`_scratch/xz_square_ratio_check.cjs`
> → `_shots/_square_grid_boot.png`）；回归 `_smoke_boot_pic`(31)／`_smoke_boot_weather`(27)／
> `_smoke_boot_home`(8) 全过。
> ⚠ **2026-11-22 十四改（用户：「窗户没有氛围感」）**：根因＝霜枝原片太亮太白，
> 与白墙白框糊成一片。backdrop 上加**暮色 grading**：冷蓝 multiply 一档
> （昼 rgba(126,146,178,.78)／夜 rgba(88,106,146,.55)）＋边缘暗角一圈
> （radial 暗到 .46）；玻璃凝雾六团各加重一档；暖灯昼 .30／夜 .38。
> 雪花落在暗底上才看得见——「氛围」就在暮色这一层，别再提亮原图。
> ⚠ **2026-11-21 十三改（用户：「越设计越丑，还不如我初版的下雪，改成下雪」）**：
> 开屏改回**下雪的窗**——窗外直接复用聊天页雪天那两张霜枝底
> （chat-snow.webp 昼／chat-snow-night.webp 夜，按主题挑，本来就在 SHELL），
> 玻璃上四角凝雾＋两层飘雪（细雪＋近景虚焦大朵），白室内＋暖灯不变，
> 寄语照旧窗下逐字浮现。雨滴引擎整台收进 `_retired/js/boot-rain-engine.js`
> （codrops 折射/合并/擦除全套都在里面，要接回照着抄）；
> rain-blur/sharp 两张雨图退场；2026-11-24 十五改起整个 assets/splash/（雨图、
> _src 原件、README）连同 winter 两张霜枝景的开屏引用一并删净——
> 开屏窗外只认用户自己传的照片，内置图一张不留。
> 量具钩 `XZ.splash.flakes()`。

> ⚠ **2026-11-21 十二改（用户最终口径，覆盖下面的天气 brief）**：
> 「就是类似做前景预处理一张糊的和一张比较清晰的，后者做透过水珠后的折射效果。
> 雨滴参考 codrops 的 RainEffect，模拟时让机随机大小，形状有切割，雨痕不连续且会
> 擦掉路径里的细小雨点，两颗雨珠触碰会合并。光的效果大概是上面折射光底下是暗影。
> 这种雨滴效果的开屏，不做那么多天气设计了，你做的太丑。**默认下雨就行**」。
> 天气系统（WXDEF/SKY/POOLS/十档巡回）整段退场，boot.js 只剩雨；
> 雪坡/树冠/湿地面那些 brief 变体一并退场。改雨滴只动 boot.js 的三个函数。

用户 brief（原话照录，改开屏先读这段）：**「固定室内场景 ＋ 随机窗外天气 ＋ 随机每日寄语」**
——室内永远一样（窗、窗帘、窗台、白），窗外每次打开抽一种天气，天色跟**真实时刻**走
（清晨 5-10／午后 10-16／傍晚 16-19／夜晚其余；日落只落傍晚、月夜只落夜晚），
每天那句寄语（HI 25 句按日期取模）逐字浮在窗户下方，停留片刻淡出进聊天页。
走过六版（冰晶写画→结霜→发牌→TA先开口→真图窗景），全部推翻的点都记在 boot.js 头注；
**最终形制＝白室内＋纯天空窗外**，规矩三条：
**① 窗外没有城市**（「你为什么要设计城市的图片？这只是一个窗户而已」——
雪坡／雨后湿地面／春树冠是 brief 点名的，其余纯天空）；
**② 室内全白**（「我只喜欢白的」——白框、白帘、白台、浅墙，昼/夜同一套，
夜色氛围交给窗外的天空演；**不要暗色室内**）；
**③ 窗外＝真图清晰底（2026-11-21 九改）**：真图路线保留，但**压明暗＋重糊的
管线被用户推翻**（「这个图片根本看不清是什么东西」——blur 9 是聊天底纹理的做法，
窗外是「往窗外看」，必须一眼看懂）。现在：**原片直出，blur 只留 2~3 柔边、
明暗不压**，氛围靠选图（层次/冷暖/光）。⚠ 2026-11-24 起 `assets/splash/` 整目录已删
（wx 八张、rain 两张、_src 原件、README 全部退场），下面这些历史记录只留档，别再照着找文件；
程序化天空/雪坡那段保留当兜底（图没到不空窗）。
  **十二改·当前实现（codrops RainEffect 口径，用户指定的）**：
  两张真图底——`assets/splash/rain-blur.webp`（窗外虚焦雨云，铺底，blur 7）
  ＋ `rain-sharp.webp`（清晰版，blur 1.2，只做水珠折射的采样源，offscreen 对齐玻璃）；
  每颗水珠＝9→10 点多边形（半径抖动 ±.11，**相邻点取中点二次曲线连**＝圆润有机），
  clip 后把 sharp 对应区域放大 1.12 画进来＝折射，再叠「上白光/下暗影」线性光＋一圈亮边；
  动态＝大珠（r≥4.2）缓缓滑落＋左右微摆、走一段掉一颗小珠（雨痕不连续）、
  碰到静珠**吃掉**（擦路径）、滑珠相触**按面积合并**（r 封顶 11）、静珠缓慢蒸发、
  顶部每 .26s 补新珠；玻璃另有凝雾六团＋窗外极淡斜雨（画在玻璃 canvas、水珠之下）。
  小珠（r<2.2）走省笔渲染（性能保护）。默认下雨，天气系统（WXDEF/SKY/POOLS）已退场。
  （素材出处表随 assets/splash/README.md 已删；原件备份也删了，要复刻从 Pexels 按 id 重取。）
  **二改补（用户「根本没有动画」）**：动效全部放大到一眼可见——
  雨/雷雨加**窗外雨幕**（30/46 条细斜雨线，画布层）＋玻璃珠加量
  （30 静＋18 微珠＋10 滑珠拖尾）；晴/多云/日落/夜/雨后的**云在真图上缓飘**
  （半透云，bgOn 时 alpha .5）；雪两层（细雪＋近景大朵虚焦 8 片）；花瓣 16 片。
  **三改（用户「图片看起来很杂，颜色也很杂」）**：每张只取照片里**最干净的一段**
  （jobs 的 ry/rh：先裁横条再取景——树枝/乌云铺满整格＝杂），十档**统一柔调**
  （饱和 .8、明暗压窄档、同档 blur 3）——十档像同一扇窗的十个时刻，
  颜色只留该档那一笔。对照板 `_scratch/contact_wx_v3.png`。
  **五改（用户「窗户就是一个简单的窗户，不是两排窗户」）**：横竖窗棂整段退场
  （`.boot-bars` 连 CSS 带零件撤掉，别加回），窗＝**一整片玻璃**；
  「室内的一点暖光」落成 `.boot-warm`（窗底一抹很淡的暖晕，alpha .13，
  不是染墙——棕色墙的教训还在）。玻璃珠加量（30 静＋24 微＋14 滑）、
  窗外雨幕加量（雨 42／雷雨 60 条）、拖尾 alpha .68。
  **四改（用户「窗户一点也不高级，不精致」）**：窗体精装——框收薄 8px＋
  `.boot-frame` 倒角层（上高光/下发丝/外勾边）、`.boot-sheen` 玻璃反光两道＋
  四边进深、窗棂 8px 带上高光下发丝、窗帘收窄 46px＋侧缘勾边、杆收细 4px；
  零件在 index.html 的 `.boot-frame/.boot-sheen`。

- **十种天气**（`js/boot.js` WXDEF，天空调色 SKY 表）：晴（蓝天白云＋暖光斑缓移）／
  多云（云层缓飘）／雨（灰蓝天＋玻璃水珠滑落＋拖尾）／雷雨（乌云＋偶尔微弱闪电
  `.boot-flash` 白闪）／雪（雪坡＋雪花缓落）／日落（橘粉天空＋低日头）／
  夜晚（月牙＋星光闪烁＋云过）／雾（灰纱＋雾带流动）／雨后（彩虹渐显＋湿地面）／
  春日（绿树冠＋花瓣飘落）。时段池 POOLS 决定各时段能抽哪些。
- **分层**（css/muse.css「开屏（窗景）」段）：`.boot` 墙（白，浅冷灰渐变）→
  `.boot-rod/.boot-curt`（白帘，CSS 轻晃）→ `.boot-win`（白框＋canvas 窗外景
  `blur(1.2px)`——**只柔一点边，必须一眼看懂**＋canvas 玻璃（雨滴折射拖尾）＋
  白窗棂 `.boot-bars`）→ `.boot-sill` 白窗台 → `.boot-note` 寄语逐字浮现。
- **引擎**（boot.js）：backdrop 离屏一次（天空＋日／月＋雪坡/树冠/地面），
  每帧动态（云/星/雪/花瓣/雾带/彩虹/闪电，月亮画在**云之后**＝月光透云）；
  玻璃 canvas 雨滴（折射＝从 backdrop 取块放大重画）。`minMs 5800`、
  fade .7s、逐字 1.6s 起 50ms/字。
- **量具钩**：`XZ.splash.hi()`（当日句）/ `wx()`（当前天气）/
  `again(id)`（指定天气重放——⚠ 兜底 timer 在 mount 里统一挂/清，
  again 别再排第二个，旧尾巴会把新窗开场 1 秒多就退场；hideTimer 同理可撤销）。
  判据 `_scratch/xz_splash_check.cjs`（默认窗断言＋十天气昼巡＋夜巡四张＋公告卡
  两段式断言：elementFromPoint 命中＋三连点限早关——自动关救不了假红）、
  `_scratch/xz_splash_calm.cjs`（静档整句就位/×放行/程序化点×关）。
- **字全在聊天页公告卡**（muse-views.css **v77**）：「公告」抬头＋右上 ×（`.hello-x`）
  ＋发丝线；正文左对齐，lead「序字卡 · 开发测试中」（读 `XZ.VERSION_STAGE`）＋
  同源说明＋落款右沉（读 `XZ.VERSION`）；3 秒自动关＋× 提前关两条路都通；
  整层 pointer-events:none 只有 `.hello-x` 放行。冰蓝小标按用户口径撤了（「太丑」）。

### 页面主题：雪天（出厂）／原样 ＋ 霜玻璃气泡（2026-11-21）

用户口径（第一轮）：「如果要把页面主题设计为下雪，没有设计任何背景和气泡。至少要类似
图上这种参考图里的气泡氛围。而且初始的默认气泡太丑了。」（附昼／夜两张参考图：虚焦的
霜枝窗外 ＋ 半透霜玻璃气泡 ＋ 头像白晕 ＋ 日期两侧小雪花）＋「我只是让你参考，你可以按
网上的无版权图片来做背景」。
第二轮：「我想要可以切换根据页面主题，可以切换不同的顶部栏和底部栏的 UI 美化。你就先按
目前的这种雪的主题做一个默认雪主题，但是也保留原先的默认主题。用户可以自由切换。」

- **两档主题，出厂雪天**：`settings.skin`（缺键＝`snow`）→ `html[data-skin="snow"|"plain"]`。
  `plain` 就是改动前那张中性灰页（属性摘掉，CSS 一个字节都不生效）。
  读写只走 `XZ.skinOf / skinApply / skinSet`；`XZ.applyTheme` 里落一遍（开机第一帧就有，
  不用等面板）。⚠ **别把它挂回 `data-season`**：主题（这一页长什么样）与天气（下不下雪）
  是两件事，挂回季节以后「选了雪天但天气是雨」就不上色了。
- **入口**：聊天美化 →「页」页签 → 第一行「页面主题」（`#lkSkin` 两枚 chip：雪天／原样）。
  ⚠ 用户 2026-11-21 补的一句：「现在的气泡无法调整透明度」——雪天那层霜原先把
  `background` 写死成 84%，把「气泡透明度」滑杆盖掉了。现在写成
  `color-mix(… calc(var(--bub-op,100%) * var(--snow-bub-k,.84)) …)`，
  `--snow-bub-k` 由 `applyLook` 给：**用户一动滑杆就变 1**，滑杆完全接管（100%＝主题色
  原样那一档）；没动过滑杆时才是 .84／.80 的霜玻璃。量具 G 节守着。
- **背景**（css/winter.css 末尾）：⚠ **2026-11-28 用户「把聊天页面默认的背景图片删掉」——这一项整段退场**：
  出厂那两张 `chat-snow.webp`（昼）／`chat-snow-night.webp`（夜）不再铺，
  配套的天光雾层（`::before` 三枚柔光斑）与雪地返光（`::after`）也一并撤净
  （只删图留雾会在纯色底上挂一层白蒙）。雪主题其余照旧：霜玻璃气泡、顶栏白晕、
  日期两侧小雪花；天气层 `.atmo` 照旧，所以 `.vbody.chat-scroll{z-index:1}` 必须留着。
  `sw.js` 的 `SHELL` 同步摘掉两张图，VER 随资源号换代；素材文件留源码仓备查，别搬回来。
  用户自己传的整站背景照（`data-bg=user`）与聊天美化相册（可多选、随机换）走各自规则，不受影响。
  量具 `_smoke_snow_theme.cjs` 改钉「昼/夜/面板切档都无图」并带反向对照（注入旧规则必须当场量到图）——36 项全过。
  历史留档（已被上面推翻）：原来 `.view.cx` 铺图，`::before` 压雾＋三枚柔光斑，`::after` 垫雪地返光，夜换夜图。
- **两张图的来历**：Pexels 10749650（结霜云杉近景，**Pexels License**，不是 CC0），
  压灰阶 → 把明暗**压到很窄一段**（昼 .93±.21、夜 .15±.25）→ 高斯糊
  （昼 8px／夜 7px）。⚠ 只调亮度不行：暗部仍是一团灰，读作脏云；
  糊少了就成了「贴了一张照片」。生成脚本 `_scratch/gen_chat_snow_bg.cjs`
  （底版在 `assets/winter/_src/`，出处与授权记在 assets/winter/README.md 〇bis）。
  两张都已进 `sw.js` 的 `SHELL`。
- **气泡**：只在「说话的气泡」上生效
  （`:is(:not(.pic)…:not(.stk):not(.askc):not(.cr-list))`——图片/语音/占卜/字卡/待答/
  撤回那几类各有各的底与角标，一起染会把图气泡的白纸底换成气泡色）：
  半透底 ＋ `backdrop-filter: blur(12px)` ＋ 顶上一道霜光。
  **用户自选的气泡色仍作数**（只被调成半透，色相不动）——量具 D 节。
  ⚠ **气泡角上那枚 11px 雪花 2026-11-22 整条退场**（用户圈了三处气泡角：「帮我把默认气泡上
  的雪花删掉」）。旧版是 `.msg-bubble::after` 右上角 `-5px` 的 `snowflake-ornate` 遮罩
  （昼 .30／夜 .46）。**别再加回气泡上**——霜玻璃的质感由半透底＋白边＋`backdrop-filter`
  撑着，角标只会读成气泡边上多了一粒脏点。日期那一行两侧的小雪花是另一处，用户没点，保留。
- **顶栏也吃这套**：`.cx-fab`／`.cx-name` 加白霜边与光、`.cx-ava` 一圈白晕（昼亮夜淡），
  底仍是 `--chrome-*`，材质三档照旧由用户挑。
- **外框用 inset 阴影，不用 border**：border 会把每颗气泡撑大 2px，长对话整列宽度就歪了。
  ⚠ **2026-11-28 最终定稿：默认档（不用天气主题／无天气）连 1px 环都不画。**
  来龙去脉（三改三反，别再重走）：用户报「联系人白气泡没有外框」→ 纯白环改淡墨 `.12`（看不见）
  → 提到 `.28`（看得见）→ 用户「默认气泡有墨环更丑，删掉」→ 换回纯白环
  → 用户「**我的气泡还是有墨环，联系人的没有了**」。真相：**同一层 1px 环叠在灰底（我）上是明显白边、
  叠在白底（TA）上完全隐形**，只要留环两枚就永远不一致。所以默认档把环和顶部 1px 白线整条删掉，
  `box-shadow` 只剩 `inset 0 -10px 16px -10px` 底部霜光 ＋ `0 3px 16px` 外阴影，靠底色（TA 白／我灰）分层。
  ⚠ **默认档不许再加任何 `inset 0 0 0 1px` 环**（纯白、`.12`、`.28` 全部否决过）；
  量具 `hasAnyRing()` 守「默认档无环」，反向注入任意 1px 环必须抓到。
  天气主题档另算：v147 各档保留自己的淡墨环（浅底 `.28`、雷雨浅环 `.42`）；`none` 档用一条覆盖规则去掉环。
  夜里那条浅环保留（深底上不留环气泡会糊）。
- **两处让路**：`html[data-bg="user"]`（用户整站背景照）、`.deco-cx`（TA 换过这一场背景）
  时都不铺雪景。
- 顺带：头像外圈白晕、日期那行左右各一枚小雪花（`.chat-day span::before/::after`）、
  底栏两枚胶囊里面那一圈白边。灰色阶一动没动，冰蓝仍只留给状态位。
- 量具 `tools/_smoke_snow_theme.cjs`（33 项：原样无景无模糊、雪天昼图＋两层雾＋气泡半透＋
  模糊＋**气泡角上无雪花（2026-11-22 起是反向对照）**＋顶栏霜边、图片气泡不被染、夜里换图＋
  白边 ≤.12、两处让路、自选气泡色仍作数、切回原样一层不留、面板入口两档当场生效并落盘、
  透明度滑杆 100/60/随主题三档、无脚本异常）；只截 `_shots/_snow_theme_{day,night}.png` 两张。
  ⚠ 用户 2026-11-21 看过一版「过程里堆了一堆候选图」：「你怎么搞这么多图片？我只让你做
  聊天页面的背景图片和气泡而已。」——调参别往仓里落候选图，只留最终两张判据。

## 2. 目录与职责

```
index.html          壳：只放容器、撕边滤镜 defs、脚本顺序
manifest.json       PWA 清单
sw.js               Service Worker：网络优先 + 离线回落（**别改回缓存优先**，开发期会吃到旧 JS）；
                    ⚠ `SHELL` 清单必须跟 index.html 引的脚本一一对应（见 §1「离线与壳缓存」）
icon.svg            图标
css/themes.css      外观变量（透光 / 夜色）：换肤只改这一层
css/muse.css        结构与零件（全站唯一的外观收口）：壳、顶栏、面板、按钮、弹层
css/muse-views.css  页面排法：聊天 / 写信 / 抽字卡 / 占卜 / 字卡库 / 抽屉
css/winter.css      季节层：冬天的变量与氛围（天、地、雪；霜角 2026-11-19 撤下）
js/seed.js          出厂字卡壳（2026-11-20 起出厂即空库：SEED_GROUPS 空数组，旧十一组降级为 SEED_RETIRED_GROUPS 退役清册，只给 ver7→8 迁移认卡用）＋ SEED_MISC（联系人状态卡，4 组分组册，不动）
js/divine.js        两副牌：塔罗 78 + 雷诺曼 40（只存牌名 + 一行牌意；牌面在 assets/divine/）
js/stickers.js      两块底栏面板的取数：表情包（四类）/ 拍一拍（动作库），只认「可用」的组
js/core.js          一棵树、取词口径、存档模型、字卡库的写入口、本机二进制
js/lang.js          语言（2026-11-21）：繁體显示层转换（XZ.lang：get/on/conv/norm/boot/set＋openLangPanel）；
                    观察器盯 body 的文本与 placeholder/title/aria-label、搜索反查归一、复制跟显示走。
                    见 §0「语言（繁體显示层）」；init 由 app.js boot 在 XZ.load() 之后调（XZ.lang.boot）
js/lang-table.js    简→繁转换表（**生成文件，别手改**）：OpenCC STCharacters/STPhrases 首个候选，
                    词组只留码点等长、身份映射只留「单字表会翻错」的；改口径走 _scratch/gen_lang_table.cjs
js/notify.js        桌面前台横幅 / 操作回执 toast / 后台系统通知（2026-11-18 照言字卡 deskpop 重排，见 §6b）
js/keepalive.js     后台保活：近无声静音 + MediaSession，让回复链在后台不被冻结（§5）
js/cardio.js        字卡库的进出口：认言字卡／mochi 全量／mochi 裸库／TXT／序字卡自家五种，出一家格式
js/media.js         语音录制、选图、存取本机字节（IndexedDB）
js/ask.js           问答：出题面板、题卡卡面、到点作答与补答
js/glyph.js         抽字符内核（2026-11-19，同日换池＋改名）：出厂字符池（XZ.GLYPHS 十册 114 枚＝**每枚一枚 emoji ＋ 英文词 ＋ 中文名 ＋ 一句寓意**，2026-11-20 三批扩池 54→72→90→114；字母 SVG 六版全废，图案只剩 emoji）、纯随机抽取（glyphPick/Draw/TaDraw/Tick）、**不分说法**（glyphNote 只在重复时给一句；「没控制住」那套已作废）、账本懒补厂（glyphRoot，含 TA 按天额度 taLeft）、旧字池键清理、改名迁移表 XZ.GLYPH_ALIAS、统计（glyphStatsOf）
js/box.js           周边内核（2026-11-19 抽盲盒起家；2026-11-21 四渠道）：用户自建枚池（boxPool：图走本机 IDB、boxAdd/Set/Del 上限 24）、池内均匀抽取（boxPick/Draw/TaDraw/Tick）、两档说法（boxNote）、按人集邮账（boxes，glyphRoot 同形）、统计（boxStatsOf）；**四渠道**（§4c）：店池 SHOP_GOODS／网店 ONLINE_GOODS／定制品类 CUSTOM_CATS、小票账 buyBook（by＋src）、我的入手 storeBuyMe/onlineOrder/customOrder/orderOpen、TA 的手 shopTick＋buyTick（网购/定制钟＋订单结算）
js/view-chuanxun.js 聊天页（主页）：头像压头图、顶栏两枚浮钮、底栏两行
js/gift-panel.js   商场共用控制器：清单／详情／我的商品／礼物柜／批量购买，聊天面板与独立页共用
js/view-shop.js    商场独立页（#/shop）：专用顶栏、收件人与余额，只套页面壳，不复制商品逻辑
js/view-letter.js   信箱页：稿纸 + 封寄 + 分册 chips + 信箱列表（寄出只排回信时刻；读信/回信/删除交给 core 的 openLetterSheet）
js/view-xinxun.js   占卜页（塔罗 / 雷诺曼 ＋ 谁来抽 ＋ 抽几张，`#/divine`）：洗牌 → 摊 12 张暗牌 → 手指翻牌 → 纯文字牌意结果页；同文件里还有整页「历史记录」（展开牌意／删／清空）与整页「牌意」图鉴（118 张可搜）。⚠ 文件名是历史遗留，2026-11-19 抽字卡整页退场后只剩占卜（整页代码挪去 `_retired/js/view-xinxun-page.js`）
js/view-glyph.js    抽字符页（#/glyph）：头卡（今日额度＋「抽一枚字符」洗牌翻卡＋寓意摊开）＋ 十册集邮册（字格四态，图案＋英文词）＋总览条（页尾带 TA 的按天额度一句）
js/view-box.js      周边页（#/box，2026-11-21 四渠道重排）：七枚页签＝逛周边店（货架买断＋TA 小票）／抽赏（原「今日」：额度/付款/拆一枚/连拆/指定赏）／线上购买（目录下单＋在途包裹＋拆包裹）／定制（品类＋要求＋制作费表单）／我抽 TA／TA 抽我／杂物；小票账与订单画法在「四渠道」注释块（recRow/myOrderRow/taOrderRow/openRec 共用）
js/view-cards.js    字卡库页（#/cards）：两本书、组详情、导入导出
js/view-profile.js  联系人主页（#/profile）：点头像进去的那一整页（大头像/名字/此刻/五枚页签就地换面板；顶栏只剩左 × 与右日历——玩卡那排 2026-11-20 夜整块撤掉，抽周边页 #/box 从抽屉顶栏进；独立整页、不嵌面板、不挂 document 监听；虚拟精神体 2026-11-20 晚改走聊天页长按头像；装扮权限 2026-11-19 搬进抽屉，不占这一排）
js/spirit.js        虚拟精神体内核（2026-11-20；文案口径 2026-11-21 见上条；日定场/窝/观察册 2026-11-29 见本节）：七类语境池（显现/联动/领地/互动/情绪/离合/双向）＋4 档神态（名字走身体说法：半阖/呼噜/偏头/立尾）；XZ.Spirit.scene/line/mood 现场随机构建（XZ.pick 同口径），`scene(cid,{daily:true})` 走日定场（当天的底落 data.spirit[cid].day，句子仍现抽）；`state/bias` 把真实关系状态偏置成权重；`nestOf` 从信/礼物/通话/纪念日现读现排；`seenOf/seenMark` 记观察册；`histTrend` 报跨天变化；catG/catSVG/pairSVG 按神态改眼型/耳位/尾形/实体化、颜色取用户设定（圆萌坐猫：大头小身＋粉内耳＋圆瞳高光＋无描边纯色块，双猫同框 .82/.58）；MUTUAL 互动池带 {a}/{b} 占位；我的猫设定存 data.spirit[cid].me（cfgMe/setCfgMe），TA 的猫存 data.spirit[cid]（load 白名单已登记），跟 misc.status 硬隔开
js/view-spirit.js   虚拟精神体页（#/spirit?cid=c0）：一整页看两位精神体：TA 的猫＋我的猫双猫同框（显现卡＋观察三行＋两条随机语境）；2026-11-29 起走日定场，下面加「窝」（真实账本里的信/礼物/通话/纪念日，点一件只报事实）与「观察册」（偶遇四类 + 三形态的计数），历史页顶上有跨天变化一行；顶栏「‹」走 `XZ.back('home')`＝回上一页（**不再**写死 `#/profile`——入口只有聊天页长按头像这一处）；设定面板整页壳、顶部两枚页签切 TA 的猫/我的猫（色卡＋自由取色＋花纹四档各一份）；不写 misc、不挂 document 随机钟
js/boot.js          开屏「窗景」：固定白室内（窗/帘/台）＋窗外**用户自己传的照片**（2026-11-24 十五改：内置霜枝景撤掉，settings.bootPic 存 'idb:bootbg-…'，没传＝一片天光）＋玻璃凝雾＋两层飘雪＋每天一句（HI 25 句按日期取模）浮在窗下；量具钩 XZ.splash.hi()/pic()/flakes()/again()；字的家＝聊天页公告卡 showHello()（×＋3s 自关）
js/app.js           路由、弹层、抽屉、设置面、联系人主页入口（openProfile）、两册字卡库入口（openCardLib）、状态字卡库（openMiscLib）、聊天统计（openChatStats）与通话记录（openCallLog）
设计稿/风格/         第一轮：四页旧结构的风格稿（历史留档）
设计稿/方案/         第二轮：三页新结构的四套方案稿（都被否了，留在那儿当参考）
设计稿/UI/           第三轮：九套 UI 参考稿（A–K；H「灯下信物」已落地，img/ 是它用的四张新图）
_retired/js|tools/   退场功能的代码与 demo（时讯、音讯、后台保活、在线版、柜台首页、抽字卡整页）
_retired/css/       被 muse 层取代的旧样式层（base/views/chat/texture/glass）
_shots/probe.cjs     本地验收：逐页截图 + 走一遍回复链 + 收集控制台异常
_shots/audit.cjs    版式体检：逐页逐层量版式（溢出 / 压字 / 没居中 / 缺返回键）
_shots/contrast.cjs 对比度体检：四个主题各过一遍
tools/_blue_audit.cjs 漏蓝体检：逐页扒颜色按蓝味排（改完颜色跑这个）
tools/_chrome_audit.cjs 外框体检：逐页量顶栏/容器/卡片/圆角/影（改版式跑这个）
tools/_parts_audit.cjs 零件统一度：按角色分档量「同一个零件有几种规格」（改零件跑这个）
tools/_protagonist_audit.cjs 首屏主角审计：逐页量主角卡的圆角/内距/影/位置（改页面结构跑这个）
tools/_skeleton_audit.cjs 骨架对照：逐页摊开「开头那几块是什么、怎么排」（改页面结构跑这个）
tools/_font_check.cjs 字体实测：报每处**实际渲染用的字**（改字体栈跑这个）
tools/_token_audit.cjs 影与线守卫：css 里不许再有硬编码的影与线
tools/_to_gray.cjs    去色相但不改明度：把带蓝的色换成同亮度的灰
tools/_snow_ab.cjs    雪去不去蓝的对照图（白天/夜里 × 冰蓝/银灰）
_shots/scroll_follow.cjs 贴底量具：量 gap = scrollHeight-clientHeight-scrollTop（带反向对照）
tools/_smoke_no_flicker.cjs 发送不闪屏：量 DOM 重建次数（带反向对照）
tools/_smoke_deskpop.cjs 桌面前台弹窗：当前会话不弹／别的会话弹并直达／走进即收／同 uid 一行／回执走 toast／让路与清洗（带反向对照）
tools/_smoke_media_size.cjs 图片/表情包两档大小：量实际渲染 110/220 + 面积比 4 倍（带反向对照）
tools/_smoke_profile_status.cjs 联系人主页＋状态字卡库：删掉的签名/今日一句、头像点开跳页、状态抽取与库隔离（带反向对照）
tools/_smoke_status_groups.cjs 状态字卡库（2026-11-20 来源/归属重排；同日晚三改）：系统预设 4 组 20 句只读＋逐句停用＋总闸、我的添加按公用/专属两本书、组内建/改名/删/增删改卡、专属只给这一位抽、抽取池合并去重、来源/归属页签可用张数、预设立组本组全关/全开、空池提示与「换一个」保留旧状态、重开面板回到上次来源/归属/分组、老档平铺升「常用」、拆档（删句回填停用/另加搬我的添加/改名留下/删空关总闸）、硬隔离（50 项带反向对照）
tools/_smoke_dl_lib.cjs 日程字卡库（2026-11-18；2026-11-20 三层标签重排；同日晚三改）：抽屉入口、整页壳、分类/来源/归属三层标签、分类页签可用张数、系统预设只读并带总闸/逐句开关/本类全关全开、自添按公用/专属两本书与分组落账、建组/改名/删组/删卡、点文字改一句、空池提示与「换一条」不生成空日程、重开面板回到上次分类/来源/归属/分组、系统预设＋公用＋专属合并抽取、公用对每位联系人都抽得到、硬隔离、刷新持久、联系人主页旧按钮已删、文案「日程」不写「日常」、老档 dlCustom 迁「常用」、dlPreset 开关刷新持久（44 项带反向对照；还实抓过 load 白名单漏 dlCustom/dailylife/gifts 的刷新即丢）
tools/_smoke_avatar_refresh.cjs 换头像后已渲染的旧消息跟着换：量气泡旁的 img/svg（带反向对照）
tools/_smoke_typing_order.cjs 「正在输入」三点永远在列表最末：typing 期间落新话也不许被压在上面（带反向对照）
tools/run_all.cjs 全量回归 runner（2026-11-19）：`node tools/run_all.cjs` 一键按序跑全部 `_smoke_*`（数目动态数，现 82 个）。
                  自动起/复用 8766（复用前验它服务的是本项目；自起端口那批照旧自己起）；
                  逐个计时、汇总红绿、log 落 `_scratch/run_all/`（另有 history.log 与 last.json）。
                  **判红不只看退出码**——bank_migrate/deskpop/gesture_page/mail_tools/no_flicker/
                  notify_click/profile_letter/quote_style 这 8 个没接退出码（退出恒 0），runner 数输出里的
                  `FAIL` 行，一条 PASS 都没有也判红（防脚本起不来静默绿）。
                  **自绑 8766 的量具**（quote_style 这支：node createServer().listen(8766)）与共享 server 撞口——
                  runner 自己起 server 时先杀共享 server 让路、跑完再站回来；
                  8766 被外部 dev server 占着时标 ⊘ **跳过、不算红**（外部进程让不了路）。
                  单量具超时默认 300s，超时 `taskkill /T` 整棵杀（chrome 是孙进程）。
                  `--only msg,quote` / `--skip pl,mail` 按文件名子串挑，`--timeout=600`，`--list` 只列名单。
                  改版前先跑一遍它。首轮全量（2026-11-20）实抓 5 支陈旧量具（quote_style 端口撞／
                  poke_say 撤回行旧文案／poke_prob 还在调已删的 XZ.pokeRoll／draw_themes 第 5 节还查退场的
                  抽字卡整页／mail_proactive 还断言默认档落指针行），全部按现状改回——量具跟应用同日改口径，
                  **漏更的那支就是全量跑出来红的那支**。
                  ⚠ 同日第二轮又抓到三支（**别的线改的，量具没跟上**）：bank_migrate 断言的周边门铃
                  文案还写「从自己的余额付了」，应用侧已改成「用 TA 的余额付了」（ta 卡只过第一刀，
                  仍是「从自己的余额付了」）——两族断言要分开写；daily_msg 找的页签名还写「动态」，
                  应用侧已改成「状态」；box 的 `g.log.length === 3` 按绝对条数钉，后台 30 秒的
                  boxTick 顺手插一笔就假红——**改按增量比**。
tools/_smoke_poke_avatar.cjs 聊天页点 TA 头像开拍一拍：只开不关 / 我那枚与顶栏那枚不受牵连（带反向对照）
tools/_smoke_msg_menu.cjs 长按消息菜单：复制/引用/撤回/删除（删除按设置开关）、引用条与引用块、红包卡例外、程序滚动不收菜单（45 项，全带反向对照）
tools/_smoke_notify_click.cjs 通知一致性（2026-11-19）：别会话来消息弹横幅、点头条切到那一位（openChat）、同页不同会话照弹、旧 action 反向对照、真实 asSpeak 落库（13 项带反向对照；自起 8766）
tools/_smoke_gesture_page.cjs 手势与页面（2026-11-19）：长按期间整表重建 row detach → 菜单按 msg id 找回（不钉左上角）、切页 confirmClose 当「再想想」收掉（9 项，两案都带撤销修复反向对照；自起 8766）
tools/_smoke_mail_proactive.cjs 信箱机制：出厂口径、按人各一条钟、过期不补发、分册与计数、组信池、夹图、回信归属、当面摊开（82 项，多条反向对照；2026-11-20 接 letterMode 四档：fresh 统一开 chat 档测指针行，[2] 里钉「page 档不落行／chat 档照旧落」反向对照——旧断言写的是默认档落行，四档改制后漏更被抓红）
tools/_smoke_ta_gender.cjs 称呼（性别）：默认中性 TA、三枚胶囊、跟着换 / 正文与预览一个字不动 / 老档兼容（带反向对照）
tools/_smoke_reply_odds.cjs 回话概率五组（2026-11-19 照言字卡补）：面板新行与出厂值、引用（=100 带块/=0 不挂/撤回跳过）、撤回与补发、已读不回（保底必回/两枚 100 保底让开/连击换小注/stray 优先/quick 不掷）、主动开口（首拍只排期/定值条数/pct=0/on=false/过期/stale/asAt 白名单持久/池空）（32 项，全带反向对照）
tools/_smoke_card_recall.cjs 撤字卡（2026-11-20，言字卡 cardRetracted 同口径）：XZ.rcSegsOf 拆卡尺（硬断/软断/碎片/单段）、XZ.liveTextOf、XZ.revokeCards（1~3 张·下标不重叠·m.text 不动·单段/图片/全撤光返回 0）、自动链多卡气泡只撤几张（气泡原地·不落 revoke 行）、尾部「撤回了 N 张字卡」折叠钮（真鼠标点开/收起、逐张「（已撤回）」）、msgKey 带 cardRetracted、单卡与媒体退回整条撤、取词口径（导出只给余下的卡/全撤光占位/没撤过逐字不变）、刷新持久与单卡自带句读仍撤卡（43 项全带反向对照）
tools/_smoke_ts_attach.cjs 图文并发（2026-11-19 照言字卡 tsEnabled 补）：表情包面板三档（自动/插入/直发·chip 循环·本机持久·2026-11-20 模式钮搬顶栏＋文字两档）、附件条（连点攒图·单摘×·全部移除·图文同一条气泡·with-txt 渲染·导出行）、TA 侧附带（XZ.tsAttach：先图片后表情包/一条一种/张数区间/池空跳过/开关反向）、回话链接线与「整条换优先」反向（30 项，全带反向对照；自起 8794；造局面段须自建**主字卡组**——出厂即空库后 plan 空会走 mediaReply 顶掉正文断言）
tools/_smoke_stk_mine.cjs 表情包面板 2026-11-20 三改：顶栏模式钮＋文字两档（直发/填入·fillTextToInput 空格隔词·两枚记忆互不串）、混排表情包 110 档（with-txt:not(.photo) 回 110×1/1·photo 不波及·单发 110 不回退）、「我的」书（三本书/空书不弹回/管理器建组改组名删组添卡删卡/TA 池不认 mine/架子认书/导出导入 mine 格/load 白名单刷新不丢）（41 项；自起 8795）
tools/_smoke_stk_fav.cjs 表情收纳（2026-11-19 两改）：【喜欢】概率接线（旧键作废·跨架子查重·只让喜欢不让上一屉）、【想收到】两模式抽取（chip 只开视图·我自己抽＝短拍当场落屉·请 TA 抽＝静候 3 秒＋答应概率拒绝回话不落账·三类各自冷却·by 记谁抽的·刷新持久）（41 项，全带反向对照；自起 8793）
tools/_smoke_cd_draw.cjs 字卡抽屉随机抽取四屉×两种模式（2026-11-19 照表情包【想收到】改制；2026-11-21 池子并口改判）：四枚按钮、四屉同一口「公用＋专属」主字卡池（含两本书都进池／别位专属·停用组·非主字卡类不进池的反向对照）、点开只出模式钮、我自己抽短拍、请 TA 抽静候 3 秒·答应与拒绝（概率钉 0/100）·拒绝不落账不消费冷却、跨屉去重、四屉各自 10 分钟冷却互不牵连、静候中收起不消费、整屉覆盖、屉里点一张发进聊天、翻回自己的库、空池指路、刷新持久与 load 白名单源头反向（36 项全带反向对照；自起 8796）
tools/_smoke_group.cjs 群聊（2026-11-21，言字卡 chats.js 同款伪联系人模型）：抽屉「＋新的」选择行建群（UI 全程真点）、群头像成员拼格（单聊反向无拼格）、群回话署名（.msg-sender＋成员头像；单聊反向无署名）、push 自动署名与显式 sender 优先（system 行不署名）、拍一拍成员（面板抬头写成员名·m.pokeWho·被拍者回话）、群编辑器（改名/拉人踢人落系统行/全不勾 toast 拦）、闸门（群页通话钮隐藏·抽屉无装扮权限行·齿轮无回复设置与通话设置行·长按头像不进精神体·信箱 chips 无群；单聊反向钮都在）、成员被删留快照（memberName 念快照名·默认人形·pickSpeaker 不再掷）、刷新持久（kind/members/消息 sender 都在）、导出署成员名、删群干净（39 项，全带反向对照；用 8766）
tools/_smoke_layer_keys.cjs 层与手感（2026-11-19 v20）：Esc 关最上层（抽屉/整页弹层/层栈先关最上面）、焦点进层/归还、Tab 焦点陷阱、切页滚动位置记忆（聊天页不还原）、按下有回音（16 项全带反向对照；自起 8781）
tools/_smoke_call.cjs   通话机制（2026-11-20 照言字卡收口；2026-11-21 补刷新不断话＋按人各一本＋视频档恢复＋通话自动播报，同日晚两档全屏零自发）：
                    设置层出厂/夹界/拉平/恢复出厂/刷新持久、设置面板改一格整面回真值、四档骰子逐档钉死＋结算文案六分型、
                    语音档说话只进 rec.lines 不进聊天（反向）、接通问候语音行与概率 0 反向、自动挂断快档、呼叫中挂断＝取消、
                    来电三路＋视频来电钉档＋总闸关反向＋通话中不叠第二通反向＋收口重排、通话记录页筛选与摊开、
                    F 刷新不断话（活标记/心跳、同标签刷新接回＝同一通＋计时接着走＋不重念问候、挂断结算带全程时长、
                    关掉开关反向＝收口 drop 且时长按心跳补 ≈1.2 秒、孤儿标记扫掉）、
                    G 按人各一本（播种互不串/跟随反向/机制吃按人骰子/来电排期按人/面板谁的账 chips＋单独设置开关/刷新持久）、
                    C4/J 两档全屏零自发（语音 3.8 秒零消息零字幕零记录·视频 4.2 秒零消息·切回语音也不冒）＋
  H 程序口 `XZ.openCall()` 直打语音（不摊菜单）＋视频小框掷签（stub Math.random 钉中：消息进聊天＋记录＋字幕）＋问候语音条进聊天＋
  I 自动播报（问候三句进队·声音开关翻态与停念·点字幕跳过·互切键回归）＋
  M 顶栏通话菜单（落两枚·只有矢量图无字·竖排在话筒正下方右缘对齐同尺寸·点视频/语音各进对应档·
  四条收起路·小窗点话筒＝叫回而不摊菜单）＋
  K 表情徽（接通即亮·TA 的话换说池一档）
  ＋视频布局（头像 260>118·消息流可见·流顶≥舞台底不重叠·我的/TA 的气泡即时滚入·切回语音流收起而徽还在）＋
  L 聊天页顶栏视频通话态（vcall·头像 60→96·徽亮·两处表情同源·列表内距≥顶栏·不透明底·挂断恢复）＋
  接回不响铃三条路径）
  ＋N 通话里的动静两档（2026-11-28：出厂 boost＋夹界白名单、增频 1 秒档三落（聊天＋记录＋字幕）、通话中 asTick reason:'call' 且不双落、挂断恢复开口、通话中切档双向生效、面板 seg 切档收区间行、模式中心第六页可切；旧「零自发」段一律显式钉 chatMode:'decor' 才照测，播种处整场 settings.rcProb=0 防补发撞窗）。
  「可用」＝组没停用、分类是主字卡、并且这一位从那本书取得到（见 §11）。
- **状态卡走另一本账**：`data.misc.status` 是「我的添加」的组册
  `[{id,name,cards,scope,contactId?}]`；`scope: public` 每位联系人的「此刻」都抽得到，
  `own` 只给 `contactId` 那位（2026-11-20 用户口径：跟 mochi 一样要有「公用／专属」tag）。
  **系统预设不在存档里**：卡片本体永远是 `SEED_MISC`（4 组 20 句），存档只记
  `data.misc.statusPreset = { use, off:{gid:[句]}, names:{gid:名} }`——只读、可逐句停用、
  可整册关掉、可保留老档改过的组名（`presetVer` 是拆档完成标记）。
  页面只走 `XZ.miscPreset / miscPresetGroups / miscPresetSet / miscPresetCardSet / miscPresetGroupSet`、
  `XZ.miscGroups / miscGroupsOf / miscGroup / miscGroupCards / miscNewGroup(kind,name,scope) /
  miscSetGroup / miscDelGroup / miscAdd(kind,lines,gid) / miscSetAt / miscDelAt`；
  `miscCards / miscSet / miscDel` 的旧平铺签名只作用于我的添加，别在页面里直接翻 `data.misc`。
  抽一张走 `XZ.pickMisc(kind,gid,cid)`——池子是 `XZ.miscPool(kind,cid)`：预设里没关掉的
  ＋ 这一位抽得到的我的组，按原文去重；钉到某一位走 `XZ.rollStatus(cid)`，读走 `XZ.statusOf(cid)`，
  空态文案走 `XZ.miscHas`。
  它跟 `data.groups` 那两本书**硬隔离**：`XZ.pool` 不读它、`cardCount` 不算它，TA 回话永远抽不到状态卡。
  老档拆档在 load 的 `migrateMiscLegacy`（只跑一次）：出厂组按 id 认出来 → 删掉的句子回填成 off、
  改过的组名进 names、组里用户另加的句子搬进我的添加（公用）；v6 平铺 `string[]` 收进我的添加「常用」；
  整册被删空 → 预设总闸 `use:false`（目录还在，可以再打开）。
- **写入只走 `XZ.push`（聊天消息）/ `XZ.letters()`（信件）/ `XZ.data.xinxun`（牌），
  字卡库的增删改走 `XZ.newGroup / setGroup / delGroup / addCards / setCard / delCard`**，
  写完整调 `XZ.touch()`（存 + 通知各页重画）。页面不直接改 `data.groups`。
- **列库（把自己能挑的字卡摆出来）走 `XZ.libGroups()`**：字卡抽屉用。
  它只回答「这一位能挑哪些组」，不回答「TA 抽不抽得到」——那枚是 `XZ.groupUsable`。
  两个口径别混：停用的组卡还在库里，就还能翻出来发。
- **媒体字节不进 `data`**：语音与图片放本机 IndexedDB（`XZ.idbSet` / `XZ.idbGet`），
  消息里只留一把钥匙（`media`）。localStorage 存不下几十张图。
- **落盘分层与节奏（2026-11-18 优化批）**：
  - **pics 另住一只键**（`xuzika-pics`，即 `XZ.PICS_KEY`）：主档 stringify 前把
    `profile.pics` 摘出去（背景照那串 dataURL 上限 1.2M 字符），pics 只在真动过
    （`setPic / picGalAdd / picGalDel`，都自带 `picsDirty` 标）时才写。
    load 先合主档老份、再让 pics 键盖上；主档里还躺着老份而键不在（旧档/整档导入）
    → `picsDirty` 一次性迁移。**pics 键写不成时主档别动**——别亲手盖掉唯一一份。
    整档导入/清空（app.js）要同步摘掉这只键，别让本机旧图盖住新档。
  - **`XZ.save` 仍是 120ms 尾随防抖**，但 30 秒的钟不再空转落盘：`mailTick` 只在
    真改了账（排钟/拨钟/投了信）时才 `save`；闲着的那几十拍一个字节都不写。
  - **pagehide 兜底**（app.js boot 里挂）：关页/刷新前若还挂着防抖（`XZ.savePending()`）
    就 `XZ.flush()`——发完最后一句话 120ms 内关标签，那条不再丢。
    ⚠ **必须先判 savePending**：无条件 flush 会把别人刚写进 localStorage 的档盖掉
    （量具注档就是这么被吃掉的，daily_msg 实抓过一次）。
  - **三本账封顶**：信件超 800 删最旧 200（与 msgs 600 同款「删一批」口径，写入口
    core.js `mailDeliver` 与 view-letter 封寄各一道）；dailyLog 超 400 块删最旧 100；
    礼物册子（新的在前）超 400 件让出最旧 100 件。
  - **IDB 打开失败不缓存**那枚 rejected promise（`db()` 里失败即丢、下次重开）；
    `js/media.js` 的 `idbOK` 全局熔断已撤——**按张失败**，一张存不进只退这一张
    inline，别让一次瞬时配额把整台判成「本机存不下」、之后 base64 全进 data。
  - ⚠ **新加 `data.*` 的桶必须登记进 `XZ.load` 的接档白名单**（core.js 那只
    `['me','settings',…,'dailylife','dlCustom','dlLib','dlPreset','gifts']` 数组）：persist 写的是整棵
    `XZ.data`，load 只按白名单接——桶不在名单上，存档写进去了，读档时整桶扔掉，
    **刷新即丢**。2026-11-18 `_smoke_dl_lib` 实抓：`dlCustom/dailylife/gifts` 一直漏着，
    自添日程卡、日程历史、礼物册刷新全没。
  - **`XZ.media.url` 带 key→objectURL 缓存**（上限 200，满了回收最旧）：
    整表重画/反复点播不再每次新开一个永不回收的 blob URL。
- 头像压到 240px 存 dataURL。
- **两个人，两边对称**：TA 的头像/昵称/一句话挂 `contacts[i] = { name, sign, avatar }`，
  「我」在这本聊天里的那套挂同一个联系人的 `me = { name, avatar }`——
  按会话各存一份（2026-11-17 用户要求：能换 TA 的地方也要能换自己）。
  读只走 `XZ.meOf(cid) / XZ.meHTML(cid) / XZ.meName(cid)`，别在页面里自己拼。
  `me` 空着就是默认：人形矢量头像 + 称呼「我」。
  **默认头像不是文字首字**：`.mav` 里画的是 `XZ.face()` 那枚人形 path。
  两边**同一枚、同一种颜色**——谁说的话靠左右与气泡深浅分（我中性浅灰、TA 白），
  别给我这边换底色（试过雾蓝，用户 2026-11-17：「我的头像矢量图是蓝色的，莫名其妙」）。
- **称呼（性别，2026-11-18 照言字卡）**：`contacts[i].gender = 'he' | 'she' | ''`，
  **空串＝没设置＝全站写中性的「TA」**（用户口径：「没有设置就默认为 ta」）。
  面板在联系人编辑页（新建＋编辑同一个 `XZ.openContactEditor`）的「称呼」那一格，
  三枚单选：他／她／不设置（TA），类名 `.ta-gender`，按钮带 `data-ta-gender`。
  - **取词只有一处**：`XZ.taGenderOf / XZ.taWordOf / XZ.taWord`（core.js）。
    文本要整句换用 `XZ.ta(text, cid)`；页面里**写死在文案里**的「TA／他」不逐个改字符串——
    由 `XZ.taPaint(root, cid)` 在**进 DOM 那一刻**按文本节点换，原文记在 WeakMap 里，
    从原文重算 ⇒ 不设置→他→她 来回切都回得去（`MutationObserver` 挂在 `#app` 上兜后到的弹层/抽屉）。
  - **正文一个字都不许换**：`.msg / .msg-bubble / .askc / .xn-card / .cd-card / #libBody / .lt-scroll /
    .letter-full` 与输入件都在 `TA_SKIP` 里——那是用户写的和 TA 说的话。
    `.ta-gender` 那两枚「他／她」本身也跳过（换了档钮就没了）。
  - 换人／改称呼之后，屏上那批旧节点不会整页重画：`app.js` 的 boot 里按「称呼变了没」
    补一发整壳 `taPaint`（没变就一个字都不碰，热路径不做无用遍历）。
  - 旁白那种**当场算出来**的句子（`ask.js` 的「TA 没答上来」那批）走 `tw()`＝`XZ.ta`，
    不进存档，所以换字不违反「原文不动」。
  - ⚠ 副标题别写「换一位 TA」这类带人称的短句：设了称呼会变成「换一位她」，读着别扭。
- **图片都是用户自己上传的**：`profile.pics = { bg, chuanxun, letter, xinxun }`，存本机 dataURL。
  **像素按「这张图铺多大」给，不是一个常数**（2026-11-18 用户报「背景图很模糊」）：
  `XZ.picPx(key)` 取视口物理长边 —— `bg` / `chuanxun` 下限 1600/1400、封顶 2560，
  其余配图 1080；编码优先 WebP 0.9（`toDataURL` 前缀验一次，旧 Safari 回落 JPEG 0.92），
  缩图时 `imageSmoothingQuality='high'`，base64 超 1.2M 字符再退一档质量。
  旧口径是背景 1280 / 配图 720 + JPEG 0.82：在 3 倍屏上要放大 2~3.6 倍，糊成网格。
  设置里可换。没有图时用柔色渐变占位，**别塞固定风景照**。
- **背景照有三条硬约定**（2026-11-18 用户报「上传了没应用」后补的，见 `_scratch/bggal.cjs`）：
  ① **壳不许再盖住它**。`css/muse.css` 里 `html[data-bg="user"] .app / .app::before` 两层都不铺底色——
     以前宽屏那套 `.app{background:var(--bg)}` 把 body 的照片严丝合缝压在下面，
     传完只有两侧桌面变色，聊天列纹丝不动（反向对照量出 center 仍是 rgb(238,239,239)）。
  ② **`pics.bgs` 是相册**：批量上传的图压进本机 IndexedDB，data 里只留 `idb:` 钥匙（最多 12 张），
     `pics.bgRef` 记「现在用哪张」，`pics.bg` 仍写当前那张的 dataURL（老口径不变）。
     换图只走 `XZ.picGalAdd / picGalUse / picGalDel`；`XZ.setPic` 改成**当场 flush**，
     存不下会弹「图换上了，但没存下」（`XZ.saveBad()`），别再让配额满了还装作存好。
  ③ **「聊天的图」挂在 `.chat-scroll` 上**（`html[data-cx="user"]` ＋ `--cx-img`）。
     v7 撤了顶端头图，这项设置一度完全没落点；现在只染聊天记录区，别的页各用各的。
- **聊天里的图片消息分两档，照言字卡**（2026-11-18）：表情包 110×110 `object-fit:contain`（不裁画面）、
  相册／字卡库「图片」220×220 `object-fit:cover`（裁满方框），面积比正好 4 倍。
  档位只在**发送时**写一次——`XZ.push(..., { kind:'image', imgKind:'sticker'|'image', ... })`：
  底栏「图片」按钮写真图档，表情包面板按组类目写（按钮上的 `data-kind`，来自 `g.cat`）；
  `bodyOf` 读 `imgKind` 决定挂不挂 `.msg-bubble.pic.photo`，**页面不许按源图尺寸自发推档**。
  老存档没有 `imgKind` 的按大档算（历史图片本来就是大图，不突然缩小）。
  ⚠ 别只写 CSS 不写发送端——两档都是同一个 `.msg-bubble.pic img`，没有 `imgKind` 就分不开。量具 `tools/_smoke_media_size.cjs`。
- **图片一律懒加载**（2026-11-19）：全站 6 处图片水合口——聊天页 `hydrateMedia`（正文图/引用缩略图/
  表情包格/盲盒礼物卡全走它）∶ view-box∶ view-cabinet∶ view-letter 两处 `img[data-ref]`∶
  view-cards `fillMedia`∶ app.js 装扮面板 dk-pool——都在 **src 赋值之前**挂 `img.loading='lazy' ＋
  img.decoding='async'`（属性晚于 src 就是摆设）：整表重画 120 条时屏外旧图不再抢着取字节解码。
  聊天盒是定值＋aspect-ratio＋`:not([src])` 呼吸占位，懒加载不跳版；inline dataURL 兜底的图
  （模板自带 src）不走水合口、照旧直出。量具无 `naturalWidth/complete` 断言，回归以 run_all 全绿为准。
- **顶栏上下位置＋隐藏（本机校准，2026-11-20）**：不同手机屏高度/刘海不同，聊天页顶栏
  （左「功能页」钮、右「通话」钮、中间头像＋名字）贴得太顶或太低时**各机各调**。
  两样都是**本机偏好不进 data**（stkSend 同一课，不随整档导出跑到别的机器）：
  · **位置** `localStorage['xuzika-cx-top']`（px 数字串，clamp **-20~160**，0＝摘键回落出厂；负向下限保证 APK 全屏时不会推进状态栏/挖孔），
    读写只走 `XZ.cxTopShift / cxTopShiftSet / cxTopShiftApply`（core 外、view-chuanxun 内，
    stkSendMode 那批旁边）；落点＝CSS 变量 `--cx-top-shift` 挂 **html** 上（applyLook 同手法），
    `.cx-hero` 的上内距与两枚 `.cx-fab` 的 top **一起吃它**——整条顶栏一起挪（用户定稿），
    20px 起跑线（muse-views.css `.cx-fab` 那段注释）不散。CSS 在 muse-views.css 末尾 **v37** 段。
  · **隐藏** `localStorage['xuzika-cx-hero']`（'1'/'0'），读写只走 `XZ.cxHeroHide / cxHeroHideSet /
    cxHeroPaint`（hero 就地拨 `.cx-hero--hide`＝display:none；与「翻历史淡出」的 `--dim` 正交）。
    隐藏后顶部中央留一枚很小的「⌄」浮标（`#cxHeroReveal`，模板里与 hero 是**兄弟不是子节点**，
    自带 `pointer-events:auto`——hero 是 none，cs-on 同一条课；`[hidden]` 要显式写
    `display:none`，不然被自己的 display:grid 盖掉）。⚠ **浮标是唯一回程**：左上抽屉钮是聊天页
    唯一的功能入口，藏干净了就再也开不了抽屉（零容忍一族）——别删浮标、别做滚动自动藏
    （滚动区顶上就是消息，手势必然打架）。
  · **调整态**（view-chuanxun mount 内 `openTopAdj`）：长按顶栏两枚圆钮（头像不在此列——
    2026-11-20 晚起长按头像＝打开虚拟精神体 `#/spirit?cid=…`，短按照旧进联系人主页；
    msgMenu 同族时序，
    8px slop、capture 层吞 click）或聊天美化「顶栏上下位置→去调一调」进入（不在聊天页时置
    `XZ.pendingTopAdj` 旗，mount 接旗开——pendingCompose 同款；出口 `XZ.cxTopAdjust`，
    cleanup 清）。屏底浮一条 `.cx-topadj` 滑杆条（msgMenu 同款挂 body、cleanup 收走；
    占 `.pl-float` 那个槽、z 高一档），**拖着钮走或拉杆都行**——拖动/拉杆只动现场
    （CSS 变量＋杆上读数），**松手/change 才落本机**（音量杆同一条课）；
    态里顶栏整个是把手，普通点击全吞（抽屉/名片/继续说都不响），「好了」/Esc 收工，
    条内「回到默认」清键、「隐藏顶栏」当场藏＋收条。
  · 消息区不用动：`.chat-list` 是 `justify-content:flex-end` 贴底排，顶栏藏掉后消息自然顶到上缘。
  · 量具 `tools/_smoke_cx_top.cjs`（**64 项带反向对照**；自起 8798）：
    出厂对齐/整条挪/夹取/刷新持久/隐藏与浮标真点/长按进态吞 click/态里点击全吞/拖动落存/
    杆两段落存/美化两入口/换页 cleanup/Esc。⚠ 量 rect 时先把鼠标停到空处——
    `.cx-fab:hover` 有 translateY(-1px) 且带 .14s 过渡，手停在钮上量出来的 top 差 1px。
- **顶栏底栏的材质与比例（2026-11-20，照用户两张参考图）**：聊天页那三件
  （两枚 `.cx-fab` ＋ 名字胶囊 `.cx-name`）与底栏两枚胶囊（`.composer-row` / `.cx-nav`）
  **不再各写底色**，一律吃一组令牌 `--chrome-bg / --chrome-line / --chrome-fg /
  --chrome-fg-2 / --chrome-chip / --chrome-blur`：
  · 令牌在 `css/themes.css` 的 `:root`（白天）与夜色两处给 **glass 档**的值；
    三档的覆盖在 `css/muse-views.css` 末尾 **v50** 段，靠 `html[data-chrome="…"]` 切：
    `glass`（出厂·霜白半透，照参考图）／`dark`（黑色半透明）／`solid`（改版前的实底）。
  · 读写只走 `XZ.chromeMat / chromeMatSet / chromeApply`（app.js，`applyTheme` 里补挂一发）；
    存在 `settings.chrome`（跟着存档走）。**脏值一律回落 glass**，老档缺键＝毛玻璃。
    入口＝聊天美化 →「整站」页签最末一行「顶栏底栏材质」三枚 seg（`#stChrome`）。
  · ⚠ 别再回到「半透就是错」那条：以前 `.cx-fab` 写死 `--solid` 是因为 70% 白底
    **透出底下聊天字**（2026-11-18 用户报「矢量图变透明了」）。现在既透又不碍读，
    靠的是 `backdrop-filter` 把底下的字**糊掉**——所以模糊浓度（22px）别往下调，
    调薄了就又回到透字；不支持 backdrop-filter 的浏览器由 v50 的 `@supports not`
    兜成 .92~.94 实色（宁可不像玻璃，也不能糊不了还半透）。
  · **尺寸也照图校过**：两枚钮 39（原 36）、头像 60（原 64）、钮内图标仍 19、
    线宽仍 1.7、两侧留白 21（原 14）、顶边仍 20。判据是两条与屏宽无关的比值：
    钮／头像 = 0.65（参考图 107/165）、图标／钮 ≈ 0.48；钮到屏边 = 0.54 个钮宽。
    头像一改，`muse-views.css` v44 那段 `.chat-list` 上内距（120 = 顶栏底 105 ＋ 15）
    要跟着算，不然第一枚日期胶囊会被压住——`_smoke_cx_top` 也钉着 `menuTop=20` / `heroPad=14`。
- **底栏面板高度＝长按底栏进调整态（2026-11-21，两轮用户口径：「我只是单纯的打开功能，为什么出现这个」→
  「长按底部栏还是无法打开可以调整功能页面长度的页面」）**：
  面板顶上那条小横杠（`#cxPanelGrip`，v69，拖着调六块面板共同上限 `--cx-panel-h`）原来**跟着开面板
  一起现身**，用户圈着它问这是什么。第一轮只把它藏起来、改成「长按打开着的面板才出现」，用户复测说
  **长按底栏（输入行／功能钮那排）没反应、而且看不到「可以调的页面」**——所以第二轮做成真正的调整态：
  · **常态不画**：`revealPanel` 不再 `gripPaint(true)`，单纯开面板（抽字卡／表情包／红包／礼物／外卖／
    问答／拍一拍六块都一样）看不见把手，也没有调整条。
  · **入口＝长按整个底栏 `.composer` 500ms**（msgMenu／顶栏调整态同族时序，8px slop；面板、输入行、
    功能钮那排都算「底栏」；**输入框不接**——选词是浏览器自己的长按语义）。触发后叫 `openPanAdj()`：
    屏底浮一条 **`.cx-panadj`**（**复用 `.cx-topadj` 那副形制**：滑杆＋读数＋回到默认/好了，class 同带
    `.cx-topadj`，只多一枚 `.cx-panadj` 记号；两条调整条互相关闭），拉杆当场改 `--cx-panel-h`
    （input 只动现场、change 才 `XZ.cxPanelSet` 落账），同时把面板顶上那枚把手请出来（`.adj` 小签
    「拖动调整面板高度」，开着面板时可直接拖）。
  · **没开面板时摊表情包面板当预览**（`panAdjAuto` 记号）——不然拖了杆什么也看不见，「好了」把它
    一并收回；用户中途自己开的别动。长按成的那一下 click 在 `.composer` capture 层吞掉（topAdj 同款）
    ——**吞 click 是硬要求**：字卡抽屉、表情包都是「点卡即发」，长按完松手不能算「点」。
    ⚠ 触屏长按 ~500ms 会冒原生 contextmenu、还可能派 pointercancel 掐掉计时——**非输入区的
    contextmenu 一律挡**（输入框留着粘贴/选词菜单），删了它就回到「长按没反应」。
  · Esc／「好了」收工，换页 cleanup（`closePanAdj`＋`clearBarPress`）一并收；点一下把手（没拖）也可收起把手。
  · 量具 `_scratch/_check_panel_grip.cjs`（24 项：常态不画／长按底栏出条+把手带签／吞 click＋普通点击
    照常／拉杆现场＋落账／好了不关用户面板／无面板自动预览并收回／输入框不接／Esc）。屏幕适配页那句
    指路（app.js `openScreenFit`）同步写成「长按底栏半秒」。

## 4. 随机节奏

- 聊天：`settings.replyMin ~ replyMax`（秒）之间等一次，然后按 `bubbles` 掷 1~N 条，条间 0.3~1 秒。
  **在途轮必须落盘补钟（2026-11-19，问答 dueAt 同一条课）**：回话钟是纯 setTimeout，
  刷新/切后台被杀/重开＝在途那一轮凭空消失——你发的话既没有回话也没有「对方已读不回」，
  整个断在半路（用户口径「发完消息切功能页回来，被截断了」）。排期时把
  `{cid, at, dice}` 写进 `data.cxReplyAt`（load 白名单单独接回，形状不干净一律丢），
  `app.js boot()` 在 `load()` 后调 `XZ.cxReplay()` 补掷——过点当场掷（回信语义不过宽限）、
  没到点等差值；`dice` 带这一轮本来的骰子资格（保底轮补钟也不掷）；落地后当场摘，
  别留脏钟让下次 boot 又补一轮。快档/快速档（两秒内落地）不作这份盘。
  量具 `tools/_repro_switch_truncate.cjs`（切页/刷新/补钟骰子 13 项）。
  **回话前先过「回不回」的闸，再掷「这一轮是什么形态」**（2026-11-19 照言字卡 rn 同口径；
  2026-11-28 删「话没说出口」`strayOn/strayProb` 后只剩已读不回一枚）：
  正常档到点**掷已读不回**（`rnOn` 开 · `rnProb` 20%），
  中了那一轮不写字、只落一行 system（「对方已读不回」；
  已读不回第 2 连击起按 `rnTipProb` 35% 换小注，四句照言字卡原文）。连击账只在内存
  （view-chuanxun 的 `noReplyStreak`，30 分钟窗；言字卡 `_rnStreak` 同口径），刷新归零不算丢账。
  **保底**：上一轮没回 → 这一轮骰子不掷、必回、等待压到 45 秒内；但 `rnProb`
  **亲手填到 100**（「我就要他不回」）＝保底当场让开（言字卡 `_silentForced` 同口径）。
  **quick 档不掷**（「让对方继续说」必答——点了没反应是零容忍一族）。闸过了才掷形态：
  `settings.pokeProb`（%，默认 10）中了就**不写字、拍你一下**，其余情况才走上面的气泡链。
  言字卡 `behavior.touchProb` 同口径——拍一拍是**换掉**这一轮，不是多加一条。
- **TA 的语气**（2026-11-19 照言字卡 `quoteProb/rcProb/rcRefix` 补，出厂 30／25／35）：
  · **引用**：一轮一次，掷中把「你最近一条可引的话」作为 `m.quote={from:'me',text,img?,inline?}` 挂在这批**第一条**
    上——`.msg-quote` 渲染本就不分边，`msgKey` 已含 quote（红线 #10 同族）。取载荷走 view-chuanxun
    的 `taQuoteOf`（白名单 `TA_QUOTABLE`：文字原文、图/语音 `[图片]/[语音]`、红包/礼物/占卜占位；
     题卡/字符等卡类与**撤回**跳过往前找，全都没了就不硬引）。
  · **引用里的图片缩略图**（2026-11-19，言字卡 `quote-thumb` 同款）：被引的是图时，`quotePayloadOf`
    把 `m.media`（**裸 key**，非 `idb:` 前缀）与 `m.inline`（file:// 兜底 dataURL）一并搬进 `m.quote.img/inline`；
    `quoteHTML` 按钥匙画 `.msg-quote.qimg > img.q-thumb[data-media]`，**复用 `bodyOf` 本体那条 `hydrateMedia`**
    从 IndexedDB 取字节填 src（有 inline 就直接当 src、hydrate 跳过）。⚠ `.msg-quote` 基础款是
    `-webkit-box + line-clamp`，塞 img 会被当竖排子项撑断，带图这支单挂 `.qimg` 换 flex（muse-views.css）。
    老档 `m.quote={from,text}` 无 img ⇒ 照旧画文字引用。量具 `tools/_smoke_quote_thumb.cjs`（11 项）。
  · **撤回与补发**：一批气泡落地后掷 `rcProb`，中了过 1.5~3.5 秒撤这条——**先撤字卡**
    （2026-11-20，用户口径「要能撤某几个字卡里的内容，而不是只能撤回一整条消息」，
    照言字卡 `cardRetracted` / `_rcCardSegs` / `msgLiveText` 同口径）：
    文字气泡若拆得出两张以上的卡，只撤其中 1~3 张（`XZ.revokeCards`）——气泡**留在原地**、
    余下的卡照拼（`XZ.liveTextOf`），尾部挂一枚「撤回了 N 张字卡 ▾」小钮，点开在气泡下面
    灰显逐张原文（`.cr-peek`，rv-peek 同一家折叠手法，再点收起）；**不落**
    「TA 撤回了一条消息」那行。拆卡口径在 `XZ.rcSegsOf`（硬断 。！？；换行、软断空格/逗号
    「两端都是字且前段≥2 字」、碎片并上一张、不足两张＝一张——与言字卡同一条尺，**别改规则**）；
    撤过的下标记在 `m.cardRetracted`（**必须进 msgKey**，红线 #10 同族），`m.text` 一个字不动。
    整条撤回（`XZ.revokeMsg`，与长按菜单同一口，别在页面另写一份）只给**拆不出两段的文字**
    （无句读无空格的短卡——多卡拼句与**自带句读的单卡**都拆得出来、照走撤卡；出厂卡几乎都带标点，
    所以绝大多数文字气泡走的是撤卡不是整条撤）与图/语音这些真拆不了的——落一行
    「TA 撤回了一条消息」；卡全撤光了（`revokeCards` 返回 0）也退回整条撤。
    **取词口径**：引用（`quotePayloadOf`）/复制（`copyTextOf`）/导出（`chatMsgLine`）一律走
    `XZ.liveTextOf` 剥掉撤过的卡（全撤光导出给「（字卡已撤回）」占位）——撤掉的原文只在
    屏上那枚折叠清单里看得见，别再借道露出。只认普通文本/媒体气泡——红包、礼物、占卜、
    邀请卡不撤；我插过话＝这批早被打断，也不撤。再掷 `rcRefix`，中的 0.6~1.8 秒后补发一条
    普通气泡（取词照旧 `planReply(1)`＋`bubbleMedia`）。量具 `tools/_smoke_card_recall.cjs`
    （43 项全带反向对照）；`_smoke_reply_odds` 的撤回节已把取词钉成单段卡（多卡会被撤卡分支截胡）。
- **TA 主动开口**（2026-11-19 照言字卡「主动发送」as-* 补，出厂 开·30%·**1~10 分**·1~2 条——
  区间当天从 1~5 抬到 1~10（用户口径：1~5 对单联系人站太密），言字卡原厂是 1~5）：
  没人理 TA 也会自己说话。`settings.asChat = { on, pct, minMin, maxMin, minN, maxN }`（`XZ.asCfg` 懒补厂），
  钟在 core 的 `XZ.asTick`（`mailTick` 同骨架：按人各一条 `data.asAt[cid]` 存**绝对时刻**、
  首拍只排期、过点超 3 分钟只重排不补发、真改账才 save）；到点掷 `pct`，中了说 `minN~maxN` 条
  （**定值区间不是封顶**——`planReply` 的 cap 是上限，所以逐条 `planReply(1)` 取），落账走
  `XZ.asSpeak`：`bubbleMedia` 媒体掷签照常、通知与回话链同套；**不画「正在输入」、不掷
  拍一拍/引用/撤回**（那是「你说话之后的回应」的形态）。挂 app.js 的 30 秒拍，`document.hidden`
  那一拍让位。⚠ `asAt` 已登记进 `XZ.load` 接档（mailAt 同支：只接干净的数字）——漏了＝刷新即丢
  （dailylife/gifts 同一课）。
- **TA 请你吃外卖**（2026-11-24，见 §17「外卖」那条）：另一个按钟按概率的主动行为，出厂
  **开 · 35% · 2~6 小时 · 一天最多 1 顿**（`settings.takeoutAutoCfg`，权限中心 `takeoutAuto`
  默认开）；`XZ.takeoutAutoTick` 照 asTick 骨架——按人各排一条 `data.takeoutAuto.at[cid]`
  存绝对时刻、首拍只排期、过点超 3 分钟只重排不补，夜里让位，群不占钟；另加两道闸：
  **当天额度**（`data.takeoutAuto.day[cid]`，本地日期键，0＝不限）、**这一位还有单在路上
  （不到一小时）不叠第二顿**。掷中了 `XZ.takeoutAutoOrder`：五成从常点店里挑、招牌菜先入篮，
  钱从 **TA 的余额**扣（不够也照点，我的余额不动），落一张 `from:'ta' / by:'ta' / to:'me'`
  的小票卡，送达时走 `TAKEOUT_SAY.pro` 必说一句（删了卡就不说）。
  ⚠ `data.takeoutAuto` 已登记 load 白名单，漏了＝刷新即丢；hidden 那一拍照走（跟 takeoutSettleAll
  同族，到点兑现不等人在不在看）。量具 `tools/_smoke_takeout_auto.cjs`（30 项，全带反向对照）。
- **多字卡拼句**（言字卡同名功能，`settings.multiCard = { on, pct, min, max, rand, syms }`，出厂
  `开 · 38% · 2~5 张 · 随机标点 · 八枚全开`；概率 50%→38%、拼接口径 关→开·全开，都是 2026-11-18
  按用户口径改的——后者用户实报「联系人触发拼字卡，每个字卡中间并没有使用标点符号」＝出厂把标点
  阉割了，照言字卡 2026-10-22「默认是要全部打开」同一课；load 里对从没动过拼接口径的老档
  （`rand !== true && syms 恰是 [' ']`）一次性抬到新出厂，动过 rand/syms 的一个键不碰）：每一条回话先掷 `pct`，中了就由 `cardsPerBubble()` 定张数（min~max），
  再由 `XZ.joinCards(parts)` 拼起来。**卡与卡之间必须有分隔**——以前是 `parts.join('')`，
  两张卡粘成「今天降温了你多穿点」，用户分不出是两张（2026-11-18 报的）。
  拼接口径只在 `XZ.joinCards` 一处：`rand` 关着固定空格，开着每道缝各抽一枚（`XZ.JOIN_SYMS` 白名单：
  空格 ， 。 ！ ？ …… —— 换行）；上一张自己带标点时不再叠一枚（免得「呢。。」）。
  回信的主句、题卡的通知正文也走同一个函数。老存档没有这一项时按 `XZ.multiCfg()` 的兜底档算。
- **让对方继续说**（言字卡 cs-* 同款，2026-11-18）：**唯一入口＝点聊天页顶部 TA 的名字**（`#cxName`，
  `XZ.cxContinue`）。`settings.csTriggerName`（入口开关，出厂开；关＝名字摘掉手型与 title、回归纯显示）＋
  `settings.csNormal`（出厂关＝立即快速回**一条**：300~1000ms ＋ `planReply(1)` 封顶；开＝按
  `replyMin~replyMax` 等待、条数照 `bubbles` 掷）。**在途再点＝记一笔**（view-chuanxun 的 `nudgeQueued`，
  这一封落地后 settle 自动补一轮——「点了没反应」是零容忍一族）；1.2s 防重入挡触屏双事件
  （言字卡 #152 同款）。老档缺键＝defaults 兜底，无需迁移。量具 `tools/_smoke_continue_say.cjs`
  （13 项带反向对照，需 8766 端口）。
- **回话概率五组**（2026-11-19 照言字卡 `defaults.behavior` 补全；信箱侧对照言字卡《信箱设置》
   本就一行不缺，不用动）：回不回那一轮（已读不回；「话没说出口」2026-11-28 已删）、TA 的语气（引用／撤回＋补发）、
   TA 主动开口（`asChat`＋`XZ.asTick`）——机制与出厂值见本节上面三条。
   言字卡有但序字卡**无对应机制、别硬搬**的：`asGroupProb`（无群聊）、`referProb/meantProb`
   （卡片小签）、`flashProb`（收藏回响）、`imprProb`（印象簿）、
   `rnByState/asByState`（世界感知联动）、`dndEnabled`（拉长主动
   间隔——把 `minMin/maxMin` 调大可近似）、「聊天方案」四套预设（另一件功能，要做再说）。
   量具 `tools/_smoke_reply_odds.cjs`（32 项带反向对照，需 8766 端口）。
- **图文并发**（2026-11-19 照言字卡 `tsEnabled/tsMin/tsMax` 补，同日出厂 `开·1~3 张`）：
  TA 的**文字**气泡可以顺带几张表情包／图片，**同一条气泡**发送（正文照说、图跟在下面）。
  ⚠ 与「TA 发什么」那五枚「整条换」是两码事：换＝这条没字了；带＝字图同泡。
  顺序：**整条换优先**（bubbleMedia 先掷），没被换走、正文非空才掷附带——先掷 `imageProb`
  （图片大档）、没中再掷 `stickerProb`（表情包小档），**一条只带一种**；张数 `tsMin~tsMax`
  （1~10，出厂 1~3），同一气泡不重复抽、池子短按池子给、池子只认 `idb:` 钥匙。
  判定只在 core 的 `XZ.tsAttach` 一处（「TA 的行为」→「整条换成图或语音」行里调参：`tsOn` 开关
  ＋ 张数区间）；附带的表情包照走【喜欢】收纳（只认第一张）。
  我这一侧也能发（见 §17 表情包面板的「插入」档与附件条）。渲染：带正文的图走文字气泡的底子
  （`.msg-bubble.pic.with-txt`，正文在上、图在下），两张以上并排两列网格（`.pic-grid`）；
  **表情包档的混排图回 110×110 方框（2026-11-20 用户报「混排的比单发的大一圈」）**：
  `.msg-bubble.pic.with-txt:not(.photo) img{width:110px;max-width:none;aspect-ratio:1/1}`——
  ⚠ `max-width:none` 不能省：带正文时气泡按文字收缩，基础段的 `max-width:100%` 是循环依赖，
  浏览器会把 110 的图压回文字撑出的宽（实测 77.8）；解掉后气泡最小被图撑到 110+padding。
  图片档（photo）照旧 v19 口径（图跟正文同宽）；单发两档不动。
  消息形制＝`kind:'image'` 带正文，第一张仍落 `m.media/m.inline`，两张以上另写
  `m.imgs = [{k, in}]` 全清单（与 ask 的 optImgs、信件夹图同一形；**必须进 `msgKey`**，红线 #10 同族）。
  导出行 `chatMsgLine` 带正文与张数（「看这两只 [表情包] ×2」）。
  量具 `tools/_smoke_ts_attach.cjs`（30 项带反向对照：面板三档／附件条／TA 侧附带／整条换优先）、
  `tools/_smoke_stk_mine.cjs` 的 [B] 段（computed style 三断言）。
- **长按消息：复制 / 引用 / 撤回 / 删除**（2026-11-18，聊天页唯一一套消息级操作）：
  长按 500ms（桌面右键同款）在按住那条旁浮出一枚小菜单（`.msg-menu`，挂在 body、fixed 定位、
  `--sheet-bg` 实底——浮在消息上不许透字，同 `.call-mini` 那条课）。四项各有各的口径：
  **复制**＝有纯文本的消息才显示（图/语音/拍一拍/邀请卡没有），走剪贴板 API＋execCommand 回落；
  **引用**＝**所有消息都能被引**（用户口径：「所有消息都要可以引用才对」；没字的落 [图片]/[语音] 占位）；
  **撤回**＝只认自己发的（微信口径），原地把那条改成 `kind:'revoke'`（载荷全清、from/t/id 留着），
  落一行 `.msg.sys.revoke`「你撤回了一条消息」（文案渲染时现拼）；
  **删除**＝`settings.msgDelete` 打开了才出现在菜单里（照 mochi：有损操作不默认给，出厂关），
  走站内 `XZ.confirm`（okText:'删除'、danger 档）再 splice 掉那一条。
  引用是**微信式**：点「引用」→ 输入胶囊上方挂一条 `.quote-bar`（▎名字：原文 ✕）→ 发送时把
  `m.quote = { from, text, img?, inline? }` 随 `XZ.push` 一次性写定，气泡里画 `.msg-quote` 小块；
  ✕ 或发完即清、切联系人也清。引图走上面那条缩略图口径（钥匙进 `m.quote.img/inline`）；
  `setQuote` 与 `taQuoteOf` 共用 `quotePayloadOf` 取载荷（口径：文字原文、媒体占位、图带钥匙）。
  **所有消息都能引**（用户口径）——`setQuote` 对卡类兜底取 `m.text`，只有 TA 自动引用走白名单。
  **`m.quote` 必须进 `msgKey` 签名**（红线 #10 同族）。
  手势细节：按住期间漂出 8px（＝在滑动）就取消这一按；长按出过菜单的那一下 click 在 capture 层吞掉
  （不然 TA 的头像（拍一拍）、语音条（播放）会跟着响）；**程序化贴底不收菜单**
  （`bottomNow` 记 `menuScrollGuard`，TA 回话落地那一下把菜单收走＝「点了没反应」一族），
  人翻列表才收；换页由 mount 的 cleanup 收走。
  ⚠ **长按的 500ms 里那一行可能 detach**（TA 装扮钟换昵称/头像 → ctx 变 → paintList 整表重建）。
  `openMsgMenu` 开头必须校验 `row.isConnected`，detach 了就按 `m.id` 从 `#chatList .msg[data-mid]`
  找回现行，找不到宁可不开——否则 detach 节点 `getBoundingClientRect()` 全 0，菜单钉死在
  左上角 (10,56)。量具 `_smoke_gesture_page.cjs` 守（撤销即红）。TA 来普通消息走 append 增量
  不 detach，别拿它冒充这一案。
  待领红包卡（无论谁发的）**保留自己的手势**
  （点击＝领取/提示、长按 550ms＝退回），我们的菜单不抢——`msgRowOf` 里排除 `[data-rp]` 且 pending。
  菜单项颜色全站口径：墨字＋墨色 1.5 细线图标，「删除」不做红色也不做深蓝实底。
  量具 `tools/_smoke_msg_menu.cjs`（45 项全带反向对照，需 8766 端口）。
- **信箱（照言字卡 `js/mailbox.js`）**：TA 不只是「等你写完才回」，到点他自己会写一封来。
  参数一份：`settings.mail`（读只走 `XZ.mailCfg()`，缺项回落出厂＝老档零迁移），
  面板在**「TA 的行为」→「写信」行**（点行展开；与「当面摊开信」「回每日留言」各自成行）。
  三层正交，各管一件事：
  ① **什么时候写**：`minMin ~ maxMin` 分钟排一次钟（**按人各一条**，`data.mailAt[cid]` 存绝对时刻，
     `data.mailNextAt` 只当升级时的种子），到点掷 `pct`（出厂 60%）；没掷中这一轮就不写，钟照常走向下一次。
     过点超过 3 分钟（后台冻结/关页面回来）＝**只重排不补发**（言字卡 `_SCHED_GRACE_MS` 同口径），
     否则切回来一口气收三封，看着像 bug。
  ② **一天写几封**：`daily`（出厂 2，**只数主动信、按人各计**；回信不算、也不占额度，言字卡 #042）。
     额度用完，钟直接拨到明天 8~12 点，不在「今天已满」上空转。
  ③ **一封信多长/怎么拼**：`minCards ~ maxCards` 张（**2026-11-20 照言字卡《信箱设置》抬的：出厂 20~50、输入限 1~999**，用户口径「联系人怎么可能只用一个字卡写信」——一封信是一整页话；老档里还是旧出厂那一对（2/4）的由 `XZ.load` 一次性抬上去，自己调过的（哪怕只改一头）不动，认值不认 ver，replyMin 1~6 那支同一判据）从 `XZ.letterPool(cid)` 取：
     主字卡恒在，`useKaomoji` / `useEmoji` 决定「颜文字／emoji」进不进池（图片钥匙 `idb:` 一律挡在正文池外）；
     `punct` 是信内部拼句总闸——关着只按空格（不借聊天页「拼接随机标点」），开着按符号池抽。
  ④ **信里夹图**：`attachSticker` / `attachImage` 两类图源 + `minImages ~ maxImages`（出厂 0~1＝有时不夹）；
     落库一张写 `m.img`、两张以上另写 `m.imgs`（与聊天侧同一形），读侧 `XZ.letterImgsOf` 两形都认。
  ⑤ **TA 当面摊开**：`pushOn` / `pushPct`（出厂 开·30%）。落到这一位的聊天页时掷一次，掷中就把最新那封未读信
     当场摊开（`XZ.maybePushLetter` → `XZ.openLetterSheet`），并在会话里补一行「把一封信摊开给你看」（带 `mbPush`，同一封不重复写）。
     掷完再判一次：切走了／正在读别的信／已经自己拆开＝都不硬闯。「聊天页」在本仓是 `body[data-view=chuanxun]`，不是 `chat`。
  回信那一半是另一组：`replyPct`（出厂 100＝每封必回）、`replyMin ~ replyMax`（秒，出厂 14~34）；
  写信页**只排期**（`data.mailReplyAt` + `mailReplyCid`＝回给谁），真正落信在 `XZ.mailTick`——
  刷新、切走再回来照样到（言字卡 #1083：回信到点就递，不作废；后台那一拍照跑 `mailTick({replyOnly:true})`）。
  投递只有一处 `XZ.mailDeliver(text, kind, {cid, imgs, replyTo, test})`：
  落 `data.letters`（`kind:'proactive'|'reply'`、`cid`＝收信那位、旧信无 kind 不计额度）
  → 聊天里留一行 `from:'system'` 带 `letter` 键的指针（`.msg.sys.sys-letter`，点它**直达那一封**；正文不进聊天）
  → `XZ.notifyFor('letter', …)`（点横幅也带着 `pendingLetter`）。
  **分册**：`XZ.letterCid(m)`＝`m.cid || 主联系人`（分册前的旧信一律归主联系人，旧档零字节迁移）；
  `XZ.letterBook(cid)` 只给这一位那本；信箱页顶部 chips 切「全部／某位」（`localStorage['xuzika-mail-scope']`）。
  **未读只由「真的摊开」清掉**（`XZ.openLetterSheet` 里），进页不再一把全标读；列表 `.mail-row.unread`
  靠正文提一档墨色说（`tx` 走 `--text`、信封 `--text-3`）。⚠ 2026-11-19 用户直派「圆点都删掉」：
  原来挂的那枚 5px 蓝点（`.mail-row.unread .env::before`）已删，**别再挂回来**；未读语义由墨色 +
  行内那个「新」字戳担着。
  **信封图标（2026-11-18 重画）**：走共用图标 `XZ.icon.mail`（core.js）——圆角信封身＋V 形封口折线，
     24 格 / 1.5 细线 / 圆头圆角，与站内其余图标同一套画法。信箱列表（`.mail-row .env`）与
     联系人主页「信件」快捷入口**共用这一枚**，两处不再各画各的。
     ⚠ 以前列表那枚是 CSS 画的方框＋一条 `skewY(-26deg)` 的超框斜线，斜线歪出框外，一眼难看——
     **别再退回 CSS 画信封**。`.mail-row .env` 这层只管尺寸（20×20）与颜色，别再画图形；
     ~~未读小点挂 `.mail-row.unread .env::before`~~ ——**2026-11-19 已按用户口径删掉**，这枚蓝点不许回。
  **蜡印（信纸右下角的「寄／收」，2026-11-18 两次重画）**：现在是一枚**细描边圆印**——
     透明底 ＋ 一圈 1.4px 细线 ＋ 里面一个墨字（`css/muse.css` 的 `.wax`）。
     印泥走 `--seal-ink`（themes.css）：**圈是它的 55% 混透明（淡一档），字是原色（实一档）**，
     印泥本身是中性灰，不是第二支色相。写字页（`寄`）与读信页（`寄／收`）共用这一枚。
     ⚠ 用户两次否掉的都是「实心深色块」：先是冰蓝描边方框（「圈起来的蓝色好丑」），
       改成实心墨印方块后又说「黑色依旧很突兀」——深色实心块贴在浅色稿纸上就是块黑砖。
       **别再退回实心底**，也别拿实心底压多行字（牌桌那枚「牌/桌」走方的描边款，
       `.xn-big .wax`）。
     ⚠ `--seal-fg` 已删（底色没了，就不需要「纸上反出来的字」那档），别再引用它。
     冬天档（`css/winter.css`）只把印泥压深半档，不改它的色相。
  读信页排版只有一份 `XZ.letterViewHTML`（空行切段 + 首行缩进、「> 」成引用块、日期栏 + 第 N 封、夹图、落款），
  信封边的「回你 X 的那封信」可点跳回原信，删除是两段确认（不弹系统 confirm）。
  钟在 `app.js` 的 `boot`：启动点检一次 + 每 30 秒一次；**首次点检只排期不投**（不然一进站先来一封信）；
  `document.hidden` 时整拍让位，只兑现已到点的回信。
  面板底部「现在就试一封」走 `XZ.mailTest()`：跳过概率与额度，落的那封盖 `test` 标记、不进今日计数。

  **信箱页面可见面补全（2026-11-18 晚，用户「信箱功能没设计完整」那一批）**——机制层没动，
  全在 `js/view-letter.js` + core 的纯函数，量具 `tools/_smoke_mail_tools.cjs`（50 PASS）：
  - **写信夹图**：稿纸底 `.lt-paper-tools` 两枚——「传一张图」走 `XZ.media.pickImage`（钥匙或 inline），
    「从字卡库挑」弹层只列七类里「表情包/图片」的真图（idb 卡），点一张进 `pendingImgs`。
    夹的图封寄时**一张写 `m.img`、两张以上写 `m.imgs`**（与 `XZ.letterImgsOf` 两形兼容）——
    读信页 `letterViewHTML` 本就认这两形，`XZ.fillImgRefs` 把 idb 钥匙换回地址，不用改读侧。
  - **草稿**：按收信人各存一份，键 `xuzika-mail-draft:<cid>`（**localStorage，不进 data、不随整档导出**，
    它就该留在这台设备上），输入即存、切分册各读各的、封寄才清。纯图信（没文字只有图）也寄得出去，
    `XZ.mailImportText` 的校验认 `text||img||imgs`。
  - **整理**：搜索（按正文/人名）、按周/月折叠（`groupOf`，周从周一起）、全部标已读（**只标当前册**，
    不是全局——按钮语义跟着分册走）、批量删（两段确认 `XZ.confirm`）、清空整个信箱（含所有人）。
    ⚠ 进页仍**不自动全标读**，「全部标已读」是用户手点的动作，别把它挪进 `mount`。
  - **收发分栏**：`#ltDir` 四栏 `all|in|out|fav`（`dir` 变量，与联系人分册 `scope` 正交）；
    来信标签走 `XZ.letterState` → 未读 `new`／被我回过 `replied`（`XZ.letterRepliedByMe` 查 `replyTo`）／读过 `read`，
    寄出 `sent`。收藏＝信上一枚 `fav`，读信弹层一枚「收藏／已收藏」（`XZ.letterFavToggle`），
    列表 `.mail-row.fav .mail-star` 星标，收藏栏只看 `fav`。
  - **信箱单独导出/导入**：`XZ.mailExportText`（`app:'xuzika-mail'`，只带 `letters`，图字节仍不进 JSON）／
    `XZ.mailImportText`（按 id 去重合并、不覆盖旧信、坏文件返回 `bad:true`）。入口在信箱管理条。
  - ⚠ **踩过的坑**：`XZ.sheet` 的 `onReady(bd)` 拿到的是 `.sheet-bd`；但带 `opts.foot` 的常驻底栏按钮
    （`#lfGo/#lfReply/#lfDel/#lfFav`）住在**平级的 `.sheet-ft`** 里。`XZ.openLetterSheet` 已从
    `bd.parentNode.querySelector('.sheet-ft')` 取这些按钮——老代码用 `bd.querySelector` 找它们，
    那几个按钮的事件**其实一直没绑上**，收藏只是把它暴露出来。别再改回 `bd.querySelector`。
  - CSS 新增段统一编号 **v14**，追加在 `muse-views.css` 末尾，不动以上旧段。
  回信由 `XZ.planLetter(cid)` 现场组装（core.js）：**回应**（库里若有「信的回应」这一组，50% 先抬一句）、
  **引用**（`quoteLetterPct`，出厂 25%，只引这一位那本里我寄出的信）、**提及**（`mentionChatPct`，出厂 30%，从这一位的聊天里取短句），
  后面跟信纸自己那几张卡；掷不中或没材料就落回纯字卡回信，回信不会是空的。
  量具 `tools/_smoke_mail_proactive.cjs`（77 项，含 pct=0 / 总开关关 / 额度满 / 过期 / 夹图两源全关 / 摊开关着 等反向对照）。
- 抽卡有「最近不重复」窗口（`XZ.pick` 里的 `recent`），窗口大小随池子大小浮动。
- 这一位从哪儿取卡由两枚总闸说了算：`data.cardSrc.c0 = { pub, own }`（言字卡 `noPubCards/noOwnCards` 同义）。
  两枚都关，TA 就没话可说。

## 4a. ~~一起听（播放器精简版，2026-11-18）~~ · 2026-11-26 退场

> **已退场**：下面这段是当时的设计记录，运行时一件都不在了。内核 `js/player.js` 与页面
> `js/view-player.js` 挪进 `_retired/js/`，`.plpage` 等样式从 muse-views.css 删掉，路由／抽屉入口／
> 权限条目／统计页签与 `XZ.PlInv` 邀请卡一并撤掉；聊天里老 `plinv` 消息降级成系统文字行。
> **兼容边界**：`data.player` / `settings.player` 仍在 load 白名单，`plfile:` / `pllyr:` 仍在孤儿豁免表，
> 老字节与老消息不会被清掉——想接回就从 `_retired/js/` 拿原件。
>
> 当时的排法：内核 `js/player.js`、页面 `js/view-player.js`、排法 `css/muse-views.css` 的 `.plpage` 一段；
> 聊天卡画手 `XZ.PlInv.render` 由 view-chuanxun 按 `kind:'plinv'` 分发（与 `XZ.Ask.render` 同一手法）。

- **音源三路，own-only（侵权评估后定的口径，比言字卡保守）**：本机文件（`idbSet('plfile:…')`，≤25MB）∶
  音频直链（用户自己贴）∶ 网易云分两档——**搜歌／导歌单只走用户自填的接口**
  （`settings.player.ncmApi`，NeteaseCloudMusicApi 形状；**不内置任何公开 meting 实例**，哨兵钉在量具 A4，
  没填＝搜歌与歌单导入这两件不出现）；**单首的歌不填也能放**：贴歌曲链接走**网易自己的外链跳转**
  （`https://music.163.com/song/media/outer/url?id=<nid>.mp3`，302 到 CDN——浏览器直接从网易取流、
  站里零字节，与「用户自己贴 CDN 直链」同性质；不是第三台代理。VIP/版权受限的歌它会 404）。
  「真响没响」的判据以 `XZ.plPos().err` 为准——`play()` 的 promise 对连不上可能先 resolve 后报错（量具 G3 逮的）。
  屏上音源说明一行（`XZ.PL_SRC_SAY`，与言字卡 #4711 同一句口径）。
- **数据**：`data.player`（`XZ.plRoot()` 懒补厂，load 白名单已登记 `player` 整格照收、形状由 plRoot 现场清洗）＋
  `settings.player`（`XZ.plCfg()` 懒补厂，rpAuto 同手法＝老档零迁移）。音频字节不进 data，本机文件走 IDB。
- **TA 侧触发**（概率出厂值，**播放器设置弹层里可调**——言字卡 PL_PERMS 那套的精简版：
  五枚概率＋冷却＋摘句行数都在面板上，另有一档「让 TA 全权选歌」预设＝切歌 70 ＋ 随手 30 相加一百，
  曲终必是 TA 挑）：TA 回完一批话 2 秒后掷 `reqProb`(5%) 邀你一起听——
  冷却 `coolMin` 分钟、**正在放歌不打断**、曲库空着不邀（view-chuanxun 的 `reply` 两处收尾各调 `XZ.plAfterReply`）；
  曲终依次掷 `taNextProb`(15%) 切歌 ∶ `taRandProb`(10%) 随手挑，都没中按模式走（顺序/单曲/随机）＝音乐自己接着响；
  `taFavProb`(20%) 帮你收藏（`t.fav` ＋ 聊天里说一声）；摘一句 `lyricProb`(60%)——这首进度过 30% 掷一次、
  两张之间隔 12 分钟，**有词才掷**（网易云自带 ∶ 自传的 .lrc），没词不掷不装作有；
  **听到中段搭一句** `taSayProb`(15%)——进度过 45% 从主字卡库抽一句（`XZ.pick('main')`，TA 的话术永远
  来自字卡库，不另写一套文案；池空＝不说），与摘一句共用 `chatDone` 这枚每轨闸＝同一首最多插一句。
- **词**：正在播区当前句滚动**只展示不落盘**（`XZ.plLyricsOf` 内存缓存一场归零）；
  本机／直链轨可**自传 .lrc**（正在播区「配一张词」→ `XZ.plLrcSet`，原文存本机 IDB `pllyr:<tid>`，
  轨上 `t.lrc` 只记一枚有词标记）——用户自己的词文件＝own-only 精神，与「摘一句」同口径，不整篇进 data。
  取词优先级：自传 .lrc ＞ 网易云接口 ＞ 没词；没词＝词行不出现。
- **音量与定时**：`settings.player.vol`（0~100，出厂 80；面板里一条 range，input 只动现场、change 才落存）；
  **定时停止「陪你到睡着」**存**绝对时刻** `settings.player.sleepAt`（0＝关，不存倒计时——本仓「存时刻不存
  setTimeout」口径）：最后 10 秒渐弱、到点停声＋TA 道一声晚安；过点的陈钟在下次开播前静默作废（不补道晚安）。
- **听歌的账**：`t.plays`（听过几次，曲单行小注）∶ `p.firstAt`（第一次一起听）∶
  `p.log`（**一天一首只记一笔**；上限 400 剪回 100＝statusLog 同一档）。
  ⚠ 2026-11-19 用户圈图直派：这本账**不再进联系人主页的动态时间线**（「为什么一起听也有个卡片在这个页面」），读口只剩 `XZ.plStats()`（入口 2026-11-20 晚搬回侧边栏）。
  **「TA 的歌单」**＝曲单下面只列 `t.fav` 的小节（有才出现，零新数据）。
- **贴链接（2026-11-18 晚二批，用户报「贴网易云的歌放不出来 / 歌单导不进」后补）**：
  添加区那个输入框是**通吃入口**（`XZ.plAddSmart`）——`XZ.plParseNcm` 认三种壳
  （`music.163.com/#/song?id=…` ∶ `music.163.com/song?id=…` ∶ `y.music.163.com/m/song?id=…`；
  歌单同 `playlist`；**分享文案整段贴进来也认**，在全文里找那一段链接）：
  **歌曲链接 → `XZ.plAddNcmByUrl`，不需要接口**（没配＝按歌号落占位名，放的时候走网易外链；
  配了就先经自己那台 `/song/detail` 取歌名/歌手/时长）；
  歌单链接 → `XZ.plImportPlaylist`（`/playlist/track/all` 优先、退 `/playlist/detail`，
  按歌号去重、一单先收 300 首、一批只 touch 一次）——**导歌单必须先有接口**：那是读一份列表 JSON，
  浏览器直连 music.163.com 被 CORS 挡住，没接口就照实拒（别拿空歌单糊）。
  ⚠ 真因复盘：用户原话「添加的网易云链接歌曲无法播放」＝把**网页**当音频直链喂给了播放器；
  现在贴网页链接会被认出来转成 nid 轨，不再是一条放不响的死链接；单首的歌没接口也能放（见上一条外链）。
  播放失败那句 toast 按「源放不出来」的档说：接口空 url（版权/登录）/ 网易外链 404（VIP/版权）/
  直链失效 / 本机文件被清——别再一句「接口没填或没答上」糊过去，也别把源错误说成「浏览器拦了自动播放」。
- **我邀 TA**：卡落聊天（`kind:'plinv'` from me），TA 过 1.4~4 秒用普通气泡答（答应∶先不听＝70∶30），
  不为答复另画第二种卡。邀请卡居中（与红包同形制），点卡＝开播并进播放器页；歌已删＝照实说「不在曲库里」。
- **贴底小面板** `.pl-float`：有歌在放且不在播放器页时浮着（z-index 50，在弹层 70 与通话小窗 96 之下）。
- **设置弹层**（`js/view-player.js` 的 `openSet`）分四节：接口（地址＋**「测一下」真去敲那台**）∶
  声音（音量＋定时）∶ TA 插手的分寸（五枚概率＋冷却＋全权预设）∶ 摘一句（概率＋行数）。
  sheet 里的 id 一律 `ps*` 前缀，免得跟页面上 `#plNext` 这些撞名；每格 change 当场 clamp＋落存。
- ⚠ **ncm 的声音直链有时效**（约 20 分钟）：`urlCache` 按 `{u,at}` 存、过 18 分钟作废重取，别拿死链放空。
- ⚠ **`plfile:` / `pllyr:` 前缀的 IDB key 不算孤儿**（查看存储的清理会误删用户传的歌与词）：
  引用记在 `data.player` 的 `fid` / `lrc` 标记里，不走 `idb:` 钥匙——与 `sound:` 同一课（app.js 孤儿扫描已豁免）。
- ⚠ **mock 接口必须正确应答 Range（206）**：Chrome 的媒体引擎 seek 时发 Range 请求，
  回 200 全量＝currentTime 被打回半路、ended 永远不响（量具 C3 抓的正是它，mock 里照 CDN 说话）。
  （当时的量具 `tools/_smoke_pl_together.cjs` 已随功能退场删除。）

## 4b. 抽字符（#/glyph，QQ 幸运字符口径，2026-11-19；同日换池重做＋改名）

**纯随机**、双人集邮，**不拼句子、不设目标**（第一版做成短语拼句被用户纠回来重做的）。
2026-11-19 晚用户再纠一次：**「330 枚散字没有寓意、不成符，跟 QQ 字符不是一回事」**——
QQ 幸运字符每枚都是**图案＋英文词＋寓意**。当天的换池口径（用户四问四答定稿）：

- **每枚字符＝一枚图案 ＋ 一个英文词 ＋ 中文名 ＋ 一句寓意**（TA 的心里话口吻）。
  ⚠ **寓意只写这枚自己题面上的话，不发明人设与场景**（2026-11-19 用户口径：
  「字符文案你不要乱加设定啊…我没有叫你加任何设定」——「唱歌跑调」那条就是这么被点名的，
  已改成「今天最后这两个字给你，说完就安心睡」；同罪改掉的还有替用户说话
  （「你说没见过极光」）与摊贩式场景（「我在路口摆摊」）。写新寓意先过这一条）。
- **池子 114 枚**（三批扩池，都用户直派「字符比较少，很快就会抽完，需要继续设计」：
  2026-11-19 晚 54 → 72（添「信物」「好运」两册）；2026-11-20 再 72 → 90
  （添「暖屋」「晴雨」两册）；同日再 90 → 114（补 J/Q/V/X/Y/Z 等缺席字母的词，
  十册每册 10~15 枚）。手写寓意做不大池，QQ 每期也就几枚；质量优先于数量。
  扩池口径（用户定的）：寓意可以参考世界观，也可以不参考——按「幸运、普通情侣陪伴感」写）。
- **图案＝emoji（2026-11-20 定稿，字母 SVG 整套取消）**：
  用户原话：「算了，你设计的太丑了，还是设计emoji字符吧，svg取消」。
  这一天里字母试过六版全被否：①盲画手绘曲线 ②极简具象图标（灯/铃/贝壳）
  ③省笔骨架（两笔斜线拼个 A）④词的第一个字母（＝缩写）
  ⑤完整字形＋外挂花饰（看着像半截字）⑥按真字体重画——QQ 幸运字符那套观感
  始终没做出来。退回到最稳的：**114 枚每枚＝一个 emoji ＋ 英文词（id）＋
  中文名 ＋ 一句寓意**，十册。没有字母表、没有花饰、没有款号、没有 SVG。
  ⚠ **别再往池里加 SVG 字母**；量具 `_smoke_glyph.cjs` 有一条
  「图案全是 emoji：114 枚每枚都有 ic、渲染都走 `<i class="ge">`、没有一枚 SVG」，
  加了就红。
- ⚠ **抽字符就是纯随机，不许编叙事**（2026-11-20 用户原话：「抽字符为什么文案显示的是联系人
  没有控制住，这种抽字符本来就是随机的。这文案太扯淡了」）：原先那套「特意为你挑的／
  没控制住系统挤出来的」两档说法**整批作废**（`GLYPH_STRAY_PCT` 与 `mode` 字段已删）。
  现在 `XZ.glyphNote(gl)` 只在**重复**时给一句「这枚已经有了，又叠上一枚」，其余返回空串；
  落卡与通知正文都只写「TA 抽到一枚字符「名字 · 中文名」」。别再把控制/不控制那套加回来。
- **出厂字符池 `XZ.GLYPHS`**（js/glyph.js，code-as-data）：十册、114 枚
  （心愿/星夜/时序/山海/烟火/草木/信物/好运/暖屋/晴雨），**英文词当 id 用**（集邮册按键记账）——
  词与中文名全唯一。三档稀有度：普通 85／稀有 ✦ 19 枚 13／闪光 ✦✦ 2 枚 2
  （闪光仍只 2 枚——页面那句「全池只有两枚」别改空）；
  抽取＝先掷档位、档内均匀（`XZ.glyphPick` → `{id, tier}`），**不做定向补缺**。
  ⚠ **卡面档位从出厂池取**（`glObj.tier`），`m.glyph.tier` 只是留档——量具验 msgKey
  得改 mode（改 tier 不换卡是**正确行为**，别当成 bug 修回去）。
- **换池迁移**：旧「大字池」（330 枚散字）整批退役。`glyphRoot` 读到不认识的旧键
  （按字记的 mine/ta/log/last）当场清掉；老聊天消息（`m.glyph.ch` 单字）仍按旧样子画
  （view-chuanxun 的 legacy 分支），**不开天窗**。
- **硬隔离**：`XZ.GLYPHS` 是独立图鉴池，`XZ.pool`/`XZ.pick` 永远不读它、`cardCount` 不算它
  （同状态字卡库口径）。量具有反向对照：池里的词注进主池后隔离断言必须翻红。
- **数据**：`data.glyphs`（per-cid，**load 白名单已登记**）：`{day, left, taDay, taLeft, mine:{词:n}, ta:{词:n}, nextAt, log, last}`。
  `day` 跨天懒重置（读到那一刻补满 `left`）；`taDay` 同一手法管 TA 的 `taLeft`
  （老档第一次读到、`taDay` 空着时，按 `log` 里**今天**的 TA 抽数先把额度扣掉——
  不然刚修完又连落两枚，看着像没修）。log 超过 200 条从尾巴剪掉、留 200 条（集邮册点格详情按它取最近一次）。
- **两个抽取口**：我＝抽字符页「抽一枚字符」（每日 **3 枚**，`XZ.GLYPH_DAILY`，第四抽 toast 给话不落账）——
  ⚠ **我抽的也落一张符牌小牌进聊天**（2026-11-20 用户报「用户抽取字符，没有发送卡片到
  聊天里」；`XZ.glyphDraw` 里 `XZ.push('me', …, {kind:'glyph', glyph:…})`，以前只有 TA 那条钟落卡）；
  TA＝`XZ.glyphTick` 挂 app.js 30 秒钟（boot + visible + **hidden 三处都接**，dlTick 同族），
  `nextAt = now + 2~5 小时`，**到点只抽一枚再重排**（过点一整天不补一串）。
  **TA 也有按天额度 `XZ.GLYPH_TA_DAILY = 2`（`g.taLeft`，2026-11-19 晚补）**：
  之前那条钟只有间隔、没有上限，30~90 分钟一枚挂一整天就是十几枚——用户报「联系人一直在抽字符，
  不是设置了每天最多三次吗」。现在 `taLeft` 用完 tick 不落卡、钟直接拨到**明天零点后**
  （`glyphTomorrow()`；glyphRoot 的疏钟 clamp 只在 `taLeft > 0` 时收，别把明天的钟收回今天），
  跨天懒重置。页尾 `.gp-taquota` 摆出「今天还能抽 N 枚」，「TA 的行为」那行 desc 写同一个数。
  2026-11-19 晚定稿的口径：**首次进站给快钟（5~15 分钟）**让新用户看得见机制在走；
  **老档排得太远的疏钟（超 5 小时）读到那一刻就收进新口径**（glyphRoot 里就地 clamp）。
- **TA 抽中先落一行系统消息、再落一张聊天符牌卡**（2026-11-19 用户报「聊天里没有系统消息」补了
  那一行）：`glyphTick` 先 `XZ.push('system', 'TA 抽到一枚字符「W · 名」')`（居中 `.msg.sys`，
  sysLine 换称呼；**措辞一律「抽到」，别写成「递来/送来」**——机制就是抽字符，2026-11-19 用户圈图纠正）→ 再落 `kind:'glyph'` + `m.glyph:{id,tier,dup}`（两档说法与 `mode` 字段已随纯随机定稿删除）。
  **聊天里的显示＝一条带昵称的系统旁注，可点开看详情**（2026-11-20 六改定稿；
  用户原话：「我主动抽取的字符，聊天里的系统消息圈起来地方是什么玩意？
  不应该直接显示用户昵称抽到了字符xx吗」「只是可以点击这条消息展开查看具体内容」）：
  形制直接沿用 `.msg.sys`（跟「TA 撤回了一条消息」「对方已读不回」同一套旁注），
  只把内容写成 **`{昵称} 抽到了字符「📜」`**（2026-11-20 九改定稿：**书名号里只有那枚
  emoji**——用户原话「我是要真实的 emoji 字符」「左边的📜不用显示」；行首不挂 emoji、
  行里不带英文词与中文名——
  UNFOLD 的中文名就叫「展开」，跟「点开展开」撞在一起被读成按钮；用户原话
  「不该显示【展开】的两个字，但可以点击展开」。中文名只在点开的详情里）——
  我抽的写我的昵称（`XZ.meName`，没设就是「我」），TA 抽的写他那一位的名字
  （`XZ.contactName`）；行首一枚 emoji(13px)，稀有/闪光行尾缀 ✦。
  **点这一行**摊开详情（`XZ.openGlyphSheet`，整页壳）：emoji 56px ＋ 英文词 ＋
  中文名＋档位＋「谁抽到的」＋ 寓意 ＋ 时间；详情页零件直接借抽字符页头卡
  （`.gp-big`），不另画一套。
  ⚠ 聊天里**不再**有自己的卡/小牌/发丝记号（前五版全被否：竖卡 → 小牌 → 胶囊 →
  细线记号），也别再落一行 system 门铃（那行跟卡重复两遍，2026-11-20 撤掉）。
  ⚠ **可点旁注：一个字都不加、一根线都不加**（2026-11-21 用户两轮口径，别再往回改）。
  ①先撤掉虚线下划线（用户：「系统消息里的虚线感觉与现在的页面UI不符」）——
  胶囊这个形已经把「一条旁注」说完了，下划线是网页超链接那套语言，压在胶囊里成了一道
  横穿它的短线；用的还是本该画边框的 `--line-2`（8% 发丝色），落在半透白胶囊上比边框还显眼，
  读作输入框下划线／没写完的占位。②再撤掉行尾的 `▾`／`›`
  （用户：「圈起来的标的矢量图很丑，没有必要显示」）——挂在句末等于给旁注加了个尾巴，句子被截断。
  现在：**整枚胶囊就是点区**，「能点」只靠 ①字色 `--text-2`（比别的旁注 `--text-3` 深一档）
  ②按下 `opacity:.62`（与 `.card-recall:active` 同一套）③桌面 hover 提成墨色。
  宁可能点不被一眼看出，也不要往旁注上挂记号。
  ⚠ `.msg-bubble .card-recall`（气泡里「撤回了 N 张字卡 ▾」）那枚 ▾ 是 2026-11-19 就有的句子内容，
  不是这一族，先留着；它的虚线底边已撤。
  CSS 在 muse-views.css **:238**（sys-letter，带完整口径注释）／**:4586**（revoke.rv）／
  **:5697**（glyph-sys）；`.glyph-card/.glyph-em/.glyph-word/.glyph-zh`
  一套**保留给老字池消息**（`m.glyph.ch` 单字那支 legacy 分支还在用），别删。

- **合册点亮（用户定的口径）**：我或 TA 谁抽到都算；字格四态——暗格虚线（没抽到也报得出是哪枚）/
  我（中性淡底＋右下「我」）／TA（右下称呼小记）／两边都有（**1px `--ice` 霜边**）；重复叠 ×N。
  头卡抽中后把**寓意整句摊开**（图案＋词＋名＋寓意——字符的意义就在这一句上）。
  CSS 在 muse-views.css 末尾 **v17 段**。
- ⚠ **`.send` 基类是 34px 圆图标钮**：抽字符页那枚「抽一枚字符」大按钮必须自己放开宽度
  （`.gp-draw{width:100%}`）——第一轮截图实抓：字在 34px 里竖着挤成一列。
- ⚠ **flex 列的条目不许压缩**（换池后实抓）：`.gp-scroll` 是 flex 列，条目默认
  `flex-shrink:1`；字格加宽到 74px 后整列变高，空间一紧头卡/册子被压到自家内容之下
  （内容溢出盒沿）。`.gp-scroll>*{flex-shrink:0}`——要滚交给容器滚，别让块内吐字。
- 页面 prep/注账后要 `XZ.touch()` 才会重画（页面只在 xz:data 上重画，mount 画一次）。
- 量具 `tools/_smoke_glyph.cjs`（**46 项带反向对照**（2026-11-30 v198 补三条、v201 补五条、v210 补四条）：池形（114 枚唯一、emoji 无 SVG、档位表）、
  分布统计 5000 次、额度与懒重置、TA 钟三种态＋**快钟与疏钟回收**、
  **TA 的按天额度（taLeft 用完不落卡·钟拨明天·跨天补满·老档按今天的账扣）**、
  **字母摊平（26 个字母全覆盖·改名迁移老 id 不丢集邮册）**、
  **图案全是 emoji（114 枚都有 ic、无 SVG）**、**我抽的也落卡进聊天**、
  **聊天旁注（只有 emoji、点开摊详情）**、隔离、msgKey（换 payload 那行跟着换）、
  旧键清理、刷新持久、白名单剥档反向）。

## 4c. 抽盲盒（#/box，把自己做成「周边」上架，2026-11-19；用户三问三答定稿）

**方向与抽字符相反**：抽字符是厂池（`XZ.GLYPHS` code-as-data），这里的池子**是用户亲手传的**——
一张用户上传的图 ＋ 一个名字＝一枚盲盒，TA 来你的铺子里拆。用户定稿口径三条：
**双端抽**（我和 TA 都拆、点亮同一本册，glyphs 同款）、**不配话**（枚上只有图和名，
TA 的反应只走 `XZ.pick('main')`）、**隐藏款自标**（上架时勾「设为隐藏款」——
册子上抽中前只显「?」，不显图也不显名，拆中那一刻才显形；抽取本身永远**池内均匀随机**，
不设保底、不另设隐藏款概率——稀缺感来自标得少，不来自加权）。

- **数据两只桶**（都在 `XZ.load` 白名单上——漏登记＝刷新即丢，glyphs 同一课）：
  `data.boxPool`（铺子枚池，数组整体接档）条目只有 `{id,name,k,in,hid}`——
  **图字节走本机 IndexedDB**（`XZ.media.pickImage` → 裸钥匙 `k`，inline `in` 只在
  IDB 存不下时兜底），上限 `XZ.BOX_MAX` 24 枚（超了 `boxAdd` 返回 null，页面给话）；
  `data.boxes`（按人各一本集邮账，`glyphRoot` 同形：`{day,left,mine,ta,nextAt,log,last}`）。
  ⚠ **下架一枚不清账本也不清 IDB 字节**：历史聊天卡带着 `m.box` 自足（名字与钥匙都在消息里），
  册子按池子渲染、下架的自然消失——glyphRoot 清退役旧键是厂池口径，这里是用户自己的东西，别照搬。
- **我拆**：每日 `XZ.BOX_DAILY` 3 枚（零点懒补满，TA 拆不占）；重复＝合册里
  我或 TA 拆到过都算，叠 ×N。**TA 拆**：`XZ.boxTick` 挂 app.js 的 30 秒钟
  （glyphTick 同骨架：boot＋visible＋hidden 三处都接；`permOn('box')` 权限闸关着不掷签；
  30~90 分钟一枚、首次进站快钟 5~15 分钟、过点只拆一枚再重排、池子空只重排不落卡）。
  拆中落**一行 system 门铃＋一张居中盲盒卡**（「卡是盒、行是门铃」，glyphTick 同款）；
  隐藏款另从字卡库抽一句跟着说（词永远 `XZ.pick('main')`，池空不说）。
  ⚠ **TA 拆我周边只花 TA 自己的余额，不能让我替 TA 付**（2026-11-19 用户口径）：
  `XZ.boxTaDraw` 里 `payFen('ta')`，门铃句（`taBell`）写「从自己的余额付了 X 元」，
  **绝不写「替他/TA/她付了」**（那读着像我垫钱，用户实报「莫名其妙」）。
  旧存档里写死的那句在 `XZ.load` 里一次性迁移：`kind:'box'` 或 system＋周边动词
  （周边架/拆出/拆走/带走）且含「替TA/他/她付了」→ 换成「从自己的余额付了」；
  普通聊天/普通 system 句里的「替他付了货款/饭钱」不误伤（量具 `_smoke_bank_migrate.cjs`）。
- **说法两档**（`XZ.boxNote` 单一口，页面不许另写一套）：will「特意来你的铺子带走的这一枚」／
  stray「路过没忍住，随手拆的这一枚」（`XZ.BOX_STRAY_PCT` 25%，只改说法不改抽取，GLYPH_STRAY 同族世界观）。
- **聊天卡** `kind:'box'`：`m.box = {id,name,k,in,hid,dup,mode}` **必须进 `msgKey`**（红线 #10 同族）；
  `m.text` 落可读文案，`chatMsgLine` 带 `[盲盒]` 前缀。卡上图走 `img[data-media]`＝
  本体那条 `hydrateMedia` 管线，inline 兜底直接当 src；下架了的枚历史卡照画（m.box 自足）。
- **页面**（`js/view-box.js`，CSS muse-views.css 末尾 **v24 段**）：头卡（今日额度＋
  「拆一枚盲盒」大按钮——`.send` 34px 那条课照守，`width:100%`；洗牌停顿 gp-draw 同款）＋
  **我的铺子＝集邮册**（一个格子两个身份：点格子开半截便笺改名/换隐藏/下架，
  格子四态说谁拆到过——暗格虚线/我/TA/两边都有 1px `--ice` 霜边；隐藏款未抽中 `.hidq`
  只有「?」）＋ TA 最近拆到哪枚一行。上架/编辑是**上下文编辑器**（半截 sheet，属允许的半截形态），
  不是整页功能面板。蓝只做光（霜边），大面 `--tint`，字墨色——v15 的规矩原样落下来。
  ⚠ 头卡「今日额度」那排 7px 蓝点已按 2026-11-19 用户口径删掉（抽字符同一刀），剩几次看右边那句。
- **抽前看清花费（2026-11-20）**：`paintDrawBtn` 末尾写 `#bxCost`——抽前付＝单抽价×枚数（含指定费），
  抽到才付＝按枚价结算；付款形式/单抽价一改就调 `paintDrawBtn()` 当场换口径。
  指定赏 chips 挂 `.pf`（+50%／+200%），别等点按钮才知道要加价。
- **头卡瘦身与设置分节（2026-11-20）**：头卡把额度与盒况并成一行（`今日 还可拆 N 枚 · 盒里还剩 M / 24`），
  玩法一句话收进 `?`（`helpOpen` 变量，默认收起，点击走 `[data-help]` 委托）；设置层三节
  `<details class="bx-sec">`（付款形式默认 open／催我上架／盒里的意外），改结构时不许把 handler 的
  `querySelector` 挪出 DOM（details 收起时元素仍在，事件照挂）。
- **权限中心**：`XZ.PERMS` 加了第 21 项 `box`（initiative 组「TA 来抽盲盒」def:true），
  三枚预设自动把它纳入（只要聊天＝关、恢复出厂＝开）——`perm_center` 量具按表动态计数，
  31 项照常全绿。
- **票根题字（2026-11-20 用户口径：改「抽数」）**：赏级制 A~I＋最终赏（`XZ.BOX_TIERS`／
  `BOX_KUJI_TEMPLATE` 24 枚一盒、拆一枚少一枚、指定赏加价）机制照旧——票根色带竖排题字
  沿革「一番賞」→「心动赏」（2026-11-19）→ **「抽数」（2026-11-20，现行）**，四处写死：
  view-box.js 的 `tkSpine`（页面格子＋头卡大卡）、view-chuanxun.js 的聊天卡与详情弹层、
  `saveBoxCard` 的存图 canvas（逐字 fillText，现在是 `['抽','数']` 两字）——
  **别只改一处**；赏级名（A赏／最终赏）不动，「真实一番赏」作为机制参照的注释不用追改。
- **批量上架可自己取名（2026-11-19）**：`XZ.boxBatchAdd` 第 8 参 `name`（可选）——给了就用它
  当这批的名字（类目只落 `cat` 字段、不再兼任名字；多枚自动带序号、接着池里同名续号），
  不给沿用类目名（老口径）；**rand 模式不听它**（单品名由 TA 抽）。页面 sheet 在类目与
  价格之间挂「名字」输入（`#bxAddName`，maxlength 12），rand 档随类目/价格一起收起；
  取了名可以不选类目（校验 `!cat && !nm` 才拦「未命名」）。
- 量具 `tools/_smoke_box.cjs`（**66 项全带反向对照**：boot 排钟/空池不落卡/疏钟收口径/
  铺子增改删上限/额度与 dup 与懒重置/页上格子与隐藏「?」/TA 钟 system 门铃＋卡自足＋
  过点只补一枚/隐藏款另说一句/权限闸关开/硬隔离/msgKey/导出行/刷新持久/白名单剥档反向/
  赏级 chips 与整盒/票根题字「抽数」/名字输入与序号）。
- **谷子形制（2026-11-20）**：类目→外观形制，架上格子／头卡大图／编辑层预览／聊天卡／
  详情层统一同一套；存图 canvas（view-chuanxun 的 `drawShaped`）照画同一副——**屏上什么形
  存图什么形**。映射单口在 `XZ.merchShapeOf(cat)`（box.js，关键字匹配：方形徽章→badge-sq；
  徽章/胸针/冰箱贴/印章→badge；**娃娃/毛绒要排在挂件前**——「毛绒挂件」是软圆不是硬芯挂件；
  挂件/夹子/钥匙扣/项链/手链→charm；立牌/摆件/摇摇乐/纸雕灯→stand；色纸/明信片/书签/
  卡套/胶片→paper；贴纸→sticker；其余服饰/配饰/生活/无 cat→**plain 不包壳**，图不搭形制显怪），
  包壳走 `XZ.merchFaceHTML(cat, imgHTML)`，壳长什么样归 CSS **v38**（`.bx-sh`，新增规则往后编号）。
  ⚠ 架上格子的徽章壳必须 `width:fit-content ＋ align-self:center`——`width:auto` 退不出
  `.tk-face` flex 列的 stretch，金属圈被拉成横椭圆（首版截图实抓）。
  柜子（view-cabinet）**不接**形制（展柜自己的设计语言，v31/34/35）。
- **抠图去背（2026-11-20，js/cutout.js，全离线 canvas——无依赖无 AI，纯色/渐变底效果好、
  复杂底靠手补）**：两个口——`XZ.cutAuto(src, opts, cb)`（一键智能去背：边缘取种逐种泛洪、
  对照**种子色**容差（对照邻居会把主体吃进去）；背景 >92% 不动手 `cb(png, true)`）与
  `XZ.openCutout(src, opts, cb)`（编辑器：智能去背＋点哪抹哪＋橡皮/还原＋容差三档＋
  笔粗三档＋撤一步(≤5)/重置；cb 给透明 PNG）。⚠ **编码必须 PNG**——canvas 的 webp 在
  Safari 编不出、JPEG 没 alpha；超 1.6e6 字符自动缩档重编。⚠ **编辑器是自建 overlay
  （`.cut-ov`，z 92）叠在当前 sheet 之上**，confirm 同一条路（append #app ＋
  `XZ.pushLayer`——层栈已从 app.js 暴露给模块），**不走 XZ.sheet**（那会先 closeSheet
  把批量上架层关掉、选好的图全丢）；Esc 归层栈管、不自挂 keydown 免得双层同关。
  ⚠ **画布必须画在 DOM `.cut-cv` 上**——首版把 putImageData 打到离屏 canvas，
  屏上全空；量具的画布中心像素断言守这个。落库 `XZ.media.putData(dataUrl)`
  （IDB 失败退 inline，pickImage 同口径）；换图 `XZ.boxSet(id,{k,in})`（boxSet 已补
  k/in 两格——历史聊天卡 m.box 自足不受影响，旧钥匙留给「查看存储」的孤儿清理）。
  入口三处：批量上架缩略图 ✂ 角标（**角标是 `<i>` 不是 button**——整盒模式缩略图本身是
  button，button 套 button 不合法；点击在 #bxThumbs 上 **capture＋stopPropagation**，
  防整盒模式连「定最终赏」一起触发）、批量「一键智能去背」（串行逐张、层关了就停）、
  编辑层「抠图去背」（`#bxEdCut`）。缩略图**不放**形制壳（工作台不是展示面）。
  量具 `tools/_smoke_box_cut_shape.cjs`（**24 项带反向对照**：映射逐类＋plain 反向/
  页面格子/头卡/聊天卡/详情层/存图 canvas/合成图四角 alpha/单色 skipped/叠层与 Esc/
  putData 两路/编辑层重抠端到端/刷新持久；自起 8797）。

- **周边四渠道（2026-11-21，用户口径「按 逛周边店 抽赏 线上购买 定制 4种情况分开；
  设计就是一个普通吃谷人会做的；联系人是用户喜欢的角色，同样，用户是联系人喜欢的角色」）**：
  一个普通吃谷人入手谷子就这四条路，四条**各是各的脾气**，页面也按这个分：
  · **逛周边店**（确定性）：街角谷子店的现货，看见什么拿什么，按价签付钱就走——
    店池 `XZ.SHOP_GOODS`（22 件，code-as-data、**无图**：名字／类目／价／字印 `em`／
    TA 的一句 `note`；价一律照 `XZ.merchPriceOf(cat)`，类别与 `MERCH_CATS` 同一套）。
  · **抽赏**（赌）：一番赏——就是上面 boxDraw/boxTaDraw 那套（赏级随机、拆一枚少一枚）。
  · **线上购买**（等快递）：网店目录 `XZ.ONLINE_GOODS`（10 件，两件标 `ol:1`「线上限定」），
    **付钱在先、货在后**：下单那一刻扣款（我的可透支、TA 的余额不够这一趟不下单），
    包裹 25~70 分钟后到（`XZ.ONLINE_SHIP_MIN`）；**我的到了不自动拆**——status 变
    `ready`，「拆包裹」等我亲手点；TA 的到了由钟自己拆。
  · **定制**（等工期）：品类 `XZ.CUSTOM_CATS` 六类＋自己写要求（≤40 字必填），
    制作费＝该类目默认价 ×2（`XZ.customFeeOf`），90~240 分钟后做好（`XZ.CUSTOM_MAKE_MIN`）；
    TA 的定制要求从 `XZ.TA_CUSTOM_SPECS`（8 句，TA 的声音）里抽。
  **双向都成立**：我收 TA 的谷子（我是 TA 的粉丝），TA 收我的谷子（TA 是我的粉丝）——
  同一份目录，谁买决定印的是谁；文案里「TA 的谷子／你的谷子」就是这两句话。
  **小票账一本**：`XZ.buyBook(cid)`（`g.bought`，条目 `{id, gid?, n?, em?, cat?, spec?, p, at,
  by:'me'|'ta', src:'store'|'online'|'custom'}`，新的在前，上限 `XZ.SHOP_KEEP` 60；
  老档只有 gid/at/p 的店池条目懒兜底 by:'ta'/src:'store'，零迁移；坏条目就地清）。
   `XZ.shopBook` 是它的兼容别名（展柜/量具老口径）。`XZ.goodsOf(gid)` 同时认店池与网店目录
   （`XZ.shopGoods` 仍只认店池）。在途单落 `g.orders`（`XZ.ordersOf`，上限 24）。
   ⚠ **2026-11-26**：小票被 `SHOP_KEEP` 截掉的那部分不再凭空消失——`stashBoughtOverflow()`
   在 `buyBook()` **和 `buyAdd()` 两处**都把溢出写进 `g.boughtKeep`（200 封顶，只供
   `XZ.cabShopOwned` 列可摆来源，不进主账）；只挡 `buyBook` 会漏掉每次新增那一下的截断。
   渠道入口也收紧：`storeBuyMe`/`shopBuy` 只认 `storeGoodOf`（店池＋补货池），
   `onlineOrder` 只认 `onlineGoodOf`（网店目录）——`goodsOf` 是「认得这件谷子」，
   不是「这条路买得到」。TA 侧订单拆完后那个通知**不再带 `oid`**（单已 `gRemove`，键悬空）。
  **我的入手走页面**：`XZ.storeBuyMe`（店里买，system＋谷子卡＋小票）、`XZ.onlineOrder`／
  `XZ.customOrder`（下单，只扣款＋system，落订单）、`XZ.orderOpen`（拆包裹／取成品，
  落谷子卡＋小票）。**TA 的手走钟**：`XZ.shopTick`（6~16h 逛店一次，2026-11-20 夜口径不变）、
  `XZ.buyTick`（挂 app.js 30 秒，shopTick 同族：网购 8~20h 一单 `ONLINE_GAP_H`、
  定制 26~60h 一单 `CUSTOM_GAP_H`、到点结算订单——TA 的自动拆掉落 system＋谷子卡＋小票，
  我的只标 ready；夜里不下单也不拆包裹，已到的不动）。全部 gated `permOn('shop')`。
  ⚠ 用词四条路各说各的：店＝「挑/买」，网上＝「下单/包裹/拆开」，定制＝「订做/做好了」，
  抽赏＝「拆/抽」——别混。⚠ 数据全挂 `data.boxes[cid]` 这一格（`bought` / `orders` /
  `shopNextAt` / `onlineNextAt` / `customNextAt`）——boxes 整格在 load 白名单上，别另开桶。
  ⚠ 聊天新卡种 `kind:'shop'`（`m.shop = {em,n,p,src,spec,note,tag}`，msgKey 已加）：
  抬头 tag＝「TA 的谷子」（我收的）／「你的谷子」（TA 收集我），来路行写店里买的／网上买的／
  定制的＋价；`note` 只画 TA 那侧（TA 的声音），`spec` 谁侧都画。
- **周边页七枚页签**（`data-t`：store／kuji／online／custom／ta／me／junk）：前四枚＝四条路，
  后三枚＝三本账（原「今日」改名「抽赏」进 kuji，原「TA 买的」并进 逛店 面板；
  线上/定制各有各的目录、在途单与收到的谷子）。`settings.boxTab` 记当前页签，
  老档 `today`→`kuji`、`shop`→`store` 就地映射。窄屏页签行横向可滚（v74 那套不变）。
- **展柜认这本账**：`XZ.cabShopOwned(cid)` 把小票账摊成「可摆的来源」（`shop:true`、
  `by` 按条目、`em` 字印、`src`/`spec` 带上），`XZ.cabOwned` 按侧并进（TA 买的在 TA 侧、
  我买的在我侧）；`cabPlace` 把 `em/shop/src/spec` 一起做成快照（账清了柜里那件照在）。
  没图字节的东西在柜里画成 `.cab-goods` 字印纸牌（**不是**「图不见了」——它本来就没图）；
  详情层按来路写明白（店里买的／网上买的——印的是你／定制的——照要求做的）。
  CSS 在 muse-views.css 末尾 **v76**（曾以 v75 编号被并行的通话段覆盖过一回，重发即此段）。
- **权限中心**：`XZ.PERMS` 的 `shop`（initiative 组「TA 自己去买周边」，def:true）管 TA 三条
  购买路（逛店/网购/定制）；抽赏那条路归 `box`。
- **谷子的默认图＋自传图（2026-11-21，用户口径「基本的美化应该要有默认的图片，也可以由用户自行上传」；
  二改「我要的是彩色的图片」——照真谷子重画成彩色商品图）**：
  店／网店／定制的谷子不再是裸字印纸牌。**默认图**＝`XZ.SHOP_ART`（js/box.js，31 幅彩色
  SVG 商品图，code-as-data 离线可用；照真谷子形制画：吧唧＝金属圈锡徽章、立牌＝亚克力
  角色牌＋透明底座、流沙＝液体亮片、色纸＝彩纸、胶片卡＝镭射渐变、毛绒＝团子
  ——参考四川新闻/36氪/知乎吧唧工艺帖的谷圈科普）。
  ⚠ **五改（2026-11-21，用户口径「画人画的太丑了，不要画人」）：人物全撤**。原先 `CHIBI()`
  画的粉发签名小人贴在十几件上，缩到货架 44~64px 小格五官糊成一团＝脏点，用户三度评丑。
  现在 `SHOP_ART` 31 幅**一律不画人脸**。`CHIBI()` 函数连同肤色 `#ffe9dc`／腮红 `#f7a8b8` 一并删净
  （签名笔迹 `#4a3f38` 留着，那不是脸）。
  ⚠ **六改（2026-11-21，同日第四轮评「还有啥可优化」选中「一物一符号＋修认不出的四件」）：
  满屏同一颗星又太单调，星全部退役**。五改把人物位全换成四角星，25/31 幅同一颗，缩到小格又成
  白点单调。**现口径＝一物一符号**：每件按自己工艺给专属识别元素——礼盒＝缎带结、吧唧＝镭射六瓣
  膜（不是星）、立牌＝亚克力厚边＋底座＋月牙、摇摇乐＝摆动弧＋晃动的亮片、纸雕灯＝层叠剪影、
  金属牌＝压印刻线、色纸＝**小风景矢量图**（粉天空＋暖阳＋两层远山＋湖面倒影；二改从汉字笔迹
  换成——**任何「点＋弧线」构图缩到小格都像五官**，直接上风景最干净）、胶片＝齿孔
  ＋画格风景（不再是黑片）、印章＝盖出的圆印迹（不再是图钉）、冰箱贴＝磁片＋长短不齐水晶簇
  （不再是六臂雪花）、娃娃＝双马尾＋蝴蝶结＋蓬蓬裙＋小腿背影（不再是帽子）、拍立得＝相纸小风景、
  镭射票＝副券条码、毛绒挂件＝小熊头（熊耳＋斜挎带＋吊牌）、毛绒玩偶＝连体坐姿熊抱心、
  娃娃＝发丝分缕＋褶皱裙背影、贝雷帽＝斜圆顶＋厚帽檐＋顶揪。
  ⚠ **七改（2026-11-21，用户点名「毛绒玩偶／毛绒挂件／Q版娃娃／贝雷帽也很丑」）：极简几何拼贴→体积＋材质**。
  这四件原是「圆＋弧」拼的：玩偶头身断成两个球＝雪人、挂件光圆圈、娃娃脸位一条弧线＝闭眼、
  贝雷帽扁半圆＝盖子。重画加**体积渐变＋材质细节**（发丝分缕／褶皱裙／毛边绒线／肚子缝线／
  厚帽檐＋绒面点／投影），靠轮廓和质感撑住，不靠脸。
  ⚠ **视觉陷阱第三例**：挂件原本「两对称粉耳＋横向弧丝带」缩到 64px＝眯眼笑脸，改成**斜挎直带＋
  小吊牌**打破对称。教训同色纸：不画五官不只查色值，**「对称两点＋弧线」构图本身就是脸**，必渲染肉眼看。
  判据 `_scratch/check_shopart_noface.cjs`：人脸 0／旧备份 13、星形 0／全星备份 25、15 件专属符号
  抽查齐备，全部带反向对照。备份 `_backup_shopart_star_20261121/`（全星版）＋`_backup_shopart_20261121/`
  （画人版）。
  ⚠ 硬口径：默认图**不画人、不画脸、不用满屏星**——用户点名三＋一轮，别再加回去。
  **三改（继续查资料回填）**：① 吧唧加**星闪膜**（白面斜光带＋碎星闪点——真吧唧的识别度在膜上：
  双闪/碎冰纹/星纹镭射）；② 贴纸改**白边模切**（模切贴纸的招牌是白边）；立牌加亚克力斜高光、
  明信片加邮戳；③ 店池补四件真品类（`卡牌/纸品` 加 拍立得 1200/镭射票 1500/咕卡 1000、
  `挂件/夹子` 加 流沙麻将 2200——价照类目表，图 a：instax/laser/guka/masse，都是常买的谷子）。
  店池 18→22 件。
  **四改（吃谷玩法考据，澎湃新闻/搜狐/买谷指南：现货售罄→补货→预售是店的标准节奏、
  限时受注错过等复刻、端盒＝整盒包圆）**：
  ① **端盒**（抽赏）：`XZ.boxBuyAll(cid, pay)` 把剩下的整盒一次拆走——照价付款（draw 按枚价、
  pre 按单抽价）、**不走每日额度**（额度管「抽」，端盒是「全要」），每枚落卡、盒空自动落战果卡；
  页面端盒钮余量 ≥3 才给按（一两枚直接拆完），确认框给总账，付款方跟 payMe toggle；
  ② **本期限定**（逛店）：`XZ.STORE_MORE` 补货池六件（耳夹/戒指/项链/手链/贝雷帽/晴雨伞——
  全是 MERCH_CATS 既有单品、价照表），`XZ.storeRestockTick`（挂 app.js 30 秒，**不挂权限闸**
  ——补货是「店」的行为）隔 6~16h 从池里轮换一件挂上，落一行 system 门铃；货架顶挂
  「本期限定」格（storeBuyMe 只认在挂的，换期就买不成＝现货售罄等补货）；**TA 会赶限定**
  （shopTick 30% 概率冲限定）；`goodsOf` 认补货池（小票/图鉴照画）；图鉴把补货池收进册；
  ③ **预定款**（线上）：ol-doll 标 `pre:1`（限时受注口径），`XZ.ONLINE_PRE_MIN=[180,300]`
  ——付了款等做货 3~5 小时发货，下单话术/在途行/TA 的包裹三处都按预定另说。
  数据挂 `boxes[cid]` 的 `storeNow`/`storeNextAt`（白名单整格）；订单条目带 `pre`。
  量具 51 项（加端盒往返与盒空反向、补货排期/轮换/换期买不成反向、TA 赶限定钉概率、
  预定档时长、页面侧限定格与端盒钮）。CSS 末尾 **v79**。⚠ 这是**内容图**（商品照片层），
  同头像/毛色瞳色一类用户内容——不上全站「只冰蓝」的 UI 规矩，UI 件照旧灰阶；
  图的底板色 `--goods-plate`（昼 #fcfcfb／夜 #2e2e2e）在 themes.css。
  目录条目带 `a`（图种），`XZ.goodsArtKind(ref)` 按 gid → 目录 `a`、cat → 定制品类 `a` 反查；
  `XZ.goodsArtHTML(ref, cls, em)` 画图：有自传图 → `img[data-media]`（各页自己的 hydrate 管）、
  没有 → 默认 SVG、连图种都没有（老档条目）→ `.plain` 字印纸牌（老路保留）。
  ⚠ 渐变 id 口径：`xz-hair`/`xz-gold` 是**同一份定义**在多幅图里重复出现（首见即所得，
  定义全等所以无害）；其余渐变前缀各自独占——新加图别共用别人的 id。
  ⚠ SVG96(defs, body) 两个参数**都要给**：只给一个会把整幅画落进 <defs> 隐形
  （clip/stamp 首版就是这么空掉的，评审板 `_scratch/_art_board.cjs` 逐幅看）。
  **自传图**：周边页「谷子图鉴」（store 面板头那枚钮）列出店＋网店全部谷子，点一件可
  「上传自己的图」（`media.pickImage` 压 900 落 IDB，`settings.shopArt = { gid: 裸钥匙 }`
  ——data-media 同一口径、data: 内联不收）或「撤掉」回默认；哪件换了图，
  货架／目录／订单行／小票／聊天卡（`m.shop` 带 `gid`/`cat`，msgKey 整包取签）／展柜
  （快照带 `gid`/`cat`，账清了柜里那件照画）全站跟着换。CSS 在 muse-views.css 末尾 **v78**。
- 量具 `tools/_smoke_shop.cjs`（四渠道版，见该文件头注释）。

照言字卡那套分三节，每节都带自己的测试钮（开关点了要有回音）：

**后台保活**（`settings.keepAlive`，默认开，`js/keepalive.js`）
- 切后台播一段近无声 WAV（独立 `<audio>`，不碰 `sound.js` 的 AudioContext 单例）＋ MediaSession 元数据，让回复链的 `setTimeout` 继续走。**它是后台通知的前置**——页面被冻结则回话不来、通知也弹不出。
- **只在后台播**（2026-11-18 改）：切后台那一拍（visibilitychange）才起播、回前台就歇——
  前台本来就有人看着，24/7 空转耗电、系统媒体托盘常驻一条「后台保活」是旧病，别改回去。
  首次手势解锁 autoplay（`bindUnlock`：播一下**立刻按住**，iOS 认「元素在手势里播过」）。
  `XZ.keep.state()` 是唯一判据（on=意图 / audio=真在播 / armed=已武装）；
  面板的「保活状态」行照它说人话：**前台歇着是常态**（「已开 · 前台歇着，切到别的窗口才开始播」），
  别把「意图开着但音频没起」说成「正在保活」，也别把前台歇着当成故障。
- 屏保 Wake Lock 不申请（言字卡撤下同一口径：发烫且于保活无益）。

**系统通知（切后台）**（`settings.bgNotify`，默认关）
- `document.hidden` 且有权限 → 系统通知。开关打开时才 `notify.ask()` 申请权限，拿不到就回滚开关。老档 `notif:true` 迁移成 `bgNotify:true`。
- `bgNotifySrc = { chat, letter, ask }` 来源筛选；**缺键＝全开**（加筛子前就是不分来源，别把老档静音）。调用点靠 `o.src` 标记：聊天 `chat`（回话/拍一拍）、信箱 `letter`、问答 `ask`。
- `bgNotifyNoDedup`：默认关＝同来源连发只留最后一条（tag 固定互相顶掉）；开着时 tag 带时间戳，每条各弹各的。
- 「通知测试」按 `XZ.notify.test()` 的返回值说清为什么没弹（开关关 / 没权限 / 不支持）。

**桌面前台弹窗**（`settings.deskPop`，默认开）
- `notify.send/notifyFor` 在前台时受它管；关了返回 `'off'`。**`XZ.notify.fg()` 直调也受这枚总闸管**——2026-11-18 拆通道后 `fg` 里只剩消息类横幅＋「通知测试」，没有操作反馈这一族了。
- `deskPopSrc` 来源筛选（同口径）；`deskPopRows` 1/2 行；`deskPopClose` 画不画 × 关闭钮（`.fg-x`）。
- **「正看着这条消息」就不弹，是页级＋会话级双判据**（`notify.js` 的 `watching(o)`）：
  同一页**并且**同一会话（`o.cid`）才算看着。只判页面是半套判据——在 A 的聊天页里
  B 的回话要弹、点一下切过去；信箱寄给当前这一位的信已经在聊天里落了一行系统话，
  也不该再压一条一样的横幅（用户 2026-11-18 报的「当前联系人还弹」就是它）。
  ⚠ `notifyFor` 里**不许再加 `if (XZ.view === view) return 'in-view'`**——2026-11-19 血泪：
  这句页级覆盖把 watching 的双判据废成「只看页」，在 A 的聊天页收到 B 的消息直接吞掉不弹，
  量具 `_smoke_notify_click.cjs` 守（撤销即红）。`_smoke_notify_switches.cjs` 里那条
  「notifyFor 无 cid → 交回 watching/开关」的断言是配套改的，别改回「当前页 in-view」。
- 聊天类横幅点头条统走 **`XZ.notify.openChat(cid)`**（2026-11-19）：先 `switchContact(cid)`
  再 `go('chuanxun')`。旧 action 只 `XZ.go('chuanxun')`——人已在聊天页时 hash 不变、路由
  当场 return，停在 A 看不到 B 那条，正是「浏览器说有新消息、聊天里没收到」的根源。
  11 处调用点（core 2／聊天页 4／ask／box／glyph／player 2）全收口；**信箱那条 action 例外**
  （要带 `pendingLetter` 直达某一封，core.js），别套 openChat。后台系统通知点头条同走这里。
- 横幅形制照言字卡 deskpop：头像＋名字＋来源小签（信箱/问答挂签，聊天不挂）＋一句正文；
  同 `uid` 原地更新不占两行；6 秒自动收起；点击直达（action 由调用点给，聊天默认回聊天页）；
  右滑/拖拽关闭（>30px 或 >0.6px/ms 判关）；全屏层（整页 sheet／抽屉／站内确认框）在位时让路；
  正文清洗（dataURL→[图片]、语音 key 取名、超 40 字截断）。

### 5c. 操作回执走 toast（`XZ.toast`，2026-11-18 拆通道）
- 「加好了 / 导出好了 / 开关已开启 / 读不进来……」这一族**一律 `XZ.toast(正文)`**，
  不再画成横条——旧版它们跟新消息横幅共用 `.fg-stack`，人在字卡库里加一句话顶上就冒一条
  「像 TA 说了什么」的弹窗（用户报的「莫名其妙有弹窗」就是它）。静态守卫在
  `tools/_smoke_deskpop.cjs`：`XZ.notify.fg(` 只许出现在 `notify.js` 自身与两条通知测试。
- toast 是一句话、不可点、不占横幅的行、同文案 1.2s 去重、不受 deskPop 管（回执永远可见）；
  挂在底栏上方（`.toast-stack` bottom:168px，别压输入框）。
- 消息类调用点补 `cid` 与 `uid`：聊天 `uid:'chat:'+cid`、信箱 `uid:'letter'`、问答 `uid:'ask:'+cid`。
  「走进即收」：`switchContact` / 聊天页 mount → `dismissChat(cid)`；进信箱页 / 摊开信 → `dismissSrc('letter')`。

出厂＝保活开 / 前台弹窗开 / 后台通知关 / 三来源全勾 / 2 行 / 不画 ×。
量具 `tools/_smoke_notify_switches.cjs`（三开关 + 来源筛选 + 去重 + 存储，全部含反向对照）与
`tools/_smoke_deskpop.cjs`（横幅形制与会话级判据，含反向对照）。

### 5b. 查看存储（设备面板）
- 三节：**各处占了多少**（localStorage 枚举全键：`xuzika-v1` 整份存档 / `xuzika-pics` 内联图＋草稿偏好等「本机其他字节」，每字符 2 字节 UTF-16 口径；字卡/聊天/信件条数；IndexedDB 按 MIME 分图片/语音/其他）→ **能腾出来的**（孤儿媒体）→ **浏览器配额**（`navigator.storage.estimate()`，拿不到就直说）。
- IDB 一次游标 `XZ.idbScan()` 同时产出分类统计与 key 清单（老 `idbStats/idbKeys` 留薄壳给量具）；清完就地 `refresh()`，不 `closeSheet()+openStorage()` 把面板闪掉重开。
- 孤儿判定只走 `XZ.idbOrphans(scan)`；豁免清单唯一来源 `XZ.idbPinned(key)`（sound:/plfile:/pllyr:，写入侧用 `XZ.idbPin(prefix)` 登记）。裸 `img-`/`voice-` key 仍由 `XZ.idbRefs()` 认作活引用；别在面板里另列前缀（曾两次把用户传的歌当孤儿）。
- 清理走 `XZ.idbDelMany(keys)` 单 readwrite 事务，回报 `{ok,fail}`；失败项留在列表里可再清，toast 报实际清掉的项数与字节。清理前 `XZ.confirm`。

### 5d. 版本更新面板（`XZ.openVersion`，2026-11-21 按天分组）
- **一天发好几版是常态**（2026-11-20 一天 30 版），面板因此按「天 → 版」两层排：`.ver-day` 是一个日期
  分节（`<time>` 只在节头写一次，多版时右侧带「N 版」），节里每个 `.ver-entry` 才是这一版
  （版本号＋版名同一行，条目在下）。旧结构是「一版一节、日期写在每版里」，同一天会重复三十遍——用户
  原话「当天的内容没有收在一起」。
- 分组在 `XZ.openVersion` 里做（按 `e.d` 归拢，不新增数据结构），分节之间一道 `--line-2`、节里各版之间
  一道 `--paper-line`；日期认不出的条目自成一组沉到底，天按日期倒序排（数组里偶有夹错日期的条目）。
- 版名 `.ver-name` 走 `--f-sans`（等宽字里的中文会散架），版本号走 `--f-mono`。
- ⚠ **更新记录里不写别站站名**（言字卡 / mochi / deskpop 这类，全是用户自己别的站，用户口径
  2026-11-21：「我都是按我自己别的网站做的，没有必要说明」）。写「整段收口」就够，出处留在代码注释里。
- 量具 `tools/_smoke_version_days.cjs`（9 项：分组数＝不同日期数、条目不漏不重、版内不再写日期、
  面板文字无别站站名、旧提示已删；顺手出 `_shots/ver_days_top.png` / `_ver_days_mid.png`）。
  半夜跑量具会撞「夜里免打扰」弹层，量具里按 `.confirm [data-r="off"]` 先关掉再截图。

## 6. 红线

1. **全站的视觉是一套**：不管换哪种主题／季节，首页/聊天/信箱/抽字卡/占卜/字卡库共用同一套
   面板、控件与强调色，别一页一种。
2. **零件只画一次**：面板、按钮、气泡、弹层、印章都在 `css/muse.css`；页面里只排位置。
3. **三页不互相调函数**：只通过 `XZ.*` 内核通信；页面之间连 DOM id 都不共享。
4. **手写体只写短句**：引句、编号、落款。正文和按钮用系统字。
5. **强调色只有一支**（冰蓝 HSL 204°），别再引入第二种色相。
   **全站只这一支蓝**（用户 2026-11-18：「怎么可能红色啊，我只要这个蓝」）：
   以前那档朱砂 `--seal` 已经整支删掉，挂断键、印章、确认框的危险档
   一律走 `--accent` 系。底色与雾层必须中性偏灰，
   一带蓝就跟强调抢色相，页面就显脏（2026-11-17 定的规矩）。
5c. **漏蓝也不许有**（2026-11-19，用户：「颜色莫名其妙的有一点点蓝色，还很突兀，还不如灰色」）：
   底／纸／墨／线／影／雾／天光／头图占位一律**零色相的灰阶**，
   冰蓝只许出现在**强调件 `--accent`** 与**雪霜的光 `--ice`** 两处。
   墨色那一层（`--text`/`--text-2/3/4`）是全站最多的颜色，它一带冷，满屏字就发蓝。
   去色相时**保持明度不变**（`tools/_to_gray.cjs`），对比度一条不动。
   量具 `tools/_blue_audit.cjs`（逐页扒颜色、按蓝味排）；改完它应该只剩
   `--ice` 的雪花/冰晶 与 `--accent` 的强调件两处。
5b. **不要深蓝**（用户 2026-11-18：「现在为什么还是很多深蓝，太丑」）：
   - **夜里不许是一块蓝布**：夜的底／纸／雾层／天空全部**中性深灰**，
     冰蓝只留两处——强调件 `--accent`、雪与霜的光 `--ice`（「我」气泡 2026-11-18 也收成中性灰了）。
     改前量过：夜里 82%~98% 的像素偏蓝；改后 0.02%~1.4%（`--msg-out-bg` 的手牌除外）。
   - **深蓝不许当文字底子**：主按钮、分段控件选中态、开关、发送纸飞机、
     挂断键、牌背大字 —— 一律走「**墨字 ＋ 中性淡底**」（`--text` ＋ `--tint`），
     跟问答面板那套口径一致（`css/muse-views.css` 里 `.ask-f` 的注释是同一句）。
   - **深蓝实底一律没有**：
     **开关与多选胶囊不带色相**（2026-11-18 用户圈着回复设置那一屏：
     「很多蓝色和黑色，太丑了，我不要这个蓝色」——上一版是淡冰蓝底 ＋ 冰蓝描边 ＋
     **墨色钮芯**，一块蓝配一个黑点，两样都被点名）。
     开关现在的口径：中性灰轨道（`--sw-off` / `--sw-on`）＋ **白钮芯**（`--sw-knob`），
     状态只靠钮芯位置与轨道深浅说；多选胶囊（`.sym-pick`）选中＝中性浅灰底
     （`--tint`）＋ 墨字加粗，未选中＝玻璃淡底。四套主题各给一份，别让回蓝。
     ⚠ 别退回「淡冰蓝底」那一版，也别给开态换墨色钮芯；
     ⚠ 也别图省事改成「白底浮起」——近白纸上两档都白，读不出哪几枚是开的。
     挂断＝墨底白字（`.cm-hang`、`.call-btn.call-end .cb-ic`）。
   - **大面不许是淡蓝**（2026-11-18 晚，用户：「帮我检查其他页面，其他页面也有这种问题」）：
     占卜牌背、「抽一张」「寄出」「封寄」、联系人主页选中的快捷入口、
     字卡库的装订线、消息里的引用块、我这一侧的气泡 ——
     原来全是 `--accent-fill` 淡冰蓝（或 `--msg-out-bg`），现在一律 `--tint`／中性浅灰
     （四套主题各一份，见 themes.css / winter.css）。
     ⚠ 别照「accent」这个名字再给大面刷蓝：`--accent-fill` 已经改名并中性化，
       蓝只留在小字、1~2px 细线上（**小圆点 2026-11-19 起全站退役**，见下条清单）。
   - **图标一律墨色**（2026-11-18 用户连着圈了三处：头像角上那枚笔、
     通话方式那两枚话筒／摄像机、状态库里那枚 ✓）：
     **矢量图标不许用 `--accent`**。图标跟着所在容器的字色走（`--text`／`--text-2`），
     淡冰蓝底 ＋ 墨色图标；头像占位（人形 path）同理，跟站内其它占位头像一样是墨色。
     深冰蓝只该出现在**小字、1~2px 细描边**上——（原本还有「小圆点」，2026-11-19 用户
     一句「圆点都删掉」之后全站不再有装饰性圆点）。
   - **确认框的危险档**（`js/app.js` 里 `XZ.confirm` 的 `opts.danger`）：
     中性淡底（`--tint`）＋ 墨字，比取消钮重一档，
     **不是一块深冰蓝实底**（旧写法 `background:var(--accent)`，已改）。
   - **冰蓝只剩小面积**：下划线、印章、小标签、hover 态——这些留着，
     它们是「那一支蓝」的正常存在，不算「很多深蓝」。（小圆点不在此列：2026-11-19 已全站退役。）
   - **冰蓝做「光」，不做「墨」（2026-11-18 晚两次反馈定稿）**：
     ① 先把上一轮的收蓝做到「一点冰蓝也没有，只有灰，很丑」被用户打回；
     ② 于是把选中态的字染成 `--accent`，用户又打回：「有蓝的地方又太丑，还不如之前」。
     **结论：蓝不许落在字上**（一排蓝字读着像链接，比灰字还难看），
     只做「光」——1px 霜边、光圈（小圆点 2026-11-19 已退役）。
     现在全站的口径（规则在 `muse-views.css` 末尾的 **v15** 段）：
     · **选中态＝中性底 ＋ 1px `--ice` 霜边**（`box-shadow: inset 0 0 0 1px var(--ice)`）：
       `.seg`／`.rp-tab`／`.lib-tab`／`.stk-books`／`.pk-chip`／`.lib-catpick`／
       `.cd-chips`／`.gift-cats`／牌桌两排 `.seg`／`.pf-span.sel`／`.ds-day.sel`；
       本来有 1px 描边的（`.xn-theme`／`.lt-who`／`.lt-dir .fchip`／`.lt-mgmt`）
       直接把描边换成 `--ice`。字一律墨色。
     · **小圆点：2026-11-19 用户口径「圆点都删掉」，全站装饰性圆点退役**——已删的四处别加回：
       `.pf-tab.on::after`（联系人主页选中的入口）、`.pf-dot`（此刻状态前）、
       `.drawer-item .dot`／`.ent .dot`（死样式，顺手清）、`.gp-dot`（抽字符／抽周边今日额度点）、
       `.lt-today.unread .who::before`＋`.mail-row.unread .env::before`（未读点，未读改由墨色层级说）。
       还在的两处是**动画**不是记号：正在输入三点（`.msg-bubble.dots i`）、表情包加载三点
       （`.stk-wait .stk-wdots i`）；录音红点 `.cx-rec .rdot` 同理（它在说「正在录」）。
       ⚠ 底栏面板点亮那粒 `.cx-nav button.on::after` 更早（同一天）就删了，别照旧清单加回。
     · **光圈／细线**：`.cx-ava` 外 1px `--ice` 圈、引用块左缘 2px `--ice`。
     · **`--accent-2` 是「冷灰」不是蓝字**（H204°、S≈16%，四套主题各一份，≥4.5:1）：
       标签、编号、小戳、节标题落在它上面，页面才有「冷」的温度。
     ⚠ **别再退回「选中态文字染 `--accent`」那一版**（2026-11-18 二改被否）；
       也别把 `--accent-2` 调回纯中性灰（那就是「只有灰」那一版）。
     ⚠ 仍然不回的（用户亲自否过，别「顺手」加回）：图标（笔／话筒／✓ 一律墨色）、
       气泡（我灰 TA 白）、开关（中性轨道＋白钮芯）、主按钮与发送键（墨字＋中性淡底）、
       拼接符号胶囊（墨字＋灰底）、装订线（「不要蓝条」）、蜡印（中性印泥）、
       牌背／手牌（`--tint`）、淡蓝大面。「大面不铺色」这条红线没变。
   - 新变量 **`--solid`**：不透明实色（头像圆牌／顶栏浮钮／名字胶囊）。
     浮在消息上不能透字，所以不能用 `--paper`（冬天 .96），更不能写死色值——
     写死的 `#232a34` 当年就是夜里那块蓝的源头。
   - 量化口径（改完自己量一遍）：`_scratch/blue.py` 族脚本按 HSV 取
     「偏蓝且饱和 >0.28」的像素占比；`--text`/`--paper` 改完必须 `node _shots/contrast.cjs`。
6. **面板分层靠阴影，不靠边框**：`--shadow-1/2/3` 三档，各有各的职责。
7. **每一层都要能退回去**：页面顶栏与弹层页眉是同一副骨架——左「‹」返回、标题居中、右动作。
   写新页面时先把这一副抄走，别各页自己发明一套。
   （聊天页是主页，没有「‹」——它左上角那枚是切功能页的抽屉钮，这是唯一的例外。）
   ⚠ **「‹」的落点只有一个算法：`XZ.back(兜底页名)`**（`js/app.js`，路由里维护
   `XZ.from` / `XZ.fromHash`）。能回上一页就回上一页（连 `?cid=`/`?scope=` 一起带回去），
   没有上一页（刷新、深链、通知冷启）才落这一页自己的兜底。
   **别在页面里写死 `location.hash = '#/xxx'`**——入口一改（撤一枚钮、多一条进路），
   写死的那句就退错一层：2026-11-21 一天里同一个病三处（精神体页回联系人页、
   展柜从抽屉进却回周边页、信箱从联系人页「回信」进却回聊天页）。
   兜底页名挑「不知道从哪儿来时最像老地方」的那个（信箱/字卡库/抽字符/占卜/经期→home、
   展柜→box、周边记录→box），它**不表示**「上一页是谁」。
   量具 `tools/_smoke_backs.cjs`（16 条：抽屉八页各回聊天页、周边→记录/展柜各回周边页、
   联系人页→字卡库/回信各回联系人页、长按头像→精神体回聊天页、无来路落兜底；带反向对照——
   任一处改回写死，对应那条当场红）。
8. 不手改 `_shots/` 里的验收产物；截图脚本每次跑都重生成。
9. **聊天贴底只认「跟随态」，不认死阈值**：`follow` 由 scroll 事件维护
   （gap < 80 算在底部），容器/内容尺寸变化由 `ResizeObserver` 补底。
   别再写 `gap < 140` 这类一记判定——软键盘一弹聊天区矮 340px，同一份内容
   立刻被误判成「人在翻历史」，连自己发出去那条都不拉到底（见 `_shots/scroll_follow.cjs`）。
   两条例外必须守住：**我自己发的无条件贴底**，**翻历史时 TA 来的不拽人**。
   「我发」的口径包括**面板里我亲手点的「TA 发」页签**（红包/礼物的模拟发送）：
   那也是用户的主动动作，必须带到最新——2026-11-19 用户报「红包卡出现了但聊天
   不在最新位置」，根因就是「TA 发」的红包 from='ta' 吃了不拽人规则（量具
   `tools/_smoke_rp_scroll.cjs`，E 案带撤销修复会红的反向对照）。另外
   sendRp / sendGift / sendPic / sendSticker / doPoke 都是**先 hidePanels 再 push**——
   贴底落在最终布局上。另一族：**用户亲手点的卡片手势**（领取/退回 TA 的红包卡，
   rpClaim/rpReturn）落 system 回执结尾，也要 `follow = true` 拉到最新——
   这仍是「我亲手做的」，不是 TA 自主来消息。同一量具 `tools/_smoke_rp_scroll.cjs`
   F/G 案守着（撤销 follow 会红）。
   内容变高（发图/字卡）时 `scrollTop` 不动而 gap 变大，这是**内容撑的**不是人翻历史，
   `scroll` 事件里要拿「程序上一次落底的位置」把它滤掉，否则跟随态一抖就不补底了。
10. **发消息不许整表重画**：`xz:data` 每次派发都到聊天页的 `onData`，发一条至少派两次
   （自己一条 + TA 的「正在输入」），TA 回话还要再派。列表只在「老签名是新签名的前缀」
   时末尾追加；换人/改名/换头像/题卡作答才整表重画。「正在输入」不算消息签名，单独增删。
   头图与头像也只在内容真变了才写 DOM（见 `tools/_smoke_no_flicker.cjs`）。
   ⚠ **头像必须算进 `paintList` 的 ctx 签名里**（`js/view-chuanxun.js` 里那个 `avaKey`）。
   头像挂在每一条气泡旁边，却不住在消息里：只换头像时 keys 一条没变、名字也没变，
   增量分支就当成「只多了几条新话」，已渲染的旧气泡永远挂着老头像 ——
   头图换了、新发的消息换了、旧消息纹丝不动（用户 2026-11-18 报的「上传完头像聊天页没变化」）。
   量具 `tools/_smoke_avatar_refresh.cjs`。
   ⚠ **「正在输入」那三枚点必须永远挂在列表最末**：增量分支只往末尾接新气泡、不碰它，
   于是 TA 的话一落地就被接到三点**上面**，读成「他说完最后一句才开始打字」
   （用户 2026-11-18 截图：`……` 夹在「怎么了」和「刚刚又想到你了。」中间）。
   `syncTyping` 每回都要把它挪回末尾（`list.appendChild(node)`），不能只在缺席时补一枚。
   量具 `tools/_smoke_typing_order.cjs`。

## 7. 还没做的（别当成 bug）

- ~~多联系人 / 群聊~~ **群聊 2026-11-21 已做**（见「群聊」一节：伪联系人模型＋成员 cid 名单＋push 自动署名）。
  ~~按成员设置/@ 点名/#216 路由~~ 2026-11-26 与 2026-11-28 已补齐（按成员设置/@ 点名见群聊节；
  #216 路由与专属绑群见 2026-11-28 那两条）。**还没做的只剩：多联系人向的信箱**——言字卡明确不做群信，
  信箱保持按人各一本（见群聊节 2026-11-28 那条），这一格空着是口径不是欠账。
- ~~网易云 / QQ 音乐账号~~ **2026-11-28 划掉**：一起听 2026-11-26 整体退场（内核挪 `_retired/js/`），
  账号登录那两行随功能一起没了，别再当活账。
- **云同步**：存档只在本地（浏览器/APK WebView），换机或清缓存即丢，导出／导入 JSON 是唯一备份手段；
  真云同步（WebDAV 或后端）没做。
- ~~APK~~ 已做（正式签名 0.3.125 起，见「APK 通知媒体」那几条）。

## 8. 验收

```bash
python -m http.server 8766      # 另开一个窗口常驻
node _shots/probe.cjs           # 六页截图 + 走一遍回复链 + 收集控制台异常
node _shots/audit.cjs           # 版式体检：29 项版式断言 + 返回键真的能不能返回
node tools/_smoke_draw_themes.cjs  # 字卡库方向隔离 + 四屉池子接线（2026-11-21 并口改判：出厂即空库/老档迁移/反向对照，26 项）
node tools/_smoke_cd_draw.cjs      # 字卡抽屉四屉×两模式（2026-11-21 并口改判：四屉同一口公用＋专属主字卡池，45 项）
node tools/_smoke_dl_lib.cjs      # 日程字卡库：合并入口＋用途 tag 互切 / 三类自添 / 硬隔离 / 旧按钮已删 + 反向对照（56 项）
node _shots/contrast.cjs        # 对比度体检（四个主题各过一遍）
node _shots/scroll_follow.cjs   # 贴底量具：键盘压矮/发图/翻历史四条断言
node tools/_smoke_no_flicker.cjs  # 发消息不闪屏：列表重建次数 + 反向对照（5 项）
node tools/_smoke_media_size.cjs # 图片/表情包两档 110/220 + 发送端分流 + 反向对照（20 项）
node tools/_smoke_avatar_refresh.cjs # 换头像后旧气泡跟着换 + 发送仍走增量 + 反向对照（6 项）
node tools/_smoke_typing_order.cjs # 「正在输入」三点贴最底 + 反向对照（13 项）
node tools/_smoke_mail_proactive.cjs # 信箱机制：按人排钟/额度/分册/夹图/回信归属/当面摊开 + 反向对照（77 项）
node tools/_smoke_ta_gender.cjs   # 称呼（性别）：默认 TA / 三枚胶囊 / 正文与预览不动 / 反向对照（19 项）
node tools/_smoke_poke_avatar.cjs # 聊天页点 TA 头像开拍一拍 / 只开不关 / 我那枚与顶栏那枚不受牵连 / 反向对照（11 项）
node tools/_smoke_poke_mine.cjs   # 拍一拍「我的」书（2026-11-21）：TA 池硬隔离（反向：lib 空时 pokePick 抽不出）/ 三本书 / 开面板兜底落在有货的书 / 存入选中组去重、书空自动建「常用」/ 本册管理器（建组/改组名/添句去重/删句×/删组确认）/ 换书退管理器 / 空态「去添加」/ load 白名单刷新不丢（26 项；自起 8798）
node tools/_smoke_msg_menu.cjs   # 长按消息：复制/引用/撤回/删除（删除按设置开关）/ 引用条与引用块 / 红包卡例外 / 反向对照（45 项）
node tools/_smoke_glyph.cjs      # 抽字符：池形(全 emoji)/纯随机分布/每日额度/TA 钟到点兑现/按天额度/聊天事件记号尺寸/无编叙事/硬隔离/msgKey/旧键清理/刷新持久 + 反向对照（34 项）
node tools/_smoke_box.cjs        # 抽盲盒：铺子增改删与上限/每日额度/TA 钟门铃＋卡自足＋隐藏款另说一句/权限闸/硬隔离/msgKey/导出行/刷新持久 + 反向对照（25 项）
node tools/_smoke_gift_claim.cjs # 礼物便笺：待TA收/蜡印赠 / 必领 giftRespond / 卡上回句落册 / 回礼出卡我点领取（印变收）/ 补一句 / 老档兼容 / 反向对照（39 项）
node tools/_smoke_takeout.cjs    # 外卖：底栏与改名 / 面板两屏 / 按店购物车 / 结算与扣款 / 状态三档推进 / TA 回执只一次 / 自己点 / 刷新 / 群聊与精简 / 搜索摘要 / 新版式形制与反向对照（121 项；自起 8803）
node tools/_smoke_takeout_auto.cjs # TA 请你吃外卖：出厂与设置行 / 首拍只排期 / 概率0·关闸·夜间·过期·额度·路上单反向 / 命中扣 TA 余额落 TA 侧小票 / 送达回执一次 / 群不排期 / 刷新持久（32 项全带反向对照；自起 8813）
node tools/_smoke_ask_seq.cjs    # 问答排序题：第四题型 / a.order 名次 / 卡面按名次排列 / 洗牌非平凡 / 老题型回归 / 反向对照（自起 8778）
node tools/_smoke_reply_odds.cjs # 回话概率（照言字卡）：引用 / 撤回补发 / 已读不回 / 主动开口 / 白名单持久（31 项，全带反向对照；2026-11-28「话没说出口」删后相关断言同步退场）
node tools/_smoke_stk_fav.cjs  # 表情收纳：【喜欢】概率接线 / 【想收到】两模式抽取（chip 开视图→我自己抽/请 TA 抽·拒绝回话不落账·三类各自冷却·刷新持久）/ 旧键作废 / 查重（41 项，全带反向对照；自起 8793）
node tools/_smoke_stk_mine.cjs # 2026-11-20 三改：顶栏模式钮＋文字两档 / 混排表情包 110 档 / 「我的」书全链（41 项；自起 8795）
node tools/_smoke_ts_attach.cjs # 图文并发：面板三档（自动/插入/直发）/ 附件条图文同泡 / TA 侧 tsAttach 附带 / 整条换优先（29 项，全带反向对照；自起 8794）
node tools/_smoke_cd_draw.cjs # 字卡抽屉随机抽取四屉（想收到/正在想/没说出口/秘密）：两种模式（我自己抽/请 TA 抽·拒绝不落账）/ 静候 3 秒 / 2~10 张整屉覆盖 / 跨屉去重 / 四屉各自 10 分钟冷却 / 中途收起不消费 / 空池指路 / 刷新持久·白名单源头（33 项全带反向对照；自起 8796）
node tools/_smoke_deco.cjs # 装扮权限（抽屉「这一位」组的整页面板）：出厂兜底 / data.deco 白名单持久 / 抽屉入口·整页壳·快捷入口反向 / decoChange（池子≥2 才换·去重·头像镜像）/ decoTick（首拍排期·pct=0·off·过期宽限）/ 聊天页 .cx 接线·旧头像跟随 / 手改脱离池子（31 项，全带反向对照）
node tools/_smoke_deco_batch.cjs # 装扮批量添加（自带 server）：内容去重/14张/15行/方案池at/大池一页/导出带图/死钥匙（27 项）
node tools/_smoke_perm_center.cjs # 联系人行为权限中心：20 项清单·出厂值 / perm 桶持久与原键复用 / 红包·字符·媒体·收纳四路关开对照 / 抽屉入口与整页面板 / 三预设与精简入口刷新持久（31 项；需 8766 端口）
node _scratch/xz_motion_check.cjs # 动效收尾（v19）：关闭动画只挂手点口 / 切页走 View Transitions / 消息入场只挂增量 / 图片落定 .arrive（14 项）
node tools/_smoke_layer_keys.cjs # 层与手感（v20）：Esc 关最上层（抽屉/整页弹层/先关最上面）/ 焦点进层 / 焦点归还 / Tab 焦点陷阱 / 切页滚动记忆（聊天页不还原）/ 按下有回音（16 项，全带反向对照；自起 8781）
node _shots/shot_matrix.cjs _shots/matrix   # 四态对照截图（透光/夜色 × 冬/常温）
node _shots/shot_pages.js _shots/warm   # 只截六页（快）
```

> **测试工具链本地化（2026-11-19）**：`ws` 已装在项目本地（`package.json` +
> `node_modules/ws@8.22.0`），75 个脚本不再写死言字卡项目的绝对路径。
> 所有 CDP 量具在 `PROFILE` 声明后挂了退出自清理钩子——**带 8 次重试**：
> `chrome.kill()` 之后子进程还握着文件锁，立刻 `rmSync` 会静默失败（实测过），
> 必须等几拍再删。兜底脚本 `node tools/_cleanup_profiles.cjs [小时] [dry]`
> 只清 `%TEMP%` 下超时的 `xz-*` 目录，`dry` 先预演。原脚本备份在
> `_backup_ws_20261119/` 与 `_backup_cleanup_20261119/`。

脚本会：清存档 → 六页截图（home / chuanxun / letter / divine / cards）→ 真发一条消息走完回复链 →
真寄一封信看信箱 → 开一遍表情面板 / 字卡抽屉 / 问 题（四题型各一道） / 拍一拍 / 通话 / 设置 → 占卜抽一张并记进聊天 →
收集 `Runtime.exceptionThrown` 与 `console.error`。**errors 必须是空数组**。
截图落在 `_shots/*.png`，肉眼过一遍再交付。

> ⚠ **出题卷的答案是一行一格**（2026-11-19 起 `#askRows` 里的 `.ask-row-in`，旧 `#askOpts`
> textarea 已删）：probe 填答案走 `fillOpts(lines)`——先点 `#askAddRow` 补够行数、逐行写值＋
> `input` 事件，**多出来的行一律擦空**（旧 textarea 是整段覆盖；不清会把上一题的草稿混进这一题，
> 排序题实抓过第 4 行带着多选的词）。别按旧 `o.value='a\nb\nc'` 写回去，那一步会直接抛空引用。

`audit.cjs` 量的是「看不出来的毛病」：元素出界、文字被裁、标题没居中、标题压到右上角动作、
顶栏或弹层缺返回键，以及返回键点下去到底回没回首页。

> 两个脚本都得**关掉浏览器缓存**（`Network.setCacheDisabled`）并清掉 Service Worker，
> 否则 Chrome 会拿改写前的旧 JS 喂页面，量出来的是旧版式。`sw.js` 里的 `fetch(req, {cache:'no-cache'})`
> 也是同一个道理：网络优先要走到底，别让 HTTP 缓存把旧 JS 再存回 Cache Storage。
>
> `probe.cjs` 每次跑用**一次性 profile**（`%TEMP%/xz-probe-<时间戳>`）。以前固定用 `_shots/_ud4`，
> 上一轮没退干净的实例会让新 Chrome 附着过去，症状就是「找不到页面目标」。
> 网址可用 `XZ_URL=... node _shots/probe.cjs` 覆盖——本机 8766 有时被别的服务占着（对 `/` 回 Not found），
> 这时另起一个 `python -m http.server 8799 --bind 127.0.0.1` 再指过去。

## 9. 质感层（`css/themes.css` + `css/muse.css` + `css/muse-views.css`）

三层的分工，跟旧版一样：

| 层 | 管什么 |
|---|---|
| `themes.css` | 只有变量。透光（`glass`）/ 夜色（`night`）两套。 |
| `muse.css` | 结构与零件：壳、顶栏、面板、按钮、弹层、通用小件。 |
| `muse-views.css` | 四页的排法 + 抽屉。零件不重画，只排位置。 |
| `winter.css` | 季节层：冬天的变量与氛围（天、地、雪；霜角已撤）。 |

这一版照参考图（muse 那套 IM 质感）重排，四个要点：

1. **头图压头像**：聊天页顶端是「头像压头图」——大圆头像 + 名字气泡，
   用户自己上传的图当模糊底（没上传就用柔色渐变）。
   顶栏两枚**浮钮**浮在头图上：左＝切功能页（抽屉），右＝通话（冰蓝）。
   右枚点下去先问「语音 / 视频」，见下面「通话」一节。
2. **气泡两色**：TA 白（`--msg-in-bg`），我中性浅灰（`--msg-out-bg`）——2026-11-18 起两侧都不带色相，
   靠左右与深浅分（原来我这侧是淡冰蓝，用户「我不要这个蓝色」之后收成灰）。
   气泡底下那行时间戳（`.mt`）用 `XZ.hms` ＝ `时:分:秒`（2026-11-18 用户要求精确到秒）；
   信箱／抽字卡／时讯的落款仍走 `XZ.hm`（只有时分），别拿 `hms` 去改那几处。
3. **底栏两行**：第一行「+ · 写一句 · 语音」，第二行六枚功能钮（抽字卡／礼物／外卖／发红包／表情包／问答，
   2026-11-18 用户定的顺序，2026-11-22 加外卖并把「礼物屋」改名「礼物」；抽字卡 2026-11-19 中午曾按口径删进联系人主页，当晚用户拍板
   「恢复出厂当然是没有任何功能是关闭的」放回最左）。
   ⚠ **2026-11-28 起第二行出厂收起**（用户口径「底部导航栏的第二行要默认隐藏」）：首屏只有输入行这一枚胶囊，
   点「+」请出六枚（发图片＋原五枚），长按底栏可「恢复常驻显示」；钥匙与量具见下面那条 v150 记录。
   下面这套两枚胶囊的材质描述仍是**两态共用**的形制（弹出行吃 `.cx-nav` 同一套样式），不是「常驻才有」。
   第一行照 2026-11-18 参考图：**左端一枚「+」**（打开手机相册发图）、
   右端一枚**话筒**（语音）；输入框**有字时话筒被发送换下**、发送当场亮起
   （`.composer-row.has-text`，js 在 input 事件里翻，发送清空后翻回来）。
    字卡抽屉不再占第一行左端——第二行头一枚「抽字卡」是**就地面板**（2026-11-19 晚用户拍板
    「抽字卡就是在聊天里显示和使用的功能」）：点了开聊天页 `#cdPanel`，点一张当场发出。
    本体＝view-profile 的 `paneCards`（`XZ.cdPaneMount` 暴露挂载），**现在只挂在聊天壳这一处**——
    中午「收纳进联系人主页」那枚「字卡」页签当晚已随「放回聊天」一起收回，
    联系人主页快捷入口回到八枚（量具 `_smoke_cd_draw` 反向断言守着，别把页签加回来）；
    root 一卸，静候中的屉由 isConnected 守卫掐断。
    发一张字卡的回话：聊天壳里走聊天页自己的 reply()（`XZ.cxReply`，paneCards.send 现读）；
   ⚠ 底栏第一行**只许冰蓝那一支**——别再拿朱砂当发送键（用户 2026-11-18：
   「不要红色，怎么可能红色啊，我只要这个蓝」）。发送键不覆写 `.send`，
   颜色直接跟全站走；字卡卡的装订线走 `--ice`（浅冰蓝），不是蓝边。
   中间那段空白是留给「写一句」的呼吸，不填满——填满就成了一排按钮。
   **两枚独立胶囊，圆到两头**（`border-radius:999px`，2026-11-18 晚照参考图重做）：
   `.composer` 只剩 `flex-column + gap:10px`，自己不画底/边/影；
   胶囊画在 `.composer-row`（**纸白 `--paper`**，48px 高）与 `.cx-nav`（**玻璃 `--card`**，54px 高）上。
   侧边 12px、底 10px（＋安全区）。两枚**材质不同**是分得开的理由：上面是写字的纸、
   下面是浮在纸上的工具。**别再合并成一块玻璃**——2026-11-17 晚合并过一次（一块大玻璃
   ＋一道发丝线），用户原话「底部导航栏 ui 两行莫名其妙合并了，没有之前好看」：
   输入框和六枚图标糊成一整块灰板，层次全没了。
   当年怕的「灰带」不是分开造成的，是**两块的阴影档不一样**（一块 `--shadow-2`、
   一块 `--shadow-1` 的边缘）：同一道 `--line-2` ＋ 同一档 `--shadow-2`，
   中间那道缝就是干净的空气，不会再出硬边。
   左端「+」与右端话筒都是**素的细线图标**（不嵌圆片、不加底，走 `.cb` 的透明圆槽）——
   以前那枚「比胶囊深一档」的 `--bg-2` 圆片随字卡抽屉一起退场，别再给两端加圆片。
   第二行**只画图标、不写字**（照参考图）；名字交给 `aria-label` / `title`。
   第二行六枚：**抽字卡／礼物／外卖／发红包**／表情包／问答（抽字卡 2026-11-19 晚放回，
   点了就地在聊天里开 #cdPanel 抽屉）。红包（2026-11-18 首版照 mochi；**2026-11-21 面板重排成
   序字卡的礼帖**，见 §17）占了原拍一拍那格——图标仍是那只信封（封口弧＋封蜡圆点）收成 1.5 细线；
   礼物（2026-11-18 参考心意集市；2026-11-22 从「礼物屋」改名）排在抽字卡后面——图标是一只礼盒
   （盖＋盒身＋竖缎带）；外卖（2026-11-22）紧挨礼物——图标是一只带提手的打包盒（盖缝＋提手），
   点一顿饭、自己吃或给这一位点，卡片与状态见 §17「外卖」。
     **拍一拍面板没删**，入口**只剩**聊天页里**点 TA 消息旁那枚头像**（2026-11-18 用户口径，
     `view-chuanxun.js` 列表点击分发第一支；只开不关）——字卡抽屉里那枚「拍 TA 一下」
     同日被用户删掉（「莫名其妙的按钮」），**别加回去**；面板没有对应的功能钮，不点亮谁。
    面板开着时，**对应的钮要点亮**（`.cx-nav button.on`，由 `hidePanels()` 统一熄）；
    点输入胶囊的空白处要能聚焦输入框（留白也算可点区）。
    礼物、外卖、表情包、红包、拍一拍（点 TA 头像）、字卡抽屉与**问答出题卷**是**挂在底栏最前面的七块面板**，
   打开时把输入行往下推
   （不是浮在屏幕外——以前排在功能钮之后，下半截直接被裁掉）。问答 2026-11-20 晚
   从 `XZ.sheet` 弹层改成就地面板，跟其余几块共用 48vh 骨架。详见 §17／§18。
   **两行的比例（2026-11-20 用户拿参考图点这一块：「2 行不是图上的这种效果和比例，
   显得非常不和谐」）**：对着图按同一条胶囊宽度换算，差的是**谁高谁矮**——
   参考图里 输入行 ∶ 托盘 ≈ 1 ∶ 1.4，而当时是 46 ∶ 50（第二行还比第一行高一点），
   两条几乎等高的白砖，看不出主次；点亮那一枚在图里是**圆角方块**（半径约 18px），
   不是一条扁胶囊。现在定死：**输入行 46、托盘 64（按钮 48、圆角 18）**，整条 120px；
   五枚图标 22px、描边 1.8（图里量下来是「21px 图、2px 线」，旧 1.5 只有三分之二重），
   输入行两端那两枚 19px 提到 1.7（视觉等重），静置色一起从 `--text-2` 提到 `--text`
   （点亮只换底色 `--tint`，图标色不变——参考图同口径）。
   材质（同一张纸）与影（同一档 `--shadow-2`）**不许拆**，见上一条。
   `::before` 那枚提示牌的落差跟着改成 64（＝输入行 46 ＋ 行距 10 ＋ 钮在托盘里的上留白 8）。
   CSS 在 muse-views.css 末尾 **v50** 段；`tools/_parts_audit.cjs` 里这两枚在同一个「玻璃条」组，
   量出来会是一高一矮——那是**故意的分档**，不是没对齐。
4. **抽屉从左边滑出来**：八个入口，底下是今日一句。

### 变量

`--bg / --bg-2 / --card / --card-2 / --paper / --paper-2 / --text / --text-2..4 /
--line / --line-2 / --accent / --accent-soft / --accent-2 / --msg-out-bg / --msg-out-ink /
--msg-in-bg / --msg-in-ink / --sheet-bg / --drawer-bg / --field-bg / --fg-bg /
--radius / --radius-sm / --chat-bubble-radius / --radius-paper /
--shadow-1..3 / --shadow-sm / --shadow-float / --shadow-pop / --shadow-side /
--shadow-rise / --shadow-knob / --shadow-app / --shadow-ring /
--edge-hair / --edge-soft / --edge-line / --edge-strong / --edge-lit /
--edge-lit-soft / --edge-paper-hi / --edge-dark /
--scrim / --scrim-soft / --scrim-strong / --scrim-label / --scrim-badge / --scrim-toast /
--img-filter / --glass-blur / --glass-edge / --glass-halo /
--ice / --ice-soft / --haze-1 / --haze-2 / --tint /
--btn-h / --btn-p / --btn-f / --chip-p / --chip-f /
--input-h / --input-p / --input-f / --row-p /
--pane-pad / --pane-pad-sm / --page-pad / --page-pad-b / --title-size / --title-ls /
--sw-off / --sw-on / --sw-knob / --chip-on（旧名，已并进 --tint）`

### 控件一律不带色（2026-11-19 晚，用户直派：「把所有按钮蓝色的地方取消」）

**按钮／胶囊／页签／输入框／聚焦框／hover，一个蓝都不许有。**
改法：控件的淡蓝底 `--accent-soft` → `--tint`；蓝字 → 墨字；蓝边 → `--text-3`；
聚焦框 → `--text-2`；光标 → `--text-2`；选中文字 → `--tint`。

- 全站只剩三处蓝，都是「光」不是控件：**正在输入的三点**、**录音的那粒点**、
  **雪花的印**。要连这三处也去掉，说一声。
- 危险档确认框也一样：淡灰底 ＋ 深灰描边 ＋ 墨字（`js/app.js` 的 `opts.danger`）。
- ⚠ 旧规矩里「蓝只做光：小圆点、细线、小标签」这条**不再包括控件**——
  控件这一层已经全中性，别再拿 `--accent` 刷按钮。
- 执行脚本：`tools/_deblue_buttons.cjs`（带例外清单：三点/录音点/印/光标）。

### 色相三路：控件无色 ／ 霜边是灰 ／ 冰与雪是冰蓝（2026-11-19 晚）

用户连着说了三句：「把所有按钮蓝色的地方取消」→「原本蓝色的改成灰色」「白浅灰」
→「**但是开屏雪花，和下雪的雪花肯定是冰蓝色啊**」。合起来是这三路：

| 东西 | 变量 | 透光值 | 规矩 |
|---|---|---|---|
| **控件**（按钮／胶囊／页签／输入框／聚焦框／hover） | `--accent` 系 | 深灰 `#4d4d4d` | **一个蓝都不许有**。淡蓝底→`--tint`、蓝字→墨字、蓝边→`--text-3`、聚焦框→`--text-2` |
| **霜边／装订线／光圈**（卡片上那 1px 的痕） | `--frost` | 浅灰 `#c9cbcd` | 是「痕」，不是冰，所以是灰的 |
| **冰与雪**（开屏冰晶、飘落的雪花、雪花字） | `--ice` / `--snow` | 冰蓝 `#7c9cb6`（冬 `#8aa7bd`） | **冰的东西就是冰蓝**，别归灰 |

- ⚠ 我曾把 `--ice` 也归零，结果开屏的冰晶和雪花都变成白的——**那是错的，已改回来**
  （`tools/_ice_back.cjs` 就是回滚这步的）。
- 夜里只换明度不换色相：`--ice:#93b6d1` / `--frost:#bcbec0` / `--accent:#d4d4d4`。
- 执行脚本：`tools/_deblue_buttons.cjs`（控件去蓝）、`tools/_to_white_gray.cjs`、
  `tools/_ice_back.cjs`（雪与冰回蓝）。
- 查证：`node tools/_blue_audit.cjs` —— 剩下的带蓝像素只该出现在雪与冰晶上。

### 首屏主角：每页第一块面就是主角（2026-11-19 晚）

用户：「各页首屏主角统一」。量具 `tools/_protagonist_audit.cjs` 逐页量主角卡：

| 页 | 主角 | 形态 |
|---|---|---|
| 聊天 `#/home` | **对话本身** | 例外：没有纸卡 |
| 字卡库 `#/cards` | 一叠纸（`.lib-list`） | 标准主角卡 |
| 写信 `#/letter` | 稿纸（`.lt-paper`） | 标准主角卡 |
| 占卜 `#/divine` | **一张牌**（`.dv-back`／结果页的 `.dv-art`） | 例外：尺寸由牌制决定（2026-11-20 起牌背与牌面同吃 `--dv-card-w`，别再各写一个数；2026-11-21 牌收到 118，牌面图压到 240 宽） |
| 联系人 `#/profile` | **一张名片**（`.pf-hero`） | 例外：头像居中 |
| 抽字符 `#/glyph` | 头卡（`.gp-hero`） | 标准主角卡 |
| 抽盲盒 `#/box` | 头卡（`.bx-hero`） | 标准主角卡 |

**标准主角卡**＝方角 `--radius-paper` 6px ＋ 内距 `--pane-pad` 20px ＋
**最重的影 `--shadow-3`** ＋ 满宽。位置统一：顶栏/页头之后的第一块。

- ⚠ 主角必须是**最重**的影——字卡库的纸表原来用 `--shadow-1`（次卡档），
  一屏里唯独它最轻，主角反而成了配角，已提到 `--shadow-3`。
- ⚠ 主角的位置统一在顶栏之下第一块：占卜的牌原来 `.dv{margin:auto}` 浮在页面正中，
  首屏上半截空着 → 改成贴着分段下面站。

### 页面语法：每页同一副骨架（2026-11-19 收口）

用户：「现在页面就是一点也不高级……ui 还是每个页面都不是一个风格」。
量具 `tools/_skeleton_audit.cjs` 把每页的骨架序列摊开一看就明白：
字卡库是「页头块＋大白纸表」，写信是「居中大标题＋稿纸」，抽字符是「头卡＋一串同款白卡」，
占卜是「一张牌浮着」——**翻页像在换几个 App**。

所以定死一副骨架：

> **顶栏 → 页头（标题＋副标）→ 主卡 → 次卡 → 行 → 动作 → 页脚注**

- **页头**：左对齐，标题 22px 衬线（`--title-size`）＋ 一行 12.5px 副标（`--note-f`）。
  写信页原来那个**居中 26px** 的大标题就是「各页自己起手」的典型，改成左对齐标准页头。
- **主卡**：一页至多一块，`--pane-pad` 16px 内距 ＋ `--shadow-3`（最重的那块）。
- **次卡**：`--pane-pad-sm` 14px ＋ `--shadow-1`（比主卡轻一档）。
  **层级靠影分，不靠大小**——原来主卡次卡都是 shadow-2，一样重。
- **卡间距**：`--gap-card` 14px（全站一条刻度）；大段落之间 `--gap-sec` 24px。
- **页脚注**：12.5px 灰（`--note-f`）。原来各页 10 / 10.5 / 11.5 一路排开。
- **装订线**：全站一道，**中性灰**（`--edge-strong`）。原来字卡库那道是灰的、
  抽字符与抽盲盒那道是冰蓝的——同一个记号两副颜色。
- 特色留在**内容层**：稿纸的横线、牌面的花纹、字卡库的索引行、开屏的冰晶。

### 字体：正文别落到微软雅黑（2026-11-19 实测）

量具 `tools/_font_check.cjs`（CDP `CSS.getPlatformFontsForNode`，报**实际渲染用的字**）量出来：
这台 Windows 机器上**正文中文全落到 Microsoft YaHei**——雅黑是 Windows 的默认界面字体，
混着 Segoe UI 的拉丁字，正是「网页一眼不高级」的头号来源（它是为屏幕小字设计的 UI 字，不是正文字）。
现在把 `Noto Sans SC` / `Source Han Sans SC` 提到雅黑**前面**：
装了这两种的机器上正文立刻换成现代黑体，没装的仍回落雅黑（不装字体也没坏处）。
Mac 上 PingFang SC 仍在前，不受影响。

- 标题的衬线落在 **Source Han Serif SC**（真字重）。这一条很要紧：
  宋体没有 Bold 时浏览器会**合成粗体**，合成出来的粗体发虚——那是一眼旧的关键。
  所以别把 `font-weight` 往上加到 700+，600 以内。
- 仿宋栈补了 `FangSong_GB2312`（中文 Windows 常有）。

### 聊天正文：四档一起定（2026-11-19）

中文正文在 14.5px 下配 1.62 的行高偏挤（23.5px，比一行的行盒＋半行还紧）。
现在四档一起定（`--chat-f` / `--chat-lh` / `--chat-bubble-pad` / `--chat-note-f` / `--chat-sys-f` / `--chat-quote-f`）：
气泡 15px × 1.72 ＋ 内距 11px 14px、时刻 11px、系统行 12px、引文 13px。

### 零件表：每个零件只有一种规格（2026-11-19 收口）

用户：「能理解吗，ui 样式不统一」。量具 `tools/_parts_audit.cjs` 量出来的事实：
**同一个角色在各页各有各的规格**——小按钮的内距 3px 9px / 4px 10px / 5px 11px / 6px 12px 一路排开，
字号 10 / 10.5 / 11 / 11.5 一路排开。根子不是哪页画错，是**没有零件表**：每个页面临手写一遍。

所以定死这条：**零件只有这几件，每件只有一种规格**，规格写在 `css/themes.css` 的变量里，
页面只引用变量，不许再自己写数。

| 零件 | 规格（变量） | 谁在用 |
|---|---|---|
| 主按钮 | `--btn-h` 46 / r999 / f14 w600 ls.1em | 封寄、抽一枚字符、拆一枚、发出这道题 |
| 次按钮 | `--btn-p` 9px 18px / `--btn-f` 12.5 | 面板里那些正经动作（`.pbtn`） |
| 小胶囊 | `--chip-p` 4px 11px / `--chip-f` 11 | 分段里的一枚、chips、小动作钮 |
| 输入 | `--input-h` 38 / `--input-p` 0 12px / `--input-f` 13.5 | `.input` 及页内搜索框、下拉 |
| 行 | `--row-p` 12px 14px | 信箱行、日程记录行、字卡行 |
| 纸面主卡 | `--radius-paper` 6px / `--pane-pad` 16px | 稿纸、头卡、牌面、日程卡 |
| 次级卡 | `--pane-pad-sm` 14px | 册子卡、铺子卡、格子 |
| 标签牌 | r6 / p6px 10px / f11 | 凸在纸缘上的索引标签 |
| 玻璃条 | r999（分段）或 r18（整条） | 顶栏下的分段、联系人主页入口条 |
| 图标圆钮 | 尺寸按用途定（32/34/36/44/56/64） | 顶栏浮钮、底栏圆钮、播放键 |

- ⚠ **要新零件先在 `themes.css` 加一行变量**，别在页面里另写一套。
- 「小一档/轻一档」用**透明度**表达（`.bx-reset{opacity:.72}`），不要改内距与字号——
  改了就变成另一个零件了。
- 角色表在 `tools/_parts_audit.cjs` 顶部（那张表是人工定的：一个角色＝一个零件）。
  改完零件跑它，看「这个角色有几种规格」；>1 就是还有页面自写了一套。

### 影与线：只走 token（2026-11-19 收口）

以前影与线散在各处自己写（`rgba(30,36,48,.16)` 之类），改一次要翻十几个文件，
新写的那些总比别处浓一点。现在收成两组刻度，**只有 `themes.css` / `winter.css` 能定值**：

- **影**（按「浮起来多少」分，不按页面分）：`--shadow-1`（纸面微浮）、`--shadow-2`（面板）、
  `--shadow-3`（大面）、`--shadow-sm`（小件）、`--shadow-float`（浮钮）、`--shadow-pop`（弹层）、
  `--shadow-side`（抽屉侧影）、`--shadow-rise`（底部升起）、`--shadow-knob`（钮芯）、`--shadow-app`（外壳）、
  `--shadow-ring`（hover 光圈）。
- **线**（按「隔开还是描边」分）：`--edge-hair`（发丝）、`--edge-soft`（更淡）、`--edge-line`（纸上描边）、
  `--edge-strong`（要看清的那几道）、`--edge-lit` / `--edge-lit-soft`（玻璃上的亮边）、
  `--edge-paper-hi`（纸边高光）、`--edge-dark`（深色件上的描边）。
- **纱**：`--scrim` / `--scrim-soft` / `--scrim-strong` / `--scrim-label` / `--scrim-badge` / `--scrim-toast`。
- 旧名 `--line` / `--line-2` / `--paper-line` / `--paper-edge` 留作**别名**（几十处规则在用），
  但**新写的代码用语义名**——`--line-2` 这种「第几档」的名字没人猜得出它是什么线。
- 夜里只换**值**不换语义：影更深（深纸上浅影等于没影），线反过来是亮的。
- 守卫量具：`node tools/_token_audit.cjs`（css 里除两个变量文件外，不许再有硬编码的影与线）。

### 选中态不再用冰蓝（2026-11-19）

用户圈了问答面板「秒」那枚按钮上的蓝框：「非常突兀」。
那圈蓝来自 v15 那条规则——**全站所有选中态都加一道 `inset 0 0 0 1px var(--ice)`**。
可整页收成中性灰之后，它就成了纸上唯一的一块蓝，像贴歪的一张蓝纸片。

现在分两路：
- **控件的选中态**（分段、chips、页签、册子）→ **中性**：浮起的白底 ＋ 墨字 ＋ 一道
  `--edge-strong` 中性暗线。信号一样清楚，不带色。
- **真「亮一下」的状态**（闪光卡、两边都有的光圈、排序题的头名小牌）→ **保留冰蓝**，
  那是光的记号，不是选中态。

### 冰蓝一套（2026-11-17 定；2026-11-18 收成只剩这一支；2026-11-19 漏蓝全清）

**UI 件只有冰蓝一支色相**（朱砂 `--seal` 那档已整支删掉）；**天气主题的气泡例外**，按天色给自己的绿/黄等色（2026-11-30 用户口径「旧规矩不需要了」——此前那条是全站 UI 的状态色规矩，不是天气的景，别再拿它把雨后绿／晴天黄收成灰）。冰蓝分四档用：

| 档 | 变量 | 透光值 | 用途 |
|---|---|---|---|
| 浅 | `--ice` / `--ice-soft` | `#7c9cb6` | **只是光**：雪、霜、开屏冰晶、纸片那道装订线。2.9:1，**不可当强调色**（白底上读不清） |
| 中 | `--accent-2` | `#4f4f4f` | 标签、编号、次级标记（**中性深灰**；2026-11-19 去色相后压深一档，见下面「漏蓝」那条） |
| 淡底 | `--tint` | `#e5e5e5` | **大面**：选中态、主按钮底、牌背、录音钮（**中性灰，不带色相**） |
| 深 | `--accent` / `--accent-soft` | `#2b6a8c` | **只给字与图标**：按钮上的字、页签选中字、焦点环。≥4.5:1 |

#### 漏蓝全清（2026-11-19，用户：「颜色莫名其妙的有一点点蓝色，还很突兀，还不如灰色」）

量具 `tools/_blue_audit.cjs`（逐页把可见元素的颜色全扒一遍，按「蓝味＝b−r」排）
量出来：全站一半以上的蓝根本不是强调，是**墨、线、影、雾、头图占位**各自带的一点冷。
它们本来只负责「深浅」，却看着像没调干净。所以那一版的规矩是：

- **底、纸、墨、线、影、雾、天光、头图占位 —— 一律零色相的灰阶**；
  冰蓝只许出现在两处：**强调件 `--accent` 系** 与 **雪/霜的光 `--ice` 系**。
- 去色相时**保持明度不变**（`tools/_to_gray.cjs` 按 Y 换算），
  所以对比度一条没动，`_shots/contrast.cjs` 仍然是那道门槛（改完 0 处不达标）。
- `--accent-2`（标签/编号）原来是「冰蓝的灰阶」，去色相后跟 `--text-3` 撞成同一档、
  标签就不像标签了 → 单独压深一档（白天 `#4f4f4f`，夜里 `rgba(255,255,255,.86)`），
  标签与正文**只靠深浅分层**，不靠色相。
- 聊天页头图的占位渐变（`view-chuanxun.js`）原来带蓝（`#dfe6ef→#e6ecf2`），
  它铺满整个头图，是全站最大的一块「莫须有的蓝」→ 改中性灰。
- 硬写在 css 里的冷色（`rgba(30,36,48,…)` 影、`rgba(28,32,42,…)` 遮罩…）一并换成中性黑 alpha；
  `js/app.js` 的气泡色板（`LOOK`）里**字色**也中性化，底色是用户自己挑的，不动。
- 改完全站只剩两处蓝：`--ice` 的雪花/冰晶 与 `--accent` 的强调件。雪保留冰蓝——
  底色一中性，雪就成了这一页**唯一有意的一支色**（对照图见 `_shots/snow_ab/`）。

- ⚠ **别再引入第二种色相**：以前有一档朱砂 `--seal`（给挂断键、印章、确认框的危险档），
  2026-11-18 用户说「怎么可能红色啊，我只要这个蓝」→ 那一档**整支删掉了**，
  `--seal` 这个变量已不存在（`css/themes.css`、`css/winter.css` 都没有了）。
  那些地方现在一律走 `--accent`（挂断键＝实心深冰蓝 ＋ `--on-accent` 字）。

- ⚠ **强调不做整块实底**（2026-11-15 用户定的：白底里突然一块深色很莫名其妙）。
  大面一律用 `--tint` 中性淡灰底，**不要深色描边**（用户 2026-11-18：「d不要深色边」）。
  深蓝只出现在字与图标上；小装饰边仍可走 `--ice`（浅冰蓝）。
- 强调色与冰蓝**同一个色相**（HSL 204° 那一支），只是压深。别把 `--ice` 直接当 `--accent`。
- 底色（`--bg`/`--bg-2`）与雾层（`--haze-1/2`）必须**中性偏灰**：底一蓝，页面上任何蓝色元素都显浑。
- 雾层原来写死在 `css/muse.css` 与 `css/winter.css` 里（`rgba(206,216,232,.42)` 之类），
  换色时它不动就等于留了另一个蓝 —— 已抽成 `--haze-1/2`，四套主题各给一份。
- 我方气泡 `--msg-out-bg` 用**中性浅灰**（`#e9e9e9`，2026-11-19 再去一次色相）：
  聊天页整屏的蓝都出在这块气泡上，用户不要蓝块。聊天美化的色板里还留着「冰蓝」那一档，
  谁想要谁自己挑；**默认不再带色相**。
- 气泡色板（`js/app.js` 的 `LOOK`）里两格蓝已改名「冰蓝」；**顺序不许动**：
  `settings.look` 存的是索引，一换序老用户选的色就错位。
- **夜不是黑**：夜里的底是**中性深灰**（`#262626`），纸是深灰的深纸（`#2d2d2d`）。
  死黑底 ＋ 灰砖纸 = 又闷又脏（2026-11-18 用户：「这个黑的感觉很丑」）。
  夜里的雾层（`--haze-1/2`）是月光，要看得见，底才不是一块死板。
- **暗纸上的线要反过来是亮的**：`--paper-line` 夜里是 `rgba(255,255,255,.09)`。
  深线画在深纸上等于没画（稿纸横线夜里原来整条消失）。
- **冬天也是中性雪白**：底 `#eef0ef`，不带蓝（原来的 `#e9eff5` 让整页发蓝，
  用户 2026-11-18：「为什么我打开的字卡库页面颜色是蓝色」）。冬天靠雪与霜说话，不靠底色发蓝。

### 材质分工

| 材质 | 变量 | 用在哪 | 差别 |
|---|---|---|---|
| **玻璃** | `--card` / `--card-2` | 导航、页签、按钮、胶囊、输入栏 | 半透明，能透见后面的雪 |
| **纸** | `--paper` / `--paper-2` | 稿纸、字卡列表、字卡、牌面 | 不透明，有纤维纹 |

纸一律**方角**（`border-radius:2~3px`）——纸不圆。列表类的纸片左侧一道 3px 装订线
（`.lib-row::before` / `.lib-card::before`），一下就从「一排按钮」变成「一叠卡」。

> ⚠ 夜里的纸必须是深色的：夜里的文字色是浅的（`#e9ebef`）。纸做成浅色＝**白纸白字**，
> 直接读不出来。所以夜里的 `--paper` 是深纸（`#23262c` 这类），配浅字。

### ⚠ 换肤的坑

1. **新颜色必须写成变量**，别在页面里写死十六进制——那样换肤就换不动了。
2. **`--sheet-bg` 透明度不够时，下面的话会透上来**。抽屉更严：它用 `--drawer-bg`
   （**完全不透明**），底下的聊天字要是透上来，会跟抽屉里的条目叠在一起。
   ⚠ 2026-11-27 实案（用户截图「查看字符 UI 重叠」）：点聊天里字符消息摊开的详情 sheet
   只有一张卡、大片留白，`--sheet-bg`（.97）底下的聊天字与雪花浮上来跟卡面叠成一片。
   修法＝`XZ.openGlyphSheet` 给这一层打 `.gs-ov`，`muse-views.css` **v134** 让
   `.gs-ov .sheet` 用不透明的页面灰 `--bg`（昼 #f1f2f2/#eef0ef、夜 #262626/#232323）。
   **别把 `--sheet-bg` 全局改成实色**：其它面板的玻璃质感要留着；半屏 sheet
   「上面露一截聊天边看边改」靠的是不铺满，不是靠半透明。
   **v135** 顺带把这一页从「一列裸字」做成一张抽出来的卡：`.gs-one` 白纸 `--paper`
   ＋`--paper-line` 发丝边＋左侧 3px 装订线＋微斜 -.7°＋`--shadow-2`（形制借 `.askc-draw`），
   图案嵌进 `--paper-2` 浅格（86px）、英文词 19/`.16em`、寓意与日期用一道 `--edge-hair` 分开。
   ⚠ 灰底正是为了让白卡浮出来（白底上白卡几乎隐形）；昼夜两档 `--paper` 都比同档 `--bg`
   亮一档，夜里也分得开。**只改 `.gs-one`（详情专用）**，整页 `#/glyph` 头卡 `.gp-big` 不动；
   DOM 一个节点没拆，量具 `.w/.cap/.lore/.em` 钩子照旧。
   量具 `tools/_smoke_glyph.cjs`（34 项）、探针 `_scratch/xz_glyph_sheet_probe.cjs`
   （量 `marked`、`sheetBg` 是否 `rgb(...)` 不透，出图 `_shots/glyph_sheet_final_{day,night}.png`）。
3. **别在旧层上打补丁**。`_retired/css/` 里那五份是上一版的样式层，
   已经不加载了；要改外观就改 muse 三层，别把旧层捡回来。
4. **新加的 `<button>` 一律要重置 UA 默认样式**：`border:0`（浏览器默认那圈灰框），
   内联 `<svg>` 一定要定死 `width`/`height`（没有尺寸的 svg 按替换元素算成
   300×150，会把旁边的字挤进省略号、把盒子撑成竖的）。
   药丸 `border-radius:999px` 套在一个高盒子上，就是一个椭圆。
   —— 联系人切换那枚名字按钮就是这么变成「一个扣了个洞的椭圆」的。
   —— 「这一位」面板里那枚头像钮（`.cd-ava`）则是两样一起漏：没有 CSS，
   按钮就带着 UA 的灰底＋立体边框，里面没人管尺寸的 svg 又把它挤成一根竖条，
   于是长成用户截图里那个「丑死的灰框」。人像格现在走 `.cd-top / .cd-ava / .cd-pick`
   这一组零件，**再有新的人像位就复用它，别另画一个 button**。

### 中文别套等宽字体

等宽字体是给拉丁字母和数字设计的。原来的 `--f-mono` 栈里**没有中文字体**，
中文回退到浏览器默认，再被 `.2~.3em` 的字距撑成一盘沙（「字 卡 库」）。

规矩：

- `--f-mono` 栈补上中文回退（Noto Sans Mono CJK / 微软雅黑）。
- **等宽只给数字、时间、编号、拉丁缩写**（`11 · 17` / `62 条`）。
- **纯中文标签改用黑体**，字距收到 `.08em` 以内——
  中文方块自带字面，再加字距只会更散。
- **衬线体的中文标题**字距收到 `.06em`。
- HTML 里手写的空格（「寄 出」「字 卡 库」）一并删掉——字距交给 CSS。

### 聊天页的日期分隔行（2026-11-18 用户报「那条线太丑」）

聊天记录里那一天的分隔行 `.chat-day`。原来是**两侧各一条通栏 1px 实线** ＋
中间一行等宽字「11 · 18　周三」——用户原话：线太丑。

那条线难看的原因不是「1px 太细」，是它是站里**唯一一条硬边横线**：
muse 这一套（玻璃＋纸、圆角为主）通篇没有硬边分隔，一根直贯到气泡边缘的
实线横在那儿，像表格标尺线，怎么看怎么硬。

现在改成**一枚淡底小胶囊**（`.chat-day span`：`--card-2` 底、`999px` 圆角、
`--f-sans` 正文体、`--text-3`）：

- 跟顶栏「联系人」气泡、底栏按钮、系统提示行（`.msg.sys span`）**同一套语言**；
- 整行只剩一处重量，视线有落点；
- 字走**黑体不是等宽**——那行里混着「周三」两个中文字，等宽会把它们撑散
  （见 §9「中文别套等宽字体」）。

⚠ **别再给这行加横线**。要分隔感就用短横（26px）或两粒小圆点，
不能通栏——通栏那一版就是用户嫌弃的那一版。

文本口径另起一档 `XZ.chatDayLabel`（「11 月 18 日 · 周三」）；
`XZ.dayLabel`（「11 · 18　周三」）**保持原样给信箱／牌面那几处**——
那边是等宽小注，配等宽才对。

### 顶栏标题

`.tb-title` 是**绝对定位居中**，不是 flex 槽位里的一个 item。
（返回键虽然视觉上绝对定位，仍占着 flex 槽位，会把标题挤窄——「贰 · LETTER」曾被截成「贰 · LE…」。）
`flex:0 0 auto` ＋ `width:max-content` 都要写上，`max-width` 单独改是没用的。

### 页面骨架：全站只有两副外框（2026-11-19 定）

用户：「我就是想要和谐有特色的ui，但是现在每个页面的ui都不一样」。
量具 `tools/_chrome_audit.cjs` 量出来的实情：顶栏已经统一（52px、`header.topbar`），
**乱的是页身**——圆角两套（0／18）、内距五套（12/14/16/18/20/22）、
页内标题四档（19/21/25/26）。所以定了下面这条：

> **角色定材料，页面不许自己发明外框。**

| 材料 | 是什么 | 口径 |
|---|---|---|
| **纸** | 不透明的内容面：稿纸、牌面、主卡、册子卡、格子、列表行 | 方角 `--radius-paper`（6px）＋ 1px `--paper-line` ＋ `--shadow-2` |
| **玻璃** | 半透明的导航与控件：页签条、胶囊、按钮、浮层、输入 | 圆角 `--radius` / 999px，不描边 |

配套几枚 token（都在 `css/themes.css` 的 `:root`，**四套主题共用一份**）：
`--radius-paper`（纸的圆角）、`--pane-pad`（主面内距 16）、
`--pane-pad-sm`（次级卡 14）、`--page-pad`／`--page-pad-b`（页身留白 16／28）、
`--title-size`（页内主标题 22px）／`--title-ls`。
页面只引用这些，**不再各写各的数**。

- 页内主标题（`.lt-title`／`.lib-book`／`.pf-nm`／`.pl-nm`）统一 `--title-size`；
  分节标题统一 13px 衬线 ＋ 字距 .08em。
- **特色留在内容层，不留在外框上**：稿纸的横线、字卡库的装订线、牌面的花纹、
  开屏的冰晶、蜡印、手写体引句——这些是序字卡自己的东西，别拿外框去统一掉。
- 聊天页是唯一有自定义头图的一页（头像压头图），那不算破例，是它的签名。
- ⚠ 气泡、胶囊、开关、页签条**一律保持圆**——「圆＝控件，方的＝纸」这条别弄反。
- ⚠ 空态统一到 `muse.css` 的 `.empty` 那一副（空卡片轮廓 ＋ 主句 ＋ 副句 ＋ 引导钮）；
  原来 `.chat-empty`／`.sheet-empty` 各画一遍轮廓、`.stk-empty` 又是第三副写法，
  已合并，别再拆开写。
- 量具：`node tools/_chrome_audit.cjs`（逐页量外框）、`node tools/_blue_audit.cjs`（量色相）。

### 稿纸的横线

稿纸横线画在 **textarea 自己的背景**上：线的周期＝行高，位置＝文字行盒的底边。
但要对齐就得算准：背景画在 padding box 上，所以线的起点＝上边距＋内边距。
现在把上边距收进内边距（`margin-top:0` + `padding-top:14px`），
再用 `background-position:0 14px` 把线整体下移——第一条线正好落在第一行字的行盒底边。

### 动效收尾（v19，2026-11-19）

「高级感」这轮补的是**动效的完整性与落定帧**，四条口径：

1. **关闭也要有动画，但只有手点的口有**。`XZ.sheet`/抽屉开有 `ovin/shup/drawerin`，
   关就补反向（`.closing` ＋ `ovout/shdn/shfdn/drout`，muse.css 末尾 v19 段）。
   入口只有两枚内部函数：`sheetOut()`（sheet-back／点遮罩）与 `drawerOut()`
   （抽屉 ✕／点遮罩／联系人主页点联系人的那一下），app.js。
   ⚠ **`XZ.closeSheet` / `XZ.closeDrawer` 这两个程序口保持当场摘**——量具与各页
   直接调它们之后马上查 DOM（十几处调用点，有的只隔 120ms），契约不能变；
   route 切页也走程序口（页面过渡自己接管视觉）。`XZ.confirm` 是阻塞式弹层，
   收快是标准做法，**保持当场摘**（量具断言它存在与否的场合多）。
   ⚠ **route 切页还得调 `XZ.confirmClose()`**（2026-11-19）：确认框原先不在切页清理之列，
   浏览器后退／后台通知 `openChat` 改 hash 时会悬在新页上，点确定还会执行上一页动作。
   `confirmClose()` 走 `done(false)`（＝「再想想」）顺带摘层栈与 keydown；量具
   `_smoke_gesture_page.cjs` 守（撤销即红）。
   曲线：关比开略陡（`cubic-bezier(.5,0,.8,.4)`，200ms 上下），跟开的
   `(.22,.8,.3,1)` 是一对。
2. **页面切换走 View Transitions**（`route()` 里 `document.startViewTransition(apply)`，
   渐进增强）：旧页淡出 160ms、新页上升淡入 220ms（`vtout/vtin`）。
   开屏第一次 mount 不挂（boot 自己有冰晶退场）；不支持的浏览器／减少动画开着＝
   照旧硬切，行为零变化。⚠ `::view-transition-*` 的 reduce 覆盖要自己写一条
   （全站那条 `*,*::before,*::after` 管不到 VT 伪元素）。
3. **消息入场只挂增量**：`paintList` 的 append 分支给新节点挂 `.msg-in`
   （上升 6px ＋淡入 180ms，muse-views.css 末尾 v19 段）；**整表重画不挂**——
   不然换人／改名的每一次重画，旧消息全跟着重播一遍（红线 #10 的动画面）。
   挂载后第一笔 push 本来就走整表重画，那一条不带动画是**正确行为**。
4. **图片落定淡入 ＋ 发送手感**：本机图取回来那一刻从 30% 浮到实色
   （`.arrive`，挂在 **load 事件**上——view-chuanxun 的 `hydrateMedia` 与
   core 的 `XZ.fillImgRefs`，慢图也不会错过这一拍；别改成 src 赋值时挂，
   慢图会错过）。发送给一点手感：`XZ.haptic(8)`（core.js，安卓 `navigator.vibrate`，
   其他平台自动跳过）——**只挂在「寄出去」的那一刻**（聊天发送／语音／封寄），
   每下点击都震就烦了。

量具：`node _scratch/xz_motion_check.cjs`（14 项：程序口当场摘／手点 `.closing`
且 380ms 后真摘／切页走 `startViewTransition`／首笔整表不挂·增量挂·重画不重播／
气泡图 `.arrive`；连接写法照抄 probe，`ev()` 取值是 `r.result.result.value`）。

### 高级感批 · 手感与秩序（v20，2026-11-19）

用户问「还有什么细节能继续调整，使我的页面更高级」——这一批全是**看不见但决定质感**的东西，
**颜色一个字没动**（冰蓝那支的规矩见 §5b：蓝只做光、不做墨）。

1. **层的键盘可达性**（app.js 的层栈）：
   · **Esc 关最上层**：以前只有站内确认框认 Esc，抽屉／整页弹层／底栏面板都不认——
     键盘用户按了没反应。层栈（`layerStack`）记开着的层，Esc 永远关最上面那层
     （弹层压在抽屉上时先关弹层）。⚠ 确认框自己带 Esc 监听（焦点在「确定」上），
     全局处理器碰见 `confirmEl` 就让路，别跟它抢。
   · **焦点进层**：开层后焦点落在层本身（`tabindex="-1"` ＋ `focus({preventScroll})`），
     Tab 才在层里跑。⚠ 容器层**不画焦点环**（`.sheet:focus-visible{outline:none}`）——
     整块面板描一圈 2px 深蓝框，一眼破功。
   · **焦点陷阱**：层开着时 Tab 在层里循环（`trapTab`），不许跑到背后的页面上。
     以前只是把焦点挪进去一次，Tab 一下又跑了。
   · **焦点归还**：关层后焦点还给开它的那枚按钮（`_prevFocus`；按钮已不在页面里就作罢）。
   量具：`node tools/_smoke_layer_keys.cjs`（16 项，全带反向对照：
   普通键不关层／Esc 关抽屉·关弹层·先关最上面／焦点进层／焦点归还／
   Tab 十几下仍在层里／没有层时 Tab 正常走／切页滚动记忆／聊天页不还原／无控制台异常）。
2. **切页滚动位置记忆**（app.js 的 `route()` ＋ `scrollMem`）：进字卡库分组、翻信箱再出来，
   回到原来的位置；**聊天页不管**——它自己贴底（红线 #9 那段注释不许动）。
3. **数字不跳**（`body{font-variant-numeric:tabular-nums}`）：时刻标「21:27:58」宽度不再跳，
   计数（「137 张 · 11 组」）也是。全站等宽字形一处生效，不用逐个改。
4. **按下有回音**：以前只有一部分按钮写了 `:active`，其余按下去纹丝不动，手感像纸片。
   v20 给**还没有**的补上：沉 1px ＋ 收 1.5%（`.seg`／`.fchip`／`.pf-tab`／`.lt-who`／
   `.pk-chip`／`.xn-theme`／`.drawer-item`…），并把这一批的状态过渡统一到
   `--dur-2`（.18s）＋全站 `--ease-out`。⚠ 已经自己写了 `:active` 的
   （.tb/.pbtn/.cb/.send/.sym-pick/.lk-b/.rp-tab/.lib-tab…）**不重复给**，
   别把人家那支缩放动画盖掉。抽屉条目按下去是 `translateX(3px)`（被推进去），不是往下沉。
5. **动效时长收成三支**：`--dur-1 .12s`（按下）／`--dur-2 .18s`（状态切换）／
   `--dur-3 .26s`（出入场）。既有散写的 .14/.16/.18 **不动**（零风险），新写的一律用这三支。
6. **滚动时头图淡出**（聊天页 `.cx-hero--dim`）：往上翻时头像与名字淡到 .28——
   消息本来就从它们底下穿过，压着看是乱的。⚠ 只淡 `.cx-hero-mid`（头像＋名字），
   顶上那两枚浮钮是导航，淡了就没地方点了。
7. **分组小标题吸顶**（信箱 `.lt-grp`）：按周／月分栏时往下翻它跟着走。实底 ＋ 底下
   10px 渐隐（`::after`）——半透明的话下一行会从标题后面透出来，像重影。
8. **标题断行平衡**（`text-wrap:balance`）：一句话折成两行时两行自动配平，
   不再来一行长一行短（居中说明文最容易看出这个毛病）。
9. **图标按钮的自绘提示**（桌面）：底栏五枚只有图标，靠浏览器原生 title 提示——慢、样式不受控。
   现在各配一枚小字牌（纸白实底＋墨字，走 `::before`；`::after` 原本占给
   「面板点亮的小圆点」——那粒 2026-11-19 已按用户口径删掉，位置空着也别再挂点）。⚠ 提示牌落在**底栏整块的上沿**（输入行之上，64px ＝
   输入行 46＋行距 10＋钮在托盘里的上留白 8；2026-11-20 底栏加高后重算的旧值 58 已作废），贴着按钮浮会盖住 placeholder；
   ⚠ 只在 `@media (hover:hover) and (pointer:fine)` 出现——触屏没有 hover，常驻反而是噪声。
10. **焦点环不再改圆角**：`:focus-visible` 那条原来带 `border-radius:var(--radius-sm)`，
    把元素自己的圆角盖掉了——圆形按钮（顶栏浮钮／发送键）键盘聚焦时外框变成方的。
    outline 本来就跟着圆角走，这行多余，撤掉。
11. **图不见了要有话**（view-chuanxun 的 `hydrateMedia`）：本机里那张图没了（清过缓存／
    换了设备／导入的档指着不在的图）时，`.catch(function(){})` 把它闷掉了——
    现在换成一枚细线空框「图不见了」（`.img-missing`），比浏览器的破图标体面（§13 那条）。
12. **空状态的小饰**：空聊天／空信箱上方一枚**空卡片**细线轮廓（冷灰，不是蓝块），
    把「还没开始」说清楚了。
13. **细滚动条（只给桌面）**：全站默认把滚动条藏了（muse.css）——手机上干净，桌面上却
    看不出滑到哪里了。桌面给一枚 4px 的（灰到几乎看不见，悬停才显一点）。

### 自己调（用户自定义样式，2026-11-20）
用户原话「聊天美化里需要可以上传气泡 css、字体 css 或上传文件……我就是要用户可以自由调整」。
（原话把「气泡样式」打成了「旗袍样式」，读音近的输入误写；全仓搜不到任何「旗袍」，别按中国风主题去做。）

- **入口**：聊天美化第五枚页签「自己调」（`XZ.openBeautySettings` 的 TABS 加 `user`，`lookTab` 记状态）。
  一页里四件事：五组格子微调 → 手写 CSS 框（＋传 .css 文件／清空）→ 字体（传／换／移除／用不用）
  → 页底「用这套」开关＋全部还原。上面常驻的活预览也吃这套 CSS，改一格立刻看得见。
  **「用这套」只在调过东西后才现身**（`#ucUseRow`，出厂态 hidden；`ucEnable()` 现身＋勾上），
  且**动任何一样自动打开**——不然传完字体/写完 CSS 什么都不变，会被当「点了没反应」报回来。
  （2026-11-20 晚改：旧版页顶挂一枚「总开关」，没调过任何东西的人不知道它在管什么，
  被点名「莫名其妙、看不懂」；挪到页底与「全部还原」作伴，空页不再摆开关。）
- **引擎单独一个文件** `js/custom-look.js`（`XZ.CustomLook`），脚本顺序在 app.js 之前、core.js 之后
  （要用 `XZ.scopeRules`）。index.html 带 `?v=`，sw.js 的 `VER` 与 SHELL 同步登记，改完一起 +1。
  ⚠ `XZ.scopeRules` 是 core.js 从原气泡方案那支抽出来挂到 XZ 上的（原本是闭包私有）。
- **数据**：全在 `settings.look.custom`（`on/css/scope/fontKey/fontName/fontFmt/fontOn/tw`）。
  settings 是 load 白名单里的一桶、save 整棵落盘，所以**不用**加顶层桶名；但 load 对 settings 是浅合并，
  老档的 `look` 整格会盖掉 defaults ⇒ 每次读走 `XZ.CustomLook.cfg()` 懒补（同 sound.js 的 `sounds()`）。
  CSS 原文 40000 字封顶；手写原文照存，`@import` 只在**上墙时**剥掉（存的是用户原话）。
- **两条 style 标签、互不覆盖**：`#xzCustomCSS`（用户 CSS＋微调，作用域包裹）、`#xzCustomFontCSS`
  （全局 `@font-face`，只定义字体名不染元素）。都走 `tag.__css` 幂等比较，没变不碰 DOM——
  逐字输入才不卡。跟装扮权限那枚 `#xzBubCss` 是三枚独立标签：用户这枚特异性更高
  （`html.xz-uc .cx ...`），扳起来盖得住方案池。
- **作用域红线**：默认只染 `html.xz-uc .cx`（聊天页）与 `html.xz-uc .lk-pv`（面板预览）两份；
  用户写 `.msg-bubble` 不会漏到信箱/字卡库。「整站」档才不包 `.cx`（改包 `html.xz-uc.xz-uc`，两枚类压过
  `.msg.msg-out .msg-bubble`）。`scopeRules` 对 `@media` 递归、`@keyframes` 原样透传。
- **字体**：字节进 IDB 键 `customfont:user`（裸键），settings 里只留 `idb:customfont:user` 钥匙——
  `XZ.idbRefs` 扫整棵 data 认得它，「查看存储→清理孤儿」不会把用户字体当垃圾删（同 `sound:` 的豁免道理）。
  6 MB 封顶；只认 woff2/woff/ttf/otf，`@font-face` 的 format 按扩展名定。整档导出**不带字节**，
  换机器 boot 读到死钥匙就自动清钥匙与名字、退回出厂字体，不留空 `@font-face`（同 sound.js bootCustom）。
- **微调值白名单**：`TUNE` 五组（pad/fs/lh/sh/bd）只认表里的值，手改档里的野值一律退回「随主题」——
  值直接拼进 CSS，不能接受任意字符串。这一层是防样式注入的闸，别改成让用户填裸 CSS 声明。
- **还原**：`XZ.CustomLook.reset()` 一次清 on/css/tw/字体钥匙与字节；`clearFont()` 只清字体。
  重置即 `XZ.closeSheet()` 再开面板，让字体那两行（有钥匙才画）跟着重画，并把 `lookTab` 先落盘。
- 量具 `tools/_smoke_custom_look.cjs`（18 项：懒补厂／格子白名单／作用域两条／@import 剥／
  css 上传真 FileReader／字体上传刷新移除／死钥匙／整站档／还原／真 DOM 计算样式）。
  截图脚本 `tools/_shot_custom_look.cjs`。旧量具 `tools/_smoke_beauty_tabs.cjs` 已从「四块」改成「五块」。

## 10. 静物图资源

v3 用的四张实拍静物在 `assets/*.jpg`（原图在 `assets/_src/`）：

| 文件 | 内容 | 用在哪 |
|---|---|---|
| `assets/pen.jpg` | 深绿钢笔刚放下墨水，笔尖一点墨 | 首页大图（聊天） |
| `assets/wax.jpg` | 暗红火漆封缄 + 一小枝绿叶 | 写信页封缄缩略图 |
| `assets/card.jpg` | 木桌上一张手工纸牌 ＋ 旧铜片 ＋ 干枝 | ~~抽字卡页大牌的底图~~（2026-11-19 整页退场，暂无人用；文件留着别删） |
| `assets/fiber.jpg` | 纸纤维近景 ＋ 一滴未干的墨 | 首页抬头底纹 |

**占卜牌面 2026-11-26 起没有图**：用户口径「去掉图片，纯文字」，随包图与「牌面册」用户导入图（`dvimg:` IDB 钥匙）一并退场，`js/divine.js` 不再有 `art` 字段／`dvArtKey`／`dvimg:` 豁免。旧图只在 `_backup_divine_assets_20261121/` 留档，不引用、不进 SW；别再把图片链路接回来。牌意文字在 `js/divine.js` 的 `kw`／`core`（塔罗另有 `rvKw`／`rv`），牌面与图鉴都从这一份现算。

旧的 `letters/hours/cards/cassette.jpg` 是上一轮（v2 极光玻璃）用的，还留在 `assets/` 里但
已不进 SW 清单，可以随时删。

## 11. 字卡库（公用 ＋ 专属）

`#/cards` 是抽屉页：两本账、组的增删改、导入导出。

### 形制：卡片目录柜（2026-11-18，跟问答一家纸、不同制）

纸沿用问答那套（`--paper` / `--paper-line` / 方角 / 宋体 / mono），形制换成「索引卡」：

- 分类页签＝**索引标签牌**（`.lib-cats`）：凸出叠纸上缘，点中那枚长高、`margin-bottom:0`
  跟纸面连成一体，未点中压矮只露个头。**数目只报在点中的那枚上**——七枚全带数字 390px
  放不下，会横滚（老坑：横滚把「拍一拍／语音」藏到屏幕外，用户就以为没有这两类）。
- 组列表／组详情的纸块右上角各一枚 mono 小戳（`.lib-stamp`，报「类别 · N 组」/「组名 · N」），
  `.stamped` 首行 `padding-top:26px` 让位。**戳只给「一行一条」的类别**：
  emoji／表情包／图片是网格，戳会压住第一格（`view-cards.js` 里 `stamped` 判定）。
- 来源总闸 `.lib-src` 在页签**上面**：索引牌要跟叠纸连体，中间不能隔层。
- 设计稿在设计稿/字卡库-索引卡.html（日/夜切换），量具 `_scratch/lib_cards_shot.cjs`。

### 组的样子

```js
groups: [{
  id, name,                    // 组名自由起
  category: '主字卡',           // 七类：主字卡|颜文字|emoji|表情包|图片|拍一拍|语音
  scope: 'public' | 'own',     // 公用 / 专属
  contactId: '',               // own 时＝c0（本站只有这一位；字段留给以后多人）
  off: false,                  // 停用这一组（TA 不再抽到，卡还在）
  ask: false,                  // 问答出题时能从这一组取句
  cards: ['句子', ...]
}]
```

- **两本书**：`public` 谁都用得到；`own` 只绑给一位（`contactId`）。同一组可以来回转。
- **来源总闸**：`data.cardSrc.c0 = { pub: true, own: true }`。关掉「公用」，TA 就只用专属那本；
  两枚都关，TA 没话可说。
- **七类全收**（2026-11-17 改）：主字卡（TA 说话用的）、颜文字、emoji、表情包、图片、拍一拍、语音。
  带字节的三类（表情包／图片／语音）**字节存本机 IndexedDB，卡里只留 `idb:<key>`**——
  `data` 里绝不放 base64，localStorage 存不下几十张图。
  - `XZ.IDB_PREFIX` / `XZ.isIdbKey(s)` 是这套约定的唯一出口，别在页面里手写 `'idb:'`。
  - 导入时 `XZ.io.merge` 会把 data URL 落库再换成钥匙（同一张图按内容哈希复用同一个 key）；
    导出时 `XZ.io.emit` 反着来，包里必须是真 data URL 才搬得走。**两个都是 Promise**。
  - 本机存不下（隐私模式 / `file://`）时原地留原串，别把卡丢了。
- **取词**：只有「主字卡」类进 `XZ.pool`；颜文字／emoji／表情包／图片走 `XZ.stickerGroups()`，
  「拍一拍」走 `XZ.pokeGroups()`，后两类在面板里是图（`kind:'pic'`），点一下发的是 `kind:'image'` 消息。
  两个函数都只**认可用**（`XZ.groupUsable`），并带回 `scope` / `cat`——筛选是页面的事，它们只回答「库里有什么」。
  现写的拍一拍存进第一组「拍一拍」走 `XZ.pokeSave(text)`（没有就建一组），别在页面里自己 `newGroup`。
- 三本主题册（**2026-11-19 抽字卡整页退场后，这三本归字卡抽屉四屉**）：
  `d-unsaid` 没说出口的话、`d-wished` 想收到的话、`d-secret` 秘密。
  组上 `theme` 记是哪本，`private` 的组**不进通用池**——
  `XZ.pool('main')` 与 `XZ.pool('ask')` 都排除它，只有 `XZ.pool({group:'d-secret'})` 抽得到。
  ⚠ 这三本册子 2026-11-19 起是**字卡抽屉四屉抽取的池子**（`XZ.cdPoolOf`，见 §17）：
  wish→d-wished、unsaid→d-unsaid、secret→d-secret——抽屉那屉是用户亲手点开的展示，
  `d-secret` 照样只按组抽，不破「不进通用池」那条。
  老库 `g-reason` 升格 `d-unsaid` 时卡一张不丢，另两本按出厂补种（`ver` 5）。
- 占卜页记住上次那副牌（`st.divDeck`），`st.divine = { deck, card, by }` 存最后抽到的那张
  （`by` 记这一卦是谁抽的：`'me'` / `'ta'`，老存档没有这一格按 `'me'` 算）；
  **「谁来抽」不落存档**，每次进页回「我来抽」——记进去的话下次点一下就会凭空多一条 TA 发来的消息。
  「让 TA 抽」用的是页上选着的那副牌抽一张（言字卡那一档读他本人的「TA 发牌面」档，
  序字卡没有那一格，不藏一个看不见的开关），抽完 `XZ.push('ta', …, {kind:'divine'})` 当场进聊天。
  两页的每一抽都进同一本牌册 `st.sessions`（`g` 记主题 id / `tarot` / `lenormand`）。
  2026-11-26 起 `st.divine` 多存 `q`（那一手的问题）与 `cards:[{deck,i,name,u}]` 快照（`u`＝塔罗逆位），
  `sessions` 同形；牌意不进账，页面现查 `XZ.divineMeaning`，老记录只有 `text` 时照原样显示。

### 进出格式（`js/cardio.js`）

| 方向 | 形状 |
|---|---|
| 导入 ① | 序字卡自家：`{ app:'xuzika-cards', groups:[…] }` |
| 导入 ② | 言字卡：`{ groups:[{name,category,scope,contactId,cards}] }` 或顶层数组 |
| 导入 ③ | mochi 全量：`{ app:'mochi-ccfull', data:{ ccPub, ccOwn, … } }` |
| 导入 ④ | mochi 裸库：`{ text:[[组名,[卡…]]], kaomoji:…, emoji:… }`（**没写落哪一边，要问**） |
| 导入 ⑤ | TXT：`【组名】` 一行开一组，其余一行一张 |

**认格式的两个坑**（2026-11-17「导不进去」就是这么来的）：

- 别用「所有键都得是数组」认 mochi 裸库。真库常带 `version` / `time` / `ordOwners`
  （`ordOwners` 是对象），一见就把整份判成 unknown。判据改成：**只要有一个已知桶名**
  （`text／kaomoji／emoji／sticker／image／poke|tap|pai／voice|audio`）是 pair 数组就算。
- 无壳的 mochi 也认：`{ ccPub, ccOwn }`、`{ data:{…} }`、`{ data:{ text:[…] } }`。
- 以 `{` / `[` 开头却解析不出来 → `bad-json`，**不许当 TXT**。
  否则整份 JSON 会被当句子一句句塞进「未分组」，看着像导进去了，其实全是垃圾。
  认不出时把顶层字段名报到面板上（`res.detectKeys`），别只说「认不出」。

### 导入大包的三条命（卡死之后定的）

1. **文件内容不进 textarea**。几十 MB 字符串塞进 `.value` 就能把标签页钉死——
   读文件的结果只留在变量里，框里写一行「已读入 xx MB」。
2. **媒体落库串行**。`toKey` 挂一条 `writeQ` 链，一张一张来；并发 IDB 事务 ＋
   大字符串拷贝会让内存翻三四倍。单张上限 6 MB，超了跳过并计入 `dropped`。
3. **失败不回退原串**。落库失败就跳过这张卡。把 base64 退回 `cards` 之后，
   `XZ.save` 的 `JSON.stringify` 就会钉死主线程——这才是「导完直接卡死」的真因。
   `XZ.io.scrub()` 在启动时再扫一遍，把历史遗留的 base64 换成钥匙或摘掉。
| 导出 | 序字卡 JSON／言字卡 JSON／mochi 全量（含 `ordOwners`）／mochi 单库（公用·专属）／TXT |

- 合并键＝**组名 + 分类 + 归属**，卡按原文精确去重（照言字卡与 mochi 的规矩）。
- 类别映射：`text/主字卡/帮写字卡/TA心里话 → 主字卡`，`kaomoji/颜文字 → 颜文字`，`emoji → emoji`。
- 别家带来的 `contactId` 是他们那边的编号，本站只认 `c0`——专属组一律绑给这一位。

### 老档迁移（v1 → v2）

v1 的组只有 `cat`（用途槽）与可选的 `scope`。`XZ.load()` 里 `normGroup()` 一次做完：
`cat` 删掉、分类归「主字卡」、`cat==='ask'` 的组留下 `ask` 标记、专属组补 `contactId='c0'`；
老库没有颜文字／emoji 组时补上出厂那两组（表情包面板不至于空掉）。
`ver` 升到 2。

### 出厂回复节奏（v5）

一问一答之间等 **1~40 秒**（`settings.replyMin/replyMax`），平均二十来秒——
像真人在那头打字，不是秒回。老档迁移只抬「还是旧出厂 1~6」的那一档，
用户自己调过的（哪怕只改一个数）一律不动，别做「全部重置成出厂」。
出题页那套 2~8 秒（`WAIT_LO/WAIT_HI`）是另一件事，别一起改。

## 12. 冬（季节层）

`css/winter.css` + `js/winter.js` + `assets/winter/`。
开关现在在**整站设置里的一枚小雪花按钮**（`#stSnow`，`.snowbtn`）：
点一下 `XZ.season.set(反值)`，并弹一条回执（雪下起来了／雪停了）。
不是回复设置里的一行开关——它是个小彩蛋，做成一枚会亮的小雪花就够了。
挂在 `<html data-season="winter">`，与 `data-theme="night"` 可叠加。

> ⚠ **2026-11-26（用户：「切换天气，可以默认开启背景白噪音」）——天气背景音**：
> 十一档天气（`XZ.weather.setWeather`／`xz:weather`）现在各带一层相配的**平稳环境底噪**，出厂默认开。
> 唯一开关与音量在 **侧边栏底部天气钮 → 天气面板**那张 `.pcard` 里（`#wxNoiseOn` / `#wxNoiseVol`，
> 出厂 `on:true`、`vol:30`——2026-11-26 晚三改按用户「我是要安静的氛围和声音」从 45 降下来），
> **别在音效设置页再开第二处入口**。
> 引擎在 `js/sound.js` 的 `XZ.sound.ambient`（`on/set/vol/setVol/apply/probe`），
> 真值 `settings.wxNoise`（settings 整桶已进 load 白名单，随整包导出，老档缺键＝出厂值），
> 页面只读 `ambient.probe()`，不自己碰 settings。
> **零音频文件**：一段 2 秒循环噪声 → 五条常驻支路（A 带通＝雨／B 低通＝风雪／
> rumble＝远处低响／grit＝冰晶细砂／shimmer＝空气水汽）＋一条 0.045Hz 的 gust 推 B 路截止频率。
> ⚠ 2026-11-26 晚二改：**音色查具名 `WX_PRESET`，不是两路调比例**（那是上一版，听感都像同一种）；
> `WX_WEIGHT` 现在由它派生，旧的 `gainA/gainB/master` 探针字段名与值一字未动。
> 新增四档＝雷雨 `storm`（雨＋远雷垫底）／大风 `wind`（宽频风＋最大 gust）／
> 雨后 `afterrain`（水汽高频）／晴天 `clear`（几乎静）；这四档**不进 `winterish()`**，不带冬天底色。
> ⚠ **晚三改是这一页的定稿口径**：用户要的是「安静的氛围和声音」，不是把天气演出来——
> `WX_PRESET` 各路权重整体约减半（雷雨的 rumble 只到 .012，大风的 gust 只到 90），
> 出厂音量 45→30；`v117` 那层白纱也从 .52/.78 收到 .20/.34。**别再把任何一档调回很有画面感的幅度**，
> 音色之间的差别留在，但每一档都得能当背景陪着。
> `setTargetAtTime` 约 0.35s 渐变切档，**别重启源、别拆节点**（会有咔哒声）；
> 所有调制 ≤0.1Hz，**不做偶尔一声的雷或水滴、不做闪电白闪**（守住「求稳求静」）。
> ⚠ **只用 sound.js 那枚 AudioContext 单例**（iOS 有硬上限），别自己 `new AudioContext`；
> 没点过页面时 `actx` 不存在，`apply()` 只算状态不建节点，首次手势解锁回调补一次 `apply()`——
> 开关出厂开也不许在没有手势时强行出声。
> ⚠ 总闸 `muted` 时把 master 平滑归零、**不 pause、不丢开关与音量**；
> 切到「停」或关掉开关才是真停。
> ⚠ **晚四改（用户再问「还能怎么优化」，仍按「安静」走）：`wxDuck()` 让路**——
> `XZ.sound.play()` 的消息/铃声（**不含 tap**）与 `ringStart()` 各调一次，把 master 平滑压到 45%，
> 900ms／1600ms 后再回来；`probe().duck` 是量具钩。**不是把提示音加大**，是两种声音不叠。
> CSS 在 `winter.css` 末尾 **v116**（卡片与滑杆）与
> **v117**（四档新天气的 `.atmo-rumble/.atmo-windveil/.atmo-drops/.atmo-warm` 与预览），
> 只补状态行与滑杆 `accent-color:var(--text-3)`，**不加色相、不加图标底**——
> 晴天那团光是中性白，不是米黄。四枚新图标先 4x 渲过并排看（`_shots/_wx_icons_4x.png`），
> 24 格坐标里别凭手感写 path。
> 量具 `tools/_smoke_wx_noise.cjs`（出厂值／各档音色／静音让路／开关音量落盘与刷新）与
> `tools/_smoke_weather.cjs`（新档的 DOM 与落盘）。
>
> ⚠ **2026-11-28（用户：「聊天里天气切换和背景音播放的视觉化还能怎么优化」＋「缺少踩雪音效，同一个天气缺少不同音效」）**：
> 问过用户踩雪怎么响／同档怎么变，未答，按最佳判断走，取**「点一下才响」＋「切档随机换一种、面板里手动换」**：
> ① **`WX_VARIANTS`**＝每档非 none 天气 2~3 种音色，全是 `WX_PRESET` 的**小偏移**（首种 `o:{}` 即原本那一档），
>    底噪**仍安静**，不推翻上面「不做偶尔一声的雷或水滴」那条。变体存 `settings.wxNoise.byVariant`（随 settings 导出），
>    切档时 `wxPickVariant()` 自动挑一种且**不连重**（同一档切走再切回也会变），面板 `#wxVariant`「换一声」手动轮换；
>    `probe()` 增 `variant/variantName/variants/byVariant`，**旧字段名与值一字未动**。
>    ⚠ 变体频率不能越过老量具的档位判据：风档 `windHz` 一律 >1200、雨后 `shimmer` >.006（否则 `_smoke_wx_noise` 随机红）。
> ② **踩雪短音** `XZ.sound.ambient.step()`＝同一枚 AudioContext 单例、零音频文件：雪族（snow/flake/sleet/glow）
>    一小段噪声过带通再分 4 粒极短包络（~120ms），其余族一记很轻的同族短音，接进现有 master（吃同一份音量／静音／`wxDuck`），
>    播完自断连、不拆 `amb`。**不做定时自动响**。
> ③ **聊天页可视化**＝昵称下方 `#cxWxChip`（`.cx-wxchip`，`muse-views.css` 末尾 **v140**）：天气＋变体名＋3 根电平条读真实
>    `sample().rms`，点一下＝`step()`＋一圈雪雾。⚠ 必须是 `.cx-hero` 的**兄弟**（hero `pointer-events:none` 会吞点击），
>    且显式 `pointer-events:auto`；`top:107px + --cx-top-shift + --xzk-safe-top`（昵称底实测 105），
>    `.chat-list` 上留白跟着 120→130（视频舞台那条 16px 特异性更高仍压得住）。取数只读 `probe()/sample()`，不碰 settings。
>    跟随 `xz:weather`/`xz:mute` 重画，顶栏隐藏与视频通话时收起；卸载时摘监听与 rAF。
> ④ 面板那条在 `winter.css` 末尾 **v129**（`.wx-var-row` / `.wx-var-btn`），白灰两色、无新色相、无第二处开关入口。
> 量具 `tools/_smoke_wx_variants.cjs`（33 项：十档各有变体／不连重／手动换改真支路／落盘刷新／小牌命中与几何／踩雪反馈／静音与停档收起／老档缺键）；
> 截图 `_shots/_wx_chip_{snow,step,rain,night}.png`、`_shots/_wx_variant_panel.png`（`_scratch/xz_wx_chip_shot.cjs`）。
> 回归 `_smoke_wx_noise`(52)／`_smoke_weather`(19)／`_smoke_continue_say`(26)／`_smoke_cx_top`(69)／`_smoke_apk_safearea`(103) 全绿。
> ⚠ `_smoke_wx_noise` 那条「手输 200% 后输出继续增大」是老的量具临界（压缩器压着，偶发 1.30<1.35），红一条先复跑，别去改底噪。
>
> ⚠ **2026-11-28 晚（用户：「下雨为什么一直是一样的声音」→「还能怎么优化」，点 1 2 4＝九档拉开／胶囊直选／睡眠定时；3「锁定这一声」没点、没做）**：
> **① 九档变体全部按雨档口径拉开**——病根与雨档同款：原来每档 2~3 种只是 `WX_PRESET` 上的极小偏移（频段差几百 Hz、增益差零点几），30% 音量下听不出区别。现在十档每种变体靠**频段＋体感**分开（如雪＝静落 wind .16／有风 wind .28 gust 42／沙沙 grit .020；雷雨＝低响 rumble .022／雨密 rain .42 rainHz 2600／风推 gust 85），**每种变体都守得住老量具的档位判据**（雷雨 rumble>.008 且雨>rumble、大风 windHz>1200 且 gust>60 且雨路<.02、雨后 shimmer>.006、晴天 wind<.03、雪走风路）——量具是随机挑变体的，少守一条就随机红。`probe()` 增 **`target`**（＝`wxPresetFor(t,cfg)` 现算的目标音色，量具读它判档位，**不必等 0.35s 渐变走完**）；旧字段与值一字未动。
> **② 「换一声」改胶囊直选**：v129 那枚 `#wxVariant` 按钮**退场**（`.wx-var-btn` CSS 留着无害，别再挂回 DOM）；面板把同档几种铺成一排 `.wx-var-pick`（当前那枚 `--tint`＋`--edge-strong` 亮起，A 簇口径），点哪枚 `setVariant(k,t)` 直接切哪枚，不用反复猜下一声。API 增 `variantsFor(t)`/`setVariant(k,t)`，`nextVariant()` 留壳（切档自动轮换仍走它）；`#wxVariantName` 小字留着（量具与状态行按它找）。`paint()` 每次按天气重铺胶囊，量具 `_smoke_wx_variants` 里点 `#wxVariant` 的断言已改成点非 `.on` 胶囊。
> **③ 睡眠定时**：真值 `settings.wxNoise.sleepMin/sleepUntil`（随 settings 整格导出）。⚠ `wxCfg()` 必须**读回也写回**这两键，否则 `wxPersist()` 一存就把定时抹掉。到点 `wxSleepCheck()`＝`on` 置 false＋清两键＋广播 `xz:wx-sleep`（走 `wxApply` 渐变归零，不 pause、不丢音量档位）；挂两处：**load 白名单后先查一次**（应用关着时到点了，回来不能又自己响）＋ `setInterval` 10 秒一查（没设定时立刻返回，不写盘不广播）。面板一行六档（不定时/15/30/45/60/90 分钟，`setSleep` 只收这几档防野值），开着时小字报「还有 N 分钟」，30s 刷一次；到点那一下由 `xz:wx-sleep` 广播重画整卡。不弹 toast 惊动人——听睡着的人不该被打断。
> CSS 在 `winter.css` 末尾 **v130**（`.wx-var-picks/.wx-var-pick/.wx-sleep-*`，白灰两色零色相）。量具 `_smoke_wx_variants` 现 **68 项**（新增：九档每种变体判据＋「三种音色真不同」target 对照＋胶囊直选三态＋睡眠定时七项）；截图 `_shots/_wx_v130_picks_day.png`／`_wx_v130_sleep_night.png`（`_scratch/xz_wx_chip_shot.cjs` 末尾补的两张）。回归 `_smoke_wx_variants`(68)／`_smoke_wx_noise`(52)／`check-project` 全绿；发版 0.3.127／`?v=`＝112744。⚠ 顺手修了并行会话的漏账：chat-snow 两张退场时 sw.js 摘了、`tools/shell-manifest.json` 忘同步（54→52），已按 112744 对齐，check-project 才回全绿。
> ⚠ **2026-11-28 深夜 v131（用户又问「还能怎么继续优化」，点全四件：消循环／长按小牌／小牌倒计时／自填分钟）**：
> ① **消循环感**（`wxBuild`）：单段 2 秒循环仔细听有「转圈」感——改成**两段不同长度的循环噪声叠着互相掩**（2s ／ 3.113s，非整数比），
>    各自接缝再各做 50ms 交叉淡化，接缝本身也听不出来；每段 `.707` 增益，功率和＝原来一段，整体响度不变。
>    另加一条 **0.03Hz 雨路漂移**（±12% 中心频率，`drift.gain` 在 `wxApply` 里按 `rainHz*.12` 走），雨一直在下但不是死循环。
>    仍守「调制 ≤0.1Hz、不加事件音」。`probe()` 增 `srcCount/drift`。
> ② **小牌长按 500ms 换一声**（`view-chuanxun.js` 的 `#cxWxChip`）：跟长按头像、长按免打扰同族手势；`pointerdown` 起计时，
>    到点 `nextVariant()`＋toast，`wlpFired` 吞跟手那一下 click（不踩雪），`contextmenu` 一律 preventDefault；
>    `pointerup/leave/cancel` 清计时，卸载时 `wlpStop()`。短按仍是踩雪／同族短音。
> ③ **小牌报睡眠倒计时**：`wxChipLabel()` 统一拼「天气 · 变体 · 还有 N 分」；`wxTick` 里只在**分钟数变**时动一次 DOM
>    （不每帧刷字），并监听 `xz:wx-sleep` 到点重画。
> ④ **睡眠定时自填分钟**：面板胶囊旁加 `.wx-sleep-num` 数字框（1~720，空/0＝不定时），`setSleep` 从「只收 15/30/45/60/90」
>    放宽到夹 1~720；`change`＋`blur` 生效，`paint` 回填（聚焦时不覆盖）。
> CSS 在 `winter.css` 末尾 **v131**（`.wx-sleep-num`，同丸子材质）。量具 `_smoke_wx_variants` 现 **76 项**
> （新增两段源／漂移、长按换声与 click 吞噬、小牌倒计时、自填 7 分钟）；截图 `_shots/_wx_v131_sleep_num.png`／`_wx_v131_chip_countdown.png`。
> 回归 `_smoke_wx_variants`(76)／`_smoke_wx_noise`(52)／`check-project` 全绿；发版 **0.3.130／?v=112747**
> （并行会话在滚动发版，脚本一次原子写、读到 0.3.129 就抬到 0.3.130，没覆盖别人的条目）。
> ⚠ **2026-11-28 晚 v132（用户：「还能怎么增加其他环境音？」「而且这个页面 ui 不好看」——没选方向，按最佳判断两件一起做）**：
> ① **场景环境音**（`sound.js` 的 `WX_PRESET` 加五档 `sea/stream/night/cafe/fire`）：跟天气**互斥**——选了场景就顶替天气底噪，
>    不让两层糊一起；没选（出厂 scene 为空）仍走天气。同一套双源合成器、零音频文件、无事件音，海边用 `swell:.55`
>    把风路极慢推起来（≤0.1Hz 老规矩）。`wxSoundKey()`＝`scene || wxWeather()`，只影响音频取档，**不动页面天气**；
>    `wxActive/wxApply/wxNormTick/probe` 全走有效档，音量仍读 `byWeather[场景键]`＝场景各自记自己的音量。
>    API 增 `scenes()/scene()/setScene(k)`，probe 增 `scene/soundKey`；老档野值当没选。
> ② **面板收干净**（`app.js` ＋ `winter.css` 末尾 **v132**）：病根不是元素少，是 11 格天气＋5 行控件＋频谱全摊一屏＝设置表。
>    天气格改**横滑一行**（`scroll-snap`、藏滚动条，省约四行高）；卡头加 `在哪儿` 场景胶囊六枚（跟着天气／海边／溪流／夜里／咖啡馆／壁炉）；
>    睡眠定时＋频谱＋五路＋状态行包进 `.wx-detail`，卡头「细节 ›」切换 `.wx-noise.is-detail`——**节点与 id 一个没删**，
>    量具照旧取数（display:none 不影响 `.click()`/textContent）；页头说明改成天气与场景都管。⚠ 量具 `_smoke_wx_noise`
>    「画布正在更新」那条要先点 `#wxDetailBtn` 摊开，不然隐藏画布量到 1×1——测试适配，不是代码坏。
> 量具 `_smoke_wx_variants` 现 **88 项**（新增场景互斥、停档天气场景仍在播、场景音量记忆、细节折叠）；
> 回归 `_smoke_wx_variants`(88)／`_smoke_wx_noise`(52，复跑)／`_smoke_weather`(19)／`check-project` 全绿。
> 截图 `_shots/_wx_v132_panel_{top,detail}.png`。发版 0.3.131／?v=112748（并行会话滚动发版，脚本一次原子写）。
> ⚠ **2026-11-28 深夜 v133（用户：「还能怎么优化，声音要正常」）——先修真 bug，不堆功能**：
> ① **场景模式音量写错档**：`setVol(v)`（面板滑杆口径，不带第二参）原来 default 到 `wxWeather()`，
>    场景在播时把音量写进天气键，`probe().vol` 却读场景键＝**滑了没反应、数字跳回去**。
>    改成 `weather === undefined/null ? wxSoundKey(cfg) : weather`；`vol()` getter 与 `splashProbe` 同口径。
>    ⚠ 调用方显式传天气键的旧路（量具 / setVol(v,weather)）一字未变。
> ② **小牌与真实出声对齐**：`probe()` 增 `sceneName`；`wxChipLabel()` 在场景在播时念场景名，不再念天气变体；
>    天气停在 `none` 但场景在播时**不藏小牌**。场景切换广播专用 `xz:wx-scene`（不借 `xz:weather`，那会顺手换掉天气变体），
>    小牌加监听并在卸载时摘掉。
> ③ **长按语义随模式走**：场景在播时长按小牌＝`nextScene()` 换下一个地方（含「跟着天气」）；天气模式仍是 `nextVariant()`。
>    `wxSplash()` 在场景模式下早退——切天气只换画面，不再冒一记对不上的天气短音；`wxStep()` 也改读有效档判雪族。
> 量具 `_smoke_wx_variants` 现 **93 项**（新增滑杆口径场景音量、场景音量不写天气档、小牌念场景名、停档场景小牌仍在、长按换场景）；
> 回归 `_smoke_wx_noise`(52)／`_smoke_cx_top`(69)／`_smoke_weather`(19) 全绿。截图 `_shots/_wx_v133_chip_scene.png`。
> 发版 0.3.133／?v=112750（并行会话滚动发版，脚本一次原子写；读到 0.3.132 就抬到 0.3.133）。
> ⚠ **2026-11-28 深夜 v134（用户：「你觉得还能怎么优化」——我选了「场景也一档多声」，不堆新入口）**：
> `WX_VARIANTS` 给五个场景各补 2~3 种音色（首种 `o:{}`＝原本那一档），海边靠 `swell` 深浅与频段分开；
> 仍是小偏移、仍安静、无事件音。⚠ 变体 API 的默认键从 `wxWeather()` 改成 **`wxSoundKey()`**（只有显式传参才认天气键）——
> 否则场景在播时面板取到天气的三种、点一枚写进天气档＝听着海边却改了雨。`probe().variants/variant` 随之走有效档；
> 面板 `paint()` 也按 `p.soundKey` 取数，场景模式的变体胶囊不再隐藏、不再是 disabled。
> ⚠ 长按小牌在场景模式**仍换场景**（v133 的行为不动），换音色只在面板点胶囊——两件事不打架。
> 量具 `_smoke_wx_variants` 现 **96 项**（新增场景三种音色、变体胶囊可见、点场景变体改真实支路、进 byVariant）；
> 回归 `_smoke_wx_noise`(52)／`_smoke_weather`(19)／`check-project` 全绿。截图 `_shots/_wx_v134_scene_variants.png`。
> 发版 0.3.135／?v=112752（并行会话滚动发版，脚本一次原子写；读到 0.3.134 就抬到 0.3.135）。
> ⚠ **2026-11-28 深夜 v135（用户：「还能怎么优化音质更好，功能更有趣」）——音质一笔、玩法一笔**：
> ① **粉红噪声底噪**：`wxBuild.makeSrc()` 从「白噪声＋一阶平滑」换成 **Paul Kellet 七极点粉红噪声**，
>    每倍频程能量递减，雨/风/浪不再是一层白嘶嘶；生成后按 RMS 归一到旧底噪的 ≈.37，整体响度不变。
>    总输出再加一层很轻的 `highshelf`（5.2kHz 以上 -3dB）压掉沙沙尖。⚠ 两段源 .707、50ms 接缝淡化、双源不连重全留着。
> ② **叠着放**（`settings.wxNoise.mix/mixBal`）：默认 `mix:false`＝场景仍顶替天气，行为没变；
>    开了以后 `wxEffectivePreset()` 在天气 preset 与场景 preset 之间按 `mixBal` 插值（0＝全天气、100＝全场景），
>    喂给同一套常驻节点——**不新增音频节点、不重启源、不加第二个 AudioContext**。
>    ⚠ `wxApply/wxSplash/probe.target` 都改读 `wxEffectivePreset()`；`probe()` 增 `mix/mixBal`；
>    API 增 `setMix/setMixBal`。面板开关与滑杆放在**细节**里（默认收起），首屏没多一行。
> 量具 `_smoke_wx_variants` 现 **101 项**（新增默认互斥、0/100/50 三档插值、滑杆行可见、拖滑杆改平衡）；
> 回归 `_smoke_wx_noise`(52)／`_smoke_weather`(19)／`check-project` 全绿。截图 `_shots/_wx_v135_mix.png`。
> 发版 0.3.136／?v=112753（并行会话滚动发版，脚本一次原子写；读到 0.3.135 就抬到 0.3.136）。
> ⚠ **2026-11-28 深夜 v136（用户：「还能做什么？继续」）——点按短音分场景＋一键随机**：
> ① **场景专属短音** `WX_STEP_SCENE`（`wxStep`）：海边＝低通 320Hz 三粒浪；溪流＝带通 2600Hz 两粒水；
>    夜里＝极轻空气一口气；咖啡馆＝带通短音＋一枚 880Hz 极轻正弦杯响；壁炉＝低通 180Hz 三粒火。
>    仍是**点一下才响**、同一枚 AudioContext、接 ambient.master 吃音量/静音/让路，播完自断连。
>    ⚠ 午夜并发改版的坑：`wxStep` 里 `now` 必须 `var now = actx.currentTime`——漏了 var 会写全局。
>    `probe().stepShape` 记最近那一记的档，量具按它判音色分家。
> ② **「随便来一套」**（`ambient.surprise()`）：面板场景胶囊下面一枚虚线丸子（`#wxSurprise`），
>    一键随机场景（含「跟着天气」）＋天气档＋该档一种音色，**不动开关、音量、叠着放/睡眠定时**。
>    用 `XZ.season.setWeather()` 触发正常渐变切档，随后补一次不连重的变体；`probe().surpriseN` 记次数，量具据此断言。
> ③ **粉红噪声配比回退**：纯粉红低频太重，雨档的风刻度盖过雨刻度（`_smoke_wx_noise` 红）；
>    改成**粉红 .35 ＋ 白 .65** 再归一到 ≈.37——低频回到旧平衡、高频仍比纯白柔，雨档判据恢复绿。
> 量具 `_smoke_wx_variants` 现 **108 项**（新增浪/杯响分形、随机计数、随机不碰开关音量）；
> 回归 `_smoke_wx_noise`(52，复跑)／`_smoke_weather`(19)／`_smoke_cx_top`(69)／`check-project` 全绿。
> 截图 `_shots/_wx_v136_surprise.png`。发版 0.3.138／?v=112755（并行会话滚动发版，脚本一次原子写）。

⚠ **这枚开关必须「当场看得见」**（2026-11-18 用户报「开不了雪花动态，屏幕没有任何反应」）：
`聊天美化` 是 `{full:true}` 的整页不透明面板，雪落在面板**背后**——面板开着时点开关，
屏上一点变化都没有（只有一枚小按钮换色）。两处补的：
- 开关左边挂一枚**小窗预览** `.lk-snowwin`（`#lkSnowWin`）：六片雪用同一张遮罩、同一支 `--ice`，
  开＝窗里有雪，关＝只剩一扇空窗。点开关当场重画（`XZ.season.preview()`）。
- 系统「减少动画」开着时**不许把 `.flakes` 整层藏掉**（Windows 的「动画效果」关掉就命中
  `prefers-reduced-motion: reduce`，原来那条 `display:none` 让雪彻底消失＝同一句「没反应」）。
  现在 `winter.js` 的 `calm()` 改出 `.flake.still`（不飘、`top` 就地铺开），CSS 只停 animation；
  开屏那层 `.boot-flakes` 照旧藏掉（它本来就是动的）。

muse 版的冬天：**底还是那层冷白，纸雪白，冰蓝作强调，雪落得很轻**。

### 氛围层只有四件（`.atmo`，在 `.app` 里、`.stage` 之前＝内容之下）

| 件 | 位置 | 是什么 | 素材 |
|---|---|---|---|
| `.atmo-window` | 顶 40% | 地平线：一道远山影，浓度 .07 | `horizon-snow.webp` |
| `.atmo-cold` | 顶 52% | 天光：一层极淡的青雾 | 纯 CSS |
| `.atmo-snowfield` | 底 50% | 雪地反光（冷白偏青，不带暖） | 纯 CSS |
| `.flakes` | 满幅 | 真雪花（拿 SVG 当遮罩） | `art/snowflake-ornate.svg` |

> `.atmo-frost`（右下角霜角，`frost-corner.svg`）**2026-11-19 撤下**：
> 用户圈图直问「默认背景圈起来的地方有一块莫名其妙的灰色印记」——
> 那枝冰花 13% 落在浅底色上不读作霜，只读作污渍（见下面的坑 11）。
> 素材文件还在 `assets/winter/`，不再进 `.atmo`、也不再进 `sw.js` 的 `SHELL`。

### 改这一层时踩过的坑

1. **没有器物**：壁炉的剪影就是一块砖墙（矩形），灯笼又容易顶到顶栏——
   实拍两轮都像贴了张色块，所以撤了。器物在 `assets/winter/art/` 里，要摆再摆（摆一次，画一次）。
2. **白天别用灰点当雪**：浅色纸上白点看不见、灰点显脏。白天的雪是**真形状**
   （`.flake`，拿 SVG 当遮罩染成冰青）；灰点只留给夜色。
3. **纸纹照片要撤**：`assets/fiber.jpg` 是「纸纤维 ＋ 一滴未干的墨」，
   整幅 cover 铺开后那滴墨在右上角摊成一团灰云，白天看着像脏渍。
   冬天不要它：纸的颗粒交给 body::before 那层噪点（纯 CSS，无照片、无墨团）。
4. **素材要先洗**：Openclipart 原件带 XML 声明与外部 DTD，CSS `mask-image` 引用时
   浏览器会去解析那个 DTD，离线时资源悬着不返回＝整页渲染被拖住（iOS Safari 更严）。
   `assets/winter/art/*.svg` 已洗过，**别把声明加回去**。
5. **命名空间不许删**：瘦身时删了 `xmlns:inkscape` 却留下 `inkscape:version` 属性＝
   XML 非法，`<img>` 走严格解析会整张拒载（内联渲染却不报错＝更隐蔽）。
6. **公版画当纹理必须洗到「几乎看不出来」**：萨金特那张雪山压到 .20 仍然盖住了刊头——
   墨线画的笔画是实的。真正的雪岭应该「拿掉就空，但看不出在那儿」＝.11 上下，再靠 mask 化掉边缘。
7. **`background-size` 别写 `100% auto`**：图按宽铺开后高度只有 ~190px，
   而层高 350px，底下就留了一条硬边。一律用 `cover` ＋ `background-position` 控制取景。
8. **页头不许挂「一张画」**：原来铺的《浅草田之雪夜》是**夜里的版画**（暗天空、题字、木刻边框），
   压出一条灰带，看着像有人贴了张画上去。冬天是雪白的白天，这一层改成纯 CSS 的青雾，
   青色仍由渐变给。`glass-hiroshige.webp` 因此从页面撤下（文件留着，PD 素材）。
   同理 `.atmo-window` 要用 mask 把上沿化开——页头不留「一张图贴上来」的硬边。
   **判据**：页面最上头那一条必须是干净的天光，不能有画、不能有框、不能有灰。
9. **雪花别压到内容上**：底栏输入框那一带最需要安静，雪落得太实就变成脏点，压在字上。
   但也不能轻到「点了开关没区别」——现在白天 18 片（夜里 10 片 ＋ 18 颗亮点），
   `.flakes` 整层白天 .72（夜里 .6），单片 14~28px、透明度 .40~.72。
10. ⚠ **遮罩用 `snowflake-ornate.svg`，别再用 geo3**（2026-11-18 用户报「大雪花四周有虚线」）：
    geo3 的枝太细，缩到十几像素就碎成一圈点，看着像一圈虚线；
    ornate 枝粗，小尺寸也认得出是雪花（三张里只有它 12~16px 不碎）。
    连带一条：**尺寸下限 14px**（开屏那层是 12~22px，近景那几片 22~34px）——
    碎成点就不好看，宁可少几片也别太小。
11. ⚠ **霜角撤下（2026-11-19）**：右下那枚 `frost-corner.svg` 是一枝枝状冰花，
    100px、opacity .13、锚在 `.app` 右下。用户圈图直问「默认背景图片圈起来的地方
    有一块莫名其妙的灰色印记」——浅底色上它不读作霜，只读作污渍；
    空白页（如 #/box 铺子页）尤其明显，有纸卡盖住的页就看不见，于是更像随机出现。
    **别加回来**；真要一颗「角落的霜」，先想清楚它在浅底上读作什么
    （判据同坑 3：有内容的图/形贴在空处＝一团灰；纯光/纯渐变才安全）。
    测法：`_scratch/frost_probe.cjs`（量 `.atmo-frost` 的盒子与截图对照）。

### 素材从哪儿来

- `assets/winter/_src/`：原始下载件（页面不引用）。
- `assets/winter/PD_SOURCES.md`：**逐件出处与授权清单**（文件名/标题/作者/年代/来源机构/
  来源页面 URL/授权原文/原始尺寸/下载日期）。新增素材一律只收 Public Domain 或 CC0。
- `assets/winter/README.md`：原有几件素材的说明。
- 处理脚本：`python tools/prepare_winter_atmo.py`、`python tools/winter_contact.py`。

### 验收

见 §8。素材来源与授权见 `assets/winter/README.md` 与 `assets/winter/PD_SOURCES.md`。

## 13. 无障碍与反馈

### 文字对比度：全部按 WCAG AA 重新定档

`--text-3` / `--text-4` 原来只到 2.7:1 / 1.6:1，9px 的编号、计数、落款基本读不出来。
现在四套主题（透光/夜色 × 冬/常温）全部 ≥4.5:1。

| 主题 | `--text-3` | `--text-4` |
|---|---|---|
| 透光白天 | `#606060` | `#6a6a6a` |
| 夜色 | `rgba(236,236,236,.66)` | `rgba(236,236,236,.58)` |
| 冬·白天 | `#646464` | `#6d6d6d` |
| 冬·夜色 | `rgba(238,238,238,.66)` | `rgba(238,238,238,.58)` |

> 2026-11-19 去色相：这几档原来都是带冷蓝的灰（`#5a616c` / `rgba(232,237,243,.66)` 之类），
> 现在按**明度不变**换成纯灰（`tools/_to_gray.cjs`），对比度一条没动。

> ⚠ 改这几个变量前先跑 `node _shots/contrast.cjs`：
> 它逐页逐元素合成祖先背景（玻璃半透明，底下还有 body 底色）再算有效对比度。
> 肉眼在深色卡上看不出 3.0 和 4.5 的区别，量才知道。

### 漏蓝体检（2026-11-19 新增）

`node tools/_blue_audit.cjs` —— 逐页把可见元素里所有出颜色的地方扒出来，
按「蓝味＝蓝通道−红通道」排一遍，末页给全站色值频次；
每页还落一张截图到 `_shots/blue_audit/`。
**改完颜色就跑它**：全站应当只剩两处蓝 —— `--ice` 的雪花/冰晶、`--accent` 的强调件。
辅助：`node tools/_to_gray.cjs "#2b6a8c" …`（按 Y 换算同明度的中性灰）、
`node tools/_snow_ab.cjs`（雪去不去蓝的对照图，落在 `_shots/snow_ab/`）。

### 反馈零件

- `XZ.busy(el, on)`：唯一的忙碌入口。按钮加 `.btn-busy`（转圈），面板加 `.sheet-busy`（压一层）。
- `XZ.withBusy(el, work, okMsg, failMsg)`：异步包一层，成功失败都给话。
- `XZ.confirm(opts)`：站内确认框（`{title, body, okText, cancelText, danger}`）。
  **别再用原生 `confirm()`/`alert()`**——系统弹窗在玻璃质感里像从别的软件跳出来。
- 聊天「发送」：输入栏轻轻一沉（`.composer-row.sent`）。
- 写信「封寄」：稿纸一沉（`.lt-paper.lt-sent`）＋ 按钮转圈。
- 录音中：一条小条（`.cx-rec`），带计时、取消、发送。
  那枚闪的点也走冰蓝（`--accent`）——**全站没有红色**，录音指示也不例外。
- 图片读进来失败（格式不对／文件损坏）要有话，不能闷着。

### 自选文件（换图 / 导存档 / 导字卡）

原生 `<input type="file">` 里那枚「选择文件」按钮归浏览器画（Chrome 那圈灰底＋立体边框
就是用户 2026-11-18 点名的「灰框，太丑」）。全站统一改用 `.filepick`（`css/muse.css`）：

```html
<label class="field"><span>从本机选一张</span>
  <div class="filepick"><input type="file" id="pcFile" accept="image/*">
    <span class="fp-btn">选择图片</span><span class="fp-name">未选择图片</span></div></label>
```

- 外面裹着 `label.field`，**点整块都算点它**；`input` 只是 1px 隐形桩子
  （**不能 `display:none`**，那样部分浏览器点 label 不弹窗）。
- 文件名回填不归各面板管：`XZ.sheet()` 开层时统一调 `XZ.filePick(bd)`，
  换文件写 `.fp-name`、挂 `.has`，清空退回**初始占位文案**（占位字只此一处，不另存）。
- 文件名长了走省略号，别让框被撑破；胶囊用 `--tint` ＋ 墨字，跟 `.pbtn` 同一副面孔。
- 「点一枚按钮才弹、不要框」的场合（音效设置的上传）照旧：隐藏 input ＋ 普通胶囊按钮，不用 `.filepick`。

### 焦点可见性

全站以前没有一条 `:focus-visible` 规则，键盘用户 tab 一圈看不到焦点在哪。
现在有：墨色 2px 焦点环，`:focus-visible` 触发（鼠标点击不显示）。

### 字体栈只有一套口径

`--f-serif / --f-fang / --f-sans / --f-mono / --f-kai` 是新口径。
**新增规则一律用 `--f-*`。**

## 14. 媒体（语音 / 图片 / 拍一拍）

聊天页底栏第二行的三样带字节的东西：

- **语音**：MediaRecorder 录音 → Blob 存 IndexedDB → 消息里留一把钥匙。
  气泡上点一下播放。录不了（没麦克风权限／浏览器不支持）要把话说清楚。
- **图片**：选图 → 压到 900px → dataURL 存 IndexedDB → 消息里留钥匙。
  IndexedDB 存不下时退回「直接存进消息」（`inline`）。
- **拍一拍**：点聊天页里 **TA 消息旁那枚头像**开**拍一拍面板**（§17），挑一条动作、或现写一句。
  发出去的是一条 `kind:'poke'` 的消息，**屏上画成居中的系统一行**（`.msg.sys.poke`），
  不是气泡——不占某一边、不带头像与时间戳，**也不挂图标**（只留一句话）。
  记录里 `text` 存的是**动作原文**（`拍了拍你的头`；空串＝只是拍一下），
  主语与名字在渲染时由 `XZ.pokeSay(from, text)` 现拼——改了名，历史那几行跟着改。
  TA 收到照常回一句（走回复链）。

代码在 `js/media.js`（`XZ.media`）。字节**不进 `data`**——见 §3。

## 15. 装饰性噪音：能删就删

上一版最大的收获是**砍东西**。这些全删了：

- 巨大的水印编号（01/02/03）与「今日一句」右上角的 `NO.062`
- 刊头的 `VOL. 01` / `2026 · 冬` / `XU ZI KA` 三层叠排
- 空态里的 `SHEET · 00` / `MAIL · 00` 与那条横线
- 牌桌大牌的 `CARD / 组名` 标签与「你 · 组名」页脚
- 手牌区的「你 0」「他 0」计数（没牌时两个 0 只是噪音）

> **判据**：一个元素如果不传达信息、只是「看起来有设计」，就是噪音。
> 层级靠材质（纸/玻璃）、尺寸、字重来拉，不靠水印和编号。

## 16. 通话（模拟）

顶栏右枚话筒 → 在它**正下方**落下两枚玻璃圆钮（`.cx-callmenu`：上语音、下视频），选完进 `.call-ov`。
**只画矢量图、一个字都不写**（2026-11-21 用户：「只显示矢量图，不要显示文字，不然 UI 很突兀」）：
两枚跟话筒同尺寸（39）同材质（`--chrome-*` 玻璃 ＋ `--shadow-float`）、右缘一起对齐 21px、间距 9，
落场错开 40ms、各自 180ms 从 -6px 缩到位；展开时话筒自己换成 ×（`is-open` 拨 `--tint` 底）——
不换的话上面一枚听筒、下面又一枚听筒，看的人得先愣一下才知道哪枚是开关。
文字只留在 `aria-label` / `title`（桌面悬停有提示）。收起四条路：再点话筒／点别处／Esc／滚聊天，
换页由 mount 的 cleanup 收。⚠ 它是 `.cx-hero` 的子节点，不吃「挂 body 的 fixed」那套——
顶栏上下挪（屏幕适配 `--cx-top-shift`）时它跟着走，不用另算坐标。
（2026-11-18 那张居中的 `.call-pick` 选择卡整块退场：一屏正中弹一张卡问「语音还是视频」，
比在话筒下面长两枚重得多；别再写回来。）
三层都在 `#app` 里、`z-index:96`，压住弹层与横幅——**挂在 #app 而不是 .stage，
所以收成小窗之后翻页（字卡库、信箱）电话还在**。

**这是一通模拟通话**，不接真人、也不开摄像头：

**机制 2026-11-20 照言字卡 call.js 收口**（骰子与文案别再各写一套）：

- 呼叫 `settings.call.ringMin~ringMax` 秒（出厂 2~5）后按四档概率掷一次结局：
  接通 60 / 拒绝 15 / 未接 15 / 忙线 10（四档全 0 回退这套，`pickOutcome`）；
  没接通的三种屏上停 1.5 秒自动收起，结算文案分型照言字卡：
  「TA 接通了」/「TA 拒绝了你的通话」/「TA 没接你的电话」/「TA 忙线中，请稍后再试」/「你取消了给 XX 的呼叫」/「与 XX 的通话 · mm:ss」。
- 接通先掷「接通问候」（`voiceGreetEnable/prob`，出厂 60%）：从这位 TA 的语音字卡池
  （category=语音、可用、非私有）抽 `voiceGreetMin~Max` 条（1~5）当场播＋字幕，
  池空回落 `XZ.pick('main')` 文本字幕。然后 TA 每隔 `talkMin~talkMax` 秒说一句——
  **话只落这一通的账（rec.lines）＋字幕，不进聊天**（言字卡口径：通话里的对话不进聊天页），
  聊天里只有结算行。上限 200 条/通。
- 自动挂断出厂关（`noAutoHangup:true`）；开了按 `callMinLen~callMaxLen` 分钟到点挂。

### 两种模式的画面

| | 语音 | 视频 |
|---|---|---|
| 主体 | 圆形头像 + 两圈呼吸环 | 一块竖着的**相片**（4:5、白边、方角）里放 TA 的头像 |
| 背景 | 雾气蓝的天光 | 用户给这一位传的「聊天的图」，模糊到 .42、极慢推近 |
| 右上小窗 | 无 | 「我」：一小片相纸，人形剪影 + 一个「你」字 |
| 动作钮 | 静音 / 免提 / 挂断 | 多一枚摄像头 |

- **不是暗场**。通话层用的是全站那套冷白＋冰蓝，`background:var(--bg)`。
  ⚠ 底必须是**不透明**的 `--bg`，别用 `--paper`——冬天的纸是 `rgba(255,255,255,.96)`，
  差那 4% 会让聊天页的顶栏、头像、名字整片透上来。
- 视频的「画面」按**相纸**做：白底、方角、`--shadow-2`，不是一块发光的屏。
  没传场景图时背景就只剩雾蓝光晕，**不塞固定风景照**（照 §3 的规矩）。
- 小窗里**没有本地摄像头画面**，画的是一枚人形剪影。别为了"更像真的"去调 `getUserMedia`：
  这是假通话，弹权限框只会吓人。
- 静音 / 免提 / 摄像头都只是**视觉开关**：关摄像头＝小窗翻成背面（净纸 + 划掉的摄像机），
  不影响「对面」那幅画面。
- 顶栏那枚话筒**跟切功能页那枚同色**（都走冰蓝）。**全站没有红色**——
  挂断键也是深冰蓝（实心 `--accent` 底），一件东西红不红不表示危险，
  危险只由位置与动作说（2026-11-18 用户：「怎么可能红色啊，我只要这个蓝」）。

### 收起 / 唤回（`.call-mini`）

- **收起在动作排里，不在右上角。** 曾经在右上角放过一枚 34px 圆钮，被连说两次丑——
  根子是「一个 17px 的孤立图标，没有文字兜底，还只能靠箭头去猜」。
  现在它是动作排的第 4 枚（语音：静音／免提／**收起**／挂断；视频多一枚摄像头，5 枚），
  23px 线稿图标 ＋「收起」两字，猜错不了。
- 收起后右下浮出一枚**玻璃卡**（不是纸）：`var(--radius)` 圆角、`--sheet-bg` 实底、
  `--line-2` 细边、`--shadow` ＋ 顶部高光；里面 34px 头像、名字（衬线 600）、
  「语音 · 0:12」/「视频 · 0:12」（等宽小字）、右端 34px 冰蓝挂断（实心 `--accent` 底）。
  ⚠ **底不能用 `--card`（.74）**：这枚卡压在气泡上，半透明会把底下的字透上来，看着脏。
  玻璃感靠边框、模糊与投影，不靠透明度。
- 类型用**字**说（「语音 / 视频」）而不是小图标：34px 的卡里塞一枚 11px 摄像机，认不出来。
- 可拖（pointer 事件 + `touch-action:none`），位置存 `localStorage['xuzika-call-mini']`，
  夹在 `#app` 边界内；**没拖**就抬手＝展开，拖了只落位。
- 唤回两条路：点卡、**或点顶栏那枚话筒**（`openCall` 开头先看 `restoreLive`）。
  别只做前者——用户会下意识再点一次话筒。
- 忙线 / 无人接听期间不给收（状态会自己消失，收了也没意义）。

### 图标

- **挂断**：平躺的话筒（fill），不是「话筒旋转 135°」。小尺寸下转过来那枚认不出是什么。
  实底圆钮配实心图标（iOS 那套），别在实心底上画细线。
- **收起**：一枚细箭头（向下），与麦克风、喇叭同一套线稿；`stroke-width:1.7`，
  23px 摆进 56px 圆钮。**别再放回右上角做孤立圆钮**，也**别做「窗＋箭头＋底座」三件套**。
- 顶栏入口那枚话筒**跟切功能页同色**；挂断键是实心深冰蓝（`--accent` 底），全站没有红色。

### 机制参数、来电与账（2026-11-20，言字卡 callSettings 同源）

- **通话设置**＝「这台设备」目录里那行（`.dv-row[data-k="callset"]` → `XZ.openCallSettings` 整页）：
  四档结局概率 / 响铃时长（秒） / 自动挂断开关＋通话时长（分钟） / 接通问候（开关＋几率＋条数） /
  接通自动播报默认值（callSpeak，本通开关在动作排「声音」） / 小框掷签（talkEnable＋间隔秒，只管视频小框） / 刷新不断话（全局页独占）。
  **按人各一本（2026-11-21，言字卡 callSettingsBy 同口径 #1006）**：全局一本存 `settings.call`，
  「单独设置这一位」打开那一刻把全局当前值抄成 `data.callSettingsBy[cid]`（load 白名单），之后各改各的；
  删掉键＝跟随全局。**读侧一律走 `XZ.callCfg(cid)`**（浅合并视图、不写回任何一本），
  写侧 `XZ.callSet(patch, cid)`（传 cid 且有自己的账＝写他的，否则写全局）、
  开关 `XZ.callOwn / callOwnSet`；core.js 规整＋夹界＋min>max 拉平，面板不直翻 settings.call。
  机制全按这一通自己的账吃参：`openSession` 的骰子/问候/说话/自动挂断、`XZ.callSchedule(cid)`
  与 `XZ.callTick`（来电落在谁头上就按谁的账定会不会打来、隔多久）都传这一通的 cid。
- **TA 来电**：排期在 `data.callAt`（load 白名单里有），`XZ.callSchedule` 写「下一次」绝对时刻；
  30 秒心跳（app.js 两分支）调 `XZ.callTick`——到点且没在通话中＝全屏来电（`.call-ov[data-state="incoming"]`，
  只有拒绝／接听两枚，接起 rebuild 成通话中那排）；排期丢了／过宽限（10 分钟）＝重排不弹；
  正在通话＝让位；总闸关＝清钟。响铃 `incomingRingMin~Max` 秒；**页面在后台等 3 分钟**
  （言字卡 CALL_BG_HOLD_MS 同口径）并弹一条系统通知，回前台按正常响铃重起算。
  结算三路：「你接听了 XX 的来电」/「你拒绝了 XX 的来电」/「XX 的来电没接」；视频那通把「来电」换「视频通话」。
  任何一通收口（`close`）都重排下一通（言字卡 _callClose 同口径）。
- **刷新不断话（2026-11-21，言字卡 #2262 callRestoreOrSettle 同口径）**：
  sessionStorage `xuzika-call-live` 记「本页正在打哪一通」（每标签一份——刷新不丢、关页即没，
  别的页面不会抢着接别人的电话）；localStorage `xuzika-call-live-seen` 心跳 15 秒一发＋pagehide 补发。
  boot 第一件事调 `XZ.callRestoreOrSettle()`（app.js，老缓存没有这口时退回 `XZ.callSettleAll`）：
  能接回就接回——标记找到账、人还在、接通过（connAt 在）、`resumeOnReload` 没关（全局页那枚开关，只认全局那本）、
  最后一枚心跳之后没超过 `XZ.CALL_RESUME_MAX_MS`（30 分钟）、本该自动挂断的那档还没过
  ＝`XZ.callResumeAttach` 直接进接通态（**同一本账不新开**、计时从原 connAt 接着走、
  **不重念接通问候**、自动挂断的钟按「本该挂断的那一刻」续上，过了就再给 15 秒）；
  接不回的一律当场收口：接通过的记 drop（**时长按最后一枚心跳补**——页面崩掉的话 Date.now() 会虚大，
  只认它真活着的最晚读数，一次心跳都没写过的老档退回「接通后最多 30 分钟」，不替它编到天荒地老）；
  本该自动挂断的那档按 callMaxLen 封顶；没接通的来电记 miss、主叫记 cancel；孤儿标记一并扫掉。
  心跳三件（`liveWrite/liveStart/liveClear`）住在通话层（view-chuanxun openSession），
  ⚠ 2026-11-21 实抓：删 say() 定时链那轮漏了 resume 支里一行 `sayT = setTimeout(say, …)`——`say` 已不存在，
  接回那一通当场抛错、被 boot 的 try/catch 吞掉：表面对了，自动挂断与心跳都没接上。**删函数先 grep 全文件调用点**。
  ⚠ 接回不摇铃（2026-11-21 用户报「接了电话还一直响」）：`openSession` 开头那发 `ringStart` 对
  `resumed` 必须跳过——刷新回来那一通早就接通了；量具三条路径钉着（主叫接通/来电接听/刷新接回，
  `XZ.sound.probe().ringOn` 全须 false）。
  随这一通开拨挂上、收口摘掉。
- **账**：`data.calls`（load 白名单）一通一条 `{id, cid, mode, outcome, startAt, connAt, endAt, durationMs, lines}`；
  开拨那一刻 `XZ.callOpen` 落账，收口 `XZ.callEnd` 回填（只收一次）；boot 里 `XZ.callSettleAll` 把
  刷新/崩掉留下的没收尾账收成 drop（按 connAt 补时长）或 cancel。outcome 名单只认 `XZ.CALL_OUT`
  （answer/reject/busy/miss/cancel/drop）。通话里 TA 的话进 `lines`（voice/media/dur 三格是问候语音带的）。
- **表情徽（2026-11-21，言字卡 VC_EXPRS 18 档同口径）**：通话舞台那头像（`.call-orb`）角上挂一枚
  `.call-expr` 小胶囊＝emoji＋一句短话（泡泡纸底＋发丝边）。**现场随机、不进存档不进记录**；
  两池＋闲池：TA 的话落下来→说池（轻轻说着/说着说着笑了…）、我发消息→听池（安静地听/在琢磨…）、
  闲着每 500ms 掷 3%（≈每秒 6%，言字卡同节奏）→闲池（放空/有点困…）；同档不连出（抽到同一条重抽一次），
  换档 pop 一下。看门狗 `watchTick` 500ms 一拍：捡聊天账里的新消息（顺带 `streamAppend` 画消息流）＋
  表情换档；`watchStart` 在接通（`connected`）与接回（resume 支）两处起，`stopTimers` 收。
- **视频通话＝聊天页上半屏舞台（2026-11-21 最终口径）**：用户原话——「视频通话的半屏是**直接占聊天页面的
  上半屏**」「你又变成了莫名其妙的套在屏幕上面浮上去」「通话里的那些免打扰静音摄像头什么的都没有做什么
  表现形式和美化，只是一个单纯的按钮」「顶部要显示视频通话四个大字」「小框应该可以切换模式的……关掉
  就不显示、或者切语音」。落地：
  · `#cxVstage` 是聊天页 flex 列里**真占位的一块**（flex:0 0 auto、**高度由内容撑**、底部一根发丝线）——
    `.vbody.chat-scroll` 是 flex:1，消息被挤到下半屏，**天生不重叠**（不是浮层、不是卡）；
  · **高度不再钉 46vh（2026-11-21 二改，用户：「占上半屏其实有空白，应该再往上缩一点」）**：
    46vh 里那段空是 `.cvs-acts` 的 `margin-top:auto` 撑出来的——取消自动撑、按钮紧跟计时，
    实测 393×800 上从 368px 收到 **310px（≈39%）**；点开「更多」时由内容自然长高，不另设档。
  · **底＝`var(--bg)`**（同上二改，用户：「UI 颜色很突兀」）：原先铺了 tint→bg 那道渐变＝第二层灰，
    跟抽屉 v72 那条同一课；现在与页面同一个色值，只留底边一根 `--edge-hair`。
  · 内容（通话层 `stageInit` 填）：顶上 `.cvs-kind` 写「视频通话」（切档写「语音通话」）＋右上「展开」钮；
    大头像（104 白牌＋币缘线）；名字行 `.cvs-id`（名字＋表情小签）；计时；钮行；
  · **钮要能收（同上二改，用户：「五排矢量图按钮，不能收纳起来，很突兀」）**：台面四枚——
    **语音／更多／挂断**（复用 `.call-btn` 语言：44 盘＋文字，亮起＝tint 底＋墨字，挂断＝墨底白字）；
    静音／声音／免提收进 `.cvs-more`（`hidden`，点「更多」摊开、再点收，`aria-expanded` 跟着翻）——
    ⚠ 收起态仍是那几枚的 `.call-btn`，量具 L1b 数「台面 4 枚 / 摊开 3 枚」；
  · **三档大小（2026-11-21 四改，用户：「视频通话没有缩小成小框的按钮，还是切换到半屏的按钮」）**：
    **全屏预览页 →（那枚 `min`，标签写「半屏」）→ 聊天页上半屏舞台 →（舞台那枚 `.cvs-minibtn`「小框」）→
    右下浮标小卡**；点小卡回来＝全屏页（顺手把舞台重挂上，下一次「半屏」才有落脚点）。
    ⚠ `minimize(floatOnly)` 的早退闸：舞台那一层 `miniMode` 也是真（只是没有小卡），
    从舞台再往下一级必须放行——写成 `if (miniMode) return;` 会把「小框」点成一潭死水（L8 实抓）。
    ⚠ 落小卡前先 `stageHide()`（不然半屏还亮着）；小卡上那行写「视频 · 0:12」（`miniTimeParts` 拼的整串）。
    ⚠ **2026-11-27 v130（用户圈图：「通话小框应该再缩短一点，现在太长了不好看」）**：浮标小卡收短——
    类型前缀「语音 · 」**留在 `.cm-time` 的 textContent**（量具 A8/L8 按 `语音 · M:SS` 认、读屏照读），
    拆进 `.cm-kind` 后在浮标上 `display:none`（展开回全屏页一眼认得出）；头像／挂断 28→25
    （挂断补一圈伪元素热区）、gap 7→5、内距 6/8→5/6、名字上限 72→52、计时 11px/.05em→10px/0。
    实测 157×44 → **109×40**，拖拽／展开／挂断入口一个没动，没加色没加件。
    CSS 在 muse-views.css 末尾 **v130**；JS 拆成 `miniTimeParts()/paintMiniTime()`，仍是字没变才写 DOM
    （`paintTime` 那处一路带着小框的钟，11-22 那条后台计时修复没退）。
    ⚠ 别再往 `.cm-time` 上直接写 `.textContent`——那会把藏起来的前缀又摆回浮标上；要改字走 `paintMiniTime()`。
    量具 `_smoke_call_resume_expr`(28)／`_smoke_call`(188)／`xz_touchsend_minitime_probe`(11) 全绿；
    探针 `_scratch/xz_call_mini_size.cjs`，落位图 `_shots/_call_mini_v130.png`。
  · 钮的判定**全部转给全屏那排按钮**（`ov.querySelector(...).click()`：同一套 toggle/switchKind/hangup，
    点完 `stageSyncBtn` 把态（on 类/文案/图标）同步回舞台）——不抄第二份判定；
  · **头像那一块（2026-11-21 二改，用户：「圈起来的地方连头像矢量图的外框线都没有了」）**：
    真因不是线太淡——默认头像是**裸 `<svg>`**（`XZ.face()` 返回的就是 svg，不是 `.initial`），
    原先把圆牌和描边挂在子节点（`img`/`.initial`）上的规则根本套不住它，人形就那么浮在灰底上。
    现在**让 `.cvs-face` 自己当那张牌**：`--solid` 实底＋圆角 50%＋`--edge-strong`（22% 墨）一圈币缘线，
    `img`/`svg` 都铺满这一格（跟顶栏 `.cx-ava` 同一个画法）。改挂靠前先验清楚子节点到底是什么标签。
  · **表情的位置（同上）**：`.cvs-expr` 不再绝对定位到头像外沿（压着边往外飞、像随手贴的），
    进 `.cvs-id` 这一行、跟名字同一基线——读作「宝宝 · 放空」。它仍是**全站唯一显示 TA 表情的地方**。
  · **全屏页那排也收（2026-11-21 三改，用户圈着全屏页那排六枚：「为什么图上页面，按钮那么多，没有折叠起来」）**：
    `.call-acts` 改成「`.call-ext`（次要，默认 hidden）＋ `.call-acts-main`」两层——台面四枚：
    **视频/语音（vsw）／更多／收起／挂断**；静音·声音·免提 `grp:'more'` 收进 ext，点「更多」摊开、
    再点收回（`aria-expanded`）。⚠ 收起的钮**仍在 DOM**（判定/量具/舞台 `stageSyncBtn` 照旧按 `[data-act]` 找），
    只是 `display:none`；CSS 在 muse-views.css 末尾 **v90**，量具 L7 钉着「台面 4 枚 / 摊开 3 枚」。
    来电面那两枚（拒绝/接听）不受影响，仍平铺。
  · **⚠ 写在段头注释里的「规则」等于没生效（2026-11-21 实抓）**：`.cx.vstage .cx-fab[data-act="call"]{display:none}`
    当初只敲在 v87 那段 `/* … */` 说明里，浏览器一个字都不认——结果顶栏那枚话筒钮正好压在
    「展开」钮上面，舞台右上角点了没反应（`elementFromPoint` 一量就现形）。
    改样式后要么开量具点一发，要么用 `elementFromPoint` 验真命中；注释里贴的规则不算数。
  · 「展开」＝回全屏预览页；舞台在场时顶栏 `.cx-hero-mid`（头像/名字）收起、右上话筒钮让给「展开」
    （`html.cx.vstage` 那两个选择器）；
  · 切到语音＝`stageHide()`＋回语音全屏页；挂断＝`stopTimers` 里 `stageHide()`；
  · **视频档收起（—）**＝只把全屏页藏起来（舞台本来就在）；**不在聊天页（舞台没挂上）时退回浮标小卡**——
    别让「收起」在别的页面变成一声不响（2026-11-21 用户报「点了缩不成小框」；同批实抓两个雷：
    `miniEl` 声明在拆浮标那轮被删（语音档一碰就 ReferenceError）、语音档收起没置 `miniMode`（restore 的闸）。
  · **语音档**：全屏页＋收起浮标小卡照旧（`miniEl`/`placeMini`/`bindMini` 还在用）；
  · **收口必须连浮标小卡一起摘（2026-11-21 用户报「点挂断没反应」，实抓）**：`stopTimers` 原先只 `stageHide()`，
    语音档收起后那枚 `.call-mini` 没人收——点了小卡上的挂断，通话账收了、全屏页也没了，**小卡还赖在屏上**，
    用户看到的就是「按了没反应」，再点它还会去开一通已经不存在的通话。现在 `stopTimers` 末尾一并
    `miniEl.parentNode.removeChild + miniEl=null`；⚠ 舞台（视频）与小卡（语音）是两种收起态，收口两样都要收。
    量具 L6 钉住这条（小卡挂断后 DOM 里不再有 `.call-mini`）。
  · **表情节奏**（同批，言字卡 #2296 exprEvery/exprHold 同口径）：闲时平均 30 秒换一档、换过至少停 6 秒；
    TA 的话落下来 50% 换、我发消息 60% 换——不再次次都换（用户「更换太频繁」）；
  · **消息行上的表情已整条撤掉（2026-11-21，用户：「图二联系人头像旁边莫名其妙显示表情，这完全是莫名其妙的设计」）**：
    原先视频通话里给 TA 每条消息落 `m.expr={e,t,at}`、渲染成头像角 `.mav-expr` 一枚 emoji ＋ 换档时
    气泡上一行 `.msg-expr` 小注——用户否掉。现在**不写字段、不渲染、CSS 两段一并删掉**；
    表情只住在舞台那枚 `.cvs-expr` 小签上（换档随舞台走）。`watchTick` 里那段 attach 也已移除，
    别按「错过表情」的旧口径加回来。
  · 量具 L（舞台：真占位/三钮带字·更多可收/亮起态/切语音退场/展开回全屏/挂断摘掉/小卡收口）+
    L1b（台面三枚、更多摊三枚）、L2b（消息行没有表情徽与小注）。
- **通话记录**＝抽屉「其他功能」里那行（`data-k="calllog"` → `XZ.openCallLog` 整页）：筛选三枚 seg
  （全部/语音/视频带真条数）、最新一通默认摊开、分页；账与话只读不写。
- **视频档恢复＋互切（2026-11-21 晚二改，用户「语音通话和视频通话模式下都自动播放语音」）**：接通态动作排那枚
  `vsw` 互切键回来了——语音档写「视频」、视频档写「语音」，`switchKind()` 切这一通自己的档
  （data-kind 画面／动作排 rebuild／记录 rec.mode／结算文案跟着最终档，账不新开）；
  话筒展开的两枚里选（2026-11-21 晚改版：语音 / 视频各一枚，只画图标），来电仍一律语音（incomingVideoProb 留档不用）。
  **说话口径照言字卡（2026-11-21 三改／四改，用户「主动发送消息的频率太高」→「声音关了频率还是太高」）**：
  **两档全屏都不自发发消息**——言字卡的语音通话里 TA 只有接通那串问候，不主动刷消息；
  想聊就在聊天页打字，他照常回（语音档正常节奏、视频档压到 0.6~2 秒）；
  **唯一“自己开口”＝视频通话收成小框后的低频掷签**（`miniTalkTick`：每 `talkMin~talkMax` 秒掷一枚、
  45% 中一句，言字卡 _vcMiniSay 同口径；出厂 12~28 秒）；语音小框也**不说**（言字卡 #985）。
  切档只把这枚小框掷签起/停（切到语音＝停）；`settings.call.talkEnable/talkMin/talkMax` 现在只管小框掷签。
  ⚠ 2026-11-21 四改前「语音全屏每 9~16 秒说一句」那条定时链已整条退场（say() 删掉、taSayLine 只留给小框掷签）——
  「声音」开关只管念不念，**不再**影响发不发消息；要调频率去通话设置「小框掷签」那两格。
  **装饰性的摄像头钮退场**（视频面常显「我」的小窗，不再假装有镜头可关），两档动作排各**六枚**：
  静音／声音／视频(或语音)／免提／收起／挂断——CSS v76 圆盘收到 48、间距 10，360 宽的机器放得下。
- **TA 的话直接进聊天页（2026-11-21 晚，用户口径「消息直接显示在聊天页面里就可以了」）**：
  通话中 TA 每隔一阵说的话、接通那串问候（语音字卡落成**语音条**、文本落成气泡）都照常
  `XZ.push('ta', …)` 进聊天页——气泡/媒体/朗读走老链路，像普通消息一样；
  通话层的字幕照出（言字卡语音通话那副「电话」观感），记录页照旧留底。
- **通话自动播报（2026-11-21，言字卡 #2087 自动念同口径，两档通话都念）**：
  TA 每落一句就进**播报队**（spkPush）：真语音卡播 bytes、文本走 `XZ.MiniMax.speak(cid, text, onEnded)`
  （minimax.js 新口——与聊天页小喇叭共用同一套「一次只响一条」的 cur/gen，同句同音色查 stamp 缓存
  不重复花额度；念不出〔没 Key/没音色/断网/风控〕不堵队，onEnded 照常回）。一次只响一条逐句接力，
  每条带 hold＝字幕最短停留（念不出来也按它排，不一口气刷完）；字幕在播报到它那一刻才出。
  · **动作排「声音」开关**（PLAN 约定 `startOn: true`＝开局激活，默认值 `settings.call.callSpeak`；
    图标＝**竖条声波**（4 根圆头竖条，关掉加一道斜杠）——2026-11-21 用户圈图否掉过「气泡＋小点」那版：
    20px 下气泡里的小点糊成一团，竖条跟静音话筒、免提喇叭一眼分得开）：
    当场开/关联系人的声音——关＝停当前句＋清空队（spkStopAll），开＝下一句起念；
  · **点字幕跳过当前句**（spkSkip，言字卡 _vcSkipActive 同款）；
  · **看门狗**：每条挂时长上限——聊天页小喇叭会顶掉正在念的这条（同一台喇叭），它的 onEnded 不会回来，
    到点自行放行，队列不卡死；
  · 挂断/没接通整队作废（stopTimers → spkStopAll）；静音模式总闸由 guardAudio 联动；
  · 没绑音色＝安静跳过（hold 照排），不堵队也不假装念。
- 动作钮进 `buildActs(kind)`（incoming＝拒绝/接听，call＝静音/声音/互切/免提/收起/挂断，`startOn` 约定开局激活态）；
  量具口 `XZ.callState()`（state/cid/video/incoming/id）。
- 量具 `tools/_smoke_call.cjs`（148 项：设置层夹界拉平／面板改一格整面回真值／四档骰子逐档钉＋结算文案／
  说话只进记录不进聊天（反向）／问候语音行与概率 0 反向／自动挂断快档／取消／来电三路＋视频钉档＋
  总闸关反向＋通话中不叠第二通反向／记录页筛选／刷新持久）＋
  F 刷新不断话（活标记/心跳、同标签刷新接回＝同一通＋计时接着走＋不重念问候、挂断结算带全程时长、
  关掉开关反向＝收口 drop 且时长按心跳补 ≈1.2 秒、孤儿标记扫掉）＋
  G 按人各一本（播种互不串/跟随反向/机制吃按人骰子/来电排期按人/面板谁的账 chips＋单独设置开关/刷新持久）＋
  H 语音↔视频互切（接通态键亮·画面动作排记录 mode 一起换·视频档说话进聊天＋记录留底·切回语音不进聊天·
  结算文案跟最终档·呼叫中/来电面反向·视频来电接起问候落成聊天语音条）。
代码：`js/view-chuanxun.js` 的 `openCall` / `startCall`（`XZ.openCall` 也挂出来了，验收脚本用得上）；
样式在 `css/muse-views.css` 的「通话」段。`_shots/probe.cjs` 会把语音、视频、小窗、唤回各走一遍，
出 `call-pick.png` / `call.png` / `call-mini.png` / `call-video.png`。

## 17. 底栏六块面板（商场 / 外卖 / 表情包 / 红包 / 拍一拍 / 字卡抽屉）

六块都挂在 `.composer` **最前面**（`#giftPanel` / `#takeoutPanel` / `#stkPanel` / `#rpPanel` / `#pokePanel` / `#cdPanel`），
共用 `.stk-panel` 骨架：一条头 ＋ 一条可滚的体。打开时把输入行与功能钮往下推、聊天区往上收；
**同时只开一块**，点语音／图片／提问前先 `hidePanels()`。
**点面板外面（聊天区／顶栏／屏幕别处）也收面板**：`root` 上冒泡的 click 兜这一下，
`.composer` 里的点击让给各自的开合钮（不然先收再开＝点一下闪一次）；
点 TA 消息旁那枚头像例外——那一下是「开拍一拍」，别收掉它。
（抽屉那枚「功能」钮打开前也先 `hidePanels()`。）

> ⚠ 别把面板挪回功能钮之后。以前它在那儿，等于长在底栏外面——下半截直接被屏幕裁掉。

> **2026-11-24 改名「商场」＋扩柜台**：底栏第二枚的 `data-tip`／`aria-label`／`title` 全改「商场」，
> 面板里「挑东西的地方」也跟着改——抬头「商场 · TA」、搜索「搜商场」、详情返回「‹ 回商场」、空态「这样的东西」。
> ⚠ **只改挑选场所的名字**：送出之后的 `kind:'gift'` 礼物卡、礼物柜、册子、回礼、蜡印「赠/收」一个没改——
> 商场是挑东西的地方，礼物是递到手上的那张便笺，两件事，别顺手全局替换。
> 抽屉 `I.gift` 图标、DOM id `#giftPanel`、`data-act="gift"` 全留着（改名只改可见文案，不动钩子）。
> **扩柜台 12→17 类、313→403 件**（2026-11-24 上午）；**同日再补一轮 403→505 件**——17 类每类补 6 件，目录顺序不动，吃食四类仍收在最后；
> 原七类相对顺序不动，新类插在生活段里（日常/穿戴/香气/洗护/睡眠/照顾/书房/数码/花草/出门/运动/手作/陪伴/吃饭/喝的/茶点/水果）。
> ⚠ **用户明令「不要宠物，不要任何母婴」**——这两类不收，商品名/留言里也不许夹带（量具里有哨兵）。
> 边界：书房不收数码、照顾不卖洗护、香气只管气味不搬睡眠的助眠件。
> **2026-11-24 晚二改：常用位 4→9、七组同名去重（用户「新柜台默认可见」＋「重名不行」）**——
> 折叠态出厂从「日常/睡眠/照顾/书房」四枚扩到**九枚**：日常 ＋ 五个新柜台 ＋ 睡眠/照顾/书房，
> 顺序**新柜台必须紧跟日常后面**（`['日常','穿戴','香气','洗护','数码','手作','睡眠','照顾','书房']`）。
> ⚠ 这一条是截图为证踩出来的：光把九枚塞进 DOM 不够，390 宽的 chips 区一屏只容 4~5 枚，
> 新柜台排老四枚后头照样在屏外。量具现在量的是**首屏（不滚）能看见几个新柜台**，不是 DOM 里有没有。
> `GIFT_RECENT_MAX` 同步 4→9（不然点一次类就被截回四枚）；老档「恰好是旧出厂四枚、顺序一字不差」
> 在 `XZ.load` 里一次性升九枚，用户点过排过序的一个不碰。
> **七组同名去重**：护手霜/润唇膏/软毛牙刷/洗发水（留洗护）、香薰蜡烛（留香气）、小夜灯（留数码）、
> 真丝睡衣（留穿戴）、手账本（留书房）——日常/睡眠里那七件旧的重名件删掉，**505→498 件**，
> 静态量具补了「名字无重复」哨兵（反向对照造一组重名必须红）。
> ⚠ 点「更多」仍要把**第一枚新类滚进视野**（`giftCatsRevealNew()`）——展开态 17 类一屏放不下。
> 量具：`_check_gift_core.cjs`（静态 17 项＋反向对照：抹柜台/塞宠物/造重名/常用位退回四枚必须红）、
> `_smoke_gift_cats.cjs`（36 项：改名三处＋反向对照、首屏新柜台可见＋反向对照、17 类、展开滚动、搜索与详情）、
> `_smoke_shop_custom.cjs`（24 项：自定义件添加/编辑/删/图/导入导出/持久化＋反收口对照）。
>
> **2026-11-24 晚：商场加「我的商品」（用户可自己添货）**：清单 chips 下多一行「＋ 加一件我的商品」，
> 点进去是同一块 `#giftPanel` 换页（我的商品 → 表单 → 详情，⚠ 仍不叠第二层弹层）。
> 用户自添的单独一本账 `data.myShopGoods`，**全局一本不按联系人**；出厂 `XZ.GIFTS` 硬隔离、不改不删。
> 挑东西一律走 `XZ.allGifts()`（自添的排前面、带「我的」小标），别再直读 `XZ.GIFTS`。
> 表单：名字/emoji/价格（填元，落账转分）/分类/本来想说的话/可选图片；图片压到 480 进 IDB，
> 主档只留 `idb:shopimg-…` 钥匙。我的商品页可改删、导出/导入 JSON（含图、同名跳过）。
> ⚠ **API 命名坑（踩过一整轮）**：`XZ.shopGoods(gid)` 早被 `js/box.js` 占作**谷子店货池的兼容别名**，
> 新账只能叫 `XZ.myShopGoods*` / `data.myShopGoods`，别覆盖旧别名（cabinet.js 与量具都按它找店池）。
> 删自添的件只撤这一本账，已送出的礼物卡存的是当时快照，不受影响。

### 商场（`#giftPanel`，2026-11-24 从「礼物」改名；原 2026-11-18 参考心意集市，目录与口径按本站重设）

底栏第二行第二枚（2026-11-18 用户重排后插进抽字卡与发红包之间）。

- **主线只有一条，分两屏（2026-11-19 三改定「点商品 → 面板原地换页进详情」）**：
  清单屏＝挑一件（底栏 `#giftPanel`：抬头/余额/chips/商品格）；点某一件 →
  `openGiftDetail(g)` 把**同一块面板内容换页成详情**＝写一句＋送出去
  （抬头「‹ 回商场」返回＋商品名＋收起；大 emoji/名字/价格/本来那句/
  「写给 TA 的话」输入框＋`.gf-foot` 底部「送给 TA」行）。
  ⚠ **不开第二层弹层**——前两版都被退回：`full:true` 整页壳「莫名其妙变成全屏」，
  `XZ.sheet` 半屏抽屉摞在清单上「很突兀」（聊天/清单/抽屉三层叠罗汉）。
  也就是：这页**既不给 full，也不开 sheet**，就画在 `#giftPanel` 里（`.gd-view` 滑入）。
  别把留言框和送按钮退回清单面板——用户 2026-11-19 明确要「点了商品之后出现独立页面然后赠送」。
  `data-act="gf-send"` 钩子留在详情底部 `.gf-foot`（量具认它）；`sendGift(g, bd)` 的
  留言从详情 `#gfWish` 读，老签名 `sendGift()` 兜底用选中件默认句。
  **2026-11-30 起「全屏查看」是独立路由页 `#/shop`**：聊天面板清单／详情／我的商品／添加表单／礼物柜抬头点
  `data-act="gf-page"`，把当前 UI 态存进 `XZ._giftPageState` 后 `XZ.go('shop')`；独立页有专用顶栏、收件人与余额，
  不再是盖在聊天上的临时面板。商品逻辑抽到 **`js/gift-panel.js` 的 `XZ.GiftPanel.create(panel, opts)`**，聊天面板与
  `js/view-shop.js` 共用一份；`opts.page` 只换页面外壳，`opts.full` 是聊天面板的跳页口。进入独立页会恢复当前页、
  搜索词、选中件、批量选择与未保存表单草稿；赠送后 `XZ.back('home')` 回聊天。CSS 在 muse-views.css **v196**。
  **2026-11-30 v199 独立页 UI**：`opts.page` 走两列大商品卡（图案／名字／一句原话／价格／分类），搜索与分类吸顶，
  带去抖骨架、清空钮、独立空态；详情改成商品大图＋纸面说明＋留言区，底部固定收件人／余额／赠送按钮。
  聊天面板仍走原来的三列紧凑卡片，别把 `.shop-*` 样式套到 `#giftPanel` 的聊天形态上。赠送回执走 `XZ.toast`。
  ⚠ 旧的 `gf-fullscreen`／`gf-open` 覆盖层已删除，别再把同一块面板 fixed 到整屏。
  商品库＝core 出厂一份（**代码即库** `XZ.GIFTS` / `XZ.GIFT_CATS`，**566 件**（2026-11-29 每类续补 4 件，旧件顺序与价格未动）；17 类：日常 63 / 穿戴 28 / 香气 28 / 洗护 28 / 睡眠 27 / 照顾 28 / 书房 27 / 数码 28 / 花草 26 / 出门 43 / 运动 26 / 手作 28 / 陪伴 42 / 吃饭 36 / 喝的 36 / 茶点 36 / 水果 36；**名字全局唯一**，同名件每组只留一件）＋用户自己添的（`XZ.myShopGoods`，见上一段）。
  ⚠ 挑东西只读 `XZ.allGifts()`；心愿单/TA 按概率买礼物那套不做，本站只有「我挑一件送 TA」。
  **清单屏有搜索框 `#gfQ`（2026-11-19 用户「无法搜索礼物」）**：输入即**跨全部 17 类**找
  （名字／出厂那句／类名／emoji 任一词命中），结果格底下一枚淡类名小标；
  有词时不受当前分类限制，点分类 chip＝清词回到「按类挑」。
  ⚠ 搜索只重画 `.gift-grid`（`paintGiftGrid()`），**别整块重排 `#giftPanel`**——
  重排会换掉 input 节点、每敲一个字就丢焦点，正是「搜不动」的真凶。
- **目录走「生活感 ＋ 讲究」**（2026-11-18 用户两轮定的：要生活感，**但不要土味、要高级**——
  辣条/薯片/炸鸡那批零食铺货就是被这句话退回去的）。认真过日子的人才会买的东西：
  早饭、烤红薯、龙井、黑巧、羊绒围巾、香薰蜡烛、留一盏灯、读一段书给你听；
  不照搬 mochi 的玫瑰/戒指/星空那套礼品行货。价格是几块钱到百来块的量级，
  0 元＝不要钱的心意（温水、叫你起床这类），卡上写「心意」。
  **留言 wish 是「说给对方听的原话」，自然、有来由（「路过看到栗子出锅了，买了袋」），
  像平时发消息那样说整句人话——别写成短标语，也别油腻，全部本站原创——
  别把 mochi 那套句子搬回来。**
  想加**出厂**商品改 `core.js` 那份表，不造后台；想加**自己**的东西走面板「我的商品」，不进出厂表。
- **分类没有「全部」**（2026-11-18 用户定的，别加回去）：17 类，顺序
  **日常/穿戴/香气/洗护/睡眠/照顾/书房/数码/花草/出门/运动/手作/陪伴/吃饭/喝的/茶点/水果**——原七类相对顺序不动，
  前五类插在生活段里（2026-11-22 用户「种类分类太少」），后五类 2026-11-24 商场扩柜台再插进来。
  ⚠ **生活类打头、吃食挪后**（2026-11-19 用户「礼物怎么只有吃的，我要生活上日常的」）：
  原先四类吃食排前面、默认还落「吃饭」，一开满眼全是食物；现在打开默认落第一类「日常」。
  chips 自带一枚小图标（`XZ.GIFT_CAT_ICON`）；礼物不是仓库，进了就是来挑的。
  换类只筛格子，选中件不在新类里就清掉，别留看不见的选中。
  「日常」类里有一支**器物支线**（乳胶枕/真丝眼罩/保温杯/相册/收纳盒这类过日子用得上的东西，
  `g_pillow` 起那段），别再往这类塞吃食。新增五类各守各的边界：
  **睡眠**是睡前那一小时的东西（香包、枕套、白噪音）＋两件 0 元心意；
  **照顾**是身体不舒服时的照料，不写补品功效、不卖保健品；
  **书房**只管读写这件事（笔墨纸书，不收数码）；
  **花草**是阳台窗台那点活的；**运动**是动一动的小件，不卖健身卡。
  2026-11-24 五柜台再守各的边界：**穿戴**只身上穿的（不收包鞋大件）、**香气**只管气味
  （不搬睡眠的助眠件）、**洗护**是日常打理（照顾才是身体不舒服的照料）、
  **数码**是手里的小电器（书房不收数码）、**手作**是两个人一起动手做完才算的东西。
  ⚠ **宠物与母婴一律不收**（用户明令，量具带哨兵）。
  这批 wish 仍是「说给对方听的原话」，整句、有来由，别写成标语。
- **⚠ 全站只叫「余额」，不再有两套叫法**（2026-11-18 晚用户定的，**「心意币」作废**）：
  红包面板、礼物、外卖、存款页、申请 sheet、红包卡、回执全说**「余额」**；
  `openRpEdit()` 不再带 unit 参数，`paintRpBalance()` 两块面板刷同一句。
  单位**元**（金额格式化只走 `XZ.rpFen(fen)` →「100 元」/「5.2 元」），显示形如「余额 100 元」；
  账本体没变，还是 `settings.rpWallet`（单位分，红包与礼物共用一本）。
  别人发来的红包领取后**进余额**（system 回执「红包到账，余额 +100 元」）。
- **面板结构（清单屏）**：抬头（商场 · 名字 ＋ 收起）→ 搜索框（placeholder「搜点什么」＋下一行
  例子「比如 围巾、热汤、香包」）→ 分类 chips（**分类没有「全部」**）→ 商品格上方一行：
  左「礼物柜 N」（`data-act="gf-stock"`）、右「批量」（`data-act="gf-batch"`）＋「＋ 加一件我的商品」
  （`.gf-gridhd`）→ 商品格子（3 列 `.gift-grid`，emoji 站 C 位）。
  ⚠ **2026-11-29 v187**：搜索提示原来把例子塞在 placeholder 里占满一行，缩成「搜点什么」＋
  `.gf-qhint` 另起一行；「＋ 加一件我的商品」原来是夹在分类与商品格之间的整行虚线胶囊，
  读成「第六排商品」，收成商品格上方右侧一枚轻字按钮。`data-act="gf-mine"` 钩子一字未动。
  ⚠ **2026-11-29 v185（用户圈图「页面圈起来都没什么用，删掉」）**：搜索框下面原先那两行——
  价位行 `.gf-tools`（全部价位／余额内／默认排序 select）＋余额行「余额 … · 点这里申请」——
  **整行删掉**；`data-gfprice`／`data-gfsort`／`data-act="gf-edit"` 分叉、`gf.price`／`gf.sort`、
  `GF_VIEW_KEY='xuzika-gift-view'` 本机偏好、`giftSortOptions()`、CSS **v111** 一并退场，
  `paintRpBalance()` 不再刷 `#giftPanel`（红包／外卖两处照旧）。**申请余额仍从红包／外卖面板进**，
  账还是 `XZ.rpWallet(cid)` 那一本，没另开账。详情页余额不够时先出 `.wm-warn`
  （借外卖那副提示，仍可透支照送，不拦 `sendGift`）。
  **分类条折叠（2026-11-22 用户定的，别改回全摊开；2026-11-24 晚常用位 4→9）**：
  折叠态露 `XZ.giftRecentCats()` 的前九枚（`XZ.GIFT_RECENT_MAX=9`，出厂＝
  **日常/穿戴/香气/洗护/数码/手作/睡眠/照顾/书房**——新柜台紧跟日常，别排到老四枚后头：
  chips 一屏只容 4~5 枚，排后面＝首屏一个新柜台都看不见，2026-11-24 截图实锤）
  ＋ 一枚 `.gf-more`「更多 8」（`position:sticky;right:0` 吸附在横滚区右端，永远看得见——
  所以常用位多几枚不会把折叠入口顶走，旧版「别配五枚」那条口径已作废）；
  首屏可见 日常/穿戴/香气/洗护，数码/手作横滚一下可达（量具钉「首屏 ≥3 个新柜台」＋反向对照）。
  点它看全 17 类（常用仍排前面，其余按目录序跟随），同一枚变「收起」。
  ⚠ **2026-11-29 v187（用户报「点击【更多】也不能查看全部分组」）**：原来点「更多」只把文案换成
  「收起」，chips 仍是横滚单行、430 宽一屏只露四枚——按钮状态变了、能看的还是那几枚，跟没点一样。
  v185 曾把展开态改成 chips 换行五排：看全了，但把商品格顶出屏外（用户接着报）。
  **现行＝目录换页**：常驻行仍是最近 9 类＋sticky「更多 N」（常用位 9 不动）；
  点「更多」给面板挂 `.gf-dir-open`、渲染一张四列目录 `.gf-catdir`（17 类一次铺开），
  CSS 把 `.gf-gridhd`／`.gift-grid` 在同一块面板里换下——不叠层、不把商品格往下顶。
  从目录里点一类或点「收起」即回商品格；**`giftCatsRevealNew()` 那套滚第一枚新柜台的补丁、
  `.is-expanded` 换行一并退场**，别再挂回来。CSS 在 muse-views.css 末尾 **v187**。
  从目录里点了一类 → `XZ.giftCatUse(cat)` 把它提到队首并落盘、`gf.expanded=false` 回商品格，
  下次打开就落在这类上。**常用账是全局一本**（不按 cid），存在 `data.giftRecentCats`，
  ⚠ **已登记 load 白名单**（跟 stkFav 同一课，漏登记＝刷新即丢）；脏值/重复/下线类由
  `XZ.giftRecentCats()` 现场洗，已是队首就不写盘。
  ⚠ chips 的**常驻行**是横滚单行（`.gift-cats` overflow-x，滚动条隐藏、轨道保留；`giftCatsIntoView()`
  把选中的滚进视野）；目录页另是一张四列 `.gf-catdir`（v187）。搜词时仍跨全部 17 类找；
  点分类 chip 会整块重绘面板（常用顺序变了），但此时搜索词必已清空，不会丢焦点。
  量具 `tools/_check_gift_core.cjs`（静态 13 项＋反向对照：件数/id/顺序/图标/每类有货/宠物母婴禁令）、
  `tools/_smoke_gift_cats.cjs`（真浏览器 39 项：改名＋反向对照、两行已删＋搜索提示＋轻钮归位、
  常驻行折叠、目录换页 17 枚四列＋商品格让位＋反向对照、选后回商品格、刷新持久化、横滚、搜索与详情；
  `SHOT=1` 出 `_shots/_gift_cats_{list,more,recent}.png`）。出图前要先清开屏层 `XZ.splash.hide()`
  与 `.hello-x`，否则浮层只挡截图不挡 DOM 读，DOM 全绿而图是空的。
  **点商品＝面板原地换页进详情**：`openGiftDetail(g)` 重画 `#giftPanel`（不是开 sheet）——
  抬头借 `.stk-hd`（`gf-back` 返回 / `.stk-t` 商品名 / `gf-close` 收起），详情体
  `.gd-view > .gd-hero`（大 emoji＋名字＋价格）＋「本来想跟你说」出厂句 + 可改的 `#gfWish`，
  底部 `.gf-foot` 一行 `.pbtn.wide[data-act="gf-send"]`「送给 TA」。样式在 muse-views.css 的 `.gd-*`/`.gf-foot` 段。
- **批量购入与赠送（2026-11-30 v193，用户「需要可以批量购入和赠送」）**：
  两条路都要——① 清单点「批量」，点格子／步进器挑多件（同款 1~99），托盘 `.gf-batchbar` 两枚钮
  「买入」（进柜）／「买入并送出」（直接送）；② 点「礼物柜」进柜页，挑几件后「送出所选」。
  **库存**＝`data.giftStock` `{gid:qty}` 全局一本（**已在 XZ.load 白名单**，漏登记＝刷新即丢），
  只装买进来还没送的；送出去就扣，已送历史仍在 `data.gifts`。`XZ.giftStock()/Count/Lines/Add/Take/Set`
  是唯一读写入口：脏 gid/数量现场洗、最多 200 种、每种 ≤99，媒体只留 `idb:` 钥匙。
  **一次扣款**：`buyGf()` 用 `XZ.rpWalletAdd('my',-(单价×份数),cid)` 一次扣总价（跟外卖
  `placeTakeout` 同一口径），余额不够照旧可透支，托盘只给中性 `.wm-warn`；从柜子送不再扣余额。
  ⚠ **单件路径一字未改**：不批量时点格子仍进 `openGiftDetail`、`.gift-item.sel` 仍是它的选中态；
  批量用 `.picked`＋✓ 圆点，别混。托盘是 `.rp-body` 的兄弟（同 `.gf-foot` 槽位），不占滚动区。
  **礼盒**＝新 `kind:'giftbox'`，`m.giftbox={items:[{id,lid,cat,imgRef,name,emoji,fen,wish,qty}],fen,wish,status,reps}`；
  一行一件（同款合并份数），每行各调 `XZ.giftAdd` 拿 lid 落册子，聊天只 push **一张**礼盒卡
  （`sendGiftBox()`）。`XZ.giftRespond/giftClaim/giftSayOn` 用 `XZ.giftPayload(m)` 同时认
  gift/giftbox，回话写 `m.giftbox.reps` 并同步每行 lid；`msgKey` 已加 giftbox 签名，状态变了才重画。
  卡面 `.giftbox-*` 与礼物便笺同一副纸卡语言，零新增色相；领取在 `wireGiftCard()` 里按
  `[data-gift],[data-giftbox]` 两种钩子接。CSS 在 muse-views.css 末尾 **v193**。
  量具 `tools/_smoke_gift_batch.cjs`（23 项：单件旧路径、批量份数与合计、一次扣款进柜、刷新持久化、
  从柜送出、买入并送出、礼盒领取/状态、无异常；`SHOT=1` 出 `_shots/_gift_batch_{pick,stock,box}.png`）。
- **聊天里的礼物卡＝一张递到手上的便笺**（2026-11-21 重设，用户：「现在聊天里发送礼物卡片 UI 和 mochi
  太像了，不行，要设计序字卡自己的」）。⚠ **旧版整张退场、别照旧拼回来**：那是照 mochi giftbox 的票根骨架
  （卡头「礼物｜待领取｜¥xx」＋居中大 emoji＋卡尾虚线），跟红包 `rp-card` 同一副纸，等于两件事都像 mochi。
  新版四样东西全是站里自己的语汇：
  - **贴纸** `.gift-stk`：emoji 直接贴在纸上（转 -5°），不铺底块——贴纸就是贴纸；
  - **稿纸** `.gift-wishwrap`：留言写在 26px 一道的横线上（与写信页 `.lt-paper` 同一条线），
    起点 43px＝贴纸那一栏，留言与名字左对齐；没有留言就留两行空纸（不编话）；
  - **落款** `.gift-sign`：谁给的 · `月.日`，楷体右沉（信纸落款同族）；价格退到落款行左端、
    楷体小字（0 元写「心意」）——便笺上是一笔手写的价，不是回执的 mono 数字；
  - **蜡印** `.gift-seal`：落款末尾一枚 30px 细圆印，**未收盖「赠」／收下盖「收」**
    （与信纸 `.wax` 的寄／收同一副印，`--seal-ink` 中性灰，不引色相）。
    ⚠ 2026-11-19 撤掉的那枚「礼」字印是装饰；这枚是**状态记号**，别混为一谈。
  状态另在右上角一行小字 `.gift-state`（`待她收／她已收／待你收／已收`，9.5px、字距 .14em）——
  印管「赠/收」、字管「谁还没接」，一行一件。
  TA 领后补的话 `.gift-reps` 接着这张纸往下写（同一条 25px 线，行首小字「名字：」），
  **不加分隔线、不加色块**。整张卡 `width:min(80%,286px)`、圆角 4、`--paper`＋1px `--line-2`＋`--shadow-1`。
  判据图：`_shots/_gift_note_{pend,recv,in,claimed,night,edge}.png`（`_scratch/xz_gift_note_shot.cjs`
  走礼物真路径送出、驱动 `giftRespond`、点 TA 的卡领取、再切夜与 360 窄屏）。
  另外两版比稿（**没采用**，留作判据）：`_scratch/design/gift_variants.html`→`gift_day/night.png`
  （A 便笺／B 字卡内框／C 吊牌打孔），`gift_a.html`→`gift_a_{day,night}.png` 是便笺细看。
  C 的「打孔＋绳」22px 下读成一处脏点、B 的内框像证书——这两条别再回去。
  **有「待领取」了**（2026-11-19 照 mochi 手感，用户拍的板）——**别改回「送出即成立」**：
  状态两档 `pending → received`，老档 `m.gift` 没有 `status` 的**一律按已领渲染**（零迁移）。
  礼物**没有退回档、没有 24h 过期**——礼物不退人，别照搬 `rpSweep`。
  `msgKey` 的签名里有 `m.gift`（状态与留言改了自动重画，与 `m.rp` 同一条规矩）。
- **领取与留言（机制在 core，两处入口共用）**：
  - 我送出（礼物 `sendGift` ／联系人主页「送一件」同款）：`m.gift.lid`＝册子里那条的
    `giftAdd` 返回 id；送出后 `setTimeout` 3~8s 调 `XZ.giftRespond(cid, mid)`——
    **必领**；领后两枚独立概率：**60% 在卡上回一句**（`XZ.giftSayOn`：六成
    `XZ.GIFT_THX` 预设＋四成 `XZ.pick('main')`，rpFeedback 同口径；同时经
    `giftReply` 落册子同一条 `replies`）＋ **60% 回一件**（`XZ.GIFT_BACK` 池，
    落册子 `in` ＋ 推一张 TA 发的 `pending` 礼物卡——**不再是文字气泡**）。
  - TA 回我的那件：卡带「待你领取」，**我点卡领取**（`wireGiftCard` → `XZ.giftClaim`）；
    领后 **50% 在 1.2~2s 补一句**（同一话术池，落卡也落册子）。
    我的待领卡点击只提醒「等待 TA 领取」，不做动作。
  - **礼物卡没有自己的长按手势**：长按消息菜单（复制/引用/撤回）照常出——
    `msgRowOf` 只排除 `[data-rp]`+pending（红包有退回手势），**礼物卡不排除**，
    与红包例外口径不同，别给礼物卡加长按动作。
- 消息 `kind:'gift'`，账在 `m.gift = { id, lid, name, emoji, fen, wish, ts, status, reps }`；
  扣送的人的余额，**余额不足也照送（可透支为负）**——与发红包同一条口径。
- **⚠ 礼物柜联动**（2026-11-19 起与领取同一条账）：联系人主页那本 `data.gifts`
  （`XZ.giftAdd/giftsOf`，见 §4）与聊天卡**同一本账的两个面**——卡经 `m.gift.lid` 挂册子那条，
  TA 在卡上回的话走 `XZ.giftReply` 落同一件，联系人主页详情里的「对话」随之长出来。
  ⚠ **卡片渲染只认带 `m.gift` 数据的消息**：老档/手记那批 `kind:'gift'` 只有正文，
  走普通气泡，别画成空卡。聊天抽屉的预览：带数据的显示「礼物 · 名字」。

### 外卖（`#takeoutPanel`，2026-11-22）

底栏第二行第三枚（礼物之后、红包之前）。跟礼物**不是一回事**：礼物是挑一件送出去、送出即成立；
外卖有「等它到」这一整段，而且能给自己点。两者共用同一本余额（`settings.rpWalletByCid`），
面板也共用 `.stk-panel` 骨架，所以底栏六枚仍是一家人，不是工具箱。

- **面板两屏，同一层换页**（礼物详情同一条手法）：点单屏＝「点给 TA / 自己吃」seg ＋ 余额行 ＋
  六家店横滚 chips ＋ 菜单行（emoji/菜名/小注/价/步进器）＋ 底部常驻购物车条（共 N 件 · 合计 ／ 清空 ／ 下单）；
  下单 → 结算屏＝条目、合计、**送到（同一副两档 seg，就地能换）**、备注、余额说明 ＋「确认下单」。
  ⚠ **结算页的「送到」必须可选择（2026-11-22 用户报「不能选择给我自己点外卖啊」）**：原先它只是一行
  死文字（「TA那边 / 你这边」），点到结算页才发现选错了只能「‹ 再挑挑」退回去改——点单屏顶部那枚 seg
  不是每个人都会先看见。现在两屏各有一模一样的两档（`data-wmto` 同一套绑定，`wm.to` 与
  `localStorage['xuzika-waimai-to']` 同一份），群聊仍固定「你这边」（群不是能收外卖的人）。
  ⚠ 购物车**按店各一辆**（`carts[shopId]`）：切店不丢、也不拼成跨店单；整行可点＝加一份，
  步进钮 26px，纵向热区用 `::after` 补到 44（`.cb/.send` 同一口径）。
  ⚠ 「给谁点」记本机 `localStorage['xuzika-waimai-to']`，上次的店记 `['xuzika-waimai-shop']`，
  都不进 data。群聊里没有「给 TA 点」这一档，只有「自己吃」＋一句说明（群不是能收外卖的人）。
- **菜单**在 `core.js` 的 `XZ.TAKEOUT_SHOPS`（代码即库，十家 × 五样，价格存分，无真实品牌/满减）：
  巷口面馆 / 阿婆粥铺 / 老周小炒 / 夜班小馆 / 青禾轻食 / 甜水铺 / 巷尾蒸笼 / 老陈麻辣烫 / 海边饭堂 / 午后烘焙。
- **订单**：`data.takeout = { [cid]: [order] }`，order＝`{id, shopId, shop, items, fen, note, to, placedAt,
  stepAt, status, replied}`，每人封顶 200；**在 load 白名单里**（漏登记＝刷新即丢）。
  读写走 `XZ.takeoutOf / takeoutAdd / takeoutStatusAt / takeoutSettle / takeoutSettleAll`。
- **时间与状态**：`stepAt` 三个绝对时刻（接单 +5~9s、路上 +8~14s、送到 +10~20s，合计约 23~43s），
  状态 `placed → accepted → onway → arrived` 由 `Date.now()` 现算，不存倒计时，刷新/切页/挂后台都能接着算。
  聊天页每 5 秒 settle 一次；app.js boot 与 30 秒钟也跑 `takeoutSettleAll()`（隐藏时照跑）。
- **卡片**＝一张小票（`kind:'takeout'`，`m.takeout` 快照，`msgKey` 含它）：抬头「外卖＋状态」、店名、
  约几点送到、三节点进度轨（接单—路上—送到）、条目行、合计、备注（楷体）、落款＋**方印「送/到」**。
  ⚠ 圆蜡印是礼物的、方章是这张单的，别混；全灰阶，不上冰蓝。卡不可点（没有领取这回事），
  长按菜单照常（复制/引用/撤回/删除），`m.text` 存「店名 · 菜1、菜2」供复制/导出/搜索。
- **TA 的回执**：送达那一刻发一条**普通聊天气泡**（不是写在卡上）——给 TA 点的必回一句，
  给自己点的 50% 回一句；文案走专用池 `XZ.TAKEOUT_SAY`（事件回执，不抽主字卡），`replied` 防重复。
  ⚠ **2026-11-28 用户报「突然弹了外卖通知，聊天里没有相关消息」——通知必发、聊天那句却有条件**：
  `XZ.takeoutSettle` 的通知那段（`XZ.notifyFor`）原先独立于回执那几个条件，于是三路都出过「孤儿通知」：
  ① 自己吃那一档只掷一半，没中就一句都不落；② 小票卡被删（`m` 为 null）不回话，通知照发；
  ③ 回执是一句普通 `ta` 文字，会落进「TA 撤回又补发」的候选（`view-chuanxun` 的 `taMaybeRecall`，
  出厂 25%），撤掉后聊天里只剩「TA 撤回了一条消息」，通知已经发出去收不回来（用户截图里正好有这一行）。
  现在钉成一条：**通知发出去，聊天里就必须有一句对得上的**——
  · 回执消息带 `takeoutSay: <订单 id>` 记号，`taMaybeRecall` 见到它就 `break`（当这批没有可撤的话，
    不再往前翻）——回执是事件回执，不是「说不出口的话」；
  · 没抽到那句、或小票卡已删时，落一行 `from:'system'` 的系统小字（带 `takeoutArrived: <订单 id>`），
    正文与通知 body 同一句（「外卖到了：店名 · 菜名」／「TA 请你吃的外卖到了：…」），点通知进来一眼认得出。
  `replied` 仍防重复；老单（缺 `stepAt`）照旧既不回话也不弹通知。
  量具 `_smoke_takeout_auto` 32 项（没中/删卡两路都钉系统小字、回执带记号）、`_smoke_takeout` 121 项；
  探针 `_scratch/xz_takeout_arrive_dom.cjs` 真渲染那行系统小字（截图 `_shots/_wm_arrive_sys.png`）。
- 闸门：精简入口下 `[data-act="takeout"]` 与 `.wm-panel` 一起收起（CSS v98）；夜间免打扰不拦。
- **二改（2026-11-24，用户口径「点单更好用／补功能／补更多外卖」）**：菜单从六家店扩到**十家 × 五样**
  （新增巷尾蒸笼／老陈麻辣烫／海边饭堂／午后烘焙），老店 id／菜 id／价格**一个没改**，老档订单照认；
  每店加 `cat`（正餐／汤粥／小吃／轻食／甜点）与一道 `tag:'招牌'`，`XZ.TAKEOUT_CATS` 是分类唯一来源。
  - 点单页多三件：**分类细字行**（`.wm-cats[data-wmcat]`，选中的店不在新类里就自动切过去）、
    **常点排**（`XZ.takeoutFav(cid,n)` 从 `data.takeout` 现算，按单数→最近，不另开账）、
    **购物车明细**（合计行 `[data-act="wm-cart"]` 真点摊开；按店成组，组内加减／清空／「去这家」；
    跨店步进器靠 `data-wmcartshop` 认车，别只认当前店）。
    ⚠ `.wm-crow>span` 会连步进器一起锁 18px（它也是 span），加减钮被挤成两条线——
    只给表情那枚加 `.wm-emoji` 类再锁宽；量具量实际 button 宽 ≥24 且在明细框内，带锁窄反向对照。
  - 结算页加**备注快捷语**（`WM_NOTE_PICKS`，点一下写上、再点摘掉，逗号分隔）与**余额不足提示**
    （`XZ.rpWallet().my < fen` 出 `.wm-warn`，仍可透支下单——口径没变，只是先说一声）。
  - **订单记录**：抬头「订单」钮进同一层第二页（`.wm-hist`，`data-wmorder`／`data-wmreorder`），
    读 `XZ.takeoutOf(cid)` 现算、最多 30 条；「再来一单」只把那单的菜放回**那家店**的车（同店覆盖），
    备注与送到一起带回，群聊固定自己吃，重下另起一张单，老卡不动。`XZ.TAKEOUT_SAY` 两池各扩到 8 句。
  - ⚠ **面板高度没动**：仍吃用户拖出来的 `--cx-panel-h`；「更好点」靠省动作，不靠遮住聊天。
- **TA 请你吃外卖**（2026-11-24）：上面那一路是「我点」，这一路是联系人自己点一顿送到你这边。
  机制与出厂值见 §4，落账与送达沿用本节那套（`data.takeout` 同一本、`XZ.takeoutSettle` 同一口钟）；
  账本另开 `data.takeoutAuto`（排期与日额度，load 白名单），权限中心多一枚 `takeoutAuto`。
  ⚠ 小票卡仍是同一副纸卡，只在卡头多一枚 `.wm-by`「TA 请你」题签（`from:'ta'`、`by:'ta'`），
  **条目／合计／时刻／方印一个不动**；CSS 在 v105 只覆盖，功能钩子不动。
- 量具 `tools/_smoke_takeout.cjs`（**121 项**：原六枚/改名/开合互斥/步进器/按店车/结算页换送到/扣款/
  状态推进/回执只来一次/自己点/刷新/群聊/精简，＋分类筛选与反向回全部/招牌/车明细真点与掐热区反向/
  步进器几何与锁窄反向/备注快捷语/余额提示与恢复反向/订单记录空态反向/再来一单/常点跳转/
  v104 形制 9 项（衬线抬头/分段白底墨字/墨底 chips 与加号/发丝分隔/纸卡圆角/状态胶囊/一屏两道菜）
  与 5 项反向对照（抬头回无衬线/加号回描边/小票回方角/卡头回无线/行高撑大掉出屏）/无异常）。
  ⚠ 隐藏的车明细仍在 DOM 里：量「当前店菜量」必须限定 `.wm-menu .wm-step b`，别用全局 `.wm-step b`。
  量具里礼物提示语按并行线 11-24 的改名改成「商场」，别再写回「礼物」。
  截图 `_shots/takeout/v2_{panel_list,panel_cat,panel_cart,panel_check,panel_hist,panel_night,panel_360}.png`
  由 `_scratch/xz_takeout_v2_shot.cjs` 重出；新版式判据图
  `_shots/takeout/v3_{panel_list,panel_cat,panel_cart,panel_check,panel_hist,panel_night,panel_360,ticket_day,ticket_night}.png`
  由 `_scratch/xz_takeout_v3_shot.cjs` 出（9 张，含日夜小票卡）。
  TA 请客那一支另有 `tools/_smoke_takeout_auto.cjs`（**32 项全带反向对照**：出厂与设置行／
  首拍只排期／概率 0／总闸关／夜间／过期／一天封顶与放宽反向／路上单互斥／群不排期／
  命中扣 TA 余额与 TA 侧小票卡／送达专属回执只一次／删卡也留系统小字／自己吃没中也留系统小字／回执带禁撤回记号／刷新持久）；
  判据图 `_shots/takeout/v4_{ta_settings,ta_ticket_day,ta_ticket_night}.png`
  由 `_scratch/xz_takeout_auto_shot.cjs` 出。
  CSS 在 muse-views.css 末尾 **v98**（原版）＋ **v99**（二改）＋ **v104/v104a**（对齐新版式与收紧）
  ＋ **v105**（TA 请你题签）＋ **v124**（搜菜／常点复购／订单详情）；
  ⚠ v104 只覆盖不删旧：所有 `data-*`、class 钩子、44px 热区与 `--cx-panel-h` 一律不动。
    新形制＝衬线抬头／店名／分区小标题＋发丝线＋纸卡圆角 13px＋分段白底墨字＋
    墨底店 chips 与实心加号＋菜单发丝分隔；小票卡的条目／合计／时刻／方印语汇保留。
    v104a 是目检返工：不收紧的话 48vh 面板从看得见两道菜掉到一道。
  前缀 `.wm-`，`.tk-` 已被周边谷子卡占用，别撞。
- **2026-11-26 四修**：① `takeoutAutoTick` 的当天额度**只在 `takeoutAutoOrder` 真返回订单时才 `day.n++`**
  （没菜可点时它返回 `null`，旧写法白扣一顿）；② `takeoutStatusAt` 对缺 `stepAt` 的老档按
  `placedAt + 7/21/36s` 兜底——否则永远停在 `placed`，「路上单互斥」把这一位永久挡死；
  兜底推进的老单**不补回执、不弹通知**；③ 送达另走 `XZ.notifyFor('chuanxun', …)` 推一条
  （`XZ.push` 本身不发通知，挂后台原来完全没动静）；④ 回执改 `takeoutSay(pool)`，
  跟 `XZ.pick` 同一套 recent 不连重，8 句留最近 6 句。
  ⚠ 面板状态 `wm.carts/note/cat` 也落本机（`xuzika-waimai-cart/-note/-cat`），切页重挂不丢，
  每样封顶 99；只有 `cartOpen/page` 仍每次重开归位。定点量具 `tools/_probe_shop_takeout_opt.cjs`（19 项）。

### 红包（`#rpPanel`，2026-11-21 重排成「一张待写的礼帖」）

机制与数据口径见 §4「红包」那一段（余额账本 / 状态四档 / TA 处置 / 自动红包）。
面板与卡片的几条形制：

- **2026-11-21 用户：「现在聊天里发送红包的 UI 和 mochi 太像了，不行，要设计序字卡自己的 ui」——
  正面整块重排，旧的 mochi 半框五段表单退场**。现在正面只有一条书写顺序：
  抬头（给「谁」的红包 · 日期 ＋ 我发/TA发）→ **金额**（一个大输入框，直接写在纸上；
  下面当场写**中文大写** `rpUpper(fen)`：伍拾贰元整 / 壹拾叁元壹角肆分；空＝「写个数，或者抽一个」、
  0＝「心意红包」）→ 一排常用数（`.rp-picks` 六枚小字：5.20 / 13.14 / 52 / 520 / 1314 / 5200，
  选中一道下划细线）＋「抽一个」挂在「金额」小标那行的发丝线右端 →
  **留言**（一条书写线，仿宋；「从字卡库挑一句」读 `XZ.pool('main')`——公用＋专属两本书，
  点一行填进留言）→ 落款（余额降成一行小字，点开仍是「申请余额」）→ **寄出**
  （`.rp-send` 带 `· ¥13.14`）。**零色相**：只用 `--text` 系 / `--tint` / `--edge-*` /
  `--paper` / `--card-2`。
  - ⚠ **金额只有一处**：没有「预览 + 自定义输入」两套（`#rpCustom` 退役），发送只读 `#rpAmt`；
    超过 520 万元当场封顶（与 TA 自动红包同一个上限）。
  - ⚠ **封面搬去「设置」背面**：正面不摆上传行。2026-11-21 又从「各一张」改成**两本封面册**
    （我发 `out` / TA 发 `in`，各可传多张）：`.rp-shelf[data-cover-shelf]` 画缩略图＋`.rp-covx` 单张删＋
    `.rp-covadd` 多选上传（真 `input.multiple`）；设置背面＝两本册 ＋ TA 自动发红包的概率/每日上限。
    ⚠ 单张时那套 `[data-cover-prev]`／`.rp-cover-preview`／`换一张` 全退场，别再拼回来。
  - ⚠ 挑字卡那一阵面板放高（`#rpPanel.rp-lib-on{max-height:min(70vh,600px)}`）：不内滚，
    金额与整摞卡一起看得见；`.rp-lib` 本身 132 高、内滚。
  - ⚠ **量具钩子一个没断**：`.rp-amt[data-rpfen]`（六枚）／`.rp-amt.rand`／`#rpWish`／
    `[data-rpside]`／`.rp-balance` 全留着。`_smoke_redpacket.cjs` 现 49 项（新增大写、字卡库挑句、
    封面已搬走三条），`_smoke_rp_scroll.cjs` 17 项（贴底口径没动）。
  - CSS 在 muse-views.css 末尾 **v88**（面板）／**v89**（聊天里的卡）；截图
    `_shots/rp_{panel_day,panel_narrow,lib_day,settings_day,panel_night}.png` 与
    `_shots/rp_card_{day,night}.png`（`_scratch/xz_rp_ui_shot.cjs`，自起 8811）。
- 入口形态沿用 2026-11-20 的口径（别再改）：**底栏上方的面板**，不是居中弹窗、不是独立页；
  一块纸、一条头、一条可滚的体，`max-height:48vh`（`.stk-panel,.rp-panel...` 公用骨架）；
  `.rp-send` 挂在 `.rp-body` 外面（永远是脚）。CSS 里**没有任何 `#rpPanel` 的定位覆盖**；
  DOM 里没有 `.rp-modal` 那层壳，收起走抬头「收起」或点面板外面。
  别把 `#rpPanel` 换成 `XZ.sheet`：量具全按 `#rpPanel .stk-t` / `.rp-balance` / `[data-rpside]` /
  `.rp-amt[data-rpfen]` / `[data-act="rp-*"]` 断言，换组件量具全瞎。
  `.rp-card` 归聊天里的红包卡；**`.rp-modal` 随 11-20 收回一起退役，别再写回来**。
- 聊天里的红包卡（`.msg.rp > .rp-card`）**居中**，不站边、不带头像（它是一张卡，不是一句对话）。
  **2026-11-21 用户：「我说的还有发出来的卡片的 UI 和 mochi 太像」——旧的票根骨架
  （卡头「红包｜状态」／金额／卡尾虚线，三区两条线）整张退场，改成站里的题签短笺：**
  - **竖题签** `.rp-spine`：30px 宽、`--tint` 底、右缘一根发丝线，`writing-mode:vertical-rl`
    竖写「红包」二字（`aria-hidden`，读屏靠卡里的状态字）——这张卡的辨识；
    没有它就跟礼物便笺长得一样，别删。
  - **正文** `.rp-note`：状态一行（右上）→ 有封面时先画一扇 **3:2 的 `.rp-art` 相框画窗**
    （1px `--edge-hair` 框、`object-fit:contain`、`max-height:220px`；整张图都落在框里，
    绝不用 `cover` 裁成细条——2026-11-21 用户「图片被截断，只显示那么一点点」，
    旧 66px＋cover 已退场；图归图、字归字，绝不铺整卡）→ 金额左写
    （`.rp-amtv`，24px mono，**只有一行**）→ 留言写在 **26px 一道的稿纸横线**上
    （`.rp-wishwrap`，与礼物便笺、写信页 `.lt-paper` 同一条线）→ 落款 `.rp-ft`
    （「我 发出」楷体、`月.日`）。
    ⚠ **`.rp-wishwrap` 的 `min-height` 只能是一行 26px**（2026-11-21 用户圈图「不还是 2 行吗」）：
    原先钉 52px，短句「路上慢点」只占一行、下面空吊一道线，看着就是两行字；
    长留言靠内容自然续行、线跟着长（量具实测短句 26px／长句 52px）。别再把高度写死两行。
  - ⚠ **卡上不盖印**（2026-11-21 用户：「为什么红包里还要显示【封】，莫名其妙的设计」）：
    状态只说一次，就在右上角那行小字；再盖一枚「封／启／退」＝同一件事说两遍，
    而且那枚圆印 2026-11-19 就被问过「这是什么东西」。`rpSeal`／`.rp-seal` 已删，别加回来。
    （礼物卡那枚 赠/收 是另一页的口径，别顺手一起改。）
  - ⚠ **状态不用胶囊**：右上角一行小字（待领取＝`--text` 600；已领／退回／过期归 `--text-3`）。
  - ⚠ 金额的 **`¥` 与「元」必须分开排**（`.rp-cur` / `.rp-unit` 各降一档，数字走 `--f-mono`）：
    `XZ.rpFen` 那串「87.73 元」是回执口径，卡面用 `XZ.rpFixed(fen)` → 两位小数（5.20，不是 5.2）。
    0 元＝「心意红包」走 `.rp-noamt`（宋体一行，不与 mono 数字混档），也不排大写那一行。
  - ⚠ **卡上金额只有一行**（2026-11-21 用户：「2 行字，应该 1 行字」）：中文大写留在礼帖面板
    书写时用（`#rpUpper`），卡上不再有 `.rp-upperline`——同一笔钱别说两遍（与撤「封」印同一课）。
  - ⚠ **封面不铺卡底**（v91）：`.rp-card.has-cover` 的整卡背景＋78% 白雾已退场；封面在 `.rp-art`
    画窗里，取图钥匙存 `m.rp.coverRef`（老档 `cover:1` 回落 `rp-cover-<side>`），
    `wireRpCard` 里异步填 `<img>`，取不到图就把空窗摘掉。
- 卡上的称呼走 `XZ.taWord()`。**system 回执那几行（到账／领取／退回）也要换词**：
  它们在 `.msg` 里，`taPaint` 按正文跳过 → 渲染时走 `view-chuanxun.js` 的 `sysLine(m)`
  （先按联系人名字劈开再 `XZ.ta(seg, cid)`，免把名字里的「他／她」改掉）；
  另外 `ctx` 签名里带 `XZ.taWord()`，只改性别也会整表重画（否则 append 分支不刷 DOM）。
  量具：`tools/_smoke_redpacket.cjs` 的 4a2 段（含「改回不设置退回 TA」反向对照）。
- 封面取图与孤儿豁免：`XZ.rpCoverKeys/rpCoverAdd/rpCoverRemove/rpCoverPick/rpCoverMigrate` 在 core.js；
  字节键 `rpc-<side>-<uid>`，清单只存键名（settings.rpCovers）；`IDB_PINNED` 含 `rpc-` 与 `rp-cover-`，
  否则「查看存储」会把封面当孤儿清掉。量具 `tools/_smoke_rp_covers.cjs`（20 项，带三条反向对照）。
- 交互：点 TA 发的待领卡＝领取；长按 550ms＝退回（走 `XZ.confirm`）；点自己发的待领卡只提醒。
- ⚠ **卡片金额类名是 `rp-amtv` 不是 `rp-amt`**——后者是面板金额 chips 的类，撞上后
  白胶囊/999px 圆角会糊到卡片金额上（2026-11-18 用户报「卡上有蓝虚线」时连带抓出）。
- ⚠ **卡脚 dashed 分隔线用中性 `--paper-line`，别用 `--line-2`**——后者是蓝灰调
  （rgba(38,58,74,·)），封面蒙纱后透出来读成「蓝色虚线」（用户原话「莫名其妙」）。
- `rpAutoTry` / `rpRespond` 声明在 mount 闭包里，`reply()` 够不着——回复链上走
  `XZ.rpAutoTry(cid)`（mount 时已挂上），直接调函数名会 ReferenceError（no_flicker 抓过一次）。

### 表情包

照言字卡那副抽屉的信息架构，本站只用得上**两本书、四个类**：

| 层 | 控件 | 长什么样 |
|---|---|---|
| 书 | 公用 / 专属 / **我的**（2026-11-20 加第三本） | 右上小胶囊 `.stk-books` |
| 类 | 表情包 · 图片 · 颜文字 · emoji | 一排细下划线页签 `.stk-cats`（**不横滚**，四类一眼全见） |
| 架子 | 【喜欢】【想收到】 | 分组 chips 那一排的最左端，一道竖线与分组隔开（只有三类收得进，见下） |
| 组 | 这一格里的分组 | 组名只在 ≥2 组时出现——一个标题重复一遍是噪音 |

- 两级切换**必须不同构**：书是胶囊、类是页签。（字卡库踩过：两级做得一样大，用户分不清谁管谁。）
- 打开时 `pickStickerTab()` 挑一格「有东西可看」的：上次停的那格还有卡就留着，
  否则按 表情包→图片→颜文字→emoji 找第一类有卡的。**只在这一刻兜底**——
  用户主动点「专属」时不许再弹回公用，切过去空着就给空态（曾经就是这里「点不动」）。
- 空态写两句：为什么空（「这一本还没有颜文字」）＋ 去哪儿添，带一枚「去字卡库」，
  跳 `#/cards?scope=own&cat=颜文字`（`view-cards.js` 的 `applyHash()` 认这两个参数）——
  跳过去还停在主字卡等于让人再找一次。
- 点格子发：文本发 `kind:'sticker'`，图发 `kind:'image'`；点击行为按下面的模式钮分流。
- **模式钮进顶栏（2026-11-20 用户点名「太挡其他功能了，应该放在顶部栏」）**：
  模式钮 `.stk-mode` 住在 **`.stk-hd` 顶栏里**（书胶囊右边，短词「自动/插入/直发 · 切换」或
  「直发/填入 · 切换」），长句活在 title/aria 里。**旧的那排 `.stk-modrow`（分类行下面
  「点一张」＋胶囊）整行作废删净**，别再加回来。
- **图片三档（2026-11-19，言字卡 STICKER_IMG_MODE 同款）**：真图的两类（表情包／图片），
  点一下循环，回执走 toast，存**本机 localStorage**
  （`XZ.STK_SEND_KEY`，跟言字卡同一口径：本机偏好，不进 data、不随导出跑），
  点击时**现读**（改完立即生效）：
  · **auto（缺省）＝旧行为**：输入栏有字（或已攒着附件）就插进附件条随文字一起发，
    空着就直接发出——出厂与老行为逐字相同；
  · **insert＝总是插入**：点格子先放进**附件条**（面板不关、可连点攒多张），点「发送」
    跟文字**同一条气泡**寄出（图文并发）；
  · **direct＝总是直发**：当场单独发，输入栏里的字原样留着。
- **文字两档（2026-11-20 新增，言字卡 STICKER_TEXT_DIRECT 同款）**：颜文字／emoji
  是文本卡、没有「附件条」一说，但同一枚顶栏模式钮按类切口径——文字类循环的是**两档**
  「直发／填入」（`XZ.STK_TEXT_KEY`，本机 localStorage，**与图片三档是两枚独立记忆**，互不串）：
  · **direct（缺省）＝旧行为**：点一下当场发出；
  · **fill＝填入**：点卡先把字填进输入栏（`fillTextToInput`，已有字时空格隔开不黏词），
    面板不关、可连点多条，点「发送」才发出。架子（喜欢/想收到）里点出来的同一套分流。
- **「我的」书（2026-11-20，言字卡 mine / mochi「我的」同款）**：第三本书＝我自己攒的
  分组册 `data.myStk`（**跟字卡库硬隔离**：`XZ.pool`／`XZ.stickerGroups`——TA 取词、抽架子
  的池——都不认它，TA 摸不到；面板浏览口径用 `XZ.stickerGroupsAll()` 三本合体）。
  一组一条 `{ id:'gm-…', cat: 四类之一, name, list:[卡] }`，真图两类只存 `idb:<key>`。
  ⚠ `myStk` 在 **load 白名单**里（漏登记＝刷新即丢）；自家导出包带 `mine` 格
  （`io.emit('xuzika')`，钥匙换回字节）、`io.read` 认它、`io.mergeMine` 归并
  （键＝cat+组名，卡去重）——言字卡/mochi 格式不带这格。导入口径：**只在「导进来」整包
  模式下带上**。API 在 core：`XZ.myStkGroups/AddGroup/Group/RenameGroup/DelGroup/AddCards/DelCards`。
  面板侧：空书空态给「去添加」；本书的「管理」钮**就地开本册管理器**（建组/改组名/
  删组〔带卡走 `XZ.confirm`〕/添卡〔文字 textarea 一行一条、真图 file input 逐张压缩落库，
  装扮池批量同款：一张一张串行、独立成败、坏图计数跳过〕/删卡〔每张一枚 ×〕），
  公用/专属的「管理」照旧跳字卡库。【喜欢】架子认书 mine（`stkFavAdd` 的 book 放行三本）。
- **附件条（`.attach-bar`，2026-11-19）**：输入胶囊上方、与引用条同一张纸；缩略图带 ×
  （单摘）、右端「全部移除」、提示行报张数（「已插入 2 张，可继续挑；点『发送』跟文字一起发」）。
  攒了附件＝发送键亮（`syncSendState`，与「有字」同一档）。发送：文字＋图**同一条气泡**
  （`kind:'image'` 带 `m.text`，第一张落 `m.media/m.inline`，两张以上另写 `m.imgs`——形制见 §4
  图文并发）。相册「+」同一分流：输入栏有字／已攒着图 → 并进附件条；空着 → 照旧直接发。
  中途拿 × 摘掉的不过【喜欢】的账——真发出那一刻才算（`send()` 里按附件带的 cat/book collect）。
  量具 `tools/_smoke_ts_attach.cjs` 的 [A] 段。
- **一行几格跟着面板宽度长**（2026-11-18 用户报「一行四个太少了，可以和言字卡一样一行多个」）：
  `.stk-grid.pic` 用 `repeat(auto-fill,minmax(52px,1fr))`——430 的壳里 6 列、全屏宽时十列出头，
  一格五六十像素。别改回固定列数：固定 4 列在全屏里一格 150px，翻两屏才看完一组。
  颜文字那一格仍是 3 列（长句 `( っ˘̩╭╮˘̩ )っ` 四列就裁），emoji 仍 8 列。

#### 【喜欢】＝概率收纳 · 【想收到】＝TA 随机抽取（2026-11-19 改制）

分组 chips 那一排的**最左边**多两个架子，中间一道 `.pk-sep` 细竖线：

```
♡ 喜欢 3   ✉ 想收到 2 │ 猫 205  这狗 356
```

两个架子**两条路子**（2026-11-19 用户把【想收到】改成抽取后就不是一套机制了，别混着写）：

- **【喜欢】＝概率收纳（机制不变）**：TA 发出、或我从面板发出表情包 / 颜文字 / emoji 的那一张，
  按 `settings.stkLikePct`（出厂 6，「TA 的行为」→「自动收进表情架子」行）有概率记进来。
  「喜欢」＝TA 亲手用过的（回赠他时照着挑）。我发出去的那张也算
  （`sendSticker / sendPic` 里紧跟一行 `collectMine`，卡上带 `data-fcat/data-fbook`——
  ⚠ 别复用 `data-book`：那枚绑的是抬头切书）。判定只在一处：`XZ.stkFavCollect(cid, med)`
  （core.js），两个方向共用；**只落【喜欢】一个架子**（旧键 `stkWantPct` 已作废，塞 100 也不认，
  回复设置里那行已撤）。
- **【想收到】＝抽一屉，两种模式（2026-11-19 用户口径，同日二改）**：点那枚 chip **只开抽屉视图**，
  抽不抽、谁抽，由屉里两枚钮说了算（`.stk-wrow`：**我自己抽一屉**／**请 TA 抽一屉**）：
  · **我自己抽（me）**：当场随机抽——屏上短拍一瞬「正在随机为你抽取…」（800ms），马上落屉；
  · **请 TA 抽（ta）**：向联系人申请——先演 **3 秒「静候」**（`.stk-wait`：三点与「正在输入」
    同一副 blink ＋「「昵称」正在随机为你抽取中…」），到点掷 **TA 答应的概率**
    （`XZ.STK_WANT_OK_PCT`，出厂 70，页内定数不进设置）：答应了 TA 给你抽一屉；
    **拒绝了只落一块回话**（`.stk-refuse`：「想了想，这次先没答应」＋「再求一次／我自己抽」
    两枚钮）＋一枚 toast——**不抽、不落账、不消费冷却**（「每抽完冷却 10 分钟」只认抽完的那一回）。
  两种抽法都走 core 的 `XZ.stkWantDraw(cid, cat, who)`（唯一入口）：从这一类**可用**的组
  （`XZ.stickerGroups`，与 TA 自己发表情同一口径；公用专属两本一起抽；内联 `data:` 与
  已在【喜欢】里的让开）随机抽 **2~10 张**（`XZ.STK_WANT_MIN/MAX`），**整屉覆盖**上一回
  （别类不动）；条目记 `by`（'me'/'ta'，屉底报得出「我抽的／TA 抽的」）。
  **表情包／颜文字／emoji 三类各自独立、各有一本 10 分钟冷却，两种模式共用**
  （`XZ.STK_WANT_COOL`；钟存绝对时刻 `data.stkFav[cid].wantDrawAt[cat]`，
  「存时刻不存 setTimeout」口径）：冷却里不摆模式钮，屉底摆
  「上次抽取：M 月 D 日 HH:MM · 我抽的/TA 抽的 · N 分 N 秒后能再抽」；到点了模式钮回来。
  **上次抽取的时间必须摆在明面上**（用户原话「页面会显示上一次抽取的时间」）。
  静候那几秒只是演给眼睛的：钟在数据落地那一刻才起算；抽到一半关面板/切类/退架子
  ＝这屉不要了，不落账、冷却也没消费。
- **三类都有、图片没有**：`XZ.STK_FAV_CATS`＝表情包/颜文字/emoji；图片那一类不摆架子
  （要的是「表情」，不是相册）。内联 `data:` 的卡不收也不抽（大图钉进 localStorage），
  面板里的卡都是 `idb:` 钥匙。
- **架子认类**：切类跟着走，永远跟眼前这几格对得上。**【喜欢】还认书**（这一类＋这一本，
  另一本里才有货时空态给「去专属看（N）」）；**【想收到】不分书**——TA 挑东西不分会哪本，
  抽的时候两本一起抽、摆的时候两本一起摆。
- **一条只留一份**：同一张（同类同内容）进过一次就不再进——`XZ.stkFavAt(cid, t, cat)` 跨架子查重，
  已在任一架子里的连另一边也不许再记；抽取时同样让开已在【喜欢】里的
  （⚠ 抽取的让池**只让喜欢**，别用 `XZ.stkFavAt`——它连【想收到】也查，第二屉永远抽不出来）。
  次数 `n` 只剩兼容老档的用处，新收的一律 1。
- **空态三种话**（点开一片空白＝跟坏了分不清）：字卡库里没有这一类 →「去字卡库」；
  这一类全在【喜欢】里 →「再添几张新的」；能抽只是还没抽 → 两枚模式钮直接摆在空态里。
- **存在哪**：`data.stkFav = { cid: { like: [...], want: [...], wantDrawAt: { 类别: 时刻 } } }`，
  条目 `{ t, cat, book, n, at, by }`——真图仍是 `idb:<key>` 钥匙，字节不进主档；
  `stkFav` 整格早在 `XZ.load` 白名单上，`wantDrawAt` 跟着一起落盘。
  读侧 `XZ.stkFav(cid)` 顺手滤脏档；写侧 `XZ.stkFavAdd`；抽取钟读侧 `XZ.stkWantDrawAt`。
- **两级互斥**：选中架子时分组 chips 全不点亮，再点同一枚架子＝退出、回到组（不再多一枚「全部」）。
- 量具 `tools/_smoke_stk_fav.cjs`（41 项）：列数、架子排位与竖线、图片类不摆架子、
  【喜欢】概率接线（想收到的旧键作废·两边都不动）、面板真看得见、
  【想收到】两模式流（chip 只开视图→请 TA 抽静候落屉→冷却里只看不抽→拒绝回话不落账
  →我自己抽当场覆盖·by:me→颜文字另一本钟三类独立→chip 计数不分书→刷新后屉与钟都在）、
  两条查重。

### 字卡抽屉（聊天页就地面板 `#cdPanel`）

**2026-11-19 一天三挪，别回中间那两版**：中午按口径「收纳进联系人主页」（第九枚入口「字卡」）；
当晚用户拍板「抽字卡就是在聊天里显示和使用的功能」「恢复出厂当然是没有任何功能是关闭的」——
**放回聊天底栏最左**，点了**就地**开 `#cdPanel` 抽屉（不跳页），再点一下收起；
联系人主页那枚「字卡」页签随之收回（快捷入口回到八枚，`_smoke_cd_draw` 有反向断言守着，
**别把页签加回来**）。**本体只有一份**：view-profile 的 `paneCards`（`XZ.cdPaneMount`
暴露挂载），聊天壳只管开合；root 一卸，静候中的屉由 isConnected 守卫掐断。
翻自己的库挑一张发出去＋四屉随机抽取都在这一块；零件全套沿用 `.cd-*`（v22 段）。
**发一张字卡的回话**：聊天壳里走聊天页自己的 reply()（`XZ.cxReply`，paneCards.send 现读）；
`XZ.cardReplyLater`（core）留作**别的挂点**的兜底——延迟照 `settings.replyMin~replyMax`、
条数封顶 1、落账走 `XZ.asSpeak`，不掷聊天页那组「回不回」的形态，保底必回一句。

- **随机抽取四屉 × 两种模式（2026-11-19 用户口径三改定稿，照表情包【想收到】同日二改——
  **别改回「抽一句落输入框」「点一下自动抽」或「四枚写全一句竖排」那三版**）**：
  抬头下面**抽控行并列一行**：行头小注「随手抽几张」（`.cd-acts-t`）＋**四枚短 chip**——
  「想收到的」（`wish`，原「随手抽一句」三改改名）＋「正在想的」（`think`）＋「没说出口的」（`unsaid`）
  ＋「秘密」（`secret`）。chip 文案取 `def.s`（短文案），老 `def.tip` 已随竖排一列退役；
  **别再在 chip 上重复「随手抽几张 TA …」**——那是用户圈图点名的版式。**各抽各的池子**：
  `wish→d-wished 册`、`think→主字卡池 XZ.pool('main')`、`unsaid→d-unsaid 册`、`secret→d-secret 册`
  （private 册只按组抽 `XZ.pool({group:'d-secret'})`——TA 回话永远抽不到它，这屉是用户亲手点开的
  展示，不违反「秘密不进通用池」；取池只走 `XZ.cdPoolOf(def)`）。
  点那枚**只开抽屉视图**，抽不抽、谁抽由屉里**两枚模式钮**说了算（`.stk-wrow`，与表情包共用零件）：
  · **我自己抽**（`cdMode='me'`）：800ms 洗一洗短拍（「正在随机为你抽取…」）当场落屉；
  · **请 TA 抽**（`cdMode='ta'`）：静候 **3 秒**（`.stk-wait`：「「昵称」正在随机为你抽取中…」）→
    掷「TA 答应的概率」（`XZ.CD_OK_PCT`，出厂 70，页内定数不进设置）：答应了 TA 给你抽一屉；
    **拒绝只落一块回话**（`.stk-refuse`：「想了想，这次先没答应」＋「再求一次／我自己抽」两枚钮）
    ＋一枚 toast——**不抽、不落账、不消费冷却**（「每抽完冷却 10 分钟」只认抽完的那一回）。
  抽取全在 core 的 `XZ.cdDraw(cid, kind, who)` 一处：**2~10 张、整屉覆盖**上一回、`by` 记谁抽的、
  **跨屉去重**——抽取时让开眼下四屉里已摆着的字（含本屉上一屉；躲不开＝池子剩不到 2 张才照整池抽，
  绝不因此空抽；用户口径「抽取页面完整的、不用一直显示重复的字」）。内容直接看得见、
  点一张就发进聊天。**四屉各有一本 10 分钟冷却**（`XZ.CD_DRAW_COOL`，互不牵连；
  `at` 存绝对时刻——「存时刻不存 setTimeout」口径）：冷却里＝只看不抽、模式钮收起，
  屉底摆「上次抽取：M 月 D 日 HH:MM · 我抽的/TA 抽的 · N 分 N 秒后能再抽」（时间与谁抽的必须摆在
  明面上）；到点模式钮回来＝「再抽一次」的两条路。静候那几秒只是演给眼睛的：钟在数据落地那一刻
  才起算；抽到一半关面板／切屉＝这屉不要了，不落账、冷却也没消费。池子空＝空态指路
  （不演静候，`字卡库里还没有能抽的主字卡`＋去字卡库）。
  **2026-11-21 用户圈图口径：抽屉只留顶部四屉**——原先的翻库视图（公用/专属书、搜索框、
  分组 chips、整本卡列表、`cd-back`「翻回自己的库」、`cd-tip`）整块撤下，别再放回来；
  打开面板先落在第一屉（`wish`），之后停在上次看的那一屉。
  账在 `data.cdDraw`（按人各一本 `{wish/think/unsaid/secret:{cards,at,by}}`，**已登记 load 白名单**——
  漏了刷新即丢，dailylife/gifts 同一课）。文案里的「TA」交给 taPaint。
  量具 `tools/_smoke_cd_draw.cjs`（全带反向对照：**入口只在聊天**——底栏就地面板点开不跳页、
  再点收起，**联系人主页页签不在**的反向断言、行头小注与四枚短 chip、
  各册池子、点开只出模式钮不自动抽、我自己抽短拍、
  请 TA 抽静候 3 秒·答应与拒绝（概率钉 0/100）、拒绝不消费冷却、跨屉去重、
  四本冷却互不牵连、静候中收起不落账、整屉覆盖、点一张发进聊天·回话走 XZ.cxReply
  （cardReplyLater 兜底）、册子空指路、刷新持久、白名单源头反向）。
- **为什么不是「抽一张」**：随机抽没有掌控感，抽到的不合心意还得原样退回重抽。
  用户想说的那句话，多半已经在库里躺着了。翻库与抽取是两回事：翻库是**我挑**，
  抽取是**TA 给我抽**（仪式感），别混成一枚钮。
- **抽屉里有什么**：书（公用／专属）＋ 搜索框 ＋ 分组 chips（带张数，横滚）＋ 卡区 ＋
  一行提示「点一张就发到聊天 · 去字卡库再添」。
- **点一张直接发**（`kind` 默认＝普通文字气泡），发完**留在字卡页签上**（不收面板，
  toast 报「已发进聊天」；回话走 `XZ.cardReplyLater`），不落输入框，省一道确认。
- **卡片是纸**（`--paper`、方角 2px、左侧一道 3px 装订线），不是玻璃格——字卡本来就长成那样。
- 口径走 `XZ.libGroups()`（core.js）：**这一位能挑的**主字卡组。
  跟 `XZ.groupUsable` 不是一个口径，别混：
  `groupUsable` 管「TA 抽不抽得到」（停用与两枚总闸都管它），
  `libGroups` 管「我能不能挑它发出去」——**停用的组卡还在库里，就还能翻出来发**；
  别的联系人的专属组不给我看。
- 空态写两句 ＋ 一枚「去字卡库」，跳 `#/cards?scope=<当前书>&cat=主字卡`。

### 拍一拍

- **入口只有一条**（2026-11-18 用户口径两改定稿）：聊天页里**点 TA 消息旁那枚头像**（`.mav`，
  `view-chuanxun.js` 列表点击分发里最先判的那支）——用户原话「聊天页面点击联系人的头像，
  单击打开拍一拍」；**只开不关**（面板开着再点＝什么都不做）。**我自己那枚（`.mav.me`）
  与顶栏那枚（`#cxAva`，进联系人主页）都不走这条路，别动它们**。
  字卡抽屉里那枚「拍 TA 一下」（`data-act="cd-poke"`）同日被用户删掉
  （「莫名其妙的按钮」），**别加回去**；面板仍兼在 `hidePanels` 的统一熄灯体系里，
  但没有对应的功能钮，不点亮谁。
- 点那只手**不再**直接发一句死的「你拍了拍X」。面板里每条**两行**：
  上行是库里的原文（`拍了拍你的头`），下行是发出去**实际的那一行**（`你拍了拍X的头`）。
  差一个人称，得让人当场看见，否则点哪个都像一样。头一条永远是「只是拍一拍」（不带动作）。
- 列表是**两列网格**（2026-11-20 用户报「一行只有一个拍一拍，页面很多空白」）：
  `.pk-list` 走 `grid-template-columns:repeat(2,minmax(0,1fr))`，每格仍两行；
  长句就地折行，只有一条时整行，空态 / 停用提示 span 两列。
  ⚠ 别改回一条占满一整行——短句一多，右侧全是空。
- 底下能现写一句：`拍` 直接发；`存入` 存进**当前选中的组**（哪本书亮着归哪本）；
  公用/专属一组都没有时走 `XZ.pokeSave(text)` 进第一组「拍一拍」，
  「我的」一组都没有时**自动建「常用」组**接住（日程字卡库空组下直接添同一条口径）。
  存不存得进去与抽不抽得到是两件事——`pokeSave` 不看总闸，只找得到组就写。
- **三本书（2026-11-21，用户口径「存入的地方应该也是和表情包一样，有用户自己的页面」）**：
  抬头页签 公用 / 专属 / **我的**——「我的」＝我自己攒的册子（`data.myPoke`，一组一条
  `{id:'gp-…', name, list:[动作]}`；`XZ.myPoke*` 一套在 core，myStk 同款少一层 cat），
  **跟字卡库硬隔离**：TA 抽话的池（`XZ.pokeGroups`/`pokePick`）永不摸它——`pokeGroupsFor()`
  只把这本并进**浏览口径**（scope:'mine'，表情包 `stickerGroupsAll` 同一条课）。
  「我的」书管理就在本书里：右上那枚「管理」（**只在 mine 这本摆**，公用/专属不摆）开
  **本册管理器**（建组/改组名/删组/textarea 一行一句添句/× 删句；零件全借表情包管理器的
  `.stk-my*`，无新 CSS 段），换书＝退出管理器（别把 A 本的管理界面摆进 B 本）；
  「我的」书空时空态指「去添加」开管理器，**不指去字卡库**（这本册子不住在库里）。
  `data.myPoke` 在 load 白名单里（漏登记＝刷新即丢，myStk 同一课）；随整份存档导出导入走，
  cardio 的 xuzika-cards 包**不带**它（那是字卡库的包，mine 格只装表情包那本）。
- 文案库＝字卡库里 `category:'拍一拍'` 的组。**卡一律写一句动作、不带主语**
  （「拍了拍你的头」），别写「我」也别写谁的名字——主语由 `XZ.pokeSay(from, action)` 现拼：
  我发＝`你`＋动作（句里「你」换成 TA 的名字）；TA 发＝名字＋动作（「你」换成「我」）。
  ⚠ 所以卡里**不要出现第二个「你」**（「…让你慢点」会被换成对名字说），也别以「你／我」起手。
- 消息里 `text` 存**动作原文**（空串＝只是拍一下），渲染时才拼名字：
  改了名，历史那几行跟着改。TA 收到照常走回复链回一句。
- 动作库是「拍一拍」类的组（`stickers.js` 的 `pokeGroups/pokePick`）。出厂**不再**给
  「小动作」组（2026-11-20 出厂即空库）；面板里第一条永远是硬编码的「只是拍一拍」，
  库空时拍一拍不消失，只是没有动作可选。`ver` 升到 4 那次的老库补种分支还在
  （SEED_GROUPS 空壳后是空操作）。

### TA 主动拍你

- 设置项在**回复设置 → 拍一拍**（`settings.pokeProb`，0~100，出厂 10，0＝从不）。
- 口径：`reply()` 里等完 delay 先掷这一下；中了就只落一条 `kind:'poke'` 的 **ta** 消息
  （动作从同一个「拍一拍」库抽，`XZ.pokePick()`），**这一轮不再回字**。
  库里一条动作都没有也照样拍（`text=''`＝「X 拍了拍你」）——拍一拍不该因为库空就消失。
- **红包（2026-11-18 照 mochi 的发红包设计）**：底栏第二行第三枚（2026-11-18 礼物屋插进来后；
  原拍一拍那格）。
  - **余额按人一本**（2026-11-19 用户三诉后定稿）：`settings.rpWalletByCid[cid] = { my, ta }`
    （单位**分**，**每位联系人一本，互不串**），读写只走 `XZ.rpWallet(cid) / rpWalletAdd(side, fen, cid)`，
    cid 省略＝当前聊天；格式只走 `XZ.rpFen(fen)`（→「1000000 元」/「5.2 元」，不写 ¥ 符号）。
    发红包扣发的人；领取/退回/过期都进同一本；**余额不足也照发（可透支为负）**。
    **出厂各 100 万元**（`XZ.RP_WALLET_INIT = 100000000` 分，用户口径「我和每个联系人初始各一百万」）：
    每位**第一次进来**当场分家、各拿 100 万起账；老档那本全局 `settings.rpWallet` 只留作兼容，
    值多少都不继承；已建过的 per-cid 账原样接着用（刷新不重置）。
    所有异步回执都带 cid（rpRespond / rpAutoTry / giftRespond / boxTaDraw / rpSweep），别让钟落在别人账上。
    量具 `tools/_smoke_wallet_gifts.cjs`（25 项）＋ `tools/_smoke_gift_search.cjs` 界面段（浏览器实测）。
  - **红包卡**：消息 `kind:'rp'`，账在 `m.rp = { fen, wish, status, ts, cover }`。
    状态四档：`pending`（待领取）→ 点开领取（钱进我的账＋一行 system 回执＋TA 按概率搭一句）／
    长按 550ms 退回（确认后钱退 TA）→ `received|returned`；`pending` 超 24h 由 `XZ.rpSweep()`
    转 `expired` 并退款（进聊天页 mount 时跑）。**状态必须进 `msgKey` 的签名**，否则卡永远停在旧状态。
  - **TA 处置我发的**（`rpRespond`，暴露成 `XZ.rpRespond` 供量具驱动）：发后 3~8 秒掷一次——
    15% 退回、75% 领走（＋`rpFeedback` 捎一句：六成预设话术、四成 `XZ.pick('main')`）、其余留着。
    回执都是一行 `from:'system'`。
  - **TA 自动发红包**（挂在回复链尾，`rpAutoTry`）：`settings.rpAuto = { pct(4%), daily(5, 0=不限) }`，
    当日计数 `settings.rpDay`（本地日期键，跨天翻篇）；钱从 TA 账上扣（可透支）；七夕当天概率×2、
    金额走 777 档（mochi QIXI_DATES 池）。面板「设置」翻背面改这两枚。
  - **面板**（`#rpPanel`）：余额行（点开「申请余额」sheet，选收款方输入金额当场入账）→
    封面（我发/TA 发各一本，可批量传，字节键 `rpc-<side>-<uid>`，发时从各自那本随机抽一把
    写进 `m.rp.coverRef`；老档 `rp-cover-out/in` 仍给老消息兜底）→ 我发/TA发 →
    特殊金额（5.20/52/520/5200/13.14/1314）→ 摇随机 → 自定义（0＝心意红包）→ 留言 → 发送。
- 文案走同一个 `XZ.pokeSay('ta', action, cid)`，第三个参数是这一本聊天的 id：
  通知里念的是**那条消息所属**那一位的名字，不是「现在站在哪一页」的那一位。
- 这是**回话时**掷的，不是独立钟：后台保活（§5）只是让等在跑的 `setTimeout` 不被冻结，不会凭空造一轮回话——不说话了就不会自己拍。
  要「静置也来拍」得另起一个前台钟，别偷偷塞进这里。

## 18. 问答（出题与作答）

底栏第二行那枚问号。**不是**「从字卡库挑一句问」——那是老口径。
现在照言字卡那套：**自己出题，TA 到点作答**，四种题型（单选 / 多选 / 排序 / 文字题）。
**排序题**（`type:'seq'`，2026-11-19 用户要的：「有时候答案不一定问的是问题，而是排序」）：
题面给几个选项、TA 的回答是一个**名次**——`a.order`＝原下标按 TA 排的先后
（`[2,0,1]`＝第 1 名是原第 3 项，`judge()` Fisher-Yates 洗出来；不足两项 `noAns`，与 multi 同口径）。
答完的卡**按名次排列**（用户选的口径）：行序跟答案变、第 1 名在最上、
左侧编号写**数字 1/2/3** 不写字母、**不出勾**（行行都亮等于没亮）、
第 1 名那枚编号挂 1px `--ice` 霜边（v16 段，v15「蓝做光」同口径）。
⚠ 别让 :452 那条「没被勾的行降字色」把名次 2..N 全降灰——v16 已收回，
排序里没有「没被选」的行。量具 `tools/_smoke_ask_seq.cjs`。

| 层 | 在哪 |
|---|---|
| 出题面板 | `XZ.Ask.open()`（`js/ask.js`）挂进聊天底栏上方的就地面板 `#askPanel`（与表情包／礼物／外卖／红包同一副 48vh 骨架，2026-11-20 晚从 `XZ.sheet` 弹层改过来） |
| 题卡卡面 | `XZ.Ask.render(m)`，在 `view-chuanxun.js` 的 `bodyOf` 里被叫 |
| 作答 | `judge()`：单选抽一项、多选抽 2~pickMax 项、排序把全部选项洗成一个名次、文字题从 `XZ.pool('main')` 抽 1~2 张 |
| 补答 | `sweep()`：进聊天页、切回前台、刷新之后各走一发 |
| 回答时间 | 面板两档：随机（区间两格 ＋ 秒/分钟）／自定义（一个数 ＋ 秒/分钟）；`arm()` 用 `delayMs()` 落 `dueAt` |
| 配图 | 题目最多 3 张、答案一行一张（`XZ.media.pickImage` → 本机钥匙）；纯图那一行自己就是一个选项 |
| 重复提问 | 一枚开关：发完留着题目/答案/配图，还是清回空框 |

### 数据长在消息上

```js
{ kind:'ask', text:'题目',
  ask:{ type:'choice'|'multi'|'seq'|'text', opts:['A','B']|null, pickMax:3|null,
        optImgs:[null,{k:'img-…',in:''}]|null,   // 与 opts 按行序对齐；纯图行 opts[i] 为空
        imgs:[{k:'img-…',in:''}],                // 题目配图（≤3）
        status:'waiting'|'answered', pickIdx:null, picksIdx:null, order:null, parts:null,
        noAns:false, dueAt:0 } }
```

`order` 是排序题专属（其余题型恒 null）：TA 的名次＝原选项下标按先后排的数组，
未答 null，老档没有这格＝未答（`|| []` 防御式取值，与 `pickIdx/picksIdx` 同款）。

**选项数只认 `optCount(a)`**（`max(opts.length, optImgs.length)`），
别再写 `a.opts.length`——纯图选项不在 opts 里，写老口径会把它漏出抽签池
（`judge()` 与 `render()` 都走同一个函数）。

**答案回填进同一张卡**，不另起一条 TA 气泡——题与答是一件事，
分成两条就散了，回翻时也看不出「这道题 TA 怎么答的」（言字卡同口径）。
`parts` 是文字题抽到的字卡原文（渲染时才拼，不留副本）。

### 四条容易踩的

1. **`dueAt` 必须落盘**。定时器只活在这一页里；切页、退后台、刷新之后
   全靠 `sweep()` 按 `dueAt` 补答。只做 `setTimeout` 的版本，一刷新题卡就永远停在「等你回答」。
2. **回答时间归这一题，不归聊天那条回复节奏**（2026-11-18 起面板可调）。
   从前写死 2~8 秒（`WAIT_LO/WAIT_HI`），用户既量不出来也调不了；
   现在 `delayMs()` 读面板档：随机＝区间里抽、自定义＝就那个数，各带秒/分钟。
   `WAIT_LO/WAIT_HI` 只剩「出厂档」一个身份——老卡没有 `dueAt` 时才用它补排。
   **别把面板档接成 `settings.replyMin/Max`**：答一道题和说一句话不是一回事。
3. **配图的字节不进 `data`**：`XZ.media.pickImage` 压到 900px 存本机 IndexedDB，
   消息里只留 `{k,in}`（`in` 只在 IndexedDB 存不下时才有）。卡面靠 `data-media` 交给
   `view-chuanxun.js` 的 `hydrateMedia` 取回来。**别把 base64 直接写进 ask**——
   `msgKey` 是 `JSON.stringify(m.ask)`，一串 base64 会让每条消息的签名都变长、无谓重画。
4. **卡上的小字一律 `--text-3`**。题卡现在是纸面（`--paper`），`--text-4` 在纸上
   虽然够 AA，但跟落款、字母挤在一起就分不出层级了；字母、状态、落款统一 `--text-3`。

### 三样面板机制（2026-11-18，照言字卡补齐）

用户原话：**「问答功能机制不全：没有设置联系人回复时间、不能上传图片、不能设置重复问答」**。

| 机制 | 形制 | 记在哪 |
|---|---|---|
| 回答时间 | 「随机 / 自定义」两档胶囊；随机＝区间两格 ＋ 秒/分钟，自定义＝一格 ＋ 秒/分钟 | `xz.ask.pref`（本机） |
| 配图 | 题目「＋ 配一张图」（≤3）、答案「＋ 给答案配图」（按行序，≤8）；缩略图带 × 可删 | 图在本机 IndexedDB，钥匙在消息里 |
| 重复提问 | 题型下面一枚开关，默认**开**（言字卡出厂档） | `xz.ask.pref` |

- **面板档位记本机 localStorage（`xz.ask.pref`），不进 data、不进导出**：它回答的是
  「我上次怎么用这个面板」，跟着导出跑去别的机器上就成了替用户决定「他上次问过什么」。
- **两档的单位分开存**（`delayUnit` / `randUnit`）：切档只换读法，不互相改数字。
- **「重复提问」只管题目/答案/配图**；题型、最多选几个、回答时间不受它牵连
  （那是「怎么用面板」，不是「这一发写了什么」，言字卡 BUGS #200 同口径）。
- **配图只活在内存里**（一串 base64 几百 KB），刷新后不自己回来——这是刻意的取舍：
  重复提问记住的是文字那一族；要带图再问，得重新选一次。
- 只配图、不写字的那一行**也是一个选项**；判答与渲染都走 `optCount(a)`。

### 出题面板＝一张出题卷（2026-11-18 第二次重做）

用户连说两次「还是没有设计完整独特的 ui」，还圈着答案框右下角那个**原生 resize 把手**
问「这是什么玩意」。根因不是配色，是面板一直在用通用表单零件（药丸分段、圆角输入框、
全局开关），摆进任何设置页都成立。现在它是一张**卷**，跟题卡同一套语言：

- 卷头：宋体「出题」＋ 右侧等宽标注（`#askMeta`＝题型 · 多久答，`paintMeta()` 维护，
  **两处都要跟着档位刷新**——卷头还印着旧时间就是这里漏了）＋ 一道虚线；
- 栏目：01 题型 / 02 题目 / 03 答案 / 04 回答时间，等宽编号 ＋ 宋体标题 ＋ 仿宋说明右对齐；
  「最多勾几个」是 03 底下的一条填空行（`.ask-fill`），**不单独开栏**（编号会跳号）；
- 题目写在一条横线上（`.ask-q-in`，仿宋）；答案是**稿纸，一行一格**
  （`.ask-rows`/`.ask-row`/`.ask-row-in`，每行 28px 一道 `border-bottom` 细横线；
  2026-11-19 前是一整块 `.ask-ta` textarea，用户要「单独删某一行」才拆的——
  行尾一枚 `.ask-row-x` 单删该行，该行有字或不止一行才露面；
  草稿口径不变：仍是 `\n` 连接的一串，发送端照旧 `parseOpts`）；
- ※ 重复提问做成卷末脚注（`.ask-note`），不占编号。

⚠ **卷子左边不许再有那道蓝色粗条**（2026-11-18 第三次改）：
  我照题卡第二版的装订线给卷子也加了一道 3px 冰蓝边，用户：「为什么非要在
  最左边设计个蓝色条，太丑了」。四边一律 1px 细线（`.ask-sheet`）；
  哨兵 [9] 量的是**左/上边宽比值 ≈ 1**——谁把装订线加回来，比值跳到 3，必红。
  题卡那边同一个结论见下面「材质」节（用户在卡上也毙过一次「左边的蓝色不要」）。

⚠ **面板里不许出现深蓝**（用户 2026-11-18：「这个页面颜色有深蓝，我不喜欢深蓝」）。
  选中态一律墨字（--text）＋ 淡冰蓝底（`--ak-tint`）。
  开关跟全站同一枚零件：**中性灰轨道 ＋ 白钮芯**（`--sw-off/--sw-on`，`css/muse.css` 的 `.sw`）——
  2026-11-18 用户圈着开关说「我不要这个蓝色」之后，卷子里那条
  `.ask-f .sw:checked{background:var(--ice)}` 的覆写**已删**，别再按页覆写开关颜色。
  全站 --accent 不动，只在这张卷子的选中态上让位。哨兵在 `_smoke_ask_extras.cjs` [9]。
⚠ **答案框 `resize:none`，高度由 `growTa()` 跟内容长**。那个把手是 `resize:vertical`
  画的桌面软件记号，用户把它当成 bug 圈了出来——别为了省事把它加回来。
⚠ 量具里量开关开态要先 `sw.style.transition='none'` 再切 checked：
  开关挂着 transition，跟着读 computed 拿到的是动画中间值（量到过 .816 的半截色）。

### 材质：誊清的卷面（2026-11-18，第五版；前四版都试过）

这一版走过五条路，别往回退：

1. **最早是气泡**：整块 `.msg-bubble.askc`，底色 / 18px 大圆 / 气泡阴影全跟着我方气泡
   （`--msg-out-bg` 淡冰蓝）走，里头选项又垫一层 `--card` 白片，看着就是「气泡里塞小气泡」。
   用户：「为什么问答的卡片没有设计 ui，样式反而和气泡一样」。
2. **第二版是纸**：`--paper` 方角 ＋ 左侧冰蓝装订线 ＋ 纸纹。
   用户：「都不好看，我想要半透明毛玻璃的。左边的蓝色不要，也不要那么深的蓝色」。
3. **第三版＝玻璃**：`--askc-bg`（日 `.68` 白 / 夜 `.70` 墨蓝）＋ `--glass-blur` 背景模糊
   ＋ `--glass-halo` 外晕 ＋ 顶上一道 `--paper-edge` 内高光。圆角回到 `--radius`（18px）——
   玻璃本来就是「浮在上面的」那层材质（见 css/muse.css「玻璃」），圆角不是气泡的专利，
   **透不透**才是分界线：气泡是实底淡蓝，卡能把背景照片看出来。
4. **第四版＝卡纸＋满纸横线**：出题面板重做成「出题卷」之后用户问
   「为什么问答卡片发送出来，不是现在设计ui的卡纸」——**卡和卷必须是一家纸**。
   `--paper` ＋ 1px 细线 ＋ 6px 方角，卷头虚线＋题目横线＋每道选项一条线＋脚注线。
   用户再点：「细线太多太碎」「太素没分量」。
5. **现在＝誊清的卷面（第五版）**：卷子上的横线是**给你写字用的**，答完誊清的卡
   不需要一桌子线——满卡 hairline **全撤**（卷头虚线／题目横线／选项行线／脚注线
   一处不留），层次全靠字级与行距撑。「分量」给三处：纸影抬到 `--shadow-2`、
   卷头一枚**状态胶囊**（`.askc-st`：等待＝`--accent-fill` 底＋`--accent` 字的小标签，
   答完转 `--card-2` 底＋`--text-3` 字归于安静）、题目抬到 16px 全卡最大。
   字母 `A/B/C` 也从 9.5px 抬到 11px（行盒 22px 对齐题行）。
   出题卷（面板）的横线**照旧**——那是写字的纸；誊清的卡没有线，两家仍是一家的纸。
   玻璃那套变量（`--askc-bg` 等）留在 themes.css，别的玻璃件还在用。

### 加一行答案（2026-11-18，出题卷 03）

用户报「无法增加答案的行数」——回车加行的机制一直是活的（真实键盘输入验证过），
是**入口看不出来**：稿纸 4 行高、「一行一个」全靠猜；而且 8 个上限是**静默截断**，
打多了只当「加不上」。三处补齐（js/ask.js）：

- 稿纸底上一枚 `＋ 加一行答案`（`.ask-addrow`，虚线跟稿纸横线同一档，纸的家具）：
  点击补一个换行、聚焦到末行；已在空尾行上不重复补；到顶（8 个）点击给话不空响。
- 03 标题右边实时报数：写开了就换成「已写 N 个 · 最多 8 个」。
- 超 8 行发送明说「多出来的那几行没带上」（草稿仍保留全文，用户自己删）。

⚠ **勾中的那一行不铺底、不占列**（第四版定稿，第五版沿用）：
第一版是 `--accent-fill` 铺满整行 ＋ 左侧实蓝边条；第二版换成 `--ice-soft` 带 8px 圆角。
两次都栽在同一处——一块**窄的、带圆角的色块**浮在两条横线中间，边界跟横线对不齐，
压在玻璃上还发灰，看着像贴歪了。现在整行**不着色**：字母转墨色、答案后面跟一道墨色勾，
没勾的行降到 `--text-3`。勾也不占右端单独一列（那一列空圈像没做肤化的单选控件），
而是紧贴答案——像在纸上顺手打的那一笔。

⚠ **不许有蓝边、不许有深蓝**：左侧装订线、勾中行左缘的实心 `--accent` 边条都撤了。
深蓝（`--accent`）在这张卡上一次都不出现——勾是 `--accent-2`（中性灰蓝）的细线，
勾中行是 `--ice-soft`（16% 的冰蓝，是「雾」不是「色」）。
这是 themes.css 那条「深蓝只给字、图标与细线，大面一律淡冰蓝底」的极简版。

⚠ **特异性踩过一次**：`.msg.msg-out .msg-bubble` 是三个 class（0,3,0），`.msg-bubble.askc` 只有两个，
底色和圆角被它压住，改完只在浏览器里看出一半（细线在、底色还是淡蓝）。
所以题卡的规则一律写 `.msg .msg-bubble.askc`，别单写 `.msg-bubble.askc`。

⚠ **已答未勾的行不用整行 `opacity`**：半透底上一乘就蒙灰（见「纯白主题两条铁律」），
只把字降到 `--text-3`、圈降到 `.28`。

⚠ **换底色就能验玻璃**：`_scratch/prep_ask3.js` 会先挂一张 `assets/bg-room.jpg` 当背景——
不挂图、只看默认浅灰底的话，玻璃和一块白板几乎没差别，那样的截图不能当验收。

### 字号与记号

- **勾只有一种**：墨色的一笔，紧跟在答案后面（`.askc-main` 收成内容宽，勾才贴得住字）。
  以前右侧单列「空心圈（单选）/ 方框（多选）」＋ 勾中行铺一条淡底——
  那一列空圈像没做肤化的单选控件，勾中行那块窄条带圆角浮在两条横线之间像贴歪的色块，
  用户 2026-11-18：「打钩的这一行还是看起来很丑」。
- **题型改挂在状态栏**：多选卡显示「多选 · 已回答」，靠
  `.msg .msg-bubble.askc[data-t="multi"] .askc-st::before{content:"多选 · "}` —— 纯 CSS，
  不落文本节点，`taPaint` 换称呼碰不到。单选卡只有「已回答」。
- 卡上**没有一处实底强调色**：勾是 `--accent-2` 的细线，勾中行是 `--ice-soft` 的雾。
  （用户 2026-11-15「白色里突然有一块深色很莫名其妙」＋ 2026-11-18「不要那么深的蓝色」）
- 字卡库里 `ask:true` 的组还在用：出题面板题目框右端那枚「从库取」从这些组取一句当题目。
  文案已改成「出题时能从这一组取一句当题目」。

### 验收

`_shots/probe.cjs` 会发三道题（单选 / 多选 / 文字），把 `dueAt` 提前走一遍补答，
断言三张卡都 `answered`、选中项 1 个、多选 ≥2 个、文字题 `parts ≥ 1`。
`errors` 必须仍是空数组。

`tools/_smoke_ask_extras.cjs`（2026-11-18，三样面板机制，23 项）：
面板零件在位、自定义 3 分钟 → `dueAt ≈ t+180s`、随机 1~1 秒 → `≈ t+1s`、
老卡（无 `dueAt`）仍走 2~8 秒、重复提问开关的两面、题目配图与纯图选项的画法、
以及「纯图那一项也在 `judge()` 的抽签池里」。
**反向对照**：复刻旧写死的 2~8 秒算式，必须落不进 3 分钟那条容差——
不然「面板档根本没接上」也会显示全绿。

## 19. 开屏（结冰）

进站先有一层壳：一枚六角冰晶在纸上结出来。冰晶**不是描摹哪张图，是按结晶规律算出来的**。

### 画面

| 件 | 是什么 | 出处 |
|---|---|---|
| 冰晶 | 六重旋转对称的针叶晶：主枝直、侧枝与主枝成 60°、二级针叶再成 60°，中心一枚六角核 | `js/boot.js` 现算 |
| 雪 | 满幅细雪：22 片小的 ＋ 5 片大而虚的（近景，有前后才像落在空气里） | 复用冬天那枚 `.flake` |
| 光 | 冰晶背后一团慢慢呼吸的冰蓝 | `--ice-soft` |
| 名 | 站名「序字卡」（衬线、字距 .28em）＋ 下面一行作者「@言序（1842523578）」 | `.boot-name` |
| 同源说明 | 作者一行下面再一行小字，**写的是作者原话**：「我是星言、mochi、言字卡的作者，为什么感觉有东西雷同熟悉，是因为我之前都做过；因之前有人认识 mochi 但不认识作者名字，说我抄自己，特此说明。」——别润色，口径照言字卡「三作同属一位作者，不属于借鉴来源」 | `.boot-note`，`--text-3`（2026-11-18 加） |
| 落款 | 「正在把纸铺开…」 | `--text-3` |

⚠ **那方「序」印撤了**（2026-11-18）：站名「序字卡」一进来，屏上就有两个「序」
（标题里一个、印里一个），落款也挤成四层字。印没了，落款由作者那一行担当。
想把它加回来可以，但**不能跟标题上下排着**——要么放进冰晶中心当核，要么跟站名并排当 lockup。

### 规矩

1. **冰晶是程序生成的**（`js/boot.js`）：主枝长 88，侧枝三对（长 24/18/12.5），
   靠内的两对再长二级针叶。改形状改那三张表，别改画法。
2. **描边从中心往外长**：每根路径带 `pathLength="100"`，CSS 里 `stroke-dasharray:100`
   → `stroke-dashoffset` 从 100 走到 0 就是「长完」。归一化之后长枝短枝共用一套时长。
3. ⚠ **渐变只能写在标记上**：`stroke="url(#boot-grad)"` 写在 `<path>` 上。
   写在 CSS 里就废了 —— CSS 的 `url(#id)` 是按**样式表**的地址找的
   （`/css/muse.css#boot-grad`），找不到＝没上色，冰晶会整枚消失。
4. **退场**：首页挂好之后 `app.js` 调 `XZ.splash.hide()`；开屏自己等够时长
   （2.4s —— 2026-11-18 由 1.45s 上调，名下那行同源说明三句读不完）再淡出。兜底两重：JS 四秒后强制撤；
   CSS 里还有一条 `boot-fallback`（2.6s 后自己淡掉）——脚本万一没跑起来也不挡着应用。
   ⚠ **淡的时候别掐冰晶的动画**：掐了描边会退回没长完的状态，冰晶就凭空消失了。
   要等淡完（0.6s）再把冰晶从 DOM 里拆掉。
5. **动效要能关**：`prefers-reduced-motion: reduce` 下不画（dashoffset 直接 0）、
   不下雪、也不拖时间（0.5s 就走）。
6. 零件不重画：雪用的就是冬天那枚 `.flake`（同一张遮罩 `snowflake-ornate.svg`，
   开屏那层在 `css/muse.css` 里也指向它，别再写回 geo3）。
7. 开屏不是页面，是**壳**：它盖住 `.app`，页面之间不共享它的 DOM id。

### 验收

`_shots/probe.cjs` / `audit.cjs` / `contrast.cjs` 都在页面起来之后才量，
开屏那时候已经退了（约 2.9s 内撤干净），所以三个脚本照旧过。
想看开屏：起服务后刷新页面，在头两秒半里看；或者在控制台敲 `XZ.splash.again()` 重放。

## 19. MiniMax 语音朗读（2026-11-20 夜，照言字卡搬）

把 TA 的文字用 MiniMax `t2a_v2` 念出来。浏览器直连官方接口（CORS 放行），
Key 用户自备存本机；**只发用户点播的那一句**去官方，不抓不缓存第三方音频。

- 内核 `js/minimax.js`（`XZ.MiniMax`），整页无 router，纯工具模块。对外：
  `cfg/set/usable`、`voiceFor/setVoice/voiceLabel(cid)`、`speakable/emotionOf/emotionLabel`、
  `speakBtnHTML(m)/wire(list)/stop`、`openPanel()`、`voiceRowHTML()/wireVoiceRow(bd)`、
  `check()/liveTest()`、`_stamp/_cacheGet/_cachePut`。
- **数据** `data.minimax = {on,key,group,host,model,speed,emotionOn,voiceByCid:{}}`，
  在 `core.js` defaults 与 load 白名单（`calls` 后那格）里，漏登记＝刷新即丢。
  音色按人 `voiceByCid[cid]`；**没绑的 TA 不显示朗读键、也不冒用别人的声音**。
- **按钮**只在 `view-chuanxun.js` `bodyOf()` 的纯文字分支末尾拼（语音条/图文并发/
  题卡都在上面 return 了）；绑定走 `hydrateMedia` 里 `XZ.MiniMax.wire(list)`，
  带 `data-wired` 防增量重绘重复绑，整表重画后按 mid 接回「正在朗读」态。
- **播放** `<audio>` + `XZ.sound.guardAudio`（尊重静音），一次只响一条；缓存
  stamp＝正文(200)+音色+语速+模型+情绪，内存 Map(120) ＋ IndexedDB `mmv:<stamp>`，
  bytes 不进 data（走 `XZ.idbSet/Get`，`data:audio/` 自动转 Blob）。
- **情绪**：本站没有情绪字卡系统，`emotionOf` 从正文词表猜（happy/sad/…），
  `emotion` 参数只 2.8 模型认，老模型不硬塞；`emotionOn` 关掉就完全不猜。
- **设置两处同一份账**：齿轮「这台设备 → MiniMax 语音」（Key/model/host/group/speed/
  情绪/检测/试听）＋「回复设置 → 界面与其他 → 朗读音色」（按人 voice_id）。
- **候选**：6 个官方 host（legacy 的只在填 GroupId 时纳入）＋ 8 枚在售模型；
  model 留空按 `speech-02-turbo → speech-2.8-turbo` 试。全挂逐条试、报错分类见 `why()`。
- 视觉 v68（`muse-views.css`）：方角小喇叭贴在气泡末尾 `vertical-align` 留位，
  灰阶打底、冰蓝只在播放中给图标一点色，不铺气泡不染字。
- **未搬**（本站无根，别硬加）：群聊/通话问候、帮写记账、imk 令牌、语音字卡库与
  `mmref:` 树内引用。`file://` 下跨域会被拦，要 http/https 部署。
- 量具 `tools/_smoke_minimax.cjs`（27 项，含白名单刷新、按人隔离、按钮闸门、
  缓存存取、面板入口，清理自己的 Chrome profile）；截图 `tools/_shot_minimax.cjs`。

## 20. 气泡命名口径（2026-11-21，向 mochi 格式看齐）

用户口径：「向 mochi 格式看齐」——类名与变量按 mochi 那套重排，**视觉结果一个字没动**
（颜色、18px 圆角、11×14 内距、影、字体全保持原值）。三家站（序字卡／言字卡／mochi）
的气泡 CSS 是各自独立演进的，**别想着跨站复制**：选择器、变量名、层级都不同。

**改名映射（唯一口径，别再用旧名）**：

| 旧 | 新 |
|---|---|
| `.msg.mine`（行容器） | `.msg.msg-out`（markup 写 `class="msg msg-out"`） |
| `.msg.ta`（行容器） | `.msg.msg-in` |
| `.bub` | `.msg-bubble` |
| `.bub-quote` | `.msg-quote` |
| `--me-bg` / `--me-text` | `--msg-out-bg` / `--msg-out-ink` |
| `--ta-bg` / `--ta-text` | `--msg-in-bg` / `--msg-in-ink` |
| `--radius-bubble` | `--chat-bubble-radius` |
| `--chat-pad` | `--chat-bubble-pad` |

- 变量值仍在 `themes.css` 昼/夜两档与 `winter.css` 季节两档里给；基础规则按 mochi 的
  `var(--chat-bubble-radius,18px)` 兜底写法，**值不变**。
- 变体后缀不动：`.msg-bubble.dots/.pic/.voice/.divine/.stk/.askc/.cr-list/.with-txt/…`。
  `--chat-f/--chat-lh/--chat-note-f/--chat-sys-f/--chat-quote-f/--veil` 是本站自己的
  字号/版式令牌，**不在映射表里，别跟着改**。
- `settings.look` 的 `me/ta/radius/veil` 与 `data.deco[cid].bub`（装扮权限的气泡方案池）
  是**数据键**，不是 CSS 名，一个不动。
- **存量用户 CSS 迁移**：`XZ.migrateBubCss(s)`（core.js，load 时与 `CustomLook.cfg()`
  各过一遍）把装扮权限方案池与自己调手写 CSS 里的旧名字一次性改写；幂等，别在页面层
  再写第二份迁移。量具 `_smoke_custom_look` 的 C3 与 `_smoke_deco_me` 的迁移断言守着。
- 特异性对齐：方向一律写复合 `.msg.msg-out .msg-bubble`（0,3,0），与旧
  `.msg.mine .bub` 同权——自己调的作用域前缀、方案池、装扮半径的覆盖链顺序都不变。
- CSS 落在既有段落里就地改名（muse-views.css 的 `.msg-bubble` 基础块与各变体、
  muse.css 的 `.lk-pv .msg-bubble` 预览），改名口径记在 base 块注释里；
  量具与 `tools/` 里的选择器**跟应用同日改口径**（32 支脚本、`_shots` 无引用）。

### 虚拟精神体 · 七改（2026-11-21）：八形态 / 只看的观察页 / 历史 / 体型

> 本节是 `#/spirit` 的现行口径；它与上面表格里那一行（「猫」「刷新就重掷不落盘」）
> 冲突时**以本节为准**。入口不变：聊天页长按顶栏头像（`TOP_PRESS_MS` 500ms）。

- **只用来查看**（用户：「这个功能我只是用来查看的，主要并不是有什么互动，我只是用来看彩蛋的」）：
  v43 页尾那七枚语境钮（4 列网格＋每格下划线，读着像表格，还要人点）与「点一枚，看它此刻的样子」
  整块退场。**每次显现从领地／互动／情绪／离合四类里随机带两条**（同一场不重类，走 `XZ.pick`
  的均匀＋recent 不连重），跟三行固定观察（显现／靠近／双向）摊进同一张卡。
  `XZ.Spirit.scene(cid,{forceSeparation})` 返回 `ctx:[{k,n,text}]`；太久没来（>6h）那一场先带一条「离 合」。
  ⚠ `.sp-cats/.sp-cat-btn/.sp-line*`（v43 段）**留着不删**：DOM 不再生成，量具拿它们做反向断言。
- **文案口径（七改，用户：「精神体的行为是要替恋人说出 ta 说不出口的话，而不是单纯可爱」
  ＋「动画和页面肯定是要设计图可爱一点……只是类比，你别跑偏了」）**：
  ① 只写动物身体做得出来的动作（闻/舔/蹭/蹲/趴/钻/挡/拖/守/收爪/贴/跟/让/抬头/低头）；
  ② 每个动作要落在「说不出口的那句话」上（想你、别走、看我、我吃醋了、对不起、我怕你不要我），
     但**页面一个字都不替它说出口**；③ 画风与动画仍走可爱那档，别把画面做沉。
  七类池（MANIFEST/LINK/TERRITORY/PLAY/EMOTION/SEPARATION/MUTUAL/ME_ACTIONS）已按这个重写。
- **六种形态**（2026-11-21 用户先看一眼说「狗，兔子，狐狸，小鹿，狼，蛇，鸟」，同日九改又划掉：
  「虚拟精神体里设计的形象太丑了。把蛇和鸟删掉」）：`XZ.Spirit.SPECIES`
  ＝猫/狗/兔/狐/鹿/狼；`data.spirit[cid].species` 与 `.me.species`（load 白名单里整棵 spirit 都在）。
  猫沿用 v3 `catG`（一字未动，耳朵不变量照旧）；狗兔狐鹿狼走 `beastSVG`（同一副圆萌骨架，
  只换耳/尾/吻/角/颊毛）。⚠ **蛇 `snakeSVG`／鸟 `birdSVG` 连函数整段删除，别加回来**；
  老档里 species 还存着 `snake`/`bird` 的靠 `spValid` 自动回落猫（cfg/cfgMe/bodySVG 三处都过它），
  不写迁移；`setCfg` 也拒收这两种值；`formSwap` 从 SPECIES 抽，抽不到。
  ⚠ **口径（2026-11-21 八改，用户：「只要类似猫和兔的这种可爱的简单图就行……不要乱加一些东西」）**：
  所有形态共用猫/兔那副圆团子骨架，**不加腿、不加脖子、不加蹄**，只给每种一两笔识别特征：
  狗＝垂耳＋深色鼻头、兔＝长耳、狐＝尖耳深耳尖＋白吻＋大尾巴、鹿＝侧耳＋小分叉角＋白点、
  狼＝竖耳深耳尖＋长吻＋额纹。
  ⚠ 蛇/鸟之所以被删，正是「这动物一眼认得出的那一笔」画不像——S 身、侧脸尖喙缩到 140px
  都变成一团看不懂的东西。画别的之前先问同一句：是不是一眼认得出的那一笔？不是就别加。
- **十改重画狗/狐/鹿/狼（2026-11-21，用户：「但是除了猫和兔，其他的图形都设计的很丑」）**：
  用户选「重画这四种」而不是删——猫/兔是标杆，**SVG 一字未动**；只重画另外四种。
  ⚠ 丑在哪（渲图 `_shots/sp_species.png` 十改前肉眼点的）：狗垂耳垂到下巴＋深色大吻＝猴子；
  狐白吻盖半张脸＝白胡子、尾巴竖成问号；鹿耳纯横长＝米老鼠、角是细天线；狼额头一道白纹＝臭鼬。
  ⚠ 十改口径＝**耳从头顶长、脸干净、一两笔认得出**：吻部统一收小到兔那档（mw≤17、鼻头缩小一档）；
  狗＝外露粉芯垂耳（垂到脸颊就收）、鹿＝斜向上叶耳＋短粗分叉角。大白吻/臭鼬纹整段删，不再加回。
  ⚠ **十一改（2026-11-21，用户：「还是画的很丑，狐耳朵都飞了」）**：十改那对狐/狼**外撇大尖耳＋
  12×22px 大黑耳尖**＝飞出去的黑翅膀，当场否掉。改成照猫耳那副语言：**耳尖降低往里收、
  耳根深扎头圆、深色尖缩到 8×12px 一小笔**；狐＝窄高收耳＋**大白尾尖**（靠尾巴认狐狸），
  狼＝宽矮收耳＋深尾尖。⚠ 铁律：兽耳的深块只能**贴在耳尖当一小笔**，一旦外撇＋放大就变翅膀；
  改耳形先渲 `_scratch/xz_spirit_species.cjs` 肉眼看，别只凭 path 特征串。
  判据图 `_shots/sp_species.png`（六格）、同框 `_shots/sp_pairs.png`（狗+狐／兔+狼，缩到小尺寸仍认得出）。
  量具 `_smoke_spirit.cjs` 有六处新特征＋反向旧缺陷（白吻/额纹/米老鼠耳/问号尾/大吻部/飞出去的大黑耳）两组判据。
  统一出口 `bodySVG(cfg,mood,gid)` 按 `cfg.species` 分发；`catSVG/bodyG/pairSVG` 都从这里走。
  ⚠ 改轮廓先跑 `_scratch/xz_spirit_species.cjs`（六形态渲图，`_shots/sp_species.png` 是判据）。
  默认名字跟形态走：`XZ.Spirit.name`＝「TA 的狐」、`nameMe`＝「我的兔」；用户自定义名字保留。
- **开场换形事件**：每次进页面 `FORM_SWAP_PCT`（22%）触发一次「联系人把两只一起换了个样子」——
  `XZ.Spirit.formSwap(cid)` 各抽一个**跟现在不同**的形态，两只都写回 `data.spirit`（刷新仍是新样子），
  并用 `XZ.toast` 报一句「TA 把两只的样子都换了：狐 ／ 兔」。体型档 `sizeMode` 不参与这次换形
  （那是用户自己设的）。量具直接调 `formSwap` 验落账；概率本身不在量具里钉。
- **体型四档**（用户：「自行选择要不要有体型差距」「也可能联系人大一点，也可能用户大一点」）：
  `XZ.Spirit.SIZES`＝一样大 / TA 大 / 我 大 / 随机；`data.spirit[cid].sizeMode`。
  「随机」＝**每次显现掷一次**（`sizeNow`，mount 与「再显现一次」都掷，'rand' → ta/me 各半）。
  落位：大的那只占**左上位**（耳尖贴顶），小的在右下；一样大时两只**同一条地平线（240）同一档 0.66**
  ——不再拿远近假装差一截。`pairSVG` 每只 `<g data-sp="…">` 带形态名，量具按它认谁是谁。
- **历史记录**（用户：「右上角要有历史记录」）：顶栏 `.tb-acts [data-act="hist"]` → `XZ.sheet(…,{full:true})`，
  每条一枚可点开的卡（收起：时间＋两猫形态/神态＋第一句；最新一条默认摊开）。
  账在 `data.spirit[cid].hist`（最多 40 条，`histOf/histAdd/histClear`），**setCfg 必须把 hist 挂回来**
  （它是从 defaults 重建的，不挂就丢；`me` 同一条规矩）。条目存 `{t,st,sm,sz,mt,mm,sig,lines}`，
  存的是**那一刻的话**。清空走站内 `XZ.confirm`。
- **双向那行必须按当下重拼**：`scene` 存 `mutualTpl`（模板），页面用 `XZ.Spirit.mutualOf(cid, tpl)` 现拼；
  设定里换了形态/名字后 `commit` 会 `paintStage()` ＋ `paintRead()`。⚠ 旧版把名字烘进 `scene.mutual`，
  换形态后还念「TA 的猫」——判据截图 `_shots/sp_v2_mix.png`（狐＋兔，双向行写「TA 的狐…我的兔」）。
- **CSS**：muse-views.css 末尾 **v84**（观察卡去行间线、小节标题落回无衬线灰、正文用 `--f-fang`
  ——这台机器的 `--f-serif` 实落 Heavy，长句伤眼；「再显现一次」收成居中细胶囊；历史页卡）。
  设定面板的「形 态」六枚（蛇/鸟 2026-11-21 已撤）与「体 型」四枚复用 `.sp-pats/.sp-pat` 格子，不另起一套控件。
- **毛色/瞳色任意取值**（2026-11-21，用户：「毛色和瞳色要可以自由设置，而不只是你设定的颜色」）：
  预设色卡只是快捷键，旁边一行「任意颜色」＝原生色盘 ＋ 十六进制框（`[data-role=coatHex/eyeHex]`），
  接受 `#RGB` / `#RRGGBB`、`#` 可省、三位自动展开；两只各调各的，改完立刻重画 SVG。
  色值仍走 `hex()` 白名单（只认六位），旧档/脏值回落默认色；`paintSel` 同步色盘与色值框，
  输入途中不重写框里正在打的字（只有落成合法六位才上色，blur 再归一）。
- **量具**：`tools/_smoke_spirit.cjs` 现 79 项（含八形态渲图、默认名跟形态、形态/体型落账、
  「我大」占左上、随机档两边都掷到、换形两只都变、历史带形态、setCfg 不冲掉 hist、刷新持久、
  任意色值（#1a2b3c 落账并上 SVG、#f0a 展开、两只各调各的））。
  截图 `_scratch/xz_spirit_v2.cjs` → `_shots/sp_v2_{page,mix,set_top,set_sizes,hist}.png`。

### 虚拟精神体 · 日定场／窝／观察册／有因随机（2026-11-29）

> 用户口径：「保持随机机制，但要有趣、可以探索联系人想法」＋「同一件事看一整天，变化才有意义」。
> 拍板顺序 2 → 3 → 4 → 1；四条都在 `js/spirit.js` + `js/view-spirit.js`，CSS 末尾 **v169**。
- **病根**：`scene()` 只吃 `Math.random`，不读任何真实数据；每次 mount 重掷，所以「看十次」是十次抽奖，
  「精神体是 TA 想法的显现」在代码里没有落点。四条都围绕一件事：让随机**有因**、让观察**有对象**。
- **日定场**（`dayStateOf`，导出 `XZ.Spirit.dayState`）：用 `date+cid` 的 fnv/mulberry32 种子算出当天的底
  ——神态、实体化（`mood.solid` 偏置后克隆）、两枚信号、带哪两类语境——落 `data.spirit[cid].day`，
  同一天回来看是同一只，跨天才换。**句子仍走 `XZ.pick` 现抽**，所以「再显现一次」换的是动作不是动物。
  ⚠ 只给页面走 `scene(cid,{daily:true})`；**不带这个参数时 `scene()` 口径一字未变**（量具里 80 次随机那几条照旧）。
  ⚠ `ts` 只在量具里传（按那一刻现算、不读写当天缓存）；不传就当天缓存。
- **有因随机**（`stateOf` / `biasOf`，导出 `state`/`bias`）：只读真实账本——距最后一句几小时、最后一句谁说的、
  TA 那几句看过没有、今天几句、相伴/连续天数、最近纪念日、夜里、近七天有没有信/礼物/通话。
  **只偏置权重，不写死结果**：冷落 → 离合/情绪加权、实体化下落；刚有往来越 → 联动/互动加权、凝实；
  TA 说了没回 → 领地/情绪加权。⚠ 不做「你没回它就难过」的愧疚机制，页面一个字不解释；
  ⚠ 没说过话的新号（`days===0`）不按冷落算；⚠ 旧纪念日（`kind==='past'`）不算「临近」，否则永远成立。
- **它的窝**（`nestOf`）：**不另存一份**，从 `data.letters` / `data.gifts[cid]` / `data.calls` /
  `XZ.annivOf` 按 cid 现读现排，取最近 8 件；信/礼物/通话/纪念日各有单字标（信/礼/话/日）。
  点一件只把「哪一天 · 是什么 · 多久前」写到脚注，不弹面板、不写心理。空窝只写「还空着」，不伪造。
  ⚠ 纪念日按「第 N 天 / 还有 N 天」报，不按「几个月前」；排序时把未来日期夹到今天，免得跳最前。
- **观察册**（`seenOf`/`seenMark`）：只记**偶遇的四类语境 + 三种形态**——显现/靠近/双向每场都在，
  记进来进度立刻满；`data.spirit[cid].seen` 只加不减，清空历史不动它。
- **历史变化**（`histTrend`）：只报事实——「实体化比上次显现更实/更淡」（跟**上一个不同日子**的那条比，
  同日刷不算；老档没有 `sd` 就不报）＋「最常出现哪一类」（每天只算最新一场，老档按类别名反查）。
- **数据**：`data.spirit[cid]` 新增 `day` / `seen`；`setCfg` 从 defaults 重建，**必须把 day/seen 跟 me/hist 一起挂回来**，
  否则改颜色就把当天的底与观察册冲掉。
- **量具**：`tools/_smoke_spirit.cjs` 119 项全过（老口径一条没改）；新增 `_scratch/xz_spirit_probe.cjs` 25 项
  （日定场稳定、句子仍现抽、冷落/刚聊过/空号三档权重、窝三件与点击脚注、观察册计数与空位、跨天实体化对照、刷新持久、
  昼 `bm rgb(236,238,237)` / 纸 `rgb(255,255,255)`、夜底 `rgb(27,27,27)` / 纸 `rgb(45,45,45)`）。
  截图 `_shots/_sp_daily_{top,bottom,night}.png`。⚠ 探针里落账与取数要放同一句 eval：后台主动开口随时会往聊天里推一句，
  分两次取会把 73 小时冷落读成「刚聊过」；⚠ 「刚聊过」那档夜里会被夜间 −0.08 抵掉 +0.08，
  断言要比「比冷落那场更实」，别钉绝对值 >0。
- ⚠ **2026-11-29 v170（用户「这个页面 ui 太白了不好看」）——病根是底和纸被压成同一档近白，不是白不够**：
  v99 为治「显脏」把光/雾/影全撤、全局底又抬到 `#f8f9f8`（与白纸差 2%），整页成一张白纸。
  改法只动这一页：底走**已有的** `--bg-2`（昼 `#eceeed`／夜 `#1b1b1b`），`.sp-stage` 恢复 `--shadow-1`＋`--edge-line`，
  观察记录/窝/观察册并进 **一张** `.sp-papers` 白纸卡（v169「观察区不套卡」作废），抬头前加一枚 12×2 墨划。
  ⚠ **别动全局 `--bg`**：那档被用户连否两轮（「太灰了」「太暗沉」），病在结构不在色值；
  ⚠ 也**别把雪花/光点加回来**（v99 判过「显脏」）；⚠ 壁纸档 `html[data-bg="user"]` 不覆盖。
  DOM 只多一层 `.sp-papers` 包壳，`#spRead/#spNest/#spDex` 量具钩子一个没动；119 + 25 项全过。
- ⚠ **2026-11-30 v171（用户「这个页面的 ui 还是没有设计感」）——v170 只修了层次，版式还是通用卡片壳，
  这一刀改版式语言，不加色、不加图**：
  ① 抬头 `sp-head-l` + `sp-stamp` 大日期戳（30px mono 浅墨；`<time>` 节点保留给量具）；
  ② 双猫下方一根台面发丝线；`.sp-pair` 从「A／B」改双栏标本签（中间竖发丝、文字左对齐，`.sp-pair-mark` 隐藏但没删）；
  ③ `.sp-mine-row` 两列＝5×5 小墨方＋标签＋句，跟观察记录同一副行语言；
  ④ `sceneRows()` 给行加 `cls:'fix'|'ctx'`，`paintRead()` 在两行偶遇前插 `.sp-rd-sep`「这一场偶遇」短发丝小题
     ——⚠ 分隔条**不是** `.sp-rd`，量具按 `.sp-read .sp-rd` 数仍是 5。
  v171a 收紧：430 宽舒服但 360×800 第二则被顶出屏（实抓 bottom=879），压掉的是纵向留白（猫框 236→194、
  图宽 212、签名/动作/信号各收几像素），不减字号落差与分节线；复测 bottom=768。
  ⚠ 别再靠「撑高猫框」做设计感：那只会把首屏内容挤出去。119 + 25 项仍全过。
- 版本 0.3.201／`?v=`＝112822（0.3.184／0.3.195 是这一节逐次落地的号，并行会话连抬至此）。

## 21. 聊天美化 v2（2026-11-21，照 mochi 全量补齐）

用户口径：「聊天美化一点也不自由，不像 mochi 那么多功能」——照 mochi 整套补齐：双方底色/字色
任意取色、五条滑杆、气泡透明度、时间戳七档、头像形状、顶栏/输入栏透明度、发送键/正在输入/占位文字、
聊天壁纸图库、方案保存/预览/导出导入、**全部可按联系人覆盖**。默认外观一个像素没动。

**数据**（都在 settings 桶里，跟着整包导出；load 白名单已是整格 settings，不必另登记）：
- `settings.look.cust = { meBg, meInk, taBg, taInk }` 自选色（null＝用色板）
- `settings.look.ext = { fs, pad, radius, opacity, textAdj, tstyle, tink, tdx, tdy, avShape,
  sendBg, sendInk, sendHide, typingInk, phInk, phHide, chrome: { head, input } }`
- `settings.look.bg = { gallery:[idb键], active, fit, posX, posY, size }` 聊天壁纸图库
- `settings.look.schemes = [{ id, name, time, data }]` 方案库（全局）
- `settings.look.lookScope = 'all'|'one'`；`settings.lookByCid[cid] = { cust, ext, bg, me, ta, … }`
  稀疏覆盖（只写改过的组，读时合并）
- 读写只走 `XZ.lookOf(cid)` / `XZ.lookSet(cid, scope, group, patch)` / `XZ.beautySnapshot` /
  `XZ.beautyApply` / `XZ.beautyClean` / `XZ.beautySchemes`（core.js）；**别在页面里直接翻 settings.look**。
  `lookSet` 支持点号键（`chrome.head`）往嵌套组里写。

**落点**（app.js `XZ.applyLook(cid)`）：颜色/尺寸/透明度/时间/头像/发送/占位/栏位透明度全部写成
CSS 变量与 html 属性（`data-tstyle` / `data-avshape` / `data-send-hide` / `data-ph-hide` /
`data-cx-fit`），样式在 muse-views.css 末尾 **v75**；面板零件（滑杆/取色/图库/方案卡）在 muse.css 末尾。
- 底色透明度走 `color-mix(… var(--bub-op))`，不拆 rgba——主题默认那几档本来就是 rgba 字符串。
- 字号 `calc(var(--chat-f) + var(--chat-text-adj,0px))`；滑杆写 `--chat-f`。
- **对比度兜底**：字与底都认得出颜色且对比 <2.2 时，自动把字色压到黑/白（`XZ.lookGuard` 报动过哪侧）。
- 壁纸：`core.applyChatPic` 优先用图库 `bg.gallery[bg.active]`（走 `XZ.media.url`），
  没有才回落旧的「聊天的图」；铺满/位置/缩放在 v75 里按 `data-cx-fit` 分档，**cover 档不支持缩放**。
- 点「我的/TA 的气泡」色板＝预设接管，这对自选色清空（同主色「预设接管、自选色让位」口径）。

**面板**：六枚页签 气泡 / 页 / 背景 / 方案 / 自己调 / 这一位（原「整站」并入「页」；
`lookTab='site'` 归一化到 `page`）；顶部一枚「改全部 / 只改这一位」范围开关（`lookScope`）。
「自己调」与「这一位」原样保留，`lookTab` 仍记状态，一次只露一块。

**方案**：保存当前（≤20 字）→ 预览（浮动条可还原/使用）→ 应用 → 改名 → 删除（先确认）；
导出 JSON（`__kind__:'xz-chat-beauty'`，下载/复制）→ 导入（文本/文件，清洗只收 LOOK_GROUPS，
导入前自动备份，备份保留 5 份）。方案存全局、应用写当前范围。

**量具**：`tools/_smoke_beauty_tabs.cjs`（25 项，六页签/范围开关/引用样式/跳转）＋
`tools/_smoke_beauty_ext.cjs`（50 项：取色/对比度/五滑杆/时间七档/头像/栏位/发送/占位/
按人覆盖/方案全套/图库点选删除/刷新持久/默认档反向对照）。截图留档走浏览器。

## 周边页收口（2026-11-26，CSS 末尾 v119 段，用户：「功能页面 ui 还是很杂乱」）

实渲诊断（脚本 `_scratch/xz_box_now_shot.cjs`，前后图同名覆盖；层色探针 `_scratch/xz_box_layer_probe.cjs`）：
病根不是元素少，是**四层白＋四行控件＋三套选中态**。`.bx-zone`（96% 白纸＋影＋装订线）套 `.pcard`（70% 白卡＋影）
再套 `.bx-good`（96% 白＋影），店铺上方还叠搜／排／状态丸／分类丸／计数重置四行，选中态分别是顶栏白丸、
分类黑丸、筛选描边丸。按 v57/v80 的老课收：**灰管结构、只留一层面、线少、控件同形**。

改动（CSS 末尾 **v119** ＋ `view-box.js` 店铺模板一处）：
- **只脱三条渠道的壳**：`.bpage .bx-pane[data-p=store|online|custom]>.bx-zone` 透明／无影／无内距，
  `::before` 那根 3px 装订线一并收。⚠ **账本三册（ta/me/junk）的 `.bx-zone` 不能一起脱**——
  它们没有 `.pcard`，脱了整块空态就直接贴在灰底上（本轮先踩过，已按 `data-p` 收窄）。
- 货卡去影、本期限定那格改 `--card-2`＋发丝边；面只剩 `.pcard` 一层。
- 店铺筛选 **四行→两行＋一行细字**：`.shop-line1`＝搜＋排，`.shop-line2`＝状态丸＋分类丸
  （分类横滚、右缘 `mask-image` 渐隐提示还有货），`data-shop-count`／`data-shop-reset` 降成右对齐细字链接。
  ⚠ v101 在 `max-width:380px` 下给 `.shop-filterline` 写了三栏 grid＋按钮 `width:100%`，
  v119 窄屏那两条必须显式收回，否则状态丸会被撑成整行。
- 所有丸子同一形制（描边＋透明底，选中＝`--paper`＋墨字＋600），**分类那枚黑底退场**。
- 线上目录 `.cart-stepper` 收成一枚细环（24px 裸钮、去内钮底），`.bx-cat-row` 行距 9→7。
- ⚠ 只收视觉：所有 `data-*`、`.bx-goods` 两列与 `.bx-good-stage ≥120px` 的量具钩子一个没动。

回归：`tools/_smoke_shop.cjs` **58 PASS**／`tools/_smoke_box.cjs` **72 PASS**；
430 与 360 两档无横向溢出，夜间走同一套变量无需另写色值。

**追问「为什么图上都没有设计周边图片」——真因不是没画，是 SVG 的 ID 撞车**（`js/box.js` `goodsArtHTML`）：
每幅默认商品图自带一整套 `<defs>`（渐变／滤镜／clipPath），同款在货架／购物车／订单／聊天卡里同时出现多份，
`url(#stand-glass)` 这类引用**永远认文档里第一份**，而第一份常在被 `hidden` 的面板里，渐变解析不到，
商品本体整块不画，只剩一枚实心阴影。改法＝`goodsArtHTML` 每次铺默认 SVG 时给这一份的
`id=` 与 `url(#…)` 加同一个自增命名空间（`gaN-`），各自认各自的 defs。
⚠ 别去把 `.bx-pane[hidden]` 改成可见来「让 defs 生效」——那会让七块面板同时铺在页面上；
也别只给线上目录换 `<img>`——聊天卡／展柜／订单都走同一个 `goodsArtHTML`，在出口修一处全站吃到。
探针 `_scratch/xz_online_zoom.cjs`（4x 裁图）前后对照，回归两支 smoke 仍 58/72 全绿。

发版 0.3.90／资源 112265，dist 与 `android-app/www` 已同步。

**再收两笔（2026-11-26 v120，用户挑了「1 2」）**：
① 线上目录十件全空时「− 0 +」重复十次最像表格——`view-box.js` `paintOnline` 给 q＝0 的步进器挂
`.is-zero`，CSS v120 把减号与计数收起，只留一枚 30px 加号丸子；点一下 `paintOnline()` 重画后
类摘掉、完整步进器回来。⚠ `data-cart-minus` 节点留着只是 `display:none`，量具钩子没动；
状态往返实测（空→2→1）见 `_scratch/xz_stepper_check.cjs`。
② 货架图区 `aspect-ratio:1.08` 一张卡约 260px、一屏只看得见两张——压到 1.3，字区内距/加号/
卡距一并收紧，一屏能扫到两张半。⚠ **两列与 `.bx-good-stage ≥120px` 的断言不碰**（宽度仍是两列那档）。
CSS 在 muse-views.css 末尾 **v120**。回归 `_smoke_shop` 58／`_smoke_box` 72 全绿，360 窄屏无溢出。
发版 0.3.92／资源 112269（中间 0.3.91／112268 是并行改动占的号），dist 与 www 已同步。

**页头一行化＋空态给路（2026-11-26 v121，用户挑了「3 4」）**：
① 店／网店／定制三块页头原本是同一个模子：标题＋件数余额（另起一行）＋两行仿宋说明＋动作钮，
   重复三遍把货挤到屏幕下面。现在标题／摘要／动作同一行，说明只留一句；被挪走的信息没丢，
   仍旧写在卡尾 `.hint` 里（网店那句「预定等做货／线上限定只有这儿有」就挪下去了）。
   CSS v121 里 `.bx-pane .pcard-hd` 改 flex，并显式收回 v100 给 `.shop-store .pcard-hd` 的 grid 两行。
② 空态三册＋抽赏卖空都给一枚 `.se-go` 引导丸子（muse.css 现成的空态按钮，别另起形制）：
   `bxEmptyTaAdd`→`openAdd('ta')`、`bxEmptyAdd`→`openAdd('me')`（原来就是 `.pbtn`，换成同族）、
   `bxEmptyJunkGo`→`selectBoxTab('kuji')`、抽赏那枚 `bxKujiGo`→`openAdd('ta')` 且只在
   `!XZ.boxAvail('ta').length` 时出现。⚠ `openAdd` 因此收一个可选 pool 参，并在 sheet 回调里
   把 `#bxPoolSeg` 的 `.on` 同步过去——否则按钮写着「替 TA 上架」却落到「我的周边」架，抽不到。
   四枚 CTA 的开层／选架／切页与「上架后 CTA 自己收起」实测见 `_scratch/xz_empty_cta_check.cjs`。
CSS 在 muse-views.css 末尾 **v121**。回归 `_smoke_shop` 58／`_smoke_box` 72 全绿，430/360 无溢出，
无控制台异常。发版 0.3.94／资源 112271（中间号是并行改动占的），dist 与 www 已同步。

**删重复＋统一小图底（2026-11-26 v122，用户又挑了「1 2」）**：
① 货卡 `.bj-nm` 取 `g.n`、`.bx-good-meta` 取 `g.cat`，货池里约 20/22 件两者本来就是同一句话
   （「亚克力立牌」／「亚克力立牌」）。`paintStoreShelf` 按**去空白后相等**判重，相等就不渲染 meta 行；
   空白差异（「PET 色纸」／「PET色纸」）也算同一句。实测 22 件全部收掉、卡片再矮一截。
   ⚠ 量具只认 `.bj-nm/.bj-n/.goods-art svg`，不认 meta，删行安全；少数据实保留的那行在 v122 CSS 里
   压成单行省略号，别让它换行把卡再撑高。
② 目录小图之前铺近白底，浅色货（流沙冰箱贴／软磁书签）几乎糊掉；`.bx-catalog .goods-art.sm`
   与 `.bx-ord .goods-art.sm` 套上货架 stage 同一块 `radial-gradient(… --goods-plate …)` 浅盘底，
   同一件货在哪儿看都是同一张照片。CSS 在 muse-views.css 末尾 **v122**。
回归 `_smoke_shop` 58／`_smoke_box` 72 全绿，430/360 无溢出。发版 0.3.96／资源 112272
（中间 0.3.95 是并行改动占的），dist 与 www 已同步。

**趣味只从手感与原文来（2026-11-26 v123，用户：「不够趣味」挑了 1 2）**：
① `g.note` 在货池里每件都写了（「晚上只开这一盏，屋子一下就安静了」「比图上小一圈，反而更好看」），
   原先只进 `storeMatch` 的搜索匹配、页面一个字没露；`openShopDetail` 现在先摆一行
   `.shop-detail-voice`（仿宋 13px／--text-2，跟 `.bx-shop-note` 同族），通用那句「看清材质再决定」退场，
   功能说明「买下后会落一张小票…」留着。⚠ v100 的 `.shop-detail-copy p` 精度比单选类高，
   会把仿宋盖回无衬线——选择器必须写 `.shop-detail-copy p.shop-detail-voice`（量过：单写类只落到 sans）。
② 手感：`.bx-good:active` scale(.985)、里面加号 scale(1.14)、网购 `[data-cart-plus|minus]:active` scale(.88)；
   网购点完 `paintOnline()` 整行重建、`:active` 留不住，所以 JS 在重画后给新那枚计数挂 `.qty-pop`
   跑一次 `bx-qty-pop`（1→1.32→1，220ms）。⚠ 全灰阶、零新色相，`prefers-reduced-motion` 下全部关掉。
   实测：详情原文＝「晚上只开这一盏…」且字体落 FangSong、按下 transform＝matrix(.9897)、
   加号后 `.qty-pop`＋`animationName=bx-qty-pop`，无异常，脚本 `_scratch/xz_fun_check.cjs`。
CSS 在 muse-views.css 末尾 **v123**。回归 `_smoke_shop` 58／`_smoke_box` 72 全绿。
发版 0.3.97／资源 112274，dist 与 www 已同步。

**状态话说人话、余额写短（2026-11-26 v124，用户 1 2 3 全挑）**：
① 空盒「这一盒空了，等下一批」／额度「今天拆到这儿了，零点再来」／售罄「这一期没赶上，下一轮再来」／
   过去「这一期过了，下回上架会告诉你」；架上空着也改成「你的架还空着——TA 没得抽。先摆几枚上去。」
   ⚠ **量具钉住的字一个没动**：`拆一枚 TA 的周边`／`指定拆 A赏`／`拆最后一枚 TA 的周边`／
   `连拆 N 枚（盒里只剩 N 枚）`（`_smoke_box`），以及限定那枚的 `仅剩 N 件|已售罄`（`_smoke_shop`）——
   只动没被钉的提示句与 toast。
② 新增 `balShort()`：**只在余额摘要**（页头三处＋详情＋确认框里的「余额」）走 `payShort`，
   ≥一万写「100 万」；一万以下仍走 `XZ.rpFen` 保住分角。⚠ 别拿 `payShort` 直接换所有 `rpFen`——
   它一万以下返回整数元，会把价签 12.34 元写成 12 元＝报错账。实测页头＝「余额 100 万」。
③ `#bxDraw.is-done`＝`--tint` 轻底＋`--text-3`＋无影、去掉悬停提亮与按下形变；**按钮没禁用**，
   点了照旧 toast（空盒态量具按它取提示）。实测空盒：文案／类／底 rgb(229,229,229)／下方上架 CTA 都在，
   售罄详情先摆原文再摆「这一期没赶上…」，脚本 `_scratch/xz_tone_check.cjs`，无异常。
CSS 在 muse-views.css 末尾 **v124**。回归 `_smoke_shop` **61**／`_smoke_box` **72** 全绿。
发版 0.3.102／资源 112279（中间号是并行改动占的），dist 与 www 已同步。

**打字时收起底栏第二行（2026-11-27 v129，用户截图报：手机端点输入栏弹键盘，圈起来的第二行挡键盘）**：
第二行 `.cx-nav`（六枚功能钮）原来常驻，键盘弹起时杵在键盘正上方占 ~60px，打字区憋屈。
修法**只加一条 CSS**：`html[data-kb] .cx .cx-nav{display:none}`——信号用 `viewport.js` 现成的
`html[data-kb]`（只在有输入焦点、真弹了键盘时挂），键盘一收它自己回来（节点没拆，只是不占位），
桌面端没这个值、底栏一行不少。⚠ 别在 `revealPanel()` 里补 `inp.blur()` 想「开面板时收键盘」：
键盘弹起时那一行本就隐藏、用户点不到那枚钮，这条防御没有触发路径；且 headless 实测
`focusout` 不派发（`fo:0`），blur 完 `data-kb` 不归零反而把第二行继续藏住——已退场。
真正路径是用户先收键盘（系统返回／点空白）→ 第二行回来 → 点表情包等开面板，面板切换栏照旧。
⚠ 不加淡出过渡，键盘弹起是动画，这一行瞬间让位才不跟视口补偿的两帧重画抢合成。
CSS 在 muse-views.css 末尾 **v129**；量具 `tools/_smoke_kb_nav.cjs`（16 项：开局在／弹起收／
收起回／开面板不影响／可反复／无异常）。回归 `_smoke_kb_and_ask` 21／`_smoke_cd_draw` 42／
`_smoke_redpacket` 50／`_smoke_perm_center` 40 全绿。资源号 112701，dist 与 www 已同步。
> ⚠ 2026-11-28 起这段的前提变了：第二行**出厂就是收起的**（见下一条），`_smoke_kb_nav.cjs`
> 已改成先用钥匙 `'0'` 钉回常驻再量这套判据，另加 `[A0]` 守「出厂收起态下键盘进出都不该把它请回来」。
> 同日修掉它选错元素的旧账：`document.querySelector('.cx-nav')` 会先命中收纳态的 `#cxNavPop`（同吃 `.cx-nav` 类、
> 排在常驻行前面），那行常年隐藏＝`navDisplay` 恒 `none`，判据早已失真。选择器一律
> `.cx-nav:not(.cx-nav-pop)`。

**底栏功能行可收纳 + 出厂收起（2026-11-28 v150，用户口径：「底部导航栏的第二行要默认隐藏」）**：
第二行 `.cx-nav`（抽字卡／商场／外卖／发红包／问答）默认不再常驻，改由输入行左端「+」请出
`#cxNavPop`（六枚：发图片＋原五枚，同一组 `data-act`、同一套热区）；长按底栏 500ms 浮出
`.cx-barmenu`：收起态＝「恢复常驻显示／调整面板高度」，常驻态＝「隐藏这一行／调整面板高度」。
- **钥匙三态**（`XZ.CX_NAV_HIDE_KEY='xuzika-cx-nav-hide'`，只存本机、不进 data）：没有＝出厂收起；
  `'1'`＝收起；`'0'`＝常驻。判据是 `getItem(...) !== '0'`——⚠ 别再写回 `=== '1'`，
  那样新档/清过缓存的一律常驻，等于没改（这版就是踩这一条改的）。老档里点过「隐藏」存的 `'1'` 照旧读作收起，无需迁移。
- **「+」的文案随态走**（`applyNavMode` 里改 `title`/`aria-label`）：收起态＝「更多功能」，常驻态＝「插入图片」。
  点击行为本来就是两套（收起态请出功能行、常驻态进相册插入），文案不改就是「看着能做 A 实际做 B」。
- **点别处要能收**（用户同一轮实报「点屏幕其他空白地方关不掉」）：`root` 那条捕获 click（原来只管面板）
  现在把 `#cxNavPop` 也算一层，点聊天区/顶栏即收；`.composer` 内的点击仍放行（否则点输入框就闪）。
  弹出行开着时点面板里的功能，它**不收**——那一行正好当面板切换栏（与 v129 键盘态同一口径）。
- ⚠ DOM 里两行同名类：量常驻行必须 `.cx-nav:not(.cx-nav-pop)`，否则拿到的是常年隐藏的弹出行。
- 量具 `tools/_smoke_nav_fold.cjs` **55 项**（出厂收起／钥匙三态／两行形制／长按菜单文案随态／
  真点「+」六枚等分／点输入框不收而点聊天区收／点外卖真开面板／反向对照两条），
  截图脚本 `_scratch/xz_navhide_shot.cjs`（`_shots/navhide_1_factory|2_plus|3_panel.png` 三态判据图）。
  CSS 在 muse-views.css **v150**（`[hidden]` 要靠 `!important` 压过作者 `display:flex`）。

**通话浮标再收短（2026-11-27 v130，用户圈图「圈起来的通话小框应该再缩短一点，现在太长了不好看」）**：
长在两处：类型前缀「语音 · 」四个字，加上头像／挂断仍是 28/7 那套。
① 类型前缀**留在 DOM**（`.cm-time` 的 textContent 仍是「语音 · M:SS」，量具与读屏照读），
   浮标上 `display:none`——头像＋挂断已说明在通话，盯的只有时长；展开回全屏页才分语音／视频。
② 头像／挂断 28→25、gap 7→5、内距 6/8→5/6、名字上限 72→52、计时 11px/.05em→10px/0
   （等宽＋tabular 留住，跳秒不抖）。宽约 157→103px，同一枚玻璃浮标、同一套拖拽／展开／挂断。
   挂断缩到 25 后补伪元素热区（同 `.cx-callopt` 口径），手指照按。CSS 在末尾 **v130**。

**字卡库搜索（2026-11-27 v131，发版 0.3.108）**：顶栏放大镜开常驻搜索条
（`.lib-search`／`#libSearchInput`／`#libSearchClear`），输入时在当前公用／专属书里跨七类查组名和文字；
繁体档查询过 `XZ.lang.norm` 反查（繁打「晚安」搜得到简体原文），命中词只铺一层中性淡底
（`.lib-search-row mark.lib-hit`＝`--tint`，无新色相），图片／语音没有可搜文字但可以组名命中。
点结果回原组、按原 `data-i` 定位到那张卡并闪一下（`st.focus`），Esc 先清词再收条。
搜索词与归属只记在 `st`（本机视图态，不进存档），切公用／专属只搜当前那一本。
JS 在 `js/view-cards.js`，CSS 在末尾 **v131**；量具 `tools/_smoke_cards_search.cjs`（20 项：
搜索钮真画了放大镜／空态显隐清空钮／跨分类／两本书隔离／组名命中／转义／定位原下标／切书／Esc，自起 8815）。
资源号 112712，`node tools/build-dist.cjs` + `node android-app/sync-web.mjs` 已把 v130/v131
一并送进 dist 与 www。

**路由页页头对齐（2026-11-27 v133，面板骨架第二批最后一件）**：顶栏下面的页头统一成
「左对齐标题＋一行副标、左右 `--page-pad`」。字卡库原来页头内距 16 与页身 20 差一档、
信箱写死内联内距且没副标、周边与占卜顶栏下面直接是控件。
① CSS 末尾 **v133**：`.lib-head{padding:6px var(--page-pad) 0}`、`.lib-head .lib-hd{padding-top:0}`
   （字卡库因此不动一行 JS，副标沿用书名下那行计数）、`.lt-head .lt-title{margin:6px 0 0}`、
   新 `.lib-sub`（12.5px／--text-3，一行）。
② `js/view-letter.js` 撤掉 `.lt-head` 的内联 padding，补副标「写给此刻的这一位，等 TA 回一句」；
   `js/view-box.js`／`js/view-xinxun.js` 在顶栏后各补一块 `.lib-head`（周边＝四条路，占卜＝问一句）。
   ⚠ `.tb-title`／`.lib-book`／`.lt-title`／`.bx-tags`／`.dv-deckbar` 与量具、字体巡检的钩子一个没改，
   颜色仍是白灰两色、无新色相。
③ 顺手修 v131 的真 bug：字卡库顶栏那枚搜索钮用了 `XZ.icon.search`，但放大镜原来只注册在
   app.js 的 `DI` 里，真机渲染出字面量 `undefined`（`_smoke_cards_search` 只钩节点存在，没钩图标，
   截图才抓到）。现在放大镜路径收进 `js/core.js` 的 `XZ.icon.search`，`DI.search` 改为取它，
   量具补一条「搜索钮画的是放大镜而不是 undefined」（该量具由 19→20 项）。
回归 9 支全绿：`_smoke_box 72`／`_smoke_box_cut_shape 24`／`_smoke_cards_search 20`／
`_smoke_cx_top 69`／`_smoke_divine 84`／`_smoke_drawer_tidy 13`／`_smoke_mail_tools 58`／
`_smoke_shop 61`／`_smoke_shop_custom 24`。截图 `_shots/panels/{cards,letter,divine,box}.png`
（脚本 `_scratch/xz_panels_shot.cjs`）。发版 0.3.109／资源 112713，dist 与 www 已同步。

### 流畅度批（2026-11-27，两轮）

**首屏拆分**：`index.html` 里 `view-chuanxun.js`／`view-profile.js` 从 `defer src` 改 `data-lazy-src`，
`app.js` 的 `VIEW_SRC` 补 `home`/`chuanxun`/`profile` 三条，首屏 defer JS 从 ~2111KB 降到 ~1477KB。
⚠ 两处 boot 时序必须同改：① `XZ.cxReplay` 与 `XZ.callRestoreOrSettle` 定义在聊天页里，
原来在 `route()` 之前调，现在挪进 `armChatBoot()`、由 `route()` 返回的 promise 到位后再跑
（漏了＝刷新后在途回话与通话接回静默失效）；`callSettleAll` 留作兜底。② 抽字卡本体
`XZ.cdPaneMount` 在 `view-profile.js`，`toggleCards()` 第一次点时用 `XZ.preloadRoute('profile')`
现取再挂，别改成 `VIEW_DEPS`（那会让每次进聊天都白取 85KB）。`screen-fit` 里 `cxTopShiftSet`／
`cxPanelSet` 四个裸调补了 `if`，防首页脚本没到那几毫秒里抛错。`callTick` 走 `tick()` 安全包装，
30 秒那拍不会因缺定义报错。`_smoke_web_perf` 的口径（lazy≥8、eager≤26）仍成立。
**更新记录**也拆了：`XZ.VERSION*` 留在 `js/version.js`（首屏要用），60KB 的 `XZ.CHANGELOG`
搬进 `js/changelog.js`（`data-lazy-src`），只在 `XZ.openVersion()` 打开时取，取不到也照开面板；
`_changelogTried` 标防失败后反复重入。`check-project.cjs` 的版本一致性检查改读 `changelog.js`。
sw.js 的 SHELL 与 `tools/shell-manifest.json` 都要登记 `js/changelog.js`，离线才拿得到。

**运行时手感**：`js/view-chuanxun.js` 的 `massDom()` 把列表两处批量写入包进 `XZ.domBatch()`
（繁體档除外——那档靠 lang.js 观察器转新消息）；`bottom()` 按「有没有还在取字节的图／键盘顶着」
分 1／3 帧补底；外卖菜品搜索 120ms 防抖（量具三处即时断言补 sleep）；通话浮标拖拽改为按下
量一次尺寸、移动只算坐标、写入压 rAF；`app.js` 在 `visibilitychange` 挂 `data-hidden`，
`winter.css` 让 `.atmo *` 停原帧，聊天页后台只记脏标记、回前台补画一次。
回归覆盖 boot／首页／路由／通话／外卖／繁體／抽屉／权限／精神体等 40 支量具全绿。

**续（同日第二轮）**：`spirit.js`（61KB）与 `period.js`（12KB）也挪出首屏——全站核查过没有开机钟读
它们，只有各自那一页用，进页时走 `VIEW_DEPS` 连同视图一起取。首屏 defer 再降到 **22 份 / 1407KB**
（起点 26 份 / 2111KB，累计少约 704KB）。⚠ 两支量具的「内核已在」断言原本在聊天页挂载后当场读
`XZ.Spirit` / `XZ.Period`，现在必须先 `XZ.preloadRoute('spirit'|'period')` 再断言；`_smoke_period`
刷新那一节（[5]）也要在 reload 后再取一次内核——刷新后它是按需的，不是开机就有。
另两处后台空转：`app.js` 天气面板的波形 rAF 在 `document.hidden` 时只排下一帧不采样／不重画；
`view-chuanxun.js` 通话看门狗 `watchTick()` 隐藏那一拍整拍让位（`lastMsgN` 保留，回前台下一拍
一次性补消息与表情，不丢）。⚠ 冬季的 `prefers-reduced-motion` **别改**：用户 11-26 明确否过
「定住但雪还在」，那套 `!important` 是把节奏要回来的，不是 bug。
回归 `_smoke_spirit` 116／`_smoke_period` 50／`_smoke_call` 202／`_smoke_apk_safearea` 103／
`_smoke_weather` 19／`_smoke_web_perf` 11 等全绿。

### 点击手感批（2026-11-27 v139，用户：「点击按钮和使用怎么优化更q弹更流畅」）

诊断：全站 `:active` 压缩反馈本来就有（muse-views.css v20 那 16 个选择器 + 各页自己写的
scale(.92~.985)），但**松手回弹一律走 `--ease-out`（.12s、无过冲）**——所以按下去是「沉一下、
慢慢回来」，不是「弹回来」。带过冲的曲线全站一条没有（`--ease-in` 定义了却没人用）。
另有一条真延迟：`XZ.drawerGo` 等 180ms 才换页（app.js:1838），与 `drout` .2s 退场是
**同一拍的编排**，不是空等，别当 bug 顺手删。

改法（只加一层，不动任何已有 `:active`）：
- `js/core.js` 加 `XZ.qPop(el, peak)`：WAAPI 一次性动画 `scale .97 → peak → 1`（260ms，
  `cubic-bezier(.2,1.45,.35,1)`；小钮 peak=1.025，整行宽的 `.drawer-item`／`.c-row` 传 1.012，
  免得 2.5% 把两边顶出容器）。⚠ **只动独立变换属性 `scale`，绝不碰 `transform`**——
  `.cx-hero-reveal`／`.cx-ava` 那类靠 transform 定位或手势的控件会被 transform 动画整个搬走；
  scale 与 transform 是两套独立属性、相乘合成，原有 `:active` 的 scale(.985) 压缩照旧生效。
  ⚠ CSS 的 reduced-motion kill switch（muse.css:1174）**管不到 WAAPI**，这里必须自己 matchMedia 判。
- `js/sound.js` 的全局触点委托（:643 那支，本来就只读事件、不 preventDefault）在 pointerup
  的 `ok && !moved && !held` 同一判据上调 qPop；无 PointerEvent 的 click 回退与 Enter/Space
  也接上。滑动、长按、`data-tap-silent`、输入框一律不弹——**不新增第二条监听器**。
- 不挂类、不改 DOM、不碰 data/颜色/字号；动画自带回收，手指按着时不动触摸目标的铁律照旧。
- 验证：`_scratch/xz_tap_feel_check.cjs`（真鼠标按下→松手读到 scale 三帧与 260ms；
  reduced-motion 下 0 条动画；拖 40px 不弹；带 `transform:translateX(-50%) scale(.9)` 的元素
  动画期间 transform 仍是 `matrix(0.9,0,0,0.9,-5,0)`，定位没被吃掉）。回归 13 支全绿：
  `_smoke_drawer_tidy`13／`_smoke_lang`37／`_smoke_mute`23／`_smoke_night_dnd`53／
  `_smoke_notify_click`13／`_smoke_notify_switches`91／`_smoke_web_perf`11／
  `_smoke_apk_back`25／`_smoke_continue_say`13／`_smoke_gesture_page`9／
  `_smoke_spirit`116／`_smoke_spirit_back`6／`_smoke_swipe_nav`27，0 FAIL。

⚠ 没做（别顺手改）：`XZ.drawerGo` 的 180ms、`sendOnce` 350ms 去重、长按头像后的 120ms
都是防重复/防误触与退场编排的必要保护；抽卡 `WASH=1100ms`／字卡 800~3000ms 是玩法节奏，
要改善只能补过程反馈，不能缩时长。

**v140 续（同日，用户：「我想要q弹的触碰音效和q弹的触碰动画」）**：

① **音效真修好了**：`js/sound.js` 里 `TAP_SEQ` 本来就定义了五档滑音，却**从没被任何播放函数调用**——
`XZ.sound.play` 一律走 `playSeq`，而 `playSeq` 只读 `SEQ`，所以五档触点音全都落回 `SEQ.ding`
（一条 220ms 的消息叮），根本不是「触点音」。现在补 `playTap()` 专读 `TAP_SEQ`（第二项是滑到的
频率，短起音 .008s），`play()` 里 tap 分支改走它；自定义音频加载失败的那条回退也一并改。
新音色 `boing`「弹一下」＝两拍滑音 `620→380`（压下去）＋ `430→590`（弹回来），总长约 100ms；
`DEFAULTS.tap` 改成 `on:true / preset:'boing'`。
⚠ 旧档迁移 `v140TapBootstrap()`（在 `sounds()` 出口）：**只有** tap 配置仍是出厂原样
（on:false/preset:tick/vol:70/无自定义）才翻成开＋弹一下；用户改过任何一档不碰。
一次性旗标写 `localStorage['xz-tap-boing-v1']`，不进 data、不占 load 白名单。
⚠ 静音总闸照旧在 `XZ.sound.muted()` 拦住，开关在「音效设置 → 触点音」那排，五档旧音色仍可选。

② **动画从「均匀缩放」升级成真的 squash-and-stretch**：`XZ.qPop(el, big)` 的 `scale` 写两个值——
小钮 `0.94 1.04`（横压竖拉）→ `1.05 .96`（横伸竖压，过冲）→ `1 1`；整行宽的
`.drawer-item`／`.c-row`（big）收着弹 `0.98 1.01` → `1.012 .995` → `1 1`。280ms 同一条弹簧曲线。
仍是 WAAPI 一次性动画、只动独立 `scale`、reduced-motion 自己判、不挂类不改 DOM。

③ 验证 `_scratch/xz_qfeel_check.cjs`：钩 `AudioContext.createOscillator` 实抓到两枚振荡器的
频率轨迹 620→380 与 430→590；动画读到三帧 `0.94 1.04`／`1.05 .96`／`1`、280ms；
拖 40px 不响不弹；reduced-motion 下动画 0 条但音照响（动效与音效两回事）；无控制台异常。
回归 10 支全绿 `_smoke_lang`37／`_smoke_mute`23／`_smoke_night_dnd`53／`_smoke_notify_click`13／
`_smoke_notify_switches`91／`_smoke_gesture_page`9／`_smoke_spirit`116／`_smoke_spirit_back`6／
`_smoke_swipe_nav`27／`_smoke_drawer_tidy`13。
⚠ 量具「导航超时」先查端口：本轮 `_smoke_lang` 连红两次，真因是上一次异常退出留了
`python -m http.server 8798` 没清（PID 占着口，测试自起的 server 起不来却连到旧的）。
`netstat -ano | grep 8798` 找到 PID 杀掉后单独复跑 37/37 过，别误判成代码坏了。

> ⚠ **2026-11-28 v139（用户拍板「1」＝8 个整页进 pcard 骨架、删全宽线）——v137 候选①落地**：
> 范围＝用户选的「点名 3 页＋5 页设置类」共 8 页（AGENTS.md 没有完整名单，只有版本 117 条／
> 日程 37 条／聊化 21 条三个举例；那三个数字是页面里「行太多、每行一根线＝表格」的条目数）：
> **聊天美化／主题与主色／横幅美化／日程字卡库／状态字卡库／版本更新／装扮权限／通话记录**。
> v80 骨架此前只覆盖设备册一族＋回复设置＋周边，这 8 页仍是「底→字＋每行一根全宽线」。
> **改法（只改视觉，不动 DOM 功能节点／id／data／hidden／paint 逻辑／量具钩子）**：
> 给各页**天然容器加/包 `.pcard`**——聊化 `.lk-panes.pcard`、主题/横幅 body 整段包卡、
> 两册字卡库 `#dlPane/#dlResults/#stgPane/#stgResults` 加 pcard（paint 生成内容自动在卡内）、
> 版本每个 `.ver-day.pcard`＋`.ver-wrap`、装扮 `.dk-hero`（已是纸卡不套新卡）、通话筛选条包卡。
> CSS v139 段收各页自带线：`.lk-sec/.dm-sec` 顶边、`ver-day/ver-entry/ver-hd`、`pal-free`、
> `pf-lib`（扁平化去两层纸）/`pf-lib-row`/`dl-srow`、`dk-hero .row`、`cl-bd`；节题走
> `--f-sans` 11.5/600 绕开宋体 Heavy 债。颜色一个没加，仍白灰两色、冰蓝只在状态位。
> ⚠ **没用「手工插几十处 `<div>` 开合」**：4 页是 paint 动态重画（会冲掉手工 wrapper）、
> 且给现有容器加类对量具零风险——这是等价且更稳的落地，视觉目标与批准方案一致。
> 量具 `_scratch/xz_pcard_8pages_check.cjs`（32 项：8 页 pcard 在、卡内线 0、节题字号、
> 360/430 无横向溢出、昼夜两档、控制台无异常）＋截图 `_shots/pcards/`。
> 针对性 12 支全绿：`_smoke_version_days`9／`_smoke_dl_lib`56／`_smoke_status_groups`59／
> `_smoke_beauty_tabs`25／`_smoke_beauty_ext`50／`_smoke_drawer_tidy`13／`_smoke_custom_look`19／
> `_smoke_deco`32／`_smoke_deco_me`30／`_smoke_deco_batch`14／`_smoke_chat_stats_calls`53／
> `_smoke_call`202（首轮 1 红＝并发竞态，复跑全绿）。v137 12 支回归全绿（seed_empty／
> font_check／lang／drawer_swipe／ta_gender／apk_safearea／shop／dl_lib／status_groups／
> period／chat_stats_calls／deco，红的 2 支单独复跑过，真因是残留 http.server 占端口）。
> 全量 `run_all` 未跑：工作区有并行会话持续起量具、8766/8798 反复被占，全量会连撞端口假红。

> ⚠ **2026-11-28 v142（用户：「经期功能还能怎么优化」）——v139 漏网的那一页补齐，只改视觉＋两处 UX 错配**：
> v139 收了 8 个整页进 pcard，`#/period` 不在名单，仍是「三格两根竖线＋每行一根底线」的表格皮，跟站内别的页不是一个材质。
> **CSS（muse-views.css 末尾 v142 段）**：`.pd-stats` 去掉顶边与两根 `border-left`；`.pd-list-wrap` 收成一张卡（`--card`＋发丝边＋`--shadow-1`，与 hero／月历同皮），
> `.pd-sec-t` 当卡头去掉通栏底线、`.pd-row` 每行底线关掉（v80「卡内行与行不画线」）；月历 `.pd-legend` 顶边去掉、`.pd-lg.period` 与实际格同色同边；
> `.pd-list-wrap.is-empty{display:none}`——空态连那节空壳标题一起收掉。颜色一个没加，仍纯灰阶，今天格 `inset` 内环（量具按 boxShadow 认）不动。
> **JS（js/view-period.js）**：空态不再重复「还没有记录。点上面的日子…」（hero 已说过）；统计格第三格日期从 `M/D` 换成 `M月D日`、标签简化成「下次预计」；
> 修两处真错配——① `status().days<0`（旧账、近期没记）不再说「就是这几天」，改「已过／预计的日子过了，记一次新的吧」；
> ②「记一次」面板 `save()` 补未来日守卫，跟日历格「还没到的日子，先不记。」同一口径（此前 dateField 能选未来日、存得进不存在的开始日）。
> 顺手去掉 mount 时冻结的 `todayStr`（今天环／预填／两处守卫一律现取 `P.today()`，挂过午夜不再显示旧今天）；今天格 `aria-label` 加「今天」与 `aria-current="date"`。
> ⚠ **内核 `js/period.js`、数据结构、load 白名单、抽屉入口、路由、半屏 sheet 形态、全部量具钩子一个没动**；量具锁定的字串照旧：
> `前后浮动`（等待态）、`结束`＋`下次`（经期态）、`下次预计`（stats）、「点这里补上」「开头兜个底，之后按你实际记的算」「日子由你记……记满两三次……」。
> 量具 `_smoke_period`(50)／截图 `tools/_shot_period.cjs`；回归 `_smoke_date_field`／`_smoke_drawer_tidy`／`_smoke_apk_safearea`。
> ⚠ 编号说明：并行会话同日已占 v140（天气／背景音小牌）与 v141（外卖纸袋签），本轮顺延 **v142**；`?v=`／`VER` 以文件实际值为准往上抬。

### 手感第三轮：触点音按控件语义分档（v143，2026-11-28）

⚠ **编号撞车说明**：上文「点击手感批」里我把音效那轮也写成了 v140，而并行会话同日把 v140 用在天气／背景音、
v141 用在外卖纸袋签、v142 用在经期——**以这里的 v143 为手感这一支的最新编号**，读到那份 v140 时
认内容（TAP_SEQ 接上＋boing）即可，别按号找。

用户「还能怎么优化」未选方向，按站内老口径（v118 那次）按最佳判断走——接着手感这一支做：
此前所有可点控件共用同一声「弹一下」，开关的**开**与**关**听起来一模一样，状态切换没语言。

- `js/sound.js` 加两档 preset：`toggleOn`「弹开」＝升两拍 `520→780`＋`780→1040`；
  `toggleOff`「弹合」＝降两拍 `780→520`＋`520→392`，各约 95ms，跟 boing 同一族滑音。
  两档也列进 `XZ.sound.tones('tap')`，设置面板里能试听／选。
- 新增 `XZ.sound.tapVariant(preset, gain)`：指定音色但总闸／`tap.on`／音量仍取用户设置；
  `tapPlay(el, big, toggle)` 在 pointerup 的同一判据上分三路——
  `aria-pressed` 控件按**点之前**的值选升/降（此刻 true＝这一下要关，走降调）、
  整行宽的 `.drawer-item`／`.c-row` 把 gain 压到 .65、其余走通用 boing。
  ⚠ 必须在 click 之前读 aria-pressed，点完再读就反了。
- `js/core.js` 的 `XZ.qPop(el, big, strong)` 加第三档：开关类用更重的
  `0.92 1.06 → 1.07 .94 → 1 1`（普通钮仍是 `0.94 1.04 → 1.05 .96`），形变跟升降调对上。
- 验证 `_scratch/xz_semantic_tap_check.cjs`：夜间钮 false→true 实抓升两拍＋重形变，
  再点 true→false 实抓降两拍＋同一形变；临时普通钮仍抓到 boing 620→380／430→590＋标准形变；
  无控制台异常。回归 8 支全绿：`_smoke_drawer_tidy`13／`_smoke_gesture_page`9／`_smoke_lang`37／
  `_smoke_mute`23／`_smoke_night_dnd`53／`_smoke_notify_click`13／`_smoke_notify_switches`91／
  `_smoke_swipe_nav`27，0 FAIL。

> ⚠ **2026-11-28 v142（用户拍板「2 3」＝收主题页控件行＋砍装扮页纸面，v137 候选②③落地）**：
> 仍是 v80 骨架语言、白灰两色、冰蓝只在状态位，不动功能/DOM 钩子/数据桶。
> **② 主题页收纳**：v139 把 13 行控件塞进一张大白卡＝设置表。按语义分三张卡——①整站外观
> （预览＋外观/饱和度/雪，新加 `.lk-sec` 卡头「整站外观」）、②整站配色（成套配色＋自由取色）、
> ③主色；节题走 `.lk-sec`（v139 已样式化成盖章式卡头小字）。`js/app.js` 的 `openSiteTheme`
> 在两处原 `.lk-sec` 前闭卡开新卡。截图 `_shots/pcards/pcard_theme_{day,night}.png` 三卡分层清楚。
> **③ 装扮页砍纸**：原 4 层＝页面底→`.dk-hero` 白卡→`.dk-item` 白卡→`.dk-cell/.dk-chip` 白纸格；
> 砍到 2 层＝页面底＋一张 `.dk-item` 纸卡。CSS v142 让 `.dk-hero` 去底去影融进页面（总闸三行靠
> 留白分层）、格子/芯片去白底改发丝环，**底块即状态**——只有选中那格填 `--tint`＋`--edge-strong`
> 环（同 v116 抽屉开关、v135 丸子）。`#dkWrap`／`.dk-tab[data-tab]`／所有池子 id 一字未动。
> CSS 在 muse-views.css 末尾 **v142** 段（v141 号被并发的外卖卡片占用，顺延）。
> 验证：`_scratch/xz_pcard_8pages_check.cjs` 32/0（theme pcard n=3、卡内线 0、装饰节题 11.5）；
> 针对性 7 支全绿 `_smoke_deco`32／`_smoke_deco_me`30／`_smoke_deco_batch`14／
> `_smoke_beauty_tabs`25／`_smoke_beauty_ext`50／`_smoke_drawer_tidy`13／`_smoke_custom_look`19。
> 全量 `run_all` 未跑：工作区有并行会话持续起量具、8766 多进程占口，全量会连撞端口假红。


> ⚠ **2026-11-28 手势收编（用户：「P0 + P1 一起做」）——先修两个真 bug，再把长按族统一到一条时序**：
> **P0**：① `js/swipe-nav.js` 二指 touchstart 旧版直接 `gesture=null`，拖到一半留 `.xz-swiping`＋transform 卡死；现在走 `end(gesture,true)` 完整回滚。
> ② 同文件旧版两路都设 450ms 全局 click 闸，触摸拖完常没有 click、闸就留着把下一跳点按吞掉；现在只有鼠标路设 120ms（带定时器自清），触屏在 `{passive:false}` 的 touchend 里 `preventDefault` 掐掉合成 click。
> ③ 抽屉侧滑（`app.js` `attachDrawerSwipe`）速度从「按下时刻」改成最近 110ms 窗口，与全站横滑共用 `XZ.recentSpeed`，距离最小 40→46。
> **P1**：`js/core.js` 新增 `XZ.holdPress(el, opts)`——**计时到只置旗，window 捕获层 pointerup 才执行；pointercancel 回滚且不清下一跳 click；吞 click 用 el 上一次性 capture＋300ms 自摘，不挂全局时间闸；contextmenu 一律先挡，`ctx:'mouse'` 时桌面右键就地开**。返回值的 `.cancel()` 给滚动时用（只撤这一按，监听器留着），本身当函数调＝dispose。
> 收编到这枚 helper：消息长按菜单（`view-chuanxun.js`）、聊天搜索结果长按（`app.js`，旧 pressTimer/suppressClick 那套整段退场）、红包 550ms 退回、底栏 500ms 进调整态；顶栏非头像那枚 `openTopAdj` 也改成松手才加 DOM（头像的 `armAvaNav`＋120ms＋skipVt 原样不动，它已是对的）。
> ⚠ **铁律再钉一遍**：手指还按着不许拆/加触摸目标所在的 DOM（hash 换页、closeDrawer、整表重画都算）——2026-11-22 红米 K80 卡死过两次，这次把剩下四处同类病一次收干净。
> 发版 0.3.123／SW `xz-v112736`（并行会话同日已抬，接着往上）。量具：新增 G 节二指残留＋click 闸断言（`_smoke_swipe_nav`30）、消息菜单「按住不松手不出菜单」、`_scratch/_probe_cs_longpress`6 项；旧量具按新时序改的 `_smoke_redpacket`51／`_smoke_gesture_page`10。回归全绿：`_smoke_msg_menu`46／`_probe_drawer_swipe`11／`_smoke_night_dnd`53／`_smoke_topbar_menu`15／`_smoke_spirit`116／`_smoke_spirit_back`6／`_smoke_backs`16／`_smoke_apk_back`25／`_smoke_chat_stats_calls`53／`_smoke_lang`37／`_smoke_drawer_tidy`13。

> ⚠ **2026-11-28 v145（用户「帮我优化」点「搜索聊天记录面板」）——搜索面板收口，同 v138 占卜那副病**：
> 病根＝范围说明＋搜索框＋两行筛选 chip 全平铺在页面底＝设置表感（v53-v58 只加功能没卡化）。
> 改法（只改视觉、不动功能/DOM 钩子/数据桶）：`js/app.js` 的 `openChatSearch` 把 `.cs-scope`/
> `.cs-find`/`.cs-filters` 包进一张 `.pcard.cs-top`，范围说明当盖章式卡头（11.5/500 无衬线）；
> 月历视图 `.cs-cal`（paint 挂进 `#csList`）给自身一层纸。⚠ **结果行 `.cs-row` 自己已是纸卡
> （边＋圆角＋影），留卡外，别卡套卡**。CSS 末尾 **v145** 段（v144 被并发的礼物卡占用，顺延）。
> ⚠ 钩子一个没改：#csQ/#csX/#csCal/#csFilters/#csList、.cs-row/.cs-dh/.cs-fchip/.cs-calbtn/
> .cs-recent/.cs-menu 全留；颜色仍白灰两色、冰蓝只在状态位。切月历时 filters 被 hidden 是
> 原「两副视图不叠着」行为（v54），不是 bug。
> 验证 `_scratch/xz_search_card_check.cjs` 12/0（卡在、钩子在、卡头小字、结果行仍是纸卡、
> 月历收进卡、昼夜无溢出、控制台无异常）＋截图 `_shots/pcards/search_{day,cal_day,night}.png`；
> 针对性 `_smoke_lang`37／`_smoke_takeout`121／`_scratch/_probe_cs_longpress`6 全绿。
> 全量 `run_all` 未跑（工作区有并行会话持续起量具、8766/8798 多进程占口，全量会连撞端口假红）。

> ⚠ **2026-11-28 滑动翻页再收紧（用户：「继续优化滑动页面，还是非常容易误触」）——只动方向锁／接管距离／速度闸三处数字**：
> "滑动页面"＝全站横滑翻页 `js/swipe-nav.js`，不是抽屉侧滑（抽屉用户一律叫"侧边栏"）。上一轮手势收编修的是二指残留＋click 闸＋速度窗口，**方向锁与"多早开始跟手"没动**，这才是剩下的误触源。三处改：
> ① **方向锁 12px/1.25 → 18px/1.5**：竖向列表第一下带斜向手抖（dx 14、dy 10）旧版就判成横滑、整页跟着抖还把原生滚动 preventDefault 掉；抬高起判距离与横向优势后，斜下滑稳定落到 'y' 交回列表滚。
> ② **方向锁与"接管"拆成两级**：判成横向后还要 `|dx| >= 26` 才 `g.active`／挂 `.xz-swiping`／跟手／preventDefault。旧版一过 12px 就 active，点按时手指 10~20px 横移就足以触发——页面抖一下、touchend 还吞掉 click（"点了没反应"）；现在这段横移既不动页面也不吞点击。
> ③ **速度闸 46px/0.5 → 56px/0.65**：旧版快速甩 50px 就翻，56 已逼近距离闸，速度之路只留给"甩得又远又快"的那一下，30~50px 急抖一律回弹。距离闸 `max(52,min(w*0.14,88))` 未动——`_smoke_swipe_nav` F 节钉的"70px 有意拖动必须翻"照过。
> ⚠ 抽屉侧滑（`app.js` `attachDrawerSwipe`）这轮没动：它距离闸 `max(80,w*0.28)` 约 120px，不是误触来源。两处共用 `XZ.recentSpeed`，本轮只改 swipe-nav 自己的判定数。
> 量具 `tools/_smoke_swipe_nav.cjs` 加 **H 节** 7 条（20px 点按横移不接管/不翻页/无残留、急抖 50px 不翻、斜向下滑不接管/不翻页），全量 **37 PASS / 0 FAIL**；原有 A~G 节全绿，70px 翻页与 40px 小抖两条正向对照仍在。
> 发版 0.3.124／SW `xz-v112740`／index `?v=112740`／`tools/shell-manifest.json` 同步；`build-dist`＋`sync-web`＋`sync-public` 已跑，dist / www / assets/public 三份 `swipe-nav.js` 都验到新阈值（minify 把 `0.65` 写成 `.65`，grep 别漏）。APK 出包 `C:\Users\Administrator\Desktop\序字卡_v0.3.124-native-debug.apk`（5163KB，sha256 2a2db69816b7）。

### 手感第四轮：发送键专属反馈（2026-11-28）

用户「具体怎么优化？」——接着手感这一支落到全站用得最多的那一下：发送键此前和别的按钮共用
通用「弹一下」，而它又因 `preventDefault` 关掉了原生 `:active`、靠手画的 `.pressing` 撑按压态，
松手只是 transition 弹回原位，核心动作反而最没性格。

- `js/sound.js` 加 `send`「寄出」＝两拍滑音 `330→760`（低起上扬）＋ `820→600`（回落），
  约 115ms；起点比「弹开」低、波形不同，两声分得开。也列进 `XZ.sound.tones('tap')`，可试听／选。
- `isSend(t)` 认 `#cxSend, .send`，`tapPlay()` 在 toggle 之前先走 send 分支；
  触屏 `touchstart` 的 `preventDefault` 只吞合成 click，pointerup 这一层照旧给音。
- qPop 对发送键走 `strong` 那档 `0.92 1.06 → 1.07 .94 → 1 1`，跟开关同一幅形变但音不同。
  ⚠ 350ms 去重与 `send()` 本体、`data` 桶一字未动——只加反馈，不改发送行为。
- 验证 `_scratch/xz_send_feel_check.cjs`：真鼠标点发送抓到 330→760／820→600 与重形变，
  消息数 0→1、末条正文「手感测试」，零异常。回归 7 支全绿：
  `_smoke_kb_and_ask`21／`_smoke_lang`37／`_smoke_mute`23／`_smoke_night_dnd`53／
  `_smoke_notify_click`13／`_smoke_swipe_nav`37／`_smoke_gesture_page`10，0 FAIL。

> ⚠ **2026-11-28 APK 无法发语音（用户：「apk无法发送语音」）——Manifest 缺 `RECORD_AUDIO`，Capacitor 的运行时请求被系统直接拒绝**：
> 病根不在网页侧：`js/media.js` 的 `startRecord` 走 `navigator.mediaDevices.getUserMedia({audio:true})`，
> Capacitor 7 的 `BridgeWebChromeClient`（`Bridge.java:280` 挂上）收到 `AUDIO_CAPTURE` 时会用
> `permissionLauncher` 请求 `RECORD_AUDIO` + `MODIFY_AUDIO_SETTINGS`，授权后 `request.grant()`——这一层是好的。
> 但 `android-app/android/app/src/main/AndroidManifest.xml` 从未声明这两条权限，系统对未声明权限直接拒绝
> （连授权框都不弹），`getUserMedia` 必然 reject → 录音永远起不来，网页那句「麦克风没打开」就是它。
> ⚠ 修法只在 Manifest 的 `<uses-permission>` 里补 `RECORD_AUDIO` + `MODIFY_AUDIO_SETTINGS` 两条，
> Java 桥与 `media.js` 一行没动；别去给 `canRecord()` 加兜底或换录音 API——那是治标。
> ⚠ 验证：`aapt dump badging` 前先把 APK 拷到 ASCII 路径（中文路径 aapt 报 `Illegal byte sequence`），
> 两条权限都在；merged manifest 同样含两条。`build-apk.mjs` 自动重出 dist → www → assets/public，
> 新版 media.js 的 `recSeq` 认到进包（dist 经 esbuild minify，md5 与源码不同是正常的，别据此误判没同步）。
> 发版 0.3.125-native-debug `C:\Users\Administrator\Desktop\序字卡_v0.3.125-native-debug.apk`
> （5167KB，sha256 acc331877614）。真机未验：模拟器 emulator-5554 处于 offline。

> ⚠ **2026-11-28 聊天页天气／背景音小牌「文字显示不全」**：框里那行「近一些的雨 · 还有 15 分」是
> `.cx-wxchip .cwc-n`（`wxChipLabel` 拼 variantName＋剩余分钟，js/view-chuanxun.js），不是状态语也不是昵称。
> 真因不是宽度也不是字号：`.cx-wxchip` 原来 `line-height:1`（font-size 10.5px → 行盒 10.5px），
> 但中文字形实高约 12px，`.cwc-n` 又 `overflow:hidden`（为 `text-overflow:ellipsis` 留的）→
> 字被上下削掉笔画＝用户看到的「显示不全」。**改行高 1→1.45（行盒 15.225px）就地修在 v140 那段**，
> 牌高 20px／top 107／横向省略逻辑一个没动。⚠ 别去改 `max-width`（横向 `scrollW==clientW` 根本没截断），
> 也别把 `overflow:hidden` 拿掉（省略号会失效）。探针 `_scratch/xz_wxchip_clip_probe.cjs`（自起 8797）量
> 修前 `scrollH12/clientH11`、修后 `scrollH15/clientH15`，截图 `_shots/_wxchip_clip_probe.png`；
> `check-project` PASS。只改源码 CSS，未动版本与 dist/www（留给发版那一步统一同步）。

> ⚠ **2026-11-28 群聊两件补齐（用户从「还有什么需要优化」清单点「1 2」＝#216 路由＋专属绑群）**：
> 详情在「群聊」节那两条。**发版 0.3.132／`?v=`/SW/shell-manifest＝112749**（并行会话同日已抬到 0.3.131/112748，接着往上），
> `build-dist`＋`sync-web`＋`sync-public` 已跑，dist／www／assets/public 三份 core.js 都验到 `asGroupSeats/grpPct`。
> 量具 `tools/_smoke_group_proactive.cjs`（**34/0**：出厂 grpPct=18＋clamp／asGroupSeats 三向／grpPct=100 落群＋署名＋
> 取绑群专属卡／grpPct=0 反向落单聊／asSpeak 横幅前缀「成员名：」／#577 反向／#stAsGrp UI／view-cards 真绑到群／
> 两册守卫＋单聊反向／删群转公用／刷新持久）。
> 回归 9 支全绿：`_smoke_cd_draw`42／`_smoke_dl_lib`56／`_smoke_status_groups`59／`_smoke_seed_empty`32／
> `_smoke_lang`37／`_smoke_chat_stats_calls`53／`_smoke_draw_themes`26／`_smoke_notify_click`13／`_smoke_group_proactive`34。
> **两支旧量具红＝与本支无关**：`_smoke_perm_center`（C 节点 `.dv-row[data-k="ta"]` 即时查 null）与
> `_smoke_group`（closeSheet 后立刻查 `#cxAva`）都死在 **v153 把「这台设备」升成路由页**的新时序上
> （`openDevicePanel` 现在走 `XZ.go('settings')`，挂载异步、closeSheet 停在路由页）——红点与本支 diff 零交集，
> 修这两支要按路由页改等待，别在群聊这边的代码里找病。
> ⚠ 量具两条新课（已写进 `_smoke_group_proactive` 的 mouseClick/退场判据）：**真鼠标点前必须 elementFromPoint 验命中**——
> 前台横幅（`.fg`）浮在最上层，点中头条＝openChat 当场切页（dbg 抓到 hash 变 `#/chuanxun`）；
> `#boot` 开屏层 opacity 0 但 `boot--out` 没挂上时照样吞点击，退场判据要认 `pointer-events:none`（spirit_back 那条的升级版）。
> ⚠ AGENTS §7 同步改账：网易云/QQ 音乐账号随一起听退场划掉；#216／专属绑群移进「已做」；
> 剩下的真欠账只有云同步（存档本地，换机即丢，导出/导入是唯一备份）。

> ⚠ **2026-11-28 v155（用户问「聊天页面顶部栏的 ui 还能怎么优化更好看」，未选方向 → 按 v118 老规矩走最佳判断）**
> ——**收敛重复底，只留头像一枚焦点**（实渲诊断 `_scratch/xz_topbar_shot.cjs` → `_shots/_topbar_now.png`，430×920 雪季）：
> 原来顶栏三枚白浮件纵向咬成一串——头像纯白圆牌（雪季还叠 3px 白圈＋26px 白光晕）、名字 66% 白毛玻璃胶囊
> （`--shadow-float` 大投影＋inset 白圈＋外发光）、天气 52% 白毛玻璃胶囊，三种白三套阴影语言。
> ⚠ 病根不是比例也不是色相（v113/v114 反复量过），是「每个零件都带一块底」；加底/调宽高/换圆角只会再叠一层。
> 改法（CSS 在 muse-views.css 末尾 **v155**）：① 名字 `.cx-name` 去胶囊——背景/阴影/毛玻璃全撤，回归裸字
> （`--text-2`/12.5/600），⚠ margin 保持 −7 不动——去底是改材质不是改位置，下移会让天气小牌 top107 压名字
> （`_smoke_wx_variants`「不压昵称那块」当场红，实测 name 82-114 / chip 107-127 压 7px）；`.cs-on` 手型与 pointer-events 留着；
> ⚠ 必须写在「顶栏不透明度」那条 `.cx .cx-hero-mid .cx-name` 之后才收得住。
> ② 天气 `.cx-wxchip` 去胶囊——背景/边/阴影/毛玻璃全撤，只留淡字＋三根电平条；top 107/height 20/max-width/
> overflow/省略号/pointer-events/is-step 全留，hover 一档 `--tint` 是反馈不是常态底。
> ③ 头像去雪季白圈光晕只留 `--shadow-sm`——**就地改 winter.css 源头**（`winter.css` 在 `muse-views.css` 之后加载，
> 写在 muse-views 末尾必被盖掉；这条踩过一次，第一版实渲 shadow 仍是三层才发现）。实白圆牌保留：浮在滚动消息上不透字。
> ⚠ 两枚圆钮不动（控件要看得见可点区域，材质三档 `--chrome-*` 照旧）；零新增色相，冰蓝只在状态位。
> DOM/JS/data-k/量具钩子一个没动；margin 保持 −7，`.cx-hero` 视觉高仍是 105，三枚浮件的几何一个没挪。
> 验证：`_smoke_cx_top` 69/0、`_smoke_continue_say` 26/0、`_smoke_wx_variants` 96 PASS（修掉压名字那条后）、
> `check-project` PASS；截图 `_shots/_topbar_now.png`（探针 `_scratch/xz_topbar_shot.cjs` 可重出）。
> 只改源码 CSS，未动版本与 dist/www。

> ⚠ **2026-11-28 v156（用户看了四版参考页 `_scratch/design/topbar_options.html` 拍板「D」，并要「天气文字跟着背景天气显示」）**
> ——**D 覆盖 v155 的 B 方案**：名字＋天气写进同一枚胶囊，头像仍独立白圆，堆叠 3→2、材质照旧。两处需求：
> ① **结构**：view-chuanxun hero 里删掉原来作为 `.cx-hero` 兄弟的 `.cx-wxchip`，改塞进 `.cx-hero-mid >
> .cx-namecard`（新 wrapper），与 `#cxName` 并做兄弟两行。⚠ 天气行必须在 `#cxName` **外面**——
> `paintHero` 每次 `nameEl.textContent = c.name` 会冲掉它里面的一切子节点（这样埋进去会被刷新抹掉）。
> ⚠ `#cxWxChip` 仍是按钮：hero 整条 pointer-events:none，小牌自己写 auto 才点得动／长按得出面板（v140 那条别丢）。
> CSS 在 muse-views.css 末尾 **v156**：`.cx-namecard` 吃原名字胶囊的底/环/影/圆角/毛玻璃＋`--chrome-head-op`
> （顶栏不透明度滑杆从 `.cx-name` 转到它），名字/天气在里头都是裸字；天气从绝对 top107 改胶囊内第二行。
> ⚠ winter.css 雪季白光圈在 muse-views **之后**加载，从 `.cx-name` 改挂 `.cx-namecard` 必须就地改源头。
> ② **天气文字跟档位走**：app.js 暴露 `XZ.WX_NAME = WX_NAME`（天气面板/底栏同源，别另抄）；view-chuanxun
> `wxChipLabel(p,w)` 非场景时改念 `XZ.WX_NAME[w]`（下雨/下雪/薄雾…），切档走 xz:weather→paintWxChip 当场换字；
> **场景模式仍念场景名**（海边/林间，量具 218 守着），睡眠倒计时后缀保留。原来念音色变体名（「近一些的雨」）
> 跟外面的天气对不上，是这次改它的原因。
> 量具 `_smoke_wx_variants` 两条改口径：306「带变体名」→「念天气档位名」；老「不压昵称那块」→「天气在名字下方
> 同一枚胶囊里、不重叠」（B 方案的 top≥name.bottom 口径在 D 下要改成 card.contains 两行＋不重叠），
> 另加切档正向断言（rain→下雨、fog→薄雾）。回归：**103 PASS/0 FAIL**；`_smoke_cx_top`69/0、
> `_smoke_continue_say`26/0、`_smoke_snow_theme`36/0、`check-project` PASS。截图 `_shots/_topbar_now.png`
> （探针已改成走真实天气文字，不再写死）。只改源码，未动版本与 dist/www。

> ⚠ **2026-11-28 v157（用户：「现在的通话小框应该 apk 可以显示在手机其他页面，并且点击可以有用」）——通话小窗从网页 DOM 升级成系统悬浮窗**：
> 原来那枚 `.call-mini` 是聊天页里的 DOM（`position:absolute` 挂 `#app`），**一切到微信/桌面就没了**，点它只是 `restore()` 回 App 内通话页。原生侧此前没有任何悬浮窗能力（Manifest 无 `SYSTEM_ALERT_WINDOW`、无 `TYPE_APPLICATION_OVERLAY`）。
> **落地**：① `AndroidManifest.xml` 加 `SYSTEM_ALERT_WINDOW`（特殊权限，`requestPermissions` 弹不出来，只能跳 `ACTION_MANAGE_OVERLAY_PERMISSION`）；② 新文件 `XzFloatView.java`＝`WindowManager.addView(TYPE_APPLICATION_OVERLAY)`（API<26 回落 `TYPE_PHONE`），可拖、原生自算计时（`startAt` 由网页交来，后台 JS 冻结也不停在原格）、来电态给「接听/拒绝」、通话态给「展开/挂断」，白灰纸面、夜里由 payload `night` 换深纸；③ `MainActivity` 桥加 `floatPerm/floatAsk/floatSync/floatHide`，点击用小窗自己的 `PendingIntent`（Action `xzk_float_action`）拉起 Activity，`handleFloatIntent→dispatchFloatAction` 等 `XZ.callFloatAction` 就绪再转（跟通知点击同一套重试）；④ `native.js` 包装四支；⑤ `view-chuanxun.js` 在 `setState/connected/openSession/close` 与 `visibilitychange` 同步，**只在 `document.hidden` 落窗**（前台仍用网页小卡，两套不同时亮），回传 `XZ.callFloatAction('answer'|'reject'|'hangup'|'expand')` 走原有 `answerIncoming/rejectIncoming/hangup/restore`——判定与账本只留一份。
> ⚠ **两个坑（都实抓过）**：① `native.js` 的 `floatAvailable` **不能用模块加载时快照**——`XZAndroid` 是 `MainActivity.onCreate` 在 `super.onCreate()` 之后才注入的，页面可能先加载完，快照恒 false；改成运行时 getter。② `MainActivity` 的块注释头 `/*` 被并行会话合并时弄丢，注释正文变成裸代码，javac 报「非法字符 '\u300c'」——**不是编码问题**，补回 `/*` 即可；顺手给 `app/build.gradle` 加了 `compileOptions { encoding "UTF-8" }` 作防御（中文注释项目该有）。
> 与并行会话的 `XzChatFloat`（聊天小窗，同一副 `TYPE_APPLICATION_OVERLAY` 技术）共用 `XzBridge` 那套原生→网页窄口子；两者互不覆盖。
> 量具 `tools/_smoke_call_float.cjs`（16 项：浏览器空转／mock 桥 getter／转发／hidden 门控／回传 hangup 收口）；回归 `_smoke_call`202／`_smoke_call_resume_expr`28／`_smoke_native_notify_media`22／`_smoke_notify_group_avatar`9 全绿。发版 0.3.137／`?v=`＝112754，出 `序字卡_v0.3.137-native-debug.apk`（debug；正式签名待用户确认后出）。

> ⚠ **2026-11-28 v158（用户给了回音的通知截图：「缺少回音一样 apk 可以小框操作的功能」「要做更多 apk 适用的功能」；四问拍板：形态=通知栏快捷卡＋聊天小窗、发送=后台直接发尽量不进 app、附赠四件全要、交付=代码+量具+APK）——通知栏小框回话＋APK 专属四件**：
> **通知栏就地回话**：`XzNotifier.show()` 给带 cid 的消息通知加 `RemoteInput`（key `xzk_reply`）＋三枚 Action「回一句 / 拍一拍 / 晚点回」，摘要卡另加「全部已读」。**Action 的 PendingIntent requestCode 一律 `nid*10+slot`、摘要走 `summaryCode(cid,slot)`（400000 段）**——2026-11-28 上午那条「共用 100 串人」的教训在 Action 上同样成立。落点是**新文件 `XzQuickActionReceiver`**（BroadcastReceiver，`exported="false"`，就是为了不打开 app）：reply 取 `RemoteInput.getResultsFromIntent` 文本 → `XzBridge.sendOp`；空回只 toast 不清通知；poke 同链路；snooze 用 `AlarmManager.setExactAndAllowWhileIdle`（S+ 无精确闹钟权限回落 `setAndAllowWhileIdle`）30 分钟后 `reshow` 原样再弹（快照只存 title/body/cid/src/mode，**不存头像/大图**——prefs 放不下几 MB 的 dataURL）；clear 遍历 `g_<cid>` 成员表 cancel 整组＋摘要。
> **`XzBridge`（新）＝原生→网页的窄口子**：静态 `WeakReference<WebView>`（MainActivity onCreate attach / onDestroy detach）＋ `evaluateJavascript` 带 `returnByValue` 判定（返回 "true" 才算送到）；送不到落 `SharedPreferences("xzk_ops")` 的 JSONArray（上限 20 条，只存 cid/op/text）。MainActivity onCreate 三拍（800/2200/5000ms）＋ onResume `flush`；**网页侧唯一实现是 `XZ.notify.quickSay/quickPoke`**（notify.js 转调 core）。
> **网页发送链**：`core.js` 的 `XZ.quickSay(cid,text)`/`XZ.quickPoke(cid)` 只做路由与降级——聊天页挂着（`XZ.cxQuickSay`）直接交视图（`view-chuanxun` mount 里导出，内部与 `send()` 同收尾：push/haptic/touch/reply/giftAutoTry，**不读输入框不带附件**）；没挂就 `push('me')` 落库并**借 `cxReplyAt` 记待回钟（零新存档字段）**。⚠ `XZ.cxReplay` 原版在 `pending` 时**先把钟清掉再 return**——小框落在别的页、回来正好上一轮在掷，回话就凭空丢了；已改成「pending 留钟等下一拍」，mount 补三拍（0/1500/3200ms）兜住窗口。
> **聊天小窗**：`XzChatFloat.java`（`TYPE_APPLICATION_OVERLAY`，可拖、位置记 prefs，白灰纸面夜里由 payload `night` 换深纸）——`XZAndroid.chatFloat(json)/chatFloatHide()` 由网页驱动：`notify.send()` 的 `document.hidden` 分支**在通知开关判定之前**调 `XZ.apkFloatSync`（小窗不依赖通知开关），回前台 `visibilitychange`＋原生 onResume 双保险收窗。点「回」开 **`QuickReplyActivity`**（透明、底部白卡、`adjustResize`，代码搭布局无 XML）——**不在浮层里嵌 EditText**：overlay 上挂输入法各家 ROM 都会盖半张卡，透明 Activity 是唯一稳路。开关在设置页「这台设备」组两行：`chatfloat`/`keepon`（`data-k` 新钩子；面板 `XZ.openChatFloatPanel/openKeepOnPanel`，无桥时明说「只在 APK 里生效」）。桥加 `canDrawOverlays/openOverlaySettings`（跳 `ACTION_MANAGE_OVERLAY_PERMISSION`）。
> **另三件**：① 长按图标快捷方式＝`res/xml/shortcuts.xml` 四枚（回一句/抽字符/信箱/占卜）——⚠ `<intent>` 不能写 extra，参数挂 `xuzika://shortcut?route=…|?compose=1` 的 data URI，`MainActivity.handleShortcutIntent` 解析；compose 进聊天页后由 `XZ.cxFocusInput`（mount 导出）聚焦，**原生不排固定等待**（interval 等导出口出现，25 拍封顶）。② 系统分享＝Manifest 给 MainActivity 加 `SEND(text/plain, image/*)`＋`PROCESS_TEXT` 三个 intent-filter；图片后台线程读 Uri（上限 6MB）转 dataURL → `XZ.shareIn`：文字直接 `addCards` 进公用组，图片走 `XZ.media.putData` 落 IDB 存 `idb:` 钥匙（失败回 inline 原串，字卡库读侧两种都认），落完跳 `#/cards`。③ 屏幕常亮＝桥 `setKeepScreenOn`（FLAG_KEEP_SCREEN_ON），聊天视图 mount/unmount 各调一次（`XZ.apkKeepOn`），偏好记 localStorage `xuzika-keepon`。
> **降级链（进程被杀）**：BroadcastReceiver 里 WebView 不在 → `XzBridge` 落待办 → 下次 MainActivity 起、XZ 就绪后 flush 补发；极少数 ROM RemoteInput 走 Activity 的，MainActivity 也接 `EXTRA_REPLY_TEXT`（同一 dispatchJs 重试）。Toast 只做即时反馈，账与回话全在网页。
> 量具 `_smoke_apk_quick_reply`(34)／`_smoke_apk_shortcuts_share`(17)／`_smoke_apk_keepon_float`(27) 全绿；回归 `_probe_device_panel`(54)／`_smoke_apk_back`(25)／`_smoke_notify_click`(13)／`_smoke_lang`(37)／`_smoke_ta_gender`(19)／check-project 全绿。`_smoke_apk_safearea` E2c/d/e（视频舞台/通话小卡避让）3 条红＝通话悬浮窗那条线（v157）的范围，本支没碰任何通话/视频文件；`_smoke_notify_switches` 输出无合计行但退出码 0。发版 0.3.139／`?v=`＝112756。

> ⚠ **2026-11-28 v157（用户「但是圈起来的地方的字还是显示不全啊」，圈的是 D 方案天气行的「薄雾 …」）——真因不是文字被裁，是电平条伪装成省略号**：
> 量具探针（`_scratch/xz_topbar_shot.cjs` 现可量 `#cwcName` 与 `#cwcWave`，走真实天气）实测：文字「薄雾」
> `scrollW 21 == clientW 21`、`scrollH 14 == clientH 14`，**根本没截断**；那「…」是三根电平条静止态
> `scaleY(.18)` 缩成的 **2×1.6px 等高小点**，跟省略号「…」同形，被读成「薄雾…还有字没显示全」。
> ⚠ 跟第一次那个「文字显示不全」不是一回事：那次是行高 1 把中文字形上下削掉（v140 段已修），
> 这次字是好的，是旁边的装饰误导。别再往 `line-height`/`max-width`/`overflow` 上找——those 都已量过没问题。
> 修法（只动一处可视化）：三根条静止留 `.3/.62/.42` 的**高低差**（实测 2.7/5.6/3.8px，一眼是波形），
> 在播时在这底上叠 rms（上限 1），停了收成贴底线 `scaleY(.06)`；CSS 初值同步（首帧不闪成三点）。
> 改在 `js/view-chuanxun.js` 的 paintWxChip/wxTick 两处 ＋ `css/muse-views.css` v140 段 `.cwc-w i` 初值。
> 量具 `_smoke_wx_variants` 加「电平条是高低不齐的波形、不是省略号三点」钉住修复：三根、最高 ≥4.5px、
> 极差 ≥1.5px。回归 **109 PASS/0 FAIL**；`_smoke_cx_top`69/0、`_smoke_continue_say`26/0、`check-project` PASS。
> 截图 `_shots/_topbar_now.png`（复见「薄雾 ▮▮▮」）。只改源码，未动版本与 dist/www（并行会话已把版本抬到 0.3.139/112756）。

> ⚠ **2026-11-28 v159（用户：「关于现在的触碰音效，需要做天气主题的触碰音效」）——触点音加「随天气」档，不另开开关、不动出厂**：
> `sound.js` 的 `TAP_TONES` 多一枚 `wx`「随天气」（设置面板自动出 chip），`DEFAULTS.tap` 仍是 `boing`——
> **老档零迁移**，用户没点这枚就完全没变化。选中后全局按钮触点音按 `wxSoundKey()` 现合成一记短音：
> 雨 2600Hz 带通／雪 1700Hz 颗粒／风 700Hz／壁炉 180Hz 低通／咖啡馆另加 880Hz 杯响…形状全走既有
> `WX_STEP_SCENE`，**不为它再写一份音色表**。
> ⚠ 把原 `wxStep()` 拆成 `wxShot(t,dest,peakMul)`：`peakMul=1` 时包络与老函数逐字一致（`ambient.step()` 老量具照过），
> 触点音那一路改接 `c.destination`、**不吃天气底噪的 on/该档音量**（用户可能关着底噪仍要按钮音），
> 只吃 `tap.on/tap.vol/静音总闸`；停档落 `clear`（几乎静的空气），点按钮不哑。不建循环节点、不碰 `amb`。
> ⚠ 「随天气」是**主题**，盖过语义预设：`XZ.sound.tapVariant` 里 `cfg.preset==='wx'` 时 send/toggleOn/toggleOff
> 不再冒无关滑音，只保留各自的 gain 缩放（整行 .65）；改回 boing 立刻恢复旧的两拍升降（反向对照量具钉住）。
> ⚠ 顺手修真 bug：原 `cfg.vol || 70` 把面板明写「0＝静音」读回 70（三条 `play`/`tapVariant` 全中），
> 收口为 `tapVol(cfg)` 显式取 0。静音/档位关/音量 0 不响时探针也记 `ok:false`，不留上一次的旧值。
> `probe()` 增 `wxTapKey/wxTap`；`XZ.sound.tapWeatherKey()` 给面板与量具共用。面板 `app.js` 在 wx 档下补
> `.snd-wxnow`「现在跟着：小雪/海边…」（场景优先、停档落晴天），CSS 末尾 **v159**（号被并行会话占过，顺延）。
> 量具 `tools/_smoke_tap_weather.cjs` **26 PASS**：四档频段反向对照／底噪关仍响 vs `ambient.step()` 不响／
> 静音与三道闸／语义反改回旧滑音／真点按钮 vs `data-tap-silent`／落盘刷新。
> ⚠ 量具坑：滑音频率是 `setValueAtTime` 排在将来，立刻读 `osc.frequency.value` 还是默认 440——
> 必须钩 `AudioParam.prototype.setValueAtTime` 记排程值，别据此误判音色没分家。
> 回归 `_smoke_wx_noise`52／`_smoke_wx_variants`109／`_smoke_splash_sound`15／`_smoke_weather`19／
> `_smoke_mute`23／`_smoke_drawer_tidy`22／`_smoke_notify_switches`91／`_smoke_gesture_page`10／
> `check-project` 全绿；首批 wx_noise/wx_variants「页面没挂起来」是连跑时端口瞬占，单独复跑即过。
> 发版 0.3.140／`?v=`＝112757（changelog 首条已补）。

> ⚠ **2026-11-28 v160（用户：「把随天气的音效整理成一份音色表给我看看，要增加自动趣味性」）——纯内存花样轮换，不加第二处入口**：
> `WX_TAP_FLAIR`＝每档 3 记小花样，**第一记 o 全空**＝原本那一记（老频段判据与老耳朵照旧）；
> 后面两记只改颗粒数 `g`、峰值 `p`、衰减 `d` 与一枚极轻点音 `ac`（咖啡馆改 `ping`），
> **主滤波器 hz/type/Q 一个不动**——档还是那个档，不至于听着像换了天气。
> `wxTap()` 里 `wxFlairNext(t)` 轮着取、**不连重、静音/音量 0 时不往下轮**；指数纯内存 `wxFlairIdx`，
> 不写存档、不进 load 白名单、不跟 `settings.wxNoise.byVariant` 抢。
> `wxShot(t,dest,peakMul,flair)` 多第四参：`wxStep()` 不传＝行为逐字不变；点音与杯响同一个自断连振荡器分支。
> `probe()` 增 `wxTapFlair`，API 增 `XZ.sound.tapFlairs(t)/tapFlair()`；面板 `.snd-wxnow` 补
> 「· 上一记：…」，试听后 `paintWxFlair()` 就地刷字，不改开关与色板。
> 量具 `tools/_smoke_tap_weather.cjs` 升到 **30 PASS**：连点四下三记轮换且第四回第一记、
> 改回 boing 不再轮换（反向对照）、音色表 API 与杯响三音高。
> ⚠ 量具坑：`wxTap` 每次会推进花样指数，断言别写死「第一记是细雨」——按「四下里前三是三记、
> 第四等于第一」判，才不会被前面已经点过的雨档带偏。
> 回归 `_smoke_wx_noise`52／`_smoke_wx_variants`109／`_smoke_splash_sound`15／`_smoke_mute`23／
> `check-project` 全绿。发版 0.3.141／`?v=`＝112758。
> 另给用户在对话里出了一张可点试听的「音色表」卡片（十一种天气＋五个场景，每档三记花样），
> 是展示物不是功能页，别据此往站里加新入口。

> ⚠ **2026-11-28 0.3.142（用户报「所有输入栏都无法在中间插字，打字总被甩到最末」）——「打字甩光标」全站收编**：
> 病根是 ask.js 2026-11-26／11-27 两轮真机教训的**全站版**：input 回调里切兄弟节点显隐，
> 聚焦中的输入框盒子跟着变（flex 行里 ±2~40px），安卓 WebView 与桌面输入法都把
> 「聚焦元素尺寸变了」当成一次打断，**在回调之后**把光标甩到 value 末尾——点光标本身没事，
> 所以「光标能点到中间、字却跑到末尾」。判据不是猜的：`_scratch/xz_caret_resize_probe.cjs`
> 逐输入框量「打第一个字前后宽度」，实测聊天输入 **Δ-2.0px**（话筒 32 ↔ 发送 34 display 互换）、
> 字卡库搜索 **Δ-4px**（行尾 × 的负 margin 叠位在 flex 里仍占 4px＋gap 8px），其余输入框全 Δ0。
> 修法三件，缺一不可：
> ① **core.js 新增 `XZ.keepCaret(inp, fn, composing)`**——ask.js 那份搬上去全站共用（ask.js 留别名），
>   「会碰 DOM 的 input 回调」统一包它：聊天输入(syncSendState)／字卡库搜索／占卜问句(syncAsk)／
>   信箱搜索(#ltQ)／信纸(#letterTxt)。回调里改输入框 value 的（ask 粘贴摊行）照旧自己 setSelectionRange。
> ② **CSS v158 显隐一律 layout 中性**：聊天发送键 `position:absolute` 叠进话筒槽位（right:8px/top:6px），
>   两态只翻 visibility；**话筒那格必须显式 `.has-text .cx-mic{display:grid;visibility:hidden}` 压回基段
>   878 行的 display:none——首版漏了这条，第一个字反而 +38px**（量具抓的）。`data-send-hide` 开着时
>   话筒不许跟着藏。字卡库搜索行尾 × 也改 absolute（**负 margin 叠位≠出流**，别再信）。
> ③ 修完必须过 `_scratch/xz_caret_verify.cjs`（17 项：两态宽度恒定／send 点得动／中段插字）与
>   `xz_caret_ime_probe.cjs`（imeSetComposition 组合／提交、Home 键、mobile+touch tap 全走一遍）。
> ⚠ **以后给输入框旁边加任何「随字显隐」的东西（计数、清空 ×、发送键、行尾按钮），先想盒子**：
> 要么 absolute 出流、要么恒占位改 visibility，不许 display/hidden 切换；回调包 XZ.keepCaret 兜底。
> ⚠ 聊天搜索 #csQ 的回调当时正被并行会话重写（去防抖）没包 keepCaret——它的 #csX 本是 absolute
> 不改盒子，无碍；后续谁动那行顺手包上。
> ⚠ 顺手修了并行会话新 widget 两处 XML（不修 build-apk 过不去）：drawable 注释里不许出现 `--`
> （写 `--paper` 这样的变量名要用「paper 纸色」代替）；AppWidget 属性名是 `updatePeriodMillis`
> 不是 `updatePeriodMs`。
> 回归 0 FAIL：`_smoke_cx_top`(69)／`_smoke_divine`(82)／`_smoke_dl_lib`(56)／`_smoke_status_groups`(59)／
> `_smoke_lang`(37)／`check-project` 全绿。发版 0.3.142／`?v=`＝112759（shell-manifest.assetVersion 三处同改），
> dist 与 android-app/www 已同步；交付 `序字卡_v0.3.142-native-release.apk`（4211KB，sha256 4118a54ec7a2）。

> ⚠ **2026-11-29 0.3.165（用户复报：「APK 的输入栏还是没法自由插入文字，输入总是被强制显示到最末」）——聊天输入补齐 v158 漏接的那一半**：
> v158 把「输入框两态盒子」做成了恒宽（`_scratch/xz_caret_resize_probe.cjs` 实测所有输入框 Δ0），但聊天输入这支的 `input` 回调**没包 `XZ.keepCaret`**（v142 那条写着「聊天输入(syncSendState)」要包，代码里只写了 `addEventListener('input', syncSendState)`）——组词期间照样在改 `.composer-row.has-text`，安卓 WebView 在回调**之后**甩光标，没人补。三件：
> ① `js/view-chuanxun.js`：`#cxInput` 的 input 回调改走 `XZ.keepCaret(cxInputEl, syncSendState, e.isComposing)`，并补 `compositionend` 再收一次（安卓有些输入法不补发终态 input，v142 信箱那条病历同款）。
> ② 同一段「输入行空白点一下就能写字」的 click 委托：点在输入框本体或它已聚焦时**不再二次 `focus()`**——安卓 WebView 会把重复聚焦当成重新接管输入法、把光标甩到末尾（「点中间、字跑到最末」的推手之一）。点留白聚焦的行为不动。
> ③ `js/core.js` 的 `XZ.keepCaret` 不再拿「回调里量到 moved/resized」当排补拍的开关：输入法甩光标发生在**回调之后**，回调里量不到——现在只要焦点还在、值没变，一律下一帧与 120ms 后各补一次（`put` 自己核值/焦点，用户真挪了光标不会被抢）。顺带把 `#csQ`（聊天搜索）补包 + compositionend（v142 记的漏网处）。
> 量具 `tools/_smoke_cx_caret.cjs`（15 项，自起 8807）：装一台「每次 input 后下一帧把光标甩到末尾」的模拟 WebView——打字两态宽高恒定／点本体不二次 focus 且光标落在点位／点留白仍聚焦／字中间插两字仍落光标处／**反向对照**（把 keepCaret 换回不补拍，第二字必须跑到末尾）／中文组词提交落点与光标／发送键亮起／无异常。
> 回归：`_smoke_cx_caret`(15)／`_smoke_ask_caret`(10)／`_smoke_cx_top`(69)／`_smoke_cx_withtxt`(12)／`_smoke_lib_search`(15)／`_smoke_mail_tools`(58)／`_smoke_kb_and_ask`(21)／`_smoke_kb_blank_guard`(15)／`_smoke_typing_order`(15)／`_smoke_quote_style`(19)／`check-project` 全绿。**存量红与本批无关**（同一支把 keepCaret 换回旧行为跑也一模一样）：`_smoke_continue_say` 8 红（面板开关没写进 settings）、`_smoke_cards_search` 2 红（空态提示/转义）、`_smoke_quote_thumb` 7 红（TA 没回话）、`_smoke_ts_attach` 抛错、`_smoke_group` 1 红（没等到回话）——留给出问题的那条线认。
> ④ 出包时 release 编译红了一条（并行会话把 `XzBridge.flushAttachments` 写成 `private`，`MainActivity.onResume` 调它报「private 访问控制」）——改成**包内可见**（同包 `com.xuzika.app`），方法与调用点不变。
> 发版 0.3.165／`?v=`＝112786，dist 与 android-app/www 已重出；交付 `序字卡_v0.3.165-native-release.apk`，随后按同一份源码重出 `序字卡_v0.3.166-native-release.apk`（4248KB，sha256 a4027bcc4a1e，`assets/public/js/core.js` 与 dist 哈希一致）。⚠ 并行会话随后又把号抬到 0.3.167（`?v=`＝112788），本支改动随包在，不必再追号。

> ⚠ **2026-11-29 0.3.171（用户「继续检查有没有类似问题」）——同类排查收网**：
> 按 v158 的口径（会碰 DOM 的 input 回调都要包 `XZ.keepCaret`）把全站输入框过了一遍，补上这些：
> 状态字卡库 `#stgSearch`／日程字卡库 `#dlSearch`（逐字整片重画列表）／红包金额 `#rpAmt`（改上方大写与合计）／
> 商场 `#gfQ`／外卖 `#wmQ`／牌意图鉴 `#dvDxQ`／周边商店 `[data-shop-search]`／自己调 CSS `#ucCode`（首次有字让 `#ucUseRow` 露面）／
> 精神体色值框（上色重画选中态）——都包 `XZ.keepCaret`，能组词的一并补 `compositionend`（安卓有的输入法不补发终态 input）。
> 顺手修了一处**真的会挤输入框**的布局：周边 `.shop-line1` 里「找到 N 件」打字时位数变小（「20」→「2」），
> `.shop-resultline` 是 `flex:0 0 auto`、输入框是 `flex:1`，输入框宽度跟着变（实测 270.8→276.7）；改成结果区固定 90px、
> 计数格 62px＋`tabular-nums`，两态恒为 259.7。CSS 改在 **v156 那条 `.shop-line1 .shop-resultline` 原地**（不另叠覆盖段）。
> 量具 `tools/_smoke_caret_all.cjs`（40 项，自起 8809）：同一台模拟 WebView（每次 input 后下一帧把光标甩到末尾）逐页跑
> 聊天输入／聊天搜索／红包金额／商场搜索／外卖搜索／状态·日程字卡库搜索／字卡库搜索／信箱搜索／占卜问句／牌意图鉴／周边搜索／自己调 CSS，
> 每处三判（第二字落光标处／聚焦框宽高不变／模拟甩光标确实发生）；缺页记 SKIP 不算红。
> 回归 0 FAIL：`_smoke_cx_caret`(15)／`_smoke_caret_all`(40)／`_smoke_box`(72)／`_smoke_shop`(61)／`_smoke_redpacket`(51)／`_smoke_takeout`(123)／
> `_smoke_status_groups`(59)／`_smoke_dl_lib`(56)／`_smoke_divine`(82)／`_smoke_custom_look`(19)／`_smoke_lib_search`(15)／`_smoke_mail_tools`(58)／
> `_smoke_page_polish`(39)／`_smoke_lang`(37)／`check-project`。`_smoke_spirit` 2 红＝并行会话的物种文案（拿旧代码对照跑也一模一样），不赖这一批。
> 复查过但没动：`#rpWish`／`#pkInput`／`#gm*`／stk 管理器那几格只读不随字改 DOM；range/color/file 类没有文字光标；
> 其余 `.focus()` 调用点都是「开面板/清空后请出来」的意图动作，不是点输入框时的二次聚焦。
> 发版 0.3.171／`?v=`＝112793，dist 与 android-app/www 已重出；交付 `序字卡_v0.3.171-native-release.apk`（4261KB，sha256 85b140ebc752）。量具对 **dist 产物**也跑过一遍（40/40），不是只测源码。

> ⚠ **2026-11-29 0.3.174（用户再问「还有类似问题吗」）——IME 回车这一层**：
> 第三层不是甩光标，是**组词时按回车被当成了确认**：安卓输入法选候选字会派 Enter，个别 WebView 报 `keyCode 229`。
> 原来只认 `e.key === 'Enter'` 就发送／跳转的有：聊天搜索 `#csQ`、今日留言 `#dmText`、外观→方案里改名那条 `inp`；
> 批量添加那枚 Ctrl+Enter 也没挡。统一加 `!e.isComposing && e.keyCode !== 229`
> （`#cxInput`／拍一拍那枚只补 229，原本已有 isComposing 闸），组词中回车不再提前发／跳／存，真回车全部照旧。
> 量具 `tools/_smoke_ime_enter.cjs`（10 项，自起 8813）：合成 keydown 钉 `isComposing`／`keyCode 229`，
> 三处验「组词回车什么都不发生／229 什么都不发生／真回车照旧发送或跳转」。
> `_smoke_caret_all.cjs` 补到 57 项：每处多加一条「聚焦不改盒子」（先量未聚焦、再量聚焦后），并把信纸 `#letterTxt` 纳入；全站仍 0 FAIL。
> 回归：`_smoke_daily_msg`(40)／`_smoke_profile_letter`(15)／`_smoke_profile_status`(32)／`_smoke_beauty_ext`(50)／
> `_smoke_lang`(37)／`_smoke_cx_caret`(15)／`_smoke_ime_enter`(10)／`_smoke_caret_all`(57)／`check-project` 全绿。
> 发版 0.3.174／`?v=`＝112796，dist 与 android-app/www 已重出；交付 `序字卡_v0.3.174-native-release.apk`（4262KB，sha256 d1c8724adc72）。`_smoke_caret_all`(57) 与 `_smoke_ime_enter`(10) 对 **dist 产物**也各跑一遍，全过。

> ⚠ **2026-11-28 夜间配色复查（用户：「帮我继续检查优化夜间模式的颜色」）——夜里的「纱」几乎不压暗、弹层会透字**：
> 先把体检做成量具 `tools/_probe_night_contrast.cjs`（`node tools/_probe_night_contrast.cjs`，`--day` 跑白天对照、`--only=a,b` 只跑几态）：
> 18 个状态（聊天有字／字卡库／信箱／占卜／联系人／抽字符／周边／展柜／经期／设置／记录／外观＋装扮页签／回复设置／提醒／免打扰／音效／通话／天气／开屏图／语言／存储／版本／屏幕适配／字卡库／日程库／搜索／联系人编辑／小窗／toast／抽屉）逐页算
> ① 文字 vs「逐级合成后的真实背景」的 WCAG 对比度（渐变按底色近似、照片跳过并标出）② 夜里亮度 >.5 且 >2000px² 的大亮块 ③ 半透大面（夜里会透出底字的嫌疑户）④ 边框与自身底同亮度的「看不见的线」⑤ 带色相的中性件（chroma≥18）。
> 结论：**对比度一条都不缺**（A=0；--text 三档在 #262626 上全部 ≥4.5:1，白天的 4 套主题也没动），夜里真正坏的是三件「深度」上的事，全部只动 themes.css／winter.css 的夜档变量，白天与冬季白昼一字未改：
> ① **弹层透字**：`--sheet-bg` 夜里是 `rgba(31,31,31,.97)`，白天 3% 的深字看不出、夜里 3% 的**浅字**在深底上最显眼——实拍天气面板能读出背后设置页的「字卡库／占卜／信箱」。夜档改成实色 `#1f1f1f`（雪夜 `#1a1a1a`，winter.css 那条成对改）。`.msg-menu`／`.confirm-box`／`.sheet-ft` 吃同一个令牌，一起收干净。
> ② **纱不压暗**：`--scrim:rgba(30,30,30,.42)` 压在 #262626 上几乎没效果（纱色 30 ≈ 底色 38），弹层与页面贴在一起；白天同一档把白页压到 ~0.4 亮度。夜档换纯黑并按「压暗比例」对齐白天：`--scrim:rgba(0,0,0,.58)`（页底→~0.41）、`--scrim-soft:rgba(0,0,0,.38)`（对齐白天的 .28）。
> ③ **回执条没形状**：`--scrim-toast` 白天是深墨底，夜里 32 vs 页底 38 ＝形状消失、只剩白字浮着。夜档提一档 `rgba(74,74,74,.96)`，白字仍 ≥8:1。**没做**：三枚主按钮 `.cta`（封寄／抽一枚／摆一件）夜里是 `--text` 近白实底（v154 定的「墨底纸字、夜里自动反过来」），量具把它列成亮块（L=.85）——这是**有意为之**，别顺手改灰；要改先问。
> 外观页那 6 枚色点是用户自己挑气泡色的真实色板（C 类提示），别按「带色相」去中性化。
> 判据：`_shots/night_audit2/night_weather_panel.png`（改前能读出行名／改后干净）、`night_toast.png`（pill 立得住）、`night_drawer.png`（黑纱把抽屉托出来）。回归 0 FAIL：`_smoke_night_dnd`(59)／`_smoke_drawer_tidy`(22)／`_probe_drawer_bg`（抽屉仍是 --solid 白／夜 #232323）／`check-project`（4 CSS／39 JS／资源版本 112759／0.3.143）。
> 一次性量具留在 `tools/` 里，以后夜里加任何「铺满一大片」的层（弹层、浮层、回执条），先跑一遍它。

> ⚠ **2026-11-28 v159（用户从「还能做什么优化」清单拍板「1 2 3 5 6」，并纠正第 4 项：「我放的是后台保活禁音音频应该不抢啊，要可以并行播放」）——通知对话化、保活降噪、快捷方式动态化、桌面小组件**：
> **① 通知对话样式**：无图片的文字消息从单行改走 `NotificationCompat.MessagingStyle`——`Person(name=title).setKey(cid)`、头像 `IconCompat.createWithBitmap`，同组消息各自成行、锁屏像一段对话、系统按条数报未读；**图片消息仍走 BigPictureStyle**（看图比读行重要，两者不并存）。⚠ 回完/拍完/晚点回从「只收那一条」升级成 `XzNotifier.cancelGroup(ctx,cid)` 收整组；摘要那枚也一起撤。⚠ `cancelGroup` **只删 `g_<cid>` 成员表，保留 `p_<cid>` 快照**——「晚点回」的闹钟到点还要读快照重发，顺手删了那条就再也不响。
> **② 保活降噪 + 音频并行**：`XzKeepAliveService` 渠道 id 换 `xuzika_keepalive_min`（IMPORTANCE_LOW→**MIN**，渠道 immutable 只能换 id）＋ `deleteNotificationChannel(CHANNEL_ID_OLD)` 清旧尸，常驻通知沉到列表底。⚠ **用户明确不要抢音频焦点**：`js/keepalive.js` 从 `<audio>` 元素换成**独立 AudioContext（WebAudio）**循环近无声 buffer（交替 ±0.0005，真非零才占设备、听感为零）——HTMLMediaElement 在安卓 WebView 会请求 transient focus 把别人的歌 duck 掉，WebAudio **不请求焦点、天然并行**；MediaSession 那层随 `<audio>` 退场（桌面也不再多一条媒体卡）。仍不碰 sound.js 的 AudioContext 单例。量具 `_smoke_notify_switches` 的 Audio mock 同步换成 AudioContext mock（start/stop 计数替 play/pause）。
> **③ 动态快捷方式**：走 `MainActivity.setShortcuts(json)` → `ShortcutManager.setDynamicShortcuts`，网页 `XZ.apkShortcutsSync` 按各会话最后一条消息时间取最近 4 位推 `{label:'回给 '+name, cid}`；**参数挂 data URI** `xuzika://shortcut?compose=1&cid=…`（shortcuts.xml 的 `<intent>` 不能写 extra），MainActivity 解析 cid → `XZ.switchContact(c)` → go('chuanxun') → interval 等 `XZ.cxFocusInput` 出现再聚焦（不排固定等待）。静态四枚留作装完没跑过网页时的兜底，动态排前。core 的 `switchContact` 每次切人喊一声，网页侧 5 秒节流，boot 再 force 推一次。
> **④ 桌面小组件（新）**：`XzWidgetProvider.java` + `res/layout/widget_chat.xml` + `res/xml/widget_chat_info.xml` + `widget_bg_day/night.xml` + Manifest receiver。RemoteViews 只认 XML，代码搭不了；`updatePeriodMs=0` 不轮询，网页 `XZAndroid.widgetSync(json)` 推 `{cid,name,last,unread,night}` → 存 prefs（`xzk_widget`）→ `AppWidgetManager.updateAppWidget`，系统重建/开机 `onUpdate` 从 prefs 读兜底，夜昼换 drawable 资源（`setBackgroundColor` 会把圆角填方）。点整块卡走 `EXTRA_CID` 直达那位。网页挂点：`notify.send` 的 hidden 分支推 unread=1、`switchContact` 经 `XZ.apkWidgetSeen` 清零、boot 900ms 刷一次。进程死了桌面停在最后一句，开 app 第一拍接上。
> **⑤ 清单第 6 项不用做**：`_smoke_mobile_touch_install` 复跑 **12 PASS / 0 FAIL**——那 2 条红已被并行会话修掉，别再按旧记录动手。
> ⚠ 量具：`_smoke_apk_quick_reply` 加 4 条静态断言（MessagingStyle/Person/清整组/快照保留）＝38；`_smoke_apk_keepon_float` 加 A13–A19 静态（快捷方式桥/widget 三件套/保活 MIN/WebAudio）＋ E 段 mock 浏览器（推快捷方式与节流、widget 载荷与 seen 清零）＝38；`_smoke_notify_switches` 91（换 AudioContext mock）全绿；`_smoke_apk_safearea` 103 全绿（此前 E2 三条红由通话线自己修掉）。`_smoke_apk_quick_reply` 的 C4 只钉「回话补出来了」——到点那轮顺带排下一轮是合法的，把 `cxReplyAt` 恒 null 当硬断言会偶发红。**6 不做了。**
> 发版 0.3.145／`?v=`＝112762（并行会话已抬到 0.3.144/112761，本支接着往上）。

> ⚠ **2026-11-28 字卡库搜索修（用户报「字卡库无法搜索字卡」）——病根是安卓输入法收尾那一下，不是搜索逻辑**：
> 桌面全链路实测 14 项全过（点搜索钮→显形聚焦→真实键入→结果＋高亮→反向空态→清空），搜索逻辑本身没病。真因在 `keepCaret` 的 composing 闸：input 回调包在 `XZ.keepCaret(inp, fn, e.isComposing)` 里，组词期间整段不跑（防「打字甩光标」，ask.js 病历）。桌面浏览器候选字落定后会**补发一次 input**（isComposing=false）所以桌面全好；**安卓 WebView 不少输入法不补发**（或终态 input 仍 isComposing=true）——搜索词永远进不了状态，「打了字、搜索没反应」。ask.js 稿纸 2026-11-26 已踩过并修过（compositionend 兜底），同款病共四处全漏：字卡库搜索框（主诉）、信箱搜索 `#ltQ`、写信草稿 `#letterTxt`（草稿丢最后一词）、占卜问句框（question 没更新时 blur 那行 `askEl.value = question` 回滚会把刚打的字整段丢掉，加重伤害）。修法＝ask.js 同款成对监听：compositionend 里 `XZ.keepCaret(inp, fn, false)` 再收一次；桌面补发 input 跑两遍无害（paint 幂等）。
> 量具 `tools/_smoke_lib_search.cjs`（15 项）：A 桌面正常路径（显形聚焦／真实键入／mark 高亮／反向空态／清空 ×／Esc）；B 安卓 IME 路径——`Input.imeSetComposition` 走真组词流（keepCaret 收到 isComposing=true 被闸住＝口径不变）＋**只派 compositionend 不派 input** 结果必须刷新（这就是「安卓不补发」机型的行为）；C 信箱同款；D 繁體模式打繁体词「睡覺」→ norm 反查命中简体原文＋高亮（⚠ 断言收简繁两档：显示层会把结果行转成繁体，别拿简体正则硬钉）。⚠ 量具坑三条：① 冷启动 hash 会被 boot 抹回 home，要先落 home 再站内切（老坑重踩）；② 繁體 reload 用 `Page.navigate` 到同 URL+hash 是**同文档导航**，boot 不重跑、lang 不重 init——要加 `?_t=` cache-buster；③ 点任何东西前先等开屏退场——探针实抓「点击被 `.boot` 开屏层吃掉」（没退场时 pe=auto 全屏挡点击，elementFromPoint 命中 DIV.boot），等 `boot--out` + `pointer-events:none` 再点。
> 回归 0 FAIL：`_smoke_lib_search`(15)／`_smoke_seed_empty`(32)／`_smoke_ask_caret`(10)／`_smoke_divine`(82)／`_smoke_mail_tools`(58)／`_smoke_lang`(37)／`_smoke_dl_lib`(56)／`_smoke_status_groups`(59)／`check-project`。
> 发版 0.3.147／`?v=`＝112764（并行会话已抬 0.3.146/112763，本支接着往上），dist 与 android-app/www 已同步（`build-dist.cjs`＋`android-app/sync-web.mjs`；APK 读的是 www，不同步修丁就到不了用户手机）。一次性探针留在 `_scratch/xz_lib_search_probe.cjs`／`xz_lib_search_hit.cjs`。

> ⚠ **2026-11-28 v163（用户报「点击顶部联系人昵称后无法触发联系人马上发送消息了」＋「点击屏幕上的雪花要有互动音效」）**：
> **① 点昵称没反应＝可点区域没跟着 v156 一起长大，不是 JS 坏了**。v156 把名字与天气合成 `.cx-namecard`，
> 实心胶囊实测 67×42，而 `pointer-events:auto` 仍只在里面那行 38×15 的字上（`.cx-name.cs-on`）——
> 胶囊的左右/下内距全穿到 `chatList`（`_scratch/xz_nick_hit.cjs` 量过，点 padding 新增消息 0 条），
> 观众去点的正是胶囊。修法：`paintHero` 给 **`.cx-namecard` 一起挂 `.cs-on`**（开关 `csTriggerName` 关掉时整枚一起摘），
> click 监听搬到胶囊上（名字在它里面，事件照旧冒上来），`#cxWxChip` 那一下自己有声、JS 显式挡掉不重复触发；
> CSS 在 muse-views.css 末尾 **v163**：`.cx-namecard.cs-on{pointer-events:auto;cursor:pointer}`，形制/底色/字号一字未动。
> ⚠ 头像 `z-index:2` 压在上面，重叠那 7px 照旧归头像（点头像开主页）；
> ⚠ 量具不用 `el.click()` 充数——按 `elementFromPoint` ＋ `Input.dispatchMouseEvent` 真点内距（`_smoke_continue_say` 新增 [7]，31 项）。
> **② 雪花点一下**：雪在 `.atmo` 里（自身 `pointer-events:none`、还压在 `.vbody` 下面），单枚 `.flake` 永远收不到 click，
> 所以按**几何**判命中：`js/winter.js` 的 `onFlakeDown` 在 pointerdown 时量各片实时 rect（含 CSS transform 落点），
> 落进 **26px** 就算点中最近那片 → `XZ.sound.play('tap')`（跟按钮同一道总闸：静音/音量/「随天气」档，不另开一套音频）
> ＋ `XZ.haptic(4)` ＋ 在 `.flakes` 层里画一圈 `.flake-pop` 涟漪（winter.css 末尾 **v133**，只描线不填色，620ms 自收）。
> `FL_SKIP` 跳过按钮/链接/输入/`.msg-row`/`.msg-bubble`/`.pcard` 等：按钮有按钮自己那声、气泡是长按菜单的地盘。
> 探针口 `XZ.weather.flakeAt(x,y)`（量具不必自己算 rect）。雾/雨/雪光只有别的图层，`snowpiece(t)` 一挡就不生效。
> 回归：`_smoke_flake_tap`(**16**，含「空地不响／停雪不响／按钮上有雪也不响／静音早退」四条反向对照)／`_smoke_continue_say`(**31**)／
> `_smoke_wx_variants`(109)／`_smoke_tap_weather`(39)／`_smoke_mute`(23)／`_smoke_snow_theme`(36)／`_smoke_wx_bubble`(45)／`check-project` 全绿，0 FAIL。
> 截图 `_shots/_flake_tap_before.png`／`_flake_tap_pop.png`（涟漪）／`_namecard_on.png`（虚线标出可点区＝整枚胶囊）。
> 发版 0.3.148／`?v=`＝112765（shell-manifest.assetVersion 三处同改），dist 与 android-app/www 已同步。
> ⚠ 中途 `build-dist` 报 `ENOSPC`：C 盘满，`node tools/_cleanup_profiles.cjs 1` 清掉 271 个遗留 `%TEMP%\xz-*` 测试 profile（腾出 4.4G）后重建成功——量具被强杀时留着 profile，跑前先看看盘。

> ⚠ **2026-11-28 字卡库分类页签窄屏截断修（用户报「apk 字卡库 顶部分类文字会显示不全」）——缺口只有 2~4px，七枚全残**：
> 实测（`_scratch/xz_lib_cats_fit.cjs` 四档）：360dp 下「主字卡／颜文字／表情包／拍一拍」`scrollWidth` 超 `clientWidth` 1~2px，视觉上七枚全被 ellipsis 截成「主字…／颜文…／em…／表情…／图…／拍一…／语…」——flex 收缩把缺口分摊给了每一枚，没有一枚幸免；393/412/430 勉强不截但余量 1px。`.lib-cats` 注释里那条「横滚老坑」（后面的类被挤出屏，用户以为没有这两类）继续守着：**不横滚、不换行**（索引牌第二排没有「凸出上缘」可依）。修法就改基段一处：`gap 2→1`＋左右内距各收 1px（`5px 6px 6px→5px 5px 6px`）＋选中枚 `7px 8px 8px→6px 7px 7px`——360dp 最挤一手（选中枚带数字）总需求约 320→296，全档一起松出来。⚠ 没叠覆盖段（v72 教训）。量具 `tools/_smoke_lib_cats_fit.cjs`（12 项：360/393/412/430 四档 × 七枚在/零截断/无横溢）——**以后往 `.lib-cats` 加类别或动字号，先跑它**。体检截图 `_shots/lib_audit/_fit360_*.png`（脚本 `_scratch/xz_lib_audit.cjs`；截前 `document.getAnimations().forEach(a=>a.finish())` 收雪景，公告 `.hello` 3 秒自收，挡不住第二张）。
> 该轮同时盘点出字卡库优化候选（用户未拍板，先记）：① 搜索只在当前这本书里搜——搜不到时提示「另一本里有 N 条」＋一键切书续搜；② 组详情是视图内 state 不是路由，APK 系统返回键/顶栏返回都直接出字卡库（backnav.js 的 `step()` 只认 layerStack/出题面板/路由页），在组里按返回手势被扔回聊天页丢列表位置；③ 组详情添加框在卡片列表末尾，长列表要滚到底才能添话；④ 组列表行密度偏高（一屏 2 组余）。

> ⚠ **2026-11-28 v161（用户报「天气只能调整音量，无法关闭声音」，确认三处都要能关）——给三处天气声各补明确的关法**：
> 病根不是少一个开关，是**开关没被认出来是开关**：天气面板那枚原来叫「换天气时自动放」，
> 被读成「切天气才响一下」；音效设置里选了「随天气」后只有按钮音音量杆，没有单独关天气音的路。
> ① **按钮「随天气」音独立开关**：`DEFAULTS.tap` 加 `wxOn:true`（`settings.sounds` 整格在 load 白名单里，
>    老档缺键＝开，零迁移；`sounds()` 规整里显式 `o.wxOn = cur.wxOn !== false`）。音效设置里**只在 tap 选了 wx
>    且不是上传音频时**多一行 `.snd-wxrow`（`app.js` 的 `wxSwitchRow()`），关掉＝按钮回落「弹一下」**照常有声**，
>    只关掉天气音这一样——不是把整个按钮音哑掉。⚠ `playTap('wx')` 里先查 `tap.wxOn === false || !wxCfg().on`，
>    命中就 `wxTapRecord(false,0)` 后回落 `playTap('boing', gainScale)`；所以天气面板总闸关着时按钮也不再响天气音，
>    但按钮仍有「弹一下」。换音色时 `repaint()` 要跟着增删这行（别整块重写卡片，音量杆正在拖）。
> ② **天气面板总闸文案**：`#wxNoiseOn` 那行从「换天气时自动放」改成「**天气声音**」，小字明说
>    「关掉＝背景音、小牌短音、开屏天气音全停」；状态行 `visState`／`#wxNoiseSt` 的「背景音已关」同步改「天气声音已关」。
>    真值还是 `settings.wxNoise.on`，引擎一个字没动——它本来就管 `wxActive()`（背景音＋`wxStep` 小牌短音）与
>    `wxSplash` 开屏那一发，这轮只把文案说清楚。
> ③ **小牌提示**：`view-chuanxun.js` 的 `#cxWxChip` 在 `p.on === false` 时 title 改「天气声音已关，点一下不响」，
>    让人一眼看出这枚小牌归那枚总闸管。
> ⚠ 三处仍是白灰两色、零新增色相；CSS 末尾 **v161** 只给 `.snd-wxrow .k small` 钉 11px，复用 `.row` 骨架，
> DOM 钩子与 `xz:weather`／`xz:mute` 广播一个没动。
> 量具 `tools/_smoke_tap_weather.cjs` 升到 **39 PASS**（新增：总闸关着按钮回落弹一下／wxOn 关着回落且不碰背景音／
> wxOn 开回来真响／面板开关真点落盘与刷新记住／换回 boing 反向对照开关消失／天气面板文案断言）。
> 回归 8 支全绿：`_smoke_tap_weather`(39)／`_smoke_wx_noise`(52)／`_smoke_wx_variants`(109)／
> `_smoke_splash_sound`(15)／`_smoke_weather`(19)／`_smoke_mute`(23)／`_smoke_cx_top`(69)／
> `_smoke_boot_weather`(28)／`check-project`，0 FAIL。

> ⚠ **2026-11-28 v160（用户从清单拍板「1 2 3 4」）——锁屏隐私、小组件回话、未读清零、快捷方式收编**：
> **① 锁屏隐私三档**：`settings.notifyLock`＝`full`（默认）／`name`／`hidden`；设置页「消息提醒」里那枚 seg `#stNotifyLock` **只在 nativeNotify 为真时露出**（浏览器 Notification API 没有 visibility，别在桌面端画一个点了没反应的控件）。接线：`notify.js bg()` 的载荷带 `lock` → `native.js` 白名单透传 → `XzNotifier.setVisibility(visibility(lock))`（full=PUBLIC／name=PRIVATE＋一份只写抬头的 `setPublicVersion`／hidden=SECRET）；**摘要卡同样吃这一档**，否则子消息藏了摘要还摊着正文。⚠ 这三档只影响锁屏，下拉通知栏照样看得到。
> **② 小组件回话 + 2×2 大尺寸**：`widget_chat.xml` 加「回」钮（`R.id.widget_reply`）→ PendingIntent 直开 **QuickReplyActivity**（跟通知栏/悬浮小窗同一个小输入卡，不进 app）；`widget_chat_big.xml` 摆最近三句（最新在 `widget_last`，两行旧话走 `widget_line2/3`）。**单 provider 自适应**：`push()` 读 `AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH ≥250dp` 换大布局，`onAppWidgetOptionsChanged` 跟着换；不要为两种尺寸建两个 provider/两条 info。网页 `apkWidgetSync` 的 payload 多带 `lines`（次新＋再前，逐条 `liveTextOf` 后加「我：/TA：」），原生 `optJSONArray("lines")` 最多取三条。
> **③ 通知里回完话清桌面徽标**：以前只有 `switchContact` 那条 `apkWidgetSeen` 清零路径，回话走 BroadcastReceiver 不经过它，widget 就一直亮着未读；现在 `XZ.quickSay/quickPoke` 两个分支开头都调一次 `XZ.apkWidgetSeen(id)`（浏览器/老包空转）。
> **④ 快捷方式收编**：静态 `shortcuts.xml` 四枚→**两枚**（`reply` 通用兜底 + `letter` 功能兜底），strings 里 `sc_glyph/sc_divine` 一起删；动态仍按最近会话推**四枚全叫「回给 <名字>」**（`slice(0,4)` 没动）。长按菜单不再有「回一句 / 回给 X」并排的重复感。
> 量具：`_smoke_apk_quick_reply`38／`_smoke_apk_shortcuts_share`21（A1/A2/A3 改两枚口径＋A13–A15 隐私静态）／`_smoke_apk_keepon_float`43（A20/A21 静态 + E3 lines、E5 回话清徽标、E6/E7 隐私面板；mock 里补 `capacitorLocalNotifications` 才让 native.available 为真、隐私行才露）／`_smoke_notify_switches`91／`_smoke_native_notify_media`22／`_smoke_notify_group_avatar`9／`_smoke_notify_click`13／`_smoke_lang`37／`_probe_device_panel`56／`_smoke_apk_safearea`103／`_smoke_mobile_touch_install`12／`check-project` 全绿。发版 0.3.149／`?v=`＝112766（并行会话已抬到 0.3.148/112765，本支接着往上）。

> ⚠ **2026-11-28 字卡库四项优化（用户拍板「1 2 3 4」）——跨书搜索／组详情返回／添加框沉底／列表密度**：
> **① 跨书搜索**：`paintSearch` 只搜当前这本（公用/专属隔离），空态改成**看另一本**——对另一本跑同一条匹配（组名＋卡文，繁體模式同 norm 链路），有货就给一枚 `#libCross`「去「专属」那本搜（N 张字卡 · M 个组名）」，点了 `st.scope` 翻转、`st.q` 不动就地重搜。只在空态给指路，不到处写（v137 口径）。空态文案从「没有找到」改「这一本里没有…」——`_smoke_lib_search` 那条空态断言已同步改 `/这一本里没有/`，别改回去。
> **② 组详情返回**：组详情是视图内 state 不是路由，顶栏返回（`data-go` click）与安卓返回手势（backnav.js `step()` 只认 layerStack/出题面板/路由页）都直接出字卡库丢列表位置。两条路各接一头：顶栏 click 分叉里 `if (st.gid) { st.gid=null; paint(); return; }`；**新挂 `XZ.backIntercept`**——视图可注册一枚「有页内层返回撤层函数、没层返回 null」，backnav `step()` 排在路由判断**之前**查它（`canBack` 联动 `setCanBack`，系统手势有反应），view-cards mount 挂、unmount 摘（`XZ.backIntercept = null`）。⚠ 这是通用钩子，下一个「视图内多层」的页面（联系人主页之类）要用就照这个接法，别在 backnav 里硬编码页面名。
> **③ 添加框沉底**：`.lib-add` 从文档流末尾改 `position:sticky;bottom:0;z-index:2`＋`background:var(--bg)`＋上缘一根 `--edge-hair`（内容滚过不穿字；线只画这一根，是「这里是另一层」的转折）。`.vbody` 本就是滚动容器，sticky 直接有效；滚到底落在文档流原位。文本组的输入框与图/音组的「选图片／录一段」一起吃。
> **④ 列表密度**：`.lib-row` 上下内距 13→9、row-gap 3→2（stamped 首行让位 26→22），行高 71→62px，一屏 2 组余→3~4 组；**字号一个没动**（v156 底线 ≥11px 守住），只收呼吸。
> 量具 `tools/_smoke_lib_tidy.cjs`（14 项）：跨书三拍（空态＋指路钮文案带张数＋切书续搜保词）、返回四拍（组详情拦截有层／顶栏返回落列表不出页／列表态无层／backnav 源码序）、沉底三拍（sticky＋视口内＋底色非透明）、密度两拍（9px／2px）。回归全绿：`_smoke_lib_search`(15)／`_smoke_lib_cats_fit`(12)／`_smoke_apk_back`(25)／`_smoke_seed_empty`(32)／`_smoke_dl_lib`(56)／`check-project`，0 FAIL。
> 发版 0.3.153／`?v=`＝112770（并行会话已抬 0.3.152/112769 且把本支改动带进过一版产物，本支正式抬号重出），dist 与 android-app/www 已重出同步。

> ⚠ **2026-11-28 v161（用户：「不同联系人的通知声音就是可以设置不一样，要分开啊，因为是不同联系人，现在全站并没有把不同联系人独立分开」＋「6」）——按人分通知声音 + 小框发图/语音**：
> **① 按人分档**：`normContact` 登记 `notifyMode`（`''`＝跟随全局／`all`／`vibrate`／`silent`，老档缺键＝跟随全局）；`notify.js bg()` 的 payload `mode` 先读 `XZ.contact(cid).notifyMode`，空才落回 `settings.notifyMode`。原生 `XzNotifier.channelFor(ctx, mode, cid, name)` 按 **cid＋档**建独立渠道（`xzk_<hash>_a|v|s`，名字带「<TA名字>的消息」），渠道 importance 不可变所以**切档即删旧建新**：prefs `ch_<cid>` 记当前渠道 id，`deleteNotificationChannel(old)` 清尸；没 cid 的测试通知仍走全局三档。设置页「消息提醒」新增「每位联系人」卡（只在 nativeNotify 为真时露），每位四枚丸子：跟随全局/响铃＋震动/只震动/静音，写进 `contacts[i].notifyMode` 后 `XZ.save()`；群聊也算一位。
> **② 小框发图/语音**：通知上的 Action **不加新枚**（折叠态三枚已满），三件都收在回话小框 `QuickReplyActivity` 里：拍一拍 / 发张图（`ACTION_GET_CONTENT` → 读 Uri 字节转 dataURL，6MB 上限）/ 发段语音（`MediaRecorder` + `RECORD_AUDIO` 运行时权限，按钮切「停 · 发语音」，录完 `{data,dur}` JSON）。`XzBridge` 加 `OP_IMAGE/OP_VOICE` 两套 buildJs → 网页 `XZ.notify.quickImage/quickVoice` → core `XZ.quickImage/quickVoice` → 视图挂着走 `XZ.cxQuickImage/cxQuickVoice`（落库格式跟聊天页 sendPic／录音回调一致），没挂就先落库＋借 `cxReplyAt` 补回。⚠ **附件不进待办队列**：`queued()` 只认 reply/poke——几 MB 的 dataURL 塞 SharedPreferences 会撑坏，送不到就明说「打开 app 再发」。
> **③ 顺手修一个老 bug**：`XZ.media.put(key,val)` 原来 `idbSet(...).catch(...)` 成功后 resolve 空值，而三处调用方（聊天页录音、字卡库录音、本轮小框语音）全写 `then(function(key){ push(media:key) })`——语音消息的 `media` 一直是空串（录完存不进去）。改成 `.then(function(){ return key; })`，三处一起受益。
> 量具新增 `tools/_smoke_apk_per_contact.cjs`（16 项：白名单/载荷优先/按人渠道/切档删旧/面板四丸子/桥两口不排队/三钮；真浏览器：点「只震动」写这一位且不碰全局、刷新仍在、quickImage 落 kind:image、quickVoice 落 kind:voice 带 dur）；回归 `_smoke_apk_quick_reply`38／`_smoke_apk_shortcuts_share`21／`_smoke_apk_keepon_float`43／`_smoke_notify_switches`91／`_smoke_native_notify_media`22／`_smoke_notify_group_avatar`9／`_smoke_notify_click`13／`_smoke_lang`37／`_probe_device_panel`56／`_smoke_mobile_touch_install`12／`_smoke_media_size`20／`check-project` 全绿。`_smoke_apk_safearea` E2c/d/e 三条又红＝通话视频舞台线（并行会话正改那块，本支没碰通话文件），别在本支里追。发版 0.3.154／`?v=`＝112771。

> ⚠ **2026-11-28 v134 天气层「点一下」全族（用户先问「还有别的天气可以做什么互动音效和动画？」，回「1 2 3」拍板）——雪／雨（含雷雨·雨夹雪·雨后）／雪光／晴天**：
> **一层一个 dispatcher**：v133 那支只认雪花的 `onFlakeDown` 泛化成 `onAtmoDown`（winter.js），按 `current()` 分派——
> · **雪 / 小雪**：`.flakes .flake` 中心 26px（原样）；· **雨 / 雷雨 / 雨夹雪**：`.rainfall i` 中心 26px（雨丝 1px 宽，也按中心判）；
> · **雨后**：那两粒水珠是 `::before/::after`（量不到 rect），按写死的列位置 24% / 68% 判 x，±26px 内算碰到；
> · **雪光·夜里**：`.atmo-moon` 是 `inset:0` 的渐变层，按其声明算椭圆（中心 74%/6%、半轴 40%W/32%H）；
>   白天 `.atmo-moon` 是 `display:none`，退到 `.atmo-snowfield` 的矩形（雪地那一带）；
> · **晴天**：`.atmo-warm` 铺满整幅＝点空白就算；**停**：没有 `.atmo`，什么都不响应。
> 全部共用 `ATMO_SKIP`（按钮/链接/输入/`.msg-row`/`.msg-bubble`/`.pcard`…），点按钮有按钮自己那声、点气泡是长按菜单的地盘；
> 45ms 防重入闸；`XZ.haptic(4)`。
> **音统一走新出口 `XZ.sound.weatherTap(gain)`**：固定「随天气」那套音色（雨 2600Hz／雪 1700Hz 颗粒／晴天 3200Hz 走 `wxShot`），
> **不看用户给按钮音挑的哪档**（挑木叩也不该把踩雪变成木叩）；闸门一条不少：静音总闸、按钮音 `tap.on` 与 `vol`、
> 天气音总闸——`wxOn:false` 或背景音关着时**回落「弹一下」**（不哑，与 `playTap('wx')` 同口径）。
> 雷雨另掷 8%：`.atmo-flash` 一道白光（0.46s）＋ `XZ.sound.rumble(.55)`（60→38Hz 短正弦，峰值 .09，听感是「闷一下」不是炸雷；
> 同吃静音/`wxOn`/天气总闸）。⚠ v133 的雪花调用已从 `play('tap')` 换到 `weatherTap()`，量具跟着改。
> **CSS 在 winter.css 末尾 v134**：`.atmo-pop` 基类（`--w` 尺寸、`--px/--py` 落点）＋ `.atmo-rain`（扁椭圆，Y 压 .40）、
> `.atmo-drop`（玻璃正圆）、`.atmo-field`（雪地大环）、`.atmo-halo`（月晕软圆光）、`.atmo-star`（四芒）、`.atmo-sun`（光斑）、`.atmo-flash`。
> 颜色只用现成令牌：雨与玻璃 `--ice`（雨丝本来就是它）、雪与月 `--snow`、晴天 `--tint`＋`--edge-strong`——**零新增色相**。
> ⚠ **两条实拍教训**：① **纯白在浅灰页面上等于没按**（首轮 `rgba(255,255,255,.5)` 的光斑肉眼几乎看不见）→ 晴天光斑改「`--tint` 软圆盘＋`--edge-strong` 发丝环」，
> 亮页是一档淡灰、夜里 `--tint` 比底色亮一档就成了光圈，两档都认得出；② **四芒星别 `rotate(45deg)`**——斜着读成「×」，
> 靠在顶栏旁就像一枚关闭钮（首轮实拍），正十字才行，且两根线**两端淡出**（`linear-gradient`）才像光、不像加号。
> ⚠ **量具坑**：雨丝约 205px/s 在落，**落点必须每次现量**——拿旧坐标隔一百多毫秒再点，那根雨丝早飘出 26px（首轮雷雨两条红就这么来的）；
> 各反馈件 0.62~1.14s 自收，反向对照前要等它走完（否则把上一波算进来）。
> 量具 `tools/_smoke_atmo_tap.cjs`（**50 项**：雪/雨/雷雨打闪/雨后/雪光昼夜/晴天/停 + 四条反向对照 + 音闸；
> 页面里现挂 `__safe/__tap`，命中判据读 `XZ.weather.hitAt(x,y)` 不复制几何）。原 `_smoke_flake_tap.cjs` 已并入并删除。
> 截图 `_shots/_atmo_tap_{rain,storm,afterrain,field,moon,sun}.png`（脚本 `_scratch/xz_atmo_tap_shot.cjs`；截图前要摘掉开屏后 700ms 才落的 `.hello` 公告）。
> 回归 0 FAIL：`_smoke_atmo_tap`(50，含 dist 产物复跑)／`_smoke_snow_theme`(36)／`_smoke_wx_variants`(109)／`_smoke_tap_weather`(39)／
> `_smoke_mute`(23)／`_smoke_wx_bubble`(45)／`_smoke_weather`(19)／`check-project`。
> 发版 0.3.155／`?v=`＝112772（并行会话已抬到 0.3.154／112771，本支接着往上），dist 与 android-app/www 已同步。

> ⚠ **2026-11-28 天气不碰头像（用户：「天气不要影响头像」）**：删掉 `winter.css` 里 `.mav` 的白色外圈／光晕与 `.cx-ava` 的雪天覆盖；`themes.css` 新增 `--avatar-bg/--avatar-solid/--avatar-ink/--avatar-shadow/--avatar-shadow-sm`，消息头像与顶栏头像只吃这组专用值，夜间仍随 `data-theme` 切换，但不再被 `data-season`／`data-weather` 间接改色。量具 `_smoke_snow_theme` 增 6 条昼／夜／真实下雪对照（42/0）；资源号 112773，dist 与 android-app/www 已同步。

> ⚠ **2026-11-28 字卡库缺陷体检二轮（用户问「还有什么缺陷吗」）——实抓两处＋一处假警报，修二验一**：
> 体检探针 `_scratch/xz_lib_defect_scan.cjs`（滚动丢失／大组渲染／360 组详情／空态文案四项）：**W 假警报**——2000 张卡的组 paintGroup 全量铺 8ms，不需要虚拟滚动，别按「大组会卡」去优化；**M 假警报**——360dp 组详情组名/meta/设置钮全部放得下无横溢（截图 `_shots/lib_defect/_group_360.png`）。**两处实修**：
> ① **返回列表滚动位置丢失**（体检实抓：滚到 800 → 进组 → 返回 scrollTop=0——上一轮「返回回列表」带出的新伤，原来直接出页倒没这毛病）：`listScroll`＋`fromGroup` 两个 mount 闭包变量——列表行 click 记 `listScroll=bodyEl.scrollTop`＋置 `fromGroup`，`paintList` 末尾还位；**列表内重画（xz:data）保住此刻高度**（`to = fromGroup ? listScroll : bodyEl.scrollTop`），别拿旧值把用户刚滚的位置拉走；切书／跨书 `#libCross` 归零。⚠ **恢复要双补（keepCaret 同款：rAF＋setTimeout 120ms）**——innerHTML 重排后浏览器 scroll anchoring 会在布局时拉 scrollTop，只补一帧会被覆盖。⚠ 量具教训：断言别拿硬编码目标值对比——列表矮于目标滚动量时 `scrollTop=600` 被钳到 maxScroll（tidy 列表 14 行实测停在 324），**记实际值再比对**（`_smoke_lib_tidy` 第 5 节就是这么红的，不是代码病）。量具里造数据要记得**当前在哪本书**（前面小节把书切走了，造在公用书的组专属书看不见——第 5 节先点回公用 tab）。
> ② **两本书都搜不到的文案矛盾**：空态原句「可以换一个词，或到另一本书里找找」在**另一本也没有**时让人白跑。改成两分支：有跨书货「这一本里没有「X」——另一本里有，点下面去搜。」；两本都空「两本书里都没有「X」，可以换一个词再试。」——`_smoke_lib_search` 空态断言收两个分支 `/这一本里没有|两本书里都没有/`（那支量具的场景两本都空，走第二分支）。
> **顺手查掉的**：`type=search` 原生清除 × 早有 `::-webkit-search-cancel-button{display:none}`（muse-views.css 10655 行），安卓双 × 隐患不存在，别重复加。
> 量具：`_smoke_lib_tidy` 扩到 **15 项**（第 5 节滚动保留）；回归 `_smoke_lib_search`(15)／`_smoke_lib_cats_fit`(12)／`_smoke_seed_empty`(32)／`check-project` 全绿。
> 发版 0.3.156／`?v=`＝112774（并行会话已抬 0.3.155/112773，本支接着往上），dist 与 android-app/www 已重出同步。

> ⚠ **2026-11-28 v164（用户：「是默认没有开启天气的情况下，聊天背景和点击联系人顶部头像打开的页面，都很突兀，过于白了」）——默认底色压回灰档，宽屏壳补上 veil**：
> 病根两处叠加：① 常规档 `--bg` 还是 #f1f2f2（跟白纸只差 5%，整页读成「白」）；② 宽屏壳 `.app::before` 是**不透明重铺**「`--bg` ＋ 白天光 .55」——body 上那道 `--veil` 压暗层进不了壳内，宽屏屏内实测 ≈241（手机走 body ≈214），白卡浮不起来，聊天页与联系人主页（`.pf-card` 白卡＋页底同一副骨架）一起发白。
> **改**：① `--bg` 常 #f1f2f2→**#e9eaea**、冬 #eef0ef→**#e4e6e5**（白纸/底差拉到 9% 才读成「灰底白纸」）；`--msg-out-bg` 必须跟着压（常 **#e2e2e2**／冬 **#dfe1e0**，不然「我」的灰气泡贴到新底上看不出）；`--call-veil` 跟 `--bg`。② `.app::before` 补 `linear-gradient(180deg,var(--veil),var(--veil))` 与 body 同口径，白天光 .55→.32；冬 body 白光 .55/.3→**.25/.14**、`.atmo-cold` .58→**.30**、`.atmo-snowfield` .52→**.28**（这三层叠一起是「白雾夹灰」的来源）。③ 桌面 `--bg-2` 加深（常 **#c7c8c8**／冬 **#c5c7c6**）：屏内经 veil ≈208、桌面 ≈179，设备才读成「放在桌上亮着的屏」（原来桌面比屏暗得不够）。④ `SITE_DEFAULT.light.bg` 同步 #e9eaea；「我的气泡」选择器默认灰随 #e2e2e2。**夜档一个值没动**（用户报的是昼间「天气关着」那一档）。
> ⚠ 教训：**改底色要在两处同时算**——手机走 `body` 的层叠，宽屏走 `.app::before` 的不透明层；只改 token 不改 ::before，电脑上仍会白一档。判据只认渲染像素（`_scratch/xz_bg_probe.cjs`：窄 430／宽 700 两路，把截图塞回页面用 canvas 取色）。
> 实测（day-none）：聊天页窄屏 214→**207–209**、宽屏屏内 241→**208**、桌面 **179**；联系人主页白卡 252–254 浮在 207 上；雪档 ≈200–207，夜里 23–32 不变。
> 回归 0 FAIL：`_smoke_snow_theme`(42)／`_smoke_wx_bubble`(45)／`_smoke_beauty_ext`(50)／`_probe_drawer_bg`（抽屉 --solid 纯白口径不变）／`_probe_night_contrast`（3 条「待看」为原有项）／`check-project`。
> 截图 `_shots/probe/xzbg_{before,after}_{day-none,day-none-profile,day-none-wide,day-snow,night-snow}.png`。
> 发版 0.3.159／`?v=`＝112778（并行会话已发 0.3.158／112777，本支接着往上），dist 与 android-app/www 已重出同步。

> ⚠ **2026-11-28 v135/v136（用户从「还能怎么优化」清单回「1 2 3」）——补齐最后两档天气 + 名牌触点音 + 天气面板试听**：
> **① 风 / 雾接进 `onAtmoDown`**（winter.js）：这两档没有「一颗可点的小东西」——风是长线、雾是整片纱，
> 所以**整幅空白都算**（`.atmo` rect 内），风另记落点在左半还是右半（`dir = x < 中线 ? 1 : -1`）。
> · 风：`windGust()` 给 `.atmo` 挂 `is-gust` 0.98s ＋ `--gust-x=±48px`，`.rainfall` 与 `.atmo-windveil` 各走一段 0.9s keyframe；
>   另在落点那一侧生成 4 枚 `.atmo-gust` 短弧（`--gx` 是 ±1，用 `calc()` 算出扫向），到点自收；连点先摘 class 再重挂才重放。
> · 雾：落点一枚 `.atmo-wipe`（`--tint` 软圆盘＋`--edge-hair` 环，1.2s 散开再合拢）——**纯白在浅灰页上看不出「雾被擦开」**，
>   仍是 v134 晴天那课：用 `--tint`（夜档自动比底亮一档）。CSS 在 winter.css 末尾 **v135**。
> **② 点昵称要有触点音**：`.cx-namecard.cs-on` 加进 `sound.js` 的 `TAP_SEL`（开关关掉 `.cs-on` 被摘，自然不命中）；
> ⚠ 量具探针别挂 `tapVariant`——**普通按钮音走 `XZ.sound.play('tap')`，`tapVariant` 只管发送/开关/整行那几个特例**
>   （首轮挂错探针以为没声音，白排障半天）。`_smoke_continue_say` [7] 改成 spy `play('tap')`，33 项全绿。
> **③ 天气面板每档一枚 ♪**：`weatherTap(gain, type)` 第二参指定档位（内部 `wxTapAt()` 复用 `wxShot`，`wxTapRecord` 多收一个 key，
> 探针 `XZ.sound.probe().wxTap.key` 报的是刚放的那一档而非当前天气）；闸门与按钮音完全一致，`wxOn:false` 或天气总闸关着回落「弹一下」。
> 每格包成 `.wx-cell` 放**两枚并列真按钮**（不再在 `<button>` 里嵌 role=button，读屏/键盘都乱），老量具按 `#wxGrid button[data-wx="…"]` 照旧命中；
> ♪ 带 `data-tap-silent` 不补全局按钮音；**「停」那一档不挂 ♪**（没声音可放，不能摆一枚点了没反应的钮）。CSS 在 winter.css 末尾 **v136**。
> 量具 `_smoke_atmo_tap` 扩到 **66**（风：左右方向/四道弧/按钮跳过；雾：命中/涟漪/反向）、`_smoke_tap_weather` 扩到 **43**（10 枚 ♪／放雨声不切天气／无双击音）、
> `_smoke_continue_say`(33) 全绿。
> ⚠ **环境坑（真时钟过 23 点）**：新档按 ask 档弹「夜间免打扰」`.confirm` 盖住整屏点击——`_smoke_continue_say`／`_smoke_weather`／出图脚本
> 都加「先按『先不用』」这一步；不是代码坏，别去改判定窗口。并发跑量具偶发红，单独复跑即过。
> 截图 `_shots/_atmo_tap_{wind,fog}.png` 与 `_shots/_atmo_hear_panel.png`（出图脚本 `_scratch/xz_atmo_tap_shot.cjs`）。
> 回归 0 FAIL：`_smoke_atmo_tap`(66)／`_smoke_continue_say`(33)／`_smoke_tap_weather`(43)／`_smoke_wx_noise`(52)／`_smoke_weather`(19)／
> `_smoke_snow_theme`(36)／`_smoke_wx_variants`(109)／`_smoke_mute`(23)／`_smoke_wx_bubble`(45)／`check-project`，dist 产物复跑三支主量具同样全绿。
> 发版 0.3.160／`?v=`＝112779（并行会话已抬到 0.3.159／112778，本支接着往上），dist 与 android-app/www 已同步。

> ⚠ **2026-11-28 v165（用户连否两轮：「太灰了不好看，没有别的合适的颜色吗」→「感觉颜色太暗了啊，太暗沉，还不如原来的好看」）——颜色全部撤回，只留宽屏 veil 这一处结构修复；v164 的压色方案作废**：
> 上一轮把「过于白」误判成**底色 token** 的问题，压深 `--bg` 两档（常 #f1f2f2→#e9eaea、冬 #eef0ef→#e4e6e5），连带 `--msg-out-bg`／`--call-veil`／`--bg-2`／`SITE_DEFAULT`／气泡默认灰与冬档三处白光全部收档；还做了 11 档候选参考页（`_scratch/design/bg_spec.html`，每档一张上下文小样）——用户一档没选，明确「还不如原来的好看」。真因只有一处：**宽屏壳 `.app::before` 是不透明重铺**「`--bg` ＋ 白天光」，body 上的 `--veil` 压暗层进不了壳，宽屏实测 ≈241、手机 ≈214，白卡浮不起来。
> **本轮**：所有颜色 token 与白光层**逐项退回出厂值**——常 `--bg:#f1f2f2`／`--bg-2:#e5e6e6`／`--msg-out-bg:#e9e9e9`／`--call-veil:rgba(241,242,242,.88)`，冬 `--bg:#eef0ef`／`--bg-2:#e3e3e3`／`--msg-out-bg:#e7e9e8`，冬 body 天光 .55/.3、`.atmo-cold` .58、`.atmo-snowfield` .52，`SITE_DEFAULT.light.bg` #f1f2f2、气泡默认 #e9e9e9、`.pal-chip` fallback #f1f2f2；`.app::before` 白天光也退回 .55。**唯一保留**：`.app::before` 补的一行 `linear-gradient(180deg,var(--veil),var(--veil))`。
> 实测（`_scratch/xz_bg_probe.cjs` 标签 `revert`）：窄屏聊天页 214–216（＝改造前）、联系人主页白卡 252–253／底 214–215、宽屏屏内 214–218（原 241）、桌面 204–205；雪档与夜档未动。
> ⚠ 这一课：**先量两路渲染再动色**——手机走 `body` 层叠、宽屏走不透明 `.app::before`；用户说「白」时先跑 `xz_bg_probe` 对照两路，别一上来改 token。参考页留作色卡，本轮一档未采用。
> 回归 0 FAIL：`_smoke_snow_theme`(42)／`_smoke_wx_bubble`(45)／`check-project`。发版 0.3.161／`?v=`＝112780（并行会话已抬 0.3.160／112779，本支接着往上），dist 与 android-app/www 已重出同步。

> ⚠ **2026-11-28 v166（用户：「侧边栏底部点击设置里打开的页面，里面在设置里有的功能，这里不该显示」）——设置页收成只剩「这台设备」**：
> v152 定下的「设置＝侧边栏式全部功能目录（功能／这一位／这台设备三组）」被用户主动翻案；与侧边栏重复的两组整段删掉，只留设备组 15 行（音效／通话／MiniMax／消息提醒／聊天小窗／屏幕常亮／免打扰／天气／屏幕适配／开屏图片／语言／存储／版本／导出／导入）。页头 hint 改「只管这台机器上的事；功能与这一位都在侧边栏」，齿轮钮 `sub` 同步去掉「全部功能」。**同一个入口不在两处各留一条路**——功能与这一位仍从侧边栏进（其他功能 6 行／这一位 2 行／顶栏展柜·周边·抽字符），旧 click 分叉留着给别处/老快照按 data-k 叫，但目录不再摆那些行。
> ⚠ 消息提醒／免打扰／天气**留在设备组**：底栏图标只是快捷口，免打扰面板本来要长按 500ms 才出，目录那行点一下就开。别顺手把它们也删掉。
> 量具跟着改口径：`_probe_device_panel`（52 项：一组目录、反向对照无 fun/who 组与 11 个重复 data-k、抽屉行往返仍落设置、notify/dnd/weather 三行照测）；`_smoke_page_polish`（36 项，三条路由改从侧边栏那行进）；`_smoke_perm_center`（41 项，回复设置只从抽屉 `perm` 进）；`_smoke_group` 里 `ta` 恒 false 由「群收起」变成「整组退场」也仍过。回归 0 FAIL。dist 与 android-app/www 已同步。

> ⚠ **2026-11-28 v167（用户给了视频上方字幕横条截图：「悬浮小框要可以切换大小和模式，最好是先做我圈起来的大小，方便我看视频聊天」）——聊天小窗默认改字幕横条**：
> `XzChatFloat` 现在两种模式：**caption＝屏宽 94% 的深色字幕横条**，只显示最新一句、点整条开 `QuickReplyActivity`，没有头像/名字/按钮；**card＝原来的联系人小卡**，带头像、名字、未读、回与 ×。模式/尺寸由 `xuzika-chatfloat-mode`（caption/card）与 `xuzika-chatfloat-size`（small/medium/large）记本机，出厂 **caption + medium**；设置页「聊天小窗」两行 seg 可切。字幕三档＝34/42/52dp 高＋12/13.5/15sp；小卡三档＝250/286/326dp 宽。位置按 `模式_尺寸` 分开记，默认 top＝安全区＋50dp，可拖动。
> **后台恢复**：`visibilitychange` 切 hidden 时调 `XZ.apkFloatRefresh()`，用当前会话最后一句立即浮出来，不再等新消息；回前台仍 `chatFloatHide`。授权系统设置页用 `APK_FLOAT_SETTINGS` 抑制这次切后台的自动浮条，避免盖在授权页上；真实新消息仍走 `apkFloatSync`。隐私档继续只报「收到一条新消息」，不带头像。
> 量具 `_smoke_apk_keepon_float` 扩到 **58 项**（出厂字幕/标准、载荷 mode/size/safeTop、真点切档、当前句恢复、隐私与授权）；回归 `_smoke_apk_quick_reply`38／`_smoke_apk_per_contact`16／`_smoke_notify_switches`91／`_smoke_page_polish`36／`check-project` 全绿。发版 **0.3.162／`?v=`＝112781**，dist 与 android-app/www 已同步；正式签名 APK `C:\Users\Administrator\Desktop\序字卡_v0.3.162-native-release.apk`（4336832 bytes，sha256 `729b522d56ed`，v1/v2 签名验证通过）。

> ⚠ **2026-11-28 v167（用户回「4」＝回复设置页瘦身）——长页工具行，不重排任何一行**：
> 体检数据：这一页 **2.31 屏 / 56 行 / 60 枚按钮**（全站最长），就诊的「杂」是**找不到**而不是「东西太多」——
> 所以不动分组、不动行、不动任何开关 id 与 data，只在 `#pcSum` 下面加一条 `.pc-quick`（app.js 的 `openTaPanel` body 字符串里）：
> **四枚分组跳转**（聊天／信箱／TA 主动做的事／界面与其他）＋**一枚「展开全部／收起全部」**（靠右）。
> · 跳组：四张 `.pcard` 新增 `data-ta-group="0..3"`（只读钩子）；点 chip → `scrollIntoView({block:'start'})` ＋
>   给那一节挂现成的 `.sec-flash`（`@keyframes pcFlash`，v80 留下一直没用的一支）；900ms 自摘。
> · 收放：`syncFoldBtn()` 只数 `.ta-body.hidden`，点一下把整页 `.ta-body` 一起开/关、`.ta-row.open` 跟着走；
>   按钮文案随状态变；单行的手风琴点击后也调一次 `syncFoldBtn()`，**「同时只开一条」的旧口径不变**。
> ⚠ 状态仍**完全在 DOM**，没有新的持久变量、没有存档；`paint()` 只改文字与 checked、不会重画这一行；
>   路由重挂载时随面板 HTML 一起重建，不用额外保活。老量具按 `#pcSum` / `.ta-row[data-ta]` / `swId` 下钩全部照旧。
> CSS 在 muse-views.css 末尾 **v167**：跳组 chips 走 v135 的 A 簇（`--tint`＋`--edge-strong` 环）、
> 收放是动作走 B 簇（`--paper`＋微影＋`--edge-line` 环）——靠材质分开，零新增色相。
> 量具 `_smoke_perm_center` 扩到 **50 项**（四组名对齐／跳组闪色自收／展开 21 条／收回／手风琴互斥不坏），
> dist 产物复跑同样 50/0。回归 0 FAIL：`_probe_device_panel`(52)／`_smoke_page_polish`(36)／`_smoke_continue_say`(33)／
> `_smoke_minimax`(27)／`_smoke_call`(221)／`_smoke_takeout_auto`(32)／`_smoke_group_proactive`(34)／
> `_smoke_ta_gender`(19)／`check-project`。
> ⚠ **23 点问询又挡了一支**：`_smoke_group_proactive` 也在真点击前先按「先不用」关掉 `.confirm`（前几支已经这么改过）；
> 并发跑量具偶发红，单独复跑就过。截图 `_shots/_reply_nav_{top,expanded}.png`（脚本 `_scratch/xz_reply_nav_shot.cjs`；
> 冷启动 hash 会被 boot 抹回 home，先落 `#/home`、等开屏退场，再 `XZ.go('ta')`）。
> 发版 0.3.163／`?v=`＝112782（并行会话已抬到 0.3.162／112781，本支接着往上），dist 与 android-app/www 已同步。

> ⚠ **2026-11-28 v168（用户：「悬浮小框不一定是这个大小，需要可以自由调整」）——聊天小窗加右下角自由缩放**：
> `XzChatFloat` 两种模式都新增 `ResizeGrip` 斜线把手，拖右下角可分别调宽、高；字幕最小 160×30dp、最大屏宽减 12dp／屏高减 24dp，小卡最小 220×52dp。字幕字号随高度走（11~24sp），小卡头像／名字／留言／回钮随宽度走，避免只拉空白。自定义尺寸写 `xzk_chatfloat` 的 `custom_caption`／`custom_card`，两种模式各记一份；设置里点小／标准／大会先调 `chatFloatResetSize(mode)` 清掉手调尺寸，再恢复预设。
> 量具 `_smoke_apk_keepon_float` 扩到 **60 项**（A28 静态守把手／边界／分模式记忆，B3f/B5c 守预设清手调，D2 守无桥空转）；`check-project` 全绿。正式签名 APK `C:\Users\Administrator\Desktop\序字卡_v0.3.164-native-release.apk`（4342455 bytes，sha256 `fc6930a38e22`，v1/v2 验证通过），dist 与 android-app/www 已同步。

> ⚠ **2026-11-29 v169（用户：「帮我做，这个悬浮框回不了消息啊」）——悬浮回话确认链补完整**：
> 原生 `XzBridge` 已改为 opId＋quickAck：文本待办和附件文件都等网页落库并 `XZ.flush()` 成功后才确认清理；失败保留待发，重试靠消息 id 幂等。网页 `notify.quickSay/quickPoke/quickImage/quickVoice` 必须把第三参 opId 透传给 core，core 的 `quickCommit/quickAck` 再调 `XZAndroid.quickAck`；`quickVoice` 降级分支误返 false 也已收成 true。`QuickReplyActivity` 只显示“正在发送”，最终回执由原生 ACK 出，不再提前谎报成功。
> 量具 `_smoke_apk_quick_reply` **43 项**（ACK true/false、同 opId 不重复、降级也确认）、`_smoke_apk_per_contact`16／`_smoke_apk_keepon_float`60／`check-project` 全绿。正式签名 APK `C:\Users\Administrator\Desktop\序字卡_v0.3.166-native-release.apk`（4349446 bytes，sha256 `e1c831631ac1`，v1/v2 验证通过），dist 与 android-app/www 已同步。

> ⚠ **2026-11-29（用户报「在设置里打开【屏幕适配】没有实时预览」）——面板顶上加一张缩略示意屏**：
> 从设置进这一页时背后没有聊天页可看，原来滑杆改完只能凭数字猜。现在 `XZ.openScreenFit` 的 body 顶上多一张 `.sf-preview-card`：一张按真聊天页比例缩着的 `.sfp-screen`（顶栏＋气泡＋底栏面板格＋输入行），顶栏随「顶栏上下位置」上下挪（`--sfp-top`，顶栏 px 按屏高比例换算）、随「隐藏顶栏」收起并露 ⌄，面板格随「面板高度」长高变矮（`--sfp-pan`，vh 直接拿百分数），APK 的「显示系统状态栏」给一条 `.sfp-status`。
> `paintPv()` 只读同一份真值（`XZ.cxTopShift`／`cxHeroHide`／`cxPanelH`），滑杆仍走原来的落账口，**没另存一份账、没动判定点与量具钩子**。⚠ 预览里**不留 CSS 过渡**：拖杆要手到眼到，80ms 缓动反而像慢半拍；示意屏里的东西全 `pointer-events:none` + `aria-hidden`，只是照片。
> ⚠ 直接从 `#/settings` 进来时 `view-chuanxun.js` 可能还没取（三支 `XZ.cx*` 读写口都还不在），`onReady` 里按需 `XZ.preloadRoute('home')`，落地后仅重画预览——不再让滑杆静默失效。
> CSS 在 muse-views.css 末尾 **v169**。量具 `tools/_probe_screen_fit_preview.cjs`（17 项：预览在 DOM／三处联动／落账口不变／回默认）；回归 `_smoke_page_polish`(36)／`_probe_device_panel`(52)／`_smoke_drawer_tidy`(22)／`_smoke_ta_gender`(19)／`check-project`，0 FAIL。发版 0.3.168／`?v=`＝112790，dist 与 android-app/www 已同步。

> ⚠ **2026-11-29（用户：「还有什么缺预览，比如美化里，还要都有【边看边调】可以参考 mochi」）——美化补活预览＋底部调色条**：
> 体检结论：v152 曾以「改的不是气泡、摆着白占 174px」为由，把 `openBeautySettings(sub)` 的预览只留给 `bub`——**这条口径本轮被用户翻案**；「页面／壁纸／自己调」改的也是真聊天页，不该空着手调滑杆。现在 `lk-pv` 在 `bub/page/bg/user` 都摊，并且 `position:sticky;top:0`，滚过 40px 由 `onScroll` 挂 `.is-mini` 收成一条，边看边调不挡手。⚠ v152「预览只在聊天」那句注释已就地改写，`_smoke_drawer_tidy` 里那条「页面无 `#lkPv`」的反向断言同步改回正向。
> **边看边调抽屉**：`XZ.openLiveLook()`（app.js，入口 `#lkLive` 在美化页 `.lk-top` 最前，照 mochi「聊天在上、控件在下」）。点开＝收设置层＋`XZ.go('home')`，在 `document.body` 挂 `#xzLiveDock`（**不挂 #app**：路由切页只换页壳动不到它）。`position:fixed;bottom:base+lift`、`max-height:44vh`、半透明纸＋发丝边；标题行 `pointerdown/move/up` 上下拖让位（封顶屏高 60%，松手近底吸附）、「收起」只留标题、`✕` 关掉。三段＝气泡（我/TA 底色＋字号/内距/圆角/透明度）／栏位（顶栏·输入栏透明、发送键色、壁纸三项）／屏幕（顶栏位置＋面板高度，走 `XZ.cxTopShiftSet`/`cxPanelSet` 同一份本机账）。滑杆 `input` 即写即生效、双击回随主题（`null`），色点 ↺ 同理；**不在抽屉里另存一份账**，判定点没挪。
> ⚠ 抽屉控件写的是 `settings.look`（`XZ.lookSet(cid,scope,g,patch)`＋`XZ.applyLook(cid)`），跟美化页一一对应；设备轴走 `dev` 支单独判，别混进 look。范围跟随美化页那枚 `#lkScope`（'one' 时只写这位）。
> CSS 在 muse-views.css 末尾 **v170**（`.lk-live-btn`／`.lk-pv.is-mini`／`.xz-live-dock`／`.xzl-*`）。量具 `tools/_probe_live_adjust.cjs`（20 项）；回归 `_smoke_drawer_tidy`(22，断言已翻)／`_smoke_beauty_tabs`(28)／`_smoke_beauty_ext`(50)／`_smoke_custom_look`(19)／`_smoke_snow_theme`(42)／`_smoke_page_polish`(39)／`_probe_screen_fit_preview`(17)，0 FAIL。发版 0.3.170／`?v=`＝112792。
> **仍未补预览的**（本轮没动，按价值再排）：通话设置、夜间免打扰三档、聊天小窗、装扮权限的头像/昵称页、回复设置里大半概率行——这些改的不是画面参数，要不要补要看用户还要不要继续。

> ⚠ **2026-11-29 v171（用户回「1 2 3」）——长页工具行外推 ＋ 版式量具转正 ＋ 备份轻提醒**：
> **① 外观页跳组（路由页）**：`ViewAppearance.mount` 的 `tabsHTML` 后面挂一条 `#apQuick`（**在 `#paneBd` 之外**——
> `paneOpen` 每次切页签都整块重写 `#paneBd`，塞进去必丢）。`buildApQuick()` 从**当前页签可见**的
> `.lk-pane:not([hidden]) .lk-sec / .pane-host .pcard-hd / .dm-sec` 现查节标题，去重、最多八枚；
> 点击 `scrollIntoView` ＋复用 `.sec-flash`；切页签后 80ms 再重取；没有节标题整条 `hidden`。
> ⚠ 只做在路由页，**老弹层口 `XZ.openAppearance()` 没有这条**（tabbedSheet 每次重建 .ov，量具直调走那条路，别去动）。
> ⚠ 设置页**不做**跳组：v161 已把「功能／这一位」两组并入侧边栏，现在只剩 1 组、1.17 屏／16 行
> （旧文档写三组是过期注释），加一枚 chip＝摆设；那页改由第 ③ 项承载。
> **② 版式量具转正**：`_scratch/xz_page_audit.cjs` 提为 `tools/_smoke_page_layout.cjs`，自己起 8795（可用 `XZ_AUDIT_PORT` 改），
> `XZ_AUDIT_SHOT=1` 才出图。钉三条：正文/标签 ≥11px（只有 `font-family` 落在 monospace 栈且 ≥9.5px 的小戳例外）；
> 右缘超视口的元素必须落在 `overflow-x:auto/scroll/hidden` 祖先里（`.bx-tags/.shop-cats` 的横滚胶囊合法）；
> 超过 2 屏的页必须有分组/跳组控件（`.pc-quick/.pc-tabs/.mc-tags`）。**30 项全绿**——超 2 屏的只有 `#/ta`，它已有 v167 工具行。
> **③ 备份轻提醒**：根级 `lastExportAt:0`（core.js defaults），load 里照 `mailNextAt` 那条**验数再接回**（脏字符串不进）；
> `XZ.openExportData` 在抓 payload **之前**写 `Date.now()` 并 `XZ.flush()`（导出包、本机档、落盘三处一致）；
> `ViewSettings.mount` 出一行静态 `.st-backup`：没导出过→「换机或清掉浏览器数据会丢」，≥14 天→「已经 N 天没备份了」，
> 否则只报「上次导出 11.29 01:37」（复用 `stWhen`）；导出那行 `.dl small` 追加「· 上次 …」。
> ⚠ 不新增 `.dv-row`（`_probe_device_panel` 钉着 `data-k` 集合、顺序、`.dv-go` 数、`.dv-info===0`），不弹窗、不另开 localStorage 键
> （`_smoke_storage_p0` 钉着键清单）。CSS 在 muse-views.css 末尾 **v171**：`.pane-page > .pc-quick`、
> `.st-backup[data-backup=never|old]` 只提一档 `--text-2`，零新增色相。
> 回归 0 FAIL：`_smoke_page_polish`(39)／`_probe_device_panel`(57)／`_smoke_deco_batch`(28)／`_smoke_page_layout`(30)／
> `_smoke_drawer_tidy`／`_smoke_beauty_tabs`／`_smoke_beauty_ext`／`_smoke_group`(42)／`_smoke_import_atomic`／
> `_smoke_mail_tools`(58)／`_smoke_storage_p0`／`check-project`；dist 产物上三支主量具同样全绿。
> ⚠ **环境坑**：8766 的 http.server 是外部起的，进程被回收后依赖它的量具会报「XZ is not defined / 页面没挂起来」——
> 先 `curl http://127.0.0.1:8766/index.html` 确认 200 再判红；`_smoke_group` 另加了 CDP 附加后的挂起等待。
> 截图 `_shots/audit2/_appearance_route_chat.png`（路由页跳组钮在页签下方）、`_shots/audit2/_settings.png`（备份提醒那行）。
> 发版 0.3.172／`?v=`＝112794（并行会话已抬到 0.3.171／112793，本支接着往上），dist 与 android-app/www 已同步。

> ⚠ **2026-11-29 v172（用户：「美化缺少上传通话背景图片」）——通话背景有自己那张图了**：
> 病根不是没有图层：通话层本来就有 `.call-bg`（`view-chuanxun.js` 的 `openSession` 里那枚），
> 但它只蹭全局 `pics().chuanxun`（「聊天的图」），而且 CSS 只有 `.call-ov[data-kind="video"] .call-bg{opacity:.42}`——
> **语音档恒 0**，美化里也没有任何上传口。这轮只补「一张图 + 一个入口」，不动通话逻辑。
> **数据**：`settings.look.callbg = { key, inline }`（`idb:` 字节进 IDB，跟壁纸同一条 `XZ.media.putData`），
> `callbg` 加进 `LOOK_GROUPS` ⇒ 按人覆盖（`lookByCid[cid].callbg`）、方案快照、读写全走 `lookOf/lookSet`；
> ⚠ `beautyClean` 里整组丢掉 `callbg`——本机 IDB 钥匙换台机器对不上（跟 `bg.gallery` 数组同口径），
> 本机存的方案仍由 `beautyApply` 原样还原。换图/清除时 `dropCbKey` 销旧字节；
> **全局那把钥匙也在用时别销**（「只改这一位」清掉的是覆盖，不是大家的图）。
> **落点**：`XZ.applyCallPic()`（core.js，紧挨 `applyChatPic`）把钥匙换成 `--callbg-img` 挂到 html 上并置
> `data-callbg="user"`；`applyLook` 与 boot 两处都调它。CSS 在 muse-views.css 末尾 **v172**：
> `.call-bg{background-image:var(--callbg-img,var(--call-pic,none))}`——**不新建图层**，
> 没传就照旧回落旧图；`html[data-callbg="user"] .call-ov .call-bg{opacity:.34}`、视频档 `.48`
> （带 html 属性才压得过原来那条 (0,3,0) 的视频规则）。语音档也亮，但比视频淡一档，字仍压在 `.call-scrim` 上。
> **入口**：`openBeautySettings('page')` 的 `bg` 那一块末尾（外观 → 页面 → 背景）：节标题＋缩略图＋× 清除＋
> `input#lkCallBgUp`（image/*，一次一张）；`paintCallBg()` 跟壁纸图库同一套 `XZ.media.url` 显图。
> ⚠ 白灰两色零新增色相，DOM 钩子只用新 id，老量具一个没改。
> 量具 `tools/_smoke_call_bg.cjs`（24 项：出厂回落／语音档真的亮／真选图落 IDB／清除销字节／旧 `--call-pic` 回落／按人覆盖／导出清洗；截图 `_shots/_callbg_{appearance,voice}.png`）；
> 回归 `check-project`／`_smoke_beauty_tabs`(28)／`_smoke_beauty_ext`(50)／`_smoke_call`(221)／`_smoke_drawer_tidy`(22)／
> `_smoke_page_polish`(39)／`_probe_live_adjust`(20)，0 FAIL。发版随并行会话一起到 0.3.174／`?v=`＝112796（本支 changelog 条目在 0.3.173），dist／android-app/www／assets/public 已同步。

> ⚠ **2026-11-29（用户「都要优化」）——把剩下的预览缺口一并补上**：
> **① 边看边调扩到六段**：抽屉 `#xzLiveDock` 从三段（气泡/栏位/屏幕）扩到六段（＋主题/横幅/装扮）。通用入口 `liveBtnHTML(k)` + `wireLiveBtn(bd)` 放在 `XZ.openLiveLook` 前面；`XZ.openSiteTheme`/`openFgBeauty`/`openDecoPanel`/`openScreenFit` 的 body 顶上各挂一枚 `.xzl-entry`，`data-live` 点名起始段（`XZ.openLiveLook(startSec)`）。⚠ 主题那几项写的是**真账**：饱和度／主色／落点必须写 `rootLook()`（全局 `settings.look` 或 scope='one' 的 `lookByCid[cid]`），不能改 `XZ.lookOf()` 的合并副本（改了不落盘）——本轮踩过一次，量具才抓出来。横幅四组走 `swatches()` + `settings.look[fg*]` + `applyLook`；装扮走 `decoCfg/decoOf/decoChange`，不混 lookSet。CSS 在 v172（`#xzlSec` 横滚、`.xzl-seg/.xzl-swrow/.xzl-num/.xzl-act/.xzl-entry`）。
> **② 三处新预览**：`openCallSettings` 的 `#ckPv` 照 `pickOutcome`（四档按权重归一、全 0 回 60/15/15/10）＋接通过程判定点报现值——`body()` 每次 `paint()` 重画，预览自带跟着变；`openNightPanel` 的 `#stNightPv` 照 `nightCfg/nightOn` 三档原文，`paint()` 里 `innerHTML = nightPreview()`；`openChatFloatPanel` 的 `#cfMock` 照 `XzChatFloat.java` 真 dp 缩着画（字幕高 34/42/52dp、小卡宽 250/286/326dp），`paint()` 换 `cf-mock--<mode> cf-mock--<size>` 类名。CSS 在 v173。⚠ 都是**只报真值、不另存账**；文字预览不许编假画面。
> 量具 `_probe_live_adjust` 扩到 **34 项**（六段控件／主题横幅装扮写入／四个入口落对段／三处新预览）。回归 `_smoke_call`(221)／`_smoke_night_dnd`(59)／`_smoke_apk_keepon_float`(62)／`_smoke_drawer_tidy`(22)／`_smoke_beauty_tabs`(28)／`_smoke_beauty_ext`(50)／`_smoke_custom_look`(19)／`_smoke_snow_theme`(42)／`_smoke_page_polish`(39)／`_probe_screen_fit_preview`(17)／`check-project`，0 FAIL。发版 0.3.176／`?v=`＝112799。

> ⚠ **2026-11-29 v178（用户：「默认背景颜色还是太黑了，我喜欢白的，怎么优化，帮我做 html 参考」→ 拍板「默认近白微纱 · 推荐，但要可以用户自己调整」）**——真因是**墨纱不是底色**，把纱作为主开关：
> 参考稿 `_scratch/design/bg_white_spec.html`（渲图 `bg_white_spec.png`，脚本 `shot_bg_white_spec.cjs`）：① 层叠公式（底＋10% 墨纱＝渲出 rgb(217,219,218) 中灰＝「太黑」真因）；② 7 档候选色板；③ 每档放进真聊天页骨架看白卡浮不浮；④ 两个旋钮实时调。上一版 `bg_spec.html` 只换底色不动纱，每档渲出还是 208～221，所以「还是太黑」——**别再只调底色**。
> **出厂**：日间 `--bg:#f8f9f8`、`--veil:rgba(26,28,30,.02)`（`themes.css`），冬季同名三行 `--bg:#f8f9f8`/`--veil:rgba(28,30,32,.02)`/`--bg-2:#eceeed`（`winter.css`，出厂季节＝winter，这处不改等于没改）；`--bg-2` 桌面桌色一并抬亮。夜间两处**一个值没动**（`#262626`／冬季 `#232323`、纱 .55）。
> **自调**：`ext.bgLum`（235–255 灰阶）→ `--bg`/`--bg-2`，`ext.veilPct`（0–14）→ `--veil`，写进同一份 `settings.look`（支持按人/全局 scope）。入口两处同一格：「外观 → 页」顶端「底色」两张 rangeRow（`_smoke_beauty_ext` 照 `.lk-range[data-rk]` 下钩），「边看边调 → 主题」两根 slider（`_probe_live_adjust` 滑杆数 13→**15**）。
> ⚠ `applyLook` 那段 override 的三条规矩：① **只在白天写**（`if (!night)`）——夜间深底深纱是另一档，滑杆不碰（用户口径「夜间不动」）；② `--bg` **有值才写、不写 null**——清掉时让 `applySitePalette` 那步先 removeProperty 再落回 CSS 出厂/成套配色，不能把配色连根抹掉；③ 写 **hex 不写 rgb()**——`syncThemeColor` 与 APK 状态栏染色都按 `#rrggbb` 读。切到夜里白天写下的内联 `--bg` 由 `applySitePalette` 每次先 remove 自动清掉。
> ⚠ `SITE_DEFAULT.light.bg`（app.js 成套配色「原生」档与小样起点）同步改 `#f8f9f8`，否则自由取色一进去就跳回旧灰。白卡仍是纯白 `--paper` ＋ `--shadow`/`--edge-hair`，底色到近白仍浮得起；零新增色相。
> 量具 `tools/_smoke_bg_white.cjs`（17 项：出厂 `#f8f9f8`+2% 纱／meta 跟着近白／桌面色／白卡浮起／两滑杆写 ext 并覆盖变量／↺ 回出厂／夜间不被带白／live dock 那两根）。回归全绿：`_probe_live_adjust`(34)／`_smoke_beauty_ext`(50)／`_smoke_beauty_tabs`(28)／`_smoke_page_polish`(39)／`_probe_device_panel`(57)／`_smoke_drawer_tidy`(22)／`_probe_drawer_bg`／`_probe_drawer_swipe`(11)／`_smoke_chat_stats_calls`(54)／`_smoke_ta_gender`(19)／`_smoke_apk_safearea`(126)／`_smoke_weather`(19)／`_smoke_snow_theme`(42)／`_smoke_custom_look`(19)／`_smoke_call_bg`(24)／`_smoke_group`(42 单跑，批量时撞端口红一条)／`check-project`，0 FAIL。截图 `_shots/_bg_white_{default,adjust,night}.png`。发版 0.3.177／`?v=`＝112800（并行会话已抬到 0.3.176/112799，本支接着往上抬），dist 与 android-app/www 已同步。

> ⚠ **2026-11-29 v174–v176（用户从优化清单拍板「1＋2，再做 5/6/7，顺手修 8」）——预览补齐＋做减法＋字体债**：
> **① 通话设置「试一通」**（app.js `callTry(c)`，v174 CSS）：原来 `#ckPv` 那行文字已是概率/时长摘要（量具按 `.pv-off` 下钩，**别删**），
> 但响铃/问候/增频那些数字读起来还是一张设置表。现在「通话过程」卡末尾多一张小通话画面＋「走一遍」钮：
> 按 呼叫 → 接通 → 说话 三段改 `.cs-try-{top,line,bubs}` 的字，**只画不拨号、不落账、不新开通话层**；
> `paint()` 每次重画先 `stopTry()` 清旧定时，动画中途改任一格就回初始态。画面 `aria-hidden`，按钮是唯一活物。
> **② 边看边调补齐**（v175 CSS）：气泡段添时间戳七档与头像方圆两档；栏位段添正在输入色、占位色、发送键/占位字显隐，
> 外加「换壁纸／× 清除」——字节走 `XZ.readImageScaled`＋`XZ.media.putData`，写同一份 `look.bg`，
> 改完 `applyLook` 当场落在真聊天页。**没在抽屉里另存账**；`pick()` 给 color input 补 `data-d`，
> ↺ 回默认改读它（原来写死「TA 就白、其它灰」，新加的色点会被带错）。⚠ `.xzl-clr` 是取色 ↺ 专用的，
> 壁纸清除另用 `.xzl-mini`，别复用——那个通用 handler 会 `write(undefined, {bgClr:null})` 污染 look 根。
> **③ 做减法**：通话设置里「增频档不参与」原来在两段各写一遍，留小框段标题那枚 `<span>`，删掉那行 hint；
> 发送键底色/图标色两行的「空着＝随材质」收进「发送与输入」节题一次（`hintOf('')` 本就不渲染）；
> 方案页「进阶…会写 CSS 再用」与「自己调样式…手写 CSS、传字体」并成节题一句。
> **④ 字体债**：`.box-title`／`.glyph-title` 的 13px `--f-serif`+600 改 `--f-sans`+500——本机宋体只有 Heavy
> （v56 那笔债），短标签会糊；字号字距没动，零新增色相。
> 量具 `tools/_smoke_ui_followup.cjs`（18 项：试一通三段＋不拨号／抽屉新控件写回真账／抽屉换壁纸落 --cx-img 与清除／两处文案去重／两枚短标题无衬线 500）。
> ⚠ 量具判「无衬线」不能写 `/serif/.test(fontFamily)`——`sans-serif` 自己就带 serif 四个字母，要先 `replace(/sans-serif/g,'')`。
> 跟着改：`_probe_live_adjust` 取色点计数 4→6（其余 34 项照过）。
> 回归全绿：`check-project`／`_probe_live_adjust`(34)／`_smoke_beauty_tabs`(28)／`_smoke_beauty_ext`(50)／
> `_smoke_drawer_tidy`(22)／`_smoke_call`(221)／`_smoke_call_bg`(24)／`_smoke_page_polish`(39)／
> `_smoke_glyph`(34)／`_smoke_box`(72)，0 FAIL。截图 `_shots/_ui_followup_{calltry,dock}.png`。
> 发版随并行会话一起到 0.3.179／`?v=`＝112802（本支 changelog 条目在 0.3.178），dist／android-app/www／assets/public 已同步。

> ⚠ **2026-11-29 v179（用户先问「背景图片没有任何光源吗」，后问「还能怎么优化」）——把方向光补进白底**：
> 真因：代码里**有**光（均匀的天光/雪地反光径向渐变），但白底 #f8f9f8 上叠白光合成还是白——读不出「光从哪来」，页面就是一张平白纸；唯一有「形」的地平线照片 11-28 已按用户口径删掉。
> 参考稿 `_scratch/design/bg_light_spec.html`（渲图 `bg_light_spec.png`，脚本 `shot_bg_light_spec.cjs`）：5 档对比（现状／天光调强／斜窗光推荐／地平线照否过／斜窗光＋淡地平线）＋角度/强度实时旋钮。
> **出厂＝斜窗光**：`--xzk-beam` 118° 一束光从左上打进来，`--xzk-sky`/`--xzk-ground` 两团光跟着收；三枚变量定义在 `themes.css`，`muse.css` 的 `body` 与宽屏 `.app::before`、`winter.css` 的 `html[data-season="winter"] body` 三处 `background-image` 引用。
> ⚠ **最关键的一课**：白底上叠白光＝还是白，光读不出来。所以这束光做成「**亮侧纯白 + 暗侧一档中性灰**」（暗侧 `rgba(28,30,32,.06)`）——靠明度差认出方向，仍是白灰两色、零色相、不加图。首版只写白光时量具全过但截图是平的（量像素 TL≈BR≈235），改成亮白＋暗灰后量到 TL 237 → BR 229，方向才真读得出。**判据要认实际像素，别只看变量写对了没有**。
> ⚠ 只在白天：`html[data-theme="night"]{--xzk-beam:none}`、`html[data-bg="user"]{--xzk-beam:none}`（muse.css）——夜里白光会把深底刷灰，用户传了壁纸那是他的图，两处都关成 none；`--z` 变量关一处比逐条改 background 稳。天光/地光那两团原本就在，没新增第二支色相，白卡仍靠边＋影浮起。
> 量具 `tools/_smoke_bg_light.cjs`（6 项：白天变量与 body 层引用／夜里关掉／壁纸档关掉／撤掉恢复）。回归 `_smoke_bg_white`(17)／`_smoke_beauty_ext`(50)／`_probe_live_adjust`(34)／`_smoke_page_polish`(39)／`_probe_drawer_bg`／`_probe_drawer_swipe`(11)／`_smoke_weather`／`_smoke_snow_theme`(42)／`_smoke_custom_look` 全绿。截图 `_shots/_bg_light_{day,none,night}.png`。发版 0.3.179／`?v=`＝112802（并行会话同日已抬到 0.3.178/112801，本支接着往上抬），dist 与 android-app/www 已同步。
> **顺带核实**：逐页体检 `_scratch/xz_page_audit.cjs` 报的占卜「10px 小字」是**误报**——那是顶栏按钮里 `display:none` 的读屏 span（`js/view-xinxun.js` 那两枚 `<span style="display:none">牌意/历史记录</span>`），xz_tiny_scan 没过滤 display，不是可见文字，别去改成 11px（会破坏读屏）。周边那 7 个「溢出」是分类丸 `overflow-x:auto` 横滚区里的按钮，是设计不是 bug，也别改。

> ⚠ **2026-11-29 v181（用户：「聊天的apk悬浮小框显示不全啊，根本无法在悬浮小框聊天」）——悬浮小窗从「一行预览」变「真能聊的窗」**：
> 病根不是 CSS 剪裁，是**这枚浮层从来就不是聊天界面**：`XzChatFloat.java` 只有 caption（单行横条）与
> card（头像＋一行＋回/×）两种模式，`lastText`/`captionText` 都 `setSingleLine(true)+ellipsize=END`，
> 里面**没有输入框**——真回话要跳 `QuickReplyActivity`（那一支是透明 Activity，不是浮窗）。
> 于是用户看到的就是「只露一句、还点不出个聊天框」。
> **改法**：加第三档 **`chat`＝聊天窗**（出厂＝chat，原 caption/card 两档照旧可切）：
> ① 竖排＝头行名字＋×（拖拽把手）／中间最近几句／底下一行 `EditText`＋发送；最近几句走网页
> `XZ.apkFloatLines(cid)`（末五条、剥撤过的卡、附件给占位字、隐私档不送），原生 `parseLines` 收进 `linesText`。
> ② **在浮层里直接发**：`send()` 复用 `XzBridge.sendOp(ctx,cid,OP_REPLY,text,0)`——网页没起来也排队，
> 老 `XZ.quickSay` 那条链一字未改；发完本地添一行「我：…」。⚠ 老口径 v158「浮层里不放 EditText，
> 键盘会盖半张卡」只对**不自管位置**的浮层成立：这里 `focusInput()` 摘掉 `FLAG_NOT_FOCUSABLE`、开
> `SOFT_INPUT_ADJUST_PAN`，`kbListener` 用 `WindowMetrics` 与 `getWindowVisibleDisplayFrame` 量键盘高度把整窗往上挪，
> 失焦再挪回；`kbAttached` 防重复挂监听。手点整张窗也聚焦输入框（`bindDrag` 的 UP 分叉）。
> ③ **顺手修两处一直坏的**：`root.setOnTouchListener` 吞掉子 View 点击——× 从来做不了「关」，现在按坐标
> `hit(closeText,e)` 显式 `remove()`；尺寸/位置钳制从 `getResources().getDisplayMetrics()` 换成
> `screenBounds()`（`WindowMetrics`），并按 `safeTop` 留 `minY`——分屏/旋转/挖孔机不再跑出屏外或被状态栏压住。
> ④ 设置页模式三枚（聊天窗／字幕横条／联系人小卡），缩略 `#cfMock` 加 `.cf-mock--chat`（CSS v180 段）；
> `native.js` 的 `chatFloatResetSize` 多认 `chat`。并行会话加的 alpha／「只在新消息时」/ `apkFloatResetPos`
> 那一套也在这里补齐原生：`XzChatFloat.alpha` 吃载荷 0.55~1、`resetPos()` 只清当前模式各位档、
> `MainActivity.chatFloatResetPos`＋`native.js.chatFloatResetPos` 接桥。
> ⚠ 量具 `tools/_smoke_apk_keepon_float` 扩到 **65 项**（A27b 静态守 lines/send/kbListener，A27c 守
> WindowMetrics/minY/×，B2b/B3c 出厂改 chat，B3b-lines 验真带两句，B5b 三枚模式）；65/0 全过。
> 回归另跑 `_smoke_apk_quick_reply`／`_probe_live_adjust`／`check-project` 全绿。发版 0.3.180／`?v=`＝112804，
> dist／android-app/www 已同步；正式签名 APK 见桌面 `序字卡_v0.3.180-native-release.apk`。

> ⚠ **2026-11-29 v182（用户：「帮我新增可以自由调整，底部导航栏两行里按钮的位置和顺序」）——底栏两行可排，路由 #/barbtn**：
> **两行指**输入行（`.composer-row`：＋／输入框／表情包／语音／发送）与功能栏（`.cx-nav`；收起态由「+」请出的
> `#cxNavPop` 是同一组、多一枚发图片）。**可搬的**＝表情包＋语音＋功能栏五枚（抽字卡／商场／外卖／发红包／问答），
> 能在两行之间来回、也能在行内换顺序；**两枚钉死**：`+`（收起态下它是请出功能栏的唯一入口，搬进第二行会跟着一起藏）、
> `发送`（有字才出现的状态键，固定占输入行最右 32px 槽位）。
> 语音 2026-11-29 同日追加「语音也要可以调」后不再固定：它不再是发送的替身，而是一枚普通 `.cb`。
> **真值**：`localStorage['xuzika-cx-nav-order']`，形状 `{left:[],right:[],nav:[]}`，left/right 以输入框为界；
> 语音在哪一组由用户定，出厂在 right 末尾。读写只走 `XZ.cxNavOrder/cxNavOrderSet`（`view-chuanxun.js` 顶部），
> `cxNavNorm` 做白名单／去重／补缺／「+」拉回输入行／输入行超编（>4 枚，含语音、不含发送）往功能栏收；
> 回到出厂时**摘钥匙**，跟「没排过」一个态。只存本机，不进 data、不随导出走。
> **聊天页两行改成生成**：`root.innerHTML` 里 `cxNavRowHTML(navOrder, side)`，`data-navkey` 给量具认；
> `.cx-nav` 与 `#cxNavPop` 同一份顺序。`bindNavAct('sticker'/'voice')` 改成两头都绑（搬去第二行仍点得开）；
> `applyNavMode` 仍按唯一那枚 `[data-act="image"]` 改标签。⚠ 别再在模板里写死五枚：顺序只有这一处。
> **发送槽（语音可搬后的关键）**：发送键仍 absolute 盖在输入行最右 32px（v158 的口径不变）；语音正好在
> right 末尾就由它站那一格，否则 `cxSendPadHTML` 补一枚同宽 `.cx-sendpad` 隐形占位——输入框宽度两态恒定，
> 有字时发送键绝不会改盖别的钮。`cxNavBtnHTML` 只给**输入行**的语音加 `.cx-mic`（老选择器/量具认它），
> 给 right 最后一枚加 `.cx-sendtail`（有字时 `pointer-events:none`，发送独享那一格）；功能栏里的语音
> 是普通 `.cx-nav button`，**别带 `.cx-mic`**（不然会被 `has-text` 的旧选择器误伤）。
> **编辑页**：路由 `#/barbtn`（`VIEWS.barbtn='ViewBarBtn'`，`VIEW_SRC.barbtn='js/view-chuanxun.js'`；
> 视图与面板都在 view-chuanxun 尾部，`XZ.mountPane` 是 app.js 给「视图住在别的脚本里」的托管壳）。
> 上半预览（按真底栏比例缩画，`data-k` 只给量具）、下半两张清单：第一行清单里虚线「输入框」是分界线
> （拖它上面＝左边、下面＝右边），语音也是一枚普通可拖行；跨行拖＝搬行。**拖动**走 Pointer Events，
> 鼠标从行上任意处起手、手指只认行尾把手（`touch-action:none`，列表其余部分照常滚），
> 松手才写 localStorage；被规则挡住（「+」去第二行／输入行超编）时先跟手、松手回弹＋toast。
> 入口两处：设置 → 这台设备 →「底栏按钮」（`data-k="barbtn"`，行副标「两行图标的顺序和位置」）与聊天页
> 长按底栏菜单「调整按钮」——长按只是快捷口，不是唯一进路（v153 那条课）。
> **点选 + 页顶动作条（2026-11-30）**：不用拖也能排——点一行选中（触屏点行本体、鼠标点行、键盘 Enter/Space），
> 页顶粘一条「已选：X ／ 移到第一行/第二行 ／ 上移 ／ 下移」；方向键也能直接挪（↑↓ 一位、←→ 换行）。
> 选中行 `aria-pressed`、预览里对应图标 `.is-sel` 一起亮；「+」带「固定」小签，换行按钮对它禁用。
> 选中状态 `sel` 只在打开这一页期间有效、不落盘；点同一行再一下取消；拖动后会自动选中被拖的那枚。
> ⚠ 点击与拖动共存：`onDown` 不再 `preventDefault`（否则鼠标 click 被吞、点选失效），文字选择交给
> `.nvo-item{user-select:none}`；触屏点行本体走 click、点把手走 pointerup，两条路用
> `tapGuardEl/tapGuardAt` 400ms 去重，别同一下点两次。
> ⚠ **拖动的一课（两次红出来的）**：① 别用 `setPointerCapture`＋给拖动行 `pointer-events:none`
> （那是 `elementFromPoint` 拿到下面那行的前提）——浏览器会当场 `lostpointercapture`，第一下 `pointermove`
> 就丢，松手落在别的节点上、既没存盘也没回弹；监听一律挂 `window` 捕获。
> ② 行被拖走后列表顶端会空出一格，`elementFromPoint` 只给 `.nvo-list`——别当「追加到末尾」，
> 按纵坐标找第一枚中线在指针下面的行插到它前面。
> ⚠ 量具跑图时先摘 `#boot` 开屏玻璃：它是一整块 canvas，`elementFromPoint` 只认它，CDP 鼠标全被挡。
> ⚠ 精简入口（`html[data-perm-lean="1"]`）原来只认 `.cx-nav` 里的五枚；被用户搬进输入行之后，
> 老规则管不到它们——v182 补 `.cx .composer-row [data-act=…]` 一条（cards/gift/rp/ask/takeout 同样收起）。
> 量具 `tools/_smoke_nav_layout.cjs`（73 项：出厂两行／路由页结构／行内换序／跨行搬＋回聊天页 DOM／
> 语音搬去第二行＋发送占位与输入框宽度恒定／「+」与超编回弹＋toast／恢复默认摘钥匙／
> 触摸把手拖＋行中间不接管／点选动作条（鼠标真点、触屏点行本体、上移/下移/换行、禁用态、键盘方向键）／
> 精简入口收起搬进第一行的那几枚／设置目录与长按菜单两处入口／两处进来的返回落点）。
> ⚠ 最后那条「设置 → 编辑页 → 返回」要**干净历史**才测得出：swipe-nav 的 entries 按 full 去重，
> 一个探针里反复去同一个路由会把 pos 拨回旧位置，`XZ.back` 于是落到更早那一页（不是本功能的事，
> 所有路由同病）。探针末尾重载一次再走那条往返，别把它当成编辑页自己的 bug 去改。
> ⚠ `_smoke_cx_caret`（以及任何要在底栏点击的量具）在 **23:00 后**会撞「夜间免打扰」的 `.confirm`——
> 它整块盖住底栏，点击全落在它上面（2026-11-29 23:xx 实抓 `elementFromPoint=DIV.confirm`）。
> 探针已加 `clearConfirm()`（点「先不用」）再跑点击段；这不是输入栏/语音的 bug。
> 回归全绿：`_probe_device_panel`(69)／`_smoke_page_polish`(39)／`_smoke_lang`(37)／
> `_smoke_mobile_touch_install`(12)／`check-project`，0 FAIL。截图 `_shots/audit3/_nav_editor_{default,moved,route}.png`、
> `_nav_chat_custom_pop.png`、`_nav_settings_row.png`、`_nav_barmenu.png`。
> CSS 在 muse-views.css **v182** 段（`.nvo-*`，白灰两色零新增色相；行名 15/400，把手 44 热区；
> 并行会话随后又把 v183「展柜直接拖拽」接在这一段后面，两段互不相干）。
> changelog 条目：首版底栏按钮在 0.3.183，语音可搬在 0.3.190，点选整理在 0.3.202。发版随后随并行会话抬到
> 0.3.202／`?v=`＝112823，dist 与 android-app/www 已重出同步；正式签名 APK 见桌面
> `序字卡_v0.3.202-native-release.apk`（4330KB，sha256 `13d399656660`）。

> ⚠ **2026-11-29 v184（用户：「我想把切换联系人的功能也放在侧边栏，方便使用」）——抽屉头部下加一排「换一位」**：
> ~~（v189 按用户口径取代此版：横排改回一行一位，冰蓝外框退场，见文末 v189 段）~~
> 原来换人是两步（点顶栏 `.who` 进联系人那一面 → 再点人）；现在 `.dw-topbar` 与 `.drawer-list` 之间
> 直接一排头像＋名字，点一下换人、抽屉当场收起，走的仍是同一个口 `XZ.switchContact`（跟联系人那一面点人一致）。
> 实现：`js/app.js` 新增 `dwPeople()`（**只有一位联系人时回空串**，这一层不占位，单联系人页面与原来一模一样）；
> 点击由 `bindPeople()` 接；从联系人那一面按返回时 `showPane('menu')` 会 `paintPeople()` 重画——
> 刚加的一位 / 改过的名字头像跟手对齐，不会停在旧名单上。`[aria-current="true"]` 标当前这一位。
> 视觉（CSS 末尾 **v184**）：头像 38、格 48、gap 8、名字 11px（v156 字阶底线），横排换行、不藏人；
> 当前这一位＝一圈 `--ice`（外圈 2px `--solid` 当呼吸缝）＋名字提一档墨色；仍是白灰两色、零新色相，
> 冰蓝只标状态。头像下带名字而不是纯头像，是因为没传头像时全站落同一枚人形，一排纯圆分不出谁是谁。
> ⚠ **不挂未读点**：`XZ.chatUnread` 对「从没点开过的那位」会回落全局 `seen.chuanxun`（那位每句话都算已读），
> 点了不亮、亮了不准；要做得先改已读口径，别在皮上凑。
> ⚠ **不做横向滚动**：`.drawer{touch-action:pan-y}` 按祖先交集算，子元素写 `pan-x` 拿不回横向
> （会跟 v119 侧滑关闭打架）；人多了就换行，整排仍是一条「人」带。
> ⚠ 不加「添加 / 管理」入口（在联系人那一面），也不动 `.who` / `data-act` / `data-k` / `.fs-state` 任何钩子。
> 量具 `_scratch/xz_people_impl_check.cjs`（13 项：单人不出现／多人几何与不溢出／真点换人＋收抽屉／
> 重开标当前／夜档／从联系人面回来重画）；回归 `_smoke_drawer_tidy`(27，新增 5 项侧栏换一位：单人不出现／两人两枚／只标一枚／真点换人收抽屉／重开落新一位)／`_probe_drawer_swipe`(11)／
> `_probe_drawer_bg`／`_smoke_group`(42)／`_smoke_perm_center`(50)／`_smoke_lang`(37)／
> `_smoke_mobile_touch_install`(12)／`check-project`，0 FAIL。
> 截图 `_shots/_people_impl_{day,night,after_add}.png`；尺寸对照 `_shots/_people_size_{430,360}_{a,b}.png`。
> 发版 **0.3.186**／`?v=`＝**112809**（`tools/shell-manifest.json` 的 assetVersion 同步抬到 112809，check-project 认这一处），
> `node tools/build-dist.cjs` ＋ `node android-app/sync-web.mjs` 已重出；dist 版实跑同一支量具 13/13 全过。

> ⚠ **2026-11-29 v186（用户：「apk的悬浮小框功能没有完整的设计，没有单独的分类」）——悬浮小窗独立成组＋整页设计**：
> 病根两条：① 设置页里「聊天小窗」「通话小窗」只是「这台设备」十几行里的两行，没有自己的分类；
> ② 点开是两张很薄的小面板，看不到三种模式长什么样，也没有透明度／出现时机／位置复位。
> **改法**：
> · 设置页新增 **「悬浮小窗」一组**（`data-grp="float"`，组头右戳 `APK · 2 项`），聊天小窗／通话小窗两行从设备组搬过来，
>   设备组不再有这两行；行仍是 `.dv-row`＋同一副行语言，`data-k` 一个没改。
> · 两行合开同一张整页 `XZ.openFloatPanel(section)`（`XZ.sheet(..., {full:true})`）：顶上「实时预览」是一张
>   灰阶「别的应用」示意屏（状态栏／播放键／进度条），浮窗按 `XzChatFloat.java` 的真 dp 缩着画；下面三枚模式卡
>   （聊天窗／字幕横条／联系人小卡）、大小三档、透明度滑杆，改哪格当场换形。
> · **补齐三条**：`xuzika-chatfloat-alpha`（55~100，载荷 `alpha`，原生 `root.setAlpha`）、
>   `xuzika-chatfloat-when`（always/new，切出去时无未读就收着）、`XZ.apkFloatResetPos`（原生 `resetPos` 清当前模式各尺寸位置）。
> · **修一条真 bug**：`XZ.apkFloatMode()` 的白名单还是 `['caption','card']`、出厂 `caption`，而面板／原生已三档——
>   选「聊天窗」存进去又被读回字幕，新档等于没接上。现在 getter 跟 setter／原生 `normMode` 同一套
>   `['chat','caption','card']`，出厂 chat。
> · 原生补画：字幕条左侧未读点（`captionDot`）、聊天窗头行头像（`avatarImg/avatarText`）、输入行右侧收 18dp 给缩放手柄让位。
> ⚠ 钩子一个没改：`#cfOn/#cfState/#cfMode/#cfSize/#cfGo/#cfPerm/#cfMock`、`#cflOn/#cflState`、
>   `data-cf-mode/size`、`.on` 全留；`openChatFloatPanel/openCallFloatPanel` 留壳转新页。
> ⚠ 颜色仍白灰两色，冰蓝不进这一页；预览是 `aria-hidden` 的照片，不是可点控件。
> 量具 `_probe_device_panel` 扩到 **69 项**（新增 E 段：两组目录／整页三模式三尺寸／透明度／出现时机／位置复位／
>   预览换形／通话行落卡）；`_smoke_apk_keepon_float` 65／`_smoke_page_layout` 30／`_smoke_page_polish` 39／
>   `_smoke_apk_quick_reply` 45／`_smoke_call_float` 25／`check-project` 全绿。
> 截图 `_shots/_float_settings_group.png`、`_shots/_float_page_{chat_top,caption,card,card_large,chat_alpha,call,night,night_card}.png`
>   （脚本 `_scratch/xz_float_page_shot.cjs`）。
> 发版随并行会话到 **0.3.183**（本支 changelog 条目在 0.3.181），dist／android-app/www 已同步；
>   正式签名 APK `C:\Users\Administrator\Desktop\序字卡_v0.3.183-native-release.apk`。

> ⚠ **2026-11-29 v187（用户：「关于悬浮框的大小，需要可以在预览里调整，而不是使用时调整」）——大小改在预览里定**：
> 上一版把「小/标准/大」三枚预设摆在预览下面，真正拖大小仍要等浮窗出来掰右下角；用户要的是**先定好再浮**。
> **网页**：`xuzika-chatfloat-custom`（`{chat:{w,h},card:{w,h},caption:{h}}`，dp，本机、不进导出）＋
> `XZ.apkFloatPreset/Custom/SetCustom/ClearCustom`；预览里 `.cf-mock` 的宽高由 JS 按 `PV=0.72` 写内联
> （真 dp × .72 ≈ 预览 px；只求手感与相对大小对，示意屏本来就是裁过的一段）。
> 右下角 `.xf-grip` 是**真把手**：`pointerdown/move/up` 改预览、松手 ÷PV 换 dp 落账；stage 是
> `pointer-events:none`，把手显式收回 `auto` 才拖得到。旁边一排「自由大小 − 320 × 300 ＋」给键盘/读屏
> （读屏不要只靠拖），字幕条只能调高、宽仍跟屏幕；点小/标准/大会清掉自由尺寸并恢复预设。
> **载荷**：`apkFloatSync` 多带 `sizeW/sizeH`（dp，没拖过＝0）；原生 `apply` 写 `custom_<mode>`（px）并按需
> `updateViewLayout`，下一次 `build` 直接吃这本——**浮窗出来就是预览里的大小**，不用再掰。
> ⚠ 有人问「那运行时长按右下角还能调吗」：能，原生 `ResizeGrip` 没拆；但**预览里拖过的模式以网页这本为准**
> （每次 sync 会重新交 sizeW/sizeH），点预设或换档才回到原生手调。这是「设置优先」的口径，不是两套账打架。
> ⚠ 预览最大高：chat 380 / card 220 / caption 160 dp（再高会顶出 330px 的示意屏）；宽 max 420。
> 量具 `_probe_device_panel` 扩到 **73 项**（E 段新增：＋/− 写本机且预览当场变大／拖右下角写自定义／
> 点预设清掉自由尺寸／真鼠标按在把手上的命中）；`_smoke_apk_keepon_float` 65／`_smoke_page_layout` 30／`check-project` 全绿。
> 截图 `_shots/_float_page_size_custom.png`（自由 420×380，完整落在示意屏内）。
> 发版随并行会话到 **0.3.188**（本支 changelog 条目在 0.3.187），dist／android-app/www 已同步；
> 正式签名 APK `C:\Users\Administrator\Desktop\序字卡_v0.3.188-native-release.apk`（4293KB，sha256 `2ee717ca1baa`，
> v1/v2 签名验证通过）。

> ⚠ **2026-11-29 v188（用户：「没做网页适配的悬浮小框」）——网页/PWA 也有站内浮窗了**：
> 之前那枚只有 APK 的系统浮层（`XzChatFloat`）；浏览器/PWA 里设置页只写「只在 APK 里生效」，
> 用户要的是网页也有。浏览器盖不到别的应用上，所以做成 **站内浮窗**：离开聊天页（`XZ.view !== 'chuanxun'`）
> 后在右下角浮着，三档模式、大小、透明度、隐私都吃 `xuzika-chatfloat-*` 同一份账。
> **代码**：`js/app.js` 的 `XZ.webFloatSync`（700ms tick）+ `XZ.webFloatResetPos`；DOM 是 `body > #xzWebFloat`，
> 三档各一段（`.wf-chat` / `.wf-caption` / `.wf-card`），`z-index:50` 在页面内容之上、弹层 `.ov(70)` 之下。
> **回话**：输入框走 `XZ.quickSay`（视图没挂时它会 `quickPush` + `cxReplySet`），浮窗 tick 帮
> `view-chuanxun` 的 `XZ.cxReplay` 看一眼到点的钟——**人在字卡库/占卜/设置，TA 的回话也会落到浮窗里**；
> 探针实测 `cxReply`/`cxReplay` 在视图卸载后仍可用。深链直接进非聊天页时 `preloadRoute('home')` 按需载脚本。
> **位置/大小**：大小就是设置页预览里那本 `xuzika-chatfloat-custom`（dp＝网页 CSS px），运行时不再拖大小；
> 位置按模式记 `xuzika-chatfloat-web-pos`，可拖头行（chat）或整张（caption/card）。
> **手机键盘**：`input` 聚焦时先把浮窗挪到上方（宽 ≤520 才做），失焦回原位；tick 重画时不拽回底部。
> **×** 收起只藏到下一则新消息/换页；回聊天页自动收，不挡整页聊天。
> **设置页**：组戳由 `APK · 2 项` 改成 `2 项`；浏览器里把小窗状态写成「网页版站内浮窗」，
> 权限卡换成「网页版怎么浮」；通话小窗那行标「仅 APK」。
> ⚠ 测试改了三条口径：`_probe_device_panel` 的「只在 APK 里生效」改「网页版站内浮窗」，
> `_smoke_apk_quick_reply` D3 同改；新增 F 段（站内出现/三档换形/手机聚焦上移/浮窗直接回/
> 人在别页收到回话/× 收起/新消息叫回/回聊天页收）。`_probe_device_panel` **83 项** 全过；
> `_smoke_apk_keepon_float` 65／`_smoke_apk_quick_reply` 45／`_smoke_page_layout` 30／`check-project` 全绿。
> 截图 `_shots/_webfloat_{chat,caption,card,night,settings}.png`（脚本 `_scratch/xz_webfloat_shot.cjs`）。
> 发版随并行会话到 **0.3.194**（本支 changelog 条目在 0.3.193），dist／android-app/www 已同步；
> 正式签名 APK `C:\Users\Administrator\Desktop\序字卡_v0.3.194-native-release.apk`（4307KB，sha256 `decfccf1a070`，
> v1/v2 签名验证通过）。

> ⚠ **2026-11-29 v189（用户：「点击切换联系人的外框为什么是蓝色」「没有原来切换联系人的完整全部功能，不能设计成一行一个联系人吗」）——v184 那排横头像退场，换回一行一位的联系人目录**：
> **侧栏本身就是联系人目录，不再另开一面**：`.drawer-list` 顶上放一张 `.dw-cbook`（节头「联系人」＋右侧「＋ 新的」），
> 下面复用联系人本来的行（`.c-row/.c-main/.c-ava/.c-nm/.c-sub/.c-now/.c-edit`、容器仍是 `#dwClist`）：
> 头像 38、名字无衬线 15.5/400、最后一句 11、行尾「改」，点一行换人并收抽屉。
> 当前这一位＝`--accent-soft` 中性底＋「当前」小字＋名字 500，**冰蓝在这块彻底退场**
> （用户嫌蓝色外框；2026-11-21「底栏开着别用蓝」同一条口径）。第一次点开没消息的人不会出现空胶囊（`.c-now:empty{display:none}`）；「＋新的」与「改」的命中区用 `::after` 放大，排版不动（v155 同一课）。
> **删掉的东西**：两面结构（`.dw-pane[data-pane="contacts"]`、`.dw-chd`、`.dw-back`、`showPane`）与 v184 的
> `.dw-people`/`.dw-p` 整段；`.who` 改成纯身份块（不再是「换一位」的入口，`.go` 与 `data-act="contacts"` 一起退场）；
> `XZ.openDrawer('contacts')` 仍照常开抽屉（参数不再分区，after() 那几处不用改）。
> **钩子全留**：`#dwClist` / `.c-*` / `.dw-add[data-act=add]`（`_smoke_group` 从这里进「＋新的」）。
> 量具：`_smoke_drawer_tidy` [5] 改钉「单人也摆目录／旧面板与横排退场／两位两行／当前中性底／真点换人收抽屉／重开落新一位」（**30**）；
> `_smoke_apk_safearea` B11a-c 改成「目录从顶栏下面起跑、＋新的不被压、旧面板退场」（**126**）；
> `_smoke_group` 第 [1] 节先摘首访公告（公告遮罩现在正好盖在 `.dw-add` 上，真点会被吃掉）。
> 一次性 `_scratch/xz_cbook_check.cjs` **19/19**（含行尾「改」打开这一位）；截图 `_shots/_cbook_{day,night,two}.png`。
> 回归：`_smoke_drawer_tidy`(30)／`_smoke_apk_safearea`(126)／`_smoke_group`(42)／`_probe_drawer_swipe`(11)／`_probe_drawer_bg`／
> `_smoke_perm_center`(50)／`_smoke_lang`(37)／`_smoke_mobile_touch_install`(12)／`check-project`，0 FAIL。
> 发版 **0.3.196**／`?v=`＝**112818**（`tools/shell-manifest.json` 同抬），dist 与 android-app/www 已重出。
> 并行会话随后抬到 **0.3.198**／`?v=`＝**112819**；本支又按最新源码重出了 dist 与 www（`dw-cbook` 与热区那条都在产物里，dist 实跑 18/18）。

> ~~（v191 按用户口径取代此版：四枚动作钮也整排撤掉，玩页回联系人页，见文末 v191 段）~~
> ⚠ **2026-11-30 v190（用户圈图：「圈起来的地方删掉」）——抽屉顶上的「这一位」整块退场**：
> 圈的是抽屉头部那块（大头像＋名字＋状态语）。联系人目录就在下面、当前行还标着「当前」，
> 头顶再写一遍是重复；删掉后这块地留给四枚动作钮（展柜／周边／抽字符／搜索），
> 整排铺开（`space-between`）、各带 10px 标签，读成一条动作带；顶栏上内距仍吃安全区（16+safe）。
> 删法：`app.js` 的 `.who` 整块与只为它存在的 `hcid/hstatus` 两个变量；`.dw-top-acts` 的
> `data-act` / `aria-current` / `small` 一个没动。⚠ `.who/.nm/.dw-status` 的旧 CSS 留着没删
> （DOM 已不在），要恢复身份块时它们还在，别照着它们改回来。CSS 末尾 **v190**。
> **没搬 展柜／周边／抽字符**（用户问「放到点击联系人头像打开的页面会更好吗」）：
> 判断是不搬——这三样是「去哪」的玩页、侧栏一次点击就到；联系人页是「看这一位」的档案
> （5 枚页签已经满，顶栏那排 2026-11-20 刚清空），搬回去会重新变成「档案＋玩」两排挤在一起；
> 而且四枚里只剩「搜索」一枚留在顶上也很怪，搜索跟着搬则侧栏没有快捷入口、反而多一步。
> 抽屉删掉身份块后，联系人目录的当前行就是「对谁」的锚点，四枚动作钮不会失去上下文。

> ⚠ **2026-11-30 v205（用户：「悬浮框没有实时显示消息」＋「我是想做成在打游戏时打开微信聊天小框的那种效果」＋两张真机图）——
> 浮窗里的对话实时走字**：
> 真机图里浮窗头是「那刻夏 · 1 条未读」，body 一片白。病根不是样式，是**更新链路只挂了一条**：
> `XZ.apkFloatSync` 只在 `notify.send` 的 `document.hidden` 分支里调；而人在聊天页时 TA 的回话走
> `notifyFor('chuanxun')`（前台横幅那条），根本不进 `notify.send`——于是浮窗只在切后台那一刻刷一次，
> 之后新消息、TA 的回话都不进去。另外 `apkFloatLines` 只取 5 条且跳过 system，原生 `parseLines` 又只收 6 条，
> 只有系统行（来电/已读不回/通话记录）的会话就会只剩一片白。
> **修法**（单一落库口，不追两条通知分支）：
> ① `core.js` 的 `XZ.push` 末尾加：`document.hidden && from !== 'system'` 时调 `XZ.apkFloatSync({cid,body:text})`。
>   消息无论走 notifyFor 还是 notify.send 都经过这里，reply 两条分支都漏不掉；浮窗输入框发出去的「我」也走这里。
> ② `apkFloatLines` 改成**最近 30 条**，不跳 system（`· ` 前缀），附件/红包/外卖/礼物/问答/周边走占位文案；
>   ⚠ 不能用 `chatMsgLine`——那是导出用的，会带「[日期 时间] 名字：」前缀，浮窗不要那截。
> ③ 原生 `parseLines` 的 6 条上限抬到 **40**；`paint` 照旧每次 `fullScroll(FOCUS_DOWN)`，新消息滚到最下面。
> ④ `apkFloatSync` 的 `last` 在非 full 隐私档必须空（`lock === 'full' ? o.body : ''`），否则锁屏隐私被这次重构带漏；
>    full 档没有 `o.body` 时用最后一条 lines 去前缀兜底。
> ⚠ 顺手修了字卡库一个并行线未接完的洞：`view-cards.js` 的 `scheduleCards/onDragMove/onDragUp/onDragCancel/
>   startDrag/moveByKeyboard` 没定义，一进 `#/cards` 就 ReferenceError，连带 `_smoke_apk_keepon_float` C2 红；
>   现在滚动口先不挂、拖拽口 `typeof === 'function'` 才挂，真接上后自然放行。
> 量具 `_smoke_apk_keepon_float` 扩到 **67 项**（A30 静态守 push 钩子/30 句/原生 40；B6c 把 `document.hidden`
>   冒充 true 推一句，验载荷 `last` 与 `lines` 当场带出「实时一句」）；`_probe_device_panel` 83／
>   `_smoke_apk_quick_reply` 45／`_smoke_page_layout` 30／`check-project` 全绿。
> 发版随并行会话到 **0.3.208**（本支 changelog 条目在 0.3.205），dist／android-app/www 已同步；正式签名 APK
> `C:\Users\Administrator\Desktop\序字卡_v0.3.208-native-release.apk`（4332KB，sha256 `3d10785d4e9a`，v1/v2 通过）。
> ⚠ 这一版浮窗正文是「TA：/我：/· 」的连续对话行（不是微信那种左右气泡）；如果用户下一步要气泡，再单独做，
>   别把「实时走字」和「气泡皮」混成同一轮。
> 量具：`_scratch/xz_cbook_check.cjs` **19/19**（含行尾「改」）；`_smoke_drawer_tidy`(30)／`_smoke_apk_safearea`(126) 全过；
> dist 实跑 18/18。发版 **0.3.207**／`?v=`＝**112827**，dist 与 android-app/www 已重出（并行会话 0.3.198→0.3.206 期间本支代码一直在源码里）。

> ⚠ **2026-11-30 v172 · 虚拟精神体「暗色观测窗」（用户「帮我重新设计页面ui」，三选一拍板 A）——推翻通用白卡骨架**：
> 上半页一块深灰「窗」：头（大日期戳＋圆点）／双猫（外加一圈 182px 发丝取景环）／双栏名牌全住进 `.sp-window`；
> 两只的 `.sp-mine` 与 `.sp-sig` 挪到窗下的 `.sp-readout` 白纸区。画面主体靠**大面积明暗对比**立住，
> 不再靠加卡片、加色相、加雪花光点。DOM 只多两层包壳，钩子全在：`_smoke_spirit` 119 项、`_scratch/xz_spirit_probe` 27 项全过。
> ⚠ 昼窗走 `--text`(#242424)＋字 `--bg`；夜窗走 `--bg-2`(#1b1b1b)＋字 `--text`——**两档都是深窗浅字**，
> 别让它跟着主题翻成浅窗（那就不叫观测窗）。窗内线与弱化字只用前景色 `color-mix` 出 `--win-line/--win-dim`，不写死 rgba。
> ⚠ 夜里截图要先把 `.sp-body.scrollTop` 归零；只 `window.scrollTo` 不动滚动容器，捕到的还是下半页。
> 截图 `_shots/_sp_daily_{top,bottom,night_top,night}.png`。版本 0.3.206／`?v=`＝112826（本节前面的 0.3.201 是 v171 落地时的号）。

> ⚠ **2026-11-30 v191（用户：「点击联系人头像打开的页面，缺少外卖记录」）——联系人主页补第六枚「外卖」页签**：
> 外卖账本来就记在 `data.takeout[cid]`（跟聊天页底栏「外卖 → 订单」同一本），这一页原先只有
> 日程／状态／信件／存款／礼物五枚入口，所以这一位的点单在这里完全看不到。
> **改法只动 `js/view-profile.js`**：`TABS` 加 `{k:'takeout'}`、`I` 加一枚打包纸袋（与聊天底栏同画法）、
> `painters` 加 `paneTakeout`。一块面板＝顶部两数（我点的／TA 请的）＋右上角时间标题＋订单一单一卡；
> 卡沿用聊天页订单那套 `.wm-hord`（店名／状态／时刻 → 菜名 ×数量 → 金额与去向，`--shop-ink` 店色线），
> 只是**不放详情与再来一单**——这是记录页，点单仍在聊天页。状态现算 `XZ.takeoutStatusAt`（接单中／已接单／在路上／已送到）。
> 日历联动：`paintList` 加 `active === 'takeout'` 分支，按 `placedAt` 的下单日列「有记录的日子」。
> ⚠ 页签从五枚变**六枚**，430 与 360 宽都量过：各 63px／不横向溢出、字不被削（`_scratch/xz_profile_takeout_check.cjs`，14 项）。
> 跟着改的量具：`_smoke_profile_status`（五→六）、`_smoke_profile_foot`（钉六枚 key 集合）、`_smoke_page_polish`（六枚带字）。
> 回归：`_smoke_profile_status`(32)／`_smoke_profile_foot`(17)／`_smoke_page_polish`(39)／`_smoke_profile_letter`(15) 全绿。
> ⚠ `_smoke_daily_msg` 39/40 有一条红（「看上周：今天／昨天不串进来」）——**与本次无关的日期边界**：
> 今天是周一（2026-11-30），灌档的「昨天」正好落在上一周区间里，属于测试对星期几的假设，不是页面回归。
> 截图 `_shots/_pf_takeout.png`。版本 0.3.208／`?v=`＝112828。

> ⚠ **2026-11-30 v198（用户拍板「1 2 3 4 5」）——抽字符：集邮册可用性收尾，不碰池子/随机/emoji**：
> ① **点亮的字格可点开详情**：`tile()` 给 `mine+ta>0` 的格挂 `.gp-got`，`bookEl` 事件委托按 `data-id`
> 查 `g.log` 最近一次，复用 `XZ.openGlyphSheet(gl)`（同一张详情卡）；没抽到的暗格不可点、不剧透寓意。
> `openGlyphSheet` 的 `when` 加 `gl.t &&` 守卫，老格没 log 时间不会拿 undefined 去 dayLabel。
> ② **TA 行从 4121px 页尾挪到统计下面**（`gp-ta` 在模板里移到 `gp-stats` 与 `gp-book` 之间），
> 首屏就能看见「今天还能抽 N 枚」；`paintTa()` 靠引用取元素，DOM 顺序换了照旧工作。
> ③ **章节标题吸顶**：`.gp-chap-hd{position:sticky;top:0;z-index:2;background:var(--solid)}`，
> 不透纸压住底下字格（glass 档 `--paper` 半透会透字）；滚动时能认出在哪一册。
> ④ **额度用尽的按钮**：文案改「今天的抽完了 · 零点再来」＋`aria-disabled`＋`--tint` 置灰。
> ⚠ **不能真加 `disabled` 属性**：`_smoke_glyph` 会把 `left` 直接改回 1 再点同一枚钮，真禁用会吃掉那次点击。
> ⑤ **死代码/文档同步**：`_smoke_glyph` 文件头、`glyph.js` 旧 SVG/款号注释与 log 剪枝注释、
> `app.js` 旧「抽字符不进抽屉」注释、`AGENTS.md` 的 mode/90枚/剪回60/36项口径、`muse-views.css`
> v25 里 `.pf-pane .gp-*` 死规则一并清掉（`.bx-*` 留着）。
> CSS 在 muse-views.css 末尾 **v198**（同日并行会话已占 v196/v197）。实测 430×920：页高 4121px、
> TA 行 y=336 首屏可见、册名吸顶、点格详情出字＋名＋寓意、额度用尽按钮置灰。
> 量具新增三条钉住 ①②④：TA 行在统计与册子之间＋册名 sticky＋额度用尽置灰、
> 暗格不可点不剧透、点已收集的字格摊开详情。`_smoke_glyph` **37/0**（前两轮导航超时是并发 Chrome，
> 单独复跑通过）；`check-project` 的红是并行会话 sw.js 清单顺序，与本次无关。
> `build-dist`＋`sync-web` 已重出，dist 与 android-app/www 同含新规则（压缩去掉了 v198 注释，规则本身在）。

> ⚠ **2026-11-30 v197（用户给截图：「悬浮通话小框没有变成装饰通话小框，点击后才出现功能」；拍板 1＋2＋3，范围＝APK 原生浮窗＋网页小卡）——通话小框三副外貌**：
> 真值＝本机 `xuzika-callfloat-style`（`XZ.callFloatStyle/callFloatSetStyle`，跟开关 `xuzika-callfloat` 分开），
> 三档：**deco**（出厂，装饰小卡＝头像＋名字＋计时，展开/挂断点一下才浮出）／
> **bubble**（头像气泡＝先只留头像＋计时，点一下摊成整张）／
> **follow**（跟这一通「通话里的动静」走：`chatMode==='decor'`→deco，`boost`→classic 按钮常显）。
> ⚠ 折档只在网页做一次：`XZ.callFloatVisual(cid)` 现读 `callCfg(chatMode)`，把 `style` 字段交给原生，
> 原生只照着画、不抄第二份档位账（跟 v157 浮窗「判定只留一份」同一口径）。
> **APK 原生** `XzFloatView.java`：`actsBox.setVisibility` 收放，不拆 View；`__reveal__/__fold__` 两枚内部动作
> 只翻可见性、不 `send()`，按「展开」才回传 restore；来电态强制摊开（接听/拒绝不许藏在点击后）；
> `uiKey=state|style` 变了才回初始收放态，同一通反复补发状态不打断用户刚点开的按钮。
> **网页** `.call-mini` 加 `.cm-acts/.cm-expand`（展开也做成真按钮，跟原生那枚对齐），
> 旧钩子 `.cm-ava/.cm-name/.cm-time/.cm-kind/.cm-dur/.cm-hang` 一个没删；
> `setFold()` 翻 `is-folded` 并就地夹回可视区（不写 localStorage——临时摊开不是搬位置）。
> CSS 在 muse-views.css 末尾 **v197**；设置入口＝悬浮小窗页「通话小窗」卡里 `#cflStyle` 三枚，样张跟着翻面。
> ⚠ `_smoke_call` 里老「点小卡＝回全屏」那段先钉 `follow+boost`（折出 classic）才照测——
> 新出厂 deco 点小卡只浮按钮，别把两种语义混成一条断言。
> 量具 `tools/_smoke_call_float_style.cjs`（22 项：原生静态／真值白名单／桥载荷／三档真点／设置页落账），
> 回归 `_smoke_call`(221)／`_smoke_call_float`(25)／`_smoke_page_polish`(39)／`_probe_device_panel`(83)／
> `_smoke_drawer_tidy`(30)／`_smoke_apk_keepon_float`(67)，0 FAIL。

> ⚠ **2026-11-30 v173 · v172「暗色观测窗」当场撤回**：用户看到实渲后「为什么 ui 是黑的，莫名其妙」。
> 预览里把深灰画得太抽象，真机上半屏近黑跟站内白灰材质是两套东西——**A 方案作废，别再往这一页铺深色块**。
> 只加 CSS v173 就地覆盖：`.sp-window` 透明、取景环撤掉、名牌/字回 `--text` 系、`.sp-readout` 内距归零；
> DOM 两层包壳留着不删，v172 规则本体留着当判据。回到 v171a 浅色档案版式（大日期戳＋双栏名牌＋「这一场偶遇」）。
> 119 项量具 + 27 项探针全过，截图 `_shots/_sp_daily_{top,bottom,night_top,night}.png` 已重出。
> 版本 0.3.211／`?v=`＝112831（前面 0.3.206／0.3.208 是 v172 与并行会话的号）。

> ⚠ **2026-11-30 后台保活修复（用户报「后台保活总是一会儿就失效」）——FGS 只能前台起，后台调用一律被拒**：
> 真因不在音频也不在阈值：`js/keepalive.js` 旧口径 `on && document.hidden` 只在**切后台那一拍**才调
> `XZ.native.keepStart()`，而 targetSdk 35（Android 12+）禁止从后台启动前台服务
> （`ForegroundServiceStartNotAllowedException`）；插件 `start()` 无 catch 且无条件 resolve `{running:true}`，
> 失败被 `keepCache` 吞掉，面板还报「系统保活中」。另有清单声明 `specialUse` 但代码用两参 `startForeground` 的类型不匹配。
> **修法①**：`XzKeepAliveService` 加 `startForegroundCompat`（API≥34 三参 `SPECIAL_USE`／29~33 三参 0／<29 两参）、
> `start()` 捕异常返 bool、wanted 持久化到 `xzk_keepalive`（默认开，对齐 `settings.keepAlive`）＋ `startIfWanted`；
> 插件 `start/stop/isRunning` 回真实 `running/wanted` 并切主线程；`MainActivity` 的 `onCreate/onNewIntent/onResume`
> 三处前台入口补拉——进程被杀后用户一回来就重起，这才是可靠的重拉点。
> **修法②**：`js/keepalive.js` 取消 hidden 闸门：想守就在前台先起好，切后台时服务已在跑；
> 加同步幂等 `nativeDesired` 挡住 30 秒 tick／`XZ.touch()→xz:data` 的调用风暴。新增 `XZ.keep.probe()` 走现成
> `XZ.native.keepState()` 回读真值，探到「想守但没在跑」就清幂等标记让下次 sync 重试；
> `js/native.js` 加 `keepSeq` 代次令牌，start/stop 落地后再 `isRunning()` 写缓存，晚到的 stop 不再覆盖新意图；
> 设置页打开与「试试」后 `probe().then(paintKeep)`，别再拿插件回包当场念状态。
> ⚠ 闹钟/开机是后台上下文，**不能**在那里直接起 FGS：`XzQuickActionReceiver.keepAliveProbe()` 只在
> `XzFloatView.canDraw(ctx)`（悬浮窗权限已授予＝后台起 FGS 豁免）时才补拉，否则留 wanted 给下次前台。
> ⚠ 没申请电池白名单、没加 JobScheduler/独立看门狗闹钟——`START_STICKY`＋前台三入口＋悬浮窗探活就是现行上限，
> 别再往 `XzQuickActionReceiver` 加一套周期闹钟（量具 A4/A5 钉着现有那一条）。
> 量具：`_smoke_apk_wake` A3 改口径＋A6/A7 静态＋B8「前台有临近事件就起 Service」，B5/B6 老口径不回退；
> `_smoke_notify_switches` 加状态回读断言（92 项）。本支直跑三支全绿：`_smoke_apk_wake`(16)／`_smoke_notify_switches`(92)／
> `_smoke_apk_keepon_float`(67)，0 FAIL；`npm run check` PASS。扩跑 7 支时 `_smoke_apk_safearea` B11 红（`.dw-topbar`
> 被并行会话从抽屉 DOM 里移走，量具没同步）——**跟本支无关，别在这里追**，其余 6 支全绿。
> 构建踩过一坑：`ServiceInfo` 的正确 import 是 `android.content.pm.ServiceInfo`（不是 `android.app`），首编报找不到符号。
> 发版：本支抬到 0.3.212／112832，构建期间并行会话又抬到 **0.3.213／112833**，APK 以源码现值为准＝
> `C:\Users\Administrator\Desktop\序字卡_v0.3.213-native-release.apk`（4337KB，sha256 `89fe2f5c3cba`，v1/v2 签名验过 CN=XuZiKa），
> dist／www／assets/public 三份已同步。真机验收仍需人工：装包→打开一次→切后台→常驻通知在、回话照常到。

> ⚠ **2026-11-30 v191（用户圈图那排四枚动作钮：「这些放在这里不好看啊」）——抽屉顶排整条撤掉，玩页回联系人页**：
> v190 删掉身份块后把四枚钮铺成一排，用户仍嫌丑。这一版**不要顶排**：抽屉从「联系人」节头起跑，
> `.drawer-list` 自己吃安全区（`10px + --xzk-safe-top`）；**搜索收成「其他功能」第 7 行**
> （`k:'search'`，点了收抽屉开 `XZ.openChatSearch(当前 cid)`）。
> **展柜／周边／抽字符放回联系人页**（聊天页点头像打开的那页）：头像下面一条文字链 `.pf-play`
> （12px `--text-3`，「展柜 · 周边 · 抽字符」），点一枚 `XZ.go('cabinet'|'box'|'glyph')`；
> ⚠ 不塞六枚页签、也不占顶栏（`.pf-baracts` 仍空）——所以 `_smoke_box/_smoke_glyph/_smoke_profile_*`
> 那些「联系人页顶栏没有玩钮」的反向对照原样通过；`.pf-play` 在 hero 里、不在 `.pf-bar`。
> 删了 `.dw-topbar` / `.dw-top-acts`、它们那 4 条 click 与 `cabNewCount` 的「新」标（元素已不在）；
> `data-act="search|glyph|box|cabinet"` 的抽屉钩子退场，搜索/玩页改用列表行与 `.pf-play`。
> 量具跟着改：`_smoke_backs` 三条入口改走「聊天页点头像→联系人页玩链」（回程落 `#/profile?cid=…`，16/16）；
> `_smoke_box` 正向入口改 `.pf-play-b[data-k=box]`；`_smoke_glyph` 改 `.pf-play-b[data-k=glyph]`（37/37）；
> `_smoke_drawer_tidy` 其他功能 6→7 行（含 search，30/30）；`_smoke_apk_safearea` B11 改量 `.drawer-list` 的安全区（126/126）。
> 一次性 `_scratch/xz_drawerv2_check.cjs` **12/12**；截图 `_shots/_dw2_drawer.png` / `_dw2_profile.png`。
> 发版 **0.3.215**／`?v=`＝**112834**，dist 与 android-app/www 已重出。
> （`_smoke_box` 首轮 71/72，唯一红是并行会话 `view-chuanxun.js:3912` `card is not defined` 的控制台异常，与本支无关。）

> ⚠ **2026-11-30 v174 · 精神体页「设计感只从排版来」**（用户「还能怎么继续优化，增加设计感」）：
> 暗窗被否后钉死：这页只能靠**白灰里的字体、编号、结构线**做设计，不靠色块。
> ① 抬头加 `.sp-issue`「第 N 次显现」＝`XZ.Spirit.histOf(cid).length`，是这页唯一越看越多的数，当刊号；
> ② 五则观察加 mono 序号 01–05：⚠ 序号写在 `.sp-rd-t[data-n]`，由 CSS `::before{content:attr(data-n)}` 画出来，
>   **不能写进文本节点**——量具按 `.sp-rd-t.textContent.trim().replace(/\s+/g,'')==='显现'` 钉着标签原文；
> ③ 窝从一格格白卡改成搁架（一根底发丝＋格间竖发丝），卡片底色/描边/圆角全撤。
> 不动材质、明暗、随机与量具钩子。119 项量具 + 26 项探针全过，截图 `_shots/_sp_daily_{top,bottom,night_top,night}.png`。
> 版本 0.3.216／`?v=`＝112835（前面 0.3.211 是 v173 撤回暗窗时的号）。

> ⚠ **2026-11-30 v201（用户拍板「1 3 4 5 6」，2 暗格中文名没点、不做）——抽字符第二轮：图鉴可读性**：
> ① **详情卡补合册的账**：`openGlyphSheet` 读 `glyphRoot(cid).mine[gl.id]/ta[gl.id]`，
> 在 `.note` 后加 `.gs-count`「这本册子：我 N · TA N」，把字格上的 ×N／霜边在详情里说清。
> ⚠ 详情 HTML 包了一层 `.gs-wrap`（按钮要放在 `.gp-big` 外面），量具按 `.sheet .sheet-bd .gp-big` 找照旧过。
> ③ **只看已收集**：`.gp-filter` 丸子（未选纸白＋发丝环，选中 `--tint`＋`--edge-strong`，v135 A 簇）；
> `onlyGot` 为真时空册整册不渲染、册内只留收过的格，计数仍写「got / 总数」，再点回看全部。
> ⚠ 默认关着——量具钉「10 册 / 114 格」的就是初始态，别让筛选状态跨路由留着。
> ④ **洗牌轻闪**：点抽后 `bookEl.classList.add('gp-washing')`，CSS `@keyframes gp-wash` 让字格 1.1 秒里轻微明暗交替；
> `prefers-reduced-motion` 下不动；回调用 `paintAll()` 前摘类、卸载函数里也摘，别留残影。
> ⑤ **额度用尽报剩余时间**：`tillTomorrow()` 算到零点还有几小时几分，写进 `.gp-luck` 与 toast；
> CTA 文案仍含「零点再来」（量具按这句钉着），别改掉。
> ⑥ **详情 → 册子闭环**：详情底部 `.gs-goto`「在册子里看这枚 ›」，点了 `closeSheet()` → `XZ.go('glyph')`，
> 260ms 后按 `data-id` 找那一格、把 `.gp-scroll` 滚到视口中间并挂 1.6 秒 `.gp-hit`（`--edge-strong` 细环）。
> 按 `data-id` 比对而不是拼选择器，词全是英文也别赌它永远没特殊字符。
> CSS 在 muse-views.css 末尾 **v201**（同日并行会话已占 v199/v200）。量具新增五条（洗牌标记／倒计时／筛选往返／
> 详情册内账／跳转定位），`_smoke_glyph` **42/0**（当轮首导航连续超时三次，查到并行会话的 Chrome 占着资源，等它退出后复跑即过）；
> `check-project` 全绿。实渲 430×920：筛选后 1 册 1 格、详情账＋跳转钮、GATE 定位 y=452、洗牌动画 `gp-wash` 生效。
> `build-dist`＋`sync-web` 重出，dist 与 android-app/www 同含新规则。

> ⚠ **2026-11-30 v218（用户从缺陷清单点 1–7）——七处真缺陷一次收口**：
> ① **主题控件在「只改这一位」时写错账**：`openLiveLook` 原来用 `rootLook()` 跟着 `scope='one'` 把
> `sat/accent/accentReach/accentCustom` 写进 `lookByCid[cid]`，但这几格不在 `LOOK_GROUPS` 里，
> `lookOf()` 不合并 → 滑杆动了没效果。改成 `themeRoot()` 恒写全局 `settings.look`（**不是把键塞进 LOOK_GROUPS**）。
> ② **挂断后 240ms 吞掉下一通**：`view-chuanxun.js` 的 `close()` 原来等退场动画才清 `liveOv`，
> 这期间 `openCall()` 的 `if (liveOv) return` 静默吞点击。现在 `close()` 里当场清标记，动画只用局部 `ov`。
> ③ **边看边调 resize 监听泄漏**：`closeLiveLook` 原来只 `remove()` DOM，留下 `resize→measure` 闭包；
> 现在把 `measure` 记到 `dock._onResize`，关时 `removeEventListener` 成对摘。
> ④ **通话背景缩略图晚到 Promise**：切页重写 `#paneBd` 后 `querySelector` 可能返回 null；
> 现在先取节点判空，再核对 `cbNow().key` 仍是当次那把，才写 `img.src`。
> ⑤ **异步换图竞态**：`applyChatPic` / `applyCallPic` 各加代次号（`chatPicGen` / `callPicGen`），
> 只有最新一拍的 Promise 准 `paintVar`，换人/清图后旧图不许挂回根变量。
> ⑥ **只含通话背景的导入被当成功**：`beautyClean` 循环里 `any=true` 在前、`delete out.callbg` 在后，
> 只剩这一组会返回真值 `{}`；改为 `return Object.keys(out).length ? out : null`。
> ⑦ **媒体地址缓存淘汰误伤在用的图/音频**：`media.js` 满 200 条时不再 `revokeObjectURL(oldest)`
> （blob: 可能还挂在已渲的 `<img>`/`<audio>` 或 CSS 变量上），只删 Map 项；
> `forget()` 仍当场收，`pagehide` 统一收余下的。
> ⚠ 全是边缘态修复，老量具不会因此变绿/变红；新量具 `tools/_smoke_defect_fixes.cjs`（12 项：
> 静态守淘汰分支／主题写全局／resize 摘除／立刻重拨／代次守／清洗空组／切页不抛错）。
> 并行会话把抽屉改成 v189「联系人一行一位」后，`_smoke_shop` 的顶栏四钮钩子（`.dw-top-acts .dw-ic`）与
> 抽屉里的 `data-act=box/cabinet` 都成了死钩；改成量当前 `.drawer-list`，周边/展柜入口改走主页
> `.pf-play-b[data-k=box|cabinet]`——**不是功能回退，是量具跟着新结构走**（61/0）。
> 回归全绿：`check-project`／`_smoke_call`(221，首轮偶发 1 红，单跑复绿)／`_smoke_call_bg`(24)／
> `_smoke_ui_followup`(18)／`_probe_live_adjust`(34)／`_smoke_beauty_tabs`(28)／`_smoke_beauty_ext`(50)／
> `_smoke_page_polish`(39)／`_smoke_media_size`(20，首轮异常单跑复绿)／`_smoke_drawer_tidy`(30)／
> `_smoke_shop`(61)／`_smoke_group`(42)／`_probe_device_panel`(83)／`_smoke_perm_center`(50)，0 FAIL。
> 发版 0.3.218／`?v=`＝112837，dist／android-app/www／assets/public 已同步。

> ⚠ **2026-11-30 · 信箱八处优化（用户点 1–8，第 3 条口径＝「我要保存全部信件的」）**：
> ① **全量留信，一封不删**：`core.js mailDeliver` 与 `view-letter.js sendLetter` 两处
> `超 800 splice(0,200)` 一并撤掉。撑爆存储的是媒体不是文本（字节早在 IDB），别再替用户决定删哪封。
> 真写不进去时 `persist` 只在「由好变坏」那一拍派一次 `xz:store-full`，`app.js` 全局接住并提示
> 「这台设备 → 导出数据」；恢复了解锁，不每次防抖都吵。
> ② **导出连图一起搬**：新增 `XZ.mailExportBundle` / `XZ.mailImportBundle`，包里 `version:2` +
> `__mailMedia`（ref→dataURL）。只扫信件自身的 `img`/`imgs`，不碰字卡/聊天/装扮的图，不遍历整只 IDB。
> ⚠ 老 `mailExportText`/`mailImportText` **一字未动**——旧量具与别处调用照旧钩；老包没 `__mailMedia`
> 照常导入（media=0），缺字节明确提示「有 N 张图没在这份文件里」，不再静默空壳。
> ③ **标为未读**：`XZ.letterMarkUnread`（只认 from=ta，自己寄出的不标），读信底栏 `#lfUnread`
> 与批量条 `#bbUnread` 两处入口；`onUnread` 回信箱页重画。拆封自动已读仍只有 `openLetterSheet` 一处，
> 这枚是它明确的反向，不是第二条清未读的路。
> ④ **列表补关系不堆密度**：`.lt-rel`「回 {谁} · {哪天}」（跨册才写人名）、`title` 完整由头、
> `mb-who` 在选中某册的回信上也显示。**不加正文摘要**——列表是扫不是读，别重回一屏九类元素。
> ⑤ **空态给出口**：`data-empty-write` 滚回稿纸聚焦，`data-empty-reset` 清掉六栏/搜索/时间/状态。
> ⑥ **组合筛选**：`#ltWhen`（any/today/7d/30d/old）与 `#ltState`（any/unread/replied/fav/sent）
> 与六栏**正交叠加**，不是替换；`#ltQ` 的 `compositionend` 安卓 IME 病历一行没动。
> ⑦ **a11y 四处**：`<time datetime>`、稿纸 `aria-label="信的正文"`、`XZ.sheet` 加
> `role="dialog" aria-modal="true"`（只读屏语义，层栈/焦点口径不动）、分册与六栏 chips 加 `aria-pressed`。
> ⑧ CSS 在 muse-views.css 末尾 **v195**，只加不删 v194；data-*、class 钩子与 `--cx-panel-h` 全不动。
> ⚠ 已登记的**旧口径照旧**：未读蓝点不许回、蜡印「寄」不是第二发送钮、群不写信、草稿只留本机、
> 「全部标已读」只标当前册、进页不一把全标读——这八项一处没碰。
> 量具 `tools/_smoke_mail_v195.cjs` **49/0**（八组全带反向对照：旧截断吞 200 封／老包无
> `__mailMedia`／pointer-events 关掉点不动／摘掉属性读不到／「更早」档把信放回来）；
> 旧量具 `_smoke_mail_proactive` **93/0**、`_smoke_mail_tools` **76/0**，`check-project` 全绿。
> 新量具已被 `run_all.cjs` 自动收集（150 个），沿用 8793 端口（runner 顺序执行不撞）。

> ⚠ **2026-11-30 v210（用户拍板「1 3 4」，第 2 项暗格中文名解释后仍未点、不做）——抽字符第三轮**：
> ① **跨零点自动刷新**：`glyphPane` 挂 60 秒定时器，额度用尽时顺手重画倒计时，换日则 `glyphRoot()` 懒补额度
> ＋`XZ.touch()` 重画。⚠ **必须先读原始存档 `XZ.data.glyphs[cid].day` 再比**——`glyphRoot()` 自己就会懒重置
> 日期，先调用它就永远比不出换日（量具第一版就红在这条，修法已钉）。钩子 `XZ.glyphRefreshCheck` 给量具
> 模拟零点用，不用真等 60 秒；卸载时 `clearInterval` 并把钩子清回 null。
> ③ **详情写明住哪一册**：`openGlyphSheet` 遍历 `XZ.GLYPHS` 找 `c.name`，加 `.gs-chap`「在 X 册」，
> 省一次「在册子里看这枚」的跳转。
> ④ **稀有/闪光筛选丸** `#gpRare`（19 稀有＋2 闪光＝21 枚），跟 `#gpFilter` 是 AND 关系、不另存偏好；
> 两枚丸子包进 `.gp-filters` flex 同排，CSS v210 只把 v201 的 `.gp-filter` 改回 `inline-block;margin:0`。
> ⚠ 默认两枚都关，量具钉「10 册 / 114 格」的初始态。
> CSS 在 muse-views.css 末尾 **v210**（同日并行会话已占 v199–v209）。量具新增四条（21 枚筛选、
> 两丸同排不重叠、详情册名、跨零点补额度），`_smoke_glyph` **46/0**，`check-project` 全绿。
> 实渲改用量具的几何断言完成：临时端口落到了站点的免责声明＋密码门槛页（不是本功能），
> 已关掉该服务与标签页，原 8766 标签未动。

> ⚠ **2026-11-30 v219（用户点「1 + 2」：气泡皮 ＋ 发完不收键盘/正在输入/点回 App/吸附）**：
> ① **气泡**：原生 `XzChatFloat` 已是左右气泡（TA 左/我右/系统居中，图片、语音、长按引用、BubbleBox 限宽）；
> 这次补 **5 分钟一枚时间小戳**（`FloatBubble.t`，`SimpleDateFormat("HH:mm")`，`paintChatMessages` 里插居中小字）。
> 头行加 **↗** 与名字点击：`openMainChat()` 起 `MainActivity` 并带 `XzNotifier.EXTRA_CID`，复用通知唤回那条
> `handleNotifIntent → XZ.notify.openChat(cid)`，不新开桥。网页浮窗同步气泡皮（`.wf-row/.wf-bub/.wf-tm/.wf-sys`、
> 图片缩略图、语音时长、正在输入），打开按钮 `data-wf="open"` 走 `switchContact + XZ.go('home')`。
> ② **手感**：`send()` 不再 `input.clearFocus()`，发完键盘留着；`typing` 载荷在原生/网页都显示「正在输入…」；
> 松手吸附（原生 `savePos()` 靠左 1/3 贴左、靠右 2/3 贴右；网页 `endDrag` 同）；网页输入法聚焦仍上移。
> ⚠ 量具修了两条**自家探针的错**（不是代码）：B6d 的 `${bubbleSeed.me}` 写在单引号里没插值，改成直接取变量；
> B6e 的缩略图只在 `document.hidden` 时才回推，测试先冒充 hidden，读完再删。
> `_smoke_apk_keepon_float` **73/0**、`_probe_device_panel` 83/0、`check-project` 全绿。
> 截图 `_shots/_webfloat_chat.png`（网页气泡：时间戳＋TA 左/我右＋头行 ↗）。
> 发版 **0.3.219**／`?v=`＝112838；正式签名 APK `C:\Users\Administrator\Desktop\序字卡_v0.3.219-native-release.apk`
> （4356KB，sha256 `c5de54da1b46`，v1/v2 通过）。
> ⚠ **3 的「收成小球」不在这一版**：下一步做（头行「−」收成头像球、新消息亮点、点球展开）；别把它当成已完成。

> ⚠ **2026-11-30 v175 · 虚拟精神体「手账感」**（用户被连问几轮后给了方向词：手账感）：
> 前面都在调密度和层次，没给这页一个「是什么纸」的身份。这一刀只在白灰里加四个手账记号：
> ① 观察卡左上斜贴一小截 `--tint` 灰胶带（58×18、rotate(-3deg)，**只有一截**）；
> ② 观察正文用 `var(--f-fang)`，CDP `CSS.getPlatformFontsForNode` 实落 **FangSong**（本机 simfang.ttf），
>    标题仍无衬线——⚠ 判据只认平台实落字体，别拿 `document.fonts.check`；
> ③ 编号从裸 mono 变成 18px 小圆戳（仍由 `.sp-rd-t::before{content:attr(data-n)}` 画，文本节点不能动）；
> ④ 「这一场偶遇」与窝的搁架线改虚线。
> ⚠ 不加雪花/光点/纸纹底图（v99「显脏」），不加深色块（v173 撤回暗窗）。
> 119 项量具 + 28 项探针全过（新增实落字体与胶带断言）；截图 `_shots/_sp_daily_{top,bottom,night_top,night}.png`。
> 探针里 CDP 顺序必须是 `DOM.enable` → `CSS.enable` → `DOM.getDocument` → `CSS.getPlatformFontsForNode`，
> 反了会报「DOM agent needs to be enabled first」/「CSS agent was not enabled」。
> 版本 0.3.221／`?v=`＝112840。

> ⚠ **2026-11-30 v202 · 经期记录优化（用户拍板「1 2 3 4 5」）**——数据结构与「只记日期」口径一字未动：
> ① **起伏大不报假平均**：`XZ.Period.basis().volatile`（最近有效间隔平均绝对偏差 ≥7 天）为真时，
>    `predictCycle()` 取最近一次真实间隔，`nextStart()/predict()/dayState()` 全走它；`avgCycle()` 仍是真平均，
>    统计格照实显示。文案照说「最近几次 20、40、20 天，起伏较大」，不再报一个从没来过的「28 天」。
> ② 列表加「比平时早/晚 N 天」，偏差满 2 天才说，写成「早/晚」不带负号（量具守无负号）。
> ③ **老账不挡路**：`check()` 只有「日期最近的一条记录」未收尾才要求先补结束日，更早未收尾是老账，
>    只降级成列表标记；`stale()` 提示日期最近的未收尾，但超过 MAX_CYCLE(60 天) 的陈账不弹。
> ④ 跨午夜/跨月：`viewY/viewM` 不再 mount 冻结，「回到这个月」现取；加 `visibilitychange`，回前台发现日期变了整页重画，
>    mount 返回 cleanup。顺带修真 bug——`status()` 原用推算结束日判经期态，日子一过就跳出，
>    「已经第 N 天还没记结束」永远走不到；判定收口到内核 `activeOn()`（进行中只多认 STALE_EXTRA 天，与 stale 同闸）。
> ⑤ 跨度 >15 天标 `spanOf().long`，列表与编辑面板给核对提示，不自动改数据。CSS v202 只加 `.pd-longtip` 淡底，仍纯灰阶。
> ⚠ **实渲发现并修掉**：单行 `nowrap` 把「核对下结束日」整截成「这次 41 天…」——给带标记的行使 `.pd-row-tip`
>    放开两行（`-webkit-line-clamp:2`），普通行仍单行；截图 `_shots/period-v202-{empty-clean,data-list}.png`。
> ⚠ 量具 `_smoke_period` **89/0**（原 61 ok/3 FAIL 是量具自身过时：主按钮 stale 态误开编辑面板、dNew 落进已有区间、
>    三段间隔错写成两段，一并修正）；新增每项都带反向对照。回归 `_smoke_date_field` 43/0、
>    `_smoke_drawer_tidy` 30/0、`_smoke_apk_safearea` 126/0。备份 `_backup_period_20261130/`（含改动版 wip）。
> `?v=`＝112841。

> ⚠ **2026-11-30 v222（用户拍板「做 1 2」＋「旧规矩不需要了」）——补货通知点击与边看边调落段**：
> ① **补货横幅点了没反应**：`js/box.js` 的前台横幅 `action` 调了不存在的 `XZ.openChat(c.id)`
> （全仓只有 `XZ.notify.openChat`），异常被 `notify.js` 的 try/catch 吞掉，`XZ.go('box')` 也不执行。
> 改成 `if (XZ.notify && XZ.notify.openChat) XZ.notify.openChat(c.id); XZ.go('box');`。
> ② **外观页「边看边调」落错段**：`liveBtnHTML('bub')` 原来写死，页面/背景那两块改的却是栏位与壁纸（抽屉 `chr` 段）。
> 现在 `cur` 是 `page`/`bg` 就传 `chr`；老路 `#lkTabs` 切到 `bg`/`page` 时同步改 `#lkLive` 的 `data-live`
> （`wireLiveBtn` 在点的时候现读，不用重绑）。
> ③ **色相规矩改口径**（用户「旧规矩不需要了」）：`themes.css` 顶部与本节 §「冰蓝一套」都已改写——
> **UI 件仍只有冰蓝一支**（状态色不扩色相），但**天气主题的气泡按天色取绿/黄是明写的例外**：
> 那是天气的景，不是 UI 状态色，别再把雨后绿 `#e9f3e9`／晴天黄 `#fff7e4` 收成灰。
> ⚠ 旧段里「全站色相仍只冰蓝一支」是**历史记录**（当时讲抽屉图标不能染蓝），按新口径理解，别据此回改天气气泡。
> 量具 `tools/_smoke_defect_fixes.cjs` 扩到 **19 项**（新增：box.js 不再直调 openChat／入口点名 chr 且真摊栏位／
> 老路切页签同步／themes.css 写明例外／绿黄仍在）。
> 回归全绿：`_smoke_box`(72)／`_smoke_beauty_tabs`(28)／`_smoke_beauty_ext`(50)／`_probe_live_adjust`(34)／
> `_smoke_ui_followup`(18)／`_smoke_weather`(19)／`check-project`，0 FAIL。
> 发版随并行会话到 0.3.222／`?v=`＝112841，dist／android-app/www／assets/public 已同步。

> ⚠ **2026-11-30 v176 · 虚拟精神体「有颜色的手账」（用户「太白了不好看，哪是有颜色和设计感的手账」）**
> ——**本页明确翻掉早前白灰口径**，但作用域只在 `body[data-view="spirit"]` / `.sppage`，全站色相规矩不动；
> 用户传了壁纸（`data-bg="user"`）时不覆盖。v175 的手账形态（仿宋正文／圆戳／虚线／一截胶带）全留。
> 色板只三样：米色纸（昼底 `#e9e2d6`／纸 `#faf6ef`；夜底 `#1d1b19`／纸 `#292622`）＋
> 砖红（日期戳／序号／胶带／偶遇题／TA 标签，昼 `#a45c42`／夜 `#d49378`）＋灰绿（「我」标签，昼 `#5f7d6b`／夜 `#93ae9c`）。
> 其余字走同族暖墨，不是又冒出四五种颜色。本页把 `--paper/--text/--edge-*/--tint` 在 `.sppage` 上就地换成暖系令牌。
> ⚠ v172/v173 留下的 `.sppage .sp-window …` 选择器 Specificity 更高，砖红落不到日期戳与 TA 标签，v176a 用同级选择器压回去。
> 119 项量具 + 27 项探针全过，截图 `_shots/_sp_daily_{top,bottom,night_top,night}.png`。版本 0.3.223／`?v=`＝112842。

> ⚠ **2026-11-30 v196 · 信箱控制区收敛（用户实报「但是现在页面 ui 很杂乱很丑」）**
> 旧版信箱控制区五排（分册胶囊／六栏胶囊／搜索＋分组／时间＋状态／五枚管理胶囊），列表只剩三行可见。
> 收敛成三排：标题行（右侧「筛选」「管理」两枚文字口）→ 六栏文字页签 → 搜索框；
> 分册／分组／时间／状态收进 `#ltFilterPanel`，整理五枚收进 `#ltManagePanel`，两面板互斥、再点同一枚收起。
> 六栏**不再是胶囊**：直角＋2px 下划墨线，与 v106 同口径（两层胶囊会读成同级 tab）。
> 读信底栏四枚等权胶囊改一枚墨底主按钮 `#lfReply` ＋三枚文字次级，`#lfFav/lfUnread/lfDel` 钩子一个没动。
> ⚠ 所有 id / data-* / class 与 change/click 口径一字未改；面板只是默认 hidden，老量具按 id 取节点、
>   程序 `.click()` 照旧；真点量具要先点开对应面板。CSS `v196` 段在 muse-views.css 末尾（只加不删）。
> ⚠ **全局 `.flakes` 飘雪没碰**（用户上一轮诊断明确不关），白灰两色不变；
>   若用户这一轮说的「杂乱」也包含飘雪压字，那是另一个口径，另议别顺手关。
> 量具 `tools/_smoke_mail_v196.cjs` **26/0**（默认三排／面板真点互斥／页签形态／底栏层级／筛选生效，
>   反向对照：展开面板列表下移 62px、旧胶囊形态能被抓到、透明色不误判成墨底）。
> 回归 `_smoke_mail_v195` 50/0、`_smoke_mail_tools` 76/0、`_smoke_page_polish` 39/0、
>   `_smoke_mobile_touch_install` 12/0；`check-project` 绿。
> 三只旧量具同步适配：`_smoke_page_polish` / `_smoke_mobile_touch_install` 先展开管理面板再量几何与热区
>   （hidden 元素的 `::after` 不生成）；`_smoke_mail_v195` 窄屏判据改量 `#ltFilterPanel .lt-panel-row`
>   （原 `.lt-filter` 已不存在，量了等于空转）。截图 `_shots/mail_v196/{list,filter,manage,read}.png`；
>   改动前备份 `_backup_mail_ui_20261130/`。

> ⚠ **2026-11-30 v210（用户：「外卖和商店的全屏，全屏时要做独立的 UI 页面」）——外卖全屏从覆盖层升成真路由页 `#/takeout`，商场本就已是 `#/shop`（v196/v199），本轮不动**：
> v192 那层 `#takeoutPanel.wm-full` / `html.wm-full-open` **退场**（CSS 段就地删，别再挂回：它是盖在聊天上的临时层，不是页面）。
> **共用一份逻辑**：把原来关在 `XZ.ViewChuanxun.mount()` 里的外卖控制器（约 980 行）提升到文件级
> `XZ.TakeoutPanel.create(panel, opts)`，照 `XZ.GiftPanel.create` 同款；聊天底栏面板与 `#/takeout` 都调它。
> `opts.page` 只换外壳；`root/bottom/markNav/hidePanels/revealPanel/paintRpBalance/openRpEdit/hydrateMedia` 由调用方注入，
> 三枚纯函数（`moneyShort/artHTML/toneStyle`）挂静态给聊天消息卡与余额行复用。
> **所有钩子一字未改**：`#takeoutPanel`、`data-act="wm-*"`、`data-wm*`、`#wmQ/#wmNote/#wmGood*` 全留，老量具照旧下钩。
> 全屏按钮改成 `XZ._takeoutPageState = ctl.state(); XZ.go('takeout')`（跟 `gf-page` 同一手法），
> 新页 `XZ.ViewTakeout` 定义在 `view-chuanxun.js`（仿 `ViewBarBtn`），`app.js` 的 `VIEWS/VIEW_SRC` 加 `takeout`，
> **不新增脚本文件**（index.html / sw.js / shell-manifest 清单不用改）。顶栏 `data-go="home"` ＋ `XZ.back('home')`；
> 安卓返回键、侧滑由 hash 路由自动覆盖。`state()/restore()` 恢复当前页、选中店、分类、搜索词、备注与购物车明细；
> 购物车/备注/分类仍走 `xuzika-waimai-*` 本机键，下单仍走 `XZ.takeoutAdd/rpWalletAdd/push/touch`，账本没复制。
> **CSS v210（段号与并行会话撞过，以注释里的「外卖独立页」为准）**：写成 `.takeout-page/`/`.takeout-context/` 与
> **ID 级选择器 `#takeoutPanel.wm-page`**——后面 `#takeoutPanel` 的 ID 规则（`max-height:64vh`、白纸底、圆角、影）会压过类选择器，
> 必须 `#takeoutPanel.wm-page{height:100%;max-height:none;...}` 才铺满；`rp-body{flex:1;overflow:auto}` 让菜单在页内滚、底栏钉住。
> 两列大店卡／两列菜单卡／吸顶分类，仍是白灰＋既有 `--tint` 状态色，零新增色相；聊天里紧凑三列样式不动。
> 量具：新增 `tools/_smoke_takeout_page.cjs`（20 项：跳页、非覆盖层、状态恢复、两列大卡、加菜规格、下单落账、顶栏/安卓返回、控制台）；
> `_smoke_takeout.cjs` 的 [1b] 改路由口径，`_smoke_takeout_custom.cjs` 的全屏段改跳页＋回聊天后重开面板。
> 回归 `_smoke_takeout`(150/0)／`_smoke_takeout_page`(20/0)／`_smoke_takeout_custom`(23/0)／`_smoke_takeout_auto`(32/0)／
> `_probe_shop_takeout_opt`(19/0)／`_smoke_page_polish`(39/0)／`_smoke_fullscreen`(28P/1S)／`check-project` 全绿。
> ⚠ `_smoke_gift_cats` 在 `[7]` 崩在 `.gift-grid` 为空——**与本次无关**，改动前原样复跑同样崩（并行会话在改商场页）。
> 截图 `_shots/_takeout_page_{chat_panel,day,check,night}.png`（脚本 `_scratch/xz_takeout_page_shot.cjs`）。

> ⚠ **2026-11-30 v177 · v176 配色与胶带撤回**（用户：「ui 都飞了，颜色丑死」）：
> 360 宽实量 `scrollWidth=innerWidth=360`，**没有横向溢出**；「飞了」是那截斜贴胶带＋米色/砖红/灰绿
> 一起把观感搅乱，不是布局崩。处理：
> ① `body[data-view="spirit"]` 上的 `--sp-*` 全部映射回全局令牌（不写第二套色值），
>    `--sp-bg` 仍取 `--bg-2` 与 v174 页底层次一致；
> ② `.sp-papers::before` 胶带 `display:none`，别再挂回去；
> ③ 手账的**结构**保留：仿宋正文、18px 小圆戳、虚线分隔、搁架——只去色，不去形。
> ⚠ 这页以后要颜色，先让用户给参照；砖红/灰绿这一套不要自己再试。
> 119 项量具 + 27 项探针全过，截图 `_shots/_sp_daily_{top,bottom,night_top,night}.png`。版本 0.3.227／`?v=`＝112845。

> ⚠ **2026-11-30 v226（用户拍板「3 的小球 + 1 语音播放 + 2 图片点开 + 3 的 +」）——浮窗收球与三枚活按钮**：
> ① **小球**：原生 `XzChatFloat.collapse()/expand()/buildBall()/paintBall()`——头行「−」收成 56dp 头像球
> （`pos_ball` 记位置、可拖、未读右上角、点球展开回原 mode/size，`avatarBmp` 从 `applyAvatar` 缓存）；
> 小球期间 `apply` 只更新头像/未读、**不因 mode/size 变化拆球**。网页同款：头行「−」、`.wf--ball` 54px、
> `xuzika-chatfloat-web-ball` 记收起态、`wfPosGet('ball')` 记位置、点球 `expandWebFloat()`。
> ② **语音**：`XZ.floatPlayVoice(cid,mid)` 用 `m.inline`／`XZ.media.url(m.media)` 播；网页气泡 `data-voice-mid`
> 直接调；原生 `playBubbleVoice(b)` 走 `MainActivity.evalFloatJs`（**新增静态出口**，页面没就绪静默跳过）回
> WebView 执行同一支 JS。点同一段再点＝停，`guardAudio` 照旧。
> ③ **图片**：网页 `wfLightImage` 摊 `.wf-light` 全屏灯箱（`m.inline`/`media` 原图）；原生读不到 IDB 原图，
> 点图 `openMainChat()` 回聊天页看原图（这是边界，不是偷懒）。
> ④ **「+」**：原生 `plusRow`＝图片（`QuickReplyActivity` 那张小卡本来就有图片/语音）／拍一拍（`XzBridge.OP_POKE`）／
> 表情（回 App 聊天页挑）；网页 `.wf-plusrow`＝图片（`XZ.readImageScaled` + `quickImage`）／拍一拍（`quickPoke`）／
> 表情（回聊天页）。输入行左端 `+` 就地摊开/收起，不新开面板。
> 量具 `_probe_device_panel` **86/0**（F 段新增：收球 54×54、点球展开、+ 摊出三枚）；`_smoke_apk_keepon_float`
> **74/0**（A31 静态守 `buildBall/pos_ball/playBubbleVoice/floatPlayVoice/plusRow/OP_POKE/evalFloatJs`）；
> `check-project` 全绿。截图 `_shots/_webfloat_ball.png`（54px 球＋未读 2）、`_shots/_webfloat_plus.png`（+ 三枚）。
> 发版随并行会话到 **0.3.227**（本支 changelog 条目在 0.3.226）；本支出的正式包
> `C:\Users\Administrator\Desktop\序字卡_v0.3.226-native-release.apk`（4361KB，sha256 `247674153b4b`，v1/v2 通过）。
> ⚠ 原生语音/图片/小球都只编译验证，真机手感（尤其游戏里点 ▶ 是否出声）要装 0.3.226 实测；别把「编译过」当「真机验过」。

> 2026-11-30 经期优化二改（用户看 v202 截图点名 4 处全修）：`paintList()` 长跨度 `spanOf().long` 行只报
> 「跨度偏长，核对下结束日」，间隔/偏差整段不摆、天数标题已说不再重复；老账「没收尾，点这行补上」
> 改中性「没收尾」（**推翻上一轮量具口径**）。数据本身没错，别动内核计算。截图脚本公告遮挡改注入 CSS
> `#boot,.confirm,.hello-card{display:none!important}`（异步重建 remove 不住）。量具 `_smoke_period` **91/0**，
> date_field 43/0、drawer_tidy 30/0；备份 `_backup_period_fix2_20261130/`。`?v=`＝112846。
> ⚠ 本轮 `apk_safearea` 123/3 红在 E2c/d/e 通话舞台安全区，并行会话动通话模块所致，与经期无关。

> ⚠ **2026-11-30 v228（用户两张真机图：「聊天悬浮小框在手机其他页面还是不显示内容」＋「我本来就是想出现在手机其他页面，不是出现在 apk 内」）——
> 系统浮层空白真因＝ScrollView 宽度 0；APK 内撤掉网页浮窗**：
> ① **空白根因不是数据**：`XzChatFloat.buildChat()` 里 `box.addView(scroll, new LinearLayout.LayoutParams(0, 0, 1f))`——
> 竖向 `LinearLayout` 的 weight 只分**主轴向（高）**，`layout_width=0` 不会长出来，ScrollView 恒 0 宽，里面的
> `bubbleList`／气泡／空态字全被压成 0 宽＝用户看到的「有头无身」。改成
> `(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)`。⚠ 这是**唯一真因**；前几轮的 `lines`／`bubbles` 数据链是必要的，
> 但宽度不修，数据再多也看不见。量具加 **A32** 静态守这一行（`width=0` 回归会红）。
> ② **APK 内不再出现站内网页浮窗**：`XZ.webFloatSync` 开头 `if (XZ.apk && XZ.apk.on && XZ.apk.on()) { wfHide(); return false; }`。
> 网页浮窗只给浏览器/PWA；APK 里只留**系统浮层**（盖在手机其他应用/桌面上），不盖自家设置页。量具加 **B6h**
> （mock APK 里 `XZ.apkFloatSet(true)` 后去 `#/cards`，`#xzWebFloat` 不存在或 display none）。
> ③ 系统浮层现在：头行「− ↗ ×」、正文左右气泡、输入行「+」；背景滚动/键盘避让照旧。真机要看到内容，
> 必须装 **0.3.228**（旧包宽度仍 0）。
> 量具 `_smoke_apk_keepon_float` **76/0**（A32＋B6h）；`_probe_device_panel` 86/0（浏览器网页浮窗照旧）；`check-project` 全绿。
> 发版 **0.3.228**／`?v=`＝112847；正式签名 APK `C:\Users\Administrator\Desktop\序字卡_v0.3.228-native-release.apk`
> （4363KB，sha256 `4de3ece43f51`，v1/v2 通过）。
> ⚠ 这一轮没做新形态，只修「看不见」和「出现在哪」；小球/语音/图片/+ 的代码都在，等系统浮层能看见后再真机验。

> ⚠ **2026-11-30 v222 · 信箱信笺重画（用户「需要重新设计 ui」→ 范围只重做信箱页、方向信笺质感）**
> 把「一张横线白卡」做成摊开的信笺：页头标题左 3×16 墨标；稿纸方角 4px＋左侧订口竖线（在 padding 区不压字）＋
> 抬头双线（上下发丝）＋横格改发丝＋落款上方 72px 签名线＋蜡印（仍是 SPAN）；
> 列表做成一叠信笺卡：每行左侧 3px 装订线（未读加深 `--edge-strong`）＋信封图标 20→24px＋方角；信箱题名前 12×2 墨标。
> ⚠ **作用域锁 `.lt-scroll`（写信页）**，读信层 `.letter-full.lt-read` 一律不吃这些（签名线/方角/订口竖线都没有）。
> ⚠ 一个字没碰：横线周期 30.75px／`background-position:0 14px`（对齐血泪）、`.wax` 是 SPAN、
>   `#ltSend` 唯一墨底 CTA、所有 id/data-*/class 钩子、`--cx-panel-h`。**纯 CSS 追加，JS 未动**。
> 白灰两色，不加色相、不加雪花光点纸纹底图（v99 判过显脏）。
> 量具 `tools/_smoke_mail_redesign.cjs` **25/0**（含反向：按回纯纸量不到订口线、周期改 31.75 抓得到）；
>   回归 `_smoke_mail_v195` 50/0、`_smoke_mail_v196` 26/0、`_smoke_mail_tools` 76/0、`_smoke_page_polish` 39/0。
> ⚠ 量具坑：① DPR=2 下 1px 发丝 computed＝0.666667px，别按 1 全等；② 不存在的伪元素 width 返回 `auto` 不是 0；
>   ③ 读信关闭后 `.lt-scroll.scrollTop` 停在 142，截图前必须滚回 0 否则抬头滚出视口（一度误判「抬头消失」）。
> 截图 `_shots/mail_redesign/{list,paper,read}.png`；备份 `_backup_mail_redesign_20261130/`。
> 发版随并行会话到 0.3.228／`?v=`＝112847，dist 已按最新重出。

> ⚠ **2026-11-30 输入法「中间插字跑到句末」真因兜底（用户第三报「依旧输入文字会被强制跳转显示到最末」）**：
> 用户两张真机图：光标把手停在「如果完全交给你」之后（第 5 个字），提交的「个」却出现在整句末尾。
> 这说明病不在排版、也不只是选区——**字已经被插到错误的位置**，`XZ.keepCaret` 补选区等于承认它。
> 真机时序是「组词开始时光标还对、提交那一下平台把插入点挪到 `value` 末尾」，于是新串成了「原串 + 追加」。
> 修法在 `js/core.js` 的 `XZ.keepCaret` 之后新加一段**文档级 capture 兜底**（`compositionstart` / `compositionend` / `input`）：
> ① `compositionstart` 记下 `{value, 选区}`（就是输入法的起笔位）；若起笔位已被甩到 `value.length`、
>   而最近一次「人做出来的」位置（pointerup / click / focusin / keyup / 非组词的 input 记下的 `last`）还在中间，
>   先把光标放回去再让输入法组词；
> ② `compositionend` 用 `pureInsert()` 判「前后两串只差中间多插了一段」：
>   · 插在中间、只是光标被甩到末尾 → 只补光标，不动字；
>   · 字被接到末尾而组词起点在中间 → 把追加段搬回起笔位（**光标用 `b.s + ins.length`，不是追加段的末尾**）；
> ③ 搬完再在 rAF 与 120ms 后各补一次光标（平台那次甩光标常晚一步）。
> ⚠ **别听 `selectionchange`**：平台甩光标也会派它，听了就等于认了那次甩，起笔位永远量不到中间。
> ⚠ 三道判据同时成立才动手：只认 INPUT/TEXTAREA、只认纯插入、只认起笔位不在末尾——桌面浏览器、
>   正常输入法、用户真的点在句尾（反向对照 C），一个字都不会被搬。替换选中段（非纯插入）一律不猜。
> 量具 `_scratch/xz_caret_end_guard.cjs` **11/0**：A 起笔前被甩／B 提交时被甩（用户图里的时序）／
> C 正当句尾输入不被搬／D 普通中间插字照旧／G 字对了只补光标／H 替换选中段不猜／E 面板不自己滚／
> F 发出去的题目是修正后的句子。回归 `tools/_smoke_ask_caret.cjs` 10/0、`_scratch/xz_ask_caret_webview2.cjs` 7/0、
> `_smoke_ask_extras` 32/0、`_smoke_ask_clear` 40/0。
> 发版 **0.3.230**／`?v=`＝112849（`js/version.js`／`js/changelog.js`／`index.html`／`sw.js`／`tools/shell-manifest.json`），
> `dist/` 与 `android-app/www/` 已重出同步，正式签名 APK
> `C:\Users\Administrator\Desktop\序字卡_v0.3.230-native-release.apk`（4371KB，sha256 `6d4345bdcf43`）；
> 已开箱验过包内 `assets/public/js/core.js` 带这段守卫。⚠ 上一支会话的 0.3.228/0.3.229 改动一并含在此包内。

> 2026-11-30 经期优化三改（用户「1＋3」）：① `nextStart()` 改成 `max(最后一条开始+预测周期, 该次结束日+1)`——
> 41 天长跨度不再算出「本次还没完就已经下次」（旧口径实测 10/1~11/10 报下次 10/28）。正常 5 天经期不受影响。
> ② 统计格「下次预计」在 `status().next` 存在时渲成 `button#pdNextJump.pd-nextjump`，点一下 `viewY/viewM`
> 跳到下次所在月并重画月历＋平滑滚动；空档仍退回死文本 `div`。CSS 在 muse-views.css **v221** 段（纯灰阶）。
> 量具 `_smoke_period` **97/0**（[15] 预测基准＋[16] 跳月，均带反向对照）；date_field 43/0、drawer_tidy 30/0、
> `npm run check` 绿（0.3.232 / 112851）。备份 `_backup_period_fix3_20261130/`。截图 `_shots/period-v202-top.png`。
> ⚠ 进行中的超长记录仍可能「已过」——那是 `stale()`/nudge 该管的事（先补结束日），别在 nextStart 里滚动推进预测。

> ⚠ **2026-11-30 v230（用户「要」＝做上一条建议的外卖独立页首屏收口）——顶栏是唯一标题，重复说明并进收件人纸卡**：
> 本轮只动 `js/view-chuanxun.js` 的 `XZ.TakeoutPanel` 页面档与 `XZ.ViewTakeout` 页面壳，聊天面板形制与全部 `data-act` 钩子不变。
> ① **面板头**：`pageMode` 下不再渲染「外卖 · 联系人」标题，改一行右对齐小工具条（搜索／订单／我的菜）；聊天档仍是原来的抬头＋收起。
> ② **收件人纸卡变成一处说清**：给谁点（`.takeout-to` 槽，控制器 `paintPageContext()` 渲染两枚 `[data-wmto]`）、余额（`.takeout-context-bal`，`paintRpBalance` 注入）、
> 与头像/称呼同卡；面板里原来的 `.wm-seg` 与 `.rp-balance` 在页面档不再渲染（结算页同样收起，避免「送到哪」说两遍）。
> ⚠ 控制器新增 `opts.contextEl`：它就是 `.takeout-to` 槽本身，**别再往里 querySelector 一层**（本轮实踩，segN=0）。槽上点 `[data-wmto]` 走控制器同一支判定，
> 按当前 `wm.page` 决定重画 list/check 还是只刷纸卡；`paintPageContext()` 挂在 4 处 `wmBindCommon(p)` 之后保持选中态同步。
> ③ **引言三行压一行**：`wm-fs-intro` 只留「20 家店 · 200 道菜」mono 小字；「今天想吃什么／挑一家，慢慢选」删掉。
> ④ **两列店卡下 `.wm-shop-picker` 仍是 flex**，`.wm-pick-label`「选一家」会被垂直居中到整组卡片中间——页面档直接 `display:none`（大店卡自己就是选一家）。
> seg 两枚 `min-width:168px`＋`white-space:nowrap`，别把「点给TA」折成两行。
> CSS 在 muse-views.css **v230**（段号与并行会话撞过，按段题「外卖独立页首屏收口」找）。
> 实测 430×920：第一张店卡 y **405 → 289**，一屏从 3 行店变 4~5 行。昼夜截图 `_shots/_takeout_page_{day,night}.png`。
> 量具 `_smoke_takeout_page.cjs` 扩到 **29 项**（新增：无重复标题、面板内无余额行、引言一行、纸卡两段 seg、店卡进首屏上半、纸卡切「自己吃」带进结算、结算页不再重复送到哪）。
> 回归 `_smoke_takeout`(150/0)／`_smoke_takeout_page`(29/0)／`_smoke_takeout_custom`(23/0)／`_smoke_page_polish`(39/0)／`check-project` 全绿。
> ⚠ `_smoke_takeout_auto` 31/1 的红是「摘要带概率与间隔」——`js/app.js` 设置行摘要现为 `35% · 一天最多 1 顿`（不含 `120~360`），并行会话改的，与本轮无关。

> ⚠ **2026-11-30（用户：「1 2 3 4 5 6 7」＝上一轮列的七条浮窗缺陷全做）——小窗收尾：原生语音/看图、已读、署名、载荷限流**：
> ① **原生语音**：网页 `apkFloatMakeAudio` 只备**最近 2 段、每段 ≤500KB** 成 data URL（`apkFloatAudios`，随 `apkFloatPrimeMedia` 备、备好 hidden 时回推）；
> 气泡带 `audio`；原生 `playBubbleVoice` 优先 `playNativeAudio`——写 `cacheDir/xzk_v_*.dat` 后 `MediaPlayer.create(Uri.fromFile)` 播，
> 播完/出错删文件；容器不支持或没备到才回落 `playBubbleVoiceWeb`（旧的 evalFloatJs → `XZ.floatPlayVoice`）。**不再全靠 WebView**。
> ② **原生看图**：新增 `XzImageView.java`（`TYPE_APPLICATION_OVERLAY` 全屏暗底＋CENTER_INSIDE＋×，`XzBitmap.decodeDataUrl(2048)` 下采样防 OOM）；
> 网页 `XZ.floatSendImage` 按消息 id 取 `m.inline`/`XZ.media.url` 完整字节，经新桥 `XZAndroid.showFloatImage(dataURL)` 交原生；
> 原生图片气泡点击 `requestFloatImage` 走 evalFloatJs → 网页交图 → 原生全屏。⚠ **取字节这一跳仍要 WebView 活着**；WebView 被冻结时图打不开，是残余依赖。
> ③ **未读自动清**：新增 `XZ.floatMarkSeen(cid)`（`markChatSeen` + `apkFloatSync`）；原生聊天窗停留 **1.2s** 调、网页浮窗 **1.4s** 调，
> 只在 chat 模式、非小球、未读>0 时挂（tick 重画不重置钟）；头行/球上的未读会自己消。
> ④ **群聊署名**：`XZ.apkFloatBubbles` 给群 TA 气泡补 `senderName`（`XZ.memberName`），原生 `FloatBubble.senderName` 在气泡顶部加 10sp 灰名；
> 网页 `.wf-bname` 同上。
> ⑤ **载荷限流**：30 条里 **照片只留最近 4 张缩略图、表情包留最近 8 枚**（表情条要用），其余删 `thumb`；原生无 thumb 的图片气泡**回落到 `[图片]` 文字**
> （修了限流后「既无图又无字」的空泡）。
> ⑥ **小球两个量具没覆盖的洞**：`collapse()` 现在 `saveBallPos()`（否则前台/后台一轮后球回 0,0）；`apply()` 的 collapsed 分支先写 `sizeW/sizeH`
> （否则收起期间改尺寸、展开还是旧大小）。量具 A33 守这两条。
> ⚠ **第 3 条（表情/语音入口）由并行会话已做**：`plusRow` 有「图片/语音/表情/拍一拍」，表情条 `paintStickers` 用最近表情包缩略图 + `OP_STICKER`；
> 语音按钮 `toggleVoice` 开 `QuickReplyActivity` 录（浮层里不自己录，Android 11+ 麦克风只给前台 Activity）。
> ⚠ **第 7 条（后台依赖）**：语音已原生；看图取字节仍走 WebView；「回 App」开 Activity 有 `SYSTEM_ALERT_WINDOW` 权限的豁免，个别 ROM 仍可能拦，真机验。
> 量具 `_smoke_apk_keepon_float` **77/0**（A32 宽度、A33 小球位置/收起尺寸）／`_probe_device_panel` 86/0／`check-project` 全绿。
> 发版 **0.3.256**／`?v=`＝112870；正式签名 APK `C:\Users\Administrator\Desktop\序字卡_v0.3.256-native-release.apk`
> （4409KB，sha256 `3d1247a37d7a`，v1/v2 通过）。

> ⚠ **2026-11-30 v258（用户圈了抽屉「其他功能」那一列：「圈起来的矢量图视觉上大小不一样，很突兀」）——图标按墨迹面积归一**：
> 病根不是 CSS：九枚全是 `22px`／`viewBox 0 0 24 24`／`stroke-width 1.5`，量出来却差三成——每枚**自己画多大**不同。
> 实测墨迹（`tools/_probe_drawer_icons.cjs`，单位 px）：字卡库 15.4×12.1、信箱 16.1×11.7、占卜 11×16.1、经期 **15.4×16.0**、
> 日程 10.3×14.5、记录 **13.9×10.3**、搜索 13.9×13.9；几何均值 12.0~15.7（**极差 1.31 倍**），
> 另有两处内容中心偏下（日程 y 13.1、记录 y 14.0，格子中心 12）——竖排看下来「有的胖、有的瘦，还坐得不齐」。
> 修法：以 **13.9 几何均值**为口径（字卡库／信箱／搜索本来就在这档，`path` 一字未动），
> 占卜 ×1.045、经期 ×0.885、日程 ×1.14、记录 ×1.16，各套一层 `<g transform="translate(12 12) scale(s) translate(-cx -cy)">`，
> 把内容中心也一并拉回 (12,12)；**描边反着除**（`stroke-width = 1.5/s`），线宽仍钉 1.5 用户单位＝1.375px——
> 这一列的统一感一半来自「同一条线」，`s` 一改必须同步改描边。
> ⚠ 四枚只在抽屉列表里用（`DI.period/stats/pin/divine` 全仓只有那一处引用），不牵动底栏与联系人页；
> 外观（星＋小星）虽然 bbox 中心偏右 2.2，但主星本来居中，**别按 bbox 去正它**。
> 判据：`tools/_probe_drawer_icons.cjs`（数值，现 13.7~14.3／1.04 倍）＋ `_probe_drawer_icons_ab.cjs`（改前改后对照图），
> 出图 `_shots/probe/dw_icons_before_after.png`、`dw_full.png`。发版 **0.3.258**／`?v=`＝112871；备份 `_backup_drawer_icons_20261130/`。
> ⚠ 再动这一列先跑量具——它是全站最密的一列竖排，差 1 个单位就看得出「不齐」。
