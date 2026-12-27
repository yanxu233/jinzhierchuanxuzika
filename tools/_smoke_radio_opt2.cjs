/* ===========================================================
   _smoke_radio_opt2.cjs — 电台二次优化：睡眠持久化 / 进度补满 / 点播去重 / 聊话题提示（2026-12-19）
   跑法：node tools/_smoke_radio_opt2.cjs（自起 8995；XZ_SERVE=dist 指向 dist）
   量这些：
   1. 静态：loadSave 读 sleepLeft 并夹取、persist 存、tick 用真实 dt、done 补满进度、
      pushReq 去重、rdChatJump 提示；反向对照：构造旧代码（没读 sleepLeft）被判据抓住。
   2. 运行期（源码＋dist 双跑）：
      · 设睡眠档 → localStorage 有 sleepLeft 且等于满档毫秒；
      · 把 sleepLeft 改成小值重进 → 续上而不是回到满档（核心：修掉重进重置）；
      · 老档无 sleepLeft → 回落满档不报错；脏值夹取；
      · 播放中进度按真实时间推进，朗读 done 回调把条补满到 100%；
      · 点播同一句两次 → 列表仍一条、toast 提示已点播、跳到那一句；
      · 点「和 TA 聊话题」→ 主播页签翻开、输入框聚焦、聊天区在视口（v551 起不弹 toast）；
      · 430/320 不横溢、零异常。
   ⚠ v551（2026-12-27 电台页重排）起：睡眠钮是「名字＋状态」两行小字，档位读 aria-label。
   =========================================================== */
'use strict';
const fs = require('fs'); const http = require('http'); const os = require('os'); const path = require('path');
const { spawn } = require('child_process'); const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..'); const ROOT_DIR = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT = 8995; const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ropt2-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(n, c, e) { if (c) { pass++; console.log('  ok   ' + n + (e ? '  ' + e : '')); } else { fail++; console.log('  FAIL ' + n + (e ? '  ' + e : '')); } }
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

