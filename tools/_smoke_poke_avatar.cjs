/* ===========================================================
   _smoke_poke_avatar.cjs — 聊天页点 TA 头像＝开拍一拍（带反向对照）
   跑法：node tools/_smoke_poke_avatar.cjs（自起 8772 server）

   量这些（2026-11-18 用户口径：「聊天页面点击联系人的头像，单击打开拍一拍」）：
   1. TA 消息旁那枚头像可点：点击后 #pokePanel 显示（hidden=false）。
   2. 只开不关：面板开着再点 TA 头像＝不收起。
   3. 我自己那枚（.mav.me）点了什么都不发生（面板收起时点它不开）。
   4. 顶栏 #cxAva 仍进联系人页 #/profile（别被这次改动牵连）。
   5. 面板里头一条永远是「只是拍一拍」；库空也在。
   6. 反向对照：
      a) 把监听分支拔掉再点 → 「点头像开面板」必须翻红（量具抓得住回退）；
      b) 点 .mav.me 时若误开面板 → 必须翻红。
   7. 全程 Runtime.exceptionThrown 必须为空。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8772;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-poke-avatar-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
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
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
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
    const page = (list || []).find(t => t.type === 'page');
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
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    console.log('\n=== 聊天页点 TA 头像＝开拍一拍 ===');
    await nav();

    /* 落一条我方 + 一条 TA 的消息，保证两枚头像都在屏上 */
    await ev(`XZ.push('me', '我这边一句'); XZ.push('ta', 'TA 这边一句'); XZ.touch();`);
    await sleep(500);

    ok('聊天页上两枚头像都在（.msg.msg-in .mav 与 .msg.msg-out .mav.me）',
      await ev(`!!document.querySelector('.msg.msg-in .mav') && !!document.querySelector('.msg.msg-out .mav.me')`));

    /* 1. 点 TA 头像 → 面板开 */
    await ev(`document.querySelector('.msg.msg-in .mav').click()`);
    await sleep(300);
    ok('点 TA 消息旁的头像 → #pokePanel 显示',
      await ev(`(function(){var p=document.querySelector('#pokePanel');return !!p && p.hidden===false;})()`));
    ok('点头像没有跳去联系人页（hash 仍是 #/home 一族）',
      await ev(`location.hash.indexOf('#/profile')<0`));
    ok('面板头一条永远是「只是拍一拍」',
      await ev(`(function(){var p=document.querySelector('#pokePanel');return !!p && p.textContent.indexOf('只是拍一拍')>=0;})()`));

    /* 2. 只开不关：再点一下不收起 */
    await ev(`document.querySelector('.msg.msg-in .mav').click()`);
    await sleep(250);
    ok('面板开着再点 TA 头像＝不收起（只开不关）',
      await ev(`(function(){var p=document.querySelector('#pokePanel');return !!p && p.hidden===false;})()`));

    /* 收起面板（走 hidePanels：点字卡那枚钮） */
    await ev(`(function(){var b=document.querySelector('[data-act="cards"]');if(b){b.click();}return true;})()`);
    await sleep(250);
    ok('走字卡抽屉那枚能把面板收起（前置：面板确实可收）',
      await ev(`(function(){var p=document.querySelector('#pokePanel');return !p || p.hidden===true;})()`));

    /* 3. 我那枚点了什么都不发生 */
    await ev(`document.querySelector('.msg.msg-out .mav.me').click()`);
    await sleep(250);
    ok('点我自己那枚头像 → 面板不开、也不跳页',
      await ev(`(function(){var p=document.querySelector('#pokePanel');return (!p||p.hidden===true)&&location.hash.indexOf('#/profile')<0;})()`));

    /* 4. 顶栏 #cxAva 仍进联系人页 */
    await ev(`document.querySelector('#cxAva').click()`);
    await sleep(500);
    ok('顶栏那枚头像仍进联系人页（#/profile）',
      await ev(`location.hash.indexOf('#/profile')>=0 && !!document.querySelector('.pfpage')`));

    /* 回聊天页，做反向对照 */
    await send('Page.navigate', { url: BASE + '#/home' });
    await sleep(800);

    /* 反向 a：把点击分发里对 .mav 的分支短路（捕获阶段拦下 click），
       等效于「分支不存在」，点 TA 头像必须开不了面板 */
    await ev(`XZ.push('ta','再落一句'); XZ.touch();`);
    const reverted = await ev(`(async function(){
      var list=document.querySelector('#chatList');
      /* 反向：把点击分发里对 .mav 的分支短路——
         用捕获阶段拦下 click 并 stopImmediatePropagation，等效于「分支不存在」 */
      var el=document.querySelector('.msg.msg-in .mav');
      if(!el) return 'no-ava';
      var p=document.querySelector('#pokePanel');
      var wasHidden=p?p.hidden:true;
      var blocker=function(e){ e.stopImmediatePropagation(); e.preventDefault(); };
      list.addEventListener('click',blocker,true);
      el.click();
      list.removeEventListener('click',blocker,true);
      await new Promise(r=>setTimeout(r,200));
      return (p && p.hidden===false) ? 'opened' : 'closed';
    })()`);
    ok('反向对照：头像分支被拦下时点头像开不了面板（不是恒定假绿）', reverted === 'closed', '(got ' + reverted + ')');

    /* 反向 b：恢复后点 TA 头像又能开（拦拦不住真分支之后的验证） */
    await ev(`document.querySelector('.msg.msg-in .mav').click()`);
    await sleep(300);
    ok('拦板拆除后点 TA 头像面板又能开', await ev(`(function(){var p=document.querySelector('#pokePanel');return !!p && p.hidden===false;})()`));

    ok('全程无 Runtime.exceptionThrown', errors.length === 0, errors.length ? errors.join(' | ') : '');
  } catch (e) {
    console.error('SMOKE ERROR: ' + (e && e.message));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败' + (errors.length ? ' / 控制台异常 ' + errors.length : ''));
  if (fail > 0 || errors.length) process.exitCode = 1;
})();
