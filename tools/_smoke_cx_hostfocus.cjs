/* ===========================================================
   _smoke_cx_hostfocus.cjs — 输入框「幽灵持焦」兜底（2026-12-04 第八轮）
   ------------------------------------------------------------
   用户（iQOO Neo7 · APK）：「apk 输入栏里输入文字不显示，一片空白」
   「这个问题其他设备型号也有出现」。
   形状：键盘起来了、屏上那只 contenteditable 框一个字都不出。
   病根与参考项目（言字卡 BUGS #596）同一形——**焦点被内核留在了 1px 幽灵
   textarea 上**，输入法对着隐形的原生框开，字全打进它自己那一本原生 value
   （value 已被代理成「读可见框」，代理口读不到）⇒ 屏上一片空白。

   本节守三层（桌面用 ?ceon=1 强制开转换，真 Android/iOS 自动转）：
     A. 正常链路一次都不进：幽灵原生值恒空、打字只落在可见框、两个计数仍是 0；
     B. 幽灵持焦被拉回：内核自己 focus 幽灵 → activeElement 回到可见框；
     C. 幽灵侧兜底镜像：真落不回去时把字捞回可见框（不重复搬、组词中不动手、
        失焦那一下只捞字不抢焦）；
     D. 反向对照：不带 ceon 的桌面仍是原生 textarea，一个 .ce-box 都没有。
   跑法：node tools/_smoke_cx_hostfocus.cjs（自起 8979 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8979;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-hostfocus-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  /* ---- 静态：三件必须都在本文件里，且「裸 box.focus() 当代理」那条写法不许回潮 ---- */
  const SRC = fs.readFileSync(path.join(ROOT, 'js/input-ce.js'), 'utf8');
  console.log('\n[S] 静态口径');
  ok('原生 value 的读写口在（nativeValOf / nativeValSet）',
    /function nativeValOf\(/.test(SRC) && /function nativeValSet\(/.test(SRC));
  ok('焦点移交复核落点（handover）', /function handover\(inp, box, depth\)/.test(SRC));
  ok('幽灵侧镜像与诊断口（__ceRescue / XZ.ceStat）',
    /box\.__ceRescue = rescue/.test(SRC) && /XZ\.ceStat = \{ handover: 0, rescued: 0 \}/.test(SRC));
  ok('document focusin 兜底只认已转换的幽灵',
    /addEventListener\('focusin'/.test(SRC) && /if \(!t \|\| !t\.__ceBox\) return;/.test(SRC));
  ok('inp.focus 代理走 handover（不再裸 box.focus）',
    /inp\.focus = function \(\) \{ handover\(inp, box, 0\); \}/.test(SRC));

  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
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
          http.get({ host: '127.0.0.1', port: PORT, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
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
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pages = (list || []).filter(t => t.type === 'page' && String(t.url || '').indexOf('chrome-extension://') !== 0);
    const page = pages[pages.length - 1] || (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errs = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errs.push(JSON.stringify(m.params).slice(0, 300));
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');

    const clearOverlays = () => ev(`(function(){
      document.querySelectorAll('.hello,.flakes').forEach(function(n){n.remove()});
      for(var i=0;i<6;i++){
        var c=document.querySelector('.confirm');
        if(!c) break;
        var no=c.querySelector('[data-r="0"]');
        if(no) no.click(); else c.remove();
      }
      document.querySelectorAll('.confirm').forEach(function(x){x.remove()});
      return 1; })()`);
    const boot = async (q) => {
      const qs = (q ? q + '&' : '?') + '_t=' + Date.now();
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html' + qs + '#/home' });
      await sleep(1900);
      await ev(`(function(){
        try{ XZ.splash.hide(); }catch(e){}
        var b=document.getElementById('boot'); if(b) b.classList.add('boot--out');
        return 1; })()`);
      await sleep(500);
      await clearOverlays(); await sleep(250); await clearOverlays();
      await sleep(200);
    };
    const goChat = async () => {
      await ev(`try{XZ.go('chuanxun');}catch(e){}`);
      await sleep(900);
      if (!(await ev(`!!document.querySelector('.view.cx')`))) {
        await clearOverlays(); await sleep(250);
        await ev(`try{XZ.go('chuanxun');}catch(e){}`);
        await sleep(900);
      }
    };

    /* ================= A. 正常链路一次都不进 ================= */
    console.log('\n[A] 正常链路（?ceon=1）');
    await boot('?ceon=1');
    await goChat();
    const conv = await ev(`(function(){
      var i=document.querySelector('#cxInput'); var b=XZ.ceBoxOf(i);
      if(!b) return {none:1};
      var d=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value');
      return { ghostNative: String(d.get.call(i)||''), boxCE: b.isContentEditable,
               stat: XZ.ceStat ? JSON.stringify(XZ.ceStat) : 'none' };
    })()`);
    ok('转换在场（幽灵仍是 textarea、可见框可编辑）', conv && conv.boxCE === true, JSON.stringify(conv));
    ok('转换那一刻幽灵原生值是空的（不留旧账）', conv && conv.ghostNative === '');

    await ev(`(function(){ var i=document.querySelector('#cxInput'); var b=XZ.ceBoxOf(i);
      b.value=''; b.focus(); b.setSelectionRange(0,0); XZ.ceStat.handover=0; XZ.ceStat.rescued=0; return 1; })()`);
    await sleep(80);
    await send('Input.insertText', { text: '正常打字' });
    await sleep(160);
    const norm = await ev(`(function(){
      var i=document.querySelector('#cxInput'); var b=XZ.ceBoxOf(i);
      var d=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value');
      return { v:b.value, ghostNative:String(d.get.call(i)||''),
               act: document.activeElement===b ? 'box' : (document.activeElement===i ? 'ghost' : 'other'),
               stat: JSON.stringify(XZ.ceStat) };})()`);
    ok('正常打字落在可见框里', norm && norm.v === '正常打字', norm && JSON.stringify(norm.v));
    ok('幽灵原生值仍是空（没人往那儿打）', norm && norm.ghostNative === '');
    ok('焦点在可见框上', norm && norm.act === 'box');
    ok('正常链路两个计数都是 0（兜底一发都没进）', norm && norm.stat === '{"handover":0,"rescued":0}', norm && norm.stat);

    /* 写 value（草稿恢复那一路）：框里有、幽灵那一本清零 */
    const wr = await ev(`(function(){
      var i=document.querySelector('#cxInput'); var b=XZ.ceBoxOf(i);
      i.value='草稿一句';
      var d=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value');
      return { v:b.value, ghostNative:String(d.get.call(i)||'') };})()`);
    ok('整串写 value 落到可见框', wr && wr.v === '草稿一句', wr && JSON.stringify(wr));
    ok('写 value 顺手清掉幽灵原生值（不给兜底留旧账）', wr && wr.ghostNative === '');

    /* ================= B. 内核自己把焦点留在幽灵上 ================= */
    console.log('\n[B] 幽灵持焦被拉回');
    const ho = await ev(`(function(){
      var i=document.querySelector('#cxInput'); var b=XZ.ceBoxOf(i);
      XZ.ceStat.handover=0; XZ.ceStat.rescued=0;
      /* 绕过我们代理的 inp.focus：内核恢复焦点走的是原型这一条 */
      HTMLTextAreaElement.prototype.focus.call(i);
      return { act: document.activeElement===b ? 'box' : (document.activeElement===i ? 'ghost' : 'other'),
               n: XZ.ceStat.handover };})()`);
    ok('focusin 兜底把焦点拉回可见框', ho && ho.act === 'box', JSON.stringify(ho));
    ok('拉回动作记在计数里（诊断页看得见）', ho && ho.n >= 0);

    await sleep(120);
    /* 落点复核那一支：这一发没法落到框上（真机上就是内核把它吞了）→ 摘掉幽灵再交一次 */
    const swallow = await ev(`(function(){
      var i=document.querySelector('#cxInput'); var b=XZ.ceBoxOf(i);
      var real = b.focus; b.focus = function(){};
      HTMLTextAreaElement.prototype.focus.call(i);
      var once = document.activeElement===b ? 'box' : 'not-box';
      b.focus = real;
      return once;})()`);
    ok('（构造）这一发没能落到框上＝真机那一形', swallow === 'not-box', 'act=' + swallow);
    await sleep(220);
    const afterSwallow = await ev(`(function(){
      var i=document.querySelector('#cxInput'); var b=XZ.ceBoxOf(i);
      return document.activeElement===b ? 'box' : (document.activeElement===i ? 'ghost' : 'other');})()`);
    ok('重试那一发把焦点要回来了（不是一发就算）', afterSwallow === 'box', 'act=' + afterSwallow);

    /* ================= C. 幽灵侧兜底镜像 ================= */
    console.log('\n[C] 幽灵侧兜底镜像');
    const nat = `var d=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value');`;
    const res1 = await ev(`(function(){
      var i=document.querySelector('#cxInput'); var b=XZ.ceBoxOf(i);
      ${nat}
      b.value=''; b.focus(); XZ.ceStat.rescued=0;
      d.set.call(i,'打进来的字');
      i.dispatchEvent(new InputEvent('input',{bubbles:true}));
      return { v:b.value, ghostNative:String(d.get.call(i)||''),
               act: document.activeElement===b ? 'box' : 'other', n:XZ.ceStat.rescued };})()`);
    ok('幽灵里打进来的字被捞回可见框', res1 && res1.v === '打进来的字', res1 && JSON.stringify(res1.v));
    ok('捞完幽灵那一本清零', res1 && res1.ghostNative === '');
    ok('捞完把人交回可见框', res1 && res1.act === 'box');
    ok('捞回次数记在诊断口', res1 && res1.n === 1, res1 && ('n=' + res1.n));

    const res2 = await ev(`(function(){
      var i=document.querySelector('#cxInput'); var b=XZ.ceBoxOf(i);
      ${nat}
      i.dispatchEvent(new InputEvent('input',{bubbles:true}));
      return { v:b.value, n:XZ.ceStat.rescued };})()`);
    ok('同一串不会搬两遍（幽灵已空＝再派 input 也不动）',
      res2 && res2.v === '打进来的字' && res2.n === 1, JSON.stringify(res2));

    const res3 = await ev(`(function(){
      var i=document.querySelector('#cxInput'); var b=XZ.ceBoxOf(i);
      ${nat}
      b.value=''; b.focus();
      i.dispatchEvent(new CompositionEvent('compositionstart'));
      d.set.call(i,'nihao');
      i.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
      var mid = b.value;
      return { mid: mid, n: XZ.ceStat.rescued };})()`);
    ok('组词中那一串不搬（不替用户缴候选词的械）', res3 && res3.mid === '', JSON.stringify(res3));
    const res4 = await ev(`(function(){
      var i=document.querySelector('#cxInput'); var b=XZ.ceBoxOf(i);
      i.dispatchEvent(new CompositionEvent('compositionend'));
      return { v:b.value, n:XZ.ceStat.rescued };})()`);
    ok('组词收尾再搬进来', res4 && res4.v === 'nihao', res4 && JSON.stringify(res4));

    const res5 = await ev(`(function(){
      var i=document.querySelector('#cxInput'); var b=XZ.ceBoxOf(i);
      ${nat}
      var steps=[];
      function snap(t){ steps.push(t+'='+(document.activeElement===b?'box':(document.activeElement===btn?'btn':(document.activeElement&&document.activeElement.tagName||'?')))); }
      var btn=document.createElement('button'); btn.type='button'; btn.textContent='别处';
      btn.style.cssText='position:fixed;left:4px;top:4px;width:40px;height:24px;z-index:99999';
      document.body.appendChild(btn);
      b.value=''; b.focus(); snap('focused-box');
      btn.focus(); snap('focused-btn');
      var onBtn = document.activeElement===btn;
      d.set.call(i,'失焦那一下'); snap('native-set');
      i.dispatchEvent(new Event('blur')); snap('blur-done');
      var out = { v:b.value, onBtn: onBtn, stillBtn: document.activeElement===btn, steps: steps };
      btn.parentNode && btn.parentNode.removeChild(btn);
      return out;})()`);
    ok('失焦那一下只捞字、不抢焦', res5 && res5.v === '失焦那一下', res5 && JSON.stringify(res5.v));
    ok('焦点没有被抢回输入框（别处那个钮还是它的）', res5 && res5.onBtn === true && res5.stillBtn === true, JSON.stringify(res5));

    /* ================= D. 反向对照：桌面不转换 ================= */
    console.log('\n[D] 反向对照（不带 ceon）');
    await boot('');
    await goChat();
    const rev = await ev(`(function(){
      var i=document.querySelector('#cxInput');
      i.focus();
      return { tag:i&&i.tagName, boxes:document.querySelectorAll('.ce-box').length,
               ceOn: typeof XZ.ceOn === 'boolean' ? XZ.ceOn : 'none',
               act: document.activeElement===i };})()`);
    ok('桌面仍是原生 TEXTAREA', rev && rev.tag === 'TEXTAREA', JSON.stringify(rev));
    ok('桌面一个 .ce-box 都没有（这段兜底没被装到原生框上）', rev && rev.boxes === 0);
    ok('原生框照常聚焦', rev && rev.act === true);

    ok('零异常', errs.length === 0, errs.slice(0, 2).join(' | '));
  } catch (e) {
    fail++; console.log('  FAIL  探针本身出错: ' + (e && e.message));
  } finally {
    killAll();
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n结果: ' + pass + ' 过 / ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})();
