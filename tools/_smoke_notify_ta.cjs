/* ===========================================================
   _smoke_notify_ta.cjs — TA 主动说的那几句也要提示（2026-12-01）
   跑法：node tools/_smoke_notify_ta.cjs（自起 8862）

   用户口径（2026-11-30 那轮列出来的欠账）：「有些 TA 消息本来就不发横幅（只落聊天）」。
   一直静默的四类——
     · 日程自动更新（core 的 dlRefresh，钟自己到点）
     · 礼物回礼那句（core 的 giftAutoTry，1.5~4 秒后才落）
     · 通话里增频说的那些话（view-chuanxun 的 taSayLine）
     · 接通问候（view-chuanxun 的 greet）
   现在统一走 XZ.notifyTa：判据全在 notify.send 里（正看着这一位就吞掉、后台走系统通知、
   开关/静音/按人设置照旧）。用户当场看着结果的那两处（拆盒、占卜牌面）**故意不接**。

   A. 静态：四处在、两处不在（反向对照）、口子只认 ta 与非空正文。
   B. 行为：正文/标题/uid 拼装、非 ta 与空正文不推、med 标签优先、send 抛错不外泄、
      正看着这一位时不出横幅（watching 吞掉）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8862;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-notify-ta-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  ' + extra : '')); }
}
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\nA. 静态：四处在、两处不在');
  const coreJs = read('js/core.js');
  const cxJs = read('js/view-chuanxun.js');
  const xinxunJs = read('js/view-xinxun.js');

  ok('A1 口子在自己手里：XZ.notifyTa 只有一个定义，且判 ta/非空',
    (coreJs.match(/XZ\.notifyTa = function/g) || []).length === 1 &&
    /if \(m\.from && m\.from !== 'ta'\) return;/.test(coreJs) &&
    /if \(!body\) return;/.test(coreJs));

  ok('A2 日程自动更新：合并成一条 dl 卡后提示',
    /var sayTxt = cur\.whole[\s\S]{0,160}'更新了一条日程——/.test(coreJs) &&
    /var dExtra = \{ kind: 'dl' \};/.test(coreJs) &&
    /var dlm = XZ\.push\('ta', XZ\.ta\(sayTxt, c\), dExtra, c\);/.test(coreJs) &&
    /XZ\.notifyTa\(c, dlm\);/.test(coreJs));

  ok('A3 礼物回礼：1.5~4 秒后落的那句也提示',
    /var gm = XZ\.push\('ta', XZ\.ta\('回你一件——/.test(coreJs) &&
    /XZ\.notifyTa\(cid, gm\);/.test(coreJs));

  ok('A4 通话增频那一句：落聊天之后提示',
    /var said = XZ\.push\('ta', text, null, cid\);/.test(cxJs) &&
    /XZ\.notifyTa\(cid, said\);/.test(cxJs));

  ok('A5 接通问候：语音条目用「[语音]」兜底',
    /if \(gm\) XZ\.notifyTa\(cid, gm\.text \? gm : \{ from: 'ta', text: shown \}\);/.test(cxJs));

  /* 反向对照：用户当场看着结果的两处不许接——拆盒出杂物、占卜翻牌面。
     页面上已经画出来了，再弹一条横幅只是噪音。
     ⚠ 2026-12-01 拆盒／柜子这一族已撤场（`js/box.js`、`view-box.js` 移进 `_retired/`）：
     文件不在就跳过那一半，占卜页仍在，照旧要判。 */
  const boxFiles = ['js/box.js', 'js/view-box.js'].filter((f) => fs.existsSync(path.join(ROOT, f)));
  ok('A6 反向对照：拆盒/占卜不接（当场就看着结果）',
    boxFiles.every((f) => !/notifyTa/.test(read(f))) && !/notifyTa/.test(xinxunJs),
    boxFiles.join(',') || 'box 已撤场，只判占卜');

  /* ---------------- 起服务 + 浏览器 ---------------- */
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=393,800', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const targets = await new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: '/json' }, r => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    const page = (targets || []).filter(t => t.type === 'page')[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = (m.params && m.params.exceptionDetails) || {};
        errors.push(String((d.exception && (d.exception.description || d.exception.value)) || d.text || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.error) return { __err: String(r.error.message || JSON.stringify(r.error)) };
      if (r.result && r.result.exceptionDetails) return { __err: String(r.result.exceptionDetails.text) };
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url: BASE });
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) {
      ready = await ev("!!(window.XZ && XZ.data && XZ.notifyTa && XZ.notify && document.querySelector('#chatList'))");
      if (!ready) await sleep(250);
    }
    ok('B0 页面挂起来了（notifyTa 在）', ready === true);

    console.log('\nB. 行为（截下 notify.send）');
    const setup = await ev(`(function(){
      window.__sent = [];
      XZ.__realSend = XZ.notify.send;
      XZ.notify.send = function (o) { window.__sent.push(o); return 'fg'; };
      var cid = XZ.contactId();
      XZ.data.activeChat = cid;
      return { cid: cid, name: XZ.contactName(cid) };
    })()`);
    ok('B1 截口就位（拿到当前这一位）', setup && setup.cid ? true : false, JSON.stringify(setup));

    const one = await ev(`(function(){
      window.__sent.length = 0;
      XZ.notifyTa('${setup.cid}', { from: 'ta', text: '门口有人找你' });
      var o = window.__sent[0] || null;
      return o ? { title: o.title, body: o.body, src: o.src, uid: o.uid, cid: o.cid, hasAction: typeof o.action === 'function' } : null;
    })()`);
    ok('B2 一条 TA 的话：标题=联系人名、来源=chat、uid=chat:cid、带点击动作',
      one && one.title === setup.name && one.body === '门口有人找你' && one.src === 'chat' &&
      one.uid === 'chat:' + setup.cid && one.cid === setup.cid && one.hasAction === true,
      JSON.stringify(one));

    const mine = await ev(`(function(){
      window.__sent.length = 0;
      XZ.notifyTa('${setup.cid}', { from: 'me', text: '我说的' });
      return window.__sent.length;
    })()`);
    ok('B3 我自己说的不推（反向）', mine === 0, JSON.stringify(mine));

    const empty = await ev(`(function(){
      window.__sent.length = 0;
      XZ.notifyTa('${setup.cid}', { from: 'ta', text: '' });
      return window.__sent.length;
    })()`);
    ok('B4 空正文不推（语音条目由调用方给兜底词）', empty === 0, JSON.stringify(empty));

    const med = await ev(`(function(){
      window.__sent.length = 0;
      XZ.notifyTa('${setup.cid}', { from: 'ta', text: '[图片]' }, { label: '表情' });
      var o = window.__sent[0] || null;
      return o ? { body: o.body, med: !!o.med } : null;
    })()`);
    ok('B5 带 med 时正文用标签（表情/图片不说「[图片]」）',
      med && med.body === '表情' && med.med === true, JSON.stringify(med));

    const boom = await ev(`(function(){
      XZ.notify.send = function () { throw new Error('通道炸了'); };
      var threw = false;
      try { XZ.notifyTa('${setup.cid}', { from: 'ta', text: '这条不应把调用方带崩' }); }
      catch (e) { threw = true; }
      XZ.notify.send = function (o) { window.__sent.push(o); return 'fg'; };
      return threw;
    })()`);
    ok('B6 通道抛错不外泄（回话链/说话钟不能被一条提示带走）', boom === false, JSON.stringify(boom));

    const inView = await ev(`(function(){
      window.__sent.length = 0;
      /* 真的走一遍 notify.send（不是截口）：在聊天页看着这一位 → watching 吞掉 */
      XZ.notify.send = XZ.__realSend;
      var before = document.querySelectorAll('.fg').length;
      XZ.notifyTa('${setup.cid}', { from: 'ta', text: '你正看着这位' });
      var after = document.querySelectorAll('.fg').length;
      XZ.notify.send = function (o) { window.__sent.push(o); return 'fg'; };
      return { before: before, after: after };
    })()`);
    ok('B7 正看着这一位：不出横幅（watching 吞掉，页面上不叠两层）',
      inView && inView.after === inView.before, JSON.stringify(inView));

    ok('C1 无脚本异常', errors.length === 0, errors.slice(0, 2).join(' | '));
  } catch (e) {
    fail++;
    console.log('  量具异常：' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }

  console.log('\n=== ' + pass + ' PASS / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})();
