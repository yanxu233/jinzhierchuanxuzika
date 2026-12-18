/* ===========================================================
   _smoke_send_slot.cjs — 输入行最右那一格：有字时「只看得见发送键」，
   没字时「只看得见语音键」（2026-12-02）

   起因（用户 · 小米 15 · Edge 加桌面）：「输入时发送键与语音键重合，
   此时点击是发送输入的文字」＋「发送按键我不是已经删掉了吗，怎么还在显示」。
   实拍：发送键 absolute 盖在 .cx-mic.cx-sendtail 那一格上，只关了语音的
   pointer-events、没关可见性；发送键底色是半透明的 --chrome-chip，
   语音图标从下面透出来，两枚图标叠成一团，看着像一支画坏的麦克风。

   守这几件事：
     A. 源码：v272 段在、选择器对、用 visibility（不是 display，v158 的
        输入框两态等宽口径不能破）、隐藏发送键那条 !important 还在；
     B. 运行期（393px）：空着只见语音、有字只见发送、命中点各归各；
        有字时语音 computed visibility=hidden（不再透出来）；
     C. 隐藏发送键（data-send-hide=1）时语音照旧露出且可点，发送键真不画；
     D. 全程零异常。
   跑法：node tools/_smoke_send_slot.cjs（自起 8824 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8824;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-sendslot-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  /* 量具自己也要有护栏：卡住（端口/浏览器没起来）时别把 CI 吊死。 */
  const watchdog = setTimeout(() => { console.error('  FAIL  量具超时（150s）'); process.exit(2); }, 150000);
  watchdog.unref();

  /* ---------- A. 源码 ---------- */
  console.log('\n[A] 源码');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const at = cssSrc.indexOf('v272 · 输入行有字：语音图标整枚让位');
  ok('CSS 有 v272 段', at >= 0);
  const tail = at >= 0 ? cssSrc.slice(at, at + 2000) : '';
  ok('规则带 :not([data-send-hide="1"])（隐藏发送键时不藏语音）',
    /html:not\(\[data-send-hide="1"\]\)\s*\.cx\s*\.composer-row\.has-text\s*\.cx-mic\.cx-sendtail\{visibility:hidden\}/.test(tail));
  ok('语音用 visibility:hidden（盒子仍占位）', /\.cx-mic\.cx-sendtail\{visibility:hidden\}/.test(tail));
  ok('没有拿 display:none 藏语音（会破 v158 等宽口径）', !/\.cx-mic\.cx-sendtail\{[^}]*display\s*:\s*none/.test(tail));
  ok('v158 的 pointer-events 那条还在',
    /html:not\(\[data-send-hide="1"\]\) \.cx \.composer-row\.has-text \.cx-mic\.cx-sendtail\{pointer-events:none\}/.test(cssSrc));
  ok('隐藏发送键的 !important 还在',
    /html\[data-send-hide="1"\] \.cx \.composer-row \.send\{display:none!important\}/.test(cssSrc));

  /* ---------- 起服务与浏览器 ---------- */
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  const killAll = () => { try { ws && ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} };
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT_HTTP, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    await sleep(400);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errs = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      }
    };
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text);
      return r.result.result.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 860, deviceScaleFactor: 3, mobile: true });
    await send('Page.navigate', { url: BASE });
    let ready = false;
    for (let i = 0; i < 160; i++) {
      if (await ev(`typeof XZ === 'object' && !!(document.querySelector('#cxInput') && document.querySelector('#cxSend'))`)) { ready = true; break; }
      await sleep(200);
    }
    ok('聊天页输入行已挂载', ready);
    if (!ready) throw new Error('聊天页 32 秒内没挂起来');
    await ev(`(function(){
      try{ XZ.splash && XZ.splash.hide(); }catch(e){}
      document.querySelectorAll('.boot,.boot-glass,.hello-note,.hello').forEach(function(el){el.remove()});
      try{ XZ.gate && XZ.gate.close && XZ.gate.close(); }catch(e){}
      return 1; })()`);
    await sleep(500);

    const slot = () => ev(`(function(){
      var row=document.querySelector('.composer-row');
      var m=document.querySelector('.cx-mic'), s=document.querySelector('#cxSend');
      if(!row || !s) return null;
      var r=(m||s).getBoundingClientRect();
      var x=r.left+r.width/2, y=r.top+r.height/2;
      var top=document.elementFromPoint(x,y);
      var ms=m?getComputedStyle(m):null, ss=getComputedStyle(s);
      return {
        row:[row.getBoundingClientRect().left,row.getBoundingClientRect().width].map(Math.round),
        micVis: ms?ms.visibility:null, micPE: ms?ms.pointerEvents:null,
        sendVis: ss.visibility, sendDisp: ss.display, sendPE: ss.pointerEvents,
        hitSend: top? !!top.closest('#cxSend') : false,
        hitMic: top? !!top.closest('.cx-mic') : false,
        hasText: row.classList.contains('has-text'),
        attr: document.documentElement.getAttribute('data-send-hide')
      };
    })()`);
    const typeText = (v) => ev(`(function(){
      var t=document.querySelector('#cxInput');
      t.value=${JSON.stringify(v)}; t.dispatchEvent(new Event('input',{bubbles:true}));
      return t.value;
    })()`);

    /* ---------- B. 运行期：空着 / 有字 ---------- */
    console.log('\n[B] 运行期（393px）');
    await typeText('');
    await sleep(250);
    const empty = await slot();
    ok('空着：行上没有 has-text', empty && !empty.hasText);
    ok('空着：发送键不画（visibility:hidden）', empty && empty.sendVis === 'hidden', empty && empty.sendVis);
    ok('空着：语音露着', empty && empty.micVis === 'visible', empty && empty.micVis);
    ok('空着：这一格点到的是语音', empty && empty.hitMic && !empty.hitSend);

    const msgs0 = await ev(`XZ.chat().msgs.length`);
    await typeText('噢噢');
    await sleep(300);
    const typed = await slot();
    ok('有字：行上挂 has-text', typed && typed.hasText);
    ok('有字：发送键亮起', typed && typed.sendVis === 'visible' && typed.sendDisp === 'grid', typed && (typed.sendVis + '/' + typed.sendDisp));
    ok('有字：语音整枚让位（visibility:hidden，不再是半透底下透出来）', typed && typed.micVis === 'hidden', typed && typed.micVis);
    ok('有字：语音的盒子还在（32px 槽位不撤）', await ev(`(function(){
      var m=document.querySelector('.cx-mic'); if(!m) return false;
      var r=m.getBoundingClientRect(); return r.width>0 && r.height>0;
    })()`));
    ok('有字：这一格点到的是发送键', typed && typed.hitSend && !typed.hitMic);

    /* 点一下真发出去（老口径不变） */
    await ev(`(function(){
      var s=document.querySelector('#cxSend'), r=s.getBoundingClientRect();
      document.elementFromPoint(r.left+r.width/2, r.top+r.height/2)
        .dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
      return 1; })()`);
    await sleep(600);
    const msgs1 = await ev(`XZ.chat().msgs.length`);
    ok('有字：点发送键真发出去一条', msgs1 === msgs0 + 1, msgs0 + '→' + msgs1);
    ok('有字：发完输入框清空、发送键收回', await ev(`(function(){
      var t=document.querySelector('#cxInput'), s=document.querySelector('#cxSend');
      return t.value==='' && getComputedStyle(s).visibility==='hidden';
    })()`));

    /* ---------- C. 隐藏发送键 ---------- */
    console.log('\n[C] 隐藏发送键（data-send-hide=1）');
    await ev(`(function(){ var cid=XZ.contactId(); XZ.lookSet(cid,'all','ext',{sendHide:true}); XZ.applyLook(cid); return 1; })()`);
    await sleep(300);
    await typeText('噢噢');
    await sleep(300);
    const hidden = await slot();
    ok('属性落成 1', hidden && hidden.attr === '1', hidden && String(hidden.attr));
    ok('发送键整枚不画（display:none）', hidden && hidden.sendDisp === 'none', hidden && hidden.sendDisp);
    ok('语音照旧露着', hidden && hidden.micVis === 'visible', hidden && hidden.micVis);
    ok('这一格点到的是语音（不会误发）', hidden && hidden.hitMic && !hidden.hitSend);
    const msgs2 = await ev(`XZ.chat().msgs.length`);
    await ev(`(function(){
      var m=document.querySelector('.cx-mic'), r=m.getBoundingClientRect();
      document.elementFromPoint(r.left+r.width/2, r.top+r.height/2)
        .dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'touch'}));
      return 1; })()`);
    await sleep(400);
    ok('隐藏发送键时点这一格不会发消息', (await ev(`XZ.chat().msgs.length`)) === msgs2);
    ok('输入框里那句还在', (await ev(`document.querySelector('#cxInput').value`)) === '噢噢');

    /* ---------- D. 零异常 ---------- */
    console.log('\n[D] 零异常');
    ok('页面零未捕获异常', errs.length === 0, errs.length ? errs.join(' | ').slice(0, 200) : '');
  } catch (e) {
    fail++;
    console.error('  FAIL  量具自身出错：' + (e && e.message));
  } finally {
    killAll();
  }
  console.log('\n总计：' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
