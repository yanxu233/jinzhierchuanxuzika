/* _smoke_avatar_refresh.cjs —— 换头像后，聊天页里**已经画出来的旧消息**必须跟着换
   （用户 2026-11-18：「我上传了联系人和我的头像，聊天页面里没有变化」。）

   病根：paintList 的增量判定只看 [contactId, 我的名字, TA 的名字]，
        头像不在里面。头像挂在每一条气泡旁边、却不住在消息里 ——
        只换头像时 keys 一条没变、名字也没变，于是走 append 只追加新话，
        已渲染的旧气泡永远挂着老头像；头图和新消息却是新的。

   判据（缺一不可）：
     A  换之前：列表头像全是默认矢量（svg），一条 img 都没有
     B  换之后：**每一条**已渲染气泡都换成新图（imgs == 气泡数，svg == 0）
     C  头图也跟着换（这一格以前就修过，守住别回退）
     D  发新消息时**不整表重画**（红线 10：治好了不能变卡）
     反向对照（防空转）：
     R  「只写数据、不派事件」的样本必须量出「没刷新」——
        量不出来说明本量具对这类回退不敏感。

   用法：node tools/_smoke_avatar_refresh.cjs   （需先 python -m http.server 8766） */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

let PORT = 0;
const BASE = 'http://127.0.0.1:8766/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-avasm-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* 两张一眼能分开的小图（红块 / 绿块）：在页面里用 canvas 现造，
   dataURL 尾巴必然不同，拿来判「换没换」。别用固定的 base64 常量——
   同一张图换个颜色位没换到点上，正反样本会撞车，量具就空转了。 */

const pass = [], fail = [];
const ok = (name, extra) => { pass.push(name); console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); };
const no = (name, extra) => { fail.push(name); console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); };

