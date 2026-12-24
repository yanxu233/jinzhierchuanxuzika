/* ===========================================================
   _smoke_care_remind.cjs — 监视 · 健康提醒（起来活动 / 喝水 / 吃饭 + 护眼 / 伸展肩颈 / 深呼吸）（2026-12-20 / 2026-12-24）
   跑法：node tools/_smoke_care_remind.cjs（自起临时端口；XZ_SERVE=dist 量产物）

   用户口径：
   「关于监视的功能，还需要添加联系人，提醒用户起来活动活动。提醒喝水，提醒用户吃饭。
     并且相关文案可以在字卡库里自行添加，但是也有系统预设字卡」

   守这些事：
     ① 静态：SEED_TOY 六册（move/water/meal + eyes/stretch/breath）＋ core TOY_KINDS/NAMES ＋ care.js 提醒判定＋
        watch.js 提醒页签 ＋ app.js 字卡库占位 ＋ CSS v478 ＋ 英译；
     ② 出厂：settings.care.remind 默认开关/间隔/饭点；字卡库三册系统预设可抽；
     ③ 页面：监视七枚页签 · 提醒页签三张卡 · 改间隔/饭点/开关落账与夹值 · 去改文案直达；
     ④ 提醒：联系人署名 + 字卡库文案弹层 + 聊天系统消息；知道了 / 过 10 分钟再说；
        自定义文案（我的添加）能抽到；固定时刻自动投递、不重复、不打扰时段不响；
        没有监视者时不提醒；新增三类（护眼/伸展/深呼吸）也按概率触发、间隔与概率可改；
        旧档出厂高频值一次性迁到更稀的新出厂，自己改过的不碰；
     ⑤ 320 窄屏不横溢、零异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = path.join(ROOT, process.env.XZ_SERVE === 'dist' ? 'dist' : '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-careremind-' + Date.now());
const VW = Number(process.env.XZ_VW || 430), VH = Number(process.env.XZ_VH || 900);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.json': 'application/json', '.jpg': 'image/jpeg' };
function serve() {
  return new Promise((res) => {
    const s = http.createServer((req, rep) => {
      let rel = decodeURIComponent((req.url || '/').split('?')[0]);
      if (rel === '/' || rel === '/index.html') rel = '/index.html';
      const file = path.join(SERVE, rel.replace(/^\/+/, ''));
      if (!file.startsWith(SERVE) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        rep.writeHead(404); rep.end('nf'); return;
      }
      rep.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(rep);
    });
    s.listen(0, '127.0.0.1', () => res({ server: s, port: s.address().port }));
  });
}

(async () => {
  console.log('=== 监视健康提醒（' + (process.env.XZ_SERVE === 'dist' ? 'dist' : '源码') + '） ===');

  /* ---------- 静态 ---------- */
  console.log('\n[0] 静态接线');
  const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const seed = read('js/seed.js');
  const core = read('js/core.js');
  const care = read('js/care.js');
  const watch = read('js/watch.js');
  const app = read('js/app.js');
  const css = read('css/muse-views.css');
  const lang = read('js/lang-en.js');
  ok('SEED_TOY 含 health 六册（move/water/meal/eyes/stretch/breath）', ['move', 'water', 'meal', 'eyes', 'stretch', 'breath'].every(k =>
    new RegExp('\\b' + k + ':\\s*\\[').test(seed)) && /toy-mv-stretch/.test(seed) && /toy-wt-now/.test(seed) && /toy-ml-ontime/.test(seed) &&
    /toy-ey-far/.test(seed) && /toy-st-neck/.test(seed) && /toy-br-calm/.test(seed));
  ok('core: TOY_KINDS 十八册 + TOY_NAMES', /TOY_KINDS = \['heart', 'paper', 'bubble', 'fire', 'rua', 'star', 'petal', 'kiss', 'spirit', 'rp', 'gift', 'takeout', 'move', 'water', 'meal', 'eyes', 'stretch', 'breath'\]/.test(core) &&
    /move: '起来活动', water: '喝水', meal: '吃饭',/.test(core) && /eyes: '护眼', stretch: '伸展肩颈', breath: '深呼吸'/.test(core) &&
    /rp: '红包', gift: '礼物', takeout: '外卖'/.test(core) &&
    /toy: \{ heart: \[\], paper: \[\], bubble: \[\], fire: \[\], rua: \[\], star: \[\], petal: \[\], kiss: \[\], spirit: \[\], rp: \[\], gift: \[\], takeout: \[\], move: \[\], water: \[\], meal: \[\], eyes: \[\], stretch: \[\], breath: \[\] \}/.test(core));
  ok('care.js: 提醒配置/随机判定/冷却上限/时段/派发/弹层齐（六类 + 新出厂概率调稀 + 旧档迁移）', /remind: \{/.test(care) && /XZ\.careRemindTest = function/.test(care) &&
    /XZ\.careRemindTick = function/.test(care) && /XZ\.careRemindStatus = function/.test(care) &&
    /ver: 4,/.test(care) && /REMIND_GAP_KINDS = \['move', 'water', 'eyes', 'stretch', 'breath'\]/.test(care) && /function remindLastKey/.test(care) &&
    /eyes: '👀', stretch: '🧘', breath: '🌬️'/.test(care) &&
    /该松一松肩颈|该松松肩颈了/.test(care) && /让眼睛歇一歇吧/.test(care) && /该深呼吸一下了/.test(care) &&
    /' 提醒你：'/.test(care) && /careRemind: 1/.test(care) && /care-remind/.test(care) && /toyPick\(kind, by\)/.test(care) &&
    /gapMin: num\(rmv\.gapMin, 1, 360, 30\)/.test(care) && /pct: num\(rmv\.pct, 0, 100, 15\)/.test(care) &&
    /coolMin: num\(rmv\.coolMin, 0, 240, 60\)/.test(care) && /dailyMax: num\(rmv\.dailyMax, 0, 99, 6\)/.test(care) &&
    /gapMin: num\(rwt\.gapMin, 1, 360, 30\)/.test(care) && /pct: num\(rwt\.pct, 0, 100, 12\)/.test(care) &&
    /coolMin: num\(rwt\.coolMin, 0, 240, 60\)/.test(care) && /dailyMax: num\(rwt\.dailyMax, 0, 99, 5\)/.test(care) &&
    /gapMin: num\(rme\.gapMin, 1, 360, 30\)/.test(care) && /pct: num\(rme\.pct, 0, 100, 12\)/.test(care) &&
    /gapMin: num\(rst\.gapMin, 1, 360, 30\)/.test(care) && /pct: num\(rst\.pct, 0, 100, 12\)/.test(care) &&
    /gapMin: num\(rbr\.gapMin, 1, 360, 30\)/.test(care) && /pct: num\(rbr\.pct, 0, 100, 12\)/.test(care) &&
    /isOldDef\(cr\.move, 10, 25, 25, 16\)/.test(care) && /isOldDef\(cr\.water, 8, 25, 25, 12\)/.test(care) &&
    /cr\.meal\.gapMin === 4 && cr\.meal\.pct === 2/.test(care) &&
    /breakfastFrom: timeNorm/.test(care) && /lunchTo: timeNorm/.test(care) && /gapMin: num\(rml\.gapMin, 1, 60, 5\)/.test(care) &&
    /pct: num\(rml\.pct, 0, 100, 1\)/.test(care) && /remindInWin/.test(care) &&
    /roll\(\) \* 100 >= effPct/.test(care) && /roll\(\) \* 100 < mc\.pct/.test(care) &&
    /night: \{/.test(care) && /from: timeNorm\(rmn\.from, '23:00'\)/.test(care) &&
    /deepFrom: timeNorm\(rmn\.deepFrom, '01:00'\)/.test(care) && /to: timeNorm\(rmn\.to, '06:00'\)/.test(care) &&
    /pct: num\(rmn\.pct, 0, 100, 15\)/.test(care) && /coolMin: num\(rmn\.coolMin, 0, 240, 45\)/.test(care) &&
    /dailyMax: num\(rmn\.dailyMax, 0, 99, 2\)/.test(care) && /awakeMin: num\(rmn\.awakeMin, 0, 120, 20\)/.test(care) &&
    /function remindPhase/.test(care) && /function remindActive/.test(care) && /function remindCanFire/.test(care) &&
    /function remindCopy/.test(care) && !/REMIND_FALLBACK/.test(care) && /toyPickNight/.test(care) && /careRemindMuteTonight/.test(care) &&
    /careRemindMuteUntil/.test(care) && /careRemindMuted/.test(care) && /careRemindMute\b/.test(care) &&
    /remindNightKey/.test(care) && /remindNightEnd/.test(care) && /L\.nightUntil > now\) return false/.test(care) && /st\.muteUntil > now\) return false/.test(care));

  ok('core/seed: 六册夜里轻提醒组 + toyNightPool/toyPickNight', /toy-mv-night/.test(seed) && /toy-wt-night/.test(seed) &&
    /toy-ey-night/.test(seed) && /toy-st-night/.test(seed) && /toy-br-night/.test(seed) &&
    /night: true/.test(seed) && /function toyNightGroup/.test(core) && /XZ\.toyNightPool = function/.test(core) &&
    /XZ\.toyPickNight = function/.test(core));
  ok('watch.js: 提醒页签 + 六张提醒卡 + 随机概率/冷却上限/饭点时段/去改文案 + 夜间三态设置', /data-wtab="remind"/.test(watch) && /function remindHTML/.test(watch) &&
    /data-wtab-body="remind"/.test(watch) && /data-remind-test="/.test(watch) && /data-remind-lib="/.test(watch) &&
    /gapCard\('eyes', '护眼'/.test(watch) && /gapCard\('stretch', '伸展肩颈'/.test(watch) && /gapCard\('breath', '深呼吸'/.test(watch) &&
    /wvRemEyesGap/.test(watch) && /wvRemStretchPct/.test(watch) && /wvRemBreathDaily/.test(watch) &&
    /wvRemMeal' \+ id/.test(watch) && /slotRow\('breakfast', 'B', '早饭'/.test(watch) &&
    /'Pct"/.test(watch) && /'Cool"/.test(watch) && /'Daily"/.test(watch) && /wvRemMealPct/.test(watch) && /wvRemMealGap/.test(watch) &&
    /wvRemMeal' \+ id \+ 'From"/.test(watch) && /remNumField/.test(watch) &&
    /XZ\.openToyLib\(kind\)/.test(watch) && /XZ\.careRemindTest/.test(watch) &&
    /wvRemNightFrom/.test(watch) && /wvRemNightTo/.test(watch) && /wvRemDeepFrom/.test(watch) &&
    /wvRemNightPct/.test(watch) && /wvRemNightCool/.test(watch) && /wvRemNightDaily/.test(watch) &&
    /wvRemAwakeMin/.test(watch) && /wvRemMuteBtn/.test(watch) && /remNightNum/.test(watch) && /remMutePaint/.test(watch));
  ok('app.js: 小玩意字卡库加入提醒六册文案提示与占位', /move: '起来活动', water: '喝水', meal: '吃饭',/.test(app) &&
    /eyes: '护眼', stretch: '伸展肩颈', breath: '深呼吸'/.test(app) &&
    /move: '比如：坐太久了/.test(app) && /eyes: '比如：盯屏幕太久了/.test(app) &&
    /还有监视里联系人提醒你起来活动、喝水、护眼、伸展肩颈、深呼吸、吃饭的六册/.test(app));
  ok('CSS v478 + v481 + v482 + v489 提醒弹层/按钮/饭点时段折行/不限勾选/夜间与今晚不提醒', /v478 · 监视新增健康提醒/.test(css) && /\.care-remind\{/.test(css) &&
    /\.care-remind-card\{/.test(css) && /\.wv-rem-acts\{/.test(css) && /\.wv-rem-time\{/.test(css) &&
    /v481 · 健康提醒：饭点时段双时间输入在窄屏可折行/.test(css) && /\.wv-rem-mealrow\{/.test(css) &&
    /v482 · 健康提醒：冷却\/每日上限可一键勾「不限」/.test(css) && /\.wv-rem-unlim\{/.test(css) &&
    /\.num \.input:disabled\{/.test(css) &&
    /v489 · 健康提醒夜间三态/.test(css) && /\.care-remind-mute\{/.test(css) && /\.wv-rem-night\{/.test(css));
  ok('吃饭菜单（2026-12-24）：care 清洗/随机问句/原生预排 + watch 多行输入框 + CSS v518 + 英译', /menu: menuOut/.test(care) &&
    /要不要吃/.test(care) && /function remindMealAsk/.test(care) && /remindHasSource/.test(care) &&
    /XZ\.careMealMenu = mealMenu/.test(care) && /wvRemMealMenu/.test(watch) && /一行一个/.test(watch) &&
    /v518 · 健康提醒「吃饭」菜单输入框/.test(css) && /\.wv-rem-mealmenu\{/.test(css) &&
    /'菜单': 'Menu'/.test(lang) && /Want to eat/.test(lang));
  ok('菜单转盘（2026-12-24）：care 随机抽/请 TA 抽接口 + watch 转盘面板与入口 + CSS v519 + 英译', /XZ\.careMealWheelSpin = mealWheelSpin/.test(care) &&
    /XZ\.careMealWheelAsk = function/.test(care) && /帮你转了一下菜单转盘/.test(care) &&
    /function openMealWheel/.test(watch) && /XZ\.openMealWheel = openMealWheel/.test(watch) &&
    /wvRemMealWheel/.test(watch) && /mealWheelSelf/.test(watch) && /mealWheelAsk/.test(watch) && /mealWheelRot/.test(watch) &&
    /v519 · 吃饭菜单转盘/.test(css) && /\.mealw-wr\{/.test(css) && /\.mealw-rot\{/.test(css) &&
    /'菜单转盘': 'Menu wheel'/.test(lang) && /'查看菜单转盘': 'Open menu wheel'/.test(lang) &&
    /'随机抽': 'Spin randomly'/.test(lang) && /Ask TA to spin/.test(lang));
  ok('英译：健康提醒相关词条（含六类与夜间与今晚不提醒）', /'健康提醒': 'Health reminders'/.test(lang) && /'起来活动': 'Get moving'/.test(lang) &&
    /'喝水': 'Drink water'/.test(lang) && /'吃饭': 'Eat a meal'/.test(lang) &&
    /'护眼': 'Eye care'/.test(lang) && /'伸展肩颈': 'Neck & shoulder stretch'/.test(lang) && /'深呼吸': 'Deep breaths'/.test(lang) &&
    /'关掉＝活动、喝水、护眼、伸展、深呼吸、吃饭都不提醒'/.test(lang) &&
    /'今晚不提醒了': 'No reminders tonight'/.test(lang) && /'夜间时段': 'Night window'/.test(lang) &&
    /'多久没碰手机算睡了'/.test(lang) && /'夜里轻提醒': 'Gentle night lines'/.test(lang));
  const nativeJs = read('js/native.js');
  const mainJava = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');
  const recvJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzQuickActionReceiver.java');
  const mani = read('android-app/android/app/src/main/AndroidManifest.xml');
  ok('原生预排：JS 计划生成 + native 桥 + Java 闹钟/通知 + 清单动作', /careRemindNativePlan/.test(care) && /careRemindNativeSync/.test(care) &&
    /scheduleReminds/.test(nativeJs) && /remindNative/.test(nativeJs) &&
    /scheduleReminds\(final String payload\)/.test(mainJava) &&
    /ACTION_REMIND/.test(recvJava) && /static void scheduleReminds/.test(recvJava) && /fireRemind/.test(recvJava) &&
    /XzBridge\.hasWeb\(\)/.test(recvJava) && /XzBridge\.wake\(ctx, "remind"/.test(recvJava) &&
    /XzNotifier\.showWake/.test(recvJava) &&
    /com\.xuzika\.app\.REMIND/.test(mani) && /remindNative/.test(watch) &&
    /wvRemPerm/.test(watch) && /wvRemExact/.test(watch) &&
    /kind === 'remind'/.test(app) && /if \(XZ\.careTick\) XZ\.careTick\(\)/.test(app) &&
    /careRemindNativeSync\(true\)/.test(care) &&
    /isNightHour/.test(recvJava) && /isScreenActive/.test(recvJava) && /isKeyguardLocked/.test(recvJava) &&
    /isInteractive/.test(recvJava) && /nightHit/.test(recvJava) && /optInt\("night", 0\)/.test(recvJava));

  /* ---------- 起服务与浏览器 ---------- */
  const web = await serve();
  const BASE = 'http://127.0.0.1:' + web.port + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'],
    { stdio: 'ignore', env: Object.assign({}, process.env, { http_proxy: '', https_proxy: '', HTTP_PROXY: '', HTTPS_PROXY: '' }) });
  let ws;
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && t.url.indexOf('about:blank') >= 0) || (list || [])[0];
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    const errors = [];
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') { var d=m.params&&m.params.exceptionDetails; errors.push(String((d&&((d.exception&&(d.exception.description||d.exception.value))||d.text))||'exception')); }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 5000);
      while (Date.now() < end) {
        if (await ev(expr).catch(() => false)) return true;
        await sleep(160);
      }
      return false;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 90; i++) {
      if (await ev("typeof XZ==='object'&&typeof XZ.contactId==='function'&&!!document.querySelector('.view.cx')").catch(() => false)) break;
      await sleep(150);
    }
    await sleep(700);
    await ev(`(function(){ try{XZ.closeSheet();}catch(e){} var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h); var b=document.querySelector('#boot');if(b&&b.parentNode)b.parentNode.removeChild(b); var c=document.querySelector('.confirm');if(c&&c.parentNode)c.parentNode.removeChild(c); return 1; })()`);

    console.log('\n[1] 出厂配置与系统预设字卡');
    const d0 = await ev(`(function(){
      var c=XZ.careCfg().remind; var cid=XZ.contactId();
      return { c:c, watchers:(XZ.watchPeople()||[]).length, cid:cid, name:(XZ.contact(cid)||{}).name||'',
        pools:{move:XZ.toyPool('move',cid).length, water:XZ.toyPool('water',cid).length, meal:XZ.toyPool('meal',cid).length,
          eyes:XZ.toyPool('eyes',cid).length, stretch:XZ.toyPool('stretch',cid).length, breath:XZ.toyPool('breath',cid).length},
        names:XZ.TOY_NAMES,
        nightPools:{move:XZ.toyNightPool('move',cid).length, water:XZ.toyNightPool('water',cid).length,
          eyes:XZ.toyNightPool('eyes',cid).length, stretch:XZ.toyNightPool('stretch',cid).length, breath:XZ.toyNightPool('breath',cid).length},
        presets:{move:XZ.toyPresetGroups('move').map(function(g){return g.name;}), water:XZ.toyPresetGroups('water').map(function(g){return g.name;}), meal:XZ.toyPresetGroups('meal').length,
          eyes:XZ.toyPresetGroups('eyes').map(function(g){return g.name;}), stretch:XZ.toyPresetGroups('stretch').map(function(g){return g.name;}),
          breath:XZ.toyPresetGroups('breath').map(function(g){return g.name;})} };
    })()`);
    ok('提醒默认值（概率调稀）：活动30/15%/60/6 · 喝水30/12%/60/5 · 护眼30/12%/60/5 · 伸展30/12%/60/5 · 深呼吸30/12%/60/5 · 饭点06:30~09:30·11:00~13:30·17:00~19:30 每5分1%',
      d0.c.on === true && d0.c.ver === 4 &&
      d0.c.move.on === true && d0.c.move.gapMin === 30 && d0.c.move.pct === 15 && d0.c.move.coolMin === 60 && d0.c.move.dailyMax === 6 &&
      d0.c.water.on === true && d0.c.water.gapMin === 30 && d0.c.water.pct === 12 && d0.c.water.coolMin === 60 && d0.c.water.dailyMax === 5 &&
      d0.c.eyes.on === true && d0.c.eyes.gapMin === 30 && d0.c.eyes.pct === 12 && d0.c.eyes.coolMin === 60 && d0.c.eyes.dailyMax === 5 &&
      d0.c.stretch.on === true && d0.c.stretch.gapMin === 30 && d0.c.stretch.pct === 12 && d0.c.stretch.coolMin === 60 && d0.c.stretch.dailyMax === 5 &&
      d0.c.breath.on === true && d0.c.breath.gapMin === 30 && d0.c.breath.pct === 12 && d0.c.breath.coolMin === 60 && d0.c.breath.dailyMax === 5 &&
      d0.c.meal.on === true && d0.c.meal.breakfastFrom === '06:30' && d0.c.meal.breakfastTo === '09:30' &&
      d0.c.meal.lunchFrom === '11:00' && d0.c.meal.lunchTo === '13:30' &&
      d0.c.meal.dinnerFrom === '17:00' && d0.c.meal.dinnerTo === '19:30' &&
      d0.c.meal.breakfastOn && d0.c.meal.lunchOn && d0.c.meal.dinnerOn &&
      d0.c.meal.gapMin === 5 && d0.c.meal.pct === 1 &&
      d0.c.night.from === '23:00' && d0.c.night.deepFrom === '01:00' && d0.c.night.to === '06:00' &&
      d0.c.night.pct === 15 && d0.c.night.coolMin === 45 && d0.c.night.dailyMax === 2 && d0.c.night.awakeMin === 20,
      JSON.stringify(d0.c));
    ok('默认有一位监视者', d0.watchers >= 1 && d0.cid === 'c0', JSON.stringify({ watchers: d0.watchers, cid: d0.cid }));
    ok('六册系统预设都可抽（各 ≥16 句；活动/喝水/护眼/伸展/深呼吸各 3 组含夜里轻提醒，吃饭 2 组）',
      ['move','water','meal','eyes','stretch','breath'].every(k => d0.pools[k] >= (k === 'meal' ? 16 : 24)) &&
      ['move','water','eyes','stretch','breath'].every(k => d0.presets[k] && d0.presets[k].length === 3 && d0.presets[k].indexOf('夜里轻提醒') >= 0) &&
      d0.presets.water.length === 3 && d0.presets.water.indexOf('夜里轻提醒') >= 0 &&
      d0.presets.meal === 2, JSON.stringify(d0.pools));
    ok('夜间文案组单独可抽（六册各 8 句）', ['move','water','eyes','stretch','breath'].every(k => d0.nightPools[k] === 8), JSON.stringify(d0.nightPools));
    ok('TOY_NAMES 六册名字', d0.names.move === '起来活动' && d0.names.water === '喝水' && d0.names.meal === '吃饭' &&
      d0.names.eyes === '护眼' && d0.names.stretch === '伸展肩颈' && d0.names.breath === '深呼吸');

    console.log('\n[1b] 旧档出厂值一次性迁到更稀的新出厂（自己改过的不碰）');
    const mig = await ev(`(function(){
      var snap=JSON.stringify((XZ.data.settings&&XZ.data.settings.care)||XZ.careCfg());
      try {
        var base=JSON.parse(snap);
        base.remind={ ver:3, on:true,
          move:{on:true,gapMin:10,pct:25,coolMin:25,dailyMax:16},
          water:{on:false,gapMin:8,pct:25,coolMin:25,dailyMax:12},
          meal:{on:true,breakfastOn:true,lunchOn:true,dinnerOn:true,breakfastFrom:'06:30',breakfastTo:'09:30',lunchFrom:'11:00',lunchTo:'13:30',dinnerFrom:'17:00',dinnerTo:'19:30',gapMin:4,pct:2} };
        XZ.data.settings.care=base;
        XZ.careBoot();
        var m=JSON.parse(JSON.stringify(XZ.careCfg().remind));
        var base2=JSON.parse(snap);
        base2.remind={ ver:3, on:true,
          move:{on:true,gapMin:15,pct:30,coolMin:20,dailyMax:9},
          water:{on:true,gapMin:8,pct:25,coolMin:25,dailyMax:12},
          meal:{on:true,gapMin:6,pct:3} };
        XZ.data.settings.care=base2;
        XZ.careBoot();
        var m2=JSON.parse(JSON.stringify(XZ.careCfg().remind));
        return { ver:m.ver, move:m.move, water:m.water, meal:{gapMin:m.meal.gapMin,pct:m.meal.pct},
          eyes:m.eyes, stretch:m.stretch, breath:m.breath,
          ver2:m2.ver, move2:m2.move, water2:m2.water, meal2:{gapMin:m2.meal.gapMin,pct:m2.meal.pct} };
      } finally {
        XZ.data.settings.care=JSON.parse(snap);
        if(XZ.save) XZ.save();
      }
    })()`);
    ok('旧档默认值迁到新稀出厂（活动/喝水/饭点，保留开关与新增三类默认）；自己改过的整类不碰',
      mig.ver === 4 && mig.move.gapMin === 30 && mig.move.pct === 15 && mig.move.coolMin === 60 && mig.move.dailyMax === 6 &&
      mig.water.on === false && mig.water.gapMin === 30 && mig.water.pct === 12 && mig.water.coolMin === 60 && mig.water.dailyMax === 5 &&
      mig.meal.gapMin === 5 && mig.meal.pct === 1 &&
      mig.eyes.gapMin === 30 && mig.stretch.gapMin === 30 && mig.breath.gapMin === 30 &&
      mig.ver2 === 4 && mig.move2.gapMin === 15 && mig.move2.pct === 30 && mig.move2.coolMin === 20 && mig.move2.dailyMax === 9 &&
      mig.water2.gapMin === 30 && mig.water2.pct === 12 && mig.meal2.gapMin === 6 && mig.meal2.pct === 3,
      JSON.stringify(mig));

    console.log('\n[2] 监视 → 提醒页签');
    await ev(`XZ.go('watch')`);
    await until(`!!document.querySelector('.wv-tabs')`, 6000);
    await sleep(300);
    await ev(`(function(){var i=document.querySelector('#wvIntro');if(i&&i.parentNode)i.parentNode.removeChild(i); return 1;})()`);
    const tabs0 = await ev(`(function(){var bs=[].map.call(document.querySelectorAll('.wv-tab'),function(b){return b.textContent;});return {n:bs.length, list:bs.join('|')};})()`);
    ok('监视页七枚页签且含「提醒」', tabs0.n === 7 && tabs0.list.indexOf('提醒') >= 0, JSON.stringify(tabs0));
    await ev(`(function(){var b=document.querySelector('[data-wtab="remind"]'); b.click(); return 1;})()`);
    await until(`!document.querySelector('[data-wtab-body="remind"]').hidden`, 3000);
    const ui = await ev(`(function(){
      var sec=document.querySelector('[data-wtab-body="remind"]');
      var cards=[].map.call(sec.querySelectorAll('[data-rem-card]'),function(c){return c.getAttribute('data-rem-card');});
      function v(id){var e=document.querySelector(id);return e?e.value:null;}
      function chk(id){var e=document.querySelector(id);return e?e.checked:null;}
      return { cards:cards, master:chk('#wvRemOn'),
        moveOn:chk('#wvRemMoveOn'), moveGap:v('#wvRemMoveGap'), movePct:v('#wvRemMovePct'), moveCool:v('#wvRemMoveCool'), moveDaily:v('#wvRemMoveDaily'),
        moveCoolOff:chk('#wvRemMoveCoolOff'), moveDailyOff:chk('#wvRemMoveDailyOff'),
        waterOn:chk('#wvRemWaterOn'), waterGap:v('#wvRemWaterGap'), waterPct:v('#wvRemWaterPct'), waterCool:v('#wvRemWaterCool'), waterDaily:v('#wvRemWaterDaily'),
        waterCoolOff:chk('#wvRemWaterCoolOff'), waterDailyOff:chk('#wvRemWaterDailyOff'),
        eyesOn:chk('#wvRemEyesOn'), eyesGap:v('#wvRemEyesGap'), eyesPct:v('#wvRemEyesPct'), eyesCool:v('#wvRemEyesCool'), eyesDaily:v('#wvRemEyesDaily'),
        eyesCoolOff:chk('#wvRemEyesCoolOff'), eyesDailyOff:chk('#wvRemEyesDailyOff'),
        stretchOn:chk('#wvRemStretchOn'), stretchGap:v('#wvRemStretchGap'), stretchPct:v('#wvRemStretchPct'), stretchCool:v('#wvRemStretchCool'), stretchDaily:v('#wvRemStretchDaily'),
        breathOn:chk('#wvRemBreathOn'), breathGap:v('#wvRemBreathGap'), breathPct:v('#wvRemBreathPct'), breathCool:v('#wvRemBreathCool'), breathDaily:v('#wvRemBreathDaily'),
        mealOn:chk('#wvRemMealOn'), mealGap:v('#wvRemMealGap'), mealPct:v('#wvRemMealPct'),
        bF:v('#wvRemMealBFrom'), bT:v('#wvRemMealBTo'), lF:v('#wvRemMealLFrom'), lT:v('#wvRemMealLTo'), dF:v('#wvRemMealDFrom'), dT:v('#wvRemMealDTo'),
        bOn:chk('#wvRemMealBOn'), lOn:chk('#wvRemMealLOn'), dOn:chk('#wvRemMealDOn'),
        st:{move:(document.querySelector('#wvRemSt_move')||{}).textContent||'',water:(document.querySelector('#wvRemSt_water')||{}).textContent||'',meal:(document.querySelector('#wvRemSt_meal')||{}).textContent||'',
          eyes:(document.querySelector('#wvRemSt_eyes')||{}).textContent||'',stretch:(document.querySelector('#wvRemSt_stretch')||{}).textContent||'',breath:(document.querySelector('#wvRemSt_breath')||{}).textContent||''},
        nightFrom:v('#wvRemNightFrom'), nightTo:v('#wvRemNightTo'), deepFrom:v('#wvRemDeepFrom'),
        nightPct:v('#wvRemNightPct'), nightCool:v('#wvRemNightCool'), nightDaily:v('#wvRemNightDaily'), awakeMin:v('#wvRemAwakeMin'),
        muteBtn:(document.querySelector('#wvRemMuteBtn')||{}).textContent||'', muteTip:(document.querySelector('#wvRemMuteTip')||{}).textContent||'',
        tests:sec.querySelectorAll('[data-remind-test]').length, libs:sec.querySelectorAll('[data-remind-lib]').length };
    })()`);
    ok('提醒页六张卡（活动/喝水/护眼/伸展/深呼吸/吃饭）＋总开关', ui.cards.join(',') === 'move,water,eyes,stretch,breath,meal' && ui.master === true, JSON.stringify(ui.cards));
    ok('默认值回显（活动30/15%/60/6 · 喝水30/12%/60/5 · 护眼30/12%/60/5 · 伸展30/12%/60/5 · 深呼吸30/12%/60/5 · 三顿06:30~09:30·11:00~13:30·17:00~19:30 · 每5分1%）',
      ui.moveOn === true && ui.waterOn === true && ui.mealOn === true && ui.eyesOn === true && ui.stretchOn === true && ui.breathOn === true &&
      ui.moveGap === '30' && ui.movePct === '15' && ui.moveCool === '60' && ui.moveDaily === '6' &&
      ui.waterGap === '30' && ui.waterPct === '12' && ui.waterCool === '60' && ui.waterDaily === '5' &&
      ui.eyesGap === '30' && ui.eyesPct === '12' && ui.eyesCool === '60' && ui.eyesDaily === '5' &&
      ui.stretchGap === '30' && ui.stretchPct === '12' && ui.stretchCool === '60' && ui.stretchDaily === '5' &&
      ui.breathGap === '30' && ui.breathPct === '12' && ui.breathCool === '60' && ui.breathDaily === '5' &&
      ui.mealGap === '5' && ui.mealPct === '1' &&
      ui.bF === '06:30' && ui.bT === '09:30' && ui.lF === '11:00' && ui.lT === '13:30' && ui.dF === '17:00' && ui.dT === '19:30' &&
      ui.bOn === true && ui.lOn === true && ui.dOn === true, JSON.stringify(ui));
    ok('默认限制都没勾「不限」（冷却/每日上限照常生效）',
      ui.moveCoolOff === false && ui.moveDailyOff === false && ui.waterCoolOff === false && ui.waterDailyOff === false &&
      ui.eyesCoolOff === false && ui.eyesDailyOff === false, JSON.stringify(ui));
    ok('夜间规则默认回显：23:00~06:00 · 深夜静默 01:00 · 15% · 隔 45 分 · 夜里最多 2 次 · 20 分没碰算睡了；今晚不提醒按钮在',
      ui.nightFrom === '23:00' && ui.nightTo === '06:00' && ui.deepFrom === '01:00' &&
      ui.nightPct === '15' && ui.nightCool === '45' && ui.nightDaily === '2' && ui.awakeMin === '20' &&
      ui.muteBtn === '今晚不提醒' && /今晚静音/.test(ui.muteTip), JSON.stringify({ nightFrom: ui.nightFrom, nightPct: ui.nightPct, muteBtn: ui.muteBtn }));
    ok('六张卡各有「现在提醒一次」与「去改文案」', ui.tests === 6 && ui.libs === 6);
    ok('状态行有内容', /下次检查|关着|提醒/.test(ui.st.move) && /下次检查|关着|提醒/.test(ui.st.water) &&
      /下次检查|关着|提醒/.test(ui.st.eyes) && /下次检查|关着|提醒/.test(ui.st.stretch) && /下次检查|关着|提醒/.test(ui.st.breath) &&
      /时段|下一顿|关着|过了/.test(ui.st.meal), JSON.stringify(ui.st));

    const edit = await ev(`(function(){
      function fire(id,val){var e=document.querySelector(id); if(val===undefined){ if(e.tagName==='INPUT'&&e.type==='checkbox'){e.checked=!e.checked;} } else e.value=val; e.dispatchEvent(new Event('change',{bubbles:true})); }
      fire('#wvRemWaterOn'); var off=XZ.careCfg().remind.water.on, stOff=document.querySelector('#wvRemSt_water').textContent;
      fire('#wvRemWaterOn'); var on=XZ.careCfg().remind.water.on;
      fire('#wvRemMoveGap','30'); var gap=XZ.careCfg().remind.move.gapMin;
      fire('#wvRemMoveGap','999'); var clamp=XZ.careCfg().remind.move.gapMin, shown=document.querySelector('#wvRemMoveGap').value;
      fire('#wvRemMoveGap','30');
      fire('#wvRemMovePct','35'); var pct=XZ.careCfg().remind.move.pct;
      fire('#wvRemMovePct','150'); var pctClamp=XZ.careCfg().remind.move.pct, pctShown=document.querySelector('#wvRemMovePct').value;
      fire('#wvRemMovePct','15');
      fire('#wvRemMoveCool','75'); var cool=XZ.careCfg().remind.move.coolMin;
      fire('#wvRemMoveCool','999'); var coolClamp=XZ.careCfg().remind.move.coolMin; fire('#wvRemMoveCool','60');
      fire('#wvRemMoveDaily','3'); var daily=XZ.careCfg().remind.move.dailyMax;
      fire('#wvRemMoveDaily','999'); var dailyClamp=XZ.careCfg().remind.move.dailyMax; fire('#wvRemMoveDaily','6');
      fire('#wvRemEyesGap','15'); var eyesGap=XZ.careCfg().remind.eyes.gapMin;
      fire('#wvRemEyesPct','40'); var eyesPct=XZ.careCfg().remind.eyes.pct;
      fire('#wvRemStretchCool','999'); var stretchCoolClamp=XZ.careCfg().remind.stretch.coolMin; fire('#wvRemStretchCool','60');
      fire('#wvRemBreathPct','150'); var breathPctClamp=XZ.careCfg().remind.breath.pct; fire('#wvRemBreathPct','12');
      fire('#wvRemEyesGap','30'); fire('#wvRemEyesPct','12');
      fire('#wvRemMealGap','10'); var mealGap=XZ.careCfg().remind.meal.gapMin;
      fire('#wvRemMealGap','99'); var mealGapClamp=XZ.careCfg().remind.meal.gapMin; fire('#wvRemMealGap','5');
      fire('#wvRemMealPct','55'); var mealPct=XZ.careCfg().remind.meal.pct; fire('#wvRemMealPct','1');
      fire('#wvRemMealLFrom','12:30'); var lunchFrom=XZ.careCfg().remind.meal.lunchFrom; fire('#wvRemMealLFrom','11:00');
      fire('#wvRemMealLTo','14:30'); var lunchTo=XZ.careCfg().remind.meal.lunchTo; fire('#wvRemMealLTo','13:30');
      fire('#wvRemMealLOn'); var loff=XZ.careCfg().remind.meal.lunchOn; fire('#wvRemMealLOn');
      return {off:off,on:on,stOff:stOff,gap:gap,clamp:clamp,shown:shown,pct:pct,pctClamp:pctClamp,pctShown:pctShown,
        cool:cool,coolClamp:coolClamp,daily:daily,dailyClamp:dailyClamp,eyesGap:eyesGap,eyesPct:eyesPct,
        stretchCoolClamp:stretchCoolClamp,breathPctClamp:breathPctClamp,
        mealGap:mealGap,mealGapClamp:mealGapClamp,
        mealPct:mealPct,lunchFrom:lunchFrom,lunchTo:lunchTo,loff:loff};
    })()`);
    ok('开关与数值真落账（含护眼/伸展/深呼吸）：喝水关/开、活动 30/夹360、概率35/夹100、冷却60/夹240、上限3/夹99、护眼15/40、伸展冷却夹240、深呼吸概率夹100、吃饭检查10/夹60、概率55、午饭 12:30~14:30、关开',
      edit.off === false && edit.on === true && /关着/.test(edit.stOff) && edit.gap === 30 &&
      edit.clamp === 360 && edit.shown === '360' && edit.pct === 35 && edit.pctClamp === 100 && edit.pctShown === '100' &&
      edit.cool === 75 && edit.coolClamp === 240 && edit.daily === 3 && edit.dailyClamp === 99 &&
      edit.eyesGap === 15 && edit.eyesPct === 40 && edit.stretchCoolClamp === 240 && edit.breathPctClamp === 100 &&
      edit.mealGap === 10 && edit.mealGapClamp === 60 && edit.mealPct === 55 &&
      edit.lunchFrom === '12:30' && edit.lunchTo === '14:30' && edit.loff === false, JSON.stringify(edit));

    const unl = await ev(`(function(){
      function clickChk(id){var e=document.querySelector(id); e.click(); return e;}
      function inp(id){var e=document.querySelector(id); return {v:e.value,d:e.disabled};}
      var a=clickChk('#wvRemMoveDailyOff');
      var m1=XZ.careCfg().remind.move.dailyMax, i1=inp('#wvRemMoveDaily'), c1=a.checked;
      clickChk('#wvRemMoveDailyOff');
      var m2=XZ.careCfg().remind.move.dailyMax, i2=inp('#wvRemMoveDaily'), c2=document.querySelector('#wvRemMoveDailyOff').checked;
      clickChk('#wvRemWaterCoolOff');
      var w1=XZ.careCfg().remind.water.coolMin, i3=inp('#wvRemWaterCool'), c3=document.querySelector('#wvRemWaterCoolOff').checked;
      clickChk('#wvRemWaterCoolOff');
      var w2=XZ.careCfg().remind.water.coolMin, i4=inp('#wvRemWaterCool'), c4=document.querySelector('#wvRemWaterCoolOff').checked;
      return {m1:m1,i1:i1,c1:c1,m2:m2,i2:i2,c2:c2,w1:w1,i3:i3,c3:c3,w2:w2,i4:i4,c4:c4};
    })()`);
    ok('勾「不限」＝把上限/冷却设为 0 并停用数字框；取消勾选恢复该类默认（6 / 60）',
      unl.m1 === 0 && unl.i1.d === true && unl.i1.v === '0' && unl.c1 === true &&
      unl.m2 === 6 && unl.i2.d === false && unl.c2 === false &&
      unl.w1 === 0 && unl.i3.d === true && unl.i3.v === '0' && unl.c3 === true &&
      unl.w2 === 60 && unl.i4.d === false && unl.c4 === false, JSON.stringify(unl));

    const nightEdit = await ev(`(function(){
      function fire(id,val){var e=document.querySelector(id); e.value=val; e.dispatchEvent(new Event('change',{bubbles:true})); return e;}
      function v(id){var e=document.querySelector(id);return e?e.value:'';}
      fire('#wvRemNightFrom','22:30'); var from=XZ.careCfg().remind.night.from;
      fire('#wvRemNightTo','06:30'); var to=XZ.careCfg().remind.night.to;
      fire('#wvRemDeepFrom','00:30'); var deep=XZ.careCfg().remind.night.deepFrom;
      fire('#wvRemNightPct','250'); var pctClamp=XZ.careCfg().remind.night.pct, pctShown=v('#wvRemNightPct');
      fire('#wvRemNightPct','30'); var pct=XZ.careCfg().remind.night.pct;
      fire('#wvRemNightCool','999'); var coolClamp=XZ.careCfg().remind.night.coolMin, coolShown=v('#wvRemNightCool');
      fire('#wvRemNightDaily','3'); var daily=XZ.careCfg().remind.night.dailyMax;
      fire('#wvRemAwakeMin','45'); var awake=XZ.careCfg().remind.night.awakeMin;
      // 恢复默认
      fire('#wvRemNightFrom','23:00'); fire('#wvRemNightTo','06:00'); fire('#wvRemDeepFrom','01:00');
      fire('#wvRemNightPct','15'); fire('#wvRemNightCool','45'); fire('#wvRemNightDaily','2'); fire('#wvRemAwakeMin','20');
      var d=XZ.careCfg().remind.night;
      return {from:from,to:to,deep:deep,pctClamp:pctClamp,pctShown:pctShown,pct:pct,coolClamp:coolClamp,coolShown:coolShown,
        daily:daily,awake:awake, defOk:d.from==='23:00'&&d.to==='06:00'&&d.deepFrom==='01:00'&&d.pct===15&&d.coolMin===45&&d.dailyMax===2&&d.awakeMin===20};
    })()`);
    ok('夜间设置落账与夹值：22:30~06:30 / 深静默 00:30 / 概率 250→100→30 / 冷却 999→240 / 夜里 3 次 / 45 分算睡了，恢复默认',
      nightEdit.from === '22:30' && nightEdit.to === '06:30' && nightEdit.deep === '00:30' &&
      nightEdit.pctClamp === 100 && nightEdit.pctShown === '100' && nightEdit.pct === 30 &&
      nightEdit.coolClamp === 240 && nightEdit.coolShown === '240' && nightEdit.daily === 3 && nightEdit.awake === 45 &&
      nightEdit.defOk === true, JSON.stringify(nightEdit));

    const muteUi = await ev(`(function(){
      var b=document.querySelector('#wvRemMuteBtn'); b.click();
      var on={muted:XZ.careRemindMuted(), tip:(document.querySelector('#wvRemMuteTip')||{}).textContent||'',
        btn:(document.querySelector('#wvRemMuteBtn')||{}).textContent||'', st:XZ.careRemindStatus('move'), until:XZ.careRemindMuteUntil()};
      document.querySelector('#wvRemMuteBtn').click();
      var off={muted:XZ.careRemindMuted(), tip:(document.querySelector('#wvRemMuteTip')||{}).textContent||'',
        btn:(document.querySelector('#wvRemMuteBtn')||{}).textContent||'', st:XZ.careRemindStatus('move')};
      return {on:on, off:off, now:Date.now()};
    })()`);
    ok('提醒页「今晚不提醒」：点一下今晚已静音（状态写今晚已静音、按钮变恢复提醒），再点恢复',
      muteUi.on.muted === true && muteUi.on.until > muteUi.now && /今晚已静音/.test(muteUi.on.tip) &&
      muteUi.on.btn === '恢复提醒' && muteUi.on.st === '今晚已静音' &&
      muteUi.off.muted === false && muteUi.off.btn === '今晚不提醒' && muteUi.off.st !== '今晚已静音', JSON.stringify(muteUi));

    console.log('\n[3] 现场提醒：弹层 + 聊天系统消息');
    const clickTest = async (kind) => {
      await ev(`(function(){var b=document.querySelector('[data-remind-test="${kind}"]'); b.click(); return 1;})()`);
      return await until(`!!document.querySelector('.care-remind')`, 3000);
    };
    const popMove = await clickTest('move');
    const rMove = await ev(`(function(){
      var el=document.querySelector('.care-remind'); var cid=XZ.contactId();
      var ms=XZ.chat(cid).msgs; var m=ms[ms.length-1];
      return {shown:!!el, title:(document.querySelector('#careRemindTt')||{}).textContent||'',
        who:(document.querySelector('.care-remind-who')||{}).textContent||'',
        tx:(document.querySelector('.care-remind-tx')||{}).textContent||'',
        btn:!!document.querySelector('#careRemindOk'), snz:!!document.querySelector('#careRemindSnooze'),
        msg:m&&m.text||'', careRemind:m&&m.careRemind, remind:m&&m.remind, remindSlot:m&&m.remindSlot, by:m&&m.by, pool:XZ.toyPool('move',cid)};
    })()`);
    ok('点「现在提醒一次」弹出活动提醒', popMove && rMove.shown && rMove.title === '该起来活动一下了' && rMove.btn === true && rMove.snz === true, JSON.stringify({title:rMove.title}));
    ok('提醒署名当前联系人并带字卡库文案', rMove.who.indexOf(d0.name + ' 提醒你') >= 0 && rMove.pool.indexOf(rMove.tx) >= 0, rMove.who + ' / ' + rMove.tx);
    ok('聊天里落一条系统消息（含提醒文案）', rMove.msg.indexOf(d0.name + ' 提醒你：' + rMove.tx) >= 0 &&
      rMove.careRemind === 1 && rMove.remind === 'move' && rMove.by === d0.cid, rMove.msg);
    await ev(`document.querySelector('#careRemindOk').click()`);
    await sleep(180);
    ok('点「知道了」收起弹层', await ev(`!document.querySelector('.care-remind')`));

    const popWater = await clickTest('water');
    const rWater = await ev(`(function(){
      var el=document.querySelector('.care-remind');
      var tx=(document.querySelector('.care-remind-tx')||{}).textContent||'';
      var before=XZ.careRemindState();
      var s=document.querySelector('#careRemindSnooze'); if(s) s.click();
      var after=XZ.careRemindState();
      var cid=XZ.contactId(); var ms=XZ.chat(cid).msgs; var m=ms[ms.length-1];
      return {shown:!!el, tx:tx, before:before, after:after, msg:m&&m.text||'', careRemind:m&&m.careRemind, remind:m&&m.remind, now:Date.now()};
    })()`);
    ok('点喝水提醒：文案来自喝水册、可过 10 分钟再说', popWater && rWater.shown && rWater.careRemind === 1 && rWater.remind === 'water' &&
      rWater.msg.indexOf('提醒你：') >= 0, rWater.tx);
    ok('点「过 10 分钟再说」：弹层收起且下一拍推后约 10 分钟',
      await ev(`!document.querySelector('.care-remind')`) &&
      rWater.after.waterNextAt - rWater.now >= 9 * 60000 && rWater.after.waterNextAt - rWater.now <= 11 * 60000,
      JSON.stringify({delta: rWater.after.waterNextAt - rWater.now}));

    const popMeal = await clickTest('meal');
    const rMeal = await ev(`(function(){
      var el=document.querySelector('.care-remind');
      var title=(document.querySelector('#careRemindTt')||{}).textContent||'';
      var tx=(document.querySelector('.care-remind-tx')||{}).textContent||'';
      var snz=!!document.querySelector('#careRemindSnooze');
      var cid=XZ.contactId(); var ms=XZ.chat(cid).msgs; var m=ms[ms.length-1];
      var pool=XZ.toyPool('meal',cid);
      if(document.querySelector('#careRemindOk')) document.querySelector('#careRemindOk').click();
      return {shown:!!el, title:title, tx:tx, snz:snz, msg:m&&m.text||'', careRemind:m&&m.careRemind, remind:m&&m.remind, remindSlot:m&&m.remindSlot, pool:pool};
    })()`);
    ok('点吃饭提醒：标题按饭点、文案来自吃饭册、不提供 10 分钟推迟',
      popMeal && rMeal.shown && /^该吃(早饭|午饭|晚饭)了$/.test(rMeal.title) && rMeal.pool.indexOf(rMeal.tx) >= 0 && rMeal.snz === false,
      JSON.stringify({ title: rMeal.title, tx: rMeal.tx }));
    ok('吃饭提醒也在聊天里留一条系统消息', rMeal.careRemind === 1 && rMeal.remind === 'meal' && !!rMeal.remindSlot && rMeal.msg.indexOf('提醒你：') >= 0, rMeal.msg);

    console.log('\n[3b] 吃饭菜单：一行一个，提醒时随机问「要不要吃X？」');
    const mealMenuEdit = await ev(`(function(){
      var ta=document.querySelector('#wvRemMealMenu');
      var has=!!ta;
      if(ta){ ta.value='番茄炒蛋\\n\\n 牛肉面 \\n番茄炒蛋\\n麻辣烫'; ta.dispatchEvent(new Event('change',{bubbles:true})); }
      var menu=XZ.careMealMenu ? XZ.careMealMenu().slice() : (XZ.careCfg().remind.meal.menu||[]).slice();
      var shown=ta?ta.value:'';
      return {has:has, menu:menu, shown:shown};
    })()`);
    ok('吃饭卡里有菜单多行输入框：一行一个落账（空行/重名/首尾空白自动清掉）', mealMenuEdit.has && mealMenuEdit.menu.length === 3 &&
      mealMenuEdit.menu[0] === '番茄炒蛋' && mealMenuEdit.menu[1] === '牛肉面' && mealMenuEdit.menu[2] === '麻辣烫' &&
      mealMenuEdit.shown === '番茄炒蛋\n牛肉面\n麻辣烫', JSON.stringify(mealMenuEdit));

    const mealAsk = await ev(`(function(){
      var menu=XZ.careCfg().remind.meal.menu.slice();
      var ok=XZ.careRemindTest('meal','lunch');
      var el=document.querySelector('.care-remind');
      var tx=el?(document.querySelector('.care-remind-tx')||{}).textContent||'':'';
      var title=el?(document.querySelector('#careRemindTt')||{}).textContent||'':'';
      var cid=XZ.contactId(); var ms=XZ.chat(cid).msgs; var m=ms[ms.length-1];
      if(document.querySelector('#careRemindOk')) document.querySelector('#careRemindOk').click();
      return {ok:ok, tx:tx, title:title, menu:menu, msg:m&&m.text||'', remind:m&&m.remind};
    })()`);
    ok('点吃饭提醒：直接问「要不要吃<菜单里随机一道>？」、落聊天系统消息、不出现 10 分钟推迟',
      mealAsk.ok === true && /^要不要吃.+？$/.test(mealAsk.tx) &&
      mealAsk.menu.some(function(d){ return mealAsk.tx === '要不要吃' + d + '？'; }) &&
      mealAsk.title === '该吃午饭了' && mealAsk.msg.indexOf(mealAsk.tx) >= 0 && mealAsk.remind === 'meal' &&
      await ev(`!document.querySelector('.care-remind')`), JSON.stringify(mealAsk));

    const mealMenuNoLib = await ev(`(function(){
      var cid=XZ.contactId();
      XZ.toyPresetKindSet('meal', false);
      var has=XZ.toyHas('meal', cid);
      var st=XZ.careRemindStatus('meal');
      var ok=XZ.careRemindTest('meal','dinner');
      var el=document.querySelector('.care-remind');
      var tx=el?(document.querySelector('.care-remind-tx')||{}).textContent||'':'';
      if(document.querySelector('#careRemindOk')) document.querySelector('#careRemindOk').click();
      XZ.toyPresetKindSet('meal', true);
      return {has:has, st:st, ok:ok, tx:tx};
    })()`);
    ok('吃饭册文案全关着时，菜单仍能提醒（不被字卡库空池挡住）', mealMenuNoLib.has === false &&
      mealMenuNoLib.ok === true && /^要不要吃.+？$/.test(mealMenuNoLib.tx) && !/文案全关着/.test(mealMenuNoLib.st),
      JSON.stringify(mealMenuNoLib));

    const mealPlan = await ev(`(function(){
      XZ.careSet({remind:{on:true, move:{on:false}, water:{on:false}, eyes:{on:false}, stretch:{on:false}, breath:{on:false},
        meal:{on:true, gapMin:1, pct:100}, night:{from:'00:00',deepFrom:'00:00',to:'00:00',pct:0,coolMin:0,dailyMax:0,awakeMin:0}}});
      var base=new Date(); base.setHours(0,0,0,0); base.setDate(base.getDate()+20);
      var now=base.getTime()+7*3600000;
      var oldRnd=Math.random; Math.random=function(){return 0;};
      var plan=XZ.careRemindNativePlan(now);
      Math.random=oldRnd;
      return {n:plan.length, bodies:plan.map(function(e){return e.body;}), menu:XZ.careMealMenu().slice()};
    })()`);
    ok('原生预排的吃饭通知正文也用菜单随机问句', mealPlan.n > 0 &&
      mealPlan.bodies.every(function(b){ return /提醒你：要不要吃.+？$/.test(b); }) &&
      mealPlan.bodies.every(function(b){
        var dish = b.replace(/^.*提醒你：要不要吃/, '').replace(/？$/, '');
        return mealPlan.menu.indexOf(dish) >= 0;
      }), JSON.stringify({ n: mealPlan.n, bodies: mealPlan.bodies.slice(0, 2) }));

    console.log('\n[3c] 菜单转盘：查看 / 自己随机抽 / 请 TA 抽参考意见');
    const wheelOpen = await ev(`(function(){
      var btn=document.querySelector('#wvRemMealWheel'); if(!btn) return {noBtn:true};
      btn.click();
      var sh=document.querySelector('.ov .mealw');
      var paths=sh?sh.querySelectorAll('.mealw-art path').length:0;
      var chips=sh?sh.querySelectorAll('.mealw-chip').length:0;
      var texts=sh?[].map.call(sh.querySelectorAll('.mealw-chip'), function(x){return x.textContent;}):[];
      return {hasBtn:true, open:!!sh, title:(document.querySelector('.ov .sheet-hd b')||{}).textContent||'',
        paths:paths, chips:chips, texts:texts,
        self:!!document.querySelector('#mealWheelSelf'), ask:!!document.querySelector('#mealWheelAsk'),
        res:(document.querySelector('#mealWheelRes')||{}).textContent||''};
    })()`);
    ok('吃饭卡「查看菜单转盘」打开转盘面板：扇区=3 道、菜名齐、两枚动作钮在',
      wheelOpen.hasBtn && wheelOpen.open && wheelOpen.title === '菜单转盘' && wheelOpen.paths === 3 &&
      wheelOpen.chips === 3 && wheelOpen.texts.join('|') === '番茄炒蛋|牛肉面|麻辣烫' &&
      wheelOpen.self === true && wheelOpen.ask === true, JSON.stringify(wheelOpen));

    const wheelSelf = await ev(`(function(){
      var cid=XZ.contactId(); var n0=XZ.chat(cid).msgs.length;
      var old=Math.random; Math.random=function(){return 0;};
      document.querySelector('#mealWheelSelf').click();
      Math.random=old;
      var rot=(document.querySelector('#mealWheelRot')||{}).style.transform||'';
      var busy=(document.querySelector('#mealWheelRes')||{}).textContent||'';
      return {n0:n0, rot:rot, busy:busy};
    })()`);
    await sleep(2200);
    const wheelSelfAfter = await ev(`(function(){
      var cid=XZ.contactId(); var n1=XZ.chat(cid).msgs.length;
      var el=document.querySelector('#mealWheelRes');
      return {n1:n1, res:el?el.textContent:'', done:!!(el&&el.classList.contains('is-done')),
        dis:document.querySelector('#mealWheelSelf').disabled};
    })()`);
    ok('自己随机抽：转盘转起来，停在菜单第一道（随机固定 0），面板出结果、不落聊天',
      /rotate\(/.test(wheelSelf.rot) && /转盘转起来/.test(wheelSelf.busy) &&
      wheelSelfAfter.res === '转到：番茄炒蛋' && wheelSelfAfter.done === true &&
      wheelSelfAfter.dis === false && wheelSelfAfter.n1 === wheelSelf.n0,
      JSON.stringify({ rot: wheelSelf.rot, after: wheelSelfAfter, n0: wheelSelf.n0 }));

    const wheelAsk = await ev(`(function(){
      var cid=XZ.contactId(); var n0=XZ.chat(cid).msgs.length;
      var nm=(XZ.contact(cid)||{}).name||'联系人';
      var old=Math.random; Math.random=function(){return 0.7;};
      document.querySelector('#mealWheelAsk').click();
      Math.random=old;
      return {n0:n0, nm:nm};
    })()`);
    await sleep(2200);
    const wheelAskAfter = await ev(`(function(){
      var cid=XZ.contactId(); var ms=XZ.chat(cid).msgs; var m=ms[ms.length-1];
      var el=document.querySelector('#mealWheelRes');
      return {delta:ms.length-${wheelAsk.n0}, res:el?el.textContent:'',
        msg:m&&m.text||'', flag:m&&m.careMealWheel, dish:m&&m.mealDish, by:m&&m.by, cid:cid,
        sys:m&&m.from};
    })()`);
    ok('请 TA 抽参考意见：停在第三道（0.7×3），结果写联系人参考意见并落一条聊天系统消息',
      wheelAskAfter.res === wheelAsk.nm + ' 的参考意见：要不要吃麻辣烫？' &&
      wheelAskAfter.delta === 1 && wheelAskAfter.flag === 1 && wheelAskAfter.dish === '麻辣烫' &&
      wheelAskAfter.by === wheelAskAfter.cid && wheelAskAfter.sys === 'system' &&
      wheelAskAfter.msg.indexOf(wheelAsk.nm + ' 帮你转了一下菜单转盘：要不要吃麻辣烫？') >= 0,
      JSON.stringify(wheelAskAfter));
    await ev(`XZ.closeSheet()`); await sleep(160);
    ok('转盘面板可收起', await ev(`!document.querySelector('.ov .mealw')`) === true);

    const mealMenuClear = await ev(`(function(){
      var ta=document.querySelector('#wvRemMealMenu');
      if(ta){ ta.value='  \\n\\n '; ta.dispatchEvent(new Event('change',{bubbles:true})); }
      var menu=XZ.careCfg().remind.meal.menu.slice();
      var ok=XZ.careRemindTest('meal','lunch');
      var el=document.querySelector('.care-remind');
      var tx=el?(document.querySelector('.care-remind-tx')||{}).textContent||'':'';
      if(document.querySelector('#careRemindOk')) document.querySelector('#careRemindOk').click();
      var pool=XZ.toyPool('meal', XZ.contactId());
      return {menu:menu, ok:ok, tx:tx, pool:pool};
    })()`);
    ok('菜单清空：落账空数组，提醒恢复用吃饭册文案', mealMenuClear.menu.length === 0 && mealMenuClear.ok === true &&
      mealMenuClear.pool.indexOf(mealMenuClear.tx) >= 0, JSON.stringify(mealMenuClear));
    const wheelEmpty = await ev(`(function(){
      document.querySelector('#wvRemMealWheel').click();
      var sh=document.querySelector('.ov .mealw');
      var em=sh?sh.querySelector('.mealw-empty'):null;
      var r={open:!!sh, empty:!!em, tx:em?em.textContent:'',
        self:!!(sh&&sh.querySelector('#mealWheelSelf'))};
      XZ.closeSheet();
      return r;
    })()`);
    ok('菜单空时也能打开转盘：给空态提示、不画空转盘和动作钮', wheelEmpty.open && wheelEmpty.empty &&
      /菜单还是空的/.test(wheelEmpty.tx) && wheelEmpty.self === false, JSON.stringify(wheelEmpty));
    await ev(`(function(){
      XZ.careSet({remind:{on:true, move:{on:true,gapMin:30,pct:15,coolMin:60,dailyMax:6},
        water:{on:true,gapMin:30,pct:12,coolMin:60,dailyMax:5}, eyes:{on:true,gapMin:30,pct:12,coolMin:60,dailyMax:5},
        stretch:{on:true,gapMin:30,pct:12,coolMin:60,dailyMax:5}, breath:{on:true,gapMin:30,pct:12,coolMin:60,dailyMax:5},
        meal:{on:true,gapMin:5,pct:1,menu:[]}, night:{from:'23:00',deepFrom:'01:00',to:'06:00',pct:15,coolMin:45,dailyMax:2,awakeMin:20}}});
      return 1;
    })()`);

    const popEyes = await clickTest('eyes');
    const rEyes = await ev(`(function(){
      var el=document.querySelector('.care-remind');
      var title=(document.querySelector('#careRemindTt')||{}).textContent||'';
      var tx=(document.querySelector('.care-remind-tx')||{}).textContent||'';
      var snz=!!document.querySelector('#careRemindSnooze');
      var cid=XZ.contactId(); var ms=XZ.chat(cid).msgs; var m=ms[ms.length-1];
      var pool=XZ.toyPool('eyes',cid);
      var before=XZ.careRemindState();
      var s=document.querySelector('#careRemindSnooze'); if(s) s.click();
      var after=XZ.careRemindState();
      return {shown:!!el, title:title, tx:tx, snz:snz, pool:pool, msg:m&&m.text||'', careRemind:m&&m.careRemind, remind:m&&m.remind,
        before:before, after:after, now:Date.now()};
    })()`);
    ok('点护眼提醒：标题「让眼睛歇一歇吧」、文案来自护眼册、可过 10 分钟再说（推后 eyesNextAt）',
      popEyes && rEyes.shown && rEyes.title === '让眼睛歇一歇吧' && rEyes.pool.indexOf(rEyes.tx) >= 0 && rEyes.snz === true &&
      rEyes.careRemind === 1 && rEyes.remind === 'eyes' && rEyes.msg.indexOf('提醒你：') >= 0 &&
      rEyes.after.eyesNextAt - rEyes.now >= 9 * 60000 && rEyes.after.eyesNextAt - rEyes.now <= 11 * 60000, JSON.stringify({title:rEyes.title, delta:(rEyes.after.eyesNextAt-rEyes.now)}));

    const popStretch = await clickTest('stretch');
    const rStretch = await ev(`(function(){
      var el=document.querySelector('.care-remind');
      var title=(document.querySelector('#careRemindTt')||{}).textContent||'';
      var tx=(document.querySelector('.care-remind-tx')||{}).textContent||'';
      var cid=XZ.contactId(); var ms=XZ.chat(cid).msgs; var m=ms[ms.length-1];
      var pool=XZ.toyPool('stretch',cid);
      if(document.querySelector('#careRemindOk')) document.querySelector('#careRemindOk').click();
      return {shown:!!el, title:title, tx:tx, pool:pool, msg:m&&m.text||'', careRemind:m&&m.careRemind, remind:m&&m.remind};
    })()`);
    ok('点伸展颈肩提醒：标题「该松松肩颈了」、文案来自伸展册、落系统消息',
      popStretch && rStretch.shown && rStretch.title === '该松松肩颈了' && rStretch.pool.indexOf(rStretch.tx) >= 0 &&
      rStretch.careRemind === 1 && rStretch.remind === 'stretch', JSON.stringify({title:rStretch.title}));

    const popBreath = await clickTest('breath');
    const rBreath = await ev(`(function(){
      var el=document.querySelector('.care-remind');
      var title=(document.querySelector('#careRemindTt')||{}).textContent||'';
      var tx=(document.querySelector('.care-remind-tx')||{}).textContent||'';
      var cid=XZ.contactId(); var ms=XZ.chat(cid).msgs; var m=ms[ms.length-1];
      var pool=XZ.toyPool('breath',cid);
      if(document.querySelector('#careRemindOk')) document.querySelector('#careRemindOk').click();
      return {shown:!!el, title:title, tx:tx, pool:pool, msg:m&&m.text||'', careRemind:m&&m.careRemind, remind:m&&m.remind};
    })()`);
    ok('点深呼吸提醒：标题「该深呼吸一下了」、文案来自深呼吸册、落系统消息',
      popBreath && rBreath.shown && rBreath.title === '该深呼吸一下了' && rBreath.pool.indexOf(rBreath.tx) >= 0 &&
      rBreath.careRemind === 1 && rBreath.remind === 'breath', JSON.stringify({title:rBreath.title}));

    const muteCard = await ev(`(function(){
      XZ.careRemindTest('move');
      var el=document.querySelector('.care-remind');
      var btn=document.querySelector('#careRemindMute');
      var shown=!!el && !!btn;
      if(btn) btn.click();
      var after=XZ.careRemindState();
      var closed=!document.querySelector('.care-remind');
      var now=Date.now();
      var muted=(after.muteUntil||0)>now;
      XZ.careRemindUnmute();
      var after2=XZ.careRemindState();
      return {shown:shown, closed:closed, muted:muted, unmuted:!(after2.muteUntil>0), txt:btn?btn.textContent:''};
    })()`);
    ok('提醒卡多一枚「今晚不提醒了」：点了收起弹层并写今晚静音，清掉后恢复',
      muteCard.shown && muteCard.closed && muteCard.muted && muteCard.unmuted && muteCard.txt === '今晚不提醒了', JSON.stringify(muteCard));

    console.log('\n[4] 字卡库自行添加的文案也能抽到');
    const custom = '【自定义喝水】去喝一大杯水。';
    const rCustom = await ev(`(function(){
      XZ.toyAdd('water', ${JSON.stringify(custom)});
      XZ.toyPresetSet(false);
      var pool=XZ.toyPool('water', XZ.contactId()).slice();
      var okTest=XZ.careRemindTest('water');
      var el=document.querySelector('.care-remind');
      var tx=el?(document.querySelector('.care-remind-tx')||{}).textContent||'':'';
      var cid=XZ.contactId(); var ms=XZ.chat(cid).msgs; var m=ms[ms.length-1];
      if(document.querySelector('#careRemindOk')) document.querySelector('#careRemindOk').click();
      XZ.toyPresetSet(true);
      return {pool:pool, okTest:okTest, tx:tx, msg:m&&m.text||''};
    })()`);
    ok('关掉系统预设后，我的添加里的自定义文案被抽出并写进聊天', rCustom.pool.length === 1 && rCustom.pool[0] === custom &&
      rCustom.okTest === true && rCustom.tx === custom && rCustom.msg.indexOf(custom) >= 0, JSON.stringify(rCustom));

    const customEyes = '【自定义护眼】抬头看看远处，眨眨眼。';
    const rCustomEyes = await ev(`(function(){
      XZ.toyAdd('eyes', ${JSON.stringify(customEyes)});
      XZ.toyPresetSet(false);
      var pool=XZ.toyPool('eyes', XZ.contactId()).slice();
      var okTest=XZ.careRemindTest('eyes');
      var el=document.querySelector('.care-remind');
      var tx=el?(document.querySelector('.care-remind-tx')||{}).textContent||'':'';
      var cid=XZ.contactId(); var ms=XZ.chat(cid).msgs; var m=ms[ms.length-1];
      if(document.querySelector('#careRemindOk')) document.querySelector('#careRemindOk').click();
      XZ.toyPresetSet(true);
      return {pool:pool, okTest:okTest, tx:tx, msg:m&&m.text||''};
    })()`);
    ok('新增三类也支持我的添加：关掉预设后护眼自定义文案被抽出并写进聊天', rCustomEyes.pool.length === 1 && rCustomEyes.pool[0] === customEyes &&
      rCustomEyes.okTest === true && rCustomEyes.tx === customEyes && rCustomEyes.msg.indexOf(customEyes) >= 0, JSON.stringify(rCustomEyes));

    console.log('\n[4b] 整册 / 全句关掉后不再提醒（不回退内置兜底句）');
    const offPool = await ev(`(function(){
      var cid=XZ.contactId();
      var snap=JSON.stringify(XZ.data.toyPreset);
      try {
        XZ.toyPresetKindSet('move', false);
        var pool0=XZ.toyPool('move', cid).length;
        var st0=XZ.careRemindStatus('move');
        XZ.careSet({remind:{on:true, move:{on:true,gapMin:5,pct:100,coolMin:0,dailyMax:0}, water:{on:false}, meal:{on:false}, eyes:{on:false}, stretch:{on:false}, breath:{on:false}}});
        var n0=XZ.chat(cid).msgs.length;
        var stt=XZ.careRemindState(); var t=stt.moveNextAt+1000;
        var h=new Date(t).getHours(); while(h<8||h>21){ t+=3600000; h=new Date(t).getHours(); }
        XZ.careRemindTick(t, function(){return 0.01;});
        var n1=XZ.chat(cid).msgs.length;
        var plan=XZ.careRemindNativePlan(t);
        var planMove=plan.filter(function(e){return /活动/.test(e.title);}).length;
        XZ.toyPresetKindSet('move', true);
        XZ.toyPresetGroups('move').forEach(function(g){ XZ.toyPresetGroupSet('move', g.id, false); });
        var pool2=XZ.toyPool('move', cid).length;
        var n2=XZ.chat(cid).msgs.length;
        XZ.careRemindTick(t+600000, function(){return 0.01;});
        var n3=XZ.chat(cid).msgs.length;
        var st2=XZ.careRemindStatus('move');
        XZ.toyAdd('move','【整册测试】起来走走。');
        var pool3=XZ.toyPool('move', cid).length;
        XZ.careRemindTick(t+1200000, function(){return 0.01;});
        var n4=XZ.chat(cid).msgs.length;
        var okBtn=document.querySelector('#careRemindOk'); if(okBtn) okBtn.click();
        return {pool0:pool0, st0:st0, delta0:n1-n0, planMove:planMove, pool2:pool2, delta1:n3-n2, st2:st2, pool3:pool3, delta2:n4-n3};
      } finally {
        XZ.data.toyPreset=JSON.parse(snap); XZ.save();
        var gs=XZ.toyGroups('move'); for(var i=gs.length-1;i>=0;i--){ var k=gs[i].cards.indexOf('【整册测试】起来走走。'); if(k>=0) gs[i].cards.splice(k,1); }
        XZ.toyPresetKindSet('move', true);
      }
    })()`);
    ok('整册关掉 / 全句关掉：池子为空、自动提醒不投递、状态写明、原生预排不排；打开或自添一句才恢复',
      offPool.pool0 === 0 && /文案全关着/.test(offPool.st0) && offPool.delta0 === 0 && offPool.planMove === 0 &&
      offPool.pool2 === 0 && offPool.delta1 === 0 && /文案全关着/.test(offPool.st2) &&
      offPool.pool3 === 1 && offPool.delta2 === 1, JSON.stringify(offPool));

    console.log('\n[5] 随机触发：检查间隔+概率+冷却+每日上限；饭点时段内随机掷签');
    const auto = await ev(`(function(){
      var cid=XZ.contactId();
      function closePop(){var b=document.querySelector('#careRemindOk'); if(b) b.click();}
      var missRng=function(){return 0.99;}, hitRng=function(){return 0.01;};
      // 活动：每 5 分钟检查、50% 概率、无冷却/不限次数（先关掉喝水/吃饭，免得同一拍掷中干扰计数）
      XZ.careSet({remind:{water:{on:false}, meal:{on:false}, eyes:{on:false}, stretch:{on:false}, breath:{on:false}, move:{on:true,gapMin:5,pct:50,coolMin:0,dailyMax:0}}});
      XZ.careRemindTest('move'); closePop();
      var ms=XZ.chat(cid).msgs; var n0=ms.length;
      var st0=XZ.careRemindState();
      var t=st0.moveNextAt+1000;
      var h=new Date(t).getHours(); while(h<8||h>21){ t+=3600000; h=new Date(t).getHours(); }
      // 第一次：没掷中 → 不提醒，下一拍推后 5 分钟
      XZ.careRemindTick(t, missRng);
      var nMiss=XZ.chat(cid).msgs.length;
      var stMiss=XZ.careRemindState();
      // 第二次：下一拍 + 1 秒，掷中 → 提醒一条
      var t2=stMiss.moveNextAt + 1000;
      XZ.careRemindTick(t2, hitRng); closePop();
      var n1=XZ.chat(cid).msgs.length;
      var last1=XZ.chat(cid).msgs[XZ.chat(cid).msgs.length-1];
      var st1=XZ.careRemindState();
      // 同一时刻再拍不重复
      XZ.careRemindTick(t2, hitRng); closePop();
      var n2=XZ.chat(cid).msgs.length;
      // 冷却：两次至少隔 30 分钟 → 5 分钟后的检查掷中也跳过；隔够后再掷中才提醒
      XZ.careSet({remind:{move:{on:true,gapMin:5,pct:100,coolMin:30,dailyMax:0}}});
      var tD0=new Date(); tD0.setDate(tD0.getDate()+1); tD0.setHours(10,0,0,0);
      var td=tD0.getTime();
      XZ.careRemindTick(td, hitRng); closePop();
      var nCool1=XZ.chat(cid).msgs.length;
      var stCool1=XZ.careRemindState();
      var td2=stCool1.moveNextAt + 1000; // 5 分钟后，还在 30 分钟冷却里
      XZ.careRemindTick(td2, hitRng); closePop();
      var nCoolSame=XZ.chat(cid).msgs.length;
      var stCool2=XZ.careRemindState();
      var td3=stCool2.moveNextAt + 31*60000; // 隔够冷却
      XZ.careRemindTick(td3, hitRng); closePop();
      var nCoolAfter=XZ.chat(cid).msgs.length;
      // 每日上限 1：同一天第二次掷中也不提醒
      XZ.careSet({remind:{move:{on:true,gapMin:5,pct:100,coolMin:0,dailyMax:1}}});
      var d2=new Date(); d2.setDate(d2.getDate()+2); d2.setHours(10,0,0,0);
      var tm2=d2.getTime();
      XZ.careRemindTick(tm2, hitRng); closePop();
      var nDay1=XZ.chat(cid).msgs.length;
      var stDay1=XZ.careRemindState();
      XZ.careRemindTick(stDay1.moveNextAt + 1000, hitRng); closePop();
      var nDay2=XZ.chat(cid).msgs.length;
      // 概率 0：隔天检查也不提醒
      XZ.careSet({remind:{move:{on:true,gapMin:5,pct:0,coolMin:0,dailyMax:0}}});
      var d3=new Date(); d3.setDate(d3.getDate()+3); d3.setHours(10,0,0,0);
      var tm3=d3.getTime();
      XZ.careRemindTick(tm3, hitRng); closePop();
      var nZero=XZ.chat(cid).msgs.length;
      // 吃饭：关掉活动/喝水，只看饭点时段随机掷签
      XZ.careSet({remind:{move:{on:false}, water:{on:false}, eyes:{on:false}, stretch:{on:false}, breath:{on:false}, meal:{on:true,gapMin:4,pct:2,
        breakfastFrom:'06:30',breakfastTo:'09:30',lunchFrom:'11:00',lunchTo:'13:30',dinnerFrom:'17:00',dinnerTo:'19:30'}}});
      var nMeal0=XZ.chat(cid).msgs.length;
      var dm=new Date(); dm.setDate(dm.getDate()+4); dm.setHours(8,30,0,0);
      var tmA=dm.getTime();
      // 08:30 第一次检查：没中 → 不提醒，下一检查 4 分钟后
      XZ.careRemindTick(tmA, missRng); closePop();
      var nMealMiss=XZ.chat(cid).msgs.length;
      // 08:35 下一次检查：中了 → 早饭提醒（随机落在时段中，不是固定整点）
      XZ.careRemindTick(tmA + 5*60000, hitRng); closePop();
      var nMealHit=XZ.chat(cid).msgs.length;
      var mealMsg=null;
      for(var i=XZ.chat(cid).msgs.length-1;i>=0;i--){ var m=XZ.chat(cid).msgs[i]; if(m&&m.careRemind===1&&m.remind==='meal'){ mealMsg=m; break; } }
      // 同一顿再检查不重复
      XZ.careRemindTick(tmA + 10*60000, hitRng); closePop();
      var nMealDup=XZ.chat(cid).msgs.length;
      // 过了早饭时段（10:30，午饭 11:00 还没到）不提醒
      var dm2=new Date(); dm2.setDate(dm2.getDate()+5); dm2.setHours(10,30,0,0);
      XZ.careRemindTick(dm2.getTime(), hitRng); closePop();
      var nMealOut=XZ.chat(cid).msgs.length;
      XZ.careSet({remind:{move:{on:true,gapMin:20,pct:15,coolMin:45,dailyMax:8}, water:{on:true,gapMin:20,pct:15,coolMin:45,dailyMax:6},
        eyes:{on:true,gapMin:20,pct:15,coolMin:45,dailyMax:6}, stretch:{on:true,gapMin:30,pct:12,coolMin:60,dailyMax:5},
        breath:{on:true,gapMin:20,pct:12,coolMin:45,dailyMax:6}}});
      var saved=JSON.parse(localStorage.getItem('xz-care')||'{}').remind||{};
      var outDay=(function(dt){return dt.getFullYear()+'-'+('0'+(dt.getMonth()+1)).slice(-2)+'-'+('0'+dt.getDate()).slice(-2);})(dm2);
      return {savedCountDay:saved.countDay||'', outDay:outDay,
        n0:n0,nMiss:nMiss,n1:n1,n2:n2,stMissNext:stMiss.moveNextAt,t:t,t2:t2,
        stLastFire:st1.lastFireMove || 0, last:last1||null,
        nCool1:nCool1,nCoolSame:nCoolSame,nCoolAfter:nCoolAfter,
        nDay1:nDay1,nDay2:nDay2,nZero:nZero,
        nMeal0:nMeal0,nMealMiss:nMealMiss,nMealHit:nMealHit,nMealDup:nMealDup,nMealOut:nMealOut,
        mealMsg:mealMsg&&mealMsg.text||'',mealExtra:mealMsg?{remind:mealMsg.remind,slot:mealMsg.remindSlot}:null};
    })()`);
    ok('活动没掷中：不投递，下一检查仍推后 5 分钟',
      auto.nMiss === auto.n0 && auto.stMissNext >= auto.t + 5 * 60000 - 1000,
      JSON.stringify({ n0: auto.n0, nMiss: auto.nMiss, stMissNext: auto.stMissNext, t: auto.t }));
    ok('活动掷中：投递一条并重排下一检查；同一时刻再拍不重复',
      auto.n1 === auto.nMiss + 1 && auto.n2 === auto.n1 && auto.stLastFire === auto.t2 &&
      auto.last && auto.last.remind === 'move', JSON.stringify({ nMiss: auto.nMiss, n1: auto.n1, n2: auto.n2, t2: auto.t2 }));
    ok('两次至少隔 30 分钟：冷却内掷中也不提醒，隔够后再掷中才提醒',
      auto.nCoolSame === auto.nCool1 && auto.nCoolAfter === auto.nCoolSame + 1,
      JSON.stringify({ nCool1: auto.nCool1, nCoolSame: auto.nCoolSame, nCoolAfter: auto.nCoolAfter }));
    ok('一天最多 1 次：同一天第二次掷中也不提醒', auto.nDay1 === auto.nCoolAfter + 1 && auto.nDay2 === auto.nDay1,
      JSON.stringify({ nCoolAfter: auto.nCoolAfter, nDay1: auto.nDay1, nDay2: auto.nDay2, nZero: auto.nZero }));
    ok('概率 0：检查到点也不提醒', auto.nZero === auto.nDay2, JSON.stringify({ nDay2: auto.nDay2, nZero: auto.nZero }));
    ok('跨天计数重置会当场落盘（刷新不会把当天次数清零重来）',
      auto.savedCountDay === auto.outDay && /^\d{4}-\d{2}-\d{2}$/.test(auto.savedCountDay),
      JSON.stringify({ saved: auto.savedCountDay, out: auto.outDay }));
    ok('吃饭：时段内第一次没中不提醒，下一次（08:35）掷中随机投递早饭提醒，同顿不重复，时段外不提醒',
      auto.nMealMiss === auto.nMeal0 && auto.nMealHit === auto.nMealMiss + 1 && auto.nMealDup === auto.nMealHit &&
      auto.nMealOut === auto.nMealDup && auto.mealExtra && auto.mealExtra.remind === 'meal' &&
      auto.mealExtra.slot === 'breakfast' && auto.mealMsg.indexOf('提醒你：') >= 0,
      JSON.stringify({ nMeal0: auto.nMeal0, nMealMiss: auto.nMealMiss, nMealHit: auto.nMealHit, nMealDup: auto.nMealDup, nMealOut: auto.nMealOut, mealExtra: auto.mealExtra }));

    console.log('\n[5a] 新增三类（护眼/伸展/深呼吸）概率触发 + 间隔概率可调');
    const newThree = await ev(`(function(){
      var cid=XZ.contactId();
      function closePop(){var b=document.querySelector('#careRemindOk'); if(b) b.click();}
      function cnt(){ return XZ.chat(cid).msgs.length; }
      var titles={eyes:'让眼睛歇一歇吧', stretch:'该松松肩颈了', breath:'该深呼吸一下了'};
      var out={}, base=new Date(); base.setHours(0,0,0,0); base.setDate(base.getDate()+10);
      var miss=function(){return 0.99;}, hit=function(){return 0.01;};
      ['eyes','stretch','breath'].forEach(function(kind, idx){
        var p={on:true,gapMin:5,pct:40,coolMin:0,dailyMax:0};
        var rem={on:true, move:{on:false}, water:{on:false}, meal:{on:false}, eyes:{on:false}, stretch:{on:false}, breath:{on:false}};
        rem[kind]=p;
        XZ.careSet({remind:rem});
        var cfg=XZ.careCfg().remind[kind];
        // 时间落到未来的日间 10:00 附近
        var t=base.getTime()+idx*86400000+10*3600000;
        var st0=XZ.careRemindState();
        if (st0[kind+'NextAt'] > t) t = st0[kind+'NextAt'] + 1000;
        t = new Date(t); t.setHours(10, 0, 0, 0); t = t.getTime();
        if (t <= Date.now()) t += 86400000;
        var n0=cnt();
        XZ.careRemindTick(t, miss);
        var nMiss=cnt(), stMiss=XZ.careRemindState();
        var t2=stMiss[kind+'NextAt']+1000;
        // 确保落在日间
        var h=new Date(t2).getHours(); while(h>=22||h<7){ t2+=3600000; h=new Date(t2).getHours(); }
        XZ.careRemindTick(t2, hit); closePop();
        var nHit=cnt();
        var ms=XZ.chat(cid).msgs; var last=ms[ms.length-1];
        var cardTitle=(document.querySelector('#careRemindTt')||{}).textContent||'';
        // 手动改该类的间隔/概率，确认落账并可读回
        var patch={}; patch[kind]={gapMin:7,pct:30,coolMin:12,dailyMax:3};
        XZ.careSet({remind:patch});
        var cfg2=XZ.careCfg().remind[kind];
        out[kind]={cfg:cfg, n0:n0, nMiss:nMiss, nHit:nHit, last:last?{remind:last.remind, careRemind:last.careRemind, text:last.text}:null,
          title:titles[kind], cfg2:cfg2};
      });
      // 恢复默认六类
      XZ.careSet({remind:{on:true, move:{on:true,gapMin:20,pct:15,coolMin:45,dailyMax:8}, water:{on:true,gapMin:20,pct:15,coolMin:45,dailyMax:6},
        eyes:{on:true,gapMin:20,pct:15,coolMin:45,dailyMax:6}, stretch:{on:true,gapMin:30,pct:12,coolMin:60,dailyMax:5},
        breath:{on:true,gapMin:20,pct:12,coolMin:45,dailyMax:6}, meal:{on:true,gapMin:5,pct:1}}});
      return out;
    })()`);
    ok('新增三类都按概率触发（没中不弹、掷中才弹）、文案来自各自册子；间隔/概率/冷却/上限可改并落账',
      ['eyes','stretch','breath'].every(function(k){
        var x=newThree[k];
        return x && x.cfg.gapMin===5 && x.cfg.pct===40 && x.nMiss===x.n0 && x.nHit===x.nMiss+1 &&
          x.last && x.last.remind===k && x.last.careRemind===1 && x.last.text.indexOf('提醒你：')>=0 &&
          x.cfg2.gapMin===7 && x.cfg2.pct===30 && x.cfg2.coolMin===12 && x.cfg2.dailyMax===3;
      }), JSON.stringify(newThree));

    console.log('\n[5b] 进程被杀后的系统提醒：48 小时预排清单');
    const np = await ev(`(function(){
      var calls=[], old=XZ.native.scheduleReminds;
      XZ.native.scheduleReminds=function(ev){ calls.push(ev); return true; };
      XZ.careSet({remind:{on:true, move:{on:true,gapMin:60,pct:100,coolMin:0,dailyMax:5},
        water:{on:true,gapMin:60,pct:100,coolMin:0,dailyMax:5},
        eyes:{on:true,gapMin:60,pct:100,coolMin:0,dailyMax:5},
        stretch:{on:true,gapMin:60,pct:100,coolMin:0,dailyMax:5},
        breath:{on:true,gapMin:60,pct:100,coolMin:0,dailyMax:5},
        meal:{on:true,gapMin:4,pct:100,breakfastFrom:'06:30',breakfastTo:'09:30',lunchFrom:'11:00',lunchTo:'13:30',dinnerFrom:'17:00',dinnerTo:'19:30'}}});
      var now=Date.now();
      var plan=XZ.careRemindNativePlan(now);
      var sorted=true; for(var i=1;i<plan.length;i++) if(plan[i].at < plan[i-1].at) sorted=false;
      var quietBad=0, nightBad=0, kinds={};
      plan.forEach(function(e){
        var h=new Date(e.at).getHours();
        if(h>=1&&h<6) quietBad++;
        if((h>=23||h<1) && e.night!==1) nightBad++;
        if(e.title.indexOf('活动')>=0) kinds.move=1;
        else if(e.title.indexOf('喝')>=0) kinds.water=1;
        else if(e.title.indexOf('吃')>=0) kinds.meal=1;
        else if(e.title.indexOf('眼睛')>=0) kinds.eyes=1;
        else if(e.title.indexOf('肩颈')>=0) kinds.stretch=1;
        else if(e.title.indexOf('呼吸')>=0) kinds.breath=1;
      });
      var fields=plan.every(function(e){ return e.at>now && e.at<=now+48*3600000 && !!e.cid && !!e.title &&
        e.body.indexOf(${JSON.stringify(d0.name + ' 提醒你：')}) === 0; });
      XZ.careRemindNativeSync(true);
      var lastSync=calls.length?calls[calls.length-1]:null;
      var nBeforeCare=calls.length;
      document.dispatchEvent(new CustomEvent('xz:care'));
      var nAfterCare=calls.length;
      XZ.careSet({remind:{on:false}});
      var planOff=XZ.careRemindNativePlan(now);
      XZ.careRemindNativeSync(true);
      var lastOff=calls.length?calls[calls.length-1]:null;
      XZ.careSet({remind:{on:true, move:{gapMin:20,pct:15,coolMin:45,dailyMax:8}, water:{gapMin:20,pct:15,coolMin:45,dailyMax:6},
        eyes:{gapMin:20,pct:15,coolMin:45,dailyMax:6}, stretch:{gapMin:30,pct:12,coolMin:60,dailyMax:5},
        breath:{gapMin:20,pct:12,coolMin:45,dailyMax:6}, meal:{gapMin:5,pct:1}}});
      XZ.native.scheduleReminds=old;
      return {n:plan.length, sorted:sorted, quietBad:quietBad, nightBad:nightBad, kinds:kinds, fields:fields,
        lastSyncN:lastSync?lastSync.length:0, lastOffN:lastOff?lastOff.length:0, planOffN:planOff.length,
        careSync:nAfterCare > nBeforeCare, avail:!!XZ.native.remindNative()};
    })()`);
    ok('预排清单：48 小时内、按时间升序、最多 100 条，含活动/喝水/护眼/伸展/深呼吸/吃饭，标题与署名文案齐全',
      np.n > 3 && np.n <= 100 && np.sorted && np.fields && ['move','water','meal','eyes','stretch','breath'].every(function(k){return np.kinds[k]===1;}),
      JSON.stringify({ n: np.n, sorted: np.sorted, kinds: np.kinds, fields: np.fields }));
    ok('预排清单不进深夜硬静默（01:00~06:00）；23:00~01:00 降档条目都带 night=1', np.quietBad === 0 && np.nightBad === 0,
      JSON.stringify({ quietBad: np.quietBad, nightBad: np.nightBad }));
    ok('同步会把清单交给原生桥；关掉提醒后交空清单（节目取消）',
      np.lastSyncN > 0 && np.planOffN === 0 && np.lastOffN === 0,
      JSON.stringify({ lastSyncN: np.lastSyncN, planOffN: np.planOffN, lastOffN: np.lastOffN }));
    ok('监视名单/开关变化（xz:care）会立刻重排原生预排清单', np.careSync === true);
    ok('浏览器里原生预排不可用（remindNative=false）', np.avail === false);

    console.log('\n[5c] 夜间三态：23:00~01:00 降档（醒着才提醒 · 夜间文案/低概率/长冷却/少次数） · 01:00~06:00 硬静默 · 今晚不提醒');
    const nite = await ev(`(function(){
      var cid=XZ.contactId();
      var base=new Date(); base.setHours(0,0,0,0); base.setDate(base.getDate()+20);
      function at(dayOff,h,m){ var d=new Date(base.getTime()); d.setDate(d.getDate()+dayOff); d.setHours(h,m||0,0,0); return d.getTime(); }
      function cnt(){ return XZ.chat(cid).msgs.length; }
      function closePop(){ var b=document.querySelector('#careRemindOk'); if(b) b.click(); }
      function hit(){ return 0.01; }
      function cfg(extra, night){ var m={on:true,gapMin:5,pct:100,coolMin:0,dailyMax:0}; Object.assign(m,extra||{});
        var n={from:'23:00',deepFrom:'01:00',to:'06:00',pct:100,coolMin:0,dailyMax:3,awakeMin:20}; Object.assign(n,night||{});
        XZ.careSet({remind:{on:true, move:m, water:{on:false}, meal:{on:false}, eyes:{on:false}, stretch:{on:false}, breath:{on:false}, night:n}}); }
      // 1) 深夜硬静默 00:30：即使醒着掷中也完全不提醒，下一拍照推
      var t=at(1,1,30); var deepT=t; cfg(); XZ.careRemindActive(t-60000); var n0=cnt();
      XZ.careRemindTick(t,hit); var deepDelta=cnt()-n0; var deepPhase=XZ.careRemindPhase(t);
      var deepNext=XZ.careRemindState().moveNextAt;
      // 2) 降档 23:30 但 30 分钟没碰手机（已上床/睡了）：不提醒，下一拍照推
      t=at(2,23,30); var asleepT=t; cfg(); XZ.careRemindActive(t-30*60000); n0=cnt();
      XZ.careRemindTick(t,hit); var asleepDelta=cnt()-n0; var asleepPhase=XZ.careRemindPhase(t);
      var asleepNext=XZ.careRemindState().moveNextAt;
      // 3) 降档 23:30 且 5 分钟前碰过手机（还醒着）：掷中提醒，文案来自夜间组
      t=at(3,23,30); cfg(); XZ.careRemindActive(t-5*60000); n0=cnt();
      XZ.careRemindTick(t,hit); var awakeDelta=cnt()-n0;
      var cardTx=(document.querySelector('.care-remind-tx')||{}).textContent||''; closePop();
      var nightPool=XZ.toyNightPool('move',cid);
      var msgs=XZ.chat(cid).msgs; var lastM=msgs[msgs.length-1];
      var inPool=nightPool.indexOf(cardTx)>=0;
      var nightCount=XZ.careRemindState().nightCount.move||0;
      // 4) 夜间概率取 min(日间, 夜间)：日25/夜15 时 20% 不中、10% 中；日 0 时夜 100 也不提醒
      t=at(4,23,30);
      cfg({pct:25},{pct:15,coolMin:0,dailyMax:0}); XZ.careRemindActive(t-60000); n0=cnt();
      XZ.careRemindTick(t,function(){return 0.20;}); var p20=cnt()-n0;
      cfg({pct:25},{pct:15,coolMin:0,dailyMax:0}); XZ.careRemindActive(t-60000); n0=cnt();
      XZ.careRemindTick(t,function(){return 0.10;}); var p10=cnt()-n0; closePop();
      cfg({pct:0},{pct:100,coolMin:0,dailyMax:0}); XZ.careRemindActive(t-60000); n0=cnt();
      XZ.careRemindTick(t,hit); var pMin0=cnt()-n0;
      // 5) 夜间冷却取 max(日间, 夜间)：夜 45 分内不提醒，隔够 46 分后跨零点仍可提醒
      t=at(5,23,30); cfg({coolMin:0},{pct:100,coolMin:45,dailyMax:3}); XZ.careRemindActive(t-60000); n0=cnt();
      XZ.careRemindTick(t,hit); var cool1=cnt()-n0; closePop();
      var t2=at(5,23,40); XZ.careRemindActive(t2-60000); n0=cnt();
      XZ.careRemindTick(t2,hit); var cool2=cnt()-n0;
      var t3=at(6,0,16); XZ.careRemindActive(t3-60000); n0=cnt();
      XZ.careRemindTick(t3,hit); var cool3=cnt()-n0; closePop();
      // 6) 夜间每日次数：每晚最多 2 次（第 3 次掷中也不提醒）
      t=at(7,23,30); cfg({coolMin:0},{pct:100,coolMin:0,dailyMax:2}); XZ.careRemindActive(t-60000); n0=cnt();
      XZ.careRemindTick(t,hit); var cap1=cnt()-n0; closePop();
      var t2b=at(7,23,35); XZ.careRemindActive(t2b-60000); n0=cnt();
      XZ.careRemindTick(t2b,hit); var cap2=cnt()-n0; closePop();
      var t3b=at(7,23,40); XZ.careRemindActive(t3b-60000); n0=cnt();
      XZ.careRemindTick(t3b,hit); var cap3=cnt()-n0;
      // 7) 今晚不提醒：写 muteUntil 到明早 06:00；跨零点降档时段也不提醒；清掉恢复
      t=at(8,23,30); cfg({},{pct:100,coolMin:0,dailyMax:9,awakeMin:0});
      var muteUntil=XZ.careRemindMuteTonight(t); var muteExpect=at(9,6,0);
      var stMute=XZ.careRemindState().muteUntil;
      XZ.careRemindActive(t-60000); n0=cnt(); XZ.careRemindTick(t,hit); var muteD1=cnt()-n0;
      var tNext=at(9,0,10); XZ.careRemindActive(tNext-60000); n0=cnt();
      XZ.careRemindTick(tNext,hit); var muteD2=cnt()-n0;
      var muteStatus=XZ.careRemindStatus('move');
      XZ.careRemindUnmute();
      var tNext2=at(9,0,20); XZ.careRemindActive(tNext2-60000); n0=cnt();
      XZ.careRemindTick(tNext2,hit); var unmuteD=cnt()-n0; closePop();
      var dayMute=XZ.careRemindMuteTonight(at(10,14,0)); var dayExpect=at(11,6,0);
      XZ.careRemindUnmute();
      // 8) 「多久没碰手机算睡了」填 0＝不判断：90 分钟没碰也照常提醒
      t=at(12,23,30); cfg({},{pct:100,coolMin:0,dailyMax:3,awakeMin:0}); XZ.careRemindActive(t-90*60000); n0=cnt();
      XZ.careRemindTick(t,hit); var zeroAwake=cnt()-n0; closePop();
      // 恢复日间默认，免得影响后续
      XZ.careSet({remind:{on:true, move:{on:true,gapMin:20,pct:15,coolMin:45,dailyMax:8}, water:{on:true,gapMin:20,pct:15,coolMin:45,dailyMax:6},
        eyes:{on:true,gapMin:20,pct:15,coolMin:45,dailyMax:6}, stretch:{on:true,gapMin:30,pct:12,coolMin:60,dailyMax:5},
        breath:{on:true,gapMin:20,pct:12,coolMin:45,dailyMax:6}, meal:{on:true,gapMin:5,pct:1}, night:{from:'23:00',deepFrom:'01:00',to:'06:00',pct:15,coolMin:45,dailyMax:2,awakeMin:20}}});
      return {deepDelta:deepDelta,deepPhase:deepPhase,deepNext:deepNext,deepT:deepT,
        asleepDelta:asleepDelta,asleepPhase:asleepPhase,asleepNext:asleepNext,asleepT:asleepT,
        awakeDelta:awakeDelta,inPool:inPool,cardTx:cardTx,nightCount:nightCount,lastM:lastM&&lastM.text||'',
        p20:p20,p10:p10,pMin0:pMin0,
        cool1:cool1,cool2:cool2,cool3:cool3,
        cap1:cap1,cap2:cap2,cap3:cap3,
        muteUntil:muteUntil,muteExpect:muteExpect,stMute:stMute,muteD1:muteD1,muteD2:muteD2,muteStatus:muteStatus,unmuteD:unmuteD,
        dayMute:dayMute,dayExpect:dayExpect,zeroAwake:zeroAwake};
    })()`);
    ok('深夜 01:00~06:00 硬静默：醒着掷中也不提醒，下一拍照推（深静默态）',
      nite.deepPhase === 'deep' && nite.deepDelta === 0 && nite.deepNext >= nite.deepT + 5 * 60000 - 1000,
      JSON.stringify({ phase: nite.deepPhase, delta: nite.deepDelta, next: nite.deepNext, t: nite.deepT }));
    ok('夜间降档 23:30 但 30 分钟没碰手机（当已睡）：不提醒，下一拍照推',
      nite.asleepPhase === 'low' && nite.asleepDelta === 0 && nite.asleepNext >= nite.asleepT + 5 * 60000 - 1000,
      JSON.stringify({ phase: nite.asleepPhase, delta: nite.asleepDelta, next: nite.asleepNext, t: nite.asleepT }));
    ok('夜间降档 23:30 且 5 分钟前碰过手机（还醒着）：掷中提醒，卡片/聊天文案来自「夜里轻提醒」组',
      nite.awakeDelta === 1 && nite.inPool && nite.nightCount === 1 && nite.lastM.indexOf(nite.cardTx) >= 0,
      JSON.stringify({ delta: nite.awakeDelta, inPool: nite.inPool, tx: nite.cardTx, n: nite.nightCount }));
    ok('夜间概率取 min(日间, 夜间)：日25/夜15 → 20% 不中、10% 中；日间 0 时夜 100 也不提醒',
      nite.p20 === 0 && nite.p10 === 1 && nite.pMin0 === 0, JSON.stringify({ p20: nite.p20, p10: nite.p10, pMin0: nite.pMin0 }));
    ok('夜间冷却取 max(日间, 夜间)：45 分内不提醒，隔 46 分跨零点再中才提醒',
      nite.cool1 === 1 && nite.cool2 === 0 && nite.cool3 === 1, JSON.stringify({ c1: nite.cool1, c2: nite.cool2, c3: nite.cool3 }));
    ok('夜间每晚最多 2 次：前两次中，第三次掷中也不提醒',
      nite.cap1 === 1 && nite.cap2 === 1 && nite.cap3 === 0, JSON.stringify({ c1: nite.cap1, c2: nite.cap2, c3: nite.cap3 }));
    ok('今晚不提醒：写到明早 06:00 · 当夜降档与凌晨 00:10 都不提醒 · 状态写今晚已静音 · 清掉后恢复；白天点＝静默下一晚',
      nite.muteUntil === nite.muteExpect && nite.stMute === nite.muteExpect && nite.muteD1 === 0 && nite.muteD2 === 0 &&
      nite.muteStatus === '今晚已静音' && nite.unmuteD === 1 && nite.dayMute === nite.dayExpect,
      JSON.stringify({ until: nite.muteUntil, exp: nite.muteExpect, d1: nite.muteD1, d2: nite.muteD2, st: nite.muteStatus, un: nite.unmuteD, day: nite.dayMute, dayE: nite.dayExpect }));
    ok('「多久没碰手机算睡了」填 0＝不判断：90 分钟没碰也照常提醒', nite.zeroAwake === 1, JSON.stringify({ z: nite.zeroAwake }));

    console.log('\n[5d] 原生预排夜间条目：只排降档段（带 night=1、夜间文案、每晚限次），深夜不排');
    const nplan = await ev(`(function(){
      var cid=XZ.contactId();
      var base=new Date(); base.setHours(0,0,0,0); base.setDate(base.getDate()+22);
      var now=base.getTime()+12*3600000;
      var oldRnd=Math.random;
      XZ.careSet({remind:{on:true, move:{on:true,gapMin:60,pct:100,coolMin:0,dailyMax:99},
        water:{on:false}, meal:{on:false}, eyes:{on:false}, stretch:{on:false}, breath:{on:false},
        night:{from:'23:00',deepFrom:'01:00',to:'06:00',pct:100,coolMin:0,dailyMax:2,awakeMin:0}}});
      XZ.careRemindUnmute();
      Math.random=function(){return 0;};
      var plan=XZ.careRemindNativePlan(now);
      Math.random=oldRnd;
      var hardBad=0, nightCnt=0, nightFlagBad=0, nightBodyBad=0, nightMap={};
      var nightPool=XZ.toyNightPool('move',cid);
      plan.forEach(function(e){
        var d=new Date(e.at); var h=d.getHours();
        if(h>=1&&h<6) hardBad++;
        if(e.night===1){
          nightCnt++;
          if(!(h>=23||h<1)) nightFlagBad++;
          var nightDay=new Date(e.at); if(nightDay.getHours()<12) nightDay.setDate(nightDay.getDate()-1);
          var key=nightDay.getFullYear()+'-'+('0'+(nightDay.getMonth()+1)).slice(-2)+'-'+('0'+nightDay.getDate()).slice(-2);
          nightMap[key]=(nightMap[key]||0)+1;
          if(!nightPool.some(function(p){ return e.body.indexOf(p)>=0; })) nightBodyBad++;
        } else if(h>=23||h<1) {
          nightFlagBad++;
        }
      });
      var maxPerNight=0; Object.keys(nightMap).forEach(function(k){ if(nightMap[k]>maxPerNight) maxPerNight=nightMap[k]; });
      XZ.careSet({remind:{on:true, move:{on:true,gapMin:20,pct:15,coolMin:45,dailyMax:8},
        water:{on:true,gapMin:20,pct:15,coolMin:45,dailyMax:6},
        eyes:{on:true,gapMin:20,pct:15,coolMin:45,dailyMax:6}, stretch:{on:true,gapMin:30,pct:12,coolMin:60,dailyMax:5},
        breath:{on:true,gapMin:20,pct:12,coolMin:45,dailyMax:6}, meal:{on:true,gapMin:5,pct:1},
        night:{from:'23:00',deepFrom:'01:00',to:'06:00',pct:15,coolMin:45,dailyMax:2,awakeMin:20}}});
      return {n:plan.length, nightCnt:nightCnt, hardBad:hardBad, nightFlagBad:nightFlagBad,
        nightBodyBad:nightBodyBad, maxPerNight:maxPerNight, nightMap:nightMap, pool:nightPool.length};
    })()`);
    ok('预排：深夜不排条目；夜间降档条目带 night=1 且落在 23:00~01:00、文案来自夜间组、每晚最多 2 条',
      nplan.n > 0 && nplan.nightCnt > 0 && nplan.hardBad === 0 && nplan.nightFlagBad === 0 && nplan.nightBodyBad === 0 &&
      nplan.maxPerNight <= 2 && nplan.pool === 8,
      JSON.stringify({ n: nplan.n, night: nplan.nightCnt, hardBad: nplan.hardBad, flagBad: nplan.nightFlagBad, bodyBad: nplan.nightBodyBad, maxN: nplan.maxPerNight, map: nplan.nightMap }));

    console.log('\n[6] 去改文案直达字卡库 + 无监视者不提醒');
    await ev(`XZ.go('watch')`);
    await until(`!!document.querySelector('.wv-tabs')`, 6000);
    await sleep(250);
    await ev(`(function(){var i=document.querySelector('#wvIntro');if(i&&i.parentNode)i.parentNode.removeChild(i); var b=document.querySelector('[data-wtab="remind"]'); if(b) b.click(); return 1;})()`);
    await sleep(250);
    await ev(`(function(){var b=document.querySelector('[data-remind-lib="water"]'); b.click(); return 1;})()`);
    await until(`!!document.querySelector('#libUse [data-u="toy"]')`, 5000);
    await sleep(350);
    const lib = await ev(`(function(){
      var tab=document.querySelector('#libUse [data-u="toy"]');
      var k=document.querySelector('#toyKinds [data-tk="water"]');
      var now=(document.querySelector('#toyNow')||{}).textContent||'';
      var seps=[].map.call(document.querySelectorAll('#toyKinds .dlc-kindssep'), function(x){return x.textContent;});
      var kinds=document.querySelectorAll('#toyKinds [data-tk]').length;
      XZ.closeSheet();
      return {toyOn:!!(tab&&tab.classList.contains('on')), kindOn:!!(k&&k.classList.contains('on')),
        kindTxt:k?k.textContent:'', now:now, seps:seps, kinds:kinds};
    })()`);
    ok('「去改文案」打开字卡库 → 小玩意 → 喝水', lib.toyOn && lib.kindOn && /喝水/.test(lib.kindTxt) && /喝水/.test(lib.now), JSON.stringify(lib));
    await ev(`XZ.closeSheet()`); await sleep(180);
    await ev(`XZ.go('watch')`); await until(`!!document.querySelector('.wv-tabs')`, 5000); await sleep(200);
    await ev(`(function(){var i=document.querySelector('#wvIntro');if(i&&i.parentNode)i.parentNode.removeChild(i); var b=document.querySelector('[data-wtab="remind"]'); if(b) b.click(); return 1;})()`); await sleep(200);
    await ev(`(function(){var b=document.querySelector('[data-remind-lib="eyes"]'); b.click(); return 1;})()`);
    await until(`!!document.querySelector('#libUse [data-u="toy"]')`, 5000); await sleep(300);
    const libEyes = await ev(`(function(){
      var k=document.querySelector('#toyKinds [data-tk="eyes"]');
      var now=(document.querySelector('#toyNow')||{}).textContent||'';
      XZ.closeSheet();
      return {kindOn:!!(k&&k.classList.contains('on')), txt:k?k.textContent:'', now:now};
    })()`);
    ok('新增提醒的「去改文案」也能直达（护眼）', libEyes.kindOn && /护眼/.test(libEyes.txt) && /护眼/.test(libEyes.now), JSON.stringify(libEyes));
    ok('小玩意页分类分好：小玩意 / 精神体 / 互动回复 / 健康提醒四组标签，十八册仍在，提醒册标题写「健康提醒」',
      lib.kinds === 18 && lib.seps.join('|') === '小玩意|精神体|互动回复|健康提醒' && /健康提醒 · 喝水/.test(lib.now), JSON.stringify(lib.seps));
    await sleep(250);
    const noWatch = await ev(`(function(){
      XZ.watchSet({on:false});
      var st=XZ.careRemindStatus('move');
      var res=XZ.careRemindTest('move');
      var pop=!!document.querySelector('.care-remind');
      XZ.watchSet({on:true});
      return {st:st,res:res,pop:pop};
    })()`);
    ok('没有联系人开着监视：不提醒且状态说明', noWatch.res === false && noWatch.pop === false && /没有联系人开着监视/.test(noWatch.st), JSON.stringify(noWatch));

    console.log('\n[7] 320 窄屏不横溢');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
    await sleep(300);
    await ev(`(function(){try{XZ.go('watch');}catch(e){} return 1;})()`);
    await until(`!!document.querySelector('.wv-tabs')`, 5000);
    await sleep(350);
    const nar = await ev(`(function(){
      var b=document.querySelector('[data-wtab="remind"]'); if(b) b.click();
      var sec=document.querySelector('[data-wtab-body="remind"]');
      return { vis: !!sec && !sec.hidden,
        sw: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth), iw: window.innerWidth,
        secSw: sec ? sec.scrollWidth : 0, secCw: sec ? sec.clientWidth : 0 };
    })()`);
    ok('320 宽：提醒页不横溢', nar.vis && nar.sw <= nar.iw + 1 && nar.secSw <= nar.secCw + 2, JSON.stringify(nar));

    console.log('\n[8] 零异常');
    ok('控制台无未捕获异常', errors.length === 0, errors.join(' | ').slice(0, 240));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error(e && e.stack || String(e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { web.server && web.server.close(); } catch (e) {}
  }
})();
