/* ===========================================================
   _smoke_kb_gift.cjs — 礼物「写给 TA 的话」被键盘压住 · 切后台炸音
   ------------------------------------------------------------
   用户（iPhone 17 Pro Max · iOS 26.6.1 · Safari 加到桌面）：
     ① 「想编辑送给 xx 的话那里点击后屏幕有问题，会被输入法遮挡，无法正常使用」
     ② 「把网页浏览器切换到后台会炸音」

   ① 的量法与口径：
     iOS 独立窗口里键盘只缩 innerHeight／不改 100dvh 时，老口径
     `dvh − vv.height − vv.offsetTop` 恒为 0，壳不缩 → 礼物面板下半截
     （留言框＋「送给 X」）落在键盘后。现在 measure() 补一路
     `dvh − min(dvh, innerHeight)`（差 >90px 才认），量具就把 innerHeight
     打到 558 来验这一路：--xzk-kb=336、壳底 558、页脚与留言框都在壳底之上。

   ② 的病根与口径（js/sound.js）：
     iOS 切后台会把 AudioContext 冻住（currentTime 停走），回复链还在跑，
     每一句消息音都排进同一个冻结时刻，回前台一起炸出来。现在：
     document.hidden 时 play／playTap／weatherTap／rumble 一律不排，
     天气底噪渐隐后主动 suspend()；回前台 resume 并 wxApply()。
     量具用「改写 document.hidden + 派 visibilitychange」走同一条真实分支。

   跑法：node tools/_smoke_kb_gift.cjs（自起 8936 静态服务）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = Number(process.env.XZ_PORT || 8936);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-kb-gift-' + Date.now());

process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 440, VH = 894;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(String(req.url || '/').split('?')[0]);
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; res.end('nope'); return; }
  res.setHeader('Content-Type', MIME[path.extname(f).toLowerCase()] || 'application/octet-stream');
  fs.createReadStream(f).pipe(res);
});

function getJSON(port, p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: port, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  await new Promise((r) => server.listen(PORT_HTTP, '127.0.0.1', r));
  console.log('静态服务 http://127.0.0.1:' + PORT_HTTP);

  /* ---------- A. 源码口径 ---------- */
  const srcVp = fs.readFileSync(path.join(ROOT, 'js/viewport.js'), 'utf8');
  const srcSnd = fs.readFileSync(path.join(ROOT, 'js/sound.js'), 'utf8');
  const srcDiag = fs.readFileSync(path.join(ROOT, 'js/diag.js'), 'utf8');
  console.log('\n[A] 源码口径');
  ok('viewport: 补了 innerHeight 那一路', /Math\.min\(layoutH,\s*inner\)/.test(srcVp) && /byInner/.test(srcVp));
  ok('viewport: 只认 >90px 的差（挡浏览器工具栏）', /byInner\s*>\s*90/.test(srcVp));
  ok('viewport: 挂了 visualViewport 的 scroll', /vv\.addEventListener\('scroll'/.test(srcVp));
  ok('viewport: 焦点读数留给诊断', /lastFocus:\s*function/.test(srcVp));
  ok('diag: 诊断打最近编辑那几个数', /最近编辑/.test(srcDiag) && /vvTop=/.test(srcDiag));
  ok('sound: 后台闸 bgQuiet', /function bgQuiet\(\)/.test(srcSnd));
  ok('sound: 后台不排 playSeq（铃声例外）', /if \(!force && bgQuiet\(\)\) return false;/.test(srcSnd) &&
    /playSeq\(cfg\.preset, null, true\)/.test(srcSnd));
  ok('sound: play/playTap/weatherTap/rumble 都有闸', (srcSnd.match(/bgQuiet\(\)/g) || []).length >= 6);
  ok('sound: 切后台先渐隐再 suspend', /bgHidden/.test(srcSnd) && /actx\.suspend\(\)/.test(srcSnd) && /bgShown/.test(srcSnd));
  ok('sound: 响铃时不挂起', /ringTimer \|\| ringAudio/.test(srcSnd));

  /* ---------- 起 Chrome ---------- */
  const errors = [];
  let dbgPort = 0;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 100 && !dbgPort; i++) {
      try { dbgPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!dbgPort) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON(dbgPort, '/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.text || 'err') + ' :: ' + expr.slice(0, 100));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT_HTTP + '/index.html?_t=' + tok + '#/chuanxun' });
      for (let i = 0; i < 100; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('[data-act="gift"]')`);
        if (ready) { await sleep(450); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来');
    };
    await nav();
    await ev(`localStorage.clear()`); await nav();
    await ev(`(function(){var b=document.querySelector('.hello-note button, .hello button');if(b)b.click();return 1;})()`);
    await sleep(300);

    /* ---------- B. 礼物详情：innerHeight 认了键盘，壳就要让位 ---------- */
    console.log('\n[B] 礼物留言框：innerHeight 缩了、100dvh 没缩');
    await ev(`document.querySelector('[data-act="gift"]').click()`);
    await sleep(320);
    await ev(`document.querySelector('#giftPanel .gift-item').click()`);
    await sleep(320);
    const base = await ev(`(function(){
      var a=document.querySelector('.app').getBoundingClientRect();
      return {appH:Math.round(a.height), kb:XZ.viewport.keyboard()};
    })()`);
    ok('没键盘时壳是整屏高', Math.abs(base.appH - VH) <= 2 && base.kb === 0, JSON.stringify(base));

    /* 模拟 iOS：innerHeight 缩到 558，100dvh 仍是 894（probe 高度不动） */
    await ev(`(function(){
      if (!Object.getOwnPropertyDescriptor(window,'innerHeight') || Object.getOwnPropertyDescriptor(window,'innerHeight').configurable) {
        Object.defineProperty(window, 'innerHeight', { configurable: true, get: function () { return 558; } });
      }
      document.querySelector('#gfWish').focus();
      window.dispatchEvent(new Event('resize'));
      window.visualViewport && window.visualViewport.dispatchEvent(new Event('resize'));
      return true;
    })()`);
    await sleep(420);
    const kbOn = await ev(`(function(){
      function R(s){var e=document.querySelector(s);if(!e)return null;var r=e.getBoundingClientRect();
        return {t:Math.round(r.top),b:Math.round(r.bottom),h:Math.round(r.height)};}
      return {
        kb:XZ.viewport.keyboard(),
        css:(getComputedStyle(document.documentElement).getPropertyValue('--xzk-kb')||'').trim(),
        app:R('.app'), panel:R('#giftPanel'), foot:R('#giftPanel .gf-foot'),
        wish:R('#gfWish'), send:R('#giftPanel [data-act="gf-send"]'),
        lf:XZ.viewport.lastFocus()
      };
    })()`);
    ok('--xzk-kb 量到 336（走 innerHeight 那一路）', kbOn.kb === 336 && kbOn.css === '336px', JSON.stringify({ kb: kbOn.kb, css: kbOn.css }));
    ok('壳底收在 558', Math.abs(kbOn.app.b - 558) <= 2, 'app.b=' + kbOn.app.b);
    ok('页脚整行在壳底之上', kbOn.foot.b <= kbOn.app.b + 1, 'foot.b=' + kbOn.foot.b);
    ok('「送给 X」在壳底之上', kbOn.send && kbOn.send.b <= kbOn.app.b + 1, 'send.b=' + (kbOn.send && kbOn.send.b));
    ok('留言框在壳底之上', kbOn.wish.b <= kbOn.app.b + 1, 'wish.b=' + kbOn.wish.b);
    ok('诊断读数记下这一拍（byInner 走通）', !!kbOn.lf && kbOn.lf.byInner > 90 && kbOn.lf.inner === 558 && kbOn.lf.active === 'gfWish',
      JSON.stringify(kbOn.lf));

    /* 反向：两个都没缩（浏览器工具栏那种几十像素）不许当键盘 */
    await ev(`(function(){
      Object.defineProperty(window, 'innerHeight', { configurable: true, get: function () { return 894; } });
      document.querySelector('#gfWish').blur();
      window.dispatchEvent(new Event('resize'));
      return true;
    })()`);
    await sleep(320);
    const kbOff = await ev(`(function(){
      var a=document.querySelector('.app').getBoundingClientRect();
      return {kb:XZ.viewport.keyboard(), appH:Math.round(a.height), attr:document.documentElement.getAttribute('data-kb')};
    })()`);
    ok('innerHeight 复原 → 补偿归零、壳回整屏', kbOff.kb === 0 && !kbOff.attr && Math.abs(kbOff.appH - VH) <= 2, JSON.stringify(kbOff));

    /* ---------- C. 切后台：不再排声音、上下文挂起 ---------- */
    console.log('\n[C] 切后台：一声不排、上下文挂起');
    await ev(`(function(){
      /* 打开天气底噪，保证 actx 有真的输出链 */
      var d=XZ.data.settings; d.wxNoise=d.wxNoise||{}; d.wxNoise.on=true; d.wxNoise.vol=30;
      XZ.sound.ambient.set(true); XZ.sound.ambient.setVol(30);
      document.dispatchEvent(new MouseEvent('pointerdown'));  /* 解锁手势 */
      return 1;
    })()`);
    await sleep(400);
    await ev(`(function(){
      /* 数振荡器：后台这一拍如果还排声音，这个数就会涨 */
      window.__osc = 0;
      var P = (window.AudioContext || window.webkitAudioContext).prototype;
      if (!P.__patched) {
        var orig = P.createOscillator;
        P.createOscillator = function () { window.__osc = (window.__osc || 0) + 1; return orig.apply(this, arguments); };
        P.__patched = true;
      }
      return 1;
    })()`);
    const before = await ev(`({osc:window.__osc, state:(XZ.sound.probe()||{}).ctx})`);

    /* 真实分支：改写 document.hidden 再派 visibilitychange */
    await ev(`(function(){
      Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return true; } });
      document.dispatchEvent(new Event('visibilitychange'));
      return 1;
    })()`);
    await sleep(500);
    const hid = await ev(`(function(){
      var p = XZ.sound.probe();
      return {ctx:p.ctx, played:XZ.sound.play('partnerMsg'), tap:XZ.sound.tapVariant(null,1),
        osc:window.__osc, hidden:document.hidden};
    })()`);
    ok('后台时按钮音／消息音都不响', hid.played === false && hid.tap === false, JSON.stringify(hid));
    ok('后台时一记振荡器都没排', hid.osc === before.osc, 'osc ' + before.osc + ' → ' + hid.osc);
    ok('后台时上下文挂起（suspended）', hid.ctx === 'suspended', 'ctx=' + hid.ctx);

    /* 回前台：恢复并重新推底噪 */
    await ev(`(function(){
      Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return false; } });
      document.dispatchEvent(new Event('visibilitychange'));
      return 1;
    })()`);
    await sleep(500);
    const shown = await ev(`(function(){
      var p = XZ.sound.probe();
      var amb = XZ.sound.ambient.probe ? XZ.sound.ambient.probe() : null;
      return {ctx:p.ctx, master: amb ? amb.master : null, played:XZ.sound.play('partnerMsg')};
    })()`);
    ok('回前台上下文恢复 running', shown.ctx === 'running', 'ctx=' + shown.ctx);
    ok('回前台底噪增益重新推上去', shown.master != null && shown.master > 0.01, 'master=' + shown.master);

    ok('全程零异常', errors.length === 0, errors.slice(0, 1).join(' | '));
    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
})().catch(e => { console.error('量具崩了：', e && e.message); try { server.close(); } catch (_) {} process.exit(1); });
