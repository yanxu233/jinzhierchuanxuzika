/* ===========================================================
   _smoke_ta_wiring.cjs — 回复设置与设置面板的接线（2026-12-08）
   跑法：NODE_PATH=<workspace>/node_modules node tools/_smoke_ta_wiring.cjs
         加 XZ_SERVE=dist 量产物（静态断言仍读源码）
   自起静态服务 + 无头 Chrome。

   用户口径：「我的所有功能的设置页面还有什么缺陷吗」→「帮我修」。
   四处：
   ① stPoke（拍一拍代替回话·概率）原来没有任何 change 监听，填了不落账、刷新回 10；
   ② stMailQuote（回信引用来信·概率）原来写进 settings.mail.quoteLetterPct（没人读），
      判定读的是 settings.quoteLetterPct，刷新回 25；
   ③ stAskTypeText/Single（换题型两个百分比）填超 100 时存档夹到 100，框里却停在 150；
   ④ 通话设置的数字格同理：core 把 type=number 换成 text 之后，change 回调里再查
      `input[type="number"]` 一个都找不到，「越界夹回框里」一直空转。

   量这些：
   0. 静态：CHAT_PCT 收下这两格、MAIL_NUM 不再收 stMailQuote、saveTypes 回写夹后的值、
      通话设置按 __xzNum 逐个筛（不再用 type=number 选择器）
   1. stPoke：填 37 落账到 settingsOf(cid).pokeProb，刷新后框里仍是 37
   2. stMailQuote：填 37 落账到 settingsOf(cid).quoteLetterPct，
      settings.mail.quoteLetterPct 不被写；刷新后仍是 37，行摘要跟着变
   3. 换题型：填 150 → 框里当场回到 100，存档也是 100
   3b. 通话设置：接通概率填 150 → 框里当场回到 100；区间格填 9999 → 框里＝存档值
   4. 零运行时异常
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
const PROFILE = path.join(os.tmpdir(), 'xz-ta-wiring-' + Date.now());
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
  console.log('=== 回复设置三格接线（' + (process.env.XZ_SERVE === 'dist' ? 'dist' : '源码') + '） ===');

  /* ---------- [0] 静态 ---------- */
  console.log('\n[0] 静态：三处接线');
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  ok('CHAT_PCT 收下 stPoke → pokeProb', /stPoke:\s*'pokeProb'/.test(appSrc));
  ok('CHAT_PCT 收下 stMailQuote → quoteLetterPct', /stMailQuote:\s*'quoteLetterPct'/.test(appSrc));
  const mailNum = (appSrc.match(/var MAIL_NUM = \{[\s\S]*?\n        \};/) || [''])[0];
  ok('MAIL_NUM 不再收 stMailQuote（写进 settings.mail 的那一格）',
    mailNum && !/stMailQuote\s*:\s*\{/.test(mailNum), mailNum ? '' : '没找到 MAIL_NUM');
  ok('planLetter 读 settingsOf 的 quoteLetterPct（判定口）',
    /var quotePct = s\.quoteLetterPct/.test(coreSrc) && /var s = XZ\.settingsOf\(cid\)/.test(coreSrc));
  ok('saveTypes 把夹后的值写回框里', /txEl\.value = next\.text/.test(appSrc) && /sgEl\.value = next\.single/.test(appSrc));
  ok('通话设置按 __xzNum 逐个筛（不再用 querySelectorAll(\'input[type="number"]\')）',
    /function eachNumInput/.test(appSrc) && appSrc.indexOf("querySelectorAll('input[type=\\\"number\\\"]')") < 0);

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
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && t.url.indexOf('about:blank') >= 0) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标 port=' + port);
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const openTa = async () => {
      await ev(`location.hash='#/ta'; 1`);
      await sleep(1400);
      await ev(`(function(){
        var bs=document.querySelectorAll('.view .vbody .ta-body');
        for(var i=0;i<bs.length;i++) bs[i].hidden=false;
        return 1;})()`);
      await sleep(250);
    };
    const setInput = (id, val) => ev(`(function(){
      var e=document.getElementById(${JSON.stringify(id)}); if(!e) return 'miss';
      e.value=${JSON.stringify(String(val))};
      e.dispatchEvent(new Event('input',{bubbles:true}));
      e.dispatchEvent(new Event('change',{bubbles:true}));
      return e.value;})()`);

    await send('Page.navigate', { url: BASE });
    await sleep(1200);
    await ev(`localStorage.clear()`);
    await send('Page.navigate', { url: BASE });
    await sleep(1200);
    const waitBoot = async () => {
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`typeof XZ==='object' && typeof XZ.contactId==='function' && !!document.querySelector('.view .vbody,.cx-nav')`).catch(() => false);
        if (ready) { await sleep(300); return; }
        await sleep(200);
      }
      throw new Error('页面没挂起来 ' + BASE + (process.env.XZ_SERVE === 'dist' ? '（dist）' : ''));
    };
    await waitBoot();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');return 1;})()`);
    const cid = await ev(`XZ.contactId()`);

    /* ---------- [1] 拍一拍概率 ---------- */
    console.log('\n[1] stPoke：填 37 落账 + 刷新存活');
    await openTa();
    const setPoke = await setInput('stPoke', 37);
    await sleep(220);
    const pokeNow = await ev(`(function(){return {v:XZ.settingsOf(XZ.contactId()).pokeProb,
      box:(document.getElementById('stPoke')||{}).value};})()`);
    ok('框里就是 37', String(pokeNow.box) === '37', String(pokeNow.box));
    ok('落账 settingsOf(cid).pokeProb＝37', +pokeNow.v === 37, String(pokeNow.v));
    await send('Page.navigate', { url: BASE });
    await waitBoot();
    await openTa();
    const pokeBack = await ev(`(function(){var e=document.getElementById('stPoke');return {box:e?e.value:null,
      v:XZ.settingsOf(XZ.contactId()).pokeProb};})()`);
    ok('刷新后框里仍是 37（不再回 10）', String(pokeBack.box) === '37', String(pokeBack.box));
    ok('刷新后存档仍是 37', +pokeBack.v === 37, String(pokeBack.v));

    /* ---------- [2] 回信引用来信 ---------- */
    console.log('\n[2] stMailQuote：填 37 落账到 settings 根 + 刷新存活');
    const beforeMail = await ev(`JSON.stringify((XZ.data.settings.mail||{}).quoteLetterPct)`);
    const setQuote = await setInput('stMailQuote', 37);
    await sleep(220);
    const quoteNow = await ev(`(function(){var row=document.querySelector('.ta-row[data-ta="mailReply"]');
      return {root:XZ.settingsOf(XZ.contactId()).quoteLetterPct,
        mail:(XZ.data.settings.mail||{}).quoteLetterPct,
        box:(document.getElementById('stMailQuote')||{}).value,
        sum:row&&row.querySelector('.ta-sum')?row.querySelector('.ta-sum').textContent:''};})()`);
    ok('落账 settingsOf(cid).quoteLetterPct＝37', +quoteNow.root === 37, String(quoteNow.root));
    ok('不再写 settings.mail.quoteLetterPct', quoteNow.mail === undefined || String(quoteNow.mail) === String(beforeMail) || quoteNow.mail === null, 'mail=' + quoteNow.mail);
    ok('框里就是 37', String(quoteNow.box) === '37', String(quoteNow.box));
    ok('行摘要跟着写「引用 37%」', quoteNow.sum.indexOf('引用 37%') >= 0, quoteNow.sum.slice(0, 60));
    await send('Page.navigate', { url: BASE });
    await waitBoot();
    await openTa();
    const quoteBack = await ev(`(function(){var e=document.getElementById('stMailQuote');return {box:e?e.value:null,
      v:XZ.settingsOf(XZ.contactId()).quoteLetterPct};})()`);
    ok('刷新后框里仍是 37（不再回 25）', String(quoteBack.box) === '37', String(quoteBack.box));
    ok('刷新后存档仍是 37', +quoteBack.v === 37, String(quoteBack.v));

    /* ---------- [3] 换题型夹值回写 ---------- */
    console.log('\n[3] 换题型：填 150 → 框里当场回到 100');
    const txBefore = await ev(`(function(){var c=XZ.askTypes();return {text:c.text,single:c.single};})()`);
    await setInput('stAskTypeText', 150);
    await sleep(220);
    const txNow = await ev(`(function(){var c=XZ.askTypes();return {text:c.text,
      box:(document.getElementById('stAskTypeText')||{}).value};})()`);
    ok('存档夹到 100', +txNow.text === 100, String(txNow.text));
    ok('框里当场也是 100（不再停在 150）', String(txNow.box) === '100', String(txNow.box));
    await setInput('stAskTypeSingle', 150);
    await sleep(220);
    const sgNow = await ev(`(function(){var c=XZ.askTypes();return {single:c.single,
      box:(document.getElementById('stAskTypeSingle')||{}).value};})()`);
    ok('单选题概率同样夹到 100 并回写', +sgNow.single === 100 && String(sgNow.box) === '100', JSON.stringify(sgNow));
    /* 复原，别把这一份临时档留给后面的断言 */
    await setInput('stAskTypeText', txBefore.text);
    await setInput('stAskTypeSingle', txBefore.single);
    await sleep(150);

    /* ---------- [3b] 通话设置：越界也当场夹回框里 ---------- */
    console.log('\n[3b] 通话设置：数字格夹值回写');
    await ev(`(function(){ if (XZ.closeSheet) XZ.closeSheet(); return 1; })()`);
    await sleep(350);
    const callBefore = await ev(`(function(){
      XZ.openCallSettings();
      var cfg = XZ.callCfg();
      return JSON.stringify({answerProb:cfg.answerProb, ringMin:cfg.ringMin});})()`);
    await sleep(700);
    const cb = JSON.parse(callBefore || '{}');
    const setNum = (id, val) => ev(`(function(){
      var e=document.getElementById(${JSON.stringify(id)}); if(!e) return 'miss';
      e.value=${JSON.stringify(String(val))};
      e.dispatchEvent(new Event('input',{bubbles:true}));
      e.dispatchEvent(new Event('change',{bubbles:true}));
      return e.value;})()`);
    await setNum('ck_answerProb', 150);
    await sleep(220);
    const callProb = await ev(`(function(){return {box:(document.getElementById('ck_answerProb')||{}).value,
      cfg:XZ.callCfg().answerProb, type:(document.getElementById('ck_answerProb')||{}).type};})()`);
    ok('接通概率填 150：存档夹到 100', +callProb.cfg === 100, String(callProb.cfg));
    ok('框里当场也是 100（type 已换成 text 也照夹）', String(callProb.box) === '100' && callProb.type === 'text', JSON.stringify(callProb));
    await setNum('ck_ringMin', 9999);
    await sleep(220);
    const callRing = await ev(`(function(){return {box:(document.getElementById('ck_ringMin')||{}).value,
      cfg:XZ.callCfg().ringMin};})()`);
    ok('响铃下限填 9999：框里回到存档值', String(callRing.box) === String(callRing.cfg), JSON.stringify(callRing));
    /* 复原 */
    await setNum('ck_answerProb', cb.answerProb == null ? 60 : cb.answerProb);
    await setNum('ck_ringMin', cb.ringMin == null ? 5 : cb.ringMin);
    await ev(`(function(){ if (XZ.closeSheet) XZ.closeSheet(); return 1; })()`);
    await sleep(300);

    /* ---------- [4] 零异常 ---------- */
    console.log('\n[4] 运行时');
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
