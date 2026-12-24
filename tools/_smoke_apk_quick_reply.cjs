/* ===========================================================
   _smoke_apk_quick_reply.cjs — 通知栏小框回话（2026-11-28）
   跑法：NODE_PATH=<仓库根> node tools/_smoke_apk_quick_reply.cjs（自起 8806）

   A. 原生那半：RemoteInput 三 Action、requestCode 按 nid 派生、receiver
      exported=false、XzBridge 挂/摘、QuickReplyActivity 透明小卡。
   B. 网页发送链（聊天页挂着）：XZ.notify.quickSay 落一条 me、TA 按设置回话；
      quickPoke 落 kind:'poke'。
   C. 降级（聊天页不在）：先落库 + 记 cxReplyAt，回聊天页由 XZ.cxReplay 补。
   D. 设置页两行（chatfloat/keepon）在、点得开；浏览器反向对照（无桥时
      面板明说「只在 APK 里生效」）。
   E. 全程无控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8806;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-apk-qr-' + Date.now());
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
const notifierJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzNotifier.java');
const receiverJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzQuickActionReceiver.java');
const bridgeJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzBridge.java');
const qrJava = read('android-app/android/app/src/main/java/com/xuzika/app/QuickReplyActivity.java');
const mainJava = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');
const manifestXml = read('android-app/android/app/src/main/AndroidManifest.xml');
const coreJs = read('js/core.js');
const notifyJs = read('js/notify.js');
const cxJs = read('js/view-chuanxun.js');

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\nA. 原生：通知上的小框三件 + 接收器 + 桥');
  ok('A1 RemoteInput 进 Action', /RemoteInput\.Builder\(KEY_REPLY\)[\s\S]{0,300}addRemoteInput\(ri\)/.test(notifierJava));
  ok('A2 三个动作标题齐', /"回一句"/.test(notifierJava) && /"拍一拍"/.test(notifierJava) && /"晚点回"/.test(notifierJava));
  ok('A3 每条通知都有「全部已读」', /simpleActionSummary\(Context ctx/.test(notifierJava) && /"全部已读"/.test(notifierJava) &&
    /simpleActionSummary\(ctx, cid\)/.test(notifierJava) && !/setGroupSummary\(true\)/.test(notifierJava));
  /* 2026-12-03 口径反转：文字消息**不再**走 MessagingStyle / Person（部分 ROM 认那套样式
     为「对话」，会在聊天页上浮一枚头像＋名字牌压住正文，见 AGENTS 那条）。
     现在走 BigTextStyle；头像仍走 setLargeIcon。反向对照一并守着——加回来必须红。 */
  ok('A3b 文字消息走大文本样式、不用对话样式', /NotificationCompat\.BigTextStyle/.test(notifierJava) &&
    !/NotificationCompat\.MessagingStyle/.test(notifierJava) &&
    !/Person\.Builder\(\)/.test(notifierJava) &&
    /setLargeIcon/.test(notifierJava));
  ok('A3c 图片消息仍走大图样式', /BigPictureStyle/.test(notifierJava));
  ok('A3d 回执成功后才回收整组', /XzNotifier\.cancelGroup\(ctx, p\.cid\)/.test(bridgeJava) && /只有网页 quickAck/.test(receiverJava));
  ok('A3e 清整组保留「晚点回」快照', /只清成员表[\s\S]{0,80}p_ 快照/.test(notifierJava) &&
    !/remove\("g_" \+ cid\)\.remove\("p_" \+ cid\)/.test(notifierJava));
  ok('A4 动作 requestCode 按 nid 派生', /nid \* 10 \+ slot/.test(notifierJava) && /nid \* 10 \+ 1/.test(notifierJava));
  ok('A5 摘要 requestCode 与消息分开算', /summaryCode\(String cid, int slot\)/.test(notifierJava) && /400000 \+/.test(notifierJava));
  ok('A6 receiver 注册且不外放', /<receiver\s+android:name="\.XzQuickActionReceiver"\s+android:exported="false"/.test(manifestXml));
  ok('A7 receiver 四路 + 闹钟', /OP_REPLY/.test(receiverJava) && /OP_POKE/.test(receiverJava) &&
    /OP_SNOOZE/.test(receiverJava) && /OP_CLEAR/.test(receiverJava) && /OP_ALARM/.test(receiverJava));
  ok('A8 receiver 取 RemoteInput 文本', /RemoteInput\.getResultsFromIntent/.test(receiverJava));
  ok('A9 空回不发送不清通知', /还没写要回的话/.test(receiverJava));
  ok('A10 XzBridge 在 MainActivity 挂/摘', /XzBridge\.attach\(webView\)/.test(mainJava) && /XzBridge\.detach\(\)/.test(mainJava));
  ok('A11 文本待办与附件文件队列', /xzk_ops/.test(bridgeJava) && /static void flush\(Context ctx\)/.test(bridgeJava) &&
    /quick-outbox/.test(bridgeJava) && /enqueueAttachment/.test(bridgeJava) && /flushAttachments/.test(bridgeJava));
  ok('A11c 队列单飞且按稳定 id 删除', /AtomicBoolean FLUSHING/.test(bridgeJava) &&
    /PENDING\.containsKey\(id\)/.test(bridgeJava) && /removeFromQueue\(ctx, id\)/.test(bridgeJava));
  ok('A11d WebView 回调不回来也会放行下一条', /stepped\.compareAndSet\(false, true\)/.test(bridgeJava) &&
    /WebView 回调偶尔不回来/.test(bridgeJava));
  ok('A11b 网页 ACK 桥与幂等消息 id', /quickAck\(final String id/.test(mainJava) && /XZ\.quickPush = quickPush/.test(coreJs));
  ok('A12 「晚点回」走 AlarmManager', /setExactAndAllowWhileIdle|setAndAllowWhileIdle/.test(notifierJava));
  ok('A13 小卡 Activity 注册（透明/不占任务）', /<activity\s+android:name="\.QuickReplyActivity"/.test(manifestXml) &&
    /android:excludeFromRecents="true"/.test(manifestXml) && /QuickCardTheme/.test(manifestXml));
  ok('A14 小卡发送走 XzBridge 唯一口', /XzBridge\.sendOp\(this, cid, XzBridge\.OP_REPLY/.test(qrJava));
  ok('A15 MainActivity 也接 Activity 版回话', /EXTRA_REPLY_TEXT/.test(mainJava) && /dispatchQuickSay/.test(mainJava));

  console.log('\nA2. 网页：唯一入口与导出');
  ok('A16 core 有 quickSay/quickPoke', /XZ\.quickSay = function/.test(coreJs) && /XZ\.quickPoke = function/.test(coreJs));
  ok('A17 降级借 cxReplyAt 补钟（零新字段，按 replyMin~replyMax 算等待）',
    /function quickReplyRec\(id\)[\s\S]{0,900}?replyMin[\s\S]{0,500}?replyMax/.test(coreJs) &&
    /XZ\.cxReplySet\(id, quickReplyRec\(id\)\);/.test(coreJs));
  ok('A18 notify 两口转调 core', /quickSay: function \(cid, text, opId\)/.test(notifyJs) && /quickPoke: function \(cid, opId\)/.test(notifyJs));
  ok('A19 聊天视图导出三口', /XZ\.cxQuickSay = function/.test(cxJs) && /XZ\.cxQuickPoke = function/.test(cxJs) && /XZ\.cxFocusInput = function/.test(cxJs));
  ok('A20 卸载时摘干净', /XZ\.cxQuickSay = null/.test(cxJs) && /XZ\.cxQuickPoke = null/.test(cxJs) && /XZ\.cxFocusInput = null/.test(cxJs));
  ok('A21 挂载时接回在途钟', /if \(XZ\.cxReplay\) \{ try \{ XZ\.cxReplay\(\); \} catch \(e\) \{\}/.test(cxJs));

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
    const evalJs = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) return { __err: String(r.result.exceptionDetails.text) };
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const goto = async (h) => { await evalJs("location.hash=" + JSON.stringify(h)); await sleep(450); };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url: BASE });
    let ready = false;
    for (let i = 0; i < 80 && !ready; i++) {
      ready = await evalJs("!!(window.XZ&&XZ.data&&XZ.notify&&XZ.notify.quickSay&&XZ.cxQuickSay)");
      if (!ready) await sleep(250);
    }
    ok('B0 站点就绪且聊天页挂着', ready === true);

    /* TA 回得快一点、且这一轮必回（量具不等默认 1~40 秒，也不赌那 25% 沉默骰）；
       空池时 TA 抽不到话会拿「拍一拍」顶（perm poke 默认 10%）——塞几张卡并关掉
       拍一拍，回话才确定落成一条 ta 文字。 */
    await evalJs("(function(){var g=XZ.newGroup({name:'量具',scope:'public'});" +
      "XZ.addCards(g.id,['你好呀','在的','嗯嗯','在忙什么']);" +
      "XZ.permSet('poke',false);var s=XZ.behaviorOf(XZ.contactId());s.replyMin=1;s.replyMax=1;" +
      "s.rnOn=false;s.strayOn=false;XZ.touch();" +
      "return XZ.pool('main',XZ.contactId(),XZ.contactId()).length;})()");

    console.log('\nB. 网页发送链（聊天页挂着）');
    await evalJs("window.__acks=[];window.XZAndroid={quickAck:function(id,ok){window.__acks.push({id:id,ok:ok})}}");
    const r1 = await evalJs(`(function(){
      var c=XZ.contactId(), ms=XZ.chat(c).msgs, before=ms.length, t0=Date.now();
      XZ.notify.quickSay(c,'快捷一句','op-b1');
      var m=ms[ms.length-1];
      return { cid: c, grew: ms.length===before+1, from: m.from, text: m.text };
    })()`);
    ok('B1 quickSay 落一条我的消息', r1 && r1.grew && r1.from === 'me' && r1.text === '快捷一句', JSON.stringify(r1));
    const ack1 = await evalJs("window.__acks.length>0&&window.__acks[window.__acks.length-1].ok===true");
    ok('B1b 落库 flush 成功后 ACK true', ack1 === true);
    let taBack = false;
    for (let i = 0; i < 40 && !taBack; i++) {
      taBack = await evalJs("(function(){var ms=XZ.chat(XZ.contactId()).msgs;var m=ms[ms.length-1];return m.from==='ta'&&m.t>0;})()");
      if (!taBack) await sleep(200);
    }
    ok('B2 TA 按设置回了一轮', taBack === true);

    const r2 = await evalJs(`(function(){
      var c=XZ.contactId(), ms=XZ.chat(c).msgs, before=ms.length;
      XZ.notify.quickPoke(c);
      var m=ms[ms.length-1];
      return { grew: ms.length===before+1, from: m.from, kind: m.kind||'' };
    })()`);
    ok('B3 quickPoke 落 kind:poke', r2 && r2.grew && r2.from === 'me' && r2.kind === 'poke', JSON.stringify(r2));

    console.log('\nC. 降级（聊天页不在 → 先落库，回来补）');
    await goto('#/cards');
    const c1 = await evalJs("XZ.cxQuickSay===null");
    ok('C1 离开聊天页导出口摘掉', c1 === true);
    const r3 = await evalJs(`(function(){
      XZ.cxQuickSay=null;XZ.cxQuickPoke=null;XZ.cxQuickImage=null;XZ.cxQuickVoice=null;
      var ms=XZ.chat('c0').msgs, before=ms.length;
      var ok1=XZ.notify.quickSay('c0','降级一句','op-c2');
      var m=ms[ms.length-1];
      return { ret: ok1, grew: ms.length===before+1, text: m.text,
        pend: !!(XZ.data.cxReplyAt && XZ.data.cxReplyAt.cid==='c0') };
    })()`);
    ok('C2 落库且记了待回钟', r3 && r3.ret === true && r3.grew && r3.text === '降级一句' && r3.pend, JSON.stringify(r3));
    const ack3 = await evalJs("window.__acks.length>0&&window.__acks[window.__acks.length-1].ok===true");
    ok('C2b 降级路径也 ACK true', ack3 === true);
    await goto('#/home');
    const c2 = await evalJs("typeof XZ.cxQuickSay==='function'");
    ok('C3 回到聊天页导出口回来', c2 === true);
    let back2 = false, pendGone = false, tail = null;
    for (let i = 0; i < 75 && !back2; i++) {
      const st = await evalJs("(function(){var ms=XZ.chat('c0').msgs;var m=ms[ms.length-1];" +
        "return {ta:m.from==='ta',pend:!!XZ.data.cxReplyAt,tail:ms.slice(-3).map(function(x){return x.from+':'+(x.text||x.kind||'');})};})()");
      if (st && st.ta) { back2 = true; pendGone = st.pend === false; }
      tail = st && st.tail;
      if (!back2) await sleep(200);
    }
    /* 只钉「回话补出来了」：到点那轮可能顺带又排了下一轮（新钟是合法状态），
       把 cxReplyAt 恒为 null 当硬断言会偶发红——那是量具过严，不是丢话。 */
    ok('C4 回聊天页补出了回话', back2 === true,
      JSON.stringify({ tail: tail, clockCleared: pendGone }));

    const dup = await evalJs(`(function(){
      var ms=XZ.chat('c0').msgs,b=ms.length;XZ.quickSay('c0','幂等测试','op-fixed');XZ.quickSay('c0','幂等测试','op-fixed');
      return ms.length===b+1;
    })()`);
    ok('C5 同一 opId 重试不重复落消息', dup === true);
    const bad = await evalJs(`(function(){
      window.__acks=[];var old=XZ.flush;XZ.flush=function(){return false};XZ.quickSay('c0','落盘失败','op-fail');XZ.flush=old;
      return window.__acks.length>0&&window.__acks[window.__acks.length-1].ok===false;
    })()`);
    ok('C6 flush 失败 ACK false', bad === true);

    console.log('\nD. 设置页两行 + 浏览器反向对照');
    await goto('#/settings');
    const rows = await evalJs(`(function(){
      var a=document.querySelector('.dv-row[data-k="chatfloat"]'), b=document.querySelector('.dv-row[data-k="keepon"]');
      return { hasFloat: !!a, hasKeep: !!b, n: document.querySelectorAll('.dv-row').length };
    })()`);
    ok('D1 两行都在目录里', rows && rows.hasFloat && rows.hasKeep, JSON.stringify(rows));
    await evalJs("document.querySelector('.dv-row[data-k=\"chatfloat\"]').click()");
    await sleep(350);
    const pan1 = await evalJs(`(function(){
      var t=document.body.textContent;
      return { title: t.indexOf('聊天小窗')>=0, offNote: t.indexOf('网页版站内浮窗')>=0 };
    })()`);
    ok('D2 面板开得出', pan1 && pan1.title, JSON.stringify(pan1));
    ok('D3 无桥时明说「网页版站内浮窗」', pan1 && pan1.offNote);
    const close1 = await evalJs("typeof XZ.closeSheet==='function'? (XZ.closeSheet(),true) : true");
    await evalJs("document.querySelector('.dv-row[data-k=\"keepon\"]').click()");
    await sleep(350);
    const pan2 = await evalJs("document.body.textContent.indexOf('聊天时屏幕常亮')>=0");
    ok('D4 常亮面板开得出', pan2 === true);
    if (close1) {}

    console.log('\nE. 收尾');
    ok('E1 全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++; console.log('  FAIL runner: ' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  console.log('\n' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
