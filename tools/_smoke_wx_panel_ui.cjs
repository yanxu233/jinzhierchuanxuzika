/* ===========================================================
   _smoke_wx_panel_ui.cjs — 天气面板重新设计：两页签＋紧凑天气页（v450，2026-12-16）
   用户：「这个功能里打开的ui太杂了，也需要重新设计」。
   守这些：
     ① 源码：两页签（天气/背景音）、两个 pane、旧 id 一个没少、CSS v450；
     ② 默认「天气」页：只露预览＋当前档说明＋紧凑 4×3 天气格（约 42px 高）＋雪类颜色条，
        430 首屏不滚动就能放完；
     ③ 真点「背景音」页签：切到背景音卡（来源/开关/音量/生火/细节），天气页隐藏；
        状态行在卡头可见，真实画布在切过来并展开细节后有宽高；
     ④ 真点回「天气」页签：档位选择保持，aria-selected 跟着换；
     ⑤ 320 窄屏：两页签不横溢、天气格不重叠仍 4/4/3、背景音页不横溢；
     ⑥ 零页面异常。
   跑法：node tools/_smoke_wx_panel_ui.cjs
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-wxui-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/winter.css'), 'utf8');
const v450 = (css.match(/v450 · 天气面板重新设计[\s\S]*$/) || [''])[0];
ok('S1 源码：两页签／两个 pane／切页函数都在',
  /class="wx-tabs"/.test(app) && /data-wxtab="weather"/.test(app) && /data-wxtab="sound"/.test(app) &&
  /id="wxPaneWeather"/.test(app) && /id="wxPaneSound"/.test(app) && /function setWxTab/.test(app));
ok('S2 源码：天气页有当前档说明行（#wxCurName/#wxCurDesc）',
  /id="wxCurName"/.test(app) && /id="wxCurDesc"/.test(app));
ok('S3 旧 id 一个没删（预览/格/雪色/场景/音色/开关/音量/细节/频谱）',
  ['wxPv', 'wxGrid', 'wxSnowCard', 'wxColorPicks', 'wxScenePicks', 'wxSceneName', 'wxSurprise',
    'wxVarPicks', 'wxVariantName', 'wxSrcLabel', 'wxDetailBtn', 'wxDetail', 'wxEmberOn',
    'wxNoiseOn', 'wxNoiseVol', 'wxNoiseVolNum', 'wxNoiseSt', 'wxNormOn', 'wxMixOn', 'wxMixBal',
    'wxSleepPicks', 'wxSleepNum', 'wxVisual', 'wxWave'].every((id) => app.indexOf('id="' + id + '"') >= 0));
ok('S4 CSS v450：页签、隐藏 pane、紧凑格、软底分组都在',
  /\.wx-tabs\{/.test(v450) && /\.wx-pane\[hidden\]\{display:none\}/.test(v450) &&
  /\.wx-pane-weather \.wx-grid button\[data-wx\]\{[\s\S]*?min-height:42px/.test(v450) &&
  /\.wx-sbox\{/.test(v450));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!p || p === '/') p = '/index.html';
    fs.readFile(path.join(ROOT, p), (e, b) => {
      if (e) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
      res.end(b);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--mute-audio', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,932', 'about:blank'], { stdio: 'ignore' });
  const errs = [];
  let ws;
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) {
      try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!dp) await sleep(150);
    }
    const gj = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: dp, path: p }, (r) => {
        let s = ''; r.on('data', (d) => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    ws = new WebSocket((list || []).find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text);
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (x) => {
      const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error('EVAL ERR ' + JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const waitFor = async (expr, ms) => {
      for (let i = 0; i * 150 < ms; i++) { if (await ev(expr)) return true; await sleep(150); }
      return false;
    };
    const click = async (sel) => {
      const p = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();
        return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
      if (!p) return false;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(350);
      return true;
    };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 932, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_to=' + Date.now() + '#/home' });
    await waitFor(`typeof XZ === 'object' && !!XZ.openWeather && !!document.querySelector('.cx-nav')`, 12000);
    await sleep(500);
    await ev(`(function(){if(XZ.splash)XZ.splash.hide();['#boot','.hello','.confirm'].forEach(function(s){document.querySelectorAll(s).forEach(function(e){if(e.parentNode)e.parentNode.removeChild(e)})});return 1})()`);

    console.log('\nA. 默认天气页');
    await ev(`XZ.season.setWeather('snow'); XZ.openWeather(); 1`);
    await waitFor(`!!document.querySelector('#wxGrid')`, 6000);
    await sleep(350);
    let s = await ev(`(function(){
      var bd=document.querySelector('.sheet-bd'), pw=document.querySelector('#wxPaneWeather'), ps=document.querySelector('#wxPaneSound');
      var g=document.querySelector('#wxGrid'), cells=[].slice.call(g.querySelectorAll('.wx-cell'));
      var rows={}; cells.forEach(function(c){var t=Math.round(c.getBoundingClientRect().top);rows[t]=(rows[t]||0)+1;});
      return { bdH: bd.scrollHeight, bdC: bd.clientHeight,
        pwHidden: pw.hidden, psHidden: ps.hidden,
        taOn: document.querySelector('.wx-tab[data-wxtab="weather"]').classList.contains('on'),
        tsSel: document.querySelector('.wx-tab[data-wxtab="sound"]').getAttribute('aria-selected'),
        cells: cells.length, cellH: cells.map(function(c){return Math.round(c.getBoundingClientRect().height)}),
        rows: Object.keys(rows).sort(function(a,b){return a-b}).map(function(k){return rows[k]}),
        curName: document.querySelector('#wxCurName').textContent.trim(),
        curDesc: document.querySelector('#wxCurDesc').textContent.trim(),
        snowShown: document.querySelector('#wxSnowCard').hidden === false,
        sw: bd.scrollWidth, cw: bd.clientWidth };
    })()`);
    ok('A1 默认停在「天气」页：只露天气 pane、背景音 pane 隐藏',
      s && s.pwHidden === false && s.psHidden === true && s.taOn === true && s.tsSel === 'false', s);
    ok('A2 紧凑天气格：11 格 4/4/3，单格 36~58px 高',
      s && s.cells === 11 && s.rows.join('/') === '4/4/3' && s.cellH.every((h) => h >= 36 && h <= 58), s && { rows: s.rows, h: s.cellH.slice(0, 4) });
    ok('A3 当前档一行说明（下雪 · 密密地飘）＋雪色条可见',
      s && s.curName === '下雪' && s.curDesc === '密密地飘' && s.snowShown === true, s && { n: s.curName, d: s.curDesc });
    ok('A4 430 宽首屏一屏放完（天气页不用滚）',
      s && s.bdH <= s.bdC + 1 && s.sw <= s.cw + 1, s && { h: s.bdH, c: s.bdC, sw: s.sw, cw: s.cw });

    console.log('\nB. 背景音页签');
    ok('B1 真点「背景音」页签命中', await click('.wx-tab[data-wxtab="sound"]'));
    s = await ev(`(function(){
      var bd=document.querySelector('.sheet-bd'), pw=document.querySelector('#wxPaneWeather'), ps=document.querySelector('#wxPaneSound');
      var st=document.querySelector('#wxNoiseSt');
      return { pwHidden: pw.hidden, psHidden: ps.hidden,
        tsOn: document.querySelector('.wx-tab[data-wxtab="sound"]').classList.contains('on'),
        taSel: document.querySelector('.wx-tab[data-wxtab="weather"]').getAttribute('aria-selected'),
        stVisible: !!(st && st.getClientRects().length && st.getBoundingClientRect().height > 0),
        stTxt: st.textContent, src: document.querySelector('#wxSrcLabel').textContent,
        bdH: bd.scrollHeight, bdC: bd.clientHeight, sw: bd.scrollWidth, cw: bd.clientWidth };
    })()`);
    ok('B2 切到背景音：天气 pane 隐藏、背景音 pane 露出、aria 同步',
      s && s.pwHidden === true && s.psHidden === false && s.tsOn === true && s.taSel === 'false', s);
    ok('B3 状态行提到卡头可见，来源/控件都在这一页',
      s && s.stVisible === true && /此刻在播|停了/.test(s.stTxt) && s.src === '', s && { st: s.stTxt });
    ok('B4 430 宽背景音页一屏放完不横溢',
      s && s.bdH <= s.bdC + 1 && s.sw <= s.cw + 1, s && { h: s.bdH, c: s.bdC });
    await ev(`document.querySelector('#wxDetailBtn').click(); 1`);
    await sleep(500);
    const cv = await ev(`(function(){var c=document.querySelector('#wxWave'),d=document.querySelector('#wxDetail');return {open:document.querySelector('.wx-noise').classList.contains('is-detail'),w:c.width,h:c.height,dh:d.getBoundingClientRect().height}})()`);
    ok('B5 展开细节后真实画布有宽高', cv && cv.open === true && cv.w > 200 && cv.h > 40 && cv.dh > 0, cv);

    console.log('\nC. 切回天气页');
    ok('C1 真点「天气」页签命中', await click('.wx-tab[data-wxtab="weather"]'));
    s = await ev(`(function(){
      return { wHidden: document.querySelector('#wxPaneWeather').hidden, sHidden: document.querySelector('#wxPaneSound').hidden,
        on: document.querySelector('#wxGrid button[data-wx="snow"]').classList.contains('on'),
        cur: document.querySelector('#wxCurName').textContent.trim() };
    })()`);
    ok('C2 回到天气页，选中的档位保持（下雪）', s && s.wHidden === false && s.sHidden === true && s.on === true && s.cur === '下雪', s);

    console.log('\nD. 320 窄屏');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: true });
    await sleep(400);
    s = await ev(`(function(){
      var bd=document.querySelector('.sheet-bd'), g=document.querySelector('#wxGrid');
      var cells=[].slice.call(g.querySelectorAll('.wx-cell')), boxes=cells.map(function(c){var r=c.getBoundingClientRect();return {l:r.left,r:r.right,t:r.top,b:r.bottom}});
      var rows={}; boxes.forEach(function(b){var t=Math.round(b.t);rows[t]=(rows[t]||0)+1;});
      var gr=g.getBoundingClientRect(), ov=false;
      for(var i=0;i<boxes.length;i++)for(var j=i+1;j<boxes.length;j++){var a=boxes[i],b=boxes[j];if(a.l<b.r-1&&b.l<a.r-1&&a.t<b.b-1&&b.t<a.b-1)ov=true;}
      return { rows:Object.keys(rows).sort(function(a,b){return a-b}).map(function(k){return rows[k]}),
        inside:boxes.every(function(b){return b.l>=gr.left-1&&b.r<=gr.right+1}), ov:ov,
        sw:bd.scrollWidth, cw:bd.clientWidth,
        tabsW:document.querySelector('.wx-tabs').scrollWidth, tabsC:document.querySelector('.wx-tabs').clientWidth };
    })()`);
    ok('D1 320 天气格仍 4/4/3、都在框内、互不重叠', s && s.rows.join('/') === '4/4/3' && s.inside === true && s.ov === false, s);
    ok('D2 320 页签与面板不横溢', s && s.sw <= s.cw + 1 && s.tabsW <= s.tabsC + 1, s);
    await ev(`document.querySelector('.wx-tab[data-wxtab="sound"]').click(); 1`);
    await sleep(300);
    const sw320 = await ev(`(function(){var bd=document.querySelector('.sheet-bd');return {sw:bd.scrollWidth,cw:bd.clientWidth}})()`);
    ok('D3 320 背景音页不横溢', sw320 && sw320.sw <= sw320.cw + 1, sw320);

    ok('E 零页面异常', errs.length === 0, errs.slice(0, 3));
    console.log('\n==== _smoke_wx_panel_ui : ' + pass + ' PASS / ' + fail + ' FAIL ====');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('异常：' + (e && e.stack || e));
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { srv.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
