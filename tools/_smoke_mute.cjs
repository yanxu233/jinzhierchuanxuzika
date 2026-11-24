/* ===========================================================
   _smoke_mute.cjs — 侧边栏静音模式（2026-11-20）
   跑法：node tools/_smoke_mute.cjs   （需 8766 已起 http.server）

   看五件事：
     A 抽屉「其他功能」首行是静音开关，默认关，底栏四枚钮没被挤掉；
     B 点了就地切：aria-pressed／「开」／带叉喇叭三处回显，抽屉不关；
       总闸拦住消息音与来电铃，存档里 settings.muted 落 true；
     C 刷新后开关仍开，而各音效自己的 on 一格没被改写；
     D 再点一下恢复：消息音档还是原样，存档落 false；
     E 一起听的音量跟着静音归零、解除后回档（不暂停播放）。
   顺带截两张图到 _shots/_mute_*.png。每次跑自删 Chrome profile。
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
const PROFILE = path.join(os.tmpdir(), 'xz-mute-' + Date.now());
const OUT = path.join(__dirname, '..', '_shots');
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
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
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error')
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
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
    const shot = async (name) => {
      await ev(`(function(){var t=document.querySelectorAll('.toast');for(var i=0;i<t.length;i++)t[i].remove();return true})()`);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      try {
        if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
        fs.writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64'));
      } catch (e) { console.log('  (截图没存上 ' + name + '：' + e.message + ')'); }
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    const nav = async () => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_to=' + token + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && !!document.querySelector('.cx-nav')`)) { await sleep(400); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来');
    };
    const openDrawer = async () => {
      await ev(`XZ.openDrawer()`);
      await sleep(320);
    };
    /* 2026-11-20 晚：静音从「其他功能」首行搬到底栏图标排（TOOLS 第五枚），
       选择器跟着走 .dw-tool；data-k / aria-pressed / small / .fs-state 全没变。 */
    const mute = () => `document.querySelector('.dw-foot .dw-tool[data-k="mute"]')`;

    await nav();
    for (let i = 0; i < 40; i++) {
      if (await ev(`(()=>{var b=document.querySelector('.boot');return !b||getComputedStyle(b).display==='none'||getComputedStyle(b).opacity==='0'})()`)) break;
      await sleep(150);
    }

    console.log('\nA 侧边栏入口');
    await openDrawer();
    const toolOrder = await ev(`[].map.call(document.querySelectorAll('.dw-foot .dw-tool'),e=>e.dataset.k).join(',')`);
    ok('静音搬到底栏、免打扰排它后面（2026-11-21 六枚）', toolOrder === 'night,fullscreen,mute,dnd,notify,device', toolOrder);
    /* 2026-11-21 免打扰也搬进底栏后，「其他功能」首行回归字卡库（静音/免打扰都不在列表里）。 */
    ok('其他功能首行回归字卡库（静音与免打扰都在底栏）', await ev(`document.querySelector('.dw-grp .drawer-item').dataset.k`) === 'cards',
      await ev(`document.querySelector('.dw-grp .drawer-item').dataset.k`));
    ok('默认是关', await ev(`!XZ.sound.muted() && ${mute()}.getAttribute('aria-pressed')==='false'`));
    ok('副标题/状态字报当前关',
      (await ev(`${mute()}.querySelector('small').textContent`)).indexOf('当前关') > 0 &&
      (await ev(`${mute()}.querySelector('.fs-state').textContent`)) === '关');
    ok('底栏六枚钮（人已搬去顶栏，宽度够）', await ev(`document.querySelectorAll('.dw-foot .dw-tool').length`) === 6);
    ok('开关钮不吃触点音', await ev(`${mute()}.hasAttribute('data-tap-silent')`));
    await shot('_mute_off.png');

    console.log('\nB 点一下切到静音');
    await ev(`${mute()}.click()`);
    await sleep(260);
    ok('抽屉没被收起来', await ev(`!!document.querySelector('.drawer-ov')`));
    ok('aria-pressed 变 true', await ev(`${mute()}.getAttribute('aria-pressed')`) === 'true');
    ok('状态字与副标题跟着变',
      (await ev(`${mute()}.querySelector('.fs-state').textContent`)) === '开' &&
      (await ev(`${mute()}.querySelector('small').textContent`)).indexOf('当前开') > 0);
    ok('喇叭换成带叉那枚', await ev(`${mute()}.querySelectorAll('svg path').length`) === 2 &&
      (await ev(`${mute()}.querySelector('svg').outerHTML`)).indexOf('m15.2 9.5') > 0);
    ok('读屏名字改成取消静音', (await ev(`${mute()}.getAttribute('aria-label')`)) === '取消静音模式');
    ok('总闸与探针都认静音', await ev(`XZ.sound.muted()===true && XZ.sound.probe().muted===true`));
    ok('存档里落了 muted:true',
      await ev(`!!JSON.parse(localStorage.getItem('xuzika-v1')||'{}').settings && JSON.parse(localStorage.getItem('xuzika-v1')).settings.muted === true`));
    ok('消息音被拦下', await ev(`XZ.sound.play('partnerMsg')`) === false);
    ok('来电铃被拦下', await ev(`XZ.sound.ringStart()`) === false);
    await shot('_mute_on.png');

    console.log('\nC 刷新还在（音效档不动）');
    const onBefore = await ev(`XZ.sound.probe().on`);
    await nav();
    for (let i = 0; i < 40; i++) {
      if (await ev(`(()=>{var b=document.querySelector('.boot');return !b||getComputedStyle(b).display==='none'||getComputedStyle(b).opacity==='0'})()`)) break;
      await sleep(150);
    }
    await openDrawer();
    ok('刷新后开关仍显示开', await ev(`${mute()}.getAttribute('aria-pressed')`) === 'true');
    ok('刷新后总闸仍认静音', await ev(`XZ.sound.muted()`) === true);
    ok('各音效自己的开关没被改写', (await ev(`XZ.sound.probe().on`)) === onBefore, onBefore);

    console.log('\nD 再点一下恢复');
    await ev(`${mute()}.click()`);
    await sleep(220);
    ok('状态回关', await ev(`${mute()}.getAttribute('aria-pressed')`) === 'false');
    ok('总闸松开', await ev(`XZ.sound.muted()`) === false);
    ok('存档里落了 muted:false', await ev(`XZ.data.settings.muted === false`));
    ok('音效档仍原样', (await ev(`XZ.sound.probe().on`)) === onBefore);

    console.log('\nE 一起听音量跟着走');
    const tid = await ev(`(function(){var t=XZ.plAddLink('http://127.0.0.1:8766/__silent__.mp3','测试');return t&&t.id||''})()`);
    ok('测试曲目已入册', !!tid, tid);
    await ev(`XZ.plVol(70);XZ.plPlay(${JSON.stringify(tid)})`);
    await sleep(120);
    ok('未静音时按 70% 出声', Math.abs((await ev(`XZ.plPos().vol`)) - 0.7) < 0.01, String(await ev(`XZ.plPos().vol`)));
    await ev(`XZ.sound.setMuted(true)`);
    await sleep(120);
    ok('静音后音量压到 0', (await ev(`XZ.plPos().vol`)) === 0, String(await ev(`XZ.plPos().vol`)));
    ok('用户音量档没被抹掉', await ev(`XZ.plCfg().vol`) === 70);
    await ev(`XZ.sound.setMuted(false);XZ.plStopAll();XZ.plDel(${JSON.stringify(tid)})`);
    await sleep(120);
    ok('解除后音量回档', Math.abs((await ev(`XZ.plPos().vol`)) - 0.7) < 0.01, String(await ev(`XZ.plPos().vol`)));

    ok('无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n合计 PASS=' + pass + '  FAIL=' + fail);
  } catch (e) {
    fail++;
    console.error('\nERROR', e && e.stack || e);
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
