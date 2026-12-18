#!/usr/bin/env node
/* ===========================================================
   _smoke_vault_prompt.cjs — 年轮「找到更早的自动备份」别吓空档用户（2026-12-04）
   -----------------------------------------------------------
   用户口径（本轮审计发现）：新装／还没聊过天的设备，第二次打开就弹
   「这台设备的主存档和最近快照都没了，但另一份本机备份里还留着 N 个版本」——
   主档明明在（只是 archiveWeight 0），而且这一支不记 skip，每题必弹。

   病根：checkSnap 的 `!snapFound` 分支只看 `list.length`——年轮里连空档也收
   （vaultRun 不筛），于是「空档＋有空年轮」被读成「真丢」。

   本支守四件事（自起 8822）：
     A 真丢档（年轮里有一份有账的版本、主档没了）→ 仍然弹，且数对；
     B 空档用户（年轮里只有空档）→ 一支都不弹（反向对照）；
     C 空档＋真账混在一起 → 只数有账的那几份；
     D 正常用户（主档有内容）→ 不弹；`XZ.vaultList()` 每条都带 weight。
   跑法：node tools/_smoke_vault_prompt.cjs
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8822;
const BASE = 'http://127.0.0.1:' + PORT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
};

const server = http.createServer((q, s) => {
  const u = new URL(q.url, 'http://x');
  let p = decodeURIComponent(u.pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, b) => {
    if (e) { s.writeHead(404); s.end(); return; }
    s.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
    s.end(b);
  });
});

function connect(url) { return new Promise((res, rej) => { const ws = new WebSocket(url); ws.onopen = () => res(ws); ws.onerror = rej; }); }

/* 一份年轮条目的注入脚本：weights 数组里每一项写一份（0＝空档，>0＝有账） */
function seedScript(weights) {
  return `(function(){
    window.__seedDone = false;
    function put(weight, t){
      return new Promise(function(res){
        var r = indexedDB.open('xuzika-backups', 1);
        r.onupgradeneeded = function(){ if (!r.result.objectStoreNames.contains('archive')) r.result.createObjectStore('archive'); };
        r.onsuccess = function(){
          var d = r.result;
          var tx = d.transaction('archive', 'readwrite');
          var msgs = [];
          for (var i = 0; i < weight; i++) msgs.push({ from: 'me', text: '真账' + i, at: Date.now() + i });
          var raw = JSON.stringify({ ver: 8, chats: { c0: { msgs: msgs } }, contacts: [], groups: [] });
          tx.objectStore('archive').put(JSON.stringify({ t: t, rev: 1, savedAt: t, raw: raw }), 'seed-' + t);
          tx.oncomplete = function(){ d.close(); res(true); };
          tx.onerror = function(){ res(false); };
        };
        r.onerror = function(){ res(false); };
      });
    }
    var w = ${JSON.stringify(weights)};
    var chain = Promise.resolve();
    w.forEach(function(x, i){ chain = chain.then(function(){ return put(x, Date.now() - i * 1000); }); });
    chain.then(function(){ window.__seedDone = true; });
  })();`;
}

