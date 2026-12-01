# 冬 · 素材与用法

序字卡的冬季皮肤素材。全部可自由使用，没有授权限制。

## 〇、这一版的定调（2026-11-16 改）

**就是冬天。** 纸是雪白（亮，不灰、不暗），墨是冷墨，冰青是雪与霜的光，
屏上最上是天光与远处雪岭，底下一层雪地反光。
雪地上的一方印也是冰蓝的——全站只有这一支色相，别更多。

（前一版把冬天做成了米白暖调，那是错的：冬天就按冬天做，别拿暖色充数。）

## 〇bis、聊天页的窗外（2026-11-21 加）

`chat-snow.webp`（昼）／`chat-snow-night.webp`（夜）是聊天页铺在**整个消息区背后**的那层雪景。
底版来自 Pexels：

| 文件 | 底版 | 来源 | 授权 |
|---|---|---|---|
| `chat-snow.webp` / `chat-snow-night.webp` | 结霜云杉的近景（900×1350） | https://images.pexels.com/photos/10749650/pexels-photo-10749650.jpeg | **Pexels License**：免费商用、可修改、无需署名（不是 CC0；不得转售未修改原图、不得暗示人物授权） |
| `_src/pexels-10749650-frosted-spruce.jpg` | 同一张的原件，只供再加工 | 同上 | 同上 |

两张成品都不是 CC0 素材，别混进 `PD_SOURCES.md` 那张表。**要换底版**：
换掉 `_src/` 里那张，跑 `node _scratch/gen_chat_snow_bg.cjs`（要 Pillow），
参数与理由写在脚本头上——一句话：**把明暗压到很窄的一段再糊**，
不是调亮度；糊得不够就是「贴了张照片」，糊过头就是一团灰。

⚠ 两张都已进 `sw.js` 的 `SHELL`；换文件记得同时升 `VER`。

## 一、来源


### 1. 雪景（公版）

三幅雪景来自大都会艺术博物馆开放资源（Open Access），标记为 **Public Domain**，
Met 对其开放资源采用 **CC0 1.0** 释出，可商用、可修改、无需署名（署名是礼貌，不是义务）。

