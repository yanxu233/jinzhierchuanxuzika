/* ===========================================================
   _smoke_withtxt_gap.cjs — 带正文图片消息的白缝（2026-11-19 用户圈图）
   跑法：node tools/_smoke_withtxt_gap.cjs（需 8766 端口在跑）

   病根（旧写法）：
   ① .msg-bubble.pic img 基础段 aspect-ratio:1/1 + contain —— 非正方形图被塞进
      方框，上下留白读作「文字和图之间一条空带」；
   ② with-txt 图固定 180/220 宽左对齐，气泡宽被正文撑开 —— 右侧一整条白。
   量四件事：
   1. 图右缘贴正文列右缘（右边没白缝）；
   2. 图高按源图比例出（没有 1:1 方框的上下留白）；
   3. 文字底到图顶的空隙就是 margin-top:7px（±3px）；
   4. photo（图片档）同口径；最后存截图给用户看效果。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-withtxt-gap-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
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

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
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
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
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
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_ms=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) { await sleep(250); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };

    /* 一张横长的 SVG（1000×600）：旧写法下它会被 1:1 方框 letterbox 出上下白带。 */
    const WIDE = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="600"><rect width="1000" height="600" fill="#c9d6e5"/></svg>');

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    /* 造两条带正文的图：TA 发的表情包档（用户截图那类）＋ 我发的图片档 */
    await ev(`(function(){
      var W = ${JSON.stringify(WIDE)};
      XZ.push('ta', '饮食吃喝。我在洗漱，今天换了新的牙膏，太阳逆位……（下意识往你身边靠）',
        { kind:'image', imgKind:'sticker', media:'', inline:W });
      XZ.push('me', '给你看今天的云', { kind:'image', imgKind:'image', media:'', inline:W });
      XZ.touch();
    })()`);
    await sleep(300);

    const probe = () => ev(`(function(){
      var out = [];
      document.querySelectorAll('#chatList .msg-bubble.pic.with-txt').forEach(function(bub){
        var txt = bub.querySelector('.pic-txt');
        var img = bub.querySelector('img');
        if (!txt || !img) return;
        var b = bub.getBoundingClientRect(), t = txt.getBoundingClientRect(), i = img.getBoundingClientRect();
        var cs = getComputedStyle(bub);
        out.push({
          photo: bub.classList.contains('photo'),
          bubW: Math.round(b.width), imgW: Math.round(i.width), imgH: Math.round(i.height),
          rightGap: Math.round((b.right - parseFloat(cs.paddingRight)) - i.right),
          leftGap: Math.round(i.left - (b.left + parseFloat(cs.paddingLeft))),
          textImgGap: Math.round(i.top - t.bottom),
          ratio: +(i.height / i.width).toFixed(3)
        });
      });
      return out;
    })()`);

    console.log('\n[1] 带正文的图：右缝 / 方框留白 / 文图间距');
    const rows = await probe();
    ok('量到两条 with-txt', rows.length === 2, JSON.stringify(rows));
    const ta = rows[0], me = rows[1];

    ok('TA 侧：图右缘贴正文列（右缝 ≤ 2px）', ta && Math.abs(ta.rightGap) <= 2, ta && ('rightGap=' + ta.rightGap));
    ok('TA 侧：图高按源图 0.6 比例（没有 1:1 方框）', ta && Math.abs(ta.ratio - 0.6) < 0.05, ta && ('ratio=' + ta.ratio));
    ok('TA 侧：文图间距就是 7px（±3）', ta && Math.abs(ta.textImgGap - 7) <= 3, ta && ('gap=' + ta.textImgGap));
    ok('TA 侧：图宽跟正文列同宽（不再固定 180）', ta && ta.imgW > ta.bubW * 0.7, ta && ('imgW=' + ta.imgW + ' bubW=' + ta.bubW));

    ok('我侧（photo）：右缝 ≤ 2px', me && Math.abs(me.rightGap) <= 2, me && ('rightGap=' + me.rightGap));
    ok('我侧（photo）：高按源图比例', me && Math.abs(me.ratio - 0.6) < 0.05, me && ('ratio=' + me.ratio));
    ok('我侧（photo）：文图间距 7px（±3）', me && Math.abs(me.textImgGap - 7) <= 3, me && ('gap=' + me.textImgGap));

    console.log('\n[2] 摘掉开屏 splash 存截图（home 路由本身就是聊天页）');
    await ev(`(function(){
      if (XZ.splash && XZ.splash.hide) { try { XZ.splash.hide(); } catch(e){} }
      var b = document.getElementById('boot'); if (b) b.remove();
    })()`);
    await sleep(400);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const shotPath = 'C:/Users/Administrator/Desktop/序字卡/_shots/withtxt_after.png';
    fs.writeFileSync(shotPath, Buffer.from(shot.result.data, 'base64'));
    ok('截图已存 _shots/withtxt_after.png', fs.existsSync(shotPath));

    ok('没有控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具本身出错：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
  }
})();
