/* ===========================================================
   _smoke_pace_input.cjs — 回话节奏「等待时长」输入（2026-12-03 用户报）
   ------------------------------------------------------------
   用户（红米 Turbo 4 Pro · via 浏览器）：
     「回话节奏里面的等待时长秒数无法自由设置数字，会莫名其妙回弹别的数字，
       而且设置后没有提示弹窗显示已保存」

   旧码实测（见 _scratch/xz_pace_input_probe.cjs）：
     · 清空下限时，change 带着空串来，旧代码 `+this.value || 0` 当场回填 1；
       用户接着打的两位数就成了「130」——这就是「回弹别的数字」；
     · 下限 130、上限设 40：框里写 40，存档却记 130（Math.max 只改存档不改框），
       关掉再开看到 130——同一句病；
     · 全程没有 toast。

   本量具守新口径（真 CDP，430×900）：
     [1] 源码：空串只清框不填数 / Number+Math.round / 两头一起写回 / 三枚 toast /
         focus 一拍后全选。
     [2] 运行期：清空不回填、存档不动且说一句；30 落 30；下限 130 把上限一起带上去；
         上限 40 把下限一起带下来；9999 夹 600；12.7 取整 13；条数有 toast。
     [3] 关掉再开：框里就是刚存的数（不再回弹）；摘要把新数说对。
     [4] 点进框会全选（手机上再打数字是替换，不是接在旧数后面）。
     [5] 零异常。
   ============================================================ */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8994;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-pace-input-smoke-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('[1] 源码口径');
  const src = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const at = src.indexOf("['stMin', 'stMax', 'stBub', 'stMention']");
  const seg = at >= 0 ? src.slice(at, at + 4200) : '';
  ok('找到回话节奏的四枚输入', at >= 0);
  ok('不再把空串当 0 钳成 1（+this.value || 0 已撤）', !/Math\.max\(lo, Math\.min\(hi, \+this\.value \|\| 0\)\)/.test(seg));
  ok('先 Number + Math.round 再钳', /var n = Math\.round\(Number\(raw\)\)/.test(seg));
  ok('空着只清框、不填数', /if \(raw\) this\.value = '';/.test(seg));
  ok('下限越过上限时把上限一起写回', /s\.replyMax = v; note = ' · 上限一起改成 /.test(seg));
  ok('上限低于下限时把下限一起写回', /s\.replyMin = v; note = ' · 下限一起改成 /.test(seg));
  ok('两个框都按存档值重写（框与存档不再两副样）',
    /setV\('#stMin', taD\(s\.replyMin, 1\)\); setV\('#stMax', taD\(s\.replyMax, 40\)\);/.test(seg));
  ok('落盘后有「已保存」toast', /XZ\.toast\('已保存 · 回复随机等 '/.test(seg));
  ok('条数 / 提及各有自己的「已保存」', /已保存 · 一次最多 /.test(seg) && /已保存 · 回信里提及聊天 /.test(seg));
  ok('空框的提示与全站兜底同一句（「数字」）', /没改 · 这里要填 ' \+ lo \+ '~' \+ hi \+ ' 的数字/.test(seg));
  ok('主动开口的区间/条数两头回写（syncAsFields）',
    /function syncAsFields\(\)/.test(src) && /taSaveAs\(p\);\s*syncAsFields\(\);/.test(src));

  console.log('[1b] 全站同类兜底（core.js / watch.js）');
  const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  ok('数字框打上标记 __xzNum', /el\.__xzNum = 1;/.test(core));
  ok('数字框聚焦一拍后全选（全站一份）',
    /setTimeout\(function \(\) \{\s*if \(document\.activeElement === t\) \{ try \{ t\.select\(\); \}/.test(core));
  ok('聚焦时记住原值（__xzPrev）', /el\.__xzPrev = el\.value;/.test(core));
  ok('空/非数在捕获阶段拦住这一发 change', /e\.stopPropagation\(\);\s*if \(typeof XZ\.toast !== 'function'\) return;/.test(core));
  ok('「空＝不定时」这类框有豁免口', /data-xz-blank-ok/.test(core) && /hasAttribute\('data-xz-blank-ok'\)/.test(core));
  const watchSrc = fs.readFileSync(path.join(ROOT, 'js/watch.js'), 'utf8');
  ok('监视页夹回的值写回框里（syncWatchFields）',
    /function syncWatchFields\(\)/.test(watchSrc) && /syncWatchFields\(\);/.test(watchSrc));
  ok('休息/护眼/夜间的数也写回框里（careNum getFn）',
    /function careNum\(id, patchFn, getFn\)/.test(watchSrc) && /var real = getFn\(c\);/.test(watchSrc));
  ok('被夹过才说一句「只能填 …，已改成 …」', /只能填 ' \+/.test(watchSrc));

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  const kill = () => { try { ws && ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} };
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
    }
    await sleep(300);
    const devPort = await new Promise((res) => {
      let n = 0; const t = setInterval(() => {
        let p = 0;
        try { p = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
        if (p || ++n > 80) { clearInterval(t); res(p); }
      }, 150);
    });
    const list = await new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: '/json/list' }, r => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension/.test(t.url));
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    const send = (m, p) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
    ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });

    const errors = [];
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) { errors.push(r.result.exceptionDetails.text); return undefined; }
      return r.result.result.value;
    };
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
    });

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 3, mobile: true });
    await send('Page.navigate', { url: BASE + '?_probe=' + Date.now() });
    await sleep(2800);

    const openPace = async () => ev(`(function(){
      XZ.openReplySettings();
      var row = document.querySelector('.ta-row[data-ta="pace"]');
      if (!row) return null;
      var k = row.querySelector('.ta-k');
      if (row.querySelector('.ta-body').hidden) k.click();
      return { min: document.querySelector('#stMin').value, max: document.querySelector('#stMax').value };
    })()`);

    console.log('\n[2] 运行期：改数 / 落盘 / 提示');
    ok('面板打开、回话节奏展开', !!(await openPace()));

    async function step(fn) {
      return ev(`(async function(){
        var min = document.querySelector('#stMin'), max = document.querySelector('#stMax');
        var bub = document.querySelector('#stBub');
        function ta(){ var s = XZ.behaviorOf(XZ.contactId());
          return { replyMin: s.replyMin, replyMax: s.replyMax, bubbles: s.bubbles }; }
        function put(el, v){ el.dispatchEvent(new Event('focusin', { bubbles: true })); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }
        function toast(){ var t = document.querySelectorAll('.toast-stack .toast'); return t.length ? t[t.length - 1].textContent : ''; }
        function sum(){ var el = document.querySelector('.ta-row[data-ta="pace"] .ta-sum'); return el ? el.textContent : ''; }
        ${fn}
      })()`);
    }

    let r = await step(`
      put(min, '');
      return { v: min.value, store: ta(), toast: toast(), sum: sum() };
    `);
    ok('清空下限：框不再被填成 1', r && r.v === '', r && JSON.stringify(r.v));
    ok('清空下限：存档不动', r && r.store.replyMin === 1 && r.store.replyMax === 40, r && JSON.stringify(r.store));
    ok('清空下限：说一句「没改」', r && /没改 · 这里要填 1~600 的数字/.test(r.toast), r && r.toast);

    r = await step(`
      put(min, '30');
      return { v: min.value, store: ta(), toast: toast(), sum: sum() };
    `);
    ok('下限打 30：框 30、存档 30', r && r.v === '30' && r.store.replyMin === 30, r && JSON.stringify(r.store));
    ok('下限打 30：toast 说「已保存」并报区间', r && /已保存 · 回复随机等 30~40 秒/.test(r.toast), r && r.toast);
    ok('下限打 30：摘要跟手', r && r.sum === '回复随机等 30~40 秒', r && r.sum);

    r = await step(`
      put(min, '130');
      return { min: min.value, max: max.value, store: ta(), toast: toast() };
    `);
    ok('下限 130（上限原 40）：上限框一起变 130', r && r.min === '130' && r.max === '130', r && (r.min + '~' + r.max));
    ok('下限 130：存档上下限都是 130', r && r.store.replyMin === 130 && r.store.replyMax === 130, r && JSON.stringify(r.store));
    ok('下限 130：toast 说明上限一起改了', r && /上限一起改成 130 秒/.test(r.toast), r && r.toast);

    r = await step(`
      put(max, '40');
      return { min: min.value, max: max.value, store: ta(), toast: toast() };
    `);
    ok('上限设 40（下限 130）：下限框一起变 40', r && r.min === '40' && r.max === '40', r && (r.min + '~' + r.max));
    ok('上限设 40：存档也跟着变 40（不再只改存档不改框）', r && r.store.replyMin === 40 && r.store.replyMax === 40, r && JSON.stringify(r.store));
    ok('上限设 40：toast 说明下限一起改了', r && /下限一起改成 40 秒/.test(r.toast), r && r.toast);

    r = await step(`
      put(min, '9999');
      return { v: min.value, store: ta(), toast: toast() };
    `);
    ok('下限 9999：夹到 600', r && r.v === '600' && r.store.replyMin === 600, r && JSON.stringify(r.store));

    r = await step(`
      put(min, '12.7');
      return { v: min.value, store: ta(), toast: toast() };
    `);
    ok('下限 12.7：取整成 13', r && r.v === '13' && r.store.replyMin === 13, r && JSON.stringify(r.store));

    r = await step(`
      put(bub, '3');
      return { v: bub.value, store: ta(), toast: toast() };
    `);
    ok('一次最多 3 条：落盘并有「已保存」', r && r.v === '3' && r.store.bubbles === 3 && /已保存 · 一次最多 3 条/.test(r.toast), r && r.toast);

    /* 主动开口的区间/条数：asCfg 会把两头拉平，框必须跟着存档一起变 */
    r = await step(`
      var aMin = document.querySelector('#stAsMin'), aMax = document.querySelector('#stAsMax');
      var nMin = document.querySelector('#stAsNMin'), nMax = document.querySelector('#stAsNMax');
      put(aMin, '500');
      var one = { a: aMin.value, b: aMax.value, cfg: XZ.asCfg().maxMin };
      put(nMin, '5');
      var two = { a: nMin.value, b: nMax.value, cfg: XZ.asCfg().maxN };
      return { one: one, two: two };
    `);
    ok('主动开口：间隔下限 500 → 上限框也变 500（不只改存档）',
      r && r.one.a === '500' && r.one.b === '500' && r.one.cfg === 500, r && JSON.stringify(r.one));
    ok('主动开口：条数下限 5 → 上限框也变 5',
      r && r.two.a === '5' && r.two.b === '5' && r.two.cfg === 5, r && JSON.stringify(r.two));

    console.log('\n[3] 关掉再开：框里就是刚存的数');
    const reopened = await ev(`(function(){
      XZ.closeSheet();
      XZ.openReplySettings();
      var row = document.querySelector('.ta-row[data-ta="pace"]');
      row.querySelector('.ta-k').click();
      return {
        min: document.querySelector('#stMin').value,
        max: document.querySelector('#stMax').value,
        bub: document.querySelector('#stBub').value,
        sum: row.querySelector('.ta-sum').textContent
      };
    })()`);
    ok('重开：下限 13 不回弹', reopened && reopened.min === '13', reopened && reopened.min);
    ok('重开：上限 600 没被换成别的数', reopened && reopened.max === '600', reopened && reopened.max);
    ok('重开：条数 3', reopened && reopened.bub === '3', reopened && reopened.bub);
    ok('重开：摘要说 13~600', reopened && reopened.sum === '回复随机等 13~600 秒', reopened && reopened.sum);

    console.log('\n[4] 全站同类：监视页/休息页夹回写框 · 空框不落账');
    /* 监视页的概率框 2026-12-04 改版后叫 #wvQuote（引用别处的话），老的 #wvPct 已退役——
       这里量的仍是「全站数字框：越界夹回写框、空框不落账」，换个真实在的框。 */
    const watch = await ev(`(async function(){
      XZ.closeSheet();
      XZ.go('watch');
      await new Promise(function (r) { setTimeout(r, 380); });
      var min = document.querySelector('#wvMin'), pct = document.querySelector('#wvQuote');
      var work = document.querySelector('#wvWork');
      if (!min || !pct || !work) return { err: '监视页数字框没找到', min: !!min, pct: !!pct, work: !!work };
      function put(el, v){ el.dispatchEvent(new Event('focusin', { bubbles: true })); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }
      function toast(){ var t = document.querySelectorAll('.toast-stack .toast'); return t.length ? t[t.length - 1].textContent : ''; }
      put(min, '9999');
      var a = { field: min.value, cfg: XZ.watchCfg().minMin, toast: toast() };
      var beforePct = XZ.watchCfg().quotePct;
      put(pct, '');
      var b = { field: pct.value, cfg: XZ.watchCfg().quotePct, before: beforePct, toast: toast() };
      put(work, '9999');
      var c = { field: work.value, cfg: XZ.careCfg().rest.workMin, toast: toast() };
      return { a: a, b: b, c: c };
    })()`);
    if (!watch || watch.err) throw new Error('[4] 监视页数字框不齐：' + JSON.stringify(watch));
    ok('监视页：间隔 9999 → 框里也变 1440（不再只在存档里夹）',
      watch && watch.a.field === '1440' && watch.a.cfg === 1440, watch && JSON.stringify(watch.a));
    ok('监视页：真被夹过会说「只能填 1~1440，已改成 1440」',
      watch && /只能填 1~1440/.test(watch.a.toast) && /已改成 1440/.test(watch.a.toast), watch && watch.a.toast);
    ok('监视页：清空概率 → 框空着、存档不动（空串没被当成 0）',
      watch && watch.b.field === '' && watch.b.cfg === watch.b.before, watch && JSON.stringify(watch.b));
    ok('全站兜底提示与回话节奏同一句',
      watch && /没改 · 这里要填 0~100 的数字/.test(watch.b.toast), watch && watch.b.toast);
    ok('休息页：连续用多久 9999 → 框里 240',
      watch && watch.c.field === '240' && watch.c.cfg === 240, watch && JSON.stringify(watch.c));

    console.log('\n[5] 控制台');
    ok('零异常', errors.length === 0, errors.slice(0, 2).join(' | '));
  } finally {
    kill();
  }
  console.log('\n通过 ' + pass + ' / 失败 ' + fail);
  if (fail) process.exitCode = 1;
})().catch(e => { console.error('量具失败：', e && e.message || e); process.exitCode = 1; });
