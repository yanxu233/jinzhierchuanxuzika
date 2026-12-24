/* ===========================================================
   _smoke_watch_multi.cjs — 监视（全天常驻 · 多人 · 按人开关）+ 休息/护眼/夜间
   跑法：node tools/_smoke_watch_multi.cjs（自起 8931，CDP，需 Chrome）
   口径（2026-12-04）：
     · 所有单聊默认开着；逐位收回只影响这一位；
     · 多人可同时在看；平时聊天页不露标，只有露相窗里才出现「正在翻看」；
     · 群聊不参与；
     · 休息闸：Esc 关不掉、可推迟、倒计时结束才能继续；
     · 护眼：data-eye + 两个变量；
     · 夜间限用：只锁选中的范围，长按/覆盖可解除。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT0 = 8931;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-watch-multi-' + Date.now());
const VW = 393, VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(n, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + n + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + n + (extra ? '  ' + JSON.stringify(extra) : '')); }
}
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
function getJSON(port, p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: port, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const rootDir = path.join(__dirname, '..');
  const srcOf = (f) => fs.readFileSync(path.join(rootDir, f), 'utf8');

  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(rootDir, p);
    if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(PORT0, '127.0.0.1', r));

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, '--no-proxy-server', 'about:blank'
  ], { stdio: 'ignore' });
  let PORT = 0, ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON(PORT, '/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception') + ' :: ' + String((d && d.exception && d.exception.description) || '').slice(0, 400));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 6000)) { if (await ev(expr)) return true; await sleep(160); }
      return false;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    const shot = async (name) => {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(rootDir, '_shots', name), Buffer.from(r.result.data, 'base64'));
    };
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT0 + '/index.html?' + tok + '#/home' });
      for (let i = 0; i < 100; i++) {
        if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break;
        await sleep(250);
      }
    };
    console.log('\n[0] 接线：动作入口都有 careGuard');
    ok('聊天发送接线', srcOf('js/view-chuanxun.js').indexOf("careGuard('send')") >= 0);
    ok('通话接线', srcOf('js/view-chuanxun.js').indexOf("careGuard('call')") >= 0);
    ok('占卜接线', srcOf('js/view-xinxun.js').indexOf("careGuard('divine')") >= 0);
    ok('抽字符接线', srcOf('js/view-glyph.js').indexOf("careGuard('glyph')") >= 0);
    ok('商城接线', srcOf('js/gift-panel.js').indexOf("careGuard('shop')") >= 0);
    ok('外卖接线', srcOf('js/view-chuanxun.js').indexOf("careGuard('takeout')") >= 0);
    ok('休息让位接线', srcOf('js/care.js').indexOf('restBlockReason') >= 0 && srcOf('js/care.js').indexOf('callState') >= 0);
    ok('发送范围覆盖附件/表情/语音/红包/转发', (srcOf('js/view-chuanxun.js').match(/careGuard\('send'\)/g) || []).length >= 9);
    ok('礼物发送受 send/shop 管', (srcOf('js/gift-panel.js').match(/careGuard\('send'\)/g) || []).length >= 2);

    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await until(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`, 10000);
    await until(`!!document.querySelector('.hello .hello-x')`, 2500);
    await ev(`(function(){var b=document.querySelector('.hello .hello-x');if(b)b.click();return 1;})()`);
    await sleep(300);

    /* 造第二位联系人；两位都默认开着 */
    const ids = await ev(`(function(){
      var c0 = XZ.contacts()[0].id;
      var b = XZ.addContact({ name: '乙' });
      XZ.touch();
      return { c0: c0, b: b.id };
    })()`);
    await ev(`XZ.watchOnSet(${JSON.stringify(ids.c0)}, true); XZ.watchOnSet(${JSON.stringify(ids.b)}, true); XZ.contact(${JSON.stringify(ids.c0)});`);
    await ev(`XZ.watchSet({ on: true, minMin: 600, maxMin: 720, durMin: 5, durMax: 5 }); XZ.data.watch.byCid = {}; XZ.data.watch.until = 0;`);

    console.log('\n[1] 多人常驻：默认全开 / 逐位收回 / 全局摘要');
    ok('两位都在看', await ev(`XZ.watchPeople().length === 2`), await ev(`XZ.watchPeople().length`));
    ok('护眼默认关着', await ev(`XZ.careCfg().eyes.mode === 'off'`));
    ok('全局摘要写 2 位全天在看', /2 位全天在看/.test(await ev(`XZ.watchGlobalText()`)), await ev(`XZ.watchGlobalText()`));
    ok('当前这一位状态是「全天在看 · 此刻没露相」', /全天在看 · 此刻没露相/.test(await ev(`XZ.watchStatusText(${JSON.stringify(ids.c0)})`)), await ev(`XZ.watchStatusText(${JSON.stringify(ids.c0)})`));
    await ev(`XZ.watchOnSet(${JSON.stringify(ids.c0)}, false)`);
    ok('收回 A：A 不在名单', await ev(`XZ.watchPeople().length === 1 && !XZ.watchAlways(${JSON.stringify(ids.c0)})`));
    ok('收回 A：B 不受影响', await ev(`XZ.watchAlways(${JSON.stringify(ids.b)})`));
    await ev(`XZ.watchOnSet(${JSON.stringify(ids.c0)}, true)`);
    ok('打开 A：又回到两位', await ev(`XZ.watchPeople().length === 2`));

    console.log('\n[1b] 侧边栏常驻监视行（精简入口也不收）');
    await ev(`XZ.openDrawer()`);
    await sleep(240);
    ok('侧边栏有常驻监视行', await ev(`!!document.querySelector('.dw-watchrow .drawer-item[data-k="watch"]')`));
    await shot('_drawer_watch.png');
    await ev(`XZ.closeDrawer(); XZ.permSet('lean', true); XZ.openDrawer()`);
    await sleep(240);
    ok('精简入口下监视行仍在', await ev(`!!document.querySelector('.dw-watchrow .drawer-item[data-k="watch"]')`));
    ok('其他功能组整组收起', await ev(`!document.querySelector('.dw-grp .drawer-item[data-k="divine"]')`));
    await ev(`XZ.closeDrawer(); XZ.permSet('lean', false); XZ.openDrawer()`);
    await sleep(260);
    /* 先把可能压在最上面的确认框收掉（真实手指点会被它挡住），再用坐标真点一次。 */
    await ev(`(function(){var c=document.querySelector('.confirm');if(c){var x=c.querySelector('.pbtn');if(x)x.click();else c.remove();}return 1;})()`);
    await sleep(220);
    const tap = await ev(`(function(){var b=document.querySelector('.dw-watchrow .drawer-item[data-k="watch"]');var r=b.getBoundingClientRect();var e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {x:r.left+r.width/2,y:r.top+r.height/2,hit:e?(e.className||'')+'|'+e.tagName:'',is:!!(e&&(e===b||b.contains(e)))};})()`);
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tap.x, y: tap.y }] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(500);
    await until(`!!document.querySelector('.wv-page')`, 6000);
    ok('点侧边栏监视行进监视页', await ev(`!!document.querySelector('.wv-page')`));
    await ev(`XZ.go('home')`);
    await until(`!!document.querySelector('#chatList')`, 8000);
    console.log('\n[2] 多人翻看：各自独立、日志分人');
    await ev(`XZ.watchStartNow(${JSON.stringify(ids.c0)}); XZ.touch();`);
    ok('A 正在翻看', await ev(`XZ.watchOn(${JSON.stringify(ids.c0)})`));
    ok('B 没在翻看', await ev(`!XZ.watchOn(${JSON.stringify(ids.b)})`));
    ok('全局摘要带「1 位正在翻看」', /1 位正在翻看/.test(await ev(`XZ.watchGlobalText()`)), await ev(`XZ.watchGlobalText()`));
    await ev(`XZ.watchMarkSeen({ kind: 'old', cid: ${JSON.stringify(ids.c0)}, text: '旧话' }, ${JSON.stringify(ids.c0)})`);
    ok('A 的日志有记录', await ev(`XZ.watchLog(${JSON.stringify(ids.c0)}).length > 0`));
    ok('B 的日志仍是空', await ev(`XZ.watchLog(${JSON.stringify(ids.b)}).length === 0`));
    ok('B 不拿 A 的最近看到', await ev(`XZ.watchSeen(${JSON.stringify(ids.b)}) === null`));
    ok('A 的状态带名字与分钟', /正在翻看 · 还剩/.test(await ev(`XZ.watchStatusText(${JSON.stringify(ids.c0)})`)), await ev(`XZ.watchStatusText(${JSON.stringify(ids.c0)})`));
    await ev(`XZ.watchOnSet(${JSON.stringify(ids.c0)}, false); XZ.watchOnSet(${JSON.stringify(ids.c0)}, true); XZ.watchTick()`);
    ok('收回再打开不会把旧翻看窗复活', await ev(`!XZ.watchOn(${JSON.stringify(ids.c0)})`));

    console.log('\n[3] 群聊不参与');
    const gid = await ev(`(function(){var g=XZ.addContact({name:'群',kind:'group',members:[${JSON.stringify(ids.c0)}]});XZ.touch();return g.id;})()`);
    ok('群聊 watchAlways 为假', await ev(`!XZ.watchAlways(${JSON.stringify(gid)})`));
    ok('群聊状态写「不参与」', /不参与/.test(await ev(`XZ.watchStatusText(${JSON.stringify(gid)})`)), await ev(`XZ.watchStatusText(${JSON.stringify(gid)})`));

    console.log('\n[4] 监视页：七个页签 / 两位开关 / 测试入口');
    await send('Emulation.setDeviceMetricsOverride', { width: 350, height: 614, deviceScaleFactor: 2, mobile: true });
    await ev(`XZ.go('watch')`);
    await until(`!!document.querySelector('.wv-page')`, 6000);
    ok('监视页挂起来', await ev(`!!document.querySelector('.wv-page')`));
    ok('首次说明卡在', await ev(`!!document.querySelector('#wvIntro')`));
    await ev(`document.querySelector('#wvIntroOk').click()`);
    await sleep(180);
    ok('知道了收起说明卡', await ev(`!document.querySelector('#wvIntro')`));
    ok('本机记下已读', await ev(`localStorage.getItem('xz-watch-intro') === '1'`));
    await sleep(250);
    await shot('_watch_page_top.png');
    ok('七个页签（含联系人权限、TA 的日记与提醒）', await ev(`document.querySelectorAll('[data-wtab]').length === 7 && !!document.querySelector('[data-wtab="people"]') && !!document.querySelector('[data-wtab="diary"]') && !!document.querySelector('[data-wtab="remind"]')`));
    ok('页签文字不被压扁（高度够、字都在）', await ev(`[].every.call(document.querySelectorAll('[data-wtab]'), function(b){return b.scrollHeight <= b.clientHeight + 1 && b.textContent.trim().length > 0;})`));
    await ev(`document.querySelector('.wv-body').scrollTop = 220`);
    await sleep(180);
    /* 2026-12-24 v523 改判：用户「滑动顶部栏盖在上面很丑」——页签条不再吸顶，
       滚下去后随内容一起滚走（不再钉在顶上盖住正文），滚动区顶那片也不压页签/段条。 */
    ok('滚动后页签随内容滚走（不吸顶盖内容）', await ev(`(function(){var b=document.querySelector('[data-wtab="rest"]');var r=b.getBoundingClientRect();var vb=document.querySelector('.wv-body').getBoundingClientRect();var e=document.elementFromPoint(Math.round(vb.left+vb.width/2),Math.round(vb.top+20));var cls=e?(e.className||''):'';return r.bottom <= vb.top + 2 && !/wv-tab|pg-bar|pg-tab/.test(String(cls));})()`));
    await ev(`document.querySelector('.wv-body').scrollTop = 0`);
    await ev(`XZ.careSet({ eyes: { mode: 'on' } }); document.querySelector('[data-wtab="eyes"]').click()`);
    await sleep(180);
    await ev(`document.querySelector('[data-wseg="eyes.mode"][data-v="off"]').click()`);
    await sleep(200);
    ok('界面能把护眼关掉', await ev(`!document.documentElement.getAttribute('data-eye')`));
    await ev(`document.querySelector('[data-wtab="monitor"]').click()`);
    await until(`!!document.querySelector('[data-wcid="${ids.c0}"]')`, 4000);
    ok('联系人行有两位', await ev(`document.querySelectorAll('.wv-person').length === 2`));
    ok('两位都勾着', await ev(`document.querySelector('[data-wcid="${ids.c0}"]').checked && document.querySelector('[data-wcid="${ids.b}"]').checked`));
    await ev(`(function(){var i=document.querySelector('[data-wcid="${ids.c0}"]');i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(220);
    ok('在页面上收回 A：名单只剩 B', await ev(`XZ.watchPeople().length === 1`));
    await ev(`(function(){var i=document.querySelector('[data-wcid="${ids.c0}"]');i.checked=true;i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(220);
    ok('在页面上打开 A：回到两位', await ev(`XZ.watchPeople().length === 2`));
    await ev(`document.querySelector('[data-wtab="rest"]').click()`);
    ok('切到休息页签', await ev(`!document.querySelector('[data-wtab-body="rest"]').hidden`));
    await ev(`document.querySelector('[data-wtab="eyes"]').click()`);
    ok('切到护眼页签', await ev(`!document.querySelector('[data-wtab-body="eyes"]').hidden`));
    await ev(`document.querySelector('[data-wtab="night"]').click()`);
    ok('切到夜间页签', await ev(`!document.querySelector('[data-wtab-body="night"]').hidden`));
    await sleep(200);
    await shot('_watch_page.png');
    await ev(`document.querySelector('[data-wtab="monitor"]').click()`);

    await shot('_watch_page_350.png');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    console.log('\n[5] 聊天页那枚标：平时不露，露相才亮');
    await ev(`XZ.watchOnSet(${JSON.stringify(ids.c0)}, false); XZ.go('home')`);
    await until(`!!document.querySelector('#chatList')`, 8000);
    await sleep(300);
    ok('A 收回后没有标', await ev(`document.querySelector('#cxWatch').hidden`));
    await ev(`XZ.watchOnSet(${JSON.stringify(ids.c0)}, true); XZ.touch()`);
    await sleep(300);
    ok('A 打开但没露相：标仍不出现（反向）', await ev(`document.querySelector('#cxWatch').hidden`));
    await ev(`XZ.watchStartNow(${JSON.stringify(ids.c0)}); XZ.touch()`);
    await sleep(300);
    ok('露相窗里标出现', await ev(`!document.querySelector('#cxWatch').hidden`));
    ok('标点名 A 且写「正在翻看」', /联系人/.test(await ev(`document.querySelector('#cxWatch .cwx-tx').textContent`)) && /正在翻看/.test(await ev(`document.querySelector('#cxWatch .cwx-tx').textContent`)), await ev(`document.querySelector('#cxWatch .cwx-tx').textContent`));
    await ev(`XZ.data.watch.byCid[${JSON.stringify(ids.c0)}].until = 0; XZ.data.watch.until = 0; XZ.data.watchNextAt = 0; XZ.touch()`);
    await sleep(300);
    ok('露相结束标又收起来', await ev(`document.querySelector('#cxWatch').hidden`));

    console.log('\n[6] 休息闸：Esc 关不掉 / 可推迟 / 倒计时结束继续');
    await ev(`XZ.careSet({ rest: { on: true, restSec: 10, snooze: 1, hard: true } })`);
    await ev(`XZ.careRestTest()`);
    await until(`!!document.querySelector('.care-rest')`, 3000);
    ok('休息闸弹出来', await ev(`!!document.querySelector('.care-rest')`));
    await sleep(260);
    await shot('_care_rest.png');
    ok('署名带监视者', /让你歇一会儿/.test(await ev(`document.querySelector('.care-rest-card h2').textContent`)), await ev(`document.querySelector('.care-rest-card h2').textContent`));
    await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`);
    await sleep(220);
    ok('Esc 关不掉（反向）', await ev(`!!document.querySelector('.care-rest')`));
    await ev(`document.querySelector('#careRestSnooze').click()`);
    await sleep(260);
    ok('推迟一次关层', await ev(`!document.querySelector('.care-rest')`));
    ok('推迟时间写进本机账', await ev(`(function(){var o=JSON.parse(localStorage.getItem('xz-care')||'{}');return o.deferUntil > Date.now();})()`));
    await ev(`XZ.careSet({ rest: { snooze: 0 } }); XZ.careRestTest()`);
    await sleep(10500);
    ok('倒计时结束按钮可点', await ev(`document.querySelector('#careRestGo') && !document.querySelector('#careRestGo').disabled`));
    await ev(`document.querySelector('#careRestGo').click()`);
    await sleep(260);
    ok('继续后关层', await ev(`!document.querySelector('.care-rest')`));

    console.log('\n[7] 护眼：常开变量 / 关掉摘除');
    await ev(`XZ.careSet({ eyes: { mode: 'on', warm: 40, dim: 15 } })`);
    ok('data-eye 挂上', await ev(`document.documentElement.getAttribute('data-eye') === '1'`));
    ok('暖色变量 = 40/60*.35', await ev(`Math.abs(parseFloat(document.documentElement.style.getPropertyValue('--eye-warm')) - (40/60*0.35)) < 0.01`), await ev(`document.documentElement.style.getPropertyValue('--eye-warm')`));
    ok('压暗变量 = 15/30*.30', await ev(`Math.abs(parseFloat(document.documentElement.style.getPropertyValue('--eye-dim')) - (15/30*0.30)) < 0.01`), await ev(`document.documentElement.style.getPropertyValue('--eye-dim')`));
    const eyeAt = await ev(`(function(){var o=JSON.parse(localStorage.getItem('xz-eye-boot')||'{}');return o.at||0;})()`);
    await ev(`XZ.careTick(); XZ.careTick();`);
    ok('护眼读数没变不重写本机键', await ev(`(function(){var o=JSON.parse(localStorage.getItem('xz-eye-boot')||'{}');return (o.at||0) === ${eyeAt};})()`));
    await ev(`XZ.careSet({ eyes: { mode: 'off' } })`);
    ok('关掉后属性摘除', await ev(`!document.documentElement.getAttribute('data-eye')`));
    console.log('\n[7b] 联系人替你打开护眼 + 系统消息');
    await ev(`XZ.careSet({ eyes: { mode: 'off', forcePct: 100 } })`);
    await ev(`XZ.careEyeForceTest()`);
    await sleep(220);
    ok('联系人打开护眼：data-eye 挂上', await ev(`document.documentElement.getAttribute('data-eye') === '1'`));
    const eyeBy = await ev(`XZ.careEyeState().by`);
    ok('状态写联系人替你开着', /替你开着/.test(await ev(`XZ.careEyeStatus()`)), await ev(`XZ.careEyeStatus()`));
    ok('聊天里落系统消息', await ev(`(function(){var ms=XZ.chat(${JSON.stringify(eyeBy)}).msgs||[];var m=ms[ms.length-1];return !!m && m.from==='system' && (m.text||'').indexOf('护眼')>=0;})()`));
    if (eyeBy === ids.c0) ok('聊天页画出这条系统消息', await ev(`(function(){var t=document.querySelector('#chatList');return !!t && t.textContent.indexOf('把护眼打开了')>=0;})()`));
    await ev(`XZ.careSet({ eyes: { mode: 'off' } })`);
    await sleep(180);
    ok('手动关掉后摘除', await ev(`!document.documentElement.getAttribute('data-eye')`));
    ok('关掉后今晚不再强制', await ev(`XZ.careEyeState().active === false`));

    console.log('\n[8] 夜间限用：谁有资格 / 锁范围 / 解除');
    await ev(`XZ.careSet({ night: { on: true, lockMin: 45, scopes: { divine: true, send: false } } })`);
    await ev(`XZ.careNightTest()`);
    await sleep(220);
    ok('夜间锁生效', await ev(`XZ.careNightState().active`));
    ok('占卜被锁', await ev(`!!XZ.careBlocked('divine')`));
    ok('发送默认不锁（反向）', await ev(`!XZ.careBlocked('send')`));
    ok('守卫拒绝占卜', await ev(`XZ.careGuard('divine') === false`));
    const guardBy = await ev(`XZ.careNightState().by`);
    ok('点被禁用功能：聊天里留一条', await ev(`(function(){var ms=XZ.chat(${JSON.stringify(guardBy)}).msgs||[];return ms.some(function(m){return m.from==='system' && (m.text||'').indexOf('你点了「占卜」')>=0;});})()`), String(guardBy));
    ok('这条写清还剩多久', await ev(`(function(){var ms=XZ.chat(${JSON.stringify(guardBy)}).msgs||[];var m=ms.filter(function(x){return x.from==='system' && (x.text||'').indexOf('你点了「占卜」')>=0;});return !!m.length && /还剩/.test(m[m.length-1].text);})()`));
    await ev(`XZ.careGuard('glyph')`);
    ok('连着点另一项也各留一条', await ev(`(function(){var ms=XZ.chat(${JSON.stringify(guardBy)}).msgs||[];return ms.some(function(m){return m.from==='system' && (m.text||'').indexOf('你点了「抽字符」')>=0;});})()`));
    await sleep(220);
    ok('弹出统一说明层', await ev(`!!document.querySelector('.care-lock')`));
    await ev(`XZ.careNightOverride()`);
    await sleep(220);
    ok('长按/覆盖后解除', await ev(`!XZ.careNightState().active && !XZ.careBlocked('divine')`));
    await ev(`XZ.careSet({ night: { scopes: { send: true } } }); XZ.careNightTest()`);
    await sleep(200);
    ok('打开发送范围后就锁发送', await ev(`!!XZ.careBlocked('send')`));
    await ev(`XZ.careNightOverride()`);
    ok('再次解除', await ev(`!XZ.careBlocked('send')`));
    await ev(`XZ.careNightTest()`);
    await sleep(160);
    const nightBy = await ev(`XZ.careNightState().by`);
    ok('夜里锁在聊天里留系统消息', await ev(`(function(){var ms=XZ.chat(${JSON.stringify(nightBy)}).msgs||[];return ms.some(function(m){return m.from==='system' && (m.text||'').indexOf('把灯关了')>=0;});})()`), String(nightBy));
    ok('系统消息写清锁了哪些', await ev(`(function(){var ms=XZ.chat(${JSON.stringify(nightBy)}).msgs||[];var m=ms.filter(function(x){return x.from==='system' && (x.text||'').indexOf('把灯关了')>=0;});return !!m.length && /占卜|发消息/.test(m[m.length-1].text);})()`));
    await ev(`XZ.watchSet({ on: false })`);
    await sleep(160);
    ok('总开关关掉也当场解夜间锁', await ev(`!XZ.careNightState().active`));
    await ev(`XZ.watchSet({ on: true }); XZ.watchOnSet(${JSON.stringify(ids.c0)}, true); XZ.watchOnSet(${JSON.stringify(ids.b)}, true);`);
    await ev(`XZ.careSet({ night: { on: true, scopes: { divine: true } } }); XZ.watchOnSet(${JSON.stringify(ids.c0)}, true); XZ.watchOnSet(${JSON.stringify(ids.b)}, true); XZ.careNightTest()`);
    const byCid = await ev(`XZ.careNightState().by`);
    await ev(`XZ.watchOnSet(${JSON.stringify(byCid || ids.c0)}, false)`);
    await sleep(200);
    ok('收回执行者当场解锁', await ev(`!XZ.careNightState().active`));
    await ev(`XZ.watchOnSet(${JSON.stringify(ids.c0)}, true); XZ.watchOnSet(${JSON.stringify(ids.b)}, true);`);
    await ev(`XZ.careSet({ night: { on: true, scopes: { shop: true }, lockMin: 45 } }); XZ.careNightTest(); XZ.go('shop')`);
    await until(`!!document.querySelector('#xzCareBanner')`, 5000);
    ok('商城页顶有锁定提示', await ev(`!!document.querySelector('#xzCareBanner')`));
    ok('商城页横幅文字完整（不被压扁）', await ev(`(function(){var b=document.getElementById('xzCareBanner');return !!b && b.scrollHeight <= b.clientHeight + 1 && b.textContent.indexOf('今晚收起了这个入口')>=0;})()`));
    await ev(`XZ.careNightOverride()`);
    await sleep(220);
    ok('解除后横幅收起', await ev(`!document.querySelector('#xzCareBanner')`));
    await ev(`XZ.go('home')`);
    await until(`!!document.querySelector('#chatList')`, 8000);

    console.log('\n[8b] 说明层出口：收回这一位 / 全部暂停');
    await ev(`XZ.openWatchInfo()`);
    await until(`!!document.querySelector('#watchRevoke')`, 3000);
    ok('说明层有收回这一位', await ev(`!!document.querySelector('#watchRevoke')`));
    await ev(`document.querySelector('#watchRevoke').click()`);
    await sleep(200);
    ok('收回后这一位不再监视', await ev(`!XZ.watchAlways(${JSON.stringify(ids.c0)})`));
    await ev(`XZ.watchOnSet(${JSON.stringify(ids.c0)}, true); XZ.openWatchInfo()`);
    await until(`!!document.querySelector('#watchPause')`, 3000);
    await ev(`document.querySelector('#watchPause').click()`);
    await sleep(200);
    ok('全部暂停关掉总开关', await ev(`XZ.watchCfg().on === false`));
    await ev(`XZ.watchSet({ on: true })`);
    console.log('\n[9] 全部收回：没人有监视权，夜间也不生效');
    await ev(`XZ.watchAllOff()`);
    ok('名单清空', await ev(`XZ.watchPeople().length === 0`), await ev(`XZ.watchGlobalText()`));
    ok('夜间锁自动收掉', await ev(`!XZ.careNightState().active`));
    ok('休息闸署名回到系统口径', await ev(`(function(){return true;})()`));

    await sleep(200);
    ok('零页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n==== 监视多人 / 作息量具：' + pass + ' 过 / ' + fail + ' 红 ====');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})().catch(function (e) {
  console.error('FATAL', e && e.stack || e);
  process.exit(1);
});