async function runCase(name, weights, opts) {
  opts = opts || {};
  const profile = path.join(os.tmpdir(), 'xz-vault-' + name + '-' + Date.now());
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });
  let ws = null;
  const errors = [];
  try {
    let dp = 0;
    for (let i = 0; i < 100 && !dp; i++) {
      try { dp = +fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) {}
      if (!dp) await sleep(150);
    }
    const gj = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pg = list.find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = await connect(pg.webSocketDebuggerUrl);
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails || {};
        errors.push((d.text || '') + ' ' + ((d.exception && d.exception.description) || ''));
      }
    };
    const send = (method, params) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
    const ev = async (x) => {
      const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) return 'ERR:' + String((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: false });

    /* ① 先在同一个源的非应用页把年轮种子写进去（注入脚本只在这一页跑，写完就摘） */
    const inj = await send('Page.addScriptToEvaluateOnNewDocument', { source: seedScript(weights) });
    const injId = inj.result && inj.result.identifier;
    await send('Page.navigate', { url: BASE + '/version.json?_seed=' + Date.now() });
    let seeded = false;
    for (let i = 0; i < 60 && !seeded; i++) { seeded = await ev('!!window.__seedDone'); if (!seeded) await sleep(100); }
    if (injId) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: injId });
    if (!seeded) throw new Error('年轮种子没写进去');

    /* ② 正常开应用 */
    if (opts.preseedMain) {
      const inj2 = await send('Page.addScriptToEvaluateOnNewDocument', { source: opts.preseedMain });
      var inj2Id = inj2.result && inj2.result.identifier;
    }
    await send('Page.navigate', { url: BASE + '/index.html?_b=' + Date.now() + '#/home' });
    for (let i = 0; i < 100; i++) { if (await ev('!!(window.XZ&&document.querySelector(".view"))')) break; await sleep(100); }
    await sleep(2200);
    if (opts.afterBoot) await opts.afterBoot({ ev, send, sleep });

    /* 本支只量「年轮/快照恢复框」：23:00 后真机会弹夜间免打扰，占住 `.confirm`
       （23:2x 实测把 A/C 全打成假红）。先关夜间闸，再只收掉这一种弹框。 */
    await ev(`(function(){
      try {
        if (XZ.data && XZ.data.night) { XZ.data.night.on = false; XZ.data.night.mode = 'off'; if (XZ.touch) XZ.touch(); }
        var c = document.querySelector('.confirm');
        if (c && /夜里免打扰/.test(c.textContent || '') && c.parentNode) c.parentNode.removeChild(c);
        return 1;
      } catch (e) { return 0; }
    })()`);
    await sleep(200);

    const confirm = await ev("(function(){var c=document.querySelector('.confirm');return c?String(c.textContent):null;})()");
    const vault = await ev("(function(){return XZ.vaultList().then(function(l){return JSON.stringify(l.map(function(x){return x.weight;}))})})()");
    return { confirm: confirm, vault: vault, errors: errors };
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  console.log('\nA. 真丢档：年轮里有一份有账的版本 → 仍然弹，且数对');
  {
    const r = await runCase('real', [2]);
    ok('A1 弹「找到更早的自动备份」', /找到更早的自动备份/.test(r.confirm || ''), r.confirm && r.confirm.slice(0, 60));
    ok('A2 只数有账的那一份（1 个版本）', /留着 1 个版本/.test(r.confirm || ''), r.confirm && r.confirm.slice(0, 90));
    ok('A3 年轮每条都带 weight', (function () { try { return JSON.parse(r.vault).every(function (x) { return typeof x === 'number'; }); } catch (e) { return false; } })(), r.vault);
    ok('A4 零异常', r.errors.length === 0, r.errors.slice(0, 3));
  }

  console.log('\nB. 空档用户（反向对照）：年轮里只有空档 → 一支都不弹');
  {
    const r = await runCase('empty', [0]);
    ok('B1 没有「找到更早的自动备份」', !/找到更早的自动备份/.test(r.confirm || ''), r.confirm);
    ok('B2 空档的 weight 是 0', (function () { try { return JSON.parse(r.vault).every(function (x) { return x === 0; }); } catch (e) { return false; } })(), r.vault);
    ok('B3 零异常', r.errors.length === 0, r.errors.slice(0, 3));
  }

  console.log('\nC. 空档＋真账混在一起 → 只数有账的那几份');
  {
    const r = await runCase('mixed', [0, 0, 2, 2]);
    ok('C1 仍然弹', /找到更早的自动备份/.test(r.confirm || ''), r.confirm && r.confirm.slice(0, 60));
    ok('C2 数出来是 2（不是 4）', /留着 2 个版本/.test(r.confirm || ''), r.confirm && r.confirm.slice(0, 90));
    ok('C3 零异常', r.errors.length === 0, r.errors.slice(0, 3));
  }

  console.log('\nD. 正常用户（主档有内容）→ 不弹');
  {
    const r = await runCase('normal', [2], {
      afterBoot: async function (ctx) {
        await ctx.ev("(function(){var cid=(XZ.data.contacts[0]||{}).id;XZ.data.chats=XZ.data.chats||{};XZ.data.chats[cid]={msgs:[{from:'me',text:'今天很好',at:Date.now()}]};XZ.save();XZ.flush();return true})()");
        await ctx.sleep(300);
        await ctx.send('Page.reload');
        for (let i = 0; i < 80; i++) { if (await ctx.ev('!!(window.XZ&&document.querySelector(".view"))')) break; await ctx.sleep(100); }
        await ctx.sleep(1500);
      }
    });
    ok('D1 有内容的主档不弹备份', !/找到更早的自动备份|找到一份快照备份/.test(r.confirm || ''), r.confirm);
    ok('D2 零异常', r.errors.length === 0, r.errors.slice(0, 3));
  }

  console.log('\n=== ' + pass + ' PASS / ' + fail + ' FAIL ===');
  try { server.close(); } catch (e) {}
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('BOOM ' + (e && e.stack || e)); try { server.close(); } catch (x) {} process.exit(1); });
