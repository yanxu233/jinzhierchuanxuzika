/* ===========================================================
   _smoke_settings_seg.cjs — 设置页第二级分段（2026-12-08）
   跑法：NODE_PATH=<workspace>/node_modules node tools/_smoke_settings_seg.cjs
         加 XZ_SERVE=dist 量产物（静态断言仍读源码）
   自起静态服务 + 无头 Chrome。

   用户点名要做的五步：
   ① 外观·聊天 → 字号与字体 / 气泡 / 其它
   ② 外观·页面 → 底色 / 顶栏与底栏 / 发送与输入
   ③ 外观·装扮权限 → TA 的 / 我 / 气泡与背景；外观·主题 → 明暗 / 配色与主色
   ④ 监视 → 概览 / 节奏，逐位名单点进独立页 #/watch/contact?cid=
   ⑤ 回复设置 → 五组（聊天11 / 信箱8 / 主动9 / 小玩意13 / 其它5）

   量这些：
   0. 静态：XZ.sectionSeg 在、五处调用在位、VIEWS 有 watch/contact、TA_GROUPS 五组
   1. 外观·聊天：三条段、默认字号、点段只显一段、切页签回来还停在那段
   2. 外观·页面：三条段
   3. 装扮权限 / 主题：三条 / 两条段，hero 在段外
   4. 监视：两段；点名字进独立页（开关 + 五格范围）；返回回监视
   5. 回复设置：五组与行数
   6. 320 宽不横溢
   7. 零运行时异常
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
const PROFILE = path.join(os.tmpdir(), 'xz-setseg-' + Date.now());
const VW = Number(process.env.XZ_VW || 430), VH = Number(process.env.XZ_VH || 900);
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
      if (rel === '/' || rel === '/index.html') rel = '/index.html';
      const file = path.join(SERVE, rel.replace(/^\/+/, ''));
      if (!file.startsWith(SERVE) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        rep.writeHead(404); rep.end('nf'); return;
      }
      rep.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(rep);
    });
    s.listen(0, '127.0.0.1', () => res({ server: s, port: s.address().port }));
  });
}

(async () => {
  console.log('=== 设置页第二级分段（' + (process.env.XZ_SERVE === 'dist' ? 'dist' : '源码') + '） ===');

  console.log('\n[0] 静态');
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const watchSrc = fs.readFileSync(path.join(ROOT, 'js/watch.js'), 'utf8');
  ok('XZ.sectionSeg 在（app.js）', /XZ\.sectionSeg\s*=\s*function/.test(appSrc));
  ok('美化设置里给聊天/页面两页切段', appSrc.indexOf("key: 'ap-bub'") >= 0 && appSrc.indexOf("key: 'ap-page'") >= 0);
  ok('装扮权限与主题各切一段', appSrc.indexOf("key: 'ap-deco'") >= 0 && appSrc.indexOf("key: 'ap-site'") >= 0);
  ok('监视页切两段', watchSrc.indexOf("key: 'watch-monitor'") >= 0);
  ok('VIEWS 有 watch/contact', /'watch\/contact':\s*'ViewWatchPerson'/.test(appSrc));
  ok('TA_GROUPS 五组', (appSrc.match(/short: '/g) || []).length >= 5 && /short: '小玩意'/.test(appSrc));

  const web = await serve();
  const BASE = 'http://127.0.0.1:' + web.port + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'],
    { stdio: 'ignore', env: Object.assign({}, process.env, { http_proxy: '', https_proxy: '', HTTP_PROXY: '', HTTPS_PROXY: '' }) });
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
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && t.url.indexOf('about:blank') >= 0) || (list || [])[0];
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    const errors = [];
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE });
    for (let i = 0; i < 80; i++) { if (await ev("typeof XZ==='object'&&typeof XZ.contactId==='function'").catch(() => false)) break; await sleep(200); }
    await sleep(500);

    const segInfo = (sel) => ev(`(function(){
      var host=document.querySelector(${JSON.stringify(sel)}); if(!host) return null;
      var bar=host.querySelector('.pg-bar.pg-sub');
      return JSON.stringify({tabs:bar?[].slice.call(bar.querySelectorAll('.pg-tab')).map(function(b){return b.getAttribute('data-pseg')}):[],
        on:bar&&bar.querySelector('.pg-tab.on')?bar.querySelector('.pg-tab.on').getAttribute('data-pseg'):'',
        open:[].slice.call(host.querySelectorAll('[data-pseg-body]:not([hidden])')).map(function(s){return s.getAttribute('data-pseg-body')}),
        segs:host.querySelectorAll('[data-pseg-body]').length});})()`);

    /* ---------- [1] 外观·聊天 ---------- */
    console.log('\n[1] 外观·聊天');
    await ev(`location.hash='#/appearance';1`); await sleep(2000);
    await ev(`document.querySelector('[data-tk="chat"]').click()`); await sleep(900);
    const bub0 = JSON.parse(await segInfo('.lk-pane[data-p="bub"]'));
    ok('三段齐：字号 / 气泡 / 其它', bub0.tabs.join(',') === 'font,bub,more', JSON.stringify(bub0.tabs));
    ok('默认落在「字号」且只显这一段', bub0.on === 'font' && bub0.open.join(',') === 'font', JSON.stringify(bub0.open));
    ok('段里卡片已包好（字号 1 张；字体已搬去独立页）', +(await ev(`document.querySelector('.lk-pane[data-p="bub"] [data-pseg-body="font"]').querySelectorAll('.lk-card').length`)) === 1);
    await ev(`document.querySelector('.lk-pane[data-p="bub"] [data-pseg="bub"]').click()`); await sleep(400);
    const bub1 = JSON.parse(await segInfo('.lk-pane[data-p="bub"]'));
    ok('点「气泡」只显气泡那段', bub1.on === 'bub' && bub1.open.join(',') === 'bub', JSON.stringify(bub1.open));
    await ev(`document.querySelector('.lk-pane[data-p="bub"] [data-pseg="more"]').click()`); await sleep(400);
    await ev(`document.querySelector('[data-tk="page"]').click()`); await sleep(600);
    await ev(`document.querySelector('[data-tk="chat"]').click()`); await sleep(700);
    ok('切走再回来还停在「其它」', (await ev(`(document.querySelector('.lk-pane[data-p="bub"] .pg-tab.on')||{}).getAttribute('data-pseg')`)) === 'more');
    ok('预览留在段外（#lkPv 仍在、段里没有）',
      await ev(`!!document.querySelector('#lkPv') && !document.querySelector('.lk-pane[data-p="bub"] #lkPv')`) === true);

    /* ---------- [2] 外观·页面 ---------- */
    console.log('\n[2] 外观·页面');
    await ev(`document.querySelector('[data-tk="page"]').click()`); await sleep(800);
    const pg = JSON.parse(await segInfo('.lk-pane[data-p="page"]'));
    ok('四段：底色 / 顶栏与底栏 / 发送与输入 / 其它页面', pg.tabs.join(',') === 'base,bar,input,pages', JSON.stringify(pg.tabs));
    ok('页面段默认「底色」、只显一段', pg.on === 'base' && pg.open.join(',') === 'base', JSON.stringify(pg.open));

    /* ---------- [3] 装扮 / 主题 ---------- */
    console.log('\n[3] 装扮权限 / 主题');
    await ev(`document.querySelector('[data-tk="deco"]').click()`); await sleep(1000);
    const dk = JSON.parse(await segInfo('#dkWrap'));
    ok('装扮三段：TA 的 / 我 / 气泡与背景', dk.tabs.join(',') === 'ta,me,bub', JSON.stringify(dk.tabs));
    ok('总开关（hero）留在段外', await ev(`(function(){var h=document.querySelector('#dkWrap .dk-hero');return !!h && !h.closest('[data-pseg-body]')})()`) === true);
    await ev(`document.querySelector('[data-tk="site"]').click()`); await sleep(800);
    const st = JSON.parse(await segInfo('.sheet-bd'));
    ok('主题三段：透明玻璃 / 明暗 / 配色与主色（2026-12-23 玻璃段加入）', st.tabs.join(',') === 'glass,mode,color', JSON.stringify(st.tabs));

    /* ---------- [4] 监视 ---------- */
    console.log('\n[4] 监视 · 逐位独立页');
    await ev(`location.hash='#/watch';1`); await sleep(1600);
    const wv = JSON.parse(await segInfo('[data-wtab-body="monitor"]'));
    ok('监视两段：概览 / 节奏', wv.tabs.join(',') === 'over,pace', JSON.stringify(wv.tabs));
    ok('默认「概览」只显一段', wv.on === 'over' && wv.open.join(',') === 'over', JSON.stringify(wv.open));
    const cid = await ev(`(function(){var p=document.querySelector('[data-wperson]');return p?p.getAttribute('data-wperson'):''})()`);
    ok('名单里有一位可点', !!cid, cid);
    await ev(`document.querySelector('[data-wperson]').click()`); await sleep(1500);
    ok('点名字进独立页', (await ev(`location.hash`)).indexOf('#/watch/contact?cid=') === 0, await ev(`location.hash`));
    ok('独立页有开关与五格范围', await ev(`!!document.getElementById('wvpOn') && document.querySelectorAll('[data-wvps]').length===5`) === true);
    await ev(`document.getElementById('wvpBack').click()`); await sleep(1200);
    ok('返回键回监视页', (await ev(`location.hash`)) === '#/watch', await ev(`location.hash`));

    /* ---------- [5] 回复设置五组 ---------- */
    console.log('\n[5] 回复设置五组');
    await ev(`location.hash='#/ta';1`); await sleep(1800);
    const tabs = JSON.parse(await ev(`JSON.stringify([].slice.call(document.querySelectorAll('#pcGroups button[data-tg]')).map(function(b){return b.textContent}))`));
    ok('五组 11/8/9/16/5', tabs.join('|') === '聊天11|信箱8|主动9|小玩意16|其他5', tabs.join('|'));

    /* ---------- [6] 320 宽 ---------- */
    console.log('\n[6] 320 宽');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 2, mobile: true });
    await ev(`location.hash='#/appearance';1`); await sleep(1400);
    await ev(`document.querySelector('[data-tk="chat"]').click()`); await sleep(700);
    const ov = await ev(`(function(){var d=document.documentElement;return JSON.stringify({doc:d.scrollWidth, vw:innerWidth,
      bars:[].slice.call(document.querySelectorAll('.lk-pane[data-p="bub"] .pg-tab')).map(function(b){return b.getBoundingClientRect().right})});})()`);
    const ovj = JSON.parse(ov);
    ok('320 下不横溢', ovj.doc <= ovj.vw + 1, ov);
    ok('段名都在视口内（不裁字）', ovj.bars.every(r => r <= ovj.vw + 1), JSON.stringify(ovj.bars));

    /* ---------- [7] 异常 ---------- */
    console.log('\n[7] 运行时');
    ok('零运行时异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'ALL PASS ' + pass));
  } catch (e) {
    fail++;
    console.error('探针挂了：' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { web.server.close(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
