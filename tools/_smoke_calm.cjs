/* ===========================================================
   _smoke_calm.cjs — TA 陪你解压：一起踩雪／踩水花 ＋ 擦雾看字（2026-12-05）
   跑法：node tools/_smoke_calm.cjs（自起随机端口，CDP，需 Chrome）
         XZ_SERVE=dist node tools/_smoke_calm.cjs（量构建产物，需先 npm run build）

   用户：「还能怎么设计更多解压功能吗？类似天气里的点击雪花触碰踩雪，以及背景音的
   白噪音。但是我想设计可以和联系人一起互动，或者联系人随机触发的功能」→ 选 1 ＋ 2。
   判定全在 js/calm.js；winter.js 只报落点、画 TA 那一圈与爪印；sound.js 出 TA 那一脚
   与擦玻璃声；core 的 asTick 那一拍挂 XZ.calmFogTick。

   量这些（带反向对照；每段反向前面都先有一条正向对照，证明闸是真在挡）：
   A. 源码判据：接线同戳 / 挂点 / 权限行 / 卡片豁免名单 / CSS 两段与排除名单。
   B. 踩雪：连踩 2 下不掷、第 3 下掷中 → 爪印从左边走来 → TA 第一脚落在旁边 →
      你踩一下 TA 也踩一下 → 踩到同一颗那一圈翻倍；
      反向＝权限关／间隔没到／一天够了／夜间／晴天点光不算踩。
   C. 踩水花：雨天那一脚是水花形、爪印是湿的。
   D. 擦雾：fogNow 落卡（text 不带正文、卡面不画正文）→ 正开着聊天雾自己蒙上来 →
      雾层的层叠与几何 → 真鼠标擦过字 → 擦开写回卡 → 雾散尽；
      反向＝离字远的地方擦了不算、擦痕会慢慢合上（量画布 alpha）、「先不擦」收雾不写回、
      再点卡能重开；「再擦一次」。
   E. 触发闸：暖天／权限关／夜间／上一张还挂着／间隔没到／一天两回都写不了；
      asTick 那一拍 reason='calm' 且真的落了卡（把问卷那一掷按住来隔离）；概率没中不落卡；
      三条纪律：量具环境（webdriver）不自动插卡、这一拍该落群时不擦（群里照说）、
      这一位主动开口 0%（沉默）时也不擦——问的是「这一拍到底属于谁」。
   F. 设置面板：行在、两格概率真落账、行尾开关就是权限那一枚。
   G. 零异常。
   =========================================================== */
'use strict';
const { spawn } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-calm-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mime = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
}
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const count = (s, re) => (s.match(re) || []).length;

process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const idx = read('index.html'), sw = read('sw.js'), man = read('tools/shell-manifest.json');
const calm = read('js/calm.js'), winter = read('js/winter.js'), sound = read('js/sound.js');
const core = read('js/core.js'), view = read('js/view-chuanxun.js'), app = read('js/app.js');
const mvc = read('css/muse-views.css'), wcss = read('css/winter.css');

