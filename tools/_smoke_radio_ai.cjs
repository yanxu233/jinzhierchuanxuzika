/* ===========================================================
   _smoke_radio_ai.cjs — 电台「AI 生成一期节目」（2026-12-19）
   跑法：node tools/_smoke_radio_ai.cjs（自起 8763；XZ_SERVE=dist 指向 dist）
   量这些：
   1. 静态：AI_KEY / aiAuto 默认关 / #rdAiGen #rdAiRedo #rdAiAuto / 三种分隔解析 /
      buildPlaylist 感知缓存 / cleanup abort / 英译 / CSS v476。
      反向对照：把 buildPlaylist 的 AI 分支与 aiAuto 默认关构造掉，判据必须失败。
   2. 运行期（stub XZ.MiniMax.chat，不碰真实网络）：
      未接通→按钮禁用；接通→点生成节目单换成 AI 句+缓存落地；换一期→重调；
      当天缓存→回电台不重调、点生成直接载入；三种分隔符都能切句；
      坏回复（<3 句）→不切换+报错（反向对照）；群聊→按钮禁用；
      取消→状态复位不缓存；开关→存档；全程零异常。
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const ROOT_DIR = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT = 8763;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ra-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

/* 静态判据：AI 生成这条链是否接全 */
function aiChainOK(src) {
  return src.indexOf("var AI_KEY = 'xuzika-radio-ai-v1'") >= 0 &&
    /aiAuto:\s*o\.aiAuto === true/.test(src) &&
    src.indexOf('id="rdAiGen"') >= 0 &&
    src.indexOf('id="rdAiRedo"') >= 0 &&
    src.indexOf('id="rdAiAuto"') >= 0 &&
    src.indexOf('function parseShowLines') >= 0 &&
    /split\(\/\[｜\|\]\+\/\)/.test(src) &&          // 竖线
    /split\(\/\[\\n；;\]\+\/\)/.test(src) &&        // 换行/分号
    src.indexOf('/[。！？!?]/.test(s.charAt(q))') >= 0 &&  // 句末标点兜底
    src.indexOf('var ai = getAIShow(chKey, cid);') >= 0 &&
    src.indexOf('if (ai) {') >= 0 &&
    src.indexOf('generateShow(false, false)') >= 0 &&
    src.indexOf('generateShow(true, false)') >= 0 &&
    src.indexOf('state.aiSeq++;') >= 0 &&
    src.indexOf('state.aiAbort.abort()') >= 0 &&
    src.indexOf('navigator && navigator.webdriver') >= 0;
}

