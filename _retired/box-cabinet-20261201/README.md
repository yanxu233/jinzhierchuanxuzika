# 周边 ＋ 展柜 · 退场归档（2026-12-01）

这里是从「序字卡」里整块撤下来的 **周边生态** 与 **展柜**。代码是撤场当天的原样，
以后想搬到别的站，直接从这里拿；想把它们接回序字卡，按下面的「原接入点」一节放回去即可。

> 撤场范围：`#/box`（逛周边店 / 抽赏 / 线上购买 / 定制 四渠道 ＋ 账本 ＋ 到货提醒）、
> 盲盒抽取与「整盒战果」、周边/杂物/谷子聊天卡、`#/cabinet` 展柜与柜型铺子，
> 以及它们在 30 秒总钟里的后台行为、权限项、联系人页入口。
>
> **没有撤**：商场／礼物（`#/shop`、`js/gift-panel.js`、`js/shop-art.js`）、
> 抽字符（`#/glyph`）、红包、外卖。这些与周边是两套东西。

## 一、文件清单

```
js/
  box.js            周边内核：周边池、盲盒/抽赏、四渠道、账本、订单、到货、杂物、
                    谷子默认图（XZ.SHOP_ART / goodsArtHTML）
  view-box.js       #/box、#/box/log、#/box/notices 三页
  cabinet.js        展柜内核：柜型、摆件、布局、命名预设、照片、TA 摆柜
  view-cabinet.js   #/cabinet 整页
  cutout.js         周边上传的抠图去背（只被周边页用；lib 批量图走的是 media.pickImages）
tools/
  _smoke_box.cjs            周边内核量具
  _smoke_box_cut_shape.cjs  抠图形制量具
  _smoke_cabinet_drag.cjs   展柜拖拽量具
  _smoke_shop.cjs           周边四渠道量具
  _probe_cabinet_*.cjs      展柜探针
  _probe_shop*.cjs          周边页探针（*_takeout_opt 里也含一条展柜断言）
css/
  muse-views.full-snapshot.css   撤场当天的整份样式快照（见第五节）
```

## 二、原接入点（接回去时要改的地方）

### 1. 加载顺序（`index.html` / `tools/shell-manifest.json` / `sw.js` 的 SHELL）

原顺序（**不能颠倒**：`box.js` 先于 `view-box.js` 与 `view-chuanxun.js`）：

```html
<script defer src="js/box.js?v=..."></script>
<script defer src="js/cabinet.js?v=..."></script>
<script data-lazy-src="js/cutout.js?v=..."></script>
<script data-lazy-src="js/view-box.js?v=..."></script>
<script data-lazy-src="js/view-cabinet.js?v=..."></script>
```

`js/cutout.js` 只是 `#/box` 的按需依赖，不参与首屏。

### 2. 路由（`js/app.js`）

```js
VIEWS: {
  box: 'ViewBox',
  'box/log': 'ViewBoxLog',
  'box/notices': 'ViewBoxNotices',
  cabinet: 'ViewCabinet'
}
VIEW_SRC: {
  box: 'js/view-box.js', 'box/log': 'js/view-box.js', 'box/notices': 'js/view-box.js',
  cabinet: 'js/view-cabinet.js'
}
VIEW_DEPS: {
  box: ['js/cutout.js'], 'box/log': ['js/cutout.js'], 'box/notices': ['js/cutout.js']
}
```

### 3. 后台钟（`js/app.js` 的 30 秒 `setInterval`，前台与后台两支都要加）

```js
tick('boxTick');          // TA 来拆你的周边
tick('boxUrgeTick');      // 架空时催你上架
tick('cabTick');          // TA 来摆柜子
tick('shopTick');         // TA 自己逛店买周边
tick('storeRestockTick'); // 店里的限定补货
tick('buyTick');          // 网购/定制订单结算
```

