/* ===========================================================
   _smoke_me_avatar.cjs — 聊天页「我」的头像量具
   跑法：node tools/_smoke_me_avatar.cjs（需 8766 端口在跑）

   量四件事：
   1. 默认（没上传过头像）：我方头像容器里是 XZ.face() 那枚人形矢量，
      不是文字「我」；双方同一枚、computed color 相同（不换底色）。
   2. 上传过头像：我方出 img，TA 仍是矢量；按会话存的昵称进 aria-label。
   3. 刷新后仍在：normContact / setContact 没把 me 丢掉。
   4. 反向对照：把 XZ.meHTML 临时换回旧的文字实现，量具必须量出「我」字、
      矢量消失——证明这条断言抓得住回退，不是空转。
   另顺带验证聊天美化 / 联系人编辑能打开（这两处会调 XZ.me*）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-me-avatar-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 860;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = '';
      r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);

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
      const mid = ++id;
      waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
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
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_ma=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) { await sleep(250); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };
    /* 量具本体：只看聊天列表里真实渲染出来的那一枚头像 */
    const shape = () => ev(`(function(){
      var e = document.querySelector('.msg.msg-out .mav.me');
      var t = document.querySelector('.msg.msg-in .mav');
      if (!e) return { found:false };
      var svg = e.querySelector('svg'), img = e.querySelector('img');
      var d = svg && svg.querySelector('path') ? svg.querySelector('path').getAttribute('d') : '';
      return {
        found:true, svg:!!svg, img:!!img, text:e.textContent.trim(),
        person:!!(d && d.indexOf('M12 12c2.21') === 0),
        label:e.getAttribute('aria-label') || '',
        color:getComputedStyle(e).color,
        taColor:t ? getComputedStyle(t).color : null,
        src:img ? img.getAttribute('src') : ''
      };
    })()`);
    const seed = async () => {
      await ev(`XZ.push('me','量具这一句');XZ.push('ta','对面那句');XZ.touch()`);
      await sleep(200);
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await seed();

    console.log('\n[1] 默认头像＝人形矢量，不是文字，也不换色');
    const def = await shape();
    ok('聊天里量得到我方头像', def.found);
    ok('我方是 svg', def.svg === true);
    ok('svg 是 XZ.face() 那枚人形 path', def.person === true);
    ok('没有「我」字', def.text === '', JSON.stringify(def.text));
    ok('没误用 img', def.img === false);
    ok('和 TA 同一种颜色', !!def.taColor && def.color === def.taColor, def.color + ' / ' + def.taColor);
    ok('XZ.meHTML() 回落同样的矢量', (await ev(`XZ.meHTML().indexOf('<svg') === 0`)) === true);
    ok('XZ.meOf() 有 name/avatar 两格', (await ev(`JSON.stringify(Object.keys(XZ.meOf()).sort())`)) === '["avatar","name"]');

    console.log('\n[2] 上传过头像 / 改过昵称');
    /* 用完整可解码的 1×1 GIF：旧占位串 R0lGODlhAQABAAAAACw= 缺 LZW 数据与尾字节，
       浏览器会报 error；现在坏头像图会自动回默认人形（不得当正常头像用）。 */
    const AV = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    await ev(`XZ.setContact('c0',{me:{name:'阿言',avatar:${JSON.stringify(AV)}}})`);
    await sleep(200);
    const cus = await shape();
    ok('我方换成 img', cus.img === true && cus.svg === false);
    ok('src 就是存进去那张', cus.src === AV);
    ok('昵称进 aria-label', cus.label === '\u963f\u8a00', cus.label);
    ok('TA 那侧没被带着换', (await ev(`!!document.querySelector('.msg.msg-in .mav svg')`)) === true);

    console.log('\n[3] 刷新后还在（me 没被规整掉）');
    await nav();
    await sleep(200);
    const after = await shape();
    ok('刷新后仍是我方 img', after.img === true && after.src === AV);
    ok('刷新后昵称仍在', after.label === '\u963f\u8a00', after.label);
    ok('XZ.meOf().name 仍在', (await ev(`XZ.meOf().name`)) === '\u963f\u8a00');

    console.log('\n[4] 两处会调 XZ.me* 的面板能打开');
    await ev(`XZ.openBeautySettings()`);
    await sleep(120);
    ok('聊天美化面板打开', (await ev(`!!document.querySelector('.sheet, .sh, .ov' )`)) === true);
    await ev(`XZ.sheetClose && XZ.sheetClose()`);
    await ev(`XZ.openContactEditor('c0')`);
    await sleep(120);
    ok('联系人编辑面板打开', (await ev(`!!document.querySelector('#cdMeAva')`)) === true);
    await ev(`XZ.sheetClose && XZ.sheetClose()`);

    console.log('\n[5] 反向对照：换回旧文字实现，量具必须量出回退');
    /* ⚠ 消息列表是**增量**绘制的（paintList 只在 ctx 变了才整表重画，ctx 里是
       换人 / 名字 / 头像那几样，没有 meHTML）：只换 meHTML 的话，屏上那批老气泡
       一个都不会重画，量具量到的是「没变」而不是「回退」——曾经就是这里假绿／假红。
       所以顺手把「我」的昵称也换掉，用 ctx 撞开整表重画，再量。 */
    await ev(`window.__meOld = XZ.meHTML; window.__meOfOld = XZ.meOf;
      XZ.meHTML = function(){ return '\\u6211'; };
      XZ.meOf = function(){ return { name: '\\u6211', avatar: '' }; };
      XZ.touch()`);
    await sleep(300);
    const rev = await shape();
    ok('量到文字「我」', rev.text === '\u6211', JSON.stringify(rev.text));
    ok('量到矢量消失', rev.svg === false);
    ok('反向对照证实断言有效', rev.found && rev.svg === false && rev.text === '\u6211');
    await ev(`XZ.meHTML = window.__meOld; XZ.meOf = window.__meOfOld; XZ.touch()`);
    await sleep(300);
    const restored = await shape();
    ok('恢复后回到自定义头像', restored.img === true && restored.text === '');

    ok('没有控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具本身出错：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
  }
})();
