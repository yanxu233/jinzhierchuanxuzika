/* 序字卡 · 开屏内测门 + 公告卡文案 量具（2026-12-01）
   判据三段：
     A 未通过 → 开屏退场后必须出现 .gate（错码不出卡、报错一行、卡还在）
     B 对码   → 门拆掉、公告卡出现且文案齐（内测三句＋作者/红线/灵感/借鉴六段），
                不点不关，卡底「确认进入」点下去才收
     C 两处放行：localStorage（这台设备只输一次：清掉 sessionStorage 再刷新、
                 模拟关浏览器重开 都不再拦）／navigator.webdriver（量具直进）
   ⚠ 门就是靠 webdriver 放行量具的——所以 A/B 段必须先把它藏成 false
     （Page.addScriptToEvaluateOnNewDocument），C 段再把它摘回去验旁路。
   ⚠ boot.minMs 5800 + 退场 700，门最早 6.5s 才落地；每段等 9s 别图快。
   用法：node tools/_smoke_gate.cjs   （SHOT=1 另外落图） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8793, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-gate-' + Date.now());
const OUT = path.join(ROOT, '_shots');
const SHOT = process.env.SHOT === '1';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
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
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    /* 本机策略装过扩展会自己开页：只认自己那枚 index.html */
    const page = (list || []).find(t => t.type === 'page' && /index\.html|127\.0\.0\.1/.test(t.url || '')) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('没有可连的页面');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });

    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.error) throw new Error('CDP ' + JSON.stringify(r.error));
      const rr = r.result || {};
      if (rr.exceptionDetails) throw new Error('页面异常 ' + JSON.stringify(rr.exceptionDetails.exception || rr.exceptionDetails));
      return rr.result ? rr.result.value : undefined;
    };
    const shot = async (name) => {
      const s = await send('Page.captureScreenshot', { format: 'png' });
      if (s.result && s.result.data) fs.writeFileSync(path.join(OUT, name), Buffer.from(s.result.data, 'base64'));
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: false });

    /* 把 navigator.webdriver 藏成 false（否则门按设计直接放行，A/B 段测不到） */
    const hideWd = await send('Page.addScriptToEvaluateOnNewDocument', {
      source: "try{Object.defineProperty(navigator,'webdriver',{get:function(){return false},configurable:true})}catch(e){}"
    });
    const hideId = hideWd.result && hideWd.result.identifier;

    console.log('\n[A] 未通过：开屏退场后拦在门上');
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() });
    await sleep(9000);
    ok('navigator.webdriver 已藏成 false', (await ev('navigator.webdriver')) === false);
    ok('.gate 出现', (await ev("!!document.querySelector('.gate')")) === true);
    ok('门上有「内测中 · 请输入密码」', (await ev("(document.querySelector('.gate-sub')||{}).textContent||''")).indexOf('内测中') >= 0);
    ok('门上有六位输入框', (await ev("(function(){var i=document.querySelector('.gate-in');return !!i&&i.type==='password'&&i.maxLength===6})()")) === true);
    ok('此时公告卡还没出', (await ev("!!document.querySelector('.hello')")) === false);
    ok('XZ.gate.on() 认在门里', (await ev('XZ.gate && XZ.gate.on()')) === true);
    if (SHOT) {
      await shot('_gate.png');
      /* 夜间那一档单独出一张：门吃 --bg/--solid，夜里会不会糊成一片只有图看得出来 */
      await ev("(function(){document.documentElement.setAttribute('data-theme','night');return 1})()");
      await sleep(300);
      await shot('_gate_night.png');
      await ev("(function(){document.documentElement.removeAttribute('data-theme');return 1})()");
      await sleep(150);
    }

    console.log('\n[B] 错码 / 对码');
    const badErr = await ev("(function(){var i=document.querySelector('.gate-in');i.value='123456';" +
      "i.dispatchEvent(new Event('input',{bubbles:true}));" +
      "document.querySelector('.gate-card').requestSubmit();" +
      "return (document.querySelector('.gate-err')||{}).textContent||''})()");
    ok('错码写一行「密码不对」', badErr.indexOf('密码不对') >= 0, badErr);
    ok('错码清空输入框', (await ev("(document.querySelector('.gate-in')||{}).value")) === '');
    ok('错码后门还在', (await ev("!!document.querySelector('.gate')")) === true);
    ok('错码不出公告卡', (await ev("!!document.querySelector('.hello')")) === false);

    const typed = await ev("(function(){var i=document.querySelector('.gate-in');" +
      "i.value='425876';i.dispatchEvent(new Event('input',{bubbles:true}));return i.value})()");
    ok('对码满六位即放行（不用再点）', typed === '425876');
    await sleep(900);
    ok('门拆掉了', (await ev("!!document.querySelector('.gate')")) === false);
    ok('通过记录落在 localStorage', (await ev("localStorage.getItem('xz-gate-ok')")) === '1');
    ok('公告卡出了', (await ev("!!document.querySelector('.hello')")) === true);
    const txt = await ev("(function(){var c=document.querySelector('.hello-card');return c?c.textContent:''})()");
    ok('公告写 12.01 开始内测', txt.indexOf('12.01 开始内测') >= 0, txt);
    ok('公告写禁止二传', txt.indexOf('禁止任何二传链接') >= 0 && txt.indexOf('APK') >= 0 && txt.indexOf('内测密码') >= 0, txt);
    ok('公告写测试是真的测试', txt.indexOf('功能还没做完，测试是真的测试') >= 0, txt);
    ok('旧文案已删净（同源说明）', txt.indexOf('我是星言') < 0 && txt.indexOf('抄自己') < 0, txt);
    /* 2026-12-01：公告加六段（作者/红线/未成年人责任/灵感/借鉴/网络已有想法），
       3 秒自关撤掉——改成不点不关，卡底「确认进入」或 × 才收。 */
    ok('公告写作者@言序', txt.indexOf('作者') >= 0 && txt.indexOf('@言序（1842523578）') >= 0, txt);
    ok('公告写红线（未满18禁入）', txt.indexOf('未满 18 禁入 · 禁止二传链接与商用') >= 0, txt);
    ok('公告写18周岁确认话术', txt.indexOf('即视为你确认已年满 18 周岁') >= 0 && txt.indexOf('不属于数据收集') >= 0, txt);
    ok('公告写未成年人责任', txt.indexOf('相关责任由其本人及监护人承担') >= 0, txt);
    ok('公告写灵感@milk', txt.indexOf('@milk（2777299956）') >= 0, txt);
    ok('公告写借鉴（默玉/FelixFelicis）', txt.indexOf('@默玉（8012400317）') >= 0 && txt.indexOf('@FelixFelicis（9416318007）') >= 0 && txt.indexOf('帮我决定') >= 0, txt);
    ok('公告写网络已有想法（换头像）', txt.indexOf('设计均由我独立完成') >= 0 && txt.indexOf('换头像') >= 0, txt);
    ok('卡底有「确认进入」钮', (await ev("(function(){var b=document.querySelector('.hello-ok');return !!b&&b.textContent.indexOf('确认进入')>=0})()")) === true);
    if (SHOT) await shot('_gate_hello.png');
    await sleep(4200);
    ok('公告卡不再 3 秒自关（不点不关）', (await ev("!!document.querySelector('.hello')")) === true);
    await ev("(function(){var b=document.querySelector('.hello-ok');if(b)b.click();return 1})()");
    await sleep(700);
    ok('点「确认进入」关掉公告卡', (await ev("!!document.querySelector('.hello')")) === false);

    console.log('\n[C1] 只输一次：清掉 sessionStorage 再刷新仍放行（localStorage 记着）');
    await ev("(function(){try{sessionStorage.clear()}catch(e){}})()");
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() });
    await sleep(9000);
    ok('全新会话（sessionStorage 空）不再拦', (await ev("!!document.querySelector('.gate')")) === false);
    ok('刷新后长期记录还在', (await ev("localStorage.getItem('xz-gate-ok')")) === '1');

    console.log('\n[C2] 量具旁路：webdriver=true 直接进');
    await ev("(function(){try{localStorage.removeItem('xz-gate-ok')}catch(e){}})()");
    await ev("(function(){try{sessionStorage.clear()}catch(e){}})()");
    if (hideId) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: hideId });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() });
    /* 公告卡现在不点不关（2026-12-01 起），轮询窗口照旧够用：
       「门一次都没出现」与「卡出现过」各记一个开关。 */
    let sawGate = false, sawHello = false;
    for (let i = 0; i < 40 && !sawHello; i++) {
      await sleep(300);
      const st = await ev("(function(){return {g:!!document.querySelector('.gate'),h:!!document.querySelector('.hello')}})()");
      if (st && st.g) sawGate = true;
      if (st && st.h) sawHello = true;
    }
    ok('webdriver 已恢复 true', (await ev('navigator.webdriver')) === true);
    ok('量具不卡门（webdriver 放行）', sawGate === false);
    ok('量具照旧拿到公告卡', sawHello === true);
    if (SHOT) await shot('_gate_wd.png');
  } catch (e) {
    fail++;
    console.log('异常：' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(900);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n结果：' + pass + ' 过 / ' + fail + ' 挂');
    process.exit(fail ? 1 : 0);
  }
})();