夜里让位在各自 tick 内部读 `XZ.nightOn()`；总钟只负责给它们机会。

### 4. 权限项（`js/core.js` 的 `XZ.PERMS`）

```js
{ id: 'box',     group: 'initiative', name: 'TA 来抽你的周边', ... }
{ id: 'cabinet', group: 'initiative', name: 'TA 来摆柜子', ... }
{ id: 'shop',    group: 'initiative', name: 'TA 自己去买周边', ... }
```

以及「回复设置」行为页里的 `box` 行（`#stBoxGap` 三档节奏 ＋ `taBoxNotice` 的提醒四选）
与 `js/app.js` 里对应的 `#stBoxGap` 点击、`paintSegs()` 回显、`XZ.noticePreviewHTML('urgeMode', ...)` 分支。

### 5. 联系人页入口（`js/view-profile.js`）

原为头像下一条 `.pf-play` 文字链，三项：

```html
<button class="pf-play-b" data-k="cabinet">展柜</button>
<button class="pf-play-b" data-k="box">周边</button>
<button class="pf-play-b" data-k="glyph">抽字符</button>
```

撤场后只留「抽字符」。

### 6. 聊天页（`js/view-chuanxun.js`）

- 消息类型白名单 `FWD_MSG_KEYS`：`box` / `shop` / `junk`。
- 渲染分支：`kind='junk'`（杂物卡）、`kind='shop'`（谷子收藏票根）、
  `kind='boxsum'`（整盒战果）、`kind='box'`（单枚抽选券）。
- 打开详情：`openBoxDetail`、`saveBoxCard`、`saveBoxSumCard`、`boxCardImage`、
  `boxNoText`、`copyBoxLine`、`drawShaped`（谷子形制 canvas）。
- 点击代理：`.bs-save`、`[data-box-go]`、`.box-card.tk-card`。
- `msgKey()` 里的 `m.box` / `m.shop` / `m.junk` 签名。

### 7. 数据与存档（`js/core.js`）

这些桶在 `XZ.load` 白名单里，**撤场时没有删**（老存档里已有的数据照常读入、照常随导出走）：

```js
data.boxPool     // 周边池（图字节在本机 IndexedDB，条目只存钥匙）
data.boxes       // 按人各一本集邮账＋付款偏好
data.boxArchive  // 往盒收集册
data.cabinet     // 按人各一口柜子（items 是快照，k 是 IDB 裸钥匙）
```

相关设置键：`settings.boxPayMode`、`boxDrawPrice`、`boxGap`、`shopArt`、
`urgeMode` / `urgeAt` / `urgeNextAt`，以及 `rpWallet`（余额，红包/礼物也在用，别删）。

`core.js` 里还留着两条**历史文案迁移**（旧「替 TA 付了」→「用 TA 的余额付了」、
清掉「归进了周边架」的系统行）。它们只洗老消息、不产生新行为，撤场后保留，
量具 `_smoke_bank_migrate.cjs` 仍在守。

### 8. 其它文案/统计点

- 聊天列表副行：`last.kind === 'box'` → 「周边 · 名字」。
- 聊天搜索类型名 `msgKindName` / `csBodyOf` / 统计 `ST_TYPES` 里的 `box`。
- APK 小窗文本 `apkFloatText` 的 `[周边]` 分支。
- 这些撤场后按普通消息处理（老消息有 `m.text`，仍能读成一句）。

## 三、数据不清理（重要）

用户存档里的周边池、柜子、周边消息**没有被删**，只是不再有入口和渲染。
这是有意的：清理是不可逆的，而保留下来的数据不影响其它功能。
如果以后要彻底清掉，至少同时处理：

1. `data.boxPool` / `boxes` / `boxArchive` / `cabinet` 四个桶；
2. 这些桶引用的 IndexedDB 图片钥匙（清桶后才会被「查看存储」判成孤儿）；
3. 聊天里 `kind: 'box'|'shop'|'junk'|'boxsum'` 的老消息（现在会退化成普通气泡）。

