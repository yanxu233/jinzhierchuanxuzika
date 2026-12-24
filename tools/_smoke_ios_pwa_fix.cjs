/* 序字卡 · iOS 主屏独立窗口两处收口（2026-12-21）
   用户（iPhone 17 Pro Max · iOS 27.2.1 · Safari 添加到桌面）：
     ① 「聊天功能使用键盘后上方抽搐」
     ② 「美化主页偏移」（美化设置 → 主页的预览样张右移、右侧裁掉）
   A. 壳高不再只认 100dvh：`height:min(calc(100dvh - var(--xzk-kb)),100%)`。
      独立窗口里 100dvh 不跟键盘缩、布局视口（innerHeight／100%）会缩；键盘动画
      那几拍 .app 比布局视口高一截 → 文档溢出 → iOS 把根滚动层推上去再被拉回，
      顶栏跟着一上一下抽。加 100% 上限后原生缩多少壳当帧就矮多少，JS 只补差额。
   B. 主页预览的缩放原点行内钉死 top left（不再只靠外部 CSS），几何行内兜底，
      宽度变了重缩（window resize / xz:vp）。SV 壳缓存新旧混住时旧 CSS 缺
      transform-origin:top left → 默认 50% 50% 按中心缩，430 样张右移半截被裁。
   用法：node tools/_smoke_ios_pwa_fix.cjs（自起 8975；XZ_SERVE=dist 跑产物） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT = 8975;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-iospwa-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (e !== undefined ? ' → ' + JSON.stringify(e) : '')); } };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const read = r => fs.readFileSync(path.join(ROOT, r), 'utf8');

/* ---------- A. 源码口径 ---------- */
const muse = read('css/muse.css');
ok('源码：普通壳高 min(100dvh - kb, 100%)', /\.app\{height:min\(calc\(100dvh - var\(--xzk-kb,0px\)\),100%\)\}/.test(muse));
ok('源码：宽屏壳高 min(100dvh - 36px - kb, 100%)', /\.app\{height:min\(calc\(100dvh - 36px - var\(--xzk-kb,0px\)\),100%\)\}/.test(muse));
ok('源码：全屏壳高 min(100dvh - kb, 100%)', /html\.xz-fs \.app\{height:min\(calc\(100dvh - var\(--xzk-kb,0px\)\),100%\)\}/.test(muse));
const vpjs = read('js/view-profile.js');
ok('源码：预览缩放原点行内钉 top left + left/top 绝对定位',
  /inner\.style\.transformOrigin = 'top left'/.test(vpjs) && /inner\.style\.position = 'absolute'/.test(vpjs) && /inner\.style\.left = '0'/.test(vpjs) && /inner\.style\.top = '0'/.test(vpjs));
ok('源码：预览框 .pf-real 关键几何行内兜底（position:relative / overflow:hidden）',
  /class="pf-real"[^>]*style="position:relative;overflow:hidden;min-height:0"/.test(vpjs));
ok('源码：宽度变了重缩（resize / xz:vp → refitPfPvs）',
  /addEventListener\('resize', function \(\) \{ requestAnimationFrame\(refitPfPvs\); \}\)/.test(vpjs) && /addEventListener\('xz:vp', function \(\) \{ requestAnimationFrame\(refitPfPvs\); \}\)/.test(vpjs));
