/* ===========================================================
   _probe_device_panel.cjs — 「这台设备」面板（2026-11-20 晚）
   跑法：node tools/_probe_device_panel.cjs   （需 8766 已起 http.server）

   看四件事：
     A 抽屉：两组（其他功能 / 这一位），「这一位」里四行（聊天美化／横幅美化／主题与主色／装扮权限），
       底栏五枚图标钮、第五枚 data-k=device（不再是 perm）；
     B 点齿轮 → 「这台设备」页十一行（回复设置／音效／通话／MiniMax／屏幕适配／开屏图片／语言／
       存储／版本／导出／导入；安装到桌面那行 2026-11-22 按用户口径撤了），
       每行副标题都有字，版本那行报的是当前版本；
     C 点「音效设置」→ 那一层打开（标题「音效设置」），返回键回得去；
     D 屏幕适配从这一页进（2026-11-20 夜从抽屉「设置」格搬来）：抽屉里已无那一格。
   顺带截三张图到 _shots/_dv_*.png，肉眼对一遍排布。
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
const PROFILE = path.join(os.tmpdir(), 'xz-dvp-' + Date.now());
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
    '--disable-extensions', '--no-proxy-server',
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
    await nav();
    /* 开屏退场：等那层不再吃点击 */
    for (let i = 0; i < 40; i++) {
      if (await ev(`(()=>{var b=document.querySelector('.boot');return !b||getComputedStyle(b).display==='none'||getComputedStyle(b).opacity==='0'})()`)) break;
      await sleep(150);
    }

    console.log('\nA 抽屉结构');
    await ev(`XZ.openDrawer()`);
    await sleep(320);
    await shot('_dv_drawer.png');
    ok('抽屉只剩两组', await ev(`document.querySelectorAll('.dw-grp').length`) === 2,
      await ev(`[].map.call(document.querySelectorAll('.dw-gt'),e=>e.textContent).join(' / ')`));
    ok('「这一位」四行（聊天美化/横幅美化/主题与主色/装扮权限）',
      await ev(`[].map.call(document.querySelectorAll('.dw-grp')[1].querySelectorAll('.drawer-item'),e=>e.dataset.k).join(',')`) === 'beauty,fgbeauty,sitetheme,deco',
      await ev(`[].map.call(document.querySelectorAll('.dw-grp')[1].querySelectorAll('.drawer-item'),e=>e.dataset.k).join(',')`));
    ok('抽屉里没有「这台设备」组', await ev(`![].some.call(document.querySelectorAll('.dw-gt'),e=>e.textContent==='这台设备')`));
    ok('抽屉里没有「设置」那一格', await ev(`![].some.call(document.querySelectorAll('.dw-gt'),e=>e.textContent==='设置')`));
    ok('抽屉里没有音效设置那一行了', await ev(`!document.querySelector('.drawer-item[data-k="sound"]')`));
    ok('抽屉里没有屏幕适配那一行了', await ev(`!document.querySelector('.drawer-item[data-k="screen"]')`));
    ok('底栏七枚钮（免打扰、天气 2026-11-21 都进来了）', await ev(`document.querySelectorAll('.dw-foot .dw-tool').length`) === 7);
    ok('最右那枚＝这台设备（齿轮）', await ev(`!!document.querySelector('.dw-tool[data-k="device"]')`));
    ok('反向对照：齿轮不再挂 perm', await ev(`!document.querySelector('.dw-tool[data-k="perm"]')`));

    console.log('\nB 点齿轮 → 这台设备');
    await ev(`document.querySelector('.dw-tool[data-k="device"]').click()`);
    await sleep(360);
    ok('抽屉收起来了', await ev(`!document.querySelector('.drawer-ov')`));
    ok('面板标题＝这台设备', (await ev(`(document.querySelector('.sheet .sheet-hd b')||{}).textContent`)) === '这台设备');
    ok('十一行都在（安装到桌面 2026-11-22 已撤 · 开屏图片 2026-11-24 加）', await ev(`document.querySelectorAll('.dv-row').length`) === 11,
      await ev(`[].map.call(document.querySelectorAll('.dv-row'),e=>e.dataset.k).join(',')`));
    ok('顺序：回复/音效/通话/语音/屏幕/开屏图片/语言/存储/版本/导出/导入',
      await ev(`[].map.call(document.querySelectorAll('.dv-row'),e=>e.dataset.k).join(',')`) === 'ta,sound,callset,minimax,screen,bootpic,lang,storage,version,export,import');
    ok('每行都有副标题', await ev(`[].every.call(document.querySelectorAll('.dv-row small'),e=>e.textContent.trim().length>0)`));
    ok('版本那行报当前版本', (await ev(`document.querySelector('.dv-row[data-k="version"] small').textContent`)).indexOf('v' + await ev(`XZ.VERSION`)) === 0,
      await ev(`document.querySelector('.dv-row[data-k="version"] small').textContent`));
    ok('每行行尾有 ›', await ev(`document.querySelectorAll('.dv-row .dv-go').length`) === 11);
    await shot('_dv_panel.png');

    console.log('\nC 音效设置那一层');
    await ev(`document.querySelector('.dv-row[data-k="sound"]').click()`);
    await sleep(320);
    ok('打开音效设置', (await ev(`(document.querySelector('.sheet .sheet-hd b')||{}).textContent`)) === '音效设置');
    /* 音效设置 2026-11-21 入 v80 面板骨架：节＝一张 .pcard 卡，节题 .pcard-hd（旧 .sec-hd 退役） */
    ok('音效三节都在', await ev(`document.querySelectorAll('.sheet .pcard-hd').length`) >= 3,
      await ev(`document.querySelectorAll('.sheet .pcard-hd').length`));
    await shot('_dv_sound.png');
    await ev(`XZ.closeSheet()`);

    console.log('\nD 屏幕适配（2026-11-20 夜从抽屉「设置」那一格搬进这台设备）');
    await ev(`XZ.openDrawer()`);
    await sleep(280);
    ok('抽屉里已无「设置」那一格',
      await ev(`![].some.call(document.querySelectorAll('.dw-gt'),e=>e.textContent==='设置')`));
    await ev(`document.querySelector('.dw-tool[data-k="device"]').click()`);
    await sleep(320);
    await ev(`document.querySelector('.dv-row[data-k="screen"]').click()`);
    await sleep(360);
    ok('打开的是「屏幕适配」整页', (await ev(`(document.querySelector('.sheet-full .sheet-hd b')||{}).textContent`)) === '屏幕适配');
    ok('两根滑杆＋隐藏开关都在',
      await ev(`!!document.querySelector('#sfTop') && !!document.querySelector('#sfPan') && !!document.querySelector('#sfHide')`));
    await ev(`XZ.closeSheet()`);
    await sleep(220);
    /* 回复设置仍从这册第一行进（2026-11-20 晚十四改），抽屉里那行已删。 */
    await ev(`XZ.openDrawer()`);
    await sleep(260);
    ok('反向对照：抽屉里已无回复设置行', await ev(`!document.querySelector('.drawer-item[data-k="perm"]')`));
    await ev(`document.querySelector('.dw-tool[data-k="device"]').click()`);
    await sleep(320);
    await ev(`document.querySelector('.dv-row[data-k="ta"]').click()`);
    await sleep(360);
    ok('从这册第一行打开的还是「回复设置」整页', (await ev(`(document.querySelector('.sheet-full .sheet-hd b')||{}).textContent`)) === '回复设置');
    ok('行数与权限中心一致（26 行）', await ev(`document.querySelectorAll('.ta-row').length`) === 26,
      await ev(`document.querySelectorAll('.ta-row').length`));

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
