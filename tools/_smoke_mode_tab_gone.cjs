/* 「回复设置 → 模式」页签退场（2026-12-01，用户：「圈起来的功能删掉，没什么用」）
   ① 回复设置进页直接是行为清单：#pcTabs / [data-ptab="modes"] / #mcTags / #mcBody 都不在 DOM
   ② 行为页照常能用：行数 > 0、来信提醒四选 #taMailNotice、周边节奏 #stBoxGap、催我上架预览都在
   ③ 六件设置的原入口健在：
      · 表情包怎么发   XZ.stkSendModeSet 读写生效
      · 提问隔多久答   XZ.askPrefMode 读写生效
      · 通话里的动静   XZ.callSet({chatMode}) 读写生效
      · 拆周边节奏     XZ.BOX_GAP_PRESETS / boxGapCfg 仍报三档
   ④ 行展开（点 .ta-k）照常开合
   出图：_shots/_ta_no_modes.png（面板首屏，行为页） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8861, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-mcmodetab-' + Date.now());
const SHOTS = path.join(ROOT, '_shots');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); }
}

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-proxy-server',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws, pageErrors = 0;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && (t.url === 'about:blank' || t.url.indexOf(BASE) === 0));
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') pageErrors++;
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      if (r.result && r.result.error) throw new Error(r.result.error.message);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const shot = async (name) => {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      if (r.result && r.result.data) fs.writeFileSync(path.join(SHOTS, name), Buffer.from(r.result.data, 'base64'));
    };
    await send('Runtime.enable'); await send('Page.enable');

    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() });
    await sleep(1800);

    /* 弹层先关：免打扰问句、开屏（出图用） */
    await ev(`(function(){ var b=document.querySelector('.confirm [data-r="off"]'); if(b) b.click(); return 1; })()`);
    await sleep(300);
    await ev(`(function(){ if (XZ.splash && XZ.splash.hide) XZ.splash.hide(); var x=document.querySelector('.hello-x'); if(x) x.click(); return 1; })()`);
    await sleep(400);

    /* ① 开面板：进页直接是行为清单 */
    await ev(`XZ.openTaPanel()`);
    await sleep(900);
    chk('回复设置开出（行为页 .pcard 在）', await ev(`document.querySelectorAll('.pcard').length > 0`));
    chk('页签条 #pcTabs 已删', await ev(`!document.querySelector('#pcTabs')`));
    chk('「模式」钮 [data-ptab="modes"] 已删', await ev(`!document.querySelector('[data-ptab="modes"]')`));
    chk('模式视图 #mcTags / #mcBody 已删', await ev(`!document.querySelector('#mcTags') && !document.querySelector('#mcBody')`));

    /* ② 行为页照常 */
    const beh = await ev(`(function(){
      return {
        rows: document.querySelectorAll('.ta-row').length,
        mailSeg: !!document.querySelector('#taMailNotice'),
        mailSegBtns: document.querySelectorAll('#taMailNotice button').length,
        boxGap: !!document.querySelector('#stBoxGap'),
        boxGapBtns: document.querySelectorAll('#stBoxGap button').length,
        boxPv: !!document.querySelector('#taBoxNoticePv'),
        quick: !!document.querySelector('#pcQuick'),
        more: document.querySelectorAll('.pc-more-hd').length
      };
    })()`);
    chk('行为行数 > 20', beh.rows > 20, beh.rows);
    chk('来信提醒四选还在行里', beh.mailSeg && beh.mailSegBtns === 4, beh);
    chk('拆周边节奏三档还在行里', beh.boxGap && beh.boxGapBtns === 3, beh);
    chk('催我上架预览还在行里', beh.boxPv, beh);
    chk('跳到…工具行还在', beh.quick, beh);
    chk('「更多行为」折叠节还在', beh.more > 0, beh.more);

    /* ③ 六件设置的原入口健在（真值读写） */
    const m0 = await ev(`XZ.stkSendMode()`);
    await ev(`XZ.stkSendModeSet('insert')`);
    const m1 = await ev(`XZ.stkSendMode()`);
    await ev(`XZ.stkSendModeSet(${JSON.stringify(m0)})`);
    chk('表情包怎么发：stkSendModeSet 读写生效', m0 !== undefined && m1 === 'insert', { m0, m1 });

    const a0 = await ev(`XZ.askPref().mode`);
    await ev(`XZ.askPrefMode('custom')`);
    const a1 = await ev(`XZ.askPref().mode`);
    await ev(`XZ.askPrefMode(${JSON.stringify(a0)})`);
    chk('提问隔多久答：askPrefMode 读写生效', a0 !== undefined && a1 === 'custom', { a0, a1 });

    const c0 = await ev(`XZ.callCfg().chatMode`);
    await ev(`XZ.callSet({ chatMode: 'decor' })`);
    const c1 = await ev(`XZ.callCfg().chatMode`);
    await ev(`XZ.callSet({ chatMode: ${JSON.stringify(c0)} })`);
    chk('通话里的动静：callSet 读写生效', c0 === 'boost' && c1 === 'decor', { c0, c1 });

    const gaps = await ev(`Object.keys(XZ.BOX_GAP_PRESETS).join(',')`);
    chk('拆周边节奏：三档账健在', gaps === 'fast,norm,slow', gaps);

    /* ④ 行展开照常 */
    await ev(`(function(){ var k=document.querySelector('.ta-row.ta-has .ta-k'); if(k) k.click(); return 1; })()`);
    await sleep(200);
    chk('点行名展开参数区照常', await ev(`!!document.querySelector('.ta-row.open .ta-body') && !document.querySelector('.ta-row.open .ta-body').hidden`));

    /* ⑤ 面板文字里不再有「模式」页签的说法（hint 不再指向已删的入口） */
    const stale = await ev(`(function(){
      var bd=document.querySelector('.ov .sheet-bd'); if(!bd) return [];
      return [].slice.call(bd.querySelectorAll('p.hint'))
        .filter(function(h){ return h.textContent.indexOf('「模式」页签') >= 0; })
        .map(function(h){ return h.textContent.slice(0,40); });
    })()`);
    chk('行内 hint 不再提「模式」页签', stale.length === 0, stale);

    /* 出图：关掉「跳到…」折叠态下的面板首屏 */
    await ev(`(function(){ var b=document.querySelector('.ta-row.open .ta-k'); if(b) b.click(); return 1; })()`);
    await sleep(150);
    await shot('_ta_no_modes.png');

    chk('零页面异常', pageErrors === 0, pageErrors);

    console.log('');
    console.log('==== 模式页签退场量具：' + pass + ' 过 / ' + fail + ' 红 ====');
    chrome.kill();
    try { server.kill(); } catch (e) {}
    try { ws.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.error('FATAL', e && e.message);
    console.error(e && e.stack);
    try { chrome.kill(); } catch (e2) {}
    try { server.kill(); } catch (e2) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e2) {}
    process.exit(2);
  }
})();
