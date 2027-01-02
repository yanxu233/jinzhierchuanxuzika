/* ===========================================================
   _probe_dl_drawers.cjs — 日程/状态字卡库「取卡来源抽屉」＋【图片】分类探针
   跑法：node tools/_probe_dl_drawers.cjs（自起 8776 server）

   量这些（2026-12-07 双抽屉改造）：
   1. 日程/状态两册库面板各出现两行来源开关（独立库／聊天字卡），默认独立库开、聊天字卡关。
   2. 写口 last 保护：两只全关被拦（XZ.dlSrcSet(false,false) 不落账）。
   3. 聊天字卡抽屉整句日程：一张主字卡＝一整条（cur.whole），历史落 whole。
   4. 合用掷签：两形式都会出现；某一路没货走另一路。
   5. 【图片】分类：dlAddTo('own','pic',…) 落账、dlPicPool 计数、dlRefresh 随机附图（cur.img）、
      联系人页日程条目渲染 .dl-thumb。
   6. pic 孤儿防删：同一张图挂两组，删一组图还在，删光才收走 idb 字节。
   7. 状态 miscPool 合并聊天主字卡；miscSrcSet 全关同样被拦。
   8. 日程自动更新推送：正文与配图合并成一条 kind:'dl' 卡片消息（配图挂 dlImg）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8776;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dl-drawers-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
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
    const sleepEv = async (ms) => { await sleep(ms); };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const navToken = String(Date.now()) + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }

    const openLib = async (tab) => {
      await ev(`XZ.openCardLib(${JSON.stringify(tab)})`);
      for (let i = 0; i < 40; i++) {
        if (await ev(`!!document.querySelector('.sheet-full')`)) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('字卡库面板没开');
    };
    const closeLib = async () => { await ev(`(function(){var b=document.querySelector('.sheet-full .sheet-x, .sheet-full [data-act="close"], .sheet-x');if(b){b.click();return true;}return false;})()`); await sleep(260); };

    /* 种一张聊天主字卡（公用书），当整句日程与状态合用的卡源 */
    await ev(`(function(){
      XZ.groups().push({ id:'g_probe', name:'探针组', category:'主字卡', scope:'public', contactId:'',
        off:false, offCards:[], offFor:[], ask:false, theme:'', private:false, cards:['探针整句日程甲'] });
      XZ.touch();
      return true;
    })()`);

    /* -- 1. 日程册：两行来源开关在位，默认口径 -- */
    await openLib('dl');
    ok('日程册有来源开关区：独立库／聊天字卡两行',
      await ev(`(function(){
        var box = document.querySelector('#dlDrawerBox');
        if (!box) return false;
        var rows = box.querySelectorAll('[data-d]');
        return rows.length === 2 && !!box.querySelector('[data-d="own"]') && !!box.querySelector('[data-d="chat"]');
      })()`));
    ok('默认：独立库开、聊天字卡关（面板与存档同口径）',
      await ev(`(function(){
        var s = XZ.dlSrcOf();
        var own = document.querySelector('#dlDrawerBox [data-d="own"]');
        var chat = document.querySelector('#dlDrawerBox [data-d="chat"]');
        return s.useOwn === true && s.useChat === false &&
          own.classList.contains('on') && !chat.classList.contains('on');
      })()`));
    ok('开关行带可抽张数（独立库≥71、聊天字卡≥1）',
      await ev(`(function(){
        var own = Number((document.querySelector('#dlDrawerBox [data-d="own"] i')||{}).textContent||0);
        var chat = Number((document.querySelector('#dlDrawerBox [data-d="chat"] i')||{textContent:0}).textContent||0);
        return own >= 71 && chat >= 1;
      })()`));

    /* -- 2. last 保护 + 开关落账 -- */
    ok('全关被拦：XZ.dlSrcSet(false,false) 不落账',
      await ev(`(function(){
        var r = XZ.dlSrcSet(false, false);
        var s = XZ.dlSrcOf();
        return r.ok === false && r.why === 'last' && (s.useOwn || s.useChat);
      })()`));
    await ev(`document.querySelector('#dlDrawerBox [data-d="chat"]').click()`);
    ok('点「聊天字卡」行：useChat 落账、面板亮起',
      await ev(`XZ.dlSrcOf().useChat === true && document.querySelector('#dlDrawerBox [data-d="chat"]').classList.contains('on')`));

    /* -- 3. 整句日程（只开聊天字卡） -- */
    await ev(`XZ.dlSrcSet(false, true)`);
    await ev(`XZ.dlRefresh('c0', false)`);
    ok('只开聊天字卡：日程整句抽（cur.whole＝那张卡）',
      await ev(`(function(){
        var cur = XZ.dlOf('c0');
        return !!cur.whole && !cur.place && !cur.action && !cur.msg;
      })()`));
    ok('整句日程落历史（log 带 whole）',
      await ev(`(function(){
        var log = XZ.data.dailylife.c0.log || [];
        var last = log[log.length - 1];
        return !!last && last.whole === '探针整句日程甲';
      })()`));

    /* -- 4. 合用掷签：两形式都出现；只开独立库时不再强制三类齐（2027-01-02 灵活形态） -- */
    await ev(`XZ.dlSrcSet(true, true)`);
    ok('合用：整句与独立库拼句都会出现',
      await ev(`(function(){
        var whole = 0, own = 0;
        for (var i = 0; i < 200; i++) {
          var g = XZ.dlGen('c0', null);
          if (g.whole) whole++; else if (g.place || g.action || g.msg) own++;
        }
        return whole > 0 && own > 0;
      })()`));
    await ev(`XZ.dlSrcSet(true, false)`);
    ok('只开独立库：不出整句；每次抽 1~3 类，1/2/3 类都会出现（不一定三类齐）',
      await ev(`(function(){
        var counts = { 1:0, 2:0, 3:0 };
        for (var i = 0; i < 300; i++) {
          var g = XZ.dlGen('c0', null);
          if (g.whole || ('pic' in g)) return false;
          var n = (g.place ? 1 : 0) + (g.action ? 1 : 0) + (g.msg ? 1 : 0);
          if (!n) return false;
          counts[n] = (counts[n] || 0) + 1;
        }
        return counts[1] > 0 && counts[2] > 0 && counts[3] > 0;
      })()`));

    /* -- 5.【图片】分类：落账、附图、面板渲染 -- */
    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    await ev(`XZ.dlAddTo('own', 'pic', '', ${JSON.stringify(tinyPng)}, 'c0')`);
    ok('【图片】分类落账：dlPicPool 计 1',
      await ev(`XZ.dlPicPool('c0').length === 1 && XZ.dlPoolOf('pic','c0').length === 1`));
    ok('图片不参与拼句：dlGen 不返回 pic 键，有卡时照常出文字',
      await ev(`(function(){
        for (var i = 0; i < 30; i++) {
          var g = XZ.dlGen('c0', null);
          if (g.whole || ('pic' in g) || !(g.place || g.action || g.msg)) return false;
        }
        return true;
      })()`));
    await ev(`XZ.dlRefresh('c0', false)`);
    ok('抽日程随机附图（cur.img 落账、历史同步）',
      await ev(`(function(){
        var cur = XZ.dlOf('c0');
        var log = XZ.data.dailylife.c0.log || [];
        var last = log[log.length - 1];
        return cur.img === ${JSON.stringify(tinyPng)} && last.img === ${JSON.stringify(tinyPng)};
      })()`));

    /* 联系人页日程条目渲染缩略图 */
    await closeLib();
    await ev(`XZ.openProfile()`);
    for (let i = 0; i < 40; i++) { if (await ev(`!!document.querySelector('.pfpage')`)) break; await sleep(150); }
    await sleep(400);
    ok('主页日程条目渲染 .dl-thumb 缩略图',
      await ev(`!!document.querySelector('.pfpage #dlHist .dl-item .dl-thumb img')`));

    /* -- 8. 自动更新推送：正文＋图片两条（media 只认 idb 钥匙，先用真 idb 图） -- */
    await ev(`XZ.idbSet('probe-img', ${JSON.stringify(tinyPng)}).then(function(){ return true; })`);
    await ev(`XZ.dlAddTo('own', 'pic', '', 'idb:probe-img', 'c0')`);
    ok('带图日程推送：文字与配图合并成一条 kind:dl 卡（dlImg＝probe-img，不再另推 image）',
      await ev(`(function(){
        var d = XZ.data.dailylife.c0;
        /* 池里此时有内联 tinyPng 与 idb:probe-img 两张：先摘掉内联那张，
           池里只剩 idb 图，两次刷新都必带 idb 图。 */
        var gs = XZ.dlGroups('own', 'pic', 'c0');
        for (var i = 0; i < gs.length; i++) {
          var at = gs[i].cards.indexOf(${JSON.stringify(tinyPng)});
          if (at >= 0) { XZ.dlDelAt('own', 'pic', gs[i].id, at, 'c0'); break; }
        }
        XZ.dlRefresh('c0', false);
        if (!XZ.isIdbKey(d.cur.img)) return 'notIdb:' + d.cur.img;
        var oldPct = XZ.DL_PUSH_PCT;
        XZ.DL_PUSH_PCT = 100;
        var before = XZ.chat('c0').msgs.length;
        XZ.dlRefresh('c0', true);
        XZ.DL_PUSH_PCT = oldPct;
        var msgs = XZ.chat('c0').msgs.slice(before);
        var dl = msgs.filter(function (m) { return m.kind === 'dl' && m.text && m.text.indexOf('更新了一条日程') >= 0; });
        var img = msgs.filter(function (m) { return m.kind === 'image'; });
        return dl.length === 1 && dl[0].dlImg === 'probe-img' && img.length === 0;
      })()`));

    /* -- 6. pic 孤儿防删（真 idb 钥匙：同一张图挂 pub/own 两册） -- */
    await ev(`(function(){
      var d = XZ.data.dailylife.c0;
      /* 日程条目上的 img 钉回内联图，别替 probe-img 挡扫 */
      d.cur.img = ${JSON.stringify(tinyPng)};
      (d.log || []).forEach(function (x) { if (x && x.img === 'idb:probe-img') x.img = ${JSON.stringify(tinyPng)}; });
      XZ.touch();
      return true;
    })()`);
    await ev(`XZ.dlAddTo('pub', 'pic', '', 'idb:probe-img', 'c0')`);
    ok('同一张图挂两册：删一处，图还在本机',
      await ev(`(function(){
        function delRef(book) {
          var gs = XZ.dlGroups(book, 'pic', 'c0');
          for (var i = 0; i < gs.length; i++) {
            var at = gs[i].cards.indexOf('idb:probe-img');
            if (at >= 0) return XZ.dlDelAt(book, 'pic', gs[i].id, at, 'c0');
          }
          return false;
        }
        return delRef('own');
      })()`));
    await sleepEv(300);
    ok('…删掉 own 那份后 idb 还在（pub 那份挡着）',
      await ev(`XZ.idbGet('probe-img').then(function (v) { return !!v; })`));
    ok('两处都删光：idb 字节被收走（无孤儿）',
      await ev(`(function(){
        var gs = XZ.dlGroups('pub', 'pic', 'c0');
        for (var i = 0; i < gs.length; i++) {
          var at = gs[i].cards.indexOf('idb:probe-img');
          if (at >= 0) return XZ.dlDelAt('pub', 'pic', gs[i].id, at, 'c0');
        }
        return false;
      })()`));
    await sleepEv(300);
    ok('…两处都删光后 idbGet 已取不到',
      await ev(`XZ.idbGet('probe-img').then(function (v) { return !v; })`));

    /* -- 7. 状态册：来源开关在位、miscPool 合并聊天主字卡 -- */
    await closeLib();
    await openLib('status');
    ok('状态册有来源开关区：两行在位',
      await ev(`(function(){
        var box = document.querySelector('#stgDrawerBox');
        return !!box && box.querySelectorAll('[data-d]').length === 2;
      })()`));
    ok('miscSrcSet 全关同样被拦',
      await ev(`(function(){
        var r = XZ.miscSrcSet(false, false);
        return r.ok === false && r.why === 'last';
      })()`));
    await ev(`XZ.miscSrcSet(true, true)`);
    ok('状态开聊天字卡：miscPool 混进聊天主字卡',
      await ev(`XZ.miscPool('status', 'c0').indexOf('探针整句日程甲') >= 0`));
    ok('rollStatus 能抽到聊天字卡那句',
      await ev(`(function(){
        for (var i = 0; i < 200; i++) {
          if (XZ.rollStatus('c0') === '探针整句日程甲') return true;
        }
        return false;
      })()`));
    await ev(`XZ.miscSrcSet(true, false)`);
    ok('状态关掉聊天字卡：池子回到独立库口径',
      await ev(`XZ.miscPool('status', 'c0').indexOf('探针整句日程甲') < 0`));

    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  } catch (e) {
    fail++;
    console.error('PROBE ERROR:', e && e.message);
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
