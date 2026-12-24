/* ===========================================================
   _smoke_sch_thumb_drag.cjs — 方案缩略图 ＋ 预览整块拖动（2026-12-05）
   A 静态：缩略图两条路（美化方案卡手画 / 装扮权限 CSS 池真渲染）、拖动接线与 CSS 段
   B 方案卡缩略图：两侧气泡颜色/圆角/字号、壁纸层与压暗、时间戳四档、摘要文案
   C CSS 方案池：真渲染的迷你聊天、作用域只管自己这一格、mochi 类名适配、
     反向对照（正在用的方案不得漏进别的格子）、真点换成另一套、关面板摘 style
   D 预览拖动（sheet）：把手存在、轻点不动、真拖进浮动、夹在滚动区内、不跟滚动、
     不自动收 is-mini、位置落本机
   E 记位置：关掉再开还在原位；拖回顶上归位、位置清掉、回来是吸顶
   F 路由页（#/appearance）同一套：把手、真拖、key 分开记
   自起静态服务（随机端口）：node tools/_smoke_sch_thumb_drag.cjs
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.join(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-schtd-' + Date.now());
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
let srv, pass = 0, fail = 0, jsErrs = [];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}
process.on('exit', function () {
  try { srv && srv.close(); } catch (e) {}
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
srv = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
  if (p === '/') p = '/index.html';
  const fp = path.join(SERVE, p);
  if (fp.indexOf(SERVE) !== 0) { res.writeHead(403); res.end(); return; }
  fs.readFile(fp, (e, buf) => {
    if (e) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
    res.end(buf);
  });
});

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  await new Promise(res => srv.listen(0, '127.0.0.1', res));
  const PORT = srv.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    let CDP = 0;
    for (let i = 0; i < 80 && !CDP; i++) {
      try { CDP = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!CDP) await sleep(150);
    }
    const getJSON = (port, p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port, path: p }, r => {
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 120; i++) {
      try { list = await getJSON(CDP, '/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    /* 只认 about:blank 或非 chrome/devtools 的页目标（本机 Chrome 会带一枚扩展 audio.html） */
    const page = (list || []).find(t => t.type === 'page' && (/^about:blank/.test(t.url || '') || !/^(chrome|devtools)/.test(t.url || '')));
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        jsErrs.push((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) ||
          m.params.exceptionDetails.text || 'unknown');
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    /* 公告卡/开屏会重新挂上来（换路由、读档后），每次开面板后都再撤一遍。 */
    const shoo = () => ev(`(function(){try{localStorage.setItem('xz-gate-ok','1')}catch(e){}try{XZ.splash&&XZ.splash.hide&&XZ.splash.hide(true)}catch(e){}var b=document.querySelector('#boot');if(b)b.remove();var hs=document.querySelectorAll('.hello');for(var i=0;i<hs.length;i++)hs[i].remove();return hs.length})()`);
    const mouse = (type, x, y, extra) => send('Input.dispatchMouseEvent', Object.assign({
      type: type, x: Math.round(x), y: Math.round(y), button: 'left', buttons: type === 'mouseReleased' ? 0 : 1,
      clickCount: 1
    }, extra || {}));
    const dragTo = async (x0, y0, x1, y1, steps) => {
      await mouse('mousePressed', x0, y0);
      await sleep(60);
      const n = steps || 8;
      for (let i = 1; i <= n; i++) {
        await mouse('mouseMoved', x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n);
        await sleep(18);
      }
      await sleep(40);
      await mouse('mouseReleased', x1, y1);
      await sleep(200);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: false });
    const tok = String(Date.now()) + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_td=' + tok + '#/home' });
    for (let i = 0; i < 100; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) break;
      await sleep(150);
    }
    await ev(`localStorage.clear(); 1`);
    await send('Page.reload', { ignoreCache: true });
    for (let i = 0; i < 100; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx') && typeof XZ.openBeautySettings === 'function'`).catch(() => false);
      if (ready) break;
      await sleep(150);
    }
    await sleep(600);
    for (let i = 0; i < 6; i++) {
      await ev(`(function(){try{localStorage.setItem('xz-gate-ok','1')}catch(e){}try{XZ.splash&&XZ.splash.hide&&XZ.splash.hide(true)}catch(e){}var b=document.querySelector('#boot');if(b)b.remove();var hs=document.querySelectorAll('.hello');for(var i=0;i<hs.length;i++)hs[i].remove();return 1})()`);
      await sleep(250);
    }

    /* ---------- A 静态 ---------- */
    console.log('\n[A] 静态接线');
    const srcCL = fs.readFileSync(path.join(ROOT, 'js/custom-look.js'), 'utf8');
    const srcApp = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
    ok('A1 方案卡缩略图：壁纸层 / 压暗层 / 时间戳四档都在', /lk-sch-wall/.test(srcCL) && /lk-sch-veil/.test(srcCL) &&
      /lk-sch-tpill/.test(srcCL) && /lk-sch-tdiv/.test(srcCL));
    ok('A2 颜色先过 thColor（导入的方案字符串不直接拼 style）', /function thColor\(/.test(srcCL) &&
      /thColor\(cu\.meBg/.test(srcCL) && /thColor\(cu\.taBg/.test(srcCL));
    ok('A3 CSS 池小样走 scopeRules ＋ compatBubCss', /XZ\.scopeRules\(raw, '\.' \+ thCls\(i\)/.test(srcApp) &&
      /XZ\.compatBubCss\) raw = XZ\.compatBubCss\(raw\)/.test(srcApp));
    ok('A4 小样不挂 .cx（防正在用的方案漏进每一格）', /class="dk-th ' \+ thCls\(i\)/.test(srcApp) &&
      !/dk-th[^']*' cx|dk-th [^']*cx/.test(srcApp));
    ok('A5 小样 style 跟面板走（关面板摘 #xzBubThumbs）', /xzBubThumbs/.test(srcApp) && /th\.__css = ''/.test(srcApp));
    ok('A6 滚动监听在浮动态跳过 is-mini', /is-float'\)\) return;/.test(srcApp));
    ok('A7 拖动把手与浮动类都在 CSS 段 v368', /\.lk-pv-grip\{/.test(css) && /\.lk-pv\.is-float\{position:fixed/.test(css) &&
      /touch-action:none/.test(css));
    ok('A8 位置记忆键与夹取盒助手都在', /xz-lk-pvpos/.test(srcCL) && /function scrollBoxOf\(/.test(srcCL) &&
      /function fixedRootOf\(/.test(srcCL) && /function applyFloat\(/.test(srcCL));

    /* ---------- B 方案卡缩略图 ---------- */
    console.log('\n[B] 美化设置 → 方案卡缩略图');
    await ev(`(function(){
      var L = XZ.beautySchemes(); L.length = 0;
      L.push({ id: 'a', name: '雾蓝夜', time: Date.now() - 2000, data: {
        cust: { meBg: '#2f6feb', meInk: '#ffffff', taBg: '#ffffff', taInk: '#1d2330' },
        ext: { fs: 16, radius: 22, pad: 12, tstyle: 'pill' } } });
      L.push({ id: 'b', name: '有壁纸', time: Date.now() - 1000, data: {
        bg: { gallery: [${JSON.stringify(PNG)}], active: 0, fit: 'cover', posX: 40, posY: 60 },
        ext: { radius: 8, tstyle: 'divider' } } });
      L.push({ id: 'c', name: '方头像·无时间', time: Date.now(), data: {
        ext: { tstyle: 'hidden', avShape: 'square' } } });
      XZ.save(); XZ.openBeautySettings('sch'); return 1; })()`);
    await sleep(1000);
    const bInfo = await ev(`(function(){
      var list = document.querySelectorAll('#lkSchList .lk-sch');
      var pv0 = list[0] && list[0].querySelector('.lk-sch-pv');
      var b0 = pv0 && pv0.querySelectorAll('.lk-sch-b');
      var row0 = pv0 && pv0.querySelector('.lk-sch-r');
      var pv1 = list[1] && list[1].querySelector('.lk-sch-pv');
      var wall = pv1 && pv1.querySelector('.lk-sch-wall');
      var veil = pv1 && pv1.querySelector('.lk-sch-veil');
      var pv2 = list[2] && list[2].querySelector('.lk-sch-pv');
      function cs(e, p) { return e ? getComputedStyle(e)[p] : null; }
      return JSON.stringify({
        n: list.length, thumbs: document.querySelectorAll('#lkSchList .lk-sch-pv').length,
        rowW: row0 ? Math.round(row0.getBoundingClientRect().width) : 0,
        taBg: b0 ? cs(b0[0], 'backgroundColor') : '', meBg: b0 && b0[1] ? cs(b0[1], 'backgroundColor') : '',
        meRad: b0 && b0[1] ? cs(b0[1], 'borderTopLeftRadius') : '',
        pill: !!(pv0 && pv0.querySelector('.lk-sch-tpill')),
        wallImg: wall ? (cs(wall, 'backgroundImage') || '').slice(0, 30) : '',
        wallPos: wall ? cs(wall, 'backgroundPosition') : '',
        veilBg: veil ? cs(veil, 'backgroundColor') : '',
        divider: !!(pv1 && pv1.querySelector('.lk-sch-tdiv')),
        noTime: !!(pv2 && !pv2.querySelector('.lk-sch-t, .lk-sch-tpill, .lk-sch-tc, .lk-sch-tdiv')),
        sqAv: pv2 ? pv2.querySelectorAll('.lk-sch-av.sq').length : 0,
        sum0: (list[0] && list[0].querySelector('.lk-sch-sum') || {}).textContent || ''
      });
    })()`);
    const b = JSON.parse(bInfo);
    ok('B1 三套方案三张缩略图', b.n === 3 && b.thumbs === 3, JSON.stringify({ n: b.n, thumbs: b.thumbs }));
    ok('B2 小样撑满卡宽（不再被 align-items:center 缩成一条）', b.rowW > 250, 'rowW=' + b.rowW);
    ok('B3 两侧气泡用方案自己的颜色', b.taBg === 'rgb(255, 255, 255)' && b.meBg === 'rgb(47, 111, 235)', b.taBg + ' / ' + b.meBg);
    ok('B4 圆角按方案值缩（22 → 11~16px）', /px/.test(b.meRad) && (function () {
      var v = parseFloat(b.meRad); return v >= 10 && v <= 16;
    })(), b.meRad);
    ok('B5 时间戳胶囊档画出来了', b.pill);
    ok('B6 壁纸层真铺上（data: 直用）且位置跟方案走', /^url\("?data:image/.test(b.wallImg) && b.wallPos === '40% 60%', b.wallImg + ' @' + b.wallPos);
    ok('B7 压暗层不是透明的（--veil 真的铺了）', b.veilBg && b.veilBg !== 'rgba(0, 0, 0, 0)', b.veilBg);
    ok('B8 分隔线档画出来了', b.divider);
    ok('B9 隐藏档一枚时间戳都不画', b.noTime);
    ok('B10 方形头像（两枚都方）', b.sqAv === 2, 'sq=' + b.sqAv);
    ok('B11 摘要报数字且不再出现「时间时间」', /字 16/.test(b.sum0) && /时间胶囊|胶囊/.test(b.sum0) &&
      b.sum0.indexOf('时间时间') < 0, b.sum0);

    /* ---------- C 装扮权限 CSS 方案池 ---------- */
    console.log('\n[C] 装扮权限 → 自定义 CSS 方案池');
    await ev(`XZ.closeSheet(); 1`); await sleep(350);
    const cream = '.msg-bubble{border:2px solid #b58a5a;border-radius:20px 20px 20px 6px;background:#fff6e8;color:#5a3b1e;padding:10px 14px}';
    const mochi = '.me .bubble{background:linear-gradient(135deg,#4f8cff,#7c4dff);color:#fff;border-radius:18px 18px 4px 18px}' +
      '.friend .bubble{background:#f1f3f7;color:#222;border-radius:18px 18px 18px 4px}';
    await ev(`(function(){
      var cid = XZ.contactId(); var p = XZ.decoOf(cid).bub;
      p.pool.length = 0; p.at = 0;
      p.pool.push({ n: '奶油', css: ${JSON.stringify(cream)} });
      p.pool.push({ n: 'mochi 适配', css: ${JSON.stringify(mochi)} });
      XZ.save(); XZ.touch(); XZ.openDecoPanel(); return 1; })()`);
    await sleep(700);
    /* 2026-12-24：装扮面板默认落「TA 的」段，气泡方案池在「气泡与背景」段——
       先切过去再量小样高度。 */
    await ev(`(function(){var b=document.querySelector('#dkWrap .pg-tab[data-pseg="bub"]'); if(b) b.click(); return 1})()`);
    await sleep(500);
    const cInfo = await ev(`(function(){
      var tag = document.getElementById('xzBubThumbs');
      var cells = [].slice.call(document.querySelectorAll('#dkBubCssPool .dk-cell.dk-thcell'));
      var ths = [].slice.call(document.querySelectorAll('#dkBubCssPool .dk-th'));
      function cs(e, p) { return e ? getComputedStyle(e)[p] : null; }
      var out = {
        cells: cells.length, ths: ths.length,
        css: tag ? tag.textContent : '',
        selCell: !!document.querySelector('#dkBubCssPool .dk-cell.sel'),
        stage: []
      };
      ths.forEach(function (th) {
        var inB = th.querySelector('.msg-in .msg-bubble'), outB = th.querySelector('.msg-out .msg-bubble');
        out.stage.push({
          cls: th.className,
          inBorder: cs(inB, 'borderTopWidth'), inRad: cs(inB, 'borderTopLeftRadius'),
          outRad: cs(outB, 'borderTopLeftRadius'),
          wrapH: Math.round(th.parentNode.getBoundingClientRect().height),
          thH: Math.round(th.getBoundingClientRect().height)
        });
      });
      var live = document.querySelector('#dkWxPrevStage .msg-bubble');
      out.liveBorder = cs(live, 'borderTopWidth');
      return JSON.stringify(out);
    })()`);
    const c = JSON.parse(cInfo);
    ok('C1 池子两格都长成卡片小样', c.cells === 2 && c.ths === 2, JSON.stringify({ cells: c.cells, ths: c.ths }));
    ok('C2 作用域 CSS 在墙上有（含 mochi 类名映射）', /\.dk-th-/.test(c.css) &&
      /\.msg-out \.msg-bubble/.test(c.css) && /\.msg-in \.msg-bubble/.test(c.css));
    ok('C3 作用域里没有 .cx（小样不跟聊天页借道）', c.css.indexOf('.cx ') < 0, c.css.slice(0, 60));
    ok('C4 第一格真渲染出奶油那套（2px 边＋20px 圆角）', c.stage[0] && c.stage[0].inBorder === '2px' &&
      /^20px/.test(c.stage[0].inRad || ''), JSON.stringify(c.stage[0] && { b: c.stage[0].inBorder, r: c.stage[0].inRad }));
    ok('C5 第二格按自己的 CSS 走（mochi 适配：我的那枚 18px 18px 4px）', c.stage[1] &&
      /^18px/.test(c.stage[1].outRad || ''), c.stage[1] && c.stage[1].outRad);
    ok('C6 反向：正在用的奶油方案没漏进第二格（没有 2px 边）', c.stage[1] && c.stage[1].inBorder !== '2px', c.stage[1] && c.stage[1].inBorder);
    ok('C7 反向对照：.cx 那块活预览确实在用奶油（2px 边）', c.liveBorder === '2px', c.liveBorder);
    ok('C8 小样高度回填了（>40px，不是塌成一条）', c.stage.every(function (s) { return s.wrapH > 40; }),
      c.stage.map(function (s) { return s.wrapH; }).join(','));
    ok('C9 选中的那一格有 .sel', c.selCell);
    await ev(`(function(){ var b = document.querySelectorAll('#dkBubCssPool .dk-thcell')[1].querySelector('.dk-use'); b.click(); return 1; })()`);
    await sleep(500);
    ok('C10 真点第二格＝换成它', (await ev(`XZ.decoOf(XZ.contactId()).bub.at`)) === 1);
    await ev(`XZ.closeSheet(); 1`); await sleep(450);
    ok('C11 关面板后 #xzBubThumbs 摘掉', (await ev(`!document.getElementById('xzBubThumbs')`)) === true);

    /* ---------- D 预览整块拖动（sheet） ---------- */
    console.log('\n[D] 预览拖动（sheet）');
    await ev(`XZ.openBeautySettings('bub'); 1`); await sleep(1000);
    await shoo(); await sleep(350);
    const d0 = JSON.parse(await ev(`(function(){
      var pv = document.getElementById('lkPv'), g = document.getElementById('mlPvGrip');
      var gr = g && g.getBoundingClientRect();
      var p = pv && pv.getBoundingClientRect();
      return JSON.stringify({ w0: p ? Math.round(p.width) : 0, grip: !!g, gx: gr ? gr.left + gr.width / 2 : 0, gy: gr ? gr.top + gr.height / 2 : 0,
        pos: pv ? getComputedStyle(pv).position : '', float: pv && pv.classList.contains('is-float'),
        box: (function(){ var b = document.querySelector('.sheet-bd'); var r = b.getBoundingClientRect();
          return { l: r.left, t: r.top, r: r.right, b: r.bottom }; })(),
        store: localStorage.getItem('xz-lk-pvpos') });
    })()`));
    ok('D1 预览上有「拖动」把手，初始仍是吸顶', d0.grip && d0.pos === 'sticky' && !d0.float, d0.pos);
    ok('D2 初始没有位置记忆', !d0.store || d0.store === '{}', String(d0.store));
    /* 轻点一下：不许进浮动 */
    await mouse('mousePressed', d0.gx, d0.gy); await sleep(60);
    await mouse('mouseReleased', d0.gx, d0.gy); await sleep(250);
    ok('D3 只点不拖 → 仍是吸顶', (await ev(`!document.getElementById('lkPv').classList.contains('is-float')`)) === true);
    /* 真拖：往下 180px */
    await dragTo(d0.gx, d0.gy, d0.gx + 30, d0.gy + 180, 10);
    const d1 = JSON.parse(await ev(`(function(){
      var pv = document.getElementById('lkPv'); var r = pv.getBoundingClientRect();
      var b = document.querySelector('.sheet-bd').getBoundingClientRect();
      return JSON.stringify({ float: pv.classList.contains('is-float'), pos: getComputedStyle(pv).position,
        mini: pv.classList.contains('is-mini'), placed: pv.classList.contains('is-placed'),
        x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
        box: { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) },
        inline: { l: pv.style.left, t: pv.style.top, w: pv.style.width },
        store: localStorage.getItem('xz-lk-pvpos') });
    })()`));
    ok('D4 拖起来进浮动（position:fixed）', d1.float && d1.pos === 'fixed', d1.pos);
    ok('D5 落在按下的地方附近（y 明显下移）', d1.y > d0.gy - 40 && d1.y < d0.gy + 260, 'y=' + d1.y);
    ok('D6 夹在滚动区里（四边不越界）', d1.x >= d1.box.l - 1 && d1.x + d1.w <= d1.box.r + 1 &&
      d1.y >= d1.box.t - 1 && d1.y + d1.h <= d1.box.b + 1,
      JSON.stringify({ pv: [d1.x, d1.y, d1.w, d1.h], box: d1.box }));
    ok('D7 浮动时不吃 is-mini', d1.mini === false);
    ok('D8 位置落本机（sheet 的 rx/ry 在 0~1）', (function () {
      try { var st = JSON.parse(d1.store || '{}').sheet; return !!st && st.rx >= 0 && st.rx <= 1 && st.ry >= 0 && st.ry <= 1; }
      catch (e) { return false; }
    })(), d1.store);
    ok('D8b 浮动后宽度跟吸顶时一样（里面真样张不重缩）', Math.abs(d1.w - d0.w0) <= 2, d0.w0 + '→' + d1.w);
    ok('D9 浮起来了就标 .is-placed', d1.placed);
    /* 滚动面板：浮动的预览不跟着动、也不收 is-mini */
    const beforeScroll = await ev(`Math.round(document.getElementById('lkPv').getBoundingClientRect().top)`);
    await ev(`(function(){ var bd = document.querySelector('.sheet-bd'); bd.scrollTop = bd.scrollTop + 240; return 1; })()`);
    await sleep(420);
    const afterScroll = JSON.parse(await ev(`(function(){ var pv = document.getElementById('lkPv');
      return JSON.stringify({ y: Math.round(pv.getBoundingClientRect().top), mini: pv.classList.contains('is-mini') }); })()`));
    ok('D10 滚动时浮动的预览原地不动', Math.abs(afterScroll.y - beforeScroll) <= 1, beforeScroll + '→' + afterScroll.y);
    ok('D11 滚动也不会被收成 is-mini', afterScroll.mini === false);

    /* ---------- E 记位置 / 归位 ---------- */
    console.log('\n[E] 位置记忆与归位');
    const dRect = JSON.parse(await ev(`(function(){ var r = document.getElementById('lkPv').getBoundingClientRect();
      return JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top) }); })()`));
    await ev(`XZ.closeSheet(); 1`); await sleep(500);
    await ev(`XZ.openBeautySettings('bub'); 1`); await sleep(900);
    await shoo(); await sleep(300);
    const e1 = JSON.parse(await ev(`(function(){ var pv = document.getElementById('lkPv'); var r = pv.getBoundingClientRect();
      return JSON.stringify({ float: pv.classList.contains('is-float'), pos: getComputedStyle(pv).position,
        x: Math.round(r.left), y: Math.round(r.top) }); })()`));
    ok('E1 关掉再开，预览还在原位（浮动＋位置对得上）', e1.float && e1.pos === 'fixed' &&
      Math.abs(e1.x - dRect.x) <= 6 && Math.abs(e1.y - dRect.y) <= 6,
      JSON.stringify({ was: dRect, now: [e1.x, e1.y] }));
    /* 拖回顶上：归位 */
    const g2 = JSON.parse(await ev(`(function(){ var g = document.getElementById('mlPvGrip'); var r = g.getBoundingClientRect();
      var b = document.querySelector('.sheet-bd').getBoundingClientRect();
      return JSON.stringify({ gx: r.left + r.width / 2, gy: r.top + r.height / 2, top: b.top }); })()`));
    await dragTo(g2.gx, g2.gy, g2.gx, g2.top + 10, 10);
    const e2 = JSON.parse(await ev(`(function(){ var pv = document.getElementById('lkPv');
      return JSON.stringify({ float: pv.classList.contains('is-float'), pos: getComputedStyle(pv).position,
        mini: pv.classList.contains('is-mini'),
        store: localStorage.getItem('xz-lk-pvpos') }); })()`));
    ok('E2 拖回顶上＝归位回吸顶', !e2.float && e2.pos === 'sticky', e2.pos);
    ok('E3 归位后位置记忆清掉', !e2.store || e2.store === '{}' || !JSON.parse(e2.store).sheet, String(e2.store));
    await ev(`XZ.closeSheet(); 1`); await sleep(450);
    await ev(`XZ.openBeautySettings('bub'); 1`); await sleep(900);
    ok('E4 再打开是吸顶（没有把归位前的浮动位置记回来）',
      (await ev(`getComputedStyle(document.getElementById('lkPv')).position`)) === 'sticky');

    /* ---------- F 路由页 ---------- */
    console.log('\n[F] 路由页（#/appearance）');
    await ev(`XZ.closeSheet(); XZ.go('appearance'); 1`); await sleep(1100);
    await shoo(); await sleep(450);
    const f0 = JSON.parse(await ev(`(function(){
      var pv = document.querySelector('.pane-body #lkPv'), g = document.getElementById('mlPvGrip');
      if (!pv || !g) return JSON.stringify({ has: false });
      var gr = g.getBoundingClientRect();
      return JSON.stringify({ has: true, gx: gr.left + gr.width / 2, gy: gr.top + gr.height / 2,
        pos: getComputedStyle(pv).position });
    })()`));
    if (!f0.has) {
      ok('F1 路由页也有预览与把手', false, '没找到 .pane-body #lkPv/#mlPvGrip');
    } else {
      ok('F1 路由页也有预览与把手', f0.pos === 'sticky', f0.pos);
      await dragTo(f0.gx, f0.gy, f0.gx + 20, f0.gy + 150, 10);
      const f1 = JSON.parse(await ev(`(function(){
        var pv = document.querySelector('.pane-body #lkPv'); var r = pv.getBoundingClientRect();
        var pb = document.querySelector('.pane-body').getBoundingClientRect();
        var st = {}; try { st = JSON.parse(localStorage.getItem('xz-lk-pvpos') || '{}'); } catch (e) {}
        return JSON.stringify({ float: pv.classList.contains('is-float'), pos: getComputedStyle(pv).position,
          inside: r.left >= pb.left - 1 && r.right <= pb.right + 1 && r.top >= pb.top - 1 && r.bottom <= pb.bottom + 1,
          route: !!st.route, sheet: !!st.sheet });
      })()`));
      ok('F2 路由页拖起来也进浮动', f1.float && f1.pos === 'fixed', f1.pos);
      ok('F3 夹在 .pane-body 里', f1.inside);
      ok('F4 路由页的位置单独记（route，不串 sheet）', f1.route && !f1.sheet, JSON.stringify(f1));
    }
    await ev(`localStorage.removeItem('xz-lk-pvpos'); XZ.go('home'); 1`); await sleep(500);

    /* ---------- G 零异常 ---------- */
    console.log('\n[G] 环境');
    ok('G1 零 JS 异常', jsErrs.length === 0, jsErrs.slice(0, 3).join(' | '));
    console.log('\n' + pass + ' 过 / ' + fail + ' 红');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
  setTimeout(() => process.exit(fail ? 1 : 0), 260);
})().catch(e => { console.error('SMOKE ERROR', e && e.stack || e); process.exit(1); });
