/* ===========================================================
   _smoke_daily_draw.cjs — 今日留言的取卡（2026-12-04 用户口径）
   跑法：node tools/_smoke_daily_draw.cjs（自起 8797 server）

   量这些：
   1. 今天那句是 5~10 张字卡拼的，卡与卡之间**固定空一格**；
   2. 只从「主字卡／颜文字／emoji」三类取——「表情包」组的句子必须抽不到；
   3. 三本书（大众／公用／专属）都进池；
   4. 占比按人存、归一化到 100：设 100% 只出那一本，设 50/50/50 合成 33/33/34；
   5. 某本没货时份额让给其它本（把大众那本清空，仍能抽出 5~10 张且不空）；
   6. 字卡库页有「TA 取卡」那行；点开三条滑杆，拖一本另外两本按比例分、合计恒 100。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8797;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-draw-' + Date.now());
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
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'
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
    const page = (list || []).find(t => t.type === 'page' && /127\.0\.0\.1:8797/.test(t.url || '')) ||
      (list || []).find(t => t.type === 'page');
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
      if (r.error) throw new Error('CDP ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) { await sleep(400); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    console.log('\n=== 今日留言取卡 ===');
    await nav();
    await send('Page.navigate', { url: BASE.replace('index.html', 'favicon.ico') });
    await sleep(250);
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      raw.ver = 6;
      raw.contacts = [{ id: 'c0', name: '宝宝', sign: '', avatar: '', status: '' }];
      raw.activeChat = 'c0';
      raw.dailyByCid = {}; raw.dailyLogByCid = {}; raw.settings = {};
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav();
    /* 三本书各一组，类别错开；另加一组「表情包」当反向干扰 */
    await ev(`(function(){
      var a = XZ.newGroup({ name: 'M组', category: '主字卡', scope: 'mass' });
      XZ.addCards(a.id, ['M一', 'M二', 'M三', 'M四']);
      var b = XZ.newGroup({ name: 'P组', category: '颜文字', scope: 'public' });
      XZ.addCards(b.id, ['P一', 'P二', 'P三', 'P四']);
      var c = XZ.newGroup({ name: 'O组', category: 'emoji', scope: 'own', contactId: 'c0' });
      XZ.addCards(c.id, ['O一', 'O二', 'O三', 'O四']);
      var d = XZ.newGroup({ name: '图组', category: '表情包', scope: 'public' });
      XZ.addCards(d.id, ['E一', 'E二']);
      XZ.flush();
      return XZ.groups().length;
    })()`);

    const draw1 = await ev(`XZ.dailyDraw('c0')`);
    const parts1 = String(draw1 || '').split(' ').filter(Boolean);
    ok('今天那句是 5~10 张字卡拼的', parts1.length >= 5 && parts1.length <= 10, '实际 ' + parts1.length + ' 张');
    ok('卡与卡之间是空格（没有标点粘在一起）', !/[，。！？…—]/.test(String(draw1)));
    ok('不含「表情包」那组的卡（只认主字卡/颜文字/emoji）',
      await ev(`(function(){
        for (var i = 0; i < 20; i++) {
          var s = XZ.dailyDraw('c0');
          if (/E[一二]/.test(s)) return false;
        }
        return true;
      })()`));
    ok('默认占比下三本书都参与（多抽几次能同时见到 M/P/O）',
      await ev(`(function(){
        var seen = { M:0, P:0, O:0 };
        for (var i = 0; i < 12; i++) {
          XZ.dailyDraw('c0').split(' ').forEach(function(w){
            if (/^M/.test(w)) seen.M = 1;
            if (/^P/.test(w)) seen.P = 1;
            if (/^O/.test(w)) seen.O = 1;
          });
        }
        return seen.M && seen.P && seen.O;
      })()`));

    ok('占比归一化：50/50/50 → 33/33/34（合计 100）',
      await ev(`(function(){
        var v = XZ.bookPctSet('c0', { mass: 50, public: 50, own: 50 });
        return v.mass + v.public + v.own === 100 && v.mass === 33 && v.own === 34;
      })()`));
    ok('全 0 时回到出厂 34/33/33',
      await ev(`(function(){
        var v = XZ.bookPctSet('c0', { mass: 0, public: 0, own: 0 });
        return v.mass === 34 && v.public === 33 && v.own === 33;
      })()`));
    ok('设大众 100%：抽出来的全是 M 开头',
      await ev(`(function(){
        XZ.bookPctSet('c0', { mass: 100, public: 0, own: 0 });
        for (var i = 0; i < 8; i++) {
          var arr = XZ.dailyDraw('c0').split(' ').filter(Boolean);
          if (arr.length < 5) return false;
          if (arr.some(function(w){ return !/^M/.test(w); })) return false;
        }
        return true;
      })()`));
    ok('设专属 100%：抽出来的全是 O 开头',
      await ev(`(function(){
        XZ.bookPctSet('c0', { mass: 0, public: 0, own: 100 });
        for (var i = 0; i < 8; i++) {
          var arr = XZ.dailyDraw('c0').split(' ').filter(Boolean);
          if (arr.length < 5) return false;
          if (arr.some(function(w){ return !/^O/.test(w); })) return false;
        }
        return true;
      })()`));
    ok('某本没货时份额让出（关掉大众那组，仍抽得出 5~10 张）',
      await ev(`(function(){
        XZ.bookPctSet('c0', { mass: 50, public: 50, own: 0 });
        var g = XZ.groups().filter(function(x){ return x.name === 'M组'; })[0];
        g.off = true;
        XZ.flush();
        var s = XZ.dailyDraw('c0');
        var arr = s.split(' ').filter(Boolean);
        g.off = false;
        XZ.flush();
        return arr.length >= 5 && arr.length <= 10 && !/^M/.test(s);
      })()`));

    /* ---- UI ---- */
    await ev(`XZ.bookPctSet('c0', { mass: 40, public: 40, own: 20 })`);
    await ev(`(function(){ location.hash = '#/cards'; return 1; })()`);
    await sleep(900);
    ok('字卡库页有「TA 取卡」那一行，写着三本的百分比',
      await ev(`(function(){
        var b = document.querySelector('.lib-pctbtn');
        if (!b) return false;
        var t = b.textContent.replace(/\\s/g, '');
        return t.indexOf('TA取卡') >= 0 && t.indexOf('大众40%') >= 0 &&
               t.indexOf('公用40%') >= 0 && t.indexOf('专属20%') >= 0;
      })()`));
    await ev(`document.querySelector('.lib-pctbtn').click()`);
    await sleep(350);
    ok('点开是三条滑杆（大众/公用/专属）',
      await ev(`document.querySelectorAll('.bp-row input[type=range]').length === 3`));
    await ev(`(function(){
      var i = document.querySelector('#bpR-mass');
      i.value = 100;
      i.dispatchEvent(new Event('input', { bubbles: true }));
      return 1;
    })()`);
    await sleep(200);
    ok('拖到大众 100%：另外两本归 0，三本合计 100',
      await ev(`(function(){
        var v = XZ.bookPct('c0');
        return v.mass === 100 && v.public === 0 && v.own === 0;
      })()`));
    ok('滑杆旁的百分比跟着变（现在是只可输入的小框）',
      await ev(`(function(){
        var n = document.querySelector('#bpN-mass');
        return !!n && +n.value === 100;
      })()`));
    /* 敲数字也能调：输入框 change 落定（blur／回车那一发），滑杆与另外两本跟着走 */
    await ev(`(function(){
      var n = document.querySelector('#bpN-own');
      n.value = '15';
      n.dispatchEvent(new Event('change', { bubbles: true }));
      return 1;
    })()`);
    await sleep(200);
    ok('数字框敲 15：专属 15、剩下 85 按原比例给大众/公用，合计 100',
      await ev(`(function(){
        var v = XZ.bookPct('c0');
        var n = document.querySelector('#bpN-own');
        var r = document.querySelector('#bpR-own');
        return v.own === 15 && v.mass + v.public + v.own === 100 &&
               +n.value === 15 && +r.value === 15;
      })()`));
    await ev(`(function(){
      var n = document.querySelector('#bpN-public');
      n.value = '250';
      n.dispatchEvent(new Event('change', { bubbles: true }));
      return 1;
    })()`);
    await sleep(200);
    ok('敲 250 越界：钳到 100，另外两本归 0',
      await ev(`(function(){
        var v = XZ.bookPct('c0');
        return v.public === 100 && v.mass === 0 && v.own === 0;
      })()`));
    /* 再拖公用到 50：大众与专属按原比例（100:0）分剩下 50 → 大众 50、专属 0 */
    await ev(`(function(){
      var i = document.querySelector('#bpR-public');
      i.value = 50;
      i.dispatchEvent(new Event('input', { bubbles: true }));
      return 1;
    })()`);
    await sleep(200);
    ok('拖第二本：剩下 50 分给另外两本，合计仍是 100',
      await ev(`(function(){
        var v = XZ.bookPct('c0');
        return v.mass + v.public + v.own === 100 && v.public === 50;
      })()`));
    await ev(`XZ.closeSheet()`);
    await sleep(300);
    ok('关掉面板后，字卡库那行的百分比就地更新',
      await ev(`document.querySelector('.lib-pctbtn').textContent.replace(/\\s/g,'').indexOf('公用50%') >= 0`));

    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } catch (e) {
    fail++;
    console.log('  FAIL  量具异常：' + (e && e.message));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
