/* ===========================================================
   _smoke_deco_event.cjs — 头像/昵称库改用事件驱动（2027-01-01）
   用户：「头像和昵称库的机制有问题，总是不触发；参考言字卡的才是正常的」。
   照言字卡 avatarlib：TA 说话 / 来信 / 通话攒热度 → 攒够（很少 60 / 偶尔 25 / 常换 10）
   才换，一次只换一样；夜里不换、冷却 60 分钟、一天封顶（1/2/4）；默认开；
   另留「按时间」档（minMin~maxMin 重抽、不再掷旧 pct）。
   A 源码：常量/喂口/闸/迁移/面板/设置行/CSS
   B 运行期：默认值、三种事件热度、群聊排除、三档阈值、冷却/日限/夜/关、按时间档、
             手动点选清热度、面板控件、老档迁移
   跑法：node tools/_smoke_deco_event.cjs   （XZ_SERVE=dist 跑 dist 产物）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const SRC_DIR = path.join(__dirname, '..');
const rootDir = process.env.XZ_SERVE === 'dist' ? path.join(SRC_DIR, 'dist') : SRC_DIR;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-decoev-' + Date.now());
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
  if (p === '/') p = '/index.html';
  const fp = path.join(rootDir, p);
  if (fp.indexOf(rootDir) !== 0) { res.writeHead(403); res.end(); return; }
  fs.readFile(fp, (e, buf) => {
    if (e) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
    res.end(buf);
  });
});
process.on('exit', function () {
  try { srv && srv.close(); } catch (e) {}
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(port, p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: port, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  console.log('=== 头像/昵称库事件驱动（' + (process.env.XZ_SERVE === 'dist' ? 'dist 产物' : '源码') + '） ===');
  const coreSrc = fs.readFileSync(path.join(SRC_DIR, 'js/core.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(SRC_DIR, 'js/app.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(SRC_DIR, 'css/muse-views.css'), 'utf8');

  console.log('\n[A] 源码');
  ok('A1 core：三档节奏常量（60/25/10 与 1/2/4）、热度权重 3/8/6、冷却 60 分',
    /XZ\.DECO_RATES\s*=\s*\{[\s\S]{0,260}need:\s*60,\s*max:\s*1[\s\S]{0,160}need:\s*25,\s*max:\s*2[\s\S]{0,160}need:\s*10,\s*max:\s*4/.test(coreSrc) &&
    /XZ\.DECO_HEAT_MSG\s*=\s*3/.test(coreSrc) && /XZ\.DECO_HEAT_LETTER\s*=\s*8/.test(coreSrc) &&
    /XZ\.DECO_HEAT_CALL\s*=\s*6/.test(coreSrc) && /XZ\.DECO_COOL_MS\s*=\s*60\s*\*\s*60\s*\*\s*1000/.test(coreSrc));
  const feedSrc = (coreSrc.match(/XZ\.decoFeed = function[\s\S]*?\n  \};/) || [''])[0];
  ok('A2 core：decoFeed 唯一喂口（群聊跳过/冷却不攒/头像与美化两本各喂）+ decoCharged 走 decoLedgerOf 看项记账',
    /c\.kind === 'group'/.test(feedSrc) &&
    /now - d\.last < XZ\.DECO_COOL_MS/.test(feedSrc) && /d\.heat = Math\.min\(999/.test(feedSrc) &&
    /d\.look/.test(feedSrc) && /now - lk\.last < XZ\.DECO_COOL_MS/.test(feedSrc) &&
    /decoPickable\(d, XZ\.DECO_LOOK_ITEMS\)/.test(feedSrc) &&
    /function decoCharged[\s\S]{0,500}decoLedgerOf\(d, item\)[\s\S]{0,400}o\.dayN\s*=\s*\(Number\(o\.dayN\) \|\| 0\) \+ 1/.test(coreSrc));
  ok('A3 core：decoTick 事件档六道闸（off/night/cool/empty/daily/heat）+ 按时间档重排',
    /XZ\.decoTick\s*=\s*function[\s\S]{0,3400}reason = res\.reason \|\| 'off'[\s\S]{0,1200}reason = res\.reason \|\| 'cool'[\s\S]{0,1200}reason = res\.reason \|\| 'empty'[\s\S]{0,900}reason = res\.reason \|\| 'daily'[\s\S]{0,500}reason = res\.reason \|\| 'heat'/.test(coreSrc) &&
    /c\.pace === 'interval'/.test(coreSrc) && /decoSetPace\s*=\s*function/.test(coreSrc));
  ok('A4 三个投递口都喂热度：push（ta 消息）· mailDeliver（来信、跳过 test）· callEnd（接通）',
    /if \(from === 'ta' && XZ\.decoFeed\)[\s\S]{0,420}m\.letter \? XZ\.DECO_HEAT_LETTER : \(m\.src \? XZ\.DECO_HEAT_MSG \+ 2 : XZ\.DECO_HEAT_MSG\)/.test(coreSrc) &&
    /if \(!opts\.test && XZ\.decoFeed\)[\s\S]{0,160}XZ\.decoFeed\(who, XZ\.DECO_HEAT_LETTER, 'letter'\)/.test(coreSrc) &&
    /if \(rec\.outcome === 'answer' && rec\.cid && XZ\.decoFeed\)[\s\S]{0,160}XZ\.decoFeed\(rec\.cid, XZ\.DECO_HEAT_CALL, 'call'\)/.test(coreSrc));
  ok('A5 core：默认放开（总闸 !== false / 逐项 !== false / perm def true）+ 老档迁移 decoEventBoot',
    /on:\s*m\.on !== false/.test(coreSrc) && /b\.on = b\.on !== false/.test(coreSrc) &&
    /id: 'deco'[\s\S]{0,180}def: true/.test(coreSrc) &&
    /function decoEventBoot[\s\S]{0,2600}FLAG = 'xz-deco-event-20270101'[\s\S]{0,2600}pace: 'event', rate: 2[\s\S]{0,1600}b\.on = true/.test(coreSrc));
  ok('A6 app：装扮面板节奏/频率/状态/说明控件 + 回复设置同步 + 抽屉同步，旧 dkPct/dPct 已撤',
    /querySelector\('#dkPace'\)/.test(appSrc) || /id="dkPace"/.test(appSrc) &&
    /id="dkRate"/.test(appSrc) && /id="dkState"/.test(appSrc) && /id="dkHint"/.test(appSrc) &&
    /XZ\.decoSetPace\(cid/.test(appSrc) && /XZ\.decoSetRate\(cid/.test(appSrc) &&
    /id="taDecoPace"/.test(appSrc) && /id="taDecoRate"/.test(appSrc) &&
    /data-k="dkPace"/.test(appSrc) && /data-k="dkRate"/.test(appSrc) &&
    !/id="dkPct"/.test(appSrc) && !/data-k="dPct"/.test(appSrc));
  ok('A7 CSS v571：节奏/频率胶囊、状态行、说明行样式都在', /v571 · 装扮\/头像昵称池：事件驱动/.test(cssSrc) &&
    /\.dk-paceb\.on/.test(cssSrc) && /\.dk-rateb\.on/.test(cssSrc) && /\.dk-state\{/.test(cssSrc) && /\.dk-hintrow\{/.test(cssSrc));
  ok('A8 core：两本账拆清——美化库随机换独立 lookOn/lookRate + d.look 账 + decoLedgerOf + 只在乎 bub/bg 的候选',
    /XZ\.DECO_AV_ITEMS\s*=\s*\['ava', 'nick', 'meAva', 'meNick'\]/.test(coreSrc) &&
    /XZ\.DECO_LOOK_ITEMS\s*=\s*\['bub', 'bg'\]/.test(coreSrc) &&
    /function decoLedgerOf[\s\S]{0,400}'bub' \|\| item === 'bg'[\s\S]{0,200}d\.look/.test(coreSrc) &&
    /lookOn:\s*m\.lookOn !== false/.test(coreSrc) && /lookRate:\s*lookRate/.test(coreSrc) &&
    /XZ\.decoSetLookOn\s*=\s*function/.test(coreSrc) && /XZ\.decoSetLookRate\s*=\s*function/.test(coreSrc) &&
    /XZ\.decoChange = function \(cid, force, only\)/.test(coreSrc) &&
    /XZ\.decoTick = function \(only\)/.test(coreSrc) && /XZ\.decoLookTick\s*=\s*function/.test(coreSrc));
  ok('A9 app：美化库那张卡（#dkLookHero/#dkLookOn/#dkLookRate/#dkLookState/#dkLookHint）与回复设置/抽屉两处入口',
    /id="dkLookHero"/.test(appSrc) && /id="dkLookOn"/.test(appSrc) && /id="dkLookRate"/.test(appSrc) &&
    /id="dkLookState"/.test(appSrc) && /id="dkLookHint"/.test(appSrc) &&
    /XZ\.decoSetLookOn\(cid/.test(appSrc) && /XZ\.decoSetLookRate\(cid/.test(appSrc) &&
    /id="taDecoLookOn"/.test(appSrc) && /id="taDecoLookRate"/.test(appSrc) &&
    /data-k="dkLookOn"/.test(appSrc) && /data-k="dkLookRate"/.test(appSrc) &&
    /v573 · 装扮权限拆两本账/.test(cssSrc));

  await new Promise((res) => { srv.listen(0, '127.0.0.1', res); });
  const PORT = srv.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });
  let ws; const errors = [];
  try {
    let CDP = 0;
    for (let i = 0; i < 80 && !CDP; i++) {
      try { CDP = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!CDP) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 60; i++) {
      try { list = await getJSON(CDP, '/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const ed = m.params && m.params.exceptionDetails || {};
        errors.push((ed.exception && (ed.exception.description || ed.exception.value)) || ed.text || 'exception');
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    const nav = async () => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_to=' + token + '#/home' });
      for (let i = 0; i < 90; i++) {
        if (await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!window.XZ.data && !!document.querySelector('.cx-nav')`)) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来');
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    console.log('\n[B] 运行期');
    const d0 = await ev(`(function(){ var c = XZ.decoCfg('c0'), d = XZ.decoOf('c0');
      return { on:c.on, pace:c.pace, rate:c.rate, lookOn:c.lookOn, lookRate:c.lookRate,
        avaOn:d.ava.on, nickOn:d.nick.on, bubOn:d.bub.on, hasLook:!!d.look, lookHeat:d.look && d.look.heat }; })()`);
    ok('B1 默认＝头像总闸开·按聊天热度·偶尔档·六项授权默认开；美化库 lookOn 开·lookRate 2·d.look 账在',
      d0 && d0.on === true && d0.pace === 'event' && d0.rate === 2 && d0.lookOn === true && d0.lookRate === 2 &&
      d0.avaOn === true && d0.nickOn === true && d0.bubOn === true && d0.hasLook === true && d0.lookHeat === 0,
      JSON.stringify(d0));
    ok('B2 热度权重常量就位（TA 3 句 ≈ 9 点、来信 8、通话 6）',
      await ev(`XZ.DECO_HEAT_MSG === 3 && XZ.DECO_HEAT_LETTER === 8 && XZ.DECO_HEAT_CALL === 6 && XZ.DECO_RATES[1].need === 60 && XZ.DECO_RATES[2].need === 25 && XZ.DECO_RATES[3].need === 10`));

    const feedMsg = await ev(`(function(){ var d = XZ.decoOf('c0'); d.heat = 0; d.last = 0; d.heatDay = '';
      XZ.push('ta', '说一句', null, 'c0');
      var h1 = d.heat;
      XZ.push('ta', '带来源', { src: 'auto' }, 'c0');
      var h2 = d.heat;
      XZ.push('system', '系统行', null, 'c0');
      XZ.push('me', '我说的', null, 'c0');
      var h3 = d.heat;
      return { h1: h1, h2: h2, h3: h3 }; })()`);
    ok('B3 TA 说话攒热度：普通 +3、带来源 +5、系统行/我发的不算',
      feedMsg && feedMsg.h1 === 3 && feedMsg.h2 === 8 && feedMsg.h3 === 8, JSON.stringify(feedMsg));

    const feedMail = await ev(`(function(){ var d = XZ.decoOf('c0'); d.heat = 0; d.last = 0;
      XZ.mailDeliver('一封信', 'proactive', { cid: 'c0' });
      var h1 = d.heat;
      XZ.mailDeliver('试一封', 'proactive', { cid: 'c0', test: true });
      var h2 = d.heat;
      return { h1: h1, h2: h2 }; })()`);
    ok('B4 来信到站 +8、试一封不算', feedMail && feedMail.h1 === 8 && feedMail.h2 === 8, JSON.stringify(feedMail));

    const feedCall = await ev(`(function(){ var d = XZ.decoOf('c0'); d.heat = 0; d.last = 0;
      XZ.callEnd({ cid: 'c0' }, 'answer', 3000);
      var h1 = d.heat;
      XZ.callEnd({ cid: 'c0' }, 'reject', 0);
      var h2 = d.heat;
      return { h1: h1, h2: h2 }; })()`);
    ok('B5 接通电话 +6、没接通的拒绝不算', feedCall && feedCall.h1 === 6 && feedCall.h2 === 6, JSON.stringify(feedCall));

    const feedGroup = await ev(`(function(){ var d = XZ.decoOf('c0');
      XZ.data.contacts.push({ id: 'gtest', kind: 'group', name: '测试群', members: ['c0'] });
      var r = XZ.decoFeed('gtest', 3, 'msg');
      var rec = XZ.data.deco.gtest;
      XZ.data.contacts.pop();
      return { r: r, rec: !!rec }; })()`);
    ok('B6 反向：群聊不攒热度（返回 0、不建账）', feedGroup && feedGroup.r === 0 && feedGroup.rec === false, JSON.stringify(feedGroup));

    /* 攒够触发：偶尔档 25 点＝9 句 */
    const trig = await ev(`(async function(){
      XZ.nightOn = function(){ return false; };
      var cid = 'c0', c = XZ.decoCfg(cid), d = XZ.decoOf(cid);
      c.on = true; c.pace = 'event'; c.rate = 2;
      d.ava.on = d.bub.on = d.bg.on = d.meAva.on = d.meNick.on = false;
      d.nick.on = true; d.nick.pool = ['热度甲', '热度乙']; d.nick.at = '';
      d.heat = 0; d.last = 0; d.day = ''; d.dayN = 0; d.nextAt = 0;
      var name0 = XZ.contactName(cid);
      for (var i = 0; i < 8; i++) XZ.push('ta', '聊' + i, null, cid);
      var h8 = d.heat;
      var n0 = XZ.chat(cid).msgs.length;
      var r8 = XZ.decoTick();
      var r9 = XZ.decoTick(); /* 8 句＝24 点还差 1 点，仍不换 */
      XZ.push('ta', '第九句', null, cid);
      var h9 = d.heat;
      var rHit = XZ.decoTick();
      var name1 = XZ.contactName(cid);
      return { h8: h8, h9: h9, r8: r8.reason, r9: r9.reason, hit: rHit.changed,
        moved: name1 !== name0, inPool: d.nick.pool.indexOf(name1) >= 0,
        heatAfter: d.heat, last: d.last > 0, dayN: d.dayN, sys: XZ.chat(cid).msgs.length - n0 };
    })()`);
    ok('B7 攒够 25 点才换：8 句不换（reason=heat）、第 9 句触发换一样并清热度/记冷却/落系统行',
      trig && trig.h8 === 24 && trig.h9 === 27 && trig.r8 === 'heat' && trig.r9 === 'heat' &&
      trig.hit === 'c0' && trig.moved === true && trig.inPool === true && trig.heatAfter === 0 &&
      trig.last === true && trig.dayN === 1 && trig.sys >= 1, JSON.stringify(trig));

    const rates = await ev(`(function(){
      var cid = 'c0', d = XZ.decoOf(cid);
      function reset(){ d.nick.at = ''; d.heat = 0; d.last = 0; d.day = ''; d.dayN = 0; }
      function cfg(){ return XZ.decoCfg(cid); }
      cfg().on = true; cfg().pace = 'event';
      cfg().rate = 3; reset(); d.heat = 9;
      var r9 = XZ.decoTick();
      var nA = XZ.contactName(cid);
      cfg().rate = 3; d.heat = 10;
      var r10 = XZ.decoTick();
      var nB = XZ.contactName(cid);
      cfg().rate = 1; reset(); d.heat = 59;
      var r59 = XZ.decoTick();
      cfg().rate = 1; d.heat = 60;
      var r60 = XZ.decoTick();
      var nC = XZ.contactName(cid);
      return { r9: r9.reason, r10: r10.changed, moved3: nA !== nB, r59: r59.reason, r60: r60.changed, moved1: nB !== nC,
        dayN: d.dayN }; })()`);
    ok('B8 三档阈值：很少 60 / 常换 10（9 不够、10 触发；59 不够、60 触发）',
      rates && rates.r9 === 'heat' && rates.r10 === 'c0' && rates.moved3 === true &&
      rates.r59 === 'heat' && rates.r60 === 'c0' && rates.moved1 === true, JSON.stringify(rates));

    const gates = await ev(`(function(){
      var cid = 'c0', d = XZ.decoOf(cid);
      function cfg(){ return XZ.decoCfg(cid); }
      XZ.nightOn = function(){ return false; };
      cfg().on = true; cfg().pace = 'event'; cfg().rate = 2;
      d.nick.pool = ['门甲', '门乙']; d.nick.at = '';
      d.heat = 999; d.last = Date.now() - 5 * 60000; d.day = ''; d.dayN = 0;
      var name0 = XZ.contactName(cid);
      var cool = XZ.decoTick();
      d.last = 0;
      var t = new Date(); var key = t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate();
      d.day = key; d.dayN = 2;
      var daily = XZ.decoTick();
      d.day = ''; d.dayN = 0;
      XZ.nightOn = function(){ return true; };
      var night = XZ.decoTick();
      var atNight = d.nextAt > Date.now();
      XZ.nightOn = function(){ return false; };
      cfg().on = false;
      var off = XZ.decoTick();
      cfg().on = true;
      var same = XZ.contactName(cid) === name0;
      return { cool: cool.reason, daily: daily.reason, night: night.reason, atNight: atNight, off: off.reason, same: same, heat: d.heat };
    })()`);
    ok('B9 反向四闸：冷却 60 分 cool · 一天 2 次上限 daily · 夜里 night · 总闸关 off，都不换不清热度',
      gates && gates.cool === 'cool' && gates.daily === 'daily' && gates.night === 'night' &&
      gates.atNight === true && gates.off === 'off' && gates.same === true && gates.heat === 999, JSON.stringify(gates));

    const iv = await ev(`(function(){
      var cid = 'c0', c = XZ.decoCfg(cid), d = XZ.decoOf(cid);
      XZ.nightOn = function(){ return false; };
      c.on = true; c.pace = 'interval'; c.minMin = 10; c.maxMin = 20; c.pct = 0;
      d.nick.pool = ['时甲', '时乙']; d.nick.at = ''; d.last = 0; d.heat = 0; d.nextAt = 0;
      var s1 = XZ.decoTick();
      var at1 = d.nextAt > Date.now();
      var name0 = XZ.contactName(cid);
      d.nextAt = Date.now() - 1000;
      var s2 = XZ.decoTick();
      var gap = (d.nextAt - Date.now()) / 60000;
      return { s1: s1.reason, at1: at1, s2: s2.changed, moved: XZ.contactName(cid) !== name0,
        ahead: d.nextAt > Date.now(), gap: Math.round(gap * 10) / 10 };
    })()`);
    ok('B10 按时间档：首拍只排期、过点换一样并重排到 [10,20] 分（无视旧 pct=0）',
      iv && iv.s1 === 'scheduled' && iv.at1 === true && iv.s2 === 'c0' && iv.moved === true &&
      iv.ahead === true && iv.gap >= 9 && iv.gap <= 21, JSON.stringify(iv));

    const man = await ev(`(async function(){
      var cid = 'c0', c = XZ.decoCfg(cid), d = XZ.decoOf(cid);
      c.pace = 'event'; d.nick.pool = ['手甲', '手乙']; d.nick.at = ''; d.heat = 55; d.last = 0;
      await XZ.decoUse(cid, 'nick', 0);
      return { heat: d.heat, last: d.last > 0, name: XZ.contactName(cid) };
    })()`);
    ok('B11 手动点池子＝现在就用：清掉攒着的热度并盖冷却时刻（言字卡同口径）',
      man && man.heat === 0 && man.last === true && man.name === '手甲', JSON.stringify(man));

    /* ===== 美化库随机换（气泡/背景）——言字卡 looklib 口径，独立账 ===== */
    const look1 = await ev(`(async function(){
      XZ.nightOn = function(){ return false; };
      var cid = 'c0', c = XZ.decoCfg(cid), d = XZ.decoOf(cid);
      c.on = false; c.lookOn = true; c.lookRate = 2;
      d.ava.on = d.nick.on = d.meAva.on = d.meNick.on = d.bg.on = false; d.bub.on = true;
      d.bub.pool = []; d.bub.at = -1; d.bub.ta = 0; d.bub.radius = 0;
      d.heat = 0; d.day = ''; d.dayN = 0; d.last = 0;
      d.look.heat = 0; d.look.day = ''; d.look.dayN = 0; d.look.last = 0; d.look.why = '';
      XZ.save();
      var ta0 = d.bub.ta, r0 = d.bub.radius;
      for (var i = 0; i < 8; i++) XZ.push('ta', '气泡聊' + i, null, cid);
      var lh8 = d.look.heat, ah8 = d.heat;
      var n0 = XZ.chat(cid).msgs.length;
      var r8 = XZ.decoTick();
      XZ.push('ta', '第九句', null, cid);
      var lh9 = d.look.heat;
      var rHit = XZ.decoTick();
      return { lh8: lh8, lh9: lh9, ah8: ah8, r8: r8.lookReason, rHit: rHit.lookChanged,
        lookHeat: d.look.heat, lookLast: d.look.last > 0, lookDayN: d.look.dayN,
        avatarLast: d.last, avatarHeat: d.heat,
        bubChanged: (d.bub.ta !== ta0 || d.bub.radius !== r0 || d.bub.at >= 0),
        sys: XZ.chat(cid).msgs.length - n0 };
    })()`);
    ok('L1 美化库独立账：TA 消息同时喂头像/美化两本；攒够 25 点第 9 句换气泡并只清 look 账，头像账原样不动',
      look1 && look1.lh8 === 24 && look1.lh9 === 27 && look1.ah8 === 24 && look1.r8 === 'heat' &&
      look1.rHit === 'c0' && look1.lookHeat === 0 && look1.lookLast === true && look1.lookDayN === 1 &&
      look1.bubChanged === true && look1.avatarLast === 0 && look1.avatarHeat > 0 && look1.sys >= 1,
      JSON.stringify(look1));

    const look2 = await ev(`(function(){
      XZ.nightOn = function(){ return false; };
      var cid = 'c0', d = XZ.decoOf(cid);
      function cfg(){ return XZ.decoCfg(cid); }
      function reset(){ d.look.heat = 999; d.look.day = ''; d.look.dayN = 0; d.look.last = 0; }
      cfg().lookOn = true; cfg().lookRate = 2; reset(); d.look.last = Date.now() - 5 * 60000;
      var cool = XZ.decoLookTick();
      reset(); var t = new Date(); var key = t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate();
      d.look.day = key; d.look.dayN = 2;
      var daily = XZ.decoLookTick();
      reset(); XZ.nightOn = function(){ return true; };
      var night = XZ.decoLookTick();
      XZ.nightOn = function(){ return false; };
      reset(); cfg().lookOn = false;
      var off = XZ.decoLookTick();
      cfg().lookOn = true;
      return { cool: cool.reason, daily: daily.reason, night: night.reason, off: off.reason };
    })()`);
    ok('L2 美化库四闸：冷却 cool · 一日 2 次上限 daily · 夜里 night · lookOn 关 off',
      look2 && look2.cool === 'cool' && look2.daily === 'daily' && look2.night === 'night' && look2.off === 'off',
      JSON.stringify(look2));

    const look3 = await ev(`(function(){
      XZ.nightOn = function(){ return false; };
      var cid = 'c0', d = XZ.decoOf(cid);
      function cfg(){ return XZ.decoCfg(cid); }
      function reset(){ d.look.heat = 0; d.look.last = 0; d.look.day = ''; d.look.dayN = 0; d.bub.at = -1; d.bub.ta = 0; d.bub.radius = 0; }
      cfg().lookOn = true; cfg().lookRate = 3; reset(); d.look.heat = 9;
      var r9 = XZ.decoLookTick();
      cfg().lookRate = 3; d.look.heat = 10;
      var r10 = XZ.decoLookTick();
      cfg().lookRate = 1; reset(); d.look.heat = 59;
      var r59 = XZ.decoLookTick();
      cfg().lookRate = 1; d.look.heat = 60;
      var r60 = XZ.decoLookTick();
      return { r9: r9.reason, r10: r10.changed, r59: r59.reason, r60: r60.changed };
    })()`);
    ok('L3 美化库三档阈值：很少 60 / 常换 10（9 不够、10 触发；59 不够、60 触发）',
      look3 && look3.r9 === 'heat' && look3.r10 === 'c0' && look3.r59 === 'heat' && look3.r60 === 'c0',
      JSON.stringify(look3));

    const look4 = await ev(`(async function(){
      var cid = 'c0', d = XZ.decoOf(cid);
      d.bub.pool = [{ n: '手选方案', css: '.msg-bubble{color:#123456}' }]; d.bub.at = -1;
      d.heat = 50; d.last = 0; d.look.heat = 40; d.look.last = 0;
      await XZ.decoUse(cid, 'bub', 0);
      var out = { lookHeat: d.look.heat, lookLast: d.look.last > 0, avHeat: d.heat, avLast: d.last };
      d.nick.pool = ['手丙', '手丁']; d.nick.at = ''; d.nick.on = true;
      d.look.heat = 33; d.look.last = 0; d.heat = 40; d.last = 0;
      await XZ.decoUse(cid, 'nick', 0);
      return Object.assign(out, { av2: d.heat, av2Last: d.last > 0, look2: d.look.heat, look2Last: d.look.last });
    })()`);
    await ev(`XZ.decoCfg('c0').on = true; XZ.save();`);
    ok('L4 手动点选也分账：点气泡清 look 账不动头像账；点昵称清头像账不动 look 账',
      look4 && look4.lookHeat === 0 && look4.lookLast === true && look4.avHeat === 50 && look4.avLast === 0 &&
      look4.av2 === 0 && look4.av2Last === true && look4.look2 === 33 && look4.look2Last === 0,
      JSON.stringify(look4));

    /* 面板控件 */
    await ev(`XZ.openDecoPanel()`);
    await sleep(600);
    const ui = await ev(`(function(){
      var root = document.querySelector('#dkWrap');
      var st = document.querySelector('#dkState'), hint = document.querySelector('#dkHint');
      var lk = document.querySelector('#dkLookHero'), lh = document.querySelector('#dkLookHint');
      var rhythm = document.querySelectorAll('#dkRate .dk-rateb').length;
      var paces = document.querySelectorAll('#dkPace [data-dk-pace]').length;
      var lookRates = document.querySelectorAll('#dkLookRate .dk-rateb').length;
      return { ok: !!root, paces: paces, rhythm: rhythm, lookRates: lookRates,
        lookHero: !!lk, lookOn: !!document.querySelector('#dkLookOn'),
        lookState: (document.querySelector('#dkLookState') || {}).textContent || '',
        lookHint: lh ? lh.textContent : '',
        state: st ? st.textContent : '', hint: hint ? hint.textContent : '',
        gapHidden: document.querySelector('#dkGap') ? document.querySelector('#dkGap').hidden : null };
    })()`);
    ok('B12 面板：头像卡两枚节奏钮+三枚频率钮+状态/说明；美化库卡三枚频率钮+开关+状态/说明',
      ui && ui.paces === 2 && ui.rhythm === 3 && /热度/.test(ui.state) && /上次/.test(ui.state) &&
      /聊够|攒够/.test(ui.hint) && /一天最多/.test(ui.hint) && ui.gapHidden === true &&
      ui.lookHero && ui.lookOn && ui.lookRates === 3 && /热度/.test(ui.lookState) && /上次/.test(ui.lookState) &&
      /气泡|背景/.test(ui.lookHint) && /聊够|攒够/.test(ui.lookHint), JSON.stringify(ui).slice(0, 380));
    await ev(`(function(){ var b = document.querySelector('#dkRate [data-dk-rate="3"]'); if (b) b.click(); return 1; })()`);
    const rRate = await ev(`XZ.decoCfg('c0').rate`);
    ok('B13 点「常换」写 rate=3 并即时更新状态说明', rRate === 3, 'rate=' + rRate);
    await ev(`(function(){ var b = document.querySelector('#dkPace [data-dk-pace="interval"]'); if (b) b.click(); return 1; })()`);
    const rPace = await ev(`({ p: XZ.decoCfg('c0').pace, gap: document.querySelector('#dkGap').hidden, rate: document.querySelector('#dkRate').hidden, state: document.querySelector('#dkState').textContent })`);
    ok('B14 切「按时间」：pace=interval、露出间隔输入、收起频率钮、状态改成「下次约…」',
      rPace && rPace.p === 'interval' && rPace.gap === false && rPace.rate === true && /下次|还没排/.test(rPace.state), JSON.stringify(rPace).slice(0, 260));
    await ev(`(function(){ var b = document.querySelector('#dkLookRate [data-dk-lookrate="3"]'); if (b) b.click(); return 1; })()`);
    const rLookRate = await ev(`XZ.decoCfg('c0').lookRate`);
    ok('B14a 点美化库卡「常换」写 lookRate=3（不动头像 rate）', rLookRate === 3 && (await ev(`XZ.decoCfg('c0').rate`)) === 3, 'lookRate=' + rLookRate);
    const rLookOn = await ev(`(function(){ var el = document.querySelector('#dkLookOn');
      var b0 = XZ.decoCfg('c0').lookOn; el.click(); var a1 = XZ.decoCfg('c0').lookOn; el.click(); var a2 = XZ.decoCfg('c0').lookOn;
      return { b0: b0, a1: a1, a2: a2 }; })()`);
    ok('B14b 美化库卡开关写 lookOn（默认开，点一下关、再点一下开）',
      rLookOn && rLookOn.b0 === true && rLookOn.a1 === false && rLookOn.a2 === true, JSON.stringify(rLookOn));
    await ev(`XZ.closeSheet()`);
    await sleep(250);

    /* 回复设置「TA 自己换装扮」行的节奏/频率下拉（与装扮页同一份账） */
    await ev(`XZ.openTaPanel()`);
    await sleep(450);
    await ev(`(function(){ var row = document.querySelector('.ta-row[data-ta="deco"]');
      var k = row && row.querySelector('.ta-k'); if (k) k.click(); return !!row; })()`);
    await sleep(250);
    const ts = await ev(`(function(){ var p = document.querySelector('#taDecoPace'), r = document.querySelector('#taDecoRate');
      var lo = document.querySelector('#taDecoLookOn'), lr = document.querySelector('#taDecoLookRate');
      var sum = document.querySelector('.ta-row[data-ta="deco"] .ta-sum');
      return { pace: !!p, rate: !!r, paceVal: p ? p.value : '', rateVal: r ? r.value : '',
        lookOn: !!lo, lookOnVal: lo ? lo.checked : null, lookRate: !!lr, lookRateVal: lr ? lr.value : '',
        sum: sum ? sum.textContent : '' }; })()`);
    ok('B15 回复设置里的「TA 自己换装扮」行有头像节奏/频率下拉 + 气泡背景开关/频率下拉，按时间档摘要写间隔',
      ts && ts.pace && ts.rate && ts.paceVal === 'interval' && ts.rateVal === '3' &&
      ts.lookOn && ts.lookOnVal === true && ts.lookRate && ts.lookRateVal === '3' &&
      /按时间/.test(ts.sum) && /10~20/.test(ts.sum) && /气泡背景/.test(ts.sum), JSON.stringify(ts));
    await ev(`(function(){ var p = document.querySelector('#taDecoPace'); p.value = 'event'; p.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
    await sleep(450);
    const ts1b = await ev(`(function(){ var c = XZ.decoCfg('c0'); var sum = document.querySelector('.ta-row[data-ta="deco"] .ta-sum');
      return { pace: c.pace, rate: c.rate, sum: sum ? sum.textContent : '' }; })()`);
    ok('B15a 下拉切回「按聊天热度」写 pace=event 且摘要改聊够几句/一天几次',
      ts1b && ts1b.pace === 'event' && ts1b.rate === 3 && /常换/.test(ts1b.sum) && /聊够/.test(ts1b.sum) && /一天最多/.test(ts1b.sum),
      JSON.stringify(ts1b));
    await ev(`(function(){ var r = document.querySelector('#taDecoRate'); r.value = '1'; r.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
    await sleep(450);
    const ts2 = await ev(`(function(){ var c = XZ.decoCfg('c0'); var sum = document.querySelector('.ta-row[data-ta="deco"] .ta-sum');
      return { rate: c.rate, sum: sum ? sum.textContent : '' }; })()`);
    ok('B15b 下拉改「很少」写进 decoCfg.rate=1 且摘要跟着变', ts2 && ts2.rate === 1 && /很少/.test(ts2.sum), JSON.stringify(ts2));
    await ev(`(function(){ var r = document.querySelector('#taDecoLookRate'); r.value = '1'; r.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
    await sleep(450);
    const ts3 = await ev(`(function(){ var c = XZ.decoCfg('c0'); var sum = document.querySelector('.ta-row[data-ta="deco"] .ta-sum');
      return { rate: c.lookRate, sum: sum ? sum.textContent : '' }; })()`);
    ok('B15c 气泡背景下拉改「很少」写 lookRate=1（不动头像 rate）', ts3 && ts3.rate === 1 && /气泡背景：很少/.test(ts3.sum), JSON.stringify(ts3));
    await ev(`(function(){ var el = document.querySelector('#taDecoLookOn'); if (el && el.checked) el.click(); return 1; })()`);
    await sleep(450);
    const ts4 = await ev(`(function(){ var c = XZ.decoCfg('c0'); var sum = document.querySelector('.ta-row[data-ta="deco"] .ta-sum');
      return { lookOn: c.lookOn, sum: sum ? sum.textContent : '' }; })()`);
    ok('B15d 气泡背景开关关掉写 lookOn=false 且摘要写「气泡背景：关」', ts4 && ts4.lookOn === false && /气泡背景：关/.test(ts4.sum), JSON.stringify(ts4));
    await ev(`(function(){ var el = document.querySelector('#taDecoLookOn'); if (el && !el.checked) el.click(); return 1; })()`);
    await sleep(300);
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    /* 老档迁移：把当前档改成旧出厂形状，清迁移记号 + 清 IDB，再导航重读 */
    await ev(`(function(){
      XZ.data.settings.deco = { on: false, pct: 40, minMin: 120, maxMin: 360 };
      XZ.data.settings.byCid = XZ.data.settings.byCid || {};
      XZ.data.settings.byCid.c0 = XZ.data.settings.byCid.c0 || {};
      XZ.data.settings.byCid.c0.deco = { on: false, pct: 40, minMin: 120, maxMin: 360 };
      var d = XZ.decoOf('c0');
      d.ava = { pool: ['旧图甲', '旧图乙'], at: '', on: false };
      d.nick = { pool: ['旧名甲', '旧名乙'], at: '', on: false };
      d.heat = 0; d.last = 0; d.day = ''; d.dayN = 0;
      XZ.save(); XZ.flush();
      localStorage.removeItem('xz-deco-event-20270101');
      return 1;
    })()`);
    try { await send('Storage.clearDataForOrigin', { origin: 'http://127.0.0.1:' + PORT, storageTypes: 'indexeddb' }); } catch (e) {}
    await sleep(150);
    await nav();
    const mig = await ev(`(function(){ var c = XZ.decoCfg('c0'), d = XZ.decoOf('c0');
      return { on: c.on, pace: c.pace, rate: c.rate, lookOn: c.lookOn, lookRate: c.lookRate,
        avaOn: d.ava.on, nickOn: d.nick.on,
        pool: d.ava.pool.join(','), flag: localStorage.getItem('xz-deco-event-20270101') }; })()`);
    ok('B16 旧出厂老档一次性迁移：总闸/美化库开关/逐项（存着的 false）放开、pace=event、rate=2、池子不丢',
      mig && mig.on === true && mig.pace === 'event' && mig.rate === 2 && mig.lookOn === true &&
      mig.lookRate === 2 && mig.avaOn === true && mig.nickOn === true &&
      mig.pool === '旧图甲,旧图乙' && mig.flag === '1', JSON.stringify(mig));

    console.log('\n[C] 异常');
    ok('C1 全程无未捕获异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL  量具中断  ' + (e && e.message || e));
  } finally {
    try { if (ws) ws.close(); } catch (e2) {}
    try { chrome.kill(); } catch (e2) {}
  }
  console.log('\n' + pass + ' PASS, ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
