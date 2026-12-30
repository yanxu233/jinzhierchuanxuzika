/* ===========================================================
   _smoke_pages_canvas.cjs — 其余内容路由与整页弹层画布归中性素白 · 藏天气层（v565，2026-12-31）
   用户问「还有类似问题吗？」（接 v564 设置页族）：
   ① 信箱 / 占卜 / 抽字符 / 商城 / 外卖 / 揉一揉 / 经期 / 电台 的 .view 也透明，
      body 季节底 + 两团环境光（--amb-a 蓝 / --amb-b 暖棕）与 .atmo 天气粒子照旧透上来；
   ② 所有整页弹层 .sheet-full 在 v475 铺了 --amb-a/--amb-b 两团蓝暖径向光。
   改法：v565 给这八路由藏 .flakes/.atmo 并铺中性素白渐变（夜＝深炭灰）；
   .sheet-full 的两团蓝暖环境光换成同款中性白/浅灰渐变。
   跑法：node tools/_smoke_pages_canvas.cjs（XZ_SERVE=dist 量 dist，静态仍读源码）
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
const PROFILE = path.join(os.tmpdir(), 'xz-pagecanvas-' + Date.now());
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
  console.log('=== 其余内容路由与整页弹层画布（' + (process.env.XZ_SERVE === 'dist' ? 'dist' : '源码') + '） ===');

  /* ---------- [0] 静态 ---------- */
  console.log('\n[0] 静态：v565 段');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const at565 = css.lastIndexOf('/* ===================== v565 · 其余内容路由与整页弹层画布归中性素白');
  const v565 = at565 >= 0 ? css.slice(at565) : '';
  const rule = v565.replace(/\/\*[\s\S]*?\*\//g, '');
  ok('S1 v565 段存在', at565 >= 0 && v565.length > 800, at565);
  const views = ['letter', 'divine', 'glyph', 'shop', 'takeout', 'rua', 'period', 'radio'];
  ok('S2 八个路由都藏 .flakes 与 .atmo',
    views.every(v => rule.indexOf('body[data-view="' + v + '"] .flakes') >= 0) &&
    views.every(v => rule.indexOf('body[data-view="' + v + '"] .atmo') >= 0) &&
    /display:none!important/.test(rule));
  ok('S3 八路由中性画布（昼/夜）+ data-bg 守卫',
    /html:not\(\[data-bg="user"\]\) body\[data-view="letter"\] \.view\.lt/.test(rule) &&
    /html:not\(\[data-bg="user"\]\) body\[data-view="radio"\] \.view\.rd-page/.test(rule) &&
    /html\[data-theme="night"\]:not\(\[data-bg="user"\]\) body\[data-view="divine"\] \.view\.dv-page/.test(rule) &&
    /background-color:#f1f2f4/.test(rule) && /background-color:#141518/.test(rule));
  ok('S4 .sheet-full 换成中性画布（昼 #f1f2f4 / 夜 #141518）且段内不出现 --amb-*',
    /\.sheet-full\{[\s\S]*?background-color:#f1f2f4/.test(rule) &&
    /html\[data-theme="night"\] \.sheet-full\{[\s\S]*?background-color:#141518/.test(rule) &&
    !/--amb-[ab]\b/.test(rule));
  const oldSheet = css.indexOf('html[data-theme="night"] .sheet-full');
  ok('S5 反向对照：v475 的蓝暖环境光规则仍在 v565 之前',
    oldSheet >= 0 && at565 > oldSheet && /var\(--amb-a/.test(css.slice(oldSheet - 600, oldSheet)));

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
    await sleep(900);
    const clean = `(function(){
      var b = document.getElementById('boot'); if (b) b.remove();
      var ok = document.querySelector('.hello-ok'); if (ok) { try { ok.click(); } catch (e) {} }
      document.querySelectorAll('.hello,.confirm,.night-ask,.toast-stack .toast,.xz-upd-panel').forEach(function (e) { try { e.remove(); } catch (x) {} });
      return 1;
    })()`;
    await ev(`(function(){var st=document.createElement('style');st.textContent='.hello,#boot,.boot{display:none!important}';document.head.appendChild(st);return 1;})()`);
    await ev(clean); await sleep(400); await ev(clean);

    const snap = async () => {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      return Buffer.from(r.result.data, 'base64');
    };
    const pageInfo = `(function(){
      var v = document.querySelector('.stage > .view');
      if (!v) return { no: 1 };
      var cs = getComputedStyle(v);
      var at = document.querySelector('.atmo'), fl = document.querySelector('.flakes');
      var anims = (document.getAnimations ? document.getAnimations() : []).filter(function (a) {
        return /flake|rain|fog|warm|wind|snow|drop|rumble|drift/.test(a.animationName || '');
      }).length;
      return {
        cls: v.className, bg: cs.backgroundColor, bgImg: cs.backgroundImage || '',
        atmo: at ? getComputedStyle(at).display : 'no-atmo',
        flakes: fl ? getComputedStyle(fl).display : 'no-flakes', anims: anims
      };
    })()`;

    console.log('\n[1] 八个内容路由：中性素白画布 + 天气层藏');
    for (const rt of ['letter', 'divine', 'glyph', 'shop', 'takeout', 'rua', 'period', 'radio']) {
      await ev(`location.hash = '#/${rt}'; 1`);
      await sleep(1100);
      await ev(clean);
      await sleep(250);
      const s = await ev(pageInfo);
      ok(rt + ' 画布 #f1f2f4 不透明无蓝暖 · .atmo/.flakes 藏 · 天气动画 0',
        !!s && !s.no && s.bg === 'rgb(241, 242, 244)' &&
        /linear-gradient/.test(s.bgImg || '') && !/140,\s*172,\s*201|204,\s*186,\s*162/.test(s.bgImg || '') &&
        s.atmo === 'none' && (s.flakes === 'none' || s.flakes === 'no-flakes') && s.anims === 0,
        JSON.stringify({ bg: s && s.bg, atmo: s && s.atmo, flakes: s && s.flakes, anims: s && s.anims }));
    }

    console.log('\n[2] 信箱静态帧稳定 + 夜间画布 + 用户壁纸');
    await ev(`location.hash = '#/letter'; 1`);
    await sleep(1000);
    const f1 = await snap(); await sleep(420);
    const f2 = await snap();
    ok('信箱连拍两帧逐字节相同', f1.equals(f2));
    await ev(`XZ.data.settings.theme='night'; XZ.save(); XZ.applyTheme(); 1`);
    await sleep(450);
    const nl = await ev(pageInfo);
    ok('夜间信箱画布 #141518、天气层仍藏',
      nl.bg === 'rgb(20, 21, 24)' && nl.atmo === 'none' && nl.anims === 0,
      JSON.stringify({ bg: nl.bg, atmo: nl.atmo }));
    await ev(`document.documentElement.setAttribute('data-bg','user'); 1`);
    await sleep(200);
    const ul = await ev(pageInfo);
    ok('data-bg=user 时信箱画布回透明（用户壁纸露出），天气层仍藏',
      ul.bg === 'rgba(0, 0, 0, 0)' && ul.atmo === 'none',
      JSON.stringify({ bg: ul.bg, atmo: ul.atmo }));
    await ev(`document.documentElement.removeAttribute('data-bg'); XZ.data.settings.theme='glass'; XZ.save(); XZ.applyTheme(); 1`);
    await sleep(400);

    console.log('\n[3] 整页弹层 .sheet-full：中性画布（去蓝暖环境光）');
    for (const p of [['notify', 'XZ.openNotifySettings()'], ['sound', 'XZ.openSoundSettings()'], ['lang', 'XZ.openLangPanel()'], ['export', 'XZ.openExportData()'], ['version', 'XZ.openVersion()']]) {
      await ev(`try { ${p[1]}; } catch (e) {} 1`);
      await sleep(700);
      await ev(clean);
      await sleep(150);
      const s = await ev(`(function(){
        var sf = document.querySelector('.sheet-full');
        if (!sf) return null;
        var cs = getComputedStyle(sf);
        return { bg: cs.backgroundColor, img: cs.backgroundImage || '' };
      })()`);
      ok(p[0] + ' 整页弹层画布 #f1f2f4 且无蓝暖环境光',
        !!s && s.bg === 'rgb(241, 242, 244)' &&
        /linear-gradient/.test(s.img || '') && !/140,\s*172,\s*201|204,\s*186,\s*162/.test(s.img || ''),
        s && (s.bg + ' / ' + String(s.img).slice(0, 60)));
      await ev(`try { XZ.closeSheet(); } catch (e) {} 1`);
      await sleep(350);
    }
    await ev(`XZ.data.settings.theme='night'; XZ.save(); XZ.applyTheme(); 1`);
    await sleep(400);
    await ev(`try { XZ.openLangPanel(); } catch (e) {} 1`);
    await sleep(650);
    const ns = await ev(`(function(){var sf=document.querySelector('.sheet-full');if(!sf)return null;var cs=getComputedStyle(sf);return {bg:cs.backgroundColor,img:cs.backgroundImage||''};})()`);
    ok('夜间整页弹层画布 #141518 且无蓝暖环境光',
      !!ns && ns.bg === 'rgb(20, 21, 24)' && !/140,\s*172,\s*201|204,\s*186,\s*162/.test(ns.img || ''),
      ns && ns.bg);
    await ev(`try { XZ.closeSheet(); } catch (e) {} 1`);
    await sleep(300);
    await ev(`XZ.data.settings.theme='glass'; XZ.save(); XZ.applyTheme(); 1`);
    await sleep(400);

    console.log('\n[4] 聊天页天气层照旧（只改内容路由与弹层）');
    await ev(`location.hash = '#/home'; 1`);
    await sleep(1100);
    const c1 = await ev(`(function(){var a=document.querySelector('.atmo');return a?{disp:getComputedStyle(a).display,kids:a.children.length}:null;})()`);
    ok('聊天页 .atmo 仍在且未藏', !!c1 && c1.disp !== 'none' && c1.kids > 0, JSON.stringify(c1));

    console.log('\n[5] 320 窄屏不横溢');
    await ev(`location.hash = '#/letter'; 1`);
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: false });
    await sleep(1000);
    const o320 = await ev(`({doc: document.documentElement.scrollWidth - innerWidth, body: document.body.scrollWidth - innerWidth})`);
    ok('320 宽信箱无横向溢出', o320.doc <= 0 && o320.body <= 0, JSON.stringify(o320));

    console.log('\n[6] 零异常');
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
