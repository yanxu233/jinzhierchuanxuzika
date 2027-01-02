/* ===========================================================
   _smoke_notify_letter.cjs — 后台通知里的信，点开要能看到那一封
   跑法：node tools/_smoke_notify_letter.cjs（自起 8810 静态服务）

   用户报（2026-12-14，APK）：「后台通知发送的消息，我在聊天里查看没有显示内容」。
   病根：信件正文住在信箱，聊天里只有一枚指针行，而且默认 letterMode=page 时
   连指针行都没有；可 APK 的通知点击只带 cid（page 档连 cid 都是空），
   于是点通知＝进聊天／停在原来那页，信根本不露面。

   A. 源码定点：core 把这一封的 id 交给通知；notify/native 把它带到原生；
      XzNotifier 写进 ContentIntent（含摘要与「晚点回」快照）；
      MainActivity 读到 letter 就调 XZ.notify.openLetter，不再走 openChat。
   B. 运行期：真实 XZ.mailDeliver 落的通知载荷带 letter；默认 page 档聊天里
      确实没有这封信的正文（缺陷场景）；XZ.notify.openLetter 能到信箱并摊开
      那一封；already-on-letter 用 XZ.openLetterById 就地打开。
   C. 反向对照：空 id 不动路由；聊天通知的 openChat 行为不变。
   D. 前台横幅：点横幅仍直达那一封（原有链路不回退）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8810;
/* 静态断言读源码；XZ_SERVE=dist 只换运行期那一页（minify 过的产物也要真能点开信）。 */
const SERVE_DIST = process.env.XZ_SERVE === 'dist';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + (SERVE_DIST ? '/dist/index.html' : '/index.html');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-nletter-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const coreJs = read('js/core.js');
const notifyJs = read('js/notify.js');
const nativeJs = read('js/native.js');
const notifierJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzNotifier.java');
const mainJava = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');

/* 只取起点之后的一小段，别让同文件里别处的同名写法混进来。 */
function slice(src, from, to, label) {
  const i = src.indexOf(from);
  if (i < 0) throw new Error('源码找不到起点：' + label);
  const j = to ? src.indexOf(to, i + from.length) : -1;
  return src.slice(i, j < 0 ? i + 2600 : j);
}