function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=430,900', BASE
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /127\.0\.0\.1:8766/.test(t.url)) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errs.push(((d.exception && d.exception.description) || d.text || '').split('\n')[0]);
      }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + (d.exception && (d.exception.description || d.exception.value) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    for (let i = 0; i < 60; i++) { if (await ev('!!(window.XZ && document.querySelector("#chatList"))').catch(() => false)) break; await sleep(250); }
    await sleep(1000);

    /* 造六条并 touch —— 注意 XZ.push 本身**不派事件**，必须再调 touch 列表才画。
       这是本量具第一版翻车的地方：忘了 touch，列表一直是空的，
       setContact 那次 touch 顺手整表首绘，于是「看起来换了」，量具空转全绿。 */
    await ev(`(function(){
      ['你好呀','今天降温了','记得多穿点','嗯嗯','你在干嘛','刚下班'].forEach(function(t,i){
        XZ.push(i % 2 ? 'ta' : 'me', t, null, XZ.contactId());
      });
      XZ.touch();
    })()`);
    let painted = false;
    for (let i = 0; i < 30; i++) {
      painted = await ev('document.querySelectorAll("#chatList .mav").length > 0').catch(() => false);
      if (painted) break;
      await sleep(200);
    }
    /* 造两张图（红块 / 绿块） */
    await ev(`(function(){
      function mk(c){
        var cv = document.createElement('canvas');
        cv.width = cv.height = 8;
        var x = cv.getContext('2d');
        x.fillStyle = c; x.fillRect(0, 0, 8, 8);
        return cv.toDataURL('image/png');
      }
      window.__avaA = mk('#c0392b');
      window.__avaB = mk('#27ae60');
      return window.__avaA !== window.__avaB;
    })()`);
    const tailA = await ev(`window.__avaA`);
    const tailB = await ev(`window.__avaB`);
    console.log('\n[0] 前置：列表真的画出来了');
    painted ? ok('气泡头像节点已在 DOM 里') : no('气泡头像节点已在 DOM 里');

    const snap = () => ev(`(function(){
      var mavs = document.querySelectorAll('#chatList .mav');
      var imgs = document.querySelectorAll('#chatList .mav img');
      var tails = [];
      for (var i = 0; i < imgs.length; i++) tails.push((imgs[i].src || '').slice(-12));
      return { n: mavs.length, imgs: imgs.length, svgs: mavs.length - imgs.length,
               hero: document.querySelectorAll('#cxAva img').length,
               sameTail: tails.length ? tails.every(function(t){ return t === tails[0]; }) : null };
    })()`);

    const before = await snap();
    console.log('\n[1] A · 换之前是默认头像');
    (before.imgs === 0 && before.svgs === before.n && before.n > 0)
      ? ok('全是默认矢量', '气泡 ' + before.n + ' 条 / svg ' + before.svgs)
      : no('全是默认矢量', JSON.stringify(before));

    /* 换头像：TA 与「我」各一张不同的图，好判左右两侧 */
    await ev(`XZ.setContact(XZ.contactId(), { avatar: window.__avaA, me: { name: '', avatar: window.__avaA } })`);
    await sleep(700);
    const after = await snap();
    console.log('\n[2] B · 换完之后每一条旧消息都得换');
    (after.imgs === after.n && after.svgs === 0)
      ? ok('旧气泡全换成新图', 'img ' + after.imgs + ' / ' + after.n + ' 条')
      : no('旧气泡全换成新图', 'img ' + after.imgs + ' / ' + after.n + ' 条，svg 还剩 ' + after.svgs);

    console.log('\n[3] C · 头图跟着换');
    after.hero === 1 ? ok('头图是 img') : no('头图是 img', 'hero img=' + after.hero);

    /* D · 发新消息不许整表重画（红线 10） */
    const seen = await ev(`(function(){
      var list = document.querySelector('#chatList');
      window.__rebuild = 0;
      var mo = new MutationObserver(function(recs){
        recs.forEach(function(r){
          if (r.type === 'childList' && r.removedNodes.length > 3) window.__rebuild++;
        });
      });
      mo.observe(list, { childList: true });
      window.__mo = mo;
      return true;
    })()`);
    await ev(`XZ.push('me', '换完之后发一条', null, XZ.contactId()); XZ.touch();`);
    await sleep(800);
    const rebuild = await ev(`(function(){ var n = window.__rebuild; window.__mo.disconnect(); return n; })()`);
    console.log('\n[4] D · 发消息仍走增量（别为这条修复变卡）');
    rebuild <= 1 ? ok('列表没有整表重画', '重建次数 ' + rebuild) : no('列表没有整表重画', '重建次数 ' + rebuild);

    /* R · 反向对照：只写数据不派事件，量具必须量出「没刷新」 */
    await ev(`(function(){
      /* 直接改数据、只存不派 —— 等价于「刷新机制没生效」的样本 */
      XZ.contact().avatar = window.__avaB;
      XZ.contact().me = { name: '', avatar: window.__avaB };
      XZ.save();
    })()`);
    await sleep(500);
    const stale = await ev(`(function(){
      var imgs = document.querySelectorAll('#chatList .mav img');
      if (!imgs.length) return 'no-img';
      return imgs[0].src;
    })()`);
    console.log('\n[5] R · 反向对照：不派事件时必须量出「还是老图」');
    (stale === tailA && tailA !== tailB)
      ? ok('量具对「没刷新」敏感', '首条仍是老图')
      : no('量具对「没刷新」敏感', '首条=' + String(stale).slice(0, 40) + '…，期望老图 / 新图不同（' + (tailA === tailB ? '两张样本图撞车了' : 'ok') + '）');

    console.log('\n通过 ' + pass.length + ' / 失败 ' + fail.length);
    const real = errs.filter(e => !/view-letter/.test(e));
    if (real.length) console.log('控制台异常：\n  ' + real.join('\n  '));
    if (fail.length) process.exitCode = 1;
  } catch (e) {
    console.error('量具出错：', e.message);
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
})();
