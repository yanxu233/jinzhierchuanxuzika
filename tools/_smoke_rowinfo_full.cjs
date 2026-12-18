/* ===========================================================
   _smoke_rowinfo_full.cjs — 抽屉行尾小信息不再截字 ＋ 全站截字巡查
   跑法：node tools/_smoke_rowinfo_full.cjs（自起 8871 server）

   病（2026-12-04 用户圈图，荣耀 50 · Edge，其他机型同样出现）：
   抽屉「监视」行尾那枚动态小字（.dw-rowinfo，v118）写死了
   max-width:120px + nowrap + ellipsis，「新 · N 位全天在看 · M 位正在翻看」
   一超过 120px 就被裁成「…」。不是哪台设备的毛病——任何机型、
   系统字体一放大都更早触发。根修就地处方（不追加覆盖层）。

   量这些：
   A 静态：css 里 .dw-rowinfo 基规则不再有 max-width:120px / text-overflow；
     v289 的 position:static 守卫块还在（别改回 absolute）。
   B 运行期（430×920 真开抽屉）：
     b1 监视行的行尾小字存在；
     b2 计算样式：nowrap 照留、max-width none、overflow 可见、仍在流里（static）；
     b3 渲染宽 ＝ 同样式克隆的自然宽（差 ≤1px）⇒ 一字不少；
     b4 行尾小字与左侧副标盒子不重叠（v289 那课的反向断言）；
     b5 抽屉列表里**每一枚**行尾小字都过 b2/b3；
   C 反向对照：给行尾小字现场加回 max-width+ellipsis 截字 → b3 的判据必须翻红
     （证明这套量具真能抓住截断，不是恒绿），量完撤掉。
   D 全站截字巡查（报告）：home/profile/watch/feats/box 五条路由，
     收集「computed ellipsis 且真截断（scrollWidth>clientWidth+1）」的元素清单，
     逐条打印（预览类截断是有意设计，只报告不断言）；
     断言：.dw-rowinfo 不出现在任何一页的截断清单里。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8871;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-rowinfo-' + Date.now());
const VW = Number(process.env.RI_VW) || 430, VH = Number(process.env.RI_VH) || 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

/* ---- A. 静态：css 源码 ---- */
function cssChecks() {
  const css = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');
  const m = css.match(/\.dw-rowinfo\{[^}]*\}/);
  ok('A1  .dw-rowinfo 基规则存在', !!m);
  if (m) {
    const rule = m[0];
    ok('A2  基规则不再有 max-width:120px', rule.indexOf('max-width:120px') < 0, rule.slice(0, 80));
    ok('A3  基规则不再有 text-overflow 裁尾', rule.indexOf('text-overflow') < 0);
    ok('A4  nowrap 照留（行尾小字始终一行）', rule.indexOf('white-space:nowrap') >= 0);
    ok('A5  仍在流里（flex:0 0 auto，非 absolute）', rule.indexOf('flex:0 0 auto') >= 0 && rule.indexOf('absolute') < 0);
  }
  ok('A6  v289 守卫块还在（position:static 别拆）', css.indexOf('position:static;transform:none') >= 0);
}