(async () => {
  /* ---------------- A. 源码定点 ---------------- */
  console.log('A. 源码定点（信件的 id 一路带到原生点击）');
  let md = '';
  try { md = slice(coreJs, 'XZ.mailDeliver = function', 'return l;', 'mailDeliver'); } catch (e) {}
  ok('A1 core 通知载荷带这一封的 id（letter: l.id）', /letter:\s*l\.id/.test(md));

  const nb = (function () {
    try {
      const i = notifyJs.indexOf('var payload = {');
      if (i < 0) return '';
      const j = notifyJs.indexOf('};', i);
      return notifyJs.slice(i, j < 0 ? i + 2600 : j);
    } catch (e) { return ''; }
  })();
  ok('A2 notify.bg 把 letter 交给原生', /letter:\s*o\.letter\s*\|\|\s*''/.test(nb));

  const ol = (function () { try { return slice(notifyJs, 'openLetter: function', 'openChat', 'openLetter'); } catch (e) { return ''; } })();
  ok('A3 notify.openLetter 记待开的那封再路由信箱', /XZ\.pendingLetter\s*=\s*id/.test(ol) && /XZ\.go\('letter'\)/.test(ol));
  ok('A3b 已在信箱页时走 openLetterById 就地打开', /XZ\.openLetterById/.test(ol));

  ok('A4 native.js 载荷透传 letter', /payload\.letter\s*=\s*o\.letter/.test(nativeJs));
  ok('A4b native.js 老包 extra 也带 letter', /extra:\s*\{[^}]*letter:/.test(nativeJs));
  ok('A4c localNotificationActionPerformed 先认 letter 再认 cid',
    /ex\.letter && XZ\.notify && XZ\.notify\.openLetter/.test(nativeJs));

  ok('A5 XzNotifier 定义 EXTRA_LETTER', /EXTRA_LETTER\s*=\s*"xzk_notif_letter"/.test(notifierJava));
  ok('A5b show() 读 letter 并写进 ContentIntent',
    /String letter = o\.optString\("letter"/.test(notifierJava) &&
    /setContentIntent\(chatNotice && "float"\.equals\(openMode\)[\s\S]{0,160}\bopenChat\(ctx, cid, letter, nid\)\)/.test(notifierJava));
  ok('A5c 不再另发摘要卡（每条独立带时间），letter 走每条 ContentIntent',
    !/setGroupSummary\(true\)/.test(notifierJava) &&
    /setContentIntent\(chatNotice && "float"\.equals\(openMode\)[\s\S]{0,160}\bopenChat\(ctx, cid, letter, nid\)\)/.test(notifierJava));
  ok('A5d openChat 把 letter 写进 Intent extra', /if \(letter != null && !letter\.isEmpty\(\)\) i\.putExtra\(EXTRA_LETTER, letter\)/.test(notifierJava));
  ok('A5e 「晚点回」快照保住 letter', /p\.put\("letter"/.test(notifierJava));
  ok('A5f 旧口径（只带 cid 的 setContentIntent）已撤', !/setContentIntent\(openChat\(ctx, cid, nid\)\)/.test(notifierJava));

  ok('A6 MainActivity 读 EXTRA_LETTER', /intent\.getStringExtra\(XzNotifier\.EXTRA_LETTER\)/.test(mainJava));
  ok('A6b 有 letter 时不再派 openChat（先清 cid）',
    /intent\.removeExtra\(XzNotifier\.EXTRA_LETTER\);[\s\S]{0,200}intent\.removeExtra\(XzNotifier\.EXTRA_CID\);[\s\S]{0,120}dispatchNotifLetter/.test(mainJava));
  ok('A6c dispatchNotifLetter 调 XZ.notify.openLetter',
    /dispatchNotifLetter[\s\S]{0,700}XZ\.notify\.openLetter/.test(mainJava));

  /* ---------------- 起服务 + Chrome ---------------- */
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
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
      try {
        devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0;
      } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && /index\.html/.test(t.url))
      || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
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
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) throw new Error('eval: ' + r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const goto = async (h) => { await ev('location.hash=' + JSON.stringify(h)); await sleep(450); };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url: BASE });
    let ready = false;
    for (let i = 0; i < 90 && !ready; i++) {
      ready = await ev('!!(window.XZ&&XZ.data&&XZ.notify&&XZ.mailDeliver&&XZ.contacts)');
      if (!ready) await sleep(250);
    }
    ok('B0 站点就绪', ready === true);
    await ev("(function(){try{document.querySelectorAll('.hello,.hello-ov,.hello-note,.confirm').forEach(function(n){n.remove();});}catch(e){} if(XZ.data.night){XZ.data.night.on=false;XZ.data.night.mode='off';} XZ.notify.hide(); return 1;})()");

    const c0 = await ev('XZ.contactId()');

    /* ---------------- B. 真实落一封：通知载荷 + 聊天里确实没有正文 ---------------- */
    console.log('\nB. 信件通知的载荷与点开落点');
    const r1 = await ev(`(function(){
      var orig = XZ.notifyFor, cap = null;
      XZ.notifyFor = function(v,o){ cap = { v:v, o:o }; };
      var l = null;
      try { l = XZ.mailDeliver('第一行话\\n第二行话', 'proactive', { cid: ${JSON.stringify(c0)} }); }
      finally { XZ.notifyFor = orig; }
      var ms = XZ.chat(${JSON.stringify(c0)}).msgs || [];
      var hasBody = ms.some(function(m){ return String(m.text||'').indexOf('第一行话') >= 0; });
      return { id: l && l.id, v: cap && cap.v, src: cap && cap.o && cap.o.src,
        letter: cap && cap.o && cap.o.letter, body: cap && cap.o && cap.o.body,
        cid: cap && cap.o && cap.o.cid, hasBody: hasBody, mode: XZ.settingsOf(${JSON.stringify(c0)}).letterMode || 'page' };
    })()`);
    ok('B1 mailDeliver 落成一封信', !!(r1 && r1.id), JSON.stringify(r1));
    ok('B2 通知走信件来源', r1 && r1.v === 'letter' && r1.src === 'letter');
    ok('B3 通知载荷带这一封的 id', r1 && r1.letter === r1.id);
    ok('B4 通知正文是信的第一行', r1 && r1.body === '第一行话');
    ok('B5 默认 page 档：聊天里没有这封信的正文（缺陷场景）', r1 && r1.mode === 'page' && r1.hasBody === false);

    /* ---------------- openLetter：从别的页直接摊开这一封 ---------------- */
    await goto('#/cards');
    ok('B6 前置 人在字卡库页', (await ev('XZ.view')) !== 'letter');
    await ev('XZ.notify.openLetter(' + JSON.stringify(r1.id) + ')');
    let opened = false, hash = '';
    for (let i = 0; i < 30 && !opened; i++) {
      hash = await ev('location.hash');
      opened = await ev("(function(){var w=document.querySelector('.lt-read-wrap');return !!(w && w.textContent.indexOf('第一行话')>=0);})()");
      if (!opened) await sleep(200);
    }
    ok('B7 点信件的通知：进信箱并摊开这一封', opened === true, 'hash=' + hash);
    ok('B8 路由落在信箱页', /letter/.test(String(hash)));

    /* already-on-letter：XZ.openLetterById 就地打开（路由同页会早退） */
    await ev('XZ.closeSheet && XZ.closeSheet(); 1');
    await sleep(250);
    const r2 = await ev(`(function(){
      var l2 = XZ.mailDeliver('另一封信的开头', 'proactive', { cid: ${JSON.stringify(c0)} });
      var live = typeof XZ.openLetterById === 'function';
      XZ.notify.openLetter(l2.id);
      return { id: l2.id, live: live };
    })()`);
    let opened2 = false;
    for (let i = 0; i < 25 && !opened2; i++) {
      opened2 = await ev("(function(){var w=document.querySelector('.lt-read-wrap');return !!(w && w.textContent.indexOf('另一封信的开头')>=0);})()");
      if (!opened2) await sleep(200);
    }
    ok('B9 已在信箱页：就地打开第二封', r2 && r2.live === true && opened2 === true, JSON.stringify(r2));

    /* ---------------- C. 反向对照 ---------------- */
    console.log('\nC. 反向对照');
    await ev('XZ.closeSheet && XZ.closeSheet(); 1');
    await goto('#/chuanxun');
    await sleep(250);
    const before = await ev('location.hash');
    const r3 = await ev('XZ.notify.openLetter("")');
    await sleep(300);
    ok('C1 空 id 返回 false 且不让路由乱跳', r3 === false && (await ev('location.hash')) === before);

    await ev('XZ.notify.openChat(' + JSON.stringify(c0) + ')');
    await sleep(450);
    ok('C2 聊天通知的 openChat 照旧进聊天页（没被带歪）',
      (await ev('XZ.view')) === 'chuanxun' && (await ev('XZ.contactId()')) === c0);

    /* ---------------- D. 前台横幅仍直达那一封（原有链路） ---------------- */
    console.log('\nD. 前台横幅（原有链路不回退）');
    await goto('#/cards');
    await sleep(200);
    await ev("XZ.notify.hide(); 1");
    const r4 = await ev(`(function(){
      var l = XZ.mailDeliver('横幅里的那封信', 'proactive', { cid: ${JSON.stringify(c0)} });
      var fg = document.querySelector('.fg');
      return { id: l && l.id, fg: !!fg, txt: fg ? fg.textContent : '' };
    })()`);
    ok('D1 别页收到信弹一条横幅', !!(r4 && r4.fg) && String(r4.txt).indexOf('横幅里的那封信') >= 0, JSON.stringify(r4));
    await ev("(function(){var el=document.querySelector('.fg');if(el)el.click();return 1;})()");
    let opened3 = false;
    for (let i = 0; i < 30 && !opened3; i++) {
      opened3 = await ev("(function(){var w=document.querySelector('.lt-read-wrap');return !!(w && w.textContent.indexOf('横幅里的那封信')>=0);})()");
      if (!opened3) await sleep(200);
    }
    ok('D2 点横幅仍摊开那一封', opened3 === true);

    ok('E1 控制台无异常' + (errors.length ? '：' + errors[0] : ''), errors.length === 0);

    console.log('\n==== ' + pass + ' ok / ' + fail + ' FAIL ====');
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    try { ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.error('SCRIPT FAIL', e && e.message);
    console.log('==== ' + pass + ' ok / ' + fail + ' FAIL ====');
    try { ws && ws.close(); } catch (e2) {}
    try { chrome.kill(); } catch (e2) {}
    try { server.kill(); } catch (e2) {}
    process.exit(1);
  }
})();
