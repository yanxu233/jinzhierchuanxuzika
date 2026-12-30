/* ===========================================================
   _smoke_notify_tabs.cjs — 【消息提醒】顶层页签 + 整页弹层顶部不再透出旧页（2026-12-08）
   跑法：node tools/_smoke_notify_tabs.cjs （自起随机端口 + 无头 Chrome；支持 XZ_SERVE=dist）

   用户两句：
     ① 「侧边栏的【消息提醒】里没有设计顶部 tag 把功能分类和排版布局分好」
        → 三张卡切成三段：后台保活 / 系统通知 / 前台弹窗（XZ.sectionSeg）
     ② 「为什么打开【消息提醒】页面，apk 顶部栏会闪屏」
        → 整页弹层从 translateY(26px) 滑上来那 260ms，屏幕最上面 26px 是
          `.ov-full` 自己（原来是 --scrim 42% 深色）＋ `.sheet` 的向上投影，
          底下正是聊天页顶栏 ⇒ 把 .ov-full 底色换成 --bg、去掉 .sheet-full 的投影。

   守这些：
     A 静态：sectionSeg 接线（key/headSel/三段）＋ v419 / v420 两条 CSS
     B 面板：段条三枚、默认只开保活、点「系统通知」「前台弹窗」各切一段
     C 吸顶：滚下去条钉在 .sheet-bd 顶上（top=-8px 补齐内距）、切段回顶
     D 顶部：`.ov-full` 不透明（== .sheet-full 的底色）、`.sheet-full` 没有投影
     E 零异常
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-notify-tabs-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const src = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const appSrc = src('js/app.js');
const cssSrc = src('css/muse-views.css');

console.log('[A] 静态接线');
const notifyStart = appSrc.indexOf('XZ.openNotifySettings = function');
const notifyBody = appSrc.slice(notifyStart, notifyStart + 28000);
ok('消息提醒面板里有分段接线（key=notify-panel、headSel=.pcard-hd）',
  /XZ\.sectionSeg\(bd,\s*\{/.test(notifyBody) && /key: 'notify-panel'/.test(notifyBody) &&
  /headSel: '\.pcard-hd'/.test(notifyBody));
ok('三段＝后台保活 / 后台通知（APK＝系统通知）/ 前台弹窗',
  /n: '后台保活', heads: \['后台保活'\]/.test(notifyBody) &&
  /n: nativeNotify \? '系统通知' : '后台通知'/.test(notifyBody) &&
  /heads: \[nativeNotify \? '系统通知（切后台）' : '浏览器后台通知弹窗'\]/.test(notifyBody) &&
  /n: '前台弹窗', heads: \['桌面前台弹窗'\]/.test(notifyBody));
ok('切段时把弹层滚回顶上（弹层没有 .vbody）',
  /closest\('\.sheet-bd'\)/.test(notifyBody) && /scrollTop = 0/.test(notifyBody));
ok('v419：.ov-full 底色不透明、.sheet-full 去投影',
  /v419 · 整页弹层顶部那一条不再透出旧页/.test(cssSrc) &&
  /\.ov-full\{background:var\(--bg\)\}/.test(cssSrc) &&
  /\.sheet-full\{box-shadow:none\}/.test(cssSrc));
ok('v420：弹层里的分段条补齐 .sheet-bd 的 8px 上内距',
  /v420 · 弹层里的分段条吸顶/.test(cssSrc) &&
  /\.sheet-bd > \.pg-bar\{top:-8px;margin-top:-8px;padding-top:8px\}/.test(cssSrc));
ok('三张卡仍是原来的口（id 一个没改）',
  /id="stKeep"/.test(notifyBody) && /id="stBgNotify"/.test(notifyBody) && /id="stDeskPop"/.test(notifyBody));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((new URL(req.url, 'http://x')).pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(SERVE, p), (e, b) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b);
  });
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = +fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) {} if (!dp) await sleep(150); }
    const gj = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let list; for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pg = list.find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const waits = new Map();
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') exceptions.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text));
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') exceptions.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    };
    const send = (m, p) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
    const ev = async x => {
      const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result && r.result.result.value;
    };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html#/home' });
    for (let i = 0; i < 60; i++) { const got = await ev("typeof XZ==='object' && !!XZ.data && !!document.querySelector('.cx')"); if (got) break; await sleep(200); }
    await sleep(900);
    /* 23:00 后首次打开会弹夜间免打扰询问（.confirm），先摘掉免得盖住页签与顶部命中测试。 */
    await ev("(function(){var n=document.querySelector('.confirm [data-r=\"off\"]'); if(n)n.click(); return 1;})()");
    await sleep(150);

    console.log('\n[B] 面板：段条与切段');
    await ev("XZ.openNotifySettings()");
    await sleep(600);
    const b1 = await ev(`(function(){
      var bar=document.querySelector('.sheet-bd > .pg-bar[data-xzseg="notify-panel"]');
      var btns=bar?[].slice.call(bar.querySelectorAll('[data-pseg]')):[];
      var sh=document.querySelector('.sheet-full');
      var segs=[].slice.call(document.querySelectorAll('.sheet-bd > .pg-seg[data-pseg-body]'));
      return {
        bar: !!bar,
        labels: btns.map(function(b){return b.textContent;}).join('|'),
        on: btns.filter(function(b){return b.classList.contains('on');}).map(function(b){return b.dataset.pseg;}).join(','),
        segs: segs.map(function(s){return s.getAttribute('data-pseg-body')+(s.hidden?':hidden':':shown');}).join(','),
        top: sh?sh.getBoundingClientRect().top:null
      };
    })()`);
    ok('段条在、三枚页签＝后台保活|后台通知|前台弹窗（浏览器端）', b1.bar && b1.labels === '后台保活|后台通知|前台弹窗', b1.labels);
    ok('三段都切出来了，默认只开「保活」', b1.segs === 'keep:shown,bg:hidden,desk:hidden', b1.segs);
    ok('页签条在弹层最上面（开层后 .sheet-full 已落位）', b1.top === 0, b1.top);

    const vis = () => ev(`(function(){
      function on(id){ var n=document.getElementById(id); if(!n) return false;
        var s=n.closest('[data-pseg-body]'); return !!s && !s.hidden; }
      return { keep:on('stKeep'), bg:on('stBgNotify'), desk:on('stDeskPop') };
    })()`);
    const v1 = await vis();
    ok('默认看得见「开启后台保活」，另两张卡不在屏上', v1.keep && !v1.bg && !v1.desk, v1);

    const clickSeg = k => ev(`(function(){
      var b=document.querySelector('.sheet-bd > .pg-bar [data-pseg="${k}"]'); if(!b) return false; b.click(); return true;
    })()`);
    await clickSeg('bg'); await sleep(180);
    const v2 = await vis();
    ok('点「后台通知」：那张卡出来，保活卡收起', v2.bg && !v2.keep && !v2.desk, v2);
    await clickSeg('desk'); await sleep(180);
    const v3 = await vis();
    ok('点「前台弹窗」：换成横幅那一张卡', v3.desk && !v3.keep && !v3.bg, v3);

    console.log('\n[C] 吸顶与切段回顶');
    await clickSeg('bg'); await sleep(180);
    const c1 = await ev(`(function(){
      var bd=document.querySelector('.sheet-bd');
      /* 这一屏的内容不够长、滚不动：在**当前段**尾巴塞一块 600px 的砖（只挂在这一段里，
         切段后它跟着那段一起藏起来，不影响后面的判据）。 */
      var seg=bd.querySelector('.pg-seg[data-pseg-body]:not([hidden])');
      if(seg && !seg.querySelector('.smoke-spacer')){
        var sp=document.createElement('div'); sp.className='smoke-spacer'; sp.style.height='600px'; seg.appendChild(sp);
      }
      bd.scrollTop = bd.scrollHeight;
      var bar=document.querySelector('.sheet-bd > .pg-bar');
      var cs=getComputedStyle(bar);
      return { pos:cs.position, top:cs.top, gap: Math.round(bar.getBoundingClientRect().top - bd.getBoundingClientRect().top), scroll:bd.scrollTop };
    })()`);
    ok('滚到底：段条钉住（position=sticky、top=-8px）', c1.pos === 'sticky' && c1.top === '-8px', c1);
    ok('钉住时条顶与滚动口齐平（顶到 0，没有 8px 缝）', Math.abs(c1.gap) <= 1, c1);
    const c2 = await ev(`(function(){
      var b=document.querySelector('.sheet-bd > .pg-bar [data-pseg="keep"]'); if(!b) return null;
      b.click();
      return document.querySelector('.sheet-bd').scrollTop;
    })()`);
    ok('切段把弹层滚回顶上', c2 === 0, c2);

    console.log('\n[D] 打开时顶部那一条不再透出旧页');
    const d1 = await ev(`(function(){
      var ov=document.querySelector('.ov-full');
      var sh=document.querySelector('.sheet-full');
      return {
        ovBg: ov?getComputedStyle(ov).backgroundColor:'',
        shBg: sh?getComputedStyle(sh).backgroundColor:'',
        shShadow: sh?getComputedStyle(sh).boxShadow:''
      };
    })()`);
    ok('段条守护的整页层：.ov-full 与 .sheet-full 同底色（不再透出旧页）',
      !!d1.ovBg && d1.ovBg === d1.shBg, d1);
    ok('.sheet-full 不再带向上投影（顶部那道黑影没了）', d1.shShadow === 'none', d1.shShadow);
    const d2 = await ev(`(function(){
      var sh=document.querySelector('.sheet-full');
      sh.style.animation='none';
      sh.style.transform='translateY(26px)';
      var at=document.elementFromPoint(innerWidth/2, 8);
      var bg=at?getComputedStyle(at).backgroundColor:'';
      sh.style.transform=''; sh.style.animation='';
      return { at: at?(at.className||at.tagName):'', bg:bg };
    })()`);
    ok('把层顶在 26px 那一档：屏幕最上面命中的是不透明纸色（不是聊天页顶栏）',
      /ov/.test(d2.at) && d2.bg !== 'rgba(0, 0, 0, 0)' && d2.bg === d1.shBg, d2);

    await ev("XZ.closeSheet()");
    console.log('\n[E] 收尾');
    ok('全程无控制台异常', exceptions.length === 0, exceptions.slice(0, 3));
  } catch (e) {
    fail++; console.log('  ✗ runner: ' + (e && e.message));
    if (exceptions.length) console.log('  console: ' + exceptions.slice(0, 5).join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n' + (fail ? 'FAILED ' + fail : 'ALL PASS ' + (pass + fail)));
  process.exit(fail ? 1 : 0);
})();
