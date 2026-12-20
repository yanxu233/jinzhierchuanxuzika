/* ===========================================================
   _smoke_care_remind.cjs — 监视 · 健康提醒（起来活动 / 喝水 / 吃饭）（2026-12-20）
   跑法：node tools/_smoke_care_remind.cjs（自起临时端口；XZ_SERVE=dist 量产物）

   用户口径：
   「关于监视的功能，还需要添加联系人，提醒用户起来活动活动。提醒喝水，提醒用户吃饭。
     并且相关文案可以在字卡库里自行添加，但是也有系统预设字卡」

   守这些事：
     ① 静态：SEED_TOY 三册（move/water/meal）＋ core TOY_KINDS/NAMES ＋ care.js 提醒判定＋
        watch.js 提醒页签 ＋ app.js 字卡库占位 ＋ CSS v478 ＋ 英译；
     ② 出厂：settings.care.remind 默认开关/间隔/饭点；字卡库三册系统预设可抽；
     ③ 页面：监视七枚页签 · 提醒页签三张卡 · 改间隔/饭点/开关落账与夹值 · 去改文案直达；
     ④ 提醒：联系人署名 + 字卡库文案弹层 + 聊天系统消息；知道了 / 过 10 分钟再说；
        自定义文案（我的添加）能抽到；固定时刻自动投递、不重复、不打扰时段不响；
        没有监视者时不提醒；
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
  ok('SEED_TOY 含 move/water/meal 三册', ['move', 'water', 'meal'].every(k =>
    new RegExp('\\b' + k + ':\\s*\\[').test(seed)) && /toy-mv-stretch/.test(seed) && /toy-wt-now/.test(seed) && /toy-ml-ontime/.test(seed));
  ok('core: TOY_KINDS 八册 + TOY_NAMES', /TOY_KINDS = \['heart', 'paper', 'bubble', 'fire', 'rua', 'move', 'water', 'meal'\]/.test(core) &&
    /move: '起来活动', water: '喝水', meal: '吃饭'/.test(core) && /toy: \{ heart: \[\], paper: \[\], bubble: \[\], fire: \[\], rua: \[\], move: \[\], water: \[\], meal: \[\] \}/.test(core));
  ok('care.js: 提醒配置/随机判定/冷却上限/时段/派发/弹层齐', /remind: \{/.test(care) && /XZ\.careRemindTest = function/.test(care) &&
    /XZ\.careRemindTick = function/.test(care) && /XZ\.careRemindStatus = function/.test(care) &&
    /' 提醒你：'/.test(care) && /careRemind: 1/.test(care) && /care-remind/.test(care) && /toyPick\(kind, by\)/.test(care) &&
    /gapMin: num\(rmv\.gapMin, 1, 360, 10\)/.test(care) && /pct: num\(rmv\.pct, 0, 100, 25\)/.test(care) &&
    /coolMin: num\(rmv\.coolMin, 0, 240, 25\)/.test(care) && /dailyMax: num\(rmv\.dailyMax, 0, 99, 16\)/.test(care) &&
    /gapMin: num\(rwt\.gapMin, 1, 360, 8\)/.test(care) && /pct: num\(rwt\.pct, 0, 100, 25\)/.test(care) &&
    /coolMin: num\(rwt\.coolMin, 0, 240, 25\)/.test(care) && /dailyMax: num\(rwt\.dailyMax, 0, 99, 12\)/.test(care) &&
    /breakfastFrom: timeNorm/.test(care) && /lunchTo: timeNorm/.test(care) && /gapMin: num\(rml\.gapMin, 1, 60, 4\)/.test(care) &&
    /pct: num\(rml\.pct, 0, 100, 2\)/.test(care) && /remindInWin/.test(care) &&
    /roll\(\) \* 100 >= kc\.pct/.test(care) && /roll\(\) \* 100 < mc\.pct/.test(care));
  ok('watch.js: 提醒页签 + 三张提醒卡 + 随机概率/冷却上限/饭点时段/去改文案', /data-wtab="remind"/.test(watch) && /function remindHTML/.test(watch) &&
    /data-wtab-body="remind"/.test(watch) && /data-remind-test="/.test(watch) && /data-remind-lib="/.test(watch) &&
    /wvRemMeal' \+ id/.test(watch) && /slotRow\('breakfast', 'B', '早饭'/.test(watch) &&
    /'Pct"/.test(watch) && /'Cool"/.test(watch) && /'Daily"/.test(watch) && /wvRemMealPct/.test(watch) && /wvRemMealGap/.test(watch) &&
    /wvRemMeal' \+ id \+ 'From"/.test(watch) && /remNumField/.test(watch) &&
    /XZ\.openToyLib\(kind\)/.test(watch) && /XZ\.careRemindTest/.test(watch));
  ok('app.js: 小玩意字卡库加入提醒三册文案提示与占位', /move: '起来活动', water: '喝水', meal: '吃饭'/.test(app) &&
    /move: '比如：坐太久了/.test(app) && /还有监视里联系人提醒你起来活动、喝水、吃饭的三册/.test(app));
  ok('CSS v478 + v481 + v482 提醒弹层/按钮/饭点时段折行/不限勾选', /v478 · 监视新增健康提醒/.test(css) && /\.care-remind\{/.test(css) &&
    /\.care-remind-card\{/.test(css) && /\.wv-rem-acts\{/.test(css) && /\.wv-rem-time\{/.test(css) &&
    /v481 · 健康提醒：饭点时段双时间输入在窄屏可折行/.test(css) && /\.wv-rem-mealrow\{/.test(css) &&
    /v482 · 健康提醒：冷却\/每日上限可一键勾「不限」/.test(css) && /\.wv-rem-unlim\{/.test(css) &&
    /\.num \.input:disabled\{/.test(css));
  ok('英译：健康提醒相关词条', /'健康提醒': 'Health reminders'/.test(lang) && /'起来活动': 'Get moving'/.test(lang) &&
    /'喝水': 'Drink water'/.test(lang) && /'吃饭': 'Eat a meal'/.test(lang));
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
    /careRemindNativeSync\(true\)/.test(care));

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
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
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
        pools:{move:XZ.toyPool('move',cid).length, water:XZ.toyPool('water',cid).length, meal:XZ.toyPool('meal',cid).length},
        names:XZ.TOY_NAMES,
        presets:{move:XZ.toyPresetGroups('move').map(function(g){return g.name;}), water:XZ.toyPresetGroups('water').length, meal:XZ.toyPresetGroups('meal').length} };
    })()`);
    ok('提醒默认值：活动每10分25%/隔25/日16 · 喝水每8分25%/隔25/日12 · 饭点时段06:30~09:30·11:00~13:30·17:00~19:30 每4分2%',
      d0.c.on === true && d0.c.move.on === true && d0.c.move.gapMin === 10 && d0.c.move.pct === 25 &&
      d0.c.move.coolMin === 25 && d0.c.move.dailyMax === 16 &&
      d0.c.water.on === true && d0.c.water.gapMin === 8 && d0.c.water.pct === 25 &&
      d0.c.water.coolMin === 25 && d0.c.water.dailyMax === 12 &&
      d0.c.meal.on === true && d0.c.meal.breakfastFrom === '06:30' && d0.c.meal.breakfastTo === '09:30' &&
      d0.c.meal.lunchFrom === '11:00' && d0.c.meal.lunchTo === '13:30' &&
      d0.c.meal.dinnerFrom === '17:00' && d0.c.meal.dinnerTo === '19:30' &&
      d0.c.meal.breakfastOn && d0.c.meal.lunchOn && d0.c.meal.dinnerOn &&
      d0.c.meal.gapMin === 4 && d0.c.meal.pct === 2, JSON.stringify(d0.c));
    ok('默认有一位监视者', d0.watchers >= 1 && d0.cid === 'c0', JSON.stringify({ watchers: d0.watchers, cid: d0.cid }));
    ok('三册系统预设都可抽（各 ≥8 句、各 2 组）', d0.pools.move >= 8 && d0.pools.water >= 8 && d0.pools.meal >= 8 &&
      d0.presets.move.length === 2 && d0.presets.water === 2 && d0.presets.meal === 2, JSON.stringify(d0.pools));
    ok('TOY_NAMES 三册名字', d0.names.move === '起来活动' && d0.names.water === '喝水' && d0.names.meal === '吃饭');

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
        mealOn:chk('#wvRemMealOn'), mealGap:v('#wvRemMealGap'), mealPct:v('#wvRemMealPct'),
        bF:v('#wvRemMealBFrom'), bT:v('#wvRemMealBTo'), lF:v('#wvRemMealLFrom'), lT:v('#wvRemMealLTo'), dF:v('#wvRemMealDFrom'), dT:v('#wvRemMealDTo'),
        bOn:chk('#wvRemMealBOn'), lOn:chk('#wvRemMealLOn'), dOn:chk('#wvRemMealDOn'),
        st:{move:(document.querySelector('#wvRemSt_move')||{}).textContent||'',water:(document.querySelector('#wvRemSt_water')||{}).textContent||'',meal:(document.querySelector('#wvRemSt_meal')||{}).textContent||''},
        tests:sec.querySelectorAll('[data-remind-test]').length, libs:sec.querySelectorAll('[data-remind-lib]').length };
    })()`);
    ok('提醒页三张卡（活动/喝水/吃饭）＋总开关', ui.cards.join(',') === 'move,water,meal' && ui.master === true, JSON.stringify(ui.cards));
    ok('默认值回显（活动10/25%/25/16 · 喝水8/25%/25/12 · 三顿时段06:30~09:30·11:00~13:30·17:00~19:30 · 每4分2%）',
      ui.moveOn === true && ui.waterOn === true && ui.mealOn === true &&
      ui.moveGap === '10' && ui.movePct === '25' && ui.moveCool === '25' && ui.moveDaily === '16' &&
      ui.waterGap === '8' && ui.waterPct === '25' && ui.waterCool === '25' && ui.waterDaily === '12' &&
      ui.mealGap === '4' && ui.mealPct === '2' &&
      ui.bF === '06:30' && ui.bT === '09:30' && ui.lF === '11:00' && ui.lT === '13:30' && ui.dF === '17:00' && ui.dT === '19:30' &&
      ui.bOn === true && ui.lOn === true && ui.dOn === true, JSON.stringify(ui));
    ok('默认四条限制都没勾「不限」（冷却/每日上限照常生效）',
      ui.moveCoolOff === false && ui.moveDailyOff === false && ui.waterCoolOff === false && ui.waterDailyOff === false, JSON.stringify(ui));
    ok('三张卡各有「现在提醒一次」与「去改文案」', ui.tests === 3 && ui.libs === 3);
    ok('状态行有内容', /下次检查|关着|提醒/.test(ui.st.move) && /下次检查|关着|提醒/.test(ui.st.water) &&
      /时段|下一顿|关着|过了/.test(ui.st.meal), JSON.stringify(ui.st));

    const edit = await ev(`(function(){
      function fire(id,val){var e=document.querySelector(id); if(val===undefined){ if(e.tagName==='INPUT'&&e.type==='checkbox'){e.checked=!e.checked;} } else e.value=val; e.dispatchEvent(new Event('change',{bubbles:true})); }
      fire('#wvRemWaterOn'); var off=XZ.careCfg().remind.water.on, stOff=document.querySelector('#wvRemSt_water').textContent;
      fire('#wvRemWaterOn'); var on=XZ.careCfg().remind.water.on;
      fire('#wvRemMoveGap','30'); var gap=XZ.careCfg().remind.move.gapMin;
      fire('#wvRemMoveGap','999'); var clamp=XZ.careCfg().remind.move.gapMin, shown=document.querySelector('#wvRemMoveGap').value;
      fire('#wvRemMoveGap','10');
      fire('#wvRemMovePct','35'); var pct=XZ.careCfg().remind.move.pct;
      fire('#wvRemMovePct','150'); var pctClamp=XZ.careCfg().remind.move.pct, pctShown=document.querySelector('#wvRemMovePct').value;
      fire('#wvRemMovePct','25');
      fire('#wvRemMoveCool','60'); var cool=XZ.careCfg().remind.move.coolMin;
      fire('#wvRemMoveCool','999'); var coolClamp=XZ.careCfg().remind.move.coolMin; fire('#wvRemMoveCool','25');
      fire('#wvRemMoveDaily','3'); var daily=XZ.careCfg().remind.move.dailyMax;
      fire('#wvRemMoveDaily','999'); var dailyClamp=XZ.careCfg().remind.move.dailyMax; fire('#wvRemMoveDaily','16');
      fire('#wvRemMealGap','10'); var mealGap=XZ.careCfg().remind.meal.gapMin;
      fire('#wvRemMealGap','99'); var mealGapClamp=XZ.careCfg().remind.meal.gapMin; fire('#wvRemMealGap','4');
      fire('#wvRemMealPct','55'); var mealPct=XZ.careCfg().remind.meal.pct; fire('#wvRemMealPct','2');
      fire('#wvRemMealLFrom','12:30'); var lunchFrom=XZ.careCfg().remind.meal.lunchFrom; fire('#wvRemMealLFrom','11:00');
      fire('#wvRemMealLTo','14:30'); var lunchTo=XZ.careCfg().remind.meal.lunchTo; fire('#wvRemMealLTo','13:30');
      fire('#wvRemMealLOn'); var loff=XZ.careCfg().remind.meal.lunchOn; fire('#wvRemMealLOn');
      return {off:off,on:on,stOff:stOff,gap:gap,clamp:clamp,shown:shown,pct:pct,pctClamp:pctClamp,pctShown:pctShown,
        cool:cool,coolClamp:coolClamp,daily:daily,dailyClamp:dailyClamp,mealGap:mealGap,mealGapClamp:mealGapClamp,
        mealPct:mealPct,lunchFrom:lunchFrom,lunchTo:lunchTo,loff:loff};
    })()`);
    ok('开关与数值真落账：喝水关/开、活动 30/夹360、概率35/夹100、冷却60/夹240、上限3/夹99、吃饭检查10/夹60、概率55、午饭 11:00~13:30 改 12:30~14:30、关开',
      edit.off === false && edit.on === true && /关着/.test(edit.stOff) && edit.gap === 30 &&
      edit.clamp === 360 && edit.shown === '360' && edit.pct === 35 && edit.pctClamp === 100 && edit.pctShown === '100' &&
      edit.cool === 60 && edit.coolClamp === 240 && edit.daily === 3 && edit.dailyClamp === 99 &&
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
    ok('勾「不限」＝把上限/冷却设为 0 并停用数字框；取消勾选恢复该类默认（16 / 25）',
      unl.m1 === 0 && unl.i1.d === true && unl.i1.v === '0' && unl.c1 === true &&
      unl.m2 === 16 && unl.i2.d === false && unl.c2 === false &&
      unl.w1 === 0 && unl.i3.d === true && unl.i3.v === '0' && unl.c3 === true &&
      unl.w2 === 25 && unl.i4.d === false && unl.c4 === false, JSON.stringify(unl));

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

    console.log('\n[5] 随机触发：检查间隔+概率+冷却+每日上限；饭点时段内随机掷签');
    const auto = await ev(`(function(){
      var cid=XZ.contactId();
      function closePop(){var b=document.querySelector('#careRemindOk'); if(b) b.click();}
      var missRng=function(){return 0.99;}, hitRng=function(){return 0.01;};
      // 活动：每 5 分钟检查、50% 概率、无冷却/不限次数（先关掉喝水/吃饭，免得同一拍掷中干扰计数）
      XZ.careSet({remind:{water:{on:false}, meal:{on:false}, move:{on:true,gapMin:5,pct:50,coolMin:0,dailyMax:0}}});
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
      XZ.careSet({remind:{move:{on:false}, water:{on:false}, meal:{on:true,gapMin:4,pct:2,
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
      XZ.careSet({remind:{move:{on:true,gapMin:10,pct:25,coolMin:25,dailyMax:16}, water:{on:true,gapMin:8,pct:25,coolMin:25,dailyMax:12}}});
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

    console.log('\n[5b] 进程被杀后的系统提醒：48 小时预排清单');
    const np = await ev(`(function(){
      var calls=[], old=XZ.native.scheduleReminds;
      XZ.native.scheduleReminds=function(ev){ calls.push(ev); return true; };
      XZ.careSet({remind:{on:true, move:{on:true,gapMin:60,pct:100,coolMin:0,dailyMax:5},
        water:{on:true,gapMin:60,pct:100,coolMin:0,dailyMax:5},
        meal:{on:true,gapMin:4,pct:100,breakfastFrom:'06:30',breakfastTo:'09:30',lunchFrom:'11:00',lunchTo:'13:30',dinnerFrom:'17:00',dinnerTo:'19:30'}}});
      var now=Date.now();
      var plan=XZ.careRemindNativePlan(now);
      var sorted=true; for(var i=1;i<plan.length;i++) if(plan[i].at < plan[i-1].at) sorted=false;
      var quietBad=0, kinds={};
      plan.forEach(function(e){
        var h=new Date(e.at).getHours(); if(h>=23||h<6) quietBad++;
        if(e.title.indexOf('活动')>=0) kinds.move=1;
        else if(e.title.indexOf('喝')>=0) kinds.water=1;
        else if(e.title.indexOf('吃')>=0) kinds.meal=1;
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
      XZ.careSet({remind:{on:true, move:{gapMin:10,pct:25,coolMin:25,dailyMax:16}, water:{gapMin:8,pct:25,coolMin:25,dailyMax:12}, meal:{gapMin:4,pct:2}}});
      XZ.native.scheduleReminds=old;
      return {n:plan.length, sorted:sorted, quietBad:quietBad, kinds:kinds, fields:fields,
        lastSyncN:lastSync?lastSync.length:0, lastOffN:lastOff?lastOff.length:0, planOffN:planOff.length,
        careSync:nAfterCare > nBeforeCare, avail:!!XZ.native.remindNative()};
    })()`);
    ok('预排清单：48 小时内、按时间升序、最多 100 条，含活动/喝水/吃饭，标题与署名文案齐全',
      np.n > 3 && np.n <= 100 && np.sorted && np.fields && np.kinds.move === 1 && np.kinds.water === 1 && np.kinds.meal === 1,
      JSON.stringify({ n: np.n, sorted: np.sorted, kinds: np.kinds, fields: np.fields }));
    ok('预排清单不进静默期（23:00~06:00）', np.quietBad === 0, JSON.stringify({ quietBad: np.quietBad }));
    ok('同步会把清单交给原生桥；关掉提醒后交空清单（节目取消）',
      np.lastSyncN > 0 && np.planOffN === 0 && np.lastOffN === 0,
      JSON.stringify({ lastSyncN: np.lastSyncN, planOffN: np.planOffN, lastOffN: np.lastOffN }));
    ok('监视名单/开关变化（xz:care）会立刻重排原生预排清单', np.careSync === true);
    ok('浏览器里原生预排不可用（remindNative=false）', np.avail === false);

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
    ok('小玩意页分类分好：小玩意 / 健康提醒两组标签，八册仍在，提醒册标题写「健康提醒」',
      lib.kinds === 8 && lib.seps.join('|') === '小玩意|健康提醒' && /健康提醒 · 喝水/.test(lib.now), JSON.stringify(lib.seps));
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
