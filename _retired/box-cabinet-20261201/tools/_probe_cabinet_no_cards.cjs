/* ===========================================================
   _probe_cabinet_no_cards.cjs — 展柜不摆字卡回归（2026-11-28）

   用户口径「展柜不该显示字卡，只能放周边」，圈的是层板前沿那几张
   写着句子的纸条（一起吗／下楼／好乖，别忍着那点小声音。）——它们是
   TA 从字卡库 XZ.pick('main') 抽出来压在柜子里的「纸条」。

   量四件：
   A. 老档里残留 notes（含字卡句子）时，展柜页面不渲染 .cab-slip／不出现句子；
   B. 页头没有「纸条」按钮、没有整页纸条册子的钩子；
   C. cabTick 不再往柜子里写纸条（notes 保持空）；
   D. 周边照常摆、照常画（.cab-item 数量与 items 一致），无控制台异常。

   跑法：node tools/_probe_cabinet_no_cards.cjs（自起 8797 server）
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
const PROFILE = path.join(os.tmpdir(), 'xz-cabcards-' + Date.now());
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

    console.log('\n=== 展柜不摆字卡回归 ===');
    await nav(String(Date.now()));
    ok('页面启动、XZ 就绪', await ev('!!XZ && !!XZ.cabRoot && !!XZ.goodsArtHTML'));

    /* A：老档残留 notes（三条字卡句子）＋两件周边快照；打开展柜。 */
    const made = await ev(`(() => {
      var cid = XZ.contactId();
      var g = XZ.cabRoot(cid);
      g.notes = [
        { text: '一起吗', at: Date.now(), slot: 1 },
        { text: '下楼', at: Date.now() - 1000, slot: 6 },
        { text: '好乖，别忍着那点小声音。', at: Date.now() - 2000, slot: 9 }
      ];
      g.items.push({ id: 'card_probe_1', name: '亚克力立牌', k: '', in: '', hid: false, tier: '',
        by: 'ta', slot: 0, rot: 0, at: Date.now(), off: false, shop: true, em: '牌', gid: 'stand', src: 'store' });
      g.items.push({ id: 'card_probe_2', name: '摇摇乐', k: '', in: '', hid: false, tier: '',
        by: 'me', slot: 3, rot: 0, at: Date.now(), off: false, shop: true, em: '摇', gid: 'swing', src: 'store' });
      g.nextAt = Date.now() + 3600000;
      XZ.flush();
      return { cid: cid, items: g.items.length, notes: g.notes.length };
    })()`);
    ok('造出带老纸条的两件周边档', !!(made && made.items >= 2 && made.notes === 3), JSON.stringify(made));

    await ev('location.hash = "#/cabinet"');
    await sleep(800);
    const dom = await ev(`(() => {
      var t = document.body.innerText;
      return {
        slips: document.querySelectorAll('.cab-slip').length,
        noteBtns: document.querySelectorAll('[data-act="notes"]').length,
        noteRows: document.querySelectorAll('.cab-note-row, .cab-note-list, .cab-note-one').length,
        hit1: t.indexOf('一起吗') >= 0,
        hit2: t.indexOf('下楼') >= 0,
        hit3: t.indexOf('好乖，别忍着') >= 0,
        items: document.querySelectorAll('.cab-item').length
      };
    })()`);
    ok('A 层板不渲染字卡纸条', !!dom && dom.slips === 0, JSON.stringify(dom));
    ok('A 页面不出现字卡句子', !!dom && !dom.hit1 && !dom.hit2 && !dom.hit3, JSON.stringify(dom));
    ok('B 页头没有纸条按钮与纸条册子', !!dom && dom.noteBtns === 0 && dom.noteRows === 0, JSON.stringify(dom));
    ok('D 周边照常摆出来', !!dom && dom.items === 2, JSON.stringify(dom));

    /* 截图前收掉开屏壳与公告卡（否则拍到启动页），动画也走完。 */
    await ev(`(function(){
      var b=document.querySelector('#boot'); if(b) b.remove();
      document.querySelectorAll('.hello').forEach(function(e){e.remove()});
      document.getAnimations().forEach(function(a){try{a.finish()}catch(e){}});
      return 1;
    })()`);
    await sleep(400);
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    if (shot && shot.result && shot.result.data) {
      const out = path.join(ROOT, '_shots', '_cabinet_no_cards.png');
      fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
      console.log('  截图 ' + path.relative(ROOT, out));
    }

    /* C：cabTick 摆件概率拉满也不再写纸条。 */
    const tick = await ev(`(() => {
      var cid = XZ.contactId();
      var e = XZ.storeBuyMe(cid, 'stand');
      if (e) XZ.data.boxes[cid].bought.forEach(function (b) { if (b.id === e.id) b.by = 'ta'; });
      var g = XZ.cabRoot(cid);
      g.notes = [];
      g.nextAt = 0;
      XZ.CAB_PLACE_PCT = 100;
      XZ.cabTick();
      return { notes: g.notes.length, items: g.items.length };
    })()`);
    ok('C cabTick 不再压纸条', !!tick && tick.notes === 0, JSON.stringify(tick));
    ok('C cabTick 照常摆周边', !!tick && tick.items >= 3, JSON.stringify(tick));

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