(async () => {
  cssChecks();
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'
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
    const page = (list || []).find(t => t.type === 'page' && new RegExp('127\\.0\\.0\\.1:' + PORT_HTTP).test(t.url || '')) ||
      (list || []).find(t => t.type === 'page');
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
      if (r.error) throw new Error('CDP ' + JSON.stringify(r.error) + ' :: ' + expr.slice(0, 90));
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
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) { await sleep(400); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    /* 共用判据：一枚行尾小字「没截字」⇒ 渲染宽与同样式克隆的自然宽一致 */
    const measureOne = (el) => `(function(){
      var e = arguments.length ? null : null;
      var t = ${el};
      if (!t) return null;
      var cs = getComputedStyle(t);
      var c = t.cloneNode(true);
      c.style.maxWidth = 'none'; c.style.overflow = 'visible'; c.style.textOverflow = 'clip';
      c.style.position = 'absolute'; c.style.visibility = 'hidden';
      t.parentNode.appendChild(c);
      var nat = c.getBoundingClientRect().width;
      c.parentNode.removeChild(c);
      var r = t.getBoundingClientRect();
      return {
        text: t.textContent, w: r.width, nat: nat,
        ws: cs.whiteSpace, mw: cs.maxWidth, ov: cs.overflowX, to: cs.textOverflow, pos: cs.position,
        left: r.left, right: r.right
      };
    })()`;

    await nav('#/home');

    /* ---- B. 运行期：开抽屉量行尾小字 ---- */
    await ev(`XZ.openDrawer(); 1`); await sleep(450);

    const watchInfo = await ev(measureOne(`document.querySelector('.drawer-item[data-k="watch"] .dw-rowinfo')`));
    ok('b1  监视行行尾小字存在', !!watchInfo, watchInfo ? JSON.stringify(watchInfo.text) : 'missing');
    if (watchInfo) {
      ok('b2  样式：nowrap／max-width none／overflow 可见／static',
        watchInfo.ws === 'nowrap' && watchInfo.mw === 'none' && watchInfo.ov === 'visible' && watchInfo.pos === 'static',
        'ws=' + watchInfo.ws + ' mw=' + watchInfo.mw + ' ov=' + watchInfo.ov + ' pos=' + watchInfo.pos);
      ok('b3  渲染宽＝自然宽（一字不少）', Math.abs(watchInfo.w - watchInfo.nat) <= 1,
        'w=' + watchInfo.w.toFixed(1) + ' nat=' + watchInfo.nat.toFixed(1));
    }

    const allInfo = await ev(`(function(){
      var out = [];
      [].slice.call(document.querySelectorAll('.drawer-list .dw-rowinfo')).forEach(function(t){
        var cs = getComputedStyle(t);
        var c = t.cloneNode(true);
        c.style.maxWidth='none'; c.style.overflow='visible'; c.style.textOverflow='clip';
        c.style.position='absolute'; c.style.visibility='hidden';
        t.parentNode.appendChild(c);
        var nat = c.getBoundingClientRect().width; c.parentNode.removeChild(c);
        var r = t.getBoundingClientRect();
        var dl = t.parentNode.querySelector('.dl');
        var dlR = dl ? dl.getBoundingClientRect() : null;
        out.push({ k: t.closest('.drawer-item').getAttribute('data-k'),
          text: t.textContent, w: r.width, nat: nat,
          ws: cs.whiteSpace, mw: cs.maxWidth, ov: cs.overflowX, pos: cs.position,
          dlRight: dlR ? dlR.right : -1, left: r.left });
      });
      return out;
    })()`);
    ok('b5a  抽屉里至少监视行带着行尾小字（新档里其余行的账都是空，不出是正常）',
      Array.isArray(allInfo) && allInfo.some(x => x.k === 'watch'),
      'n=' + (allInfo || []).length);
    ok('b5b  每一枚：nowrap／max-width none／overflow 可见／static／渲染宽＝自然宽',
      Array.isArray(allInfo) && allInfo.every(x => x.ws === 'nowrap' && x.mw === 'none' &&
        x.ov === 'visible' && x.pos === 'static' && Math.abs(x.w - x.nat) <= 1),
      JSON.stringify((allInfo || []).map(x => x.k + ':' + x.mw + '/' + Math.round(x.w) + '/' + Math.round(x.nat))));
    ok('b4  行尾小字与左侧副标盒子不重叠',
      Array.isArray(allInfo) && allInfo.every(x => x.left >= x.dlRight - 1),
      JSON.stringify((allInfo || []).map(x => x.k + ':gap=' + Math.round(x.left - x.dlRight))));

    /* ---- C. 反向对照：现场加回截字，判据必须翻红 ---- */
    await ev(`(function(){
      var t = document.querySelector('.drawer-item[data-k="watch"] .dw-rowinfo');
      t.style.maxWidth = '30px'; t.style.overflow = 'hidden'; t.style.textOverflow = 'ellipsis';
      return 1;
    })()`);
    const cut = await ev(measureOne(`document.querySelector('.drawer-item[data-k="watch"] .dw-rowinfo')`));
    ok('c1  反向对照：加回宽帽后判据真能抓到截断',
      !!cut && Math.abs(cut.w - cut.nat) > 1 && cut.ov === 'hidden',
      'w=' + (cut ? cut.w.toFixed(1) : '-') + ' nat=' + (cut ? cut.nat.toFixed(1) : '-'));
    await ev(`(function(){
      var t = document.querySelector('.drawer-item[data-k="watch"] .dw-rowinfo');
      t.style.maxWidth = ''; t.style.overflow = ''; t.style.textOverflow = '';
      return 1;
    })()`);

    /* ---- D. 全站截字巡查（报告）---- */
    /* 抽屉开着也巡查一遍（联系人行的预览截断是有意设计，报告里能分清） */
    await ev(`XZ.openDrawer(); 1`); await sleep(450);
    const foundDrawer = await ev(`(function(){
      var out = [];
      [].slice.call(document.querySelectorAll('.drawer *')).forEach(function(t){
        if (!(t instanceof HTMLElement) || !t.offsetParent) return;
        if (!t.textContent || !t.textContent.trim()) return;
        var cs = getComputedStyle(t);
        if (cs.textOverflow !== 'ellipsis') return;
        if (cs.overflowX !== 'hidden') return;
        if (t.scrollWidth <= t.clientWidth + 1) return;
        out.push({ cls: (t.className && String(t.className).slice(0, 60)) || t.tagName,
          sw: t.scrollWidth, cw: t.clientWidth, tx: t.textContent.trim().slice(0, 24) });
      });
      return out;
    })()`);
    (foundDrawer || []).forEach(x => report.push(Object.assign({ route: 'drawer' }, x)));
    await ev(`XZ.closeDrawer && XZ.closeDrawer(); 1`); await sleep(250);
    const ROUTES = ['home', 'profile', 'watch', 'feats', 'box'];
    const report = [];
    for (const r of ROUTES) {
      await ev(`XZ.go(${JSON.stringify(r)}); 1`); await sleep(600);
      const found = await ev(`(function(){
        var out = [];
        [].slice.call(document.querySelectorAll('body *')).forEach(function(t){
          if (!(t instanceof HTMLElement) || !t.offsetParent) return;
          if (!t.textContent || !t.textContent.trim()) return;
          if (t.children.length && [].some.call(t.childNodes, function(n){
            return n.nodeType === 1 && getComputedStyle(n).textOverflow === 'ellipsis'; })) return;
          var cs = getComputedStyle(t);
          if (cs.textOverflow !== 'ellipsis') return;
          if (cs.overflowX !== 'hidden' && cs.overflowY !== 'hidden') return;
          if (t.scrollWidth <= t.clientWidth + 1 && t.scrollHeight <= t.clientHeight + 1) return;
          out.push({ cls: (t.className && String(t.className).slice(0, 60)) || t.tagName,
            sw: t.scrollWidth, cw: t.clientWidth, sh: t.scrollHeight, ch: t.clientHeight,
            tx: t.textContent.trim().slice(0, 24) });
        });
        return out;
      })()`);
      (found || []).forEach(x => report.push(Object.assign({ route: r }, x)));
    }
    /* d2 监视页人员状态行（同类病的第二处）：折行不截字 */
    await ev(`XZ.go("watch"); 1`); await sleep(600);
    const wvSt = await ev(`(function(){
      var t = document.querySelector('.wv-person .wv-pn small');
      if (!t) return null;
      var cs = getComputedStyle(t);
      return { ws: cs.whiteSpace, to: cs.textOverflow, sw: t.scrollWidth, cw: t.clientWidth, tx: t.textContent };
    })()`);
    ok('d2  监视页状态行折行不截字（nowrap+ellipsis 已摘）',
      !!wvSt && wvSt.ws !== 'nowrap' && wvSt.to !== 'ellipsis' && wvSt.sw <= wvSt.cw + 1,
      wvSt ? 'ws=' + wvSt.ws + ' ' + wvSt.sw + '<=' + wvSt.cw + ' 「' + wvSt.tx.slice(0, 20) + '」' : 'missing');

    console.log('  ---- 全站截字巡查报告（预览类截断是有意设计，只报告）----');
    report.forEach(x => console.log('  · [' + x.route + '] .' + x.cls + '  ' + x.sw + '>' + x.cw + (x.sh > x.ch + 1 ? ('  ' + x.sh + '>' + x.ch) : '') + '  「' + x.tx + '」'));
    if (!report.length) console.log('  · （五条路由上没有量到真截断）');
    ok('d1  任何一页的截断清单里都没有 .dw-rowinfo',
      report.every(x => x.cls.indexOf('dw-rowinfo') < 0));

    ok('e1  零页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }

  console.log(fail === 0 ? '\nALL PASS  (' + pass + '/' + (pass + fail) + ')' : '\nFAIL ' + fail + '/' + (pass + fail));
  process.exit(fail === 0 ? 0 : 1);
})();