| 文件 | 作品 | 作者 | 年代 | Met ID |
|---|---|---|---|---|
| `_src/hokusai-grayclouds.jpg` | 雪景图 / A Snow-clad Landscape with Gray Clouds | 葛饰北斋 | 约 1800 | [57009](https://www.metmuseum.org/art/collection/search/57009) |
| `_src/hiroshige-kanbara.jpg` | 蒲原·夜之雪 / Evening Snow at Kanbara | 歌川广重 | 1833–34 | [56915](https://www.metmuseum.org/art/collection/search/56915) |
| `_src/wanghui-snowclearing.jpg` | 雪霁图（仿李成） | 王翚 | 1669 | [40021](https://www.metmuseum.org/art/collection/search/40021) |

`_src/` 是原始下载件（共约 12 MB），只作再加工的底版，页面不引用它。

### 2. 雪花与屋里的器物（`art/` 目录）

来自 **Openclipart**（<https://openclipart.org>），该站作品由作者以
**CC0 1.0 / Public Domain** 奉献：可商用、可改编、不必署名。逐件来源：

| 文件 | 中文名 | 原标题 | 作者 | 原页面 |
|---|---|---|---|---|
| `art/snowflake-geo.svg` | 几何雪花 一 | Geometric Snowflake | — | [311376/312728](https://openclipart.org/detail/312728/geometric-snowflake) |
| `art/snowflake-geo3.svg` | 几何雪花 三 | Geometric Snowflake 3 | — | [312730](https://openclipart.org/detail/312730/geometric-snowflake-3) |
| `art/snowflake-ornate.svg` | 繁花雪花 | Snowflake 5 | andrecbarros | [189550](https://openclipart.org/detail/189550/snowflake-5) |
| `art/fireplace-brick.svg` | 砖砌壁炉 | Fireplace - Colour | j4p4n | [308888](https://openclipart.org/detail/308888/fireplace-colour) |
| `art/fireplace-line.svg` | 壁炉线稿 | Fireplace | — | [308887](https://openclipart.org/detail/308887/fireplace) |
| `art/candle-dish.svg` | 烛台 | Lighted Candle | — | [350705](https://openclipart.org/detail/350705/lighted-candle) |
| `art/lantern-wall.svg` | 壁挂灯笼 | Traditional Wall Lantern | — | [352345](https://openclipart.org/detail/352345/traditional-wall-lantern) |
| `art/mug-tea.svg` | 红茶杯 | mug of tea | — | [25967](https://openclipart.org/detail/25967/mug-of-tea) |
| `art/yarn-needles.svg` | 毛线与针 | Knitting Yarn and Needles - Colour Remix | — | [338827](https://openclipart.org/detail/338827/knitting-yarn-and-needles-colour-remix) |
| `art/cat-yarn.svg` | 猫与毛线 | Cat with yarn - white | — | [339781](https://openclipart.org/detail/339781/cat-with-yarn) |
| `art/pine-snowy.svg` | 雪松 | Snowy pine tree | — | [227269](https://openclipart.org/detail/227269/snowy-pine-tree) |
| `art/chair-arm.svg` | 扶手椅 | Armchair with carpet | — | [340788](https://openclipart.org/detail/340788/armchair-with-carpet) |

`-ink.svg` 是同批素材的**剪影版**（所有填色描边压成 `currentColor`），备用。

⚠ 用这几件 SVG 前先看一眼它们**自带底色**的部分：`fireplace-brick` 的剪影就是一块砖墙
（矩形），当遮罩染色会变成角上一张色块；`candle-holder` 更自带一张渐变底。
所以主站目前**没有**摆器物——「屋里暖不暖」交给炉火那团光和纸的暖色就够了。
器物留在 art/ 里，等哪一页真的要摆再摆（摆一次，画一次）。

⚠ 这些文件已经从 Openclipart 原件里洗掉了 XML 声明与外部 DTD。
不洗的话，CSS `mask-image` 引用它们时浏览器会去解析那个 DTD：离线环境资源悬着不返回，
整页渲染被拖住（iOS Safari 更严）。**改素材时别把声明加回去。**

## 二、二次处理的文件

| 文件 | 用途 | 做法 |
|---|---|---|
| `mist-hokusai.webp` | 顶部远山 | 北斋那张裁上部、去饱和、提亮、高斯模糊，压到 12–16% 用 |
| `snowfield-hiroshige.webp` | 底部雪原 | 广重那张裁下部雪地，同上处理 |
| `mist-wanghui.webp` | 山雾 | 王翚那张裁上段，模糊更重 |
| `thumb-*.webp` | 提案页缩略图 | 长边 760，质量 84 |
| `frost-corner.svg` | 冰窗花 | 见下 |
| `snow-sprite.svg` | 雪花图形库 | 见下 |

## 三、程序生成的图形

`frost-corner.svg` 与 `snow-sprite.svg` 里的九个雪花，都是脚本按冰晶生长规律算出来的，
不是描摹某张图，**无版权可言，随便改**。

- 雪花：六重旋转对称，主枝「根部粗、末端细」的锥形板；侧枝与主枝成 60°，长度随高度递减。
  分两组——`star / fern / wing / needle` 是实心晶体（大装饰用），
  `plate / ring / simple / asterisk / spark` 是等宽线稿（小图标用）。
- 冰花：从角落向内的递归羽状生长，二级针叶随机，收束自然。

## 四、用法

```html
<!-- 1. 引入主题（放在 base.css 之后） -->
<link rel="stylesheet" href="css/winter.css">
<!-- 2. 打开季节 -->
<html data-season="winter" data-theme="night">
```

```html
<!-- 雪花：viewBox 内建在 symbol 里，外框给尺寸即可 -->
<svg class="sf" style="font-size:18px"><use href="assets/winter/snow-sprite.svg#sf-asterisk"/></svg>

<!-- 冰花角饰 -->
<div class="frost-corner frost-corner--br"
     style="background:url(assets/winter/frost-corner.svg) no-repeat 0 0/contain"></div>

<!-- 雾 -->
<div class="mist mist--far"></div>
```

```js
// 飘雪：往 .snowfall 里塞若干个 <i>，样式全在 CSS 变量上
const host = document.querySelector('.snowfall');
for (let i = 0; i < 30; i++) {
  host.insertAdjacentHTML('beforeend',
    `<i style="left:${Math.random()*100}%;
                --s:${1.2+Math.random()*2.6}px;--d:${9+Math.random()*11}s;
                --dl:${-Math.random()*20}s;--x:${Math.random()*60-30}px;
                --o:${0.3+Math.random()*0.55}"></i>`);
}
```

## 五、五条硬规矩

1. **冰蓝不是第四支颜色，是「光」。** 只出现在雪花、分割线、霜边、印章外框，
   面积不超过整屏 5%。拿它做卡片实底就变成促销海报了。
2. **雪在内容之下。** `.snowfall` / `.flakes` 永远 z-index 0，文字在它上面。
3. **冰花从边角长进来，不铺满。** 靠 `mask-image` 径向淡出，最大不超过容器一半。
4. **冬天就要是冬天的颜色。** 纸偏冷白、墨偏冷；不许拿米白暖调充数。
   印章也是冰蓝的，全站没有暖色。
5. **白天别用灰点当雪。** 浅色纸上白点看不见、灰点显脏——白天的雪是**真形状**
   （`.flake`，拿 SVG 当遮罩染成冰青）；灰点（`.snowfall`）只留给夜色。

## 六、这一版实际怎么摆的

氛围层（`.atmo`，挂在 `.app` 里、`.stage` 之前，内容之下）只有五件：

| 件 | 位置 | 是什么 |
|---|---|---|
| `.atmo-window` | 顶 42% | 公版《雪霁图》裁上段，20%，multiply，只当远山影 |
| `.atmo-cold` | 顶 30% | 一道淡青＝窗外的雪气 |
| `.atmo-snowfield` | 底 52% | 一层雪地反光（冷白偏青，不带暖） |
| `.atmo-frost` | 右下角 | 冰花角饰，16% |
| `.flakes` / `.snowfall` | 满幅 | 真雪花（白天）＋ 星点（夜色） |

**没有器物。** 壁炉的剪影就是一块砖墙（矩形），灯笼又容易顶到顶栏——
实拍两轮都像贴纸，所以撤了。

视觉提案见 `设计稿/winter.html`。
