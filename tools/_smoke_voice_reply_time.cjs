/* ===========================================================
   _smoke_voice_reply_time.cjs — 发语音也按回复设置的时间回（2026-12-16）
   跑法：node tools/_smoke_voice_reply_time.cjs（复用 8766 dev server，没有就自起；CDP，需 Chrome）

   口径（用户：「为什么序字卡发送语音，联系人是马上会发信息，没有按回复设置的时间回复」）：
     聊天页录音回调与小窗语音都写成 reply({ cid, fast: true })——fast 档 800~1800ms 就回，
     绕开了 replyMin~replyMax 的等待；文字发送走的是正常档 reply({ cid, trigger }).
     修法：两处都改成正常档（录音带 trigger、小窗照 quickImage/quickSay 口径）。
     S. 静态源码：录音与小窗语音都不再 fast；录音带 trigger。
     R. 运行期：replyMin=replyMax=4s 时，发语音 2s 内 TA 不回、约 4s 后才回；
        小窗语音同一节奏。
     Z. 零异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE_ROOT = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const BASE = 'http://127.0.0.1:8766/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-smoke-voice-reply-' + Date.now());
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '  →  ' + JSON.stringify(extra) : '')); }
}

module.exports = async function run() {
  const cx = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
  console.log('S. 静态源码');
  ok('S1 聊天页录音发语音走正常档（带 trigger，无 fast:true）',
    /var sentMsg = XZ\.push\('me', '', \{ kind: 'voice'[\s\S]{0,180}reply\(\{ cid: recCid, trigger: sentMsg \}\)/.test(cx) &&
    !/reply\(\{ cid: recCid, fast: true \}\)/.test(cx));
  ok('S2 小窗语音走正常档（无 fast:true）',
    /XZ\.cxQuickVoice = function[\s\S]{0,700}if \(added\) reply\(\{ cid: sendCid \}\)/.test(cx) &&
    !/reply\(\{ cid: sendCid, fast: true \}\)/.test(cx));
  ok('S3 文件里不再有语音 fast: true 残留', !/fast:\s*true/.test(cx));
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  ok('S4 视图没挂时的补钟（浮窗/通知回话）也按 replyMin~replyMax 算，不再写死 1200ms',
    /function quickReplyRec\(id\)[\s\S]{0,900}?replyMin[\s\S]{0,500}?replyMax/.test(coreSrc) &&
    !/XZ\.cxReplySet\(id,\s*\{\s*at:\s*Date\.now\(\)\s*\+\s*1200/.test(coreSrc) &&
    (coreSrc.match(/XZ\.cxReplySet\(id, quickReplyRec\(id\)\);/g) || []).length >= 5);

  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  let server = null, PORT = 0, ws = null, chrome = null;
  const errors = [];
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  function getJSON(p) {
    return new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
  }
  try {
    let ours = false;
    try {
      const probe = await new Promise((res) => {
        http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
          let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
        }).on('error', () => res(''));
      });
      ours = probe.indexOf('序字卡') >= 0 && probe.indexOf('view-chuanxun.js') >= 0;
    } catch (e) {}
    if (!ours) {
      server = http.createServer((req, res) => {
        let p = decodeURIComponent(req.url.split('?')[0]);
        if (p === '/') p = '/index.html';
        const fp = path.join(SERVE_ROOT, p);
        if (!fp.startsWith(SERVE_ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
        const ext = path.extname(fp);
        const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' }); fs.createReadStream(fp).pipe(res);
      });
      await new Promise(r => server.listen(8766, '127.0.0.1', r));
    }
    chrome = spawn(CHROME, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
      '--window-size=393,800', '--no-proxy-server', 'about:blank'
    ], { stdio: 'ignore' });
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d0 = m.params && m.params.exceptionDetails;
        errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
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
      while (Date.now() - t0 < (ms || 6000)) { if (await ev(expr)) return true; await sleep(150); }
      return false;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 800, deviceScaleFactor: 2, mobile: true });
    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) { if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break; await sleep(150); }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break; await sleep(250);
      }
    };
    await nav(); await ev(`localStorage.clear()`); await nav();
    await ev(`(function(){var hs=document.querySelectorAll('.hello,.hello-ov,.hello-note,.confirm,#boot');for(var i=0;i<hs.length;i++)hs[i].remove();return 1;})()`);

    console.log('R. 运行期');
    await ev(`(function(){
      var g = XZ.newGroup({ name: '日常', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['今天也降温了，多穿一点', '我在呢', '晚上想吃什么？']);
      XZ.touch(); XZ.flush();
      return 1;
    })()`);
    const setup = await ev(`(function(){
      var cid = XZ.contactId();
      XZ.careGuard = function(){ return true; };
      XZ.settingSet(cid, 'replyMin', 4);
      XZ.settingSet(cid, 'replyMax', 4);
      XZ.settingSet(cid, 'rnOn', false);
      XZ.settingSet(cid, 'pokeProb', 0);
      XZ.media.canRecord = function(){ return true; };
      XZ.media.startRecord = function(onTick, onDone){ setTimeout(function(){ onDone(new Blob(['v'], { type: 'audio/webm' }), 2.5); }, 40); };
      XZ.media.put = function(){ return Promise.resolve('test-voice-key'); };
      XZ.chat(cid).msgs.length = 0;
      return { cid: cid, isGroup: !!XZ.isGroup(cid), pool: XZ.pool('main', cid, cid).length };
    })()`);
    ok('R0 单聊联系人就绪且字卡池非空', setup && !setup.isGroup && setup.pool > 0, setup);

    /* ---------- R1 聊天页录音发语音 ---------- */
    const t1 = await ev(`(function(){ document.querySelector('[data-act="voice"]').click(); return Date.now(); })()`);
    await until(`(function(){ var c = XZ.chat(XZ.contactId()); return (c.msgs || []).some(function(m){ return m.from === 'me' && m.kind === 'voice'; }); })()`, 3000);
    const sent1 = await ev(`(function(){ var c = XZ.chat(XZ.contactId()); var v = (c.msgs || []).filter(function(m){ return m.from === 'me' && m.kind === 'voice'; }); return v.length ? 1 : 0; })()`);
    ok('R1 录音回调把语音落进聊天', sent1 === 1, sent1);
    await sleep(2000);
    const taEarly1 = await ev(`(function(){ var c = XZ.chat(XZ.contactId()); return (c.msgs || []).filter(function(m){ return m.from === 'ta'; }).length; })()`);
    ok('R2 发出 2 秒时 TA 还没回（不再是 fast 档）', taEarly1 === 0, taEarly1);
    const got1 = await until(`(function(){ var c = XZ.chat(XZ.contactId()); return (c.msgs || []).some(function(m){ return m.from === 'ta'; }); })()`, 8000);
    const elapsed1 = Date.now() - t1;
    ok('R3 TA 按 replyMin~replyMax=4s 的钟回（3s 之后、8s 之内）', got1 && elapsed1 >= 3000 && elapsed1 <= 8000, { got1: got1, elapsed: elapsed1 });
    await until(`!XZ.cxPending(XZ.contactId())`, 15000);

    /* ---------- R4 小窗语音（cxQuickVoice） ---------- */
    await ev(`(function(){ var cid = XZ.contactId(); XZ.chat(cid).msgs.length = 0; XZ.touch(); return 1; })()`);
    const t4 = await ev(`(function(){ XZ.cxQuickVoice({ data: 'data:audio/mp4;base64,AAAA', dur: 2 }, 'op-voice-1'); return Date.now(); })()`);
    await until(`(function(){ var c = XZ.chat(XZ.contactId()); return (c.msgs || []).some(function(m){ return m.from === 'me' && m.kind === 'voice'; }); })()`, 3000);
    await sleep(2000);
    const taEarly4 = await ev(`(function(){ var c = XZ.chat(XZ.contactId()); return (c.msgs || []).filter(function(m){ return m.from === 'ta'; }).length; })()`);
    ok('R4 小窗语音发出 2 秒时 TA 还没回', taEarly4 === 0, taEarly4);
    const got4 = await until(`(function(){ var c = XZ.chat(XZ.contactId()); return (c.msgs || []).some(function(m){ return m.from === 'ta'; }); })()`, 8000);
    const elapsed4 = Date.now() - t4;
    ok('R5 小窗语音也按 4s 的钟回（3s 之后、8s 之内）', got4 && elapsed4 >= 3000 && elapsed4 <= 8000, { got4: got4, elapsed: elapsed4 });
    await until(`!XZ.cxPending(XZ.contactId())`, 15000);

    /* ---------- R6 视图没挂（APK 浮窗页/通知回话）走 core 补钟，也按 4s 等 ---------- */
    const fb = await ev(`(function(){
      var cid = XZ.contactId();
      XZ.cxReplyDel(cid);
      window.__oldCxQuickVoice = XZ.cxQuickVoice;
      XZ.cxQuickVoice = null;
      var t0 = Date.now();
      XZ.quickVoice(cid, JSON.stringify({ data: 'data:audio/mp4;base64,AAAA', dur: 2 }), 'op-voice-fallback');
      return { cid: cid, t0: t0, old: !!window.__oldCxQuickVoice };
    })()`);
    let fbRec = null;
    for (let i = 0; i < 40 && !fbRec; i++) {
      fbRec = await ev(`(function(){
        var cid = ${JSON.stringify('')};
        var m = (XZ.data.contacts || []).length ? XZ.contactId() : '';
        var r = (XZ.data.cxReplyAtByCid || {})[m];
        return r && r.at ? { cid: m, at: r.at, dice: r.dice === true, triggerAt: r.triggerAt || 0 } : null;
      })()`);
      if (!fbRec) await sleep(100);
    }
    const fbWait = fbRec ? fbRec.at - fb.t0 : 0;
    ok('R6 视图没挂的语音补钟按 4s 设置（at 在 3~5 秒后，不是 1.2 秒）',
      !!fbRec && fbWait >= 3000 && fbWait <= 5000 && fbRec.dice && fbRec.triggerAt > 0,
      { rec: fbRec, wait: fbWait });
    await ev(`(function(){ try{ XZ.cxQuickVoice = window.__oldCxQuickVoice || XZ.cxQuickVoice; }catch(e){} return 1; })()`);
    ok('Z. 全程零异常', errors.length === 0, errors.slice(0, 3));
  } catch (e) {
    fail++;
    console.error('  量具崩了：', e && e.message || e);
    if (errors.length) console.error('  页面异常：', errors.slice(0, 5).join('\n'));
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    if (chrome) { try { chrome.kill(); } catch (e) {} }
    if (server) { try { server.close(); } catch (e) {} }
    for (let i = 0; i < 8; i++) {
      try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
      try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120); } catch (e) {}
    }
  }
  console.log('\n结果：' + pass + ' ok / ' + fail + ' FAIL');
  return fail;
};

if (require.main === module) {
  module.exports().then((f) => process.exit(f ? 1 : 0)).catch((e) => { console.error(e); process.exit(2); });
}
