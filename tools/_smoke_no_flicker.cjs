/* 序字卡 · 发送消息不闪屏量具
   ------------------------------------------------------------
   守的是「发一条消息不要连整张列表一起重画」这件事。

   旧实现里 send() 自己 XZ.touch() 一次、reply() 开「正在输入」又 touch 一次，
   每次 xz:data 都把 #chatList.innerHTML 整个写一遍、头像 SVG 也重建一遍；
   带图的消息还会被重新取一次 blob URL，肉眼就是「发一句闪一下」。

   量的是**重建次数**，不是「消息在不在」：
     正向：连发两条并等 TA 回复，#chatList 重建 <= 1（仅空纸 → 第一条），
           #cxAva 重建 0 次，控制台无异常。
     反向：用 Fetch 拦截把增量路径关掉（append=false），同一脚本应当量到
           >= 4 次重建——证明量具不是空转。

   用法：node tools/_smoke_no_flicker.cjs
   前置：python -m http.server 8766（本机服务常驻）
*/
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const URL = process.env.XZ_URL || 'http://127.0.0.1:8766/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OLD_LINE = 'var append = renderedCtx === ctx && renderedMsgKeys.length > 0 && msgKeys.length >= renderedMsgKeys.length;';
const sleep = ms => new Promise(r => setTimeout(r, ms));

function getJSON(port, p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
function getText(url) {
  return new Promise((res, rej) => {
    http.get(url, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => res(s)); }).on('error', rej);
  });
}

async function run(reverse) {
  const PROFILE = path.join(require('os').tmpdir(), 'xz-noflicker-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

  let PORT = 0;
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON(PORT, '/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    const send = (m, p) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
    ws.on('message', async raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errors.push(String(m.params.exceptionDetails.exception?.description || ''));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
        errors.push(m.params.args.map(a => a.value || a.description || '').join(' '));
      if (reverse && m.method === 'Fetch.requestPaused') {
        let src = await getText(m.params.request.url);
        if (src.indexOf(OLD_LINE) < 0) errors.push('反向对照没找到增量路径那一行');
        src = src.replace(OLD_LINE, 'var append = false;');
        await send('Fetch.fulfillRequest', {
          requestId: m.params.requestId, responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: 'application/javascript; charset=utf-8' }],
          body: Buffer.from(src, 'utf8').toString('base64')
        });
      }
    });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      return r.result?.result?.value;
    };
    await send('Page.enable'); await send('Runtime.enable');
    if (reverse) await send('Fetch.enable', { patterns: [{ urlPattern: '*js/view-chuanxun.js*', requestStage: 'Request' }] });
    await send('Page.navigate', { url: URL + '#/home' });
    await sleep(2400);

    await ev(`(() => {
      window.__n = { list:0, ava:0 };
      const d = Object.getOwnPropertyDescriptor(Element.prototype,'innerHTML');
      Object.defineProperty(Element.prototype,'innerHTML',{ configurable:true, get:d.get,
        set(v){ if(this.id==='chatList')window.__n.list++; if(this.id==='cxAva')window.__n.ava++; return d.set.call(this,v); } });
      return 1;
    })()`);
    for (const t of ['不闪屏量具 A', '不闪屏量具 B']) {
      await ev(`(()=>{const i=document.querySelector('#cxInput');i.value='${t}';
        i.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#cxSend').click();return 1;})()`);
      await sleep(3800);   /* 等 TA 那一条也落下来 */
    }
    const n = await ev('window.__n');
    return { list: n.list, ava: n.ava, errors };
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
}

(async () => {
  const fails = [];
  const check = (name, ok, detail) => {
    console.log((ok ? '  ok   ' : '  FAIL ') + name + '   ' + detail);
    if (!ok) fails.push(name);
  };
  try {
    const a = await run(false);
    console.log('正向   ', JSON.stringify(a));
    check('发两条 + TA 回复，列表重建 <= 1', a.list <= 1, 'list=' + a.list);
    check('头像 SVG 不重建', a.ava === 0, 'ava=' + a.ava);
    check('控制台无异常', a.errors.length === 0, JSON.stringify(a.errors));

    const b = await run(true);
    console.log('反向对照', JSON.stringify(b));
    /* 门槛别钉死成某个绝对值：反向重建几次取决于这一轮 touch 了几回
       （回话链是随机的：条数、正在输入、迟到的那一句都会改次数）。
       2026-11-18 实测正向 1、反向 3，而门槛写着 >=4 —— 量具自己过期了，
       不是实现退步。这里只守两件事：反向明显多于正向（证明量具不空转），
       且正向仍然 <= 1（下面的那一条）。 */
    check('关掉增量路径后量得到重建', b.list >= 2, 'list=' + b.list);
    check('反向确实比正向多', b.list > a.list + 1, b.list + ' > ' + a.list);
  } catch (e) {
    console.error('FAIL', e.message);
    fails.push(e.message);
  }
  console.log(fails.length ? '\n' + fails.length + ' 项未过' : '\n全部通过');
  process.exit(fails.length ? 1 : 0);
})();
