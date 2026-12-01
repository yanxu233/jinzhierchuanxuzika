/* ===========================================================
   _smoke_mobile_meta_font.cjs — 移动 meta + 小字可读性（2026-11-19）
   跑法：先 python -m http.server 8766，再 node tools/_smoke_mobile_meta_font.cjs

   A meta：iOS/Android 四枚齐全、apple-touch-icon 指 PNG、HTML 与 manifest 的
     theme-color 首帧一致；status-bar-style 随主题亮度切 default/black-translucent。
   B 字号：原先 8~9px 的元信息抬到 11px（用临时节点量计算样式，不依赖页面状态）。
     反向对照＝注入 font-size:9px!important 后量具必须翻红，撤掉恢复。

   ⚠ finally 自清 PROFILE，别再攒临时目录把 C 盘塞满。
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
const PROFILE = path.join(os.tmpdir(), 'xz-mf-' + Date.now());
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
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    const nav = async () => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_ms=' + token + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && !!document.querySelector('.cx-nav')`)) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来');
    };
    await nav();

    console.log('\nA 移动 meta');
    ok('iOS 全屏壳 meta 有', await ev(`document.querySelector('meta[name="apple-mobile-web-app-capable"]').content === 'yes'`));
    ok('iOS 主屏幕标题有', await ev(`document.querySelector('meta[name="apple-mobile-web-app-title"]').content === '序字卡'`));
    ok('iOS 状态栏样式 meta 有', await ev(`!!document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')`));
    ok('Android 全屏壳 meta 有', await ev(`document.querySelector('meta[name="mobile-web-app-capable"]').content === 'yes'`));
    ok('关掉电话号自动识别', await ev(`document.querySelector('meta[name="format-detection"]').content === 'telephone=no'`));
    ok('apple-touch-icon 指 PNG', await ev(`/icon-192\\.png$/.test(document.querySelector('link[rel="apple-touch-icon"]').getAttribute('href'))`));
    /* 比的是「源文件首帧」——运行时 syncThemeColor 会按当前 --bg 覆盖 meta，
       拿运行值去比必然不等（季节层还会再压一档），那不是缺陷。 */
    const theme = await ev(`Promise.all([fetch('manifest.json').then(r=>r.json()),fetch('index.html').then(r=>r.text())]).then(function(a){
      var m=a[0].theme_color, h=(a[1].match(/<meta name="theme-color" content="([^"]+)"/)||[])[1];
      return {m:m,h:h};
    })`);
    ok('HTML 与 manifest 主题色首帧一致', theme && theme.m === theme.h, JSON.stringify(theme));
    ok('白天状态栏是黑字档', await ev(`document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]').content === 'default'`));
    /* 切夜：--bg 变深，状态栏要翻成白字档；切回验证可逆。 */
    await ev(`XZ.toggleNight()`);
    await sleep(60);
    ok('夜间状态栏翻白字档', await ev(`document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]').content === 'black-translucent'`));
    ok('夜间 theme-color 跟 --bg 走', await ev(`(()=>{var b=getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();return document.querySelector('meta[name="theme-color"]').content===b})()`));
    await ev(`XZ.toggleNight()`);
    await sleep(60);
    ok('切回白天恢复黑字档', await ev(`document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]').content === 'default'`));

    console.log('\nB 小字可读性');
    /* 用临时节点量计算样式：不依赖当前在哪个页面，避免量到隐藏页。 */
    /* 只列原本 8~9px 的那批，且每个案例明确指定要量的节点——
       ⚠ 别用 lastElementChild 猜：<div class="lib-cats"><button><i>x</i></button></div>
       的 lastElementChild 是 button（10px），会量错成没抬。 */
    await ev(`window.__fontProbe = function(){
      var cases = [
        ['信箱时间','<div class="mail-row"><time>x</time></div>','time'],
        ['联系人页签','<div class="pf-tab"><span>x</span></div>','span'],
        ['动态卡头','<div class="daily"><div class="hd">x</div></div>','.hd'],
        ['分类计数','<div class="lib-cats"><button><i>x</i></button></div>','i'],
        ['通话时长','<span class="cm-time">x</span>','.cm-time'],
        ['字卡库分类数','<div class="stk-cats"><button><i>x</i></button></div>','i'],
        ['抽屉今日一句','<div class="drawer-daily"><b>x</b></div>','b'],
        ['TimeLine 日期','<div class="lt-today-hd"><time>x</time></div>','time']
      ];
      return cases.map(function(c){
        var d=document.createElement('div');d.innerHTML=c[1];document.body.appendChild(d);
        var el=d.querySelector(c[2]);
        var v=el?parseFloat(getComputedStyle(el).fontSize):-1;d.remove();
        return {n:c[0],v:v};
      });
    }`);
    const fonts = await ev(`window.__fontProbe()`);
    ok('8~9px 那批已抬到 11px', fonts && fonts.every(f => f.v >= 11), fonts.map(f => f.n + '=' + f.v).join(' '));
    /* 反向对照：把字号按旧值盖回去，量具必须翻红；撤掉恢复。 */
    await ev(`(()=>{var s=document.createElement('style');s.id='xz-font-old';
      s.textContent='.mail-row time,.pf-tab span,.daily .hd,.lib-cats button i,.cm-time,.stk-cats button i,.drawer-daily b,.lt-today-hd time{font-size:9px!important}';
      document.head.appendChild(s)})()`);
    const old = await ev(`window.__fontProbe()`);
    ok('反向对照：盖回旧字号量具判不合格', old && old.every(f => f.v < 11), old.map(f => f.n + '=' + f.v).join(' '));
    await ev(`document.getElementById('xz-font-old').remove()`);
    const back = await ev(`window.__fontProbe()`);
    ok('撤掉覆盖后恢复 11px', back && back.every(f => f.v >= 11));

    ok('无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n合计 PASS=' + pass + '  FAIL=' + fail);
  } catch (e) {
    fail++;
    console.error('\nERROR', e && e.stack || e);
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { if (chrome) chrome.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