(function staticChecks() {
  console.log('[0] 静态：AI 链 / 缓存 / 开关 / 英译 / CSS（含反向对照）');
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const radio = read('js/view-radio.js');
  const css = read('css/muse-views.css');
  const lang = read('js/lang-en.js');

  ok('AI 链接全：AI_KEY / 默认关 / 三控件 / 三分隔解析 / 缓存分支 / 换一期 / 取消 / webdriver 闸', aiChainOK(radio));

  // 反向对照：把「AI 分支」与「默认关」抹掉后，判据必须由真变假
  const reversed = radio
    .replace('var ai = getAIShow(chKey, cid);', 'var ai = null; /* reversed */')
    .replace(/aiAuto:\s*o\.aiAuto === true/, 'aiAuto: o.aiAuto === true || true /* reversed */');
  ok('反向对照：拆掉 AI 缓存分支 + 默认开后，判据抓住', !aiChainOK(reversed));

  ok('AI 节目单提示词要求用全角竖线分隔（否则 chatTextOf 压换行会失效）',
    /句与句之间用一个全角竖线「｜」隔开/.test(radio) &&
    /句与句用全角竖线「｜」隔开连成一行/.test(radio));
  ok('未接通/群聊/失败都有状态提示，不静默假成功',
    radio.indexOf("aiStatus('群聊里没有单独的主播") >= 0 &&
    radio.indexOf('aiStatus(why, true)') >= 0 &&
    radio.indexOf("aiStatus('没生成出来：") >= 0);
  ok('CSS v476 样式段存在（AI 按钮整行 + 状态提示 + 错误态）',
    /v476 · 电台 AI 生成一期节目/.test(css) &&
    /\.rd-page \.rd-airow #rdAiGen\{flex:1 1 0/.test(css) &&
    /\.rd-page \.rd-aihint\.is-err/.test(css));
  ok('英译补齐：生成/换一期/开关/状态',
    lang.indexOf("'✦ AI 生成一期节目': '✦ Generate an episode with AI'") >= 0 &&
    lang.indexOf("'换一期': 'New episode'") >= 0 &&
    lang.indexOf("'开播自动生成 · 开': 'Auto-generate · on'") >= 0 &&
    lang.indexOf("'开播自动生成 · 关': 'Auto-generate · off'") >= 0);
})();

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT_DIR, p);
    if (!fp.startsWith(ROOT_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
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
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const waitFor = async (expr, ms) => {
      const end = Date.now() + (ms || 6000);
      while (Date.now() < end) { if (await ev(expr).catch(() => false)) return true; await sleep(120); }
      return false;
    };
    const clearOverlays = async () => {
      for (let i = 0; i < 40; i++) {
        const had = await ev(`(function(){
          var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);
          var c=document.querySelector('.confirm');if(c&&c.parentNode)c.parentNode.removeChild(c);
          var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);
          return !!h;})()`).catch(() => false);
        if (had) return;
        await sleep(100);
      }
    };
    const S0 = '深夜里灯还亮着｜风从窗缝里溜进来｜这一句写给还没睡的人｜明天的事明天再想｜水杯凉了记得加热的｜夜很长但不难熬｜听一会儿什么也不做都行｜说一句晚安给明天';
    const S1 = '窗外的雨小了一点｜屋檐还在滴水｜今天走过的地方都还在｜把没说完的话留到下一场雨｜伞收在门口慢慢晾着｜雨声替你盖住心事';
    const stubChat = (reply) => ev(`(function(){
      window.__aiCalls=0; window.__aiMsgs=null;
      XZ.MiniMax.chatUsable=function(){return true;};
      XZ.MiniMax.usable=function(){return true;};
      XZ.MiniMax.chat=function(msgs,opts){ window.__aiCalls++; window.__aiMsgs=msgs; return Promise.resolve(${JSON.stringify(reply)}); };
      XZ.MiniMax.why=function(e){ return (e&&e.message)||'没接通'; };
      return 1;
    })()`);
    const enterRadio = async () => {
      await ev(`XZ.go('home'); XZ.go('radio'); 1`); await sleep(320); await clearOverlays();
    };
    const waitNotBusy = async () => waitFor(`document.querySelector('#rdAiGen') && document.querySelector('#rdAiGen').textContent.indexOf('生成中')<0`, 8000);

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    const tok = 'rai' + Date.now();
    await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/home' });
    if (!await waitFor(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`, 12000)) {
      throw new Error('聊天页没起来');
    }
    await sleep(350);
    await clearOverlays();

    console.log('\n[1] 运行期：未接通态');
    await enterRadio();
    ok('三控件都在节目单区、开播自动生成默认关', await ev(`(function(){
      var box=document.querySelector('#rdAiBox');
      var g=document.querySelector('#rdAiGen'), r=document.querySelector('#rdAiRedo'), a=document.querySelector('#rdAiAuto');
      return !!box && box.querySelector('#rdAiGen')===g && box.querySelector('#rdAiRedo')===r &&
        !!a && a.textContent.indexOf('关')>=0 && a.getAttribute('aria-pressed')==='false';
    })()`));
    ok('未接通时生成按钮禁用 + 提示去配 API Key', await ev(`(function(){
      var g=document.querySelector('#rdAiGen');
      return g.disabled===true && document.querySelector('#rdAiHint').textContent.indexOf('API Key')>=0;
    })()`));

    console.log('\n[2] 运行期：生成 / 缓存 / 换一期');
    await stubChat(S0);
    await ev(`document.dispatchEvent(new Event('xz:data'));1`); await sleep(80);
    ok('接通后生成按钮可用、提示改写', await ev(`(function(){
      var g=document.querySelector('#rdAiGen');
      return g.disabled===false && document.querySelector('#rdAiHint').textContent.indexOf('现写一期')>=0;
    })()`));

    await ev(`document.querySelector('#rdAiGen').click();1`);
    if (!await waitFor(`window.__aiCalls===1 && document.querySelector('#rdAiGen').textContent.indexOf('生成中')<0`, 8000)) throw new Error('生成没回来');
    await sleep(120);
    const gen = await ev(`(function(){
      var qi=[].slice.call(document.querySelectorAll('#rdQueue .rd-qt')).map(function(n){return n.textContent;});
      var cache=JSON.parse(localStorage.getItem('xuzika-radio-ai-v1')||'{}');
      var slot=Object.keys(cache)[0];
      return { n:qi.length, first:qi[0], hasFirst:qi.indexOf('深夜里灯还亮着')>=0,
               calls:window.__aiCalls, cacheN:slot?cache[slot].lines.length:0,
               sys:(window.__aiMsgs[0].content||'').indexOf('全角竖线')>=0 };
    })()`);
    ok('点生成→chat 调用 1 次、节目单换成 AI 的 8 句', gen.calls === 1 && gen.hasFirst && gen.n === 8, JSON.stringify(gen));
    ok('节目单缓存落地（当天该台一份、8 句）', gen.cacheN === 8, JSON.stringify(gen));
    ok('系统提示词带全角竖线分隔要求', gen.sys === true);

    await ev(`document.querySelector('#rdAiRedo').click();1`);
    if (!await waitFor(`window.__aiCalls===2`, 8000)) throw new Error('换一期没调 chat');
    await sleep(100);
    ok('换一期→重新调接口（第 2 次）', await ev(`window.__aiCalls===2`));

    console.log('\n[3] 运行期：当天缓存不重调 + 三种分隔符');
    await stubChat(S1);  // 重置计数，回电台不该调（缓存命中）
    await enterRadio();
    ok('回电台→当天缓存命中、不重调接口', await ev(`window.__aiCalls===0 && document.querySelector('#rdAiRedo').hidden===false`));
    await ev(`document.querySelector('#rdAiGen').click();1`); await sleep(150);
    const cached = await ev(`(function(){
      return JSON.stringify({calls:window.__aiCalls, qs:document.querySelectorAll('#rdQueue .rd-qt').length,
        hint:document.querySelector('#rdAiHint').textContent.slice(0,40)});
    })()`);
    ok('已有缓存时点生成→只载入不重调', await ev(`window.__aiCalls===0`) === true && await ev(`document.querySelectorAll('#rdQueue .rd-qt').length>0`) === true, cached);

    // 换行分隔（chatTextOf 压换行前 stub 直给，验证解析分支）
    await ev(`localStorage.removeItem('xuzika-radio-ai-v1');1`);
    await stubChat('第一句足够长的一行字\n第二句足够长的一行字\n第三句足够长的一行字\n第四句足够长的一行字');
    await enterRadio();
    await ev(`document.querySelector('#rdAiGen').click();1`);
    if (!await waitFor(`window.__aiCalls===1 && document.querySelector('#rdAiGen').textContent.indexOf('生成中')<0`, 8000)) throw new Error('换行用例没回来');
    await sleep(100);
    ok('换行分隔也能切成 4 句', await ev(`document.querySelectorAll('#rdQueue .rd-qt').length===4`));

    // 句末标点兜底
    await ev(`localStorage.removeItem('xuzika-radio-ai-v1');1`);
    await stubChat('第一句足够长了。第二句足够长了。第三句足够长了。第四句足够长了。');
    await enterRadio();
    await ev(`document.querySelector('#rdAiGen').click();1`);
    if (!await waitFor(`window.__aiCalls===1 && document.querySelector('#rdAiGen').textContent.indexOf('生成中')<0`, 8000)) throw new Error('标点用例没回来');
    await sleep(100);
    ok('无分隔符时用中文句号兜底切成 4 句', await ev(`document.querySelectorAll('#rdQueue .rd-qt').length===4`));

    console.log('\n[4] 运行期：坏回复 / 群聊 / 取消 / 开关（含反向对照）');
    // 反向对照：坏回复（<3 句）不该被当成节目单，也不该缓存
    await ev(`localStorage.removeItem('xuzika-radio-ai-v1');1`);
    const before = await ev(`document.querySelector('#rdQueue').innerHTML`);
    await stubChat('只有一句。');
    await enterRadio();
    await ev(`document.querySelector('#rdAiGen').click();1`);
    if (!await waitFor(`document.querySelector('#rdAiGen').textContent.indexOf('生成中')<0`, 8000)) throw new Error('坏回复用例没回来');
    await sleep(100);
    ok('反向对照：坏回复→不切换节目单、不缓存、报错提示',
      await ev(`(function(){
        return document.querySelector('#rdQueue').innerHTML===${JSON.stringify(before)} &&
          !localStorage.getItem('xuzika-radio-ai-v1') &&
          document.querySelector('#rdAiHint').classList.contains('is-err') &&
          document.querySelector('#rdAiHint').textContent.indexOf('没生成出来')>=0;
      })()`));

    // 群聊：重进电台清掉坏回复留下的 aiErr，再 stub XZ.isGroup→true 派 xz:data 刷新按钮
    await enterRadio();
    await ev(`(function(){
      XZ.isGroup=function(){return true;};
      document.dispatchEvent(new Event('xz:data'));
      return 1;
    })()`); await sleep(80);
    const grpState = await ev(`(function(){
      var g=document.querySelector('#rdAiGen'), a=document.querySelector('#rdAiAuto');
      return JSON.stringify({gd:g.disabled, ad:a.disabled, hint:document.querySelector('#rdAiHint').textContent.slice(0,40), isGroup:XZ.isGroup&&XZ.isGroup('c0')});
    })()`);
    ok('群聊→生成/开关都禁用 + 提示回单聊', await ev(`(function(){
      var g=document.querySelector('#rdAiGen'), a=document.querySelector('#rdAiAuto');
      return g.disabled===true && a.disabled===true &&
        document.querySelector('#rdAiHint').textContent.indexOf('回单聊')>=0;
    })()`) === true, grpState);
    await ev(`(function(){ XZ.isGroup=function(){return false;}; document.dispatchEvent(new Event('xz:data')); return 1; })()`); await sleep(80);

    // 取消：chat 永不 resolve，生成中点一下取消
    await ev(`(function(){
      XZ.MiniMax.chat=function(){ return new Promise(function(){}); };
      document.dispatchEvent(new Event('xz:data'));
      return 1;
    })()`);
    await ev(`document.querySelector('#rdAiGen').click();1`); await sleep(120);
    const busy = await ev(`document.querySelector('#rdAiGen').textContent.indexOf('生成中')>=0`);
    await ev(`document.querySelector('#rdAiGen').click();1`); await sleep(120);
    ok('生成中点一下→取消、状态复位（不缓存）', busy && await ev(`(function(){
      return document.querySelector('#rdAiGen').textContent.indexOf('生成中')<0 &&
        document.querySelector('#rdAiGen').disabled===false;
    })()`));

    // 开关写盘
    await stubChat(S0);
    await ev(`document.dispatchEvent(new Event('xz:data'));1`); await sleep(60);
    await ev(`document.querySelector('#rdAiAuto').click();1`); await sleep(80);
    ok('开播自动生成点开→写盘 aiAuto=true、按钮开', await ev(`(function(){
      var s=JSON.parse(localStorage.getItem('xuzika-radio-v1')||'{}');
      return s.aiAuto===true && document.querySelector('#rdAiAuto').textContent.indexOf('开')>=0 &&
        document.querySelector('#rdAiAuto').getAttribute('aria-pressed')==='true';
    })()`));
    await ev(`document.querySelector('#rdAiAuto').click();1`); await sleep(80);
    ok('再点关→写盘 aiAuto=false', await ev(`JSON.parse(localStorage.getItem('xuzika-radio-v1')||'{}').aiAuto===false`));

    ok('全程零控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n[result] pass=' + pass + ' fail=' + fail);
  } catch (e) {
    fail++; console.error('FATAL', e && e.stack || e);
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.close(); } catch (e) {}
    console.log('[result] pass=' + pass + ' fail=' + fail);
    if (fail) process.exitCode = 1;
  }
})();
