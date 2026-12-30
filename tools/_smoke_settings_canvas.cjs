/* ===========================================================
   _smoke_settings_canvas.cjs — 设置页族画布归中性素白 · 藏天气层（v564，2026-12-31）
   用户：「为什么设置页面有莫名其妙的颜色和闪屏？」
   病根：v523 设置页让出实底、v529 pane 路由页一起透明后，设置族露出 body 的
   季节底色 + v475 两团环境光（--amb-a 蓝 / --amb-b 暖棕），.atmo 的雪/雨在背后持续动；
   玻璃卡（72% 白 + blur(28px) saturate(190%)）把它们放大透出来 = 莫名颜色 + 闪屏。
   改法：v564 给 settings / ta / appearance / barbtn / feats / records / records/calls /
   watch / watch/contact / perm 藏掉 .flakes/.atmo，并铺中性素白渐变（夜＝深炭灰），
   用户上传整站壁纸（html[data-bg="user"]）时不铺。
   跑法：node tools/_smoke_settings_canvas.cjs（XZ_SERVE=dist 量 dist，静态仍读源码）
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
const PROFILE = path.join(os.tmpdir(), 'xz-setcanvas-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.json': 'application/json', '.jpg': 'image/jpeg' };
function serve() {
  return new Promise((res) => {
    const s = http.createServer((req, rep) => {
      let rel = decodeURIComponent((req.url || '/').split('?')[0]);
      if (rel === '/') rel = '/index.html';
      const file = path.join(SERVE, rel.replace(/^\/+/, ''));
      if (!file.startsWith(SERVE) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        rep.writeHead(404); rep.end('not found'); return;
      }
      rep.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(rep);
    });
    s.listen(0, '127.0.0.1', () => res({ server: s, port: s.address().port }));
  });
}

(async () => {
  console.log('=== 设置页族画布归中性素白（' + (process.env.XZ_SERVE === 'dist' ? 'dist' : '源码') + '） ===');

  /* ---------- [0] 静态 ---------- */
  console.log('\n[0] 静态：v564 段');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const at564 = css.lastIndexOf('/* ===================== v564 · 设置页族画布归中性素白');
  const v564 = at564 >= 0 ? css.slice(at564) : '';
  const at529 = css.indexOf('v529 · 路由页透出环境底');
  ok('S1 v564 段存在且排在文件末尾（晚于 v529 透明段）',
    at564 >= 0 && at564 > at529 && v564.length > 800, at564 + ' > ' + at529);
  const rule = v564.replace(/\/\*[\s\S]*?\*\//g, '');
  const views = ['settings', 'ta', 'appearance', 'barbtn', 'feats', 'records', 'records/calls', 'watch', 'watch/contact', 'perm'];
  ok('S2 十类设置族视图都藏 .flakes 与 .atmo',
    views.every(v => rule.indexOf('body[data-view="' + v + '"] .flakes') >= 0) &&
    views.every(v => rule.indexOf('body[data-view="' + v + '"] .atmo') >= 0) &&
    /display:none!important/.test(rule));
  ok('S3 画布只认非用户壁纸：html:not([data-bg="user"]) 守卫 + 三种容器',
    /html:not\(\[data-bg="user"\]\) body\[data-view="settings"\] \.view\.stpage/.test(rule) &&
    /html:not\(\[data-bg="user"\]\) body\[data-view="ta"\] \.view\.pane-page/.test(rule) &&
    /html:not\(\[data-bg="user"\]\) body\[data-view="watch"\] \.view\.wv-page/.test(rule));
  ok('S4 昼/夜中性素白底色（#f1f2f4 / #141518）与三段中性渐变',
    /background-color:#f1f2f4/.test(rule) && /background-color:#141518/.test(rule) &&
    /radial-gradient\(120% 46% at 50% -8%, #ffffff 0%, rgba\(255,255,255,0\) 62%\)/.test(rule) &&
    /linear-gradient\(180deg, #f4f4f6 0%, #eceef1 100%\)/.test(rule) &&
    /linear-gradient\(180deg, #1c1d21 0%, #131417 100%\)/.test(rule));
  ok('S5 v564 不带蓝/暖环境光（--amb-a / --amb-b 不出现）',
    !/--amb-[ab]\b/.test(rule) && !/#f2f3f2/i.test(rule));
  ok('S6 反向对照：v523/v529 的透明规则仍在前面（v564 是高特异度覆盖，不是删除）',
    /body\[data-view="settings"\] \.view\.stpage,\s*html\[data-theme="night"\] body\[data-view="settings"\] \.view\.stpage\{background:transparent\}/.test(css) &&
    /html body\[data-view\] \.view\.stpage/.test(css) && at564 > css.indexOf('html body[data-view] .view.stpage'));

  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const web = await serve();
  const BASE = 'http://127.0.0.1:' + web.port + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore', env: Object.assign({}, process.env,
      { http_proxy: '', https_proxy: '', HTTP_PROXY: '', HTTPS_PROXY: '' }) });

  let ws;
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port, path: p }, (r) => {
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
    const errors = [];
    let id = 0; const waits = new Map();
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
      if (r.error) throw new Error('CDP error: ' + r.error);
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const tok = String(Date.now());
    await send('Page.navigate', { url: BASE + '?_to=' + tok + '#/home' });
    for (let i = 0; i < 120; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!XZ.data`);
      if (ready) break;
      await sleep(150);
    }
    await sleep(600);
    await ev(`(function(){
      var st = document.createElement('style');
      st.id = 'xz-setcanvas-test-hide';
      st.textContent = '.hello,#boot,.boot{display:none!important}';
      document.head.appendChild(st);
      try { XZ.splash.hide(); } catch (e) {}
      var b = document.getElementById('boot'); if (b) b.remove();
      document.querySelectorAll('.confirm,.night-ask,.toast-stack .toast').forEach(function(e){ try { e.remove(); } catch (x) {} });
      return 1;
    })()`);
    await sleep(500);
    await ev(`location.hash = '#/settings'; 1`);
    await sleep(1200);
    await ev(`document.querySelectorAll('.confirm,.night-ask,.toast-stack .toast,.xz-upd-panel').forEach(function(e){ try { e.remove(); } catch (x) {} }); 1`);
    await sleep(1500);

    const snap = async () => {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      return Buffer.from(r.result.data, 'base64');
    };
    const pick = `(function(){
      var v = document.querySelector('.view.stpage') || document.querySelector('.view.pane-page') || document.querySelector('.view.wv-page');
      var at = document.querySelector('.atmo');
      var fl = document.querySelector('.flakes');
      var card = document.querySelector('.dv-grp.pcard');
      return {
        bg: v ? getComputedStyle(v).backgroundColor : null,
        bgImg: v ? getComputedStyle(v).backgroundImage : '',
        atmoDisp: at ? getComputedStyle(at).display : 'no-atmo',
        flakesDisp: fl ? getComputedStyle(fl).display : 'no-flakes',
        cardBg: card ? getComputedStyle(card).backgroundColor : null,
        cardR: card ? getComputedStyle(card).borderRadius : null,
        anims: (document.getAnimations ? document.getAnimations() : []).filter(function (a) {
          return /flake|rain|fog|warm|wind|snow|drop/.test(a.animationName || '');
        }).length
      };
    })()`;

    console.log('\n[1] #/settings：中性素白画布 + 藏天气层 + 静态帧');
    const s1 = await ev(pick);
    ok('设置页画布不透明中性素白 #f1f2f4', s1.bg === 'rgb(241, 242, 244)', s1.bg);
    ok('画布渐变只含中性白/黑，无蓝暖环境色',
      /linear-gradient/.test(s1.bgImg || '') && !/140,\s*172,\s*201|204,\s*186,\s*162/.test(s1.bgImg || ''),
      (s1.bgImg || '').slice(0, 80));
    ok('.atmo 与 .flakes 都被藏掉，天气粒子动画 0 个',
      s1.atmoDisp === 'none' && (s1.flakesDisp === 'none' || s1.flakesDisp === 'no-flakes') && s1.anims === 0,
      JSON.stringify({ atmo: s1.atmoDisp, flakes: s1.flakesDisp, anims: s1.anims }));
    ok('分组玻璃卡样式仍在（20px 圆角、72% 白底）',
      s1.cardR === '20px' && /\/\s*0\.72\)/.test(String(s1.cardBg)), s1.cardR + ' / ' + s1.cardBg);
    const f1 = await snap(); await sleep(450);
    const f2 = await snap(); await sleep(450);
    const f3 = await snap();
    ok('连拍三帧逐字节相同（页面不再持续闪动）', f1.equals(f2) && f2.equals(f3));

    console.log('\n[2] 夜间档：深炭灰画布，同样稳定');
    await ev(`XZ.data.settings.theme='night'; XZ.save(); XZ.applyTheme(); 1`);
    await sleep(500);
    const n1 = await ev(pick);
    ok('夜间画布 #141518、天气层仍藏',
      n1.bg === 'rgb(20, 21, 24)' && n1.atmoDisp === 'none' && n1.anims === 0,
      JSON.stringify({ bg: n1.bg, atmo: n1.atmoDisp, anims: n1.anims }));
    const nf1 = await snap(); await sleep(450);
    const nf2 = await snap();
    ok('夜间连拍两帧逐字节相同', nf1.equals(nf2));
    await ev(`XZ.data.settings.theme='glass'; XZ.save(); XZ.applyTheme(); 1`);
    await sleep(450);

    console.log('\n[3] 设置族子页画布同样归中性素白、天气层藏');
    for (const rt of ['ta', 'appearance', 'feats', 'records', 'watch']) {
      await ev(`XZ.go(${JSON.stringify(rt)}); 1`);
      await sleep(1000);
      const s = await ev(pick);
      ok(rt + ' 画布 #f1f2f4 且 .atmo 藏掉',
        s.bg === 'rgb(241, 242, 244)' && s.atmoDisp === 'none',
        JSON.stringify({ bg: s.bg, atmo: s.atmoDisp }));
    }

    console.log('\n[4] 用户整站壁纸照旧露出（不铺中性画布）');
    await ev(`XZ.go('settings'); 1`);
    await sleep(900);
    await ev(`document.documentElement.setAttribute('data-bg','user'); 1`);
    await sleep(200);
    const u1 = await ev(pick);
    ok('data-bg=user 时设置页画布回透明，天气层仍藏',
      u1.bg === 'rgba(0, 0, 0, 0)' && u1.atmoDisp === 'none',
      JSON.stringify({ bg: u1.bg, atmo: u1.atmoDisp }));
    await ev(`document.documentElement.removeAttribute('data-bg'); 1`);
    await sleep(200);

    console.log('\n[5] 聊天页天气层照旧（本修只作用设置族）');
    await ev(`XZ.go('home'); 1`);
    await sleep(1000);
    const c1 = await ev(`(function(){var a=document.querySelector('.atmo');return a?{disp:getComputedStyle(a).display,kids:a.children.length,parent:a.parentNode&&a.parentNode.id}:null;})()`);
    ok('聊天页 .atmo 仍在且未藏', !!c1 && c1.disp !== 'none' && c1.kids > 0, JSON.stringify(c1));

    console.log('\n[6] 320 窄屏不横溢');
    await ev(`XZ.go('settings'); 1`);
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: false });
    await sleep(900);
    const o320 = await ev(`({doc: document.documentElement.scrollWidth - innerWidth, body: document.body.scrollWidth - innerWidth})`);
    ok('320 宽设置页无横向溢出', o320.doc <= 0 && o320.body <= 0, JSON.stringify(o320));

    console.log('\n[7] 零异常');
    ok('全程无运行时异常', errors.length === 0, errors.slice(0, 3));

    ws.close();
  } catch (e) {
    fail++; console.log('  FAIL  运行异常 ' + (e && e.stack || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    web.server.close();
  }
  console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
