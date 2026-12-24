/* ===========================================================
   _smoke_watch_ui.cjs — 监视页现代玻璃视觉收口 + TA 的日记错类修复（2026-12-24 v524）
   用户：「ui还能怎么优化更美观」。
   守两件事：
     ① 视觉收口：卡片 20px 圆角 / 16px 内距；.wv-now 柔玻璃状态条＋中性灰状态点；
        监视名单 .wv-person 是 15px 圆角行卡、开着的那位浅纸底＋亮边＋轻影、头像 36px；
        .wv-scope 柔玻璃＋三段发丝线；首卡两枚动作钮并排在 .wv-acts 两列里（320 也不溢出）。
     ② 错类修复：TA 的日记正文 <p class="dia-p"> 原来跟联系人选片 .dia-p 撞名、每句被套成胶囊；
        现在 .dia-people .dia-p 仍是选片胶囊，.dia-lines .dia-p 是 14.5px / 1.85 行高信纸段落
        （无边框/无底色/无圆角）。
   用法：node tools/_smoke_watch_ui.cjs（自起 8959；XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8959;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-wui-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });
let PORT = 0;
const getJSON = (p) => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
    let s = ''; r.on('data', d => s += d);
    r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej);
});

(function staticChecks() {
  console.log('[0] 静态：v524 段规则在');
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'muse-views.css'), 'utf8');
  const at = css.lastIndexOf('v524 · 监视页：现代玻璃视觉收口');
  const seg = at >= 0 ? css.slice(at) : '';
  ok('v524 监视页视觉段存在', at > 0, 'at ' + at);
  ok('卡片 20px 圆角 / 16px 内距', /\.wv-card\{border-radius:20px;padding:16px 15px 14px\}/.test(seg));
  ok('状态条柔玻璃＋状态点', /\.wv-now b::before\{[^}]*border-radius:50%/.test(seg));
  ok('名单行卡＋开着浅纸底轻影', /\.wv-person\{[^}]*border-radius:15px/.test(seg) && /\.wv-person\.on\{[^}]*box-shadow:0 6px 16px/.test(seg));
  ok('动作钮两列并排 .wv-acts', /\.wv-acts\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(seg));
  ok('日记选片收进 .dia-people 作用域', /\.dia-people \.dia-p\{/.test(seg));
  ok('日记正文 .dia-lines .dia-line 走信纸段落', /\.dia-lines \.dia-line,[\s\S]*?\.dia-lines \.dia-p\{[^}]*font-size:14\.5px;line-height:1\.85/.test(seg));
  const watchSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'watch.js'), 'utf8');
  ok('watch.js 首卡两钮包进 .wv-acts', /<div class="wv-acts">' \+\s*'<button class="pbtn ghost wide" type="button" id="wvAllOff">/.test(watchSrc) && /data-knock-test>试一次敲门<\/button>' \+\s*'<\/div>'/.test(watchSrc));
})();

(async () => {
  let server = null;
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT_DIR, p);
    if (!fp.startsWith(ROOT_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(PORT_SRV, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page') || (list || [])[0];
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error('eval: ' + ((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const dismiss = () => ev(`(function(){document.querySelectorAll('.hello,#boot,.confirm,.ov').forEach(function(n){n.remove()});return 1})()`);

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    const tok = 'wu' + Date.now();
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT_SRV + '/index.html?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    await ev(`(function(){try{localStorage.setItem('xz-watch-intro','1')}catch(e){};XZ.data.groups=[];XZ.data.contacts=[{id:'c0',name:'宝宝'}];XZ.data.activeChat='c0';XZ.watchOnSet&&XZ.watchOnSet('c0',true);XZ.touch();XZ.flush();return 1})()`);
    await sleep(250);
    await ev(`XZ.go('watch')`);
    await sleep(900);
    await dismiss();
    await sleep(300);

    console.log('[1] 监视卡：玻璃卡 / 状态条 / 名单行卡 / 信息块 / 双列动作');
    const s0 = await ev(`(function(){
      var card=document.querySelector('.wv-card'), now=document.querySelector('.wv-now'), per=document.querySelector('.wv-person.on')||document.querySelector('.wv-person');
      var ava=document.querySelector('.wv-person .wv-ava'), sc=document.querySelector('.wv-card > .wv-scope');
      var acts=document.querySelector('.wv-acts'), bs=acts?[].slice.call(acts.querySelectorAll('button')):[];
      var cs=getComputedStyle(card), ncs=getComputedStyle(now), pcs=getComputedStyle(per||card), scs=sc?getComputedStyle(sc):null;
      var dot=now?getComputedStyle(now.querySelector('b'),'::before'):null;
      var br=bs.map(function(b){var r=b.getBoundingClientRect();return {t:Math.round(r.top),l:Math.round(r.left),w:Math.round(r.width),h:Math.round(r.height)}});
      var scFirst=sc?getComputedStyle(sc.querySelector('b')):null, scSecond=sc?getComputedStyle(sc.querySelectorAll('b')[1]):null;
      return {
        cardR:cs.borderTopLeftRadius, cardPad:cs.paddingTop,
        nowR:ncs.borderTopLeftRadius, nowBg:ncs.backgroundColor,
        dotW:dot?dot.width:null, dotR:dot?dot.borderTopLeftRadius:null,
        perR:(per?pcs.borderTopLeftRadius:null), perBg:(per?pcs.backgroundColor:null), perShadow:(per?pcs.boxShadow:null),
        avaW:ava?Math.round(ava.getBoundingClientRect().width):0,
        scR:scs?scs.borderTopLeftRadius:null, scFirstBorder:(scFirst?scFirst.borderTopWidth:null), scSecondBorder:(scSecond?scSecond.borderTopWidth:null),
        acts:acts?getComputedStyle(acts).display:null, btnN:bs.length, br:br,
        actsRight:acts?Math.round(acts.getBoundingClientRect().right):0, cardRight:Math.round(card.getBoundingClientRect().right)
      };
    })()`);
    ok('卡片 20px 圆角＋16px 上内距', s0.cardR === '20px' && s0.cardPad === '16px', s0.cardR + '/' + s0.cardPad);
    ok('状态条圆角 14px＋柔玻璃底', s0.nowR === '14px' && s0.nowBg !== 'rgba(0, 0, 0, 0)', s0.nowR + '/' + s0.nowBg);
    ok('状态主句前有一枚 6px 圆点', parseFloat(s0.dotW) === 6 && s0.dotR === '50%', s0.dotW + '/' + s0.dotR);
    ok('名单行卡 15px 圆角＋开着浅纸底轻影', s0.perR === '15px' && s0.perBg !== 'rgba(0, 0, 0, 0)' && s0.perShadow !== 'none', s0.perR + '/' + s0.perBg);
    ok('头像 36px', s0.avaW === 36, s0.avaW);
    ok('信息块圆角 14px，三段发丝线分隔', s0.scR === '14px' && parseFloat(s0.scFirstBorder) === 0 && parseFloat(s0.scSecondBorder) >= 0.5, s0.scR + '/' + s0.scFirstBorder + '/' + s0.scSecondBorder);
    ok('动作区是两列栅格、两枚钮', s0.acts === 'grid' && s0.btnN === 2, s0.acts + '/' + s0.btnN);
    ok('两枚钮并排（同高、等宽、都 ≥36 高）', s0.btnN === 2 && Math.abs(s0.br[0].t - s0.br[1].t) <= 1 && Math.abs(s0.br[0].w - s0.br[1].w) <= 1 && s0.br[0].h >= 36, JSON.stringify(s0.br));
    ok('动作区不越出卡片', s0.actsRight <= s0.cardRight + 1, s0.actsRight + '/' + s0.cardRight);

    console.log('[2] TA 的日记：正文不再是胶囊、选片仍是胶囊');
    await ev(`(function(){var b=document.querySelector('[data-wtab="diary"]');if(b)b.click();return 1})()`);
    await sleep(600);
    const d0 = await ev(`(function(){
      var chip=document.querySelector('.dia-people .dia-p');
      var line=document.querySelector('.dia-lines .dia-line');
      var ccs=chip?getComputedStyle(chip):null, lcs=line?getComputedStyle(line):null;
      return { hasChip:!!chip, hasLine:!!line,
        chipR:ccs?ccs.borderTopLeftRadius:null, chipPad:ccs?ccs.paddingLeft:null,
        linePad:lcs?lcs.paddingLeft:null, lineBorder:lcs?parseFloat(lcs.borderLeftWidth):null,
        lineBg:lcs?lcs.backgroundColor:null, lineR:lcs?lcs.borderTopLeftRadius:null,
        lineFs:lcs?lcs.fontSize:null, lineLh:lcs?lcs.lineHeight:null };
    })()`);
    ok('选片胶囊仍是 999px 圆角＋内距', d0.hasChip && d0.chipR === '999px' && d0.chipPad === '12px', JSON.stringify(d0));
    ok('日记正文存在并按信纸段落显示', d0.hasLine, JSON.stringify(d0));
    ok('正文无胶囊边框/底色/圆角/内距', d0.hasLine && d0.lineBorder === 0 && d0.lineBg === 'rgba(0, 0, 0, 0)' && d0.lineR === '0px' && d0.linePad === '0px', JSON.stringify(d0));
    ok('正文字号 14.5px、行高 1.85 档', d0.hasLine && d0.lineFs === '14.5px' && parseFloat(d0.lineLh) >= 26, d0.lineFs + '/' + d0.lineLh);

    console.log('[3] 320 窄屏：动作钮/行卡不溢出');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: true });
    await ev(`(function(){var b=document.querySelector('[data-wtab="monitor"]');if(b)b.click();return 1})()`);
    await sleep(450);
    const n0 = await ev(`(function(){
      var acts=document.querySelector('.wv-acts'), bs=acts?[].slice.call(acts.querySelectorAll('button')):[];
      var card=acts?acts.closest('.wv-card'):null;
      var vw=document.documentElement.clientWidth, sw=document.documentElement.scrollWidth;
      return { n:bs.length, fit:bs.every(function(b){var r=b.getBoundingClientRect();return r.left >= -1 && r.right <= vw + 1 && r.height >= 36;}),
        sameRow:bs.length===2 && Math.abs(bs[0].getBoundingClientRect().top-bs[1].getBoundingClientRect().top)<=1,
        cardW:card?Math.round(card.getBoundingClientRect().width):0, sw:sw, vw:vw };
    })()`);
    ok('320 宽：两枚钮并排且都在屏内', n0.n === 2 && n0.sameRow && n0.fit, JSON.stringify(n0));
    ok('320 宽整页不横溢', n0.sw <= n0.vw + 1, n0.sw + '/' + n0.vw);

    console.log('[4] 零异常');
    const realErr = errors.filter(e => !/favicon|net::ERR|Failed to load resource/i.test(e));
    ok('控制台无异常', realErr.length === 0, realErr.join(' | ').slice(0, 240));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error(e && e.stack || String(e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server && server.close(); } catch (e) {}
  }
})();
