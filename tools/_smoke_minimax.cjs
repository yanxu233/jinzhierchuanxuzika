/* MiniMax 语音量具（tools/_smoke_minimax.cjs，2026-11-20 夜）
   守五件事：
   ① 加载：XZ.MiniMax 挂上、配置进 data.minimax、load 白名单接住（刷新不丢）；
   ② 音色：按人绑 voiceByCid[cid]，没绑的 TA 冒不出别人的声音；
   ③ 按钮：只给 TA 的、绑了音色、开了开关且有 Key 的纯文字消息挂小喇叭；
   ④ 内核：speakable 洗文本、emotionOf 词表、stamp 稳定、IDB 缓存存取；
   ⑤ 设置：齿轮 → MiniMax 语音面板控件齐、回复设置里「朗读音色」行在。
   不真发网络请求（无 Key 或假 Key 点到也只是出提示）。
   用法：node tools/_smoke_minimax.cjs */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

let PORT = 0;
const BASE = 'http://127.0.0.1:8766/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-minimax-' + Date.now());
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
let okN = 0, failN = 0;
function pass(cond, name) { if (cond) { okN++; console.log('  ok  ' + name); } else { failN++; console.log('  FAIL ' + name); } }

(async () => {
  const rootDir = path.join(__dirname, '..');
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('app.js') >= 0;
  } catch (e) { reuse = false; }
  if (!reuse) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(rootDir, p);
      if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(8766, '127.0.0.1', r));
  } else console.log('  (复用 8766 上已有的本项目 dev server)');

  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });

    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    let navToken = '';
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    await nav('#/home');
    await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister();const ks=await caches.keys();for(const k of ks)await caches.delete(k);}catch(e){} localStorage.clear(); return 1;})()`);
    await nav('#/home');

    console.log('\n[1] 加载与出厂');
    pass(await ev(`typeof XZ.MiniMax === 'object'`), 'XZ.MiniMax 已挂上');
    pass(await ev(`!!document.querySelector('script[src*="minimax.js"]')`), 'minimax.js 在脚本清单里');
    pass(await ev(`XZ.data.minimax && XZ.data.minimax.on === false && XZ.data.minimax.key === ''`), '出厂 data.minimax 关着、无 Key');
    pass(await ev(`XZ.MiniMax.hosts.length >= 4 && XZ.MiniMax.models.length >= 8`), '官方候选地址与 8 枚在售模型都在');

    console.log('\n[2] 内核：文本 / 情绪 / stamp / 缓存');
    pass(await ev(`XZ.MiniMax.speakable('[图片] 你好 https://x.cn/a') === '你好'`), 'speakable 去掉占位与 URL');
    pass(await ev(`XZ.MiniMax.emotionOf('我今天很开心，真的开心') === 'happy'`), 'emotionOf 认出开心');
    pass(await ev(`XZ.MiniMax.emotionOf('心里有点难过') === 'sad'`), 'emotionOf 认出难过');
    pass(await ev(`XZ.MiniMax.set({emotionOn:false}); var r = XZ.MiniMax.emotionOf('很开心') === ''; XZ.MiniMax.set({emotionOn:true}); r`), 'emotionOn 关掉就不猜情绪');
    pass(await ev(`XZ.MiniMax._stamp('你好','v1','',1,'m') === XZ.MiniMax._stamp('你好','v1','',1,'m') && XZ.MiniMax._stamp('你好','v2','',1,'m') !== XZ.MiniMax._stamp('你好','v1','',1,'m')`), 'stamp 同参稳定、异音色不同');
    pass(await ev(`(async()=>{var u='data:audio/mpeg;base64,AAAA';var s=XZ.MiniMax._stamp('缓存句','vx','',1,'m');XZ.MiniMax._cachePut(s,u);var got=await XZ.MiniMax._cacheGet(s+'__miss');var hit=await XZ.MiniMax._cacheGet(s);return got===null && hit===u;})()`), 'IDB 缓存命中、未命中回 null');

    console.log('\n[3] 音色按人绑定');
    pass(await ev(`XZ.MiniMax.voiceFor('c0') === ''`), '出厂没绑音色');
    await ev(`XZ.MiniMax.setVoice('c0','voice_alpha'); 1`);
    pass(await ev(`XZ.MiniMax.voiceFor('c0') === 'voice_alpha'`), '给 c0 绑上音色');
    pass(await ev(`XZ.MiniMax.voiceFor('c9') === ''`), '另一位没有音色（不冒用）');
    pass(await ev(`XZ.MiniMax.voiceLabel('c9') === '未绑定'`), '未绑定标签正确');

    console.log('\n[4] load 白名单：刷新不丢');
    await ev(`XZ.MiniMax.set({on:true,key:'sk-test',model:'speech-02-turbo',speed:1.3}); XZ.MiniMax.setVoice('c0','voice_alpha'); XZ.flush(); 1`);
    await sleep(200);
    await nav('#/home');
    pass(await ev(`XZ.MiniMax.usable() === true && XZ.MiniMax.voiceFor('c0') === 'voice_alpha'`), '刷新后 on/Key/音色还在（白名单接住）');
    pass(await ev(`XZ.MiniMax.cfg().speed === 1.3 && XZ.MiniMax.cfg().model === 'speech-02-turbo'`), '语速与模型也接住');

    console.log('\n[5] 消息朗读按钮');
    await ev(`(function(){var m=XZ.push('ta','这是一句会被朗读的话',{},XZ.contactId());window.__mmMid=m.id;XZ.touch();return 1;})()`);
    await sleep(200);
    pass(await ev(`!!document.querySelector('#chatList .msg.msg-in .mm-speak[data-mm-speak="'+window.__mmMid+'"]')`), 'TA 的纯文字消息挂了小喇叭');
    pass(await ev(`!document.querySelector('#chatList .msg.msg-out .mm-speak')`), '我发的消息没有朗读键');
    pass(await ev(`(function(){var b=document.querySelector('[data-mm-speak="'+window.__mmMid+'"]');return !!b && !!b.querySelector('svg') && b.getAttribute('data-wired')==='1';})()`), '喇叭有矢量图标且已绑事件');
    /* 没绑音色的 TA 不该有喇叭：把这一位解绑再重画，另造一条 TA 消息 */
    await ev(`(function(){XZ.MiniMax.setVoice(XZ.contactId(),'');var m=XZ.push('ta','没绑音色的一句',{},XZ.contactId());window.__mmMid2=m.id;XZ.touch();return 1;})()`);
    await sleep(200);
    pass(await ev(`!document.querySelector('[data-mm-speak="'+window.__mmMid2+'"]')`), '没绑音色就不显示朗读键');
    /* 关掉总闸也不显示 */
    await ev(`(function(){XZ.MiniMax.setVoice(XZ.contactId(),'voice_alpha');XZ.MiniMax.set({on:false});var m=XZ.push('ta','关掉之后的一句',{},XZ.contactId());window.__mmMid3=m.id;XZ.touch();return 1;})()`);
    await sleep(200);
    pass(await ev(`!document.querySelector('[data-mm-speak="'+window.__mmMid3+'"]')`), '总闸关掉就不显示朗读键');
    await ev(`XZ.MiniMax.set({on:true}); 1`);

    console.log('\n[6] 设置面板入口');
    await ev(`XZ.MiniMax.openPanel(); 1`);
    await sleep(100);
    pass(await ev(`!!document.querySelector('.ov [id="mmKey"]') && !!document.querySelector('.ov [id="mmOn"]')`), 'MiniMax 面板有 Key 与总开关');
    pass(await ev(`!!document.querySelector('.ov [id="mmModels"]') && !!document.querySelector('.ov [id="mmVoice"]')`), '模型 chips 与音色框在');
    pass(await ev(`!!document.querySelector('.ov [id="mmCheck"]') && !!document.querySelector('.ov [id="mmTest"]')`), '检测与试听按钮在');
    await ev(`XZ.closeSheet(); 1`);
    await ev(`XZ.openTaPanel(); 1`);
    await sleep(100);
    pass(await ev(`!!document.querySelector('.ta-row[data-ta="mmvoice"]')`), '回复设置里有「朗读音色」行');
    pass(await ev(`!!document.querySelector('#mmRowVoice')`), '那一行有 voice_id 输入框');
    await ev(`XZ.closeSheet(); 1`);

    console.log('\n控制台异常：' + errs.length);
    if (errs.length) errs.slice(0, 5).forEach(e => console.log('  ! ' + e.slice(0, 200)));
    pass(errs.length === 0, '无 JS 异常');
    console.log('\n==== ' + okN + ' ok / ' + failN + ' FAIL ====');
    ws.close();
    chrome.kill('SIGKILL');
    if (server) server.close();
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    process.exit(failN ? 1 : 0);
  } catch (e) {
    console.error('HARNESS ERROR', e && e.stack || e);
    try { chrome.kill('SIGKILL'); } catch (_) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (_) {}
    if (server) server.close();
    process.exit(2);
  }
})();