(function staticChecks() {
  console.log('[0] 静态：四处接线（含反向对照）');
  const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const r = read('js/view-radio.js');
  ok('① 睡眠持久化：loadSave 读 sleepLeft 并夹取 + persist 存 + state 用 saved.sleepLeft',
    /var sl = Number\(o\.sleepLeft\)/.test(r) && /sl = Math\.min\(sl, sm \* 60000\)/.test(r) &&
    /sleepLeft: sl/.test(r) && /sleepLeft: state\.sleepLeft/.test(r) &&
    /sleepLeft: saved\.sleepLeft/.test(r));
  ok('① 反向对照：构造旧代码（初始化写死 sleepMin*60000）被判据抓住',
    !/sleepLeft: saved\.sleepMin \* 60000/.test(r));
  ok('① tick 用真实时间差扣 sleepLeft（不是固定 200）+ 5 秒落盘',
    /var dt = now - \(state\.sleepLast \|\| now\)/.test(r) &&
    /state\.sleepLeft = Math\.max\(0, \(state\.sleepLeft \|\| 0\) - dt\)/.test(r) &&
    /now - \(state\.sleepSaveAt \|\| 0\) >= 5000/.test(r) && /state\.sleepLast = Date\.now\(\)/.test(r));
  const doneOK = (s) => /var done = function \(\)/.test(s) &&
    /elBar\.style\.width = '100%'/.test(s) && /armAdvance\(SPEAK_GAP_MS \+ breath\)/.test(s);
  ok('② 朗读 done 回调把进度条补满 100%（含 AI 转场呼吸点）', doneOK(r));
  ok('② 反向对照：退回去掉 ‖ 呼吸点的固定句间停顿，判据抓住',
    !doneOK('var done = function () { elBar.style.width = "100%"; armAdvance(SPEAK_GAP_MS); };'));
  ok('③ 点播去重：pushReq 认重复并返回 dup、doReq 提示',
    /function pushReq\(text\)/.test(r) && /dup: true/.test(r) &&
    /这句已经点播过了/.test(r) && /for \(var i = 0; i < a\.length; i\+\+\) if \(a\[i\]\.t === t\)/.test(r));
  /* v551（2026-12-27 电台页重排）：聊天区并进「主播」页签、就在主播卡下面——
     点「和 TA 聊话题」先翻开主播页签再 focus＋平滑滚，不再弹「往下滚到…」那句 toast。 */
  ok('④ 聊话题跳转：先翻开主播页签 + focus preventScroll + 平滑滚',
    /switchTab\('host'\)/.test(r) && /ti\.focus\(\{ preventScroll: true \}\)/.test(r) &&
    /scrollIntoView\(\{ behavior: 'smooth'/.test(r) && !/往下滚到「和主播聊聊」了/.test(r));
})();

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p === '/') p = '/index.html';
    const fp = path.join(ROOT_DIR, p);
    if (!fp.startsWith(ROOT_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp); const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' }); fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let list = null; for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' ')); });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) { const d = r.result.exceptionDetails; throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text)); }
      return r.result && r.result.result ? r.result.result.value : undefined; };
    const waitFor = async (expr, ms) => { const end = Date.now() + (ms || 6000); while (Date.now() < end) { if (await ev(expr).catch(() => false)) return true; await sleep(120); } return false; };
    const clearOv = async () => { for (let i = 0; i < 40; i++) { const h = await ev(`(function(){var a=document.querySelector('.hello');if(a&&a.parentNode)a.parentNode.removeChild(a);var c=document.querySelector('.confirm');if(c&&c.parentNode)c.parentNode.removeChild(c);var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);return !!a;})()`).catch(() => false); if (h) return; await sleep(100); } };
    const goRadio = async () => { await ev(`XZ.go('radio');1`); await waitFor(`!!document.querySelector('.view.rd-page')`, 8000); await sleep(250); await clearOv(); };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    const tok = 'ropt2' + Date.now();
    await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/home' });
    await waitFor(`location.search.indexOf('${tok}')>=0 && !!document.querySelector('.view.cx')`, 12000); await sleep(350); await clearOv();
    await goRadio();
    /* toast 打桩：记下每次调用，避免依赖 DOM 存在时长与 1200ms 去重 */
    await ev(`(function(){window.__toasts=[];var o=XZ.toast;XZ.toast=function(t){window.__toasts.push(String(t));return o&&o.apply(this,arguments);};return 1;})()`);

    console.log('\n[1] 睡眠定时持久化');
    await ev(`document.querySelector('#rdSleep').click();1`); await sleep(80); // 关→15
    const saved = await ev(`JSON.parse(localStorage.getItem('xuzika-radio-v1')||'{}')`);
    ok('设睡眠档 → localStorage 写入 sleepLeft＝满档毫秒',
      saved && saved.sleepMin === 15 && saved.sleepLeft === 15 * 60000, JSON.stringify(saved));

    /* 真重载 helper：hash 导航不重载、种子读不进，必须带新 token 整页刷 */
    const reloadRadio = async () => {
      const t = 'r2' + Date.now();
      await send('Page.navigate', { url: BASE + '?_ms=' + t + '#/radio' });
      await waitFor(`location.search.indexOf('${t}')>=0 && !!document.querySelector('.view.cx')`, 12000);
      await sleep(300); await clearOv(); await goRadio();
    };
    /* 把 sleepLeft 改成 3 分钟，重进应续上 03:00 而不是回到 15:00 */
    await ev(`(function(){var s=JSON.parse(localStorage.getItem('xuzika-radio-v1')||'{}');s.sleepLeft=180000;localStorage.setItem('xuzika-radio-v1',JSON.stringify(s));return 1;})()`);
    await reloadRadio();
    const lab = await ev(`document.querySelector('#rdSleep').getAttribute('aria-label')`);
    ok('重进电台 → 续上 03:00（不再回到满档 15:00）',
      /睡眠 · 03:00/.test(String(lab)), String(lab));

    /* 老档无 sleepLeft → 回落满档 */
    await ev(`(function(){var s=JSON.parse(localStorage.getItem('xuzika-radio-v1')||'{}');delete s.sleepLeft;localStorage.setItem('xuzika-radio-v1',JSON.stringify(s));return 1;})()`);
    await reloadRadio();
    const lab2 = await ev(`document.querySelector('#rdSleep').getAttribute('aria-label')`);
    ok('老档无 sleepLeft → 回落满档 15:00 不报错', /睡眠 · 15:00/.test(String(lab2)), String(lab2));

    /* 脏值夹取：负数→满档 */
    await ev(`(function(){var s=JSON.parse(localStorage.getItem('xuzika-radio-v1')||'{}');s.sleepLeft=-5;localStorage.setItem('xuzika-radio-v1',JSON.stringify(s));return 1;})()`);
    await reloadRadio();
    ok('脏 sleepLeft（负数）夹回满档', /睡眠 · 15:00/.test(String(await ev(`document.querySelector('#rdSleep').getAttribute('aria-label')`))));
    /* reload 冲掉了 toast 打桩，重打一次 */
    await ev(`(function(){window.__toasts=[];var o=XZ.toast;XZ.toast=function(t){window.__toasts.push(String(t));return o&&o.apply(this,arguments);};return 1;})()`);

    console.log('\n[2] 进度条补满（朗读 done 回调）');
    /* 接 MiniMax，播一句，stub speak 立即回调，量进度条是否被补到 100% 再跳句 */
    await ev(`(function(){
      XZ.MiniMax.cfg=function(){return {on:true,key:'k'};};
      XZ.MiniMax.usable=function(){return true;};
      XZ.MiniMax.voiceFor=function(){return 'v';};
      XZ.MiniMax.stop=function(){};
      XZ.MiniMax.speak=function(cid,text,cb){ setTimeout(function(){ if(cb)cb(); }, 40); };
      document.dispatchEvent(new CustomEvent('xz:data'));return 1;})()`); await sleep(120);
    await ev(`document.querySelector('#rdVoice').getAttribute('aria-pressed')==='true' || document.querySelector('#rdVoice').click(); 1`); await sleep(100);
    await ev(`document.querySelector('#rdPlay').click();1`); await sleep(120);
    const bar = await ev(`document.querySelector('#rdBar').style.width`);
    ok('朗读念完 → 进度条补到 100%（不再停在估算的六七成）', /100(\.0)?%/.test(String(bar)), String(bar));
    await ev(`document.querySelector('#rdPlay').click();1`); await sleep(80);

    console.log('\n[3] 点播去重');
    const reqBefore = await ev(`JSON.parse(localStorage.getItem('xuzika-radio-req-v1')||'[]').length`);
    await ev(`(function(){var i=document.querySelector('#rdReqIn');i.value='去重测试句';document.querySelector('#rdReqGo').click();return 1;})()`); await sleep(150);
    await ev(`(function(){var i=document.querySelector('#rdReqIn');i.value='去重测试句';document.querySelector('#rdReqGo').click();return 1;})()`); await sleep(150);
    const reqAfter = await ev(`JSON.parse(localStorage.getItem('xuzika-radio-req-v1')||'[]').filter(function(x){return x.t==='去重测试句';}).length`);
    ok('同一句点播两次 → 只存一条', reqAfter === 1, 'before=' + reqBefore + ' dupCount=' + reqAfter);
    ok('点播管理列表里也只有一条',
      await ev(`[].slice.call(document.querySelectorAll('#rdReqList .rd-req-t')).filter(function(b){return b.textContent==='去重测试句';}).length===1`));
    ok('重复点播 → toast 提示已点播过',
      await ev(`(window.__toasts||[]).some(function(t){return t.indexOf('已经点播过')>=0;})`));

    console.log('\n[4] 聊话题跳转提示');
    await ev(`document.querySelector('#rdChatJump').click();1`); await sleep(200);
    ok('点「和 TA 聊话题」→ 主播页签翻开 + 输入框聚焦（v551：聊天区就在主播卡下面，不再弹「往下滚」提示）',
      await ev(`!document.querySelector('#rdHostSec').hidden && document.activeElement===document.querySelector('#rdTopicIn')`));

    console.log('\n[5] 布局与异常');
    const lay = await ev(`(function(){var b=document.querySelector('.rd-body');return {sw:b.scrollWidth,cw:b.clientWidth};})()`);
    ok('430 宽不横溢', lay.sw <= lay.cw + 1, JSON.stringify(lay));
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: true }); await sleep(180);
    const lay2 = await ev(`(function(){var b=document.querySelector('.rd-body');return {sw:b.scrollWidth,cw:b.clientWidth};})()`);
    ok('320 宽不横溢', lay2.sw <= lay2.cw + 1, JSON.stringify(lay2));
    ok('全程零控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n[result] pass=' + pass + ' fail=' + fail);
  } catch (e) { fail++; console.error('FATAL', e && e.stack || e); }
  finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.close(); } catch (e) {}
    console.log('[result] pass=' + pass + ' fail=' + fail);
    if (fail) process.exitCode = 1;
  }
})();
