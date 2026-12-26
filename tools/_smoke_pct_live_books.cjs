/* ===========================================================
   _smoke_pct_live_books.cjs — 取卡比例只摆「有可用卡的书」（2026-12-24 用户口径）
   用户原话：「字卡库取卡比例。无法自由调整啊。我现在没有专属字卡，那怎么调整
   还是取卡是三个位置？」
   量这些：
   1. 静态：core 有 bookLive / bookPctShown；列表那行与面板只渲染 live；CSS v522；
   2. 库里一本有卡的都没有时回退三本都列（老口径、老量具不坏）；
   3. 只有大众＋公用有卡（没有专属字卡）：
      - 列表「TA 取卡」那行只报大众/公用两格（归一成 100%），不再摆专属；
      - 点开面板只有两条滑杆，No #bpR-own / #bpN-own；
      - 有一句提示说明专属现在没可用卡、只按有卡的 2 本分；
      - 拖大众到 70：公用自动 30（两本自由对半分，没卡那本不占份额）；
      - 数字框也能改；关面板后列表那行同步；
   4. 后来补上专属字卡：三本都回来（专属按存着的 0% 起步，可再调）；
   5. 只有一本有卡（另两本停用）：列表只报一本 100%，面板只摆一条只读滑杆＋提示；
   6. 面板里换到没有专属卡的另一个人：滑杆重建回两本；换回来三本；
   7. 全程零异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE_DIST = process.env.XZ_SERVE === 'dist';
const PORT_HTTP = 8822;
const PAGE = SERVE_DIST ? 'dist/index.html' : 'index.html';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/' + PAGE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-pctlive-' + Date.now());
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
    const page = (list || []).find(t => t.type === 'page' && /127\.0\.0\.1:8822/.test(t.url || '')) ||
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

    const sweepNight = async () => {
      await ev(`(function(){
        var b = document.getElementById('boot'); if (b) b.remove();
        var hs = document.querySelectorAll('.hello, .hello-ov, .hello-note');
        for (var i = 0; i < hs.length; i++) hs[i].remove();
        var c = document.querySelector('.confirm');
        if (c && c.querySelector('h3') && /夜里免打扰/.test(c.querySelector('h3').textContent)) {
          var cancel = c.querySelector('[data-r="0"]');
          if (cancel) cancel.click(); else c.remove();
        }
        return 1;
      })()`);
    };

    console.log('\n=== 取卡比例：只摆有可用卡的书 ===');

    /* ---- 静态 ---- */
    const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
    const src = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
    ok('源码：core 有 XZ.bookLive / XZ.bookPctShown',
      /XZ\.bookLive = function/.test(coreSrc) && /XZ\.bookPctShown = function/.test(coreSrc));
    ok('静态：bookDiag 按 groupUsableFor / cardIsOff / drawerFilter 判；bookLive 只看书里有没有卡（2026-12-26）',
      /XZ\.bookDiag = function[\s\S]{0,1600}XZ\.groupUsableFor\(g, who\)[\s\S]{0,900}XZ\.cardIsOff\(g, c\)[\s\S]{0,300}inDrawer\(g, c\)/.test(coreSrc) &&
      /XZ\.bookLive = function[\s\S]{0,300}XZ\.bookDiag\(cid\)/.test(coreSrc) &&
      /blocked = \{ mass: diag\.mass\.blocked/.test(coreSrc));
    ok('静态：列表那行与面板都走 bookPctShown / state.live',
      /var sh = XZ\.bookPctShown\(cid\)/.test(src) &&
      /var sh = XZ\.bookPctShown\(cid\)/.test(src) &&
      /state\.live\.indexOf\(r\[0\]\)/.test(src) && /bp-miss/.test(src));
    ok('静态：两本时自由对半分（others.length === 1 → rest）',
      /if \(others\.length === 1\) \{[\s\S]{0,120}state\.vals\[others\[0\]\] = rest;/.test(src));
    ok('样式：v522 有 .bp-miss 与 disabled 滑杆',
      /v522/.test(css) && /\.bp-miss\{/.test(css) && /input\[type=range\]:disabled\{/.test(css));

    /* ---- 起档：一位联系人、库里空着 ---- */
    await nav();
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      raw.ver = 6;
      raw.contacts = [{ id: 'c0', name: '宝宝', sign: '', avatar: '', status: '' }];
      raw.activeChat = 'c0';
      raw.groups = []; raw.dailyByCid = {}; raw.dailyLogByCid = {}; raw.settings = {};
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav();
    await sweepNight();
    await ev(`XZ.bookPctSet('c0', { mass: 40, public: 40, own: 20 })`);
    await ev(`(function(){ location.hash = '#/cards'; return 1; })()`);
    await sleep(900);
    await sweepNight();

    ok('库里一本有卡的都没有：列表仍按存着的三格显示（反向对照）',
      await ev(`(function(){
        var t = document.querySelector('.lib-pctbtn').textContent.replace(/\\s/g,'');
        return t.indexOf('大众40%') >= 0 && t.indexOf('公用40%') >= 0 && t.indexOf('专属20%') >= 0;
      })()`));
    await ev(`document.querySelector('.lib-pctbtn').click()`);
    await sleep(350);
    ok('空库面板回退三条滑杆，并说明「库里还没有可用的字卡」',
      await ev(`document.querySelectorAll('.bp-row input[type=range]').length === 3 &&
        !!document.querySelector('#bpR-own') &&
        !!document.querySelector('#bpMiss') &&
        document.querySelector('#bpMiss').textContent.indexOf('库里还没有可用的字卡') >= 0`));
    await ev(`XZ.closeSheet()`);
    await sleep(250);

    /* ---- 只有大众＋公用有卡，没有专属字卡 ---- */
    const gids = await ev(`(function(){
      var a = XZ.newGroup({ name: 'M组', category: '主字卡', scope: 'mass' });
      XZ.addCards(a.id, ['M一', 'M二']);
      var b = XZ.newGroup({ name: 'P组', category: '主字卡', scope: 'public' });
      XZ.addCards(b.id, ['P一', 'P二']);
      XZ.bookPctSet('c0', { mass: 34, public: 33, own: 33 });
      XZ.flush();
      return { mass: a.id, pub: b.id };
    })()`);
    await ev(`(function(){ location.hash = '#/home'; return 1; })()`);
    await sleep(350);
    await ev(`(function(){ location.hash = '#/cards'; return 1; })()`);
    await sleep(900);
    await sweepNight();

    ok('bookLive：只有大众与公用在、专属不在',
      await ev(`(function(){
        var h = XZ.bookLive('c0');
        return h.mass === true && h.public === true && h.own === false;
      })()`));
    ok('bookPctShown：归一到 51/49/0 并把专属排除出 live',
      await ev(`(function(){
        var sh = XZ.bookPctShown('c0');
        return sh.live.length === 2 && sh.live.indexOf('mass') >= 0 && sh.live.indexOf('public') >= 0 &&
          sh.live.indexOf('own') < 0 && sh.pct.mass === 51 && sh.pct.public === 49 && sh.pct.own === 0;
      })()`));
    ok('列表那行只报两格（大众 51% · 公用 49%），不再摆专属',
      await ev(`(function(){
        var b = document.querySelector('.lib-pctbtn');
        var t = b.textContent.replace(/\\s/g,'');
        return t.indexOf('大众51%') >= 0 && t.indexOf('公用49%') >= 0 &&
          t.indexOf('专属') < 0 && b.dataset.live === 'mass,public';
      })()`));

    await ev(`document.querySelector('.lib-pctbtn').click()`);
    await sleep(350);
    ok('面板只摆两条滑杆（没有 #bpR-own / #bpN-own）',
      await ev(`document.querySelectorAll('.bp-row input[type=range]').length === 2 &&
        !!document.querySelector('#bpR-mass') && !!document.querySelector('#bpR-public') &&
        !document.querySelector('#bpR-own') && !document.querySelector('#bpN-own')`));
    ok('面板提示：专属字卡现在没有可用卡、只按有卡的 2 本分',
      await ev(`(function(){
        var m = document.querySelector('#bpMiss');
        return !!m && m.textContent.indexOf('专属字卡现在没有可用卡') >= 0 &&
          m.textContent.indexOf('2 本') >= 0;
      })()`));
    ok('两枚滑杆初始是归一的 51 / 49',
      await ev(`+document.querySelector('#bpR-mass').value === 51 &&
        +document.querySelector('#bpR-public').value === 49`));

    /* 自由两本对半分：拖大众到 70 → 公用自动 30 */
    await ev(`(function(){
      var i = document.querySelector('#bpR-mass');
      i.value = 70;
      i.dispatchEvent(new Event('input', { bubbles: true }));
      return 1;
    })()`);
    await sleep(200);
    ok('拖大众到 70：公用自动 30，合计正好 100（没卡那本不占份额）',
      await ev(`(function(){
        var v = XZ.bookPct('c0');
        return v.mass === 70 && v.public === 30 && v.own === 0 &&
          +document.querySelector('#bpR-public').value === 30 &&
          +document.querySelector('#bpN-mass').value === 70;
      })()`));
    ok('面板提示仍然在（专属没卡）',
      await ev(`!!document.querySelector('#bpMiss') && document.querySelector('#bpMiss').textContent.indexOf('专属字卡') >= 0`));

    /* 拖公用到 25 → 大众 75 */
    await ev(`(function(){
      var i = document.querySelector('#bpR-public');
      i.value = 25;
      i.dispatchEvent(new Event('input', { bubbles: true }));
      return 1;
    })()`);
    await sleep(200);
    ok('拖公用到 25：大众自动 75',
      await ev(`(function(){
        var v = XZ.bookPct('c0');
        return v.mass === 75 && v.public === 25 && v.own === 0 &&
          +document.querySelector('#bpR-mass').value === 75;
      })()`));

    /* 数字框也能改：敲大众 60 → 公用 40 */
    await ev(`(function(){
      var n = document.querySelector('#bpN-mass');
      n.value = '60';
      n.dispatchEvent(new Event('change', { bubbles: true }));
      return 1;
    })()`);
    await sleep(200);
    ok('数字框敲大众 60：公用自动 40',
      await ev(`(function(){
        var v = XZ.bookPct('c0');
        return v.mass === 60 && v.public === 40 && v.own === 0 &&
          +document.querySelector('#bpR-public').value === 40;
      })()`));

    await ev(`XZ.closeSheet()`);
    await sleep(300);
    ok('关掉面板：列表那行同步成 大众60% · 公用40%',
      await ev(`(function(){
        var t = document.querySelector('.lib-pctbtn').textContent.replace(/\\s/g,'');
        return t.indexOf('大众60%') >= 0 && t.indexOf('公用40%') >= 0 && t.indexOf('专属') < 0;
      })()`));

    /* ---- 后来补上专属字卡：三本都回来 ---- */
    await ev(`(function(){
      var c = XZ.newGroup({ name: 'O组', category: '主字卡', scope: 'own', contactId: 'c0' });
      XZ.addCards(c.id, ['O一']);
      XZ.flush();
      return c.id;
    })()`);
    const cid2 = await ev(`(function(){
      var c = XZ.addContact({ name: '阿澈' });
      XZ.switchContact('c0');
      XZ.flush();
      return c.id;
    })()`);
    await ev(`XZ.bookPctSet(${JSON.stringify(cid2)}, { mass: 60, public: 40, own: 0 })`);
    await ev(`(function(){ location.hash = '#/home'; return 1; })()`);
    await sleep(350);
    await ev(`(function(){ location.hash = '#/cards'; return 1; })()`);
    await sleep(900);
    await sweepNight();
    ok('补了专属字卡：列表三格都回来（专属按存着的 0% 起步）',
      await ev(`(function(){
        var t = document.querySelector('.lib-pctbtn').textContent.replace(/\\s/g,'');
        return t.indexOf('大众60%') >= 0 && t.indexOf('公用40%') >= 0 && t.indexOf('专属0%') >= 0;
      })()`));
    await ev(`document.querySelector('.lib-pctbtn').click()`);
    await sleep(350);
    ok('面板回到三条滑杆、提示消失',
      await ev(`document.querySelectorAll('.bp-row input[type=range]').length === 3 &&
        !!document.querySelector('#bpR-own') && !document.querySelector('#bpMiss')`));
    await ev(`(function(){
      var i = document.querySelector('#bpR-own');
      i.value = 20;
      i.dispatchEvent(new Event('input', { bubbles: true }));
      return 1;
    })()`);
    await sleep(200);
    ok('三本都活时：专属拉到 20，剩下 80 按原比例给大众/公用（48/32）',
      await ev(`(function(){
        var v = XZ.bookPct('c0');
        return v.own === 20 && v.mass === 48 && v.public === 32 &&
          v.mass + v.public + v.own === 100;
      })()`));

    /* 换人：另建的阿澈（专属组绑给宝宝的，阿澈那本专属没卡） */
    await ev(`document.querySelector('#bpWho [data-bpwho="${cid2}"]').click()`);
    await sleep(250);
    ok('面板换到阿澈：滑杆重建回两本（阿澈没有专属卡），提示重现',
      await ev(`document.querySelectorAll('.bp-row input[type=range]').length === 2 &&
        !document.querySelector('#bpR-own') &&
        !!document.querySelector('#bpMiss') &&
        document.querySelector('#bpMiss').textContent.indexOf('专属字卡') >= 0 &&
        XZ.contactId() === 'c0'`));
    ok('阿澈那两本是 60/40（各自存着的那份归一）',
      await ev(`+document.querySelector('#bpR-mass').value === 60 &&
        +document.querySelector('#bpR-public').value === 40`));
    await ev(`document.querySelector('#bpWho [data-bpwho="c0"]').click()`);
    await sleep(250);
    ok('换回宝宝：滑杆重建回三本（48/32/20）',
      await ev(`document.querySelectorAll('.bp-row input[type=range]').length === 3 &&
        +document.querySelector('#bpR-mass').value === 48 &&
        +document.querySelector('#bpR-public').value === 32 &&
        +document.querySelector('#bpR-own').value === 20 &&
        !document.querySelector('#bpMiss')`));
    await ev(`XZ.closeSheet()`);
    await sleep(250);

    /* ---- 只有一本有卡：另两本停用 ---- */
    await ev(`(function(){
      ['${gids.pub}'].forEach(function (id) { XZ.setGroup(id, { off: true }); });
      var own = XZ.groups().filter(function (g) { return g.scope === 'own'; })[0];
      if (own) { own.off = true; XZ.touch(); }
      XZ.flush();
      return 1;
    })()`);
    await ev(`(function(){ location.hash = '#/home'; return 1; })()`);
    await sleep(350);
    await ev(`(function(){ location.hash = '#/cards'; return 1; })()`);
    await sleep(900);
    await sweepNight();
    ok('只剩大众有可用的卡：列表只报一格 大众 100%',
      await ev(`(function(){
        var b = document.querySelector('.lib-pctbtn');
        var t = b.textContent.replace(/\\s/g,'');
        return t.indexOf('大众100%') >= 0 && t.indexOf('公用') < 0 && t.indexOf('专属') < 0 &&
          b.dataset.live === 'mass';
      })()`));
    await ev(`document.querySelector('.lib-pctbtn').click()`);
    await sleep(350);
    ok('面板只摆一条滑杆（disabled，固定 100%），提示只有这一本有卡',
      await ev(`(function(){
        var rows = document.querySelectorAll('.bp-row input[type=range]');
        var m = document.querySelector('#bpMiss');
        var n = document.querySelector('#bpN-mass');
        return rows.length === 1 && rows[0].id === 'bpR-mass' && rows[0].disabled === true &&
          +rows[0].value === 100 && !!n && n.disabled === true && +n.value === 100 &&
          !!m && m.textContent.indexOf('公用字卡、专属字卡') >= 0 &&
          m.textContent.indexOf('只有这一本有卡') >= 0;
      })()`));
    await ev(`(function(){
      var i = document.querySelector('#bpR-mass');
      i.value = 40;
      i.dispatchEvent(new Event('input', { bubbles: true }));
      return 1;
    })()`);
    await sleep(150);
    ok('只读滑杆被程序改值也不破坏存着的 48/32/20（无 input 监听、disabled）',
      await ev(`(function(){
        var v = XZ.bookPct('c0');
        return v.mass === 48 && v.public === 32 && v.own === 20;
      })()`));
    await ev(`XZ.closeSheet()`);
    await sleep(250);

    /* 还原停用，确认恢复正常 */
    await ev(`(function(){
      ['${gids.pub}'].forEach(function (id) { XZ.setGroup(id, { off: false }); });
      var own = XZ.groups().filter(function (g) { return g.scope === 'own'; })[0];
      if (own) { own.off = false; XZ.touch(); }
      XZ.flush();
      return 1;
    })()`);
    ok('还原后三本都活', await ev(`(function(){
      var h = XZ.bookLive('c0');
      return h.mass && h.public && h.own;
    })()`));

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
  }
  process.exit(fail ? 1 : 0);
})();