## 四、移植到别的站时需要的宿主能力

这五个文件都挂在全局 `XZ` 上，不是独立包。搬走时至少要提供：

- `XZ.esc`、`XZ.ta` / `XZ.lang.conv`、`XZ.toast`、`XZ.sheet`、`XZ.confirm`、`XZ.downloadBlob`
- `XZ.contactId` / `XZ.contactName` / `XZ.isGroup` / `XZ.memberName`
- `XZ.data` 与 `XZ.touch` / `XZ.save`（周边与展柜的桶要能持久化）
- `XZ.media`（`url` / `pickImage(s)` / 图片字节在本机 IDB）
- `XZ.rpFen`、`XZ.rpWallet`（付款与余额）
- `XZ.permOn` / `XZ.behaviorOf` / `XZ.nightOn`（后台钟的闸）
- `XZ.push`（往聊天落 system 行 / 卡片）与 `XZ.notify`
- `XZ.icon.back` / `XZ.sheet` 的整页壳（`view-*` 三页）
- `XZ.shopArtKey` / `shopArtSet` / `shopArtDel`（用户自传谷子图；定义在 `box.js` 内，
  但读写的是 `settings.shopArt`）

`box.js` 自己定义了 `XZ.MERCH_CATS`、`XZ.SHOP_GOODS`、`XZ.ONLINE_GOODS`、`XZ.CUSTOM_CATS`、
`XZ.SHOP_ART` 等目录与默认图，不依赖 `js/shop-art.js`（那是商场的）。

## 五、CSS 归属

撤场时**没有删 CSS**：`.shop-*` 与商场（`#/shop`、`js/gift-panel.js`）共用，
按前缀整段删会误伤商场；逐条拆又容易漏掉 `@media` 里的覆盖。所以规则原样留在
`css/muse-views.css`，功能撤掉后它们只是不再被渲染（死规则，不影响其它页）。

要整体搬走或以后清理，按段题 grep 这些段落（行号是撤场当天快照的，往后可能位移）：

| 段 | 内容 |
| --- | --- |
| v24 | 抽盲盒（#/box） |
| v31 / v34 / v35 / v39 | 柜子、悬浮亚克力架、柜型铺子、谷子形制 |
| v72 / v74 / v76 / v78 / v81 | 抽屉顶栏旧钮、周边页页签、四渠道、默认图、对齐骨架 |
| v100 / v101 / v102 / v103 | 周边货架、顶部收口、查找收藏合并订单、限定库存与消息 |
| v119 / v120 / v121 / v122 | 周边页收口系列 |
| v142 | 聊天谷子卡（收藏票根） |
| v154 / v156 | 展柜撤纸条、字阶与周边控件 |
| v183 / v187 / v189 / v192 | 展柜拖拽、两种柜型收尾、摆件选择器、照片与命名布局 |

`css/muse-views.full-snapshot.css` 是撤场当天的完整副本，可直接 diff 找回任何一条规则。

## 六、接回步骤（最短路径）

1. 五个 `js/` 文件放回原位，按第二节第 1 条的顺序挂进 `index.html`、壳清单与 `sw.js`。
2. 按第二节 2–7 条把路由、钟、权限、联系人入口、聊天渲染接回去。
3. 数据桶已在 `core.js` 白名单里，不需要迁移；老存档直接能看。
4. CSS 已在 `muse-views.css` 里，不需要动。
5. 把 `tools/` 里的量具放回 `tools/`，跑 `node tools/_smoke_box.cjs` 等验一遍。

> 具体的「删掉了哪几行」看撤场前的基线提交 **01481ef**：
> `git show 01481ef:js/app.js`、`git show 01481ef:js/view-chuanxun.js`。
> 撤场与归档已提交在 **be2e9a5**，现在的 HEAD 里功能已经不在。
