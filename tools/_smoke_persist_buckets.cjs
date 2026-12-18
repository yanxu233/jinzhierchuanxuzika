/* ===========================================================
   _smoke_persist_buckets.cjs — 新数据桶要活过刷新（load 白名单口径）
   ------------------------------------------------------------
   2026-12-07 新增。起因：`data.askAI`（AI 出题的接口/Key/世界观/记忆/人设/避雷）、
   `data.askHistGroups`（提问记录分组）、`data.use`（前台时长与深夜作息）三桶
   写进了存档，却没登记进 core.js 的 load 白名单——读档时整桶扔掉：
     · AI 面板每刷新一次就要重填 Key、接口、模型、世界观、记忆、人设、避雷；
     · 记录分组没了，m.hgrp 全成孤儿，分组栏只剩「全部/未分组」；
     · 监视页的「今天用了多久／最近几晚」永远是空的。
   量具分两层：
     ① 静态：三桶都在 defaults() 与 load 白名单里，且三个模块确实往这三桶写；
     ② 运行期：真写入 → `XZ.save()` → 真刷新 → 逐个读回；
        再灌一遍坏形状（数组/字符串）刷新，页面不许崩、三处读口要自愈。

   用法：node tools/_smoke_persist_buckets.cjs（自起 8990；XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const SRC_DIR = path.join(__dirname, '..');
const PORT_SRV = Number(process.env.XZ_PORT) || 8990;
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-persist-buckets-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => {
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
});

let PORT = 0;
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

/* ---------- 静态判据（一律读源码，不读产物） ---------- */
(function staticChecks() {
  console.log('[0] 静态：三桶在 defaults 与 load 白名单里');
  const core = fs.readFileSync(path.join(SRC_DIR, 'js', 'core.js'), 'utf8');
  const wlMatch = core.match(/\['me', 'settings'[\s\S]*?\]\.forEach/);
  const wl = wlMatch ? wlMatch[0] : '';
  ok('找到 load 白名单数组', !!wl, wl ? wl.length + ' 字符' : '');
  ['askAI', 'askHistGroups', 'use'].forEach(function (k) {
    ok('白名单登记了 ' + k, new RegExp("'" + k + "'").test(wl));
  });
  ok('defaults 里有 askAI 的空形状', /\baskAI:\s*\{\s*\}/.test(core));
  ok('defaults 里有 askHistGroups 的空形状', /\baskHistGroups:\s*\{\s*\}/.test(core));
  ok('defaults 里有 use 的完整形状', /\buse:\s*\{\s*day:/.test(core));

  const ai = fs.readFileSync(path.join(SRC_DIR, 'js', 'ask-ai.js'), 'utf8');
  const ask = fs.readFileSync(path.join(SRC_DIR, 'js', 'ask.js'), 'utf8');
  ok('ask-ai.js 确实写 data.askAI', /XZ\.data\.askAI/.test(ai));
  ok('ask.js 确实写 data.askHistGroups', /XZ\.data\.askHistGroups/.test(ask));
  ok('core.js 的 watchUseTick 确实写 data.use', /XZ\.data\.use/.test(core));

  const man = JSON.parse(fs.readFileSync(path.join(SRC_DIR, 'tools', 'shell-manifest.json'), 'utf8'));
  ok('壳清单登记了 js/ask-ai.js', man.scripts.indexOf('js/ask-ai.js') >= 0);
})();

(async () => {
  let server = null, chrome = null, ws = null;
  try {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(ROOT_DIR, p);
      if (!fp.startsWith(ROOT_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(PORT_SRV, '127.0.0.1', r));

    chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
      '--no-default-browser-check', '--remote-debugging-port=0',
      '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error('eval: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');

    const navReady = async (tok) => {
      await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
      for (let i = 0; i < 120; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`).catch(() => false);
        if (ready) { await sleep(600); return true; }
        await sleep(150);
      }
      return false;
    };

    /* 干净档起手 */
    const t0 = 'p' + Date.now();
    ok('首屏起来了', await navReady(t0));
    await ev(`(function(){ try{ localStorage.clear(); }catch(e){} })()`);
    ok('清档后重载回到出厂档', await navReady('p' + Date.now()));

    const cid = await ev('XZ.contactId()');
    const wrote = await ev(`(function(){
      var d = new Date();
      var day = d.getFullYear() + '-' + ('0'+(d.getMonth()+1)).slice(-2) + '-' + ('0'+d.getDate()).slice(-2);
      XZ.data.askAI = {
        on: true, key: 'sk-persist-1', host: 'https://persist.example/v1', model: 'persist-model',
        group: 'g-9', worldview: '世界观·探针', memory: '记忆·探针',
        personaByCid: { '${cid}': '人设·探针' },
        avoidByCid: { '${cid}': '别问工资' }
      };
      var g = XZ.askHistGroupAdd('${cid}', '持久分组');
      XZ.data.use = { day: day, ms: 25 * 60000, lastAt: Date.now(), nights: ['2026-12-05', '2026-12-06'] };
      XZ.touch(); XZ.save();
      return { group: g && g.ok, groups: XZ.askHistGroups('${cid}').length };
    })()`);
    ok('分组写入成功（前提成立）', wrote && wrote.group === true, JSON.stringify(wrote));
    await sleep(1800);

    const rawHas = await ev(`(function(){
      var o = null; try { o = JSON.parse(localStorage.getItem('xuzika-v1') || 'null'); } catch (e) {}
      return { ai: !!(o && o.askAI), grp: !!(o && o.askHistGroups), use: !!(o && o.use),
               key: o && o.askAI && o.askAI.key };
    })()`);
    ok('存档里确实写进了三桶（前提成立）', rawHas && rawHas.ai && rawHas.grp && rawHas.use, JSON.stringify(rawHas));

    /* 真刷新 */
    ok('刷新回到首页', await navReady('p' + Date.now()));
    const after = await ev(`(function(){
      var ai = XZ.data.askAI || {};
      var u = XZ.watchUsage ? XZ.watchUsage() : null;
      return {
        ai: { key: ai.key, host: ai.host, model: ai.model, group: ai.group,
              worldview: ai.worldview, memory: ai.memory,
              persona: ai.personaByCid && ai.personaByCid['${cid}'],
              avoid: ai.avoidByCid && ai.avoidByCid['${cid}'] },
        groups: (XZ.askHistGroups('${cid}') || []).map(function (g) { return g.name; }),
        use: u ? { minutes: u.minutes, nights: u.nights.length } : null
      };
    })()`);

    console.log('\n[1] AI 出题的配置活过刷新');
    ok('Key 还在', after.ai.key === 'sk-persist-1', JSON.stringify(after.ai));
    ok('接口 / 模型 / GroupId 还在',
      after.ai.host === 'https://persist.example/v1' && after.ai.model === 'persist-model' && after.ai.group === 'g-9');
    ok('世界观与我的记忆还在', after.ai.worldview === '世界观·探针' && after.ai.memory === '记忆·探针');
    ok('按人的人设与避雷还在', after.ai.persona === '人设·探针' && after.ai.avoid === '别问工资');

    console.log('\n[2] 提问记录分组活过刷新');
    ok('分组名读回来了', Array.isArray(after.groups) && after.groups.join(',') === '持久分组', JSON.stringify(after.groups));

    console.log('\n[3] 使用时长与作息活过刷新');
    ok('今天用了 25 分钟', after.use && after.use.minutes === 25, JSON.stringify(after.use));
    ok('最近两晚的作息还在', after.use && after.use.nights === 2, JSON.stringify(after.use));

    /* 坏形状：三桶塞数组/字符串，刷新后页面不许崩、读口要自愈 */
    console.log('\n[4] 坏形状不自愈不崩');
    await ev(`(function(){
      XZ.data.askAI = ['bad']; XZ.data.askHistGroups = ['bad']; XZ.data.use = 'bad';
      XZ.touch(); XZ.save();
    })()`);
    await sleep(1600);
    ok('塞坏档后刷新仍起得来', await navReady('p' + Date.now()));
    const healed = await ev(`(function(){
      var cfg = XZ.AskAI && XZ.AskAI.cfg ? XZ.AskAI.cfg() : null;
      var groups = XZ.askHistGroups('${cid}');
      var u = XZ.watchUsage ? XZ.watchUsage() : null;
      return { key: cfg ? cfg.key : 'no-cfg', groups: groups.length,
               /* 读口自愈：null（还没 tick）或一枚 0 分钟、0 晚的空账都算过 */
               useOk: u === null || (u.minutes === 0 && u.nights.length === 0),
               useRaw: u,
               aiType: Object.prototype.toString.call(XZ.data.askAI) };
    })()`);
    ok('AI 配置读口自愈成空 Key（不拿坏档去请求）', healed.key === '', JSON.stringify(healed));
    ok('分组读口自愈成空', healed.groups === 0, JSON.stringify(healed));
    ok('使用时长读口自愈成空账（不报假数字）', healed.useOk === true, JSON.stringify(healed.useRaw));

    ok('零控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL 运行期异常：' + (e && e.message || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { if (chrome) chrome.kill(); } catch (e) {}
    try { if (server) server.close(); } catch (e) {}
    console.log('\n----------------------------');
    console.log('  ' + pass + ' / ' + (pass + fail));
    process.exit(fail ? 1 : 0);
  }
})();
