/* ===========================================================
   _smoke_recall_peek.cjs — TA 撤回的留底点开（2026-11-19）
   跑法：node tools/_smoke_recall_peek.cjs（自起 8776 server）

   量这些：
   1. TA 的普通话被撤回（XZ.revokeMsg）→ 撤回行带 .rv＋data-rv（虚线下划线可点），
      点一下在行下灰显原气泡（.rv-peek，原文在场、带头像与时刻），再点收起。
   2. 自己撤回的行不带 .rv、不带 data-rv——不可点（自己写的话自己知道）。
   3. 留底只收气泡级字段：载荷键（rp/gift/ask…）照样全清；白名单外
      （rp 这类本来就不撤的）即使带 recall 也不可点。
   4. 老记录（这版之前撤的，没有 m.recall）不可点，不做「看着能点、点下去没反应」。
   5. 图片撤回：展开行里 img[data-media] 在场（字节仍走 hydrateMedia 管线）。
   6. 撤回行不挂 data-mid——长按/右键菜单的 msgRowOf 认不出它，不浮菜单。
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
const PROFILE = path.join(os.tmpdir(), 'xz-recall-peek-' + Date.now());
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
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const nav = async () => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + token + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    console.log('\n=== TA 撤回 · 留底点开 ===');
    await nav();

    /* -- 1. TA 的话被撤回 → 行可点，点开见原文 -- */
    const rv1 = await ev(`(function(){
      var m = XZ.push('ta', '这句话不该被看见。');
      XZ.revokeMsg(m);
      XZ.touch();
      return { id: m.id, kind: m.kind, text: m.text,
        recall: m.recall, rp: m.rp, ask: m.ask, gift: m.gift, quote: m.quote };
    })()`);
    await sleep(400); /* xz:data → paintList */
    ok('撤回后 kind=revoke、正文清空', rv1.kind === 'revoke' && rv1.text === '');
    ok('留底收进 m.recall（kind/text 在场）',
      rv1.recall && rv1.recall.kind === '' && rv1.recall.text === '这句话不该被看见。');
    ok('载荷键照样全清（rp/ask/gift/quote 都不在）',
      rv1.rp === undefined && rv1.ask === undefined && rv1.gift === undefined && rv1.quote === undefined);
    const line1 = await ev(`(function(){
      var l = document.querySelector('.msg.sys.revoke');
      if (!l) return null;
      return { cls: l.className, rv: l.dataset.rv || '', mid: l.dataset.mid || '',
        txt: l.textContent };
    })()`);
    ok('撤回行带 .rv＋data-rv，不挂 data-mid（长按菜单认不出它）',
      !!line1 && /\brv\b/.test(line1.cls) && line1.rv === rv1.id && line1.mid === '',
      JSON.stringify(line1 && line1.txt));
    ok('文案是「TA 撤回了一条消息」', !!line1 && /撤回了一条消息/.test(line1.txt));

    await ev(`document.querySelector('.msg.sys.revoke.rv').click()`);
    await sleep(160);
    const peek1 = await ev(`(function(){
      var line = document.querySelector('.msg.sys.revoke.rv');
      var p = line && line.nextElementSibling;
      if (!p || !p.classList.contains('rv-peek')) return null;
      return { cls: p.className, txt: p.textContent, hasAva: !!p.querySelector('.mav'),
        hasT: !!p.querySelector('.mt'), nextIsPeek: true };
    })()`);
    ok('点撤回行 → 行下出现 .rv-peek（msg msg-in rv-peek）',
      !!peek1 && /\bmsg msg-in rv-peek\b/.test(peek1.cls), peek1 && peek1.cls);
    ok('原文在场（这句话不该被看见。）',
      !!peek1 && peek1.txt.indexOf('这句话不该被看见。') >= 0);
    ok('带 TA 头像与时刻（照原气泡那副骨架）', !!peek1 && peek1.hasAva && peek1.hasT);

    await ev(`document.querySelector('.msg.sys.revoke.rv').click()`);
    await sleep(160);
    ok('再点一下 → 收起（.rv-peek 摘掉）',
      await ev(`!(document.querySelector('.rv-peek'))`));

    /* -- 2. 自己撤回的：行不可点 -- */
    const rv2 = await ev(`(function(){
      var m = XZ.push('me', '我自己写的话。');
      XZ.revokeMsg(m);
      XZ.touch();
      return { id: m.id, recallText: m.recall && m.recall.text };
    })()`);
    await sleep(400);
    ok('自己撤回留了底但行不带 .rv／data-rv（不可点）',
      await ev(`(function(){
        var lines = document.querySelectorAll('.msg.sys.revoke');
        for (var i = 0; i < lines.length; i++) {
          var l = lines[i];
          if (l.textContent.indexOf('你撤回了一条消息') >= 0)
            return !l.classList.contains('rv') && !l.dataset.rv;
        }
        return false;
      })()`), rv2.recallText);
    ok('自己撤回的行点了没反应（无 .rv-peek 生成）',
      await ev(`(function(){
        var lines = document.querySelectorAll('.msg.sys.revoke');
        for (var i = 0; i < lines.length; i++) {
          if (lines[i].textContent.indexOf('你撤回了一条消息') >= 0) { lines[i].click(); break; }
        }
        return !document.querySelector('.rv-peek');
      })()`));

    /* -- 3. 载荷类（rp）即使有 recall 也不可点（白名单外） -- */
    await ev(`(function(){
      var m = XZ.push('ta', '');
      m.kind = 'rp'; m.rp = { fen: 520, status: 'pending' };
      XZ.revokeMsg(m);
      XZ.touch();
      return true;
    })()`);
    await sleep(400);
    ok('rp 被撤：载荷清干净、行不可点',
      await ev(`(function(){
        var c = XZ.chat().msgs.filter(function(m){ return m.kind === 'revoke'; });
        var hit = null;
        c.forEach(function(m){ if (m.recall && m.recall.kind === 'rp') hit = m; });
        if (!hit) return false;
        if (hit.rp) return false;
        var lines = document.querySelectorAll('.msg.sys.revoke');
        for (var i = 0; i < lines.length; i++) {
          if (lines[i].dataset.rv === hit.id) return false;  /* 白名单外不该可点 */
        }
        return true;
      })()`));

    /* -- 4. 老记录（没有 m.recall）不可点 -- */
    await ev(`(function(){
      var m = XZ.push('ta', '老版本里撤的那条');
      delete m.recall;
      m.kind = 'revoke'; m.text = '';
      XZ.touch();
      return true;
    })()`);
    await sleep(400);
    ok('这版之前撤的（无留底）行不带 .rv，点了不浮 peek',
      await ev(`(function(){
        var lines = document.querySelectorAll('.msg.sys.revoke');
        var hit = null;
        for (var i = 0; i < lines.length; i++) {
          if (!lines[i].dataset.rv && /撤回了一条消息/.test(lines[i].textContent)) hit = lines[i];
        }
        if (!hit) return false;
        hit.click();
        return !document.querySelector('.rv-peek');
      })()`));

    /* -- 5. 图片撤回：写真字节进 IDB，展开行里的 img 要真水合出 src -- */
    await ev(`(function(){
      var px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      return XZ.idbSet('idb:xz-testimgkey', px).then(function(){ return true; });
    })()`);
    const imgId = await ev(`(function(){
      var m = XZ.push('ta', '');
      m.kind = 'image'; m.media = 'idb:xz-testimgkey'; m.imgKind = 'photo';
      XZ.revokeMsg(m);
      XZ.touch();
      return m.id;
    })()`);
    await sleep(400);
    await ev(`(function(){
      var lines = document.querySelectorAll('.msg.sys.revoke.rv');
      lines[lines.length - 1].click();
      return true;
    })()`);
    await sleep(500); /* hydrateMedia 异步取字节 */
    ok('图片撤回可点，展开行里 img[data-media] 水合出 src',
      await ev(`(function(){
        var peeks = document.querySelectorAll('.rv-peek');
        var p = peeks[peeks.length - 1];
        if (!p) return false;
        var img = p.querySelector('img[data-media="' + ${JSON.stringify(imgId)} + '"]') ||
                  p.querySelector('img[data-media]');
        if (!img) return false;
        if (img.getAttribute('data-media') !== 'idb:xz-testimgkey') return false;
        return !!img.getAttribute('src');
      })()`));

    /* -- 6. 反向对照：撤回行若挂 data-mid，长按菜单必须能命中（防回归） -- */
    ok('【反向对照】.rv 行没有 data-mid（msgRowOf 命不中＝长按不出菜单）',
      await ev(`document.querySelectorAll('.msg.sys.revoke[data-mid]').length === 0`));

    ok('全程无控制台异常', errors.length === 0, errors.join(' | ').slice(0, 200));

  } catch (e) {
    fail++;
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
    process.exit(fail ? 1 : 0);
  }
})();
