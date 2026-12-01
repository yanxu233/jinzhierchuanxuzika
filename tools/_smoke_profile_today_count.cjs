/* ===========================================================
   _smoke_profile_today_count.cjs — 联系人主页关系摘要只统计当天消息
   （2026-11-28 用户圈图直派：「圈起来的地方不要显示全部消息，只统计当天消息」）

   守的口径：
   1. #/profile 的 #pfRel 写「今天共 N 条消息 · 最近 HH:MM」，N 只数本地当天；
   2. 「最近」也只认当天最晚一句，不能被昨天/更早的消息抢走；
   3. 当天一条都没有时写「今天还没有聊过」，不再写全量「还没有聊过」；
   4. xz:data 来了会跟着重画（不是只在首次进页面算一次）；
   5. 反向对照：旧口径（全量 msgs.length + 末条时间）must fail 上述断言。

   跑法：node tools/_smoke_profile_today_count.cjs
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8787;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-today-count-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

/* 断言用的形状：只有「今天共 N …」或「今天还没有聊过」算过。 */
const isTodayText = (s) => /^今天共 \d+ 条消息(?: · 最近 \d{2}:\d{2})?$/.test(String(s || '')) ||
  String(s || '') === '今天还没有聊过';

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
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
    const page = (list || []).find(t => t.type === 'page' && String(t.url).indexOf('127.0.0.1') >= 0) || (list || []).find(t => t.type === 'page');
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 140));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const nav = async (hash) => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + token });
      for (let i = 0; i < 80; i++) {
        const up = await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object'`);
        if (up) break;
        await sleep(150);
      }
      if (hash && hash !== '#/home') { await ev('location.hash = ' + JSON.stringify(hash)); await sleep(200); }
      for (let i = 0; i < 80; i++) {
        if (await ev(`!!document.querySelector('.pfpage')`)) return;
        await sleep(150);
      }
      throw new Error('联系人页没就绪');
    };
    await nav('#/profile?cid=c0');
    ok('联系人主页已打开', await ev(`!!document.querySelector('#pfRel')`));

    /* 同一 JS task 里写账 → 派 xz:data → 读 DOM，定时器插不进来。 */
    const seedAndRead = (msgsExpr) => ev(`(function(){
      var mkAt = function (h, m, dayOffset) {
        var d = new Date(); d.setDate(d.getDate() + (dayOffset || 0)); d.setHours(h, m, 0, 0); return d.getTime();
      };
      var msgs = ${msgsExpr};
      XZ.data.chats = XZ.data.chats || {};
      XZ.data.chats.c0 = { id: 'c0', msgs: msgs };
      document.dispatchEvent(new CustomEvent('xz:data'));
      var el = document.querySelector('#pfRel');
      var n = msgs.length, last = msgs[n - 1];
      var at = last ? (last.t || (last.rp && last.rp.ts) || 0) : 0;
      return {
        text: el ? el.textContent : '',
        old: n ? ('共 ' + n + ' 条消息' + (at ? ' · 最近 ' + XZ.hm(at) : '')) : '还没有聊过',
        n: n
      };
    })()`);

    /* 1. 既有今天也有更早：只数今天，最近也只认今天 */
    const mix = await seedAndRead(`[
      { from:'me', text:'昨天那句', t: mkAt(10, 0, -1) },
      { from:'ta', text:'前天那句', t: mkAt(8, 0, -3) },
      { from:'me', text:'今天早上', t: 0, rp:{ ts: mkAt(9, 15, 0) } },
      { from:'ta', text:'今天下午', t: mkAt(14, 20, 0) },
      { from:'ta', text:'昨天深夜补进来的', t: mkAt(23, 58, -1) }
    ]`);
    ok('摘要只写今天口径', isTodayText(mix.text), JSON.stringify(mix));
    ok('条数只数今天（2 条，旧口径 5 条）', mix.text === '今天共 2 条消息 · 最近 14:20', mix.text);
    ok('「最近」没被昨天的 23:58 抢走', mix.text.indexOf('23:58') < 0, mix.text);
    ok('【反向对照】旧全量口径过不了上面三条断言', mix.n === 5 && !isTodayText(mix.old), mix.old);

    /* 2. 一条今天都没有：写「今天还没有聊过」，不是全量「还没有聊过」 */
    const none = await seedAndRead(`[
      { from:'me', text:'昨天', t: mkAt(10, 0, -1) },
      { from:'ta', text:'上周', t: mkAt(20, 10, -7) }
    ]`);
    ok('当天无消息时明说「今天还没有聊过」', none.text === '今天还没有聊过', none.text);
    ok('【反向对照】旧口径此时会写全量 2 条', none.n === 2 && !isTodayText(none.old), none.old);

    /* 3. 只有今天：条数、最近一次都跟着写账重画（xz:data 分支） */
    const only = await seedAndRead(`[
      { from:'me', text:'今天上午', t: mkAt(8, 5, 0) },
      { from:'ta', text:'今天现在', t: mkAt(16, 40, 0) }
    ]`);
    ok('xz:data 后重画成新的今天条数', only.text === '今天共 2 条消息 · 最近 16:40', only.text);
    ok('反向对照：旧口径同样两条但写法不同', only.n === 2 && !isTodayText(only.old), only.old);

    ok('全程无控制台异常', errors.length === 0, errors.length ? errors.slice(0, 3).join(' | ') : '');

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('BOOT FAIL', e && e.message || e);
    process.exitCode = 2;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
