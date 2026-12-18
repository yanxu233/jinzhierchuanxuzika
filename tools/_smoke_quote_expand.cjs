/* ===========================================================
   _smoke_quote_expand.cjs — 跨会话引用点一下看全（2026-12-11）
   跑法：node tools/_smoke_quote_expand.cjs
         XZ_SERVE=dist node tools/_smoke_quote_expand.cjs（量产物）

   用户报：「联系人a引用联系人b的消息，只能点击跳转不能点击查看／因为消息
   文字太长，引用时显示不全，需要点击查看完整消息」。
   病根：跨会话引用被 CSS 折两行（.qx-in 的 -webkit-line-clamp:2），超出的
   只剩一个「…」；点它只有「跳到另一段对话」一条路，想把这一句读完就得
   离开当前对话。

   口径：
     [1] 源码/样式：跨会话引用挂 data-qx；qxToggle 只认 .xchat；展开后摆
         「去那段对话」按钮（v429）。
     [2] 渲染：一条跨会话引用真的被折（scrollHeight > clientHeight）。
     [3] 第一下点＝就地展开（qx-open / aria-expanded=true / 全文可读），
         人仍留在当前对话（不跳）。
     [4] 展开后「去那段对话 ›」还在：点它才跳去来源那一段，并高亮原消息。
     [5] 再点引用块收起（第二下回来的仍是「看全」语义，不会误跳）。
     [6] 反向对照：同一段对话里的引用没有 data-qx，点一下照旧直接跳回原话。
     [7] 转发记录里的快照同样能就地展开（没有可跳的原话，但看得到全文）。
     [8] 零页面异常。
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
const PROFILE = path.join(os.tmpdir(), 'xz-qexp-' + Date.now());
const SHOT = process.env.XZ_SHOT === '1';
const SHOTDIR = path.join(ROOT, '_shots');
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 900;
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

/* 长到两行装不下的引用正文（430px、14px 仿宋；两行约 40 个汉字） */
const LONG = '这句话再说一次——贴着你就起反应，正常生理反应，别问了。我要到你的梦里！' +
  '后半句是「你先把灯关了」，再后面还有一段，一直说到窗外的雪停了才肯停。';

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---- 静态：源码与样式（永远读源码，不读 dist） ---- */
  const src = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  ok('[1] 跨会话引用挂 data-qx 与 aria-expanded',
    /data-qx="1" aria-expanded="false"/.test(src));
  ok('[1] qxToggle 只认 .xchat（同会话引用不折这一步）',
    /function qxToggle\(q\)[\s\S]{0,220}classList\.contains\('xchat'\)/.test(src));
  ok('[1] 展开后才有「去那段对话」按钮（data-qx-go）',
    /class="qx-go" data-qx-go="1"/.test(src) && /去那段对话/.test(src));
  ok('[1] 点击先认「去那段对话」，再认展开/收起',
    /closest\('\[data-qx-go\]'\)/.test(src) &&
    /hasAttribute\('data-qx'\) && qxToggle\(qTap\)/.test(src));
  ok('[1] 转发详情也接住了展开',
    /closest\('\.msg-quote\[data-qx\]'\)[\s\S]{0,80}qxToggle\(qx\)/.test(src));
  ok('[1] 样式 v429：qx-open 摘掉 clamp、qx-go 只在展开时摆',
    /v429/.test(css) &&
    /\.msg-quote\.qx-open \.qx-in\{[^}]*-webkit-line-clamp:unset/.test(css) &&
    /\.msg-quote \.qx-go\{[^}]*display:none/.test(css) &&
    /\.msg-quote\.qx-open \.qx-go\{display:block\}/.test(css));

  /* ---- 自起 dev server（dist 档就服务产物目录） ---- */
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(SERVE, p);
    if (!fp.startsWith(SERVE) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      res.writeHead(404); res.end('no'); return;
    }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript'
      : ext === '.css' ? 'text/css' : ext === '.json' ? 'application/json'
      : ext === '.png' ? 'image/png' : ext === '.jpg' ? 'image/jpeg'
      : ext === '.woff2' ? 'font/woff2' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const SRV_PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + SRV_PORT + '/index.html';
  console.log('  (自起 dev server :' + SRV_PORT + (process.env.XZ_SERVE === 'dist' ? ' · dist' : '') + ')');

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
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
        var d0 = m.params && m.params.exceptionDetails;
        errors.push(String((d0 && d0.text) || 'exception') + ' :: ' +
          String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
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
        throw new Error((d.text || 'err') + ' :: ' +
          ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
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
    const shot = async (name) => {
      if (!SHOT) return;
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SHOTDIR, name), Buffer.from(r.result.data, 'base64'));
    };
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
    const realClick = async (sel) => {
      /* 先把目标滚到能看见的位置：引用块常常贴着输入栏或弹层底部，
         直接按 rect 点会落到 composer / 面板底边上（量具自己的坑）。 */
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(!el)return 0;try{el.scrollIntoView({block:'center'})}catch(e){}return 1})()`);
      await sleep(160);
      const r = await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(!el)return null;var b=el.getBoundingClientRect();if(b.width<=0||b.height<=0)return null;return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2),h:Math.round(b.height),top:Math.round(b.top)};})()`);
      if (!r) return false;
      if (process.env.XZ_DEBUG_CLICK) {
        console.log('    click', sel, JSON.stringify(r), await ev(`(function(){var e=document.elementFromPoint(${r.x},${r.y});return e?(e.tagName+'.'+(e.className||'')+'#'+(e.id||'')):'null'})()`));
      }
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await sleep(240);
      return true;
    };
    const sweepNight = async () => {
      /* 开屏公告是**延迟**出现的（首页挂好后还要等一拍），冷启动当场扫一遍会扫空，
         几秒后它又盖上来，把后面所有点击都吃掉（elementFromPoint 会回 hello-chk）。
         先等它出现（最多 4s，没出现也算），再点掉/摘掉。 */
      await until(`!!document.querySelector('.hello, .hello-ov, .confirm')`, 4000);
      await ev(`(function(){
        var b = document.getElementById('boot'); if (b) b.remove();
        var x = document.querySelector('.hello .hello-x'); if (x) x.click();
        var hs = document.querySelectorAll('.hello, .hello-ov, .hello-note');
        for (var i = 0; i < hs.length; i++) hs[i].remove();
        var c = document.querySelector('.confirm');
        if (c && c.querySelector('h3') && /夜里免打扰/.test(c.querySelector('h3').textContent)) {
          var cancel = c.querySelector('[data-r="0"]');
          if (cancel) cancel.click(); else c.remove();
        }
        return 1;
      })()`);
      await sleep(320);
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await sweepNight();
    await sleep(300);

    /* ============================================================
       [2] 造账：A 引用了 B 的一段长话（真实跨会话引用字段）
       ============================================================ */
    console.log('\n[2] 造账：A 引用 B 的长消息');
    const built = await ev(`(function(){
      var A = XZ.contacts()[0].id;
      var b = XZ.addContact({ name: '宝宝' });
      var B = b.id;
      var longText = ${JSON.stringify(LONG)};
      var bm = XZ.push('ta', longText, null, B);
      var am = XZ.push('ta', '你看他说的这句', {
        quote: { from: 'ta', text: longText, mid: bm.id, xcid: B, xname: '宝宝' }
      }, A);
      /* 反向对照：同一段对话里的引用（没有 xcid） */
      var prev = XZ.push('ta', '前面那句正常长度的话', null, A);
      var same = XZ.push('ta', '同一段对话里的引用', {
        quote: { from: 'ta', text: '前面那句正常长度的话', mid: prev.id }
      }, A);
      XZ.switchContact(A);
      XZ.touch();
      return { A: A, B: B, am: am.id, bm: bm.id, sameMid: same.id, prevMid: prev.id, longText: longText };
    })()`);
    ok('[2] 两位联系人已就位、两段引用已落账',
      !!built && built.A !== built.B && !!built.am && !!built.sameMid);
    ok('[2] 当前停在 A（引用方）', await until(`XZ.contactId() === ${JSON.stringify(built.A)}`, 4000));

    const render = await ev(`(function(){
      var rows = document.querySelectorAll('#chatList .msg[data-mid]');
      var xq = document.querySelector('#chatList .msg[data-mid=' + JSON.stringify(${JSON.stringify(built.am)}) + '] .msg-quote[data-qx]');
      if (!xq) return { found: false };
      var inner = xq.querySelector('.qx-in');
      var go = xq.querySelector('[data-qx-go]');
      return { found: true, xchat: xq.classList.contains('xchat'),
        qx: xq.getAttribute('data-qx'), aria: xq.getAttribute('aria-expanded'),
        clamped: !!inner && inner.scrollHeight > inner.clientHeight + 4,
        innerH: inner ? inner.scrollHeight : -1, boxH: inner ? inner.clientHeight : -1,
        go: !!go, goShown: go ? getComputedStyle(go).display !== 'none' : false,
        same: !!document.querySelector('#chatList .msg[data-mid=' + JSON.stringify(${JSON.stringify(built.sameMid)}) + '] .msg-quote[data-qx]') };
    })()`);
    ok('[2] 跨会话引用画成 .msg-quote.xchat[data-qx]', !!render.found && render.xchat && render.qx === '1');
    ok('[2] 引文确实被折成两行', render.clamped, render.innerH + '>' + render.boxH);
    ok('[2] 收起时没有「去那段对话」按钮（不抢版面）', render.go && render.goShown === false);
    ok('[2] 反向：同会话引用没有 data-qx', render.same === false);

    /* ============================================================
       [3] 第一下点＝就地展开，人留在 A
       ============================================================ */
    console.log('\n[3] 点一下引用：就地展开，不离开当前对话');
    const tapped = await realClick(`#chatList .msg[data-mid="${built.am}"] .msg-quote[data-qx]`);
    ok('[3] 点到了引用块', tapped === true);
    await until(`!!document.querySelector('#chatList .msg[data-mid="${built.am}"] .msg-quote.qx-open')`, 3000);
    const opened = await ev(`(function(){
      var xq = document.querySelector('#chatList .msg[data-mid=' + JSON.stringify(${JSON.stringify(built.am)}) + '] .msg-quote[data-qx]');
      if (!xq) return null;
      var inner = xq.querySelector('.qx-in');
      var go = xq.querySelector('[data-qx-go]');
      return { open: xq.classList.contains('qx-open'), aria: xq.getAttribute('aria-expanded'),
        full: !!inner && inner.scrollHeight <= inner.clientHeight + 2,
        innerH: inner ? inner.scrollHeight : -1, boxH: inner ? inner.clientHeight : -1,
        goShown: !!go && getComputedStyle(go).display !== 'none',
        cid: XZ.contactId() };
    })()`);
    ok('[3] 引用块进入 qx-open 且 aria-expanded=true', !!opened && opened.open && opened.aria === 'true');
    ok('[3] 全文可读（clamp 已摘）', !!opened && opened.full, opened && (opened.innerH + '/' + opened.boxH));
    ok('[3] 「去那段对话 ›」只在展开后出现', !!opened && opened.goShown);
    ok('[3] 人仍留在引用的这一段（A）', !!opened && opened.cid === built.A, opened && opened.cid);
    ok('[3] 正文里能看到后半句', await ev(`(function(){
      var i = document.querySelector('#chatList .msg[data-mid=' + JSON.stringify(${JSON.stringify(built.am)}) + '] .qx-in');
      return !!i && i.textContent.indexOf('窗外的雪停了') >= 0;
    })()`));
    await shot('_quote_expand_open.png');

    /* ============================================================
       [4] 「去那段对话」才跳，跳到 B 并高亮那条原消息
       ============================================================ */
    console.log('\n[4] 点「去那段对话」：才跳到 B 的原消息');
    const goClicked = await realClick(`#chatList .msg[data-mid="${built.am}"] .msg-quote[data-qx] .qx-go`);
    ok('[4] 点到了跳转按钮', goClicked === true);
    ok('[4] 切到 B 这一段', await until(`XZ.contactId() === ${JSON.stringify(built.B)}`, 5000),
      await ev(`XZ.contactId()`));
    ok('[4] 原消息被定位高亮（.msg-hit）',
      await until(`!!document.querySelector('#chatList .msg[data-mid="${built.bm}"].msg-hit')`, 5000));
    ok('[4] B 这边整句原文仍在', await ev(`(function(){
      var row = document.querySelector('#chatList .msg[data-mid=' + JSON.stringify(${JSON.stringify(built.bm)}) + ']');
      return !!row && row.textContent.indexOf('窗外的雪停了') >= 0;
    })()`));
    await shot('_quote_expand_jump.png');

    /* ============================================================
       [5] 回到 A：重画后收起；点第二下是「收起」不是「再跳」
       ============================================================ */
    console.log('\n[5] 回 A：展开态不残留，第二下收起');
    await ev(`XZ.switchContact(${JSON.stringify(built.A)}); XZ.touch(); 1`);
    ok('[5] 回到 A', await until(`XZ.contactId() === ${JSON.stringify(built.A)}`, 5000));
    ok('[5] 重画后引用块是收起态',
      await until(`(function(){var x=document.querySelector('#chatList .msg[data-mid=' + JSON.stringify(${JSON.stringify(built.am)}) + '] .msg-quote[data-qx]');return !!x && !x.classList.contains('qx-open') && x.getAttribute('aria-expanded')==='false';})()`, 5000));
    await realClick(`#chatList .msg[data-mid="${built.am}"] .msg-quote[data-qx]`);
    await until(`!!document.querySelector('#chatList .msg[data-mid="${built.am}"] .msg-quote.qx-open')`, 3000);
    await realClick(`#chatList .msg[data-mid="${built.am}"] .msg-quote[data-qx]`);
    ok('[5] 再点一下收起（不跳走）',
      await until(`(function(){var x=document.querySelector('#chatList .msg[data-mid=' + JSON.stringify(${JSON.stringify(built.am)}) + '] .msg-quote[data-qx]');return !!x && !x.classList.contains('qx-open') && XZ.contactId()===${JSON.stringify(built.A)};})()`, 3000));

    /* ============================================================
       [6] 反向对照：同会话引用点一下照样直接跳回原话
       ============================================================ */
    console.log('\n[6] 反向：同会话引用点一下直接跳回原话');
    await realClick(`#chatList .msg[data-mid="${built.sameMid}"] .msg-quote[data-qjump]`);
    ok('[6] 同会话引用被高亮到原话',
      await until(`!!document.querySelector('#chatList .msg[data-mid="${built.prevMid}"].msg-hit')`, 4000));
    ok('[6] 它没有被折进展开态', await ev(`!document.querySelector('#chatList .msg[data-mid="${built.sameMid}"] .msg-quote.qx-open')`));

    /* ============================================================
       [7] 转发记录里的快照：同样能展开看全（没有可跳的原话）
       ============================================================ */
    console.log('\n[7] 转发快照里的跨会话引用也能展开');
    const snapOk = await ev(`(function(){
      var it = {
        who: '宝宝', text: ${JSON.stringify(LONG.slice(0, 24))}, kind: '', t: Date.now(),
        m: { id: 'snap-x1', from: 'ta', t: Date.now(), text: '你看他说的这句', kind: '',
          __srcCid: ${JSON.stringify(built.A)},
          quote: { from: 'ta', text: ${JSON.stringify(LONG)}, xcid: ${JSON.stringify(built.B)}, xname: '宝宝' } }
      };
      XZ.openForwardDetail({ items: [it], fcid: ${JSON.stringify(built.A)}, fname: '阿序', at: Date.now() });
      return true;
    })()`);
    ok('[7] 详情打开', snapOk === true && await until(`!!document.querySelector('.fwd-detail')`, 4000));
    await sleep(700);   /* 弹层滑入 260ms＋首帧量高：太早点会落到动画中的坐标 */
    const snap = await ev(`(function(){
      var xq = document.querySelector('.fwd-detail .msg-quote[data-qx]');
      if (!xq) return { found: false };
      var inner = xq.querySelector('.qx-in');
      return { found: true, clamped: !!inner && inner.scrollHeight > inner.clientHeight + 4,
        go: !!xq.querySelector('[data-qx-go]'), open: xq.classList.contains('qx-open') };
    })()`);
    ok('[7] 快照里的引用挂 data-qx 并折两行', !!snap.found && snap.clamped);
    ok('[7] 快照没有可跳原话：不摆「去那段对话」', snap.go === false);
    await realClick(`.fwd-detail .msg-quote[data-qx]`);
    ok('[7] 点一下就地展开',
      await until(`(function(){var x=document.querySelector('.fwd-detail .msg-quote[data-qx]');if(!x||!x.classList.contains('qx-open'))return false;var i=x.querySelector('.qx-in');return !!i && i.scrollHeight<=i.clientHeight+2;})()`, 3000));
    await shot('_quote_expand_fwd.png');

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL' + (process.env.XZ_SERVE === 'dist' ? '  [dist]' : ''));
    ok('零页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    ws.close(); chrome.kill(); server.close();
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.error('FAIL', e);
    try { if (ws) ws.close(); } catch (_) {}
    try { chrome.kill(); } catch (_) {}
    try { server.close(); } catch (_) {}
    process.exit(1);
  }
})();
