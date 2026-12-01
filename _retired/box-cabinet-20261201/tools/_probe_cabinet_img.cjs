/* ===========================================================
   _probe_cabinet_img.cjs — 展柜破图标回归（2026-11-26）

   病根：TA 自动摆件（cabTick）手写快照只抄了九格，把店/网/定制
   买来的那批「无图字节」周边的 em/shop/gid/cat/src/spec 全丢了。
   标记丢了以后 view-cabinet 的 imgHTML 走不成 goodsArtHTML，
   产出 src 为空的 <img data-media="">，浏览器画成破图标＋alt 名字。

   量三件：
   A. 老残缺快照在 cabRoot 清洗时按 id 回小票账补回标记；
   B. cabTick 新摆件带全套字段（不再只抄九格）；
   C. 展柜页面没有空 src 的 img，店货画出 .cab-goods（线稿/字印）。

   跑法：node tools/_probe_cabinet_img.cjs（自起 8796 server）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8796;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cabimg-' + Date.now());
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
    '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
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
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown')
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 140));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    const nav = async (tok) => {
      await send('Page.navigate', { url: BASE + '?_pb=' + tok });
      for (let i = 0; i < 100; i++) {
        if (await ev(`!!document.querySelector('.view.cx') && !!window.XZ && !!XZ.data`)) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    console.log('\n=== 展柜破图标回归 ===');
    await nav(String(Date.now()));
    ok('页面启动、XZ 就绪', await ev('!!XZ && !!XZ.cabRoot && !!XZ.goodsArtHTML'));

    /* A+B：造数据 —— 买两件店货（耳夹／戒指），都记在 TA 名下；
       先塞一条「老残缺快照」进柜子（模拟旧 bug 落档），再跑一次 cabTick。 */
    const made = await ev(`(() => {
      var cid = XZ.contactId();
      var e1 = XZ.storeBuyMe(cid, 'stand');
      var e2 = XZ.storeBuyMe(cid, 'swing');
      [e1, e2].forEach(function (e) {
        if (!e) return;
        XZ.data.boxes[cid].bought.forEach(function (b) { if (b.id === e.id) b.by = 'ta'; });
      });
      var g = XZ.cabRoot(cid);
      /* 老残缺快照：只有九格、没有 em/shop/gid/cat/src/spec */
      g.items.push({ id: e1.id, name: '亚克力立牌', k: '', in: '', hid: false, tier: '', by: 'ta',
        slot: 0, rot: 0, at: Date.now(), off: false });
      XZ.flush();
      return { cid: cid, id1: e1 && e1.id, id2: e2 && e2.id };
    })()`);
    ok('造出两件 TA 名下的店货小票', !!(made && made.id1 && made.id2), JSON.stringify(made));

    /* 重新加载：cabRoot 清洗应当把老残缺快照补回标记 */
    await nav(String(Date.now()));
    const fixed = await ev(`(() => {
      var it = XZ.cabOf(XZ.contactId(), ${JSON.stringify(made.id1)});
      return it ? { shop: it.shop, em: it.em, gid: it.gid, src: it.src, k: it.k, in: it.in } : null;
    })()`);
    ok('A 老残缺快照按 id 回补 shop/em/gid/src', !!(fixed && fixed.shop && fixed.em && fixed.gid === 'stand' && fixed.src), JSON.stringify(fixed));

    /* cabTick：把钟拨到过去、摆件概率拉满，验证新摆件字段完整 */
    const tick = await ev(`(() => {
      var cid = XZ.contactId();
      XZ.CAB_PLACE_PCT = 100;
      var g = XZ.cabRoot(cid); g.nextAt = 0;
      XZ.cabTick();
      var it = XZ.cabOf(cid, ${JSON.stringify(made.id2)});
      return it ? { shop: it.shop, em: it.em, gid: it.gid, cat: it.cat, src: it.src, spec: it.spec, by: it.by } : null;
    })()`);
    ok('B cabTick 新摆件带全套字段', !!(tick && tick.shop && tick.em && tick.gid === 'swing' && tick.src && tick.by === 'ta'), JSON.stringify(tick));

    /* C：打开展柜页，DOM 里不许有空 src 的 img，店货要画出 .cab-goods */
    await ev('location.hash = "#/cabinet"');
    await sleep(700);
    const dom = await ev(`(() => {
      var root = document.querySelector('.view.cab, .view[data-view="cabinet"], .view');
      var all = document.querySelectorAll('img[data-media]');
      var empty = document.querySelectorAll('img[data-media=""]');
      var nosrc = Array.prototype.filter.call(document.querySelectorAll('img'),
        function (i) { return !i.getAttribute('src') && !i.getAttribute('data-media'); });
      var goods = document.querySelectorAll('.cab-item .cab-goods');
      return { empty: empty.length, nosrc: nosrc.length, goods: goods.length,
        items: document.querySelectorAll('.cab-item').length,
        slots: root ? root.className : '' };
    })()`);
    ok('C 展柜无空 data-media 的 img', dom && dom.empty === 0, JSON.stringify(dom));
    ok('C 展柜无 src/data-media 皆空的 img', dom && dom.nosrc === 0, JSON.stringify(dom));
    ok('C 店货画出 .cab-goods（线稿/字印）', dom && dom.goods > 0, JSON.stringify(dom));

    ok('全程无控制台异常', errors.length === 0, errors.join(' | '));
    console.log('\n结果：' + pass + ' 通过，' + fail + ' 失败');
  } catch (e) {
    console.error('\n探针异常：' + (e && e.stack || e));
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exitCode = fail ? 1 : 0;
})();
