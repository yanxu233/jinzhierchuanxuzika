/* ===========================================================
   _smoke_pick_books.cjs — 三本占比管 TA 的每一次自动取卡（2026-12-06 用户口径）
   跑法：node tools/_smoke_pick_books.cjs（自起 8805 server；XZ_SERVE=dist 跑产物）

   用户原话：「1 2」＝ ① 占比只管今日留言、聊天回话不按它走，要补；
                    ② 专属书「这一位从哪儿取卡」也要跟着面板选中的人走。

   这一支量第 ① 件：
   1. 主字卡 pick：专属 100% → 只出 O；大众 100% → 只出 M；公用 100% → 只出 P；
   2. 0% 的那一本就算有卡也不出（反向对照）；
   3. 主力那本空着：份额让给还有卡的书（不空手、不崩）；
   4. pickAt（翻字卡）与 pickCatAt（emoji 媒体）同一口径；
   5. 回话 planReply 与礼物卡那句 giftCardText 都只出那一本；
   6. 今日留言 dailyDraw 口径不变（仍然按书）。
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
const PORT_HTTP = 8805;
const PAGE = SERVE_DIST ? 'dist/index.html' : 'index.html';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/' + PAGE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-pickb-' + Date.now());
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
    const page = (list || []).find(t => t.type === 'page' && /127\.0\.0\.1:8805/.test(t.url || '')) ||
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
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) { await sleep(400); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    console.log('\n=== 三本占比：管每一次自动取卡 ===' + (SERVE_DIST ? '（dist）' : ''));

    const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
    ok('core 有按书分池与按书掷签（poolMainByBook / bookWeighted）',
      /function poolMainByBook\(/.test(core) && /function bookWeighted\(/.test(core));
    ok('pick 走按书分池、pickAt 带 book、pickCatAt 走 bookWeighted',
      /if \(arg === 'main'\) \{[\s\S]{0,200}poolMainByBook\(/.test(core) &&
      /e\.book = bookOfGroup\(e\.group\)/.test(core) &&
      /return bookWeighted\(pool, who, null\)/.test(core));
    const vc = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
    /* 2026-12-08：占比扩到信箱／日程／状态，面板说明跟着变长——判据认这一整句。 */
    ok('面板写明占比管回话/翻字卡/礼物卡/今日留言/信箱/日程/状态',
      /TA 回话、翻字卡、礼物卡上那句、今日留言、信箱回信、日程、状态都按这一份取/.test(vc));
    ok('面板说明交代「系统预设算大众」', /系统预设算「大众」/.test(vc));

    await nav();
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      raw.ver = 6;
      raw.contacts = [{ id: 'c0', name: '宝宝', sign: '', avatar: '', status: '' }];
      raw.activeChat = 'c0';
      raw.settings = {};
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav();
    await ev(`(function(){
      XZ.data.groups = [];
      var m = XZ.newGroup({ name: 'M组', category: '主字卡', scope: 'mass' });
      XZ.addCards(m.id, ['M一', 'M二', 'M三']);
      var p = XZ.newGroup({ name: 'P组', category: '主字卡', scope: 'public' });
      XZ.addCards(p.id, ['P一', 'P二', 'P三']);
      var o = XZ.newGroup({ name: 'O组', category: '主字卡', scope: 'own', contactId: 'c0' });
      XZ.addCards(o.id, ['O一', 'O二', 'O三']);
      var pe = XZ.newGroup({ name: 'P表情', category: 'emoji', scope: 'public' });
      XZ.addCards(pe.id, ['pe一', 'pe二']);
      var oe = XZ.newGroup({ name: 'O表情', category: 'emoji', scope: 'own', contactId: 'c0' });
      XZ.addCards(oe.id, ['oe一', 'oe二']);
      XZ.flush();
      window.__gids = { m: m.id, p: p.id, o: o.id, pe: pe.id, oe: oe.id };
      return XZ.groups().length;
    })()`);

    const drawN = async (n, expr) => ev(`(function(){
      var out = [];
      for (var i = 0; i < ${n}; i++) { var s = ${expr}; out.push(s == null ? '' : String(s)); }
      return out;
    })()`);
    const only = (arr, re, emptyOk) => arr.every(x => x === '' || re.test(x));

    await ev(`XZ.bookPctSet('c0', { mass: 0, public: 0, own: 100 })`);
    let got = await drawN(160, `XZ.pick('main','c0','c0')`);
    ok('专属 100%：回话取卡只出 O（160 次）', got.every(x => /^O/.test(x)), got.slice(0, 3).join(','));
    got = await drawN(40, `XZ.pickAt('c0','c0') && XZ.pickAt('c0','c0').card`);
    ok('翻字卡 pickAt 也只出 O', only(got, /^O/), got.slice(0, 3).join(','));
    got = await drawN(60, `XZ.pickCatAt('emoji','c0','c0') && XZ.pickCatAt('emoji','c0','c0').book`);
    ok('emoji 媒体按书：专属 100% 时都报 own', got.every(x => x === 'own'), got.slice(0, 3).join(','));
    got = await drawN(6, `XZ.giftCardText('c0')`);
    ok('礼物卡那句只用 O', got.every(s => s.split(' ').filter(Boolean).every(t => /^O/.test(t))), got[0]);

    await ev(`XZ.bookPctSet('c0', { mass: 100, public: 0, own: 0 })`);
    got = await drawN(160, `XZ.pick('main','c0','c0')`);
    ok('大众 100%：只出 M', got.every(x => /^M/.test(x)), got.slice(0, 3).join(','));
    ok('反向对照：0% 的专属就算有卡也不出', !got.some(x => /^O/.test(x)));

    await ev(`XZ.bookPctSet('c0', { mass: 0, public: 100, own: 0 })`);
    got = await drawN(160, `XZ.pick('main','c0','c0')`);
    ok('公用 100%：只出 P', got.every(x => /^P/.test(x)), got.slice(0, 3).join(','));
    got = await drawN(40, `XZ.pickAt('c0','c0') && XZ.pickAt('c0','c0').card`);
    ok('翻字卡也跟到公用', only(got, /^P/), got.slice(0, 3).join(','));

    /* 主力那本空着：把 O 组清空后仍 100% 专属于空书 → 份额让给有卡的书，不空手 */
    await ev(`(function(){
      var g = XZ.groupById(window.__gids.o);
      g.cards = []; XZ.flush();
      XZ.bookPctSet('c0', { mass: 0, public: 0, own: 100 });
      return 1;
    })()`);
    got = await drawN(80, `XZ.pick('main','c0','c0')`);
    ok('专属那本空着：不空手，让给还有卡的书', got.length === 80 && got.every(x => x === '' || /^[MP]/.test(x)), got.slice(0, 3).join(','));
    await ev(`(function(){
      var g = XZ.groupById(window.__gids.o);
      XZ.addCards(g.id, ['O一', 'O二', 'O三']);
      XZ.flush();
      return 1;
    })()`);

    /* 回话那条链：多字卡钉 2 张、概率 100%，权重换成专属 100% */
    await ev(`(function(){
      XZ.bookPctSet('c0', { mass: 0, public: 0, own: 100 });
      var s = XZ.data.settings.byCid.c0 = XZ.data.settings.byCid.c0 || {};
      s.multiCard = { on: true, pct: 100, min: 2, max: 2, rand: false, syms: [' '] };
      s.bubbles = 1;
      XZ.flush();
      return 1;
    })()`);
    got = await drawN(8, `XZ.joinCards(XZ.planReply(1,'c0','c0'), false, 'c0')`);
    ok('回话 planReply：拼出来的每一段都只用 O',
      got.every(s => s.split(' ').filter(Boolean).every(t => /^O/.test(t))), got[0]);

    /* 群聊：开口成员按**自己的**占比与自己的池子取卡（群不单独占一份字卡） */
    await ev(`(function(){
      var c1 = XZ.addContact({ name: '阿澈' });
      var g = XZ.addContact({ name: '小群', kind: 'group', members: [{ id: 'c0' }, { id: c1.id }] });
      var o2 = XZ.newGroup({ name: 'O2组', category: '主字卡', scope: 'own', contactId: c1.id });
      XZ.addCards(o2.id, ['O2一', 'O2二']);
      XZ.bookPctSet('c0', { mass: 0, public: 0, own: 100 });
      XZ.bookPctSet(c1.id, { mass: 0, public: 0, own: 100 });
      XZ.flush();
      window.__c1 = c1.id; window.__g = g.id;
      return 1;
    })()`);
    got = await drawN(60, `XZ.pick('main','c0', window.__g)`);
    ok('群里 c0 开口：只拿 c0 自己的专属，不串到另一位',
      got.every(x => /^O[一二三]$/.test(x)), got.slice(0, 3).join(','));
    got = await drawN(60, `XZ.pick('main', window.__c1, window.__g)`);
    ok('群里 c1 开口：只拿 c1 自己的专属（他的占比）',
      got.every(x => /^O2/.test(x)), got.slice(0, 3).join(','));

    /* 今日留言口径不变（跨三类，所以专属那本的 emoji「oe……」也算） */
    got = await drawN(20, `XZ.dailyDraw('c0')`);
    ok('今日留言仍按书（专属 100% → 只出 O／oe）',
      got.every(s => s.split(' ').filter(Boolean).every(t => /^(O|oe)/.test(t))), got[0]);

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
    process.exit(fail ? 1 : 0);
  }
})();
