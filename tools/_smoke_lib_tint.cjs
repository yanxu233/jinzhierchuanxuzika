/* ===========================================================
   _smoke_lib_tint.cjs — 字卡库选中态必须是中性灰，不是暖棕
   （2026-12-04 用户圈「切换／主字卡／默认」：「我不是灰色的风格UI吗？
     圈起来地方是棕色的，非常丑啊。」）

   病根：书架版（muse-views.css 17301 段）把选中态写死成 #ddd9d1
   （R221 G217 B209，明显偏暖）＋ rgba(64,58,50,.16/.18) 暖边，
   和全站 v135 的 --tint 中性语言分家；段首注还写着「全部中性灰」。
   修法：整批收回 var(--tint)／var(--edge-strong)，part 态 color-mix 吃同一变量。

   跑法：node tools/_smoke_lib_tint.cjs（自起 8817 server）
   验什么：
     [A] 三处选中态 computed 底色 R≈G≈B（中性）
     [B] 反向对照——页面内注入旧 #ddd9d1，三处必须全部翻红（判据非空转）
     [C] 移除注入后恢复中性
     [D] night 档仍中性，且亮度明显下降（证明不是写死的浅色）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8817;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-libtint-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function rgbOf(s) {
  s = String(s || '').trim();
  let m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(s);
  if (m) return [Math.round(+m[1]), Math.round(+m[2]), Math.round(+m[3])];
  m = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(s);
  if (m) return [Math.round(+m[1] * 255), Math.round(+m[2] * 255), Math.round(+m[3] * 255)];
  m = /^oklab\(\s*([\d.+-]+\s+[\d.+-]+\s+[\d.+-]+)\)?/.exec(s);
  if (!m) m = /^oklab\(\s*([\d.+-]+)\s+([\d.+-]+)\s+([\d.+-]+)/.exec(s);
  if (m) {
    const parts = String(m[1]).split(/\s+/).map(Number);
    const Lp = parts[0], a = parts[1], b = parts[2];
    if (!isFinite(Lp)) return null;
    const l_ = Lp + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = Lp - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = Lp - 0.0894841775 * a - 1.2914855480 * b;
    const l = l_ * l_ * l_, mm = m_ * m_ * m_, ss = s_ * s_ * s_;
    const r = 4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * ss;
    const g = -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * ss;
    const bl = -0.0041960863 * l - 0.7034186147 * mm + 1.7076147010 * ss;
    const enc = v => {
      v = Math.max(0, Math.min(1, v));
      return Math.round((v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) * 255);
    };
    return [enc(r), enc(g), enc(bl)];
  }
  return null;
}
const spread = (c) => c ? Math.max(...c) - Math.min(...c) : -1;
const lum = (c) => c ? Math.round((c[0] + c[1] + c[2]) / 3) : -1;

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT_HTTP, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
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
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 200));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');

    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 100; i++) {
      const okc = await ev("typeof XZ==='object'&&!!document.querySelector('.view.cx')").catch(() => false);
      if (okc) break;
      await sleep(150);
    }
    /* 三层版（2026-12-27）：选中态抓三处仍吃 --tint 的——抽屉模式「切换/同时」、抽屉芯片、
       分类文字页签的下划线（分类不再是胶囊底；排序行已收进 ⋯）。抽屉模式段只在有自建抽屉时出现，先建一只。 */
    await ev(`(function(){ try { XZ.drawerNew('public', '甲'); } catch(e){} return 1; })()`);
    await ev(`XZ.go('cards'); 1`);
    for (let i = 0; i < 100; i++) {
      const okc = await ev("!!document.querySelector('#libCats') && !!document.querySelector('.lib-blist') && !!document.querySelector('.lib-dwmode button.on')").catch(() => false);
      if (okc) break;
      await sleep(150);
    }
    const diag = await ev(`(function(){
      return {
        hash:location.hash,
        lib:!!document.querySelector('.view.lib'),
        cats:!!document.querySelector('#libCats'),
        bodyLen:(document.querySelector('#libBody')||{}).innerHTML ? document.querySelector('#libBody').innerHTML.length : 0,
        modeOn:!!document.querySelector('.lib-dwmode button.on'),
        chipOn:!!document.querySelector('#libDwBar .lib-dw.on'),
        catOn:!!document.querySelector('#libCats button.on')
      };
    })()`);
    const ready = diag.modeOn && diag.chipOn && diag.catOn;
    ok('三处选中态都在 DOM 上（抽屉模式／抽屉芯片／分类下划线）', ready === true, JSON.stringify(diag));
    if (ready !== true) throw new Error('字卡库三层版未就绪，无法量色');

    const MEASURE = `(function(){
      function bg(sel){var e=document.querySelector(sel);return e?getComputedStyle(e).backgroundColor:null;}
      var catOn=document.querySelector('#libCats button.on');
      return {
        mode:bg('.lib-dwmode button.on'),
        chip:bg('#libDwBar .lib-dw.on'),
        cat:catOn?getComputedStyle(catOn,'::after').backgroundColor:null,
        tint:getComputedStyle(document.documentElement).getPropertyValue('--tint').trim()
      };
    })()`;
    const KEYS = ['mode', 'chip', 'cat'];

    /* [A] 出厂：三处均为中性灰（分类下划线吃 --text，也须中性） */
    const a = await ev(MEASURE);
    KEYS.forEach((k) => {
      const c = rgbOf(a[k]);
      ok('[A] ' + k + ' 中性灰（R≈G≈B）', spread(c) <= 2, a[k] + ' spread=' + spread(c));
    });
    ok('[A] 浅色档亮度落在中性淡灰区间', lum(rgbOf(a.mode)) >= 200 && lum(rgbOf(a.mode)) <= 245,
      a.mode + ' lum=' + lum(rgbOf(a.mode)) + ' tint=' + a.tint);

    /* [B] 反向对照：注入旧实现，判据必须翻红（否则量具空转） */
    await ev(`(function(){
      var s=document.createElement('style');s.id='__oldbrown';
      s.textContent='.lib-dwmode button.on,.lib-dwbar .lib-dw.on,#libCats button.on::after{background:#ddd9d1!important}';
      document.head.appendChild(s);return true;
    })()`);
    await sleep(250);
    const b = await ev(MEASURE);
    KEYS.forEach((k) => {
      const c = rgbOf(b[k]);
      ok('[B] 反向对照 ' + k + ' 翻红（旧棕被抓到）', c && spread(c) >= 8 && c[0] - c[2] >= 8,
        b[k] + ' spread=' + spread(c) + ' R-B=' + (c ? c[0] - c[2] : 'n/a'));
    });

    /* [C] 摘掉注入，恢复中性 */
    await ev(`(function(){var s=document.getElementById('__oldbrown');if(s)s.remove();return true;})()`);
    await sleep(250);
    const c = await ev(MEASURE);
    KEYS.forEach((k) => {
      const cc = rgbOf(c[k]);
      ok('[C] 移除注入后 ' + k + ' 回中性', spread(cc) <= 2, c[k] + ' spread=' + spread(cc));
    });

    /* [D] night 档：仍中性且 --tint 底亮度下降（分类下划线吃 --text，夜里反而变亮，只验中性） */
    await ev(`(function(){document.documentElement.setAttribute('data-theme','night');return true;})()`);
    await sleep(250);
    const d = await ev(MEASURE);
    KEYS.forEach((k) => {
      const cc = rgbOf(d[k]);
      ok('[D] night ' + k + ' 仍中性', spread(cc) <= 2, d[k] + ' spread=' + spread(cc));
    });
    ok('[D] night 亮度低于浅色档', lum(rgbOf(d.mode)) < lum(rgbOf(a.mode)) - 40,
      'light=' + lum(rgbOf(a.mode)) + ' night=' + lum(rgbOf(d.mode)) + ' tint=' + d.tint);
    await ev(`(function(){document.documentElement.removeAttribute('data-theme');return true;})()`);

    console.log('\n----------');
    console.log('PASS ' + pass + '  FAIL ' + fail);
  } catch (e) {
    console.error('PROBE ERROR: ' + e.message);
    fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