ok('源码：宽读到 0 时退帧重试（不死缩成 0.45）', /if \(bw < 40\)/.test(vpjs) && /tries <= 30/.test(vpjs));

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SERVE, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=440,956', 'about:blank'], { stdio: 'ignore' });
  let port = 0;
  for (let i = 0; i < 80 && !port; i++) { try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!port) await sleep(150); }
  const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
  const ver = await getJSON('/json/version');
  const bws = new WebSocket(ver.webSocketDebuggerUrl, { perMessageDeflate: false }); await new Promise(r => bws.once('open', r));
  let id = 0; const waits = new Map();
  bws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
  const send = (m, p) => new Promise(res => { const n = ++id; waits.set(n, res); bws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
  const tid = (await send('Target.createTarget', { url: BASE })).result.targetId;
  await sleep(1000);
  const page = (await getJSON('/json/list')).find(t => t.id === tid && t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false }); await new Promise(r => ws.once('open', r));
  let pid = 0; const ww = new Map(); const errs = [];
  ws.on('message', raw => { const m = JSON.parse(raw); if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text); if (m.id && ww.has(m.id)) { ww.get(m.id)(m); ww.delete(m.id); } });
  const s = (m, p) => new Promise(res => { const n = ++pid; ww.set(n, res); ws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
  const ev = e => s('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }).then(r => {
    if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text);
    return r.result && r.result.result && r.result.result.value;
  });
  try {
    await s('Runtime.enable'); await s('Page.enable');
    await s('Emulation.setDeviceMetricsOverride', { width: 440, height: 956, deviceScaleFactor: 3, mobile: true, screenWidth: 440, screenHeight: 956 });
    await s('Network.enable');
    await s('Network.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1' });
    await s('Page.navigate', { url: BASE + '?_iospwa=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`!!(window.XZ && XZ.viewport && document.querySelector('#cxInput'))`)) break; await sleep(150); }
    await ev(`(function(){var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);var g=document.querySelector('.gate');if(g&&g.parentNode)g.parentNode.removeChild(g);return 1})()`);
    await sleep(350);

    /* ---------- B. 壳高钳在布局视口以内 ---------- */
    console.log('\n[B] 壳高 min(…, 100%)：布局视口缩小时 .app 同帧不溢出');
    const base = await ev(`(function(){var a=document.querySelector('.app').getBoundingClientRect();return {h:Math.round(a.height),ih:innerHeight,sh:document.documentElement.scrollHeight};})()`);
    ok('基线：壳高＝视口高、根不可滚', Math.abs(base.h - 956) <= 1 && base.sh <= 956, base);
    const shrink = await ev(`(function(){
      var r=document.documentElement,b=document.body;
      r.style.height='700px'; b.style.height='700px';       /* 模拟 iOS 独立窗：100%／布局视口缩到 700，100dvh 仍 956 */
      var a=document.querySelector('.app').getBoundingClientRect();
      var out={h:Math.round(a.height), ov:Math.round(document.body.scrollHeight), bot:Math.round(a.bottom), bh:Math.round(document.body.clientHeight)};
      return out;
    })()`);
    ok('布局视口缩到 700 而 100dvh 仍 956：壳高跟着收到 700（不溢出 256）', Math.abs(shrink.h - 700) <= 1 && shrink.bot <= 700 && shrink.ov <= 700, shrink);
    const withKb = await ev(`(function(){
      var r=document.documentElement;
      r.style.setProperty('--xzk-kb','200px');
      var a=document.querySelector('.app').getBoundingClientRect();
      var out={h:Math.round(a.height)};
      r.style.height=''; document.body.style.height='';
      var a2=document.querySelector('.app').getBoundingClientRect();
      out.full=Math.round(a2.height);
      r.style.removeProperty('--xzk-kb');
      return out;
    })()`);
    ok('100% 兜底不影响 --xzk-kb 补偿：700 时取 700，满屏时 956−200＝756', Math.abs(withKb.h - 700) <= 1 && Math.abs(withKb.full - 756) <= 1, withKb);

    /* ---------- C. 主页预览：原点行内兜底 / 对齐 / 宽度变了重缩 ---------- */
    console.log('\n[C] 主页实时预览：原点不靠外部 CSS、贴合预览框、宽度变了重缩');
    await ev(`XZ.go('appearance'); 1`);
    for (let i = 0; i < 90; i++) { if (await ev(`!!document.querySelector('#apTabs [data-tk="profile"]')`)) break; await sleep(150); }
    await ev(`(function(){var t=document.querySelector('#apTabs [data-tk="profile"]');if(t)t.click();return 1;})()`);
    for (let i = 0; i < 60; i++) { if (await ev(`!!document.querySelector('#pfPv .pfpage') && document.querySelector('#pfPv .pf-real').clientWidth > 100`)) break; await sleep(120); }
    await sleep(300);

    const pvInfo = () => ev(`(function(){
      var pv=document.querySelector('#pfPv'), box=pv.querySelector('.pf-real'), pg=box.querySelector('.pfpage');
      var br=box.getBoundingClientRect(), pr=pg.getBoundingClientRect();
      var cs=getComputedStyle(box), ps=getComputedStyle(pg);
      return {boxL:Math.round(br.left*10)/10, boxR:Math.round(br.right*10)/10, boxW:box.clientWidth,
        pgL:Math.round(pr.left*10)/10, pgR:Math.round(pr.right*10)/10, pgW:Math.round(pr.width*10)/10,
        origin:ps.transformOrigin, pos:cs.position, ov:cs.overflow, inlineOrigin:pg.style.transformOrigin,
        fitW:pv.__pfFitW, tr:pg.style.transform};
    })()`);
    let pi = await pvInfo();
    ok('预览样张左缘贴预览框内缘、右缘贴框（不右移/不裁）',
      Math.abs(pi.pgL - pi.boxL) <= 1.5 && Math.abs(pi.pgR - pi.boxR) <= 1.5, pi);
    ok('原点行内是 top left（computed 0px 0px）', /^(top left|left top)$/.test(pi.inlineOrigin) && /^0px 0px$/.test(pi.origin), pi);
    ok('预览框几何行内兜底：position relative + overflow hidden', pi.pos === 'relative' && pi.ov === 'hidden', pi);

    /* 旧 CSS 混住：把外部规则改成中心原点（普通重量，不 !important），重存拟合后行内必须赢 */
    const stale = await ev(`(function(){
      var st=document.createElement('style'); st.id='xzStaleOrigin'; st.textContent='#pfPv .pfpage{transform-origin:50% 50%}';
      document.head.appendChild(st);
      var pg=document.querySelector('#pfPv .pfpage'); pg.style.transformOrigin='';
      XZ.fitPfPv(document);
      var box=document.querySelector('#pfPv .pf-real'), pr=pg.getBoundingClientRect(), br=box.getBoundingClientRect();
      var out={origin:getComputedStyle(pg).transformOrigin, inline:pg.style.transformOrigin,
        dl:Math.round((pr.left-br.left)*10)/10, dr:Math.round((br.right-pr.right)*10)/10};
      st.remove();
      return out;
    })()`);
    ok('旧 CSS 写中心原点也不怕：fitPfPv 当场把原点钉回 top left、左右仍贴合',
      /^0px 0px$/.test(stale.origin) && /^(top left|left top)$/.test(stale.inline) && Math.abs(stale.dl) <= 1.5 && Math.abs(stale.dr) <= 1.5, stale);

    /* 宽度变了（转屏 / 窗口变宽变窄）→ resize 自动重缩 */
    await s('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true, screenWidth: 390, screenHeight: 844 });
    await ev(`window.dispatchEvent(new Event('resize')); 1`);
    await sleep(500);
    pi = await pvInfo();
    const kExpect = pi.boxW / 430;
    const kGot = parseFloat((pi.tr.match(/scale\(([\d.]+)\)/) || [])[1] || '0');
    ok('宽度变窄后自动重缩到新框宽', Math.abs(kGot - kExpect) < 0.01 && Math.abs(pi.pgR - pi.boxR) <= 1.5, { kGot, kExpect, pi });
    await s('Emulation.setDeviceMetricsOverride', { width: 440, height: 956, deviceScaleFactor: 3, mobile: true, screenWidth: 440, screenHeight: 956 });
    await ev(`window.dispatchEvent(new Event('resize')); 1`);
    await sleep(500);

    /* 隐藏态量到 0：不许定死在 0.45，等框有宽后补缩 */
    const hidden = await ev(`new Promise(function(done){
      var pv=document.querySelector('#pfPv'), box=pv.querySelector('.pf-real'), pg=box.querySelector('.pfpage');
      pv.style.display='none'; delete pv.__pfFitW; XZ.fitPfPv(document);
      requestAnimationFrame(function(){
        requestAnimationFrame(function(){
          pv.style.display='';
          setTimeout(function(){
            var br=box.getBoundingClientRect(), pr=pg.getBoundingClientRect();
            var k=parseFloat((pg.style.transform.match(/scale\\(([\\d.]+)\\)/)||[])[1]||'0');
            done({k:k, expect:box.clientWidth/430, dl:Math.round(pr.left-br.left), dr:Math.round(br.right-pr.right)});
          }, 120);
        });
      });
    })`);
    ok('隐藏态读到 0 宽后退帧重试：有宽后按新宽缩好、左右贴合',
      Math.abs(hidden.k - hidden.expect) < 0.01 && Math.abs(hidden.dl) <= 1.5 && Math.abs(hidden.dr) <= 1.5 && hidden.k > 0.5, hidden);

    ok('全程零 JS 异常', errs.length === 0, errs.slice(0, 3));
    console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  } catch (e) {
    console.error('量具自身出错：' + (e && e.stack || e));
    fail++;
  } finally {
    try { ws.close(); } catch (e) {}
    try { bws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
