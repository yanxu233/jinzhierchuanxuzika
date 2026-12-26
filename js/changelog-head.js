/* ===========================================================
   序字卡 · 公告摘要（js/changelog-head.js）
   ------------------------------------------------------------
   由 tools/gen-changelog-head.cjs 从 js/changelog.js 生成，别手改。
   开屏公告只读这一份：最新一版的名字 / 当天全部版本的分类条目。
   「看全部版本记录」仍按需取整本 js/changelog.js。
   =========================================================== */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};

  XZ.CHANGELOG_HEAD = {
    "v": "0.5.10",
    "d": "2026-12-26",
    "name": "联系人主页「全部」自动折叠：近 7 天展开 · 按周 / 按月折叠",
    "items": [
      "联系人主页六个页签默认「全部」不再把全部历史平铺：近 7 天（今天起往前 7 天）默认展开按天分组；8~30 天的记录按周分组（周一至周日，显示日期区间与共几条）默认折叠；30 天以前的记录按月分组（如「2026 年 11 月 · 共 N 条」）默认折叠，长历史不再一下子撑长页面",
      "每个分组标题可点开/收起（带箭头与条数，44px 触控热区，近 7 天也可收起），展开状态记在 view.fold 里，xz:data 重画或切页签回来仍保留；切到日 / 周 / 月档时仍按原来的单段清单显示，不套折叠",
      "顺便保留并行线的今日留言小胶囊改版：名片下方两枚小胶囊（今日留言 + 纪念日）同行；折叠分组适用于日程 / 状态 / 信件 / 存款 / 礼物 / 外卖全部面板",
      "量具：_smoke_profile_all_glance 36/0（源码＋dist 双跑，新增近 7 天展开/按周按月折叠/点标题展开收起/跨页签保留/日档折叠退场）；回归 _smoke_profile_look 41/0、_smoke_profile_mine 21/0、_smoke_daily_msg 42/0、_smoke_anniv_day 23/0、_smoke_profile_today_count 10/0、_smoke_profile_status 32/0、_smoke_profile_letter 15/0、_smoke_profile_foot 17/0、_smoke_radio_diary_room 95/0"
    ],
    "dayVersions": 23,
    "dayCount": 91,
    "today": [
      {
        "v": "0.5.10",
        "name": "联系人主页「全部」自动折叠：近 7 天展开 · 按周 / 按月折叠",
        "items": [
          {
            "t": "联系人主页六个页签默认「全部」不再把全部历史平铺：近 7 天（今天起往前 7 天）默认展开按天分组；8~30 天的记录按周分组（周一至周日，显示日期区间与共几条）默认折叠；30 天以前的记录按月分组（如「2026 年 11 月 · 共 N 条」）默认折叠，长历史不再一下子撑长页面",
            "cat": "improve"
          },
          {
            "t": "每个分组标题可点开/收起（带箭头与条数，44px 触控热区，近 7 天也可收起），展开状态记在 view.fold 里，xz:data 重画或切页签回来仍保留；切到日 / 周 / 月档时仍按原来的单段清单显示，不套折叠",
            "cat": "improve"
          },
          {
            "t": "顺便保留并行线的今日留言小胶囊改版：名片下方两枚小胶囊（今日留言 + 纪念日）同行；折叠分组适用于日程 / 状态 / 信件 / 存款 / 礼物 / 外卖全部面板",
            "cat": "improve"
          },
          {
            "t": "量具：_smoke_profile_all_glance 36/0（源码＋dist 双跑，新增近 7 天展开/按周按月折叠/点标题展开收起/跨页签保留/日档折叠退场）；回归 _smoke_profile_look 41/0、_smoke_profile_mine 21/0、_smoke_daily_msg 42/0、_smoke_anniv_day 23/0、_smoke_profile_today_count 10/0、_smoke_profile_status 32/0、_smoke_profile_letter 15/0、_smoke_profile_foot 17/0、_smoke_radio_diary_room 95/0",
            "cat": "new"
          }
        ]
      },
      {
        "v": "0.5.9",
        "name": "联系人主页今日留言收成小胶囊，不再用整行卡挡住页面",
        "items": [
          {
            "t": "撤掉名片与页签之间那张整行「今日留言」卡（#pfGlance/#pfDailyCard），不再在上面直接摊开留言正文；今日留言收成名片下方与纪念日同排的小胶囊（点开仍是留言面板，标题/读屏保留今日留言状态）",
            "cat": "improve"
          },
          {
            "t": "名片下关系摘要仍一行（今天共 N 条消息 · 最近时刻），下方一行两枚小胶囊：今日留言 + 纪念日；两枚同高 25px、居中排布，主页首屏重新露出面板内容",
            "cat": "improve"
          },
          {
            "t": "美化设置的主页实时预览同步：今日留言与纪念日都改成小胶囊，不再有整行留言卡（仍不带真页 id）",
            "cat": "improve"
          },
          {
            "t": "量具：_smoke_profile_all_glance 更新到 36/0（源码＋dist 双跑）：静态断言无 #pfGlance/#pfDailyCard、有 #pfDailyPill/.pf-pills 与 v544 CSS；运行期断言两枚胶囊同排同高<36px、点今日留言仍开留言面板、日历默认全部/每年纪念日/折叠/预览/320 不横溢等全部回归；_smoke_tiny_fonts 25/0、_smoke_dist_assets 24/0",
            "cat": "improve"
          }
        ]
      },
      {
        "v": "0.5.8",
        "name": "侧边栏开合闪一下、Chrome 网页默认头像空白、弹/收键盘偶发不跟手",
        "items": [
          {
            "t": "侧边栏开合整屏闪一下（Chrome 网页与 APK 都有）：录屏逐帧量到抽屉开时遮罩一帧从无跳到全暗（亮度 233→148）、关时抽屉滑完一帧跳回亮（206→234）；此前为避让合成层交叉重建把 .drawer-ov 的 opacity 淡入淡出整条禁掉，遮罩硬开硬关。现把遮罩底色挪进独立 ::before 伪元素做 180ms 淡入/淡出，.drawer-ov 与 .drawer 本身不挂 opacity 动画，v375 顶栏去模糊与 backface 兜底保留，全平台生效不写机型分支",
            "cat": "improve"
          },
          {
            "t": "Chrome 网页头像空白、没有默认人形矢量图：XZ.face() 的 fill=\"currentColor\" 三级钉死在 svg/g/path 上，避免个别安卓 Chrome 内核在缩放 <g> 上丢 currentColor；faceHTML／meHTML 生成的头像图统一带 data-xz-ava=\"1\"，document 捕获阶段 error 兜底把坏图/丢图自动换回默认人形，不再留空白圆牌",
            "cat": "improve"
          },
          {
            "t": "Chrome 网页弹/收键盘偶尔顿一下、轻微不跟手：除上一版把 APK 专用的 body 透明度重合成补丁收回归原生壳外，viewport.js 的 pullRootBack 不再跟着键盘动画每一拍排两帧 rAF（只在首次弹起或可视区刚被顶起时立刻拉，停稳两拍补拉照旧）",
            "cat": "improve"
          },
          {
            "t": "量具：新增 _smoke_drawer_flash_avatar 14/0（源码＋dist 双跑；v542 遮罩淡入淡出、默认人形矢量实绘、坏头像图回默认人形、正常头像不误换、Chrome 0 次重合成且 pullRootBack 不每拍排＋反向对照）；改判 _smoke_drawer_flash 22/0（反向对照按 v491/v539 实底口径改量 --chrome-blur）、_smoke_me_avatar 22/0（测试占位 GIF 换完整 1×1 GIF）；回归抽屉组 28/0、16/16、55/0，头像组 6/0、25/0、9/0、11/0，键盘组 13/0、9/0、13/0、21/0；check-project 过",
            "cat": "new"
          }
        ]
      },
      {
        "v": "0.5.7",
        "name": "Chrome 主屏点键盘掉帧/黑带：整页重合成补丁只留给 APK 原生壳",
        "items": [
          {
            "t": "小米 18 Pro · 澎湃 OS 4.0.6.0 · Chrome 添加到主屏点输入框掉帧、卡出一截黑色，改设置数值同样出现（其他机型浏览器也有）；诊断显示键盘让位本身正确（dvh=811 / vv=422 / --xzk-kb=388），病在 viewport.js 挪 body 透明度 0.999 逼整页重合成的 WebView 补丁过去只看 UA 含 Android，把 Chrome/PWA 也一起抬成独立合成层",
            "cat": "new"
          },
          {
            "t": "改按原生壳能力判据：只有 XZAndroid 桥或 Capacitor 原生平台在才跑这条 WebView 专用重画兜底；Chrome/PWA/Safari 一概不碰，不按机型或内核版本写死，避免不同型号设备浏览器反复冒同类问题；键盘让位、逐帧跟手、补滚与 APK 灰屏兜底一字未动",
            "cat": "improve"
          },
          {
            "t": "量具：新增 _smoke_kb_black_band 9/0（Chrome 主屏点键盘＋改数值 0 次 body 透明度重合成且 --xzk-kb 仍为 388，反向对照挂原生桥后 K80 兜底仍补一次）；_smoke_kb_kick_once 13/0（含 Chrome/PWA 反向对照）；回归 _smoke_kb_track 21/0、_smoke_kb_and_ask 21/0、_smoke_kb_nav 19/0、_smoke_kb_blank_guard 15/0、_smoke_ime_enter 10/0、_smoke_settings_jump 13/0、_smoke_num_android 14/1（B0 出厂值 5 与旧断言 10 不符，与本轮无关）、_smoke_ask_kb_hide 26/26；check-project 过",
            "cat": "new"
          }
        ]
      },
      {
        "v": "0.5.6",
        "name": "虚拟精神体撤掉手账暖色：昼夜统一回全站中性白灰玻璃",
        "items": [
          {
            "t": "虚拟精神体页不再使用米色纸、砖红印章、灰绿标签的手账配色：昼/夜两档 --sp-* 全部锁回全站令牌（--paper / --text / --edge-hair 等），夜档此前残留的暖棕底 #1d1b19、暖棕纸 #292622、砖红 #d49378、灰绿 #93ae9c 一并撤掉",
            "cat": "improve"
          },
          {
            "t": "页面底不再铺独立的平灰/暖底，让全站环境光从玻璃卡片后透出，与聊天/信箱/设置同一层；印章、序号、日期戳、「我」栏标签、分隔线全部改中性灰；原有结构（仿宋正文、圆戳、虚线）与宠物自身毛色/瞳色设置保留",
            "cat": "improve"
          },
          {
            "t": "量具：新增 _smoke_spirit_neutral 18/0（源码＋dist 双跑：静态 v541/中性映射/无暖色硬编码＋日间页面底透明/纸卡玻璃/56 项 UI 颜色全中性＋夜间同样透明/深纸/印章与「我」栏中性＋320 不横溢＋反向注入暖色可被抓）；回归 _smoke_spirit 120/0、_smoke_spirit_pet 22/0、_smoke_spirit_back 6/0、_smoke_spirit_custom 21/0、_smoke_rua 63/0、_smoke_glass_site 57/0、_smoke_tiny_fonts 25/0、_smoke_night_contrast 12/0；check-project 过",
            "cat": "new"
          }
        ]
      },
      {
        "v": "0.5.5",
        "name": "联系人 emoji 形态收口成两种 · 回复设置「emoji 大小模式」两档（按概率／固定大小）",
        "items": [
          {
            "t": "大表情任何时候都不带气泡：带引用时引用改成大表情上方一枚自带底与圆角的小纸签，不再把大表情包回气泡；小表情带引用仍是气泡里 32px 的小表情——统一成「有气泡＝小、无气泡＝大」两种形态",
            "cat": "improve"
          },
          {
            "t": "回复设置 → 整条换成图或语音 的 emoji 大小模式收成两档：主档「按概率／固定大小」；选「固定大小」后再选「小表情／大表情」并收起大表情概率行，选「按概率」时露出大表情概率行；旧档的按概率／总是大／总是小照旧沿用，不丢设置",
            "cat": "improve"
          },
          {
            "t": "两档主档与固定子档等分铺满、窄屏不横溢；行摘要照旧显示「大表情 总是大／总是小／N%」；固定大小不掷大表情骰子，回话与空字池兜底共用同一口径；英译同步新行名与说明",
            "cat": "improve"
          },
          {
            "t": "量具：_smoke_ta_big_emoji 扩到 44/0（源码＋dist 双跑）：补 v538 两种形态收口（带引用大表情仍无气泡＋上方引文签）、v540 两档主档点击落账与子档切换、概率 ≥50 切固定默认大表情；回归 _smoke_lang 67/0、_smoke_feats_off 32/0、_smoke_dist_assets 24/0；check-project 过",
            "cat": "improve"
          }
        ]
      },
      {
        "v": "0.5.4",
        "name": "信箱 / 聊天配色并入全站玻璃体系：撤旧信笺装饰 · 统一纸白玻璃材质",
        "items": [
          {
            "t": "信箱页撤掉旧信笺装饰：页名左侧竖标、信箱题前横标、稿纸抬头上下双线、斜 6° 蜡印圆章、虚线工具分隔都收掉；称呼与节标题回到全站 sans，蜡印改成 26px 中性玻璃小印",
            "cat": "improve"
          },
          {
            "t": "稿纸与读信纸从整面 72% 纯白收成 66% 纸白玻璃＋纸高光/一角环境灰双渐变（夜档 68%），与设置/主页/字卡库同一副玻璃；未读邮件比已读更实（82% vs 72%），保留已读/未读的明暗层次",
            "cat": "improve"
          },
          {
            "t": "聊天顶栏浮钮、正在翻看小标、通话菜单、名字牌与底栏两枚胶囊不再用三段亮白高光＋重投影，统一成全站纸白＋发丝边＋轻影（仍为实底不透消息，自定义顶栏底色、深色材质、夜档低白都照旧生效；雪天主题的白霜重边也压回同一口径）",
            "cat": "improve"
          },
          {
            "t": "量具：新增 _smoke_tone_unify 27/0（源码＋dist 双跑）；_smoke_mail_redesign 改判新玻璃/单线/去装饰口径 24/0；回归 _smoke_letter_ui 39/0、_smoke_mail_v196 27/0、_smoke_mail_v195 51/0、_smoke_mail_tools 76/0、_smoke_glass_site 57/0、_smoke_snow_theme 42/0、_smoke_gray_light 16/0、_smoke_chat_bars 35/0、_smoke_paper_opaque 9/0、_smoke_tiny_fonts 25/0、_smoke_page_layout 29/0；check-project 过",
            "cat": "new"
          }
        ]
      },
      {
        "v": "0.5.3",
        "name": "礼物包装外观回退到 0.4.131 那版：恢复清透彩纸礼盒 · 去掉多形态与配色收敛",
        "items": [
          {
            "t": "抱歉上一版带偏了：礼物包装恢复成 0.4.131 的视觉——SVG 礼盒 + 柔光细框彩纸 + 小圆贴纸徽章 + 纸签线索 + 墨底「拆开看看」，八套清透配色（soft 字色恢复原值）",
            "cat": "improve"
          },
          {
            "t": "移除信封 / 纸袋 / 束带三种替代形态与按配色收敛的随机范围，恢复六种底纹、三种丝带、八组贴纸全随机；旧档里已存 form 字段的礼物忽略形态字段按礼盒显示",
            "cat": "improve"
          },
          {
            "t": "保留上一版里不改变外观基调的改进：拆开 240ms 过渡与揭开回弹、礼盒轻浮动（减少动态效果时关闭）、夜间彩纸降亮收柔光且无模糊、主页礼物卡角标绝对定位不撑高（角标文本恢复「礼物包装」）、详情写「当时包成了礼物」、详情盒恢复 112px",
            "cat": "improve"
          },
          {
            "t": "量具：_smoke_gift_wrap 34/0（源码＋dist 双跑）：回归 v2 外观断言（随机范围/配色/礼盒 SVG/不透明/墨底按钮/主页角标/详情），保留拆开过渡 is-opening/is-unwrapping、unwrappedAt、夜间背景变化判据；回归 _smoke_gift_claim 76/0、_smoke_gift_refuse 57/0、_smoke_fun_extra 18/0、_smoke_scene_reply 28/0、_smoke_profile_letter 15/0、_smoke_tiny_fonts 25/0、_smoke_glass_site 57/0、_smoke_lang 67/0、_smoke_dist_assets 24/0",
            "cat": "improve"
          }
        ]
      },
      {
        "v": "0.5.2",
        "name": "字卡库抽屉再优化：挑单卡下新加的卡不藏 · 搜索跳转自动摊开整组 · 比例行小标记",
        "items": [
          {
            "t": "挑单卡抽屉下往组里新加的卡不再被藏起来：新增 XZ.drawerJoinCards，view-cards 的组详情加一句／批量写入／选图／选语音文件／录音／搬移复制统一走 addCardsJoin——该组在当前抽屉里是「挑单卡」状态时，新加的卡自动挂进同几只生效抽屉（只挂真正新加的，重复句不误挂；整组已在抽屉里或没抽屉装这组都不动）；加完当场可见，横幅张数同步",
            "cat": "new"
          },
          {
            "t": "从整本／三本搜索点进被当前抽屉藏住的卡：组详情自动摊开整组（st.focus 命中不在抽屉里时 lg.dwAll=true），目标卡不会不见了；组详情 stamp 在只看抽屉时写「N / 总 M」；比例行上被当前抽屉挡住的书加小「!」标记与 title 说明（不只面板里提示）",
            "cat": "improve"
          },
          {
            "t": "性能与窄屏：抽屉设置的「也在：X」改为开面板一次预扫（不再逐组重扫所有抽屉引用）；字卡库分类页签计数改一次遍历所有组；320 宽比例面板的抽屉提示条与「切回全部」按钮不横溢、整页不横溢",
            "cat": "improve"
          },
          {
            "t": "量具：_smoke_lib_drawer_iso 34→41/0（源码＋dist 双跑）：静态新增 drawerJoinCards／addCardsJoin／搜索摊开／.lb-warn 判据；运行期新增比例行 ! 标记与 title、320 提示条不横溢、组详情 stamp 1 / 4、挑单卡下加 M5 立刻可见并同步抽屉引用与横幅 2 / 5、整本搜 M1 点进自动摊开整组 5 张；回归 _smoke_pct_live_books 29/0、_probe_lib_drawer_list 32/0、_smoke_lib_search 18/0、_smoke_card_search 72/0、_smoke_lib_move_kind 42/0、_smoke_lib_export 48/0、_smoke_tiny_fonts 25/0、_smoke_dist_assets 24/0；check-project 过",
            "cat": "new"
          }
        ]
      },
      {
        "v": "0.5.1",
        "name": "礼物包装体验三版：拆开动画 · 夜间适配 · 主页等高 · 四种包装形态 · 随机组合收敛",
        "items": [
          {
            "t": "拆礼物新增过渡动画：点「拆开看看」纸包先轻抬淡出、礼盒翘一下，240ms 后再写完 unwrapped 并露出礼物卡（揭开时轻微回弹）；礼盒闲置时缓慢轻浮动；只动 transform/opacity，兼容系统「减少动态效果」",
            "cat": "new"
          },
          {
            "t": "礼物包装新增四种形态随机：礼盒 / 信封（带蜡封）/ 纸袋（带提手）/ 束带（横带+蝴蝶结），形态与配色/底纹/丝带/贴纸一起存进 wrapStyle，老礼物仍按礼盒处理",
            "cat": "new"
          },
          {
            "t": "随机组合按配色收敛：每套色只配协调的底纹/贴纸组/包装形态，保留随机感但减少撞色；线索文字 soft 色整体压深一档，小字对比更稳",
            "cat": "improve"
          },
          {
            "t": "夜间模式适配：拆礼物彩纸、主页礼物卡与详情盒在夜间降亮度/饱和度、柔光收弱、贴纸与纸签降低白度，仍无 backdrop 模糊",
            "cat": "improve"
          },
          {
            "t": "联系人主页礼物柜：包装标记从占一行改成右上角小角标「礼盒包装/信封包装/纸袋包装/束带包装」绝对定位，卡片与普通礼物同高不再错落；详情写「当时包成了礼物 · 形态」；角标/贴纸位置避让",
            "cat": "improve"
          },
          {
            "t": "量具：_smoke_gift_wrap 35/0（源码＋dist 双跑）：新增四种形态与配色收敛表、拆开 is-opening/is-unwrapping 过渡与 unwrappedAt、夜间背景变化且无模糊、主页角标绝对定位与形态类判据；回归 _smoke_gift_claim 76/0、_smoke_gift_refuse 57/0、_smoke_fun_extra 18/0、_smoke_scene_reply 28/0、_smoke_profile_letter 15/0、_smoke_tiny_fonts 25/0、_smoke_glass_site 57/0、_smoke_lang 67/0、_smoke_dist_assets 24/0",
            "cat": "new"
          }
        ]
      },
      {
        "v": "0.5.0",
        "name": "0.5.0 里程碑版：联系人主页全部记录与速览 · 纪念日每年循环 · 玻璃与交互收口",
        "items": [
          {
            "t": "版本号从 0.4.x 收成 0.5.0 里程碑版：把近期连续更新合到一条主线版本，后续小更新从此继续按 0.5.x 递增",
            "cat": "improve"
          },
          {
            "t": "联系人主页：六个页签默认显示全部历史记录（顶部「今天共 N 条消息」仍只统计当天），日历面板新增「全部」档；今日留言与纪念日搬上主页——今日留言矮卡点击直达留言面板，纪念日收成同行小胶囊（显示主纪念日第几天／还有几天，多条带共 N 个，当天高亮），空态提示点这里设一个并直接展开表单",
            "cat": "new"
          },
          {
            "t": "纪念日：支持「每年重复」（生日／周年只认月日，按今年／明年算还有 N 天或今天，2 月 29 日在平年按 2 月 28 日算），卡片带每年签、每天系统消息与日记／精神体同步按每年口径；修复新增未勾「在一起」的纪念日会清空原锚点",
            "cat": "fix"
          },
          {
            "t": "近期收口同包：全站透明玻璃（确认框／商城选中／主按钮墨底／字卡库与列表去逐枚模糊）· 联系人主页美化预览补齐速览 · 读信底栏动作条重排 · 占卜结果牌签折行 · 联系人小动画与主动行为概率整体下调 · 今日留言／联系人主页／群编辑器等交互细节",
            "cat": "improve"
          },
          {
            "t": "量具：check-project 通过；_smoke_profile_all_glance 32/0（源码＋dist）；_smoke_dist_assets 24/0；回归 _smoke_anniv_day 23/0、_smoke_daily_msg 42/0、_smoke_profile_look 41/0、_smoke_profile_today_count 10/0、_smoke_profile_mine 21/0、_smoke_profile_letter 15/0、_smoke_profile_status 32/0、_smoke_radio_diary_room 95/0、_smoke_spirit 120/0",
            "cat": "improve"
          }
        ]
      },
      {
        "v": "0.4.132",
        "name": "装扮权限「指定换哪一样」补审：灰态即时刷新 · 抽屉下拉不再动间隔 · 不掷回当前在用的那一样",
        "items": [
          {
            "t": "装扮权限里拨动某一项「允许TA自己换」开关后，上方「指定换哪一样」卡片的灰态当场跟着变（原来要等别的操作触发重画才更新）",
            "cat": "improve"
          },
          {
            "t": "边看边调抽屉「装扮」段的「换哪一样」下拉改成独立样式，不再被旁边间隔数字框的 change 监听误改写（原来选完会被重置、还会把间隔上限写成 1）",
            "cat": "improve"
          },
          {
            "t": "换昵称 / 换头像 / 换背景时不再掷回「现在正在用的那一样」：手改过昵称或头像导致池子标记清空后，点那一样必定换成池里另一个，不会出现系统行落了、界面却没变的情况",
            "cat": "improve"
          },
          {
            "t": "夜档 + 透明玻璃开启时，「换不了」的标灰胶囊背景也保持透明；量具 _smoke_deco_pick 19→23/0（补 D4 开关即时刷新、F 抽屉下拉 7 项与只换选中项、F3 间隔配置 120~360 不被带坏）",
            "cat": "improve"
          }
        ]
      },
      {
        "v": "0.4.131",
        "name": "礼物包装 UI 视觉二版：SVG 礼盒 · 柔光细框 · 贴纸徽章 · 纸签线索",
        "items": [
          {
            "t": "拆礼物包装的礼盒换成 SVG 手绘感礼盒（盒身、盒盖、白色宽丝带、蝴蝶结、投影），十字/竖向/斜向三种丝带样式真实变化，不再是斜条纹圆角方块",
            "cat": "improve"
          },
          {
            "t": "彩纸加柔光高光与内层细框，底纹压淡并向下渐隐；角上的随机贴纸改成小圆贴纸徽章；三条线索收进浅色纸签配小圆点；「拆开看看」改墨底纸字胶囊按钮作视觉落点；八套配色微调得更清透",
            "cat": "improve"
          },
          {
            "t": "联系人主页礼物柜与礼物详情同步柔光/内层细框/贴纸徽章质感；礼盒方块 emoji 随丝带样式换十字/竖条/斜纹",
            "cat": "improve"
          },
          {
            "t": "量具：_smoke_gift_wrap 31/0（源码＋dist 双跑）：新增 SVG 礼盒、墨底拆开钮、底层线性渐变不透明（排除 rgba 透底）判据，重测随机包装、真点拆开、wrapPct 100/0、礼物册 wrapStyle 与主页礼物柜/详情留存；回归 _smoke_gift_claim 76/0、_smoke_gift_refuse 57/0、_smoke_fun_extra 18/0、_smoke_scene_reply 28/0、_smoke_profile_letter 15/0、_smoke_tiny_fonts 25/0、_smoke_glass_site 57/0、_smoke_lang 67/0、_smoke_dist_assets 24/0",
            "cat": "new"
          }
        ]
      },
      {
        "v": "0.4.130",
        "name": "联系人主页继续优化：速览压缩 · 纪念日每年循环 · 美化预览补齐",
        "items": [
          {
            "t": "主页速览压缩：纪念日从整行大卡收成名片里与「今天共 N 条消息」同行的小胶囊（显示主纪念日第几天／还有几天，多了带共 N 个；今天给高亮），只留今日留言一张矮卡，首屏能多露出面板内容；点胶囊仍打开日历面板（空着直接展开表单）",
            "cat": "improve"
          },
          {
            "t": "纪念日新增「每年重复」：生日／周年勾上后只认月日，按今年／明年算「还有 N 天」或「今天」，不再显示成「第 N 天」；2 月 29 日在平年按 2 月 28 日算；卡片带「每年」小签，锚点每天的系统消息对每年纪念日写「距离『名字』还有 N 天」／「今天就是『名字』」；日记与精神体也按每年口径算临近",
            "cat": "new"
          },
          {
            "t": "修掉新增一条没勾「在一起」的纪念日会把原有锚点清空的毛病：现在编辑已有锚点取消勾才会清，新增不动原锚点",
            "cat": "new"
          },
          {
            "t": "美化设置里的主页实时预览补齐速览：直接复用主页同一套数据（今日留言卡＋同行纪念日胶囊），样张高度 510→560，预览与真主页结构一致且不泄漏真页 id",
            "cat": "improve"
          },
          {
            "t": "量具：_smoke_profile_all_glance 24→32/0（源码＋dist 双跑）：新增速览压缩尺寸/同行/旧大卡退场、每年循环 API/表单/卡片签/锚点系统消息/原锚点保留、预览含速览且无真页 id；回归 _smoke_anniv_day 23/0、_smoke_daily_msg 42/0、_smoke_profile_look 41/0、_smoke_profile_today_count 10/0、_smoke_profile_mine 21/0、_smoke_profile_letter 15/0、_smoke_profile_status 32/0、_smoke_radio_diary_room 95/0、_smoke_spirit 120/0",
            "cat": "new"
          }
        ]
      },
      {
        "v": "0.4.129",
        "name": "字卡库：取卡比例不再被抽屉误判「没字卡」· 抽屉按卡级隔离",
        "items": [
          {
            "t": "取卡比例不再把「当前抽屉」当成这一本有没有卡（用户：「字卡库莫名其妙说我没字卡／无法调整使用比例」）：新增 bookDiag 分开记 live（书里有没有可抽的卡）与 now/blocked（当前抽屉挡没挡住），bookLive 只看书里有没有卡，公用/专属有卡但被空抽屉挡住时仍留在比例行里、两条滑杆照旧可自由调并落账；面板里写明原因（还没有卡／整组停用／对这位禁用／私密册／取卡总闸关着）并给「切回「全部」」快捷一键恢复",
            "cat": "new"
          },
          {
            "t": "抽屉条与比例提示：「当前抽屉里没有 TA 能抽的卡，这一本暂时用不上（整本有 N 张）」警告条＋「切回「全部」」钮；组详情与列表按单卡抽屉真隔离——只挑了 1 张时列表写「1 / 4 张」、预览只取抽屉里的卡、分类计数只算抽屉内张数、点进组只露抽屉里的卡并带「当前抽屉只装了这组里的 N / M 张 · 看整组」横幅（可切回看整组）；抽屉内搜索/封面计数同一口径",
            "cat": "improve"
          },
          {
            "t": "抽屉跨本与同时模式隔离：「同时」模式下「全部」与自定义抽屉不能一起开着（读档归一：有自定义 on 就把「全部」放下，池子不再变回整本）；跨书搬卡的单卡引用只在同书同归属人里跟，旧书引用摘掉不往别的书抽屉塞；组改书后旧书抽屉摘干净并自动挂进新书当前抽屉；抽屉设置里同一组也在别的抽屉时明标「也在：X」",
            "cat": "improve"
          },
          {
            "t": "样式 css v533（.lib-dwwarn / .lib-dwonly / .bp-blocked，夜档低白）；量具：新增 _smoke_lib_drawer_iso 34/0（源码＋dist 双跑，覆盖空抽屉挡住公用后比例仍两本可调/切回全部/抽屉警告/单卡抽屉列表计数预览组详情搜索/同时模式归一/跨本引用与改书）；回归 _smoke_pct_live_books 29/0（静态改判 bookDiag/bookLive 口径）、_probe_lib_drawer_list 32/0、_smoke_lib_drawer_visible 43/0、_smoke_book_pct_who 42/0、_smoke_drawer_tidy 55/0、_smoke_lib_newgroup_drawer 13/0、_smoke_lib_search 18/0、_smoke_card_search 72/0、_smoke_lib_move_kind 42/0、_smoke_lib_tidy 15/0、_smoke_lib_opt6 34/0、_smoke_lib_export 48/0、_smoke_lib_batch_drawer 32/0、_smoke_feats_off 32/0、_smoke_tiny_fonts 25/0、_smoke_dist_assets 24/0；check-project 过",
            "cat": "new"
          }
        ]
      },
      {
        "v": "0.4.128",
        "name": "换头像写明是你换的 · 同意/拒绝/直接换上与强制邀请弹窗",
        "items": [
          {
            "t": "你给联系人换头像（编辑面板上传 / 点「TA 的头像」池子缩略图）不再写成 TA 自己换了一枚新头像：直接换上证上落「你给「联系人」换了一枚新头像」；同时按概率问 TA 一声——70% 同意（「联系人 同意了你换头像的邀请」）、30% 拒绝（「联系人 拒绝了你换头像的邀请，头像保持不变」，头像保持原样并 toast「不想换头像」）",
            "cat": "improve"
          },
          {
            "t": "联系人给你换头像（钟响换装 / 面板「现在让 TA 换一样」抽中我的头像 / 点「我的头像」池子缩略图）：50% 弹强制邀请卡（标题「联系人 想给你换个头像」＋新头像预览＋拒绝/同意；点遮罩与 Esc 不关，必须选）；同意立即换上并落「你同意了联系人换头像的邀请」，拒绝保持原样并落「你拒绝了联系人换头像的邀请」；另 50% 直接换上并落「联系人 给你换了一枚新头像」",
            "cat": "improve"
          },
          {
            "t": "装扮池删掉正在用的头像 / 我的头像回退行也写明是你换的：「你把「联系人」的头像换回了默认」「你把自己的头像换回了默认」",
            "cat": "improve"
          },
          {
            "t": "量具：新增 _smoke_ava_consent 22/0（源码＋dist）：静态概率常量/三档文案/popup/编辑面板掷签；运行期编辑面板与池子三档、强制弹窗标题预览/Esc 与遮罩不关/同意/拒绝、池子点我的头像邀请；回归 _smoke_cd_avatar_msg 25/0、_smoke_custom_msgs 30/0、_smoke_appearance_tidy 38/0、_smoke_deco 32/0、_smoke_deco_me 30/0、_smoke_deco_batch 28/0、_smoke_deco_pick 19/0、_smoke_me_avatar 22/0、_smoke_avatar_refresh 6/0、_smoke_ta_gender 19/0、_smoke_group 56/0、_smoke_lang 67/0、_smoke_tiny_fonts 25/0、_smoke_page_layout 29/0、_smoke_glass_site 57/0；check-project 过",
            "cat": "new"
          }
        ]
      },
      {
        "v": "0.4.127",
        "name": "礼物包装随机配色与装饰 · 自动送礼日额度放宽 · 礼物柜留存包装",
        "items": [
          {
            "t": "TA 自动送礼物日额度默认从每天 3 件放宽到 10 件、上限 99→999（0＝不限）；老档里还停在旧默认 3 的 root/byCid 一次性迁到 10，自己调过别的数（含 0）的不动",
            "cat": "improve"
          },
          {
            "t": "拆礼物 UI 改成不透明彩纸，不再半透透出底下礼物卡正文；每次随机配色（8 套）、底纹（6 种）、2~3 枚装饰贴纸与丝带样式（3 种），随机样式随礼物保存，拆开前后重画不跳",
            "cat": "improve"
          },
          {
            "t": "TA 送礼不再每件都包：回复设置 → TA 自动送礼物新增「包成礼物 UI」概率（默认 75%，0＝总是直送、100＝总是包装）；没掷中就直接送礼物卡，没有包装 UI",
            "cat": "new"
          },
          {
            "t": "联系人主页「礼物」柜里，当初包过的礼物按当时那副包装配色/底纹/贴纸留档显示并标「礼物包装」，点开详情也围着同一副包装并写「当时包成了礼物」；没包过的仍白纸卡",
            "cat": "improve"
          },
          {
            "t": "量具：_smoke_gift_wrap 31/0（源码跑）覆盖不透明无模糊随机装饰、老卡稳定样式、真点拆开、wrapPct 100/0、礼物册同一副 wrapStyle、主页礼物柜与详情留存、老档 daily 3→10 迁移；回归 _smoke_gift_claim 76/0、_smoke_gift_refuse 57/0、_smoke_fun_extra 18/0、_smoke_scene_reply 28/0、_smoke_profile_letter 15/0、_smoke_tiny_fonts 25/0、_smoke_glass_site 57/0、_smoke_lang 67/0、_smoke_draw_cool 56/0、_smoke_perm_center 57/0、_smoke_notify_ta 15/0、_smoke_gift_batch 31/0、_smoke_gift_now 28/0、_smoke_wallet_gifts 26/0、_smoke_shop_head_wrap 15/0",
            "cat": "improve"
          }
        ]
      },
      {
        "v": "0.4.126",
        "name": "装扮权限「现在换一样」可指定换哪一项",
        "items": [
          {
            "t": "美化设置 → 装扮权限里，「现在让TA换一样」原来只能随机掷到一项。现在在「他会自己换装扮」卡下方新增「指定换哪一样」卡：TA 头像 / TA 昵称 / 我的头像 / 我的昵称 / 气泡 / 背景 六枚胶囊，点哪一枚就只换那一样（跳过概率与间隔，换完照旧在聊天里落系统消息）",
            "cat": "new"
          },
          {
            "t": "没开「允许TA自己换」或池子里还不到两个可选的项会标灰，点了会提示为什么换不了；原本的「现在让TA换一样」按钮仍在，随机从可换项里挑一项",
            "cat": "improve"
          },
          {
            "t": "边看边调抽屉的「装扮」段同步加一枚「换哪一样」下拉（随机 / 六项），选中后点「现在换一样」只换那一项",
            "cat": "improve"
          },
          {
            "t": "量具：新增 _smoke_deco_pick 19/0（源码＋dist 双跑）：六枚胶囊齐全且排在 hero 与三段条之间；点 TA 昵称 / TA 头像 / 气泡 / 我的昵称 / 我的头像 / 背景 各只动自己并落对应系统行；关权限 / 池子只剩一张时标灰、点击不改不落行并 toast 说清；320 不横溢；回归 _smoke_appearance_tidy 38/0、_smoke_deco 32/0、_smoke_deco_me 30/0、_smoke_deco_batch 28/0、_smoke_tiny_fonts 25/0、_smoke_page_layout 29/0、_smoke_glass_site 57/0、_smoke_dist_assets 24/0",
            "cat": "new"
          }
        ]
      },
      {
        "v": "0.4.125",
        "name": "联系人主页默认显示全部记录 · 今日留言与纪念日搬上主页速览",
        "items": [
          {
            "t": "联系人主页各页签（日程／状态／信件／存款／礼物／外卖）默认改为显示全部记录，不再只看当天；按天分组摊开，顶部「今天共多少条消息」仍只统计当天；日历面板新增「全部」档并默认选中，仍可切回日／周／月按区间查看",
            "cat": "new"
          },
          {
            "t": "今日留言与纪念日不再只藏在右上角日历里：主页头像下方常驻两行速览卡——今日留言显示今天那句与「回一句 / 写一句」提示，点开直接进留言面板；纪念日显示最近一条与第几天／还有几天，没设时提示「点这里设一个」，点开直接进日历面板（空着时展开添加表单）",
            "cat": "improve"
          },
          {
            "t": "日历里的纪念日与当日留言两块同步重做：纪念日卡片化、日期与天数更清楚，空态收成虚线一行；当日留言做成纸卡，全部档下补上「今天 · 日期」戳，回话钮与空态提示层级更分明，可见字号统一 ≥11px",
            "cat": "new"
          },
          {
            "t": "量具：新增 _smoke_profile_all_glance 24/0（源码＋dist 双跑），覆盖默认全部六个页签、顶部摘要仍今天口径、日历全部／日档切换、速览两行与纪念日空态→保存→列表、320 不横溢；回归 _smoke_daily_msg 42/0、_smoke_anniv_day 23/0、_smoke_profile_today_count 10/0、_smoke_profile_letter 15/0、_smoke_profile_status 32/0、_smoke_profile_mine 21/0、_smoke_profile_foot 17/0、_smoke_profile_look 41/0、_smoke_tiny_fonts 25/0、_smoke_glass_site 57/0、_smoke_page_layout 29/0、_smoke_view_tabs_underline 39/0、_smoke_feats 75/0",
            "cat": "new"
          }
        ]
      },
      {
        "v": "0.4.124",
        "name": "通话小卡长昵称不再截成「不能上…」",
        "items": [
          {
            "t": "通话小框里的联系人昵称过长时原来只显示三字加省略号（如「不能上…」）：小卡把名字压在 58px 单行里；现在放宽到最多两行、最宽约 150px（手机窄屏跟着屏幕宽度走），整名折行读全，头像 / 计时 / 挂断与展开照旧；气泡档收起仍只留头像＋计时",
            "cat": "improve"
          },
          {
            "t": "APK 系统级通话悬浮小窗（切到别的应用时那枚）同步：信息列不再定死 78dp，昵称按内容宽最多 120dp、最多两行，六字昵称不再截半",
            "cat": "improve"
          },
          {
            "t": "量具：_smoke_call_mini_drag 19→21/0（源码）：静态补 v535 判据，运行期改 17 字长昵称后开小卡——整名在 DOM、不再 nowrap、line-clamp 2、横向纵向都不裁切且小卡不越出屏幕；_smoke_call_float_style 22→23/0：静态补网页＋原生两行判据；回归 _smoke_call 全通",
            "cat": "improve"
          }
        ]
      },
      {
        "v": "0.4.123",
        "name": "占卜结果页多张牌签折行 · 不再把整页拖出屏幕",
        "items": [
          {
            "t": "修掉占卜结果页能横向滑出屏幕的毛病：多张结果里那排牌签（.dv-reading .dv-hand）原来是单行 flex、每枚 flex:0 0 auto，七张时整行顶出读数纸，.dv-stage 又因 overflow-y:auto 连带变成横向滚动容器，手指一拖整张读数纸与按钮全滑出左边；现牌签允许折行（flex-wrap:wrap + row-gap 6px），单枚限宽在纸内、长牌名可折，读数纸加 min-width:0／max-width:100%，舞台补 overflow-x:hidden 兜底；只动 CSS，DOM／类名／字号／钩子不动",
            "cat": "fix"
          },
          {
            "t": "量具：_smoke_divine_ui 48→52/0（源码＋XZ_SERVE=dist 双跑）：新增 v533 静态判据与 [E2] 七张结果运行期（430 七枚牌签折成多行且都在读数纸内、舞台与文档都不横向溢出、scrollLeft 归零；320 同样不溢出），其余起卦/挑牌/单张结果/夜间用例全部通过",
            "cat": "new"
          }
        ]
      },
      {
        "v": "0.4.123",
        "name": "读信底栏动作条重排 · 窄屏信头不再截名",
        "items": [
          {
            "t": "读信底栏不再缩在左下：唯一主按钮「回一封信」墨底压右端并吃余宽，去信箱 / 收藏 / 标未读 / 删除等次级药丸均分其余空间，整条铺满、全部 44px 高与 8px 等距；主次层级沿用 v196（唯一墨底＋浅纸药丸），夜档低白、关玻璃回实纸，DOM / id / 行为不动",
            "cat": "improve"
          },
          {
            "t": "聊天里摊开的「去信箱｜回一封信」同口径铺满整条（次级在左、主按钮在右）；读信抬头在窄屏（320）不再把写信人截成「阿…」，名字与日期放不下时日期整段折到第二行右对齐，430 宽正常仍是一行",
            "cat": "improve"
          },
          {
            "t": "量具：新增 _smoke_letter_ui 39/0（源码＋dist 双跑）：静态 v532 规则与主次顺序、430 四钮与两钮铺满 / 44px / 等距 / 不裁字 / 可点、320 不溢出与抬头换行、夜档与关玻璃、反向 flex 对照、零异常；回归 _smoke_mail_v196 27/0、_smoke_mail_v195 51/0、_smoke_mail_tools 76/0、_smoke_mail_back 25/0、_smoke_mail_proactive 93/0、_smoke_profile_letter 15/0、_smoke_tiny_fonts 25/0、_smoke_page_layout 29/0、_smoke_glass_site 57/0、_smoke_pane_glass 21/0；check-project 过",
            "cat": "new"
          }
        ]
      },
      {
        "v": "0.4.122",
        "name": "其余偏高概率再调低：引用/撤回/已读/拍一拍/媒体/主动开口/邮件/外卖/敲门/反问",
        "items": [
          {
            "t": "聊天随机花样整体降一档：引用你的话 30%→10%、引自己 15%→10%、撤回重发 25%→8%、已读不回 20%→10%、拍一拍 10%→5%；整条换成媒体 表情包 10%→5% / 图片 5%→3% / 语音 5%→3% / emoji 8%→4% / 颜文字 5%→3%",
            "cat": "improve"
          },
          {
            "t": "主动行为也降一档：TA 主动开口 30%→10%（落群 18%→8%）、主动来信 60%→35%、回信引用 25%→10% / 提及 30%→15%、请你吃外卖 35%→15%、来敲门 15%→6%、状态与日程推聊天 40%→20%",
            "cat": "improve"
          },
          {
            "t": "TA 反问我相关 反问 15%→8%、问卷 10%→5%、发出时反问 15%→8%、闲聊反问 8%→4%；仍可在回复设置 / 监视页逐项 0~100 自由设置与关闭",
            "cat": "improve"
          },
          {
            "t": "老档一次性迁移：还停在上一版出厂值的标量与嵌套设置（含按联系人的 byCid）自动降到新默认，自己调过的不动、迁过后手填旧值保留；量具 _smoke_draw_cool 新增迁移段 56/0，_smoke_reply_odds 68/0、_smoke_ask_back 113/0、_smoke_ask_bank 143/0、_smoke_knock 57/0、_smoke_takeout_auto 32/0、_smoke_mail_proactive 93/0、_smoke_status_auto 25/0、_smoke_poke_prob 17/0、_smoke_ta_wiring 23/0、_smoke_group_proactive 35/0",
            "cat": "new"
          }
        ]
      }
    ]
  };
})();
