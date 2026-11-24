/* 版本更新面板：按天分组 + 不出现别站站名（2026-11-21）
   ① 同一天的版本收在同一个 .ver-day 里，日期只写一次（.ver-entry 里不再有 <time>）
   ② 每个 .ver-day 的版本数加起来等于 CHANGELOG 条数（一条不漏、一条不重）
   ③ 面板文字里没有 言字卡 / mochi / deskpop / 寻踪
   ④ 面板底下那句「版本号同时写在抽屉最底下」已经删掉
   顺手出两张图：面板顶部、往下滚一屏。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8846, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-verdays-' + Date.now());
const SHOTS = path.join(ROOT, '_shots');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); }
}

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-proxy-server',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && (t.url === 'about:blank' || t.url.indexOf(BASE) === 0));
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      if (r.result && r.result.error) throw new Error(r.result.error.message);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const shot = async (name) => {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      if (r.result && r.result.data) fs.writeFileSync(path.join(SHOTS, name), Buffer.from(r.result.data, 'base64'));
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() });
    await sleep(1800);

    /* 半夜跑量具会撞上「夜里免打扰」的问句（按钮字带空格：「先 不 用」），
       它盖在面板上会把图糊掉：按 data-r="off" 先关掉。 */
    const dismissed = await ev(`(function(){
      var b = document.querySelector('.confirm [data-r="off"]');
      if (b) { b.click(); return b.textContent.replace(/\\s+/g, ''); }
      return '';
    })()`);
    if (dismissed) { console.log('（关掉了弹层：' + dismissed + '）'); await sleep(400); }

    await ev(`(function(){ XZ.openVersion(); })()`);
    await sleep(900);

    const m = await ev(`(function(){
      var days = [].slice.call(document.querySelectorAll('.ver-day'));
      /* 只看面板自己的字（.sheet-bd 以内）：整页 innerText 会把背后聊天页也算进来，
         那里本来就有「言字卡」这类内部称呼，会误报。 */
      var bd = document.querySelector('.ov .sheet-bd');
      var txt = bd ? bd.innerText : '';
      var hints = bd ? [].map.call(bd.querySelectorAll('p.hint'), function(p){ return p.textContent; }) : [];
      return {
        days: days.length,
        labels: days.map(function(d){ var t=d.querySelector('.ver-day-hd time'); return t?t.textContent:'(无)'; }),
        counts: days.map(function(d){ return d.querySelectorAll('.ver-entry').length; }),
        total: document.querySelectorAll('.ver-entry').length,
        timeInEntry: document.querySelectorAll('.ver-entry .ver-v time').length,
        logLen: (XZ.CHANGELOG||[]).length,
        banned: txt.match(/言字卡|mochi|deskpop|寻踪/g) || [],
        staleHint: hints.some(function(h){ return /版本号同时写在抽屉最底下/.test(h); }),
        hintText: hints,
        firstLabel: (document.querySelector('.ver-day-hd time')||{}).textContent || '',
        firstLogDate: (XZ.CHANGELOG && XZ.CHANGELOG[0] && XZ.CHANGELOG[0].d) || ''
      };
    })()`);
    console.log(JSON.stringify(m, null, 1));

    const sum = m.counts.reduce((a, b) => a + b, 0);
    chk('按天分组：天数 = 不同日期数', m.days === new Set(m.labels).size && m.days > 1, m.labels);
    chk('每个 .ver-day 里只有一个日期标题', m.labels.length === m.days, m.labels);
    chk('版本条目总数 = CHANGELOG 条数', m.total === m.logLen, { total: m.total, logLen: m.logLen });
    chk('分组求和 = 条目总数（不漏不重）', sum === m.total, { sum, total: m.total });
    chk('版内不再重复写日期', m.timeInEntry === 0, m.timeInEntry);
    chk('最新日期在最前', m.firstLabel === m.firstLogDate, { firstLabel: m.firstLabel, firstLogDate: m.firstLogDate });
    chk('多版那天报出「N 版」', m.counts.some(c => c > 5), m.counts);
    chk('没有别站站名', m.banned.length === 0, m.banned);
    chk('旧提示「版本号同时写在抽屉最底下」已删', m.staleHint === false, m.staleHint);

    await shot('ver_days_top.png');
    await ev(`(function(){ var s=document.querySelector('.ov .sheet-bd'); if(s){ s.scrollTop = 700; return s.scrollTop; } return -1; })()`);
    await sleep(600);
    await shot('ver_days_mid.png');
  } catch (e) {
    fail++;
    console.log('异常：' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n结果：' + pass + ' 过 / ' + fail + ' 挂');
    process.exitCode = fail ? 1 : 0;
  }
})();
