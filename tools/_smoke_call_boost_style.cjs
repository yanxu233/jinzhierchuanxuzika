/* ===========================================================
   _smoke_call_boost_style.cjs — 通话里的动静·频率档（2026-11-30）
   跑法：node tools/_smoke_call_boost_style.cjs（复用 8766 上的本项目 dev server，
        没有就自起一个；CDP，需 Chrome）

   口径（用户：「只要在通话就会增加主动发消息频率，太死板；要做多种频率，
   联系人自行选择使用哪种」）：
     S1. 解析层：出厂 boostStyle='auto'（各挑各的）；callBoostPick 懒签——
         加权随机落 data.callBoostBy[cid] 并落盘、重读不重挑、两位互不串；
         XZ.callBoostOf 按档报数（chatty 60~150/50、steady 120~300/35、quiet 240~600/20）；
         钉全局档＝大家都这档；回 auto 各回各签；怪话归 auto（反向对照）。
     S2. 按人钉档：单独设置里 boostStyle 只动这一位；关掉单独设置回跟随全局。
     S3. 真通话（带反向对照）：钉 custom＋1s/100%＝2026-11-28 旧行为，7 秒 ≥2 句；
         同一位钉 quiet 档 → 10 秒窗 0 句、记录不加行——档位真改了 boostTick 的钟。
     S4. 面板与模式中心：档位 seg 五枚、auto 说明这位挑了哪档、custom 显区间两行、
         钉 quiet 收两行；按人换档顺手开「单独设置」；钉档刷新持久；零异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8766/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-booststyle-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 393, VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = '';
      r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  const rootDir = path.join(__dirname, '..');
  let server = null;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    if (!(probe.indexOf('序字卡') >= 0 && probe.indexOf('view-chuanxun.js') >= 0)) throw new Error('not ours');
    console.log('  (复用 8766 上已有的本项目 dev server)');
  } catch (e) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(rootDir, p);
      if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
        res.writeHead(404); res.end('no'); return;
      }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(8766, '127.0.0.1', r));
    console.log('  (自起 8766 dev server)');
  }

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, '--no-proxy-server', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        var d0 = m.params && m.params.exceptionDetails; errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id;
      waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 6000)) {
        if (await ev(expr)) return true;
        await sleep(180);
      }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break;
        await sleep(250);
      }
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    /* ---------- 种：主字卡三句 ＋ 第二位联系人 ＋ 通话杂音全关 ---------- */
    await ev(`(function(){
      var g = XZ.newGroup({ name: '话', category: '主字卡' });
      XZ.addCards(g.id, ['你好呀', '今天吃了吗', '在忙什么']);
      window.__cidA = XZ.contactId();
      window.__cidB = XZ.addContact({ name: '小乙' }).id;
      XZ.callSet({ incomingEnable: false, ringMin: 1, ringMax: 1, voiceGreetProb: 0, talkEnable: false });
      /* 撤回补发与主动开口跟这套件的「零自发」窗口不同频：整场钉 0，要测它们去各自量具 */
      [window.__cidA, window.__cidB].forEach(function (cid) {
        XZ.behaviorOf(cid).rcProb = 0;
        XZ.behaviorOf(cid).asChat = { on: false, pct: 0, minMin: 1, maxMin: 10, minN: 1, maxN: 2, grpPct: 0 };
      });
      window.__asNight = XZ.nightOn; XZ.nightOn = function(){ return false; };
      localStorage.setItem('__bsCids', JSON.stringify({ a: window.__cidA, b: window.__cidB }));   /* nav 会清 window 全局，cid 走 localStorage 带过去 */
      XZ.save();
      return 1;
    })()`);
    /* 刷新后回种：cidA＝首位联系人、cidB＝「小乙」 */
    const reseed = () => ev(`(function(){
      var c = JSON.parse(localStorage.getItem('__bsCids') || '{}');
      window.__cidA = c.a || XZ.contactId();
      window.__cidB = c.b || (XZ.data.contacts || []).filter(function(x){return x && x.name === '小乙';})[0].id;
      return 1;
    })()`);

    /* ===================== S1. 解析层 ===================== */
    console.log('  -- S1. 解析层：出厂 auto、懒签、按档报数 --');
    await ev(`XZ.callReset()`);
    ok('出厂 boostStyle=auto（各挑各的）', await ev(`XZ.callCfg().boostStyle === 'auto'`));
    ok('全局视角 auto：callBoostOf 报「各挑各的」', await ev(`(function(){
      var b = XZ.callBoostOf();
      return b.style === 'auto' && b.name === '各挑各的';
    })()`));
    /* 懒签：钉死骰子看落哪档、落盘、不重挑、两位互不串 */
    const picks = await ev(`(function(){
      var orig = Math.random;
      Math.random = function(){ return 0.9; };            /* 0.9 → chatty（>0.75） */
      var b1 = XZ.callBoostPick(window.__cidB);
      Math.random = function(){ return 0.1; };            /* 0.1 → steady（<0.45） */
      var a1 = XZ.callBoostPick(window.__cidA);
      var b2 = XZ.callBoostPick(window.__cidB);           /* 换种子再读：不该重挑 */
      Math.random = orig;
      return [b1, a1, b2, XZ.data.callBoostBy[window.__cidB], XZ.data.callBoostBy[window.__cidA]].join(',');
    })()`);
    ok('懒签按骰子落档、落盘、重读不重挑（chatty,steady,chatty）', picks === 'chatty,steady,chatty,chatty,steady', picks);
    ok('两位签互不串', await ev(`XZ.data.callBoostBy[window.__cidA] !== XZ.data.callBoostBy[window.__cidB]`));
    const nums = await ev(`(function(){
      var b = XZ.callBoostOf(window.__cidB), a = XZ.callBoostOf(window.__cidA);
      return [b.style, b.min, b.max, b.prob, a.style, a.min, a.max, a.prob].join(',');
    })()`);
    ok('callBoostOf 按档报数（chatty 60~150/50 · steady 120~300/35）', nums === 'chatty,60,150,50,steady,120,300,35', nums);
    /* 刷新持久：签跟着存档走 */
    await nav();
    await reseed();
    ok('签刷新持久、不重挑', await ev(`(function(){
      return XZ.data.callBoostBy[window.__cidB] === 'chatty' &&
             XZ.callBoostOf(window.__cidB).style === 'chatty' &&
             XZ.callBoostOf(window.__cidA).style === 'steady';
    })()`));
    /* 钉全局档＝大家都这档；回 auto 各回各签 */
    await ev(`XZ.callSet({ boostStyle: 'quiet' })`);
    ok('钉全局 quiet：两位都安静档（240~600/20）', await ev(`(function(){
      var a = XZ.callBoostOf(window.__cidA), b = XZ.callBoostOf(window.__cidB);
      return a.style === 'quiet' && b.style === 'quiet' && a.min === 240 && a.max === 600 && a.prob === 20;
    })()`));
    await ev(`XZ.callSet({ boostStyle: 'auto' })`);
    ok('回 auto：各回自己挑的档', await ev(`(function(){
      return XZ.callBoostOf(window.__cidA).style === 'steady' &&
             XZ.callBoostOf(window.__cidB).style === 'chatty';
    })()`));
    /* 反向对照：怪话回 auto（callNorm 白名单） */
    await ev(`(function(){ XZ.data.settings.call.boostStyle = '怪话'; XZ.callCfg(); return 1; })()`);
    ok('怪话 boostStyle 归 auto（反向对照）', await ev(`XZ.callCfg().boostStyle === 'auto'`));

    /* ===================== S2. 按人钉档 ===================== */
    console.log('  -- S2. 按人钉档只动这一位 --');
    const pinB = await ev(`(function(){
      XZ.callOwnSet(window.__cidB, true);
      XZ.callSet({ boostStyle: 'quiet' }, window.__cidB);
      return [XZ.callBoostOf(window.__cidB).style, XZ.callBoostOf(window.__cidA).style].join(',');
    })()`);
    ok('小乙钉 quiet 只动小乙，甲照旧自己签', pinB === 'quiet,steady', pinB);
    const unpinB = await ev(`(function(){
      XZ.callSet({ boostStyle: 'auto' }, window.__cidB);
      XZ.callOwnSet(window.__cidB, false);
      return [XZ.callBoostOf(window.__cidB).style, XZ.callOwn(window.__cidB)].join(',');
    })()`);
    ok('小乙回 auto＋关单独设置＝跟随全局', unpinB === 'chatty,false', unpinB);

    /* ===================== S3. 真通话：档位真改了那口钟（带反向对照） ===================== */
    console.log('  -- S3. 真通话：custom＝旧行为基线，quiet 档零自发 --');
    /* 反向基线：钉 custom＋1s/100%＝2026-11-28 的数值口径，7 秒里必须 ≥2 句 */
    await ev(`XZ.callSet({ chatMode: 'boost', boostStyle: 'custom', boostMin: 1, boostMax: 1, boostProb: 100, answerProb: 100, rejectProb: 0, missProb: 0, busyProb: 0, voiceGreetProb: 0, talkEnable: false, incomingEnable: false, ringMin: 1, ringMax: 1 })`);
    ok('custom 档 callBoostOf 报数值（1~1/100）', await ev(`(function(){
      var b = XZ.callBoostOf(window.__cidA);
      return b.style === 'custom' && b.min === 1 && b.max === 1 && b.prob === 100;
    })()`));
    await ev(`window.__t0 = Date.now(); XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    ok('custom 基线：7 秒 ≥2 句（＝旧数值口径没被改坏）', await until(`(function(){
      var ms = XZ.data.chats[window.__cidA].msgs;
      return ms.filter(function(m){return m.from==='ta' && m.t>window.__t0;}).length >= 2;
    })()`, 7000));
    ok('记录照旧留底', await ev(`(function(){
      var r = (XZ.data.calls || [])[XZ.data.calls.length - 1];
      return (r.lines || []).length >= 2;
    })()`));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);

    /* 正向：同一位钉 quiet 档（240~600s/20%）→ 10 秒窗 0 句、记录不加行 */
    await ev(`(function(){
      XZ.callOwnSet(window.__cidA, true);
      XZ.callSet({ boostStyle: 'quiet' }, window.__cidA);
      return XZ.callBoostOf(window.__cidA).style;
    })()`);
    ok('甲钉 quiet：callBoostOf 报 240~600/20', await ev(`(function(){
      var b = XZ.callBoostOf(window.__cidA);
      return b.style === 'quiet' && b.min === 240 && b.prob === 20;
    })()`));
    await ev(`window.__t1 = Date.now(); XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    await sleep(2000);   /* 等问候那一拍彻底过去（问候概率已钉 0，这里只是稳） */
    ok('quiet 档：接通后 10 秒 0 句（档位真接管了钟）', await until(`(function(){
      var ms = XZ.data.chats[window.__cidA].msgs;
      return ms.filter(function(m){return m.from==='ta' && m.t>window.__t1;}).length === 0;
    })()`, 10000));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    /* 这一通自己的记录一行没加（问候钉 0、增频被 quiet 档压住）＝记录不加行的正向对照 */
    ok('quiet 档这一通的记录 0 行', await ev(`(function(){
      var r = (XZ.data.calls || [])[XZ.data.calls.length - 1];
      return (r.lines || []).length === 0;
    })()`));

    /* ===================== S4. 面板与模式中心 ===================== */
    console.log('  -- S4. 设置面板与模式中心 --');
    await ev(`(function(){ XZ.callReset(); XZ.callOwnSet(window.__cidA, false); XZ.callSet({ chatMode: 'boost' }); return 1; })()`);   /* 回出厂：auto；出厂默认 decor 不显示频率档，这里钉说话档看频率档 */
    await ev(`XZ.openCallSettings()`);
    ok('档位 seg 在（五枚）', await until(`(function(){
      var s = document.querySelector('#ckBoostStyle');
      return !!s && s.querySelectorAll('button').length === 5;
    })()`, 3000));
    ok('出厂选中 auto，全局说明提「各挑各的」', await ev(`(function(){
      var on = document.querySelector('#ckBoostStyle button.on');
      var hint = Array.prototype.map.call(document.querySelectorAll('.hint'), function(p){return p.textContent;}).join(' ');
      return on && on.dataset.s === 'auto' && hint.indexOf('自己挑') >= 0 && !document.querySelector('#ck_boostMin');
    })()`));
    /* 全局钉 quiet：说明变钉档、区间两行收起 */
    await ev(`(function(){var b=document.querySelector('#ckBoostStyle button[data-s="quiet"]'); if(b) b.click(); return 1;})()`);
    ok('全局钉 quiet：hint 报档名、区间两行收起', await ev(`(function(){
      var hint = Array.prototype.map.call(document.querySelectorAll('.hint'), function(p){return p.textContent;}).join(' ');
      return XZ.callCfg().boostStyle === 'quiet' && hint.indexOf('安静') >= 0 && !document.querySelector('#ck_boostMin');
    })()`));
    /* 切 custom：区间两行回来 */
    await ev(`(function(){var b=document.querySelector('#ckBoostStyle button[data-s="custom"]'); if(b) b.click(); return 1;})()`);
    ok('切自定义：区间/几率两行回来（旧口径入口还在）', await ev(`XZ.callCfg().boostStyle === 'custom' && !!document.querySelector('#ck_boostMin') && !!document.querySelector('#ck_boostProb')`));
    /* 按人：先把全局回 auto（上面刚钉过 custom），再切到甲看「这位挑了哪档」 */
    await ev(`(function(){ XZ.callSet({ boostStyle: 'auto' }); return 1; })()`);
    await ev(`(function(){var b=document.querySelector('#ckScope button[data-scope="' + window.__cidA + '"]'); if(b) b.click(); return 1;})()`);
    ok('甲的视角：auto 说明他自己挑的档', await ev(`(function(){
      var hint = Array.prototype.map.call(document.querySelectorAll('.hint'), function(p){return p.textContent;}).join(' ');
      return hint.indexOf('自己挑了') >= 0 && !XZ.callOwn(window.__cidA);
    })()`));
    await ev(`(function(){var b=document.querySelector('#ckBoostStyle button[data-s="chatty"]'); if(b) b.click(); return 1;})()`);
    ok('给甲点「话痨」＝顺手开单独设置并钉上', await ev(`(function(){
      var hint = Array.prototype.map.call(document.querySelectorAll('.hint'), function(p){return p.textContent;}).join(' ');
      return XZ.callOwn(window.__cidA) && XZ.callCfg(window.__cidA).boostStyle === 'chatty' && hint.indexOf('话痨') >= 0;
    })()`));
    ok('乙没被带着动（仍跟随全局 auto）', await ev(`XZ.callCfg(window.__cidB).boostStyle === 'auto' && !XZ.callOwn(window.__cidB)`));
    await ev(`(function(){var x=document.querySelector('.sheet .sheet-back, .sheet-full .sheet-back'); if(x) x.click(); return 1;})()`);
    await sleep(300);
    /* 钉档刷新持久 */
    await nav();
    await reseed();
    ok('钉档刷新持久（甲 chatty、全局 auto）', await ev(`(function(){
      return XZ.callCfg(window.__cidA).boostStyle === 'chatty' && XZ.callCfg().boostStyle === 'auto';
    })()`));
    /* 「模式」页签退场（2026-12-01）后，档位说法只剩通话设置 seg 一处入口：
       钉 quiet 时核「安静」这词还在账上（XZ.CALL_BOOST_STYLES），行为页照常开出。 */
    await ev(`(function(){ XZ.callSet({ boostStyle: 'quiet' }); return 1; })()`);
    await ev(`XZ.openTaPanel()`);
    ok('回复设置开出', await until(`!!document.querySelector('.pcard')`, 3000));
    ok('「模式」页签已删干净', await ev(`!document.querySelector('#pcTabs') && !document.querySelector('[data-ptab="modes"]')`));
    ok('钉档「安静」的说法还在账上', await ev(`(function(){
      var s = XZ.CALL_BOOST_STYLES && XZ.CALL_BOOST_STYLES.quiet;
      return !!s && s.name.indexOf('安静') >= 0;
    })()`));
    await ev(`(function(){var x=document.querySelector('.sheet .sheet-back, .sheet-full .sheet-back'); if(x) x.click(); return 1;})()`);
    await sleep(300);

    ok('全程零异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\\n结果：' + pass + ' ok / ' + fail + ' FAIL');
    if (server) server.close();
    chrome.kill();
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.error('量具崩了：', e && e.message || e);
    if (errors.length) console.error('页面异常：', errors.slice(0, 5).join('\n'));
    if (server) server.close();
    try { chrome.kill(); } catch (e2) {}
    process.exit(2);
  }
})();
