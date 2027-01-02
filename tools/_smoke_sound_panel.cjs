/* ===========================================================
   _smoke_sound_panel.cjs — 音效设置与通话铃声：改名 + 页签式重排（2026-12-16）
   用户：「音效设置改名为 音效设置与通话铃声 并且这个页面里的ui布局也需要重新设计」。

   守这些：
     ① 源码：抽屉行 / 面板标题 / 功能清单 / 英文词条都换成新名字；CSS v450 在位；
     ② 面板标题是「音效设置与通话铃声」，顶部四枚页签（消息音效/通话铃声/按钮音效/互动音效）；
     ③ 默认第一栏摊开，其余 hidden；真点页签切换 on / aria-selected / hidden，DOM 不重画；
     ④ 切到按钮音效：滑杆仍铺满卡宽；切到互动音效：四类各一枚行尾试听，点试听真响；
     ⑤ 四栏节点都在 DOM 里（切走的不删）；零控制台异常。
   跑法：node tools/_smoke_sound_panel.cjs
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-sndpanel-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
const en = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');

console.log('\n[0] 源码');
ok('抽屉行用统一短名「音效与铃声」', /k: 'sound', ic: DI\.sound, name: '音效与铃声'/.test(app));
ok('面板标题仍是全名「音效设置与通话铃声」', /XZ\.sheet\('音效设置与通话铃声', body/.test(app));
ok('功能清单名字同步成短名「音效与铃声」', /id: 'sound',\s+g: 'tool',\s+name: '音效与铃声'/.test(core));
ok('英文词条有对应翻译', /'音效与铃声': 'Sounds & ringtones'/.test(en) && /'音效设置与通话铃声': 'Sounds & ringtones'/.test(en));
ok('CSS v447 段在位（页签 / 隐藏栏 / 音色操作分行）',
  /v450 · 音效设置与通话铃声/.test(css) && /\.snd-tabs\{/.test(css) &&
  /\.snd-pane\[hidden\],\.snd-pane\.is-off\{display:none!important\}/.test(css) &&
  /\.snd-chips\{/.test(css) && /\.snd-acts\{/.test(css));
ok('四栏页签定义齐（msg/ring/tap/multi）',
  /tab: 'msg', n: '消息音效'/.test(app) && /tab: 'ring', n: '通话铃声'/.test(app) &&
  /tab: 'tap', n: '按钮音效'/.test(app) && /tab: 'multi', n: '互动音效'/.test(app));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm' };

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || !p) p = '/index.html';
    const fp = path.join(ROOT, p);
    fs.readFile(fp, (e, b) => {
      if (e) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
      res.end(b);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  const errs = [];
  try {
    let list = null;
    for (let i = 0; i < 80; i++) {
      try {
        const portFile = path.join(PROFILE, 'DevToolsActivePort');
        if (fs.existsSync(portFile)) {
          const dp = Number(fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0]) || 0;
          if (dp) {
            const res = await fetch('http://127.0.0.1:' + dp + '/json/list');
            list = await res.json();
            if (list && list.length) break;
          }
        }
      } catch (e) {}
      await sleep(250);
    }
    ws = new WebSocket((list || []).find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text);
      else if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errs.push((m.params.args || []).map((a) => a.value || a.description || '').join(' '));
      }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (x) => {
      const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error('EVAL ERR ' + JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 80; i++) {
      if (await ev(`!!(window.XZ && XZ.data && XZ.sound && XZ.openSoundSettings) && !!document.body.dataset.view`)) break;
      await sleep(150);
    }
    await ev(`try { XZ.splash.hide(); } catch (e) {}; true`);
    await sleep(600);

    console.log('\n[1] 面板与页签');
    await ev(`XZ.openSoundSettings(); true`);
    await sleep(320);
    const init = JSON.parse(await ev(`JSON.stringify((function(){
      return {
        title: (document.querySelector('.ov .sheet-hd b') || {}).textContent || '',
        tabs: [].map.call(document.querySelectorAll('.ov .snd-tabs [data-stab]'), function(b){ return b.textContent; }).join(','),
        on: (document.querySelector('.ov .snd-tabs [data-stab].on') || {dataset:{}}).dataset.stab || '',
        panes: [].map.call(document.querySelectorAll('.ov [data-stabpane]'), function(p){
          return p.dataset.stabpane + ':' + (p.hidden ? 'h' : 'v'); }).join(','),
        cards: document.querySelectorAll('.ov [data-card]').length,
        chips: document.querySelectorAll('.ov .snd-chips > button').length,
        acts: document.querySelectorAll('.ov .snd-acts > button').length
      };
    })())`));
    ok('标题是「音效设置与通话铃声」', init.title === '音效设置与通话铃声', init.title);
    ok('四枚页签按顺序：消息音效/通话铃声/按钮音效/互动音效', init.tabs === '消息音效,通话铃声,按钮音效,互动音效', init.tabs);
    ok('默认落第一栏：消息音效可见，其余三栏 hidden', init.on === 'msg' && init.panes === 'msg:v,ring:h,tap:h,multi:h', init);
    ok('四栏十四档都在 DOM 里（隐藏不删）', init.cards === 14, init.cards);
    ok('音色胶囊与操作钮分两行（.snd-chips / .snd-acts）', init.chips >= 6 && init.acts >= 4, { chips: init.chips, acts: init.acts });

    console.log('\n[2] 点页签切换');
    const clk = async (k) => {
      await ev(`document.querySelector('.ov .snd-tabs [data-stab="${k}"]').click(); true`);
      await sleep(220);
      return JSON.parse(await ev(`JSON.stringify((function(){
        var on = document.querySelector('.ov .snd-tabs [data-stab].on');
        var vis = [].filter.call(document.querySelectorAll('.ov [data-stabpane]'), function(p){ return !p.hidden; });
        return { on: on && on.dataset.stab, aria: on && on.getAttribute('aria-selected'),
          vis: vis.map(function(p){ return p.dataset.stabpane; }).join(','),
          cards: document.querySelectorAll('.ov [data-card]').length };
      })())`));
    };
    let r = await clk('ring');
    ok('点通话铃声：只通话铃声栏露出', r.on === 'ring' && r.vis === 'ring' && r.aria === 'true', r);
    r = await clk('tap');
    ok('点按钮音效：只按钮音效栏露出', r.on === 'tap' && r.vis === 'tap', r);
    const geo = JSON.parse(await ev(`JSON.stringify((function(){
      var el = document.querySelector('#sndVol-tap'); if (!el) return null;
      var a = el.getBoundingClientRect(), c = el.closest('.snd-card').getBoundingClientRect();
      return { w: Math.round(a.width), cw: Math.round(c.width), h: Math.round(a.height) };
    })())`));
    ok('按钮音效栏里滑杆仍铺满卡宽、可点 ≥20px', geo && geo.w >= geo.cw - 2 && geo.h >= 20, geo);
    r = await clk('multi');
    ok('点互动音效：九类同在一栏、切走不删节点', r.on === 'multi' && r.vis === 'multi' && r.cards === 14, r);
    const multi = JSON.parse(await ev(`JSON.stringify((function(){
      var ks = ['cardSearch','paper','bubble','kiss','spirit','calm','wxTouch','rua','knock'];
      return { cards: document.querySelectorAll('[data-sec="snd-multi"] .snd-card').length,
        peek: ks.filter(function(k){ return !!document.querySelector('[data-card="'+k+'"] .snd-peek'); }).length };
    })())`));
    ok('互动音效九类各有一枚行尾「试听」小钮', multi.cards === 9 && multi.peek === 9, multi);

    /* 真点一枚试听：spy 一下 knock 被叫到 */
    const spy = await ev(`(function(){
      window.__pk = 0; var o = XZ.sound.knock;
      XZ.sound.knock = function(){ window.__pk++; return true; };
      var b = document.querySelector('[data-card="knock"] .snd-peek'); b && b.click();
      XZ.sound.knock = o;
      return { has: !!b, n: window.__pk };
    })()`);
    ok('点「敲门声」行尾试听真调到 XZ.sound.knock', spy.has === true && spy.n === 1, spy);

    ok('控制台无异常', (errs.filter((e) => !/favicon|net::ERR/i.test(String(e)))).length === 0, errs.slice(0, 3));
    console.log('\n合计 ' + pass + '/' + (pass + fail) + '（FAIL ' + fail + '）');
    process.exitCode = fail ? 1 : 0;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { srv.close(); } catch (e) {}
  }
})().catch((e) => { console.error(e); process.exit(1); });