console.log('=== A. 源码判据 ===');
{
  const vCalm = (idx.match(/src="js\/calm\.js\?v=(\d+)"/) || [])[1];
  const vSurvey = (idx.match(/src="js\/survey\.js\?v=(\d+)"/) || [])[1];
  const vIdx = (idx.match(/\?v=(\d+)/) || [])[1];
  ok('index.html 挂了 calm.js，且与 survey.js 同一戳（不写死戳，两份互比）', !!vCalm && vCalm === vSurvey, { vCalm, vSurvey });
  ok('sw.js 壳清单有 calm.js，VER 与 index 同戳', /'\.\/js\/calm\.js'/.test(sw) && sw.includes("const VER = 'xz-v" + vIdx + "'"), { vIdx });
  ok('shell-manifest 有 calm.js，assetVersion 与 index 同戳', man.includes('"js/calm.js"') && man.includes('"assetVersion": ' + vIdx), { vIdx });
  ok('calm.js 把 fogTick 同时挂成 XZ.calmFogTick（asTick 按这个名字找）', /XZ\.calmFogTick = fogTick;/.test(calm));
  ok('winter.js：踩中那一拍报给 Calm.onStep', /XZ\.Calm\.onStep\(hit\.kind, e\.clientX, e\.clientY\)/.test(winter));
  ok('winter.js：导出 taPop 与 paw', /taPop: taPop,/.test(winter) && /paw: paw,/.test(winter) && /function taPop\(/.test(winter) && /function paw\(/.test(winter));
  ok('sound.js：TA 那一脚与擦玻璃声（雾/雪两型）', /XZ\.sound\.taStep = function \(wet, same\)/.test(sound) && /XZ\.sound\.calmWipe = function \(vel, kind\)/.test(sound));
  ok('sound.js：TA 那一脚的音色档（更低更钝）与可选声像', /tasnow: \{ hz: -\.40/.test(sound) && /tawet:\s+\{ hz: -\.34/.test(sound) && /function wxShot\(t, dest, peakMul, flair, kind, pan(?:, rawShape)?\)/.test(sound));
  const taBody = (sound.match(/XZ\.sound\.taStep = function \(wet, same\) \{[\s\S]*?\n  \};/) || [''])[0];
  ok('sound.js：踩到同一颗时 taStep 里确实是三发（两发当场、一发 35ms 后）', count(taBody, /wxShot\(/g) === 3, count(taBody, /wxShot\(/g));
  ok('core：权限行「TA 陪你解压」', /\{ id: 'calm',\s+group: 'initiative', name: 'TA 陪你解压'/.test(core));
  ok('core：asTick 里擦雾排在问卷之后、落点判定之后，且只认「这一拍落回他自己」＋量具里不自动插卡', /!wdOff && to === who && XZ\.calmFogTick && XZ\.calmFogTick\(who\)/.test(core) &&
    /navigator\.webdriver/.test(core.slice(core.indexOf('擦雾看字')) ) &&
    core.indexOf('!wdOff && to === who && XZ.calmFogTick') > core.indexOf('XZ.askSurveyTick(who)') &&
    core.indexOf('!wdOff && to === who && XZ.calmFogTick') > core.indexOf('var to = who;'));
  ok('core：卡片豁免名单有 .calmc（不吃用户气泡 CSS）', /\{ k: 'calm', sel: '\.calmc'/.test(core));
  ok('core：出厂 calmStepPct 40 / calmFogPct 8，且进按人覆盖名单', /calmStepPct: 40,/.test(core) && /calmFogPct: 8,/.test(core) && /'calmStepPct', 'calmFogPct'/.test(core));
  ok('core：撤回时把 calm 载荷一并清掉（玻璃上那句不跟着留底）', /'cardRetracted', 'fwd', 'calm'/.test(core) && /'calm', 'invite'\]\.forEach/.test(core));
  ok('view：bodyOf 分派 calm、msgKey 认 m.calm、不并组', /m\.kind === 'calm' && XZ\.Calm\) return XZ\.Calm\.render\(m\)/.test(view) && /m\.calm \? payloadSig\(m\.calm\) : ''/.test(view) && /m\.kind === 'calm' \|\| m\.kind === 'invite'/.test(view));
  ok('view：BUBBLE_FX 把擦雾卡排除', /var BUBBLE_FX = .*:not\(\.calmc\):not\(\.invitec\)\)'/.test(view));
  ok('app：回复设置行与两格概率的落账口', /id: 'calm', name: 'TA 陪你解压', perm: 'calm'/.test(app) && /stCalmStepPct: 'calmStepPct'/.test(app) && /stCalmFogPct: 'calmFogPct'/.test(app));
  ok('app：搜索类别与小窗摘要认擦雾', /if \(k === 'calm'\) return '擦雾';/.test(app) && /k === 'calm' \? '\[擦雾\] ' \+ \(m\.text \|\| ''\)/.test(app));
  ok('CSS：muse-views v361 段（卡与雾层）', /v361 · TA 陪你解压/.test(mvc) && /\.msg \.msg-bubble\.calmc\{/.test(mvc) && /\.calm-fog\{/.test(mvc));
  ok('CSS：winter v139 段（TA 那一圈与爪印）', /v139 · TA 也在雪里/.test(wcss) && /\.atmo \.atmo-pop\.atmo-ta\{/.test(wcss) && /\.atmo \.atmo-paw\{/.test(wcss));
  ok('CSS：气泡皮肤排除名单补了 .calmc（winter 4 处 ＋ muse ≥7 处）', count(wcss, /:not\(\.calmc\)/g) === 4 && count(mvc, /:not\(\.calmc\)/g) >= 7,
    { winter: count(wcss, /:not\(\.calmc\)/g), muse: count(mvc, /:not\(\.calmc\)/g) });
  ok('calm.js：群聊／权限／夜间三道闸都在判定里', /if \(!cid \|\| groupOf\(cid\)\) return false;/.test(calm) && /XZ\.permOn\('calm', cid\)/.test(calm) && /XZ\.nightOn && XZ\.nightOn\(\)/.test(calm));
  ok('calm.js：点卡收口在 document 捕获段（与问卷卡同一课）', /document\.addEventListener\('click', function \(e\) \{[\s\S]*?closest\('\[data-calm-open\]'\)[\s\S]*?\}, true\);/.test(calm));
  /* ---- 通话里点卡被收掉（2026-12-05 用户：「玻璃点开会自动关闭啊，无法正常显示」） ----
     病根：通话收成小卡（.call-mini）之后 callBusy() 仍为真、hidden 的 .call-ov 壳还挂在 DOM 上，
     守卫钟 700ms 那一拍把刚点开的玻璃收掉。判据只留「整页通话真摆在眼前」（callCovering）。 */
  ok('calm.js：玻璃页只给「真摆着的整页通话」让位（callCovering 只看 .call-ov 是不是真在眼前）',
    /function callCovering\(\) \{[\s\S]*?\.call-ov[\s\S]*?!ov\.hidden[\s\S]*?offsetParent/.test(calm));
  ok('calm.js：守卫钟按 callCovering 收，不再把收起的小卡（callBusy／hidden 的 .call-ov）也算成挡住',
    /callCovering\(\) \|\|\s*\n?\s*document\.querySelector\('\.ov,\.sheet-full,\.drawer-ov,\.sel-mode'\)/.test(calm) &&
    !/callBusy\(\) \|\|\s*\n?\s*document\.querySelector\('\.ov,\.sheet-full,\.call-ov/.test(calm));
  /* ---- 擦雾重做（2026-12-05 用户：「擦玻璃根本没有真实的动画画面，才擦一点点就擦完」） ---- */
  ok('calm.js：擦够才开（字的格子 ≥92% ＋ 累计 ≥420px ＋ 开擦 ≥600ms）',
    /FOG_COVER = \.92, FOG_MIN_PX = 420, FOG_MIN_MS = 600/.test(calm) &&
    /f\.cover >= FOG_COVER && f\.len >= FOG_MIN_PX && now - f\.t0 >= FOG_MIN_MS\) fogFinish\(f\)/.test(calm));
  ok('calm.js：厚雾／厚雪（底 1.0 完全不透 ＋ 颗粒 overlay ＋ 反光）、擦痕蒙版整体回雾、水珠往下淌、雪屑、水光（连着的一段一次描成）',
    /FOG_A = 1/.test(calm) && /'overlay'/.test(calm) && /function fogReset\(f\)/.test(calm) && /function fogArmIdle\(f\)/.test(calm) &&
    /function dropStep\(f, now, dt\)/.test(calm) && /function crumbStep\(f, now, dt\)/.test(calm) && /function fogDroplets\(g, w, h\)/.test(calm) &&
    /rgba\(255,255,255,' \+ \(\.16 \* k\)/.test(calm) && /水光按「连着的一段」一次描成/.test(calm) && !/f\.pts\b/.test(calm));
  ok('CSS：muse-views v365 段（雾怎么来怎么走、--reveal 字随擦随现、进度话按着藏抬手回）',
    /v365 · 擦雾重做/.test(mvc) && /\.calm-fog\.is-down \.calm-fog-hint\{opacity:0\}/.test(mvc) && /var\(--reveal,0\)/.test(mvc) && /@keyframes calm-tx-in/.test(mvc));
  /* 快甩那一下真红过：一抹就抬手、中间没赶上动画帧，maskA 停在 0，这一笔永远显不出来 */
  ok('calm.js：擦痕显不显只看「落过笔」，不看「手还按着」（快甩一下也作数）',
    /if \(!f\.done && !f\.refog && f\.maskA > 0 && f\.maskA < 1\) \{/.test(calm) && /if \(f\.maskA <= 0\) f\.maskA = \.004;/.test(calm) &&
    !/f\.down && f\.maskA < 1\) \{\s*f\.maskA = Math\.min/.test(calm));
  ok('calm.js／CSS：没擦开之前擦过的地方留一层水汽；夜里雾色比夜色亮、水光打折；擦开了「先不擦」淡出去',
    /FOG_WET = \.86/.test(calm) && /f\.maskA \* \(f\.done \? 1 : FOG_WET\)/.test(calm) && /f\.sheenK = hazeDark\(f\) \? \.36 : 1;/.test(calm) &&
    /html\[data-theme="night"\] \.calm-fog\{--calm-haze:52,60,74\}/.test(mvc) && /\.calm-fog\.is-done \.calm-fog-x\{opacity:0;pointer-events:none/.test(mvc));
  ok('calm.js／CSS：底雾／底雪完全不透，那句字摆在画布**之下**（没擦开时被整片盖住，擦到哪里才透出来）',
    /g\.fillStyle = 'rgba\(' \+ rgb \+ ',' \+ FOG_A \+ '\)'/.test(calm) &&
    /\.calm-fog \.calm-fog-tx\{[\s\S]{0,220}z-index:0;opacity:1;/.test(mvc) &&
    /filter:blur\(calc\(\(1 - var\(--reveal,0\)\) \* 1\.1px\)\)/.test(mvc));
  /* 底雾里不能再有 destination-out：它会在完全不透的雾上挖出三条细缝，底下那句的黑笔画从缝里漏出来 */
  (function () {
    var b = (calm.match(/早先淌过的三道水痕[\s\S]{0,1000}?fogDroplets\(g, w, h\)/) || [''])[0];
    ok('calm.js：旧水痕不再用 destination-out 挖缝（改成 source-over 的冷线）',
      !!b && !/globalCompositeOperation = 'destination-out'/.test(b) && /globalCompositeOperation = 'source-over'/.test(b), { len: b.length });
  })();
  ok('calm.js／CSS：玻璃上那句不截断（整句显示；句长时 fogFit 收字号铺进玻璃面；卡面也不再 4 行裁切）',
    !/slice\(0,\s*60\)/.test(calm) && !/line\.length > 60/.test(calm) && /sp\.textContent = line;/.test(calm) &&
    /function fogFit\(f\)/.test(calm) && /fogFit\(f\);\s*\n\s*fogGrid\(f\);/.test(calm) &&
    !/\.calmc\.done \.calmc-line\{[\s\S]*?-webkit-line-clamp/.test(mvc));
  /* ---- 独立玻璃页 ＋ 两种玻璃（2026-12-05 用户：「聊天页面是透明的」「卡片根本不像玻璃」
     「玻璃上还是要可以有雪……2 种」） ---- */
  ok('calm.js：玻璃分雪/雾两型（glassKind），落卡把 kind 记进 payload，老卡按雾',
    /function glassKind\(\)/.test(calm) && /t === 'snow' \|\| t === 'flake' \|\| t === 'sleet' \|\| t === 'glow'/.test(calm) &&
    /calm: \{ toy: 'fog', kind: kind, text: line/.test(calm) && /var kind = m\.calm\.kind === 'snow' \? 'snow' : 'fog';/.test(calm) &&
    /glassKind: glassKind,/.test(calm) && /var SNOW_TEXT = '在落雪的玻璃上写了一句'/.test(calm));
  ok('calm.js：擦玻璃是一整页自己的窗（#app · absolute inset:0 · 层栈 · 玻璃面量尺寸）',
    /host\.appendChild\(el\)/.test(calm) && /XZ\.pushLayer\(fogClose, el\); f\.pushed = true;/.test(calm) &&
    /XZ\.dropLayer\(fogClose\)/.test(calm) && /var pane = f\.pane;/.test(calm) &&
    /Math\.round\(pane\.clientWidth\)/.test(calm) && /el\.className = 'calm-fog gls-/.test(calm));
  ok('calm.js：窗框／玻璃面／窗外景／窗台／反光五件都在 DOM 里，雪版另有雪堆与冰花',
    /class="gls-frame"/.test(calm) && /class="gls-pane"/.test(calm) && /class="gls-backdrop"/.test(calm) &&
    /class="gls-sill"/.test(calm) && /class="gls-sheen"/.test(calm) && /function fogFern\(/.test(calm) &&
    /f\.kind === 'snow'/.test(calm) && /落雪的玻璃/.test(calm) && /起雾的玻璃/.test(calm));
  ok('sound.js：擦声分雪/雾（calmWipe(vel, kind)：雪是高频碎响）',
    /XZ\.sound\.calmWipe = function \(vel, kind\)/.test(sound) && /var snow = kind === 'snow';/.test(sound) &&
    /snow \? 2400 : 900/.test(sound));
  ok('CSS：muse-views v370 段（卡片玻璃化 ＋ 独立玻璃页 ＋ 两型）',
    /v370 · 擦玻璃/.test(mvc) && /\.msg \.msg-bubble\.calmc\{/.test(mvc) && /\.calmc\.is-snow \.calmc-pane\{/.test(mvc) &&
    /\.calm-fog\{[\s\S]{0,160}inset:0;z-index:100/.test(mvc) && /\.gls-frame\{/.test(mvc) && /\.gls-pane\{/.test(mvc) &&
    /\.gls-backdrop\{/.test(mvc) && /\.gls-sill\{/.test(mvc) && /\.gls-sheen\{/.test(mvc));
  /* ---- 手动入口（2026-12-05 用户：「没有用户主动用这个功能的按钮，帮我放在侧边栏的顶部栏」） ---- */
  /* 2026-12-05 用户：「不要跟着滑动」——顶栏那枚从 .drawer-list 外面搬进了滚动区顶部，
     跟联系人/功能一起滚走，不再固定占住上面一截。 */
  ok('app：抽屉顶栏有「一起解压」（在 .drawer-list 顶、跟着列表一起滚）',
    /'<div class="dw-top">' \+/.test(app) && /class="dw-relax" type="button" data-k="calm"/.test(app) &&
    app.indexOf("'<div class=\"dw-top\">'") > app.indexOf("'<nav class=\"drawer-list\">'"));
  ok('app：顶部那枚真点＝收抽屉再开小册（XZ.openCalmSheet）',
    /dwRelax\.addEventListener\('click', function \(\) \{\s*XZ\.closeDrawer\(\);\s*setTimeout\(function \(\) \{ XZ\.openCalmSheet\(\); \}/.test(app));
  ok('app：小册两行动作与「为什么点不了」都在',
    /actRow\('step',/.test(app) && /actRow\('fog',/.test(app) && /function calmWhyText\(act, why\)/.test(app) &&
    /上一张还没擦开/.test(app) && /字卡库还是空的/.test(app));
  ok('calm.js：手动入口的四只口都导出了（stepWhy/stepManual/fogWhy/fogManual）',
    /stepWhy: stepWhy,/.test(calm) && /stepManual: stepManual,/.test(calm) && /fogWhy: fogWhy,/.test(calm) && /fogManual: fogManual,/.test(calm));
  ok('calm.js：手动不看概率/间隔/日上限（注释与实现都在）',
    /手动\*\*不看\*\*概率/.test(calm) && /function fogManual\(cid\)/.test(calm) && /st\.on\) \{ queueFollow\(kind, x, y\); return \{ ok: true, kind: kind, again: true \}; \}/.test(calm));
  /* ⚠ 不钉段号：CSS 被并行覆盖后恢复时，小册样式并进了 v364；选择器在就行。 */
  ok('CSS：顶栏与小册的选择器都在', /\.dw-top\{/.test(mvc) && /\.dw-relax\{/.test(mvc) && /\.calm-act\{/.test(mvc) && /\.calm-sec\{/.test(mvc));
}

const HELPERS = `(function(){
  window.__snd = []; window.__pan = 0;
  /* TA 那一脚：记账并放行——真实现里每一声带声像的那一发都会建一枚 StereoPanner，
     数它就知道「踩到一块」是不是真叠了三声（把出声口整个替掉是量不出来的）。 */
  var AC = window.AudioContext || window.webkitAudioContext;
  if (AC && AC.prototype.createStereoPanner) {
    var osp = AC.prototype.createStereoPanner;
    AC.prototype.createStereoPanner = function () { window.__pan++; return osp.apply(this, arguments); };
  }
  var oTa = XZ.sound.taStep;
  XZ.sound.taStep = function (wet, same) { window.__snd.push('taStep:' + (wet ? 'wet' : 'snow') + (same ? ':same' : '')); window.__pan = 0; return oTa(wet, same); };
  XZ.sound.calmWipe = function (v) { window.__snd.push('wipe'); return true; };
  window.__calm = {
    skip: 'button,a,input,textarea,select,label,summary,[role="button"],.msg-row,.msg-bubble,.c-row,.drawer-item,.member-pick,.pcard,.sheet-bd,.lib-item,.cx-bub',
    /* 钉住并把动画停掉：粒子本来顺着 translateY 飘走，连踩几下就点不中了 */
    pin: function (sel, x, y, w, h) {
      var el = document.querySelector(sel); if (!el) return false;
      el.style.cssText = 'position:fixed;left:' + (x - w / 2) + 'px;top:' + (y - h / 2) + 'px;width:' + w + 'px;height:' + h + 'px;z-index:1;animation:none;';
      var top = document.elementFromPoint(x, y);
      return !!(top && !top.closest(window.__calm.skip));
    },
    /* 那一点上正好有别的东西（别的线飘来的泡泡之类）就挪一格再钉 */
    pinAny: function (sel, w, h) {
      var pts = [[300, 560], [150, 640], [300, 420], [120, 300], [330, 720], [210, 500]];
      for (var i = 0; i < pts.length; i++) if (this.pin(sel, pts[i][0], pts[i][1], w, h)) return { x: pts[i][0], y: pts[i][1] };
      return null;
    },
    /* 点那一点；正被别的东西挡着（聊天页那层泡泡本来就是要点的）就绕开 18px 再试 */
    tap: function (x, y) {
      var pts = [[0, 0], [18, 0], [-18, 0], [0, 18], [0, -18], [14, 14], [-14, 14], [14, -14], [-14, -14]];
      for (var i = 0; i < pts.length; i++) {
        var e = document.elementFromPoint(x + pts[i][0], y + pts[i][1]);
        if (!e || e.closest(window.__calm.skip)) continue;
        e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: x + pts[i][0], clientY: y + pts[i][1], pointerType: 'touch' }));
        return true;
      }
      return false;
    },
    pe: function (type, x, y) {
      var el = document.querySelector('.calm-fog'); if (!el) return false;
      var t = el.querySelector('.gls-pane') || el;
      t.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: 'touch', pointerId: 7, isPrimary: true, buttons: type === 'pointerup' ? 0 : 1 }));
      return true;
    },
    swipe: function (x1, y1, x2, y2, n) {
      if (!this.pe('pointerdown', x1, y1)) return false;
      for (var i = 1; i <= n; i++) this.pe('pointermove', x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n);
      this.pe('pointerup', x2, y2);
      return true;
    },
    lines: function () {
      var el = document.querySelector('.calm-fog'), sp = el && el.querySelector('.calm-fog-tx span');
      if (!sp) return [];
      var rg = document.createRange(); rg.selectNodeContents(sp);
      return [].map.call(rg.getClientRects(), function (r) { return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    },
    alphaAt: function (x, y) {
      var cv = document.querySelector('.calm-fog-cv'); if (!cv) return -1;
      var rc = cv.getBoundingClientRect();
      var d = cv.getContext('2d').getImageData(Math.round((x - rc.left) * cv.width / rc.width), Math.round((y - rc.top) * cv.height / rc.height), 1, 1).data;
      return d[3];
    },
    /* 那一张卡的状态按 mid 找，别拿「最后一条」——量具跑到这儿 TA 的主动开口可能正好插一条进来。 */
    st: function (mid) {
      var ms = XZ.chat().msgs;
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i].id === mid) return ms[i].calm ? ms[i].calm.status : '';
      return 'gone';
    }
  };
  return 1;
})()`;

(async () => {
  const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    fs.readFile(path.join(SERVE, p), (e, d) => {
      if (e) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(d);
    });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const URL = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', URL], { stdio: 'ignore' });
  let ws, errs = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!dp) await sleep(150); }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)) } catch (e) { rej(e) } }); }).on('error', rej));
    let page = null;
    for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page' && /index\.html/.test(t.url)); } catch (e) {} if (!page) await sleep(250); }
    if (!page) throw new Error('no target page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => { const m = JSON.parse(raw); if (m.method === 'Runtime.exceptionThrown') errs.push(String(m.params.exceptionDetails.text)); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
    const send = (method, params = {}) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params })); });
    const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) { errs.push(String(r.result.exceptionDetails.text)); throw new Error('EVAL ' + JSON.stringify(r.result.exceptionDetails) + ' ← ' + String(expr).slice(0, 160)); } return r.result && r.result.result ? r.result.result.value : undefined; };
    const until = async (expr, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 3000)) { if (await ev('!!(' + expr + ')')) return true; await sleep(60); } return false; };
    const mouseSwipe = async (x1, y1, x2, y2, n) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', buttons: 1, clickCount: 1 });
      for (let i = 1; i <= n; i++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1 + (x2 - x1) * i / n, y: y1 + (y2 - y1) * i / n, button: 'left', buttons: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', buttons: 0, clickCount: 1 });
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: URL + '#/home' }); await sleep(900);
    await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister()}catch(e){}localStorage.removeItem('xuzika-v1');location.reload();return 1})()`);
    await sleep(1500);
    for (let i = 0; i < 60; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')&&!!XZ.Calm`)) break; await sleep(100); }
    await ev(`if(XZ.splash&&XZ.splash.hide)XZ.splash.hide()`); await sleep(250);
    await ev(`(()=>{var b=document.getElementById('boot');if(b)b.remove();return 1})()`);
    /* 公告卡在开屏退场约 700ms 后才挂上来：等它出现、点掉、再等它退场。
       ⚠ 收早了它随后才挂，整页被它盖住——真鼠标擦雾擦到的就是它（.hello-note）。
         所以后面每一段动手前都再扫一遍残留。 */
    await until(`!!document.querySelector('.hello-ok, .hello-x')`, 2600);
    await ev(`(()=>{var x=document.querySelector('.hello-ok')||document.querySelector('.hello-x');if(x)x.click();return !!x})()`);
    await sleep(600);
    const sweepHello = async () => ev(`(()=>{var hs=document.querySelectorAll('.hello');for(var i=0;i<hs.length;i++)hs[i].remove();var us=document.querySelectorAll('.xz-upd');for(var j=0;j<us.length;j++)us[j].remove();return hs.length})()`);
    await sweepHello(); await sleep(200);
    /* 版本检测的 .xz-upd 是 body 级 z170，会盖在玻璃页上抢走点击；量具期间定时扫掉它
       （它只在这台机器上「检测到线上新版」时才会挂出来，与被测的擦玻璃无关）。 */
    await ev(`(function(){ if (window.__updKill) clearInterval(window.__updKill); window.__updKill = setInterval(function(){ var us = document.querySelectorAll('.xz-upd'); for (var i = 0; i < us.length; i++) us[i].remove(); }, 350); return 1; })()`);

    ok('模块挂上了（XZ.Calm / XZ.calmFogTick / weather.taPop·paw）', await ev(`!!(XZ.Calm && typeof XZ.calmFogTick==='function' && typeof XZ.weather.taPop==='function' && typeof XZ.weather.paw==='function')`));
    ok('页面里的 calm.js 与 survey.js 同一戳（构建/发版后两边一起走）', await ev(`(function(){ var a = document.querySelector('script[src*="js/calm.js"]'), b = document.querySelector('script[src*="js/survey.js"]'); return !!a && !!b && a.getAttribute('src').split('?v=')[1] === b.getAttribute('src').split('?v=')[1]; })()`));
    await ev(HELPERS);

    let PX = 300, PY = 560;      /* 真正钉住的那一点（pinAny 挪过就跟过去） */
    /* 在钉住的那一点连踩 3 下（每下隔 90ms，过 winter 的 45ms 去抖）；掷签用压住的随机数 */
    const tapN = async (n, rand) => {
      const r = await ev(`(function(){ window.__r = Math.random; Math.random = function () { return ${rand}; }; window.__snd.length = 0; var ok = __calm.tap(${PX}, ${PY}); return ok; })()`);
      for (let i = 1; i < n; i++) { await sleep(90); await ev(`__calm.tap(${PX}, ${PY})`); }
      await sleep(60);
      await ev(`Math.random = window.__r`);
      return r;
    };
    const pinSnow = async () => {
      const p = await ev(`(function(){ XZ.Calm.reset(); XZ.season.setWeather('snow'); return 1; })()`);
      await sleep(650);
      const pre = await ev(`(function(){ var p = __calm.pinAny('.atmo .flake', 14, 14); return { p: p, hit: p ? XZ.weather.hitAt(p.x, p.y) : '' }; })()`);
      if (pre.p) { PX = pre.p.x; PY = pre.p.y; }
      return pre;
    };

    await sweepHello();
    console.log('\n=== B. 一起踩雪 ===');
    ok('前置：headless 里 rAF 在走（雾的重画靠它）', await ev(`new Promise(function (res) { var t = setTimeout(function () { res(false); }, 400); requestAnimationFrame(function () { clearTimeout(t); res(true); }); })`));
    const pre0 = await pinSnow();
    const pre = await ev(`(function(){ return { night: !!(XZ.nightOn && XZ.nightOn()), perm: XZ.permOn('calm'), grp: XZ.isGroup(XZ.contactId()), msgs: XZ.chat().msgs.length, cold: XZ.Calm.cold() }; })()`);
    ok('前置：雪片钉得住、几何上点得中、权限开着、不在群里、当前算冷天', !!pre0.p && pre0.hit === 'snow' && pre.perm === true && pre.grp === false && pre.cold === true, Object.assign({}, pre0, pre));
    if (pre.night) { await ev(`XZ.data.night = Object.assign({}, XZ.data.night, { on: false })`); ok('前置：夜间限用先关掉（量具在白天口径下量）', true); }
    await tapN(2, .01);
    const s2 = await ev(`XZ.Calm.stepState()`);
    ok('连踩 2 下：TA 还不掷（要 3 下）', s2.on === false && s2.joins === 0 && s2.hits === 2, s2);
    await ev(`(function(){ window.__r = Math.random; Math.random = function () { return .01; }; __calm.tap(${PX}, ${PY}); return 1; })()`);
    const s3 = await ev(`Math.random = window.__r; XZ.Calm.stepState()`);
    ok('第 3 下：掷中，TA 过来了', s3.on === true && s3.joins === 1, s3);
    const nAfter = await ev(`XZ.chat().msgs.length`);
    ok('TA 过来这件事不落消息（只留脚印）', nAfter === pre.msgs, { before: pre.msgs, after: nAfter });
    await sleep(320);
    const p1 = await ev(`(function(){ var ps = document.querySelectorAll('.atmo .atmo-paw'); return { n: ps.length, cls: ps[0] ? ps[0].className : '', first: ps[0] ? ps[0].style.getPropertyValue('--px') : '' }; })()`);
    ok('爪印一枚枚落下来（猫／兔／狐那一形，从左边起）', p1.n >= 2 && /atmo-paw is-(cat|rabbit)/.test(p1.cls) && parseFloat(p1.first) < 120, p1);
    const gotTa = await until(`document.querySelectorAll('.atmo .atmo-pop.atmo-ta').length > 0`, 2600);
    const t1 = await ev(`(function(){
      var b = document.querySelector('.atmo .atmo-pop.atmo-ta'); if (!b) return null;
      var lr = b.parentNode.getBoundingClientRect();
      var x = lr.left + parseFloat(b.style.getPropertyValue('--px')), y = lr.top + parseFloat(b.style.getPropertyValue('--py'));
      var ux = ${PX}, uy = ${PY};
      return { d: Math.round(Math.sqrt((x - ux) * (x - ux) + (y - uy) * (y - uy))), x: Math.round(x), ux: ux, cls: b.className, snd: window.__snd.slice(), pan: window.__pan };
    })()`);
    ok('走完了才踩下第一脚（那一圈在屏上）', gotTa && !!t1, t1);
    ok('TA 的第一脚落在你旁边偏左（30~220px），是雪的那一朵', !!t1 && t1.d >= 30 && t1.d <= 220 && t1.x < t1.ux && /atmo-ta-snow/.test(t1.cls), t1);
    ok('那一脚响过一声 taStep（雪·不是同一颗），真实现里建了一枚左声像节点', !!t1 && t1.snd.filter(k => k === 'taStep:snow').length === 1 && t1.pan === 1, t1 && { snd: t1.snd, pan: t1.pan });

    await ev(`(function(){ window.__snd.length = 0; Math.random = function () { return .6; }; __calm.tap(${PX}, ${PY}); return 1; })()`);
    const gotF1 = await until(`XZ.Calm.stepState().steps >= 2`, 4500);
    await ev(`Math.random = window.__r`);
    const f1 = await ev(`(function(){ var st = XZ.Calm.stepState(); return { st: st, paws: document.querySelectorAll('.atmo .atmo-paw').length, same: document.querySelectorAll('.atmo .atmo-ta.is-same').length }; })()`);
    ok('你又踩一下，TA 隔半拍也踩一下（这一脚不叠圈）', gotF1 && f1.st.steps === 2 && f1.st.same === 0 && f1.same === 0, f1);
    ok('走过去的爪印又多了', f1.paws >= p1.n + 1, { before: p1.n, after: f1.paws });

    await ev(`(function(){ window.__snd.length = 0; Math.random = function () { return .01; }; __calm.tap(${PX}, ${PY}); return 1; })()`);
    const gotSame = await until(`document.querySelectorAll('.atmo .atmo-ta.is-same').length > 0`, 4500);
    await ev(`Math.random = window.__r`);
    await sleep(160);
    const f2 = await ev(`(function(){ return { st: XZ.Calm.stepState(), snd: window.__snd.slice(), pan: window.__pan }; })()`);
    ok('踩到同一颗：那一圈翻倍（is-same）', gotSame && f2.st.same === 1, f2);
    ok('踩到一块是三声叠在一起（一声左、一声偏中、35ms 后再一声），声像节点建了三枚', f2.snd.filter(k => /^taStep:/.test(k)).length === 1 && f2.snd.indexOf('taStep:snow:same') >= 0 && f2.pan === 3, f2);

    console.log('\n--- 反向对照（先一条正向对照）---');
    await pinSnow();
    await tapN(3, .01);
    const pc = await ev(`XZ.Calm.stepState()`);
    ok('正向对照：同一套点法，此刻确实能把 TA 踩出来', pc.on === true && pc.joins === 1, pc);
    await ev(`XZ.Calm.reset()`); await sleep(120);
    await ev(`XZ.permSet('calm', false, XZ.contactId())`);
    await tapN(3, .01);
    const r1 = await ev(`XZ.Calm.stepState()`);
    await ev(`XZ.permSet('calm', true, XZ.contactId())`);
    ok('权限关着：踩多少下 TA 都不过来', r1.on === false && r1.joins === 0 && r1.hits === 3, r1);
    await ev(`(function(){ XZ.Calm.reset(); var o = { d: new Date().toDateString(), n: {}, last: {}, fog: {} }; o.last[XZ.contactId()] = Date.now() - 60000; localStorage.setItem('xz-calm', JSON.stringify(o)); return 1; })()`);
    await tapN(3, .01);
    const r2 = await ev(`XZ.Calm.stepState()`);
    ok('上一回才过 1 分钟（间隔 3 分钟）：不过来', r2.on === false && r2.joins === 0 && r2.hits === 3, r2);
    await ev(`(function(){ XZ.Calm.reset(); var o = { d: new Date().toDateString(), n: {}, last: {}, fog: {} }; o.n[XZ.contactId()] = 8; localStorage.setItem('xz-calm', JSON.stringify(o)); return 1; })()`);
    await tapN(3, .01);
    const r3 = await ev(`XZ.Calm.stepState()`);
    ok('今天已经跟过 8 回：不过来', r3.on === false && r3.joins === 0 && r3.hits === 3, r3);
    await ev(`XZ.Calm.reset(); window.__night = XZ.nightOn; XZ.nightOn = function () { return true; }`);
    await tapN(3, .01);
    const r4 = await ev(`XZ.nightOn = window.__night; XZ.Calm.stepState()`);
    ok('夜间让位：不过来', r4.on === false && r4.joins === 0 && r4.hits === 3, r4);
    await ev(`XZ.Calm.reset(); XZ.season.setWeather('clear')`); await sleep(600);
    const r5 = await ev(`(function(){ window.__r = Math.random; Math.random = function () { return .01; }; var a = __calm.tap(300, 560); var b = __calm.tap(80, 780); var hit = XZ.weather.hitAt(300, 560); var st = XZ.Calm.stepState(); Math.random = window.__r; return { a: a, b: b, hit: hit, st: st }; })()`);
    ok('晴天点那团光不算踩（月光／风／雾同理），一次都不记', r5.a === true && r5.b === true && r5.hit === 'sun' && r5.st.hits === 0 && r5.st.on === false, r5);

    await sweepHello();
    console.log('\n=== C. 雨天：踩水花 ===');
    await ev(`XZ.Calm.reset(); XZ.season.setWeather('rain')`); await sleep(650);
    const rp0 = await ev(`(function(){ var p = __calm.pinAny('.atmo .rainfall i', 1, 10); return { p: p, hit: p ? XZ.weather.hitAt(p.x, p.y) : '' }; })()`);
    if (rp0.p) { PX = rp0.p.x; PY = rp0.p.y; }
    ok('雨丝钉得住、几何上点得中', !!rp0.p && rp0.hit === 'rain', rp0);
    await tapN(3, .01);
    const rj = await ev(`XZ.Calm.stepState()`);
    ok('雨天连踩 3 下 TA 也过来（kind=rain）', rj.on === true && rj.kind === 'rain', rj);
    const gotWet = await until(`document.querySelectorAll('.atmo .atmo-pop.atmo-ta-wet').length > 0`, 2600);
    const wet = await ev(`(function(){ var b = document.querySelector('.atmo .atmo-pop.atmo-ta'); var ps = document.querySelectorAll('.atmo .atmo-paw'); return { cls: b ? b.className : '', wetPaw: ps.length ? ps[ps.length - 1].className : '', snd: window.__snd.slice(), h: b ? Math.round(b.getBoundingClientRect().height) : 0, w: b ? Math.round(b.getBoundingClientRect().width) : 0 }; })()`);
    ok('TA 那一脚是水花（扁椭圆，宽 > 高）', gotWet && /atmo-ta-wet/.test(wet.cls) && wet.w > wet.h * 1.6, wet);
    ok('雨里落地是湿脚印', /is-wet/.test(wet.wetPaw) && /atmo-paw is-(cat|rabbit)/.test(wet.wetPaw), wet);
    await ev(`XZ.Calm.reset()`);

    await sweepHello();
    console.log('\n=== D. 擦玻璃（雾天 · 独立玻璃页） ===');
    await ev(`XZ.Calm.reset(); XZ.season.setWeather('fog')`); await sleep(650);
    const d0 = await ev(`(function(){
      if (!XZ.groups().some(function (g) { return g.id === 'gcalm'; })) {
        XZ.groups().push({ id: 'gcalm', name: '擦雾测试', category: '主字卡', scope: 'public', off: false,
          cards: ['今天辛苦了，我在。', '窗外的雪停了，你别急，慢慢写。', '喝口热的再接着写，我就在这边。'] });
        XZ.touch();
      }
      return { n: XZ.groups().length, line: (XZ.planReply(1, XZ.contactId(), XZ.contactId()) || [])[0] || '', cold: XZ.Calm.cold(), kind: XZ.Calm.glassKind() };
    })()`);
    ok('前置：TA 的字卡库里有话可写（出厂空库，量具自己种三张）、当前是冷天薄雾', d0.n >= 1 && d0.line.length > 0 && d0.cold === true && d0.kind === 'fog', d0);
    const d1 = await ev(`(function(){ var before = XZ.chat().msgs.length; var ok = XZ.Calm.fogNow(); var ms = XZ.chat().msgs, m = ms[ms.length - 1]; return { ok: ok, added: ms.length - before, kind: m.kind, calmKind: m.calm && m.calm.kind, text: m.text, line: m.calm && m.calm.text, status: m.calm && m.calm.status, mid: m.id, pr: XZ.Calm.probe().fog }; })()`);
    ok('fogNow 落一张 kind:calm 的卡（状态 wait，记着这一场是雾）', d1.ok === true && d1.added === 1 && d1.kind === 'calm' && d1.calmKind === 'fog' && d1.status === 'wait' && /起雾的玻璃/.test(d1.text), d1);
    ok('玻璃还没蒙上来（要等 0.65 秒，卡先落）', d1.pr.open === false, d1.pr);
    await sleep(200);
    const d2 = await ev(`(function(){ var c = document.querySelector('#chatList .calmc'); var line = ${JSON.stringify(d1.line.slice(0, 12))}; return { card: !!c, open: c && c.getAttribute('data-calm-open'), st: c && c.getAttribute('data-calm-status'), kind: c && c.getAttribute('data-calm-kind'), snow: c && c.classList.contains('is-snow'), tx: c && c.textContent, leak: c && c.textContent.indexOf(line) >= 0, line: line }; })()`);
    ok('聊天里画出玻璃卡（可点开、状态 wait、这一场是雾）', d2.card && d2.open === d1.mid && d2.st === 'wait' && d2.kind === 'fog' && d2.snow === false, d2);
    ok('没擦开的卡不画正文（不剧透），只留一行「擦开看」', d2.leak === false && /擦开看/.test(d2.tx || ''), d2);
    const cb = await ev(`(function(){ var c = document.querySelector('#chatList .calmc'); var cs = getComputedStyle(c); return { bg: cs.backgroundColor, bgImg: cs.backgroundImage, bf: cs.backdropFilter || cs.webkitBackdropFilter, guard: XZ.cardBubGuard(), bub: !!c.closest('.mwrap') }; })()`);
    ok('玻璃卡有自己的玻璃面（半透＋backdrop-filter）、默认不吃用户气泡 CSS（豁免串含 :not(.calmc)）',
      (cb.bg !== 'rgba(0, 0, 0, 0)' || (cb.bgImg && cb.bgImg !== 'none')) && /blur/.test(cb.bf || '') && /:not\(\.calmc\)/.test(cb.guard), cb);
    const gotFog = await until(`!!document.querySelector('.calm-fog')`, 2600);
    const d3 = await ev(`(function(){ var f = document.querySelector('.calm-fog'); if (!f) return null; var r = f.getBoundingClientRect(), cs = getComputedStyle(f); return {
      pos: cs.position, z: Number(cs.zIndex), ta: cs.touchAction, noSwipe: f.hasAttribute('data-no-swipe'),
      top: f.offsetTop, left: f.offsetLeft, w: f.offsetWidth, h: f.offsetHeight,
      vw: window.innerWidth, vh: window.innerHeight, parent: f.parentNode && f.parentNode.id,
      inCx: !!f.closest('.view.cx'), frame: !!f.querySelector('.gls-frame'), pane: !!f.querySelector('.gls-pane'),
      sill: !!f.querySelector('.gls-sill'), snow: f.classList.contains('is-snow'),
      active: XZ.Calm.fogActive(), pr: XZ.Calm.probe().fog }; })()`);
    ok('正开着聊天：玻璃自己蒙上来', gotFog && !!d3 && d3.active === d1.mid && d3.pr.auto === true, d3);
    ok('玻璃是一整页自己的窗（#app 下的 absolute 层，铺满视口，不在聊天页里）',
      !!d3 && d3.pos === 'absolute' && d3.parent === 'app' && d3.inCx === false &&
      d3.top <= 1 && d3.left <= 1 && Math.abs(d3.w - d3.vw) <= 2 && Math.abs(d3.h - d3.vh) <= 2, d3);
    ok('窗框／玻璃面／窗台都在，层在聊天所有层之上（z100）', !!d3 && d3.z >= 90 && d3.frame && d3.pane && d3.sill &&
      d3.ta === 'none' && d3.noSwipe === true, d3);
    const cover2 = await ev(`(function(){ var f = document.querySelector('.calm-fog'); var r = f.getBoundingClientRect(); var pts = [[r.left + r.width / 2, r.top + r.height * .5], [4, 4], [window.innerWidth - 4, window.innerHeight - 4]]; return pts.map(function (p) { var e = document.elementFromPoint(p[0], p[1]); return { inFog: !!(e && e.closest('.calm-fog')), cls: e && String(e.className) }; }); })()`);
    ok('玻璃页完全不透出聊天：中心与两个角上摸到的都是这一页', cover2.every(p => p.inFog === true), cover2);
    const d3b = await ev(`(function(){ var f = document.querySelector('.calm-fog'); return { text: f.querySelector('.calm-fog-tx span').textContent, skip: f.querySelector('.calm-fog-tx span').hasAttribute('data-ta-skip'), x: document.querySelector('.calm-fog-x').textContent, hint: document.querySelector('.calm-fog-hint').textContent, title: f.querySelector('.gls-hd b').textContent }; })()`);
    ok('玻璃底下摆的就是 TA 抽的那句（正文挂 data-ta-skip，不换称呼）', d3b.text === d1.line && d3b.skip === true, d3b);
    ok('页头是「起雾的玻璃」，留了回程「先不擦」', d3b.title === '起雾的玻璃' && d3b.x === '先不擦', d3b);
    ok('开场提示：「用手指把雾擦开」', d3b.hint === '用手指把雾擦开', d3b.hint);
    /* 用户 2026-12-05 又说「没擦前还是能看清内容」：那句字必须在画布之下、画布整片不透。 */
    const d3c = await ev(`(function(){ var f = document.querySelector('.calm-fog'); var tx = f.querySelector('.calm-fog-tx'), cv = f.querySelector('.calm-fog-cv');
      var tz = Number(getComputedStyle(tx).zIndex), cz = Number(getComputedStyle(cv).zIndex);
      var rc = cv.getBoundingClientRect(), r = f.querySelector('.calm-fog-tx span').getBoundingClientRect();
      var px = Math.round(((r.left + r.width / 2) - rc.left) * cv.width / rc.width), py = Math.round(((r.top + r.height / 2) - rc.top) * cv.height / rc.height);
      var d = cv.getContext('2d').getImageData(px, py, 1, 1).data;
      return { tz: tz, cz: cz, alpha: d[3], opacity: getComputedStyle(tx).opacity }; })()`);
    ok('没擦开之前整块玻璃不透：那句字在画布之下（z0 < z1），字中心那一点画布 alpha 满',
      d3c.tz < d3c.cz && d3c.alpha >= 250, d3c);
    const lines = await ev(`__calm.lines()`);
    ok('雾底下量得出字占的行', lines.length >= 1 && lines.every(l => l.w > 4 && l.h > 8), lines);
    await ev(`window.__snd.length = 0`);
    const first = lines[0];
    /* ① 只抹一笔（短句从前就是这样「擦一点点就擦完」的）：不该开。 */
    await mouseSwipe(first.x - 8, first.y + first.h / 2, first.x + first.w + 8, first.y + first.h / 2, 10);
    await sleep(160);
    const dOne = await ev(`(function(){ var p = XZ.Calm.probe().fog; return { done: __calm.st(${JSON.stringify(d1.mid)}) === 'done', st: __calm.st(${JSON.stringify(d1.mid)}), pr: p, hint: document.querySelector('.calm-fog-hint').textContent }; })()`);
    ok('只抹一笔：不算擦开——「才擦一点点就擦完」不许再发生', dOne.done === false && dOne.pr.done === false && dOne.pr.len < 420, dOne);
    ok('抹过的地方字开始显（--reveal 跟着涨）', parseFloat(dOne.pr.reveal) > 0, dOne.pr);
    ok('抬手后提示改口叫你接着擦', /接着擦|快看到了|再抹两下/.test(dOne.hint), dOne.hint);
    /* ② 来回抹到够：每行都带到、累计 ≥420px、开擦 ≥600ms → 擦开 */
    let d4 = null;
    for (let pass = 0; pass < 6; pass++) {
      for (const l of lines) {
        const y = l.y + l.h / 2, a = l.x - 8, b = l.x + l.w + 8;
        if (pass % 2 === 0) await mouseSwipe(a, y, b, y, 10); else await mouseSwipe(b, y, a, y, 10);
      }
      await sleep(140);
      d4 = await ev(`(function(){ var f = document.querySelector('.calm-fog'), st = __calm.st(${JSON.stringify(d1.mid)}); return { done: st === 'done', doneAt: !!(XZ.chat().msgs.filter(function (x) { return x.id === ${JSON.stringify(d1.mid)}; })[0].calm.doneAt), cls: f ? f.className : '', snd: window.__snd.slice(), pr: XZ.Calm.probe().fog }; })()`);
      if (d4.done) break;
    }
    ok('来回抹到够（每行都带到＋累计 ≥420px＋开擦 ≥600ms）：擦开了（写回同一条消息）', d4.done === true && d4.doneAt === true && /is-done/.test(d4.cls),
      { len: d4.pr && d4.pr.len, elapsed: d4.pr && d4.pr.elapsed, cover: d4.pr && d4.pr.cover, reveal: d4.pr && d4.pr.reveal });
    ok('擦的时候出过擦玻璃声', d4.snd.filter(k => k === 'wipe').length >= 2, d4.snd);
    const gone = await until(`!document.querySelector('.calm-fog')`, 4500);
    const d5 = await ev(`(function(){ var c = document.querySelector('#chatList .calmc'); return { gone: !document.querySelector('.calm-fog'), st: c && c.getAttribute('data-calm-status'), tx: c && c.textContent, go: c && (c.querySelector('.calmc-go') || {}).textContent }; })()`);
    ok('擦开后雾散尽、层自己收走', gone && d5.gone === true, d5);
    ok('卡面换成那一句（可以再擦一次）', d5.st === 'done' && d5.tx.indexOf(d1.line.slice(0, 12)) >= 0 && d5.go === '再擦一次', d5);

    console.log('\n--- D1b. 长句不截断（玻璃与卡片都显示整句） ---');
    const lg = await ev(`(function(){
      var unit = '玻璃上那句来自主字卡，超过六十个字也不该被截断，应该整句显示在玻璃上，长句把字号收小，卡片上也整句摊开。';
      var long = unit + unit + unit + unit + unit + unit + unit + unit;
      var msg = { id: '__calmlong', from: 'ta', t: Date.now(), kind: 'calm', text: '在起雾的玻璃上写了一句',
        calm: { toy: 'fog', kind: 'fog', text: long, status: 'done', at: Date.now() } };
      XZ.chat().msgs.push(msg); XZ.touch();
      var opened = XZ.Calm.fogOpen('__calmlong', false);
      var f = document.querySelector('.calm-fog');
      if (!f) return { opened: opened, f: !!f };
      var sp = f.querySelector('.calm-fog-tx span'), tx = f.querySelector('.calm-fog-tx');
      var pane = f.querySelector('.gls-pane');
      var pr = pane.getBoundingClientRect(), tr = tx.getBoundingClientRect(), cs = getComputedStyle(tx);
      var out = {
        opened: opened, len: sp.textContent.length, expectLen: long.length, same: sp.textContent === long,
        ellipsis: /…$/.test(sp.textContent), fs: parseFloat(cs.fontSize),
        inside: tr.top >= pr.top - 1 && tr.bottom <= pr.bottom + 1 && tr.left >= pr.left - 1 && tr.right <= pr.right + 1,
        txH: Math.round(tr.height), paneH: Math.round(pr.height)
      };
      var wrap = document.createElement('div');
      wrap.style.cssText = 'position:fixed;left:-9999px;top:0;width:320px;';
      wrap.innerHTML = XZ.Calm.render({ id: 'probelong', from: 'ta', calm: { toy: 'fog', kind: 'fog', text: long, status: 'done' } });
      document.body.appendChild(wrap);
      var line = wrap.querySelector('.calmc-line'), lcs = getComputedStyle(line);
      out.cardSame = line.textContent === long;
      out.cardClamp = lcs.webkitLineClamp || lcs.lineClamp || 'none';
      out.cardOverflow = lcs.overflow;
      out.cardSh = line.scrollHeight;
      out.cardCh = line.clientHeight;
      wrap.remove();
      window.__calmLong = long;
      return out;
    })()`);
    ok('长句完整摆在玻璃上（不截成 60 字＋省略号，全文进 DOM 且落在玻璃面内）',
      lg.opened === true && lg.same === true && lg.ellipsis === false && lg.len === lg.expectLen && lg.inside === true, lg);
    ok('长句时字号自动收小（小于默认 21px）', lg.fs < 21 && lg.fs >= 9, lg.fs);
    ok('擦开的卡片也整句显示（不再被 4 行裁切，不挂 line-clamp / overflow:hidden）',
      lg.cardSame === true && lg.cardClamp === 'none' && lg.cardOverflow === 'visible' && lg.cardCh >= lg.cardSh - 1, lg);
    await ev(`XZ.Calm.fogClose()`);
    await until(`!document.querySelector('.calm-fog')`, 1600);
    await sleep(420);
    await ev(`(function(){ XZ.chat().msgs = XZ.chat().msgs.filter(function (m) { return m.id !== '__calmlong'; }); XZ.touch(); return 1; })()`);

    console.log('\n--- 反向对照 ---');
    await ev(`localStorage.removeItem('xz-calm')`);
    const e1 = await ev(`(function(){ var before = XZ.chat().msgs.filter(function (m) { return m.kind === 'calm'; }).length; var ok = XZ.Calm.fogNow(); var ms = XZ.chat().msgs, m = ms[ms.length - 1]; return { ok: ok, added: ms.filter(function (x) { return x.kind === 'calm'; }).length - before, mid: m.id }; })()`);
    ok('清掉日账后第二张落得下来', e1.ok === true && e1.added === 1, e1);
    await until(`!!document.querySelector('.calm-fog')`, 2600);
    await sleep(1500);      /* 等「糊上来」那 1.3 秒走完再量厚度 */
    const a0 = await ev(`__calm.alphaAt(70, 210)`);
    ok('雾是厚的：没擦过的地方几乎不透（alpha ≥ 215）', a0 >= 215, a0);
    /* 抹一条 100px 的道；随机数压到 .01 ＝ 水珠必然挂出来（平时约六成）。 */
    await ev(`(function(){ window.__r = Math.random; Math.random = function () { return .01; }; return __calm.swipe(40, 210, 140, 210, 12); })()`);
    await sleep(260);      /* 擦痕显出来要 180ms（fogFrame 涨满） */
    await ev(`Math.random = window.__r`);
    const a1 = await ev(`(function(){ return { a: __calm.alphaAt(70, 210), pr: XZ.Calm.probe().fog }; })()`);
    ok('离字远的地方擦：雾开了（画布那一点变透）', a0 > 150 && a1.a < a0 - 70, { before: a0, after: a1.a });
    ok('擦痕上有画面：水光还在（trail）、水珠挂出来往下淌（drops）', a1.pr.pts >= 1 && a1.pr.drops >= 1, a1.pr);
    ok('离字远的地方擦：不算擦开', a1.pr.done === false && a1.pr.cover === 0, a1.pr);
    ok('快甩一下也作数：一抹就抬手、中间没赶上动画帧的那一笔，擦痕照样显出来（maskA 涨满）', a1.pr.maskA >= .99, a1.pr.maskA);
    /* 回雾：手停 2.2 秒后 5.2 秒内合上（约 7.5 秒走完）。中途（约 4.2 秒）量一次：正在慢慢合、话也改口；
       约 8.8 秒后那一块回到底雾、账归零。 */
    await sleep(3900);
    const aMid = await ev(`(function(){ return { a: __calm.alphaAt(70, 210), hint: document.querySelector('.calm-fog-hint').textContent, pr: XZ.Calm.probe().fog }; })()`);
    ok('停手几秒：雾一点一点合回来（不是「啪」一下，也不是纹丝不动），话改口「雾又合上来了」', aMid.a > a1.a + 20 && aMid.a < a0 - 14 && /雾又合上来了/.test(aMid.hint), { wiped: a1.a, mid: aMid.a, base: a0, hint: aMid.hint, maskA: aMid.pr.maskA });
    await sleep(4600);
    const a2 = await ev(`(function(){ return { a: __calm.alphaAt(70, 210), st: __calm.st(${JSON.stringify(e1.mid)}), hint: document.querySelector('.calm-fog-hint').textContent, pr: XZ.Calm.probe().fog }; })()`);
    ok('擦痕会慢慢合上（约 8.8 秒后那一块回到底雾，擦过的账也归零）', a2.a >= a0 - 12 && a2.pr.len === 0 && a2.pr.maskA === 0 && a2.pr.on === 0 && a2.pr.done === false, { base: a0, refogged: a2.a, pr: a2.pr });
    await ev(`document.querySelector('.calm-fog-x').click()`);
    const closed = await until(`!document.querySelector('.calm-fog')`, 1200);
    const e2 = await ev(`(function(){ return { st: __calm.st(${JSON.stringify(e1.mid)}), active: XZ.Calm.fogActive() }; })()`);
    ok('点「先不擦」：雾收走、那张卡还是没擦开', closed && e2.st === 'wait' && e2.active === '', e2);
    /* ⚠ 列表里这时有两张卡（第一张已擦开）：按 mid 点第二张，别让 querySelector 摸到头一张 */
    await ev(`document.querySelector('#chatList .calmc[data-calm-open="${e1.mid}"]').click()`);
    const reopened = await until(`XZ.Calm.fogActive() === ${JSON.stringify(e1.mid)}`, 1500);
    ok('点卡能重新开雾（收口在捕获段）', reopened === true, reopened);
    const lines2 = await ev(`__calm.lines()`);
    /* 重开的那一场同样要「抹到够」：来回抹，每趟之间歇一下凑够开擦时长，擦开就停手。 */
    let st2 = '';
    for (let pass = 0; pass < 4 && st2 !== 'done'; pass++) {
      for (const l of lines2) {
        const y = Math.round(l.y + l.h / 2), a = Math.round(l.x - 8), b = Math.round(l.x + l.w + 8);
        if (pass % 2 === 0) await ev(`__calm.swipe(${a}, ${y}, ${b}, ${y}, 10)`); else await ev(`__calm.swipe(${b}, ${y}, ${a}, ${y}, 10)`);
      }
      await sleep(330);
      st2 = await ev(`__calm.st(${JSON.stringify(e1.mid)})`);
    }
    ok('重开的这一场也是抹够才开', st2 === 'done', st2);
    await until(`!document.querySelector('.calm-fog')`, 4500);
    const e3 = await ev(`(function(){ return { st: __calm.st(${JSON.stringify(e1.mid)}), gone: !document.querySelector('.calm-fog') }; })()`);
    ok('这一回擦开了：第二张也写回', e3.st === 'done' && e3.gone === true, e3);
    await ev(`document.querySelector('#chatList .calmc[data-calm-status="done"]').click()`);
    const again = await until(`!!document.querySelector('.calm-fog')`, 1500);
    ok('「再擦一次」：擦开过的卡还能再开一场', again === true, again);
    await ev(`XZ.Calm.fogClose()`);
    await until(`!document.querySelector('.calm-fog')`, 1200);

    await sweepHello();
    console.log('\n=== D2. 落雪的玻璃（雪天 · 两型里的另一型） ===');
    await ev(`(function(){ XZ.Calm.reset(); XZ.season.setWeather('snow');
      var ms = XZ.chat().msgs; for (var i = 0; i < ms.length; i++) if (ms[i].calm && ms[i].calm.status === 'wait') ms[i].calm.status = 'done';
      localStorage.removeItem('xz-calm'); XZ.touch(); return 1; })()`);
    await sleep(800);
    const sn1 = await ev(`(function(){ var ok = XZ.Calm.fogNow(); var ms = XZ.chat().msgs, m = ms[ms.length - 1]; return { ok: ok, kind: m.calm && m.calm.kind, text: m.text, line: m.calm && m.calm.text, mid: m.id }; })()`);
    ok('雪天落的是雪玻璃（kind:snow，文案说落雪）', sn1.ok === true && sn1.kind === 'snow' && /落雪的玻璃/.test(sn1.text), sn1);
    await sleep(200);
    const sn2 = await ev(`(function(){ var c = document.querySelector('#chatList .calmc[data-calm-open="${sn1.mid}"]'); return { card: !!c, snow: c && c.classList.contains('is-snow'), kind: c && c.getAttribute('data-calm-kind') }; })()`);
    ok('卡面切成落雪的那一只（.is-snow）', sn2.card && sn2.snow === true && sn2.kind === 'snow', sn2);
    const snOpen = await until(`!!document.querySelector('.calm-fog')`, 2600);
    const sn3 = await ev(`(function(){ var f = document.querySelector('.calm-fog'); return { snow: f && f.classList.contains('is-snow'), title: f && f.querySelector('.gls-hd b').textContent, hint: f && f.querySelector('.calm-fog-hint').textContent, pr: XZ.Calm.probe().fog }; })()`);
    ok('雪天开的是落雪的一整页（标题、提示、kind 都对）', snOpen && sn3.snow === true && sn3.title === '落雪的玻璃' && /把玻璃上的雪抹开/.test(sn3.hint) && sn3.pr.kind === 'snow', sn3);
    await sleep(1200);
    const sn5 = await ev(`__calm.alphaAt(70, 210)`);
    ok('雪也是厚的：没擦过的地方不透（alpha ≥ 200）', sn5 >= 200, sn5);
    const snLines = await ev(`__calm.lines()`);
    await ev(`(function(){ window.__r = Math.random; Math.random = function () { return .01; }; var l = __calm.lines()[0]; return __calm.swipe(Math.round(l.x - 8), Math.round(l.y + l.h / 2), Math.round(l.x + l.w + 8), Math.round(l.y + l.h / 2), 20); })()`);
    await sleep(300);
    await ev(`Math.random = window.__r`);
    const sn6 = await ev(`(function(){ var p = XZ.Calm.probe().fog; return { crumbs: p.crumbs, len: p.len, reveal: p.reveal, done: p.done }; })()`);
    ok('擦雪会掉雪屑、擦痕显出来（不是只有雾才有画面）', sn6.crumbs >= 1 && sn6.len > 0 && parseFloat(sn6.reveal) > 0 && sn6.done === false, sn6);
    let snDone = '';
    for (let pass = 0; pass < 7 && snDone !== 'done'; pass++) {
      const ll = await ev(`__calm.lines()`);
      for (const l of ll) {
        const y = Math.round(l.y + l.h / 2), a = Math.round(l.x - 8), b = Math.round(l.x + l.w + 8);
        if (pass % 2 === 0) await ev(`__calm.swipe(${a}, ${y}, ${b}, ${y}, 18)`); else await ev(`__calm.swipe(${b}, ${y}, ${a}, ${y}, 18)`);
      }
      await sleep(180);
      snDone = await ev(`__calm.st(${JSON.stringify(sn1.mid)})`);
    }
    ok('雪也抹到够才开，写回同一条消息', snDone === 'done', snDone);
    await until(`!document.querySelector('.calm-fog')`, 4500);
    const sn7 = await ev(`(function(){ var c = document.querySelector('#chatList .calmc[data-calm-open="${sn1.mid}"]'); return { st: __calm.st(${JSON.stringify(sn1.mid)}), snow: c && c.classList.contains('is-snow'), leaks: c && c.textContent.indexOf(${JSON.stringify(sn1.line.slice(0, 10))}) >= 0 }; })()`);
    ok('雪卡擦开后仍是雪的那一只，正文写回卡面', sn7.st === 'done' && sn7.snow === true && sn7.leaks === true, sn7);
    await ev(`localStorage.removeItem('xz-calm')`);

    await sweepHello();
    console.log('\n=== D3. 通话里点卡（用户：「玻璃点开会自动关闭」） ===');
    /* 先落卡（fogNow 在通话里本来就不掷），再把通话「收成小卡」——minimize() 的真形制：
       一枚 hidden 的 .call-ov 壳（还挂在 DOM 上）＋ 一枚 .call-mini 浮标 ＋ callState 为真。 */
    const k1 = await ev(`(function(){
      XZ.season.setWeather('snow'); localStorage.removeItem('xz-calm');
      var ms = XZ.chat().msgs; for (var i = 0; i < ms.length; i++) if (ms[i].calm) ms[i].calm.status = 'done';
      XZ.touch(); return XZ.Calm.fogNow(); })()`);
    await sleep(500);
    const k2 = await ev(`(function(){
      window.__callStateBak = XZ.callState;
      XZ.callState = function () { return { state: 'connected', cid: XZ.contactId(), video: false, incoming: false, view: 'mini', mini: true }; };
      var ov = document.createElement('div'); ov.className = 'call-ov'; ov.hidden = true; ov.id = 'smCallOv'; document.getElementById('app').appendChild(ov);
      var mi = document.createElement('div'); mi.className = 'call-mini'; mi.id = 'smCallMini'; mi.textContent = '联系人 203:44'; document.getElementById('app').appendChild(mi);
      var ms = XZ.chat().msgs, m = ms[ms.length - 1];
      return { mid: m.id, busy: !!(XZ.callState && XZ.callState()), ovHidden: ov.hidden }; })()`);
    ok('前置：卡落下来了，通话在小卡态（callState 为真、.call-ov 壳 hidden 还挂在 DOM 上）',
      k1 === true && !!k2.mid && k2.busy === true && k2.ovHidden === true, { k1: k1, k2: k2 });
    await ev(`document.querySelector('#chatList .calmc[data-calm-open="${k2.mid}"]').click()`);
    const k3 = await until(`!!document.querySelector('.calm-fog')`, 1800);
    await sleep(1700);      /* 走两拍守卫钟（700ms 一拍）——旧写法在这里就被收掉了 */
    const k4 = await ev(`(function(){ return { fog: !!document.querySelector('.calm-fog'), active: XZ.Calm.fogActive(), hint: !!document.querySelector('.calm-fog-hint') }; })()`);
    ok('通话收成小卡时点卡：玻璃页开着、两拍守卫钟之后还在（不再「点开就自己关了」）',
      k3 === true && k4.fog === true && k4.active === k2.mid && k4.hint === true, k4);
    await ev(`document.querySelector('.calm-fog-x').click()`);
    await until(`!document.querySelector('.calm-fog')`, 1200);
    /* 反向：整页通话真亮着（.call-ov 不 hidden）——这一页要让位（来电时别把玻璃压在通话底下） */
    await ev(`document.querySelector('#chatList .calmc[data-calm-open="${k2.mid}"]').click()`);
    const k5 = await until(`!!document.querySelector('.calm-fog')`, 1800);
    await ev(`document.getElementById('smCallOv').hidden = false`);
    const k6 = await until(`!document.querySelector('.calm-fog')`, 2200);
    ok('反向：整页通话真摆着时，玻璃页让位（守卫钟收掉，不压在通话底下）', k5 === true && k6 === true, { open: k5, closed: k6 });
    await ev(`(function(){ var a = document.getElementById('smCallOv'), b = document.getElementById('smCallMini');
      if (a) a.parentNode.removeChild(a); if (b) b.parentNode.removeChild(b);
      XZ.callState = window.__callStateBak; delete window.__callStateBak; return 1; })()`);
    /* 收干净：这一段的卡还挂着 wait（E 段第一句「同一个冷天写得下来」按 pendingFog 会挡），
       标成 done ＋ 清日账，别把账留给下一段。 */
    await ev(`(function(){ var ms = XZ.chat().msgs; for (var i = 0; i < ms.length; i++) if (ms[i].calm && ms[i].calm.status === 'wait') ms[i].calm.status = 'done'; XZ.touch(); localStorage.removeItem('xz-calm'); return 1; })()`);
    await ev(`localStorage.removeItem('xz-calm')`);

    await sweepHello();
    console.log('\n=== E. 触发闸 ===');
    await ev(`localStorage.removeItem('xz-calm')`);
    const g1 = await ev(`(function(){ XZ.season.setWeather('clear'); return new Promise(function (res) { setTimeout(function () { res(XZ.Calm.fogNow()); }, 500); }); })()`);
    const g1k = await ev(`(function(){ var ms = XZ.chat().msgs, m = ms[ms.length - 1]; return { kind: m && m.calm && m.calm.kind, status: m && m.calm && m.calm.status }; })()`);
    ok('暖天也能写（不再挑天气）：落的是雾玻璃', g1 === true && g1k.kind === 'fog' && g1k.status === 'wait', { g1: g1, g1k: g1k });
    await ev(`(function(){ XZ.Calm.fogClose(); var ms = XZ.chat().msgs; for (var i = 0; i < ms.length; i++) if (ms[i].calm && ms[i].calm.status === 'wait') ms[i].calm.status = 'done'; localStorage.removeItem('xz-calm'); XZ.touch(); return 1; })()`);
    await ev(`XZ.season.setWeather('snow')`); await sleep(550);
    const g0 = await ev(`XZ.Calm.fogNow()`);
    await ev(`XZ.Calm.fogClose(); localStorage.removeItem('xz-calm'); var ms = XZ.chat().msgs, m = ms[ms.length - 1]; if (m.calm && m.calm.status === 'wait') { m.calm.status = 'done'; XZ.touch(); }`);
    ok('正向对照：雪天、账清了，写得下来', g0 === true, g0);
    await ev(`XZ.permSet('calm', false, XZ.contactId())`);
    const g2 = await ev(`XZ.Calm.fogNow()`);
    await ev(`XZ.permSet('calm', true, XZ.contactId())`);
    ok('权限关着写不了', g2 === false, g2);
    await ev(`window.__night = XZ.nightOn; XZ.nightOn = function () { return true; }`);
    const g3 = await ev(`XZ.Calm.fogNow()`);
    await ev(`XZ.nightOn = window.__night`);
    ok('夜间不写', g3 === false, g3);
    await ev(`(function(){ XZ.chat().msgs.push({ id: 'calmwait', from: 'ta', text: '在起雾的玻璃上写了一句', t: Date.now(), kind: 'calm', calm: { toy: 'fog', text: '等着的那句', status: 'wait', at: Date.now() } }); XZ.touch(); return 1; })()`);
    const g4 = await ev(`XZ.Calm.fogNow()`);
    ok('上一张六小时内还没擦开：一次只挂一张', g4 === false, g4);
    await ev(`(function(){ XZ.chat().msgs = XZ.chat().msgs.filter(function (m) { return m.id !== 'calmwait'; }); XZ.touch(); return 1; })()`);
    await ev(`localStorage.removeItem('xz-calm')`);
    const g5 = await ev(`(function(){ var a = XZ.Calm.fogNow(); var b = XZ.Calm.fogNow(); return [a, b]; })()`);
    ok('刚写过一张（间隔 20 分钟）：第二张先不写', g5[0] === true && g5[1] === false, g5);
    const g6 = await ev(`(function(){ XZ.Calm.fogClose(); var o = { d: new Date().toDateString(), n: {}, last: {}, fog: {} }; o.fog[XZ.contactId()] = { n: 2, at: 0 }; localStorage.setItem('xz-calm', JSON.stringify(o)); var ms = XZ.chat().msgs, m = ms[ms.length - 1]; if (m.calm && m.calm.status === 'wait') { m.calm.status = 'done'; XZ.touch(); } return XZ.Calm.fogNow(); })()`);
    ok('一天最多两回：第三回写不了（间隔已过也一样）', g6 === false, g6);
    await until(`!document.querySelector('.calm-fog')`, 1200);
    /* 反向 0：量具环境（navigator.webdriver）里 asTick 不许自动插卡——
       几十支量具都在数「这一拍落了什么」，随机卡会把条数/文本搅乱。
       这一拍的条件全给满（pct=100、随机数压到 .01、钟到点），只在 webdriver 为真时不该擦。 */
    const tk0 = await ev(`(function(){
      localStorage.removeItem('xz-calm');
      var cid = XZ.contactId(), before = XZ.chat().msgs.filter(function (m) { return m.kind === 'calm'; }).length;
      var c = XZ.asCfg(cid), keepPct = c.pct, keepGrp = c.grpPct;
      c.on = true; c.pct = 100; c.grpPct = 0; XZ.behaviorOf(cid).asChat = c;
      window.__sv = XZ.askSurveyTick; XZ.askSurveyTick = function () { return false; };
      window.__r = Math.random; Math.random = function () { return .01; };
      XZ.data.asAt = XZ.data.asAt || {}; XZ.data.asAt[cid] = Date.now() - 2000;
      var res;
      try { res = XZ.asTick(); } finally { Math.random = window.__r; XZ.askSurveyTick = window.__sv; c.pct = keepPct; c.grpPct = keepGrp; XZ.behaviorOf(cid).asChat = c; }
      var after = XZ.chat().msgs.filter(function (m) { return m.kind === 'calm'; }).length;
      return { wd: navigator.webdriver, reason: res && res.reason, added: after - before };
    })()`);
    ok('量具环境（webdriver）: 条件全给满也不自动擦雾', tk0.wd === true && tk0.added === 0 && tk0.reason !== 'calm', tk0);
    /* asTick 那一拍：把问卷那一掷按住、概率压到必中、钟拨到已到点；webdriver 临时按回 false
       （只是让「这一拍该擦雾」这条链在量具里走得通；反向 0 守的是它平时不开） */
    const tk = await ev(`(function(){
      XZ.Calm.fogClose(); localStorage.removeItem('xz-calm');
      var cid = XZ.contactId(), before = XZ.chat().msgs.filter(function (m) { return m.kind === 'calm'; }).length;
      window.__sv = XZ.askSurveyTick; XZ.askSurveyTick = function () { return false; };
      window.__r = Math.random; Math.random = function () { return .01; };
      try { Object.defineProperty(navigator, 'webdriver', { configurable: true, value: false }); } catch (e) {}
      XZ.data.asAt = XZ.data.asAt || {}; XZ.data.asAt[cid] = Date.now() - 2000;
      var res;
      try { res = XZ.asTick(); } finally { Math.random = window.__r; XZ.askSurveyTick = window.__sv; try { delete navigator.webdriver; } catch (e) {} }
      var after = XZ.chat().msgs.filter(function (m) { return m.kind === 'calm'; }).length;
      return { reason: res && res.reason, spoke: res && res.spoke, added: after - before, pct: XZ.Calm.pct(cid, 'calmFogPct', -1) };
    })()`);
    ok('asTick 那一拍：掷中就由擦雾卡顶掉这一句（reason=calm）', tk.reason === 'calm' && tk.spoke === '' && tk.added === 1, tk);
    ok('那一拍走的是出厂 8% 那一格', tk.pct === 8, tk);
    await until(`!!document.querySelector('.calm-fog')`, 2600);
    await ev(`XZ.Calm.fogClose(); (function(){ var ms = XZ.chat().msgs; for (var i = 0; i < ms.length; i++) if (ms[i].calm && ms[i].calm.status === 'wait') ms[i].calm.status = 'done'; XZ.touch(); })()`);
    await until(`!document.querySelector('.calm-fog')`, 1200);
    const tk2 = await ev(`(function(){
      localStorage.removeItem('xz-calm');
      var cid = XZ.contactId(), before = XZ.chat().msgs.filter(function (m) { return m.kind === 'calm'; }).length;
      window.__sv = XZ.askSurveyTick; XZ.askSurveyTick = function () { return false; };
      window.__r = Math.random; Math.random = function () { return .99; };
      try { Object.defineProperty(navigator, 'webdriver', { configurable: true, value: false }); } catch (e) {}
      XZ.data.asAt[cid] = Date.now() - 2000;
      var res;
      try { res = XZ.asTick(); } finally { Math.random = window.__r; XZ.askSurveyTick = window.__sv; try { delete navigator.webdriver; } catch (e) {} }
      var after = XZ.chat().msgs.filter(function (m) { return m.kind === 'calm'; }).length;
      return { reason: res && res.reason, added: after - before };
    })()`);
    ok('反向：概率没掷中（随机数压到 .99）就不落卡', tk2.added === 0 && tk2.reason !== 'calm', tk2);
    /* 反向 2：这一拍本来要落群 → 群里照说，不抢成单聊里的一张擦雾卡。
       （calmFogTick 自己只认「cid 不是群」，成员这一层要在落点判定之后守。） */
    const tk3 = await ev(`(function(){
      localStorage.removeItem('xz-calm');
      var cid = XZ.contactId();
      var G = XZ.addContact({ kind: 'group', name: '擦雾测试群', members: [{ id: cid, name: '甲' }] }).id;
      var c = XZ.asCfg(cid); c.on = true; c.pct = 100; c.grpPct = 100;
      XZ.behaviorOf(cid).asChat = c;
      try { XZ.groupMemberSet(G, cid, 'speakPct', 100); } catch (e) {}
      function nCalm(){ return XZ.chat(cid).msgs.filter(function (m) { return m.kind === 'calm'; }).length; }
      function nGrp(){ return (XZ.chat(G).msgs || []).length; }
      var b = nCalm(), bg = nGrp();
      window.__sv = XZ.askSurveyTick; XZ.askSurveyTick = function () { return false; };
      window.__r = Math.random; Math.random = function () { return .01; };
      try { Object.defineProperty(navigator, 'webdriver', { configurable: true, value: false }); } catch (e) {}
      XZ.data.asAt[cid] = Date.now() - 2000;
      var res;
      try { res = XZ.asTick(); } finally { Math.random = window.__r; XZ.askSurveyTick = window.__sv; try { delete navigator.webdriver; } catch (e) {} }
      var out = { reason: res && res.reason, calm: nCalm() - b, grp: nGrp() - bg, spoke: res && res.spoke };
      XZ.data.contacts = XZ.data.contacts.filter(function (x) { return x.id !== G; });
      return out;
    })()`);
    ok('反向 2：这一拍要落群时不擦雾（群里照说一句）', tk3.calm === 0 && tk3.reason !== 'calm' && tk3.grp >= 1, tk3);
    /* 反向 3：这一位主动开口概率 0%（沉默档）→ 擦雾也不许绕过它。 */
    const tk4 = await ev(`(function(){
      localStorage.removeItem('xz-calm');
      var cid = XZ.contactId();
      var c = XZ.asCfg(cid), keepPct = c.pct, keepGrp = c.grpPct;
      c.on = true; c.pct = 0; c.grpPct = 0; XZ.behaviorOf(cid).asChat = c;
      function nCalm(){ return XZ.chat(cid).msgs.filter(function (m) { return m.kind === 'calm'; }).length; }
      var b = nCalm();
      window.__sv = XZ.askSurveyTick; XZ.askSurveyTick = function () { return false; };
      window.__r = Math.random; Math.random = function () { return .01; };
      try { Object.defineProperty(navigator, 'webdriver', { configurable: true, value: false }); } catch (e) {}
      XZ.data.asAt[cid] = Date.now() - 2000;
      var res;
      try { res = XZ.asTick(); } finally { Math.random = window.__r; XZ.askSurveyTick = window.__sv; try { delete navigator.webdriver; } catch (e) {} }
      c.pct = keepPct; c.grpPct = keepGrp; XZ.behaviorOf(cid).asChat = c;
      return { reason: res && res.reason, calm: nCalm() - b };
    })()`);
    ok('反向 3：主动开口 0%（沉默）时也不擦雾', tk4.calm === 0 && tk4.reason !== 'calm', tk4);

    await sweepHello();
    console.log('\n=== F. 设置面板 ===');
    await ev(`XZ.openTaPanel && XZ.openTaPanel()`); await sleep(500);
    const q0 = await ev(`(function(){
      var b = document.querySelector('#pcGroups button[data-tg="2"]'); if (b) b.click();
      var row = document.querySelector('.ta-row[data-ta="calm"]');
      var sw = row && row.querySelector('input.ta-sw');
      var a = document.querySelector('#stCalmStepPct'), f = document.querySelector('#stCalmFogPct');
      var out = { row: !!row, name: row ? row.querySelector('.ta-k b').textContent : '', sw: !!sw, swOn: sw ? sw.checked : null, a: a && a.value, f: f && f.value };
      if (a) { a.value = '55'; a.dispatchEvent(new Event('change', { bubbles: true })); }
      if (f) { f.value = '0'; f.dispatchEvent(new Event('change', { bubbles: true })); }
      var a2 = document.querySelector('#stCalmStepPct'), f2 = document.querySelector('#stCalmFogPct');
      out.after = { a: a2 && a2.value, f: f2 && f2.value, sa: XZ.settingsOf(XZ.contactId()).calmStepPct, sf: XZ.settingsOf(XZ.contactId()).calmFogPct, pa: XZ.Calm.pct(XZ.contactId(), 'calmStepPct', -1), pf: XZ.Calm.pct(XZ.contactId(), 'calmFogPct', -1) };
      return out;
    })()`);
    ok('「TA 主动做的事」里有「TA 陪你解压」这一行，行尾一枚开关（权限）', q0.row && /^(TA|他|她) 陪你解压$/.test(q0.name) && q0.sw === true && q0.swOn === true, q0);
    ok('两格概率出厂 40 / 8', q0.a === '40' && q0.f === '8', q0);
    ok('改一格真落账（按人存，重画后回填）', q0.after && q0.after.sa === 55 && q0.after.sf === 0 && q0.after.a === '55' && q0.after.f === '0' && q0.after.pa === 55 && q0.after.pf === 0, q0.after);
    const q1 = await ev(`(function(){
      var row = document.querySelector('.ta-row[data-ta="calm"]');
      var k = row.querySelector('.ta-k'); k.click();
      var body = row.querySelector('.ta-body');
      var sw = row.querySelector('input.ta-sw'); var was = sw.checked; sw.checked = false; sw.dispatchEvent(new Event('change', { bubbles: true }));
      var offNow = XZ.permOn('calm');
      var sw2 = document.querySelector('.ta-row[data-ta="calm"] input.ta-sw'); if (sw2) { sw2.checked = true; sw2.dispatchEvent(new Event('change', { bubbles: true })); }
      return { open: !body.hidden, txt: body.textContent, was: was, offNow: offNow, backOn: XZ.permOn('calm') };
    })()`);
    ok('点行名摊得开参数区，里面讲清了怎么触发', q1.open === true && /连踩 3 下/.test(q1.txt) && /一天最多 2 回/.test(q1.txt), q1);
    ok('行尾那枚开关就是权限（关＝permOn 为 false）', q1.was === true && q1.offNow === false && q1.backOn === true, q1);
    await ev(`XZ.closeSheet && XZ.closeSheet()`); await sleep(200);

    await sweepHello();
    console.log('\n=== G. 抽屉顶「一起解压」（用户主动用的那枚） ===');
    /* 雪天：踩得到、写得出——先量「入口在顶栏、真点开得出来」。 */
    await ev(`XZ.season.setWeather('snow')`); await sleep(420);
    await ev(`XZ.Calm.reset(); XZ.openDrawer(); 1`); await sleep(320);
    const gTop = await ev(`(function(){
      var pane = document.querySelector('.drawer .dw-pane');
      var top = pane && pane.querySelector('.dw-top');
      var btn = top && top.querySelector('.dw-relax');
      var list = pane && pane.querySelector('.drawer-list');
      return { has: !!btn, cls: btn ? btn.className : '', inList: !!(btn && btn.closest('.drawer-list')),
        listFirst: list && list.firstElementChild ? list.firstElementChild.className : '',
        tx: btn ? btn.textContent.replace(/\\s+/g, ' ').trim() : '',
        icon: !!(btn && btn.querySelector('.dwr-ic svg')) };
    })()`);
    ok('顶栏那枚在滚动区最上面、带图标', gTop.has && gTop.inList === true && gTop.listFirst === 'dw-top' && gTop.icon, gTop);
    /* 2026-12-15 四改：功能收进 .dw-fn 小组件卡自滚；顶卡固定不动，
       卡内内容（监视行）跟着 .dw-fn-scroll 上移。 */
    const y0 = await ev(`document.querySelector('.drawer .dw-watchrow').getBoundingClientRect().top`);
    const top0 = await ev(`document.querySelector('.drawer .dw-relax').getBoundingClientRect().top`);
    await ev(`(function(){var s=document.querySelector('.drawer .dw-fn-scroll'); s.scrollTop = 260; return s.scrollTop;})()`);
    await sleep(220);
    const y1 = await ev(`document.querySelector('.drawer .dw-watchrow').getBoundingClientRect().top`);
    const top1 = await ev(`document.querySelector('.drawer .dw-relax').getBoundingClientRect().top`);
    ok('功能小组件卡内自己滚（顶卡不动、卡内内容上移）',
      y1 < y0 - 100 && Math.abs(top1 - top0) < 2, { y0: y0, y1: y1, top0: top0, top1: top1 });
    await ev(`(function(){var s=document.querySelector('.drawer .dw-fn-scroll'); s.scrollTop = 0; return 1;})()`);
    await sleep(160);
    ok('文案说清是「一起解压」', /\u4e00\u8d77\u89e3\u538b/.test(gTop.tx), gTop.tx);
    await ev(`document.querySelector('.drawer .dw-relax').click()`); await sleep(460);
    const gSh = await ev(`(function(){
      var ov = document.querySelector('.ov');
      var bd = ov && ov.querySelector('.calm-sheet');
      var acts = bd ? [].slice.call(bd.querySelectorAll('[data-calm-act]')) : [];
      var t = ov && ov.querySelector('.sheet-hd b');
      return { drawer: !!document.querySelector('.drawer-ov'), ov: !!bd, title: t ? t.textContent : '',
        acts: acts.map(function (b) { return b.getAttribute('data-calm-act') + (b.disabled ? ':off' : ':on'); }) };
    })()`);
    ok('真点：抽屉收了、小册开着、擦玻璃／让 TA 来邀你／打雪仗／踩一脚都可点', gSh.drawer === false && gSh.ov === true &&
      /\u4e00\s*\u8d77\s*\u89e3\s*\u538b/.test(gSh.title) && gSh.acts.join(',') === 'fog:on,invite:on,step:on,fight:on', gSh);
    /* 真点「踩一脚」 */
    await ev(`document.querySelector('.calm-sheet [data-calm-act="step"]').click()`); await sleep(360);
    const gSt1 = await ev(`({ sheet: !!document.querySelector('.calm-sheet'), st: XZ.Calm.stepState() })`);
    ok('点「踩一脚」：小册收起、TA 真进场', gSt1.sheet === false && gSt1.st.on === true, gSt1);
    await sleep(1400);
    const gSt2 = await ev(`XZ.Calm.stepState()`);
    ok('他真走过去踩下那一脚（steps ≥ 1）', gSt2.steps >= 1, gSt2);
    /* 真点「写一句」：手动不看概率/间隔，落一张等着擦的卡 */
    await ev(`XZ.Calm.reset(); XZ.openDrawer(); 1`); await sleep(320);
    await ev(`document.querySelector('.drawer .dw-relax').click()`); await sleep(460);
    await ev(`document.querySelector('.calm-sheet [data-calm-act="fog"]').click()`); await sleep(420);
    const gFog = await ev(`(function(){
      var ms = XZ.chat().msgs, m = ms[ms.length - 1];
      return { sheet: !!document.querySelector('.calm-sheet'), kind: m && m.kind, status: m && m.calm && m.calm.status,
        mid: m && m.id, hasText: !!(m && m.calm && m.calm.text) };
    })()`);
    ok('点「写一句」：落一张擦雾卡（等着擦、库里那句在）', gFog.sheet === false && gFog.kind === 'calm' && gFog.status === 'wait' && gFog.hasText, gFog);
    await ev(`XZ.Calm.fogClose(); (function(){ var m = XZ.chat().msgs.filter(function(x){ return x.id === ${JSON.stringify(gFog.mid)}; })[0]; if (m && m.calm && m.calm.status === 'wait') { m.calm.status = 'done'; XZ.touch(); } return 1; })()`);
    await sleep(260);
    /* 不挑天气：晴天小册按钮不灰；真点「踩一脚」自动切雪天并直接进场 */
    await ev(`XZ.season.setWeather('clear')`); await sleep(420);
    await ev(`XZ.openDrawer()`); await sleep(320);
    await ev(`document.querySelector('.drawer .dw-relax').click()`); await sleep(460);
    const gSun = await ev(`(function(){
      var acts = [].slice.call(document.querySelectorAll('.calm-sheet [data-calm-act]'));
      return { n: acts.length, dis: acts.map(function (b) { return b.disabled; }), w: XZ.weather.weather() };
    })()`);
    ok('晴天小册四行都不灰（不再按天气禁用）', gSun.n === 4 && gSun.dis.every(function (d) { return d === false; }) && gSun.w === 'clear', gSun);
    await ev(`document.querySelector('.calm-sheet [data-calm-act="step"]').click()`); await sleep(420);
    const gSun2 = await ev(`(function(){ return { w: XZ.weather.weather(), st: XZ.Calm.stepState(), sheet: !!document.querySelector('.calm-sheet') }; })()`);
    ok('晴天真点「踩一脚」：自动切到雪天并直接进场', gSun2.w === 'snow' && gSun2.st.on === true && gSun2.sheet === false, gSun2);
    await ev(`XZ.Calm.reset()`); await sleep(220);
    /* 反向 2：字卡库空着——写不了，写明「库还是空的」 */
    await ev(`XZ.season.setWeather('snow')`); await sleep(420);
    await ev(`(function(){ window.__keepGroups = XZ.data.groups; XZ.data.groups = []; XZ.openDrawer(); return 1; })()`);
    await sleep(320);
    await ev(`document.querySelector('.drawer .dw-relax').click()`); await sleep(460);
    const gEmpty2 = await ev(`(function(){
      var b = document.querySelector('.calm-sheet [data-calm-act="fog"]');
      var why = b && b.nextElementSibling;
      var out = { dis: !!(b && b.disabled), why: why ? why.textContent : '' };
      XZ.closeSheet(); XZ.data.groups = window.__keepGroups; delete window.__keepGroups; XZ.touch();
      return out;
    })()`);
    ok('反向：字卡库空着「写一句」灰着，并写明库空', gEmpty2.dis === true && /\u5b57\u5361\u5e93\u8fd8\u662f\u7a7a\u7684/.test(gEmpty2.why), gEmpty2);
    await sleep(220);
    /* 反向 3：群聊里两行都灰着（群不参与） */
    const gGroup = await ev(`(function(){
      var cur = XZ.contactId();
      var G = XZ.addContact({ kind: 'group', name: '解压测试群', members: [{ id: cur, name: '甲' }] }).id;
      window.__keepActive = XZ.data.activeChat; XZ.data.activeChat = G; XZ.touch();
      XZ.openDrawer(); return { G: G, cur: cur };
    })()`);
    await sleep(320);
    await ev(`document.querySelector('.drawer .dw-relax').click()`); await sleep(460);
    const gGroup2 = await ev(`(function(){
      var acts = [].slice.call(document.querySelectorAll('.calm-sheet [data-calm-act]'));
      var out = { n: acts.length, dis: acts.map(function (b) { return b.disabled; }),
        why: acts.length && acts[0].nextElementSibling ? acts[0].nextElementSibling.textContent : '' };
      XZ.closeSheet();
      XZ.data.activeChat = window.__keepActive; delete window.__keepActive;
      XZ.data.contacts = XZ.data.contacts.filter(function (c) { return c.id !== ${JSON.stringify(gGroup.G)}; });
      XZ.touch();
      return out;
    })()`);
    ok('反向：群聊里四行都灰着，写明群不参与', gGroup2.n === 4 && gGroup2.dis.every(function (d) { return d === true; }) &&
      /\u7fa4\u804a\u91cc\u4e0d\u53c2\u4e0e/.test(gGroup2.why), gGroup2);
    await ev(`XZ.Calm.reset()`); await sleep(200);

    ok('零异常', errs.length === 0, errs);
  } catch (e) { fail++; console.log('  FAIL 运行期异常 → ' + (e && e.message)); }
  finally { try { ws && ws.close(); } catch (e) {} chrome.kill(); srv.close(); }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  process.exit(fail ? 1 : 0);
})();
