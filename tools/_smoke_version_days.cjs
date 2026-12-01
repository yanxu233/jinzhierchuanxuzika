/* 版本更新面板：按天分组 + 不出现别站站名（2026-11-21）
   ① 同一天的版本收在同一个 .ver-day 里，日期只写一次（.ver-entry 里不再有 <time>）
   ② 每个 .ver-day 的版本数加起来等于 CHANGELOG 条数（一条不漏、一条不重）
   ③ 面板文字里没有 言字卡 / mochi / deskpop / 寻踪
   ④ 面板底下那句「版本号同时写在抽屉最底下」已经删掉
   ⑤ 按时间折叠（2026-12-01）：默认只开最新一天、一天先铺最近三版；
      「展开全部 / 收起全部」与单天抬头、天内「展开这天的 N 版」都能开合
   顺手出几张图：面板顶部、往下滚一屏、全展开、单天铺满。 */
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

    /* 开屏公告卡（2026-12-01 起不点不关）会盖住面板中段，出图全糊在它上面。
       ⚠ 卡是开屏退场**之后**才创建的：固定时点去点会扑空，轮询到它出现再点。 */
    for (let i = 0; i < 14; i++) {
      const st = await ev(`(function(){var o=document.querySelector('.hello-ok'); if(o){o.click(); return 'ok';} return document.querySelector('.hello')?'wait':'none';})()`);
      if (st === 'ok') break;
      await sleep(200);
    }
    await sleep(500);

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

    /* ---- 按时间折叠（2026-12-01 用户：「版本更新里没有按时间有自动折叠的按钮」）----
       默认：只开最新一天、一天只先铺最近 3 版；抬头与顶部总开关都能开合。
       ⚠ 条目节点不删，只靠 .is-closed/.is-full 收显隐——上面那些计数照旧是全集。 */
    const fold0 = await ev(`(function(){
      var days = [].slice.call(document.querySelectorAll('.ver-day'));
      var first = days[0], tail = first ? first.querySelector('.ver-x') : null;
      var second = days[1], b2 = second ? second.querySelector('.ver-day-bd') : null;
      return {
        openDays: days.filter(function(d){ return !d.classList.contains('is-closed'); }).length,
        firstOpen: first ? !first.classList.contains('is-closed') : null,
        firstEntries: first ? first.querySelectorAll('.ver-entry').length : 0,
        firstTail: first ? first.querySelectorAll('.ver-x').length : 0,
        tailShown: tail ? getComputedStyle(tail).display !== 'none' : null,
        closedBodyShown: b2 ? getComputedStyle(b2).display !== 'none' : null,
        firstAria: first ? first.querySelector('[data-ver-toggle]').getAttribute('aria-expanded') : null,
        allLabel: (document.querySelector('[data-ver-all]') || {}).textContent || ''
      };
    })()`);
    console.log('folds: ' + JSON.stringify(fold0));
    chk('默认只开最新一天', fold0.openDays === 1 && fold0.firstOpen === true, fold0);
    chk('最新一天先只铺 3 版（其余 .ver-x 收起）',
      fold0.firstTail === Math.max(0, fold0.firstEntries - 3) && fold0.firstTail > 0 && fold0.tailShown === false, fold0);
    chk('收起那天的正文不占位', fold0.closedBodyShown === false, fold0.closedBodyShown);
    chk('抬头 aria-expanded 与开合一致', fold0.firstAria === 'true', fold0.firstAria);
    chk('总开关初始写「展开全部」', fold0.allLabel === '展开全部', fold0.allLabel);

    await ev(`(function(){ document.querySelector('[data-ver-all]').click(); })()`);
    await sleep(200);
    const fold1 = await ev(`(function(){
      var days = [].slice.call(document.querySelectorAll('.ver-day'));
      var tails = [].slice.call(document.querySelectorAll('.ver-x'));
      return {
        openDays: days.filter(function(d){ return !d.classList.contains('is-closed'); }).length,
        totalDays: days.length,
        hiddenTails: tails.filter(function(x){ return getComputedStyle(x).display === 'none'; }).length,
        allLabel: (document.querySelector('[data-ver-all]') || {}).textContent || ''
      };
    })()`);
    chk('「展开全部」摊开每一天、每一版', fold1.openDays === fold1.totalDays && fold1.hiddenTails === 0, fold1);
    chk('展开后总开关变「收起全部」', fold1.allLabel === '收起全部', fold1.allLabel);
    await ev(`(function(){ var s=document.querySelector('.ov .sheet-bd'); if(s) s.scrollTop = 0; })()`);
    await sleep(300);
    await shot('ver_days_expanded.png');

    await ev(`(function(){ document.querySelector('[data-ver-all]').click(); })()`);
    await sleep(200);
    const fold2 = await ev(`(function(){
      var days = [].slice.call(document.querySelectorAll('.ver-day'));
      var bodies = [].slice.call(document.querySelectorAll('.ver-day-bd'));
      return {
        closedDays: days.filter(function(d){ return d.classList.contains('is-closed'); }).length,
        totalDays: days.length,
        shownBodies: bodies.filter(function(b){ return getComputedStyle(b).display !== 'none'; }).length,
        allLabel: (document.querySelector('[data-ver-all]') || {}).textContent || ''
      };
    })()`);
    chk('「收起全部」把每一天都折起', fold2.closedDays === fold2.totalDays && fold2.shownBodies === 0, fold2);
    chk('收起后总开关回到「展开全部」', fold2.allLabel === '展开全部', fold2.allLabel);

    /* 单点一天：先开、天内仍只三版；再点「展开这天的 N 版」才铺满 */
    await ev(`(function(){ document.querySelector('[data-ver-toggle]').click(); })()`);
    await sleep(200);
    const fold3 = await ev(`(function(){
      var d = document.querySelector('.ver-day');
      var tail = d ? d.querySelector('.ver-x') : null;
      var hd = d ? d.querySelector('[data-ver-toggle]') : null;
      return {
        open: d ? !d.classList.contains('is-closed') : null,
        aria: hd ? hd.getAttribute('aria-expanded') : null,
        tailShown: tail ? getComputedStyle(tail).display !== 'none' : null,
        moreText: d && d.querySelector('[data-ver-more]') ? d.querySelector('[data-ver-more]').textContent : ''
      };
    })()`);
    chk('点抬头只开这一天，天内仍是三版', fold3.open === true && fold3.aria === 'true' && fold3.tailShown === false, fold3);
    chk('「展开这天的 N 版」文案带版数', /^展开这天的 \d+ 版$/.test(fold3.moreText), fold3.moreText);

    await ev(`(function(){ document.querySelector('.ver-day [data-ver-more]').click(); })()`);
    await sleep(200);
    const fold4 = await ev(`(function(){
      var d = document.querySelector('.ver-day');
      var tails = [].slice.call(d.querySelectorAll('.ver-x'));
      return {
        hiddenTails: tails.filter(function(x){ return getComputedStyle(x).display === 'none'; }).length,
        moreText: d.querySelector('[data-ver-more]').textContent,
        bodyShown: getComputedStyle(d.querySelector('.ver-day-bd')).display !== 'none'
      };
    })()`);
    chk('点「展开这天的 N 版」把余下几版铺出来',
      fold4.hiddenTails === 0 && fold4.bodyShown === true, fold4);
    chk('铺满后那枚按钮改成收起口径', /^收起，只看最近 3 版$/.test(fold4.moreText), fold4.moreText);
    await shot('ver_days_fold.png');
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
